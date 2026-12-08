#!/usr/bin/env bash
set -euo pipefail
cd /opt/my-blog/deploy
# The bootstrap Nginx stays OFF; the live Nginx serves the shared ACME webroot.
docker compose --env-file /opt/my-blog/shared/deploy.env -f compose.bootstrap.yml run --rm --no-deps certbot renew --quiet
docker compose --env-file /opt/my-blog/shared/deploy.env --env-file /opt/my-blog/deploy/../release.env -f compose.yml exec -T nginx nginx -t
docker compose --env-file /opt/my-blog/shared/deploy.env --env-file /opt/my-blog/deploy/../release.env -f compose.yml exec -T nginx nginx -s reload
