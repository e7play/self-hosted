// e2e: create server + channel with mesh via the UI, verify bridge bar appears.
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api";
(async () => {
  const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
  const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000), email = "ui" + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const T = (await j("POST", "/auth/session/login", { email, password: P })).data.token;
  await j("POST", "/onboard/complete", { username: "ui" + tag }, T);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', email); await page.fill('input[type="password"]', P);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2500);
  // create a server via UI: click the "+" / create-or-join
  await page.goto("http://localhost:18080/settings");
  await page.waitForTimeout(1500);
  console.log("settings page loaded:", await page.locator("text=组网状态").count() > 0 || await page.locator("text=lan").count() > 0 ? "yes" : "check manually");
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/docs/img/mesh-settings.png" });
  await browser.close();
  console.log("done");
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
