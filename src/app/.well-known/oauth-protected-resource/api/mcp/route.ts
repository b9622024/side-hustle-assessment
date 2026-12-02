import { previewBootstrapEnabled } from "../../../../../lib/mcp/bootstrap";
export const dynamic = "force-dynamic";
export function GET() {
  const resource = process.env.MCP_RESOURCE_URL;
  const issuer = process.env.SUPABASE_URL?.replace(/\/$/, "");
  const headers = { "Cache-Control": "no-store" };
  const resourceValid = Boolean(resource && resource.startsWith("https://") && resource.endsWith("/api/mcp"));
  const bootstrap = previewBootstrapEnabled(process.env);
  const enabled = process.env.MCP_ENABLED === "true";
  if ((!enabled && !bootstrap) || !resourceValid || !issuer) {
    // Never disclose configuration values, credentials, identifiers or reports.
    // Explicit production deployments retain the previous empty response.
    if (process.env.VERCEL_ENV === "production") return new Response(null, { status: 503, headers });
    return Response.json({
      preview_environment: process.env.VERCEL_ENV === "preview",
      system_environment_present: Boolean(process.env.VERCEL_ENV),
      bootstrap_enabled: process.env.MCP_DCR_BOOTSTRAP === "true",
      report_access_enabled: enabled,
      resource_url_valid: resourceValid,
      supabase_url_configured: Boolean(issuer),
      discovery_enabled: bootstrap || enabled
    }, { status: 503, headers });
  }
  return Response.json({ resource, authorization_servers: [issuer + "/auth/v1"], scopes_supported: ["openid"], bearer_methods_supported: ["header"] }, { headers });
}
