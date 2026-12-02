#!/usr/bin/env node
/**
 * api-server.mjs — 常驻本地 API 服务（PiDeck 宿主插件的后台）
 *
 * 与 panel-server 的区别：
 *   1. 固定端口（默认 8737），PiDeck 插件清单里就写死这个端口，打开面板即连，不用每次问 Agent；
 *   2. 默认不自动退出（--idle 0），一次 `npm run api` 常驻后台；
 *   3. 令牌可选：--token <secret> 或环境变量 MCP_API_TOKEN；都没有时随机生成写入
 *      <数据目录>/api-token.json（PiDeck 面板里粘贴一次即可）。--no-token 可关掉鉴权（风险自担）。
 *   4. 除浏览器面板外，全部动作走 /api/*，供 PiDeck network.request 调用。
 *
 * 只监听 127.0.0.1。POST 体 ≤1MiB；snapshot 响应超过 1MiB 时自动瘦身（宿主预算硬上限 1MiB）。
 */
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { actions } from "./actions.mjs";
import { DATA_HOME, getHostConfigPath, readDbRegistry } from "./registry.mjs";
import { fileURLToPath } from "node:url";

const VERSION = "0.1.0-beta";
const argv = process.argv.slice(2);
const argOf = (flag, def) => {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const HAS = (flag) => argv.includes(flag);
const PORT = Number(argOf("--port", process.env.MCP_API_PORT || "8737")) || 8737;
const IDLE_MINUTES = Number(argOf("--idle", process.env.MCP_API_IDLE || "0")) || 0;
const TOKEN_FILE = path.join(DATA_HOME, "api-token.json");
const READY_FILE = path.join(DATA_HOME, "api-ready.json");

/* npm run api:stop —— 读 api-ready.json 干掉正在跑的实例（Windows 下 kill 即终止进程） */
if (HAS("--stop")) {
  try {
    const info = JSON.parse(readFileSync(READY_FILE, "utf8"));
    if (info?.pid && info.pid !== process.pid) {
      process.kill(info.pid);
      console.log(`[api] 已向运行中的实例（pid ${info.pid}）发送停止`);
    }
    rmSync(READY_FILE, { force: true });
  } catch {
    console.log(`[api] 没有在运行的实例（读不到 ${READY_FILE}）`);
  }
  process.exit(0);
}

function resolveToken() {
  if (HAS("--no-token")) return "";
  let token = argOf("--token", process.env.MCP_API_TOKEN || "");
  if (token && token.length >= 12) return token;
  try {
    const saved = JSON.parse(readFileSync(TOKEN_FILE, "utf8"));
    if (typeof saved?.token === "string" && saved.token.length >= 12) return saved.token;
  } catch {
    /* 重新生成 */
  }
  token = randomBytes(16).toString("hex");
  try {
    writeFileSync(TOKEN_FILE, JSON.stringify({ token, createdAt: new Date().toISOString(), note: "PiDeck 面板「设置」里粘贴这个令牌；删掉本文件会换一个" }, null, 2), "utf8");
  } catch {
    console.warn("[api] 写 api-token.json 失败，本次使用内存令牌（重启后变化）");
  }
  return token;
}

const TOKEN = resolveToken();

/* ---------------- 浏览器面板兼容（src/panel/） ---------------- */
const PANEL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "panel");
const ASSETS = { "/theme.css": ["theme.css", "text/css"], "/app.js": ["app.js", "application/javascript"] };
const readPanel = (name) => readFileSync(path.join(PANEL_DIR, name), "utf8");
function panelExists() {
  try {
    readPanel("index.html");
    return true;
  } catch {
    return false;
  }
}

/* ---------------- HTTP ---------------- */
let lastActivity = Date.now();
const touch = () => (lastActivity = Date.now());

