import { handleBridge, FIXTURE_ID, claimNonce } from "../../../../../lib/sites-bridge/security";
import { getSupabaseAdmin } from "../../../../../lib/supabase/admin";
import { getCoachAssessment } from "../../../../../lib/coach/data";
import { buildFullAssessmentJson } from "../../../../../report/build-coach-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleBridge(request, process.env, {
    claim: (c, nonce) => claimNonce(c, nonce, async hash =>
      await getSupabaseAdmin()
        .rpc("claim_sites_bridge_nonce", { p_nonce_hash: hash })
        .abortSignal(AbortSignal.timeout(4000))
    ),
    fixture: () => ({
      report_meta: { report_id: FIXTURE_ID, synthetic: true, source: "vercel-sites-bridge" },
      respondent: { display_name: "虛擬測試人物" },
      results: { primary_type: "系統經營型", scores: { systems: 4.5 } }
    }),
    load: async id => {
      try {
        return buildFullAssessmentJson(await getCoachAssessment(id));
      } catch (error) {
        if (typeof error === "object" && error !== null && "digest" in error && error.digest === "NEXT_HTTP_ERROR_FALLBACK;404") return null;
        throw error;
      }
    }
  });
}

export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
}
