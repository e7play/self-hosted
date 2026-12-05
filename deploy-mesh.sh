#!/bin/bash
cd /home/zhaishis/Projects/CODE/e7/web/packages/client
export npm_config_cache=/home/zhaishis/Projects/CODE/e7/.npm-cache npm_config_store_dir=/home/zhaishis/Projects/CODE/e7/.pnpm-store
timeout 280 npx tsc --noEmit -p tsconfig.json 2>&1 | grep error | head -6; echo tsc_done
rm -rf dist && NODE_OPTIONS=--max-old-space-size=6144 timeout 480 npx vite build 2>&1 | grep -E 'built|error' | head -2
cd /home/zhaishis/Projects/CODE/e7/deploy
export DOCKER_CONFIG=/home/zhaishis/Projects/CODE/e7/.docker-config
mkdir -p .image-context/bin && cp ../stoat/target/release/revolt-delta .image-context/bin/service && docker build -q -f Dockerfile.local -t e7/api:local .image-context >/dev/null && rm -rf .image-context
docker compose -f docker-compose.local.yml up -d api web 2>&1 | tail -2
sleep 10
cd /home/zhaishis/Projects/CODE/e7 && git add -A && git commit -q -m 'fix(rooms): mesh info returns 200 disabled for un-enabled channels; MeshBridge offers an enable button on old channels' && echo root: $(git log -1 --format=%h)
cd web && git add -A && git commit -q -m 'feat(e7): MeshBridge enable button for channels without mesh' && echo web: $(git log -1 --format=%h)
cd ../deploy && git add -A && git commit -q -m 'chore: scripts' && echo deploy: $(git log -1 --format=%h)