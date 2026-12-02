# mcp-manager

> 本机 **MCP 连接管理台**：一个常驻本地 API + 一个 PiDeck 桌面面板，统一管理 **pi 与 DSH** 两个 Agent 宿主的 MCP 连接——扫描、探活、启停、表单化增删改，并把数据库连接登记表**自动同步到你当前选中的宿主配置**。

- 语言：Node.js（ESM）+ 原生 HTML/CSS/JS，无构建步骤
- 依赖：仅 `mysql2`（数据库连通性测试用）
- 面板：PiDeck 宿主插件（`pideck-plugin/`），打开即连，不经过 Agent 会话

## 架构与数据流

```
PiDeck 面板（沙箱 webview，仅允许 127.0.0.1:8737）
        │ network.request
        ▼
src/api-server.mjs（常驻 API，npm run api / pi 扩展自启）
        │ 读写
        ├─▶ 当前读写目标（面板右上角下拉切换，仅 pi / DSH）：
        │     pi    ~/.pi/agent/mcp.json            （enabled 旗标）
        │     DSH   ~/.dsh/storages/mcp_connector.json（connectionRecord，保留 OAuth/目录/授权表）
        └─▶ 数据目录 ~/.mcp-manager/（登记表、备份、令牌、state）
```

**自动同步跟随当前读写目标**：数据库连接登记表增删改后，自动全量对齐（增/改/改名/删孤儿）到右上角选中的宿主配置；切到 DSH 就同步 DSH，切到 pi 就同步 pi。开关在面板「设置 → 自动同步到当前目标」（默认开，存服务端 state.json）。

## 快速开始

```bash
npm install                 # 仅 mysql2
npm run check               # 语法 + 沙箱冒烟（不碰真实配置）
npm run api                 # 常驻 API：127.0.0.1:8737，令牌见 ~/.mcp-manager/api-token.json
npm run api:stop            # 停掉运行中的实例
```

**自启（推荐）**：双击 `scripts\install-pi-extension.cmd` 安装 pi 扩展。之后每次 pi / PiDeck 会话启动自动确保 API 在线；会话内 `/mcp-api status|start|stop` 手动管理。

**装面板**：PiDeck → 设置 → PiDeck 插件 →「从文件夹安装…」选本仓库 `pideck-plugin/` → 重新扫描 → 授权并启用 → 打开「MCP 管理台」→ 设置页粘贴 `api-token.json` 的 token（整段文件内容直接粘也行）。

> 改了 `pideck-plugin/` 任何文件都要「重新扫描 → 授权并启用」；改了 `src/*.mjs` 只需重启 API。

## 分发到其他电脑

面板只是前端，真正干活的是本机 API + MySQL MCP 服务端，所以分发是「整仓 + 一键 setup」，不是单个插件包。

**对方机器准备**：Node 18+（含 npm）、PiDeck、pi 或 DSH。

**方式 A·GitHub（推荐）**
1. 你把本仓库 push 到 GitHub（仓库根或 `pideck-plugin/` 子目录含 `pideck-plugin.json` 即可被 PiDeck 识别）；
2. 对方 `git clone <仓库地址>`，进仓库跑 `scripts\setup.cmd`（macOS/Linux 跑 `bash scripts/setup.sh`）——自动装 mysql2、装 pi 自启扩展、起 API；
3. PiDeck → 设置 → PiDeck 插件 →「从 GitHub 安装」填 `<仓库地址>/tree/main/pideck-plugin`（或「从文件夹安装」选 clone 下来的 `pideck-plugin/`）→ 授权并启用；
4. 打开面板 → 设置 → 粘贴 `~/.mcp-manager/api-token.json` 的 token。

**方式 B·离线 zip**：把整仓（除 `node_modules`）打包发给对方，解压后同样跑 `scripts\setup.cmd`（会自动 npm install）。

**MySQL MCP 服务端（可移植）**：同步生成的 MySQL 服务默认用 `npx -y @benborla29/mcp-server-mysql`（GitHub: benborla/mcp-server-mysql），任何有 Node/npm 的机器首次自动拉包，不再依赖你本机源码路径。离线/定制场景设环境变量 `MCP_MYSQL_SERVER_PATH` 指向本地 `dist/index.js` 即可改用 `node <path>`。

