/**
 * adapters.mjs — 连接方案适配器（让面板由 schema 驱动，新增 MCP 不必改 UI 代码）
 *
 * 一个适配器 = 一份描述文件（<数据目录>/adapters/<name>.adapter.json）+ 一份条目登记表
 * （默认同目录 <name>.entries.json）。描述文件说明：这个 MCP 的连接要填哪些字段、
 * 表格里展示哪些列、能不能测试连通、改完是即时生效还是要 /mcp reload。
 *
 * engine：
 *   json         通用登记表（面板自动渲染表单；条目由 Agent 或用户接进 MCP）
 *   mysql2       面板/工具真的会连一次库做连通性测试
 *   chrome-render条目渲染成 chrome-devtools-mcp 的 --config 文件（Chrome 区仍走专用 UI）
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import {
  DATA_HOME,
  DB_REGISTRY_PATH,
  assertName,
  collectServers,
  loadState,
  readJson,
  saveState,
  writeJson,
} from "./registry.mjs";

export const ADAPTER_DIR = path.join(DATA_HOME, "adapters");

/** 已有专用 UI 或不需要连接登记表的 MCP，不进入"未接管"列表 */
const RESERVED = {
  "chrome-devtools": "Chrome 连接方案区已接管（含抓取任务）",
  "mcp-hub": "插件自身服务，无需连接方案",
  "db-manager": "数据库连接区已接管",
  "qoder-context": "Qoder 内置检索服务，无需连接方案",
  office: "文档生成服务，无需连接方案",
};

const FIELD = (key, label, extra = {}) => ({ key, label, type: "string", required: false, ...extra });

/** 内置适配器：MySQL 区由它驱动（Chrome 区保留专用 UI，因为字段随 mode 变化） */
export const BUILTIN_ADAPTERS = {
  mysql: {
    name: "mysql",
    title: "数据库连接",
    description: "MySQL / MariaDB 生产库只读连接登记表（db-manager 热读，改完即时生效）",
    mcpServer: "db-manager",
    engine: "mysql2",
    hotReload: true,
    readonlyFromOutside: false,
    status: "ready",
    store: DB_REGISTRY_PATH,
    collection: "connections",
    activeField: "active",
    unique: "name",
    testable: true,
    listFields: ["host", "port", "user", "database", "description"],
    fields: [
      FIELD("name", "连接名 *", { required: true, placeholder: "青田县人民医院-只读" }),
      FIELD("host", "地址 *", { required: true, placeholder: "172.88.1.148" }),
      FIELD("port", "端口", { type: "number", default: 3306 }),
      FIELD("user", "用户名 *", { required: true, placeholder: "只读账号" }),
      FIELD("password", "密码 *", { type: "password", required: true, writeOnly: true, hint: "只写盘，界面与接口都不回显原文" }),
      FIELD("database", "默认库", { hint: "留空表示多库，查询时表名要带库名前缀" }),
    FIELD("serverName", "pi 服务名（可选）", { hint: "同步到 pi 时用的名字，字母/数字/_-；留空自动用 mysql-地址-端口" }),
      FIELD("ssl", "启用 SSL", { type: "boolean" }),
      FIELD("description", "备注", { type: "string" }),
    ],
    warnings: ["生产库请一律使用只读账号；root 等高权限账号会在界面上被提示"],
  },
};

function safeFileKey(name) {
  return String(name).replace(/[^\w\u4e00-\u9fa5.-]+/g, "_").slice(0, 80);
}

function ensureAdapterDir() {
  if (!existsSync(ADAPTER_DIR)) mkdirSync(ADAPTER_DIR, { recursive: true });
}

export function listAdapters() {
  ensureAdapterDir();
  const out = { ...BUILTIN_ADAPTERS };
  for (const f of (existsSync(ADAPTER_DIR) ? requireReaddir(ADAPTER_DIR) : []).filter((n) => n.endsWith(".adapter.json"))) {
    const a = readJson(path.join(ADAPTER_DIR, f), null);
    if (a?.name) out[a.name] = { ...a, builtin: false, file: path.join(ADAPTER_DIR, f) };
    else if (a) a.name = a.name || f.replace(/\.adapter\.json$/, "");
  }
  for (const [k, v] of Object.entries(BUILTIN_ADAPTERS)) out[k] = { ...v, builtin: true };
  return out;
}

