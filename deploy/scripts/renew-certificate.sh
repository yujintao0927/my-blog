#!/usr/bin/env bash
set -euo pipefail
cd /opt/my-blog/deploy
# The bootstrap Nginx stays OFF; the live Nginx serves the shared ACME webroot.
docker compose -f compose.bootstrap.yml run --rm --no-deps certbot renew --quiet
docker compose exec -T nginx nginx -t
docker compose exec -T nginx nginx -s reload
