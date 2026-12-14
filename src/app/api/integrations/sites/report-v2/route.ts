import {
  handleBridgeV2, FIXTURE_ID, claimNonceV2,
} from "../../../../../../lib/sites-bridge/security-v2";
import { getSupabaseAdmin } from "../../../../../../lib/supabase/admin";
import { getCoachAssessment } from "../../../../../../lib/coach/data";
import { buildFullAssessmentJson } from "../../../../../../report/build-coach-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handleBridgeV2(request, process.env, {
    claim: (nonce) => claimNonceV2(nonce, async (hash) =>
      await getSupabaseAdmin()
        .rpc("claim_sites_bridge_nonce", { p_nonce_hash: hash })
        .abortSignal(AbortSignal.timeout(4000)),
    ),
    fixture: () => ({
      report_meta: {
        report_id: FIXTURE_ID, synthetic: true, source: "vercel-sites-bridge-v2",
      },
      respondent: { display_name: "虛擬測試人物" },
      results: { primary_type: "系統經營型", scores: { systems: 4.5 } },
    }),
    load: async (id) => {
      try {
        return buildFullAssessmentJson(await getCoachAssessment(id));
      } catch (error) {
        if (typeof error === "object" && error !== null && "digest" in error &&
            error.digest === "NEXT_HTTP_ERROR_FALLBACK;404") return null;
        throw error;
      }
    },
  });
}

export function GET() {
  return new Response(null, {
    status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" },
  });
}
