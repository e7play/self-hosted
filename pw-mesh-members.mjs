// e2e: mesh member management — the member card (kick / ban / unban) and the kicked
// client's own reaction (heartbeat refused -> sidecar stopped; banned -> cannot re-join).
// Two real browser contexts (owner A, member B), zh-Hans, mocked desktop sidecar.
// Usage: PLAYWRIGHT_BROWSERS_PATH=.scratch-pw node deploy/pw-mesh-members.mjs   (PASS/FAIL per check, exit 1 on any FAIL)
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("/home/zhaishis/Projects/CODE/e7/web/node_modules/.pnpm/playwright@1.64.1/node_modules/playwright");
const API = "http://localhost:18080/api", P = "E7Smoke!2026local";
const j = async (m, p, b, t) => { const r = await fetch(API + p, { method: m, headers: { ...(t ? { "x-session-token": t } : {}), ...(b ? { "Content-Type": "application/json" } : {}) }, body: b ? JSON.stringify(b) : undefined }); const x = await r.text(); let d; try { d = JSON.parse(x); } catch { d = x; } return { status: r.status, data: d }; };

let fails = 0;
const check = (name, ok, extra = "") => { console.log((ok ? "PASS " : "FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) fails++; };

const tag = Math.floor(Math.random() * 90000 + 10000);
const user = async (name) => {
  const email = name + tag + "@163.com";
  await j("POST", "/auth/account/create", { email, password: P });
  const login = (await j("POST", "/auth/session/login", { email, password: P })).data;
  const token = login.token, id = String(login.user_id ?? login._id);
  await j("POST", "/onboard/complete", { username: name + tag }, token);
  return { email, token, id, name: name + tag };
};
const A = await user("mma"), B = await user("mmb");
const server = (await j("POST", "/servers/create", { name: "成员管理" + tag }, A.token)).data.server;
const ch = (await j("POST", "/servers/" + server._id + "/channels", { name: "开黑", type: "Text" }, A.token)).data;
const easyNode = (((await j("GET", "/e7/nodes", undefined, A.token)).data) ?? []).find((n) => n.region === "cn" && n.type === "easytier");
const en = await j("PUT", "/channels/" + ch._id + "/mesh", { provider: "easytier", region: "cn", node_id: easyNode?.id }, A.token);
console.log("server", server._id, "channel", ch._id, "enable", en.status, en.data?.node?.name);
const invite = (await j("POST", "/channels/" + ch._id + "/invites", undefined, A.token)).data;
check("B joins the server", (await j("POST", "/invites/" + invite._id, undefined, B.token)).status === 200);
const M = "/channels/" + ch._id + "/mesh";
const membersOf = async (t) => ((await j("GET", M, undefined, t)).data?.members ?? []).map((m) => m.user_id.slice(-5) + ":" + m.state).join(",");

const browser = await chromium.launch();
const ctx = async (u) => {
  const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read", "clipboard-write"] });
  await c.addInitScript(({ userId }) => {
    const store = "@" + userId;
    const open = (v) => new Promise((res, rej) => { const req = v ? indexedDB.open("localforage", v) : indexedDB.open("localforage"); req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store); }; req.onerror = () => rej(req.error); req.onsuccess = () => res(req.result); });
    (async () => { try { let db = await open(); if (!db.objectStoreNames.contains(store)) { const v = db.version; db.close(); db = await open(v + 1); } db = await db; await new Promise((res, rej) => { const tx = db.transaction(store, "readwrite"); tx.objectStore(store).put({ lang: "zh-Hans", options: {} }, "locale"); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); db.close(); } catch {} })();
  }, { userId: u.id });
  const page = await c.newPage();
  page.on("pageerror", (e) => { const s = String(e); if (!/addEventListener/.test(s)) console.log("[pageerror]", s.slice(0, 200)); });
  await page.goto("http://localhost:18080/login");
  await page.fill('input[type="email"]', u.email); await page.fill('input[type="password"]', P);
  await page.click('button[type="submit"]');
  await page.waitForURL((x) => !x.pathname.startsWith("/login"), { timeout: 20000 });
  await page.waitForTimeout(2000);
  await page.goto("http://localhost:18080/server/" + server._id + "/channel/" + ch._id);
  await page.waitForTimeout(2500);
  for (let i = 0; i < 2; i++) { await page.keyboard.press("Escape"); await page.waitForTimeout(200); }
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
  return page;
};
const LAN = 'button:has(.material-symbols-outlined:text-is("lan"))';
const DIALOG = "[data-e7-mesh-dialog]";
const openDialog = async (page) => { await page.locator(LAN).first().click(); await page.locator(DIALOG).first().waitFor({ timeout: 5000 }); await page.waitForTimeout(400); };
const closeDialog = async (page) => { await page.keyboard.press("Escape"); await page.locator(DIALOG).first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300); };
const joinViaDialog = async (page) => { await openDialog(page); await page.locator(DIALOG + ' button:has-text("加入组网")').first().click(); await page.waitForTimeout(1200); await closeDialog(page); };
const mock = (page) => page.evaluate(() => ({ state: window.__mockRooms.state?.state, leaves: window.__mockRooms.leaves, joins: window.__mockRooms.joins.length }));
const MEMBERS = "[data-e7-mesh-members]";
const row = (page, id) => page.locator('[data-e7-mesh-member="' + id + '"]');
const openMembers = async (page) => { if ((await page.locator(MEMBERS).count()) === 0) { await page.locator('button:has(.material-symbols-outlined:text-is("group"))').first().click(); await page.waitForTimeout(700); } await page.locator(MEMBERS).first().waitFor({ timeout: 5000 }).catch(() => {}); };
const CARD = "[data-e7-mesh-card]";

const pageA = await ctx(A), pageB = await ctx(B);
await joinViaDialog(pageA); await joinViaDialog(pageB);
await pageA.waitForTimeout(600);
await openMembers(pageA);
check("both online in A's list", /.*:online,.*:online/.test(await membersOf(A.token)), await membersOf(A.token));
const card = pageA.locator(CARD);

console.log("--- scenario 1: the member card ---");
await row(pageA, B.id).click(); await card.waitFor({ timeout: 3000 });
check("owner's card for B: manages, kick + 5 ban lengths, no lift button", (await card.getAttribute("data-can-manage")) === "1" && (await card.locator('button:has-text("踢出组网")').count()) === 1 && (await pageA.locator("[data-e7-mesh-ban-choices] button").count()) === 5 && (await card.locator('button:has-text("解除禁止")').count()) === 0, (await card.innerText()).replace(/\s+/g, " ").slice(0, 120));
await openMembers(pageB);
await row(pageB, A.id).click(); await pageB.locator(CARD).waitFor({ timeout: 3000 });
check("member's card for A: info + view profile only", (await pageB.locator(CARD).getAttribute("data-can-manage")) === "0" && (await pageB.locator(CARD + ' button:has-text("查看资料")').count()) === 1 && (await pageB.locator(CARD + ' button:has-text("踢出组网")').count()) === 0);
await pageB.keyboard.press("Escape"); await pageA.keyboard.press("Escape"); await pageA.waitForTimeout(300);

console.log("--- scenario 2: kick from the card ---");
const before = await mock(pageB);
await row(pageA, B.id).click(); await card.waitFor({ timeout: 3000 });
await card.locator('button:has-text("踢出组网")').click(); await pageA.waitForTimeout(300);
check("kick asks for confirmation", (await pageA.locator('[data-e7-mesh-confirm="kick"]').count()) === 1);
await pageA.locator('[data-e7-mesh-confirm="kick"]').click(); await pageA.waitForTimeout(900);
check("B is gone from A's list", !(await membersOf(A.token)).includes(B.id.slice(-5)), await membersOf(A.token));
let waited = 0; const t0 = Date.now();
while (Date.now() - t0 < 8000) { if ((await mock(pageB)).leaves > before.leaves) break; await pageB.waitForTimeout(1000); }
const afterKick = await mock(pageB);
check("B's client stops its sidecar on MeshMembershipEnded (<8 s; heartbeat is only the fallback)", afterKick.leaves === before.leaves + 1 && afterKick.state === "idle", JSON.stringify(afterKick) + " " + (Date.now() - t0) + " ms");
check("B sees a snackbar saying why (systembot DMs too)", /移出|禁止/.test(await pageB.locator("mdui-snackbar").first().innerText().catch(() => "")), (await pageB.locator("mdui-snackbar").first().innerText().catch(() => "")).slice(0, 60));
// A is the other online member: the kick rotated the EasyTier secret, A must re-join at once.
const aJoinsBefore = await mock(pageA);
check("A re-joins at once on MeshNetworkReset (new bundle, sidecar restarted)", aJoinsBefore.joins === 2, JSON.stringify(aJoinsBefore));
await pageA.keyboard.press("Escape");

console.log("--- scenario 3: ban for 1 hour from the card ---");
await joinViaDialog(pageB); await pageA.waitForTimeout(600); await openMembers(pageA);
check("B re-joined after the kick (kick != ban)", (await membersOf(A.token)).includes(B.id.slice(-5) + ":online"), await membersOf(A.token));
const beforeBan = await mock(pageB);
await row(pageA, B.id).click(); await card.waitFor({ timeout: 3000 });
await pageA.locator("[data-e7-mesh-ban-choices] button").nth(1).click(); await pageA.waitForTimeout(300);
check("ban asks for confirmation naming the length", /1 小时/.test(await card.innerText()));
await pageA.locator('[data-e7-mesh-confirm="ban"]').click(); await pageA.waitForTimeout(900);
check("B shown as banned to the manager", (await membersOf(A.token)).includes(B.id.slice(-5) + ":banned") && /已禁止/.test(await row(pageA, B.id).innerText()), await membersOf(A.token));
await openMembers(pageB);
check("banned B is hidden from B's own list", !(await membersOf(B.token)).includes(B.id.slice(-5)), await membersOf(B.token));
const t1 = Date.now();
while (Date.now() - t1 < 8000) { if ((await mock(pageB)).leaves > beforeBan.leaves) break; await pageB.waitForTimeout(1000); }
check("B's client stops on MeshMembershipEnded after the ban (<8 s)", (await mock(pageB)).leaves === beforeBan.leaves + 1, JSON.stringify(await mock(pageB)) + " " + (Date.now() - t1) + " ms");
await openDialog(pageB);
await pageB.locator(DIALOG + ' button:has-text("加入组网")').first().click(); await pageB.waitForTimeout(900);
check("B cannot re-join: the dialog says why", /禁止/.test((await pageB.locator(DIALOG).innerText()).replace(/\s+/g, " ")), (await pageB.locator(DIALOG).innerText()).replace(/\s+/g, " ").slice(0, 100));
await closeDialog(pageB);
await pageA.keyboard.press("Escape");

console.log("--- scenario 4: lift the ban ---");
await row(pageA, B.id).click(); await card.waitFor({ timeout: 3000 });
await card.locator('button:has-text("解除禁止")').click(); await pageA.waitForTimeout(900);
check("unban removes the banned entry", !(await membersOf(A.token)).includes(B.id.slice(-5)), await membersOf(A.token));
await joinViaDialog(pageB); await pageA.waitForTimeout(600);
check("B can join again", (await mock(pageB)).state === "online" && (await membersOf(A.token)).includes(B.id.slice(-5) + ":online"), await membersOf(A.token));

console.log("--- scenario 5: kicked out of the server -> off the network ---");
const beforeSrv = await mock(pageB);
check("server kick succeeds", (await j("DELETE", "/servers/" + server._id + "/members/" + B.id, undefined, A.token)).status === 204);
const t2 = Date.now();
while (Date.now() - t2 < 8000) { if ((await mock(pageB)).leaves > beforeSrv.leaves) break; await pageB.waitForTimeout(1000); }
check("B's client stops on MeshMembershipEnded after the server kick (<8 s)", (await mock(pageB)).leaves === beforeSrv.leaves + 1 && (await mock(pageB)).state === "idle", JSON.stringify(await mock(pageB)) + " " + (Date.now() - t2) + " ms");
// A re-joined on every rotation so far: kick (2), ban (3), server kick (4).
check("A re-joined on each MeshNetworkReset (kick, ban, server kick)", (await mock(pageA)).joins === 4, JSON.stringify(await mock(pageA)));

await browser.close();
console.log(fails ? "RESULT: " + fails + " FAILED" : "RESULT: all passed");
process.exit(fails ? 1 : 0);
