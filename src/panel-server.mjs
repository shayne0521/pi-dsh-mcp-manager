#!/usr/bin/env node
/**
 * panel-server.mjs — 传统本地 Web 面板（mcp-hub start_panel / npm run panel 用）
 *
 * 随机端口 + 必填令牌 + idle 自动退出；业务动作全部复用 actions.mjs，
 * PiDeck 宿主插件走 api-server.mjs（固定端口常驻），两个入口同一套数据与规则。
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DATA_HOME, getHostConfigPath, PROFILES_PATH, TASKS_PATH, readDbRegistry } from "./registry.mjs";
import { actions } from "./actions.mjs";

const PANEL_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "panel");
const ASSETS = { "/theme.css": ["theme.css", "text/css"], "/app.js": ["app.js", "application/javascript"] };
const readPanel = (name) => readFileSync(path.join(PANEL_DIR, name), "utf8");

const argv = process.argv.slice(2);
const argOf = (flag, def) => {
  const i = argv.indexOf(flag);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : def;
};
const TOKEN = argOf("--token", "");
const WANTED_PORT = Number(argOf("--port", "0")) || 0;
const IDLE_MINUTES = Number(argOf("--idle", "120")) || 120;
const READY_FILE = path.join(DATA_HOME, "panel-ready.json");

if (!TOKEN || TOKEN.length < 16) {
  console.error("[panel] 缺少 --token（至少 16 位）。请通过 mcp-hub 的 start_panel 或 npm run panel 启动。");
  process.exit(1);
}

let lastActivity = Date.now();
const touch = () => (lastActivity = Date.now());

function authorized(req, url, bodyToken) {
  if (url.searchParams.get("token") === TOKEN) return true;
  return (req.headers["x-panel-token"] || bodyToken || "") === TOKEN;
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 1_048_576) reject(new Error("请求体过大"));
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  touch();
  const url = new URL(req.url, "http://127.0.0.1");
  const p = url.pathname;

  if (ASSETS[p]) {
    const [file, type] = ASSETS[p];
    try {
      return send(res, 200, readPanel(file), type);
    } catch {
      return send(res, 404, "缺少前端文件 panel/" + file, "text/plain");
    }
  }
  if (p === "/favicon.ico") return res.writeHead(204).end();
  if (p === "/" || p === "/index.html") {
    if (url.searchParams.get("token") !== TOKEN) return send(res, 403, "缺少或错误的访问令牌，请从 Agent 会话里 start_panel 返回的链接打开。", "text/plain");
    try {
      return send(res, 200, readPanel("index.html").replace("%%THEME%%", ""), "text/html");
    } catch (e) {
      return send(res, 500, "读不到 panel/index.html：" + e.message, "text/plain");
    }
  }
  if (p === "/api/snapshot") {
    if (!authorized(req, url)) return send(res, 403, { error: "token 不匹配" });
    try {
      const snap = await actions.snapshot();
      return send(res, 200, {
        ...snap,
        db: readDbRegistry(),
        panel: { idleMinutes: IDLE_MINUTES, hostConfigPath: getHostConfigPath(), profilesPath: PROFILES_PATH, tasksPath: TASKS_PATH },
      });
    } catch (err) {
      return send(res, 500, { error: err?.message ?? String(err) });
    }
  }
  if (p.startsWith("/api/action/")) {
    if (!authorized(req, url)) return send(res, 403, { error: "token 不匹配" });
    if (req.method !== "POST") return send(res, 405, { error: "只接受 POST" });
    const key = p.slice("/api/action/".length);
    const fn = actions[key];
    if (!fn) return send(res, 200, { ok: false, error: `未知操作：${key}` });
    let body = {};
    try {
      body = JSON.parse((await readBody(req)) || "{}");
    } catch {
      return send(res, 400, { error: "请求体不是合法 JSON" });
    }
    try {
      return send(res, 200, { ok: true, result: await fn(body) });
    } catch (err) {
      return send(res, 200, { ok: false, error: err?.message ?? String(err) });
    }
  }
  send(res, 404, { error: "not found" });
});

server.listen(WANTED_PORT, "127.0.0.1", () => {
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/?token=${TOKEN}`;
  writeFileSync(READY_FILE, JSON.stringify({ pid: process.pid, port, url, at: new Date().toISOString() }, null, 2), "utf8");
  console.log(`[panel] 管理面板已就绪 ${url}`);
});

const idleTimer = setInterval(() => {
  if (Date.now() - lastActivity > IDLE_MINUTES * 60_000) {
    console.log(`[panel] ${IDLE_MINUTES} 分钟无访问，自动退出`);
    close("idle");
  }
}, 30_000);

function close(reason) {
  clearInterval(idleTimer);
  try {
    if (existsSync(READY_FILE)) {
      const info = JSON.parse(readFileSync(READY_FILE, "utf8"));
      if (info.pid === process.pid) rmSync(READY_FILE);
    }
  } catch {
    /* 忽略 */
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref?.();
  console.log(`[panel] 关闭（${reason}）`);
}

process.on("SIGINT", () => close("SIGINT"));
process.on("SIGTERM", () => close("SIGTERM"));
process.on("uncaughtException", (err) => console.error("[panel] uncaughtException:", err?.message));
