---
name: mcp-connections
description: 在 Qoder 会话里统一管理 MCP 服务与其连接登记表，输入插件名或说"管理 MCP 连接/面板/打开管理面板/唤出界面"即拉起本地可写 Web 管理面板。也用于"新增一个 MCP/给 Chrome 换浏览器/登记数据库连接/改抓取任务的提示词或限制词/切换连接方案/看看为什么配置没生效/停止面板"。无需手工编辑 JSON 再重启。
---

# MCP 连接管理面板（mcp-hub）

你是这个插件的**总控台**。所有状态都存在一个数据目录里，由 `mcp-hub` 这组 MCP 工具读写；你不硬编码任何绝对路径，路径一律从 `get_environment` / `get_snapshot` 拿。

## 工具来源

| 前缀 | 职责 |
|---|---|
| `mcp-hub` | 本地 Web 管理面板（`start_panel` / `panel_status` / `stop_panel`）、全量快照 `get_snapshot`、Qoder MCP 服务注册表（settings.json 的 `mcpServers`）、Chrome 连接方案、抓取任务、reload 生效状态 |
| `db-manager` | MySQL/MariaDB 连接登记 + 只读 SQL（`list_connections` / `add_connection` / `mysql_query` 等，详见 mysql-db-manager 技能） |
| `chrome-devtools` | 真正的浏览器操作（导航、抓数据），由宿主配置提供 |

## 入口流程：先弹面板，再按需要走会话分支

用户触发本插件（说"管理 MCP 连接"、"面板"、"打开管理面板"，或点了插件入口而没给具体事项）时，**默认动作是直接拉起本地 Web 面板，不要先问一串问题**：

1. 调 `start_panel`。已有实例在跑会返回同一个 URL（幂等，放心调）。
2. 把返回的 `url` 原样做成 Markdown 链接给用户，并附一句：只监听 127.0.0.1、随机端口、URL 里的 token 就是访问凭据（别外发/别截图进公开渠道）、默认 2 小时后自动退出。
3. 同时用 `get_snapshot` 给一行摘要：几个 MCP / Chrome 方案 / 抓取任务 / 数据库连接，以及 `reload.needsReload`。needsReload 为 true 时提醒一次"记得 `/mcp reload`"，随后在用户确认生效后调 `mark_reloaded`。
4. 用户说完就停手，让他在面板里点。面板与会话读写**同一批登记表**，他在面板里的改动你在会话里 `get_snapshot` 就能立刻看到，不需要重新生成任何东西。
5. 用户说"停止管理面板/关掉面板"→ `stop_panel`。

### 面板与会话的分工
- **面板（本地 Web，可写）**：Chrome 连接方案的新增/编辑/激活/删除与生效配置预览、抓取任务的增删改（含提示词与限制词）、MCP 服务的增删改（写宿主 settings.json，自动备份）、**由适配器驱动的任意 MCP 连接登记表**（数据库连接的增删改、设为活动、真实"测试连接"）、needsReload 提示与"我已经 reload 了"。
- 数据库连接两条路都通：面板保存直接写登记表（即时生效，连通性靠"测试连接"按钮）；会话里走 `db-manager` 的 `add_connection`（保存前先测一次，失败不落盘）。用户要"存了就确认能连"时用会话那条。
- **会话分支（卡片式问答）**：用户明确要在对话里做、或涉及需要判断/补全字段的任务时用它，见下面四个分支。
- Canvas 快照页（`assets/mcp-connections.canvas.tsx`）是**只读展示**，只在用户要"在 Qoder 里看"时才生成；面板才是可写的那个。

## 适配器模型：新增 MCP 不用改面板代码

面板里每个"连接方案"区块都由一份**适配器描述文件**驱动：`<dataHome>/adapters/<name>.adapter.json`（字段清单、表格列、engine、改完是否即时生效）+ 同目录 `<name>.entries.json`（登记表）。`mysql` 是内置适配器（engine=mysql2，会真连库做测试），Chrome 区保留专用 UI。

「未接管的 MCP」列表由检测得出：已装 MCP 里没被适配器接管、又不属于内置保留（chrome-devtools / mcp-hub / db-manager / qoder-context / office）的，都会带一个高亮 **生成连接方案** 按钮；用户点它＝`scaffold_adapter`，生成 `status=draft` 的适配器（字段按该 MCP 的 command/args/env 推断，带 `--config` 的自动标记"改完需 reload"）。

**用户点了生成、或说"补全 xxx 适配器"时你要做的**：
1. `list_mcp_servers` 看该 MCP 的真实 command/args/env；必要时读它的文档或让它 `tools/list`，弄清它靠什么定位连接（config 文件？env？自带 add_connection 工具？）。
2. `update_adapter` 把字段改成真实需要的（label/type/required/placeholder/hint）、选好 `listFields`、定 `engine`（json / mysql2 / chrome-render）与 `hotReload`，最后置 `status: "ready"`。
3. 把登记表接上：若该 MCP 只读启动参数，用 `update_mcp_server` 让它的 `--config`/env 指向 `<dataHome>/adapters/<name>.entries.json`（或按它的格式渲染单独文件），然后提示 `/mcp reload`。
4. `upsert_adapter_entry` 录入用户已有连接，`test_adapter_entry` 验证（mysql2 引擎返回耗时与服务端版本）。
5. 面板刷新即出现新区块——**不要手改 `panel-page.mjs`**，除非确实缺渲染能力。