function requireReaddir(dir) {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
}

export function saveAdapter(adapter) {
  ensureAdapterDir();
  const file = path.join(ADAPTER_DIR, `${safeFileKey(adapter.name)}.adapter.json`);
  writeJson(file, { ...adapter, file });
  return { adapter: { ...adapter, file }, file };
}

export function deleteAdapter(name) {
  const dir = ADAPTER_DIR;
  const file = path.join(dir, `${safeFileKey(name)}.adapter.json`);
  if (!existsSync(file)) throw new Error(`适配器 ${name} 不是自动生成的，无法删除`);
  rmSync(file);
  const entries = path.join(dir, `${safeFileKey(name)}.entries.json`);
  if (existsSync(entries)) rmSync(entries);
  return { removed: name };
}

/* ---------------- 通用条目读写 ---------------- */

function adapterStorePath(adapter) {
  if (adapter.store) return adapter.store;
  return path.join(ADAPTER_DIR, `${safeFileKey(adapter.name)}.entries.json`);
}

export function readAdapterEntries(adapter) {
  const file = adapterStorePath(adapter);
  const collection = adapter.collection || "entries";
  const data = readJson(file, { version: 1, active: null, [collection]: {} });
  return {
    file,
    collection,
    active: data.active ?? null,
    entries: Object.values(data[collection] || {}),
  };
}

function coerce(adapter, input) {
  const out = {};
  for (const f of adapter.fields) {
    const v = input[f.key];
    if (v === undefined) continue;
    if (f.type === "number") out[f.key] = v === "" ? undefined : Number(v);
    else if (f.type === "boolean") out[f.key] = v === true || /^(1|true|yes|on)$/i.test(String(v));
    else out[f.key] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}

export function upsertAdapterEntry(adapter, input) {
  const file = adapterStorePath(adapter);
  const collection = adapter.collection || "entries";
  const data = readJson(file, { version: 1, active: null, [collection]: {} });
  const keyField = adapter.unique || "name";
  const key = assertName(input[keyField], keyField);
  const existing = (data[collection] || {})[key];
  const merged = { ...(existing || {}), ...coerce(adapter, input), [keyField]: key };
  for (const f of adapter.fields) {
    if (f.required && merged[f.key] === undefined) throw new Error(`${f.label} 必填`);
    if (f.type === "password" && merged[f.key] === "" && existing) delete merged[f.key];
  }
  if (adapter.engine === "mysql2") {
    if (!merged.port) merged.port = 3306;
    if (merged.ssl === undefined) merged.ssl = false;
  }
  data[collection] = { ...(data[collection] || {}), [key]: merged };
  if (!data.active && !adapter.builtin) data.active = key;
  writeJson(file, data);
  return { saved: key, isNew: !existing, file, entry: maskEntry(adapter, merged) };
}

export function removeAdapterEntry(adapter, name) {
  const file = adapterStorePath(adapter);
  const collection = adapter.collection || "entries";
  const data = readJson(file, null);
  if (!data?.[collection]?.[name]) throw new Error(`未找到条目：${name}`);
  delete data[collection][name];
  if (data.active === name) data.active = null;
  writeJson(file, data);
  return { removed: name, active: data.active ?? null };
}

export function activateAdapterEntry(adapter, name) {
  const file = adapterStorePath(adapter);
  const collection = adapter.collection || "entries";
  const data = readJson(file, null);
  if (!data?.[collection]?.[name]) throw new Error(`未找到条目：${name}`);
  data.active = name;
  writeJson(file, data);
  return { active: name, file };
}

export function maskEntry(adapter, entry) {
  const out = { ...entry };
  for (const f of adapter.fields) if (f.type === "password" && out[f.key]) out[f.key] = "******";
  return out;
}

/* ---------------- 连通性测试 ---------------- */

export async function testDbConnection(spec) {
  const { default: mysql } = await import("mysql2/promise");
  const cfg = {
    host: spec.host,
    port: Number(spec.port) || 3306,
    user: spec.user,
    password: spec.password ?? "",
    connectTimeout: Number(spec.connectTimeout) || 8000,
  };
  if (spec.database) cfg.database = spec.database;
  if (spec.ssl) cfg.ssl = { rejectUnauthorized: false };
  const startedAt = Date.now();
  const conn = await mysql.createConnection(cfg);
  try {
    const [[row]] = await conn.query("SELECT VERSION() AS v");
    const version = String(row?.v || "");
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      serverVersion: version,
      serverType: /mariadb/i.test(version) ? "MariaDB" : "MySQL",
      host: cfg.host,
      port: cfg.port,
      database: spec.database || null,
    };
  } finally {
    await conn.end().catch(() => {});
  }
}

