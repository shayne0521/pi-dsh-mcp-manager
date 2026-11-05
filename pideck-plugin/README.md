# PiDeck 宿主插件 · MCP 管理台（pideck-plugin/）

PiDeck 桌面端内直接打开的 MCP 连接管理面板：扫描各 Agent 宿主配置里的 MCP、探活测试、
热启停切换、表单化增删改、schema 驱动的「连接方案」配置界面。**打开即连，不经过 Agent 会话。**

## 架构

```
PiDeck（宿主插件面板） ── network.request ──▶ 127.0.0.1:8737（mcp-manager API，常驻）
                                                    │ 读写登记表与宿主 mcpServers
                                                    │ spawn/HTTP 探活被管理的 MCP
                                                    ▼
                                  ~/.mcp-manager/**（数据目录）+ 宿主配置文件
```

- 面板是纯静态 HTML/CSS/JS，跑在 PiDeck 沙箱里，只被允许访问 `127.0.0.1:8737`
  （manifest 里 `network.local` + `localPorts: [8737]`，无任何其它权限）。
- 真正的读写/探活由本仓库 `src/api-server.mjs` 完成（Node 进程，你自己启动，见下）。

## 使用步骤

1. **让 API 常驻（二选一）**：
   - 推荐·自动：双击 `scripts/install-pi-extension.cmd` 装 pi 扩展。之后每次 pi / PiDeck 会话
     启动都会自动确保 8737 在跑；会话里 `/mcp-api status|start|stop` 可手动管理。
   - 手动：
     ```bash
     cd <本仓库>
     npm run api            # 默认端口 8737；令牌自动生成到 ~/.mcp-manager/api-token.json
     npm run api:stop       # 从另一个终端停掉运行中的实例
     ```
     重复启动会静默合并（同端口已有实例 → 新进程自动退出）；端口被其它程序占用会明确提示。
   想开机自启（Windows）：任务计划程序 → 新建任务 → 操作填
   `node <仓库绝对路径>/src/api-server.mjs`，触发器选「登录时」。
2. **安装面板**：PiDeck → 设置 → PiDeck 插件 →「从文件夹安装…」选择本 `pideck-plugin` 目录
   →「重新扫描」→「授权并启用」。
3. **打开「MCP 管理台」面板**，第一次进「设置」把 `~/.mcp-manager/api-token.json` 里的
   `token` 粘贴进去保存（服务端用 `--no-token` 启动时可跳过这步）。
4. 之后：「连接一览」里对任意 MCP 点「测试」直接看握手结果与工具列表；点「生成配置界面」
   会在「连接明细」里按该 MCP 的参数/环境推断出一份表单（adapter schema），填条目即时生效。
5. 界面结构：左栏三视图—控制台（需要处理项 + 各域摘要）/ 连接明细（浏览器方案、抓取任务、
   数据库、每个连接方案各占一个子页，一个 MCP 多条连接逐行管理）/ 连接一览（表格 + 行内探活）；
   顶部搜索框对明细与一览生效；「设置」里可切换外观（跟随/亮/暗/终端风）。

## 改端口

改 `src/api-server.mjs` 默认端口后，要同步改本目录 `pideck-plugin.json` 的
`network.localPorts`，并在 PiDeck 里「重新扫描 → 授权并启用」（内容变化旧授权失效）。

## 隐私

面板只连本机 127.0.0.1:8737，不访问外部网络。API 会按你的操作启动/调用被管理的 MCP
进程（探活测试）并写宿主配置文件（写前自动备份到 `~/.mcp-manager/backups/`）。
令牌在插件 storage 里为明文存储——storage 不是密钥保险箱，请把整台机器视为信任边界。
