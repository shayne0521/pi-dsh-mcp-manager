---
name: 问题反馈
about: 面板打不开、配置没生效、连接测试报错等
title: "[bug] "
labels: bug
assignees: ''
---

**发生了什么**
<!-- 一句话现象，例如：面板里激活了 Chrome 方案 B，但会话里还是走 A -->

**怎么复现**
1. 
2. 
3. 

**期望**

**实际**

**排查线索**（有就贴，没有就删）
- `get_environment` 的输出（**先把口令/令牌打码**）：
- `get_reload_state` 的 `needsReload`：
- 浏览器控制台报错：
- 面板是 `start_panel` 起的还是 `npm run panel` 起的：

**环境**
- 宿主：Qoder / Claude Desktop / Cursor / 其他（版本）
- OS：
- Node：
- 数据目录：`MCP_MANAGER_HOME` 是否自定义

**安全检查**
- [ ] 我已经把日志与截图里的面板令牌、口令、内网地址打码
- [ ] 我没有把 `~/.mcp-manager/` 里的真实文件贴上来
