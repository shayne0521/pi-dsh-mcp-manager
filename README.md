# mcp-manager

> 把「改 MCP 连接」这件事从 *打开 JSON → 编辑 → 重启客户端* 变成 *在 Agent 会话里说一句 → 面板里填两格*。

一个 **登记表驱动** 的 MCP 连接中心：一个零依赖的 MCP 服务（`mcp-hub`）负责读写宿主配置与各类连接登记表，一个只监听回环地址的本地 Web 面板负责可视化编辑，外加一个只读的 MySQL/MariaDB MCP 服务（`db-manager`）。新增一个 MCP 时**不用改面板代码**——面板按适配器描述文件渲染表单。

- 语言：Node.js（ESM，`.mjs`）+ 原生 HTML/CSS/JS。**没有构建步骤、没有前端框架**
- 依赖：只有 `mysql2`（给 `db-manager` 和"测试连接"用），其余全是 Node 标准库
- 宿主：Qoder（作为插件）／Claude Desktop／Cursor／任何能启动 stdio MCP 服务的 Agent

---

## 它解决什么

| 以前 | 现在 |
|---|---|
| 打开任务管理器找到那个 JSON，手改，容易改坏 | 面板表单 + 校验 + 写盘前自动备份 |
| 换浏览器 / 换调试端口要重启客户端 | 固定调试端口的 `browserUrl` 方案可以零 reload 切换 |
| 每接一个新 MCP 就要给它写一套界面 | 点「生成连接方案」按启动参数推断出表单与登记表 |
| 抓取任务的提示词/限制词散在脑子里 | 存进 `scrape-tasks.json`，按触发词调用 |

## 三个入口

| 入口 | 用途 | 可写 |
|---|---|---|
| **PiDeck 桌面面板**（`pideck-plugin/`，打开即连） | 扫描/测试/热启停/表单化增删 MCP，不需 Agent 会话 | ✅ |
| Agent 会话（skills / `agent/AGENTS.md`） | 自然语言管理连接、抓数据、跑只读 SQL | ✅ |
| 本地 Web 面板（`npm run panel` 或会话里 `start_panel`） | 三视图：控制台 / 连接明细 / 连接一览 | ✅ |
| Canvas 快照（`assets/mcp-connections.canvas.tsx`） | 在 Qoder 里看一眼当前状态 | ❌ 只读 |

## 快速开始

### 1. 装依赖

```bash
npm install          # 只有 mysql2
npm run check        # 语法检查 + 沙箱 HTTP 冒烟，不碰你的真实配置
```

### 2A. 挂进 Qoder（作为插件）

仓库根目录就是插件根（含 `.qoder-plugin/plugin.json`）。

1. 把本仓库放到 `~/.qoder/plugins/local/mcp-connection-manager`
2. 在 `~/.qoder/plugins/installed_plugins_v2.json` 的 `plugins` 里加 `"mcp-connection-manager@local"` 记录，`installPath` 指向上面目录
3. 在 `~/.qoder/settings.json` 的 `enabledPlugins` 里加 `"mcp-connection-manager@local": true`
4. 重载 Qoder，然后在会话里说「管理 MCP 连接」

### 2B. 挂进任何 MCP 宿主（Claude Desktop / Cursor / 自研 Agent）

把两个服务作为 stdio MCP 注册进去，用 `MCP_HOST_SETTINGS_PATH` 指向**宿主自己那份含 `mcpServers` 的配置**——面板顶部的「连接一览」读写的是它：

```jsonc
{
  "mcpServers": {
    "mcp-hub": {
      "command": "node",
      "args": ["/abs/path/mcp-manager/src/hub-server.mjs"],
      "env": {
        "MCP_MANAGER_HOME": "/abs/path/.mcp-manager",
        "MCP_HOST_SETTINGS_PATH": "/abs/path/your-host-config.json"
      }
    },
    "db-manager": {
      "command": "node",
      "args": ["/abs/path/mcp-manager/src/db-server.mjs"]
    }
  }
}
```

现成的片段在 [`examples/mcp-clients/`](examples/mcp-clients)。非 Qoder 宿主没有 skill 机制，把 [`agent/AGENTS.md`](agent/AGENTS.md) 贴进系统提示词或 `AGENTS.md`，Agent 就知道怎么用这 30 个工具。

### 2C. 只在 IDE 里跑面板（不接任何 Agent）

