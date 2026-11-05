// mcp-manager — PiDeck 宿主插件面板
// 只使用 window.pideck；一切数据走 network.request → http://127.0.0.1:8737（本机 mcp-manager API）。
// 不直连 fetch/XHR/WebSocket；渲染一律 textContent；令牌存插件 storage（明文，见设置页提示）。

const API_PORT = 8737;
const BASE = `http://127.0.0.1:${API_PORT}`;
const TOKEN_KEY = "api_token";
const THEME_KEY = "theme_mode";

const I18N = {
	zh: {
		title: "MCP 管理台",
		refresh: "刷新",
		settings: "设置",
		tabInventory: "连接一览",
		tabAdd: "新增 / 导入",
		tabAdapters: "连接方案",
		svcOnline: "服务在线",
		svcOffline: "服务未启动",
		svcChecking: "连接中…",
		svcDenied: "地址被拒",
		offlineTitle: "连不上本地服务（127.0.0.1:8737）",
		offlineSteps: "在 mcp-manager 项目目录里启动常驻 API，面板会自动重连：",
		offlineCmd: "npm run api",
		offlineToken: "首次启动会生成令牌 ~/.mcp-manager/api-token.json，复制到「设置」粘贴即可。",
		reloadBanner: "宿主配置有改动，需宿主重载（/mcp reload 或重启 Agent）才生效。",
		markReloaded: "我已重载",
		hostConfig: "宿主配置文件",
		hostSwitched: "已切换宿主配置文件",
		srcHost: "宿主配置",
		srcPlugin: "插件自带",
		kindStdio: "stdio",
		kindHttp: "http",
		kindSse: "sse",
		test: "测试",
		disable: "停用",
		enable: "启用",
		disabledTag: "已停用",
		scaffold: "生成配置界面",
		edit: "编辑",
		remove: "删除",
		removeConfirm: "确认删除该 MCP 服务？写盘前会自动备份。",
		envKeys: "环境变量",
		command: "命令",
		args: "参数",
		url: "地址",
		desc: "说明",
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
		saveAsMcp: "保存为 MCP 服务",
		addTitle: "新增 MCP 连接",
		editTitle: "编辑 MCP 服务",
		name: "服务名",
		transport: "传输方式",
		argsHint: "每行一个参数",
		envHint: "KEY=VALUE 每行一个（编辑时只能新增/覆盖，删空请删除服务重建）",
		headersHint: '鉴权头等 JSON 对象，可留空，例如 {"Authorization": "Bearer …"}',
		timeout: "启动超时（毫秒，可空）",
		description: "备注说明（可空）",
		probeFirst: "先测试",
		save: "保存",
		overwrite: "同名覆盖",
		saved: "已保存。",
		needBackend: "需要先在「连接一览」保存后才能生成配置界面",
		importTitle: "从 JSON 批量导入",
		importHint: "粘贴任何宿主的 mcpServers 片段（或整个配置文件内容），只写入本机配置。",
		importBtn: "解析并导入",
		imported: "导入完成：新增 {added}，跳过 {skipped}",
		adapterUnmanaged: "还没有配置界面的 MCP",
		adapterDismiss: "不需要",
		adapterRestore: "恢复显示",
		adapterDismissedNote: "已标记「不需要」的服务",
		adapterOrphan: "找不到对应 MCP 的适配器",
		adapterDelete: "删除适配器",
		adapterEntries: "条目",
		adapterNoEntries: "暂无条目",
		adapterAddEntry: "新增条目",
		adapterActivate: "激活",
		adapterActive: "当前激活",
		adapterTest: "测试连通",
		adapterSave: "保存条目",
		adapterRemove: "删除条目",
		adapterHot: "即时生效",
		adapterCold: "需要重载",
		adapterStoreFile: "登记表",
		settingThemeTitle: "外观主题",
		themeAuto: "跟随 PiDeck（默认）",
		themeLight: "亮色",
		themeDark: "暗色",
		settingTokenTitle: "API 访问令牌",
		settingTokenHint: "与服务端 ~/.mcp-manager/api-token.json 里的 token 一致即可。留空 = 服务端未启用鉴权（--no-token）。",
		settingTokenSave: "保存令牌",
		settingTokenSaved: "令牌已保存到本机插件存储（明文）。",
		settingTokenCleared: "令牌已清除。",
		settingServerTitle: "本地服务",
		settingServerHint: "端口固定 8737（改端口需同步改插件清单并重新授权）。启动命令：",
		settingPrivacyTitle: "隐私与边界",
		settingPrivacyBody: "本面板只把请求发往 127.0.0.1:8737（你本机的 mcp-manager API），不访问任何外部网络。API 会按你的操作启动/调用被管理的 MCP 进程（测试探活、写宿主配置），写配置前自动备份到 ~/.mcp-manager/backups。令牌与登记表在本机明文存储。",
		statusOk: "操作成功",
		loadFail: "读取失败：",
		notFound404: "接口不存在：本地 API 版本过旧，请更新 mcp-manager 并重启 npm run api",
		denied403: "令牌不对或未提供：请到「设置」粘贴 ~/.mcp-manager/api-token.json 中的 token",
	},
	en: {
		title: "MCP Console",
		refresh: "Refresh",
		settings: "Settings",
		tabInventory: "Connections",
		tabAdd: "Add / Import",
		tabAdapters: "Schemas",
		svcOnline: "API online",
		svcOffline: "API offline",
		svcChecking: "Connecting…",
		svcDenied: "Address denied",
		offlineTitle: "Cannot reach local API (127.0.0.1:8737)",
		offlineSteps: "Start the persistent API in the mcp-manager project; the panel reconnects automatically:",
		offlineCmd: "npm run api",
		offlineToken: "First run generates a token at ~/.mcp-manager/api-token.json — paste it into Settings.",
		reloadBanner: "Host config changed — reload the host agent (/mcp reload or restart) to take effect.",
		markReloaded: "I reloaded",
		hostConfig: "Host config file",
		hostSwitched: "Host config switched",
		srcHost: "host",
		srcPlugin: "plugin",
		kindStdio: "stdio",
		kindHttp: "http",
		kindSse: "sse",
		test: "Test",
		disable: "Disable",
		enable: "Enable",
		disabledTag: "disabled",
		scaffold: "Generate form",
		edit: "Edit",
		remove: "Delete",
		removeConfirm: "Delete this MCP server? A backup is written before saving.",
		envKeys: "env keys",
		command: "Command",
		args: "Args",
		url: "URL",
		desc: "Note",
		probing: "Handshaking (spawns the process / HTTP initialize, may download packages, up to 25s)…",
		probeOk: "Connected",
		probeFail: "Failed",
		tools: "tools",
		noTools: "No tools exposed (capabilities: {capabilities})",
		toolTruncated: " (first 50 shown)",
		protoVer: "protocol",
		latency: "latency",
		stderr: "stderr tail",
		hint: "hint",
		saveAsMcp: "Save as MCP server",
		addTitle: "Add MCP connection",
		editTitle: "Edit MCP server",
		name: "Name",
		transport: "Transport",
		argsHint: "one arg per line",
		envHint: "KEY=VALUE per line (editing can only add/override; delete+recreate to purge)",
		headersHint: 'JSON object for auth headers, optional, e.g. {"Authorization": "Bearer …"}',
		timeout: "Startup timeout (ms, optional)",
		description: "Description (optional)",
		probeFirst: "Probe first",
		save: "Save",
		overwrite: "Overwrite existing",
		saved: "Saved.",
		needBackend: "Save the server in Connections first, then generate the form",
		importTitle: "Bulk import from JSON",
		importHint: "Paste any host's mcpServers snippet — written to local config only.",
		importBtn: "Parse & import",
		imported: "Imported: added {added}, skipped {skipped}",
		adapterUnmanaged: "MCP servers without a form",
		adapterDismiss: "Skip",
		adapterRestore: "Restore",
		adapterDismissedNote: "Marked as not needed",
		adapterOrphan: "Adapters with no matching server",
		adapterDelete: "Delete adapter",
		adapterEntries: "Entries",
		adapterNoEntries: "No entries yet",
		adapterAddEntry: "Add entry",
		adapterActivate: "Activate",
		adapterActive: "active",
		adapterTest: "Test",
		adapterSave: "Save entry",
		adapterRemove: "Remove entry",
		adapterHot: "hot reload",
		adapterCold: "needs reload",
		adapterStoreFile: "store",
		settingThemeTitle: "Appearance",
		themeAuto: "Follow PiDeck (default)",
		themeLight: "Light",
		themeDark: "Dark",
		settingTokenTitle: "API token",
		settingTokenHint: "Must match ~/.mcp-manager/api-token.json. Empty = server started with --no-token.",
		settingTokenSave: "Save token",
		settingTokenSaved: "Token saved to local plugin storage (plaintext).",
		settingTokenCleared: "Token cleared.",
		settingServerTitle: "Local service",
		settingServerHint: "Fixed port 8737 (changing it also requires editing the manifest and re-authorization). Start command:",
		settingPrivacyTitle: "Privacy & limits",
		settingPrivacyBody: "This panel only talks to 127.0.0.1:8737 (your local mcp-manager API). No external network. The API spawns/tested MCP processes and edits host config on your behalf; every write backs up to ~/.mcp-manager/backups. Token and registries are stored in plaintext locally.",
		statusOk: "Done",
		loadFail: "Load failed: ",
		notFound404: "Endpoint missing: local API too old — update mcp-manager and restart npm run api",
		denied403: "Token missing/wrong — paste it in Settings from ~/.mcp-manager/api-token.json",
	},
};

