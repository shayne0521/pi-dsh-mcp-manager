# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [0.2.2-beta] - 2026-12-18

### 改进（配色护眼化）
- **暗色主题降刺眼**：底色由 `#16161b` 抬到 `#1b1c21`，正文 `#e8e8ee → #d5d5dd`，边框不透明度下调，语义色去饱和（绿 `#4ac67f → #82b992`、红 `#f0736a → #d78d85`）
- **终端风去荧光**：强调色由荧光绿 `#46d68f` 换为鼠尾草绿 `#8ac5a4`，底色 `#10151b → #171c22`，文字 `#dbe6f0 → #ccd6de`，按钮文字改用 `--mm-accent-fg` 深字，不再大面积亮绿
- **新增「护眼暖调」主题**：米黄纸底 `#f2ecdd` + 橄榄绿强调 `#6f8460`，低饱和低对比，适合长时间阅读；字重微补偿保证可读
- 主按钮文字色抽为 `--mm-accent-fg` 变量，各主题各自定义，避免亮底白字/暗底黑字

## [0.2.1-beta] - 2026-12-02

### 新增
- **数据库连接行“激活/关闭”直接关联宿主 MCP 开关**：点“激活”→ 当前读写目标宿主配置里对应 MySQL 服务的 `enabled` 打开；点“关闭”→ 关闭；按钮随真实开关状态切换（已启用显示“关闭”）
- **按目标宿主挂钩**：当前目标=pi 只改 `~/.pi/agent/mcp.json`，目标=DSH 只改 `~/.dsh/storages/mcp_connector.json`，互不影响
- 条目行增加宿主开关徽章（已启用/已关闭/未同步到宿主）
- 新同步条目默认关闭，仅登记表 active 那一条默认开启；点“激活”才打开

### 修复
- `db/sync-target` prune 循环在宿主里存在无 env 服务（如 chrome-devtools）时报 `MYSQL_HOST` 错
- 面板 `shortPath` 支持自定义截断长度

## [0.2.0-beta] - 2026-12-02

### 改进（界面视觉与空态）
- **空态组件**：控制台/连接明细/连接一览在无数据时显示图标+标题+引导+一键动作（去设置/去新增/去一览），替代原来的“—”占位
- **视觉层级**：卡片微阴影与悬停提亮、表头吸顶、状态徽章统一描边、左栏当前项内描边
- **可达性**：按钮/输入/页签/胶囊焦点环；输入聚焦边框；`prefers-reduced-motion` 关闭动效
- **滚动条**：日志/表格滚动条与主题同色

## [0.1.0-beta] - 2026-11-27

### 版本重置说明
- 界面与交互仍属早期阶段，不足以称 1.0 正式版；**公开版本号重置为 `0.1.0-beta`**（package.json / 插件清单 / API 同步）。
- 下方 1.0–1.4 条目保留为**内部开发里程碑**（功能演进记录），不再作为对外发布版本；后续对外版本从 0.1.x 起走。
- 仓库已绑定并推送：https://github.com/shayne0521/pi-dsh-mcp-manager（PiDeck 「从 GitHub 安装」填 `/tree/main/pideck-plugin`）。

### 待完善（beta 已知不足）
- 面板视觉/信息密度较粗，主题与详情展开体验待打磨；错误态/空态文案待细化；后续按 0.1.x 迭代。

## [1.4.0] - 2026-11-27

### 新增（可分发到其他电脑）
- **MySQL MCP 服务端可移植**：`mysqlServerSpec()` 优先级 env `MCP_MYSQL_SERVER_PATH`（本地源码）→ 本机兑底源码→ **`npx -y @benborla29/mcp-server-mysql`**（其它机器自动拉包）；去掉同步生成条目里的本机路径硬编码；sync 结果带 `mysqlSource` 标明来源
- **一键部署脚本**：`scripts/setup.cmd`（Windows）/ `scripts/setup.sh`（macOS/Linux）——npm install + 装 pi 自启扩展 + 写 repo.txt + 起 API
- README 新增「分发到其他电脑」：GitHub 安装（`<repo>/tree/main/pideck-plugin`）/ 离线 zip 两条路径

### 说明
- MySQL MCP 出处：GitHub **benborla/mcp-server-mysql**（npm `@benborla29/mcp-server-mysql`，本机 v2.0.9）
- 面板只是前端；分发需整仓 + setup，对方机器需 Node18+/PiDeck/pi或DSH；数据库口令不随仓库走，对方自填

## [1.3.0] - 2026-11-27

### 变更（架构收敛：只针对 pi / DSH）
- 候选宿主与默认目标只留 **pi（mcp.json）+ DSH（mcp_connector.json）**；移除 Qoder/Claude/Cursor/Windsurf 候选与 Qoder 插件自带 MCP 扫描；默认目标改为 pi mcp.json；hostConfigOverride 必须在候选内（防止指向已移除宿主）
- **删除 Qoder 会话路线与旧 Web 面板**：hub-server / db-server / panel-server / src/panel / dev-panel / .mcp.json / .qoder-plugin / skills / agent / assets / docs(panel,host-integration) / examples/mcp-clients；package.json 去掉 panel/hub/db 脚本；check.mjs 重写为纯 API 冒烟
- scanSources 去掉“插件清单”来源；面板/README/CLEANUP 文案收敛为 pi+DSH

