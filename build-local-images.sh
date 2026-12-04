#!/usr/bin/env bash
# Package host-compiled Stoat binaries (../stoat/target/release) as e7/*:local images.
# Names follow the upstream compose services so docker-compose.local.yml can swap them in.
set -euo pipefail
cd "$(dirname "$0")"
services="api:revolt-delta events:revolt-bonfire file-server:revolt-autumn proxy:revolt-january gifbox:revolt-gifbox crond:revolt-crond pushd:revolt-pushd voice-ingress:revolt-voice-ingress"
ctx=.image-context; rm -rf "$ctx"; mkdir -p "$ctx/bin"
for pair in $services; do
  name="${pair%%:*}"; bin="${pair##*:}"
  src="../stoat/target/release/$bin"
  [ -x "$src" ] || { echo "missing $src"; exit 1; }
  rm -f "$ctx/bin/"*; cp "$src" "$ctx/bin/service"
  docker build -q -f Dockerfile.local -t "e7/$name:local" "$ctx" >/dev/null && echo "built e7/$name:local ($bin)"
done
rm -rf "$ctx"