const S = {
	locale: "zh",
	t: I18N.zh,
	token: "",
	online: "unknown",
	snap: null,
	view: "inventory",
	themeMode: "auto",
	busy: false,
	editing: null, // {mode:'add'|'edit', name?}
	probeResults: new Map(), // name → result
	discovered: null, // 新增页“先测试”后的结果，可另存
};

const t = (k, vars) => {
	let s = S.t[k] ?? k;
	if (vars) for (const [a, b] of Object.entries(vars)) s = s.split("{" + a + "}").join(String(b));
	return s;
};
const $ = (id) => document.getElementById(id);

function el(tag, cls, text) {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (text !== undefined && text !== null) n.textContent = String(text);
	return n;
}

function applyTheme(mode) {
	S.themeMode = mode === "light" || mode === "dark" ? mode : "auto";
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
	if (res.status === 403) throw new ApiError("denied403", res.body);
	if (res.status === 404) throw new ApiError("notFound404", res.body);
	if (!json) throw new ApiError("接口返回的不是 JSON（HTTP " + res.status + "）", res.body);
	if (json.ok === false) throw new ApiError(json.error || "未知错误", json);
	return json.result !== undefined ? json.result : json;
}

class ApiError extends Error {
	constructor(message, payload) {
		super(message);
		this.payload = payload;
	}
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
		return null; // 离线由 offline-card 呈现
	}
	if (/network-timeout/i.test(msg)) return "network-timeout: " + t("probing");
	return msg;
}

