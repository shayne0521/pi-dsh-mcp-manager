# 适配器 schema

面板不认识任何具体的 MCP，它只认识**适配器描述文件**。新增一个 MCP 的连接方案 = 加一份 JSON 描述文件，前端代码一行都不用动。

## 文件

放在数据目录的 `adapters/` 下，两份：

```
<数据目录>/adapters/<name>.adapter.json    描述：填哪些字段、表格显示哪些列、能不能测
<数据目录>/adapters/<name>.entries.json    条目：实际的连接登记表
```

`<name>` 会被 `safeFileKey()` 清洗（保留字母数字下划线、中文、点和短横），所以 `GitHub` → `GitHub`，带空格的名称会退化成下划线。

## 描述文件字段

| 键 | 含义 |
|---|---|
| `name` | 适配器名，同时是文件名与 UI 分组标题的键 |
| `title` | 面板里这一区的标题 |
| `description` | 标题下的一行说明 |
| `mcpServer` | 关联的 MCP 服务名（决定它出现在哪个服务下面、是否算"已接管"） |
| `engine` | `json` / `mysql2` / `chrome-render`，见 [架构](architecture.md#三种引擎) |
| `hotReload` | `true` → 改完即时生效；`false` → 面板提示需要 `/mcp reload` |
| `status` | `draft`（脚手架生成的，界面显示琥珀色"还是草稿"）/ `ready` |
| `store` | 条目文件路径；不写则默认同目录 `<name>.entries.json` |
| `collection` | 条目文件里放条目的数组键名（内置 mysql 用 `connections`，脚手架默认 `entries`） |
| `activeField` | 哪个布尔字段表示"当前活动"（填了就有「设为活动」按钮） |
| `unique` | 按哪个字段去重与定位（一般是 `name`） |
| `testable` | 是否显示「测试连接」按钮 |
| `listFields` | 表格里按顺序展示哪些列 |
| `fields` | 表单字段清单，见下 |
| `warnings` | 打开该区时提示的字符串数组 |
| `readonlyFromOutside` | 内置适配器保护位：外部工具不直接改它 |

## 字段（`fields[]`）

```jsonc
{
  "key": "password",          // 存进条目的键名，同时决定 DOM id
  "label": "密码 *",           // 界面文案；* 由 required 自动加，也可写进 label
  "type": "password",         // string(默认) | number | boolean | password | textarea | select
  "required": true,
  "placeholder": "只读账号",
  "default": 3306,            // number/string 用；boolean 用 false
  "hint": "只写盘，界面与接口都不回显原文",
  "writeOnly": true,          // 永不下发原文，读取时变 ******
  "options": ["", "launch", "browserUrl"]   // type=select 时用
}
```

`writeOnly` / `type: password` 的字段：接口和面板永远回 `******`；**编辑时留空＝保留已存的那份**，不会被空串覆盖。

## 引擎行为

- `json`：条目只写进 `entries.json`。要真正生效，得由 Agent 把条目接进那个 MCP（改它的 `args`/`env`，或渲染成它自己的 config 文件）——这一步是判断活，交给会话，面板不做。
- `mysql2`：`testable` 时真的建一次连接（`mysql2/promise`），返回 `ok / latencyMs / serverVersion / serverType`，并把错误翻译成中文提示（`ECONNREFUSED` → 地址或端口不通、`ER_ACCESS_DENIED_ERROR` → 账号密码或来源主机被拒…）。结果只重绘那一行的单元格，不会打断你正在填的表单。
- `chrome-render`：条目渲染成 chrome-devtools-mcp 的 `--config` 内容；Chrome 区保留专用 UI，因为字段随 `mode` 变化。

## 脚手架：面板上的「生成连接方案」

对未接管的 MCP 点这个按钮＝调 `scaffold_adapter`，它按启动参数猜一份草稿：

1. 基础三件套：`name` / `endpoint` / `description`；
2. `command + args` 里出现 `mysql|maria|postgres|redis|mongo|db|database` → 换成 `host/port/user/password/database` 字段组；
3. `args` 里有 `--config <path>` → `hotReload: false`，并在说明里点出"改完要 reload"；
4. 有 `envKeys` → 追加一个 `env_<KEY>` 字段；
5. `status: "draft"`，并**预创建条目文件**，所以点完立刻能在「连接明细」里看到这一区。

草稿只是能填，不代表能生效。补全接线由 Agent 做：

```
list_adapters                       → 看 status=draft 的有哪些
update_adapter                      → 定稿字段、engine、hotReload、status=ready
upsert_adapter_entry                → 录第一条连接
test_adapter_entry / activate_…     → 验证、设为活动
（需要时）update_mcp_server          → 把登记表路径写进那个 MCP 的 args/env
dismiss_adapter_server              → 这个 MCP 压根不需要连接方案，别再列出来
delete_adapter                      → 删掉自动生成的描述文件与登记表
```

## 一个完整例子

见 [`examples/adapters/webhook.adapter.json`](../examples/adapters/webhook.adapter.json) 与同目录的 `.entries.json`：一个通用「外部 API 端点」登记表，`engine: json`、`activeField: active`、`unique: name`。
