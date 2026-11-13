/**
 * actions.mjs — 面板与 API 共用的业务动作表（与 MCP 工具同一套逻辑）
 *
 * 每个动作：(body) => result（可 async）。抛错 = 失败，HTTP 层转成 { ok:false, error }。
 * 新增动作只改这里：panel-server.mjs 与 api-server.mjs 自动获得。
 */
import {
  CHROME_CONFIG_PATH,
  HOST_CONFIG_PATH,
  PROFILES_PATH,
  TASKS_PATH,
  activateProfile,
  chromeLaunchCommand,
  getHostConfigPath,
  hostConfigCandidates,
  loadHostConfig,
  loadProfiles,
  loadTasks,
  markReloaded,
  readJson,
  reloadState,
  renderChromeConfig,
  saveProfile,
  saveTask,
  saveState,
  scanSources,
  scanHosts,
  backupFile,
  setHostServer,
  snapshot,
  writeHostConfig,
  writeJson,
} from "./registry.mjs";
import {
  adaptersPayload,
  activateAdapterEntry,
  deleteAdapter,
  dismissServer,
  listAdapters,
  removeAdapterEntry,
  restoreServer,
  scaffoldAdapter,
  testAdapterEntry,
  upsertAdapterEntry,
} from "./adapters.mjs";
import { probeMcpServer } from "./mcp-probe.mjs";

function findAdapter(name) {
  const a = listAdapters()[name];
  if (!a) throw new Error(`未找到适配器：${name}`);
  return a;
}

function assertName(name) {
  if (typeof name !== "string" || !/^[\w\u4e00-\u9fa5][\w\u4e00-\u9fa5 .:@-]{0,63}$/.test(name.trim())) {
    throw new Error("服务名不合法：1-64 个字符，可含中文/字母/数字/_ . : @ 空格");
  }
  return name.trim();
}

/** 解析动作目标宿主：缺省=当前读写目标；hostPath 必须在候选清单里（防任意路径写） */
function resolveHostFile(b) {
  const p = String((b && b.hostPath) || "");
  if (!p || p === getHostConfigPath()) return getHostConfigPath();
  const cand = hostConfigCandidates().find((c) => c.path === p && c.exists);
  if (!cand) throw new Error("hostPath 不在候选宿主配置清单里：" + p);
  return p;
}

function isPiStyle(file) {
  return /mcp\.json$/i.test(file);
}

function writeHostAt(file, host, reason) {
  const backup = backupFile(file, "settings");
  writeJson(file, host);
  return backup;
}

/** 从请求体拼出一份标准 mcpServers 条目 */
function buildServerConfig(b) {
  if (b.url) {
    const cfg = { url: b.url };
    if (b.type) cfg.type = b.type;
    if (b.headers && Object.keys(b.headers).length) cfg.headers = b.headers;
    return cfg;
  }
  if (!b.command) throw new Error("stdio 连接需要 command；HTTP/SSE 连接需要 url");
  const cfg = { command: b.command, args: Array.isArray(b.args) ? b.args.map(String) : [] };
  if (b.env && Object.keys(b.env).length) cfg.env = b.env;
  return cfg;
}

/** 读取一个已登记（含停用）服务的完整配置；env/headers 原文只在服务端用，不回显 */
function serverEntryConfig(name, hostPath) {
  const file = hostPath ? resolveHostFile({ hostPath }) : getHostConfigPath();
  const host = readJson(file, {});
  const found = (host.mcpServers || {})[name] ?? (host._disabledMcpServers || {})[name];
  if (!found) throw new Error(`未找到 MCP 服务：${name}`);
  return found;
}