function showStatus(key, kind, extra) {
	const node = $("status");
	node.textContent = (typeof key === "string" && I18N[S.t === I18N.zh ? "zh" : "en"][key] ? t(key) : String(key)) + (extra ? " " + extra : "");
	node.dataset.kind = kind;
	node.hidden = !node.textContent;
	window.clearTimeout(showStatus._tm);
	showStatus._tm = window.setTimeout(() => (node.hidden = true), 8000);
}

/* ---------------- 启动与总刷新 ---------------- */

const P = () => window.pideck;

async function pingHealth() {
	try {
		const h = await getHealth();
		S.online = "ok";
		return h;
	} catch (err) {
		if (friendlyError(err) === null) S.online = "offline";
		else S.online = "error";
		return null;
	}
}

function renderDot() {
	const dot = $("svc-dot");
	dot.dataset.state = S.online === "ok" ? "ok" : S.online === "offline" ? "fail" : S.online === "error" ? "warn" : "unknown";
	$("svc-text").textContent = S.online === "ok" ? t("svcOnline") : S.online === "offline" ? t("svcOffline") : S.online === "error" ? t("loadFail").trim() : t("svcChecking");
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
		renderAll();
	} catch (err) {
		const m = String(err?.message || "");
		if (m === "__offline__") {
			S.online = "offline";
			renderOfflineCard();
		} else {
			S.online = "error";
			const friendly = friendlyError(err);
			if (friendly === null) {
				renderOfflineCard();
			} else {
				showStatus(friendly || m || err, "error");
				if (err instanceof ApiError && /token|令牌/i.test(m)) S.view = "settings"; // 首次 403：直接打开设置页，方便粘贴令牌
			}
		}
		renderAll(); // 失败也要把外壳（标题/按钮/页签/设置入口）渲染出来，避免死锁
	} finally {
		S.busy = false;
	}
}

