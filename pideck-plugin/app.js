// mcp-manager — PiDeck 宿主插件面板 v2
// 布局对齐旧 Web 面板：控制台 / 连接明细 / 连接一览 三视图 + 新增导入 + 设置。
// 只使用 window.pideck；一切数据走 network.request → http://127.0.0.1:8737。
// 渲染一律 textContent；不直连网络；令牌与主题存插件 storage（明文，见设置页提示）。

const API_PORT = 8737;
const BASE = `http://127.0.0.1:${API_PORT}`;
const TOKEN_KEY = "api_token";
const THEME_KEY = "theme_mode";

const I18N = {
	zh: {
		title: "PiDeck·DSH MCP 管理台",
		railGroup1: "连接台",
		railGroup2: "工具",
		dash: "控制台",
		detail: "连接明细",
		inventory: "连接一览",
		add: "新增 / 导入",
		settings: "设置",
		refresh: "刷新",
		svcOnline: "服务在线",
		svcOffline: "服务未启动",
		svcChecking: "连接中…",
		svcDenied: "地址被拒",
		svcAuthFail: "令牌不对",
		authFailTitle: "服务在线，但令牌不对（不是没启动）",
		authFailHint: "本地 API 已在运行，只是面板没有有效令牌。到「设置」粘贴 ~/.mcp-manager/api-token.json 的 token 即可。",
		hostConfig: "宿主配置文件",
		hostSwitched: "已切换宿主配置文件",
		reloadBanner: "宿主配置有改动，需宿主重载（/mcp reload 或重启 Agent）才生效。",
		markReloaded: "我已重载",
		offlineTitle: "连不上本地服务（127.0.0.1:8737）",
		offlineSteps: "任选一种启动方式，面板会自动重连：",
		offlineCmdA: "npm run api（手动，前台）",
		offlineCmdB: "双击 scripts/install-pi-extension.cmd 后重启 pi 会话（自动，推荐）",
		offlineToken: "令牌在 ~/.mcp-manager/api-token.json，进「设置」粘贴一次即可。",
		searchPlaceholder: "搜索名称 / 命令 / 备注…",
		legend: "绿=通或当前激活 · 琥珀=草稿/待处理 · 红=不通或已停用 · 灰=未测",
		needAttention: "需要处理",
		nothingAttention: "没有需要你处理的事，一切正常。",
		itemReload: "配置已改，宿主还没重载",
		itemDraft: "「{title}」连接方案还是草稿：字段是推断的，需补全接线",
		itemUnmanaged: "待接线的 MCP：{n} 个（已装但没有连接登记表）",
		itemDisabled: "已停用的 MCP：{n} 个（配置保留，可随时切回）",
		dashServers: "已安装 MCP",
		serversSummary: "{total} 个，其中启用 {on} 个",
		domChrome: "浏览器方案",
		domTasks: "抓取任务",
		manageDomain: "管理这一域",
		chromeNote: "激活的方案会渲染成 chrome-connections.json，那是 chrome-devtools-mcp 真正读的那份；切换后要重载一次才生效。",
		tasksNote: "提示词决定抓什么、怎么抓；限制词是执行时不可越过的边界。保存即生效，不用重载。",
		adapterNote: "条目改完{effect}。登记表：{file}",
		hotNow: "即时生效",
		coldNow: "需要宿主重载",
		colService: "服务",
		colSource: "来源",
		colLaunch: "启动方式",
		colOps: "",
		srcHost: "宿主配置",
		srcPlugin: "插件 {name}",
		disabledTag: "已停用",
		enabledTag: "启用",
		test: "测试",
		disable: "停用",
		enable: "启用",
		openDetail: "连接明细",
		scaffold: "生成配置界面",
		edit: "编辑",
		remove: "删除",
		removeSure: "确认删除?",
		removeConfirm: "确认删除该 MCP 服务？写盘前会自动备份。",
		pendingTitle: "待接线的 MCP",
		pendingNote: "已装但还没有连接登记表。生成后表单立刻出现在「连接明细」，字段按它的启动参数推断。",
		reservedTitle: "无需登记表的 MCP",
		dismissedTitle: "已标记「不需要」的服务",
		restore: "恢复显示",
		orphanTitle: "找不到对应 MCP 的适配器",
		deleteAdapter: "删除适配器",
		scanTitle: "扫描来源",
		hostsTitle: "本机 Agent 总览（按来源分组）",
		hostsNote: "每个 agent 的 MCP 配置各成一组；行内开关直接写回对应宿主的配置文件（写前自动备份）。",
		currentTag: "当前读写目标",
		setTarget: "设为读写目标",
		scanNow: "扫描本机 MCP",
		scanDone: "扫描完成",
		scanExists: "存在",
		scanMissing: "缺失",
		missingHint: "没找到预期的 MCP？先确认右上角「宿主配置文件」选对了宿主；不在候选里的配置可把路径写进 ~/.mcp-manager/repo.txt 旁路（host/use 强制切换），或用「新增 / 导入」直接添加。",
		addEntry: "新增条目",
		editEntry: "编辑条目",
		saveEntry: "保存条目",
		cancel: "取消",
		addProfile: "新增方案",
		addTask: "新增任务",
		activate: "设为当前",
		activeTag: "当前",
		previewRender: "预览渲染",
		copyPrompt: "复制提示词",
		copied: "已复制到剪贴板",
		testConn: "测试连接",
		syncToPi: "同步到当前目标",
		syncDone: "已同步到当前目标：新增 {a} / 更新 {u} / 改名 {r} / 删除 {rm}（宿主新会话生效）",
		importToPi: "导入当前目标到 pi",
		autosyncTitle: "自动同步到当前目标",
		autosyncOn: "数据库连接增删改后，自动对齐右上角选中的宿主配置（pi / DSH，推荐开启）",
		autosyncSaved: "设置已保存",
		piSynced: " · 已同步 pi（+{a} 改{u} 删{rm}）",
		connecting: "连接中…",
		testOk: "连接成功！延迟 {ms}ms（点我看日志）",
		testOkTools: "连接成功！延迟 {ms}ms · {n} 工具（点我看日志）",
		testFail: "连接失败！（点我展开日志）",
		logToggle: "点击展开/收起日志",
		testProbe: "探活",
		lastProbe: "上次探活",
		entryActive: "激活",
		entryDisable: "关闭",
		entryHostOn: "宿主开关：已启用",
		entryHostOff: "宿主开关：已关闭",
		entryHostMissing: "未同步到宿主",
		entryToggleDone: "{name} → {state}",
		toggleOn: "已启用",
		toggleOff: "已关闭",
		entryRemove: "删除条目",
		noEntries: "还没有条目。",
		goAdd: "去新增",
		goSettings: "去设置",
		goInventory: "去连接一览",
		emptyDashTitle: "还没有可展示的状态",
		emptyDashHint: "连上本地 API 后，这里会汇总需要处理项与各连接域摘要。",
		emptyDetailTitle: "还没有连接明细",
		emptyDetailHint: "在「连接一览」为某个 MCP 生成配置界面，或新增数据库连接后，这里会出现可管理的条目。",
		emptyInvTitle: "当前目标没有 MCP 服务",
		emptyInvHint: "右上角确认读写目标（pi / DSH）；可新增服务或从 JSON 导入。",
		emptySearchTitle: "没有匹配的结果",
		emptySearchHint: "换个关键词，或清空搜索框。",
		probing: "正在握手（spawn 进程 / HTTP initialize，可能要下包，最长 25 秒）…",
		probeOk: "连接成功",
		probeFail: "连接失败",
		tools: "工具",
		noTools: "该服务没有暴露工具（capabilities: {capabilities}）",
		toolTruncated: "（仅显示前 50 个）",
		protoVer: "协议版本",
		latency: "耗时",
		stderr: "stderr 摘录",
		hint: "排查建议",
		importTitle: "从 JSON 批量导入",
		importHint: "粘贴任何宿主的 mcpServers 片段（或整个配置文件内容），只写入本机配置。",
		importBtn: "解析并导入",
		imported: "导入完成：新增 {added}，跳过 {skipped}",
		addTitle: "新增 MCP 连接",
		editTitle: "编辑 MCP 服务",
		name: "服务名",
		transport: "传输方式",
		command: "命令",
		args: "参数",
		argsHint: "每行一个参数",
		envHint: "KEY=VALUE 每行一个（编辑时只能新增/覆盖，删空请删除服务重建）",
		url: "地址",
		headersHint: '鉴权头等 JSON 对象，可留空，例如 {"Authorization": "Bearer …"}',
		timeout: "启动超时（毫秒，可空）",
		description: "备注说明（可空）",
		probeFirst: "先测试",
		save: "保存",
		overwrite: "同名覆盖",
		saved: "已保存。",
		statusOk: "操作成功",
		loadFail: "读取失败：",
		notFound404: "接口不存在：本地 API 版本过旧，请更新 mcp-manager 并重启 npm run api",
		denied403: "令牌不对或未提供：请到「设置」粘贴 ~/.mcp-manager/api-token.json 中的 token",
		settingThemeTitle: "外观主题",
		themeAuto: "跟随 PiDeck（默认）",
		themeLight: "亮色",
		themeDark: "暗色",
		themeTerminal: "终端风格（类 pi）",
		themeEyecare: "护眼暖调（低对比）",
		settingTokenTitle: "API 访问令牌",
		settingTokenHint: "在文件资源管理器地址栏粘贴 %USERPROFILE%\\.mcp-manager 回车，用记事本打开 api-token.json；把 token 值（或整段文件内容）粘进这里保存即可。留空 = 服务端未启用鉴权（--no-token）。",
		settingTokenSave: "保存令牌",
		settingTokenSaved: "令牌已保存到本机插件存储（明文）。",
		settingServerTitle: "本地服务与自启",
		settingServerHint: "端口固定 8737（改端口需同步改插件清单 localPorts 并重新授权）。",
		settingStartManual: "手动启动：",
		settingStop: "停止：",
		settingAutostart: "自动启动（推荐）：安装 pi 扩展后，每次 pi 会话启动会确保 API 在线；会话内也可用 /mcp-api status|start|stop。",
		settingAutostartCmd: "双击 <仓库>\\scripts\\install-pi-extension.cmd",
		settingPrivacyTitle: "隐私与边界",
		settingPrivacyBody: "本面板只把请求发往 127.0.0.1:8737（你本机的 mcp-manager API），不访问任何外部网络。API 会按你的操作启动/调用被管理的 MCP 进程（测试探活、写宿主配置），写配置前自动备份到 ~/.mcp-manager/backups。令牌与登记表在本机明文存储。",
		privacy: "数据只走本机 127.0.0.1:8737，不联网、不外发；写配置前自动备份。",
	},
	en: {
		title: "PiDeck·DSH MCP Console",
		railGroup1: "Console",
		railGroup2: "Tools",
		dash: "Dashboard",
		detail: "Details",
		inventory: "Connections",
		add: "Add / Import",
		settings: "Settings",
		refresh: "Refresh",
		svcOnline: "API online",
		svcOffline: "API offline",
		svcChecking: "Connecting…",
		svcDenied: "Address denied",
		svcAuthFail: "Bad token",
		authFailTitle: "API is online — the token is wrong",
		authFailHint: "The local API is running; the panel just lacks a valid token. Paste the token from ~/.mcp-manager/api-token.json in Settings.",
		hostConfig: "Host config",
		hostSwitched: "Host config switched",
		reloadBanner: "Host config changed — reload the agent (/mcp reload or restart) to apply.",
		markReloaded: "I reloaded",
		offlineTitle: "Cannot reach local API (127.0.0.1:8737)",
		offlineSteps: "Start it either way; the panel reconnects automatically:",
		offlineCmdA: "npm run api (manual, foreground)",
		offlineCmdB: "Double-click scripts/install-pi-extension.cmd, then restart the pi session (auto, recommended)",
		offlineToken: "Token lives at ~/.mcp-manager/api-token.json — paste it once in Settings.",
		searchPlaceholder: "Search name / command / note…",
		legend: "green=ok/active · amber=draft · red=down/disabled · gray=untested",
		needAttention: "Needs attention",
		nothingAttention: "All clear, nothing needs attention.",
		itemReload: "Config changed, host not reloaded yet",
		itemDraft: "Schema “{title}” is still a draft: fields are inferred, complete the wiring",
		itemUnmanaged: "MCPs pending a schema: {n}",
		itemDisabled: "Disabled MCPs: {n} (config kept, re-enable anytime)",
		dashServers: "Installed MCPs",
		serversSummary: "{total} total, {on} enabled",
		domChrome: "Browser profiles",
		domTasks: "Scrape tasks",
		manageDomain: "Manage",
		chromeNote: "The active profile renders into chrome-connections.json — the file chrome-devtools-mcp actually reads; switching needs one reload.",
		tasksNote: "Prompt decides what/how to scrape; limits are hard boundaries. Saving takes effect immediately.",
		adapterNote: "Entries {effect}. Store: {file}",
		hotNow: "hot reload",
		coldNow: "need host reload",
		colService: "Service",
		colSource: "Source",
		colLaunch: "Launch",
		colOps: "",
		srcHost: "host config",
		srcPlugin: "plugin {name}",
		disabledTag: "disabled",
		enabledTag: "enabled",
		test: "Test",
		disable: "Disable",
		enable: "Enable",
		openDetail: "Details",
		scaffold: "Generate form",
		edit: "Edit",
		remove: "Delete",
		removeSure: "Really?",
		removeConfirm: "Delete this MCP server? A backup is written first.",
		pendingTitle: "MCPs pending a schema",
		pendingNote: "Installed but no entry registry yet. Generating puts a form into Details; fields inferred from its launch args.",
		reservedTitle: "MCPs that need no registry",
		dismissedTitle: "Marked “not needed”",
		restore: "Restore",
		orphanTitle: "Adapters with no matching server",
		deleteAdapter: "Delete adapter",
		scanTitle: "Scan sources",
		hostsTitle: "Local agents (grouped by source)",
		hostsNote: "Each agent's MCP config is its own group; switches write back to that host's file (with backup).",
		currentTag: "current target",
		setTarget: "Set as target",
		scanNow: "Scan local MCPs",
		scanDone: "Scan done",
		scanExists: "found",
		scanMissing: "missing",
		missingHint: "Expected MCP missing? First check the host-config selector (top right). Other configs: use Add/Import, or switch target via host/use.",
		addEntry: "Add entry",
		editEntry: "Edit entry",
		saveEntry: "Save entry",
		cancel: "Cancel",
		addProfile: "Add profile",
		addTask: "Add task",
		activate: "Set active",
		activeTag: "active",
		previewRender: "Preview render",
		copyPrompt: "Copy prompt",
		copied: "Copied to clipboard",
		testConn: "Test",
		syncToPi: "Sync to current target",
		syncDone: "Synced to target: {a} added / {u} updated / {r} renamed / {rm} removed (host new sessions)",
		importToPi: "Import current target to pi",
		autosyncTitle: "Auto-sync to current target",
		autosyncOn: "After DB entry changes, reconcile the host config selected top-right (pi / DSH, recommended)",
		autosyncSaved: "Setting saved",
		piSynced: " · pi synced (+{a} ~{u} -{rm})",
		connecting: "Connecting…",
		testOk: "Connected! {ms}ms (click for log)",
		testOkTools: "Connected! {ms}ms · {n} tools (click for log)",
		testFail: "Failed! (click for log)",
		logToggle: "Click to toggle log",
		testProbe: "Probe",
		lastProbe: "last probe",
		entryActive: "Activate",
		entryDisable: "Disable",
		entryHostOn: "Host switch: on",
		entryHostOff: "Host switch: off",
		entryHostMissing: "Not synced to host",
		entryToggleDone: "{name} → {state}",
		toggleOn: "enabled",
		toggleOff: "disabled",
		entryRemove: "Remove",
		noEntries: "No entries yet.",
		goAdd: "Add",
		goSettings: "Settings",
		goInventory: "Connections",
		emptyDashTitle: "Nothing to show yet",
		emptyDashHint: "Once the local API is connected, this dashboard summarizes attention items and connection domains.",
		emptyDetailTitle: "No connection details yet",
		emptyDetailHint: "Generate a schema for an MCP in Connections, or add a database connection, then manageable entries appear here.",
		emptyInvTitle: "No MCP servers in current target",
		emptyInvHint: "Check the read/write target (pi / DSH) top-right; add a server or import from JSON.",
		emptySearchTitle: "No matching results",
		emptySearchHint: "Try another keyword or clear the search box.",
		probing: "Handshaking (spawns the process / HTTP initialize, up to 25s)…",
		probeOk: "Connected",
		probeFail: "Failed",
		tools: "tools",
		noTools: "No tools exposed (capabilities: {capabilities})",
		toolTruncated: " (first 50 shown)",
		protoVer: "protocol",
		latency: "latency",
		stderr: "stderr tail",
		hint: "hint",
		importTitle: "Bulk import from JSON",
		importHint: "Paste any host's mcpServers snippet — written to local config only.",
		importBtn: "Parse & import",
		imported: "Imported: added {added}, skipped {skipped}",
		addTitle: "Add MCP connection",
		editTitle: "Edit MCP server",
		name: "Name",
		transport: "Transport",
		command: "Command",
		args: "Args",
		argsHint: "one arg per line",
		envHint: "KEY=VALUE per line (editing can only add/override)",
		url: "URL",
		headersHint: 'JSON object for auth headers, optional',
		timeout: "Startup timeout (ms, optional)",
		description: "Description (optional)",
		probeFirst: "Probe first",
		save: "Save",
		overwrite: "Overwrite existing",
		saved: "Saved.",
		statusOk: "Done",
		loadFail: "Load failed: ",
		notFound404: "Endpoint missing: local API too old — update mcp-manager and restart npm run api",
		denied403: "Token missing/wrong — paste it in Settings from ~/.mcp-manager/api-token.json",
		settingThemeTitle: "Appearance",
		themeAuto: "Follow PiDeck (default)",
		themeLight: "Light",
		themeDark: "Dark",
		themeTerminal: "Terminal (pi-like)",
		themeEyecare: "Eye-care (warm, low contrast)",
		settingTokenTitle: "API token",
		settingTokenHint: "Paste %USERPROFILE%\\.mcp-manager into Explorer's address bar, open api-token.json in Notepad; paste the token value (or the whole file) here. Empty = server started with --no-token.",
		settingTokenSave: "Save token",
		settingTokenSaved: "Token saved to local plugin storage (plaintext).",
		settingServerTitle: "Local service & autostart",
		settingServerHint: "Fixed port 8737 (changing it also requires editing the manifest and re-authorization).",
		settingStartManual: "Start manually:",
		settingStop: "Stop:",
		settingAutostart: "Autostart (recommended): install the pi extension; every pi session ensures the API is up. In-session: /mcp-api status|start|stop.",
		settingAutostartCmd: "Double-click <repo>\\scripts\\install-pi-extension.cmd",
		settingPrivacyTitle: "Privacy & limits",
		settingPrivacyBody: "This panel only talks to 127.0.0.1:8737 (your local mcp-manager API). No external network. The API spawns/probes managed MCP processes and edits host config on your behalf; every write backs up to ~/.mcp-manager/backups. Token and registries are stored in plaintext locally.",
		privacy: "Traffic stays on 127.0.0.1:8737; every config write is backed up first.",
	},
};

