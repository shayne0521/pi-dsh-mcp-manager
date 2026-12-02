@echo off
rem setup.cmd — 在新电脑上一键部署 mcp-manager（pi / DSH）
rem 用法：clone 仓库后双击本脚本，或在仓库根目录运行 scripts\setup.cmd
setlocal EnableExtensions
cd /d "%~dp0.."
set REPO=%CD%
echo [setup] 仓库目录：%REPO%

where node >nul 2>nul
if errorlevel 1 (
  echo [FAIL] 未找到 Node.js，请先安装 Node 18+（https://nodejs.org）后重试。
  exit /b 1
)

echo [setup] 1/4 安装依赖（mysql2）...
call npm install --no-audit --no-fund
if errorlevel 1 ( echo [FAIL] npm install 失败 & exit /b 1 )

echo [setup] 2/4 记录仓库路径到 ~/.mcp-manager/repo.txt ...
if not exist "%USERPROFILE%\.mcp-manager" mkdir "%USERPROFILE%\.mcp-manager"
> "%USERPROFILE%\.mcp-manager\repo.txt" echo %REPO%

echo [setup] 3/4 安装 pi 自启扩展 ...
if not exist "%USERPROFILE%\.pi\agent\extensions" mkdir "%USERPROFILE%\.pi\agent\extensions"
copy /Y "%REPO%\pi-extension\mcp-api-autostart.ts" "%USERPROFILE%\.pi\agent\extensions\mcp-api-autostart.ts" >nul
if errorlevel 1 ( echo [WARN] 扩展复制失败，可手动复制 pi-extension\mcp-api-autostart.ts ) else ( echo        已装到 ~/.pi/agent/extensions/ )

echo [setup] 4/4 启动常驻 API（新窗口，端口 8737）...
start "mcp-manager-api" cmd /c "npm run api"

echo.
echo [OK] 部署完成。接下来：
echo   1. PiDeck - 设置 - PiDeck 插件 - 「从 GitHub 安装」填：
echo      ^<你的仓库地址^>/tree/main/pideck-plugin
echo      （或「从文件夹安装」选 %REPO%\pideck-plugin）
echo   2. 打开「MCP 管理台」- 设置 - 粘贴 %%USERPROFILE%%\.mcp-manager\api-token.json 的 token
echo   3. MySQL MCP 默认用 npx @benborla29/mcp-server-mysql（首次自动下载）；
echo      离线/定制可设环境变量 MCP_MYSQL_SERVER_PATH 指向本地 dist\index.js
endlocal
