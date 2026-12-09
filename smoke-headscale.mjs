// e7 Headscale smoke: register our own control plane through @systembot, enable a channel
// with provider=headscale, fetch a bundle, register a real tailscale client with it, read the
// member list back from the Headscale API, kick one member (its client must lose the network,
// the other must not), then disable the room and check the cleanup.
//   HS_API_KEY=$(docker compose -f docker-compose.local.yml exec -T headscale /ko-app/headscale apikeys create --expiration 1d) node smoke-headscale.mjs
// Needs: stack up (api + headscale), image docker.io/tailscale/tailscale:latest for the client containers.
const API = "http://localhost:18080/api";
const HS = process.env.HS_URL ?? "http://127.0.0.1:18081/api/v1"; // control plane as seen from this host
const HS_IN_NETWORK = process.env.HS_LOGIN_IN_NETWORK ?? "http://headscale:8080"; // what client containers use
const NET = process.env.COMPOSE_NET ?? "deploy_default";
const SYS = "01K7E7E7E7E7E7E7E7E7E7E7E7";
const P = "E7Smoke!2026local";
const KEY = process.env.HS_API_KEY;
if (!KEY) { console.error("HS_API_KEY missing"); process.exit(2); }
const j = async (m, p, b, t) => {
  const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x.slice(0, 160); } return { status: r.status, data: d };
};
const hs = async (m, p, b) => {
  const r = await fetch(HS + p, { method: m, headers: { Authorization: "Bearer " + KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
  const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x.slice(0, 160); } return { status: r.status, data: d };
};
const sh = (cmd) => import("node:child_process").then(({ execSync }) => execSync(cmd, { stdio: ["ignore", "pipe", "pipe"] }).toString());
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
  if (!dm) throw new Error("no DM with systembot for " + tag);
  return { T, id: me._id, username: me.username, dm };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function sysMessages(u) {
  for (let i = 0; i < 8; i++) {
    const r = await j("GET", "/channels/" + u.dm + "/messages?limit=100", undefined, u.T);
    if (Array.isArray(r.data)) return r.data.filter((m) => m.author === SYS);
    await sleep(2000 * (i + 1)); // 429 from the ratelimiter: back off
  }
  return [];
}
async function bot(u, cmd, action, args) {
  const options = [{ name: "action", value: action }]; if (args !== undefined) options.push({ name: "args", value: args });
  // The DM easily holds >100 bot messages, so compare the newest message instead of counting.
  const before = (await sysMessages(u))[0]?._id;
  await j("POST", "/channels/" + u.dm + "/interactions", { type: 2, data: { id: cmd, name: cmd, options } }, u.T);
  for (let i = 0; i < 15; i++) { await sleep(1500); const msgs = await sysMessages(u); if (msgs[0]?._id && msgs[0]._id !== before) return msgs[0].content; }
  return "(no reply)";
}
// A real Tailscale client in a container, joined with the bundle's key + hostname.
async function client(name, authKey, hostname) {
  await sh(`docker rm -f ${name} >/dev/null 2>&1; docker run -d --name ${name} --network ${NET} -e TS_AUTHKEY=${authKey} -e TS_EXTRA_ARGS="--login-server=${HS_IN_NETWORK} --hostname=${hostname} --accept-routes=false --accept-dns=false" docker.io/tailscale/tailscale:latest >/dev/null`);
  for (let i = 0; i < 15; i++) {
    await sleep(2000);
    const out = await sh(`docker exec ${name} tailscale status --json 2>/dev/null || true`);
    try { const s = JSON.parse(out); if (s.BackendState === "Running") return s.Self.TailscaleIPs[0]; } catch {}
  }
  throw new Error(name + " never reached Running");
}

const out = {};
let nodeId;
let admin;
try {
admin = await user("p1boss");
const suffix = Math.floor(Math.random() * 90000 + 10000);
// 1. register the control plane (key is never echoed by the bot; the admin's own message keeps it)
out.node_add = (await bot(admin, "node", "add", `headscale http://headscale:8080 --api-key ${KEY} --name 本地Headscale${suffix} --region cn --login-server http://10.0.2.2:18081`)).split("\n")[0];
const list = await bot(admin, "node", "list");
const row = list.split("\n").find((l) => l.includes("本地Headscale" + suffix)) ?? "";
nodeId = row.match(/`([0-9A-Z]{26})`/)?.[1];
out.node_list_row = row.trim();
out.node_id = nodeId;
out.node_test = (await bot(admin, "node", "test", nodeId)).split("\n")[0];
out.nodes_api = (await j("GET", "/e7/nodes", undefined, admin.T)).data.filter((n) => n.type === "headscale").map((n) => n.name + ":" + n.health);

// 2. enable a channel with provider=headscale
const srv = (await j("POST", "/servers/create", { name: "HS冒烟" + suffix, description: null }, admin.T)).data;
const ch = (await j("POST", "/servers/" + srv.server._id + "/channels", { name: "开黑", type: "Text" }, admin.T)).data;
const en = await j("PUT", "/channels/" + ch._id + "/mesh", { provider: "headscale", region: "cn" }, admin.T);
out.enable = { status: en.status, mesh_status: en.data?.status, provider: en.data?.provider, node: en.data?.node?.name, notice_lines: en.data?.notice?.body?.length };
out.headscale_user = (await hs("GET", "/user")).data.users?.some((u) => u.name === "e7-room-" + ch._id.toLowerCase());
out.policy_has_room = ((await hs("GET", "/policy")).data.policy ?? "").includes("e7-room-" + ch._id.toLowerCase() + "@");

// 3. bundle for the admin, then a real client registers with it
const b = await j("PUT", "/channels/" + ch._id + "/mesh/bundle", { confirm: true }, admin.T);
const hsJoin = b.data?.headscale;
out.bundle = { status: b.status, provider: b.data?.provider, login_server: hsJoin?.login_server, key_prefix: hsJoin?.auth_key?.slice(0, 12), hostname: hsJoin?.hostname, expires_at: b.data?.expires_at, hostname_matches_user: hsJoin?.hostname === "e7-" + admin.id.toLowerCase() };
out.client_ip = await client("hs-smoke-1", hsJoin.auth_key, hsJoin.hostname);
await sleep(1500);
let info = await j("GET", "/channels/" + ch._id + "/mesh", undefined, admin.T);
out.info_after_register = { my_ip: info.data?.my_ip, members: info.data?.members?.map((m) => m.user_id.slice(-6) + ":" + m.state + ":" + m.virtual_ip) };

// 4. a second member joins; same-room traffic must work, the member list comes from the control plane
const guest = await user("hsguest" + suffix);
// invites live on channels: POST /channels/:id/invites -> { _id: <code> }
const inv = await j("POST", "/channels/" + ch._id + "/invites", {}, admin.T);
const invite = inv.data?._id;
const joined = await j("POST", "/invites/" + invite, {}, guest.T); // POST /invites/<code>
out.guest_join = inv.status + "/" + joined.status;
if (joined.status !== 200) out.guest_join_detail = JSON.stringify(joined.data).slice(0, 200);
const b2 = await j("PUT", "/channels/" + ch._id + "/mesh/bundle", { confirm: true }, guest.T);
out.guest_bundle = { status: b2.status, hostname: b2.data?.headscale?.hostname };
out.guest_ip = await client("hs-smoke-2", b2.data.headscale.auth_key, b2.data.headscale.hostname);
await sleep(2000);
out.ping_same_room = (await sh(`docker exec hs-smoke-1 tailscale ping -c 1 --timeout 5s ${out.guest_ip} 2>&1 || true`)).trim().split("\n").slice(-1)[0];
info = await j("GET", "/channels/" + ch._id + "/mesh", undefined, guest.T);
out.info_two_members = { my_ip: info.data?.my_ip, members: info.data?.members?.map((m) => m.user_id.slice(-6) + ":" + m.state + ":" + m.virtual_ip) };

// 4b. kick the guest: the control plane drops their node at once, the other member is untouched
const kick = await j("DELETE", "/channels/" + ch._id + "/mesh/members/" + guest.id, undefined, admin.T);
out.kick = { status: kick.status, can_manage: kick.data?.can_manage, members: kick.data?.members?.map((m) => m.user_id.slice(-6) + ":" + m.state) };
await sleep(5000);
// NeedsLogin is what a client whose node was deleted falls back to; keep the raw text so a surprise is visible.
out.client2_raw = (await sh("docker exec hs-smoke-2 tailscale status --json 2>&1 || true")).slice(0, 400);
// containerboot exits the client once its node is gone: "is not running" is a kick that worked.
out.client2_state_after_kick = /is not running/.test(out.client2_raw) ? "exited" : (JSON.parse(out.client2_raw || "{}").BackendState ?? out.client2_raw.slice(0, 80));
out.client1_state_after_kick = JSON.parse(await sh("docker exec hs-smoke-1 tailscale status --json 2>/dev/null || echo '{}'")).BackendState;
out.ping_after_kick = (await sh(`docker exec hs-smoke-1 tailscale ping -c 1 --timeout 5s ${out.guest_ip} 2>&1 || true`)).trim().split("\n").slice(-1)[0];

// 5. disable: control-plane user + ACL entry gone, clients lose the network
const dis = await j("DELETE", "/channels/" + ch._id + "/mesh", undefined, admin.T);
out.disable = dis.status;
out.user_gone = !(await hs("GET", "/user")).data.users?.some((u) => u.name === "e7-room-" + ch._id.toLowerCase());
out.policy_gone = !((await hs("GET", "/policy")).data.policy ?? "").includes("e7-room-" + ch._id.toLowerCase() + "@");
await sleep(3000);
out.client1_state = JSON.parse(await sh("docker exec hs-smoke-1 tailscale status --json 2>/dev/null || echo '{}'")).BackendState;
} catch (e) { out.error = String(e); }
try {
if (nodeId && process.env.KEEP_NODE !== "1") out.node_retire = (await bot(admin, "node", "retire", nodeId)).split("\n")[0];
} catch (e) { out.node_retire = "failed: " + String(e); }
if (false) { out.error = String(e); out.bundle_raw = typeof b !== "undefined" ? b : undefined; out.enable_raw = typeof en !== "undefined" ? en : undefined; }
for (const n of ["hs-smoke-1", "hs-smoke-2"]) await sh(`docker rm -f ${n} >/dev/null 2>&1`);
console.log(JSON.stringify(out, null, 1));