const S = {
	locale: "zh",
	t: I18N.zh,
	token: "",
	online: "unknown",
	snap: null,
	view: "dash",
	detailDomain: null,
	query: "",
	themeMode: "auto",
	busy: false,
	lastErr: null,
	authError: false,
	editing: null, // {mode:'add'|'edit', name?}
	probeState: {}, // serverName → "ok"|"fail"
	probeResults: new Map(),
	form: null, // {domain, key} 打开中的编辑表单
	testState: new Map(), // key → {status:'running'|'ok'|'fail', detail, open}
};

const t = (k, vars) => {
	let s = S.t[k] ?? k;
	if (vars) for (const [a, b] of Object.entries(vars)) s = s.split("{" + a + "}").join(String(b));
	return s;
};
const $ = (id) => document.getElementById(id);
const P = () => window.pideck;

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined && text !== null) n.textContent = String(text);
	return n;
}
function btn(label, cls, fn, small = true) {
	const b = el("button", "btn " + (small ? "btn-xs " : "") + (cls || "btn-outline"), label);
	b.type = "button";
	b.addEventListener("click", () => void fn());
	return b;
}

/** 空态组件：图标 + 标题 + 引导 + 可选一键动作 */
function emptyState(glyph, title, hint, actionLabel, actionFn) {
	const box = el("div", "empty-state");
	box.append(el("div", "empty-glyph", glyph));
	box.append(el("div", "empty-title", title));
	if (hint) box.append(el("p", "empty-hint", hint));
	if (actionLabel && actionFn) box.append(btn(actionLabel, "btn-primary", actionFn, false));
	return box;
}

