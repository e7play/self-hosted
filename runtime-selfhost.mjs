// Point both EasyTier runtime entries at our self-hosted copies (served by Caddy at /runtime/).
const API = "http://localhost:18080/api", P = "E7Smoke!2026local", SYS = "01K7E7E7E7E7E7E7E7E7E7E7E7";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
const token = (await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P })).data.token;
const dm = (await j("GET", "/users/dms", undefined, token)).data.find((c) => c.recipients?.includes(SYS))._id;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function bot(args) {
  const before = (await j("GET", "/channels/" + dm + "/messages?limit=100", undefined, token)).data.length;
  await j("POST", "/channels/" + dm + "/interactions", { type: 2, data: { id: "runtime", name: "runtime", options: [{ name: "action", value: "set" }, { name: "args", value: args }] } }, token);
  for (let i = 0; i < 8; i++) { await sleep(1200); const ms = (await j("GET", "/channels/" + dm + "/messages?limit=100", undefined, token)).data; if (ms.length > before) return ms[0].content; }
  return "(no reply)";
}
const base = "http://localhost:18080/runtime/";
console.log(await bot("easytier --platform win32-x86_64 --version 2.6.4 --url " + base + "easytier-windows-x86_64-v2.6.4.zip --sha256 27af91e270e554709b048bd32327fefd2dfce5062ae1e8701af7550c6f525f84 --size 32657720 --kind zip"));
console.log(await bot("easytier --platform linux-x86_64 --version 2.6.4 --url " + base + "easytier-linux-x86_64-v2.6.4.zip --sha256 61b659eaedba658fa66fe47d17e1426cdd77e5d02fa15fed447bb4357c09dfd6 --size 25506523 --kind zip"));
console.log((await bot("list")).split("\n").slice(1).map((l) => l.split("|").slice(1, 4).join("|")).join(" ; "));
