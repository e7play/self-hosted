// Verify the node picker in the create-channel modal actually populates and selects.
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api";
(async () => {
  const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
  const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000), email = "np" + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const T = (await j("POST", "/auth/session/login", { email, password: P })).data.token;
  await j("POST", "/onboard/complete", { username: "np" + tag }, T);
  const server = (await j("POST", "/servers/create", { name: "NP" + tag }, T)).data.server;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', email); await page.fill('input[type="password"]', P);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2500);
  await page.goto("http://localhost:18080/server/" + server._id);
  await page.waitForTimeout(2000);
  // open create-channel modal (click the + in the channel sidebar)
  const plus = page.getByText("add", { exact: true }).first();
  await page.keyboard.press("Escape").catch(() => {});
  const clicked = await plus.click({ timeout: 8000, force: true }).then(() => true).catch(() => false);
  if (!clicked) { console.log("could not find + button; dump:", (await page.locator("body").innerText()).slice(0, 200)); await browser.close(); return; }
  await page.waitForTimeout(2500);
  console.log("modal open?", await page.locator("text=Channel Name").count(), await page.locator("text=Create channel").count());
  // tick mesh checkbox
  const cb = page.locator('mdui-checkbox, input[type="checkbox"]').filter({ hasText: "组网房间" });
  const cb2 = page.getByText("组网房间").first();
  await cb2.click({ timeout: 6000 }).catch(() => console.log("checkbox click failed"));
  await page.waitForTimeout(2500); // loadNodes
  const html = await page.locator("form").innerText().catch(() => "");
  console.log("modal text contains 组网:", html.includes("组网房间"), "| 节点区域:", html.includes("节点区域"), "| 中继节点:", html.includes("中继节点"));
  console.log("modal snippet:", html.replace(/\n+/g, " | ").slice(0, 260));
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/docs/img/mesh-channel-form.png" });
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });