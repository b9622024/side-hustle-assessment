import { describe,it,expect } from "vitest";
import { previewBootstrapEnabled,oauthDiscoveryResponse,approvedCallback } from "../src/lib/mcp/bootstrap";
import { authorizeCoach } from "../src/lib/mcp/authorization";
const env = {VERCEL_ENV:"preview",MCP_ENABLED:"false",MCP_DCR_BOOTSTRAP:"true"};
describe("DCR bootstrap",()=>{
  it("permits discovery only on explicit preview opt-in",()=>expect(previewBootstrapEnabled(env)).toBe(true));
  it.each([{VERCEL_ENV:"production"},{VERCEL_ENV:"development"},{VERCEL_ENV:undefined},{MCP_DCR_BOOTSTRAP:"false"},{MCP_DCR_BOOTSTRAP:undefined},{MCP_ENABLED:"true"}])("rejects other configurations %j",overrides=>expect(previewBootstrapEnabled({...env,...overrides})).toBe(false));
  it("returns only an OAuth challenge, no report or token",async()=>{
    const r=oauthDiscoveryResponse("https://example.test/.well-known/oauth-protected-resource/api/mcp");
    expect(r.status).toBe(401);expect(r.headers.get("cache-control")).toBe("no-store");expect(r.headers.get("www-authenticate")).toContain("resource_metadata=");expect(await r.text()).toBe("");
  });
  const callback="https://chatgpt.com/connector/oauth/example-id";
  it("accepts only the exact approved redirect",()=>expect(approvedCallback(callback,callback)).toBe(true));
  it.each(["https://chatgpt.com.evil.test/connector/oauth/example-id","https://chatgpt.com/connector/oauth/another-id","http://chatgpt.com/connector/oauth/example-id","https://chatgpt.com/connector/oauth/example-id?extra=1","https://user@chatgpt.com/connector/oauth/example-id","https://chatgpt.com/connector/oauth/example-id#fragment","not a URL"])("rejects %s",actual=>expect(approvedCallback(actual,callback)).toBe(false));
  it("DCR registration alone does not authorize even an existing coach",async()=>{
    const config={issuer:"https://test.supabase.co/auth/v1",resource:"https://example.test/api/mcp",audience:"https://example.test/api/mcp",clientId:"manually-approved",coachIds:["coach-1"]};
    const token="abc."+Buffer.from(JSON.stringify({iss:config.issuer,exp:2000,sub:"coach-1",role:"authenticated",aud:config.audience,client_id:"new-dcr-client"})).toString("base64url")+".def";
    expect(await authorizeCoach(token,config,async()=>({id:"coach-1",email_confirmed_at:"2026-01-01"}),1000)).toBe("forbidden");
  });
});
