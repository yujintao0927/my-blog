#!/usr/bin/env bash
set -euo pipefail
cd -P /opt/my-blog/deploy
# Compose normalizes env-file paths before resolving symlinks. Use the physical release.
release_env="$(dirname "$PWD")/release.env"
# The bootstrap Nginx stays OFF; the live Nginx serves the shared ACME webroot.
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot renew --quiet
docker compose --env-file /opt/my-blog/shared/deploy.env --env-file "$release_env" -f compose.yml exec -T nginx nginx -t
docker compose --env-file /opt/my-blog/shared/deploy.env --env-file "$release_env" -f compose.yml exec -T nginx nginx -s reload
