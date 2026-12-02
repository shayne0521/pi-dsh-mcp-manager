/**
 * mcp-probe.mjs — MCP 服务探活：真实的 JSON-RPC 握手（initialize → tools/list）
 *
 * 两种传输：
 *   stdio：spawn(command,args) 走换行分隔 JSON-RPC（面板「测试」「获取配置信息」用）
 *   http ：MCP Streamable HTTP（POST JSON-RPC，支持 mcp-session-id 与会话头）
 *   sse  ：旧版 HTTP+SSE 传输（GET 流拿 endpoint 事件 → POST 到消息端点）
 *
 * 返回一律裁剪过（工具数/描述/长度都有上限），保证 HTTP 响应能塞进宿主 1MiB 预算。
 */
import { spawn } from "node:child_process";

const PROTOCOL_VERSION = "2025-03-26";
const CLIENT_INFO = { name: "mcp-manager-probe", version: "0.1.0-beta" };
const MAX_TOOLS = 50;
const DESC_MAX = 180;
const PROPS_MAX = 12;

function trimTool(tool) {
  const schema = tool?.inputSchema && typeof tool.inputSchema === "object" ? tool.inputSchema : null;
  const props = schema?.properties && typeof schema.properties === "object" ? Object.keys(schema.properties) : [];
  const out = {
    name: String(tool?.name ?? "").slice(0, 120),
    description: String(tool?.description ?? "").replace(/\s+/g, " ").slice(0, DESC_MAX),
  };
  if (props.length) {
    out.schema = { props: props.slice(0, PROPS_MAX), required: Array.isArray(schema.required) ? schema.required.slice(0, PROPS_MAX).map(String) : [] };
  }
  return out;
}

function normalizeTools(list) {
  const tools = (Array.isArray(list) ? list : []).slice(0, MAX_TOOLS).map(trimTool).filter((t) => t.name);
  return { tools, toolCount: Array.isArray(list) ? list.length : tools.length, toolsTruncated: Array.isArray(list) && list.length > MAX_TOOLS };
}

function summarizeInit(result) {
  return {
    serverName: String(result?.serverInfo?.name ?? "").slice(0, 120),
    serverVersion: String(result?.serverInfo?.version ?? "").slice(0, 60),
    protocolVersion: String(result?.protocolVersion ?? "").slice(0, 30),
    capabilities: Object.keys(result?.capabilities || {}).slice(0, 12),
    instructions: String(result?.instructions ?? "").replace(/\s+/g, " ").slice(0, 300) || null,
  };
}

function classifyError(err, stderrTail) {
  const msg = String(err?.message || err || "");
  const low = (msg + "\n" + (stderrTail || "")).toLowerCase();
  if (/enoent/i.test(msg)) return { error: msg, hint: "命令不存在：检查 command 是否在 PATH（Windows 上 npx/uvx 需写成 npx.cmd/uvx.cmd），或填绝对路径" };
  if (/eacces|eperm/i.test(msg)) return { error: msg, hint: "权限不足或命令不可执行" };
  if (/econnrefused/i.test(msg)) return { error: msg, hint: "HTTP 服务端口没开，或地址/端口写错" };
  if (/etimedout|timeout|超时/i.test(low)) return { error: msg || "超时", hint: "握手超时：服务可能启动慢（首次 npx 要下包）或被安全软件拦；重试一次或加大 timeout" };
  if (/exited|closed|eof/i.test(low)) return { error: msg, hint: "进程提前退出：多半是 command/args/env 写错，看 stderrTail 定位" };
  return { error: msg || "未知错误", hint: null };
}

/* ---------------- stdio ---------------- */

function resolveStdioCommand(command) {
  if (process.platform !== "win32") return command;
  if (/[/\\]/.test(command)) return command; // 已是路径
  if (/\.(cmd|bat|exe|com)$/i.test(command)) return command;
  if (/^(npx|npm|uvx|uv|pipx|deno|bun|yarn|pnpm|poetry)$/i.test(command)) return command + ".cmd";
  return command;
}

