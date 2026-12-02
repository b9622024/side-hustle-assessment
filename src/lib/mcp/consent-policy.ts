import { approvedCallback } from "./bootstrap";
type Env = Record<string,string|undefined>;
export function consentConfig(env: Env) {
  const clientId=env.MCP_OAUTH_CLIENT_ID;
  const callback=env.MCP_OAUTH_CALLBACK_URL;
  const coachIds=(env.MCP_COACH_USER_IDS??"").split(",").map(x=>x.trim()).filter(Boolean);
  const url=env.SUPABASE_URL;
  const key=env.MCP_SUPABASE_PUBLISHABLE_KEY;
  if(env.VERCEL_ENV!=="preview" || env.MCP_OAUTH_ENABLED!=="true" || !clientId || !callback || !approvedCallback(callback,callback) || !coachIds.length || !url || !key?.startsWith("sb_publishable_")) return null;
  return {clientId,callback,coachIds,url,key};
}
export function verifiedCoach(user: {id:string;is_anonymous?:boolean;email_confirmed_at?:string}|null,coachIds:string[]) {
  return Boolean(user && user.is_anonymous===false && user.email_confirmed_at && coachIds.includes(user.id));
}
export function approvedDetails(data: unknown, config: {clientId:string;callback:string}): data is {authorization_id:string;client:{id:string;name?:string};redirect_uri:string;scope?:string} {
  if(!data || typeof data!=="object" || !("authorization_id" in data) || !("client" in data) || !("redirect_uri" in data)) return false;
  const client=data.client;
  return typeof data.authorization_id==="string" && !!client && typeof client==="object" && "id" in client && client.id===config.clientId && typeof data.redirect_uri==="string" && approvedCallback(data.redirect_uri,config.callback);
}
export function safeResultRedirect(actual:string, expected:string) {
  try {
    const a=new URL(actual),b=new URL(expected);
    if(!approvedCallback(expected,expected) || a.origin!==b.origin || a.pathname!==b.pathname || a.username || a.password || a.hash) return false;
    for(const [k,v] of b.searchParams) if(a.searchParams.getAll(k).length!==1 || a.searchParams.get(k)!==v) return false;
    for(const k of a.searchParams.keys()) if(!b.searchParams.has(k) && !["code","state","error","error_description","iss","error_uri"].includes(k)) return false;
    return true;
  } catch{return false;}
}
