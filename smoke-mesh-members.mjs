// Smoke the mesh member management API: kick / ban / unban, server-level kick + ban hooks,
// and the typed heartbeat errors the client acts on. Needs the local stack (localhost:18080).
// Usage: node deploy/smoke-mesh-members.mjs   (PASS/FAIL per check, exit 1 on any FAIL)
const API = "http://localhost:18080/api", P = "E7Smoke!2026local";
// Every /channels/<id>/... call shares one rate-limit bucket; a smoke that fires dozens of them
// in a row gets 429s a real client (one heartbeat per 30 s) never sees — wait those out.
const j = async (m, p, b, t, attempt = 0) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const out = { status: r.status, body: await r.text() }; if (r.status === 429 && attempt < 3) { await new Promise((res) => setTimeout(res, (JSON.parse(out.body).retry_after ?? 2000) + 300)); return j(m, p, b, t, attempt + 1); } return out; };
const J = (x) => { try { return JSON.parse(x.body); } catch { return undefined; } };
const type = (x) => J(x)?.type ?? J(x)?.error ?? x.body.slice(0, 60);
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) fails++; };
const tag = Math.floor(Math.random() * 90000 + 10000);
const user = async (name) => {
  const email = name + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const login = J(await j("POST", "/auth/session/login", { email, password: P }));
  const token = login.token, id = String(login.user_id ?? login._id);
  await j("POST", "/onboard/complete", { username: name + tag }, token);
  return { token, id, name: name + tag };
};

const A = await user("own"), B = await user("mem");
const created = J(await j("POST", "/servers/create", { name: "Kick测试" + tag }, A.token));
const server = created?.server ?? created;
const ch = J(await j("POST", "/servers/" + server._id + "/channels", { name: "开黑", type: "Text" }, A.token));
const easyNode = (J(await j("GET", "/e7/nodes", undefined, A.token)) ?? []).find((n) => n.region === "cn" && n.type === "easytier");
const en = await j("PUT", "/channels/" + ch._id + "/mesh", { provider: "easytier", region: "cn", node_id: easyNode?.id }, A.token);
console.log("server", server._id, "channel", ch._id, "enable", en.status, J(en)?.node?.name);
const M = "/channels/" + ch._id + "/mesh";
const invite = J(await j("POST", M.replace("/mesh", "/invites"), undefined, A.token));
check("B joins the server through an invite", (await j("POST", "/invites/" + invite._id, undefined, B.token)).status === 200);

const beat = (u, state = "online") => j("PUT", M + "/heartbeat", { state, virtual_ip: "10.127.0.9" }, u.token);
const bundle = (u) => j("PUT", M + "/bundle", { confirm: true }, u.token);
const members = async (u) => (J(await j("GET", M, undefined, u.token))?.members ?? []).map((m) => m.user_id.slice(-5) + ":" + m.state).join(",");

check("B joins the mesh", (await bundle(B)).status === 200 && (await beat(B)).status === 200);
let info = J(await j("GET", M, undefined, A.token));
check("owner sees B and can_manage", info?.can_manage === true && info.members.some((m) => m.user_id === B.id && m.state === "online"), await members(A));
check("B cannot manage", J(await j("GET", M, undefined, B.token))?.can_manage === false);
check("B cannot kick the owner", (await j("DELETE", M + "/members/" + A.id, undefined, B.token)).status === 403);
check("owner cannot kick themselves", (await j("DELETE", M + "/members/" + A.id, undefined, A.token)).status === 400);

console.log("--- kick ---");
const kick = await j("DELETE", M + "/members/" + B.id, undefined, A.token);
check("kick answers with the refreshed info, B gone", kick.status === 200 && !J(kick)?.members?.some((m) => m.user_id === B.id), await members(A));
let hb = await beat(B);
check("B's heartbeat is refused with MeshKicked", hb.status === 403 && type(hb) === "MeshKicked", type(hb));
check("kicked B may join again", (await bundle(B)).status === 200 && (await beat(B)).status === 200);

console.log("--- ban / unban ---");
const ban = await j("PUT", M + "/members/" + B.id + "/ban", { minutes: 10 }, A.token);
const banned = J(ban)?.members?.find((m) => m.user_id === B.id);
check("ban answers with B marked banned + until", ban.status === 200 && banned?.state === "banned" && !!banned?.banned_until, banned?.state + " " + (banned?.banned_until ?? ""));
hb = await beat(B);
check("B's heartbeat is refused with MeshBanned", hb.status === 403 && type(hb) === "MeshBanned", type(hb));
const bb = await bundle(B);
check("B cannot fetch a bundle while banned", bb.status === 403 && type(bb) === "MeshBanned", type(bb));
check("B (not a manager) does not see the banned entry", !(J(await j("GET", M, undefined, B.token))?.members ?? []).some((m) => m.user_id === B.id), await members(B));
check("unban lifts it: bundle works again", (await j("DELETE", M + "/members/" + B.id + "/ban", undefined, A.token)).status === 200 && (await bundle(B)).status === 200);
const perm = await j("PUT", M + "/members/" + B.id + "/ban", {}, A.token);
check("ban without minutes = permanent", J(perm)?.members?.find((m) => m.user_id === B.id)?.banned_until !== undefined && J(perm)?.members?.find((m) => m.user_id === B.id)?.state === "banned");
await j("DELETE", M + "/members/" + B.id + "/ban", undefined, A.token);
await beat(B);

console.log("--- server-level kick / ban hooks ---");
const kicked = await j("DELETE", "/servers/" + server._id + "/members/" + B.id, undefined, A.token);
hb = await beat(B);
check("server kick detaches B: heartbeat NotServerMember", kicked.status === 204 && hb.status === 403 && type(hb) === "NotServerMember", kicked.status + " " + type(hb));
check("B is off the member list", !(J(await j("GET", M, undefined, A.token))?.members ?? []).some((m) => m.user_id === B.id), await members(A));
check("B rejoins the server and the mesh", (await j("POST", "/invites/" + invite._id, undefined, B.token)).status === 200 && (await bundle(B)).status === 200 && (await beat(B)).status === 200);
const bannedSrv = await j("PUT", "/servers/" + server._id + "/bans/" + B.id, { reason: "smoke" }, A.token);
hb = await beat(B);
check("server ban detaches B: heartbeat NotServerMember", bannedSrv.status === 200 && hb.status === 403 && type(hb) === "NotServerMember", bannedSrv.status + " " + type(hb));

console.log("--- disable / delete ---");
check("disable ends the mesh", (await j("DELETE", M, undefined, A.token)).status === 200);
hb = await beat(A);
check("heartbeat after disable is MeshUnavailable", hb.status === 404 && type(hb) === "MeshUnavailable", hb.status + " " + type(hb));
await j("PUT", M, { provider: "easytier", region: "cn", node_id: easyNode?.id }, A.token);
await bundle(A); await beat(A);
check("channel delete succeeds", (await j("DELETE", "/channels/" + ch._id, undefined, A.token)).status === 204);
console.log("channel id for the db check:", ch._id);

console.log(fails ? "RESULT: " + fails + " FAILED" : "RESULT: all passed");
process.exit(fails ? 1 : 0);
