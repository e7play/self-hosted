#!/usr/bin/env bash
# Run the Stoat services compiled in ../stoat/target/release on the host,
# against the infra started by docker compose -f docker-compose.local.yml.
set -euo pipefail
cd "$(dirname "$0")"
set -a; source secrets.env; set +a
export REVOLT__DATABASE__MONGODB=mongodb://127.0.0.1:27017
export REVOLT__REDIS__REDIS=redis://127.0.0.1:6379
# redis_kiss (used by revolt-presence) reads its own env var; the default redis://localhost
# resolves to ::1 first on this machine and the Docker port is IPv4-only.
export REDIS_URI=redis://127.0.0.1:6379
export REVOLT__RABBIT__HOST=127.0.0.1
export REVOLT__FILES__S3__ENDPOINT=http://127.0.0.1:19000
export REVOLT__FILES__S3__PATH_STYLE_BUCKETS=true
export REVOLT__API__LIVEKIT__NODES__WORLDWIDE__URL=http://127.0.0.1:7880
mkdir -p logs; : > logs/pids
for svc in database-redis-wait; do :; done
for svc in revolt-bonfire revolt-autumn revolt-january revolt-gifbox revolt-crond revolt-pushd revolt-voice-ingress revolt-delta; do
  bin="../stoat/target/release/$svc"
  [ -x "$bin" ] || { echo "missing $bin — run: cd ../stoat && cargo build --locked --release"; exit 1; }
  nohup "$bin" > "logs/$svc.log" 2>&1 &
  echo $! >> logs/pids
  echo "started $svc (pid $!)"
done