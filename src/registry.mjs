/**
 * registry.mjs — 共享的数据层（hub-server 与 panel-server 都用它）
 *
 * 所有登记表都在同一个数据目录（env MCP_MANAGER_HOME 优先，否则 ~/.mcp-manager）：
 *   chrome/chrome-profiles.json      连接方案登记表
 *   chrome/chrome-connections.json   激活方案渲染出的 chrome-devtools-mcp 原生配置（真正生效的那份）
 *   chrome/scrape-tasks.json         抓取任务（网址/账号/提示词/限制词/触发词）
 *   mysql/db-connections.json        数据库连接登记表（db-server 热读）
 *   state.json                       配置生效快照（needsReload 判定）+ 面板运行信息
 *   backups/                         每次写盘前的历史副本
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";

export const HOME = os.homedir();
/** 数据目录：MCP_MANAGER_HOME 优先，否则 ~/.mcp-manager（与仓库位置无关，升级代码不会覆盖登记表） */
export const DATA_HOME = process.env.MCP_MANAGER_HOME || path.join(HOME, ".mcp-manager");
/** 1.3.0 之前的旧数据目录：首次启动时自动把空/缺的登记表从旧家搬过来（只补不盖） */
const LEGACY_HOME = path.join(HOME, ".qoder-mcp-manager");
export const CHROME_DIR = path.join(DATA_HOME, "chrome");
export const MYSQL_DIR = path.join(DATA_HOME, "mysql");
export const PROFILES_PATH = path.join(CHROME_DIR, "chrome-profiles.json");
export const CHROME_CONFIG_PATH = path.join(CHROME_DIR, "chrome-connections.json");
export const TASKS_PATH = path.join(CHROME_DIR, "scrape-tasks.json");
export const DB_REGISTRY_PATH = path.join(MYSQL_DIR, "db-connections.json");
export const STATE_PATH = path.join(DATA_HOME, "state.json");
export const BACKUP_DIR = path.join(DATA_HOME, "backups");

/**
 * 宿主客户端配置（含 mcpServers 的那个 JSON）：
 *   解析优先级：state.json 的 hostConfigOverride（面板「宿主配置」区热切换）
 *   → MCP_HOST_SETTINGS_PATH → QODER_SETTINGS_PATH → 常见位置自动探测 → 默认落点。
 * 其他宿主（Claude Desktop / Cursor / 自研 Agent / PiDeck）可显式设置 MCP_HOST_SETTINGS_PATH，
 * 也可以什么都不设，直接在面板里从候选列表选。
 */
const HOST_CONFIG_DEFAULT =
  process.env.MCP_HOST_SETTINGS_PATH ||
  process.env.QODER_SETTINGS_PATH ||
  [path.join(HOME, ".qoder", "settings.json"), path.join(HOME, ".qodercli", "settings.json")].find((p) =>
    existsSync(p),
  ) || path.join(HOME, ".qoder", "settings.json");

/** 兼容旧导出：模块加载时的默认解析结果 */
export const HOST_CONFIG_PATH = HOST_CONFIG_DEFAULT;

/** 当前生效的宿主配置路径（含面板热切换的 override） */
export function getHostConfigPath() {
  try {
    const st = readJson(STATE_PATH, {});
    const ov = typeof st.hostConfigOverride === "string" ? st.hostConfigOverride.trim() : "";
    if (ov && existsSync(ov)) return ov;
  } catch {
    /* state 读不到就退回默认解析 */
  }
  return HOST_CONFIG_DEFAULT;
}

/** 扫描来源清单：面板展示“从哪里识别到这些 MCP”，缺失时用户能自查 */
export function scanSources() {
  const host = getHostConfigPath();
  const pluginFile = path.join(path.dirname(host), "plugins", "installed_plugins_v2.json");
  return [
    { kind: "host", label: "宿主 mcpServers 配置", path: host, exists: existsSync(host) },
    { kind: "plugins", label: "插件清单（自带 MCP）", path: pluginFile, exists: existsSync(pluginFile) },
    { kind: "data", label: "登记表数据目录", path: DATA_HOME, exists: existsSync(DATA_HOME) },
  ];
}

