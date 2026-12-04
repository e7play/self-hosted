// P1 step 2 smoke: admin via env E7_ADMINS, nodes through @systembot, rooms API.
// Admin account is fixed so E7_ADMINS can point at it.
const API = "http://localhost:18080/api";
const SYS = "01K7E7E7E7E7E7E7E7E7E7E7E7";
const P = "E7Smoke!2026local";
const j = async (m, p, b, t) => {
  const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x.slice(0, 120); } return { status: r.status, data: d };
};
async function user(tag) {
  const email = tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const T = (await j("POST", "/auth/session/login", { email, password: P })).data.token;
  const hello = await j("GET", "/onboard/hello", undefined, T);
  let me = (await j("GET", "/users/@me", undefined, T)).data;
  if (hello.data.onboarding) me = (await j("POST", "/onboard/complete", { username: tag + "user" }, T)).data;
  await j("PUT", "/users/" + SYS + "/friend", {}, T);
  const findDm = async () => (await j("GET", "/users/dms", undefined, T)).data.find((c) => c.recipients?.includes(SYS))?._id;
  let dm = await findDm();
  if (!dm) { await j("PUT", "/users/" + SYS + "/dm", {}, T); dm = await findDm(); }
  if (!dm) throw new Error("no DM with systembot for " + tag + " me=" + JSON.stringify(me).slice(0, 80));
  return { T, id: me._id, username: me.username, dm };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function sysMessages(u) {
  for (let i = 0; i < 6; i++) {
    const r = await j("GET", "/channels/" + u.dm + "/messages?limit=100", undefined, u.T);
    if (Array.isArray(r.data)) return r.data.filter((m) => m.author === SYS);
    if (r.status !== 429) { console.error("messages:", r.status, JSON.stringify(r.data).slice(0, 120)); return []; }
    await sleep(1500 * (i + 1));
  }
  return [];
}
async function bot(u, cmd, action, args) {
  const options = [{ name: "action", value: action }]; if (args !== undefined) options.push({ name: "args", value: args });
  const before = (await sysMessages(u)).length;
  const r = await j("POST", "/channels/" + u.dm + "/interactions", { type: 2, data: { id: cmd, name: cmd, options } }, u.T);
  for (let i = 0; i < 8; i++) {
    await sleep(1200);
    const msgs = await sysMessages(u);
    if (msgs.length > before) return { status: r.status, reply: msgs[0].content };
  }
  return { status: r.status, reply: "(no reply) " + JSON.stringify(r.data).slice(0, 120) };
}
const mode = process.argv[2] ?? "setup";
if (mode === "setup") {
  const admin = await user("p1boss");
  // Fresh player each run (community-node quota is 3 per user).
const player = await user("p1player" + Math.floor(Math.random() * 90000 + 10000));
  console.log("ADMIN_ID=" + admin.id);
  console.log("PLAYER_ID=" + player.id);
  process.exit(0);
}
const admin = await user("p1boss");
// Fresh player each run (community-node quota is 3 per user).
const player = await user("p1player" + Math.floor(Math.random() * 90000 + 10000));
const out = {};
out.node_add = (await bot(admin, "node", "add", "easytier udp://127.0.0.1:11010 tcp://127.0.0.1:11011 --name 本地测试632 --region cn")).reply.split("\n")[0];
const list = (await bot(admin, "node", "list")).reply;
const nodeId = list.match(/\x60([0-9A-Z]{26})\x60/)?.[1];
out.node_list_has_row = /本地测试/.test(list); out.node_id = nodeId;
out.node_test = (await bot(admin, "node", "test", nodeId)).reply.split("\n")[0];
out.runtime_set = (await bot(admin, "runtime", "set", "easytier --platform linux-x86_64 --version 2.6.4 --url https://github.com/EasyTier/EasyTier/releases/download/v2.6.4/easytier-linux-x86_64-v2.6.4.zip --sha256 " + "a".repeat(64) + " --kind zip")).reply;
out.runtime_list = /2\.6\.4/.test((await bot(admin, "runtime", "list")).reply);
out.player_node_add_denied = (await bot(player, "node", "add", "easytier udp://1.1.1.1:11010 --name x --region cn")).reply;
const offer = await bot(player, "node", "offer", "udp://127.0.0.1:11010 --name 玩家节点32 --region cn");
out.offer_reply = offer.reply; out.offer_pending = /待审核/.test(offer.reply) && /easytier-core --network-name e7-node-/.test(offer.reply);
const offerId = offer.reply.match(/ID：\x60([0-9A-Z]{26})\x60/)?.[1];
out.approve_requires_test = /test/.test((await bot(admin, "node", "approve", offerId)).reply);
out.runtime_bad_url = (await bot(admin, "runtime", "set", "easytier --platform linux-x86_64 --version 1 --url https://evil.example/a.zip --sha256 " + "b".repeat(64))).reply;

// rooms
const created = await j("POST", "/rooms", { name: "帕鲁开黑", description: "一起挖矿", game: "Palworld", region: "cn", scope: { type: "public" }, max_members: 8 }, admin.T);
out.room_create = created.status; const room = created.data; out.room = { id: room.id, subnet_node: room.node?.name, members: room.members?.length, ip: room.members?.[0]?.virtual_ip };
const pub = await j("GET", "/rooms/public", undefined, player.T); out.public_listed = pub.data.some((r) => r.id === room.id);
const joined = await j("PUT", "/rooms/" + room.id + "/members/@me", {}, player.T); out.join = joined.status; out.join_members = joined.data.members?.length;
const bundle = await j("GET", "/rooms/" + room.id + "/members/@me/join-bundle", undefined, player.T); out.bundle = { status: bundle.status, name: bundle.data.easytier?.network_name, ip: bundle.data.easytier?.ipv4, peers: bundle.data.easytier?.peers, hostname: bundle.data.easytier?.hostname };
const hb = await j("PUT", "/rooms/" + room.id + "/members/@me/heartbeat", { state: "online", virtual_ip: "10.127.0.3", peers: [{ user: admin.id, via: "direct", rtt_ms: 28 }] }, player.T); out.heartbeat = hb.status;
const mine = await j("GET", "/rooms", undefined, player.T); out.mine_listed = mine.data.some((r) => r.id === room.id);
out.room_bot_list = /帕鲁开黑/.test((await bot(player, "room", "list")).reply);
const closed = await j("DELETE", "/rooms/" + room.id, undefined, admin.T); out.close = closed.status;
const again = await j("POST", "/rooms", { name: "第二间", region: "cn", scope: { type: "public" }, max_members: 4 }, admin.T); out.subnet_reused = again.data.members?.[0]?.virtual_ip === room.members?.[0]?.virtual_ip;
out.manifest = (await j("GET", "/e7/runtime/manifest?platform=linux-x86_64", undefined, player.T)).data.length;
console.log(JSON.stringify(out, null, 1));