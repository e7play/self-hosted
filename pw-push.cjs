const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["notifications"] });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (["error","warning"].includes(m.type())) console.log("[console." + m.type() + "]", m.text().slice(0, 300)); });
  page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 300)));
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', "p1boss@163.com"); await page.fill('input[type="password"]', "E7Smoke!2026local");
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2500);
  console.log("secure context:", await page.evaluate(() => isSecureContext), "| SW supported:", await page.evaluate(() => "serviceWorker" in navigator), "| push:", await page.evaluate(() => "PushManager" in window));
  console.log("permission:", await page.evaluate(() => Notification.permission));
  const regs = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope + " " + r.active?.state));
  console.log("registrations:", JSON.stringify(regs));
  const result = await page.evaluate(async () => {
    try {
      const reg = await navigator.serviceWorker.register("/serviceWorker.js", { scope: "/", type: "module" });
      return "ok " + reg.scope;
    } catch (e) { return "register failed: " + String(e); }
  });
  console.log("manual register:", result);
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
