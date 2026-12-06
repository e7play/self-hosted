# Caddy 可选片段

本目录整体挂载为 /etc/caddy/conf.d（只读），主 Caddyfile 末尾 `import /etc/caddy/conf.d/*.caddy` 会加载其中所有 *.caddy。

| 文件 | 作用 |
|---|---|
| headscale.caddy.example | 自建 Tailscale 控制面：https://hs.<域名> → headscale:8080。复制为 headscale.caddy 并改域名 |

改完片段：`./prod.sh restart caddy`。
