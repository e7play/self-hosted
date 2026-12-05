// Smoke: PATCH /rooms/:id/members/@me {ip}
const API = "http://localhost:18080/api", P = "E7Smoke!2026local";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { status: r.status, body: await r.text() }; };
const T = JSON.parse((await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P })).body).token;
const rooms = JSON.parse((await j("GET", "/rooms", undefined, T)).body);
const room = rooms.find((r) => r.status === "active");
const other = room.members.find((m) => m.user_id !== room.owner_id)?.virtual_ip;
console.log("room", room.name, "mine:", room.members.find((m) => m.user_id === room.owner_id)?.virtual_ip, "other:", other);
console.log("bad subnet:", JSON.stringify(await j("PATCH", "/rooms/" + room.id + "/members/@me", { ip: "192.168.1.5" }, T)));
if (other) console.log("taken (" + other + "):", JSON.stringify(await j("PATCH", "/rooms/" + room.id + "/members/@me", { ip: other }, T)));
console.log("ok (.50):", (await j("PATCH", "/rooms/" + room.id + "/members/@me", { ip: "10.127.4.50" }, T)).status);
const b = JSON.parse((await j("GET", "/rooms/" + room.id + "/members/@me/join-bundle", undefined, T)).body);
console.log("bundle ip now:", b.easytier.ipv4);
console.log("restore (.2):", (await j("PATCH", "/rooms/" + room.id + "/members/@me", { ip: "10.127.4.2" }, T)).status);
