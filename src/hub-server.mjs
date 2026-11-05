#!/usr/bin/env node
/**
 * mcp-connection-hub — MCP 连接与配置管理服务（stdio JSON-RPC，零第三方依赖）
 *
 * 数据层全部在 registry.mjs：宿主 mcpServers、Chrome 连接方案、抓取任务、数据库登记表、reload 状态。
 * 本文件只负责 MCP 工具面与 stdio 协议，外加本地 Web 管理面板的启停。
 */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  BACKUP_DIR,
  CHROME_CONFIG_PATH,
  DATA_HOME,
  HOST_CONFIG_PATH,
  PROFILES_PATH,
  TASKS_PATH,
  activateProfile,
  assertName,
  chromeLaunchCommand,
  currentFingerprint,
  loadHostConfig,
  loadProfiles,
  loadTasks,
  markReloaded,
  readJson,
  readDbRegistry,
  reloadState,
  renderChromeConfig,
  saveProfile,
  saveState,
  saveTask,
  setHostServer,
  snapshot,
  writeHostConfig,
  writeJson,
  backupFile,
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
  saveAdapter,
  testAdapterEntry,
  upsertAdapterEntry,
} from "./adapters.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_NAME = "mcp-connection-hub";
const SERVER_VERSION = "1.1.0";
const SUPPORTED_PROTOCOL_VERSIONS = ["2024-11-05", "2025-03-26", "2025-06-18"];
const ENABLE_LOGGING = /^(1|true|yes)$/i.test(process.env.ENABLE_LOGGING || "");
const PANEL_PATH = path.join(__dirname, "panel-server.mjs");
const PANEL_READY = path.join(DATA_HOME, "panel-ready.json");

const log = (level, ...args) => {
  if (ENABLE_LOGGING) console.error(`[${SERVER_NAME}][${level}]`, ...args);
};

/* ---------------- 本地 Web 管理面板 ---------------- */

function panelInfo() {
  const panel = loadPanelState().panel || readReadyFile();
  if (!panel) return { running: false, info: null };
  let alive = false;
  try {
    process.kill(panel.pid, 0);
    alive = true;
  } catch {
    alive = false;
  }
  if (!alive) {
    saveState({ panel: null });
    clearReadyFile();
    return { running: false, info: panel, note: "进程已不在，状态已清理" };
  }
  return { running: true, info: panel };
}

function readReadyFile() {
  if (!existsSync(PANEL_READY)) return null;
  const info = readJson(PANEL_READY, null);
  return info?.pid && info.url ? { pid: info.pid, url: info.url, port: info.port, startedAt: info.at } : null;
}

function clearReadyFile() {
  try {
    if (existsSync(PANEL_READY)) rmSync(PANEL_READY);
  } catch {
    /* 忽略 */
  }
}

function loadPanelState() {
  return readJson(path.join(DATA_HOME, "state.json"), { version: 1, panel: null });
}

/* ---------------- MCP 工具 ---------------- */

const str = (description) => ({ type: "string", description });
const arr = (description) => ({ type: "array", items: { type: "string" }, description });

