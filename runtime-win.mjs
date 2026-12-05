// Register the Windows EasyTier runtime through @systembot (admin = p1boss).
const API = "http://localhost:18080/api", P = "E7Smoke!2026local", SYS = "01K7E7E7E7E7E7E7E7E7E7E7E7";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
const T = JSON.parse((await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P })).body ?? "{}").token ?? (await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P })).data.token;
const login = await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P });
const token = login.data.token;
const dm = (await j("GET", "/users/dms", undefined, token)).data.find((c) => c.recipients?.includes(SYS))._id;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function bot(action, args) {
  const before = (await j("GET", "/channels/" + dm + "/messages?limit=100", undefined, token)).data.length;
  await j("POST", "/channels/" + dm + "/interactions", { type: 2, data: { id: "runtime", name: "runtime", options: [{ name: "action", value: action }, { name: "args", value: args }] } }, token);
  for (let i = 0; i < 8; i++) { await sleep(1200); const ms = (await j("GET", "/channels/" + dm + "/messages?limit=100", undefined, token)).data; if (ms.length > before) return ms[0].content; }
  return "(no reply)";
}
const url = "https://ghfast.top/https://github.com/EasyTier/EasyTier/releases/download/v2.6.4/easytier-windows-x86_64-v2.6.4.zip";
console.log(await bot("set", "easytier --platform win32-x86_64 --version 2.6.4 --url " + url + " --sha256 27af91e270e554709b048bd32327fefd2dfce5062ae1e8701af7550c6f525f84 --size 32657720 --kind zip"));
const manifest = await j("GET", "/e7/runtime/manifest?platform=win32-x86_64", undefined, token);
console.log("win32 manifest:", manifest.data.map((e) => e.platform + " " + e.version + " " + e.kind));
