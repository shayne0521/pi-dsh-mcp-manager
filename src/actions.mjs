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
  loadState,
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
  hostFileStyle,
  readHostConfigAt,
  writeHostConfigAt,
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
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { HOME, DATA_HOME, DB_REGISTRY_PATH } from "./registry.mjs";

/** pi 真实读的配置文件（PiDeck 设置→MCP 页编辑的也是它） */
const PI_MCP_FILE = path.join(HOME, ".pi", "agent", "mcp.json");
const MYSQL_NPX_PKG = "@benborla29/mcp-server-mysql";
/** 可选本地服务端路径文件（数据目录内，不入仓库）：首行写 dist/index.js 绝对路径即离线用本地源码 */
const MYSQL_PATH_FILE = path.join(DATA_HOME, "mysql-server-path.txt");

/**
 * MySQL MCP 服务端启动规格（可移植，源码不含任何个人路径）：
 *   1) env MCP_MYSQL_SERVER_PATH 指定的本地 dist/index.js（必须存在）→ node <path>
 *   2) ~/.mcp-manager/mysql-server-path.txt 首行路径存在 → node <path>（离线）
 *   3) 默认 → npx -y @benborla29/mcp-server-mysql（自动拉包，需 Node/npm）
 * 返回 { command, args, source }，source 供面板/日志展示。
 */
function mysqlServerSpec() {
  const env = process.env.MCP_MYSQL_SERVER_PATH;
  if (env) {
    if (!existsSync(env)) throw new Error(`MCP_MYSQL_SERVER_PATH 指向的文件不存在：${env}`);
    return { command: "node", args: [env], source: "local-env" };
  }
  try {
    const local = readFileSync(MYSQL_PATH_FILE, "utf8").split(/\r?\n/)[0].trim();
    if (local && existsSync(local)) return { command: "node", args: [local], source: "local-file" };
  } catch {
    /* 无该文件 → 走 npx */
  }
  return { command: "npx", args: ["-y", MYSQL_NPX_PKG], source: "npx" };
}

/** 把一批服务条目合入 pi 的 mcp.json：同 host+port 认旧条目更新；pi 自己的 enabled 开关优先；写前备份 */
function mergeIntoPiServers(entries) {
  const pi = readJson(PI_MCP_FILE, {});
  pi.mcpServers = pi.mcpServers || {};
  const added = [], updated = [];
  for (const { name, cfg, forceDisabled } of entries) {
    if (!cfg || typeof cfg !== "object") continue;
    let key = name;
    if (!pi.mcpServers[key]) {
      const dup = Object.entries(pi.mcpServers).find(([, e]) => e && e.env && cfg.env && String(e.env.MYSQL_HOST) === String(cfg.env.MYSQL_HOST) && String(e.env.MYSQL_PORT || 3306) === String(cfg.env.MYSQL_PORT || 3306));
      if (dup) key = dup[0];
    }
    const prev = pi.mcpServers[key];
    const merged = { ...(prev || {}), ...cfg };
    if (prev && prev.enabled !== undefined) merged.enabled = forceDisabled ? false : prev.enabled;
    else if (forceDisabled) merged.enabled = false;
    pi.mcpServers[key] = merged;
    (prev ? updated : added).push(key);
  }
  const backup = existsSync(PI_MCP_FILE) ? backupFile(PI_MCP_FILE, "pi-mcp") : null;
  writeJson(PI_MCP_FILE, pi);
  return { target: PI_MCP_FILE, added, updated, backup };
}

function findAdapter(name) {
  const a = listAdapters()[name];
  if (!a) throw new Error(`未找到适配器：${name}`);
  return a;
}

/** 在宿主 mcpServers 里找出某个数据库条目对应的服务名（serverName > host+port 匹配 > mysql-<host>-<port>） */
function findEntryServerKey(servers, entry) {
  const wanted = /^[A-Za-z0-9_-]{1,60}$/.test(String(entry.serverName || "")) ? String(entry.serverName) : null;
  if (wanted && servers[wanted]) return wanted;
  const byHost = Object.entries(servers || {}).find(([, e]) => e?.env && String(e.env.MYSQL_HOST) === String(entry.host) && String(e.env.MYSQL_PORT || "3306") === String(entry.port || 3306));
  if (byHost) return byHost[0];
  const slug = String(entry.host || "").replace(/[^0-9a-zA-Z]/g, "-");
  const fallback = `mysql-${slug}-${entry.port || 3306}`;
  if (servers?.[fallback]) return fallback;
  return null;
}

/** 自动同步开关（服务端 state.json，默认开）：mysql 登记表增删改后自动对齐 pi */
function autoSyncEnabled() {
  try {
    return loadState().autoSyncToPi !== false;
  } catch {
    return true;
  }
}

