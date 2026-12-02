// Stateless, JSON-only MCP transport. Authorization must precede report lookup.
export const REPORT_ID = /^SH-\d{8}-[A-F0-9]{6}$/;
export const tool = {
  name: "get_side_hustle_report",
  description: "Read the existing full coach JSON report by exact SH report ID. Requires an authorized coach account.",
  inputSchema: { type: "object", properties: { report_id: { type: "string", pattern: REPORT_ID.source } }, required: ["report_id"], additionalProperties: false },
  annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  securitySchemes: [{ type: "oauth2", scopes: ["openid"] }],
};
type Identity = "coach" | "unauthenticated" | "forbidden";
type Dependencies = { authorize: (token: string) => Promise<Identity>; load: (id: string) => Promise<unknown | null> };
const headers = { "Cache-Control": "no-store", "Content-Type": "application/json" };
const defaultVersion = "2025-11-25";
const versions = [defaultVersion, "2025-06-18", "2025-03-26"];
export async function handleMcp(request: Request, deps: Dependencies, resourceMetadata: string) {
  const bearer = /^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization") ?? "");
  const token = bearer?.[1];
  const identity = typeof token === "string" && token.length > 0 ? await deps.authorize(token).catch(() => "unauthenticated") : "unauthenticated";
  if (identity !== "coach") return new Response(null, { status: identity === "forbidden" ? 403 : 401, headers: { ...headers, ...(identity === "unauthenticated" ? { "WWW-Authenticate": 'Bearer resource_metadata="' + resourceMetadata + '"' } : {}) } });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400, headers }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } }, { status: 400, headers });
  const msg = body as Record<string, unknown>;
  const params = typeof msg.params === "object" && msg.params !== null && !Array.isArray(msg.params) ? msg.params as Record<string, unknown> : null;
  const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id: msg.id ?? null, result }, { headers });
  const error = (code: number, message: string) => Response.json({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } }, { headers });
  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string" || (msg.id !== undefined && msg.id !== null && typeof msg.id !== "string" && typeof msg.id !== "number")) return error(-32600, "Invalid request");
  if (msg.id === undefined) return new Response(null, { status: 202, headers });
  switch (msg.method) {
    case "initialize": {
      const requested = params?.protocolVersion;
      const protocolVersion = typeof requested === "string" && versions.includes(requested) ? requested : defaultVersion;
      return reply({ protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "side-hustle-assessment", version: "1.0.0" } });
    }
    case "ping": return reply({});
    case "tools/list": return reply({ tools: [tool] });
    case "tools/call": {
      if (params?.name !== tool.name) return error(-32602, "Unknown tool");
      const rawArgs = params.arguments;
      const args = typeof rawArgs === "object" && rawArgs !== null && !Array.isArray(rawArgs) ? rawArgs as Record<string, unknown> : null;
      if (!args || Object.keys(args).length !== 1 || typeof args.report_id !== "string" || !REPORT_ID.test(args.report_id)) return error(-32602, "Invalid report_id");
      try {
        const report = await deps.load(args.report_id);
        if (!report) return reply({ isError: true, content: [{ type: "text", text: "REPORT_NOT_FOUND" }] });
        return reply({ content: [{ type: "text", text: JSON.stringify(report, null, 2) }], structuredContent: report });
      } catch { return reply({ isError: true, content: [{ type: "text", text: "REPORT_QUERY_FAILED" }] }); }
    }
    default: return error(-32601, "Method not found");
  }
}