function gotoView(view) {
	S.view = view;
	S.form = null;
	renderAll();
}

/** 行内测试状态胶囊：无状态返回 null；点击展开/收起日志 */
function testChipEl(key) {
	const st = S.testState.get(key);
	if (!st) return null;
	const chip = el("span", "tstat " + st.status);
	if (st.status === "running") chip.textContent = t("connecting");
	else if (st.status === "ok") {
		const ms = st.detail?.latencyMs ?? st.detail?.durationMs ?? "?";
		chip.textContent = st.detail?.tools ? t("testOkTools", { ms, n: st.detail.toolCount ?? st.detail.tools.length }) : t("testOk", { ms });
	} else chip.textContent = t("testFail") + (st.detail?.error ? " · " + String(st.detail.error).slice(0, 40) : "");
	chip.title = t("logToggle");
	chip.addEventListener("click", () => {
		st.open = !st.open;
		renderAll();
	});
	return chip;
}

/** 把一次异步测试接到行胶囊：running → ok/fail，自动重绘 */
async function runRowTest(key, fn) {
	S.testState.set(key, { status: "running", detail: null, open: false });
	renderAll();
	let r;
	try {
		r = await fn();
	} catch (err) {
		r = { ok: false, error: errMsg(err) };
	}
	S.testState.set(key, { status: r && r.ok === false ? "fail" : "ok", detail: r, open: false });
	renderAll();
}

/* ---------------- API 层：串行队列 + 错误映射 ---------------- */

let chain = Promise.resolve();
function enqueue(fn) {
	const run = chain.then(fn, fn);
	chain = run.then(
		() => {},
		() => {},
	);
	return run;
}

class ApiError extends Error {
	constructor(message, payload) {
		super(message);
		this.payload = payload;
	}
}

async function rawRequest(pathname, { method = "GET", body, timeoutMs = 20000 } = {}) {
	const headers = { "Content-Type": "application/json" };
	if (S.token) headers["x-panel-token"] = S.token;
	const res = await P().network.request({
		url: BASE + pathname,
		method,
		headers,
		body: method === "POST" ? JSON.stringify(body || {}) : undefined,
		timeoutMs: Math.min(30000, Math.max(3000, timeoutMs)),
	});
	let json = null;
	try {
		json = JSON.parse(res.body);
	} catch {
		json = null;
	}
	if (res.status === 403) throw new ApiError(t("denied403"), res.body);
	if (res.status === 404) throw new ApiError(t("notFound404"), res.body);
	if (!json) throw new ApiError("接口返回的不是 JSON（HTTP " + res.status + "）", res.body);
	if (json.ok === false) throw new ApiError(json.error || "未知错误", json);
	return json.result !== undefined ? json.result : json;
}

const getSnapshot = () => enqueue(() => rawRequest("/api/snapshot", { timeoutMs: 20000 }));
const callAction = (name, body, timeoutMs = 20000) => enqueue(() => rawRequest("/api/action/" + name, { method: "POST", body, timeoutMs }));
const getHealth = () => enqueue(() => rawRequest("/api/health", { timeoutMs: 6000 }));

function friendlyError(err) {
	const msg = String(err?.message || err);
	if (/network-address-denied/i.test(msg)) return t("svcDenied") + "（manifest 只授权了 127.0.0.1:8737）";
	if (/network-origin-denied/i.test(msg)) return t("svcDenied") + "（端口未在插件清单声明）";
	if (/ECONNREFUSED|network-error|Failed to fetch|connection/i.test(msg)) {
		S.online = "offline";
		return null;
	}
	if (/network-timeout/i.test(msg)) return "network-timeout: " + t("probing");
	return msg;
}

function showStatus(msg, kind) {
	const node = $("status");
	node.textContent = String(msg || "");
	node.dataset.kind = kind || "info";
	node.hidden = !node.textContent;
	window.clearTimeout(showStatus._tm);
	showStatus._tm = window.setTimeout(() => (node.hidden = true), 8000);
}

/* ---------------- 主题 ---------------- */

function applyTheme(mode) {
	S.themeMode = ["light", "dark", "terminal", "eyecare"].includes(mode) ? mode : "auto";
	if (S.themeMode === "auto") delete document.documentElement.dataset.theme;
	else document.documentElement.dataset.theme = S.themeMode;
}
async function loadAndApplyTheme() {
	try {
		const saved = await P().storage.get(THEME_KEY);
		applyTheme(saved?.mode);
	} catch {
		applyTheme("auto");
	}
}

/* ---------------- 启动与总刷新 ---------------- */

async function pingHealth() {
	try {
		const h = await getHealth();
		S.online = "ok";
		return h;
	} catch (err) {
		// health 免鉴权，失败必是连不上（不是 403）；但要把错误带回去区分“没启动”与“其它网络错误”
		S.online = "offline";
		S.lastErr = err;
		return null;
	}
}

function renderDot() {
	const dot = $("svc-dot");
	dot.dataset.state = S.online === "ok" ? "ok" : S.online === "offline" ? "fail" : S.online === "error" ? "warn" : "unknown";
	$("svc-text").textContent =
		S.online === "ok" ? t("svcOnline")
		: S.authError ? t("svcAuthFail")
		: S.online === "offline" ? t("svcOffline")
		: S.online === "error" ? t("loadFail").trim()
		: t("svcChecking");
}

async function refresh(opts = {}) {
	if (S.busy && !opts.force) return;
	S.busy = true;
	renderDot();
	$("offline-card").hidden = true;
	try {
		if (!opts.skipHealth) {
			const h = await pingHealth();
			if (!h) throw new Error(S.online === "offline" ? "__offline__" : t("svcOffline"));
		}
		S.snap = await getSnapshot();
		S.online = "ok";
		S.authError = false;
		window.clearTimeout(autoRetry); // 连上了就停掉自动重连
	} catch (err) {
		const m = String(err?.message || "");
		if (m === "__offline__") {
			S.online = "offline";
			S.authError = false;
			scheduleAutoRetry(); // 离线期间每 8 秒自动重试，后端一起来面板就活
		} else if (err instanceof ApiError && /token|令牌/i.test(m)) {
			// 服务在跑但令牌不对：不能报“服务未启动”，直接引导到设置页
			S.online = "error";
			S.authError = true;
			S.view = "settings";
			showStatus(m, "error");
		} else {
			S.online = "error";
			const friendly = friendlyError(err);
			if (friendly !== null) showStatus(friendly || m || err, "error");
			else scheduleAutoRetry();
		}
	} finally {
		S.busy = false;
	}
	renderAll();
}

let autoRetry = 0;
function scheduleAutoRetry() {
	window.clearTimeout(autoRetry);
	autoRetry = window.setTimeout(() => refresh({ force: true }), 8000);
}

function renderOfflineCard() {
	const card = $("offline-card");
	card.replaceChildren();
	card.hidden = false;
	if (S.authError) {
		// 服务在跑，只是令牌不对——不要误报“服务未启动”
		card.append(el("div", "offline-title", t("authFailTitle")));
		card.append(el("p", "offline-note", t("authFailHint")));
		card.append(btn(t("goSettings"), "btn-primary", () => gotoView("settings"), false));
		return;
	}
	card.append(el("div", "offline-title", t("offlineTitle")));
	card.append(el("p", "offline-note", t("offlineSteps")));
	card.append(el("code", "offline-cmd", t("offlineCmdA")));
	card.append(el("code", "offline-cmd", t("offlineCmdB")));
	card.append(el("p", "offline-note", t("offlineToken")));
	card.append(btn(t("refresh"), "btn-primary", () => refresh({ force: true }), false));
}

/* ---------------- 外壳（头部 / 左栏） ---------------- */

function renderHead() {
	$("app-title").textContent = t("title");
	$("btn-refresh").textContent = t("refresh");
	$("btn-settings").textContent = "⚙ " + t("settings");
	$("privacy-note").textContent = t("privacy");
	const snap = S.snap;
	$("host-path").textContent = snap ? t("hostConfig") + "： " + snap.api.hostConfigPath : "";
	const sel = $("host-select");
	sel.replaceChildren();
	if (snap && Array.isArray(snap.api.candidates)) {
		for (const c of snap.api.candidates) {
			const opt = document.createElement("option");
			opt.value = c.path;
			opt.textContent = `${c.label}（${c.serverCount ?? "?"}） ${shortPath(c.path)}`;
			opt.selected = c.path === snap.api.hostConfigPath;
			sel.append(opt);
		}
		sel.hidden = snap.api.candidates.length <= 1;
	} else {
		sel.hidden = true;
	}
	const banner = $("reload-banner");
	if (snap?.reload?.needsReload) {
		banner.hidden = false;
		$("reload-text").textContent = t("reloadBanner");
		$("btn-reloaded").textContent = t("markReloaded");
	} else {
		banner.hidden = true;
	}
}

