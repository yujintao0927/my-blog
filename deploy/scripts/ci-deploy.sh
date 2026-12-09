#!/usr/bin/env bash
set -euo pipefail
umask 077
# Serialized deployment must not publish an older build after a newer main commit.
current_main=$(git ls-remote origin refs/heads/main | cut -f 1)
[[ ${GITHUB_SHA:-} == "$current_main" ]] || { echo 'Superseded main revision; deployment skipped'; exit 0; }
[[ ${DEPLOY_HOST:-} == 139.224.75.93 ]] || { echo 'Unexpected deployment host' >&2; exit 1; }
[[ ${DEPLOY_USER:-} =~ ^[a-z_][a-z0-9_-]*$ ]] || exit 1
[[ ${DEPLOY_PORT:-} =~ ^[0-9]+$ ]] && (( DEPLOY_PORT >= 1 && DEPLOY_PORT <= 65535 )) || exit 1
[[ ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ ]] || exit 1
[[ ${GITHUB_ACTOR:-} =~ ^[A-Za-z0-9_-]+$ ]] || exit 1
for image in "${FRONTEND_IMAGE:-}" "${BACKEND_IMAGE:-}"; do
  [[ $image =~ ^ghcr\.io/yujintao0927/my-blog/(frontend|backend)@sha256:[a-f0-9]{64}$ ]] || exit 1
done
[[ -n ${DEPLOY_SSH_KEY:-} && -n ${DEPLOY_KNOWN_HOSTS:-} && -n ${GHCR_TOKEN:-} ]] || {
  echo 'SSH credentials, trusted host keys or registry token missing' >&2; exit 1;
}
workspace=$(mktemp -d)
trap 'rm -rf -- "$workspace"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$workspace/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$workspace/known_hosts"
unset DEPLOY_SSH_KEY DEPLOY_KNOWN_HOSTS
ssh_options=(-i "$workspace/key" -p "$DEPLOY_PORT" -o BatchMode=yes -o IdentitiesOnly=yes
  -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$workspace/known_hosts" -o ConnectTimeout=15)
destination="$DEPLOY_USER@$DEPLOY_HOST"
release="/opt/my-blog/releases/$GITHUB_SHA"
git archive --format=tar "$GITHUB_SHA" deploy | gzip > "$workspace/config.tar.gz"
# Variables are validated above and deliberately expanded on the runner.
# shellcheck disable=SC2029
ssh "${ssh_options[@]}" "$destination" "test -f /opt/my-blog/shared/server-ready && install -d -m 700 '$release' && tar -xzf - -C '$release'" < "$workspace/config.tar.gz"
# Token is sent on stdin, never in an SSH command or command-line argument.
# shellcheck disable=SC2029
printf '%s' "$GHCR_TOKEN" | ssh "${ssh_options[@]}" "$destination" \
  "bash '$release/deploy/scripts/deploy-release.sh' '$GITHUB_SHA' '$FRONTEND_IMAGE' '$BACKEND_IMAGE' '$GITHUB_ACTOR'"