function renderOfflineCard() {
	const card = $("offline-card");
	card.replaceChildren();
	card.hidden = false;
	card.append(el("div", "offline-title", t("offlineTitle")));
	card.append(el("p", "offline-note", t("offlineSteps")));
	card.append(el("code", "offline-cmd", t("offlineCmd")));
	card.append(el("p", "offline-note", t("offlineToken")));
	const retry = el("button", "btn btn-primary", t("refresh"));
	retry.type = "button";
	retry.addEventListener("click", () => void refresh({ force: true }));
	card.append(retry);
}

/* ---------------- 头部与总览 ---------------- */

function renderHead() {
	$("app-title").textContent = t("title");
	$("btn-refresh").textContent = t("refresh");
	$("btn-settings").textContent = "⚙ " + t("settings");
	const snap = S.snap;
	$("host-path").textContent = snap ? t("hostConfig") + "： " + snap.api.hostConfigPath : "";
	const sel = $("host-select");
	sel.replaceChildren();
	if (snap && Array.isArray(snap.api.candidates)) {
		for (const c of snap.api.candidates) {
			const opt = document.createElement("option");
			opt.value = c.path;
			opt.textContent = `${c.label}（${c.serverCount ?? "?"} 个服务） ${shortPath(c.path)}`;
			opt.selected = c.path === snap.api.hostConfigPath;
			sel.append(opt);
		}
		sel.hidden = false;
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

function shortPath(p) {
	const s = String(p || "");
	return s.length > 46 ? "…" + s.slice(-44) : s;
}

function renderTabs() {
	for (const btn of $("tabs").children) {
		const view = btn.dataset.view;
		btn.textContent = view === "inventory" ? t("tabInventory") : view === "add" ? t("tabAdd") : t("tabAdapters");
		btn.classList.toggle("active", S.view === view);
	}
	$("view-inventory").hidden = S.view !== "inventory";
	$("view-add").hidden = S.view !== "add";
	$("view-adapters").hidden = S.view !== "adapters";
	$("view-settings").hidden = S.view !== "settings";
}

function renderAll() {
	renderDot();
	renderHead();
	renderTabs();
	if (S.view === "inventory") renderInventory();
	if (S.view === "add") renderAddView();
	if (S.view === "adapters") renderAdapters();
	if (S.view === "settings") renderSettings();
}

/* ---------------- 连接一览 ---------------- */

function renderInventory() {
	const wrap = $("view-inventory");
	wrap.replaceChildren();
	const servers = S.snap?.servers || [];
	if (!servers.length) {
		wrap.append(el("p", "hint", "— " + t("adapterUnmanaged") + " —"));
		return;
	}
	for (const s of servers) wrap.append(renderServerCard(s));
}

function renderServerCard(s) {
	const card = el("div", "card server" + (s.enabled ? "" : " is-disabled"));
	const head = el("div", "server-head");
	head.append(el("span", "badge " + (s.source === "host" ? "b-host" : "b-plugin"), s.source === "host" ? t("srcHost") : t("srcPlugin") + (s.managedBy ? ": " + s.managedBy : "")));
	head.append(el("span", "badge b-kind", s.kind));
	head.append(el("span", "server-name", s.displayName && s.displayName !== s.name ? s.displayName + "（" + s.name + "）" : s.name));
	if (!s.enabled) head.append(el("span", "badge b-off", t("disabledTag")));
	if (s.description) head.append(el("span", "server-desc", s.description));
	card.append(head);

	const detail = el("div", "server-detail mono");
	if (s.command) detail.append(el("div", "sv-line", [s.command, ...(s.args || [])].join(" ")));
	if (s.url) detail.append(el("div", "sv-line", s.url));
	if ((s.envKeys || []).length) detail.append(el("div", "sv-line dim", t("envKeys") + ": " + s.envKeys.join(", ")));
	if ((s.headerKeys || []).length) detail.append(el("div", "sv-line dim", "headers: " + s.headerKeys.join(", ")));
	card.append(detail);

	const ops = el("div", "server-ops");
	const mk = (label, cls, fn) => {
		const b = el("button", "btn btn-xs " + (cls || ""), label);
		b.type = "button";
		b.addEventListener("click", () => void fn());
		ops.append(b);
		return b;
	};
	mk(t("test"), "btn-outline", async () => {
		const box = ensureProbeBox(card);
		box.replaceChildren(el("p", "hint", t("probing")));
		try {
			const r = await callAction("mcp/probe", { name: s.name, timeoutMs: 20000 }, 28000);
			S.probeResults.set(s.name, r);
			renderProbeResult(box, r);
		} catch (err) {
			box.replaceChildren(el("p", "err-text", friendlyError(err) || err?.message || String(err)));
		}
	});
	mk(s.enabled ? t("disable") : t("enable"), "btn-outline", async () => {
		try {
			await callAction(s.enabled ? "mcp/disable" : "mcp/enable", { name: s.name });
			showStatus(t("statusOk"), "ok");
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(friendlyError(err) || err?.message || err, "error");
		}
	});
	mk(t("scaffold"), "btn-ghost", async () => {
		try {
			const r = await callAction("adapter/scaffold", { serverName: s.name });
			showStatus(t("statusOk") + " → " + (r.title || r.scaffolded));
			S.view = "adapters";
			await refresh({ skipHealth: true });
		} catch (err) {
			const m = friendlyError(err) || err?.message || String(err);
			if (/已存在/.test(m)) {
				S.view = "adapters";
				await refresh({ skipHealth: true });
			} else showStatus(m, "error");
		}
	});
	mk(t("edit"), "btn-ghost", () => {
		S.editing = { mode: "edit", name: s.name };
		S.view = "add";
		renderAll();
	});
	let armed = false;
	const delBtn = mk(t("remove"), "btn-danger", async () => {
		if (!armed) {
			armed = true;
			delBtn.textContent = "⚠ " + t("remove");
			delBtn.title = t("removeConfirm");
			window.setTimeout(() => {
				armed = false;
				delBtn.textContent = t("remove");
				delBtn.title = "";
			}, 4000);
			return;
		}
		try {
			await callAction("mcp/remove", { name: s.name });
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(friendlyError(err) || err?.message || String(err), "error");
		}
	});
	card.append(ops);
	return card;
}

function ensureProbeBox(card) {
	let box = card.querySelector(".probe-box");
	if (!box) {
		box = el("div", "probe-box");
		card.append(box);
	}
	box.hidden = false;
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
			const pre = box.querySelector(".tool-detail");
			if (pre) pre.remove();
			const detail = el("pre", "tool-detail mono");
			const body = { name: tool.name, description: tool.description, inputSchema: tool.schema };
			detail.textContent = JSON.stringify(body, null, 2);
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
	row.append(el("label", "field-label", label));
	row.append(node);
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
	transport.value = editing?.kind || "stdio";

	const command = el("input", "input");
	command.type = "text";
	command.placeholder = "node / python / npx.cmd / C:\\…\\server.exe";
	const args = el("textarea", "input textarea");
	args.placeholder = t("argsHint");
	const env = el("textarea", "input textarea");
	env.placeholder = t("envHint");
	const url = el("input", "input");
	url.type = "text";
	url.placeholder = "http(s)://…";
	const headers = el("textarea", "input textarea");
	headers.placeholder = t("headersHint");
	const timeout = el("input", "input");
	timeout.type = "number";
	timeout.placeholder = "12000";
	const desc = el("input", "input");
	desc.type = "text";

	card.append(
		fieldRow(t("name"), name),
		fieldRow(t("transport"), transport),
		fieldRow(t("command"), command),
		fieldRow(t("args"), args, t("argsHint")),
		fieldRow("env", env, t("envHint")),
		fieldRow(t("url"), url),
		fieldRow("headers", headers, t("headersHint")),
		fieldRow(t("timeout"), timeout),
		fieldRow(t("description"), desc),
	);

	const stdioFields = [command, args, env].map((n) => n.closest(".field"));
	const httpFields = [url, headers].map((n) => n.closest(".field"));
	const syncKind = () => {
		const isStdio = transport.value === "stdio";
		stdioFields.forEach((f) => (f.hidden = !isStdio));
		httpFields.forEach((f) => (f.hidden = isStdio));
	};
	transport.addEventListener("change", syncKind);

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
	const mkBtn = (label, cls, fn) => {
		const b = el("button", "btn " + cls, label);
		b.type = "button";
		b.addEventListener("click", () => void fn());
		btnRow.append(b);
		return b;
	};
	mkBtn(t("probeFirst"), "btn-outline", async () => {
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
			resultBox.replaceChildren(el("p", "err-text", friendlyError(err) || err?.message || String(err)));
		}
	});
	mkBtn(t("save"), "btn-primary", async () => {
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
			showStatus(friendlyError(err) || err?.message || String(err), "error");
		}
	});
	const overwrite = el("input", "checkbox");
	overwrite.type = "checkbox";
	const ovRow = el("label", "checkline");
	ovRow.append(overwrite, el("span", "field-label", t("overwrite")));
	card.append(btnRow, ovRow, resultBox);
	wrap.append(card);

	if (editing) {
		command.value = editing.command || "";
		args.value = (editing.args || []).join("\n");
		url.value = editing.url || "";
		desc.value = editing.description || "";
		transport.value = editing.url ? (editing.kind === "sse" ? "sse" : "http") : "stdio";
		if ((editing.envKeys || []).length) env.placeholder = "现有 env：" + editing.envKeys.join(", ") + "（留空保持不变）";
		if ((editing.headerKeys || []).length) headers.placeholder = "现有 headers：" + editing.headerKeys.join(", ");
	}
	syncKind();

	if (!editing) {
		const imp = el("div", "card form-card");
		imp.append(el("h2", "card-title", t("importTitle")));
		imp.append(el("p", "hint", t("importHint")));
		const ta = el("textarea", "input textarea tall");
		imp.append(ta);
		const btn = el("button", "btn btn-primary", t("importBtn"));
		btn.type = "button";
		btn.addEventListener("click", async () => {
			try {
				const r = await callAction("mcp/import-json", { json: ta.value, overwrite: true });
				showStatus(t("imported", { added: (r.added || []).join(",") || "0", skipped: (r.skipped || []).join(",") || "0" }), "ok");
				await refresh({ skipHealth: true });
			} catch (err) {
				showStatus(friendlyError(err) || err?.message || String(err), "error");
			}
		});
		imp.append(btn);
		wrap.append(imp);
	}
}

