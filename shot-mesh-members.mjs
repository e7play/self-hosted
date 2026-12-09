// Dev helper: screenshot of the mesh member rows in the channel sidebar (one online member with a long name).
// Usage: PLAYWRIGHT_BROWSERS_PATH=.scratch-pw node deploy/shot-mesh-members.mjs   → deploy/mesh-members.png
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api", P = "E7Smoke!2026local";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };

const tag = Math.floor(Math.random() * 90000 + 10000), email = "shot" + tag + "@163.com";
await j("POST", "/auth/account/create", { email, password: P });
const login = (await j("POST", "/auth/session/login", { email, password: P })).data;
const T = login.token, myId = String(login.user_id ?? login._id);
await j("POST", "/onboard/complete", { username: "这是一段很长的游戏昵称" + tag }, T);
const server = (await j("POST", "/servers/create", { name: "截图" + tag }, T)).data.server;
const a = (await j("POST", "/servers/" + server._id + "/channels", { name: "开黑房", type: "Text" }, T)).data;
const easyNode = (((await j("GET", "/e7/nodes", undefined, T)).data) ?? []).find((n) => n.region === "cn" && n.type === "easytier");
await j("PUT", "/channels/" + a._id + "/mesh", { provider: "easytier", region: "cn", node_id: easyNode?.id }, T);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"] });
await ctx.addInitScript(({ userId }) => {
  const store = "@" + userId;
  const open = (v) => new Promise((res, rej) => { const req = v ? indexedDB.open("localforage", v) : indexedDB.open("localforage"); req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store); }; req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result); });
  (async () => { try { let db = await open(); if (!db.objectStoreNames.contains(store)) { const v = db.version; db.close(); db = open(v + 1); } db = await db; await new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).put({ lang: "zh-Hans", options: {} }, "locale"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch {} })();
}, { userId: myId });
const page = await ctx.newPage();
await page.goto("http://localhost:18080/login");
await page.fill('input[type="email"]', email); await page.fill('input[type="password"]', P);
await page.click('button[type="submit"]');
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
await page.waitForTimeout(2000);
await page.goto("http://localhost:18080/server/" + server._id + "/channel/" + a._id);
await page.waitForTimeout(2500);
for (let i = 0; i < 2; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(200); }
await page.evaluate(() => {
  const cbs = []; const m = (window.__mockRooms = { state: undefined });
  const push = (s) => { m.state = s; cbs.forEach((cb) => cb(s)); };
  window.native = { rooms: {
    onStatus: (cb) => cbs.push(cb),
    join: async (bundle) => push({ state: "online", virtualIp: bundle?.easytier?.ipv4?.split("/")[0], version: "mock" }),
    leave: async () => push({ state: "idle" }),
    portCheck: async () => ({ ssh: false, rdp: false }),
    status: async () => m.state,
  } };
});
await page.waitForTimeout(200);
const LAN = 'button:has(.material-symbols-outlined:text-is("lan"))';
await page.locator(LAN).first().click();
await page.locator("[data-e7-mesh-dialog]").first().waitFor({ timeout: 5000 });
await page.locator('[data-e7-mesh-dialog] button:has-text("加入组网")').click();
await page.waitForTimeout(1500);
await page.keyboard.press("Escape"); await page.waitForTimeout(400);
const MEMBERS = "[data-e7-mesh-members]";
if ((await page.locator(MEMBERS).count()) === 0) { await page.locator('button:has(.material-symbols-outlined:text-is("group"))').first().click(); await page.waitForTimeout(700); }
await page.locator(MEMBERS).first().waitFor({ timeout: 5000 });
await page.locator("[data-e7-copy-ip]").first().hover(); await page.waitForTimeout(600);
const box = await page.locator(MEMBERS).first().boundingBox();
await page.screenshot({ path: "deploy/mesh-members.png", clip: { x: Math.max(0, box.x - 8), y: Math.max(0, box.y - 8), width: Math.min(1280 - box.x + 8, box.width + 16), height: 140 } });
console.log("row text:", JSON.stringify((await page.locator("[data-e7-mesh-member]").first().innerText()).replace(/\s+/g, " ")), "→ deploy/mesh-members.png");
await browser.close();
