// Verify: typing "/runtime set …" and CLICKING the send button triggers the interaction with full args.
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api";
const SYS = "01K7E7E7E7E7E7E7E7E7E7E7E7";
(async () => {
  const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };
  const P = "E7Smoke!2026local", tag = Math.floor(Math.random() * 90000 + 10000), email = "btn_" + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const T = (await j("POST", "/auth/session/login", { email, password: P })).data.token;
  await j("POST", "/onboard/complete", { username: "btn" + tag }, T);
  await j("PUT", "/users/" + SYS + "/friend", {}, T);
  const dm = (await j("GET", "/users/dms", undefined, T)).data.find((c) => c.recipients?.includes(SYS))._id;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
  page.on("console", (m) => { if (m.type() === "error") console.log("[console.error]", m.text().slice(0, 200)); });
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', email); await page.fill('input[type="password"]', P);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2500); // let the client persist the session
  await page.goto("http://localhost:18080/channel/" + dm);
  try { await page.waitForSelector(".cm-content", { timeout: 20000 }); } catch (e) { await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/docs/img/pw-debug.png" }); console.log("url:", page.url()); throw e; }
  await page.waitForTimeout(1000);
  await page.$eval(".cm-content", (e) => e.focus());
  await page.keyboard.type("/runtime set easytier --platform linux-x86_64 --version 9.9.9 --url https://github.com/EasyTier/EasyTier/releases/download/v/x.zip --sha256 " + "c".repeat(64), { delay: 5 });
  await page.waitForTimeout(800);
  const reqP = page.waitForRequest((r) => r.url().includes("/interactions"), { timeout: 10000 }).catch(() => null);
  // click the send button (the IconButton whose symbol is "send")
  const send = page.locator('button:has([class*="material-symbols"]), button:has(span)').filter({ hasText: /^send$/ }).last();
  await send.click({ timeout: 10000 }).catch(async () => { await page.locator('text=send').last().click(); });
  const req = await reqP;
  console.log("interaction request:", req ? req.postData() : "(none)");
  const editor = await page.$eval(".cm-content", (e) => e.textContent);
  console.log("editor after click:", JSON.stringify(editor));
  await page.waitForTimeout(1500);
  const msgs = (await j("GET", "/channels/" + dm + "/messages?limit=100", undefined, T)).data;
  console.log("last bot reply:", JSON.stringify(msgs.find((m) => m.author === SYS)?.content ?? null));
  console.log("sent as plain message?", msgs.some((m) => m.author !== SYS && (m.content ?? "").startsWith("/runtime")));
  await browser.close();
})().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });