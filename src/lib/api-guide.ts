export const MCP_PROTOCOL_VERSION = "2025-06-18";

// 首屏和无脚本访问使用请求地址。浏览器接管后用 location.origin 对齐实际入口。
export function requestOrigin(headers: Pick<Headers, "get">) {
  const first = (name: string) => headers.get(name)?.split(",")[0].trim();
  const protocol = first("x-forwarded-proto") === "https" ? "https" : "http";
  for (const host of [first("x-forwarded-host"), first("host")]) {
    if (!host || !/^(?:[a-z0-9._-]+|\[[a-f0-9:]+\])(?::\d{1,5})?$/i.test(host)) continue;
    try {
      return new URL(`${protocol}://${host}`).origin;
    } catch {
      // 无效端口或地址，继续尝试 Host。
    }
  }
  return "";
}

export type ClientMode = "HTTP" | "stdio";

export function mcpConfig(origin: string, mode: ClientMode, needsToken: boolean) {
  const url = `${origin}/mcp`;
  const token = "Bearer <YOUR_TOKEN>";
  const server = mode === "HTTP"
    ? { type: "http", url, ...(needsToken && { headers: { Authorization: token } }) }
    : {
        command: "npx",
        args: ["-y", "mcp-remote", url, ...(needsToken ? ["--header", `Authorization:${token}`] : [])],
      };
  return JSON.stringify({ mcpServers: { "maomi-docs": server } }, null, 2);
}

export const rpcExamples = [
  {
    label: "初始化", labelEn: "Initialize",
    method: "initialize",
    params: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "demo", version: "1.0.0" } },
  },
  { label: "列出工具", labelEn: "List tools", method: "tools/list", params: {} },
  ...[
    { label: "搜索文档", labelEn: "Search docs", name: "search_docs", args: { query: "kafka consumer", locale: "zh", limit: 5 } },
    { label: "列出模块", labelEn: "List modules", name: "list_modules", args: { locale: "zh" } },
    { label: "按路径读取", labelEn: "Read by path", name: "get_doc", args: { path: "/zh/istio/1.start" } },
    { label: "按模块读取", labelEn: "Read by module", name: "get_doc", args: { moduleId: "istio", slug: "1.start", locale: "zh" } },
  ].map(({ label, labelEn, name, args }) => ({ label, labelEn, method: "tools/call", params: { name, arguments: args } })),
];

export function rpcCommand(origin: string, index: number, needsToken: boolean) {
  const { method, params } = rpcExamples[index];
  const body = JSON.stringify({ jsonrpc: "2.0", id: index + 1, method, params });
  return [
    `curl '${origin}/mcp'`,
    "-H 'Content-Type: application/json'",
    ...(needsToken ? ["-H 'Authorization: Bearer <YOUR_TOKEN>'"] : []),
    `-d '${body}'`,
  ].join(" \\" + "\n  ");
}