### 实测
- 真实候选仅 Pi/DSH；hosts/scan 两组；回归全部通过

## [1.2.0] - 2026-11-27

### 新增
- **通用 pi/DSH 支持**：宿主文件抽象（readHostConfigAt/writeHostConfigAt）——DSH `~/.dsh/storages/mcp_connector.json` 按 connectionRecordSchema 读写（kind:json、transport stdio/streamable-http、serverName 工具前缀），只动非 OAuth 连接，目录/授权/快照表原样保留；DSH 进候选与扫描，启停用 enabled 旗标
- **自动同步跟随当前读写目标**：db/sync-target（默认当前目标，targetPath 可指定）；db/sync-pi 保留为显式 pi 别名；面板按钮/开关文案改「当前目标」
- README 重写为通用 pi/DSH 教程；新增 CLEANUP.md 文件清理清单（核心/可选/废弃三档）

### 实测
- 目标=DSH：增条目→自动写入 connectionRecord；停用→enabled:false；删条目→孤儿清除且 catalog/grants 完好；切回 pi 同步不受影响

## [1.1.0] - 2026-11-05

### 新增
- **pi 真实配置桥接**：数据库登记表一键同步成 pi 的 `mysql-*` 服务（`db/sync-pi`，面板「数据库连接→同步到 pi」）；把当前读写目标宿主的 mcpServers 导入 pi（`pi/apply-host`，总览 Pi 组→「导入当前目标到 pi」）。同 host+port 认旧条目更新、pi 自己的 enabled 开关优先、写前自动备份；新增行自动带全套只读开关（ALLOW_* 全 false）
- **旧数据目录自动迁移**：首次启动时把 `~/.qoder-mcp-manager` 里的数据库/浏览器/抓取任务/适配器登记表自动复制进 `~/.mcp-manager`（只补空不盖已有，幂等）；升级后不再“连接凭空消失”
- **pi 扩展自动拉起 API**（`pi-extension/mcp-api-autostart.ts`）：每次 pi 会话启动时探活 8737，不在则 detached spawn；`scripts/install-pi-extension.cmd` 一键安装；会话内 `/mcp-api status|start|stop` 手动管理；仓库路径解析 env `MCP_MANAGER_REPO` → `~/.mcp-manager/repo.txt` → 内置候选
- `npm run api:stop`（`--stop`）：读 api-ready.json 向运行中的实例发送停止
- 端口冲突自愈：重复启动检测到同端口是自己 → 静默退出；被其它程序占用 → 明确提示换端口
- 面板 UI 重做（对齐旧 Web 面板层级）：控制台（需要处理项 + 各域摘要）/ 连接明细（浏览器方案、抓取任务、每个连接方案适配器都是独立子页，表格 + 行内表单增删改）/ 连接一览（表格化：来源/类型/启动方式/操作，探活结果行内展开）；全局搜索框；扫描来源卡片（存在/缺失 + 找不到预期 MCP 的排查指引）
- 外观主题新增「终端风（类 pi）」；暗色主题改为蓝灰分层不再死黑；主题持久化
- snapshot 新增 `api.scan`（扫描源清单）；一对多：每个 MCP 下属条目（浏览器方案/数据库/仓库等）在连接明细里展开管理

### 变更
- 删除类按钮改为两步确认（首次点击变「确认删除?」，4 秒内二次点击才执行），不再依赖 window.confirm
- 离线引导卡同时给出手动启动与 pi 扩展自启两条命令

## [1.0.0] - 2026-11-05

> 首个正式发布：从本版本起按语义化版本走 1.x；此前的 1.2–1.4 是 Qoder 插件时代的内部演进记录，保留在下方便于回溯。

### 新增
- **PiDeck 宿主插件包 `pideck-plugin/`**：桌面端内直接打开的 MCP 管理面板（扫描/探活/热启停/表单化增删/schema 驱动配置界面）；只申请 `network.local` 权限，固定访问 `127.0.0.1:8737`，打开即连不再需要起 web 端/问 Agent
- `src/api-server.mjs`：固定端口（默认 8737）常驻 API，token 可选（缺省自动生成到 `~/.mcp-manager/api-token.json`），默认不自动退出；同时保留传统浏览器面板
- `src/mcp-probe.mjs`：MCP 探活引擎，stdio（spawn + 换行分隔 JSON-RPC initialize/tools/list）、Streamable HTTP（含 mcp-session-id）、旧版 HTTP+SSE 三种传输；结果裁剪到宿主 1MiB 预算内，失败返 error+hint
- `src/actions.mjs`：panel / api 共用的业务动作表；新动作 `mcp/probe`、`mcp/enable`、`mcp/disable`（启停存 `_disabledMcpServers`，不丢配置）、`mcp/import-json`、`host/candidates`、`host/use`（宿主配置文件热切换）、`reload/state`、`snapshot`
- `registry`：候选宿主扫描（Qoder/Claude Desktop/Claude Code/Cursor/Windsurf/Pi）；`hostConfigOverride` 优先级最高；`collectServers` 带 `enabled/url/headerKeys`；reload 指纹纳入停用表
- `npm run api`；`npm run check` 新增 API 冒烟：真实 stdio 探活（fixture MCP 握手拿工具表）、enable/disable 往返、JSON 导入、候选扫描

