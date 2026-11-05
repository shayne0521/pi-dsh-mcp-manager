@echo off
rem install-pi-extension.cmd — 把 mcp-api-autostart.ts 装进 pi 全局扩展目录
setlocal
set SRC=%~dp0..\pi-extension\mcp-api-autostart.ts
set DST=%USERPROFILE%\.pi\agent\extensions
if not exist "%DST%" mkdir "%DST%"
copy /Y "%SRC%" "%DST%\mcp-api-autostart.ts"
if errorlevel 1 (
  echo [FAIL] 复制失败，请手动复制 "%SRC%" 到 "%DST%"
  exit /b 1
)
echo.
echo [OK] 已安装 pi 扩展：%DST%\mcp-api-autostart.ts
echo      下次启动 pi / PiDeck 会话时会自动确保 127.0.0.1:8737 的 mcp-manager API 在跑。
echo      会话里可用 /mcp-api status ^| start ^| stop 手动管理。
echo      仓库路径解析：env MCP_MANAGER_REPO ^> ~/.mcp-manager/repo.txt ^> 内置候选。
endlocal
