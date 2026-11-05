# 接进宿主 Agent

`mcp-hub` / `db-manager` 就是两个标准 **stdio MCP 服务**，任何能启动 stdio MCP 的宿主都能用。差别只在两件事：**谁去改宿主配置**、**Agent 怎么知道该用这些工具**。

## 通用两步

1. 注册服务（`command` 用 `node` 或宿主提供的 Node 运行时，`args` 指向 `src/*.mjs` 的绝对路径）。
2. 设 `MCP_HOST_SETTINGS_PATH` 指向**宿主自己那份含 `mcpServers` 的 JSON**。面板的「连接一览」和 `add_mcp_server` 等工具读写的是它；不设则回落到自动探测 Qoder 的位置。

宿主配置文件的结构要求只有一条：顶层有 `mcpServers` 对象。Qoder、Claude Desktop、Cursor 都满足。

## Qoder（作为插件）

仓库根就是插件根。除了注册服务，还会带上 `skills/` 里的三个 SKILL.md，所以会话里说「管理 MCP 连接」就能直接拉起面板。

- 服务声明：[`.mcp.json`](../.mcp.json)，用 `${QODER_PLUGIN_ROOT}` / `${QODER_NODE_RUNTIME}` 占位符
- 登记：`~/.qoder/plugins/installed_plugins_v2.json` + `~/.qoder/settings.json` 的 `enabledPlugins`
- 宿主配置路径：`~/.qoder/settings.json`（自动探测到，不用设环境变量）
- 改完 `mcpServers` 或 Chrome 方案要 `/mcp reload`

## Claude Desktop

配置文件在 `claude_desktop_config.json`（macOS：`~/Library/Application Support/Claude/`；Windows：`%APPDATA%\Claude\`）。

```jsonc
{
  "mcpServers": {
    "mcp-hub": {
      "command": "node",
      "args": ["C:/path/to/mcp-manager/src/hub-server.mjs"],
      "env": { "MCP_HOST_SETTINGS_PATH": "C:/Users/you/AppData/Roaming/Claude/claude_desktop_config.json" }
    }
  }
}
```

注意：让 `MCP_HOST_SETTINGS_PATH` 指向 Claude 自己的配置文件，`add_mcp_server` 就会把新 MCP 写进这份文件；写前会备份到数据目录的 `backups/`。Claude Desktop 没有插件/skill 机制 → 把 [`agent/AGENTS.md`](../agent/AGENTS.md) 贴进项目说明或自定义指令。

## Cursor

`~/.cursor/mcp.json`（或项目内 `.cursor/mcp.json`），结构同样是 `mcpServers`。见 [`examples/mcp-clients/cursor.mcp.json`](../examples/mcp-clients/cursor.mcp.json)。

## 自研 / 其他 Agent

只要满足：
- 能启动 stdio 进程并按 JSON-RPC 走 `initialize` → `tools/list` → `tools/call`（协议版本支持 `2024-11-05` / `2025-03-26` / `2025-06-18`）；
- 有一份含 `mcpServers` 的 JSON 供 `MCP_HOST_SETTINGS_PATH` 指；
- 把 `agent/AGENTS.md` 的内容放进系统提示词。

## 工具清单（mcp-hub，30 个）

| 组 | 工具 |
|---|---|
| 环境/快照 | `get_environment` `get_snapshot` `get_reload_state` `mark_reloaded` |
| MCP 服务 | `list_mcp_servers` `add_mcp_server` `update_mcp_server` `remove_mcp_server` |
| Chrome 方案 | `list_chrome_profiles` `upsert_chrome_profile` `remove_chrome_profile` `activate_chrome_profile` `chrome_debug_launch_command` |
| 抓取任务 | `list_scrape_tasks` `upsert_scrape_task` `remove_scrape_task` |
| 数据库 | `list_db_connections` |
| 适配器 | `list_adapters` `scaffold_adapter` `update_adapter` `delete_adapter` `upsert_adapter_entry` `remove_adapter_entry` `activate_adapter_entry` `test_adapter_entry` `dismiss_adapter_server` |
| 面板 | `start_panel` `panel_status` `stop_panel` |
| 迁移 | `import_legacy_files` |

数据库的实际查询在 `db-manager` 那侧（`add_connection` / `test_connection` / `mysql_query` 等 7 个工具）。

## 换机器要注意的

- Node ≥ 18；`npm install` 装 `mysql2`（不装的话面板/工具的"测试连接"和 `db-manager` 会报找不到模块，其余功能不受影响）。
- 数据目录换机器直接整个拷走即可（`backups/` 可以不带）。
- Windows / macOS / Linux 都用 `path.join`，没有硬编码分隔符；`chrome_debug_launch_command` 只把方案里的 `executablePath` 原样拼进命令，跨平台时记得在方案里填本机路径。