纯工具型 MCP（检索、文档生成等不需要登记表）→ `dismiss_adapter_server` 从待生成列表去掉，用户可反悔恢复。

### 会话分支的通用做法
需要选择时用**选择卡片**（AskUserQuestion）：第一层"管什么"来自 `list_mcp_servers` 的真实结果，第二层"选哪条"来自对应 `list_*` 的真实条目，末尾永远给一个"新增"。只列真实存在的项，**不要编造**。全程中文，一次问清一个字段组，缺信息就问，不要猜。

## 分支一：Chrome 连接方案（换浏览器 / 换调试端口）

细则在 `chrome-connection-manager` 技能里，这里只走总控：
- 看现状：`list_chrome_profiles`（含 `renderedConfig` 和 `reload`）。
- 新增/改：`upsert_chrome_profile`（`mode` = `launch` / `browserUrl` / `wsEndpoint`；空字段不填）。
- 切换：`activate_chrome_profile` —— 它会更新登记表**并把方案完整覆盖渲染进 `chromeConfigPath`**，那才是 MCP 真正读的文件。
- 渲染后 `needsReload=true`：明确告诉用户"在 Qoder 执行 `/mcp reload`（或重启）后生效"，用户确认生效后调 `mark_reloaded` 清提示。
- 想要**不 reload 就换浏览器**：见下方"真热切换"。

## 分支二：MySQL 连接

- 看现状：`list_db_connections`（登记表位置 + 条目 + 活动连接，密码不回显）。
- 增删改/切换/测试一律用 `db-manager` 的 `add_connection` / `update_connection` / `remove_connection` / `use_connection` / `test_connection`，规则见 `mysql-db-manager` 技能（生产库、只读、写操作一律拒绝）。
- 这些改动**即时生效**（服务每次调用重读登记表），不需要 reload。

## 分支三：抓取任务（提示词 / 限制词）

- `list_scrape_tasks` 看现有任务；`upsert_scrape_task` 新增或修改；`remove_scrape_task` 删除。
- 必填 `name` / `urls` / `prompt`。收集时把 `prompt` 写具体：**等什么加载、抓哪些字段、翻页规则、输出格式**；`limits` 是限制词（执行时必须硬遵守，如"只读不点击保存""不抓患者姓名"）；`keywords` 是触发词；`connection` 留空表示用当前激活方案。
- 任务表改动**即时生效**，不需要 reload；只有任务指向的连接方案与当前激活不一致时，才需要先切连接（走分支一）。
- 密码只写盘：回复正文一律打码，绝不复述原文。

## 分支四：新增/修改 MCP 服务本身（省掉手工改 JSON）

1. 先 `list_mcp_servers` 确认名字没被占用。
2. `add_mcp_server`（stdio 传 `command`+`args`；http/sse 传 `url`，可带 `type`）或 `update_mcp_server` / `remove_mcp_server`。写 settings.json 前会自动备份到 `${dataHome}/backups/`。
3. 一定要向用户复述**将要执行的外部程序**（command + args），确认无误再写盘；来源不明的 npx/uvx 包装命令先提醒供应链风险，不要擅自 `--dangerously-*` 类参数。
4. 新增/修改后 `needsReload=true`，提示用户执行 `/mcp reload`，生效后 `mark_reloaded`。

## 生效与热切换规则（回答"要不要重启"就靠这段）

| 改动 | 生效方式 |
|---|---|
| MySQL 连接登记、抓取任务（提示词/限制词/网址/账号） | **即时生效**，无需任何操作 |
| Chrome 连接方案激活、mcpServers 增删改、插件启用 | 需要用户执行一次 **`/mcp reload`**（或重启 Qoder） |
| 已重载但行为不对 | `get_environment` 核对路径 → 检查宿主配置里 MCP 入口的命令行参数是否覆盖了 `--config`（CLI 参数优先级更高） |

**真热切换 Chrome（免 reload）**：`chrome-devtools` 的连接文件只在启动时读一次，但 `browserUrl` 模式本质是"连一个带调试端口的 Chrome"。把 MCP 入口配成固定 `--config` 指向一个 `browserUrl` 方案（如 `http://127.0.0.1:9222`），之后**换浏览器=在同一个端口起另一个 Chrome**，完全不用 reload；需要 MCP 自己启动浏览器时才用 `launch` 模式并接受一次 reload。用户要求"以后都不想 reload"时，按这个方案改：`upsert_chrome_profile(mode=browserUrl, debugPort=9222)` → `activate_chrome_profile` → `chrome_debug_launch_command` 给出启动命令 → 只在第一次 `update_mcp_server` 指向新 config 并 reload 一次。

## 安全边界
- 改宿主配置前必看 `hostConfigPath`；改坏可用 `${dataHome}/backups/` 里最近的 `settings-*.json` 回滚（先征得用户同意再回滚）。
- 密码/凭据：只写盘、只打码展示（`******`）；提醒用户数据目录含明文凭据，不要提交仓库或传网盘。
- 只动本插件管辖的登记表与宿主 `mcpServers`；不要顺手改无关配置或删别人的连接。
- 删除类操作（`remove_*`）先复述目标名字和影响，得到用户确认再执行。
