import { previewBootstrapEnabled } from "../../../../../lib/mcp/bootstrap";
export const dynamic = "force-dynamic";
export function GET() {
  const resource = process.env.MCP_RESOURCE_URL;
  const issuer = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const headers = { "Cache-Control": "no-store" };
  if ((process.env.MCP_ENABLED !== "true" && !previewBootstrapEnabled(process.env)) || !resource || !resource.startsWith("https://") || !resource.endsWith("/api/mcp") || !issuer) return new Response(null, { status: 503, headers });
  return Response.json({ resource, authorization_servers: [issuer + "/auth/v1"], scopes_supported: ["openid"], bearer_methods_supported: ["header"] }, { headers });
}