> 注意：对方机器的 pi/DSH 配置路径与本机一致（`~/.pi/agent/mcp.json`、`~/.dsh/storages/mcp_connector.json`）；面板右上角切目标即可管理那台机器的宿主。数据库口令需对方自己在面板重填（不会随仓库走）。

## pi 使用教程

1. **pi 读哪里**：`~/.pi/agent/mcp.json`（用户级）+ 项目 `.pi/mcp.json`。PiDeck 设置→MCP 页编辑的是同一份用户级文件。
2. **管理台操作**：右上角目标选 `Pi (mcp.json)` → 连接一览里测试/启停/编辑/删除，全部直接写 mcp.json（写前备份）。
3. **数据库连接**：连接明细 → 数据库连接 → 新增条目（host/port/只读账号/密码，可选「pi 服务名」）→ 保存即自动同步成 `mysql-*` 服务：`MYSQL_DB` 留空（多库模式强制只读）+ `ALLOW_INSERT/UPDATE/DELETE/SQLALTER/SQLDROP` 全 false。
4. **生效**：pi 会话是启动时建 MCP 连接池——改完配置用**新会话**或会话内 `/mcp` 重连；`/reload` 只重载扩展，不重建 MCP 连接。
5. **配套 skill**：`~/.agents/skills/mcp-server-mysql/SKILL.md`（只读查询规范：表名带库前缀、SHOW→DESCRIBE→LIMIT、禁写）。MySQL MCP 服务端源码默认在 `C:/Learing-load/mcp-server-mysql-2.0.9/.../dist/index.js`，可用环境变量 `MCP_MYSQL_SERVER_PATH` 改。

## DSH 使用教程

1. **DSH 读哪里**：`~/.dsh/storages/mcp_connector.json`（`tables.connections`，由 dsh-mcp-connector 插件管理；OAuth 连接、市场目录、授权表同文件共存）。
2. **管理台操作**：右上角目标切到 `DSH (mcp_connector)` → 增删改/启停/自动同步全部按 DSH 的 connectionRecord 格式写回（`kind:"json"`、`transport:"stdio"|"streamable-http"`、`serverName` 即工具前缀 `mcp__<serverName>__*`），**只动非 OAuth 连接，目录/授权/快照表原样保留**，写前备份。
3. **生效**：DSH 的连接器在 Host 启动时恢复连接——改完文件**重启 DSH**，或在 DSH 连接器页面对该连接「保存并重连」。运行中的 DSH 不会自动读外部文件改动。
4. **注意**：DSH 里同名 `serverName` 决定工具前缀；管理台同步沿用你填的「服务名」，不填才用 `mysql-<host>-<port>` 兜底名。

## 生效方式对照

| 宿主 | 配置文件 | 启停语义 | 改完怎么生效 |
|---|---|---|---|
| pi | `~/.pi/agent/mcp.json` | `enabled:false` 旗标 | 新会话或会话内 `/mcp` 重连（`/reload` 不重建 MCP 连接） |
| DSH | `~/.dsh/storages/mcp_connector.json` | `enabled:false` 旗标 | 重启 DSH 或连接器页面「保存并重连」 |

## 数据目录与隐私

```
~/.mcp-manager/
├── mysql/db-connections.json      数据库连接登记表（自动同步的源头）
├── chrome/…                       浏览器方案 / 抓取任务（chrome-devtools-mcp 用）
├── adapters/…                     schema 驱动的连接方案登记表
├── state.json                     reload 指纹 / 当前读写目标 / 自动同步开关
├── api-token.json                 API 令牌（首次启动生成）
└── backups/                       每次写盘前的历史副本（保留 30 份）
```

- 面板只连本机 8737，不访问外部网络；探活会真实 spawn 目标 MCP 进程（initialize + tools/list）。
- 口令在本机明文存储（登记表 / 宿主配置 / 令牌）；界面与接口一律 `******` 不回显。
- 生产库一律只读账号；同步生成的 MySQL 服务三重只读锁（账号 + 多库模式 + ALLOW_* 全 false）。
- 旧数据目录 `~/.qoder-mcp-manager` 首次启动自动迁移（只补空不覆盖）。

## 文件清单与清理

见 [CLEANUP.md](CLEANUP.md)：当前有效文件清单与已移除的 Qoder 路线。

## 许可

[MIT](LICENSE)
