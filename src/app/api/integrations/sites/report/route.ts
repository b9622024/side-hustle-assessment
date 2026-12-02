import { handleBridge, FIXTURE_ID, claimNonce } from "../../../../../lib/sites-bridge/security";
import { getSupabaseAdmin } from "../../../../../lib/supabase/admin";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return handleBridge(request, process.env, { claim: (c, nonce) => claimNonce(c, nonce, async hash => await getSupabaseAdmin().rpc("claim_sites_bridge_nonce", { p_nonce_hash: hash }).abortSignal(AbortSignal.timeout(4000))), fixture: () => ({
    report_meta: { report_id: FIXTURE_ID, synthetic: true, source: "vercel-sites-bridge-preview" },
    respondent: { display_name: "虛擬測試人物" },
    results: { primary_type: "系統經營型", scores: { systems: 4.5 } }
  }) });
}
export function GET() { return new Response(null, { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } }); }
