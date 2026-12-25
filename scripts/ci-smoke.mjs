#!/usr/bin/env node
/**
 * ci-smoke.mjs — CI 用：验证 api-server 能真实启动并通过 /api/health
 * 用临时数据目录，不碰用户 ~/.mcp-manager。
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const T = mkdtempSync(path.join(os.tmpdir(), "mcp-ci-"));
const data = path.join(T, "data");
const host = path.join(T, "host.json");
writeFileSync(host, JSON.stringify({ mcpServers: {} }), "utf8");

const PORT = 18755;
const TOKEN = "ci-smoke-token-0123456789ab";
const child = spawn(process.execPath, [path.join(root, "src", "api-server.mjs"), "--port", String(PORT), "--token", TOKEN], {
  env: { ...process.env, MCP_MANAGER_HOME: data, MCP_HOST_SETTINGS_PATH: host },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
child.stdout.on("data", (c) => (log += c));
child.stderr.on("data", (c) => (log += c));

const fail = (msg) => {
  console.error(`[ci-smoke] FAIL ${msg}\n${log.slice(-800)}`);
  try {
    child.kill();
  } catch {
    /* ignore */
  }
  rmSync(T, { recursive: true, force: true });
  process.exit(1);
};

let up = false;
for (let i = 0; i < 60 && !up; i++) {
  await new Promise((r) => setTimeout(r, 250));
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(1500) });
    const j = await res.json();
    up = j?.ok === true && j?.name === "mcp-manager-api" && Boolean(j?.version);
  } catch {
    /* 还没起来 */
  }
}
if (!up) fail("health 未就绪");

try {
  const r = await fetch(`http://127.0.0.1:${PORT}/api/snapshot`, { headers: { "x-panel-token": TOKEN } });
  const j = await r.json();
  if (r.status !== 200 || j?.ok !== true || !Array.isArray(j?.result?.servers)) fail("snapshot 异常");
  const bad = await fetch(`http://127.0.0.1:${PORT}/api/snapshot`);
  if (bad.status !== 403) fail("无令牌 snapshot 未被拒");
} catch (e) {
  fail(String(e?.message || e));
}

child.kill();
rmSync(T, { recursive: true, force: true });
console.log("[ci-smoke] ok：api-server 启动、health/snapshot/鉴权 全部通过");
if (existsSync(T)) process.exit(1);
process.exit(0);
