#!/usr/bin/env bash
set -x
cd /home/zhaishis/Projects/CODE/e7/web/packages/client
export npm_config_cache=/home/zhaishis/Projects/CODE/e7/.npm-cache npm_config_store_dir=/home/zhaishis/Projects/CODE/e7/.pnpm-store
timeout 280 npx tsc --noEmit -p tsconfig.json 2>&1 | grep error | head -6; echo tsc_web_done
rm -rf dist && NODE_OPTIONS=--max-old-space-size=6144 timeout 480 npx vite build 2>&1 | grep -E 'built|error' | head -2
cd /home/zhaishis/Projects/CODE/e7/deploy
export DOCKER_CONFIG=/home/zhaishis/Projects/CODE/e7/.docker-config
docker compose -f docker-compose.local.yml stop web >/dev/null 2>&1
docker compose -f docker-compose.local.yml up -d web 2>&1 | tail -1
