#!/usr/bin/env node
// e7-mesh-join — a headless mesh member (no desktop app).
//
// Joins a channel's network as a service account / bot, so that something you run on this
// machine (a game server, an HTTP API, anything TCP) is reachable ONLY by the channel's
// members, at this machine's virtual IP. Same contract as the desktop sidecar: bundle ->
// easytier-core / tailscale up -> heartbeat every 30 s; typed heartbeat errors and the
// bonfire push events tell it to re-join (secret rotated) or to stop (kicked / banned).
//
//   E7_API=https://chat.example.com/api E7_TOKEN=<token> E7_CHANNEL=<channel id> node e7-mesh-join.mjs
//
// Env (see deploy/e7-mesh-join.env.example):
//   E7_API            API base, e.g. https://chat.example.com/api            (required)
//   E7_TOKEN          session token of a dedicated account, or a bot token   (required)
//   E7_TOKEN_KIND     session | bot (default bot)
//   E7_CHANNEL        the mesh channel id                                      (required)
//   E7_RUNTIME_DIR    where the EasyTier runtime is downloaded / verified      (default ~/.e7/runtime, same as the desktop app)
//   E7_EASYTIER_CORE  use this easytier-core binary instead of the manifest one (distro package)
//   E7_EXTRA_ARGS     extra args for easytier-core
//   E7_TAILSCALE_CLI  tailscale CLI for headscale channels                    (default: tailscale on PATH)
//   E7_ANNOUNCE       1 = post the address in the channel when online (default 1), 0 = off
//   E7_ANNOUNCE_PORT  the port to advertise                                     (default 25565)
//   E7_ANNOUNCE_TEXT  message template with {host} {ip} {port}
//   E7_WS             auto | 1 | 0 — listen to the bonfire push events (needs Node >= 22)
//
// Exit codes: 0 membership ended / SIGTERM; 1 missing configuration; 2 setup problem (runtime
// source not allowed, no unzip, no TUN…) — 1 and 2 are NOT restarted by systemd; 3 transient
// network error — restarted.

import { createHash, randomUUID } from "node:crypto";
import { spawn, execFile } from "node:child_process";
import { writeFileSync, existsSync, chmodSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const env = process.env;
const log = (msg, extra) => console.log(`${new Date().toISOString()} ${msg}${extra ? " " + extra : ""}`);
const need = (key) => {
  if (!env[key]) {
    console.error(`e7-mesh-join: missing ${key} (see deploy/e7-mesh-join.env.example)`);
    process.exit(1);
  }
  return env[key];
};
const API = need("E7_API").replace(/\/+$/, "");
const TOKEN = need("E7_TOKEN");
const TOKEN_KIND = env.E7_TOKEN_KIND || "bot";
const CHANNEL = need("E7_CHANNEL");
const RUNTIME_DIR = env.E7_RUNTIME_DIR || path.join(os.homedir(), ".e7", "runtime");
const EXTRA_ARGS = (env.E7_EXTRA_ARGS || "").split(/\s+/).filter(Boolean);
const ANNOUNCE = env.E7_ANNOUNCE !== "0";
const PORT = env.E7_ANNOUNCE_PORT || "25565";
const ANNOUNCE_TEXT = env.E7_ANNOUNCE_TEXT || "🎮 {host} 已加入组网：{ip}:{port}";
const WS_MODE = env.E7_WS || "auto";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- API ------------------------------------------------------------------------------
const ended = new Set(["NotServerMember", "MeshKicked", "MeshBanned", "MeshUnavailable", "MissingPermission"]);
const api = async (method, p, body) => {
  const headers = { [TOKEN_KIND === "bot" ? "x-bot-token" : "x-session-token"]: TOKEN };
  if (body !== undefined) Object.assign(headers, { "Content-Type": "application/json", "Idempotency-Key": randomUUID() });
  const r = await fetch(API + p, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = text; }
  if (!r.ok) {
    throw Object.assign(new Error(`${method} ${p.split("?")[0]}: HTTP ${r.status}`), {
      status: r.status,
      type: data && typeof data === "object" ? data.type : undefined,
    });
  }
  return data;
};

// ---- state ----------------------------------------------------------------------------
let provider = "easytier";
let proc; // easytier-core
let virtualIp;
let announcedIp;
let stopping = false;
let heartbeat;
let rejoining;

const run = (file, args, timeout = 60_000) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout }, (error, stdout, stderr) =>
      error ? reject(Object.assign(new Error(`${file} ${args[0]}: ${error.message}`), { output: (stdout || "") + (stderr || "") })) : resolve((stdout || "") + (stderr || "")),
    );
  });