export const actions = {
  /* ---------------- Chrome 连接方案 ---------------- */
  "chrome/upsert": (b) => {
    const r = saveProfile(b.profile || b);
    return { saved: r.profile.name, isNew: r.isNew, active: r.store.active, renderedConfig: r.rendered, reload: reloadState() };
  },
  "chrome/activate": (b) => {
    const r = activateProfile(b.name, Boolean(b.dryRun));
    return { ...r, reload: reloadState(), configPath: CHROME_CONFIG_PATH };
  },
  "chrome/remove": (b) => {
    const store = loadProfiles();
    if (!store.profiles[b.name]) throw new Error(`未找到方案：${b.name}`);
    if (store.active === b.name) throw new Error("该方案是当前激活方案，请先切换别的方案再删除");
    delete store.profiles[b.name];
    writeJson(PROFILES_PATH, store);
    return { removed: b.name, reload: reloadState() };
  },
  "chrome/launch-cmd": (b) => chromeLaunchCommand(b.name),
  "chrome/preview": (b) => {
    const store = loadProfiles();
    const p = store.profiles[b.name];
    if (!p) throw new Error(`未找到方案：${b.name}`);
    return { name: b.name, rendered: renderChromeConfig(p) };
  },

  /* ---------------- 抓取任务 ---------------- */
  "tasks/upsert": (b) => {
    const r = saveTask(b.task || b);
    return { saved: r.task.name, isNew: r.isNew, needsReload: false, note: "抓取任务即时生效" };
  },
  "tasks/remove": (b) => {
    const store = loadTasks();
    if (!store.tasks[b.name]) throw new Error(`未找到任务：${b.name}`);
    delete store.tasks[b.name];
    writeJson(TASKS_PATH, store);
    return { removed: b.name };
  },

  /* ---------------- 宿主 mcpServers ---------------- */
  "mcp/add": (b) => {
    const name = assertName(b.name);
    const host = loadHostConfig();
    host.mcpServers = host.mcpServers || {};
    if (host.mcpServers[name] && !b.overwrite) throw new Error(`MCP 服务 ${name} 已存在，勾选覆盖或改用修改`);
    const cfg = buildServerConfig(b);
    if (b.timeout) cfg.timeout = Number(b.timeout);
    if (b.description) cfg.description = b.description;
    if (b.displayName) cfg.displayName = b.displayName;
    delete (host._disabledMcpServers || {})[name];
    const backup = writeHostConfig(setHostServer(name, cfg), `add ${name}`);
    return { name, config: { ...cfg, env: Object.keys(cfg.env || {}), headers: Object.keys(cfg.headers || {}) }, backup, reload: reloadState() };
  },
  "mcp/update": (b) => {
    const name = assertName(b.name);
    const host = loadHostConfig();
    const cfg = (host.mcpServers || {})[name] ?? (host._disabledMcpServers || {})[name];
    if (!cfg) throw new Error(`未找到 MCP 服务：${name}`);
    for (const k of ["command", "url", "timeout", "description", "displayName", "type"]) if (b[k] !== undefined) cfg[k] = b[k];
    if (Array.isArray(b.args)) cfg.args = b.args;
    if (b.env) cfg.env = { ...(cfg.env || {}), ...b.env };
    if (b.headers) cfg.headers = { ...(cfg.headers || {}), ...b.headers };
    if (b.command !== undefined || b.url !== undefined) {
      if (b.url) {
        delete cfg.command;
        delete cfg.args;
        delete cfg.env;
      } else {
        delete cfg.url;
        delete cfg.headers;
      }
    }
    const inEnabled = Boolean((host.mcpServers || {})[name]);
    const backup = writeHostConfig(host, `update ${name}`);
    if (!inEnabled) {
      const h2 = loadHostConfig();
      h2._disabledMcpServers[name] = cfg;
      writeHostConfig(h2, `update-disabled ${name}`);
    }
    return { name, backup, reload: reloadState() };
  },
  "mcp/remove": (b) => {
    const name = assertName(b.name);
    const host = loadHostConfig();
    if (!host.mcpServers?.[name] && !host._disabledMcpServers?.[name]) throw new Error(`未找到 MCP 服务：${name}`);
    delete host.mcpServers?.[name];
    delete host._disabledMcpServers?.[name];
    const backup = writeHostConfig(host, `remove ${name}`);
    return { removed: name, backup, reload: reloadState() };
  },
  /** 热切换：pi 风格（mcp.json）写 enabled:false；其它宿主把条目挪进 _disabledMcpServers（配置不丢，随时切回） */
  "mcp/disable": (b) => {
    const name = assertName(b.name);
    const file = resolveHostFile(b);
    const host = readJson(file, {});
    const cfg = (host.mcpServers || {})[name];
    if (!cfg) throw new Error(`未找到 MCP 服务：${name}`);
    if (cfg.enabled === false || host._disabledMcpServers?.[name]) throw new Error(`${name} 已经是停用状态`);
    let backup;
    if (isPiStyle(file)) {
      cfg.enabled = false;
      backup = writeHostAt(file, host, `disable ${name}`);
    } else {
      delete host.mcpServers[name];
      host._disabledMcpServers = { ...(host._disabledMcpServers || {}), [name]: cfg };
      backup = writeHostAt(file, host, `disable ${name}`);
    }
    return { disabled: name, hostPath: file, backup, reload: reloadState() };
  },
  "mcp/enable": (b) => {
    const name = assertName(b.name);
    const file = resolveHostFile(b);
    const host = readJson(file, {});
    let backup;
    if (isPiStyle(file)) {
      const cfg = (host.mcpServers || {})[name];
      if (!cfg) throw new Error(`未找到 MCP 服务：${name}`);
      if (cfg.enabled !== false) throw new Error(`${name} 已经是启用状态`);
      delete cfg.enabled;
      backup = writeHostAt(file, host, `enable ${name}`);
    } else {
      const cfg = (host._disabledMcpServers || {})[name];
      if (!cfg) throw new Error(host.mcpServers?.[name] ? `${name} 已经是启用状态` : `未找到停用的 MCP 服务：${name}`);
      delete host._disabledMcpServers[name];
      host.mcpServers = { ...(host.mcpServers || {}), [name]: cfg };
      backup = writeHostAt(file, host, `enable ${name}`);
    }
    return { enabled: name, hostPath: file, backup, reload: reloadState() };
  },
  /** 探活：{ name, hostPath? } 测已登记的；{ config } 测还没保存的（新增界面试连） */
  "mcp/probe": async (b) => {
    const cfg = b.name ? serverEntryConfig(assertName(b.name), b.hostPath) : b.config;
    if (!cfg || typeof cfg !== "object") throw new Error("probe 需要 name 或 config");
    const r = await probeMcpServer(cfg, { timeoutMs: Number(b.timeoutMs) || 12000 });
    if (!r.ok) return r;
    return { ...r, source: b.name ? "registered" : "inline" };
  },
  /** 一键导入宿主配置里的 another-host 文件（可选）：把任意含 mcpServers 的 JSON 文本合并进来 */
  "mcp/import-json": (b) => {
    let parsed;
    try {
      parsed = JSON.parse(String(b.json || ""));
    } catch (err) {
      throw new Error(`粘贴内容不是合法 JSON：${err.message}`);
    }
    const src = parsed.mcpServers && typeof parsed.mcpServers === "object" ? parsed.mcpServers : parsed;
    if (!src || typeof src !== "object" || Array.isArray(src)) throw new Error("没找到 mcpServers 结构");
    const names = Object.keys(src);
    if (!names.length) throw new Error("mcpServers 是空的");
    const host = loadHostConfig();
    host.mcpServers = host.mcpServers || {};
    const added = [];
    const skipped = [];
    for (const n of names) {
      const key = assertName(n);
      if (host.mcpServers[key] && !b.overwrite) {
        skipped.push(key);
        continue;
      }
      const cfg = src[n];
      if (!cfg || typeof cfg !== "object") {
        skipped.push(`${key}（不是对象）`);
        continue;
      }
      host.mcpServers[key] = cfg;
      delete (host._disabledMcpServers || {})[key];
      added.push(key);
    }
    const backup = added.length ? writeHostConfig(host, `import-json ${added.length}`) : null;
    return { added, skipped, backup, reload: reloadState() };
  },

  /* ---------------- 宿主配置文件切换与本机扫描 ---------------- */
  "host/candidates": () => ({ candidates: hostConfigCandidates(), current: getHostConfigPath(), defaultPath: HOST_CONFIG_PATH }),
  "hosts/scan": () => ({ hosts: scanHosts(), current: getHostConfigPath() }),
  "host/use": (b) => {
    const p = String(b.path || "").trim();
    if (!p) throw new Error("host/use 需要 path");
    const known = hostConfigCandidates().some((c) => c.path === p);
    if (!known && !b.force) throw new Error("该路径不在候选列表里（存在且含 mcpServers 才在候选）。确认要切换请带 force");
    saveState({ hostConfigOverride: p });
    return { using: p, reload: reloadState(), snapshotHint: "切换后第一次 snapshot 会读到新宿主的服务列表" };
  },

  /* ---------------- reload 与主题 ---------------- */
  "reload/mark": () => markReloaded(),
  "reload/state": () => ({ ...reloadState(), hostConfigPath: getHostConfigPath() }),
  "theme/set": (b) => {
    if (b.value !== "light" && b.value !== "dark") throw new Error("theme 只能是 light 或 dark");
    saveState({ panelTheme: b.value });
    return { theme: b.value };
  },

  /* ---------------- 全量快照 ---------------- */
  snapshot: () => {
    const snap = snapshot();
    return {
      ...snap,
      adapters: adaptersPayload(),
      hosts: scanHosts(),
      api: { hostConfigPath: getHostConfigPath(), candidates: hostConfigCandidates(), scan: scanSources() },
    };
  },

  /* ---------------- 连接方案适配器：新增 MCP 不改面板代码 ---------------- */
  "adapter/scaffold": (b) => {
    const r = scaffoldAdapter(b.serverName, b.overrides || {});
    return { scaffolded: r.adapter.name, status: r.adapter.status, file: r.file, title: r.adapter.title, fields: r.adapter.fields.length };
  },
  "adapter/delete": (b) => deleteAdapter(b.name),
  "adapter/dismiss": (b) => dismissServer(b.serverName),
  "adapter/restore": (b) => restoreServer(b.serverName),
  "adapter/entry-upsert": (b) => upsertAdapterEntry(findAdapter(b.adapter), b.entry || b),
  "adapter/entry-remove": (b) => removeAdapterEntry(findAdapter(b.adapter), b.name),
  "adapter/entry-activate": (b) => activateAdapterEntry(findAdapter(b.adapter), b.name),
  "adapter/entry-test": async (b) => testAdapterEntry(findAdapter(b.adapter), b.entry || {}),
};
