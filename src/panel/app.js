const TOKEN = new URLSearchParams(location.search).get("token");
const NL = String.fromCharCode(10);
const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
const lines = (v) => (v || "").split(NL).map((s) => s.trim()).filter(Boolean);
const lab = (f) => String((f && f.label) || "").replace(" 必填", "").replace(" *", "");
const cssId = (s) => { let o = ""; for (const ch of String(s)) o += (ch.codePointAt(0) < 128 && /[A-Za-z0-9_]/.test(ch)) ? ch : "_" + ch.codePointAt(0).toString(36) + "_"; return o; };

let DATA = null;
const TESTS = {};
let VIEW = "console";
let ownHash = false;
let DETAIL = "";
let FLASH = "";

function toast(msg, isErr) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast show" + (isErr ? " err" : "");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.className = "toast" + (isErr ? " err" : ""); }, 4200);
}
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); toast("已复制"); }
  catch { window.prompt("复制这段内容：", txt); }
}
async function api(action, body) {
  const r = await fetch("/api/action/" + action, { method: "POST", headers: { "Content-Type": "application/json", "x-panel-token": TOKEN }, body: JSON.stringify(body || {}) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || "操作失败");
  return j.result;
}
function openDlg(el, focusSel) {
  const d = typeof el === "string" ? $(el) : el;
  if (!d) return null;
  if (!d.open) d.showModal();
  const f = d.querySelector(focusSel || ".dlg-b input:not([type=checkbox]),.dlg-b select,.dlg-b textarea");
  if (f) f.focus();
  return d;
}
function closeDlg(el) { const d = typeof el === "string" ? $(el) : el; if (d && d.open) d.close(); }
function ask(title, body, okLabel) {
  return new Promise((resolve) => {
    const d = $("ask");
    $("askT").textContent = title;
    $("askBody").textContent = body;
    $("askOk").textContent = okLabel || "确认删除";
    const done = () => { $("askOk").removeEventListener("click", onOk); d.removeEventListener("close", onClr); };
    const onOk = () => { done(); d.close(); resolve(true); };
    const onClr = () => { done(); resolve(false); };
    $("askOk").addEventListener("click", onOk);
    d.addEventListener("close", onClr);
    d.showModal();
  });
}
async function load(stamp) {
  const r = await fetch("/api/snapshot?token=" + encodeURIComponent(TOKEN));
  DATA = await r.json();
  render();
  if (stamp) afterStamp = stamp;
}
let afterStamp = "";
function render() {
  const s = DATA;
  $("where").textContent = s.dataHome + "  ·  " + s.hostConfigPath;
  $("stamp").textContent = "快照 " + new Date(s.generatedAt).toLocaleTimeString();
  renderStrip(); renderCounts();
  if (VIEW === "console") renderConsole();
  if (VIEW === "detail") renderDetail();
  if (VIEW === "inventory") renderInventory();
  document.querySelectorAll(".rail .nav").forEach((b) => b.classList.toggle("on", b.dataset.v === VIEW));
  document.body.classList.add("settle");
  setTimeout(() => document.body.classList.remove("settle"), 700);
  if (afterStamp) {
    const want = afterStamp;
    afterStamp = "";
    requestAnimationFrame(() => {
      const el = [...document.querySelectorAll(".view:not([hidden]) [data-stamp]")].find((x) => x.dataset.stamp === want);
      if (el) {
        el.classList.add("flash");
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        setTimeout(() => el.classList.remove("flash"), 1600);
      }
    });
  }
}
function led(state, title) { return '<span class="led ' + state + '" title="' + esc(title || "") + '"></span>'; }
const A = () => (DATA.adapters && DATA.adapters.adapters) || [];
const adapterByName = (n) => A().find((a) => a.name === n);

/* ---------- 视图切换 ---------- */
function go(view, key, stamp) {
  VIEW = view;
  if (key && view === "detail") DETAIL = key;
  if (stamp) afterStamp = stamp;
  ownHash = true;
  location.hash = view === "detail" ? "/detail/" + (DETAIL || "") : "/" + view;
  ["console", "detail", "inventory"].forEach((v) => { $("view-" + v).hidden = v !== view; });
  render();
  window.scrollTo(0, 0);
}
function readHash() {
  const h = (location.hash || "").replace(/^#\/?/, "");
  const [v, key] = h.split("/");
  if (v === "detail") { VIEW = "detail"; DETAIL = key || DETAIL || firstDetailKey(); }
  else if (v === "inventory") VIEW = "inventory";
  else VIEW = "console";
  ["console", "detail", "inventory"].forEach((x) => { $("view-" + x).hidden = x !== VIEW; });
}

/* ---------- 台头与计数 ---------- */
function renderStrip() {
  const due = DATA.reload.needsReload;
  $("reloadStrip").innerHTML = due
    ? '<div class="strip due">' + led("warn", "有改动未生效") + '<span class="t">执行 <span class="kbd">/mcp reload</span> 后生效</span>'
      + '<button data-act="copy" data-t="/mcp reload">复制</button><button data-act="marked">我已重载</button></div>'
    : '<div class="strip">' + led("ok", "配置已生效") + '<span class="t">配置已生效</span><button class="txt" data-act="reload">重新读取</button></div>';
}
const detailKeys = () => ["chrome", "tasks"].concat(A().map((a) => a.name));
const firstDetailKey = () => detailKeys()[0];
function detailTitle(k) {
  if (k === "chrome") return "浏览器方案";
  if (k === "tasks") return "抓取任务";
  const a = adapterByName(k);
  return a ? (a.title || a.name) : k;
}
function renderCounts() {
  const drafts = A().filter((a) => a.status === "draft").length;
  const rows = DATA.servers.length + Object.keys(DATA.chrome.profiles).length + DATA.tasks.length + A().reduce((n, a) => n + a.count, 0);
  $("c-console").textContent = rows;
  $("c-detail").textContent = detailKeys().length + (drafts ? " " + drafts + " 草稿" : "");
  $("c-inventory").textContent = DATA.servers.length;
}

/* ---------- 控制台 ---------- */
function chan(key, stamp, dot, dotTitle, name, extra, meta, action) {
  return '<button class="chan" data-act="jump" data-k="' + esc(key) + '" data-stamp="' + esc(stamp) + '">' + led(dot, dotTitle)
    + '<span class="nm">' + esc(name) + (extra || "") + "</span>"
    + '<span class="mt">' + esc(meta || "") + '</span><span class="ed">' + esc(action || "编辑") + "</span></button>";
}
function group(title, n, rows, jumpKey) {
  return '<div class="grp"><h3>' + esc(title) + '<span class="n">' + n + "</span>"
    + (jumpKey ? '<span class="go"><button class="txt" data-act="jump" data-k="' + esc(jumpKey) + '">管理这一域</button></span>' : "")
    + "</h3>" + (rows || '<p class="empty">还没有条目。</p>') + "</div>";
}
function renderConsole() {
  const out = [];
  const covered = {};
  for (const m of DATA.adapters.managed || []) covered[m.server] = true;

  const due = DATA.reload.needsReload;
  out.push(group("需要处理", DATA.adapters.unmanaged.length + (due ? 1 : 0) + A().filter((a) => a.status === "draft").length,
    (due ? chan("inventory", "srv", "warn", "配置已改未生效", "有改动还没生效", "", "去执行 /mcp reload", "去处理") : "")
    + DATA.adapters.unmanaged.map((s) => chan("inventory", "srv-" + s.name, "act", "待接线", s.name, "", "未接管，可生成连接方案", "生成方案")).join("")
    + A().filter((a) => a.status === "draft").map((a) => chan(a.name, "ad-" + a.name, "warn", "草稿", a.title + " 还是草稿", "", "字段是推断的，需补全接线", "去补全")).join(""), ""));

  out.push(group("浏览器方案", Object.keys(DATA.chrome.profiles).length,
    Object.values(DATA.chrome.profiles).map((p) => {
      const on = p.name === DATA.chrome.active;
      const detail = p.mode === "launch" ? (p.executablePath || p.channel || "未填路径") : p.mode === "browserUrl" ? (p.browserUrl || "端口 " + p.debugPort) : (p.wsEndpoint || "未填端点");
      return chan("chrome", "ch-" + p.name, on ? "ok" : "idle", on ? "当前方案" : "备用", p.name, on ? '<span class="cur">当前</span>' : "", detail);
    }).join(""), "chrome"));

  out.push(group("抓取任务", DATA.tasks.length,
    DATA.tasks.map((t) => {
      const bad = t.connection && t.connection !== DATA.chrome.active;
      return chan("tasks", "tk-" + t.name, bad ? "warn" : "ok", bad ? "指向 " + t.connection : "跟随当前方案", t.name, "",
        (t.limits || []).length ? t.limits.length + " 条边界" : "无边界");
    }).join(""), "tasks"));

  for (const a of A()) {
    out.push(group(a.title, a.count, a.entries.map((e) => {
      const nm = e[a.unique || "name"];
      const t = TESTS[a.name + "|" + nm];
      const dot = t ? (t.pending ? "act" : t.ok ? "ok" : "err") : a.status === "draft" ? "warn" : "idle";
      const shown = (a.listFields || []).filter((k) => k !== (a.unique || "name") && k !== "description").map((k) => e[k]).filter((v) => v !== "" && v != null).join(" · ");
      return chan(a.name, "ad-" + a.name + "-" + nm, dot, t ? t.txt : a.status === "draft" ? "草稿" : "未测", nm,
        a.active === nm ? '<span class="cur">当前</span>' : "", shown || (a.status === "draft" ? "草稿登记表" : "未测"));
    }).join(""), a.name));
  }
  $("console").innerHTML = out.join("");
}

/* ---------- 连接明细 ---------- */
function renderDetail() {
  if (!DETAIL || !detailKeys().includes(DETAIL)) DETAIL = firstDetailKey();
  $("crumb").textContent = detailTitle(DETAIL);
  $("tabs").innerHTML = detailKeys().map((k) => {
    const a = adapterByName(k);
    const n = k === "chrome" ? Object.keys(DATA.chrome.profiles).length : k === "tasks" ? DATA.tasks.length : a.count;
    return '<button data-act="tab" data-k="' + esc(k) + '" class="' + (k === DETAIL ? "on" : "") + (a && a.status === "draft" ? " draft" : "") + '">'
      + esc(detailTitle(k)) + "<i>" + n + "</i></button>";
  }).join("");
  $("detail").innerHTML = DETAIL === "chrome" ? chromeHtml() : DETAIL === "tasks" ? tasksHtml() : adapterHtml(adapterByName(DETAIL));
  if (DETAIL === "chrome") modeChange();
}

/* 登记表（适配器驱动） */
function fieldHtml(a, f) {
  const id = "f_" + cssId(a.name) + "_" + f.key;
  const req = f.required ? ' <span class="req">必填</span>' : "";
  const hint = f.hint ? '<p class="hint">' + esc(f.hint) + "</p>" : "";
  if (f.type === "boolean") return '<label class="chk"><input type="checkbox" id="' + id + '"><span>' + esc(lab(f)) + "</span></label>";
  if (f.type === "textarea") return '<div style="grid-column:1/-1"><label for="' + id + '">' + esc(lab(f)) + req + '</label><textarea id="' + id + '"></textarea>' + hint + "</div>";
  if (f.type === "select") return '<div><label for="' + id + '">' + esc(lab(f)) + req + '</label><select id="' + id + '">' + (f.options || []).map((o) => '<option value="' + esc(o) + '">' + (o || "（不填）") + "</option>").join("") + "</select>" + hint + "</div>";
  const t = f.type === "password" ? "password" : f.type === "number" ? "number" : "text";
  return '<div><label for="' + id + '">' + esc(lab(f)) + req + '</label><input type="' + t + '" id="' + id + '" placeholder="' + esc(f.placeholder || "") + '"' + (f.type === "password" ? ' autocomplete="new-password"' : "") + ">" + hint + "</div>";
}
function testCell(a, name) {
  const t = TESTS[a + "|" + name];
  if (!t) return '<span class="d2">未测</span>';
  if (t.pending) return '<span class="led act testing"></span> <span class="d2">正在连…</span>';
  const pct = Math.max(6, Math.min(100, Math.round((t.ms || 0) / 12)));
  return '<span class="d1" title="' + esc(t.full || t.txt) + '">' + led(t.ok ? "ok" : "err", t.full || t.txt) + " " + esc(t.txt) + "</span>"
    + (t.ok ? '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="lat">' + t.ms + "ms</div>" : "");
}
function adapterHtml(a) {
  if (!a) return '<p class="empty">这个登记表不存在了。</p>';
  const rows = a.entries.map((e) => {
    const nm = e[a.unique || "name"];
    const shown = (a.listFields || []).filter((k) => k !== (a.unique || "name") && k !== "description");
    const bits = shown.map((k) => e[k]).filter((v) => v !== "" && v != null).join(" · ");
    const pw = a.fields.some((f) => f.type === "password" && e[f.key]) ? (bits ? " · 密码已存" : "密码已存") : "";
    const tk = TESTS[a.name + "|" + nm];
    const dot = tk ? (tk.pending ? "act" : tk.ok ? "ok" : "err") : a.status === "draft" ? "warn" : "idle";
    return '<tr data-stamp="ad-' + esc(a.name + "-" + nm) + '" data-k="' + cssId(a.name + "|" + nm) + '"><td class="nm">' + led(dot, tk ? tk.txt : a.status === "draft" ? "草稿，待接线" : "未测") + " " + esc(nm)
      + (a.active === nm ? '<span class="cur">当前</span>' : "")
      + '<div class="d2">' + esc(bits) + (bits && pw ? " · " : "") + esc(pw) + "</div>"
      + (e.description ? '<div class="d2">' + esc(e.description) + "</div>" : "") + "</td>"
      + "<td>" + testCell(a.name, nm) + "</td>"
      + '<td><div class="ops">' + (a.testable ? '<button data-act="adTest" data-a="' + esc(a.name) + '" data-n="' + esc(nm) + '">测试连接</button>' : "")
      + (a.activeField && a.active !== nm ? '<button data-act="adAct" data-a="' + esc(a.name) + '" data-n="' + esc(nm) + '">切为当前</button>' : "")
      + '<button class="txt" data-act="adEdit" data-a="' + esc(a.name) + '" data-n="' + esc(nm) + '">编辑</button>'
      + '<button class="del" data-act="adDel" data-a="' + esc(a.name) + '" data-n="' + esc(nm) + '">删除</button></div></td></tr>';
  }).join("");
  return '<div class="sh"><h4>' + esc(a.title || a.name) + '</h4><span class="n">' + a.count + " 条</span>"
    + (a.hotReload === false ? '<span class="n">改完需重载</span>' : '<span class="n">改完即时生效</span>')
    + '<span class="sp"><button class="pri" data-act="openAd" data-a="' + esc(a.name) + '">新增条目</button></span></div>'
    + '<p class="sub">' + esc(a.description || "") + " · 登记表 <code>" + esc(a.storeFile || "") + "</code></p>"
    + (a.status === "draft" ? '<div class="note-band">' + led("warn", "草稿") + "<span>字段是按 " + esc(a.mcpServer || a.name) + " 的启动参数推断的，还没接到这个 MCP 上。</span>"
      + '<button data-act="copy" data-t="补全 ' + esc(a.name) + ' 这个 MCP 的连接方案适配器">复制补全说明</button></div>' : "")
    + (a.warnings && a.warnings.length ? '<p class="sub">' + esc(a.warnings.join("；")) + "</p>" : "")
    + '<dialog class="ed" id="ad_' + cssId(a.name) + '" aria-labelledby="adT_' + cssId(a.name) + '"><div class="dlg-h"><h3 id="adT_' + cssId(a.name) + '">填写条目</h3><button class="txt x" data-act="dlgClose" aria-label="关闭">关闭 ✕</button></div>'
      + '<div class="dlg-b"><div class="grid">' + a.fields.map((f) => fieldHtml(a, f)).join("") + "</div></div>"
      + '<div class="dlg-f"><button class="pri" data-act="adSave" data-a="' + esc(a.name) + '">保存</button>'
      + (a.testable ? '<button data-act="adTest" data-a="' + esc(a.name) + '" data-n="">只测试不保存</button>' : "") + '<span class="note" id="adnote_' + cssId(a.name) + '"></span><span class="sp2"><button data-act="dlgClose">取消</button></span></div></dialog>'
    + '<table><thead><tr><th>' + esc(lab(a.fields[0]) || "名称") + "</th><th>连通结果</th><th></th></tr></thead><tbody>"
    + (rows || '<tr><td colspan="3" class="empty">还没有条目。点「新增条目」，或在会话说「新增' + esc(a.title || "") + "连接 …」。</td></tr>") + "</tbody></table>";
}
function openAd(n) {
  const d = $("ad_" + cssId(n)); if (!d) return;
  openDlg(d);
  const a = adapterByName(n); const el = $("f_" + cssId(n) + "_" + (a.unique || "name")); if (el) el.focus();
}
function adValues(n) {
  const a = adapterByName(n); const out = {};
  for (const f of a.fields) { const el = $("f_" + cssId(n) + "_" + f.key); if (!el) continue; out[f.key] = f.type === "boolean" ? el.checked : el.value.trim(); }
  return out;
}
async function adSave(n) {
  const a = adapterByName(n); const entry = adValues(n);
  if (!entry[a.unique || "name"]) return toast("先填连接名", true);
  try { const r = await api("adapter/entry-upsert", { adapter: n, entry }); closeDlg("ad_" + cssId(n)); await load(); toast("已保存 " + r.saved + (a.hotReload === false ? "；改完需重载一次" : "")); }
  catch (e) { toast(e.message, true); }
}
async function adTest(n, rowName) {
  const a = adapterByName(n);
  let entry;
  if (rowName) {
    entry = Object.assign({}, a.entries.find((x) => x[a.unique || "name"] === rowName) || {});
    for (const f of a.fields) if (f.type === "password" && entry[f.key] === "******") delete entry[f.key];
  } else { entry = adValues(n); rowName = entry[a.unique || "name"] || "(表单内容)"; }
  TESTS[n + "|" + rowName] = { pending: true };
  paintTest(n, rowName);
  try {
    const r = await api("adapter/entry-test", { adapter: n, entry });
    TESTS[n + "|" + rowName] = { ok: !!r.ok, txt: r.ok ? r.serverType + " " + String(r.serverVersion).split("-")[0] : "连不上：" + r.error + (r.hint ? " · " + r.hint : ""), full: r.ok ? r.serverType + " " + r.serverVersion : "", ms: r.latencyMs };
    if (!r.ok) toast(TESTS[n + "|" + rowName].txt, true);
  } catch (e) { TESTS[n + "|" + rowName] = { ok: false, txt: e.message }; toast(e.message, true); }
  paintTest(n, rowName);
}
function paintTest(n, name) {
  const row = document.querySelector('#detail tr[data-k="' + cssId(n + "|" + name) + '"]');
  if (!row) return;
  row.children[1].innerHTML = testCell(n, name);
  const t = TESTS[n + "|" + name];
  const dot = row.querySelector("td.nm .led");
  if (t && dot) { dot.className = "led " + (t.pending ? "act testing" : t.ok ? "ok" : "err"); dot.title = t.txt; }
}
async function adAct(n, name) { try { await api("adapter/entry-activate", { adapter: n, name }); await load(); toast("当前条目已切到 " + name); } catch (e) { toast(e.message, true); } }
async function adDel(n, name) {
  if (!(await ask("删除条目", "删除「" + n + "」里的条目 " + name + "？", "确认删除"))) return;
  try { await api("adapter/entry-remove", { adapter: n, name }); await load(); toast("已删除 " + name); } catch (e) { toast(e.message, true); }
}
function adEdit(n, name) {
  const a = adapterByName(n); const e = a.entries.find((x) => x[a.unique || "name"] === name); if (!e) return;
  openAd(n);
  for (const f of a.fields) {
    const el = $("f_" + cssId(n) + "_" + f.key); if (!el) continue;
    if (f.type === "boolean") el.checked = !!e[f.key];
    else if (f.type === "password") el.value = "";
    else el.value = e[f.key] == null ? "" : String(e[f.key]);
  }
  const note = $("adnote_" + cssId(n));
  if (note) note.textContent = "正在编辑 " + name + "（密码留空＝不改）";
}

/* 浏览器方案 */
const CHROME_FIELDS = [
  ["c_name", "方案名", "必填", "连现有Chrome"], ["c_mode", "模式", "必填", null, ["launch", "browserUrl", "wsEndpoint"]],
  ["c_exe", "Chrome 路径", null, "C:\\Users\\你\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe", null, "launch"],
  ["c_channel", "或渠道", null, null, ["", "stable", "beta", "canary", "dev"], "launch"],
  ["c_udir", "用户数据目录", null, null, null, null, "launch"], ["c_vp", "视口", null, "1280x720", null, "launch"],
  ["c_proxy", "代理", null, null, null, "launch"], ["c_args", "Chrome 参数（每行一个）", null, "--disable-gpu", null, "launch", "ta"],
  ["c_port", "调试端口", null, "9222", null, "browserUrl"], ["c_dport_dir", "调试用数据目录（必须非默认）", null, null, null, "browserUrl"],
  ["c_ws", "WebSocket 端点", null, null, null, "wsEndpoint"], ["c_desc", "备注", null, null],
];
function chromeFieldsHtml() {
  return '<div class="grid">' + CHROME_FIELDS.map(([id, label, req, ph, opts, mode, ta]) => {
    const hint = id === "c_mode" ? "launch 由 MCP 启动浏览器；browserUrl 连已开的 Chrome；wsEndpoint 直连" : id === "c_dport_dir" ? "Chrome 136 起不允许用默认目录开调试端口" : "";
    const body = opts ? '<select id="' + id + '">' + opts.map((o) => '<option value="' + esc(o) + '">' + (o || "（不填）") + "</option>").join("") + "</select>"
      : ta ? '<textarea id="' + id + '"></textarea>' : '<input id="' + id + '" placeholder="' + esc(ph || "") + '">';
    return '<div data-mode="' + (mode || "") + '"><label for="' + id + '">' + esc(label) + (req ? ' <span class="req">必填</span>' : "") + "</label>" + body + (hint ? '<p class="hint">' + hint + "</p>" : "") + "</div>";
  }).join("")
    + '<label class="chk" data-mode="launch"><input type="checkbox" id="c_iso"><span>isolated（临时独立目录）</span></label>'
    + '<label class="chk" data-mode="launch"><input type="checkbox" id="c_head"><span>headless</span></label>'
    + '<label class="chk" data-mode="launch"><input type="checkbox" id="c_cert"><span>acceptInsecureCerts</span></label></div>';
}
function modeChange() {
  const el = $("c_mode"); if (!el) return;
  const m = el.value;
  document.querySelectorAll("#chromeFields [data-mode]").forEach((d) => { const own = d.dataset.mode; d.style.display = !own || own === m ? "" : "none"; });
}
function chromeHtml() {
  const c = DATA.chrome;
  const rows = Object.values(c.profiles).map((p) => {
    const on = p.name === c.active;
    const detail = p.mode === "launch" ? (p.executablePath || p.channel || "未填路径") : p.mode === "browserUrl" ? (p.browserUrl || "端口 " + p.debugPort) : (p.wsEndpoint || "未填端点");
    const rc = JSON.stringify(c.renderedConfig);
    return '<tr data-stamp="ch-' + esc(p.name) + '"><td class="nm">' + led(on ? "ok" : "idle", on ? "当前方案" : "备用") + " " + esc(p.name)
      + (p.description ? '<div class="d2">' + esc(p.description) + "</div>" : "") + "</td>"
      + "<td>" + esc(p.mode) + '<div class="d2">' + esc(detail) + "</div></td>"
      + "<td>" + (on ? '<code class="d2" title="' + esc(rc) + '">' + esc(rc.slice(0, 96)) + "</code>" : '<span class="d2">未启用</span>') + "</td>"
      + '<td><div class="ops">' + (on ? "" : '<button data-act="actChrome" data-n="' + esc(p.name) + '">切为当前</button>')
      + '<button data-act="previewChrome" data-n="' + esc(p.name) + '">预览渲染</button>'
      + (p.mode === "browserUrl" ? '<button data-act="launchCmd" data-n="' + esc(p.name) + '">启动命令</button>' : "")
      + '<button class="txt" data-act="editChrome" data-n="' + esc(p.name) + '">编辑</button>'
      + (on ? "" : '<button class="del" data-act="rmChrome" data-n="' + esc(p.name) + '">删除</button>') + "</div></td></tr>";
  }).join("");
  return '<div class="sh"><h4>浏览器方案</h4><span class="n">' + Object.keys(c.profiles).length + " 个</span>"
    + '<span class="sp"><button class="pri" data-act="openChrome">新增方案</button></span></div>'
    + '<p class="sub">激活的方案会渲染成 <code>' + esc(DATA.chromeConfigPath) + '</code>，那是 chrome-devtools 真正读的那份；切换后要重载一次才生效。</p>'
    + '<dialog class="ed" id="chromeForm" aria-labelledby="chromeFormT"><div class="dlg-h"><h3 id="chromeFormT">填写连接方案</h3><button class="txt x" data-act="dlgClose" aria-label="关闭">关闭 ✕</button></div>'
    + '<div class="dlg-b"><div id="chromeFields">' + chromeFieldsHtml() + "</div></div>"
    + '<div class="dlg-f"><button class="pri" data-act="saveChrome">保存方案</button><span class="note">改的正是当前方案时会同步重写生效配置</span><span class="sp2"><button data-act="dlgClose">取消</button></span></div></dialog>'
    + '<table><thead><tr><th>方案</th><th>模式</th><th>生效配置</th><th></th></tr></thead><tbody>'
    + (rows || '<tr><td colspan="4" class="empty">还没有浏览器方案。</td></tr>') + "</tbody></table>";
}
function openChrome() { const d = $("chromeForm"); if (d) openDlg(d, "#c_name"); }
function editChrome(name) {
  const p = DATA.chrome.profiles[name]; if (!p) return;
  const set = (id, v) => { const el = $(id); if (el) el.value = v == null ? "" : String(v); };
  set("c_name", p.name); set("c_mode", p.mode); modeChange();
  set("c_exe", p.executablePath); set("c_channel", p.channel); set("c_udir", p.userDataDir); set("c_vp", p.viewport);
  set("c_proxy", p.proxyServer); set("c_args", (p.chromeArgs || []).join(NL)); set("c_port", p.debugPort);
  set("c_dport_dir", p.debugUserDataDir); set("c_ws", p.wsEndpoint); set("c_desc", p.description);
  $("c_iso").checked = !!p.isolated; $("c_head").checked = !!p.headless; $("c_cert").checked = !!p.acceptInsecureCerts;
  openDlg($("chromeForm"), "#c_name");
  toast("已载入 " + name + "，改完点保存即覆盖");
}
async function saveChrome() {
  const mode = $("c_mode").value;
  const b = { name: $("c_name").value.trim(), mode, description: $("c_desc").value.trim() };
  if (!b.name) return toast("先填方案名", true);
  if (mode === "launch") {
    b.executablePath = $("c_exe").value.trim(); b.channel = $("c_channel").value; b.userDataDir = $("c_udir").value.trim();
    b.viewport = $("c_vp").value.trim(); b.proxyServer = $("c_proxy").value.trim(); b.chromeArgs = lines($("c_args").value);
    b.isolated = $("c_iso").checked; b.headless = $("c_head").checked; b.acceptInsecureCerts = $("c_cert").checked;
  } else if (mode === "browserUrl") {
    b.debugPort = Number($("c_port").value) || 9222; b.debugUserDataDir = $("c_dport_dir").value.trim(); b.executablePath = $("c_exe").value.trim();
  } else { b.wsEndpoint = $("c_ws").value.trim(); }
  try { const r = await api("chrome/upsert", { profile: b }); closeDlg("chromeForm"); await load(); toast("已保存 " + r.saved + (r.renderedConfig ? "；生效配置已更新，重载一次后浏览器才会用新方案" : "")); }
  catch (e) { toast(e.message, true); }
}
async function actChrome(name) {
  try {
    const r = await api("chrome/activate", { name });
    await load();
    if (r.reload.needsReload) { copyText("/mcp reload"); toast("已切到 " + name + "；/mcp reload 已复制，贴到宿主 Agent 的会话里执行即可"); }
    else toast("已切到 " + name + "，生效配置没有变化");
  } catch (e) { toast(e.message, true); }
}
async function previewChrome(name) { try { const r = await api("chrome/preview", { name }); toast(name + " 将渲染为 " + JSON.stringify(r.rendered)); } catch (e) { toast(e.message, true); } }
async function launchCmd(name) {
  try { const r = await api("chrome/launch-cmd", { name }); copyText(r.command); toast("启动命令已复制。" + r.warnings[0] + "；" + r.warnings[1]); } catch (e) { toast(e.message, true); }
}
async function rmChrome(name) {
  if (!(await ask("删除连接方案", "删除连接方案 " + name + "？", "确认删除"))) return;
  try { await api("chrome/remove", { name }); await load(); toast("已删除 " + name); } catch (e) { toast(e.message, true); }
}

/* 抓取任务 */
const TASK_FIELDS = [["t_name", "任务名", "必填"], ["t_conn", "用哪个浏览器方案"], ["t_user", "站点账号"], ["t_pass", "站点密码"],
  ["t_urls", "网址（每行一个，按顺序打开）", "必填", "ta"], ["t_prompt", "抓取提示词：等什么加载、抓哪些字段、翻页规则、输出格式", "必填", "ta"],
  ["t_limits", "限制词（每行一条，执行时不可越过）", null, "ta"], ["t_keys", "触发关键词（逗号分隔）"], ["t_notes", "补充说明", null, "ta"]];
function tasksFieldsHtml() {
  const opts = ['<option value="">当前激活的方案</option>'].concat(Object.keys(DATA.chrome.profiles).map((n) => '<option value="' + esc(n) + '">' + esc(n) + "</option>")).join("");
  return '<div class="grid">' + TASK_FIELDS.map(([id, label, req, ta]) => {
    const hint = id === "t_pass" ? "只写进本地登记表，界面与接口都不回显原文" : id === "t_limits" ? "例：只读接口不点保存；不抓患者姓名" : "";
    const body = id === "t_conn" ? '<select id="t_conn">' + opts + "</select>" : ta ? '<textarea id="' + id + '"></textarea>'
      : '<input id="' + id + '" type="' + (id === "t_pass" ? "password" : "text") + '" autocomplete="new-password">';
    return '<div style="' + (ta ? "grid-column:1/-1" : "") + '"><label for="' + id + '">' + esc(label) + (req ? ' <span class="req">必填</span>' : "") + "</label>" + body + (hint ? '<p class="hint">' + hint + "</p>" : "") + "</div>";
  }).join("") + "</div>";
}
function tasksHtml() {
  const rows = DATA.tasks.map((t) => {
    const bad = t.connection && t.connection !== DATA.chrome.active;
    return '<tr data-stamp="tk-' + esc(t.name) + '"><td class="nm">' + led(bad ? "warn" : "ok", bad ? "指向 " + t.connection + "，要先切换方案" : "跟随当前方案") + " " + esc(t.name)
      + '<div class="d2">' + esc(t.connection || "跟随当前方案") + (t.hasCredentials ? " · 账号 " + esc(t.username || "") : "") + "</div>"
      + '<div class="d2">' + esc(t.urls.join(" → ")) + "</div></td>"
      + '<td><div class="d1">' + esc(t.prompt) + "</div>"
      + '<div class="d2">边界：' + (t.limits && t.limits.length ? esc(t.limits.join("；")) : "未设置") + "</div>"
      + (t.keywords && t.keywords.length ? '<div class="d2">触发词：' + esc(t.keywords.join("、")) + "</div>" : "")
      + (t.notes ? '<div class="d2">' + esc(t.notes) + "</div>" : "") + "</td>"
      + '<td><div class="ops"><button data-act="copy" data-t="抓取 ' + esc(t.name) + '">去会话执行</button>'
      + '<button class="txt" data-act="editTask" data-n="' + esc(t.name) + '">编辑</button>'
      + '<button class="del" data-act="rmTask" data-n="' + esc(t.name) + '">删除</button></div></td></tr>';
  }).join("");
  return '<div class="sh"><h4>抓取任务</h4><span class="n">' + DATA.tasks.length + " 个</span>"
    + '<span class="sp"><button class="pri" data-act="editTask" data-n="">新增任务</button></span></div>'
    + '<p class="sub">提示词决定抓什么、怎么抓；限制词是执行时不可越过的边界。保存即生效，不用重载。</p>'
    + '<dialog class="ed" id="taskForm" aria-labelledby="taskFormT"><div class="dlg-h"><h3 id="taskFormT">填写抓取任务</h3><button class="txt x" data-act="dlgClose" aria-label="关闭">关闭 ✕</button></div>'
    + '<div class="dlg-b"><div id="taskFields">' + tasksFieldsHtml() + "</div></div>"
    + '<div class="dlg-f"><button class="pri" data-act="saveTask">保存任务</button><span class="note" id="taskMode">新增</span><span class="sp2"><button data-act="dlgClose">取消</button></span></div></dialog>'
    + '<table><thead><tr><th>任务</th><th>提示词与边界</th><th></th></tr></thead><tbody>'
    + (rows || '<tr><td colspan="3" class="empty">还没有抓取任务。点「新增任务」登记网址、账号和抓取提示词。</td></tr>') + "</tbody></table>";
}
function editTask(name) {
  $("taskMode").textContent = name ? "正在编辑 " + name : "新增";
  const x = name ? DATA.tasks.find((t) => t.name === name) : null;
  $("t_name").value = x ? x.name : ""; $("t_name").readOnly = !!name;
  $("t_urls").value = x ? x.urls.join(NL) : ""; $("t_prompt").value = x ? x.prompt : "";
  $("t_limits").value = x ? (x.limits || []).join(NL) : ""; $("t_keys").value = x ? (x.keywords || []).join(",") : "";
  $("t_notes").value = x ? x.notes || "" : ""; $("t_conn").value = x ? x.connection || "" : "";
  $("t_user").value = x ? x.username || "" : ""; $("t_pass").value = "";
  openDlg($("taskForm"), name ? "#t_prompt" : "#t_name");
}
async function saveTask() {
  const b = { name: $("t_name").value.trim(), urls: lines($("t_urls").value), prompt: $("t_prompt").value.trim(),
    limits: lines($("t_limits").value), keywords: $("t_keys").value.split(/[,,]/).map((s) => s.trim()).filter(Boolean),
    notes: $("t_notes").value.trim(), connection: $("t_conn").value };
  if ($("t_user").value.trim()) b.username = $("t_user").value.trim();
  if ($("t_pass").value) b.password = $("t_pass").value;
  try { const r = await api("tasks/upsert", { task: b }); closeDlg("taskForm"); await load(); toast("已保存 " + r.saved + "；在会话说「抓取 " + r.saved + "」就能跑"); }
  catch (e) { toast(e.message, true); }
}
async function rmTask(name) {
  if (!(await ask("删除抓取任务", "删除抓取任务 " + name + "？", "确认删除"))) return;
  try { await api("tasks/remove", { name }); await load(); toast("已删除 " + name); } catch (e) { toast(e.message, true); }
}

/* ---------- 连接一览 ---------- */
function renderInventory() {
  $("mcpCount").textContent = DATA.servers.length + " 个";
  const covered = {};
  for (const m of DATA.adapters.managed || []) covered[m.server] = m.adapter;
  $("mcpBody").innerHTML = DATA.servers.map((m) => {
    const start = m.kind === "stdio" ? (m.command || "") + " " + (m.args || []).join(" ") : m.url || "";
    const host = m.source === "host";
    return '<tr data-stamp="srv-' + esc(m.name) + '"><td class="nm">' + led(host ? (covered[m.name] ? "ok" : "act") : "idle", host ? (covered[m.name] ? "已有连接明细" : "待接线") : "插件自带") + " " + esc(m.name)
      + (m.pluginEnabled === false ? '<div class="d2">所属插件未启用</div>' : "") + "</td>"
      + "<td>" + esc(host ? "宿主配置" : "插件 " + (m.managedBy || "")) + '<div class="d2">' + esc(m.kind) + "</div></td>"
      + '<td class="cmd">' + esc(start.slice(0, 200) || "—") + (m.description ? '<div class="d2">' + esc(m.description) + "</div>" : "") + "</td>"
      + '<td><div class="ops">' + (covered[m.name] ? '<button data-act="jump" data-k="' + esc(covered[m.name]) + '" data-stamp="ad-' + esc(covered[m.name]) + '">连接明细</button>' : "")
      + (host ? '<button class="txt" data-act="fillMcp" data-n="' + esc(m.name) + '">编辑</button><button class="del" data-act="rmMcp" data-n="' + esc(m.name) + '">删除</button>'
        : '<button class="txt" data-act="copy" data-t="看 ' + esc(m.name) + ' 这个插件的 .mcp.json">它由插件自带</button>') + "</div></td></tr>";
  }).join("");

  const u = DATA.adapters.unmanaged || [];
  const dis = DATA.adapters.dismissed || [];
  const orph = DATA.adapters.orphanAdapters || [];
  $("unBox").innerHTML = '<div class="sh" style="margin-top:26px"><h4>待接线的 MCP</h4><span class="n">' + u.length + " 个</span></div>"
    + '<p class="sub">已装但还没有连接登记表。生成后表单立刻出现在「连接明细」，字段按它的启动参数推断，接线路径回会话里补。</p>'
    + (u.length ? '<table><thead><tr><th>服务</th><th>来源</th><th>启动方式</th><th></th></tr></thead><tbody>' + u.map((s) =>
      '<tr data-stamp="srv-' + esc(s.name) + '"><td class="nm">' + led("act", "待接线") + " " + esc(s.name) + "</td>"
      + "<td>" + esc(s.source === "host" ? "宿主配置" : "插件 " + (s.managedBy || "")) + '<div class="d2">' + esc(s.kind) + "</div></td>"
      + '<td class="cmd">' + esc(((s.command || "") + " " + (s.args || []).join(" ")).slice(0, 150) || "—") + "</td>"
      + '<td><div class="ops"><button class="pri" data-act="scaffold" data-n="' + esc(s.name) + '">生成连接方案</button>'
      + '<button class="txt" data-act="dismiss" data-n="' + esc(s.name) + '">这路不需要登记表</button></div></td></tr>').join("") + "</tbody></table>"
      : '<p class="empty">全部已接管。新装的 MCP 会自动出现在这里。</p>')
    + (dis.length ? '<p class="sub" style="margin-top:12px">已标为不需要的：' + dis.map((n) => '<button class="txt" data-act="restore" data-n="' + esc(n) + '">' + esc(n) + "（恢复）</button>").join(" ") + "</p>" : "")
    + (orph.length ? '<p class="sub" style="color:var(--warn)">有登记表指向已不存在的 MCP：' + orph.map((o) => esc(o.name)).join("、") + "</p>" : "");
}
function fillMcp(name) {
  const m = DATA.servers.find((x) => x.name === name); if (!m) return;
  $("m_name").value = m.name; $("m_cmd").value = m.command || ""; $("m_url").value = "";
  $("m_args").value = (m.args || []).join(NL); $("m_desc").value = m.description || ""; $("m_timeout").value = m.timeout || "";
  openDlg($("mcpForm"), "#m_name");
  toast("已载入 " + name + "，改完点保存（同名会走覆盖）");
}
async function saveMcp(overwrite) {
  const body = { name: $("m_name").value.trim(), description: $("m_desc").value.trim() || undefined, timeout: $("m_timeout").value ? Number($("m_timeout").value) : undefined, overwrite: !!overwrite };
  if ($("m_url").value.trim()) { body.url = $("m_url").value.trim(); if ($("m_type").value) body.type = $("m_type").value; }
  else { body.command = $("m_cmd").value.trim(); body.args = lines($("m_args").value); }
  if (!body.name) return toast("先填服务名", true);
  const exists = DATA.servers.some((x) => x.name === body.name);
  try { const r = await api(exists && !overwrite ? "mcp/update" : "mcp/add", body); closeDlg("mcpForm"); await load(); toast("已写入 " + r.name + "，重载一次生效；备份在 backups 目录"); }
  catch (e) { toast(e.message, true); }
}
async function rmMcp(name) {
  if (!(await ask("删除 MCP 服务", "从宿主配置删除 MCP 服务 " + name + "？删除前会自动留一份备份。", "确认删除"))) return;
  try { await api("mcp/remove", { name }); await load(); toast("已删除 " + name + "，重载一次生效"); } catch (e) { toast(e.message, true); }
}
async function scaffold(name) {
  try {
    const r = await api("adapter/scaffold", { serverName: name });
    await load();
    go("detail", r.scaffolded, "ad-" + r.scaffolded);
    toast("已生成 " + r.scaffolded + " 的登记表（" + r.fields + " 个字段，草稿）。回会话说「补全 " + r.scaffolded + " 这个 MCP 的连接方案适配器」把接线做完");
  } catch (e) { toast(e.message, true); }
}

/* ---------- 主题 ---------- */
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const b = $("themeBtn");
  if (b) { b.textContent = t === "light" ? "深色" : "浅色"; b.title = "切到" + (t === "light" ? "深色" : "浅色"); }
}
function toggleTheme() {
  const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  try { localStorage.setItem("mcpPanelTheme", next); } catch (e) { /* 隐私模式下忽略 */ }
  fetch("/api/action/theme/set", { method: "POST", headers: { "Content-Type": "application/json", "x-panel-token": TOKEN }, body: JSON.stringify({ value: next }) }).catch(function () {});
  applyTheme(next);
  toast(next === "light" ? "已切到浅色" : "已切到深色");
}

/* ---------- 事件委托 ---------- */
const ACTS = {
  go: (el) => go(el.dataset.v),
  jump: (el) => {
    const k = el.dataset.k;
    if (k === "inventory") go("inventory", "", el.dataset.stamp);
    else go("detail", k, el.dataset.stamp);
  },
  tab: (el) => go("detail", el.dataset.k),
  reload: () => load(),
  copy: (el) => copyText(el.dataset.t),
  marked: async () => { try { await api("reload/mark"); await load(); toast("已记为生效"); } catch (e) { toast(e.message, true); } },
  theme: toggleTheme,
  dlgClose: (el) => closeDlg(el.closest("dialog")),
  openAd: (el) => openAd(el.dataset.a),
  adSave: (el) => adSave(el.dataset.a),
  adTest: (el) => adTest(el.dataset.a, el.dataset.n),
  adAct: (el) => adAct(el.dataset.a, el.dataset.n),
  adDel: (el) => adDel(el.dataset.a, el.dataset.n),
  adEdit: (el) => adEdit(el.dataset.a, el.dataset.n),
  openChrome, saveChrome, editChrome: (el) => editChrome(el.dataset.n), actChrome: (el) => actChrome(el.dataset.n),
  previewChrome: (el) => previewChrome(el.dataset.n), launchCmd: (el) => launchCmd(el.dataset.n), rmChrome: (el) => rmChrome(el.dataset.n),
  editTask: (el) => editTask(el.dataset.n), saveTask, rmTask: (el) => rmTask(el.dataset.n),
  openMcp: () => openDlg($("mcpForm"), "#m_name"),
  saveMcp: (el) => saveMcp(el.dataset.over === "1"),
  fillMcp: (el) => fillMcp(el.dataset.n), rmMcp: (el) => rmMcp(el.dataset.n),
  scaffold: (el) => scaffold(el.dataset.n),
  dismiss: async (el) => { try { await api("adapter/dismiss", { serverName: el.dataset.n }); await load(); toast("已忽略 " + el.dataset.n); } catch (e) { toast(e.message, true); } },
  restore: async (el) => { try { await api("adapter/restore", { serverName: el.dataset.n }); await load(); } catch (e) { toast(e.message, true); } },
};
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const fn = ACTS[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el); }
});
addEventListener("hashchange", () => {
  if (ownHash) { ownHash = false; return; }
  readHash();
  render();
});

applyTheme(document.documentElement.dataset.theme || "dark");
readHash();
load();