function hintFor(err, spec) {
  const msg = String(err?.code || err?.message || err);
  if (/ECONNREFUSED/i.test(msg)) return `端口没开或被防火墙挡：先确认 ${spec.host}:${spec.port || 3306} 可达`;
  if (/ETIMEDOUT|timed out/i.test(msg)) return "连接超时：多半不在同一网段/未连内网或跳板，先 ping 主机";
  if (/ER_ACCESS_DENIED/i.test(msg)) return "账号或密码不对，或该账号不允许从这个主机登录";
  if (/ER_BAD_DB_ERROR/i.test(msg)) return "指定的库不存在，留空表示多库模式";
  if (/ER_NOT_VALID_PASSWORD|password/i.test(msg)) return "密码校验失败";
  return null;
}

export async function testAdapterEntry(adapter, input) {
  if (adapter.engine !== "mysql2") {
    return { ok: false, error: `适配器 ${adapter.name} 的 engine=${adapter.engine}，面板不做真实连通测试；请在会话里让 Agent 验证` };
  }
  const spec = { ...input };
  const keyField = adapter.unique || "name";
  const passwordField = (adapter.fields.find((f) => f.type === "password") || {}).key;
  if (passwordField && (!spec[passwordField] || spec[passwordField] === "******")) {
    delete spec[passwordField];
    const stored = readAdapterEntries(adapter).entries.find((e) => e[keyField] === spec[keyField]);
    if (stored?.[passwordField]) spec[passwordField] = stored[passwordField];
  }
  if (!spec.host || !spec.user) throw new Error("测试要填 host 与 user");
  try {
    return await testDbConnection(spec);
  } catch (err) {
    return { ok: false, error: err?.message ?? String(err), code: err?.code, hint: hintFor(err, spec) };
  }
}

/* ---------------- 检测与生成 ---------------- */

export function dismissedAdapters() {
  return loadState().adaptersDismissed || [];
}

export function dismissServer(name) {
  const list = new Set(dismissedAdapters());
  list.add(name);
  saveState({ adaptersDismissed: [...list] });
  return { dismissed: name };
}

export function restoreServer(name) {
  const list = dismissedAdapters().filter((n) => n !== name);
  saveState({ adaptersDismissed: list });
  return { restored: name };
}

/** 已装 MCP 与适配器的对照结果 */
export function detectAdapters() {
  const adapters = listAdapters();
  const byServer = new Map();
  for (const a of Object.values(adapters)) if (a.mcpServer) byServer.set(a.mcpServer, a.name);
  const servers = collectServers();
  const dismissed = new Set(dismissedAdapters());
  const managed = [];
  const unmanaged = [];
  const reserved = [];
  for (const s of servers) {
    if (byServer.has(s.name)) managed.push({ server: s, adapter: adapters[byServer.get(s.name)].title, builtin: adapters[byServer.get(s.name)].builtin !== false });
    else if (RESERVED[s.name]) reserved.push({ server: s, reason: RESERVED[s.name] });
    else if (dismissed.has(s.name)) reserved.push({ server: s, reason: "你已标记为不需要连接方案" });
    else unmanaged.push(s);
  }
  const orphanAdapters = Object.values(adapters).filter((a) => a.mcpServer && !servers.some((s) => s.name === a.mcpServer));
  return { adapters, managed, unmanaged, reserved, orphanAdapters };
}

