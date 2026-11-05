# 本地 Web 面板

一个只监听 `127.0.0.1` 的本地页面，读写与 MCP 工具完全同一批文件。它不是网站，没有账号体系，**URL 里的令牌就是唯一凭据**。

## 起停

| 方式 | 命令 |
|---|---|
| 会话里（推荐） | 说「打开管理面板」→ Agent 调 `start_panel` 返回可点开的地址 |
| IDE / 终端 | `npm run panel`（前台，Ctrl+C 结束） |
| 查状态 / 关停 | `panel_status` / `stop_panel` |

启动参数：`--token <≥16位>`（必填）、`--port <n>`（默认随机）、`--idle <分钟>`（默认 120，`0` 表示不自动退出）。

起来后 `<数据目录>/panel-ready.json` 里有 `{port, pid}`，`state.json` 的 `panel` 字段记录 `{pid, port, token, url, startedAt, idleMinutes}`。关掉浏览器标签**不等于**停止服务。

## 三个视图

左侧导轨三选一，地址用 hash 记忆，可直接分享/收藏（连同令牌）：

| 视图 | hash | 内容 |
|---|---|---|
| 控制台 | `#/console` | 这一台现在的状态：需要处理 / 浏览器方案 / 抓取任务 / 各登记表，按组列出。行内「编辑」跳到对应 MCP 的连接明细并高亮那一行 |
| 连接明细 | `#/detail/<key>` | 某一个具体对象的管理界面。`key` 是 `chrome`、`tasks` 或适配器名（`mysql`、`GitHub`…） |
| 连接一览 | `#/inventory` | 宿主配置 + 已启用插件带来的全部 MCP，含来源、启动方式、编辑/删除、生成连接方案 |

行首的 LED 是状态编码，不是装饰：

| 颜色 | 含义 |
|---|---|
| 绿 | 通 / 已启用 / 当前活动 |
| 琥珀 | 草稿、指向别处、或连得慢 |
| 红 | 连不上、有错误 |
| 蓝 | 等你处理（例如需要 `/mcp reload`） |
| 灰 | 未知 / 未测 |

## 主题

台头右上「浅色 / 深色」即时切换。取值优先级：

```
URL 参数 ?theme=light|dark  →  state.json.panelTheme（点切换时 POST theme/set 写回）
                            →  localStorage  →  系统 prefers-color-scheme
```

服务端记录这一项是必要的：面板端口每次重启都变，localStorage 会因"换了源"而丢。
页首有一小段预置脚本，在首帧前定好主题，不会闪一下白/黑。所有颜色走语义 token（`--base/--panel/--line/--ink*/--ok/--warn/--err/--act`），浅色下状态色单独调暗以保证小字对比度达到 AA。

## HTTP 接口

```
GET  /?token=…                     index.html（每次请求重读文件）
GET  /theme.css  /app.js           静态资源，Cache-Control: no-store
GET  /api/snapshot?token=…         registry.snapshot() 全量快照（口令已打码）
POST /api/action/<name>            请求头 x-panel-token 必须匹配
```

动作：`chrome/upsert|activate|remove|launch-cmd|preview`、`tasks/upsert|remove`、`mcp/add|update|remove`、`adapter/scaffold|delete|dismiss|restore|entry-upsert|entry-remove|entry-activate|entry-test`、`reload/mark`、`theme/set`。
任何写动作缺令牌一律 403 纯文本，不返回业务数据。

## 前端怎么写

`src/panel/` 三个文件，无框架、无构建：

- `index.html`：骨架 + 首帧主题脚本（`%%THEME%%` 由服务端替换成 `state.json.panelTheme`）
- `theme.css`：双主题 token 与版式
- `app.js`：`render()` 按当前视图重绘；所有交互走 `data-act` 事件委托（**没有内联 onclick**，之前有内联时把整页炸白过）

两个刻意的实现约束：
1. 行定位用 `data-k="<cssId(adapter|name)>"` 属性，不用单元格文本前缀匹配（加了 LED 之后文本匹配就废了）；
2. 跳转高亮的查询要限定可见视图：`.view:not([hidden]) [data-stamp]`，否则会命中隐藏控制台里的同一行。

改前端**不用重启面板**：刷新即可。

## 出问题时

| 现象 | 怎么办 |
|---|---|
| 页面全白 | 多半是 `app.js` 语法错。`node --check src/panel/app.js`，或看浏览器控制台 |
| 数据是旧的 | 点台头「重新读取」；仍不对就 `panel_status` 看 pid 是不是你以为的那个进程 |
| 403 | 链接里的令牌和当前服务不匹配（面板被重启过）。重新 `start_panel` |
| 端口起不来 | 换 `--port`，或先 `stop_panel` 清掉残留状态 |
| 测试连接点了没反应 | 看该行单元格是否被重绘；`mysql2` 没装会直接报错，`npm install` |