### 变更
- `panel-server.mjs` 改为复用 `actions.mjs`（行为不变，代码单源）；`MCP_HOST_SETTINGS_PATH` 不再是宿主选择的唯一途径
- 面板/API 响应限制对齐 PiDeck 宿主插件预算：POST ≤256KiB、响应 ≤1MiB（snapshot 超限自动瘦身）

## [1.4.0] - 2026-10-19

### 变更
- 面板四个编辑表单从 `<details>` 折叠改成原生 `<dialog>` 模态：`Esc` / 「关闭 ✕」/「取消」三条退出路径，焦点自动落在第一个字段并锁在层内，打开时背景滚动锁定（`body:has(dialog[open])`）
- 删除类操作从 `confirm()` 换成同层的 promise 版 `ask()`（`#ask`），确认按钮用危险色，取消与 `Esc` 都走 reject 分支
- 表头改为 `position: sticky` 贴住视口顶部（配合 `border-collapse: separate` + `inset box-shadow` 画出下边框，避免合并边框在 sticky 下消失）

## [1.3.0] - 2026-10-19

### 新增
- 仓库化打包：`runtime/` 改名 `src/`，根目录补 `package.json`、`.gitignore`、`.editorconfig`、`LICENSE`(MIT)、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md`
- `docs/`：架构、宿主接入、适配器 schema、面板说明四篇
- `examples/`：`env.example` + Qoder/Claude Desktop/Cursor/通用宿主的 `mcpServers` 片段 + 一份可直接抄的适配器样例
- `agent/AGENTS.md`：给非 Qoder 宿主的等价使用说明（含四条硬性安全规则）
- `.github/`：issue/PR 模板与 CI（`node --check` + `npm run check`，Node 18/20/22）
- `npm run db` 起 `db-manager`；`scripts/check.mjs` 的口令检查改成通用扫描（递归找 `password|secret|token|api_key` 字段），不再依赖某台机器的真实口令

### 变更
- 数据目录默认从 `~/.qoder-mcp-manager` 改为 **`~/.mcp-manager`**；仍可用 `MCP_MANAGER_HOME` 指回旧目录
- 宿主配置路径新增 **`MCP_HOST_SETTINGS_PATH`**（`QODER_SETTINGS_PATH` 降级为别名），非 Qoder 宿主必须显式设置
- 面板与工具描述里的 "Qoder" 措辞改成宿主中立说法；`.mcp.json` 的 `MCP_HUB_BUILD` 升到 `2026-10-19-generic`
- `node_modules` 不再随包分发，改为 `npm install` 装 `mysql2`

## [1.2.0] - 2026-10-16

### 新增
- 面板前端拆成独立 `index.html` / `theme.css` / `app.js`，服务端每次请求重读文件（改 UI 刷新即生效）
- 三视图信息架构：控制台 / 连接明细 / 连接一览，控制台行内「编辑」跳转并高亮对应行
- 根 `package.json` + `npm run panel|hub|check`、`scripts/dev-panel.mjs`、`scripts/check.mjs`
- 深浅双主题 + 台头切换；主题记进 `state.json.panelTheme`，换端口也不丢

### 修复
- 跳转高亮误命中隐藏视图里的同 `data-stamp` 行
- 测试结果重绘整页导致表单输入丢失（改为只重绘该行单元格）
- 7 个表单控件缺 `for=`，控制台报可访问性问题

## [1.1.0] - 2026-10-16

### 新增
- **适配器层**：面板由 schema 驱动。`scaffold_adapter` 按未接管 MCP 的 `command/args/env` 生成草稿表单与登记表，新增 MCP 不再改 UI 代码
- 数据库连接区支持面板内**真实测试连接**（返回耗时与 MySQL/MariaDB 版本）
- `get_snapshot`、`start_panel` / `panel_status` / `stop_panel`，hub 工具扩到 30 个

## [1.0.0] - 2026-10-15

### 新增
- 把 `chrome-devtools-manager` 与 `mysql-db-manager` 两个 skill 做成插件：`mcp-hub`（零依赖）+ `db-manager`
- 登记表数据层（`registry.mjs`）：原子写盘、写前备份、Chrome 配置渲染、reload 指纹
- 本地可写 Web 面板（127.0.0.1 + 令牌 + 空闲自动退出）
- 三个 SKILL.md 与 Canvas 只读快照模板
