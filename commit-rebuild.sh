#!/usr/bin/env bash
# commit web, desktop, stoat, deploy; rebuild api image + desktop zips
cd /home/zhaishis/Projects/CODE/e7/web && git add -A && git commit -q -m 'feat(e7): mesh options - provider and node pickers in create-channel; mesh settings tab gains node list and runtime install button' && echo "web: $(git log -1 --format=%h)"
cd ../desktop && git add -A && git commit -q -m 'feat(sidecar): rooms:ensure IPC (download+verify runtime on demand)' && echo "desktop: $(git log -1 --format=%h)"
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npx electron-forge package --platform=win32 --arch=x64 2>&1 | grep -E 'FAILED|Error' | head -2
(cd out && rm -f make/zip/win32-x64/*.zip && zip -qr make/zip/win32-x64/e7-win32-x64-1.7.0-portable.zip e7-win32-x64)
npx electron-forge make --targets=zip 2>&1 | grep -E 'FAILED' | head -2
cp out/make/zip/linux/x64/e7-linux-x64-1.7.0.zip out/make/zip/win32-x64/e7-win32-x64-1.7.0-portable.zip ../dist/
cd ../stoat && git add -A crates && git commit -q -m 'feat(rooms): mesh stores provider; enable accepts provider+node_id; GET /e7/nodes' && echo "stoat: $(git log -1 --format=%h)"
cd ../deploy && export DOCKER_CONFIG=/home/zhaishis/Projects/CODE/e7/.docker-config
mkdir -p .image-context/bin && cp ../stoat/target/release/revolt-delta .image-context/bin/service && docker build -q -f Dockerfile.local -t e7/api:local .image-context >/dev/null && rm -rf .image-context
docker compose -f docker-compose.local.yml up -d api 2>&1 | tail -1
git add -A && git commit -q -m 'chore: api image with provider/node mesh api' && echo "deploy: $(git log -1 --format=%h)"
sleep 8
curl -s http://localhost:18080/api/e7/nodes | head -c 260; echo
ls -la ../dist/*.zip | awk '{print $5, $9}'
