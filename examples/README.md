# examples

| 文件 | 用途 |
|---|---|
| [`env.example`](env.example) | 全部环境变量与含义，复制成自己的 `.env` 或填进宿主的 `mcpServers[].env` |
| `mcp-clients/generic-mcp-host.json` | 任何 stdio MCP 宿主的两个服务声明（把 `/ABS/PATH` 换掉） |
| `mcp-clients/claude-desktop.macos.json` / `.win.json` | Claude Desktop 配置片段，含指向自身配置文件的 `MCP_HOST_SETTINGS_PATH` |
| `mcp-clients/cursor.mcp.json` | Cursor `~/.cursor/mcp.json` 片段 |
| `adapters/webhook.adapter.json` + `.entries.json` | 一份可直接用的适配器样例（`engine: json`、带 `activeField`） |

Qoder 不需要这些片段：仓库根目录的 [`.mcp.json`](../.mcp.json) 就是插件的服务声明。

> 所有片段里的路径都是占位符。**别把带真实口令的登记表放进 examples/**——那是 `~/.mcp-manager/` 的事，`.gitignore` 已经拦了一道。