```bash
npm run panel                     # 随机端口 + 随机令牌，控制台打印可点开的地址
npm run panel -- --port 8765 --idle 0   # 固定端口、不自动退出
MCP_MANAGER_HOME=./tmp-data npm run panel   # 拿一份空数据调 UI
```

### 2D. PiDeck 桌面端（推荐：打开即用，不经会话）

一次性安装自启（推荐，装完不再需要手动 cmd）：

```bash
scripts\install-pi-extension.cmd   # 把 pi 扩展装进 ~/.pi/agent/extensions/
echo "C:\Learing-load\agent plugin\mcp-manager" > %USERPROFILE%\.mcp-manager\repo.txt  # 可选：指定仓库位置
```

之后每次 pi / PiDeck 会话启动，扩展会自动确保 `127.0.0.1:8737` 的 API 在跑（重复启动会静默合并）；
会话内可用 `/mcp-api status|start|stop` 手动管理。不想装扩展就手动常驻：

```bash
npm run api                       # 前台常驻，Ctrl+C 停
npm run api:stop                  # 从另一个终端停掉运行中的实例
```

然后 PiDeck → 设置 → PiDeck 插件 →「从文件夹安装…」选本仓库的 `pideck-plugin/` 目录 →
授权并启用 → 打开「MCP 管理台」。首次使用在面板「设置」里粘贴
`~/.mcp-manager/api-token.json` 的 token（服务端用 `--no-token` 启动时可跳过）。

能做什么：扫描候选宿主配置（Qoder/Claude/Cursor/Pi…，下拉热切换读写目标）、每个 MCP 一键
探活（真跑 initialize + tools/list，拿到工具表）、启用/停用热切换、表单/JSON 两种方式
新增、点「生成配置界面」得到 schema 驱动的登记表表单；「连接明细」里浏览器方案/抓取任务/
数据库/每个连接方案都是独立子页，一个 MCP 可管多条下属连接。详见 [pideck-plugin/README.md](pideck-plugin/README.md)。

## 目录结构

```
mcp-manager/
├── package.json                 npm 入口：api / panel / hub / db / check
├── .mcp.json                    Qoder 插件用的服务声明
├── .qoder-plugin/plugin.json    Qoder 插件清单（skills + mcpServers 指针）
├── pideck-plugin/               PiDeck 宿主插件包（manifest + 面板 UI，「从文件夹安装」选这个目录）
│   ├── pideck-plugin.json         权限仅 network.local，端口 8737
│   ├── app.html / app.js / styles.css
│   └── README.md
├── pi-extension/                pi 扩展：会话启动自动拉起本地 API（/mcp-api 命令）
│   └── mcp-api-autostart.ts
├── src/                         后端（Node ESM，除 mysql2 外零第三方依赖）
│   ├── registry.mjs             数据层：路径解析、原子写盘+备份、宿主热切换、reload 指纹
│   ├── adapters.mjs             适配器层：schema 驱动的登记表、连通性测试、脚手架
│   ├── mcp-probe.mjs            MCP 探活引擎：stdio / Streamable-HTTP / SSE 三种传输握手
│   ├── actions.mjs              业务动作表（panel / api 共用，新增动作只改这里）
│   ├── hub-server.mjs           mcp-hub：30 个 MCP 工具（stdio JSON-RPC）
│   ├── db-server.mjs            db-manager：MySQL 登记 + 只读 SQL
│   ├── api-server.mjs           固定端口常驻 API（PiDeck 面板的后台）
│   ├── panel-server.mjs         传统本地面板 HTTP 服务（令牌 + 空闲退出）
│   └── panel/                   传统面板前端：index.html / theme.css / app.js
├── scripts/
│   ├── dev-panel.mjs            前台起面板
│   ├── install-pi-extension.cmd 一键安装 pi 自启扩展
│   └── check.mjs                自检：语法 + 面板/API 冒烟（含真实 stdio 探活）
├── skills/                      Qoder 侧的三个 SKILL.md（总控 / Chrome / MySQL）
├── agent/AGENTS.md              给非 Qoder 宿主的通用 Agent 使用说明
├── examples/                    环境变量样例、各宿主的 mcpServers 片段、适配器样例
├── docs/                        架构、宿主接入、适配器 schema、面板说明
└── assets/mcp-connections.canvas.tsx   Qoder Canvas 只读快照模板
```

**登记表不放仓库里**，默认在 `~/.mcp-manager/`（升级代码不会覆盖你的连接）：

