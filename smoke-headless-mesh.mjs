// Smoke the headless mesh member (deploy/e7-mesh-join.mjs) end to end:
// a bot joins an EasyTier channel from a plain Node process (no desktop app), serves HTTP on
// its virtual IP, a second member running in a container reaches it THROUGH the mesh, the
// address is announced in the channel, and a kick takes it down cleanly.
// Needs: stack up, docker (archlinux:base), and an EasyTier runtime with file caps for this
// user — the desktop app's ~/.e7/runtime/easytier/<ver> has them after its first join.
//   node deploy/smoke-headless-mesh.mjs      (PASS/FAIL per check, exit 1 on any FAIL)
import { createRequire } from "node:module";
import { spawn, execSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const API = "http://localhost:18080/api", P = "E7Smoke!2026local", PORT = 18090;
const j = async (m, p, b, t, kind = "x-session-token") => {
  const r = await fetch(API + p, { method: m, headers: { ...(t ? { [kind]: t } : {}), ...(b ? { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x.slice(0, 160); } return { status: r.status, data: d };
};
let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) fails++; };
const sh = (cmd) => { try { return execSync(cmd, { stdio: ["ignore", "pipe", "pipe"], timeout: 60_000 }).toString(); } catch (e) { return ((e.stdout || "") + (e.stderr || "")).toString(); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Math.floor(Math.random() * 90000 + 10000);
const user = async (name) => {
  const email = name + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const login = (await j("POST", "/auth/session/login", { email, password: P })).data;
  const token = login.token, id = String(login.user_id ?? login._id);
  await j("POST", "/onboard/complete", { username: name + tag }, token);
  return { token, id };
};

// the desktop app's EasyTier runtime, with the file caps its first join set up
const findCore = (dir) => { if (!fs.existsSync(dir)) return; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) { const h = findCore(f); if (h) return h; } else if (e.name === "easytier-core") return f; } };
const CORE = findCore(path.join(os.homedir(), ".e7", "runtime", "easytier"));
const caps = CORE ? sh(`getcap "${CORE}"`) : "";
if (!CORE || !/cap_net_admin/.test(caps)) { console.log("SKIP: no easytier-core with cap_net_admin under ~/.e7/runtime (join once with the desktop app first)"); process.exit(0); }
const runtimeDir = path.dirname(CORE);
const CORE_IN_CONTAINER = "/et/" + path.relative(runtimeDir, CORE);
console.log("runtime:", CORE, caps.trim());

const A = await user("hown");
const server = (await j("POST", "/servers/create", { name: "无头冒烟" + tag }, A.token)).data.server;
const ch = (await j("POST", "/servers/" + server._id + "/channels", { name: "开黑", type: "Text" }, A.token)).data;
const easyNode = (((await j("GET", "/e7/nodes", undefined, A.token)).data) ?? []).find((n) => n.region === "cn" && n.type === "easytier");
const en = await j("PUT", "/channels/" + ch._id + "/mesh", { provider: "easytier", region: "cn", node_id: easyNode?.id }, A.token);
console.log("server", server._id, "channel", ch._id, "enable", en.status, en.data?.node?.name);

// a bot account for the headless member, added to the server
const created = (await j("POST", "/bots/create", { name: "mcbot" + tag }, A.token)).data;
const bot = created.bot ?? created;
const invited = await j("POST", "/bots/" + bot._id + "/invite", { server: server._id }, A.token);
check("bot created (token) and invited to the server", !!bot.token && (invited.status === 204 || invited.status === 200), "token " + (bot.token ? "yes" : "NO") + ", invite " + invited.status + " " + JSON.stringify(invited.data).slice(0, 60));
const B = await user("hmemb");
const invite = (await j("POST", "/channels/" + ch._id + "/invites", undefined, A.token)).data?._id;
await j("POST", "/invites/" + invite, undefined, B.token);

// the headless member
const out = [];
const child = spawn("node", ["deploy/e7-mesh-join.mjs"], {
  env: { ...process.env, E7_API: API, E7_TOKEN: bot.token, E7_TOKEN_KIND: "bot", E7_CHANNEL: ch._id, E7_RUNTIME_DIR: "/tmp/e7-mesh-join-rt-" + tag, E7_EASYTIER_CORE: CORE, E7_ANNOUNCE: "1", E7_ANNOUNCE_PORT: String(PORT), E7_WS: "auto" },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => out.push(d.toString()));
child.stderr.on("data", (d) => out.push(d.toString()));
const exited = new Promise((r) => child.on("exit", (code, sig) => r({ code, sig })));
let botIp;
for (let i = 0; i < 60 && !botIp; i++) { await sleep(1000); botIp = out.join("").match(/ONLINE easytier (\d+\.\d+\.\d+\.\d+)/)?.[1]; }
check("headless member joined and reported its virtual IP", !!botIp, out.join("").split("\n").slice(-2).join(" | ").slice(0, 160));
if (!botIp) { child.kill("SIGKILL"); console.log(out.join("")); process.exit(1); }
let served_close = () => {};
const cleanup = async () => { child.kill("SIGTERM"); served_close(); await docker("rm -f e7-headless-b >/dev/null"); };
process.on("SIGTERM", () => void cleanup().then(() => process.exit(1)));
process.on("SIGINT", () => void cleanup().then(() => process.exit(1)));

// it serves HTTP on that IP only
const served = http.createServer((req, res) => res.end("hello from the headless member\n"));
await new Promise((r) => served.listen(PORT, botIp, r));
served_close = () => served.close();
check("service bound to the virtual IP is up locally", await fetch(`http://${botIp}:${PORT}/`).then((r) => r.text()).catch(() => "") === "hello from the headless member\n");
check("safety: subnet pre-flight passed and the route guard is armed", /subnet check ok/.test(out.join("")) && /route guard armed on \S+: only 10\.\d+\.\d+\.0\/24/.test(out.join("")), out.join("").match(/(subnet check ok[^\n]*|route guard armed[^\n]*)/g)?.join(" | ").slice(0, 160));
if (process.env.QUICK) {
  // QUICK: no container member — just prove the safety net + a clean stop
  child.kill("SIGTERM");
  const r = await Promise.race([exited, sleep(20000).then(() => ({ code: "timeout" }))]);
  check("SIGTERM: offline heartbeat + core stopped, exit 0", r.code === 0 && /stopped/.test(out.join("")), `exit ${r.code}`);
  // by exact process name: a -f pattern would match this very shell's command line
  const cores = sh("pgrep -xc easytier-core || true").trim();
  check("no easytier-core left behind", cores === "" || cores === "0", "cores: " + cores);
  served_close();
  console.log(fails ? "RESULT: " + fails + " FAILED" : "RESULT: all passed (quick)");
  process.exit(fails ? 1 : 0);
}

// a second member, in a container with its own netns, reaches it through the mesh
const bb = (await j("PUT", "/channels/" + ch._id + "/mesh/bundle", { confirm: true }, B.token)).data?.easytier;
const docker = (args) => sh(`docker ${args} 2>&1`);
await docker(`rm -f e7-headless-b >/dev/null; docker run -d --name e7-headless-b --cap-add NET_ADMIN --device /dev/net/tun -v "${runtimeDir}:/et:ro" archlinux:base ${CORE_IN_CONTAINER} --network-name ${bb.network_name} --network-secret ${bb.network_secret} --hostname ${bb.hostname} --ipv4 ${bb.ipv4} ${(bb.peers ?? []).map((p) => "--peers " + p).join(" ")}`);
// bash's /dev/tcp as the probe, bounded: an unreachable peer must never block the run.
const get = () => docker(`exec e7-headless-b timeout 8 bash -c 'exec 3<>/dev/tcp/${botIp}/${PORT} || exit 9; printf "GET / HTTP/1.0\\r\\n\\r\\n" >&3; cat <&3'`);
let through = "";
// the first peer link through the relay can take minutes (observed ~3 min container -> host)
for (let i = 0; i < 80 && !/hello from the headless member/.test(through); i++) { await sleep(3000); through = get(); }
check("another member reaches the service THROUGH the mesh (container -> virtual IP)", /hello from the headless member/.test(through), through.trim().split("\n").slice(-1)[0]?.slice(0, 100));

const info = await j("GET", "/channels/" + ch._id + "/mesh", undefined, A.token);
check("member list shows the bot and B online with addresses", [bot._id, B.id].every((id) => info.data?.members?.some((m) => m.user_id === id && m.state === "online" && m.virtual_ip)), info.data?.members?.map((m) => m.user_id.slice(-5) + ":" + m.state + ":" + m.virtual_ip).join(","));
await sleep(1500);
const msgs = (await j("GET", "/channels/" + ch._id + "/messages?limit=5", undefined, A.token)).data;
check("the address was announced in the channel", JSON.stringify(msgs).includes(`${botIp}:${PORT}`), JSON.stringify(msgs).slice(0, 0) + (Array.isArray(msgs) ? msgs[0]?.content : JSON.stringify(msgs)).slice(0, 80));

// kick: the headless member stops by itself (push or heartbeat), the service goes away
const kick = await j("DELETE", "/channels/" + ch._id + "/mesh/members/" + bot._id, undefined, A.token);
const t0 = Date.now();
const result = await Promise.race([exited, sleep(45000).then(() => ({ code: "timeout" }))]);
check("kick takes the headless member down (exit 0, <=45 s)", kick.status === 200 && result.code === 0, `exit ${result.code} after ${((Date.now() - t0) / 1000).toFixed(1)}s, log: ${out.join("").match(/membership ended[^\n]*/)?.[0] ?? "(no 'membership ended' line)"}`);
served.close();
await docker("rm -f e7-headless-b >/dev/null");
if (child.exitCode === null) child.kill("SIGTERM");
console.log(fails ? "RESULT: " + fails + " FAILED" : "RESULT: all passed");
process.exit(fails ? 1 : 0);
