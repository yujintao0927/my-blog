#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || { echo 'Deployment currently requires root' >&2; exit 1; }
release=${1:-}
frontend=${2:-}
backend=${3:-}
actor=${4:-}
[[ $release =~ ^[a-f0-9]{40}$ && $actor =~ ^[A-Za-z0-9_-]+$ ]] || exit 1
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
[[ $directory == "/opt/my-blog/releases/$release/deploy" ]] || exit 1
[[ -f /opt/my-blog/shared/server-ready ]] || { echo 'Server initialization incomplete' >&2; exit 1; }
[[ ! -f /opt/my-blog/shared/deployment-failed ]] || {
  echo 'Previous attempt failed; inspect and resolve it before redeploying' >&2; exit 1;
}
exec 9>/opt/my-blog/deployment.lock
flock -n 9 || { echo 'Another deployment is running' >&2; exit 1; }
python3 "$directory/scripts/release_env.py" /opt/my-blog/shared/deploy.env "$directory/../release.env" "$frontend" "$backend"
chmod 644 "$directory/mysql/my.cnf"
compose=(docker compose --project-directory "$directory" --env-file /opt/my-blog/shared/deploy.env --env-file "$directory/../release.env" -f "$directory/compose.yml")
python3 "$directory/scripts/validate-production.py" --release "$directory/../release.env"
openssl x509 -in /opt/my-blog/state/letsencrypt/live/139.224.75.93/fullchain.pem -noout -checkend 86400
export DOCKER_CONFIG
DOCKER_CONFIG=$(mktemp -d)
trap 'rm -rf -- "$DOCKER_CONFIG"' EXIT
docker login ghcr.io --username "$actor" --password-stdin > /dev/null
# The server cannot reach Docker Hub. Foundation images are provisioned offline;
# preflight them before downtime and pull only the two digest-pinned GHCR images.
"${compose[@]}" config --format json | python3 "$directory/scripts/prepare_images.py"
python3 "$directory/scripts/validate-production.py" --release "$directory/../release.env" --check-secret-container
for image in "$frontend" "$backend"; do
  [[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image") == "$release" ]] || {
    echo 'Image revision does not match release' >&2; exit 1;
  }
done
current=$(readlink -f /opt/my-blog/deploy)
if [[ -f /opt/my-blog/shared/admin-initialized && $current != "$directory" ]]; then
  snapshot="/opt/my-blog/snapshots/$(date -u +%Y%m%dT%H%M%SZ)-$release"
  # Require enough room for an uncompressed upper bound plus 256 MiB before downtime.
  needed=$(du -sk /opt/my-blog/state/mysql /opt/my-blog/state/runtime | awk '{s+=$1} END {print s+262144}')
  available=$(df -Pk /opt/my-blog | awk 'NR==2 {print $4}')
  (( available > needed )) || { echo 'Insufficient disk space for upgrade snapshot' >&2; exit 1; }
  install -d -m 700 "$snapshot"
  # Legacy releases used a private .env. Keep that snapshot path usable during transition.
  old=(docker compose --project-directory "$current" -f "$current/compose.yml")
  if [[ -f "$current/../release.env" ]]; then
    old+=(--env-file /opt/my-blog/shared/deploy.env --env-file "$current/../release.env")
  else
    old+=(--env-file "$current/.env")
  fi
  "${old[@]}" stop --timeout 120 nginx frontend backend mysql
  mysql_container=$("${old[@]}" ps -aq mysql)
  if [[ -z $mysql_container || $(docker inspect --format '{{.State.ExitCode}} {{.State.OOMKilled}}' "$mysql_container") != '0 false' ]]; then
    "${old[@]}" up -d
    echo 'MySQL was not cleanly stopped; refusing a disaster snapshot' >&2
    exit 1
  fi
  # On snapshot failure, restore the unchanged old stack; the new app has not run yet.
  if ! (tar --numeric-owner -C /opt/my-blog/state -czf "$snapshot/data.tar.gz" mysql runtime &&
        cp /opt/my-blog/shared/deploy.env "$snapshot/deploy.env" &&
        cp -a /opt/my-blog/shared/secrets "$snapshot/secrets" &&
        if [[ -f "$current/../release.env" ]]; then cp "$current/../release.env" "$snapshot/release.env"; else cp "$current/.env" "$snapshot/legacy.env"; fi &&
        sha256sum "$snapshot/data.tar.gz" > "$snapshot/data.tar.gz.sha256"); then
    "${old[@]}" up -d
    exit 1
  fi
fi
# From here DB migrations may run: never blindly auto-downgrade or restore live data.
touch /opt/my-blog/shared/deployment-failed
ln -sfn "$directory" /opt/my-blog/deploy.next
mv -Tf /opt/my-blog/deploy.next /opt/my-blog/deploy
docker compose --project-directory /opt/my-blog/bootstrap/deploy --env-file /opt/my-blog/shared/deploy.env -f /opt/my-blog/bootstrap/deploy/compose.bootstrap.yml stop nginx
"${compose[@]}" up -d --wait --wait-timeout 180 mysql
if [[ ! -f /opt/my-blog/shared/admin-initialized ]]; then
  if [[ ! -f /opt/my-blog/shared/admin-credentials.env ]]; then
    printf 'BLOG_ADMIN_USERNAME=admin\nBLOG_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 24)" > /opt/my-blog/shared/admin-credentials.env
  fi
  # This file is generated above (hex password), never arbitrary user shell input.
  set -a
  # shellcheck source=/dev/null
  source /opt/my-blog/shared/admin-credentials.env
  set +a
  "${compose[@]}" run --rm --no-deps -T -e BLOG_ADMIN_USERNAME -e BLOG_ADMIN_PASSWORD backend \
    --blog.admin-command=init --blog.jobs.enabled=false --blog.content.scheduler-enabled=false
  unset BLOG_ADMIN_USERNAME BLOG_ADMIN_PASSWORD
  touch /opt/my-blog/shared/admin-initialized
fi
"${compose[@]}" up -d --wait --wait-timeout 240
python3 "$directory/scripts/smoke.py" https://139.224.75.93
install -m 644 "$directory/systemd/my-blog-cert-renew.service" /etc/systemd/system/
install -m 644 "$directory/systemd/my-blog-cert-renew.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now my-blog-cert-renew.timer
systemctl start my-blog-cert-renew.service
ln -sfn "$directory" /opt/my-blog/last-successful
rm -f /opt/my-blog/shared/deployment-failed
echo "Deployment verified: $release"