/** 宿主配置文件风格：dsh=DSH 连接器存储；enabled-flag=pi mcp.json；disabled-map=Qoder/Claude 等 settings */
export function hostFileStyle(file) {
  if (/mcp_connector\.json$/i.test(file)) return "dsh";
  if (/mcp\.json$/i.test(file)) return "enabled-flag";
  return "disabled-map";
}

/** 把任意宿主文件读成统一的 { mcpServers } 视图；DSH 只映射非 OAuth 连接，其它字段原样保留在磁盘 */
export function readHostConfigAt(file) {
  const raw = readJson(file, {});
  if (hostFileStyle(file) !== "dsh") return raw;
  const out = { mcpServers: {} };
  for (const rec of Object.values(raw?.tables?.connections || {})) {
    if (!rec || typeof rec !== "object" || rec.kind === "oauth") continue;
    const cfg = { description: rec.name || rec.serverName };
    if (rec.transport === "stdio") {
      cfg.command = rec.command;
      cfg.args = Array.isArray(rec.args) ? rec.args : [];
      if (rec.env && Object.keys(rec.env).length) cfg.env = rec.env;
      if (rec.cwd) cfg.cwd = rec.cwd;
    } else {
      cfg.url = rec.url;
      cfg.type = rec.transport === "sse" ? "sse" : "http";
      if (rec.headers && Object.keys(rec.headers).length) cfg.headers = rec.headers;
    }
    if (rec.enabled === false) cfg.enabled = false;
    out.mcpServers[rec.serverName || rec.key] = cfg;
  }
  return out;
}

/** 把统一视图写回宿主文件；DSH 按 connectionRecordSchema 合并，保留 key/connectorId/kind/createdAt 与 OAuth/目录/授权表 */
export function writeHostConfigAt(file, host) {
  if (hostFileStyle(file) !== "dsh") {
    writeJson(file, host);
    return;
  }
  const raw = readJson(file, { unit: { name: "mcp_connector", version: 1 }, global: null, tables: { connections: {}, grants: {}, catalog: {} } });
  raw.tables = raw.tables || {};
  const conns = (raw.tables.connections = raw.tables.connections || {});
  const prevView = readHostConfigAt(file).mcpServers;
  const next = host.mcpServers || {};
  const now = Date.now();
  for (const [name, cfg] of Object.entries(next)) {
    if (!cfg || typeof cfg !== "object") continue;
    const existing = Object.values(conns).find((r) => r && r.kind !== "oauth" && (r.serverName === name || r.key === name));
    const rec = existing || {
      key: `mcp-manager-${name}`,
      connectorId: "mcp-manager",
      kind: "json",
      createdAt: now,
    };
    rec.name = cfg.description || name;
    rec.serverName = name;
    if (cfg.command) {
      rec.transport = "stdio";
      rec.command = cfg.command;
      rec.args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
      rec.env = cfg.env && typeof cfg.env === "object" ? cfg.env : {};
      if (cfg.cwd) rec.cwd = cfg.cwd;
      delete rec.url;
      delete rec.headers;
    } else if (cfg.url) {
      rec.transport = cfg.type === "sse" ? "sse" : "streamable-http";
      rec.url = cfg.url;
      if (cfg.headers) rec.headers = cfg.headers;
      delete rec.command;
      delete rec.args;
      delete rec.env;
    } else {
      continue; // 无 command/url 的条目不落盘
    }
    if (cfg.enabled === false) rec.enabled = false;
    else delete rec.enabled;
    rec.updatedAt = now;
    conns[rec.key] = rec;
  }
  for (const name of Object.keys(prevView)) {
    if (next[name]) continue;
    for (const [k, r] of Object.entries(conns)) {
      if (r && r.kind !== "oauth" && (r.serverName === name || r.key === name)) delete conns[k];
    }
  }
  writeJson(file, raw);
}

