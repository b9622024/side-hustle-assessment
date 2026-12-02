export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({
    resource: "https://side-hustle-assessment.vercel.app/api/mcp",
    authorization_servers: ["https://yzvkjzpkmbmellnqitra.supabase.co/auth/v1"],
    scopes_supported: ["openid"],
    bearer_methods_supported: ["header"],
  }, { headers: { "Cache-Control": "no-store" } });
}
