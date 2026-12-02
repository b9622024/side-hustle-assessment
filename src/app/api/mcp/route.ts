import { getSupabaseAdmin } from "../../../lib/supabase/admin";
import { getCoachAssessment } from "../../../lib/coach/data";
import { buildFullAssessmentJson } from "../../../report/build-coach-export";
import { handleMcp } from "../../../lib/mcp/protocol";
import { previewBootstrapEnabled, oauthDiscoveryResponse } from "../../../lib/mcp/bootstrap";
import { authorizeCoach } from "../../../lib/mcp/authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";



export async function POST(request: Request) {
  const bootstrap = previewBootstrapEnabled(process.env);
  if (process.env.MCP_ENABLED !== "true" && !bootstrap) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  const origin = request.headers.get("origin");
  if (origin && origin !== "https://chatgpt.com" && origin !== "https://side-hustle-assessment.vercel.app") return new Response(null, { status: 403 });
  const resource = process.env.MCP_RESOURCE_URL;
  if (!resource || !resource.startsWith("https://") || !resource.endsWith("/api/mcp")) return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  const metadata = new URL("/.well-known/oauth-protected-resource/api/mcp", resource).href;
  // Registration/discovery may proceed while report access remains disabled.
  if (bootstrap) return oauthDiscoveryResponse(metadata);
  return handleMcp(request, {
    authorize: (token) => authorizeCoach(token, {
      issuer: process.env.SUPABASE_URL ? process.env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1" : "",
      resource,
      audience: process.env.MCP_OAUTH_AUDIENCE ?? "",
      clientId: process.env.MCP_OAUTH_CLIENT_ID ?? "",
      coachIds: (process.env.MCP_COACH_USER_IDS ?? "").split(",").map(x => x.trim()).filter(Boolean),
    }, async (jwt) => {
      const { data, error } = await getSupabaseAdmin().auth.getUser(jwt);
      return error ? null : data.user;
    }),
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