/** 从 MCP 的 command/args/env 猜一份适配器草稿（status=draft，等 Agent 在会话里补全） */
export function scaffoldAdapter(serverName, overrides = {}) {
  const servers = collectServers();
  const server = servers.find((s) => s.name === serverName);
  if (!server) throw new Error(`未找到 MCP 服务：${serverName}`);
  if (listAdapters()[serverName]) throw new Error(`适配器 ${serverName} 已存在`);
  const text = [server.command || "", ...(server.args || [])].join(" ").toLowerCase();
  const args = server.args || [];

  let engine = "json";
  let fields = [
    FIELD("name", "连接名 *", { required: true }),
    FIELD("endpoint", "地址/标识 *", { required: true, hint: "该 MCP 用来定位一个外部服务的字段" }),
    FIELD("description", "备注"),
  ];
  let note = "通用登记表：条目写在 adapters/<name>.entries.json，需要 Agent 把它接进 MCP（改 args/env 或生成 config 文件）。";

  if (/mysql|maria|postgres|redis|mongo|db|database/.test(text)) {
    engine = "json";
    fields = [
      FIELD("name", "连接名 *", { required: true }),
      FIELD("host", "地址 *", { required: true }),
      FIELD("port", "端口", { type: "number" }),
      FIELD("user", "用户名"),
      FIELD("password", "密码", { type: "password", writeOnly: true }),
      FIELD("database", "库名"),
      FIELD("description", "备注"),
    ];
    note = "看起来是数据库类 MCP：字段按 host/port/user/password/database 生成。若它自带 add_connection 一类工具，优先用它的工具登记，本表只作为统一视图。";
  }
  const configIdx = args.findIndex((a) => /--config|config$/i.test(String(a)));
  if (configIdx >= 0 && args[configIdx + 1]) {
    note = `该 MCP 启动时读一次配置文件（${args[configIdx + 1]}），改条目后需要 /mcp reload 才生效。`;
  }
  if (server.envKeys?.length) {
    fields.push(FIELD("env_" + server.envKeys[0], `环境变量 ${server.envKeys[0]}`, { hint: "该 MCP 用 env 传配置" }));
  }

  const adapter = {
    name: safeFileKey(serverName),
    title: `${serverName} 连接方案`,
    description: server.description || `为 MCP ${serverName} 自动生成的连接登记表`,
    mcpServer: serverName,
    engine,
    hotReload: configIdx >= 0 ? false : true,
    status: "draft",
    collection: "entries",
    activeField: "active",
    unique: "name",
    testable: false,
    listFields: fields.slice(0, 4).map((f) => f.key),
    fields,
    notes: [note],
    source: { command: server.command, args, envKeys: server.envKeys },
    createdAt: new Date().toISOString(),
  };
  const saved = saveAdapter({ ...adapter, ...overrides });
  const finalAdapter = { ...saved.adapter, status: overrides.status || adapter.status };
  // 预建登记表文件，面板与用户能直接看到条目存在哪
  const collection = finalAdapter.collection || "entries";
  if (!existsSync(adapterStorePath(finalAdapter))) {
    writeJson(adapterStorePath(finalAdapter), { version: 1, active: null, [collection]: {} });
  }
  return { ...saved, adapter: finalAdapter };
}

export function adapterWithEntries(adapter) {
  const store = readAdapterEntries(adapter);
  return {
    ...adapter,
    storeFile: store.file,
    active: store.active,
    entries: store.entries.map((e) => maskEntry(adapter, e)),
    count: store.entries.length,
  };
}

export function readAdapterFile(name) {
  const file = path.join(ADAPTER_DIR, `${safeFileKey(name)}.adapter.json`);
  if (!existsSync(file)) throw new Error(`适配器 ${name} 不存在（内置适配器无需文件）`);
  return JSON.parse(readFileSync(file, "utf8"));
}

/** 面板与 get_snapshot 用的完整适配器视图 */
export function adaptersPayload() {
  const d = detectAdapters();
  return {
    adapters: Object.values(d.adapters).map(adapterWithEntries),
    managed: d.managed.map((m) => ({ server: m.server.name, adapter: m.adapter, builtin: m.builtin })),
    unmanaged: d.unmanaged.map((s) => ({ name: s.name, source: s.source, kind: s.kind, command: s.command, args: s.args, envKeys: s.envKeys, managedBy: s.managedBy })),
    reserved: d.reserved.map((r) => ({ server: r.server.name, reason: r.reason })),
    orphanAdapters: d.orphanAdapters.map((a) => ({ name: a.name, title: a.title, mcpServer: a.mcpServer })),
    adapterDir: ADAPTER_DIR,
    dismissed: dismissedAdapters(),
  };
}