function shortPath(p, max = 44) {
	const s = String(p || "");
	return s.length > max ? "…" + s.slice(-(max - 2)) : s;
}

function attentionItems() {
	const snap = S.snap;
	const items = [];
	if (!snap) return items;
	if (snap.reload?.needsReload) items.push({ kind: "reload", dot: "warn", text: t("itemReload") });
	for (const a of snap.adapters?.adapters || []) {
		if (a.status === "draft") items.push({ kind: "domain", domain: "adapter:" + a.name, dot: "warn", text: t("itemDraft", { title: a.title || a.name }), meta: a.mcpServer || "" });
	}
	const un = (snap.adapters?.unmanaged || []).length;
	if (un) items.push({ kind: "view", view: "inventory", dot: "warn", text: t("itemUnmanaged", { n: un }) });
	const dis = (snap.servers || []).filter((s) => !s.enabled).length;
	if (dis) items.push({ kind: "view", view: "inventory", dot: "bad", text: t("itemDisabled", { n: dis }) });
	return items;
}

function domainList() {
	const snap = S.snap;
	if (!snap) return [];
	const doms = [
		{ id: "chrome", title: t("domChrome"), mcp: "chrome-devtools", count: Object.keys(snap.chrome?.profiles || {}).length },
		{ id: "tasks", title: t("domTasks"), mcp: "chrome-devtools", count: (snap.tasks || []).length },
	];
	for (const a of snap.adapters?.adapters || []) {
		doms.push({ id: "adapter:" + a.name, title: a.title || a.name, mcp: a.mcpServer || null, adapter: a, count: (a.entries || []).length, draft: a.status === "draft" });
	}
	return doms;
}

function renderRail() {
	$("rail-group-title").textContent = t("railGroup1");
	$("rail-group2-title").textContent = t("railGroup2");
	$("rail-dash").textContent = t("dash");
	$("rail-detail").textContent = t("detail");
	$("rail-inventory").textContent = t("inventory");
	$("rail-add").textContent = t("add");
	$("rail-settings").textContent = t("settings");
	const snap = S.snap;
	const att = attentionItems();
	$("cnt-dash").textContent = att.length ? String(att.length) : "";
	const doms = domainList();
	const total = doms.reduce((n, d) => n + d.count, 0);
	const drafts = doms.filter((d) => d.draft).length;
	$("cnt-detail").textContent = snap ? String(total) : "";
	$("cnt-draft").textContent = drafts ? drafts + " " + (S.locale === "zh" ? "草稿" : "draft") : "";
	$("cnt-inventory").textContent = snap ? String(snap.servers.length) : "";
	for (const b of $("rail").querySelectorAll(".rail-btn")) b.classList.toggle("active", b.dataset.view === S.view);
	$("search-row").hidden = !(S.view === "detail" || S.view === "inventory");
	$("search-input").placeholder = t("searchPlaceholder");
}

function renderAll() {
	renderDot();
	renderHead();
	renderRail();
	if (S.online === "offline" || S.authError) renderOfflineCard();
	for (const v of ["dash", "detail", "inventory", "add", "settings"]) $("view-" + v).hidden = S.view !== v;
	if (S.view === "dash") renderDash();
	if (S.view === "detail") renderDetail();
	if (S.view === "inventory") renderInventory();
	if (S.view === "add") renderAddView();
	if (S.view === "settings") renderSettings();
}

/* ---------------- 控制台 ---------------- */

function renderDash() {
	const wrap = $("view-dash");
	wrap.replaceChildren();
	if (!S.snap) {
		wrap.append(emptyState("⚡", t("emptyDashTitle"), t("emptyDashHint"), t("goSettings"), () => gotoView("settings")));
		return;
	}
	wrap.append(legendRow());

	const att = attentionItems();
	const attCard = el("div", "card");
	attCard.append(el("h2", "card-title", t("needAttention") + " " + att.length));
	if (!att.length) attCard.append(el("p", "hint", t("nothingAttention")));
	for (const item of att) {
		const row = el("div", "dash-item");
		row.append(el("span", "dot row-dot " + item.dot));
		row.append(el("span", "grow", item.text));
		if (item.meta) row.append(el("span", "meta", item.meta));
		if (item.kind === "reload") row.append(btn(t("markReloaded"), "btn-outline", markReloaded));
		row.addEventListener("click", (e) => {
			if (e.target.tagName === "BUTTON") return;
			if (item.kind === "domain") {
				S.view = "detail";
				S.detailDomain = item.domain;
			} else if (item.kind === "view") S.view = item.view;
			renderAll();
		});
		attCard.append(row);
	}
	wrap.append(attCard);

	const servers = S.snap.servers || [];
	const srvCard = el("div", "card");
	srvCard.append(el("h2", "card-title", t("dashServers") + " " + servers.length));
	srvCard.append(el("p", "section-note", t("serversSummary", { total: servers.length, on: servers.filter((s) => s.enabled).length })));
	wrap.append(srvCard);

	for (const d of domainList()) {
		const card = el("div", "card");
		const head = el("div", "card-head");
		head.append(el("h2", "card-title", d.title + " " + d.count));
		if (d.draft) head.append(el("span", "badge b-draft", "draft"));
		const link = btn(t("manageDomain"), "btn-ghost", () => {
			S.view = "detail";
			S.detailDomain = d.id;
			renderAll();
		});
		head.append(link);
		card.append(head);
		for (const r of dashDomainRows(d).slice(0, 5)) card.append(r);
		wrap.append(card);
	}
}

function legendRow() {
	const row = el("div", "legend");
	for (const [cls, label] of [["ok", "●"], ["warn", "●"], ["bad", "●"]]) {
		row.append(el("span", "dot row-dot " + cls));
	}
	row.append(el("span", "", t("legend")));
	return row;
}

function dashDomainRows(d) {
	const snap = S.snap;
	const rows = [];
	const mk = (dot, name, sub, meta) => {
		const row = el("div", "dash-item");
		row.append(el("span", "dot row-dot " + dot));
		const g = el("span", "grow");
		g.append(el("span", "", name));
		if (sub) g.append(el("span", "meta", " · " + sub));
		row.append(g);
		if (meta) row.append(el("span", "meta", meta));
		row.addEventListener("click", () => {
			S.view = "detail";
			S.detailDomain = d.id;
			renderAll();
		});
		return row;
	};
	if (d.id === "chrome") {
		for (const [name, p] of Object.entries(snap.chrome?.profiles || {})) rows.push(mk(name === snap.chrome.active ? "ok" : "", name, p.mode, p.executablePath ? shortPath(p.executablePath) : p.browserUrl || ""));
	} else if (d.id === "tasks") {
		for (const task of snap.tasks || []) rows.push(mk("ok", task.name, (task.urls || [])[0] || "", (task.keywords || []).slice(0, 3).join(" ")));
	} else if (d.adapter) {
		for (const e of d.adapter.entries || []) rows.push(mk(e[d.adapter.unique || "name"] === d.adapter.active ? "ok" : "", String(e[d.adapter.unique || "name"] ?? "?"), String(e.host || e.endpoint || e.url || e.repo || ""), ""));
	}
	if (!rows.length) rows.push(el("p", "hint", t("noEntries")));
	return rows;
}

/* ---------------- 连接明细（域 + 表格 + 表单） ---------------- */

function matchQuery(obj) {
	if (!S.query) return true;
	try {
		return JSON.stringify(obj).toLowerCase().includes(S.query.toLowerCase());
	} catch {
		return false;
	}
}

function tableShell(cols) {
	const tbl = el("div", "tbl");
	const head = el("div", "tbl-row head");
	for (const c of cols) head.append(el("span", c.cls || "", c.label));
	tbl.append(head);
	return tbl;
}

function renderDetail() {
	const wrap = $("view-detail");
	wrap.replaceChildren();
	const doms = domainList();
	if (!doms.length) {
		wrap.append(emptyState("▤", t("emptyDetailTitle"), t("emptyDetailHint"), t("goInventory"), () => gotoView("inventory")));
		return;
	}
	const bar = el("div", "subtabs");
	for (const d of doms) {
		const b = el("button", "subtab" + (d.id === (S.detailDomain || doms[0].id) ? " active" : ""), "");
		b.type = "button";
		b.append(el("span", "", d.title + " "));
		b.append(el("span", "count", String(d.count)));
		if (d.draft) b.append(el("span", "badge b-draft", "draft"));
		b.addEventListener("click", () => {
			S.detailDomain = d.id;
			S.form = null;
			renderAll();
		});
		bar.append(b);
	}
	wrap.append(bar);
	const active = doms.find((d) => d.id === S.detailDomain) || doms[0];
	if (active.id === "chrome") renderChromeDomain(wrap, active);
	else if (active.id === "tasks") renderTasksDomain(wrap, active);
	else renderAdapterDomain(wrap, active);
}

const CHROME_FIELDS = [
	{ key: "name", label: "name *", required: true },
	{ key: "mode", label: "mode", type: "enum", options: ["launch", "browserUrl", "wsEndpoint"] },
	{ key: "executablePath", label: "executablePath", wide: true },
	{ key: "channel", label: "channel" },
	{ key: "userDataDir", label: "userDataDir", wide: true },
	{ key: "isolated", label: "isolated", type: "bool" },
	{ key: "headless", label: "headless", type: "bool" },
	{ key: "viewport", label: "viewport (1280x720)" },
	{ key: "proxyServer", label: "proxyServer" },
	{ key: "chromeArgs", label: "chromeArgs", type: "lines", wide: true },
	{ key: "acceptInsecureCerts", label: "acceptInsecureCerts", type: "bool" },
	{ key: "browserUrl", label: "browserUrl" },
	{ key: "debugPort", label: "debugPort", type: "number" },
	{ key: "debugUserDataDir", label: "debugUserDataDir", wide: true },
	{ key: "wsEndpoint", label: "wsEndpoint", wide: true },
	{ key: "description", label: "description", wide: true },
];

