#!/usr/bin/env bash
# Bundle the generated config so it can be unpacked next to the compose file on a remote host
# (Dokploy: /etc/dokploy/compose/<project>/<compose-app>/). Run generate_config.sh first.
#   ./make-config-bundle.sh            # → e7-config.tar.gz (Revolt.toml stoat.json secrets.env e7.env .env.web livekit.yml Caddyfile caddy/ headscale/ assets/ runtime/)
set -euo pipefail
cd "$(dirname "$0")"
for f in Revolt.toml stoat.json secrets.env .env.web livekit.yml Caddyfile; do
  [ -f "$f" ] || { echo "missing $f — run ./generate_config.sh 你的域名 first"; exit 1; }
done
[ -f e7.env ] || echo "e7.env missing — create it (E7_SECRET_KEY / E7_ADMINS …, see docs/deployment.md §4.5)"
# Dokploy/Traefik terminates TLS: Caddy must serve plain :80 only
grep -q '^HOSTNAME=:80' .env.web || echo "note: .env.web has HOSTNAME other than ':80'; for Dokploy/Traefik set HOSTNAME=:80"
tar czf e7-config.tar.gz Revolt.toml stoat.json secrets.env e7.env .env.web livekit.yml Caddyfile caddy headscale assets runtime 2>/dev/null || \
  tar czf e7-config.tar.gz Revolt.toml stoat.json secrets.env e7.env .env.web livekit.yml Caddyfile caddy headscale
echo "wrote $(pwd)/e7-config.tar.gz — unpack in the compose directory: tar xzf e7-config.tar.gz -C /etc/dokploy/compose/<project>/<app>/"
