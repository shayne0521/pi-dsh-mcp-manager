#!/usr/bin/env node
/**
 * mysql-db-manager — MySQL 连接登记表 MCP 服务（只读）
 *
 * - 所有数据库连接信息保存在一个 JSON 登记表里（默认 ~/.mcp-manager/mysql/db-connections.json）
 * - 通过 MCP 工具增删改查连接登记，客户端只需配置本服务一次
 * - 严格只读：关键词拦截 + 会话级 READ ONLY 事务 + 建议配合数据库只读账号（三层防线）
 * - 仅依赖 mysql2；stdio 传输；日志走 stderr 且默认关闭
 */
import mysql from "mysql2/promise";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_NAME = "mysql-db-manager";
const SERVER_VERSION = "1.0.0";
/** 登记表位置：DB_REGISTRY_PATH 优先，否则数据目录 ~/.mcp-manager/mysql/db-connections.json */
const REGISTRY_PATH =
  process.env.DB_REGISTRY_PATH ||
  path.join(
    process.env.MCP_MANAGER_HOME || path.join(os.homedir(), ".mcp-manager"),
    "mysql",
    "db-connections.json",
  );
const ENABLE_LOGGING = /^(1|true|yes)$/i.test(process.env.ENABLE_LOGGING || "");
const MAX_ROWS = Math.max(1, parseInt(process.env.MAX_ROWS || "200", 10) || 200);
// SELECT 语句执行超时（毫秒），0 = 不限制。只对 SELECT 生效（MySQL 特性），EXPLAIN 不受限。
const MAX_EXECUTION_TIME_MS = parseInt(
  process.env.MAX_EXECUTION_TIME_MS || "30000",
  10,
);
const CONNECT_TIMEOUT_MS = parseInt(process.env.CONNECT_TIMEOUT_MS || "8000", 10);

const log = (level, ...args) => {
  if (ENABLE_LOGGING) console.error(`[${SERVER_NAME}][${level}]`, ...args);
};

/* ------------------------------------------------------------------ */
/* 登记表（registry）读写                                              */
/* ------------------------------------------------------------------ */

const emptyRegistry = () => ({ version: 1, active: null, connections: {} });

let registry = loadRegistry();

function loadRegistry() {
  if (!existsSync(REGISTRY_PATH)) {
    return emptyRegistry();
  }
  try {
    const data = JSON.parse(readFileSync(REGISTRY_PATH, "utf8"));
    if (!data || typeof data !== "object" || typeof data.connections !== "object") {
      throw new Error("结构不符");
    }
    return {
      version: 1,
      active: data.active ?? null,
      connections: data.connections ?? {},
    };
  } catch (err) {
    log("error", `登记表 ${REGISTRY_PATH} 解析失败:`, err.message);
    console.error(
      `[${SERVER_NAME}] 登记表文件损坏或格式不符：${REGISTRY_PATH}。` +
        `请修复该文件（可参考文档中的格式说明），或把它移走后由本服务重新生成。`,
    );
    process.exit(1);
  }
}

