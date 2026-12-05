// Reproduce the MeshBridge 400: GET /channels/:id/mesh as a normal member vs non-member.
const API = "http://localhost:18080/api", P = "E7Smoke!2026local";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, text: await r.text() }; };
const J = (x) => { try { return JSON.parse(x.text); } catch { return undefined; } };
const tag = Math.floor(Math.random() * 90000 + 10000), email = "rp" + tag + "@163.com";
await j("POST", "/auth/account/create", { email, password: P });
const T = J(await j("POST", "/auth/session/login", { email, password: P })).token;
await j("POST", "/onboard/complete", { username: "rp" + tag }, T);
const s = J(await j("POST", "/servers/create", { name: "RP" + tag }, T));
const ch = J(await j("POST", "/servers/" + s.server._id + "/channels", { name: "general2", type: "Text" }, T))._id;
console.log("no mesh yet:", (await j("GET", "/channels/" + ch + "/mesh", undefined, T)).status);
const en = await j("PUT", "/channels/" + ch + "/mesh", { provider: "easytier", region: "cn" }, T);
console.log("enable:", en.status, en.text.slice(0, 120));
console.log("with mesh, member:", (await j("GET", "/channels/" + ch + "/mesh", undefined, T)).status);
// stranger (not in server) — this is what the 400/403 might be
const email2 = "rp2_" + tag + "@163.com";
await j("POST", "/auth/account/create", { email: email2, password: P });
const T2 = J(await j("POST", "/auth/session/login", { email: email2, password: P })).token;
await j("POST", "/onboard/complete", { username: "rp2" + tag }, T2);
const stranger = await j("GET", "/channels/" + ch + "/mesh", undefined, T2);
console.log("stranger:", stranger.status, stranger.text.slice(0, 140));
// and the user's channel id from the log
const owner = J(await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P })).token;
const theirs = await j("GET", "/channels/01M923GKVBYTY26SSYNWNJH7G2/mesh", undefined, owner);
console.log("user's channel as p1boss:", theirs.status, theirs.text.slice(0, 200));