// ---- EasyTier runtime: manifest -> download -> sha256 -> unzip (same rules as the desktop app) ----
// Allowed sources: the official GitHub release, any E7_RUNTIME_URL_EXTRA prefixes (the server
// admin's), and — always — the instance's own origin: a runtime it serves itself is as trusted
// as its API. (The sha256 from the manifest is verified regardless of where the bytes came from.)
const ALLOWLIST = ["https://github.com/EasyTier/EasyTier/releases/", "https://gh-proxy.com/", "https://ghfast.top/"];
const runtimeUrlAllowed = (url) =>
  ALLOWLIST.some((p) => url.startsWith(p)) ||
  (env.E7_RUNTIME_URL_EXTRA || "").split(",").some((p) => p.trim() && url.startsWith(p.trim())) ||
  (() => { try { return new URL(url).origin === new URL(API).origin; } catch { return false; } })();
const findFile = (dir, name) => {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = findFile(full, name);
      if (hit) return hit;
    } else if (entry.name === name) return full;
  }
};
async function ensureEasytierCore() {
  if (env.E7_EASYTIER_CORE) return env.E7_EASYTIER_CORE;
  const manifest = await api("GET", "/e7/runtime/manifest?platform=linux-" + (process.arch === "arm64" ? "aarch64" : "x86_64"));
  const entry = manifest.find((e) => e.name === "easytier");
  if (!entry) throw new Error("实例没有登记 easytier 运行时（管理员需 /runtime set easytier …）");
  const dir = path.join(RUNTIME_DIR, "easytier", entry.version);
  let core = findFile(dir, "easytier-core");
  if (!core) {
    log(`downloading EasyTier ${entry.version} from ${entry.url}`);
    if (!runtimeUrlAllowed(entry.url)) {
      // a permanent setup problem: exit 2 so systemd does not retry in a loop
      throw Object.assign(new Error(`runtime url not allowed: ${entry.url} (allowed: GitHub release, this instance's origin, E7_RUNTIME_URL_EXTRA)`), { processExitCode: 2 });
    }
    mkdirSync(path.dirname(dir), { recursive: true });
    const res = await fetch(entry.url);
    if (!res.ok) throw new Error(`download ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== entry.sha256) throw new Error(`sha256 mismatch for EasyTier ${entry.version}`);
    const zip = path.join(path.dirname(dir), `easytier-${entry.version}.zip`);
    writeFileSync(zip, bytes);
    mkdirSync(dir, { recursive: true });
    const extractors = [["unzip", ["-o", "-q", zip, "-d", dir]], ["bsdtar", ["-xf", zip, "-C", dir]], ["python3", ["-m", "zipfile", "-e", zip, dir]]];
    let done = false;
    for (const [file, args] of extractors) {
      try { await run(file, args, 120_000); done = true; break; } catch {}
    }
    rmSync(zip, { force: true });
    if (!done) throw new Error("no unzip / bsdtar / python3 available to extract the runtime");
    core = findFile(dir, "easytier-core");
    if (!core) throw new Error("zip 里没有 easytier-core");
    for (const bin of ["easytier-core", "easytier-cli"]) {
      const f = findFile(dir, bin);
      if (f) chmodSync(f, 0o755);
    }
  }
  return core;
}

/** Effective CAP_NET_ADMIN / CAP_NET_RAW of this process (file caps, AmbientCapabilities or root). */
function haveNetCaps() {
  try {
    const cap = readFileSync("/proc/self/status", "utf8").match(/^CapEff:\s*([0-9a-f]+)/m);
    if (!cap) return true; // not Linux — let it try
    const bits = parseInt(cap[1], 16);
    return ((bits >> 12) & 1) === 1 && ((bits >> 13) & 1) === 1;
  } catch {
    return true;
  }
}

// ---- joining --------------------------------------------------------------------------
async function waitInterface(ip, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    for (const addresses of Object.values(os.networkInterfaces())) for (const a of addresses ?? []) if (a.address === ip) return;
    if (!proc) throw new Error("easytier-core exited before the interface came up");
    await sleep(500);
  }
  throw new Error(`virtual interface ${ip} did not appear within ${timeoutMs / 1000}s`);
}

async function joinEasytier(bundle) {
  const et = bundle.easytier;
  const core = await ensureEasytierCore();
  if (!haveNetCaps()) {
    log("WARNING: this process lacks CAP_NET_ADMIN / CAP_NET_RAW; easytier-core cannot create its TUN interface.");
    log("  fix: run under systemd with AmbientCapabilities=CAP_NET_ADMIN CAP_NET_RAW (see deploy/e7-mesh-join.service),");
    log("  or once as root: setcap cap_net_admin,cap_net_raw+eip " + core);
  }
  const args = ["--network-name", et.network_name, "--network-secret", et.network_secret, "--hostname", et.hostname];
  if (et.ipv4) args.push("--ipv4", et.ipv4);
  for (const p of et.peers ?? []) args.push("--peers", p);
  args.push(...EXTRA_ARGS);
  log("spawn " + core + " " + args.map((a) => (a === et.network_secret ? "***" : a)).join(" "));
  proc = spawn(core, args, { stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [proc.stdout, proc.stderr]) stream.on("data", (d) => log("core:", d.toString().trimEnd()));
  proc.on("exit", (code, signal) => {
    proc = undefined;
    if (stopping || rejoining) return;
    log(`easytier-core exited (code ${code} signal ${signal}); re-joining in 5s`);
    setTimeout(() => void rejoin(), 5000);
  });
  virtualIp = et.ipv4?.split("/")[0];
  if (!virtualIp) throw new Error("bundle has no IPv4 address");
  await waitInterface(virtualIp, 30_000);
}

async function joinTailscale(bundle) {
  const tj = bundle.headscale;
  const cli = env.E7_TAILSCALE_CLI || "tailscale";
  let wasLoggedIn = false;
  try {
    wasLoggedIn = JSON.parse(await run(cli, ["status", "--json"], 15_000)).BackendState === "Running";
  } catch {}
  const args = ["up", "--login-server=" + tj.login_server, "--authkey=" + tj.auth_key, "--hostname=" + tj.hostname, "--accept-routes=false", "--accept-dns=false"];
  if (wasLoggedIn) args.push("--force-reauth");
  await run(cli, args, 90_000);
  for (let i = 0; i < 30; i++) {
    await sleep(2000);
    try {
      const s = JSON.parse(await run(cli, ["status", "--json"], 15_000));
      if (s.BackendState === "Running" && s.Self?.TailscaleIPs?.[0]) {
        virtualIp = s.Self.TailscaleIPs[0];
        return;
      }
    } catch {}
  }
  throw new Error("tailscale never reached Running");
}

async function announce() {
  if (!ANNOUNCE || announcedIp === virtualIp) return;
  announcedIp = virtualIp;
  const content = ANNOUNCE_TEXT.replace("{host}", os.hostname()).replace("{ip}", virtualIp).replace("{port}", PORT);
  try {
    await api("POST", `/channels/${CHANNEL}/messages`, { content });
    log("announced in the channel: " + content);
  } catch (e) {
    log("announce failed: " + e.message);
  }
}

async function joinOnce() {
  const bundle = await api("PUT", `/channels/${CHANNEL}/mesh/bundle`, { confirm: true });
  provider = bundle.provider;
  if (provider === "easytier") await joinEasytier(bundle);
  else if (provider === "headscale" || provider === "tailscale") await joinTailscale(bundle);
  else throw new Error("暂不支持的组网后端：" + provider);
  log(`ONLINE ${provider} ${virtualIp}`);
  await announce();
}

async function leaveNetwork() {
  if (proc) {
    const p = proc;
    proc = undefined;
    await new Promise((resolve) => {
      p.once("exit", resolve);
      p.kill("SIGTERM");
      setTimeout(() => { try { p.kill("SIGKILL"); } catch {} resolve(); }, 3000).unref();
    });
  }
  if (provider === "headscale") {
    try { await run(env.E7_TAILSCALE_CLI || "tailscale", ["logout"], 15_000); } catch {}
  }
}

async function rejoin() {
  if (rejoining) return rejoining;
  rejoining = (async () => {
    try {
      await leaveNetwork();
      for (let attempt = 1; ; attempt++) {
        try { await joinOnce(); return; } catch (e) {
          if (stopping) return;
          log(`re-join attempt ${attempt} failed: ${e.message}`);
          await sleep(Math.min(30_000, 5000 * attempt));
        }
      }
    } finally {
      rejoining = undefined;
    }
  })();
  return rejoining;
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  clearInterval(heartbeat);
  try { await api("PUT", `/channels/${CHANNEL}/mesh/heartbeat`, { state: "offline" }); } catch {}
  await leaveNetwork();
  log("stopped");
  process.exit(code);
}

function onRefused(error) {
  if (error.type === "SecretRotated") return void rejoin();
  if (ended.has(error.type)) {
    log(`membership ended (${error.type}) — stopping; restart this service to re-join`);
    return void stop(0);
  }
  log(`heartbeat refused: ${error.type ?? error.message} (transient, retrying)`);
}

// ---- push events (optional, instant) -------------------------------------------------
function listenWS() {
  if (WS_MODE === "0") return;
  if (typeof WebSocket === "undefined") return log(`no global WebSocket (Node < 22): re-join relies on the 30 s heartbeat`);
  const url = API.replace(/^http/, "ws").replace(/\/api\/?$/, "/ws") + `?version=1&format=json&token=${encodeURIComponent(TOKEN)}`;
  const handle = (ev) => {
    if (!ev || ev.channel !== CHANNEL) return;
    if (ev.type === "MeshNetworkReset") void rejoin();
    if (ev.type === "MeshMembershipEnded") {
      log(`push: membership ended (banned=${ev.banned})`);
      void stop(0);
    }
  };
  const ws = new WebSocket(url);
  ws.onmessage = (m) => {
    let ev;
    try { ev = JSON.parse(m.data); } catch { return; }
    if (ev.type === "Bulk") ev.v?.forEach(handle); else handle(ev);
  };
  let backoff = 5000;
  ws.onopen = () => { backoff = 5000; log("push events connected"); };
  ws.onclose = () => { if (!stopping) setTimeout(listenWS, (backoff = Math.min(60_000, backoff * 2))); };
  ws.onerror = () => {};
}

// ---- main -------------------------------------------------------------------------------
process.on("SIGTERM", () => void stop(0));
process.on("SIGINT", () => void stop(0));
try {
  await joinOnce();
} catch (e) {
  log("cannot join: " + e.message);
  // Exit codes decide what systemd does next (RestartPreventExitStatus=1 2 in the unit):
  //   0 membership already ended   3 transient (network) -> restarted   anything else: fix the setup.
  if (ended.has(e.type)) process.exit(0);
  if (/fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/.test(e.message)) process.exit(3);
  process.exit(e.processExitCode ?? 2);
}
const beat = () => api("PUT", `/channels/${CHANNEL}/mesh/heartbeat`, { state: "online", virtual_ip: virtualIp }).catch(onRefused);
heartbeat = setInterval(beat, 30_000);
void beat();
listenWS();
log(`heartbeating every 30s; serving on ${virtualIp} (advertise ${virtualIp}:${PORT})`);
