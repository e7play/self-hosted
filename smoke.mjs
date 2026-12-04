const API = "http://localhost:18080/api";
const j = async (method, path, body, token, raw, base = API) => {
  const r = await fetch(base + path, { method, headers: { ...(token ? { "x-session-token": token } : {}), ...(body && !raw ? { "Content-Type": "application/json" } : {}), ...(body ? { "Idempotency-Key": crypto.randomUUID() } : {}) }, body: body ? (raw ? body : JSON.stringify(body)) : undefined });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  if (!r.ok) throw new Error(method + " " + path + " -> " + r.status + " " + text.slice(0, 160));
  return data;
};
const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000), email = "smoke" + tag + "@163.com";
await j("POST", "/auth/account/create", { email, password: P });
const { token } = await j("POST", "/auth/session/login", { email, password: P });
const me = await j("POST", "/onboard/complete", { username: "smoke" + tag }, token);
const server = await j("POST", "/servers/create", { name: "E7 本地测试服", description: "自编译验证" }, token);
const sid = server.server._id;
const ch = await j("POST", "/servers/" + sid + "/channels", { type: "Text", name: "smoke", description: null }, token);
const msg = await j("POST", "/channels/" + ch._id + "/messages", { content: "hello from self-compiled stoat ✅" }, token);
// upload a small file to autumn (exercises S3 / MinIO path-style config)
const form = new FormData(); form.append("file", new Blob([Buffer.from("e7")], { type: "text/plain" }), "e7.txt");
const up = await j("POST", "/attachments", form, token, true, "http://localhost:18080/autumn");
const png = new FormData(); png.append("file", new Blob([Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64")], { type: "image/png" }), "a.png");
const avatar = await j("POST", "/avatars", png, token, true, "http://localhost:18080/autumn");
const me2 = await j("PATCH", "/users/@me", { avatar: avatar.id }, token);
const served = await fetch("http://localhost:18080/autumn/avatars/" + avatar.id + "/" + (me2.avatar?.filename ?? "x")).then(r => r.status);
const msgs = await j("GET", "/channels/" + ch._id + "/messages?limit=5", undefined, token);
console.log(JSON.stringify({ user: me.username, server: sid, channel: ch._id, message: msg.content, messages_in_channel: msgs.length, upload: up, avatar_set: !!me2.avatar, avatar_served_http: served }));
console.log("LOGIN=" + JSON.stringify({ email, password: P }));