async function probeStdio(cfg, timeoutMs) {
  const command = resolveStdioCommand(String(cfg.command || ""));
  if (!command) throw new Error("stdio 探测需要 command");
  const args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
  const env = { ...process.env, ...(cfg.env && typeof cfg.env === "object" ? Object.fromEntries(Object.entries(cfg.env).map(([k, v]) => [String(k), String(v)])) : {}) };
  const startedAt = Date.now();
  const child = spawn(command, args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true, shell: false, cwd: cfg.cwd || void 0 });

  let stderrTail = "";
  child.stderr.on("data", (chunk) => {
    stderrTail = (stderrTail + String(chunk)).slice(-4000);
  });

  const pending = new Map(); // id → resolve
  let stdoutBuf = "";
  let exited = false;
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk;
    let nl;
    while ((nl = stdoutBuf.indexOf("\n")) >= 0) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (!line || line.length > 4_000_000) continue;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        continue; // 非 JSON-RPC 的噪声行直接跳过
      }
      if (msg && typeof msg === "object" && pending.has(msg.id)) {
        const settle = pending.get(msg.id);
        pending.delete(msg.id);
        settle(msg);
      }
    }
  });
  child.on("exit", () => {
    exited = true;
    for (const settle of pending.values()) settle({ __exited: true, stderrTail });
    pending.clear();
  });

  function send(message) {
    return new Promise((resolve, reject) => {
      if (message.id !== undefined) {
        const timer = setTimeout(() => {
          pending.delete(message.id);
          reject(new Error(message.id === 1 ? "initialize 超时（服务没在限时内返回 JSON-RPC 响应）" : "tools/list 超时"));
        }, timeoutMs);
        pending.set(message.id, (msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
      }
      try {
        child.stdin.write(JSON.stringify(message) + "\n");
      } catch (err) {
        reject(new Error(`写入 stdin 失败：${err?.message || err}`));
      }
      if (message.id === undefined) resolve({ accepted: true });
    });
  }

  try {
    const init = await send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } });
    if (init.__exited || init.error) {
      const why = init.error ? `服务返回错误：${init.error.message || JSON.stringify(init.error)}` : "服务进程提前退出";
      const e = new Error(why);
      e.stderrTail = stderrTail;
      throw e;
    }
    await send({ jsonrpc: "2.0", method: "notifications/initialized" }).catch(() => {});
    const list = await send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    if (list.error) throw new Error(`tools/list 失败：${list.error.message || JSON.stringify(list.error)}`);
    const norm = normalizeTools(list.result?.tools);
    return { kind: "stdio", durationMs: Date.now() - startedAt, ok: true, ...summarizeInit(init.result), ...norm, stderrTail: stderrTail ? stderrTail.slice(-600) : "" };
  } finally {
    try {
      child.stdin.end();
    } catch {
      /* 忽略 */
    }
    if (!exited) child.kill("SIGTERM");
    setTimeout(() => {
      if (!exited) {
        try {
          child.kill("SIGKILL");
        } catch {
          /* 忽略 */
        }
      }
    }, Math.min(2000, timeoutMs)).unref?.();
  }
}

/* ---------------- HTTP / SSE ---------------- */

function parseMaybeSse(text) {
  const body = String(text || "");
  if (body.includes("data:") && /event:\s*(message|endpoint)|^data:\s*\{/m.test(body)) {
    const messages = [];
    for (const line of body.split(/\r?\n/)) {
      const m = /^data:\s*(.+)$/.exec(line.trim());
      if (!m) continue;
      try {
        messages.push(JSON.parse(m[1]));
      } catch {
        /* 忽略坏行 */
      }
    }
    return messages;
  }
  try {
    return [JSON.parse(body)];
  } catch {
    return [];
  }
}

async function rpcHttp(url, message, headers, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify(message),
      signal: controller.signal,
      redirect: "follow",
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, messages: parseMaybeSse(text), text };
  } finally {
    clearTimeout(timer);
  }
}

async function probeHttp(cfg, timeoutMs) {
  const url = String(cfg.url || "");
  if (!/^https?:\/\//i.test(url)) throw new Error("HTTP 探测需要 http(s) 的 url");
  const baseHeaders = cfg.headers && typeof cfg.headers === "object" ? cfg.headers : {};
  const startedAt = Date.now();
  let session = "";
  const withSession = (extra = {}) => ({ ...baseHeaders, ...extra, ...(session ? { "mcp-session-id": session } : {}) });

  const init = await rpcHttp(url, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } }, baseHeaders, timeoutMs);
  if (init.status === 404 || init.status === 401 || init.status === 403) {
    throw new Error(`HTTP ${init.status}：检查 url 是否为 Streamable HTTP 端点、是否需要鉴权头`);
  }
  const initMsg = init.messages.find((m) => m.id === 1) || init.messages.find((m) => m.result || m.error);
  if (!initMsg || initMsg.error) {
    throw new Error(initMsg?.error ? `服务返回错误：${initMsg.error.message || JSON.stringify(initMsg.error)}` : `响应里没有 JSON-RPC initialize 结果（HTTP ${init.status}，前 120 字：${init.text.slice(0, 120)}）`);
  }
  session = init.headers.get("mcp-session-id") || init.headers.get("Mcp-Session-Id") || "";
  await rpcHttp(url, { jsonrpc: "2.0", method: "notifications/initialized" }, withSession(), Math.min(timeoutMs, 5000)).catch(() => {});
  const list = await rpcHttp(url, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, withSession(), timeoutMs);
  const listMsg = list.messages.find((m) => m.id === 2) || list.messages.find((m) => m.result?.tools);
  if (!listMsg || listMsg.error) throw new Error(listMsg?.error ? `tools/list 失败：${listMsg.error.message}` : `tools/list 无响应（HTTP ${list.status}）`);
  const norm = normalizeTools(listMsg.result?.tools);
  return { kind: "http", durationMs: Date.now() - startedAt, ok: true, ...summarizeInit(initMsg.result), ...norm, hasSession: Boolean(session) };
}

