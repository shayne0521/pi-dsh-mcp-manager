#!/usr/bin/env node
/**
 * npm run check —— 改完代码后的最小自测：语法检查 + 面板接口冒烟（沙箱数据目录，不碰真实配置）
 */
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const codeFiles = [
  "src/registry.mjs",
  "src/adapters.mjs",
  "src/hub-server.mjs",
  "src/panel-server.mjs",
  "src/api-server.mjs",
  "src/actions.mjs",
  "src/mcp-probe.mjs",
  "src/db-server.mjs",
  "src/panel/app.js",
  "pideck-plugin/app.js",
  "scripts/dev-panel.mjs",
  "scripts/check.mjs",
];
let fails = 0;
const ok = (label, cond, extra) => {
  if (!cond) fails += 1;
  console.log(`${cond ? "ok  " : "FAIL"} ${label}${extra ? " :: " + extra : ""}`);
};

console.log("== 语法检查 ==");
for (const f of codeFiles) {
  try {
    execFileSync(process.execPath, ["--check", path.join(root, f)], { stdio: "pipe" });
    ok(f, true);
  } catch (e) {
    ok(f, false, String(e.stderr || e.message).split("\n")[0]);
  }
}

console.log("\n== 面板接口冒烟（沙箱） ==");
const T = path.join(os.tmpdir(), "mcp-panel-check");
rmSync(T, { recursive: true, force: true });
const data = path.join(T, "data");
for (const d of ["chrome", "mysql"]) mkdirSync(path.join(data, d), { recursive: true });
mkdirSync(path.join(T, "host", "plugins"), { recursive: true });
/** 若本机已有真实登记表，复制一份进沙箱好让冒烟测试有数据；没有就用空表跑 */
const real = process.env.MCP_MANAGER_HOME || path.join(os.homedir(), ".mcp-manager");
for (const f of ["chrome/chrome-profiles.json", "chrome/chrome-connections.json", "chrome/scrape-tasks.json", "mysql/db-connections.json"]) {
  const src = path.join(real, f);
  if (existsSync(src)) copyFileSync(src, path.join(data, f));
}
writeFileSync(path.join(T, "host", "settings.json"), JSON.stringify({ enabledPlugins: {}, mcpServers: { demo: { command: "node", args: ["demo.js", "--config", path.join(data, "demo.json")] } } }, null, 2));
writeFileSync(path.join(T, "host", "plugins", "installed_plugins_v2.json"), JSON.stringify({ version: 2, plugins: {} }, null, 2));