function renderChromeDomain(wrap, d) {
	const card = el("div", "card");
	card.append(el("h2", "section-title", d.title + " " + d.count));
	card.append(el("p", "section-note", t("chromeNote")));
	const tbl = tableShell([{ label: t("colService"), cls: "col-main" }, { label: t("colSource"), cls: "col-src" }, { label: t("colLaunch"), cls: "col-cmd" }, { label: t("colOps"), cls: "col-ops" }]);
	for (const [name, p] of Object.entries(S.snap.chrome?.profiles || {})) {
		if (!matchQuery({ name, ...p })) continue;
		const row = el("div", "tbl-row");
		const main = el("div", "col-main");
		const nm = el("div", "row-name");
		nm.append(el("span", "dot row-dot " + (name === S.snap.chrome.active ? "ok" : "")));
		nm.append(el("span", "", name));
		if (name === S.snap.chrome.active) nm.append(el("span", "badge b-hot", t("activeTag")));
		main.append(nm);
		if (p.description) main.append(el("span", "row-sub", p.description));
		row.append(main);
		const src = el("div", "col-src");
		src.append(el("span", "badge b-kind", p.mode || "launch"));
		src.append(el("span", "row-sub", p.channel || (p.executablePath ? shortPath(p.executablePath) : p.browserUrl || p.wsEndpoint || "")));
		row.append(src);
		const cmd = el("div", "col-cmd");
		cmd.textContent = name === S.snap.chrome.active ? JSON.stringify(S.snap.chrome.renderedConfig || {}) : "—";
		row.append(cmd);
		const ops = el("div", "col-ops");
		if (name !== S.snap.chrome.active) ops.append(btn(t("activate"), "btn-outline", () => act("chrome/activate", { name })));
		ops.append(
			btn(t("previewRender"), "btn-ghost", async () => {
				try {
					const r = await callAction("chrome/preview", { name });
					showJson(r.rendered);
				} catch (err) {
					showStatus(errMsg(err), "error");
				}
			}),
		);
		ops.append(btn(t("edit"), "btn-ghost", () => openForm(d.id, name)));
		ops.append(dangerBtn(t("remove"), async () => {
			await act("chrome/remove", { name });
		}));
		row.append(ops);
		tbl.append(row);
	}
	card.append(tbl);
	if (S.form?.domain === d.id) card.append(buildForm(d, S.form.key));
	else card.append(btn(t("addProfile"), "btn-outline", () => openForm(d.id, null), false));
	wrap.append(card);
}

const TASK_FIELDS = [
	{ key: "name", label: "name *", required: true },
	{ key: "connection", label: "connection（跟随浏览器方案，可空）" },
	{ key: "urls", label: "urls *（每行一个）", type: "lines", wide: true },
	{ key: "username", label: "username" },
	{ key: "password", label: "password", type: "password" },
	{ key: "keywords", label: "keywords（触发词，每行一个）", type: "lines", wide: true },
	{ key: "prompt", label: "prompt *（提示词）", type: "text", wide: true },
	{ key: "limits", label: "limits（限制词，每行一个）", type: "lines", wide: true },
	{ key: "notes", label: "notes", type: "text", wide: true },
];

function renderTasksDomain(wrap, d) {
	const card = el("div", "card");
	card.append(el("h2", "section-title", d.title + " " + d.count));
	card.append(el("p", "section-note", t("tasksNote")));
	const tbl = tableShell([{ label: t("colService"), cls: "col-main" }, { label: t("colLaunch"), cls: "col-cmd" }, { label: t("colOps"), cls: "col-ops" }]);
	for (const task of S.snap.tasks || []) {
		if (!matchQuery(task)) continue;
		const row = el("div", "tbl-row");
		const main = el("div", "col-main");
		const nm = el("div", "row-name");
		nm.append(el("span", "dot row-dot " + (task.connection ? "ok" : "")));
		nm.append(el("span", "", task.name));
		main.append(nm);
		main.append(el("span", "row-sub", [(task.urls || [])[0] || "", task.connection ? "↻ " + task.connection : "", task.username ? "账号 " + task.username : ""].filter(Boolean).join(" · ")));
		row.append(main);
		const cmd = el("div", "col-cmd");
		cmd.append(el("div", "", task.prompt || ""));
		if ((task.limits || []).length) cmd.append(el("div", "row-sub warn", "边界：" + task.limits.join("；")));
		row.append(cmd);
		const ops = el("div", "col-ops");
		ops.append(
			btn(t("copyPrompt"), "btn-ghost", async () => {
				try {
					await navigator.clipboard.writeText(task.prompt || "");
					showStatus(t("copied"), "ok");
				} catch {
					showStatus("clipboard 不可用", "warn");
				}
			}),
		);
		ops.append(btn(t("edit"), "btn-ghost", () => openForm(d.id, task.name)));
		ops.append(dangerBtn(t("remove"), async () => {
			await act("tasks/remove", { name: task.name });
		}));
		row.append(ops);
		tbl.append(row);
	}
	card.append(tbl);
	if (S.form?.domain === d.id) card.append(buildForm(d, S.form.key));
	else card.append(btn(t("addTask"), "btn-outline", () => openForm(d.id, null), false));
	wrap.append(card);
}

function renderAdapterDomain(wrap, d) {
	const a = d.adapter;
	const card = el("div", "card");
	const head = el("div", "card-head");
	head.append(el("h2", "section-title", a.title + " " + (a.count ?? (a.entries || []).length)));
	head.append(el("span", "badge " + (a.hotReload ? "b-hot" : "b-cold"), a.hotReload ? t("hotNow") : t("coldNow")));
	if (a.status === "draft") head.append(el("span", "badge b-draft", "draft"));
	if (a.mcpServer) head.append(el("span", "badge", "MCP: " + a.mcpServer));
	if (a.name === "mysql") {
		head.append(
			btn(t("syncToPi"), "btn-outline", async () => {
				try {
					const r = await callAction("db/sync-target", {});
					showStatus(t("syncDone", { a: r.added.length, u: r.updated.length, r: r.renamed.length, rm: r.removed.length }), r.removed.length || r.added.length || r.updated.length ? "ok" : "warn");
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(errMsg(err), "error");
				}
				renderAll();
			}),
		);
	}
	card.append(head);
	card.append(el("p", "section-note", t("adapterNote", { effect: a.hotReload ? t("hotNow") : t("coldNow"), file: a.storeFile || "?" })));
	if (a.description) card.append(el("p", "hint", a.description));

	const listFields = a.listFields || [];
	const tbl = tableShell([{ label: t("colService"), cls: "col-main" }, { label: t("colSource"), cls: "col-src" }, { label: t("colOps"), cls: "col-ops" }]);
	for (const e of a.entries || []) {
		if (!matchQuery(e)) continue;
		const isMysql = a.name === "mysql";
		const key = e[a.unique || "name"];
		const row = el("div", "tbl-row");
		const main = el("div", "col-main");
		const nm = el("div", "row-name");
		const hostOn = isMysql ? e.hostEnabled === true : key === a.active;
		nm.append(el("span", "dot row-dot " + (hostOn ? "ok" : "")));
		nm.append(el("span", "", String(key ?? "?")));
		if (hostOn) nm.append(el("span", "badge b-hot", t("activeTag")));
		if (isMysql) {
			const stTxt = e.hostEnabled === null || e.hostEnabled === undefined ? t("entryHostMissing") : e.hostEnabled ? t("entryHostOn") : t("entryHostOff");
			nm.append(el("span", "badge " + (e.hostEnabled ? "b-hot" : e.hostEnabled === false ? "b-off" : "b-draft"), stTxt));
		}
		main.append(nm);
		const extras = listFields.filter((f) => f !== (a.unique || "name")).map((f) => `${f}: ${e[f] ?? ""}`).filter((x) => !/: $/.test(x));
		if (extras.length) main.append(el("span", "row-sub mono", extras.join(" · ")));
		if (e.password || e.hasCredentials) main.append(el("span", "row-sub", "密码已存"));
		row.append(main);
		const src = el("div", "col-src");
		src.append(el("span", "row-sub", String(e.description || "")));
		row.append(src);
		const ops = el("div", "col-ops");
		if (isMysql) {
			const on = e.hostEnabled === true;
			ops.append(btn(on ? t("entryDisable") : t("entryActive"), on ? "btn-ghost" : "btn-outline", async () => {
				try {
					const r = await callAction("adapter/entry-toggle", { adapter: "mysql", name: key, enabled: !on });
					showStatus(t("entryToggleDone", { name: key, state: r.enabled ? t("toggleOn") : t("toggleOff") }) + " · " + shortPath(r.target, 40), "ok");
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(errMsg(err), "error");
				}
				renderAll();
			}));
		} else if (a.activeField && key !== a.active) ops.append(btn(t("entryActive"), "btn-outline", () => act("adapter/entry-activate", { adapter: a.name, name: key })));
		if (a.testable) {
			const tk = "ad:" + a.name + "|" + key;
			const chip = testChipEl(tk);
			if (chip) ops.append(chip);
			ops.append(btn(t("testConn"), "btn-outline", () => runRowTest(tk, () => callAction("adapter/entry-test", { adapter: a.name, entry: e }, 28000))));
		}
		ops.append(btn(t("edit"), "btn-ghost", () => openForm(d.id, key)));
		ops.append(dangerBtn(t("entryRemove"), async () => {
			await act("adapter/entry-remove", { adapter: a.name, name: key });
		}));
		row.append(ops);
		tbl.append(row);
		const st = a.testable ? S.testState.get("ad:" + a.name + "|" + key) : null;
		if (st?.open) {
			const pre = el("pre", "tool-detail mono");
			pre.textContent = JSON.stringify(st.detail, null, 2);
			tbl.append(pre);
		}
	}
	if (!(a.entries || []).length) card.append(el("p", "hint", t("noEntries")));
	card.append(tbl);
	if (S.form?.domain === d.id) card.append(buildForm(d, S.form.key));
	else card.append(btn(t("addEntry"), "btn-outline", () => openForm(d.id, null), false));
	wrap.append(card);
}

