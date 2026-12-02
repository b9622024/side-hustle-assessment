import { createClient } from "@supabase/supabase-js";
import { consentConfig,verifiedCoach,approvedDetails,safeResultRedirect } from "../../../../lib/mcp/consent-policy";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
const fail=(status:number)=>Response.json({error:"OAUTH_REQUEST_REJECTED"},{status,headers});
export async function POST(request:Request) {
  const config=consentConfig(process.env);
  if(!config) return fail(503);
  const origin=request.headers.get("origin");
  if(!origin || origin!==new URL(request.url).origin) return fail(403);
  const bearer=/^Bearer ([^\s]+)$/i.exec(request.headers.get("authorization")??"");
  if(!bearer) return fail(401);
  try {
    const body=await request.json();
    if(!body || typeof body.authorizationId!=="string" || !body.authorizationId || body.authorizationId.length>256 || !["details","approve","deny"].includes(body.action)) return fail(400);
    const client=createClient(config.url,config.key,{global:{headers:{Authorization:"Bearer "+bearer[1]}},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const identity=await client.auth.getUser(bearer[1]);
    if(identity.error || !verifiedCoach(identity.data.user,config.coachIds)) return fail(403);
    const response=await client.auth.oauth.getAuthorizationDetails(body.authorizationId);
    if(response.error || !approvedDetails(response.data,config) || response.data.authorization_id!==body.authorizationId) return fail(403);
    if(body.action==="details") return Response.json({name:response.data.client.name??"星座副業報告查詢",redirect:response.data.redirect_uri,scope:response.data.scope??""},{headers});
    const decision=body.action==="approve" ? await client.auth.oauth.approveAuthorization(body.authorizationId,{skipBrowserRedirect:true}) : await client.auth.oauth.denyAuthorization(body.authorizationId,{skipBrowserRedirect:true});
    if(decision.error || !decision.data?.redirect_url || !safeResultRedirect(decision.data.redirect_url,config.callback)) return fail(403);
    return Response.json({redirect:decision.data.redirect_url},{headers});
  } catch {return fail(403);}
}