function saveRegistry() {
  const dir = path.dirname(REGISTRY_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  const tmp = REGISTRY_PATH + ".tmp";
  writeFileSync(tmp, JSON.stringify(registry, null, 2) + "\n", "utf8");
  renameSync(tmp, REGISTRY_PATH); // 原子替换，避免写一半损坏
}

/** 每次工具调用前从磁盘重读登记表：HTML 编辑器 / 手工修改即时生效，也不会被内存副本覆盖回去 */
function refreshRegistry() {
  if (!existsSync(REGISTRY_PATH)) return;
  try {
    const data = JSON.parse(readFileSync(REGISTRY_PATH, "utf8"));
    if (!data || typeof data !== "object" || typeof data.connections !== "object") return;
    registry = {
      version: 1,
      active: data.active ?? null,
      connections: data.connections ?? {},
    };
  } catch (err) {
    log("error", "登记表重读失败（本次沿用内存副本）:", err.message);
  }
}

const NAME_RE = /^[A-Za-z0-9_\-\u4e00-\u9fa5]{1,64}$/;

function sanitizeProfile(input, { partial = false, current = null, nameOptional = false } = {}) {
  const out = {};
  const src = partial && current ? { ...current, ...input } : input;

  out.name = String(src.name ?? "").trim();
  if (!NAME_RE.test(out.name)) {
    if (nameOptional) {
      out.name = "__inline_test__"; // 内联测试（不登记）时不需要合法名称
    } else {
      throw new Error("连接名称不合法：仅允许中英文、数字、下划线、连字符，长度 1-64");
    }
  }
  out.host = String(src.host ?? "").trim();
  if (!out.host) throw new Error("缺少必填参数：host");
  out.port = Number.parseInt(src.port ?? 3306, 10);
  if (!Number.isInteger(out.port) || out.port < 1 || out.port > 65535) {
    throw new Error("port 必须是 1-65535 的整数");
  }
  out.user = String(src.user ?? "").trim();
  if (!out.user) throw new Error("缺少必填参数：user");
  out.password = src.password == null ? "" : String(src.password);
  out.database = src.database == null ? "" : String(src.database).trim();
  out.ssl = Boolean(src.ssl);
  out.description = String(src.description ?? "").trim();
  return out;
}

/* ------------------------------------------------------------------ */
/* 连接池与测试                                                        */
/* ------------------------------------------------------------------ */

const pools = new Map(); // name -> { sig, pool }

function poolConfig(p) {
  return {
    host: p.host,
    port: p.port,
    user: p.user,
    password: p.password,
    database: p.database || undefined,
    connectTimeout: CONNECT_TIMEOUT_MS,
    connectionLimit: 5,
    dateStrings: true, // DATETIME/TIMESTAMP 按字符串返回，避免时区歧义
    multipleStatements: false, // 禁止多语句，杜绝拼接注入类风险
    ...(p.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

function getPool(p) {
  const sig = JSON.stringify(poolConfig(p));
  const cached = pools.get(p.name);
  if (cached && cached.sig === sig) return cached.pool;
  if (cached) {
    // 连接信息被外部修改（HTML 编辑器/手工编辑），旧池作废
    cached.pool.end().catch(() => {});
    serverFlavors.delete(p.name);
    log("info", `连接 ${p.name} 的配置已变更，重建连接池`);
  }
  const pool = mysql.createPool(poolConfig(p));
  pools.set(p.name, { sig, pool });
  return pool;
}

function closePool(name) {
  const cached = pools.get(name);
  if (cached) {
    cached.pool.end().catch((err) => log("error", `关闭连接池 ${name} 失败:`, err.message));
    pools.delete(name);
  }
}

async function testProfile(p) {
  const conn = await mysql.createConnection({
    ...poolConfig(p),
    connectionLimit: 1,
  });
  try {
    const [rows] = await conn.query("SELECT VERSION() AS v");
    const version = String(rows?.[0]?.v ?? "unknown");
    return {
      ok: true,
      serverVersion: version,
      serverType: /mariadb/i.test(version) ? "MariaDB" : "MySQL",
    };
  } finally {
    await conn.end().catch(() => {});
  }
}

/** 把 mysql2 的报错翻译成可操作的中文提示 */
function dbErrorHint(err) {
  const code = err?.code || "";
  const map = {
    ECONNREFUSED: "目标地址/端口连不上：核对 host 与 port，检查数据库是否允许远程连接、防火墙/安全组是否放行。",
    ETIMEDOUT: "连接超时：网络不通（VPN/防火墙），或云数据库白名单没有包含你的出口 IP。",
    ENOTFOUND: "域名解析失败：核对 host 是否写错。",
    ER_ACCESS_DENIED_ERROR: "账号或密码错误，或该账号不允许从你的 IP 登录。",
    ER_BAD_DB_ERROR: "数据库不存在，或账号没有该库的权限。",
    ER_NOT_SUPPORTED_AUTH_MODE: "服务端认证插件不被支持：MySQL 8 用 mysql2 驱动一般无此问题，检查账号认证插件。",
    HANDSHAKE_NO_SSL_SUPPORT: "服务端要求 SSL 连接：把该连接的 ssl 设为 true 后重试。",
    ECONNRESET: "连接被重置：常见于网络抖动或服务端强制 SSL。",
  };
  return map[code] || null;
}

/* ------------------------------------------------------------------ */
/* 只读防线                                                            */
/* ------------------------------------------------------------------ */

// 语句首关键词黑名单（忽略大小写；注释剥离后按分号分段逐段检查）
const WRITE_HEAD =
  /^(insert|update|delete|replace|merge|create|alter|drop|truncate|rename|grant|revoke|call|do|handler|load|lock|unlock|optimize|repair|install|uninstall|set|flush|kill|shutdown|prepare|execute|xa|savepoint|release|commit|rollback|start|begin|use)\b/i;

// 语句中任意位置出现的写语义
const WRITE_PATTERNS = [
  [/\binto\s+(outfile|dumpfile)\b/i, "SELECT ... INTO OUTFILE/DUMPFILE（写文件）"],
  [/\bload_file\s*\(/i, "load_file()（读服务端文件）"],
  [/\bfor\s+update\b/i, "SELECT ... FOR UPDATE（锁定读）"],
  [/\block\s+in\s+share\s+mode\b/i, "SELECT ... LOCK IN SHARE MODE（锁定读）"],
  [/\binto\s+@/i, "SELECT ... INTO @变量"],
  [/\banalyze\s+(table|view)\b/i, "ANALYZE TABLE/VIEW（写统计信息）"],
];

function stripComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/#[^\n]*/g, " ");
}

/** 返回 null 表示允许，否则返回拒绝原因 */
function checkReadOnly(sql) {
  const cleaned = stripComments(sql);
  const segments = cleaned
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length > 1) {
    return "禁止一次执行多条语句（分号分隔），请逐条执行。";
  }
  const seg = (segments[0] || "").trim();
  if (!seg) return "SQL 不能为空。";

  const head = seg.match(WRITE_HEAD);
  if (head) {
    return `写操作已被禁止（只读模式）：语句以 ${head[1].toUpperCase()} 开头。本连接仅允许 SELECT / SHOW / EXPLAIN / DESC 等读操作。`;
  }
  for (const [re, why] of WRITE_PATTERNS) {
    if (re.test(seg)) {
      return `写操作已被禁止（只读模式）：检测到 ${why}。`;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* 核心执行：服务端类型探测 + 会话级 READ ONLY 事务                     */
/* ------------------------------------------------------------------ */

const serverFlavors = new Map(); // 连接名 -> "mysql" | "mariadb"

async function detectFlavor(profile) {
  if (serverFlavors.has(profile.name)) return serverFlavors.get(profile.name);
  let flavor = "mysql";
  try {
    const [rows] = await getPool(profile).query("SELECT VERSION() AS v");
    if (/mariadb/i.test(String(rows?.[0]?.v || ""))) flavor = "mariadb";
  } catch (err) {
    log("error", "数据库版本探测失败，按 MySQL 处理:", err.message);
  }
  serverFlavors.set(profile.name, flavor);
  log("info", `连接 ${profile.name}: 服务端类型 ${flavor}`);
  return flavor;
}

/**
 * 开启只读事务。
 * - MySQL 5.7+/8.0：SET SESSION TRANSACTION READ ONLY（会话级）+ START TRANSACTION
 * - MariaDB：不实现 MySQL 的会话级访问模式，改用 START TRANSACTION READ ONLY
 *   （10.0 起支持，新版本强制执行，写入报 1792 错误）
 * 设置失败时降级为普通事务并继续——语句拦截与只读账号两层防线仍然生效。
 */
async function beginReadOnlyTransaction(conn, flavor) {
  try {
    if (flavor === "mariadb") {
      await conn.query("START TRANSACTION READ ONLY");
      return { sessionScoped: false };
    }
    await conn.query("SET SESSION TRANSACTION READ ONLY");
    await conn.beginTransaction();
    return { sessionScoped: true };
  } catch (err) {
    log("error", "只读事务设置失败，降级为普通事务（语句拦截与账号权限仍在）:", err.message);
    await conn.beginTransaction();
    return { sessionScoped: false, degraded: true };
  }
}

async function runReadOnlyQuery(profile, sql) {
  const flavor = await detectFlavor(profile);
  const pool = getPool(profile);
  const conn = await pool.getConnection();
  try {
    if (MAX_EXECUTION_TIME_MS > 0) {
      await conn
        .query("SET SESSION max_execution_time = ?", [MAX_EXECUTION_TIME_MS])
        .catch(() => {});
    }
    const tx = await beginReadOnlyTransaction(conn, flavor);
    let result;
    try {
      const t0 = Date.now();
      const [rows, fields] = await conn.query(sql);
      const durationMs = Date.now() - t0;
      await conn.rollback(); // 只读事务，查询完即回滚

      if (Array.isArray(rows)) {
        const totalRows = rows.length;
        const sliced = rows.slice(0, MAX_ROWS);
        result = {
          connection: profile.name,
          serverType: flavor,
          sql,
          columns: fields?.map((f) => f.name) ?? [],
          rowCount: totalRows,
          rows: sliced,
          truncated: totalRows > MAX_ROWS,
          truncationNote: totalRows > MAX_ROWS
            ? `结果共 ${totalRows} 行，仅返回前 ${MAX_ROWS} 行。如需更多请用 WHERE/LIMIT 收窄。`
            : undefined,
          durationMs,
        };
      } else {
        // 读语句正常不会走到这里（OK 包），防御性返回
        result = { connection: profile.name, serverType: flavor, sql, result: rows, durationMs };
      }
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw err;
    } finally {
      if (MAX_EXECUTION_TIME_MS > 0) {
        await conn.query("SET SESSION max_execution_time = 0").catch(() => {});
      }
      if (tx.sessionScoped) {
        // MySQL 路径：恢复会话为 READ WRITE；MariaDB 路径是事务级设置，无需恢复
        await conn.query("SET SESSION TRANSACTION READ WRITE").catch(() => {});
      }
    }
    return result;
  } finally {
    conn.release();
  }
}

/* ------------------------------------------------------------------ */
/* 工具实现                                                            */
/* ------------------------------------------------------------------ */

function publicView(p, isActive) {
  return {
    name: p.name,
    host: p.host,
    port: p.port,
    user: p.user,
    database: p.database || "(多库/未指定)",
    ssl: p.ssl,
    description: p.description || "",
    passwordSet: Boolean(p.password),
    isActive: Boolean(isActive),
  };
}

const tools = {
  list_connections: {
    description:
      "列出登记表中所有 MySQL 连接（密码不回显）。返回哪个连接是当前活动连接。",
    inputSchema: { type: "object", properties: {}, required: [] },
    async handler() {
      const list = Object.values(registry.connections).map((p) =>
        publicView(p, registry.active === p.name),
      );
      return {
        registryPath: REGISTRY_PATH,
        active: registry.active,
        count: list.length,
        connections: list,
      };
    },
  },

  add_connection: {
    description:
      "添加一个新的 MySQL 连接登记。默认先测试连接，测试通过才保存；密码会明文保存在本地登记表文件中。",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "连接名，唯一，如 projA 或 项目A" },
        host: { type: "string", description: "数据库地址" },
        port: { type: "integer", description: "端口，默认 3306" },
        user: { type: "string", description: "用户名（建议只读账号）" },
        password: { type: "string", description: "密码" },
        database: { type: "string", description: "默认数据库，可留空" },
        ssl: { type: "boolean", description: "是否使用 SSL，默认 false" },
        description: { type: "string", description: "备注，如：项目A生产库-只读" },
        test: { type: "boolean", description: "保存前是否测试连接，默认 true" },
        forceSave: { type: "boolean", description: "测试失败也强制保存，默认 false" },
      },
      required: ["name", "host", "user", "password"],
    },
    async handler(args) {
      if (registry.connections[args.name]) {
        throw new Error(
          `连接名 "${args.name}" 已存在。如需修改请用 update_connection，或换个名字。`,
        );
      }
      const p = sanitizeProfile(args);
      const doTest = args.test !== false;
      let testResult = null;
      if (doTest && args.forceSave !== true) {
        try {
          testResult = await testProfile(p);
        } catch (err) {
          throw new Error(
            `连接测试失败，未保存。${err.message}` +
              (dbErrorHint(err) ? ` 排查建议：${dbErrorHint(err)}` : "") +
              `（确认信息无误可传 forceSave=true 强制保存）`,
          );
        }
      }
      registry.connections[p.name] = p;
      if (!registry.active) registry.active = p.name;
      saveRegistry();
      log("info", `已添加连接 ${p.name} -> ${p.host}:${p.port}/${p.database}`);
      return {
        saved: true,
        tested: doTest,
        testResult,
        note: "密码已明文保存到本地登记表文件，请确保该文件权限可控、不进同步盘/代码仓库。",
        connection: publicView(p, registry.active === p.name),
      };
    },
  },

  update_connection: {
    description:
      "修改已有连接的字段（host/port/user/password/database/ssl/description）。未提供的字段保持不变。连接属性变更后默认重新测试。",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "要修改的连接名" },
        host: { type: "string" },
        port: { type: "integer" },
        user: { type: "string" },
        password: { type: "string", description: "不传则保持原密码" },
        database: { type: "string" },
        ssl: { type: "boolean" },
        description: { type: "string" },
        forceSave: { type: "boolean", description: "测试失败也保存，默认 false" },
      },
      required: ["name"],
    },
    async handler(args) {
      const old = registry.connections[args.name];
      if (!old) throw new Error(`连接 "${args.name}" 不存在。可用 list_connections 查看。`);
      const p = sanitizeProfile(args, { partial: true, current: old });
      const attrsChanged =
        old.host !== p.host ||
        old.port !== p.port ||
        old.user !== p.user ||
        old.password !== p.password ||
        old.database !== p.database ||
        old.ssl !== p.ssl;
      if (attrsChanged && args.forceSave !== true) {
        try {
          await testProfile(p);
        } catch (err) {
          throw new Error(
            `连接测试失败，未保存修改。${err.message}` +
              (dbErrorHint(err) ? ` 排查建议：${dbErrorHint(err)}` : "") +
              `（确认信息无误可传 forceSave=true 强制保存）`,
          );
        }
      }
      registry.connections[p.name] = p;
      saveRegistry();
      if (attrsChanged) {
        closePool(p.name); // 旧连接信息失效，丢弃缓存池
        serverFlavors.delete(p.name); // 可能换到了不同类型的服务端，重新探测
      }
      log("info", `已更新连接 ${p.name}`);
      return {
        saved: true,
        retested: attrsChanged && args.forceSave !== true,
        connection: publicView(p, registry.active === p.name),
      };
    },
  },

  remove_connection: {
    description: "删除一个连接登记，并关闭其连接池。若删除的是活动连接，活动连接置空。",
    inputSchema: {
      type: "object",
      properties: { name: { type: "string", description: "要删除的连接名" } },
      required: ["name"],
    },
    async handler(args) {
      const p = registry.connections[args.name];
      if (!p) throw new Error(`连接 "${args.name}" 不存在。可用 list_connections 查看。`);
      closePool(p.name);
      delete registry.connections[args.name];
      if (registry.active === args.name) registry.active = null;
      saveRegistry();
      log("info", `已删除连接 ${args.name}`);
      return { deleted: true, name: args.name };
    },
  },

  test_connection: {
    description:
      "测试连接是否可用。传 name 测试已登记的连接；或直接传 host/port/user/password/database/ssl 测试未登记的连接（不保存）。",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "已登记的连接名（与内联参数二选一）" },
        host: { type: "string" },
        port: { type: "integer" },
        user: { type: "string" },
        password: { type: "string" },
        database: { type: "string" },
        ssl: { type: "boolean" },
      },
      required: [],
    },
    async handler(args) {
      let p;
      if (args.name) {
        p = registry.connections[args.name];
        if (!p) throw new Error(`连接 "${args.name}" 不存在。`);
      } else {
        p = sanitizeProfile(args, { nameOptional: true });
      }
      try {
        const r = await testProfile(p);
        return { ok: true, name: args.name ?? p.name, ...r };
      } catch (err) {
        return {
          ok: false,
          name: args.name ?? p.name,
          error: err.message,
          code: err.code,
          hint: dbErrorHint(err),
        };
      }
    },
  },

  use_connection: {
    description:
      "切换当前活动连接，后续 mysql_query 不带 connection 参数时默认使用它。切换前会先测试连通性。",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "连接名" },
        force: { type: "boolean", description: "跳过连通性测试直接切换，默认 false" },
      },
      required: ["name"],
    },
    async handler(args) {
      const p = registry.connections[args.name];
      if (!p) throw new Error(`连接 "${args.name}" 不存在。可用 list_connections 查看。`);
      let testResult = null;
      if (args.force !== true) {
        try {
          testResult = await testProfile(p);
        } catch (err) {
          throw new Error(
            `连接测试失败，未切换。${err.message}` +
              (dbErrorHint(err) ? ` 排查建议：${dbErrorHint(err)}` : "") +
              `（可传 force=true 强制切换）`,
          );
        }
      }
      registry.active = p.name;
      saveRegistry();
      log("info", `活动连接切换为 ${p.name}`);
      return {
        switched: true,
        active: p.name,
        connection: publicView(p, true),
        testResult,
      };
    },
  },

  mysql_query: {
    description:
      "在登记的 MySQL 连接上执行只读 SQL（SELECT / SHOW / EXPLAIN / DESC）。写操作会被拒绝。connection 不传时使用当前活动连接。",
    inputSchema: {
      type: "object",
      properties: {
        sql: { type: "string", description: "要执行的只读 SQL（单条）" },
        connection: {
          type: "string",
          description: "连接名，可选；不传用当前活动连接",
        },
      },
      required: ["sql"],
    },
    async handler(args) {
      const sql = String(args.sql ?? "").trim();
      if (!sql) throw new Error("SQL 不能为空。");

      const blocked = checkReadOnly(sql);
      if (blocked) {
        return { connection: args.connection ?? registry.active, sql, blocked: true, reason: blocked };
      }

      let profile;
      if (args.connection) {
        profile = registry.connections[args.connection];
        if (!profile) {
          throw new Error(
            `连接 "${args.connection}" 不存在。可用 list_connections 查看可用连接。`,
          );
        }
      } else if (registry.active && registry.connections[registry.active]) {
        profile = registry.connections[registry.active];
      } else {
        throw new Error(
          "当前没有活动连接。请先用 use_connection 指定，或在参数里传 connection。",
        );
      }

      try {
        return await runReadOnlyQuery(profile, sql);
      } catch (err) {
        err.message = `[连接 ${profile.name} -> ${profile.host}:${profile.port}] ${err.message}`;
        throw err;
      }
    },
  },
};