/* ---------------- 通用表单 ---------------- */

function openForm(domain, key) {
	S.form = { domain, key };
	renderAll();
}
function closeForm() {
	S.form = null;
	renderAll();
}

function fieldsFor(d, key) {
	if (d.id === "chrome") return CHROME_FIELDS;
	if (d.id === "tasks") return TASK_FIELDS;
	return (d.adapter.fields || []).map((f) => ({ key: f.key, label: f.label, type: f.type === "string" ? "string" : f.type, required: f.required, hint: f.hint, wide: f.type === "text" }));
}

function valuesFor(d, key) {
	if (!key) return {};
	if (d.id === "chrome") return S.snap.chrome?.profiles?.[key] || {};
	if (d.id === "tasks") return (S.snap.tasks || []).find((x) => x.name === key) || {};
	const e = (d.adapter.entries || []).find((x) => String(x[d.adapter.unique || "name"]) === String(key));
	const out = {};
	for (const [k, v] of Object.entries(e || {})) out[k] = Array.isArray(v) ? v.join("\n") : v === true ? true : v === false ? false : v;
	return out;
}

function buildForm(d, key) {
	const form = el("div", "entry-form");
	form.append(el("h3", "card-title", (key ? t("editEntry") : t("addEntry")) + " · " + d.title));
	const grid = el("div", "form-grid");
	form.append(grid);
	const inputs = {};
	for (const f of fieldsFor(d, key)) {
		const values = valuesFor(d, key);
		const line = el("div", "field" + (f.wide || f.type === "text" || f.type === "lines" ? " wide" : ""));
		let input;
		if (f.type === "enum") {
			input = el("select", "input select");
			for (const o of f.options || []) {
				const opt = document.createElement("option");
				opt.value = o;
				opt.textContent = o;
				input.append(opt);
			}
			input.value = values[f.key] || f.options[0];
		} else if (f.type === "bool") {
			input = el("input", null);
			input.type = "checkbox";
			input.checked = values[f.key] === true;
		} else if (f.type === "lines" || f.type === "text") {
			input = el("textarea", "input" + (f.type === "text" ? " tall" : ""));
			input.value = Array.isArray(values[f.key]) ? values[f.key].join("\n") : values[f.key] || "";
		} else {
			input = el("input", "input");
			input.type = f.type === "number" ? "number" : f.type === "password" ? "password" : "text";
			input.value = values[f.key] === undefined || values[f.key] === null ? "" : String(values[f.key]);
			if (f.type === "password" && values[f.key]) input.placeholder = "******（留空保持不变）";
		}
		inputs[f.key] = { input, spec: f };
		line.append(el("label", "field-label", f.label), input);
		if (f.hint) line.append(el("span", "field-hint", f.hint));
		if (f.type === "bool") {
			line.classList.remove("field");
			line.className = "checkline";
			line.append(el("span", "field-label", f.label));
			line.insertBefore(input, line.firstChild);
		}
		grid.append(line);
	}
	const collect = () => {
		const out = {};
		for (const { input, spec } of Object.values(inputs)) {
			if (spec.type === "bool") out[spec.key] = input.checked;
			else if (spec.type === "lines") out[spec.key] = input.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
			else if (spec.type === "number") {
				if (input.value !== "") out[spec.key] = Number(input.value);
			} else if (spec.type === "password") {
				if (input.value && input.value !== "******") out[spec.key] = input.value;
			} else if (input.value !== "") out[spec.key] = spec.type === "text" ? input.value : input.value.trim();
		}
		return out;
	};
	const submit = async () => {
		const body = collect();
		if (key) body.name = key;
		try {
			let r;
			if (d.id === "chrome") r = await callAction("chrome/upsert", { profile: body });
			else if (d.id === "tasks") r = await callAction("tasks/upsert", { task: body });
			else r = await callAction("adapter/entry-upsert", { adapter: d.adapter.name, entry: body });
			S.form = null;
			let msg = t("saved");
			if (r && r.piSync && r.piSync.added) msg += t("piSynced", { a: r.piSync.added.length, u: (r.piSync.updated?.length || 0) + (r.piSync.renamed?.length || 0), rm: r.piSync.removed?.length || 0 });
			showStatus(msg, r && r.piSync && r.piSync.ok === false ? "warn" : "ok");
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(errMsg(err), "error");
		}
	};
	const row = el("div", "btn-row");
	row.append(btn(t("saveEntry"), "btn-primary", submit, false));
	row.append(btn(t("cancel"), "btn-ghost", closeForm, false));
	form.append(row);
	return form;
}

async function act(name, body) {
	try {
		await callAction(name, body);
		showStatus(t("statusOk"), "ok");
		await refresh({ skipHealth: true });
	} catch (err) {
		showStatus(errMsg(err), "error");
	}
}
async function markReloaded() {
	await act("reload/mark", {});
}
function errMsg(err) {
	return friendlyError(err) || err?.message || String(err);
}
function showJson(obj) {
	const pre = el("pre", "tool-detail mono");
	pre.textContent = typeof obj === "string" ? obj : JSON.stringify(obj, null, 2);
	$("view-detail").prepend(pre);
	window.setTimeout(() => pre.remove(), 30000);
}
function dangerBtn(label, fn) {
	let armed = false;
	let timer = 0;
	const b = btn(label, "btn-danger", () => {
		if (!armed) {
			armed = true;
			b.textContent = t("removeSure");
			timer = window.setTimeout(() => {
				armed = false;
				b.textContent = label;
			}, 4000);
			return;
		}
		window.clearTimeout(timer);
		void fn();
	});
	return b;
}

/* ---------------- 连接一览 ---------------- */

function domainForServer(name) {
	if (name === "chrome-devtools") return "chrome";
	for (const d of domainList()) if (d.mcp === name) return d.id;
	return null;
}

function renderInventory() {
	const wrap = $("view-inventory");
	wrap.replaceChildren();
	const snap = S.snap;
	if (!snap) {
		wrap.append(emptyState("🔌", t("emptyInvTitle"), t("emptyInvHint"), t("goSettings"), () => gotoView("settings")));
		return;
	}

	if (Array.isArray(snap.hosts) && snap.hosts.length) wrap.append(hostsOverviewCard(snap));

	if (!(snap.servers || []).length) {
		wrap.append(emptyState("🔌", t("emptyInvTitle"), t("emptyInvHint"), t("goAdd"), () => gotoView("add")));
		return;
	}

	const card = el("div", "card");
	card.append(el("h2", "section-title", t("inventory") + " " + snap.servers.length));
	const tbl = tableShell([{ label: t("colService"), cls: "col-main" }, { label: t("colSource"), cls: "col-src" }, { label: t("colLaunch"), cls: "col-cmd" }, { label: t("colOps"), cls: "col-ops" }]);
	for (const s of snap.servers) {
		if (!matchQuery(s)) continue;
		const row = el("div", "tbl-row");
		row.dataset.key = "srv-" + s.name;
		const main = el("div", "col-main");
		const nm = el("div", "row-name");
		const ps = S.probeState[s.name];
		nm.append(el("span", "dot row-dot " + (!s.enabled ? "bad" : ps === "ok" ? "ok" : ps === "fail" ? "bad" : "")));
		nm.append(el("span", "", s.displayName && s.displayName !== s.name ? s.displayName + "（" + s.name + "）" : s.name));
		if (!s.enabled) nm.append(el("span", "badge b-off", t("disabledTag")));
		main.append(nm);
		if (s.description) main.append(el("span", "row-sub", s.description));
		if ((s.envKeys || []).length) main.append(el("span", "row-sub", "env: " + s.envKeys.join(", ")));
		if ((s.headerKeys || []).length) main.append(el("span", "row-sub", "headers: " + s.headerKeys.join(", ")));
		row.append(main);
		const src = el("div", "col-src");
		src.append(el("span", "badge " + (s.source === "host" ? "b-host" : "b-plugin"), s.source === "host" ? t("srcHost") : t("srcPlugin", { name: s.managedBy || "?" })));
		src.append(el("span", "badge b-kind", s.kind));
		row.append(src);
		const cmd = el("div", "col-cmd");
		cmd.textContent = s.command ? [s.command, ...(s.args || [])].join(" ") : s.url || "—";
		row.append(cmd);
		const ops = el("div", "col-ops");
		ops.append(
			btn(t("test"), "btn-outline", async () => {
				const box = ensureProbeBox(row);
				box.replaceChildren(el("p", "hint", t("probing")));
				try {
					const r = await callAction("mcp/probe", { name: s.name, timeoutMs: 20000 }, 28000);
					S.probeState[s.name] = r.ok ? "ok" : "fail";
					S.probeResults.set(s.name, r);
					renderProbeResult(box, r);
				} catch (err) {
					S.probeState[s.name] = "fail";
					box.replaceChildren(el("p", "err-text", errMsg(err)));
				}
			}),
		);
		ops.append(btn(s.enabled ? t("disable") : t("enable"), "btn-outline", () => act(s.enabled ? "mcp/disable" : "mcp/enable", { name: s.name })));
		const dom = domainForServer(s.name);
		if (dom) ops.append(btn(t("openDetail"), "btn-ghost", () => {
			S.view = "detail";
			S.detailDomain = dom;
			renderAll();
		}));
		else if ((snap.adapters?.unmanaged || []).some((u) => u.name === s.name)) ops.append(btn(t("scaffold"), "btn-ghost", () => act("adapter/scaffold", { serverName: s.name })));
		ops.append(btn(t("edit"), "btn-ghost", () => {
			S.editing = { mode: "edit", name: s.name };
			S.view = "add";
			renderAll();
		}));
		ops.append(dangerBtn(t("remove"), async () => {
			await act("mcp/remove", { name: s.name });
		}));
		row.append(ops);
		tbl.append(row);
	}
	card.append(tbl);
	wrap.append(card);

	const un = snap.adapters?.unmanaged || [];
	if (un.length) {
		const pend = el("div", "card warn-card");
		pend.append(el("h2", "section-title", t("pendingTitle") + " " + un.length));
		pend.append(el("p", "section-note", t("pendingNote")));
		for (const s of un) {
			if (!matchQuery(s)) continue;
			const row = el("div", "list-row");
			row.append(el("span", "mono", s.name), el("span", "badge b-kind", s.kind));
			row.append(btn(t("scaffold"), "btn-outline", () => act("adapter/scaffold", { serverName: s.name })));
			row.append(btn(S.t === I18N.zh ? "不需要" : "Skip", "btn-ghost", () => act("adapter/dismiss", { serverName: s.name })));
			pend.append(row);
		}
		wrap.append(pend);
	}
	const res = snap.adapters?.reserved || [];
	if (res.length) {
		const rv = el("div", "card small");
		rv.append(el("h3", "card-title", t("reservedTitle")));
		for (const r of res) rv.append(el("div", "list-row", r.server + " — " + r.reason));
		wrap.append(rv);
	}
	const dis = snap.adapters?.dismissed || [];
	if (dis.length) {
		const dc = el("div", "card small");
		dc.append(el("h3", "card-title", t("dismissedTitle")));
		for (const n of dis) {
			const row = el("div", "list-row");
			row.append(el("span", "mono", n));
			row.append(btn(t("restore"), "btn-ghost", () => act("adapter/restore", { serverName: n })));
			dc.append(row);
		}
		wrap.append(dc);
	}
	const orph = snap.adapters?.orphanAdapters || [];
	if (orph.length) {
		const oc = el("div", "card small warn-card");
		oc.append(el("h3", "card-title", t("orphanTitle")));
		for (const o of orph) {
			const row = el("div", "list-row");
			row.append(el("span", "mono", o.mcpServer || o.name));
			row.append(btn(t("deleteAdapter"), "btn-danger", () => act("adapter/delete", { name: o.name })));
			oc.append(row);
		}
		wrap.append(oc);
	}

	const scan = el("div", "card small");
	scan.append(el("h3", "card-title", t("scanTitle")));
	for (const s of snap.api?.scan || []) {
		const row = el("div", "list-row");
		row.append(el("span", "dot row-dot " + (s.exists ? "ok" : "bad")));
		row.append(el("span", "", s.label));
		row.append(el("span", "badge " + (s.exists ? "b-hot" : "b-missing"), s.exists ? t("scanExists") : t("scanMissing")));
		row.append(el("span", "mono dim", shortPath(s.path, 60)));
		scan.append(row);
	}
	scan.append(el("p", "hint", t("missingHint")));
	wrap.append(scan);
}