/* ---------------- 连接方案（schema 驱动） ---------------- */

function renderAdapters() {
	const wrap = $("view-adapters");
	wrap.replaceChildren();
	const ad = S.snap?.adapters;
	if (!ad) return;

	if ((ad.unmanaged || []).length) {
		const card = el("div", "card");
		card.append(el("h2", "card-title", t("adapterUnmanaged")));
		for (const s of ad.unmanaged) {
			const row = el("div", "list-row");
			row.append(el("span", "mono", s.name), el("span", "badge b-kind", s.kind));
			const b = el("button", "btn btn-xs btn-outline", t("scaffold"));
			b.type = "button";
			b.addEventListener("click", async () => {
				try {
					await callAction("adapter/scaffold", { serverName: s.name });
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(friendlyError(err) || err?.message || String(err), "error");
				}
			});
			row.append(b);
			const d = el("button", "btn btn-xs btn-ghost", t("adapterDismiss"));
			d.type = "button";
			d.addEventListener("click", async () => {
				try {
					await callAction("adapter/dismiss", { serverName: s.name });
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(friendlyError(err) || err?.message || String(err), "error");
				}
			});
			row.append(d);
			card.append(row);
		}
		wrap.append(card);
	}

	if ((ad.dismissed || []).length) {
		const card = el("div", "card small");
		card.append(el("h3", "card-title", t("adapterDismissedNote")));
		for (const n of ad.dismissed) {
			const row = el("div", "list-row");
			row.append(el("span", "mono", n));
			const b = el("button", "btn btn-xs btn-ghost", t("adapterRestore"));
			b.type = "button";
			b.addEventListener("click", async () => {
				try {
					await callAction("adapter/restore", { serverName: n });
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(friendlyError(err) || err?.message || String(err), "error");
				}
			});
			row.append(b);
			card.append(row);
		}
		wrap.append(card);
	}

	for (const adapter of ad.adapters || []) {
		wrap.append(renderAdapterCard(adapter));
	}

	if ((ad.orphanAdapters || []).length) {
		const card = el("div", "card small warn-card");
		card.append(el("h3", "card-title", t("adapterOrphan")));
		for (const o of ad.orphanAdapters) {
			const row = el("div", "list-row");
			row.append(el("span", "mono", o.mcpServer || o.name));
			const b = el("button", "btn btn-xs btn-danger", t("adapterDelete"));
			b.type = "button";
			b.addEventListener("click", async () => {
				try {
					await callAction("adapter/delete", { name: o.name });
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(friendlyError(err) || err?.message || String(err), "error");
				}
			});
			row.append(b);
			card.append(row);
		}
		wrap.append(card);
	}
}

