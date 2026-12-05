// Reproduce: does clicking anything in the join flow close the room?
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api";
(async () => {
  const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
  const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000);
  // owner creates a public room
  const TO = (await j("POST", "/auth/session/login", { email: "p1boss@163.com", password: P })).data.token;
  const room = (await j("POST", "/rooms", { name: "关闭复现" + tag, region: "cn", scope: { type: "public" }, max_members: 8 }, TO)).data;
  console.log("room:", room.id);
  // a second user joins the room in the browser and clicks 加入组网
  const email = "cb" + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const TU = (await j("POST", "/auth/session/login", { email, password: P })).data.token;
  await j("POST", "/onboard/complete", { username: "cb" + tag }, TU);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ permissions: ["notifications"] });
  const page = await ctx.newPage();
  let sawDelete = false;
  page.on("request", (req) => { if (req.method() === "DELETE" && /\/rooms\/[0-9A-Z]/.test(req.url())) { sawDelete = true; console.log("[NET] DELETE", req.url()); } });
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', email); await page.fill('input[type="password"]', P);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2000);
  await page.goto("http://localhost:18080/rooms/" + room.id);
  await page.waitForSelector("text=加入房间", { timeout: 15000 });
  await page.click("text=加入房间");
  await page.waitForTimeout(1500);
  await page.click("text=加入组网");
  await page.waitForTimeout(2000);
  const st = (await j("GET", "/rooms/" + room.id, undefined, TU)).data.status;
  console.log("non-owner flow: room status =", st, "| DELETE sent:", sawDelete);
  // owner flow
  const page2 = await ctx.newPage();
  await page2.goto("http://localhost:18080/login");
  await page2.fill('input[type="email"]', "p1boss@163.com"); await page2.fill('input[type="password"]', P);
  await page2.click('button[type="submit"]');
  await page2.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page2.waitForTimeout(2000);
  await page2.goto("http://localhost:18080/rooms/" + room.id);
  await page2.waitForSelector("text=加入组网", { timeout: 15000 });
  sawDelete = false;
  await page2.click("text=加入组网");
  await page2.waitForTimeout(2000);
  const st2 = (await j("GET", "/rooms/" + room.id, undefined, TO)).data.status;
  console.log("owner flow: room status =", st2, "| DELETE sent:", sawDelete);
  console.log("buttons visible to owner:", JSON.stringify(await page2.locator("button:visible").allInnerTexts()));
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
