#!/usr/bin/env bash
# setup.sh — 在新电脑上一键部署 mcp-manager（pi / DSH），macOS / Linux
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="$(pwd)"
echo "[setup] 仓库目录：$REPO"

command -v node >/dev/null 2>&1 || { echo "[FAIL] 未找到 Node.js，请先安装 Node 18+"; exit 1; }

echo "[setup] 1/4 安装依赖（mysql2）..."
npm install --no-audit --no-fund

echo "[setup] 2/4 记录仓库路径..."
mkdir -p "$HOME/.mcp-manager"
printf '%s\n' "$REPO" > "$HOME/.mcp-manager/repo.txt"

echo "[setup] 3/4 安装 pi 自启扩展..."
mkdir -p "$HOME/.pi/agent/extensions"
cp -f "$REPO/pi-extension/mcp-api-autostart.ts" "$HOME/.pi/agent/extensions/mcp-api-autostart.ts"

echo "[setup] 4/4 启动常驻 API（后台，端口 8737）..."
nohup npm run api > "$HOME/.mcp-manager/api.log" 2>&1 &

echo
echo "[OK] 部署完成。PiDeck 用「从 GitHub 安装」填 <仓库地址>/tree/main/pideck-plugin，"
echo "     或「从文件夹安装」选 $REPO/pideck-plugin；面板设置里粘贴 ~/.mcp-manager/api-token.json 的 token。"
echo "     MySQL MCP 默认 npx @benborla29/mcp-server-mysql；离线可设 MCP_MYSQL_SERVER_PATH。"
