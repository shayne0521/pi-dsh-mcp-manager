---
name: chrome-connection-manager
description: 管理 chrome-devtools-mcp 的浏览器连接方案与网址抓取任务。当用户要切换/新增 Chrome 连接（Canary 测试、连已运行的 Chrome、换调试端口），或说"抓取/采集/测试 某个任务"、按任务名/触发词抓数据、登记带账号的抓取网址时使用。连接与任务都通过 mcp-hub 工具改登记表，不手工编辑 JSON。
---

# Chrome 连接与抓取任务管理

两层登记表都在 `get_environment` 返回的数据目录（`dataHome`）里，由 `mcp-hub` 工具读写；**只有 `chromeConfigPath`（chrome-connections.json）影响 MCP 实际连接行为**，它是激活方案渲染出来的结果，不要手工拼。

| 逻辑文件 | 作用 | 用哪个工具动它 |
|---|---|---|
| `chrome-profiles.json` | 连接方案登记表（含 active 指针） | `upsert_chrome_profile` / `remove_chrome_profile` |
| `chrome-connections.json` | 激活方案渲染出的 chrome-devtools-mcp 原生配置（camelCase 键） | 只由 `activate_chrome_profile` / 激活中的 `upsert_chrome_profile` 覆盖写 |
| `scrape-tasks.json` | 抓取任务：网址 + 账号 + 提示词 + 限制词 + 触发词 | `upsert_scrape_task` / `remove_scrape_task` |

## 第一层：抓取任务（最常用，改完即时生效）

任务字段：`name`（唯一）、`urls`（按顺序打开）、`connection`（留空=当前激活方案）、`username`/`password`（可为空）、`keywords`（触发词）、`prompt`（抓取提示词，必填）、`limits`（限制词）、`notes`（补充说明）。

### 触发与执行
用户说「抓取 行情页数据」「按那个任务抓」时：
1. `list_scrape_tasks`，按 **任务名 → keywords → notes** 依次模糊匹配；命中多个列出让用户选，一个都没有就提议新建（收集：名称、网址、抓什么、要不要登录）。
2. **连接检查**：任务 `connection` 为空或等于当前激活方案 → 直接抓；指向别的方案 → 先 `activate_chrome_profile`，然后**等用户执行 `/mcp reload` 再继续**（这一步不能跳过，别用旧浏览器硬抓）。
3. **登录**（任务带凭据时）：导航到起始网址，落到登录页/出现登录表单 → 先向用户确认一次（"用任务里保存的账号 xxx 登录吗？"）→ 用表单工具填入提交。回复里**永远打码密码**。
4. **抓取**：依次 `new_page`/`navigate_page` 打开 `urls`；页面结构用 `take_snapshot`，接口数据用 `list_network_requests` + `get_network_request`，复杂提取用 `evaluate_script`，等加载用 `wait_for`。
5. **限制词优先**：`limits` 里的每一条都是硬约束（例如"只读接口不点保存""不抓患者姓名"），与 `prompt` 冲突时**以 limits 为准**并说明；`notes` 里的接口地址、反爬提醒先读再动手。
6. 按 `prompt` 约定的格式输出。

### 测试任务（用户说「测试 xxx 任务」）
逐个 `navigate_page` 打开 `urls`，取首屏快照报告加载结果与标题，**不执行抓取**；带登录的任务顺便报告登录态是否有效。

### 新建/修改任务
`upsert_scrape_task` 一次传齐。`prompt` 质量决定抓取质量——帮用户把"等什么加载完成、抓哪些字段、翻页规则、输出格式"写具体；`limits` 用短句、一条一个约束。工具返回 `isError` 时把 `error` 原文转述给用户（例如缺 prompt、指向了不存在的连接方案）。

## 第二层：连接方案（换浏览器/换端口时才动）

`mode` 决定渲染出的配置，**空值字段一律不写**（工具已按规则处理，你只需按模式给字段）：

| mode | 渲染出的键 | 说明 |
|---|---|---|
| `launch` | `executablePath`（或 `channel`）、`userDataDir`、`isolated`、`headless`、`viewport`、`proxyServer`、`chromeArg`、`acceptInsecureCerts` | MCP 自己拉起浏览器；`viewport` 写成 `1280x720` 形式 |
| `browserUrl` | 只写 `browserUrl` | 连已运行的 Chrome；只给 `debugPort` 时自动拼 `http://127.0.0.1:<port>` |
| `wsEndpoint` | 只写 `wsEndpoint` | 端点取自 `http://127.0.0.1:9222/json/version` 的 `webSocketDebuggerUrl` |

不要发明清单之外的键。宿主 MCP 入口命令行里的参数**优先级高于**配置文件，入口里已有的 `--memoryDebugging` 之类保持不动。

### 切换流程
1. `list_chrome_profiles` 看现有方案与当前 active（没有目标方案就先 `upsert_chrome_profile`）。
2. `activate_chrome_profile({name})`：更新 active + 完整覆盖渲染激活配置（返回 `renderedConfig` 与备份路径）。先用 `dryRun: true` 预览也可以。
3. 把 `reload.needsReload` 告诉用户：需要在 Qoder 执行 **`/mcp reload`**；`browserUrl`/`wsEndpoint` 模式还要先按 `chrome_debug_launch_command` 给出的完整命令启动 Chrome。用户确认生效后调 `mark_reloaded`。
4. 重载后用一句"打开 example.com"验证。

### 免 reload 的换浏览器方式
把激活方案设成固定端口的 `browserUrl`（如 `debugPort: 9222`）后，换浏览器只需在同一端口起新的 Chrome，配置内容不变 → 不需要 reload。`chrome_debug_launch_command({name})` 会给出命令、`/json/version` 探测地址和风险提醒（Chrome 136+ 禁止默认用户目录开调试端口；启动前要关干净所有 Chrome；调试端口开着时本机任何程序都能控制该浏览器，别登录敏感站点）。

## 安全与边界
- chrome-devtools-mcp 能读取浏览器里的任何数据（Cookie、登录态、页面内容）。涉及登录账号、支付等敏感操作先向用户确认。
- 任务表里的密码是**明文本地文件**（`dataHome/chrome/scrape-tasks.json`）：回复中永不复述原文；提醒用户不要把该目录提交仓库/传网盘。
- 抓数据遵守目标网站服务条款与 robots 约定；遇到验证码/反爬墙就停下来问用户，不要硬绕。

## 排错速查

| 现象 | 处理 |
|---|---|
| `/mcp reload` 后行为没变 | `get_environment` 确认 `chromeConfigPath` 与宿主 MCP 入口 `--config` 指向的是**同一个文件**；检查入口命令行是否覆盖了同名配置（CLI 优先） |
| browserUrl 连不上 | 让用户访问 `http://127.0.0.1:<port>/json/version`；有 JSON = 端口正常，问题在配置；无 JSON = Chrome 没带调试端口启动（多为没关干净旧 Chrome 或用了默认 user-data-dir） |
| launch 模式找不到 Chrome | 核对 `executablePath`；本机 Chrome 常在 `AppData\Local\Google\Chrome\Application`，Program Files 扫描类工具会找不到；或改用 `channel` |
| JSON 改坏了 | `dataHome/backups/` 有历史副本；登记表必须保持合法 JSON，修不了就回滚最近可用版本（回滚前先问用户） |
| 面板显示 needsReload 一直为真 | 用户可能真没 reload；确认后调 `mark_reloaded` |