const tools = {
  get_environment: {
    description: "查看数据目录、宿主配置文件位置、各登记表条目数与 reload 状态。排查「改哪儿了」的第一步。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => {
      const profiles = loadProfiles();
      const tasks = loadTasks();
      const db = readDbRegistry();
      return {
        dataHome: DATA_HOME,
        hostConfigPath: HOST_CONFIG_PATH,
        hostConfigExists: existsSync(HOST_CONFIG_PATH),
        chromeConfigPath: CHROME_CONFIG_PATH,
        backupsDir: BACKUP_DIR,
        counts: {
          chromeProfiles: Object.keys(profiles.profiles).length,
          activeChromeProfile: profiles.active,
          scrapeTasks: Object.keys(tasks.tasks).length,
          dbConnections: db.connections.length,
          activeDbConnection: db.active,
        },
        panel: panelInfo(),
        reload: reloadState(),
      };
    },
  },

  get_snapshot: {
    description: "一次拿全量快照（MCP 列表 + Chrome 方案 + 抓取任务 + 数据库连接 + reload 状态），生成 Canvas 面板或回答「现在都有什么」时用它。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => ({ ...snapshot(), adapters: adaptersPayload(), panel: panelInfo() }),
  },

  list_mcp_servers: {
    description: "列出宿主当前安装/配置的所有 MCP 服务（宿主配置文件里的 mcpServers + 已启用插件自带的），含来源、类型、命令与参数。env 值不回显，只给键名。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => ({ servers: snapshot().servers, hostConfigPath: HOST_CONFIG_PATH }),
  },

  add_mcp_server: {
    description: "向宿主配置写入一个新的 MCP 服务（stdio 用 command+args，http/sse 用 url）。写入前自动备份原配置。返回备份路径与 needsReload。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("MCP 服务名，唯一"),
        command: str("stdio 类型的可执行文件，如 node / npx / 绝对路径"),
        args: arr("stdio 参数数组，按顺序"),
        env: { type: "object", description: "环境变量键值（可选）", additionalProperties: { type: "string" } },
        url: str("http/sse 类型的服务地址（与 command 二选一）"),
        type: str("http/sse 时的协议：streamable-http 或 sse"),
        timeout: { type: "number", description: "单次调用超时毫秒（可选）" },
        description: str("备注（可选）"),
        overwrite: { type: "boolean", description: "同名已存在时是否覆盖，默认 false" },
      },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const name = assertName(a.name, "MCP 服务名");
      const host = loadHostConfig();
      host.mcpServers = host.mcpServers || {};
      if (host.mcpServers[name] && !a.overwrite) {
        throw new Error(`MCP 服务 ${name} 已存在，要修改请传 overwrite=true 或改用 update_mcp_server`);
      }
      const cfg = {};
      if (a.url) {
        cfg.url = a.url;
        if (a.type) cfg.type = a.type;
      } else {
        if (!a.command) throw new Error("stdio 服务必须提供 command（或改用 url 形式）");
        cfg.command = a.command;
        cfg.args = Array.isArray(a.args) ? a.args.map(String) : [];
      }
      if (a.env && Object.keys(a.env).length) cfg.env = a.env;
      if (a.timeout) cfg.timeout = Number(a.timeout);
      if (a.description) cfg.description = a.description;
      const backup = writeHostConfig(setHostServer(name, cfg), `add ${name}`, log);
      return { name, config: cfg, backup, reload: reloadState() };
    },
  },

  update_mcp_server: {
    description: "修改已有 MCP 服务的 command/args/env/url/timeout/description（未传的字段保持不变）。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("要修改的 MCP 服务名"),
        command: str("新的 command"),
        args: arr("新的参数数组（整体替换）"),
        env: { type: "object", description: "要合并的环境变量", additionalProperties: { type: "string" } },
        url: str("新的 url"),
        timeout: { type: "number" },
        description: str("新的备注"),
      },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const host = loadHostConfig();
      const cfg = (host.mcpServers || {})[a.name];
      if (!cfg) throw new Error(`未找到 MCP 服务：${a.name}`);
      for (const key of ["command", "url", "timeout", "description"]) {
        if (a[key] !== undefined) cfg[key] = a[key];
      }
      if (Array.isArray(a.args)) cfg.args = a.args.map(String);
      if (a.env) cfg.env = { ...(cfg.env || {}), ...a.env };
      const backup = writeHostConfig(host, `update ${a.name}`, log);
      return { name: a.name, config: cfg, backup, reload: reloadState() };
    },
  },

  remove_mcp_server: {
    description: "从宿主配置删除一个 MCP 服务（删除前备份）。只删配置，不动插件文件。",
    inputSchema: {
      type: "object",
      properties: { name: str("要删除的 MCP 服务名") },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const host = loadHostConfig();
      if (!host.mcpServers?.[a.name]) throw new Error(`未找到 MCP 服务：${a.name}`);
      delete host.mcpServers[a.name];
      const backup = writeHostConfig(host, `remove ${a.name}`, log);
      return { removed: a.name, backup, reload: reloadState() };
    },
  },

  get_reload_state: {
    description: "判断当前 MCP/连接配置相对上次生效快照是否有改动（needsReload=true 时用户需要执行 /mcp reload 或重启）。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => reloadState(),
  },

  mark_reloaded: {
    description: "把当前配置快照记为已生效。用户确认已经 /mcp reload 或重启后调用，用于清除 needsReload 提示。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => markReloaded(),
  },

  /* ---- Chrome ---- */
  list_chrome_profiles: {
    description: "列出所有 Chrome 连接方案（launch / browserUrl / wsEndpoint）与当前激活方案，并显示已渲染的激活配置内容。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => {
      const { active, profiles } = loadProfiles();
      return {
        active,
        profiles: Object.values(profiles),
        renderedConfig: existsSync(CHROME_CONFIG_PATH) ? readJson(CHROME_CONFIG_PATH, {}) : null,
        configPath: CHROME_CONFIG_PATH,
        reload: reloadState(),
      };
    },
  },

  upsert_chrome_profile: {
    description: "新增或修改 Chrome 连接方案。mode=launch（MCP 自己起浏览器）/ browserUrl（连已运行的 Chrome，填 browserUrl 或 debugPort）/ wsEndpoint（直连 ws 端点）。若改的正是激活方案，会同步重渲染生效配置。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("方案名，如 canary、连现有Chrome"),
        mode: str("launch | browserUrl | wsEndpoint"),
        executablePath: str("Chrome 可执行文件绝对路径（launch 模式可选）"),
        channel: str("stable/beta/canary/dev（与 executablePath 二选一）"),
        userDataDir: str("用户数据目录（launch）"),
        isolated: { type: "boolean", description: "临时独立用户目录（launch）" },
        headless: { type: "boolean" },
        viewport: str("形如 1280x720"),
        proxyServer: str("代理地址"),
        chromeArgs: arr("Chrome 启动参数，如 --disable-gpu"),
        acceptInsecureCerts: { type: "boolean" },
        browserUrl: str("形如 http://127.0.0.1:9222（browserUrl 模式）"),
        debugPort: { type: "number", description: "调试端口，默认 9222，browserUrl 模式可只填这个" },
        debugUserDataDir: str("调试专用用户目录（Chrome 136+ 不允许用默认目录）"),
        wsEndpoint: str("形如 ws://127.0.0.1:9222/devtools/browser/<id>"),
        description: str("备注"),
      },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const r = saveProfile(a);
      return {
        saved: r.profile.name,
        isNew: r.isNew,
        active: r.store.active,
        becameActive: r.becameActive,
        profile: r.profile,
        renderedConfig: r.rendered,
        backup: r.backup,
        reload: r.willRender ? reloadState() : null,
      };
    },
  },

  remove_chrome_profile: {
    description: "删除一个 Chrome 连接方案。禁止删除当前激活方案（先切换再删）。",
    inputSchema: {
      type: "object",
      properties: { name: str("方案名") },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const store = loadProfiles();
      if (!store.profiles[a.name]) throw new Error(`未找到方案：${a.name}`);
      if (store.active === a.name) throw new Error("该方案是当前激活方案，请先激活其他方案再删除");
      delete store.profiles[a.name];
      writeJson(PROFILES_PATH, store);
      return { removed: a.name, active: store.active, profiles: Object.keys(store.profiles) };
    },
  },

  activate_chrome_profile: {
    description: "切换激活的 Chrome 连接方案：更新登记表并把该方案完整覆盖渲染进 chrome-connections.json（MCP 真正读取的文件）。之后 needsReload 为 true，需要用户执行 /mcp reload。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("要激活的方案名"),
        dryRun: { type: "boolean", description: "只预览渲染结果，不写盘" },
      },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const r = activateProfile(a.name, Boolean(a.dryRun));
      if (r.dryRun) return r;
      const needsReload = reloadState().needsReload;
      return {
        ...r,
        configPath: CHROME_CONFIG_PATH,
        reload: reloadState(),
        hint: needsReload
          ? "chrome-devtools-mcp 只在启动时读一次 --config，请让用户执行 /mcp reload（或重启）后再验证。"
          : "渲染内容与上次生效快照一致，浏览器行为应无变化。",
      };
    },
  },

  chrome_debug_launch_command: {
    description: "生成「连接已运行 Chrome」所需的完整启动命令（含 --remote-debugging-port 与非默认 --user-data-dir），并附 Chrome 136+ 的限制提醒。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("方案名（mode 需为 browserUrl）"),
        executablePath: str("覆盖方案里的 Chrome 路径（可选）"),
      },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => ({
      ...chromeLaunchCommand(a.name, a.executablePath),
      isActive: loadProfiles().active === a.name,
    }),
  },

  /* ---- 抓取任务 ---- */
  list_scrape_tasks: {
    description: "列出抓取任务（网址、绑定连接方案、触发词、抓取提示词、限制词）。密码不回显。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => {
      const { tasks } = loadTasks();
      return { tasks: Object.values(tasks).map((t) => ({ ...t, ...(t.password ? { password: "******" } : {}) })), taskCount: Object.keys(tasks).length };
    },
  },

  upsert_scrape_task: {
    description: "新增或修改抓取任务。prompt=抓取提示词（等什么、抓哪些字段、翻页规则、输出格式），limits=限制词（执行时硬遵守的禁止事项），keywords=触发词。password 只写盘、绝不在回复中复述。改完即时生效，无需 reload。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("任务名，唯一"),
        urls: { type: "array", items: { type: "string" }, description: "按顺序打开的网址列表" },
        connection: str("指定 Chrome 连接方案名；留空=当前激活方案"),
        username: str("站点账号（可选）"),
        password: str("站点密码（可选，明文存本地文件）"),
        keywords: arr("触发关键词，如 行情页、报价"),
        prompt: str("抓取提示词"),
        limits: arr("限制词/禁止事项，如 只读不点击、不抓患者姓名"),
        notes: str("补充说明：接口地址、反爬提醒等"),
      },
      required: ["name", "urls", "prompt"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const before = loadTasks().tasks[String(a.name || "").trim()];
      const r = saveTask(a);
      return {
        saved: r.task.name,
        isNew: r.isNew,
        needsReload: Boolean(before && before.connection !== r.raw.connection),
        task: r.task,
        limitCount: r.raw.limits.length,
      };
    },
  },

  remove_scrape_task: {
    description: "删除抓取任务。",
    inputSchema: {
      type: "object",
      properties: { name: str("任务名") },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const store = loadTasks();
      if (!store.tasks[a.name]) throw new Error(`未找到任务：${a.name}`);
      delete store.tasks[a.name];
      writeJson(TASKS_PATH, store);
      return { removed: a.name, tasks: Object.keys(store.tasks) };
    },
  },

  /* ---- 数据库 ---- */
  list_db_connections: {
    description: "读取 MySQL/MariaDB 连接登记表（路径由本服务管理）。增删改切换请用 db-manager 的 add_connection / use_connection 等工具，本工具只用于确认登记表位置与内容。密码不回显。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => readDbRegistry(),
  },

  /* ---- 本地 Web 管理面板 ---- */
  start_panel: {
    description: "启动本地 Web 管理面板（只监听 127.0.0.1，随机端口 + 访问令牌），返回可点开的 URL。面板可直接增删改 Chrome 方案、抓取任务、MCP 服务与查看数据库连接。",
    inputSchema: {
      type: "object",
      properties: {
        port: { type: "number", description: "固定端口（可选，默认随机可用端口）" },
        idleMinutes: { type: "number", description: "无访问多少分钟后自动退出，默认 120" },
      },
      additionalProperties: false,
    },
    handler: async (a) => {
      const cur = panelInfo();
      if (cur.running) {
        return { alreadyRunning: true, url: cur.info.url, pid: cur.info.pid, note: "面板已在运行，直接打开该地址即可" };
      }
      if (!existsSync(PANEL_PATH)) throw new Error(`面板文件缺失：${PANEL_PATH}`);
      const token = randomBytes(12).toString("hex");
      const args = [PANEL_PATH, "--token", token];
      if (a.port) args.push("--port", String(a.port));
      if (a.idleMinutes) args.push("--idle", String(a.idleMinutes));
      const child = spawn(process.execPath, args, { detached: true, stdio: ["ignore", "ignore", "inherit"], env: process.env });
      child.unref();
      const url = await waitForPanel(child.pid);
      const record = { pid: child.pid, token, startedAt: new Date().toISOString(), url, idleMinutes: Number(a.idleMinutes) || 120 };
      saveState({ panel: record });
      return { started: true, ...record, stopHint: "关掉页面不等于停止服务；说「停止管理面板」或调 stop_panel。" };
    },
  },

  panel_status: {
    description: "查看本地面板是否在运行、访问地址与自动退出时间。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => panelInfo(),
  },

  stop_panel: {
    description: "停止本地 Web 管理面板进程。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => {
      const cur = panelInfo();
      if (!cur.running) return { stopped: false, note: cur.note || "面板本来就没在运行" };
      try {
        process.kill(cur.info.pid);
      } catch (err) {
        return { stopped: false, error: err.message };
      }
      saveState({ panel: null });
      clearReadyFile();
      return { stopped: true, pid: cur.info.pid };
    },
  },

  /* ---- 连接方案适配器（新增 MCP 不用改面板代码） ---- */
  list_adapters: {
    description: "列出所有连接方案适配器（内置 + 自动生成）与其条目，并给出已接管 / 未接管 / 已忽略的 MCP 对照。回答「这个新 MCP 为什么面板里没有表单」用它。",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    handler: async () => adaptersPayload(),
  },

  scaffold_adapter: {
    description: "为一个尚未接管的 MCP 生成连接方案适配器草稿（表单字段 + 登记表文件）。字段是按该 MCP 的 command/args/env 推断的，生成后要在会话里核对并补全接线（改该 MCP 的 args/env 或让它读这份登记表）。",
    inputSchema: {
      type: "object",
      properties: {
        serverName: str("已装 MCP 的服务名，如 playwright"),
        title: str("面板里显示的标题（可选）"),
        fields: { type: "array", description: "覆盖推断出的字段清单（可选）：[{key,label,type,required,placeholder,hint,options,default}]", items: { type: "object" } },
        listFields: arr("表格展示哪些字段（可选）"),
        engine: str("json | mysql2 | chrome-render（可选，决定是否真做连通测试）"),
        hotReload: { type: "boolean", description: "条目改完是否即时生效（默认按是否 --config 启动时读取推断）" },
        status: str("ready 表示字段已核对无误（默认 draft）"),
      },
      required: ["serverName"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const overrides = {};
      for (const k of ["title", "fields", "listFields", "engine", "hotReload", "status"]) if (a[k] !== undefined) overrides[k] = a[k];
      const r = scaffoldAdapter(a.serverName, overrides);
      return { scaffolded: r.adapter.name, file: r.file, adapter: { ...r.adapter, entries: undefined }, reload: reloadState() };
    },
  },

  update_adapter: {
    description: "补全/修正一个自动生成的适配器：把 status 改成 ready、替换字段清单、指定 engine/hotReload/listFields，面板立刻按新描述重渲染。",
    inputSchema: {
      type: "object",
      properties: {
        name: str("适配器名（一般等于 MCP 服务名）"),
        title: str("面板标题"),
        description: str("说明"),
        fields: { type: "array", items: { type: "object" }, description: "完整字段清单，整体替换" },
        listFields: arr("表格列"),
        engine: str("json | mysql2 | chrome-render"),
        hotReload: { type: "boolean" },
        testable: { type: "boolean" },
        status: str("draft | ready"),
        notes: arr("面板顶部提示"),
      },
      required: ["name"],
      additionalProperties: false,
    },
    handler: async (a) => {
      const existing = listAdapters()[a.name];
      if (!existing) throw new Error(`未找到适配器：${a.name}`);
      if (existing.builtin) throw new Error(`${a.name} 是内置适配器，字段结构由插件代码决定，不能改`);
      const merged = { ...existing };
      for (const k of ["title", "description", "fields", "listFields", "engine", "hotReload", "testable", "status", "notes"]) {
        if (a[k] !== undefined) merged[k] = a[k];
      }
      delete merged.file;
      const saved = saveAdapter(merged);
      return { updated: a.name, status: saved.adapter.status, file: saved.file };
    },
  },

  upsert_adapter_entry: {
    description: "往某个适配器的登记表里新增/修改一条连接方案（面板上的表单写的是同一份文件）。",
    inputSchema: {
      type: "object",
      properties: {
        adapter: str("适配器名"),
        entry: { type: "object", description: "条目字段，键取自该适配器的 fields；主键默认 name" },
      },
      required: ["adapter", "entry"],
      additionalProperties: false,
    },
    handler: async (a) => upsertAdapterEntry(needAdapter(a.adapter), a.entry),
  },

  remove_adapter_entry: {
    description: "删除某个适配器登记表里的一条连接方案。",
    inputSchema: { type: "object", properties: { adapter: str("适配器名"), name: str("条目主键") }, required: ["adapter", "name"], additionalProperties: false },
    handler: async (a) => removeAdapterEntry(needAdapter(a.adapter), a.name),
  },

  activate_adapter_entry: {
    description: "把某个适配器登记表里的一条设为活动连接（仅对支持活动指针的登记表有效）。",
    inputSchema: { type: "object", properties: { adapter: str("适配器名"), name: str("条目主键") }, required: ["adapter", "name"], additionalProperties: false },
    handler: async (a) => activateAdapterEntry(needAdapter(a.adapter), a.name),
  },

  test_adapter_entry: {
    description: "对适配器条目做真实连通性测试（目前 mysql2 引擎支持：返回耗时、服务端类型与版本；密码留空则用登记表里存的）。",
    inputSchema: {
      type: "object",
      properties: { adapter: str("适配器名"), entry: { type: "object", description: "要测试的字段（host/user/password/port/database）" } },
      required: ["adapter"],
      additionalProperties: false,
    },
    handler: async (a) => testAdapterEntry(needAdapter(a.adapter), a.entry || {}),
  },

  dismiss_adapter_server: {
    description: "把某个 MCP 标记为「不需要连接方案」，它就不再出现在面板的未接管列表里（可用 restore_adapter_server 撤回）。",
    inputSchema: { type: "object", properties: { serverName: str("MCP 服务名"), restore: { type: "boolean", description: "true=撤回忽略" } }, required: ["serverName"], additionalProperties: false },
    handler: async (a) => (a.restore ? restoreServer(a.serverName) : dismissServer(a.serverName)),
  },

  delete_adapter: {
    description: "删除一个自动生成的适配器及其登记表（内置适配器不可删）。",
    inputSchema: { type: "object", properties: { name: str("适配器名") }, required: ["name"], additionalProperties: false },
    handler: async (a) => deleteAdapter(a.name),
  },

  import_legacy_files: {
    description: "把旧目录里的 chrome-profiles.json / chrome-connections.json / scrape-tasks.json / db-connections.json 迁移进数据目录（逐个校验 JSON 后覆盖同名文件，覆盖前备份）。用于从手工维护的目录切换到插件托管。",
    inputSchema: {
      type: "object",
      properties: {
        chromeDir: str("旧 chrome-devtools-manager 目录（可选）"),
        mysqlDir: str("旧 mysql-db-manager 目录（可选）"),
        dryRun: { type: "boolean", description: "只检查不写盘" },
      },
      additionalProperties: false,
    },
    handler: async (a) => {
      const map = [
        [a.chromeDir, "chrome-profiles.json", PROFILES_PATH],
        [a.chromeDir, "chrome-connections.json", CHROME_CONFIG_PATH],
        [a.chromeDir, "scrape-tasks.json", TASKS_PATH],
        [a.mysqlDir, "db-connections.json", path.join(DATA_HOME, "mysql", "db-connections.json")],
      ].filter((x) => x[0]);
      const results = [];
      for (const [dir, file, dest] of map) {
        const src = path.join(dir, file);
        if (!existsSync(src)) {
          results.push({ file, status: "missing", src });
          continue;
        }
        const raw = readFileSyncSafe(src);
        try {
          const parsed = JSON.parse(raw);
          if (!parsed || typeof parsed !== "object") throw new Error("不是合法 JSON 对象");
        } catch (err) {
          results.push({ file, status: "invalid", src, error: err.message });
          continue;
        }
        if (a.dryRun) {
          results.push({ file, status: "would_copy", src, dest });
          continue;
        }
        backupFile(dest, `imported-${file.replace(/\.json$/, "")}`);
        writeJson(dest, JSON.parse(raw));
        results.push({ file, status: "imported", src, dest });
      }
      return { dataHome: DATA_HOME, results, reload: reloadState() };
    },
  },
};