/** 已知宿主的候选配置文件：存在且能解析出 mcpServers 的才进列表 */
export function hostConfigCandidates() {
  const raw = [
    ["Pi (mcp.json)", path.join(HOME, ".pi", "agent", "mcp.json")],
    ["DSH (mcp_connector)", path.join(HOME, ".dsh", "storages", "mcp_connector.json")],
    ["Qoder", path.join(HOME, ".qoder", "settings.json")],
    ["Qoder CLI", path.join(HOME, ".qodercli", "settings.json")],
    ["Claude Desktop", path.join(process.env.APPDATA || path.join(HOME, "AppData", "Roaming"), "Claude", "claude_desktop_config.json")],
    ["Claude Code", path.join(HOME, ".claude.json")],
    ["Cursor", path.join(HOME, ".cursor", "mcp.json")],
    ["Windsurf", path.join(HOME, ".codeium", "windsurf", "mcp_config.json")],
    ["Pi (settings)", path.join(HOME, ".pi", "agent", "settings.json")],
  ];
  const out = [];
  for (const [label, file] of raw) {
    if (!existsSync(file)) continue;
    let serverCount = null;
    let disabledCount = null;
    try {
      const data = JSON.parse(readFileSync(file, "utf8"));
      if (hostFileStyle(file) === "dsh") {
        if (data?.tables?.connections && typeof data.tables.connections === "object") {
          const view = readHostConfigAt(file).mcpServers;
          serverCount = Object.keys(view).length;
          disabledCount = Object.values(view).filter((c) => c.enabled === false).length;
        }
      } else if (data && typeof data === "object" && data.mcpServers && typeof data.mcpServers === "object") {
        serverCount = Object.keys(data.mcpServers).length;
        const dis = data._disabledMcpServers;
        if (dis && typeof dis === "object") disabledCount = Object.keys(dis).length;
      }
    } catch {
      continue;
    }
    if (serverCount === null) continue;
    out.push({ label, path: file, exists: true, serverCount, disabledCount });
  }
  const current = getHostConfigPath();
  if (!out.some((c) => c.path === current)) {
    out.unshift({ label: "当前", path: current, exists: existsSync(current), serverCount: null, disabledCount: null });
  }
  return out;
}

/* ---------------- 基础读写 ---------------- */

function ensureDir(dir) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export function listFiles(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

export function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    return data && typeof data === "object" ? data : fallback;
  } catch (err) {
    throw new Error(`登记表 ${file} 不是合法 JSON：${err.message}`);
  }
}

/** 原子写入 + 保留一份 .bak */
export function writeJson(file, value) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2) + "\n", "utf8");
  if (existsSync(file)) copyFileSync(file, `${file}.bak`);
  renameSync(tmp, file);
}

export function backupFile(file, tag) {
  if (!existsSync(file)) return null;
  ensureDir(BACKUP_DIR);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dest = path.join(BACKUP_DIR, `${tag}-${stamp}-${process.pid}.json`);
  copyFileSync(file, dest);
  pruneBackups(tag);
  return dest;
}

function pruneBackups(tag) {
  const names = listFiles(BACKUP_DIR)
    .filter((n) => n.startsWith(`${tag}-`) && n.endsWith(".json"))
    .sort();
  for (const stale of names.slice(0, Math.max(0, names.length - 30))) {
    try {
      rmSync(path.join(BACKUP_DIR, stale));
    } catch {
      /* 忽略清理失败 */
    }
  }
}

