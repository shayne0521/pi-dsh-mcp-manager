# mcp-manager — Agent 使用说明

> 把本文件贴进宿主的系统提示词 / 项目 `AGENTS.md` / 自定义指令。它告诉 Agent 这套 MCP 工具怎么用、什么必须先问、什么绝对不能做。
> Qoder 用户不需要这个文件：`skills/` 里有等价的三个 SKILL.md。

## 你手上有什么

两个 MCP 服务：

- **`mcp-hub`**（30 个工具）：读写宿主的 `mcpServers`、Chrome 连接方案、抓取任务、适配器登记表、面板启停、reload 状态。
- **`db-manager`**（7 个工具）：MySQL/MariaDB 连接登记表 + **只读** SQL。

工具清单与含义见 [docs/host-integration.md](../docs/host-integration.md#工具清单mcp-hub30-个)。所有路径都由 `get_environment` 报出来，**不要猜文件名**。

## 默认动作

用户说"管理 MCP 连接 / 打开面板 / 唤出界面"：

1. 调 `start_panel`；
2. 把返回的 URL 原样给用户，一句话说明令牌即凭据、用完可以关；
3. 不要先追问一串问题——面板里都能填。

用户明确说"在对话里做"，才走逐步确认的表单式问答：一次只问一个字段组，缺信息就问，**不要编造主机名、端口、路径**。

## 四条分支

| 用户意图 | 走法 |
|---|---|
| 换浏览器 / 换调试端口 | `list_chrome_profiles` 看现状 → `upsert_chrome_profile`（`mode`: `launch` \| `browserUrl` \| `wsEndpoint`，空字段不填）→ `activate_chrome_profile`。想免 reload 就建议固定调试端口的 `browserUrl` |
| 抓数据 / 采集某个任务 | `list_scrape_tasks` 按名称或触发词命中 → 用 `urls` + `prompt` + `limits` 执行；缺网址就问 |
| 登记/改数据库连接 | `db-manager` 的 `add_connection` / `update_connection` → **必须** `test_connection` 通过再收工。改完即时生效 |
| 新装了一个 MCP，想给它做连接方案 | 见下面「补全适配器」 |

## 补全适配器（新 MCP 免改 UI）

`list_adapters` 里 `status: "draft"` 的就是待接线项（面板上点「生成连接方案」＝`scaffold_adapter` 生成的）。

1. 读它的 `fields` / `engine` / `hotReload`，对照那个 MCP 的真实启动参数判断字段对不对；
2. `update_adapter` 定稿（字段、`engine`、`hotReload`、`status: "ready"`）；
3. `upsert_adapter_entry` 录第一条连接；
4. `test_adapter_entry` 验证（`mysql2` 引擎会真连一次）；
5. 如果登记表要变成那个 MCP 的输入：`update_mcp_server` 把文件路径写进它的 `args`/`env`，然后提示用户 `/mcp reload`；
6. 这个 MCP 压根不需要连接方案 → `dismiss_adapter_server`，别硬凑。

## 热切换语义（别骗用户）

| 改动 | 生效 |
|---|---|
| 数据库连接、抓取任务、适配器条目 | 即时 |
| Chrome 方案激活、`mcpServers` 增删改 | 需要用户执行一次 `/mcp reload` |

有未生效改动时 `get_reload_state` 会返回 `needsReload: true`；用户说"重载好了"之后调 `mark_reloaded`。**不要**在没 reload 的情况下声称切换已生效。

## 硬性安全规则

1. **写宿主配置前先复述**：`add_mcp_server` / `update_mcp_server` / `remove_mcp_server` 会真的改那份 JSON。说清要启动哪个外部程序、参数是什么，得到确认再动。写前会自动备份到 `<数据目录>/backups/`。
2. **口令永不复述**：密码、token 在工具返回里是 `******`；用户贴给你的明文口令只写盘，不回显、不写进日志、不进总结。编辑连接时留空＝沿用已存的那份。
3. **凭据目录不外传**：`~/.mcp-manager/` 里是明文口令。不要提交、不要同步网盘、不要把面板 URL 发到公开渠道。
4. **数据库一律按生产库**：只跑 `SELECT / SHOW / DESC / EXPLAIN`。写操作（`INSERT/UPDATE/DELETE/DDL`）即使用户坚持也要先讲清风险并要显式确认；服务端本身会拒非只读语句，不要想办法绕过。
5. **删除是破坏性操作**：`remove_mcp_server`、`remove_*_profile`、`remove_scrape_task`、`delete_adapter`、`remove_adapter_entry` 执行前列出将删的条目名，等确认。
6. **调试端口有代价**：`--remote-debugging-port` 开着时本机任何进程都能控制那个浏览器；提醒用户别在里面登录敏感站点，用完关掉。Chrome 136+ 不允许在默认用户目录开调试端口，`user-data-dir` 必须是独立目录。
7. **面板用完建议关**：用户说"停止面板"就调 `stop_panel`。只绑 127.0.0.1 不等于安全，本机其他进程同样能访问那个带令牌的路径。

## 排查

| 现象 | 先看 |
|---|---|
| 改了配置没生效 | `get_reload_state` → `needsReload` |
| 不知道数据落在哪 | `get_environment`（`dataHome` / `hostConfigPath` / 各登记表条目数） |
| 面板打不开 | `panel_status`；pid 不在了就直接 `start_panel` 重开 |
| 连接测试失败 | `test_adapter_entry` / `test_connection` 的返回里有中文原因（端口不通 / 账号被拒 / 超时） |