function hostsOverviewCard(snap) {
	const card = el("div", "card");
	card.append(el("h2", "section-title", t("hostsTitle") + " " + snap.hosts.length));
	card.append(el("p", "section-note", t("hostsNote")));
	for (const g of snap.hosts) {
		const head = el("div", "list-row");
		head.append(el("span", "adapter-title", g.label));
		if (g.current) head.append(el("span", "badge b-hot", t("currentTag")));
		head.append(el("span", "count dim", g.count + " 个"));
		head.append(el("span", "mono dim", shortPath(g.path, 52)));
		if (!g.current) head.append(btn(t("setTarget"), "btn-outline", () => act("host/use", { path: g.path, force: true })));
		if (/mcp\.json$/i.test(g.path) && !/mcp\.json$/i.test(snap.api?.hostConfigPath || "")) head.append(btn(t("importToPi"), "btn-outline", () => act("pi/apply-host", { hostPath: snap.api.hostConfigPath })));
		card.append(head);
		if (!g.servers.length) {
			card.append(el("p", "hint", "—"));
			continue;
		}
		for (const s of g.servers) {
			if (!matchQuery(s)) continue;
			const row = el("div", "list-row");
			const pk = g.path + "|" + s.name;
			const ps = S.probeState[pk];
			row.append(el("span", "dot row-dot " + (!s.enabled ? "bad" : ps === "ok" ? "ok" : ps === "fail" ? "bad" : "")));
			row.append(el("span", "mono", s.name));
			row.append(el("span", "badge b-kind", s.kind));
			if (!s.enabled) row.append(el("span", "badge b-off", t("disabledTag")));
			row.append(el("span", "grow dim mono", s.command ? [s.command, ...(s.args || [])].join(" ") : s.url || ""));
			const chip = testChipEl(pk);
			if (chip) row.append(chip);
			row.append(
				btn(t("test"), "btn-outline", () => runRowTest(pk, async () => {
					const r = await callAction("mcp/probe", { name: s.name, hostPath: g.path, timeoutMs: 20000 }, 28000);
					S.probeState[pk] = r.ok ? "ok" : "fail";
					return r;
				})),
			);
			row.append(btn(s.enabled ? t("disable") : t("enable"), "btn-outline", async () => {
				try {
					await callAction(s.enabled ? "mcp/disable" : "mcp/enable", { name: s.name, hostPath: g.path });
					showStatus(t("statusOk"), "ok");
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(errMsg(err), "error");
				}
				renderAll();
			}));
			card.append(row);
			const st = S.testState.get(pk);
			if (st?.open) {
				const pre = el("pre", "tool-detail mono");
				pre.textContent = JSON.stringify(st.detail, null, 2);
				card.append(pre);
			}
		}
	}
	return card;
}

function ensureProbeBox(row) {
	const key = row.dataset.key || "";
	let box = row.parentElement.querySelector('.probe-box[data-for="' + key + '"]');
	if (!box) {
		box = el("div", "probe-box");
		box.dataset.for = key;
		row.after(box);
	}
	return box;
}

function renderProbeResult(box, r) {
	box.replaceChildren();
	if (!r || r.ok === false) {
		box.append(el("p", "err-text", t("probeFail") + "：" + (r?.error || "unknown")));
		if (r?.hint) box.append(el("p", "hint", t("hint") + "：" + r.hint));
		if (r?.stderrTail) box.append(el("pre", "stderr", t("stderr") + ":\n" + r.stderrTail));
		return;
	}
	const line = el("div", "probe-summary");
	line.append(el("span", "ok-text", t("probeOk")));
	line.append(el("span", "dim", ` · ${r.serverName || "?"} v${r.serverVersion || "?"} · ${t("protoVer")} ${r.protocolVersion || "?"} · ${t("latency")} ${r.durationMs ?? "?"}ms · ${r.toolCount ?? 0} ${t("tools")}`));
	box.append(line);
	if (!(r.tools || []).length) {
		box.append(el("p", "hint", t("noTools", { capabilities: (r.capabilities || []).join(", ") || "none" })));
		return;
	}
	const chips = el("div", "tool-chips");
	for (const tool of r.tools) {
		const chip = el("button", "chip", tool.name);
		chip.type = "button";
		chip.title = tool.description || "";
		chip.addEventListener("click", () => {
			const old = box.querySelector(".tool-detail");
			if (old) old.remove();
			const detail = el("pre", "tool-detail mono");
			detail.textContent = JSON.stringify({ name: tool.name, description: tool.description, inputSchema: tool.schema }, null, 2);
			box.append(detail);
		});
		chips.append(chip);
	}
	box.append(chips);
	if (r.toolsTruncated) box.append(el("p", "hint", t("toolTruncated")));
}

/* ---------------- 新增 / 编辑 / 导入 ---------------- */

function fieldRow(label, node, hint) {
	const row = el("div", "field");
	row.append(el("label", "field-label", label), node);
	if (hint) row.append(el("span", "field-hint", hint));
	return row;
}

