# PiDeck 集成（宿主插件面板）

> 面向对象：把 mcp-manager 当「桌面应用」用的 PiDeck 用户；也面向想读懂面板↔API 边界的人。

## 1. 为什么要这个入口

旧路径的三个痛点：面板要经 Agent 会话 `start_panel` 拉起、端口随机、每次跨会话丢上下文。
新路径：`npm run api` 常驻固定端口（8737），PiDeck 侧装一个宿主插件面板，**打开即连**。

## 2. 边界（谁做什么）

| 部件 | 位置 | 职责 | 做不到/不做 |
|---|---|---|---|
| `pideck-plugin/` | PiDeck 沙箱 webview | 渲染、发请求（仅 `127.0.0.1:8737`）、令牌存插件 storage | 不能读写文件、起进程、直连网络——一切副作用走 API |
| `src/api-server.mjs` | 你自己的 Node 进程 | 读写登记表/宿主配置、执行探活、跑适配器引擎 | 不监听任何非回环地址；不联网 |
| `src/actions.mjs` | 共用业务层 | 动作表单源：panel / api / （未来 hub 工具）同一套规则 | — |

## 3. API 一览（PiDeck network.request 语义）

- `GET /api/health`：免令牌。面板用它点亮状态点。
- `GET /api/snapshot`：全量视图（servers 含 `enabled/url/envKeys`、adapters、reload、host 候选）。响应硬上限 1MiB，超限自动瘦身（`_slimmed` 标记）。
- `POST /api/action/<name>`：动作表见 `src/actions.mjs`。面板用到的：
  `mcp/add|update|remove|enable|disable|probe|import-json`、
  `adapter/scaffold|dismiss|restore|delete|entry-upsert|entry-remove|entry-activate|entry-test`、
  `host/candidates|host/use`、`reload/mark`。
- 鉴权：`x-panel-token` 头（或 `?token=`）。令牌 = `--token` / 环境变量 `MCP_API_TOKEN` /
  自动生成的 `~/.mcp-manager/api-token.json`。`--no-token` 关闭鉴权（本机任何进程可改配置，风险自担）。

## 4. 安装与授权

1. 启动后台（二选一）：
   - **自动（推荐）**：双击 `scripts/install-pi-extension.cmd` 把 `pi-extension/mcp-api-autostart.ts`
     装进 `~/.pi/agent/extensions/`。之后每次 pi / PiDeck 会话启动，扩展会探活 8737、
     不在则 detached spawn；会话内 `/mcp-api status|start|stop` 手动管理。仓库位置解析：
     `MCP_MANAGER_REPO` → `~/.mcp-manager/repo.txt` → 内置候选。
   - **手动**：`npm run api`（可选 `--port`、`--idle 240`、`--no-token`）；停止 `npm run api:stop`。
     重复启动会静默合并（新进程检测到同端口是自己 → 自动退出）；端口被其它程序占用会明确报错并提示换端口。
2. PiDeck → 设置 → PiDeck 插件 →「从文件夹安装…」选 `pideck-plugin/` → 重新扫描 → 授权并启用。
3. 打开「MCP 管理台」→ 设置页粘贴 `api-token.json` 里的 token → 保存（自动重连）。
4. 之后日常：连接一览 → 测试（真跑 initialize+tools/list）/ 停用·启用（热切换，写
   `_disabledMcpServers`，配置不丢）/ 编辑 / 删除（两步确认）/ 生成配置界面（schema 驱动表单）。
   顶部横幅提示「有改动需宿主 reload」，重载后点「我已重载」对齐指纹。

## 5. 改端口 / 改权限

`network.localPorts` 是清单的一部分：改 API 端口必须同步改 `pideck-plugin.json`，
再「重新扫描 → 授权并启用」（内容 sha256 变化，旧授权失效）。

## 6. 常见错误对照

| 现象 | 原因 | 处理 |
|---|---|---|
| 红点「服务未启动」 | api-server 没跑 / 端口不对 | 装 pi 扩展自启，或 `npm run api`；`curl.exe http://127.0.0.1:8737/api/health` |
| 重复启动没反应 | 同端口已有实例，新进程静默退出 | 正常行为，无需处理 |
| 「端口被其它程序占用」 | 非本 API 占了 8737 | `--port 8748` 换端口 + 同步改插件清单 localPorts 重新授权 |
| 403 token 不匹配 | 没配令牌或服务端重启换了随机令牌 | 重取 `~/.mcp-manager/api-token.json` 粘贴到设置 |
| `network-address-denied` | 清单只授权 8737 却访问别的地址/端口 | 对齐端口并重新授权 |
| 探活「initialize 超时」 | 首次 npx 下载慢 / 启动即崩 | 重试；看返回的 stderrTail 与 hint |
| 探活 ENOENT | Windows 下 `npx`/`uvx` 裸名 | 面板里写 `npx.cmd`（API 也会自动补 `.cmd`，PATH 里没有就得给绝对路径） |
| `snapshot-too-large`（瘦身后仍超） | 登记表极大 | 用浏览器面板或清理旧条目 |

## 7. 与旧入口的关系

`panel-server`（随机端口+令牌+空闲退出）与 mcp-hub 的 30 个会话工具**保持不变**，
三者共用 `actions/registry/adapters` 同一份数据：面板改了，会话里立刻能看到；反之亦然。
