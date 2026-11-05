---
name: mysql-db-manager
description: 管理 MySQL/MariaDB 数据库连接登记表并对其做只读操作（EXPLAIN / SELECT / SHOW / DESC）。当用户要添加、修改、删除、切换数据库连接，或要求对某个库做 EXPLAIN、看表结构、查数据、分析慢 SQL 时使用。连接改完即时生效，不需要 reload。
---

# MySQL 数据库连接管理（只读）

你通过 `db-manager` 这组 MCP 工具管理一个**连接登记表**（本地 JSON，路径由插件数据目录决定，可用 `mcp-hub` 的 `list_db_connections` 查看 `registryPath`），并对其中的数据库执行**只读**操作。登记表是**热读**的：任何增删改切换都在下一次调用立即生效，无需 `/mcp reload` 或重启。

## 可用工具

| 工具 | 用途 | 关键参数 |
|---|---|---|
| `list_connections` | 列出所有已登记连接（密码不回显） | 无 |
| `add_connection` | 添加连接（默认先测连通性，通过才保存） | `name, host, user, password` 必填；`port=3306`、`database`、`ssl`、`description` 可选；`forceSave=true` 可跳过失败测试强制保存 |
| `update_connection` | 修改连接字段（未传的字段不变，密码不传=不改） | `name` 必填 + 要改的字段 |
| `remove_connection` | 删除连接 | `name` |
| `test_connection` | 测连通性（传 `name` 或内联 `host/port/user/password`），不保存 | 二选一 |
| `use_connection` | 切换活动连接（切换前先测） | `name`；`force=true` 跳过测试 |
| `mysql_query` | 执行只读 SQL | `sql` 必填；`connection` 可选（不传用活动连接） |

## 工作流程

### 用户要添加数据库连接时
1. 收集：名称、host、端口（默认 3306）、用户名、密码、库名、备注。信息不全就逐项问，**不要编造**。
2. 调 `add_connection`。返回测试失败时，把错误原文和 `hint` 转述给用户，不要盲目 forceSave。
3. 成功后回报：连接名、地址、测到的 MySQL 版本，并提醒一句"生产库建议使用只读账号"。
4. **密码红线**：对话里的密码正常传给工具即可，但回复正文永远打码（`******`）；不要为了确认去读登记表里的密码。

### 用户要查询 / EXPLAIN 时
1. 不确定用哪个库时先 `list_connections` 看有哪些连接、哪个是活动连接，跟用户确认或按指名选择。
2. `mysql_query` 执行。表名建议带库名前缀（`库名.表名`），连接的 `database` 为空时必须带。
3. 常用套路：
   - 库/表：`SHOW DATABASES` / `SHOW TABLES` / `SELECT TABLE_NAME, TABLE_ROWS, DATA_LENGTH FROM information_schema.TABLES WHERE TABLE_SCHEMA='库名'`
   - 表结构：`SHOW CREATE TABLE 表名`（最完整）或 `SHOW COLUMNS FROM 表名`
   - 执行计划：`EXPLAIN SELECT ...`；要更细用 `EXPLAIN FORMAT=JSON SELECT ...`（优先看 cost/rows）
   - 索引：`SHOW INDEX FROM 表名`
4. 解读 EXPLAIN 关注：type（避免 ALL 全表扫）、key（是否走索引）、rows（扫描行数）、Extra（Using filesort / Using temporary 是警示信号）。

### MariaDB 兼容
登记的服务端可能是 MariaDB（`test_connection` 与查询结果里的 `serverType`/`serverVersion` 会标明，如 `10.11.6-MariaDB`）。工具用法一致，注意三点：
- `EXPLAIN` / `EXPLAIN FORMAT=JSON` 照常可用，解读思路不变；MariaDB 的 Extra 有特有提示（`not_indexed`、`Range checked for each record (index map: ...)`）。
- MariaDB 有真实执行分析 `ANALYZE SELECT ...`（等价 MySQL 8 的 `EXPLAIN ANALYZE`）。**它真的会执行语句**，只对 SELECT 用，大表慎用。
- 老版本 MariaDB（10.x 早期）对只读事务强制不完整，所以"必须用只读账号"是硬要求；用户名像高权限账号（root / 带 admin / 带 write）时要提醒换只读账号。

### 用户要求写操作时（INSERT/UPDATE/DELETE/DDL 等）
明确告知：这些连接都是生产库只读专用，服务端会拦截写操作，你也不会尝试绕过。可以帮用户把 SQL 写出来、用 `EXPLAIN` 预览它的影响，但**不执行**。

## 语言与输出习惯
- 全程中文。
- 工具返回的是 JSON，转述时提炼关键信息，不要整段贴 JSON（行数少的结果可用简单表格）；超过 50 行主动概括并提示可用 WHERE/LIMIT 收窄。
- 连接相关的任何问题（在哪台机器、哪个文件、要不要 reload）用 `mcp-hub` 的 `get_environment` / `list_db_connections` 回答，别凭记忆猜路径。
