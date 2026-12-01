# 文件清理清单（标注无用，由你确认后删除）

> 原则：PiDeck 面板 + 常驻 API 是主路线；Qoder 会话路线（mcp-hub 30 工具）保留可选；
> 旧 Web 面板路线已被 PiDeck 面板完全替代，标 🔴 的可删。

## ✅ 核心（勿删）

| 路径 | 作用 |
|---|---|
| `src/registry.mjs` | 数据层：宿主文件抽象（pi/DSH/Qoder 格式转换）、原子写盘+备份、迁移 |
| `src/adapters.mjs` | schema 驱动登记表、MySQL 连通测试、脚手架 |
| `src/actions.mjs` | 业务动作单源（panel/api 共用） |
| `src/mcp-probe.mjs` | MCP 探活引擎（stdio/HTTP/SSE） |
| `src/api-server.mjs` | 常驻 API（8737） |
| `pideck-plugin/` | PiDeck 面板包（安装源） |
| `pi-extension/mcp-api-autostart.ts` | pi 会话自启 API |
| `scripts/install-pi-extension.cmd` | 一键装自启扩展 |
| `scripts/check.mjs` | 回归自测 |
| `package.json` / `package-lock.json` / `node_modules/` | 入口与 mysql2 依赖 |
| `README.md` / `CHANGELOG.md` / `LICENSE` / `SECURITY.md` / `.gitignore` / `.editorconfig` / `.github/` | 仓库基础设施 |
| `docs/pideck-integration.md` / `docs/architecture.md` / `docs/adapter-schema.md` | 现行架构文档 |

## 🟡 可选：Qoder 会话路线（你还在 Qoder 里用 mcp-hub 工具就留）

| 路径 | 作用 | 删除影响 |
|---|---|---|
| `src/hub-server.mjs` | Qoder 会话 30 个 MCP 工具 | Qoder 里不能再自然语言管理连接 |
| `src/db-server.mjs` | Qoder 只读 SQL 服务 | Qoder 里不能跑只读 SQL（pi/DSH 不受影响） |
| `.mcp.json` / `.qoder-plugin/` | Qoder 插件声明 | 同上 |
| `skills/`（3 个 SKILL.md） | Qoder 侧技能 | 同上 |
| `agent/AGENTS.md` | 非 Qoder 宿主的会话使用说明 | 仅文档 |
| `docs/host-integration.md` | 各宿主接入差异 | 仅文档 |
| `examples/` | 配置片段样例 | 仅文档 |

## 🔴 已废弃（确认后可删）

| 路径 | 为什么无用 |
|---|---|
| `src/panel-server.mjs` | 旧随机端口 Web 面板服务，已被 api-server + PiDeck 面板替代。⚠️ 若保留 hub-server，其 `start_panel` 工具引用它——删它需同时接受该工具失效 |
| `src/panel/`（index.html / theme.css / app.js） | 旧 Web 面板前端，同上 |
| `scripts/dev-panel.mjs` | 旧面板启动脚本 |
| `docs/panel.md` | 旧面板文档 |
| `assets/mcp-connections.canvas.tsx` | Qoder Canvas 只读快照模板，PiDeck 面板已覆盖 |
| `CONTRIBUTING.md` | 面向旧仓库协作流程，个人项目可删 |
| `~/.qoder-mcp-manager/`（仓库外） | 旧数据目录，已自动迁移；含明文口令，确认新目录数据无误后删 |

## 删除后必做

1. `npm run check` 全过（check.mjs 里有旧面板冒烟段，删 panel-server 时需同步删该段——告诉我一声我来改）；
2. `package.json` 的 `panel` 脚本指向 dev-panel.mjs，删旧面板时一并删该脚本；
3. git 提交一次，标签不受影响。
