// e2e: mesh header button / dialog / trust behaviour across a normal channel and two mesh channels.
// Usage: PLAYWRIGHT_BROWSERS_PATH=.scratch-pw node deploy/pw-mesh-switch.mjs   (PASS/FAIL per check, exit 1 on any FAIL)
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api", P = "E7Smoke!2026local";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };

let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) fails++; };

const tag = Math.floor(Math.random() * 90000 + 10000), email = "sw" + tag + "@163.com";
await j("POST", "/auth/account/create", { email, password: P });
const login = (await j("POST", "/auth/session/login", { email, password: P })).data;
const T = login.token, myId = String(login.user_id ?? login._id);
await j("POST", "/onboard/complete", { username: "sw" + tag }, T);
const server = (await j("POST", "/servers/create", { name: "Switch测试" + tag }, T)).data.server;
const mk = async (name) => (await j("POST", "/servers/" + server._id + "/channels", { name, type: "Text" }, T)).data;
const normal = await mk("普通"), a = await mk("组网A"), b = await mk("组网B");
// Pick an EasyTier relay explicitly: the region may list Tailscale (Headscale) nodes first, which the backend rejects for the default provider.
const easyNode = (((await j("GET", "/e7/nodes", undefined, T)).data) ?? []).find((n) => n.region === "cn" && n.type === "easytier");
for (const ch of [a, b]) { const en = await j("PUT", "/channels/" + ch._id + "/mesh", { provider: "easytier", region: "cn", node_id: easyNode?.id }, T); console.log("enable", ch.name, en.status, en.data?.status, en.data?.node?.name ?? en.data?.error ?? ""); }
console.log("server", server._id, "normal", normal._id, "A", a._id, "B", b._id);

const browser = await chromium.launch();
// Clipboard permissions: the member sidebar / dialog copy buttons are verified through the real clipboard.
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"] });
const page = await ctx.newPage();
// The app keeps the chosen language in IndexedDB (localforage, per-user store "@<userId>", key "locale").
// Seed zh-Hans before any app script runs so the whole run exercises the Chinese wording of the e7 strings.
await ctx.addInitScript(({ userId }) => {
  const store = "@" + userId;
  const open = (v) => new Promise((res, rej) => { const req = v ? indexedDB.open("localforage", v) : indexedDB.open("localforage"); req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store); }; req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result); });
  (async () => {
    try {
      let db = await open();
      if (!db.objectStoreNames.contains(store)) { const v = db.version; db.close(); db = await open(v + 1); }
      await new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).put({ lang: "zh-Hans", options: {} }, "locale"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      db.close();
    } catch { /* seeding is best-effort; the locale check below reports the outcome */ }
  })();
}, { userId: myId });
page.on("pageerror", (e) => { const s = String(e); if (!/addEventListener/.test(s)) console.log("[pageerror]", s.slice(0, 200)); }); // mdui checkbox firstUpdated noise is pre-existing
await page.goto("http://localhost:18080/login");
await page.fill('input[type="email"]', email); await page.fill('input[type="password"]', P);
await page.click('button[type="submit"]');
await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
await page.waitForTimeout(2000); // let the session token land in localStorage before the full navigation
await page.goto("http://localhost:18080/server/" + server._id + "/channel/" + a._id);
await page.waitForTimeout(2500);
for (let i = 0; i < 2; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(200); }
// Installed AFTER the app booted in browser mode (a native flag at boot would pull in the desktop titlebar).
// Pretends to be the desktop app: a rooms bridge whose sidecar goes online immediately on join.
// window.__mockRooms records what the sidecar was asked to do (joins / leaves / current state).
await page.evaluate(() => {
  const cbs = []; const m = (window.__mockRooms = { state: undefined, joins: [], leaves: 0 });
  const push = (s) => { m.state = s; cbs.forEach((cb) => cb(s)); };
  window.native = { rooms: {
    onStatus: (cb) => cbs.push(cb),
    join: async (bundle) => { const room = bundle?.easytier?.network_name?.replace(/^e7-room-/, ""); m.joins.push(room); push({ state: "online", room, virtualIp: bundle?.easytier?.ipv4?.split("/")[0], version: "mock" }); },
    leave: async () => { m.leaves++; push({ state: "idle" }); },
    portCheck: async () => ({ ssh: false, rdp: false }),
    status: async () => m.state,
  } };
});
await page.waitForTimeout(200);