function renderAddView() {
	const wrap = $("view-add");
	wrap.replaceChildren();
	const editing = S.editing?.mode === "edit" ? S.snap?.servers?.find((x) => x.name === S.editing.name) : null;
	const card = el("div", "card form-card");
	card.append(el("h2", "card-title", editing ? t("editTitle") + "（" + S.editing.name + "）" : t("addTitle")));

	const name = el("input", "input");
	name.type = "text";
	name.value = editing?.name || "";
	name.disabled = Boolean(editing);

	const transport = el("select", "input select");
	for (const k of ["stdio", "http", "sse"]) {
		const opt = document.createElement("option");
		opt.value = k;
		opt.textContent = k;
		transport.append(opt);
	}
	transport.value = editing?.url ? (editing.kind === "sse" ? "sse" : "http") : "stdio";

	const command = el("input", "input");
	command.type = "text";
	command.placeholder = "node / python / npx.cmd / C:\\…\\server.exe";
	const args = el("textarea", "input");
	args.placeholder = t("argsHint");
	const env = el("textarea", "input");
	env.placeholder = t("envHint");
	const url = el("input", "input");
	url.type = "text";
	url.placeholder = "http(s)://…";
	const headers = el("textarea", "input");
	headers.placeholder = t("headersHint");
	const timeout = el("input", "input");
	timeout.type = "number";
	const desc = el("input", "input");
	desc.type = "text";

	const stdioBox = el("div", "form-grid");
	stdioBox.append(fieldRow(t("command"), command), fieldRow(t("args"), args, t("argsHint")), fieldRow("env", env, t("envHint")));
	const httpBox = el("div", "form-grid");
	httpBox.append(fieldRow(t("url"), url), fieldRow("headers", headers, t("headersHint")));
	card.append(fieldRow(t("name"), name), fieldRow(t("transport"), transport), stdioBox, httpBox, fieldRow(t("timeout"), timeout), fieldRow(t("description"), desc));
	const syncKind = () => {
		const isStdio = transport.value === "stdio";
		stdioBox.hidden = !isStdio;
		httpBox.hidden = isStdio;
	};
	transport.addEventListener("change", syncKind);

	if (editing) {
		command.value = editing.command || "";
		args.value = (editing.args || []).join("\n");
		url.value = editing.url || "";
		desc.value = editing.description || "";
		if ((editing.envKeys || []).length) env.placeholder = "现有 env：" + editing.envKeys.join(", ") + "（留空保持不变）";
		if ((editing.headerKeys || []).length) headers.placeholder = "现有 headers：" + editing.headerKeys.join(", ");
	}
	syncKind();

	const collect = () => {
		const body = { name: name.value.trim(), timeout: timeout.value ? Number(timeout.value) : undefined, description: desc.value.trim() || undefined };
		if (transport.value === "stdio") {
			body.command = command.value.trim();
			body.args = args.value.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
			const envObj = {};
			for (const line of env.value.split(/\r?\n/)) {
				const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
				if (m) envObj[m[1]] = m[2];
			}
			if (Object.keys(envObj).length) body.env = envObj;
		} else {
			body.url = url.value.trim();
			body.type = transport.value;
			if (headers.value.trim()) {
				try {
					body.headers = JSON.parse(headers.value);
				} catch {
					throw new Error("headers 不是合法 JSON");
				}
			}
		}
		return body;
	};

	const resultBox = el("div", "probe-box");
	const btnRow = el("div", "btn-row");
	btnRow.append(
		btn(t("probeFirst"), "btn-outline", async () => {
			let body;
			try {
				body = collect();
			} catch (err) {
				return showStatus(err?.message || err, "error");
			}
			resultBox.replaceChildren(el("p", "hint", t("probing")));
			try {
				const cfg = { ...body };
				delete cfg.name;
				delete cfg.timeout;
				delete cfg.description;
				const r = await callAction("mcp/probe", { config: cfg, timeoutMs: 20000 }, 28000);
				renderProbeResult(resultBox, r);
			} catch (err) {
				resultBox.replaceChildren(el("p", "err-text", errMsg(err)));
			}
	 }, false),
	);
	btnRow.append(
		btn(t("save"), "btn-primary", async () => {
			let body;
			try {
				body = collect();
			} catch (err) {
				return showStatus(err?.message || err, "error");
			}
			try {
				if (editing) await callAction("mcp/update", body);
				else await callAction("mcp/add", { ...body, overwrite: overwrite.checked });
				S.editing = null;
				S.view = "inventory";
				showStatus(t("saved"), "ok");
				await refresh({ skipHealth: true });
			} catch (err) {
				showStatus(errMsg(err), "error");
			}
	 }, false),
	);
	const overwrite = el("input");
	overwrite.type = "checkbox";
	const ovRow = el("label", "checkline");
	ovRow.append(overwrite, el("span", "field-label", t("overwrite")));
	card.append(btnRow, ovRow, resultBox);
	wrap.append(card);

	if (!editing) {
		const imp = el("div", "card form-card");
		imp.append(el("h2", "card-title", t("importTitle")));
		imp.append(el("p", "hint", t("importHint")));
		const ta = el("textarea", "input tall");
		imp.append(ta);
		imp.append(
			btn(t("importBtn"), "btn-primary", async () => {
				try {
					const r = await callAction("mcp/import-json", { json: ta.value, overwrite: true });
					showStatus(t("imported", { added: (r.added || []).join(",") || "0", skipped: (r.skipped || []).join(",") || "0" }), "ok");
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(errMsg(err), "error");
				}
		 }, false),
		);
		wrap.append(imp);
	}
}

/* ---------------- 设置 ---------------- */

function renderSettings() {
	const wrap = $("view-settings");
	wrap.replaceChildren();

	const themeCard = el("div", "card");
	themeCard.append(el("h2", "card-title", t("settingThemeTitle")));
	const themeSel = el("select", "input select");
	for (const [v, label] of [["auto", t("themeAuto")], ["light", t("themeLight")], ["dark", t("themeDark")], ["terminal", t("themeTerminal")], ["eyecare", t("themeEyecare")]]) {
		const opt = document.createElement("option");
		opt.value = v;
		opt.textContent = label;
		themeSel.append(opt);
	}
	themeSel.value = S.themeMode;
	themeSel.addEventListener("change", async () => {
		applyTheme(themeSel.value);
		try {
			await P().storage.set(THEME_KEY, { mode: S.themeMode });
		} catch {
			/* storage 失败不阻塞界面 */
		}
	});
	themeCard.append(themeSel);
	wrap.append(themeCard);

	const tokenCard = el("div", "card");
	tokenCard.append(el("h2", "card-title", t("settingTokenTitle")));
	tokenCard.append(el("p", "hint", t("settingTokenHint")));
	const input = el("input", "input mono");
	input.type = "text";
	input.value = S.token || "";
	tokenCard.append(fieldRow("token", input));
	tokenCard.append(
		btn(t("settingTokenSave"), "btn-primary", async () => {
			S.token = input.value.trim();
			if (S.token.startsWith("{")) {
				try {
					S.token = String(JSON.parse(S.token)?.token || "").trim();
					input.value = S.token;
				} catch {
					/* 不是 JSON 就当裸 token 用 */
				}
			}
			try {
				if (S.token) await P().storage.set(TOKEN_KEY, { token: S.token });
				else await P().storage.remove(TOKEN_KEY);
			} catch {
				/* ignore */
			}
			showStatus(S.token ? t("settingTokenSaved") : S.t === I18N.zh ? "令牌已清除。" : "Token cleared.", "ok");
			await refresh({ force: true });
	 }, false),
	);
	wrap.append(tokenCard);

	const serverCard = el("div", "card");
	serverCard.append(el("h2", "card-title", t("settingServerTitle")));
	serverCard.append(
		btn(t("scanNow"), "btn-outline", async () => {
			await refresh({ force: true, skipHealth: true });
			showStatus(t("scanDone"), "ok");
			S.view = "inventory";
			renderAll();
		}, false),
	);
	serverCard.append(el("p", "hint", t("settingServerHint")));
	serverCard.append(el("p", "hint", t("settingStartManual")));
	serverCard.append(el("code", "offline-cmd", "npm run api"));
	serverCard.append(el("p", "hint", t("settingStop")));
	serverCard.append(el("code", "offline-cmd", "npm run api:stop"));
	serverCard.append(el("p", "hint", t("settingAutostart")));
	serverCard.append(el("code", "offline-cmd", t("settingAutostartCmd")));
	if (S.snap) serverCard.append(el("p", "hint mono dim", `API v${S.snap.panel?.version || "?"} · pid ${S.snap.panel?.pid || "?"} · ${shortPath(S.snap.dataHome, 60)}`));
	wrap.append(serverCard);

	const autoCard = el("div", "card");
	autoCard.append(el("h2", "card-title", t("autosyncTitle")));
	const autoCb = el("input");
	autoCb.type = "checkbox";
	autoCb.checked = S.snap ? S.snap.autoSyncToPi !== false : true;
	const autoLine = el("label", "checkline");
	autoLine.append(autoCb, el("span", "field-label", t("autosyncOn")));
	autoCb.addEventListener("change", async () => {
		try {
			await callAction("settings/autosync", { on: autoCb.checked });
			showStatus(t("autosyncSaved"), "ok");
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(errMsg(err), "error");
		}
	});
	autoCard.append(autoLine);
	wrap.append(autoCard);

	const privacy = el("div", "card");
	privacy.append(el("h2", "card-title", t("settingPrivacyTitle")));
	privacy.append(el("p", "hint", t("settingPrivacyBody")));
	wrap.append(privacy);
}

/* ---------------- 事件绑定与启动 ---------------- */

async function boot() {
	if (!P() || typeof P().network?.request !== "function" || typeof P().context?.get !== "function") {
		showStatus("window.pideck API 不可用：确认 PiDeck 支持宿主插件", "error");
		return;
	}
	const ctx = await P().context.get();
	S.locale = ctx.locale === "en" ? "en" : "zh";
	S.t = I18N[S.locale];
	document.documentElement.lang = S.locale === "zh" ? "zh-CN" : "en";

	try {
		const saved = await P().storage.get(TOKEN_KEY);
		S.token = saved?.token || "";
	} catch {
		/* ignore */
	}
	await loadAndApplyTheme();

	for (const b of $("rail").querySelectorAll(".rail-btn")) {
		b.addEventListener("click", () => {
			S.view = b.dataset.view;
			S.editing = null;
			S.form = null;
			renderAll();
		});
	}
	$("btn-refresh").addEventListener("click", () => refresh({ force: true }));
	$("btn-settings").addEventListener("click", () => {
		S.view = "settings";
		renderAll();
	});
	$("btn-reloaded").addEventListener("click", markReloaded);
	$("search-input").addEventListener("input", (e) => {
		S.query = e.target.value.trim();
		if (S.view === "detail" || S.view === "inventory") renderAll();
	});
	$("host-select").addEventListener("change", async (e) => {
		try {
			await callAction("host/use", { path: e.target.value, force: true });
			showStatus(t("hostSwitched"), "ok");
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(errMsg(err), "error");
			renderHead();
		}
	});

	if (typeof P().onEvent === "function") {
		P().onEvent((event) => {
			if (event?.type === "context.changed" && event.context) {
				const loc = event.context.locale === "en" ? "en" : "zh";
				if (loc !== S.locale) {
					S.locale = loc;
					S.t = I18N[loc];
					document.documentElement.lang = loc === "zh" ? "zh-CN" : "en";
					renderAll();
				}
			}
		});
	}

	renderAll();
	await refresh({ force: true });
}

boot().catch((err) => showStatus(String(err?.message || err), "error"));