function readFileSyncSafe(file) {
  return readFileSync(file, "utf8");
}

function needAdapter(name) {
  const a = listAdapters()[name];
  if (!a) throw new Error(`未找到适配器：${name}（现有：${Object.keys(listAdapters()).join(", ") || "无"}）`);
  return a;
}

/** 轮询面板进程写出的 ready 文件，最多等 5 秒 */
async function waitForPanel(pid) {
  const { readFile } = await import("node:fs/promises");
  const readyFile = path.join(DATA_HOME, "panel-ready.json");
  for (let i = 0; i < 50; i += 1) {
    if (existsSync(readyFile)) {
      try {
        const info = JSON.parse(await readFile(readyFile, "utf8"));
        if (info.pid === pid && info.url) return info.url;
      } catch {
        /* 还没写完，继续等 */
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("面板 5 秒内没有就绪，请检查端口占用或手动运行 panel-server.mjs");
}

/* ---------------- MCP stdio 协议 ---------------- */

const TOOL_LIST = Object.entries(tools).map(([name, t]) => ({
  name,
  description: t.description,
  inputSchema: t.inputSchema,
}));

const makeResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const makeError = (id, code, message, data) => ({ jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } });

async function dispatch(msg) {
  const { id, method, params } = msg;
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
          "MCP 连接配置管理服务。面板流程：get_snapshot 看全局 → list_mcp_servers 看已装 MCP → upsert_chrome_profile / activate_chrome_profile 管浏览器 → upsert_scrape_task 管抓取提示词与限制词 → add_mcp_server 改宿主 MCP 列表 → get_reload_state 判断是否需要 /mcp reload。需要图形界面时调 start_panel。",
      });
    }
    case "ping":
      return makeResult(id, {});
    case "tools/list":
      return makeResult(id, { tools: TOOL_LIST });
    case "tools/call": {
      const name = params?.name;
      const tool = tools[name];
      if (!tool) return makeError(id, -32602, `未知工具: ${name}`);
      try {
        const result = await tool.handler(params?.arguments ?? {});
        return makeResult(id, { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], isError: false });
      } catch (err) {
        log("error", `工具 ${name} 失败:`, err?.message);
        return makeResult(id, {
          content: [{ type: "text", text: JSON.stringify({ error: err?.message ?? String(err) }, null, 2) }],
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
    if (line) handleLine(line);
  }
});
process.stdin.on("end", () => process.exit(0));

let chain = Promise.resolve();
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
        if (results.length) respond(results);
        return;
      }
      const res = await dispatch(msg);
      if (res) respond(res);
    })
    .catch((err) => log("error", "处理消息异常:", err));
}

function respond(payload) {
  process.stdout.write(JSON.stringify(payload) + "\n");
}

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
process.on("uncaughtException", (err) => log("error", "uncaughtException:", err));
process.on("unhandledRejection", (err) => log("error", "unhandledRejection:", err));