export function ensureStores() {
  ensureDir(DATA_HOME);
  ensureDir(CHROME_DIR);
  ensureDir(MYSQL_DIR);
  ensureDir(BACKUP_DIR);
  if (!existsSync(PROFILES_PATH)) writeJson(PROFILES_PATH, { version: 1, active: null, profiles: {} });
  if (!existsSync(TASKS_PATH)) writeJson(TASKS_PATH, { version: 1, tasks: {} });
  if (!existsSync(DB_REGISTRY_PATH)) writeJson(DB_REGISTRY_PATH, { version: 1, active: null, connections: {} });
}

/** 登记表是否“空”（无条目且无 active）；读不动也当空 */
function isEmptyStore(file, key) {
  try {
    const d = JSON.parse(readFileSync(file, "utf8"));
    if (!d || typeof d !== "object") return true;
    if (key) return !Object.keys(d[key] || {}).length && !d.active;
    return !Object.keys(d).length;
  } catch {
    return true;
  }
}

/**
 * 旧目录自动迁移：~/.qoder-mcp-manager → ~/.mcp-manager。
 * 只在新目录对应文件缺失或为空时复制，绝不覆盖已有数据；state.json 不搬（指纹语义不同）。
 * 幂等：搬完后再启动不会重复动作。设 MCP_MANAGER_HOME 指向别处时同样生效（目标仍是当前 DATA_HOME）。
 */
export function migrateLegacyHome() {
  const moved = [];
  try {
    if (!existsSync(LEGACY_HOME)) return { moved, skipped: "no-legacy" };
    if (path.resolve(LEGACY_HOME) === path.resolve(DATA_HOME)) return { moved, skipped: "same-dir" };
    const plan = [
      [path.join(LEGACY_HOME, "mysql", "db-connections.json"), DB_REGISTRY_PATH, "connections"],
      [path.join(LEGACY_HOME, "chrome", "chrome-profiles.json"), PROFILES_PATH, "profiles"],
      [path.join(LEGACY_HOME, "chrome", "scrape-tasks.json"), TASKS_PATH, "tasks"],
      [path.join(LEGACY_HOME, "chrome", "chrome-connections.json"), CHROME_CONFIG_PATH, null],
    ];
    for (const [src, dst, key] of plan) {
      if (!existsSync(src)) continue;
      if (existsSync(dst) && !isEmptyStore(dst, key)) continue;
      ensureDir(path.dirname(dst));
      copyFileSync(src, dst);
      moved.push(path.basename(dst));
    }
    const legacyAdapters = path.join(LEGACY_HOME, "adapters");
    if (existsSync(legacyAdapters)) {
      const targetDir = path.join(DATA_HOME, "adapters");
      ensureDir(targetDir);
      for (const f of listFiles(legacyAdapters)) {
        if (!f.endsWith(".json")) continue;
        const dst = path.join(targetDir, f);
        if (existsSync(dst)) continue;
        copyFileSync(path.join(legacyAdapters, f), dst);
        moved.push("adapters/" + f);
      }
    }
  } catch {
    /* 迁移失败不阻断启动：面板仍可读当前目录 */
  }
  if (moved.length) console.log(`[registry] 已从旧目录 ${LEGACY_HOME} 自动迁移：${moved.join(", ")}`);
  return { moved };
}

/* ---------------- 通用 ---------------- */

const NAME_RE = /^[\w\u4e00-\u9fa5][\w\u4e00-\u9fa5 .:@-]{0,63}$/;

export function assertName(name, what = "名称") {
  if (typeof name !== "string" || !NAME_RE.test(name.trim())) {
    throw new Error(`${what}不合法：需 1-64 个字符，可含中文/字母/数字/_ . : @ 空格，且不以空格开头`);
  }
  return name.trim();
}

export const MASK = "******";

export function scrubEntry(entry) {
  const out = { ...entry };
  if (out.password) out.password = MASK;
  if (out.username) out.hasCredentials = true;
  return out;
}

