#!/usr/bin/env bash
cd /home/zhaishis/Projects/CODE/e7/web/packages/client
timeout 280 npx tsc --noEmit -p tsconfig.json 2>&1 | grep error | head -8; echo tsc done
