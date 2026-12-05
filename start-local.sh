#!/usr/bin/env bash
# Start (or verify) the local e7 stack after a reboot and report status.
set -euo pipefail
cd "$(dirname "$0")"
export DOCKER_CONFIG="$(cd .. && pwd)/.docker-config"
if ! docker compose -f docker-compose.local.yml ps --services --filter status=running 2>/dev/null | grep -q '^api$'; then
  echo "== starting stack =="
  docker compose -f docker-compose.local.yml up -d 2>&1 | tail -3
fi
for _ in $(seq 1 30); do
  curl -sf -m 3 http://localhost:18080/api/ >/dev/null 2>&1 && break
  sleep 3
done
echo "== containers =="
docker compose -f docker-compose.local.yml ps --format '{{.Service}} {{.Status}}'
echo "== endpoints =="
curl -s -o /dev/null -w 'web  http://localhost:18080/  -> %{http_code}\n' http://localhost:18080/
curl -s -o /dev/null -w 'api  /api/                   -> %{http_code}\n' http://localhost:18080/api/
echo "== nodes =="
docker compose -f docker-compose.local.yml exec -T database mongosh --quiet revolt --eval 'print(db.e7_providers.find({},{_id:1,name:1,status:1}).toArray().map(n=>n.name+":"+n.status).join(", "))' 2>/dev/null || true
