#!/usr/bin/env node
/**
 * npm run panel —— 在 IDE / 终端里单独起本地管理面板（不需要宿主 Agent 在跑）
 *
 *   npm run panel                随机端口 + 随机令牌，Ctrl+C 结束
 *   npm run panel -- --idle 30   30 分钟无访问自动退出
 *   npm run panel -- --port 8765 --idle 0   固定端口、不自动退出
 *
 * 数据目录默认 ~/.mcp-manager，想指向别处：MCP_MANAGER_HOME=/path npm run panel
 * 改 src/panel/ 下的 html/css/js 后浏览器刷新即可（服务端每次请求重读文件、响应 no-store）。
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.join(here, "..", "src", "panel-server.mjs");
const args = process.argv.slice(2);
if (!args.includes("--token")) args.push("--token", randomBytes(12).toString("hex"));
if (!args.includes("--idle")) args.push("--idle", "30");

const child = spawn(process.execPath, [server, ...args], { stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
process.on("SIGINT", () => child.kill("SIGINT"));