function send(res, code, body, type = "application/json") {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(code, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
  res.end(text);
}

function authorized(req, url, bodyToken) {
  if (!TOKEN) return true;
  const given = url.searchParams.get("token") || req.headers["x-panel-token"] || bodyToken || "";
  return given === TOKEN;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 1_048_576) reject(new Error("请求体过大（>1MiB）"));
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

/** snapshot 瘦身：宿主 network.request 响应上限 1MiB */
function fitSnapshot(obj) {
  let text = JSON.stringify(obj);
  if (text.length <= 900_000) return obj;
  const slim = { ...obj, _slimmed: true };
  slim.tasks = Array.isArray(obj.tasks) ? obj.tasks.slice(0, 20).map((t) => ({ name: t.name, urls: (t.urls || []).slice(0, 3), keywords: t.keywords || [], limits: [] })) : [];
  slim.chrome = { active: obj.chrome?.active ?? null, profiles: Object.fromEntries(Object.entries(obj.chrome?.profiles || {}).slice(0, 20)), renderedConfig: obj.chrome?.renderedConfig ?? null };
  text = JSON.stringify(slim);
  if (text.length <= 950_000) return slim;
  const minimal = { ...slim };
  delete minimal.chrome;
  delete minimal.db;
  minimal.servers = (obj.servers || []).map((s) => ({ name: s.name, source: s.source, kind: s.kind, enabled: s.enabled, command: s.command, args: s.args, envKeys: s.envKeys, description: s.description }));
  minimal._note = "snapshot 超过 1MiB 已瘦身：Chrome/数据库视图请用浏览器面板";
  return minimal;
}

const server = createServer(async (req, res) => {
  touch();
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;

  if (p === "/api/health") {
    return send(res, 200, {
      ok: true,
      name: "mcp-manager-api",
      version: VERSION,
      pid: process.pid,
      authRequired: Boolean(TOKEN),
      dataHome: DATA_HOME,
      hostConfigPath: getHostConfigPath(),
      uptimeSec: Math.round(process.uptime()),
      at: new Date().toISOString(),
    });
  }

  if (p === "/api/snapshot" || (p === "/api/action/snapshot" && req.method === "POST")) {
    let bodyToken = "";
    if (req.method === "POST") {
      try {
        bodyToken = (JSON.parse((await readBody(req)) || "{}") || {}).token || "";
      } catch {
        /* ignore */
      }
    }
    if (!authorized(req, url, bodyToken)) return send(res, 403, { ok: false, error: "token 不匹配（在面板「设置」里粘贴 ~/.mcp-manager/api-token.json 中的 token）" });
    const snap = fitSnapshot({ ...(await actions.snapshot()), db: readDbRegistry(), panel: { port: PORT, idleMinutes: IDLE_MINUTES, pid: process.pid, version: VERSION } });
    return send(res, 200, { ok: true, result: snap });
  }

  if (p.startsWith("/api/action/")) {
    if (req.method !== "POST") return send(res, 405, { ok: false, error: "只接受 POST" });
    const key = p.slice("/api/action/".length);
    const fn = actions[key];
    if (!fn) return send(res, 200, { ok: false, error: `未知操作：${key}` });
    let body = {};
    try {
      body = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return send(res, 400, { ok: false, error: "请求体不是合法 JSON" });
    }
    if (!authorized(req, url, body.token)) return send(res, 403, { ok: false, error: "token 不匹配（在面板「设置」里粘贴 ~/.mcp-manager/api-token.json 中的 token）" });
    try {
      delete body.token;
      return send(res, 200, { ok: true, result: await fn(body) });
    } catch (err) {
      return send(res, 200, { ok: false, error: err?.message ?? String(err) });
    }
  }

  /* 浏览器面板（兼容原有 Qoder/独立使用路径） */
  if (ASSETS[p]) {
    const [file, type] = ASSETS[p];
    try {
      return send(res, 200, readPanel(file), type);
    } catch {
      return send(res, 404, "缺少前端文件 panel/" + file, "text/plain");
    }
  }
  if (p === "/favicon.ico") return res.writeHead(204).end();
  if ((p === "/" || p === "/index.html") && panelExists()) {
    if (TOKEN && url.searchParams.get("token") !== TOKEN) return send(res, 403, "缺少或错误的访问令牌（token 见 ~/.mcp-manager/api-token.json）", "text/plain");
    try {
      return send(res, 200, readPanel("index.html").replace("%%THEME%%", ""), "text/html");
    } catch (e) {
      return send(res, 500, "读不到 panel/index.html：" + e.message, "text/plain");
    }
  }

  send(res, 404, { ok: false, error: "not found。API：GET /api/health、GET /api/snapshot、POST /api/action/<name>" });
});

server.listen(PORT, "127.0.0.1", () => {
  const info = { pid: process.pid, port: PORT, url: `http://127.0.0.1:${PORT}/`, authRequired: Boolean(TOKEN), tokenFile: TOKEN_FILE, at: new Date().toISOString() };
  try {
    writeFileSync(READY_FILE, JSON.stringify(info, null, 2), "utf8");
  } catch {
    /* ignore */
  }
  console.log(`[api] MCP Manager API v${VERSION} 已就绪：http://127.0.0.1:${PORT}`);
  console.log(`[api] 数据目录 ${DATA_HOME}；宿主配置 ${getHostConfigPath()}`);
  console.log(TOKEN ? `[api] 鉴权：令牌模式（token 见 ${TOKEN_FILE}）` : "[api] 鉴权：--no-token 关闭。仅回环监听，但本机任何进程都能改你的 MCP 配置，风险自担。");
  if (IDLE_MINUTES > 0) console.log(`[api] ${IDLE_MINUTES} 分钟无访问自动退出`);
  else console.log("[api] 常驻模式（不自动退出）。停止：Ctrl+C 或 npm run api:stop");
});

/* 端口冲突：先判断是不是“另一个自己”（重复启动 → 静默退出），再报真冲突 */
server.on("error", async (err) => {
  if (err?.code === "EADDRINUSE") {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(2000) });
      const j = await res.json();
      if (j?.name === "mcp-manager-api") {
        console.log(`[api] 端口 ${PORT} 已有本 API 在跑（pid ${j.pid}，v${j.version}），本实例退出——这是正常的重复启动，无需处理`);
        process.exit(0);
      }
    } catch {
      /* 不是我们的 API，继续往下报 */
    }
    console.error(`[api] 端口 ${PORT} 被其它程序占用：用 npm run api -- --port 8748 换端口（需同步改插件清单 localPorts 并重新授权）`);
    process.exit(1);
  }
  console.error("[api] 监听失败：", err?.message || err);
  process.exit(1);
});

if (IDLE_MINUTES > 0) {
  const idleTimer = setInterval(() => {
    if (Date.now() - lastActivity > IDLE_MINUTES * 60_000) {
      console.log(`[api] ${IDLE_MINUTES} 分钟无访问，自动退出`);
      close("idle");
    }
  }, 30_000);
  idleTimer.unref?.();
}

function close(reason) {
  try {
    if (existsSync(READY_FILE)) {
      const info = JSON.parse(readFileSync(READY_FILE, "utf8"));
      if (info.pid === process.pid) rmSync(READY_FILE);
    }
  } catch {
    /* 忽略 */
  }
  console.log(`[api] 关闭（${reason}）`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref?.();
}

process.on("SIGINT", () => close("SIGINT"));
process.on("SIGTERM", () => close("SIGTERM"));
process.on("uncaughtException", (err) => console.error("[api] uncaughtException:", err?.message));
