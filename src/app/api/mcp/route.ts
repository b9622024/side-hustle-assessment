import { getSupabaseAdmin } from "../../../lib/supabase/admin";
import { getCoachAssessment } from "../../../lib/coach/data";
import { buildFullAssessmentJson } from "../../../report/build-coach-export";
import { handleMcp } from "../../../lib/mcp/protocol";
import { parseOAuthPayload } from "../../../lib/mcp/token";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";



export async function POST(request: Request) {
  if (process.env.MCP_ENABLED !== "true") return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  const origin = request.headers.get("origin");
  if (origin && origin !== "https://chatgpt.com" && origin !== "https://side-hustle-assessment.vercel.app") return new Response(null, { status: 403 });
  const resource = process.env.MCP_RESOURCE_URL;
  if (!resource || !resource.startsWith("https://") || !resource.endsWith("/api/mcp")) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  const metadata = new URL("/.well-known/oauth-protected-resource/api/mcp", resource).href;
  return handleMcp(request, {
    authorize: async (token) => {
      const payload = parseOAuthPayload(token);
      if (!payload || typeof payload.exp !== "number" || payload.exp <= Date.now()/1000 || payload.iss !== `${process.env.SUPABASE_URL?.replace(/\/$/, "")}/auth/v1` || payload.role !== "authenticated") return "unauthenticated";
      // Individual accounts only. No fallback to the shared coach password or report ID.
      const allowed = (process.env.MCP_COACH_USER_IDS ?? "").split(",").map(x => x.trim()).filter(Boolean);
      if (!allowed.length) return "forbidden";
      const { data, error } = await getSupabaseAdmin().auth.getUser(token);
      if (error || !data.user || data.user.is_anonymous) return "unauthenticated";
      if (payload.sub !== data.user.id || !allowed.includes(data.user.id)) return "forbidden";
      // Only OAuth tokens intended for the configured client may reach the report loader.
      const expectedClient = process.env.MCP_OAUTH_CLIENT_ID;
      const expectedAudience = process.env.MCP_OAUTH_AUDIENCE;
      const audience: unknown[] = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
      if (!expectedClient || !expectedAudience || expectedAudience !== resource || payload.client_id !== expectedClient || !audience.includes(expectedAudience)) return "forbidden";
      return "coach";
    },
    load: async (id) => {
      try { return buildFullAssessmentJson(await getCoachAssessment(id)); }
      catch (error) {
        // Next.js notFound() throws a framework control-flow exception.
        if (typeof error === "object" && error !== null && "digest" in error && error.digest === "NEXT_HTTP_ERROR_FALLBACK;404") return null;
        throw error;
      }
    },
  }, metadata);
}
export function GET() { return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } }); }
export function DELETE() { return GET(); }