const LAN = 'button:has(.material-symbols-outlined:text-is("lan"))';
const headerBtn = () => page.locator(LAN).first();
const btnVisible = async () => (await page.locator(LAN).count()) > 0 && (await headerBtn().isVisible());
const sidebarLink = (ch) => page.locator('a[href="/server/' + server._id + '/channel/' + ch._id + '"]').first();
const sidebarBadge = async (ch) => (await sidebarLink(ch).locator('.material-symbols-outlined:text-is("lan")').count()) > 0;
const gotoChannel = async (ch) => { await page.mouse.move(800, 760); await page.waitForTimeout(400); await sidebarLink(ch).click({ timeout: 5000 }).catch(async (e) => { console.log("[gotoChannel] click intercepted by #floating:", (await page.locator("#floating").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 160)); await sidebarLink(ch).click({ force: true }); }); await page.waitForTimeout(900); };
const DIALOG = "[data-e7-mesh-dialog]";
const dialogText = async () => (await page.locator(DIALOG).first().innerText().catch(() => "")).replace(/\s+/g, " ");
const closeDialog = async () => {
  await page.locator('#floating button:has(.material-symbols-outlined:text-is("close"))').last().click({ timeout: 5000 }).catch(() => page.keyboard.press("Escape"));
  await page.locator(DIALOG).first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
};
const openDialog = async () => { await headerBtn().click(); await page.locator(DIALOG).first().waitFor({ timeout: 5000 }); await page.waitForTimeout(500); };
const CHECKBOX = DIALOG + " mdui-checkbox";
const trustState = async () => page.locator(CHECKBOX).first().evaluate((el) => el.checked).catch(() => undefined);
const setTrust = async (value) => {
  for (let i = 0; i < 3 && (await trustState()) !== value; i++) {
    await page.locator(CHECKBOX).first().click({ timeout: 5000 }).catch(() => page.locator(CHECKBOX).first().evaluate((el) => el.click()));
    await page.waitForTimeout(300);
  }
};
// Sidecar truth from the mock: which channel's network is up right now.
const sessionOwner = async () => page.evaluate(() => { const s = window.__mockRooms.state; return s && s.state === "online" ? s.room : undefined; });
let txt;

console.log("sidebar channel links:", await page.locator('a[href*="/channel/"]').count(), "| url:", page.url());
console.log("--- scenario 1: button + badge follow the channel (client-side switches, no reload) ---");
await gotoChannel(a);
check("mesh channel A: header button visible", await btnVisible());
await headerBtn().hover(); await page.waitForTimeout(600);
const tip = (await page.locator("#floating").innerText().catch(() => "")).replace(/\s+/g, " ");
check("UI locale is zh-Hans (header tooltip in Chinese)", /组网/.test(tip) && !/Mesh network/.test(tip), tip.slice(0, 60));
await page.mouse.move(800, 760); await page.waitForTimeout(300);
check("sidebar badges: A and B badged, normal not", (await sidebarBadge(a)) && (await sidebarBadge(b)) && !(await sidebarBadge(normal)));
await gotoChannel(normal);
check("normal channel: header button hidden", !(await btnVisible()));
await gotoChannel(b);
check("mesh channel B: header button visible", await btnVisible());
await gotoChannel(a);
check("back to A: header button visible", await btnVisible());
await gotoChannel(normal);
check("normal channel again: header button hidden", !(await btnVisible()));
await gotoChannel(a);

console.log("--- scenario 3: untrusted channel = explicit confirmed join with the safety notice ---");
check("entering untrusted A did not auto-join and did not prompt", (await sessionOwner()) === undefined && (await page.locator(DIALOG).count()) === 0);
await openDialog();
const joinA = page.locator(DIALOG + ' button:has-text("我已了解风险，加入组网")');
txt = await dialogText();
check("A dialog: safety notice shown, not trusted", (await joinA.isVisible()) && /加入组网前请确认/.test(txt) && (await trustState()) === false);
await joinA.click(); await page.waitForTimeout(1200);
txt = await dialogText();
check("A dialog shows connected state", /状态：在线/.test(txt), txt.slice(0, 80));
await closeDialog();

