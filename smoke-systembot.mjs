// e7 IF1 smoke: systembot provisioning, friend auto-accept, slash commands, reserved names.
const API = "http://localhost:18080/api";
// @systembot lives on upstream's system account since fe9dc288 (revolt_models::v0::SYSTEM_USER_ID).
const SYS = "00000000000000000000000000";
const j = async (method, path, body, token) => {
  const r = await fetch(API + path, { method, headers: { ...(token ? { "x-session-token": token } : {}), ...(body ? { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
};
const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000), email = "if1_" + tag + "@163.com";
const results = {};
await j("POST", "/auth/account/create", { email, password: P });
const { data: login } = await j("POST", "/auth/session/login", { email, password: P });
const T = login.token;
const me = (await j("POST", "/onboard/complete", { username: "if1tester" + tag }, T)).data;

const sys = await j("GET", "/users/" + SYS, undefined, T);
results.systembot_exists = sys.status === 200 && sys.data.bot !== undefined && sys.data.display_name;

const fr = await j("PUT", "/users/" + SYS + "/friend", {}, T);
results.friend_auto_accepted = fr.status === 200 && fr.data.relationship === "Friend";

const dms = await j("GET", "/users/dms", undefined, T);
const dm = dms.data.find((c) => c.channel_type === "DirectMessage" && c.recipients?.includes(SYS));
results.dm_channel = !!dm; results.dm_id = dm?._id;
let msgs = await j("GET", "/channels/" + dm._id + "/messages?limit=10", undefined, T);
results.welcome_message = msgs.data.some((m) => m.author === SYS && /管家/.test(m.content ?? ""));

const cmds = await j("GET", "/bots/" + SYS + "/commands", undefined, T);
results.commands = (cmds.data ?? []).map((c) => "/" + c.name);

const help = await j("POST", "/channels/" + dm._id + "/interactions", { type: 2, data: { id: "help", name: "help", options: [] } }, T);
results.help_status = help.status;
const node = await j("POST", "/channels/" + dm._id + "/interactions", { type: 2, data: { id: "node", name: "node", options: [{ name: "action", value: "status" }] } }, T);
results.node_status = node.status;
msgs = await j("GET", "/channels/" + dm._id + "/messages?limit=10", undefined, T);
results.bot_replies = msgs.data.filter((m) => m.author === SYS).map((m) => (m.content ?? "").split("\n")[0]);

// reserved names
const r1 = await j("POST", "/bots/create", { name: "systemadmin" }, T);
const r2 = await j("POST", "/bots/create", { name: "Sys_Tem" }, T);
const r3 = await j("POST", "/bots/create", { name: "helperbot" + tag }, T);
results.reserved_systemadmin = r1.status + " " + (r1.data.type ?? "");
results.reserved_sys_tem = r2.status + " " + (r2.data.type ?? "");
results.allowed_helperbot = r3.status;
results.helperbot_shape = r3.status === 200 ? Object.keys(r3.data).join(",") + ":" + (r3.data.bot?._id ?? r3.data.bot?.id ?? "") : "";
const bid = r3.data?.bot?._id ?? r3.data?.bot?.id;
if (bid) await j("DELETE", "/bots/" + bid, undefined, T);

// interactions outside the systembot DM must be rejected
const srv = (await j("POST", "/servers/create", { name: "if1", description: null }, T)).data;
const ch = (await j("POST", "/servers/" + srv.server._id + "/channels", { type: "Text", name: "t", description: null }, T)).data;
const outside = await j("POST", "/channels/" + ch._id + "/interactions", { type: 2, data: { id: "help", name: "help", options: [] } }, T);
results.outside_dm = outside.status + " " + (outside.data.type ?? "");

console.log(JSON.stringify(results, null, 1));
console.log("LOGIN=" + JSON.stringify({ email, password: P }));