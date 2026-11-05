# 贡献指南

## 环境

- Node **≥ 18**（用到 `fetch`、`node:` 前缀导入、ESM 顶层 await）
- `npm install` —— 只有 `mysql2` 一个依赖，请尽量别再引入第二个：`hub-server` 的零依赖是刻意的，它要在别人机器上开箱即起

## 开发循环

```bash
npm run check    # 提交前必跑：语法检查 + 沙箱 HTTP 冒烟
npm run panel    # 调 UI（改 src/panel/* 刷新即生效）
npm run hub      # 调 MCP 工具面（stdio JSON-RPC，可用 MCP Inspector 连）
```

`npm run check` 把登记表复制进临时目录再跑增删改，**不会碰你的真实配置**。想额外隔离，加 `MCP_MANAGER_HOME=./tmp-data`。

## 代码约定

- ESM、`.mjs`、两空格缩进、UTF-8、LF（`.editorconfig`）
- 注释只写"为什么"，不写"是什么"；文件头保留一段职责说明
- 中文文案里**不要用 ASCII 双引号包术语**，用「」——历史上这样引发过 JS 语法错误
- 写盘一律走 `registry.mjs` 的 `writeJson`（原子替换 + 保留 `.bak` + 覆盖前备份），不要直接 `writeFileSync`
- 任何返回给界面/接口的条目都要过 `scrubEntry` / `maskEntry`，口令字段永不下发原文

### 前端（`src/panel/`）

- 无框架、无构建；字符串拼 HTML 时统一 **单引号 JS 字符串 + 双引号 HTML 属性**
- **禁止内联 `onclick`**：所有交互走 `data-act` 事件委托（内联那次把整页炸白过）
- 行定位用 `data-k` 属性，不用单元格文本前缀匹配
- 局部更新优先：能只重绘一个单元格就不要整页 `render()`
- 新增表单控件必须带 `for=`，否则控制台报可访问性问题
- 颜色只用 `theme.css` 的语义 token，且必须深浅两版都过 AA

## 加一类新连接（不改面板代码）

1. 在面板对未接管的 MCP 点「生成连接方案」，或直接调 `scaffold_adapter`；
2. 用 `update_adapter` 把 `fields` / `engine` / `hotReload` / `status` 定稿；
3. 需要新的引擎行为时才动 `src/adapters.mjs`，并同步 [docs/adapter-schema.md](docs/adapter-schema.md)。

## 提 PR

- 一个 PR 一件事；描述里写清**用户可见的变化**和验证方式
- 改行为要同步 `CHANGELOG.md`（Unreleased）与相关文档
- 跑过 `npm run check` 再提；CI 会跑同样的东西
- 不要提交任何真实登记表、面板 URL、口令——`git add` 前 `git status` 看一眼

## 发布

改 `.qoder-plugin/plugin.json` 与 `package.json` 的 `version`、`CHANGELOG.md` 归档 Unreleased、`.mcp.json` 里 `MCP_HUB_BUILD` 换个值（促使宿主重启 hub）。
