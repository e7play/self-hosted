#!/usr/bin/env bash
cd /home/zhaishis/Projects/CODE/e7/web/packages/client
sed -i 's/fontSize: "14px"/"font-size": "14px"/g; s/borderRadius: "6px"/"border-radius": "6px"/g' components/modal/modals/CreateChannel.tsx
timeout 280 npx tsc --noEmit -p tsconfig.json 2>&1 | grep error | head -4; echo tsc done
export npm_config_cache=/home/zhaishis/Projects/CODE/e7/.npm-cache npm_config_store_dir=/home/zhaishis/Projects/CODE/e7/.pnpm-store
rm -rf dist && NODE_OPTIONS=--max-old-space-size=6144 timeout 480 npx vite build 2>&1 | grep -E '✓ built|✗|error' | head -2
