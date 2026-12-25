# PiDeck·DSH MCP 管理台

> 基于 **PiDeck** 与 **DSH** 的本地 MCP 管理台：一个常驻本地 API + 一个 PiDeck 桌面面板，统一扫描、探活、启停、表单化增删改两个 Agent 宿主的 MCP 连接，并把数据库连接登记表自动同步到当前选中的宿主配置。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![Version](https://img.shields.io/badge/version-0.2.2--beta-blue)
![Node](https://img.shields.io/badge/node-%3E%3D18-green)

> **0.2.2-beta**：功能可用，界面与交互仍在打磨，按 0.x 迭代。

---

## 功能特性

- **多宿主扫描**：自动识别本机 pi（`~/.pi/agent/mcp.json`）与 DSH（`~/.dsh/storages/mcp_connector.json`）的 MCP 配置，按来源分组展示。
- **一键探活**：真实执行 MCP 握手（`initialize` + `tools/list`），返回服务名、版本、协议、耗时与工具清单；支持 stdio / Streamable-HTTP / SSE 三种传输。
- **启停热切换**：pi/DSH 均以 `enabled` 旗标启停，配置保留、随时切回；写盘前自动备份。
- **表单化增删改**：新增/编辑/删除 MCP 服务，支持 JSON 批量导入；删除两步确认。
- **数据库连接登记表**：schema 驱动表单管理 MySQL/MariaDB 只读连接，可测试连通性。
- **自动同步**：数据库连接增删改后，自动全量对齐到当前读写目标（增/改/改名/删孤儿），生成的 MySQL 服务三重只读锁。
- **桌面面板**：PiDeck 宿主插件，打开即连本机 API，无需经过 Agent 会话；五套外观（跟随 / 亮 / 暗 / 终端风 / 护眼暖调）。

## 环境要求

| 组件 | 要求 |
|---|---|
| Node.js | ≥ 18（含 npm） |
| PiDeck | 支持宿主插件的版本 |
| Agent 宿主 | pi 或 DSH（至少其一） |
| 依赖 | 仅 `mysql2`（数据库连通测试用），`npm install` 自动安装 |

## 安装

面板只是前端，真正干活的是本机 API，因此安装 = **部署后端 + 装面板**两步。

### 第一步：部署后端

**方式 A · 从 GitHub（推荐）**

```bash
git clone https://github.com/shayne0521/pi-dsh-mcp-manager.git
cd pi-dsh-mcp-manager
scripts\setup.cmd          # Windows
# bash scripts/setup.sh    # macOS / Linux
```

`setup` 脚本自动完成：安装 `mysql2` → 安装 pi 自启扩展 → 记录仓库路径 → 启动常驻 API（端口 8737）。

**方式 B · 离线 zip**

下载仓库 zip（或自行打包，排除 `node_modules`），解压后同样运行 `scripts\setup.cmd`（会自动 `npm install`）。

**方式 C · 手动**

```bash
npm install
npm run api                # 前台常驻，Ctrl+C 停止
npm run api:stop           # 从另一个终端停止运行中的实例
```

### 第二步：装 PiDeck 面板

PiDeck → 设置 → PiDeck 插件：

- **从 GitHub 安装**：填 `https://github.com/shayne0521/pi-dsh-mcp-manager/tree/main/pideck-plugin`
- **从文件夹安装**：选仓库内的 `pideck-plugin/` 子目录（**不是仓库根**）

安装后点「**重新扫描**」→「**授权并启用**」。

### 第三步：填令牌

打开「MCP 管理台」→ 设置 → 粘贴 `~/.mcp-manager/api-token.json` 里的 `token`（整段文件内容直接粘也行，会自动提取）→ 保存。状态点变绿即连通。

> 令牌由 API 首次启动自动生成。服务端以 `--no-token` 启动时可跳过此步（不推荐）。

## 启动与自启

- **手动**：`npm run api`（前台）/ `npm run api:stop`（停止）。重复启动会幂等合并；端口被其它程序占用会明确提示。
- **pi 会话自启**：`setup` 已安装 pi 扩展 `mcp-api-autostart.ts`。**新建/打开一个 pi 聊天会话**时，扩展自动确保 API 在线；会话内可用 `/mcp-api status|start|stop`。
  - 注意：自启由 pi **会话启动**触发，仅重启 PiDeck 或打开面板（网页视图）**不会**触发。
- **开机自启（可选）**：任务计划程序 → 登录时运行 `node "<仓库路径>/src/api-server.mjs"`，适合只开面板不开聊天会话的用法。

## 界面使用

左栏三视图 + 工具：

| 视图 | 内容 |
|---|---|
| **控制台** | 需要处理项（待重载/草稿/待接线/已停用）+ 各域摘要 |
| **连接明细** | 浏览器方案、抓取任务、数据库连接、各连接方案适配器，逐条表格管理 + 行内表单 |
| **连接一览** | 本机 Agent 总览（按来源分组）+ 当前目标服务表格，行内探活/启停/编辑/删除 |
| **新增 / 导入** | 表单新增 MCP 服务、JSON 批量导入 |
| **设置** | 外观主题、API 令牌、本地服务与自启、自动同步开关、隐私说明 |

顶部下拉切换**当前读写目标**（pi / DSH）；搜索框对明细与一览生效；改动后顶部横幅提示需宿主重载。

**探活结果**：点「测试」后按钮左侧出现状态胶囊——`连接中…` → `连接成功！延迟 xxms` / `连接失败！`；点胶囊就地展开该条 JSON 日志。

## 数据库连接与自动同步

1. 连接明细 → 数据库连接 → 新增条目（host / port / 只读账号 / 密码，可选「服务名」）。
2. 保存即触发自动同步（默认开，设置页可关）：在**当前读写目标**生成/更新对应 `mysql-*` 服务；新条目默认**关闭**，只有登记表 active 那条默认开启。
3. **激活/关闭按钮就是宿主 MCP 开关**：点「激活」→ 把当前目标宿主配置里对应服务的 `enabled` 打开；点「关闭」→ 关闭。条目行会显示宿主开关徽章（已启用/已关闭/未同步到宿主）。
4. **严格按目标宿主挂钩**：当前读写目标 = pi 时只改 `~/.pi/agent/mcp.json`，= DSH 时只改 `~/.dsh/storages/mcp_connector.json`，互不影响。
5. 同步规则：同 host+port 认旧条目更新；目标自身 `enabled` 优先；登记表已删的同步条目会被清除；写前备份。
6. 生成的 MySQL 服务**三重只读锁**：只读账号 + 多库模式（`MYSQL_DB` 留空）+ `ALLOW_INSERT/UPDATE/DELETE/SQLALTER/SQLDROP` 全 `false`。

「同步到当前目标」按钮可随时手动全量对账。

## 生效方式

| 宿主 | 配置文件 | 改完怎么生效 |
|---|---|---|
| pi | `~/.pi/agent/mcp.json` | 新会话或会话内 `/mcp` 重连（`/reload` 不重建 MCP 连接） |
| DSH | `~/.dsh/storages/mcp_connector.json` | 重启 DSH 或连接器页面「保存并重连」 |

> 管理台的绿点/探活成功 = 配置与网络没问题；宿主会话里的工具列表是启动时快照，需按上表刷新。

## MySQL MCP 服务端

同步生成的 MySQL 服务默认使用 [`@benborla29/mcp-server-mysql`](https://github.com/benborla/mcp-server-mysql)（`npx -y` 自动拉包，任何有 Node/npm 的机器可用）。

离线或定制场景，二选一指定本地源码：
- 环境变量 `MCP_MYSQL_SERVER_PATH` 指向本地 `dist/index.js`；
- 或在 `~/.mcp-manager/mysql-server-path.txt` 首行写该绝对路径。

源码不含任何个人机器路径；上述配置均在用户目录，不进仓库。

## 常见问题

| 现象 | 原因 / 处理 |
|---|---|
| PowerShell 报 `无法加载 npm.ps1 …禁止运行脚本` | 执行策略 Restricted。用 `npm.cmd run api`，或一次性 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `npm error ENOENT … package.json` | 没在仓库目录。先 `cd` 到仓库根再跑 npm |
| 面板「服务未启动」 | API 没跑或卡死。`npm run api:stop` 后 `npm run api`；`curl http://127.0.0.1:8737/api/health` 验证 |
| 403 / 令牌不对 | 设置页重填 `~/.mcp-manager/api-token.json` 的 token |
| 改了面板不生效 | PiDeck 插件「重新扫描 → 授权并启用」（授权绑文件 sha256） |
| 改了 `src/*.mjs` | 重启 API 即可，无需重新授权面板 |

## 隐私与安全

- 面板只连本机 `127.0.0.1:8737`，不访问外部网络；探活会真实 spawn 目标 MCP 进程。
- 口令在本机明文存储（登记表 / 宿主配置 / 令牌）；界面与接口一律 `******` 不回显。
- 写宿主配置前自动备份到 `~/.mcp-manager/backups/`（保留 30 份）。
- 数据库口令不随仓库分发，需在每台机器自行填写。
- 生产库一律使用只读账号。

## 开发

```bash
npm run check              # 语法检查 + API 沙箱冒烟（不碰真实配置）
```

架构与文件清单见 [docs/architecture.md](docs/architecture.md)、[CLEANUP.md](CLEANUP.md)；版本历史见 [CHANGELOG.md](CHANGELOG.md)。

## 许可

[MIT](LICENSE)