function renderAdapterCard(adapter) {
	const card = el("div", "card adapter");
	const head = el("div", "list-row");
	head.append(el("span", "adapter-title", adapter.title || adapter.name));
	head.append(el("span", "badge " + (adapter.hotReload ? "b-hot" : "b-cold"), adapter.hotReload ? t("adapterHot") : t("adapterCold")));
	if (adapter.status === "draft") head.append(el("span", "badge b-draft", "draft"));
	card.append(head);
	if (adapter.description) card.append(el("p", "hint", adapter.description));
	if (adapter.storeFile) card.append(el("p", "hint mono dim", t("adapterStoreFile") + ": " + shortPath(adapter.storeFile)));

	const listFields = adapter.listFields || [];
	if ((adapter.entries || []).length) {
		const table = el("div", "entry-table");
		const headRow = el("div", "entry-row head");
		for (const f of listFields) headRow.append(el("span", "cell", f));
		headRow.append(el("span", "cell", ""));
		table.append(headRow);
		for (const entry of adapter.entries) {
			const row = el("div", "entry-row");
			for (const f of listFields) row.append(el("span", "cell mono", String(entry[f] ?? "")));
			const cell = el("span", "cell ops");
			const small = (label, cls, fn) => {
				const b = el("button", "btn btn-xs " + cls, label);
				b.type = "button";
				b.addEventListener("click", () => void fn());
				cell.append(b);
			};
			if (adapter.activeField) small(entry[adapter.unique || "name"] === adapter.active ? t("adapterActive") : t("adapterActivate"), entry[adapter.unique || "name"] === adapter.active ? "btn-ghost" : "btn-outline", async () => {
				try {
					await callAction("adapter/entry-activate", { adapter: adapter.name, name: entry[adapter.unique || "name"] });
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(friendlyError(err) || err?.message || String(err), "error");
				}
			});
			small(t("remove"), "btn-danger", async () => {
				try {
					await callAction("adapter/entry-remove", { adapter: adapter.name, name: entry[adapter.unique || "name"] });
					await refresh({ skipHealth: true });
				} catch (err) {
					showStatus(friendlyError(err) || err?.message || String(err), "error");
				}
			});
			row.append(cell);
			table.append(row);
		}
		card.append(table);
	} else {
		card.append(el("p", "hint", t("adapterNoEntries")));
	}

	const formHead = el("button", "btn btn-xs btn-outline", t("adapterAddEntry"));
	formHead.type = "button";
	const form = el("div", "entry-form");
	form.hidden = true;
	formHead.addEventListener("click", () => (form.hidden = !form.hidden));
	card.append(formHead, form);

	const inputs = {};
	for (const f of adapter.fields || []) {
		const input = el(f.type === "boolean" ? "input" : "input", "input");
		input.type = f.type === "boolean" ? "checkbox" : f.type === "number" ? "number" : "text";
		if (f.type === "password") input.type = "password";
		inputs[f.key] = input;
		const line = el("div", "field");
		line.append(el("label", "field-label", f.label || f.key), input);
		if (f.hint) line.append(el("span", "field-hint", f.hint));
		form.append(line);
	}
	const collectEntry = () => {
		const out = {};
		for (const f of adapter.fields || []) {
			const input = inputs[f.key];
			if (!input) continue;
			if (f.type === "boolean") out[f.key] = input.checked;
			else if (f.type === "number") {
				if (input.value !== "") out[f.key] = Number(input.value);
			} else if (input.value !== "") out[f.key] = input.value.trim();
		}
		return out;
	};
	const btns = el("div", "btn-row");
	const save = el("button", "btn btn-sm btn-primary", t("adapterSave"));
	save.type = "button";
	save.addEventListener("click", async () => {
		try {
			const r = await callAction("adapter/entry-upsert", { adapter: adapter.name, entry: collectEntry() });
			showStatus(t("saved") + " " + (r.saved || ""));
			for (const input of Object.values(inputs)) if (input.type !== "checkbox") input.value = "";
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(friendlyError(err) || err?.message || String(err), "error");
		}
	});
	btns.append(save);
	if (adapter.testable) {
		const testBox = el("div", "probe-box");
		const test = el("button", "btn btn-sm btn-outline", t("adapterTest"));
		test.type = "button";
		test.addEventListener("click", async () => {
			testBox.replaceChildren(el("p", "hint", "…"));
			try {
				const r = await callAction("adapter/entry-test", { adapter: adapter.name, entry: collectEntry() }, 28000);
				const pre = el("pre", "tool-detail mono");
				pre.textContent = JSON.stringify(r, null, 2);
				testBox.replaceChildren(pre);
			} catch (err) {
				testBox.replaceChildren(el("p", "err-text", friendlyError(err) || err?.message || String(err)));
			}
		});
		btns.append(test);
		testBox && btns.append(testBox);
	}
	form.append(btns);
	return card;
}