const TOOL_LIST = Object.entries(tools).map(([name, t]) => ({
  name,
  description: t.description,
  inputSchema: t.inputSchema,
}));

/* ------------------------------------------------------------------ */
/* MCP stdio 协议                                                      */
/* ------------------------------------------------------------------ */

const SUPPORTED_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"];

function makeResult(id, result) {
  return { jsonrpc: "2.0", id, result };
}
function makeError(id, code, message, data) {
  return { jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } };
}

async function dispatch(msg) {
  const { id, method, params } = msg;

  // 通知类（无 id）：不回复
  if (id === undefined || id === null) {
    log("info", "notification:", method);
    return null;
  }

  switch (method) {
    case "initialize": {
      const requested = params?.protocolVersion;
      const version = SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
        ? requested
        : SUPPORTED_PROTOCOL_VERSIONS[SUPPORTED_PROTOCOL_VERSIONS.length - 1];
      return makeResult(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
        instructions:
          "MySQL 连接登记与只读查询服务。先用 list_connections 查看已登记连接，用 use_connection 切换，用 mysql_query 执行只读 SQL。",
      });
    }
    case "ping":
      return makeResult(id, {});
    case "tools/list":
      return makeResult(id, { tools: TOOL_LIST });
    case "tools/call": {
      refreshRegistry();
      const name = params?.name;
      const tool = tools[name];
      if (!tool) {
        return makeError(id, -32602, `未知工具: ${name}`);
      }
      try {
        const result = await tool.handler(params?.arguments ?? {});
        return makeResult(id, {
          content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
          isError: false,
        });
      } catch (err) {
        log("error", `工具 ${name} 执行失败:`, err?.message);
        const hint = err?.code ? dbErrorHint(err) : null;
        return makeResult(id, {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                { error: err?.message ?? String(err), code: err?.code, hint },
                null,
                2,
              ),
            },
          ],
          isError: true,
        });
      }
    }
    default:
      return makeError(id, -32601, `方法不存在: ${method}`);
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let idx;
  while ((idx = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    // eslint-disable-next-line no-loop-func
    handleLine(line);
  }
});
process.stdin.on("end", () => process.exit(0));

let chain = Promise.resolve(); // 顺序处理请求，避免输出交错
function handleLine(line) {
  chain = chain
    .then(async () => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        respond(makeError(null, -32700, "JSON 解析失败"));
        return;
      }
      if (Array.isArray(msg)) {
        const results = (await Promise.all(msg.map(dispatch))).filter(Boolean);
        if (results.length) respond(results); // 数组批量响应
        return;
      }
      const res = await dispatch(msg);
      if (res) respond(res);
    })
    .catch((err) => {
      log("error", "处理消息异常:", err);
    });
}

function respond(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
}

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
process.on("uncaughtException", (err) => log("error", "uncaughtException:", err));
process.on("unhandledRejection", (err) => log("error", "unhandledRejection:", err));

log("info", `启动完成。登记表: ${REGISTRY_PATH}（连接数 ${Object.keys(registry.connections).length}）`);
