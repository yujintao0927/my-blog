#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || { echo 'Run as root' >&2; exit 1; }
for executable in docker openssl python3 curl tar flock ssh-keygen systemctl; do
  command -v "$executable" >/dev/null || { echo "Missing $executable" >&2; exit 1; }
done
docker compose version
directory=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
[[ $directory == /opt/my-blog/bootstrap/deploy ]] || {
  echo 'Extract the configuration under /opt/my-blog/bootstrap/deploy first' >&2; exit 1;
}
[[ ${BLOG_ACTIONS_PUBLIC_KEY:-} =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]] || {
  echo 'Set BLOG_ACTIONS_PUBLIC_KEY to the dedicated Actions PUBLIC key' >&2; exit 1;
}
[[ $BLOG_ACTIONS_PUBLIC_KEY != *$'\n'* ]] || exit 1
exec 9>/opt/my-blog/initialize.lock
flock -n 9 || { echo 'Initialization is already running' >&2; exit 1; }
install -d -m 700 /opt/my-blog/shared /opt/my-blog/releases /opt/my-blog/snapshots /opt/my-blog/state
install -d -m 700 -o 10001 -g 10001 /opt/my-blog/state/runtime /opt/my-blog/state/backups
install -d -m 755 /opt/my-blog/state/acme
install -d -m 700 /opt/my-blog/state/letsencrypt /opt/my-blog/state/certbot-work /opt/my-blog/state/certbot-logs
chmod 644 "$directory/mysql/my.cnf"
if [[ ! -e /opt/my-blog/shared/deploy.env ]]; then
  cp "$directory/.env.example" /opt/my-blog/shared/deploy.env
  python3 "$directory/scripts/migrate_secrets.py" --initialize
fi
python3 "$directory/scripts/migrate_secrets.py"
chmod 600 /opt/my-blog/shared/deploy.env
if [[ -e "$directory/.env" && ! -L "$directory/.env" ]]; then
  echo 'Existing bootstrap .env: reconcile it manually; credentials were not overwritten' >&2; exit 1
fi
ln -sfn /opt/my-blog/shared/deploy.env "$directory/.env"
if [[ ! -e /opt/my-blog/deploy && ! -L /opt/my-blog/deploy ]]; then
  ln -s "$directory" /opt/my-blog/deploy
elif [[ $(readlink -f /opt/my-blog/deploy) != "$directory" ]]; then
  echo 'Another active deployment exists; refusing bootstrap over it' >&2; exit 1
fi
install -d -m 700 /root/.ssh
touch /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
key="restrict $BLOG_ACTIONS_PUBLIC_KEY"
grep -Fqx -- "$key" /root/.ssh/authorized_keys || printf '%s\n' "$key" >> /root/.ssh/authorized_keys
cd "$directory"
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml config --quiet
read -r -p 'Certificate notification email: ' certificate_email
[[ $certificate_email == *@* && $certificate_email != -* && $certificate_email != *$'\n'* ]] || exit 1
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml up -d nginx
if [[ ! -s /opt/my-blog/state/letsencrypt/live/139.224.75.93/fullchain.pem ]]; then
  docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot certonly \
    --staging --non-interactive --agree-tos --email "$certificate_email" \
    --preferred-profile shortlived --webroot --webroot-path /var/www/acme \
    --ip-address 139.224.75.93 --cert-name my-blog-ip-staging
  docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot certonly \
    --non-interactive --agree-tos --email "$certificate_email" \
    --preferred-profile shortlived --webroot --webroot-path /var/www/acme \
    --ip-address 139.224.75.93 --cert-name 139.224.75.93
  docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot delete \
    --non-interactive --cert-name my-blog-ip-staging
fi
# Initialization may be retried days later, before the application timer exists.
# Refresh an existing near-expiry production lineage, not just its dry-run copy.
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot renew --quiet
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot renew --dry-run
openssl x509 -in /opt/my-blog/state/letsencrypt/live/139.224.75.93/fullchain.pem -noout -checkend 86400
# Keep bootstrap HTTP running until the first release takes over; do not start its renewal timer yet.
touch /opt/my-blog/shared/server-ready
echo 'Initialization ready. Send back the following PUBLIC host key and SSH port (not passwords):'
printf '139.224.75.93 '
cut -d ' ' -f 1,2 /etc/ssh/ssh_host_ed25519_key.pub
ss -lntp | grep sshd || true
echo 'Application images and administrator will be initialized by the first verified deployment.'
