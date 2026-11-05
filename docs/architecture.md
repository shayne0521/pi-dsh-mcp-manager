# 架构

## 一句话

**配置不写在代码里，写在登记表里；代码只是登记表的读写规则和渲染器。**

这样才可能热切换：服务每次调用都重读 JSON，改完就生效，不需要重启进程，也不需要重新编译任何东西。

## 组件

```
                 ┌────────────────────────┐
   Agent 会话 ──▶ │  mcp-hub (src/hub-     │ ── 读写 ──▶  ~/.mcp-manager/**  登记表
   (30 个工具)     │  server.mjs, stdio)    │ ── 写 ────▶  宿主配置 mcpServers
                 └────────────────────────┘
                        ▲            ▲
              共用同一套数据层        │
                        │            │
                 ┌──────┴──────┐  ┌──┴────────────────────┐
                 │ registry.mjs│  │ panel-server.mjs      │ ◀── 浏览器（本地面板）
                 │ adapters.mjs│  │ (127.0.0.1 + 令牌)     │
                 └──────┬──────┘  └───────────────────────┘
                        │
                 ┌──────┴────────┐        ┌───────────────────┐
                 │ db-server.mjs │ ◀────── │ 只读 SQL 走 mysql2 │
                 └───────────────┘        └───────────────────┘
```

- `src/registry.mjs`：路径解析、原子写盘、备份、Chrome 配置渲染、抓取任务规范化、reload 指纹、全量快照。
- `src/adapters.mjs`：schema 驱动的「连接方案适配器」，含 MySQL 连通性测试与脚手架。
- `src/hub-server.mjs`：手写 stdio JSON-RPC（`initialize` / `tools/list` / `tools/call`），零第三方依赖。
- `src/db-server.mjs`：独立的 MySQL MCP 服务，只热读数据库登记表，只放行只读语句。
- `src/panel-server.mjs` + `src/panel/`：本地面板。

**面板和 MCP 工具走的是同一批函数**，所以两边永远看到同一份数据，不存在"面板改了会话不知道"。

## 数据目录

`MCP_MANAGER_HOME`（默认 `~/.mcp-manager`）刻意放在仓库之外：

1. 插件/仓库升级会整目录替换，数据不能跟着走；
2. 里面是明文凭据，不该进版本控制；
3. 多个宿主（Qoder + Cursor）可以指向同一个数据目录，配置只有一份。

写盘一律 `tmp → rename` 原子替换，并保留上一份 `.bak`；覆盖宿主配置或登记表前先在 `backups/` 存一份带时间戳的副本（保留 30 份）。

## 三种引擎

适配器 `engine` 决定条目怎么落地：

| engine | 行为 | 用例 |
|---|---|---|
| `json` | 条目只存进 `<name>.entries.json`，由 Agent 或用户接进 MCP | 通用 API 型 MCP |
| `mysql2` | 存登记表 + **真的连一次**做连通性测试（返回耗时与服务器版本） | `db-manager` |
| `chrome-render` | 条目渲染成 chrome-devtools-mcp 的 `--config` 文件，那份才是生效配置 | Chrome 连接方案 |

## reload 指纹

有些东西改完必须重启宿主才生效（`mcpServers` 增删改、chrome-devtools-mcp 的 `--config`）。为了不再靠人肉记忆，`registry.mjs` 算了个指纹：

```
sha256( JSON(host.mcpServers) + JSON(host.enabledPlugins) + chrome-connections.json 原文 )
```

和 `state.json` 里的 `appliedFingerprint` 不一致 ⇒ `needsReload: true`；用户执行完 `/mcp reload` 后调 `mark_reloaded`（或点面板上的「我已重载」）把它对齐。

**绕过 reload 的正经办法**：Chrome 方案用固定调试端口的 `browserUrl` 模式，`--config` 永远指向 `http://127.0.0.1:<port>`，换浏览器只是在同一端口起另一个 Chrome，配置一个字都不用改。

## 面板协议

- `GET /?token=…` → `index.html`（每次请求重读文件，所以改前端刷新即生效）
- `GET /theme.css`、`GET /app.js` → 静态资源，`Cache-Control: no-store`
- `GET /api/snapshot?token=…` → `registry.snapshot()`
- `POST /api/action/<name>` + 请求头 `x-panel-token` → 调 `panel-server.mjs` 里的 `actions` 表

动作分五组：`chrome/*`、`tasks/*`、`mcp/*`、`adapter/*`、`reload/mark`、`theme/set`。任何写动作都要令牌；缺令牌直接 403，不区分"路径不存在"和"没权限"以外的细节。

## 生命周期

`start_panel`（MCP 工具）用 `detached` 子进程拉起面板，轮询 `<数据目录>/panel-ready.json` 拿到端口，把 `{pid, port, token, url}` 记进 `state.json.panel`。
`stop_panel` 杀进程并清 ready 文件。Windows 下 `process.kill` 不会触发 SIGTERM handler，所以残留的 ready 文件由 hub 侧按 **pid 是否存活** 兜底清理（`panel_status` 会顺手修正状态）。
面板自身有空闲计时器（`--idle <分钟>`，默认 120），到点自杀，避免一个能改配置的端口一直开着。
