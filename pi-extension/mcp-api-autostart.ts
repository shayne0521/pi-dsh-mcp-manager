/**
 * mcp-api-autostart — pi 扩展：pi 会话启动时确保 mcp-manager 本地 API 常驻
 *
 * 为什么需要它：PiDeck 宿主插件跑在沙箱 webview 里，不能起进程；「打开面板即连」
 * 的前提是 127.0.0.1:8737 有服务在听。pi 扩展运行在 pi 进程内、拥有 Node 能力，
 * 在每次 session_start 时探活并按需 detached spawn api-server——重复启动会被
 * api-server 自己的 EADDRINUSE 逻辑静默合并，天然幂等。
 *
 * 安装（二选一）：
 *   1) 双击 scripts/install-pi-extension.cmd（复制本文件到 ~/.pi/agent/extensions/）
 *   2) 手动复制本文件到 ~/.pi/agent/extensions/mcp-api-autostart.ts
 *
 * 命令：/mcp-api            查看状态
 *       /mcp-api start      手动拉起
 *       /mcp-api stop       停掉运行中的实例（读 ~/.mcp-manager/api-ready.json）
 *
 * 仓库位置解析顺序：env MCP_MANAGER_REPO → ~/.mcp-manager/repo.txt 首行 → 内置候选路径。
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const PORT = Number(process.env.MCP_API_PORT || 8737);
const HEALTH_URL = `http://127.0.0.1:${PORT}/api/health`;
const READY_FILE = path.join(os.homedir(), ".mcp-manager", "api-ready.json");

function resolveRepo(): string | null {
  const candidates: string[] = [];
  if (process.env.MCP_MANAGER_REPO) candidates.push(process.env.MCP_MANAGER_REPO);
  try {
    const line = readFileSync(path.join(os.homedir(), ".mcp-manager", "repo.txt"), "utf8").trim();
    if (line) candidates.push(line);
  } catch {
    /* 没有 repo.txt */
  }
  candidates.push("C:/Learing-load/agent plugin/mcp-manager");
  for (const c of candidates) {
    try {
      if (existsSync(path.join(c, "src", "api-server.mjs"))) return c;
    } catch {
      /* 路径非法，跳过 */
    }
  }
  return null;
}

async function apiInfo(): Promise<{ running: boolean; detail?: Record<string, unknown> }> {
  try {
    const res = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(1500) });
    const j = (await res.json()) as Record<string, unknown>;
    return { running: j?.name === "mcp-manager-api", detail: j };
  } catch {
    return { running: false };
  }
}

function startDetached(): { ok: boolean; message: string } {
  const repo = resolveRepo();
  if (!repo) {
    return {
      ok: false,
      message: "找不到 mcp-manager 仓库：设 env MCP_MANAGER_REPO，或把仓库绝对路径写进 ~/.mcp-manager/repo.txt",
    };
  }
  const child = spawn(process.execPath, [path.join(repo, "src", "api-server.mjs")], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    cwd: repo,
  });
  child.on("error", () => {
    /* detached 失败不炸会话；面板侧会显示离线引导 */
  });
  child.unref();
  return { ok: true, message: `已拉起 api-server（pid ${child.pid}），仓库：${repo}` };
}

function stopApi(): string {
  try {
    const info = JSON.parse(readFileSync(READY_FILE, "utf8")) as { pid?: number };
    if (!info?.pid) return "api-ready.json 里没有 pid";
    process.kill(info.pid);
    return `已向 pid ${info.pid} 发送停止`;
  } catch {
    return "没有在运行的实例（读不到 ~/.mcp-manager/api-ready.json 或进程已退出）";
  }
}

export default function (pi: ExtensionAPI) {
  // 会话启动即保证 API 在线；探活成功就什么都不做，重复启动由 api-server 幂等处理。
  pi.on("session_start", async (_event, ctx) => {
    const { running } = await apiInfo();
    if (running) return;
    const r = startDetached();
    if (!r.ok) ctx.ui.notify(`[mcp-api] ${r.message}`, "warning");
    else ctx.ui.notify(`[mcp-api] ${r.message}`, "info");
  });

  pi.registerCommand("mcp-api", {
    description: "mcp-manager 本地 API：status（默认）/ start / stop",
    handler: async (args, ctx) => {
      const sub = String(args || "").trim().toLowerCase() || "status";
      if (sub === "start") {
        const r = startDetached();
        ctx.ui.notify(`[mcp-api] ${r.message}`, r.ok ? "info" : "error");
        return;
      }
      if (sub === "stop") {
        ctx.ui.notify(`[mcp-api] ${stopApi()}`, "info");
        return;
      }
      const { running, detail } = await apiInfo();
      ctx.ui.notify(
        running
          ? `[mcp-api] 在线：pid ${detail?.pid}，v${detail?.version}，数据目录 ${detail?.dataHome}`
          : `[mcp-api] 离线（${HEALTH_URL} 不可达）。用 /mcp-api start 拉起`,
        running ? "info" : "warning",
      );
    },
  });
}