function withAutoSync(adapter, r) {
  if (adapter && adapter.name === "mysql" && autoSyncEnabled()) {
    try {
      r.piSync = actions["db/sync-target"]({});
    } catch (err) {
      r.piSync = { ok: false, error: err?.message || String(err) };
    }
  }
  return r;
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
  return hostFileStyle(file) !== "disabled-map"; // pi mcp.json 与 DSH 都用 enabled 旗标
}

function writeHostAt(file, host, reason) {
  const backup = backupFile(file, "settings");
  writeHostConfigAt(file, host);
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
  const host = readHostConfigAt(file);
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
    const host = readHostConfigAt(file);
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
    const host = readHostConfigAt(file);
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

  /* ---------------- pi 真实配置桥接 ---------------- */
  /** 把「当前读写目标」宿主的 mcpServers（含停用表）导入 pi 的 mcp.json */
  "pi/apply-host": (b) => {
    const source = resolveHostFile(b);
    if (/mcp\.json$/i.test(source) && path.resolve(source) === path.resolve(PI_MCP_FILE)) throw new Error("当前读写目标已经是 pi 的配置，无需导入");
    const src = readHostConfigAt(source);
    const entries = [
      ...Object.entries(src.mcpServers || {}).map(([name, cfg]) => ({ name, cfg, forceDisabled: false })),
      ...Object.entries(src._disabledMcpServers || {}).map(([name, cfg]) => ({ name, cfg, forceDisabled: true })),
    ];
    if (!entries.length) throw new Error("当前目标里没有 mcpServers 条目");
    const r = mergeIntoPiServers(entries);
    return { ...r, source, note: "pi 新会话或 /mcp 重连后生效；运行中的旧会话不会自动更新" };
  },
  /** 数据库登记表 → 目标宿主配置全量对齐（默认=当前读写目标；targetPath 可指定候选内任意宿主）：
   *  新增/更新/改名/删除孤儿；同 host+port 认旧条目；目标自身 enabled 优先；写前备份。
   *  pi/DSH/Qoder 等格式由 readHostConfigAt/writeHostConfigAt 统一转换。 */
  "db/sync-target": (b) => {
    const targetFile = b.targetPath ? resolveHostFile({ hostPath: b.targetPath }) : getHostConfigPath();
    const raw = readJson(DB_REGISTRY_PATH, { connections: {} });
    const list = Object.values(raw.connections || {});
    if (!list.length && b.prune === false) throw new Error("登记表里还没有数据库连接");
    const spec = mysqlServerSpec();
    const pi = readHostConfigAt(targetFile);
    pi.mcpServers = pi.mcpServers || {};
    const added = [], updated = [], renamed = [], removed = [];
    const used = new Set();
    for (const c of list) {
      const port = String(c.port || 3306);
      const hostSlug = String(c.host || "").replace(/[^0-9a-zA-Z]/g, "-");
      const cfg = {
        command: spec.command,
        args: spec.args,
        env: {
          MYSQL_HOST: String(c.host || ""), MYSQL_PORT: port, MYSQL_USER: String(c.user || ""), MYSQL_PASS: String(c.password || ""), MYSQL_DB: "",
          ALLOW_INSERT_OPERATION: "false", ALLOW_UPDATE_OPERATION: "false", ALLOW_DELETE_OPERATION: "false", ALLOW_SQLALTER_OPERATION: "false", ALLOW_SQLDROP_OPERATION: "false",
        },
        description: `MySQL 只读：${c.name || hostSlug}${c.description ? " · " + c.description : ""}`,
      };
      let key = null;
      const dup = Object.entries(pi.mcpServers).find(([, e]) => e?.env && String(e.env.MYSQL_HOST) === String(c.host) && String(e.env.MYSQL_PORT || "3306") === port);
      if (dup) key = dup[0];
      const wanted = /^[A-Za-z0-9_-]{1,60}$/.test(String(c.serverName || "")) ? String(c.serverName) : null;
      const desired = wanted || key || `mysql-${hostSlug}-${port}`;
      if (key) {
        const merged = { ...pi.mcpServers[key], ...cfg };
        if (pi.mcpServers[key].enabled !== undefined) merged.enabled = pi.mcpServers[key].enabled;
        if (key !== desired) {
          delete pi.mcpServers[key];
          renamed.push(`${key} → ${desired}`);
        } else updated.push(key);
        pi.mcpServers[desired] = merged;
      } else {
        // 新同步条目默认关闭，仅登记表 active 指向的那一条默认开启（激活按钮即宿主开关）
        if (raw.active && c.name === raw.active) delete cfg.enabled;
        else cfg.enabled = false;
        pi.mcpServers[desired] = cfg;
        added.push(desired);
      }
      used.add(desired);
    }
    if (b.prune !== false) {
      for (const [k, e] of Object.entries(pi.mcpServers)) {
        if (used.has(k) || !e || typeof e !== "object") continue;
        const synced = e.env && e.env.MYSQL_HOST && (String(e.description || "").startsWith("MySQL 只读") || e.env.ALLOW_INSERT_OPERATION === "false");
        if (!synced) continue; // 非本工具同步生成的条目（如 chrome-devtools）不动
        const still = list.some((c) => String(c.host) === String(e.env.MYSQL_HOST) && String(c.port || 3306) === String(e.env.MYSQL_PORT || 3306));
        if (!still) {
          delete pi.mcpServers[k];
          removed.push(k);
        }
      }
    }
    const backup = existsSync(targetFile) ? backupFile(targetFile, "host-sync") : null;
    writeHostConfigAt(targetFile, pi);
    return { target: targetFile, style: hostFileStyle(targetFile), mysqlSource: spec.source, added, updated, renamed, removed, backup, note: "宿主新会话/重连后生效；口令已写入目标配置（本机明文）" };
  },
  /** 兼容别名：显式同步到 pi（不受当前读写目标影响） */
  "db/sync-pi": (b) => actions["db/sync-target"]({ ...b, targetPath: PI_MCP_FILE }),

  /* ---------------- reload 与主题 ---------------- */
  "reload/mark": () => markReloaded(),
  "reload/state": () => ({ ...reloadState(), hostConfigPath: getHostConfigPath() }),
  "theme/set": (b) => {
    if (b.value !== "light" && b.value !== "dark") throw new Error("theme 只能是 light 或 dark");
    saveState({ panelTheme: b.value });
    return { theme: b.value };
  },
  "settings/autosync": (b) => {
    saveState({ autoSyncToPi: Boolean(b.on) });
    return { autoSyncToPi: Boolean(b.on) };
  },

  /* ---------------- 全量快照 ---------------- */
  snapshot: () => {
    const snap = snapshot();
    const adapters = adaptersPayload();
    // 给 mysql 条目附上“当前读写目标”里的真实开关状态（hostEnabled/hostServer）
    try {
      const hostServers = readHostConfigAt(getHostConfigPath()).mcpServers || {};
      for (const a of adapters.adapters || []) {
        if (a.name !== "mysql") continue;
        for (const e of a.entries || []) {
          const key = findEntryServerKey(hostServers, e);
          e.hostServer = key;
          e.hostEnabled = key ? hostServers[key].enabled !== false : null;
        }
      }
    } catch {
      /* 读宿主失败不影响快照 */
    }
    return {
      ...snap,
      adapters,
      hosts: scanHosts(),
      autoSyncToPi: autoSyncEnabled(),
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
  "adapter/entry-upsert": (b) => {
    const a = findAdapter(b.adapter);
    return withAutoSync(a, upsertAdapterEntry(a, b.entry || b));
  },
  "adapter/entry-remove": (b) => {
    const a = findAdapter(b.adapter);
    return withAutoSync(a, removeAdapterEntry(a, b.name));
  },
  "adapter/entry-activate": (b) => {
    const a = findAdapter(b.adapter);
    return withAutoSync(a, activateAdapterEntry(a, b.name));
  },
  /** mysql 条目开关：直接切“当前读写目标”宿主配置里对应 MCP 的 enabled（pi 只动 pi，DSH 只动 DSH） */
  "adapter/entry-toggle": (b) => {
    const a = findAdapter(b.adapter);
    if (a.name !== "mysql") throw new Error("仅 mysql 连接支持宿主开关切换");
    const name = assertName(b.name);
    const raw = readJson(DB_REGISTRY_PATH, { connections: {} });
    const entry = raw.connections?.[name];
    if (!entry) throw new Error(`未找到数据库连接：${name}`);
    const targetFile = resolveHostFile(b);
    // 先对齐一次，保证目标宿主里存在对应服务（新条目/刚切目标时）
    const sync = actions["db/sync-target"]({ targetPath: targetFile });
    const host = readHostConfigAt(targetFile);
    const servers = host.mcpServers || {};
    const key = findEntryServerKey(servers, entry);
    if (!key) throw new Error("目标宿主配置里找不到对应的 MySQL 服务");
    const curEnabled = servers[key].enabled !== false;
    const enabled = b.enabled !== undefined ? Boolean(b.enabled) : !curEnabled;
    if (enabled) delete servers[key].enabled;
    else servers[key].enabled = false;
    const backup = existsSync(targetFile) ? backupFile(targetFile, "host-toggle") : null;
    writeHostConfigAt(targetFile, host);
    if (enabled) {
      raw.active = name;
      writeJson(DB_REGISTRY_PATH, raw);
    } else if (raw.active === name) {
      raw.active = null;
      writeJson(DB_REGISTRY_PATH, raw);
    }
    return { name, serverKey: key, enabled, target: targetFile, style: hostFileStyle(targetFile), backup, sync };
  },
  "adapter/entry-test": async (b) => testAdapterEntry(findAdapter(b.adapter), b.entry || {}),
};