export function splitList(value) {
  return String(value)
    .split(/[\n,，;；]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function fingerprint(...parts) {
  return createHash("sha256")
    .update(parts.join("\u0000"))
    .digest("hex")
    .slice(0, 16);
}

export function loadState() {
  return readJson(STATE_PATH, { version: 1, appliedFingerprint: null, updatedAt: null, panel: null });
}

export function saveState(patch) {
  const state = { ...loadState(), ...patch, updatedAt: new Date().toISOString() };
  writeJson(STATE_PATH, state);
  return state;
}

/* ---------------- 宿主 mcpServers ---------------- */

export function loadHostConfig() {
  return readHostConfigAt(getHostConfigPath());
}

function describeServer(name, cfg, source, plugin, enabled = true) {
  const args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
  const text = [name, ...args].join(" ");
  let kind = "stdio";
  if (cfg.url || cfg.serverUrl) kind = cfg.type || "http";
  else if (/streamable|sse/i.test(text)) kind = "http";
  if (cfg.enabled === false) enabled = false;
  return {
    name,
    source,
    kind,
    enabled,
    displayName: cfg.displayName || name,
    command: cfg.command || null,
    args,
    url: cfg.url || null,
    headerKeys: Object.keys(cfg.headers || {}),
    envKeys: Object.keys(cfg.env || {}),
    timeout: cfg.timeout ?? null,
    managedBy: plugin ? plugin.pluginName : null,
    pluginEnabled: plugin ? plugin.enabled : null,
    description: cfg.description || null,
  };
}

/** 本机所有 agent 宿主的 MCP 全景：每个配置文件一组，含来源标签与启用状态 */
export function scanHosts() {
  const current = getHostConfigPath();
  const groups = [];
  for (const cand of hostConfigCandidates()) {
    if (!cand.exists) continue;
    let data;
    try {
      data = readHostConfigAt(cand.path);
    } catch {
      continue;
    }
    if (!data || typeof data !== "object" || !data.mcpServers || typeof data.mcpServers !== "object") continue;
    const servers = [];
    for (const [name, cfg] of Object.entries(data.mcpServers)) {
      if (cfg && typeof cfg === "object") servers.push(describeServer(name, cfg, "host", null, true));
    }
    for (const [name, cfg] of Object.entries(data._disabledMcpServers || {})) {
      if (data.mcpServers[name] || !cfg || typeof cfg !== "object") continue;
      servers.push(describeServer(name, cfg, "host", null, false));
    }
    groups.push({
      label: cand.label,
      path: cand.path,
      current: cand.path === current,
      style: hostFileStyle(cand.path),
      count: servers.length,
      servers,
    });
  }
  return groups;
}

/** 当前生效的 MCP：宿主配置 + 被本工具停用的（enabled:false） + 已启用插件自带的服务 */
export function collectServers() {
  const host = loadHostConfig();
  const servers = [];
  const enabled = host.enabledPlugins || {};
  for (const [name, cfg] of Object.entries(host.mcpServers || {})) {
    servers.push(describeServer(name, cfg, "host", null, true));
  }
  for (const [name, cfg] of Object.entries(host._disabledMcpServers || {})) {
    if (host.mcpServers?.[name]) continue; // 双写的异常状态以 mcpServers 为准
    servers.push(describeServer(name, cfg, "host", null, false));
  }
  const pluginFile = path.join(path.dirname(getHostConfigPath()), "plugins", "installed_plugins_v2.json");
  const installed = readJson(pluginFile, { plugins: {} });
  for (const [id, records] of Object.entries(installed.plugins || {})) {
    const record = Array.isArray(records) ? records[records.length - 1] : records;
    if (!record?.installPath) continue;
    const manifest = readJson(path.join(record.installPath, ".qoder-plugin", "plugin.json"), {});
    const mcpFile = manifest.mcpServers
      ? path.join(record.installPath, String(manifest.mcpServers).replace(/^\.\//, ""))
      : existsSync(path.join(record.installPath, ".mcp.json"))
        ? path.join(record.installPath, ".mcp.json")
        : path.join(record.installPath, "mcp.json");
    const cfg = readJson(mcpFile, {});
    for (const [name, scfg] of Object.entries(cfg.mcpServers || {})) {
      servers.push(
        describeServer(name, scfg, "plugin", {
          pluginId: id,
          pluginName: manifest.displayName || manifest.name || name,
          enabled: enabled[id] !== false,
        }),
      );
    }
  }
  return servers;
}

export function setHostServer(name, cfg) {
  const host = loadHostConfig();
  host.mcpServers = host.mcpServers || {};
  host.mcpServers[name] = cfg;
  return host;
}

export function writeHostConfig(host, reason, log) {
  const file = getHostConfigPath();
  const backup = backupFile(file, "settings");
  writeHostConfigAt(file, host);
  if (log) log("info", `已写入宿主配置（${reason}），备份：${backup}`);
  return backup;
}

/* ---------------- Chrome 连接方案 ---------------- */

export const PROFILE_DEFAULTS = {
  name: "",
  mode: "launch",
  executablePath: "",
  channel: "",
  userDataDir: "",
  isolated: false,
  headless: false,
  viewport: "",
  proxyServer: "",
  chromeArgs: [],
  acceptInsecureCerts: false,
  browserUrl: "",
  debugPort: 9222,
  debugUserDataDir: "",
  wsEndpoint: "",
  description: "",
};

export function loadProfiles() {
  const data = readJson(PROFILES_PATH, { version: 1, active: null, profiles: {} });
  return {
    version: 1,
    active: data.active ?? null,
    profiles: data.profiles && typeof data.profiles === "object" ? data.profiles : {},
  };
}

export function deriveDebugUrl(profile) {
  return `http://127.0.0.1:${Number(profile.debugPort) || 9222}`;
}

export function parseViewport(value) {
  const m = String(value).match(/^\s*(\d+)\s*[xX*]\s*(\d+)\s*$/);
  if (!m) throw new Error(`viewport 需形如 1280x720，收到：${value}`);
  return { width: Number(m[1]), height: Number(m[2]) };
}

/** 按 mode 渲染成 chrome-devtools-mcp 原生配置；空值一律不写 */
export function renderChromeConfig(profile) {
  const out = {};
  const mode = profile.mode || "launch";
  if (mode === "browserUrl") {
    const url = profile.browserUrl || deriveDebugUrl(profile);
    if (!url) throw new Error("browserUrl 模式下必须提供 browserUrl 或 debugPort");
    out.browserUrl = url;
    return out;
  }
  if (mode === "wsEndpoint") {
    if (!profile.wsEndpoint) throw new Error("wsEndpoint 模式下必须提供 wsEndpoint");
    out.wsEndpoint = profile.wsEndpoint;
    return out;
  }
  if (mode !== "launch") throw new Error(`未知的 mode: ${mode}（支持 launch / browserUrl / wsEndpoint）`);

  if (profile.executablePath) out.executablePath = profile.executablePath;
  else if (profile.channel) out.channel = profile.channel;
  if (profile.userDataDir) out.userDataDir = profile.userDataDir;
  if (profile.isolated === true) out.isolated = true;
  if (profile.headless === true) out.headless = true;
  if (profile.viewport) out.viewport = parseViewport(profile.viewport);
  if (profile.proxyServer) out.proxyServer = profile.proxyServer;
  if (Array.isArray(profile.chromeArgs) && profile.chromeArgs.length) out.chromeArg = profile.chromeArgs;
  if (profile.acceptInsecureCerts === true) out.acceptInsecureCerts = true;
  if (!Object.keys(out).length) {
    throw new Error("该连接方案没有可写入的有效字段，请至少设置 executablePath / channel / userDataDir");
  }
  return out;
}

export function normalizeProfile(input, existing) {
  const merged = { ...PROFILE_DEFAULTS, ...(existing || {}), ...input };
  merged.name = assertName(input.name ?? existing?.name ?? merged.name, "连接方案名");
  if (!["launch", "browserUrl", "wsEndpoint"].includes(merged.mode)) {
    throw new Error(`mode 只能是 launch / browserUrl / wsEndpoint，收到：${merged.mode}`);
  }
  if (Array.isArray(merged.chromeArgs)) merged.chromeArgs = merged.chromeArgs.map(String);
  if (typeof merged.chromeArgs === "string") {
    merged.chromeArgs = merged.chromeArgs ? merged.chromeArgs.split(/\s+/).map(String) : [];
  }
  for (const key of ["isolated", "headless", "acceptInsecureCerts"]) {
    if (typeof merged[key] === "string") merged[key] = /^(1|true|yes)$/i.test(merged[key]);
  }
  if (merged.viewport) parseViewport(merged.viewport);
  merged.debugPort = Number(merged.debugPort) || 9222;
  return merged;
}

/** 保存方案；若它是激活方案则同时重渲染生效配置。返回 {store, rendered, backup} */
export function saveProfile(input) {
  const store = loadProfiles();
  const existing = store.profiles[String(input.name || "").trim()];
  const profile = normalizeProfile(input, existing);
  store.profiles[profile.name] = profile;
  let becameActive = false;
  if (!store.active) {
    store.active = profile.name;
    becameActive = true;
  }
  const willRender = store.active === profile.name;
  const rendered = willRender ? renderChromeConfig(profile) : null;
  writeJson(PROFILES_PATH, store);
  const backup = willRender ? backupFile(CHROME_CONFIG_PATH, "chrome-connections") : null;
  if (willRender) writeJson(CHROME_CONFIG_PATH, rendered);
  return { store, profile, becameActive, willRender, rendered, backup, isNew: !existing };
}

export function activateProfile(name, dryRun = false) {
  const store = loadProfiles();
  const profile = store.profiles[name];
  if (!profile) throw new Error(`未找到方案：${name}`);
  const rendered = renderChromeConfig(profile);
  if (dryRun) return { dryRun: true, profile: name, rendered };
  store.active = profile.name;
  writeJson(PROFILES_PATH, store);
  const backup = backupFile(CHROME_CONFIG_PATH, "chrome-connections");
  writeJson(CHROME_CONFIG_PATH, rendered);
  return { active: profile.name, rendered, backup };
}

export function chromeLaunchCommand(name, executablePathOverride) {
  const store = loadProfiles();
  const profile = store.profiles[name];
  if (!profile) throw new Error(`未找到方案：${name}`);
  const exe = executablePathOverride || profile.executablePath || "";
  const port = Number(profile.debugPort) || 9222;
  const dir = profile.debugUserDataDir || path.join(os.tmpdir(), `chrome-debug-${port}`);
  return {
    command: exe
      ? `"${exe}" --remote-debugging-port=${port} --user-data-dir="${dir}"`
      : `（缺少 Chrome 路径）--remote-debugging-port=${port} --user-data-dir="${dir}"`,
    browserUrl: deriveDebugUrl(profile),
    versionProbeUrl: `http://127.0.0.1:${port}/json/version`,
    warnings: [
      "启动前必须关闭所有 Chrome 窗口，否则调试端口不生效",
      "Chrome 136+ 禁止在默认用户目录开调试端口，user-data-dir 必须是独立目录",
      `调试端口开着期间本机任何程序都能控制这个浏览器，别登录敏感网站（目录：${dir}）`,
    ],
    isActive: store.active === profile.name,
  };
}

/* ---------------- 抓取任务 ---------------- */

export function loadTasks() {
  const data = readJson(TASKS_PATH, { version: 1, tasks: {} });
  return { version: 1, tasks: data.tasks && typeof data.tasks === "object" ? data.tasks : {} };
}

export function normalizeTask(input, existing) {
  const merged = {
    name: "",
    urls: [],
    connection: "",
    username: "",
    password: "",
    keywords: [],
    prompt: "",
    limits: [],
    notes: "",
    ...(existing || {}),
    ...input,
  };
  merged.name = assertName(input.name ?? existing?.name ?? merged.name, "任务名");
  if (typeof merged.urls === "string") merged.urls = splitList(merged.urls);
  merged.urls = merged.urls.map(String).filter(Boolean);
  for (const key of ["keywords", "limits"]) {
    if (typeof merged[key] === "string") merged[key] = splitList(merged[key]);
    merged[key] = (merged[key] || []).map(String).filter(Boolean);
  }
  if (!merged.urls.length) throw new Error("任务至少要有一个 urls 网址");
  if (!String(merged.prompt || "").trim()) {
    throw new Error("任务缺少 prompt（抓取提示词）：说明等什么加载、抓哪些字段、翻页规则、输出格式");
  }
  return merged;
}

export function saveTask(input) {
  const store = loadTasks();
  const existing = store.tasks[String(input.name || "").trim()];
  const task = normalizeTask(input, existing);
  if (task.connection) {
    const profiles = loadProfiles();
    if (!profiles.profiles[task.connection]) {
      throw new Error(
        `任务指向的连接方案 ${task.connection} 不存在，现有：${Object.keys(profiles.profiles).join(", ") || "（无）"}`,
      );
    }
  }
  store.tasks[task.name] = task;
  writeJson(TASKS_PATH, store);
  return { task: scrubEntry(task), isNew: !existing, raw: task };
}

/* ---------------- 数据库登记表（只读查看，写入由 db-server 负责） ---------------- */

export function readDbRegistry() {
  const db = readJson(DB_REGISTRY_PATH, { active: null, connections: {} });
  return {
    registryPath: DB_REGISTRY_PATH,
    active: db.active ?? null,
    connections: Object.values(db.connections || {}).map(scrubEntry),
  };
}

/* ---------------- reload 状态 ---------------- */

export function currentFingerprint() {
  const host = loadHostConfig();
  const chromeCfg = existsSync(CHROME_CONFIG_PATH) ? readFileSync(CHROME_CONFIG_PATH, "utf8") : "";
  return fingerprint(
    JSON.stringify(host.mcpServers || {}),
    JSON.stringify(host._disabledMcpServers || {}),
    JSON.stringify(host.enabledPlugins || {}),
    chromeCfg,
  );
}

export function reloadState() {
  const current = currentFingerprint();
  const state = loadState();
  return {
    needsReload: state.appliedFingerprint !== current,
    currentFingerprint: current,
    appliedFingerprint: state.appliedFingerprint,
    lastStateUpdate: state.updatedAt,
    hostConfigPath: getHostConfigPath(),
  };
}

export function markReloaded() {
  const state = saveState({ appliedFingerprint: currentFingerprint() });
  return { marked: true, appliedFingerprint: state.appliedFingerprint, at: state.updatedAt };
}

/* ---------------- 全量快照（面板与 Canvas 都用） ---------------- */

export function snapshot() {
  const profiles = loadProfiles();
  const tasks = loadTasks();
  return {
    generatedAt: new Date().toISOString(),
    dataHome: DATA_HOME,
    hostConfigPath: getHostConfigPath(),
    chromeConfigPath: CHROME_CONFIG_PATH,
    dbRegistryPath: DB_REGISTRY_PATH,
    reload: reloadState(),
    servers: collectServers(),
    chrome: {
      active: profiles.active,
      profiles: profiles.profiles,
      renderedConfig: existsSync(CHROME_CONFIG_PATH) ? readJson(CHROME_CONFIG_PATH, {}) : null,
    },
    tasks: Object.values(tasks.tasks).map(scrubEntry),
    db: readDbRegistry(),
  };
}

ensureStores();
migrateLegacyHome();
