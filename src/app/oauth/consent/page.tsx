import Consent from "./consent";
import { consentConfig } from "../../../lib/mcp/consent-policy";
export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function Page({searchParams}: {searchParams: Promise<{authorization_id?: string | string[]}>}) {
  const id = (await searchParams).authorization_id;
  const config=consentConfig(process.env);
  if (!config || typeof id !== "string" || !id) return <main><h1>授權服務尚未開放</h1></main>;
  return <Consent authorizationId={id} url={config.url} publishableKey={config.key}/>;
}