const TOKEN = "check-token-0123456789abc";
const srv = spawn(process.execPath, [path.join(root, "src", "panel-server.mjs"), "--token", TOKEN, "--idle", "1"], {
  env: { ...process.env, MCP_MANAGER_HOME: data, MCP_HOST_SETTINGS_PATH: path.join(T, "host", "settings.json") },
  stdio: ["ignore", "pipe", "pipe"],
});
let log = "";
srv.stderr.on("data", (c) => (log += c));
const ready = path.join(data, "panel-ready.json");
for (let i = 0; i < 60 && !existsSync(ready); i += 1) await new Promise((r) => setTimeout(r, 100));
if (!existsSync(ready)) {
  console.log("FAIL 面板没起来：", log.slice(0, 400));
  process.exit(1);
}
const { port } = JSON.parse(readFileSync(ready, "utf8"));
const base = `http://127.0.0.1:${port}`;
const get = async (p) => {
  const r = await fetch(base + p);
  return { status: r.status, text: await r.text() };
};
const post = async (action, body) => {
  const r = await fetch(`${base}/api/action/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "x-panel-token": TOKEN }, body: JSON.stringify(body || {}) });
  return r.json();
};

const home = await get(`/?token=${TOKEN}`);
ok("首页 200 且外链三个文件", home.status === 200 && home.text.includes('href="theme.css"') && home.text.includes('src="app.js"'), `bytes=${home.text.length}`);
ok("未带令牌被拒", (await get("/")).status === 403);
const css = await get("/theme.css");
ok("theme.css 可取且含双主题", css.status === 200 && css.text.includes('[data-theme="light"]') && css.text.includes("--ok:"), `bytes=${css.text.length}`);
const app = await get("/app.js");
ok("app.js 可取且含三视图逻辑", app.status === 200 && app.text.includes("renderConsole") && app.text.includes("renderDetail"), `bytes=${app.text.length}`);
ok("favicon 不再 404", (await fetch(`${base}/favicon.ico`)).status === 204);
const snap = JSON.parse((await get(`/api/snapshot?token=${TOKEN}`)).text);
ok("snapshot 结构完整", !!(snap.servers && snap.chrome && snap.tasks && snap.adapters && snap.reload), `servers=${snap.servers.length} adapters=${snap.adapters.adapters.length}`);
const secrets = [];
(function walk(node) {
  if (Array.isArray(node)) return node.forEach(walk);
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) {
    if (/password|secret|token|apikey|api_key/i.test(k) && typeof v === "string" && v && v !== "******") secrets.push(k);
    else walk(v);
  }
})(snap);
ok("快照不泄漏明文口令", secrets.length === 0, secrets.length ? "字段: " + [...new Set(secrets)].join(",") : "口令一律 ****** 或不返回");
const sc = await post("adapter/scaffold", { serverName: "demo" });
ok("可生成适配器草稿", sc.ok === true && sc.result.status === "draft", JSON.stringify(sc.result || sc.error));
const th = await post("theme/set", { value: "light" });
ok("主题可写回服务端", th.ok === true && JSON.parse(readFileSync(path.join(data, "state.json"), "utf8")).panelTheme === "light");
await post("adapter/delete", { name: "demo" });
const after = JSON.parse((await get(`/api/snapshot?token=${TOKEN}`)).text);
ok("清理草稿成功（登记表消失，服务回到待接线）", !after.adapters.adapters.some((a) => a.name === "demo") && after.adapters.unmanaged.some((s) => s.name === "demo"));

srv.kill();

console.log("\n== API 服务冒烟（固定端口 + 探活，沙箱） ==");
/** 假 MCP：标准换行分隔 JSON-RPC，能完成 initialize/tools/list 握手 */
const fixture = path.join(T, "fixture-mcp.mjs");
const fixtureSrc = [
  'import { createInterface } from "node:readline";',
  "const rl = createInterface({ input: process.stdin });",
  'rl.on("line", (line) => {',
  "  let msg; try { msg = JSON.parse(line); } catch { return; }",
  '  if (msg.method === "initialize") {',
  '    console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: "2024-11-05", serverInfo: { name: "fixture-mcp", version: "0.0.1" }, capabilities: { tools: {} } } }));',
  '  } else if (msg.method === "tools/list") {',
  '    console.log(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { tools: [{ name: "echo", description: "回声工具", inputSchema: { type: "object", properties: { text: { type: "string"}, loud: { type: "boolean" } }, required: ["text"] } }] } }));',
  "  }",
  "});",
  "",
].join("\n");
writeFileSync(fixture, fixtureSrc, "utf8");

const API_TOKEN = "check-api-token-0123456789abcdef";
const api = spawn(process.execPath, [path.join(root, "src", "api-server.mjs"), "--port", "18737", "--token", API_TOKEN], {
  env: { ...process.env, MCP_MANAGER_HOME: data, MCP_HOST_SETTINGS_PATH: path.join(T, "host", "settings.json") },
  stdio: ["ignore", "pipe", "pipe"],
});
let apilog = "";
api.stderr.on("data", (c) => (apilog += c));
api.stdout.on("data", (c) => (apilog += c));
await new Promise((r) => setTimeout(r, 900));
const abase = "http://127.0.0.1:18737";
const aget = async (p, headers) => {
  const r = await fetch(abase + p, { headers: headers || {} });
  return { status: r.status, json: await r.json().catch(() => null) };
};
const apost = async (action, body) => {
  const r = await fetch(`${abase}/api/action/${action}`, { method: "POST", headers: { "Content-Type": "application/json", "x-panel-token": API_TOKEN }, body: JSON.stringify(body || {}) });
  return r.json();
};

const health = await aget("/api/health");
ok("health 无需令牌且报版本", health.status === 200 && health.json?.ok === true && !!health.json?.version, JSON.stringify(health.json?.version));
ok("snapshot 无令牌被拒", (await aget("/api/snapshot")).status === 403);
const asnap = await aget("/api/snapshot", { "x-panel-token": API_TOKEN });
ok("snapshot 带令牌可取", asnap.status === 200 && asnap.json?.ok === true && Array.isArray(asnap.json?.result?.servers), `servers=${asnap.json?.result?.servers?.length}`);

const addR = await apost("mcp/add", { name: "probe-demo", command: process.execPath, args: [fixture] });
ok("mcp/add 写入沙箱宿主配置", addR.ok === true && JSON.parse(readFileSync(path.join(T, "host", "settings.json"), "utf8")).mcpServers["probe-demo"]);
const disR = await apost("mcp/disable", { name: "probe-demo" });
ok("mcp/disable 挪入 _disabledMcpServers", disR.ok === true && JSON.parse(readFileSync(path.join(T, "host", "settings.json"), "utf8"))._disabledMcpServers["probe-demo"]);
const enR = await apost("mcp/enable", { name: "probe-demo" });
ok("mcp/enable 切回 mcpServers", enR.ok === true && JSON.parse(readFileSync(path.join(T, "host", "settings.json"), "utf8")).mcpServers["probe-demo"]);
const probeOk = await apost("mcp/probe", { config: { command: process.execPath, args: [fixture] }, timeoutMs: 12000 });
ok("stdio 探活拿到 serverInfo 与工具表", probeOk.ok === true && probeOk.result?.ok === true && probeOk.result.serverName === "fixture-mcp" && probeOk.result.toolCount === 1 && probeOk.result.tools[0].name === "echo", JSON.stringify(probeOk.result || probeOk.error).slice(0, 160));
const probeFail = await apost("mcp/probe", { name: "demo", timeoutMs: 4000 });
ok("探活失败时降级返回 error+hint", probeFail.ok === true && probeFail.result?.ok === false && !!probeFail.result.error, String(probeFail.result?.error || "").slice(0, 80));
const cand = await apost("host/candidates", {});
ok("host/candidates 返回候选列表", cand.ok === true && Array.isArray(cand.result?.candidates) && cand.result.current.includes("settings.json"));
const scan = await apost("hosts/scan", {});
ok("hosts/scan 按宿主分组返回", scan.ok === true && Array.isArray(scan.result?.hosts) && scan.result.hosts.length >= 1 && scan.result.hosts.every((g) => Array.isArray(g.servers) && typeof g.label === "string" && typeof g.current === "boolean"), `groups=${scan.result?.hosts?.length}`);
const imp = await apost("mcp/import-json", { json: JSON.stringify({ mcpServers: { "imported-demo": { command: "node", args: ["x.js"] } } }) });
ok("JSON 导入成功", imp.ok === true && imp.result.added.includes("imported-demo"));
await apost("mcp/remove", { name: "imported-demo" });
await apost("mcp/remove", { name: "probe-demo" });
const clean = JSON.parse(readFileSync(path.join(T, "host", "settings.json"), "utf8"));
ok("沙箱宿主配置清理干净", !clean.mcpServers?.["imported-demo"] && !clean.mcpServers?.["probe-demo"]);

api.kill();
rmSync(T, { recursive: true, force: true });
console.log(`\nRESULT: ${fails === 0 ? "全部通过" : fails + " 项失败"}`);
if (fails) process.exit(1);
