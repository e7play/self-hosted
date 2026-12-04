// Reproduce the slash-command flow in a real browser and capture the request.
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api";
const SYS = "01K7E7E7E7E7E7E7E7E7E7E7E7";
(async () => {
  const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
  const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000), email = "pw_" + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const T = (await j("POST", "/auth/session/login", { email, password: P })).data.token;
  await j("POST", "/onboard/complete", { username: "pwtester" + tag }, T);
  await j("PUT", "/users/" + SYS + "/friend", {}, T);
  const dm = (await j("GET", "/users/dms", undefined, T)).data.find((c) => c.recipients?.includes(SYS))._id;

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("console", (m) => { if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 160)); });
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', P);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/.pw-after-login.png" });
  await page.goto("http://localhost:18080/channel/" + dm);
  await page.waitForSelector(".cm-content", { timeout: 20000 });
  await page.click(".cm-content");
  await page.keyboard.type("/");
  await page.waitForSelector(".cm-tooltip-autocomplete", { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/.pw-slash-1.png" });
  const options = await page.$$eval(".cm-tooltip-autocomplete li", (els) => els.map((e) => e.textContent.trim()));
  console.log("completions:", JSON.stringify(options));
  await page.keyboard.press("Enter"); // accept first completion -> "/help "
  await page.waitForTimeout(300);
  const text = await page.$eval(".cm-content", (e) => e.textContent);
  console.log("editor text after accept:", JSON.stringify(text));
  const reqP = page.waitForRequest((r) => r.url().includes("/interactions"), { timeout: 10000 }).catch(() => null);
  const resP = page.waitForResponse((r) => r.url().includes("/interactions"), { timeout: 10000 }).catch(() => null);
  await page.keyboard.press("Enter"); // send
  const req = await reqP; const res = await resP;
  if (req) console.log("request body:", req.postData(), "| content-type:", req.headers()["content-type"]);
  if (res) console.log("response:", res.status());
  await page.waitForTimeout(1200);
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/.pw-slash-2.png" });
  const last = await page.$$eval("text=可用命令", (els) => els.length);
  console.log("bot reply visible:", last > 0);

  // second flow: /node with an argument
  await page.keyboard.press("Escape");
  await page.$eval(".cm-content", (e) => e.focus()); await page.keyboard.type("/node");
  await page.waitForSelector(".cm-tooltip-autocomplete", { timeout: 10000 });
  await page.keyboard.press("Enter");            // -> "/node "
  await page.waitForTimeout(400);
  const hint = await page.$$eval("div", (els) => els.map((e) => e.textContent).filter((t) => t && t.includes("<action")));
  console.log("hint bar:", JSON.stringify(hint[0] ?? null));
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/docs/img/slash-args-hint.png" });
  await page.keyboard.type("st");
  await page.waitForSelector(".cm-tooltip-autocomplete", { timeout: 10000 });
  await page.waitForTimeout(300);
  const argOpts = await page.$$eval(".cm-tooltip-autocomplete li", (els) => els.map((e) => e.textContent.trim()));
  console.log("argument completions:", JSON.stringify(argOpts));
  await page.keyboard.press("Enter");            // -> "/node status "
  console.log("editor text:", JSON.stringify(await page.$eval(".cm-content", (e) => e.textContent)));
  const req2 = page.waitForRequest((r) => r.url().includes("/interactions"), { timeout: 10000 }).catch(() => null);
  await page.keyboard.press("Enter");            // send
  const rq = await req2; console.log("request body:", rq && rq.postData());
  await page.waitForTimeout(1200);
  console.log("node reply visible:", (await page.$$eval("text=IF2", (els) => els.length)) > 0);
  await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/docs/img/slash-args-reply.png" });
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });