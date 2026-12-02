import { describe,it,expect } from "vitest";
import { consentConfig,verifiedCoach,approvedDetails,safeResultRedirect } from "../src/lib/mcp/consent-policy";
const callback="https://chatgpt.com/connector/oauth/test-id";
const env={VERCEL_ENV:"preview",MCP_ENABLED:"false",MCP_OAUTH_ENABLED:"true",MCP_OAUTH_CLIENT_ID:"approved-client",MCP_OAUTH_CALLBACK_URL:callback,MCP_COACH_USER_IDS:"coach-1",SUPABASE_URL:"https://example.supabase.co",MCP_SUPABASE_PUBLISHABLE_KEY:"sb_publishable_test"};
const config={clientId:"approved-client",callback};
const details={authorization_id:"auth-1",client:{id:"approved-client"},redirect_uri:callback};
describe("OAuth preview consent policy",()=>{
 it("permits OAuth testing with reports disabled",()=>expect(consentConfig(env)).not.toBeNull());
 it.each([{VERCEL_ENV:"production"},{VERCEL_ENV:undefined},{MCP_OAUTH_ENABLED:"false"},{MCP_OAUTH_ENABLED:undefined},{MCP_OAUTH_CLIENT_ID:""},{MCP_OAUTH_CALLBACK_URL:"https://evil.test"},{MCP_COACH_USER_IDS:""},{MCP_SUPABASE_PUBLISHABLE_KEY:"sb_secret_test"},{MCP_SUPABASE_PUBLISHABLE_KEY:"eyJtest"}])("fails closed %j",overrides=>expect(consentConfig({...env,...overrides})).toBeNull());
 it("requires verified coach",()=>expect(verifiedCoach({id:"coach-1",is_anonymous:false,email_confirmed_at:"2026-01-01"},["coach-1"])).toBe(true));
 it.each([null,{id:"other",is_anonymous:false,email_confirmed_at:"2026-01-01"},{id:"coach-1",is_anonymous:true,email_confirmed_at:"2026-01-01"},{id:"coach-1",is_anonymous:false}])("rejects user %j",user=>expect(verifiedCoach(user,["coach-1"])).toBe(false));
 it("accepts exact approved details",()=>expect(approvedDetails(details,config)).toBe(true));
 it.each([{...details,client:{id:"unapproved"}},{...details,redirect_uri:callback+"-evil"},{redirect_url:callback},{...details,redirect_uri:"https://evil.test"}])("rejects unapproved details %j",data=>expect(approvedDetails(data,config)).toBe(false));
 it("permits OAuth code and state on exact callback",()=>expect(safeResultRedirect(callback+"?code=test&state=test",callback)).toBe(true));
 it.each(["https://evil.test?code=test",callback+"-evil?code=test",callback+"?next=https://evil.test",callback+"#code=test"])("rejects unexpected result %s",value=>expect(safeResultRedirect(value,callback)).toBe(false));
});