/* ---------------- 设置 ---------------- */

function renderSettings() {
	const wrap = $("view-settings");
	wrap.replaceChildren();

	const themeCard = el("div", "card");
	themeCard.append(el("h2", "card-title", t("settingThemeTitle")));
	const themeSel = el("select", "input select");
	for (const [v, label] of [["auto", t("themeAuto")], ["light", t("themeLight")], ["dark", t("themeDark")]]) {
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

	const card = el("div", "card");
	card.append(el("h2", "card-title", t("settingTokenTitle")));
	card.append(el("p", "hint", t("settingTokenHint")));
	const input = el("input", "input mono");
	input.type = "text";
	input.value = S.token || "";
	const save = el("button", "btn btn-sm btn-primary", t("settingTokenSave"));
	save.type = "button";
	save.addEventListener("click", async () => {
		S.token = input.value.trim();
		try {
			if (S.token) await P().storage.set(TOKEN_KEY, { token: S.token });
			else await P().storage.remove(TOKEN_KEY);
		} catch {
			/* storage 失败也不阻塞 */
		}
		showStatus(S.token ? t("settingTokenSaved") : t("settingTokenCleared"), "ok");
		await refresh({ force: true });
	});
	card.append(fieldRow("token", input), save);
	wrap.append(card);

	const serverCard = el("div", "card");
	serverCard.append(el("h2", "card-title", t("settingServerTitle")));
	serverCard.append(el("p", "hint", t("settingServerHint")));
	serverCard.append(el("code", "offline-cmd", t("offlineCmd")));
	if (S.snap) {
		serverCard.append(el("p", "hint mono", "API v" + (S.snap.panel?.version || "?") + " · pid " + (S.snap.panel?.pid || "?") + " · " + shortPath(S.snap.dataHome)));
	}
	wrap.append(serverCard);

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

	for (const btn of $("tabs").children) {
		btn.addEventListener("click", () => {
			S.view = btn.dataset.view;
			S.editing = null;
			renderAll();
		});
	}
	$("btn-refresh").addEventListener("click", () => void refresh({ force: true }));
	$("btn-settings").addEventListener("click", () => {
		S.view = "settings";
		renderAll();
	});
	$("btn-reloaded").addEventListener("click", async () => {
		try {
			await callAction("reload/mark", {});
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(friendlyError(err) || err?.message || String(err), "error");
		}
	});
	$("host-select").addEventListener("change", async (e) => {
		try {
			await callAction("host/use", { path: e.target.value, force: true });
			showStatus(t("hostSwitched"), "ok");
			await refresh({ skipHealth: true });
		} catch (err) {
			showStatus(friendlyError(err) || err?.message || String(err), "error");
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
				}
			}
		});
	}

	renderAll(); // 先把外壳文案渲染到位，再去连后端（连不上也能进设置页）
	await refresh({ force: true });
}

boot().catch((err) => showStatus(String(err?.message || err), "error"));
