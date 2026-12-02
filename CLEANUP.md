# 文件清单（v1.2.0 起只针对 pi / DSH）

> Qoder 会话路线与旧 Web 面板已在 v1.2.0 移除（与预期架构不符）。下面是当前仓库的全部有效文件。

## ✅ 核心（勿删）

| 路径 | 作用 |
|---|---|
| `src/registry.mjs` | 数据层：pi/DSH 宿主文件抽象与格式转换、原子写盘+备份、旧目录迁移 |
| `src/adapters.mjs` | schema 驱动登记表、MySQL 连通测试、脚手架 |
| `src/actions.mjs` | 业务动作单源（API 共用） |
| `src/mcp-probe.mjs` | MCP 探活引擎（stdio/HTTP/SSE） |
| `src/api-server.mjs` | 常驻 API（8737） |
| `pideck-plugin/` | PiDeck 面板包（安装源） |
| `pi-extension/mcp-api-autostart.ts` | pi 会话自启 API |
| `scripts/install-pi-extension.cmd` | 一键装自启扩展 |
| `scripts/setup.cmd` / `scripts/setup.sh` | 新电脑一键部署（依赖+扩展+API） |
| `scripts/check.mjs` | 回归自测 |
| `package.json` / `package-lock.json` / `node_modules/` | 入口与 mysql2 依赖 |
| `README.md` / `CHANGELOG.md` / `LICENSE` / `SECURITY.md` / `.gitignore` / `.editorconfig` / `.github/` | 仓库基础设施 |
| `docs/pideck-integration.md` / `docs/architecture.md` / `docs/adapter-schema.md` | 现行架构文档 |
| `examples/env.example` / `examples/adapters/` | 环境变量与适配器样例 |

## 🗑️ 已在 v1.2.0 删除（Qoder 路线 / 旧 Web 面板）

`src/hub-server.mjs`、`src/db-server.mjs`、`src/panel-server.mjs`、`src/panel/`、
`scripts/dev-panel.mjs`、`.mcp.json`、`.qoder-plugin/`、`skills/`、`agent/`、`assets/`、
`docs/panel.md`、`docs/host-integration.md`、`examples/mcp-clients/`。

`package.json` 的 `panel` / `hub` / `db` 脚本一并移除；`check.mjs` 的旧面板冒烟段已删。

## 仍可手动清理（仓库外，含明文口令，确认新数据无误后删）

- `~/.qoder-mcp-manager/`：旧数据目录，已自动迁移到 `~/.mcp-manager/`。

## 删除后必做

`npm run check` 全过 → git 提交。
