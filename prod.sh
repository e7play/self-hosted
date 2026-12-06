#!/usr/bin/env bash
# e7 production stack helper: docker compose --env-file .env.production -f docker-compose.prod.yml "$@"
#   ./prod.sh build [web|api|...]   ./prod.sh up -d   ./prod.sh ps   ./prod.sh logs -f api   ./prod.sh down
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env.production ] || { echo "缺少 .env.production：cp .env.production.example .env.production 后填写"; exit 1; }
exec docker compose --env-file .env.production -f docker-compose.prod.yml "$@"