console.log("--- scenario 3b: member sidebar lists mesh members with a copyable IP ---");
const MEMBERS = "[data-e7-mesh-members]";
const membersToggle = () => page.locator('button:has(.material-symbols-outlined:text-is("group"))').first();
if ((await page.locator(MEMBERS).count()) === 0) { await membersToggle().click(); await page.waitForTimeout(700); } // open "View members" if hidden
await page.locator(MEMBERS).first().waitFor({ timeout: 5000 }).catch(() => {});
const readClipboard = () => page.evaluate(() => navigator.clipboard.readText()).catch((e) => "ERR " + String(e).slice(0, 80));
const parkMouse = async () => { await page.mouse.move(20, 20); await page.waitForTimeout(400); }; // let hover tooltips close before the next click
const memberRow = page.locator('[data-e7-mesh-member="' + myId + '"]');
// The row prints the name only; the address lives on the copy button (tooltip + clipboard). Expected value: what the mock sidecar reported.
const ipText = String(await page.evaluate(() => window.__mockRooms?.state?.virtualIp ?? "")).trim();
const rowText = (await memberRow.innerText().catch(() => "")).replace(/\s+/g, " ");
check("A: member sidebar shows the mesh members block", (await page.locator(MEMBERS).count()) === 1 && /组网成员/.test(await page.locator(MEMBERS).first().innerText().catch(() => "")));
check("A: own member row shows the name + copy button only (no IP / state text)", (await memberRow.count()) === 1 && rowText.includes("sw" + tag) && /^\d+\.\d+\.\d+\.\d+$/.test(ipText) && !rowText.includes(ipText) && !/(在线|连接|离线)/.test(rowText) && (await memberRow.locator("[data-e7-mesh-ip]").count()) === 0 && (await memberRow.locator("[data-e7-copy-ip]").count()) === 1, rowText);
await memberRow.locator("[data-e7-copy-ip]").hover(); await page.waitForTimeout(500);
const copyTip = (await page.locator("#floating").innerText().catch(() => "")).replace(/\s+/g, " ");
check("A: copy button tooltip names the address", copyTip.includes(ipText), copyTip.slice(0, 60));
await page.mouse.move(20, 20); await page.waitForTimeout(400); // close the tooltip before clicking
await memberRow.locator("[data-e7-copy-ip]").click(); await page.waitForTimeout(400);
check("A: copy button flashes copied feedback", (await memberRow.locator('[data-e7-copy-ip="copied"]').count()) === 1);
await parkMouse();
let clip = await readClipboard();
check("A: sidebar copy button puts the IP on the clipboard", clip === ipText, clip);
await openDialog();
const dlgCopy = page.locator(DIALOG + " [data-e7-copy-ip]");
const dlgIp = ((await dialogText()).match(/\d+\.\d+\.\d+\.\d+/) || [])[0];
check("A dialog: connected row has a copy button next to the own IP", (await dlgCopy.count()) === 1 && dlgIp === ipText, dlgIp);
await dlgCopy.click(); await page.waitForTimeout(400);
await parkMouse();
clip = await readClipboard();
check("A dialog: copy button copies the own IP", clip === dlgIp, clip);
await closeDialog();
await gotoChannel(normal);
check("normal channel: no mesh members block rendered", (await page.locator(MEMBERS).count()) === 0);
await gotoChannel(b);
await page.locator(MEMBERS).first().waitFor({ timeout: 5000 }).catch(() => {});
check("B: block present but lists nobody (never joined B)", (await page.locator(MEMBERS).count()) === 1 && (await page.locator("[data-e7-mesh-member]").count()) === 0 && /组网成员 – 0/.test((await page.locator(MEMBERS).first().innerText()).replace(/\s+/g, " ")));
await gotoChannel(a);

console.log("--- scenario 4: trust is per channel, not per server ---");
await openDialog();
await setTrust(true);
check("A trusted from the connected view", (await trustState()) === true && (await page.locator(DIALOG).getAttribute("data-trusted")) === "1");
await closeDialog();
await gotoChannel(b);
await openDialog();
txt = await dialogText();
check("B (same server) is NOT trusted by A's checkbox", (await trustState()) === false && (await page.locator(DIALOG).getAttribute("data-trusted")) === "0");
check("B dialog still shows the safety notice and the switch warning", /加入组网前请确认/.test(txt) && /切换组网会断开当前连接/.test(txt) && /组网A/.test(txt));
await closeDialog();