async function probeSse(cfg, timeoutMs) {
  const url = String(cfg.url || "");
  if (!/^https?:\/\//i.test(url)) throw new Error("SSE 探测需要 http(s) 的 url");
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const pending = new Map();
  let postUrl = "";
  let postSettled = null;
  const postReady = new Promise((resolve) => (postSettled = resolve));

  const baseHeaders = cfg.headers && typeof cfg.headers === "object" ? cfg.headers : {};
  try {
    const res = await fetch(url, { method: "GET", headers: { accept: "text/event-stream", ...baseHeaders }, signal: controller.signal });
    if (!res.ok) throw new Error(`SSE GET 返回 HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    const pump = (async () => {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let sep;
        while ((sep = buf.indexOf("\n\n")) >= 0) {
          const raw = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          let event = "message";
          const dataLines = [];
          for (const line of raw.split(/\r?\n/)) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          const data = dataLines.join("\n");
          if (event === "endpoint") {
            postUrl = new URL(data, url).toString();
            postSettled?.();
            continue;
          }
          if (!data) continue;
          try {
            const msg = JSON.parse(data);
            if (msg && pending.has(msg.id)) {
              const settle = pending.get(msg.id);
              pending.delete(msg.id);
              settle(msg);
            }
          } catch {
            /* 忽略 */
          }
        }
      }
    })().catch((err) => {
      for (const settle of pending.values()) settle({ __exited: true, message: err?.message });
    });

    await Promise.race([postReady, sleep(6000)]);
    if (!postUrl) throw new Error("没收到 endpoint 事件：这不是旧版 HTTP+SSE 端点，试试用 type=http");

    const call = async (message, waitMs) =>
      new Promise((resolve, reject) => {
        const to = setTimeout(() => {
          pending.delete(message.id);
          reject(new Error(message.id === 1 ? "initialize 超时" : "tools/list 超时"));
        }, waitMs);
        pending.set(message.id, (msg) => {
          clearTimeout(to);
          resolve(msg);
        });
        fetch(postUrl, { method: "POST", headers: { "content-type": "application/json", ...baseHeaders }, body: JSON.stringify(message), signal: controller.signal }).catch((err) => {
          clearTimeout(to);
          pending.delete(message.id);
          reject(err);
        });
      });

    const init = await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO } }, Math.min(timeoutMs, 10000));
    if (init.__exited || init.error) throw new Error(init.error ? `服务返回错误：${init.error.message}` : "SSE 流提前关闭");
    fetch(postUrl, { method: "POST", headers: { "content-type": "application/json", ...baseHeaders }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }), signal: controller.signal }).catch(() => {});
    const list = await call({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }, Math.min(timeoutMs, 10000));
    if (list.error) throw new Error(`tools/list 失败：${list.error.message}`);
    const norm = normalizeTools(list.result?.tools);
    const initMsg = init;
    return { kind: "sse", durationMs: Date.now() - startedAt, ok: true, ...summarizeInit(initMsg.result), ...norm };
  } finally {
    clearTimeout(timer);
    controller.abort();
    pump?.().catch?.(() => {});
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ---------------- 入口 ---------------- */

export async function probeMcpServer(cfg, { timeoutMs = 12000 } = {}) {
  const budget = Math.max(3000, Math.min(Number(timeoutMs) || 12000, 25000));
  const type = String(cfg.type || "").toLowerCase();
  const looksHttp = Boolean(cfg.url) && !cfg.command;
  try {
    if (cfg.command) return await probeStdio(cfg, budget);
    if (looksHttp) {
      if (type === "sse") return await probeSse(cfg, budget);
      try {
        return await probeHttp(cfg, budget);
      } catch (err) {
        if (type === "http") throw err;
        const wrapped = new Error(`${err?.message || err}`);
        wrapped.hint = "Streamable HTTP 握手失败，且未声明 type=sse；两种传输都试过了";
        throw wrapped;
      }
    }
    throw new Error("连接配置至少要 command（stdio）或 url（http/sse）之一");
  } catch (err) {
    return { ok: false, durationMs: 0, ...classifyError(err, err?.stderrTail || ""), stderrTail: err?.stderrTail ? String(err.stderrTail).slice(-600) : "" };
  }
}
