import Consent from "./consent";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({searchParams}: {searchParams: Promise<{authorization_id?: string | string[]}>}) {
  const id = (await searchParams).authorization_id;
  const url = process.env.SUPABASE_URL;
  const key = process.env.MCP_SUPABASE_PUBLISHABLE_KEY;
  const clientId = process.env.MCP_OAUTH_CLIENT_ID;
  const callback = process.env.MCP_OAUTH_CALLBACK_URL;
  const ready = process.env.MCP_ENABLED === "true" && Boolean(process.env.MCP_COACH_USER_IDS?.trim());
  if (!ready || typeof id !== "string" || !id || !url || !key || !clientId || !callback || !key.startsWith("sb_publishable_")) return <main><h1>授權服務尚未開放</h1></main>;
  return <Consent authorizationId={id} url={url} publishableKey={key} clientId={clientId} callback={callback}/>;
}
