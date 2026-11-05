/**
 * MCP 连接管理面板（Canvas 快照模板）
 *
 * 用法：mcp-connections 技能调用 mcp-hub 工具取实时数据后，把下面的 SNAPSHOT 替换成真实数据，
 * 写入工作区的 mcp-connections.canvas.tsx，Qoder 会把它渲染成应用内的可视化总览页。
 * 面板是只读快照：按钮只复制指令/刷新展示，任何写操作回到会话里由 MCP 工具执行。
 */
import { useState } from "react";

type Snapshot = {
  generatedAt: string;
  dataHome: string;
  hostConfigPath: string;
  needsReload: boolean;
  servers: { name: string; source: string; kind: string; managedBy?: string | null }[];
  chromeProfiles: { name: string; mode: string; active: boolean; description?: string }[];
  scrapeTasks: {
    name: string;
    urls: string[];
    connection: string;
    keywords: string[];
    prompt: string;
    limits: string[];
    hasCredentials: boolean;
  }[];
  dbConnections: { name: string; host: string; port: number; database?: string; active: boolean; description?: string }[];
};

// ↓↓↓ 由技能用 mcp-hub 的实时返回替换 ↓↓↓
const SNAPSHOT: Snapshot = {
  generatedAt: "1970-01-01T00:00:00.000Z",
  dataHome: "~/.mcp-manager",
  hostConfigPath: "~/.qoder/settings.json",
  needsReload: false,
  servers: [],
  chromeProfiles: [],
  scrapeTasks: [],
  dbConnections: [],
};

const css = {
  page: { fontFamily: "system-ui, sans-serif", padding: 20, color: "#1f2328", background: "#fff", lineHeight: 1.5 } as const,
  h1: { fontSize: 20, margin: "0 0 4px" } as const,
  sub: { fontSize: 12, color: "#57606a", margin: "0 0 16px" } as const,
  section: { marginBottom: 20 } as const,
  h2: { fontSize: 14, margin: "0 0 8px" } as const,
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 } as const,
  th: { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #d0d7de", color: "#57606a", fontWeight: 600 } as const,
  td: { padding: "6px 8px", borderBottom: "1px solid #eaeef2", verticalAlign: "top" } as const,
  badge: { display: "inline-block", padding: "1px 6px", borderRadius: 10, fontSize: 11, background: "#eaeef2", marginRight: 4 } as const,
  warn: { display: "inline-block", padding: "2px 8px", borderRadius: 10, fontSize: 12, background: "#fff8c5", border: "1px solid #d4a72c66" } as const,
  ok: { padding: "2px 8px", borderRadius: 10, fontSize: 12, background: "#dafbe1", border: "1px solid #1a7f3766" } as const,
  button: { padding: "4px 10px", fontSize: 12, border: "1px solid #d0d7de", borderRadius: 6, background: "#f6f8fa", cursor: "pointer" } as const,
  pre: { fontSize: 12, background: "#f6f8fa", border: "1px solid #eaeef2", borderRadius: 6, padding: 8, whiteSpace: "pre-wrap", wordBreak: "break-all" } as const,
};

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      style={css.button}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          window.prompt("复制这段指令：", text);
        }
      }}
    >
      {done ? "已复制" : label}
    </button>
  );
}

export default function McpConnectionsPanel() {
  const s = SNAPSHOT;
  return (
    <div style={css.page}>
      <h1 style={css.h1}>MCP 连接管理</h1>
      <p style={css.sub}>
        快照时间 {new Date(s.generatedAt).toLocaleString()} · 数据目录 {s.dataHome} · 宿主配置 {s.hostConfigPath}
      </p>

      <p style={{ marginBottom: 16 }}>
        {s.needsReload ? (
          <span style={css.warn}>
            有改动尚未生效：请在 Qoder 执行 /mcp reload
            <CopyButton text="/mcp reload" label="复制" />
          </span>
        ) : (
          <span style={css.ok}>配置与上次生效快照一致</span>
        )}
      </p>

      <div style={css.section}>
        <h2 style={css.h2}>已安装的 MCP（{s.servers.length}）</h2>
        <table style={css.table}>
          <thead>
            <tr>
              <th style={css.th}>名称</th>
              <th style={css.th}>来源</th>
              <th style={css.th}>类型</th>
              <th style={css.th}>操作</th>
            </tr>
          </thead>
          <tbody>
            {s.servers.map((m) => (
              <tr key={`${m.source}-${m.name}`}>
                <td style={css.td}>{m.name}</td>
                <td style={css.td}>{m.source === "plugin" ? `插件 ${m.managedBy || ""}` : "宿主配置"}</td>
                <td style={css.td}>{m.kind}</td>
                <td style={css.td}>
                  <CopyButton text={`/mcp-connections 管理 ${m.name}`} label="管理它" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={css.section}>
        <h2 style={css.h2}>Chrome 连接方案（{s.chromeProfiles.length}）</h2>
        <table style={css.table}>
          <thead>
            <tr>
              <th style={css.th}>方案</th>
              <th style={css.th}>模式</th>
              <th style={css.th}>状态</th>
              <th style={css.th}>操作</th>
            </tr>
          </thead>
          <tbody>
            {s.chromeProfiles.map((p) => (
              <tr key={p.name}>
                <td style={css.td}>{p.name}</td>
                <td style={css.td}>{p.mode}</td>
                <td style={css.td}>{p.active ? "激活" : ""}</td>
                <td style={css.td}>
                  <CopyButton text={`/mcp-connections 切换到 Chrome 连接方案 ${p.name}`} label="切到它" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={css.section}>
        <h2 style={css.h2}>抓取任务（{s.scrapeTasks.length}）</h2>
        {s.scrapeTasks.map((t) => (
          <div key={t.name} style={{ ...css.pre, marginBottom: 8 }}>
            <strong>{t.name}</strong> {t.hasCredentials ? <span style={css.badge}>存了账号</span> : null}{" "}
            <span style={css.badge}>{t.connection || "跟随激活连接"}</span>
            <br />
            网址：{t.urls.join(" → ")}
            <br />
            提示词：{t.prompt}
            <br />
            限制词：{t.limits.length ? t.limits.join("；") : "（无）"}
            <br />
            触发词：{t.keywords.join("、") || "（无）"}
          </div>
        ))}
      </div>

      <div style={css.section}>
        <h2 style={css.h2}>数据库连接（{s.dbConnections.length}，改动即时生效）</h2>
        <table style={css.table}>
          <thead>
            <tr>
              <th style={css.th}>连接名</th>
              <th style={css.th}>地址</th>
              <th style={css.th}>库</th>
              <th style={css.th}>状态</th>
              <th style={css.th}>操作</th>
            </tr>
          </thead>
          <tbody>
            {s.dbConnections.map((c) => (
              <tr key={c.name}>
                <td style={css.td}>{c.name}</td>
                <td style={css.td}>{c.host}:{c.port}</td>
                <td style={css.td}>{c.database || "—"}</td>
                <td style={css.td}>{c.active ? "活动" : ""}</td>
                <td style={css.td}>
                  <CopyButton text={`/mcp-connections 切换数据库连接到 ${c.name}`} label="切到它" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p style={css.sub}>
        面板是只读快照。要新增/修改/删除，把上面复制到的指令发回会话，由 mcp-hub / db-manager 工具写盘，然后重新生成快照。
      </p>
    </div>
  );
}