console.log("--- scenario 5: entering a trusted channel joins automatically ---");
await gotoChannel(a);
await openDialog();
await page.locator(DIALOG + ' button:has-text("断开组网")').click(); await page.waitForTimeout(600);
txt = await dialogText();
check("explicit disconnect on A works", /加入组网/.test(txt) && !/状态：在线/.test(txt), txt.slice(0, 80));
await closeDialog();
check("staying on A after disconnect does not re-join", (await sessionOwner()) === undefined);
await gotoChannel(normal); await gotoChannel(a);
await openDialog();
txt = await dialogText();
check("re-entering trusted A auto-joined (no manual click, no prompt)", /状态：在线/.test(txt) && /加入组网前请确认/.test(txt) === false, txt.slice(0, 80));
await closeDialog();
check("sidecar was asked to join A exactly for A", (await sessionOwner()) === a._id.toLowerCase());

console.log("--- scenario 6: entering a trusted channel while connected elsewhere prompts before switching ---");
await gotoChannel(b);
await openDialog();
await setTrust(true);
check("B trusted too", (await trustState()) === true);
await closeDialog();
check("trusting B while on A did not switch anything", (await sessionOwner()) === a._id.toLowerCase());
await gotoChannel(normal); await gotoChannel(b);
await page.locator(DIALOG).first().waitFor({ timeout: 5000 }).catch(() => {});
txt = await dialogText();
check("entering B auto-opens the switch prompt (not a silent disconnect)", /切换组网会断开当前连接/.test(txt) && /组网A/.test(txt), txt.slice(0, 120));
check("sidecar still on A while the prompt is open", (await sessionOwner()) === a._id.toLowerCase());
const switchJoin = page.locator(DIALOG + ' button:has-text("断开 #组网A 并加入本频道")');
check("prompt offers an explicit confirm button", await switchJoin.isVisible(), (await page.locator(DIALOG + " button").allInnerTexts()).join(" | "));
await page.screenshot({ path: "/home/zhaishis/Projects/CODE/e7/docs/img/mesh-switch.png" });
await closeDialog();
check("closing the prompt keeps the current network (A)", (await sessionOwner()) === a._id.toLowerCase());
await gotoChannel(normal); await gotoChannel(b);
await page.locator(DIALOG).first().waitFor({ timeout: 5000 }).catch(() => {});
check("coming back via another channel asks again", (await page.locator(DIALOG).count()) === 1);
await page.locator(DIALOG + ' button:has-text("断开 #组网A 并加入本频道")').click(); await page.waitForTimeout(1500);
txt = await dialogText();
check("confirming switches: B is now the connected channel", /状态：在线/.test(txt) && (await sessionOwner()) === b._id.toLowerCase(), txt.slice(0, 80));
await closeDialog();
await gotoChannel(normal); await gotoChannel(a);
await page.locator(DIALOG).first().waitFor({ timeout: 5000 }).catch(() => {});
txt = await dialogText();
check("back on A: prompt names B as the network that would be dropped", /切换组网会断开当前连接/.test(txt) && /断开 #组网B 并加入本频道/.test(txt), txt.slice(0, 120));
await closeDialog();
await gotoChannel(normal);
await page.waitForTimeout(800);
check("entering a normal channel never prompts", (await page.locator(DIALOG).count()) === 0);

console.log("--- scenario 7: instance branding on /app + AGPL attribution in the settings sidebar ---");
await page.goto("http://localhost:18080/app"); // full navigation: the mock native bridge is gone, fresh app state
await page.locator("[data-e7-brand]").waitFor({ timeout: 15000 });
const brand = (await page.locator("[data-e7-brand]").innerText()).trim();
const homeText = (await page.locator("body").innerText()).replace(/\s+/g, " ");
check("/app: wordmark is the instance brand from /e7/config", brand === "E7 Play", brand);
check("/app: no Stoat donate card (links.donate unset), feedback card names the operator", !/(Donate to Stoat|向 Stoat 捐赠|Give feedback on Stoat|向 Stoat 提供反馈)/.test(homeText) && /向 Dynamic 提供反馈/.test(homeText), homeText.slice(0, 100));
await page.locator('a:has(.material-symbols-outlined:text-is("settings"))').first().click();
await page.locator(".settings_sidebar").waitFor({ timeout: 10000 });
await page.locator("[data-e7-agpl]").waitFor({ timeout: 5000 });
const side = (await page.locator(".settings_sidebar").innerText()).replace(/\s+/g, " ");
const rowsWithLinks = (await page.locator('.settings_sidebar a:has-text("捐赠"), .settings_sidebar a:has-text("源代码")').count());
check("settings sidebar: brand section title (rendered verbatim) + operator feedback entry, no Donate / Source Code rows without links", /E7 Play/.test(side) && !/E7 PLAY/.test(side) && /向 Dynamic 提供反馈/.test(side) && rowsWithLinks === 0, side.slice(0, 160) + " rows=" + rowsWithLinks);
const agplText = (await page.locator("[data-e7-agpl]").innerText()).replace(/\s+/g, " ");
check("settings sidebar: AGPL block (Powered by Stoat → upstream, license line, source note)", (await page.locator('[data-e7-agpl] a[href="https://github.com/stoatchat"]').count()) === 1 && /AGPL-3\.0 · © Stoat contributors/.test(agplText) && /本实例的源代码可向实例管理员索取/.test(agplText), agplText);
const agplAboveLogout = await page.evaluate(() => { const a = document.querySelector("[data-e7-agpl]"); const l = document.querySelector("[data-e7-logout]"); return !!(a && l) && (a.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0; });
const logoutText = (await page.locator("[data-e7-logout]").innerText()).replace(/\s+/g, " ").trim();
check("settings sidebar: AGPL block sits below the sections and above Log Out", agplAboveLogout && /登出/.test(logoutText), "order=" + agplAboveLogout + " logout=" + logoutText);
await page.locator('.settings_sidebar a:has-text("向 Dynamic 提供反馈")').click();
await page.locator("[data-e7-feedback-note]").waitFor({ timeout: 5000 });
const note = (await page.locator("[data-e7-feedback-note]").innerText()).trim();
check("feedback page: cards without a URL hidden, instance-admin note shown, no stoatchat card links", note === "如需提供反馈，请联系实例管理员。" && (await page.locator('a[href*="github.com/orgs/stoatchat"]').count()) === 0, note + " cards=" + (await page.locator('a[href*="github.com/orgs/stoatchat"]').count()));
console.log("--- scenario 8: logged-out pages carry no upstream (stoat.chat) links; legal footer hidden while links are unset (decoupling P0) ---");
{ // fresh context: no session, so /login stays on the login page
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p2 = await ctx2.newPage();
  await p2.goto("http://localhost:18080/login");
  await p2.waitForTimeout(2500);
  const upstream = await p2.locator('a[href*="stoat.chat"], a[href*="revolt.chat"], a[href*="github.com/stoatchat"], a[href*="ko-fi.com"]').count();
  const legalNav = await p2.locator('nav[aria-label="Legal"], nav[aria-label="Source"]').count();
  const upsell = await p2.locator("text=Download for desktop").count();
  check("login page: no stoat.chat / upstream links anywhere, legal footer + source icon hidden while links unset, no desktop upsell without links.download", upstream === 0 && legalNav === 0 && upsell === 0, "upstream=" + upstream + " legalNav=" + legalNav + " upsell=" + upsell);
  const cfg = (await j("GET", "/e7/config")).data;
  const cfgKeys = Object.keys(cfg?.links ?? {});
  const known = ["donate", "feedback", "feedback_features", "source", "powered_by", "terms", "privacy", "support", "legal", "download"];
  check("/e7/config: brand + links object; every served link key is one the client knows (incl. terms/privacy/support/legal/download)", typeof cfg?.brand?.name === "string" && typeof cfg?.brand?.operator === "string" && cfgKeys.every((k) => known.includes(k)), "brand=" + cfg?.brand?.name + " keys=" + cfgKeys.join(","));
  await ctx2.close();
}
await browser.close();
console.log(fails ? "RESULT: " + fails + " failed" : "RESULT: all passed");
process.exit(fails ? 1 : 0);