```
~/.mcp-manager/
├── chrome/{chrome-profiles,chrome-connections,scrape-tasks}.json
├── mysql/db-connections.json
├── adapters/<name>.adapter.json + <name>.entries.json
├── state.json                   reload 指纹 + 面板运行信息 + 宿主配置热切换（hostConfigOverride）
├── api-token.json               常驻 API 的访问令牌（npm run api 首次生成）
├── api-ready.json               常驻 API 运行信息
└── backups/                     每次写盘前的历史副本（保留 30 份）
```

## 配置（环境变量）

| 变量 | 作用 | 默认 |
|---|---|---|
| `MCP_MANAGER_HOME` | 数据目录（所有登记表、备份、state） | `~/.mcp-manager` |
| `MCP_HOST_SETTINGS_PATH` | 宿主那份含 `mcpServers` 的 JSON，面板「连接一览」读写它 | 自动探测 `~/.qoder/settings.json`、`~/.qodercli/settings.json`；可被面板「宿主配置」下拉热切换（写进 state.json 的 hostConfigOverride，优先级最高） |
| `QODER_SETTINGS_PATH` | 上一项的历史别名，仍然生效 | — |
| `DB_REGISTRY_PATH` | 单独指定数据库登记表 | `<数据目录>/mysql/db-connections.json` |
| `MAX_ROWS` / `MAX_EXECUTION_TIME_MS` | `db-manager` 只读查询的行数与超时上限 | `200` / `30000` |
| `MCP_HUB_BUILD` | 随便改个值即可促使宿主重启 `mcp-hub` | — |

完整可复制的清单见 [`examples/env.example`](examples/env.example)。

## 生效方式（热切换边界）

| 改动 | 生效 |
|---|---|
| 数据库连接、抓取任务、适配器登记表 | **即时**——服务每次调用都重读登记表 |
| Chrome 连接方案激活、`mcpServers` 增删改 | 需要一次 **`/mcp reload`**（chrome-devtools-mcp 与宿主只在启动时读配置） |
| 换浏览器但不想 reload | 用固定调试端口的 `browserUrl` 方案：配置永远指向 `http://127.0.0.1:<port>`，换浏览器＝在同端口起另一个 Chrome |

`get_reload_state` 会告诉你现在有没有改动没生效；面板顶部横幅也会显示，并有「我已重载」按钮。

## 安全边界（务必读）

- **面板令牌即凭据**。地址是 `http://127.0.0.1:<随机端口>/?token=<随机令牌>`，拿到链接＝能改你的 MCP 配置。别外发、别截图进公开渠道；只绑回环地址，但本机其他进程同样可访问，用完 `stop_panel` 或 Ctrl+C。
- **口令明文落盘**在数据目录里，那是你机器上的凭据文件：不要提交、不要同步网盘。工具返回值与面板界面里密码一律显示 `******`，写入时留空＝沿用已存的那份。
- **数据库按生产库对待**：`db-manager` 只放行 `SELECT / SHOW / DESC / EXPLAIN`，注册 `root` 会被提示换只读账号。
- `add_mcp_server` / `update_mcp_server` / `remove_mcp_server` **真的会改宿主配置文件**，写前自动备份到 `<数据目录>/backups/`，执行前会复述将要启动的外部程序。
- `--remote-debugging-port` 开着时，本机任何进程都能控制那个浏览器，别在里面登录敏感站点。

## 开发

```bash
npm run check     # 改完必跑；语法 + 面板/API 冒烟 + 真实 stdio 探活（沙箱数据目录，不碰真实配置）
npm run api       # 常驻 API（PiDeck 面板后台）：默认 8737；可选 --token / --no-token / --port / --idle
npm run panel     # 调 UI：改 src/panel/* 后浏览器刷新即生效，不用重启进程
npm run hub       # 调 MCP 工具面（stdio）
```

改 `src/*.mjs` 的工具面后，宿主侧要 `/mcp reload` 才能拿到新工具。贡献流程与提交前检查见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

## 文档索引

| 文档 | 讲什么 |
|---|---|
| [docs/architecture.md](docs/architecture.md) | 数据流、为什么用登记表、reload 指纹怎么算 |
| [docs/host-integration.md](docs/host-integration.md) | 接 Qoder / Claude Desktop / Cursor / 自研 Agent 的差异 |
| [docs/adapter-schema.md](docs/adapter-schema.md) | 适配器描述文件字段与引擎，新增 MCP 怎么免改 UI |
| [docs/panel.md](docs/panel.md) | 面板三视图、主题、令牌与生命周期 |

## 许可

[MIT](LICENSE)
