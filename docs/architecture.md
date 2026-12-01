# 架构（v1.3.0：只针对 pi / DSH）

## 一句话

**配置不写在代码里，写在登记表里；代码只是登记表的读写规则和渲染器。**

服务每次调用都重读 JSON，改完就生效，不需要重启进程或重新编译。

## 组件

```
PiDeck 面板（沙箱 webview，仅允许 127.0.0.1:8737）
        │ window.pideck.network.request
        ▼
src/api-server.mjs（常驻 API，npm run api / pi 扩展自启）
        │ 调 actions.mjs（业务动作单源）
        ▼
src/registry.mjs + src/adapters.mjs（数据层）
        ├─▶ 当前读写目标（仅 pi / DSH，面板右上角切换）
        │     pi   ~/.pi/agent/mcp.json
        │     DSH  ~/.dsh/storages/mcp_connector.json
        └─▶ ~/.mcp-manager/**（登记表 / 备份 / 令牌 / state）
```

- `registry.mjs`：宿主文件抽象（`readHostConfigAt`/`writeHostConfigAt` 把 pi/DSH 两种格式统一成 `{mcpServers}` 视图）、原子写盘+备份、候选扫描、旧目录迁移、reload 指纹。
- `adapters.mjs`：schema 驱动的连接方案登记表、MySQL 连通测试、脚手架。
- `actions.mjs`：所有业务动作（mcp 增删改启停探活、db/sync-target、hosts/scan、host/use…），API 共用。
- `mcp-probe.mjs`：探活引擎（stdio / Streamable-HTTP / SSE 三种传输握手）。
- `api-server.mjs`：固定端口 8737 常驻 HTTP，令牌可选，重复启动幂等合并。

## 三种宿主文件格式

| 宿主 | 文件 | 风格 | 启停 |
|---|---|---|---|
| pi | `~/.pi/agent/mcp.json` | `enabled-flag` | `enabled:false` |
| DSH | `~/.dsh/storages/mcp_connector.json` | `dsh`（connectionRecord） | `enabled:false`，只动非 OAuth 连接 |

`hostFileStyle()` 判定风格；DSH 写回时按 `connectionRecordSchema` 合并，保留 key/connectorId/kind/createdAt 与 OAuth/目录/授权/快照表。

## 自动同步

`db/sync-target`：数据库登记表 → 当前读写目标全量对齐（增/改/改名/删孤儿），同 host+port 认旧条目，目标自身 enabled 优先，写前备份。mysql 条目增删改后由 `withAutoSync` 自动触发（开关存 state.json，默认开）。

## reload 指纹

`sha256(mcpServers + _disabledMcpServers + enabledPlugins + chrome-connections 原文)` 与 state.json 的 appliedFingerprint 不一致 ⇒ needsReload；面板横幅提示，宿主重载后点「我已重载」对齐。

## 安全边界

- 面板只连本机 8737，不访问外网；探活真实 spawn 目标进程。
- 口令本机明文存储，界面/接口一律 `******`。
- 写宿主配置前自动备份到 `~/.mcp-manager/backups/`（保留 30 份）。
- 同步生成的 MySQL 服务三重只读锁：只读账号 + 多库模式 + ALLOW_* 全 false。
