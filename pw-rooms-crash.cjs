const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => console.log("[pageerror]", e.stack ? e.stack.split("\n").slice(0, 6).join(" | ") : String(e)));
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', "p1boss@163.com"); await page.fill('input[type="password"]', "E7Smoke!2026local");
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2500);
  await page.goto("http://localhost:18080/rooms");
  await page.waitForSelector("text=我的房间", { timeout: 20000 });
  await page.waitForTimeout(1000);
  const buttons = await page.locator("header button, [class*=Header] button, button").evaluateAll((els) => els.map((e) => (e.textContent || "").trim()).filter((t) => t.length < 12).slice(0, 30));
  console.log("buttons:", JSON.stringify(buttons));
  const add = page.locator('button').filter({ hasText: /^add$/ });
  console.log("add buttons:", await add.count());
  if (await add.count()) { await add.first().click(); await page.waitForTimeout(1500); console.log("dialog text:", JSON.stringify((await page.locator("body").innerText()).slice(0, 200))); }
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
