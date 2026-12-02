import { describe, it, expect, vi } from "vitest";
import { authorizeCoach, type OAuthConfig } from "../src/lib/mcp/authorization";
import { handleMcp } from "../src/lib/mcp/protocol";
const config: OAuthConfig = { issuer:"https://test.supabase.co/auth/v1", resource:"https://example.test/api/mcp", audience:"https://example.test/api/mcp", clientId:"approved-client", coachIds:["coach-1"] };
const claims = { sub:"coach-1", exp:2000, iss:config.issuer, role:"authenticated", aud:config.audience, client_id:config.clientId };
const jwt = (overrides: Record<string,unknown> = {}) => "abc."+Buffer.from(JSON.stringify({...claims,...overrides})).toString("base64url")+".def";
const user = { id:"coach-1", email_confirmed_at:"2026-01-01", is_anonymous:false };
describe("OAuth authorization gate",()=>{
  it("accepts only verified coach with exact resource and client",async()=>{
    const verify=vi.fn(async()=>user);
    expect(await authorizeCoach(jwt(),config,verify,1000)).toBe("coach");
    expect(verify).toHaveBeenCalledWith(jwt());
  });
  it.each([{aud:"authenticated"},{aud:"https://other.test/api/mcp"},{aud:undefined},{client_id:"wrong"},{client_id:undefined},{sub:"other"},{exp:999},{exp:undefined},{nbf:1001},{iss:"https://wrong.test"},{role:"anon"}])("rejects invalid claims %j before verification",async overrides=>{
    const verify=vi.fn(async()=>user);
    expect(await authorizeCoach(jwt(overrides),config,verify,1000)).not.toBe("coach");
    expect(verify).not.toHaveBeenCalled();
  });
  it.each([null,{...user,id:"other"},{...user,is_anonymous:true},{...user,email_confirmed_at:undefined}])("rejects unverified or unauthorized identity %j",async identity=>{
    expect(await authorizeCoach(jwt(),config,async()=>identity,1000)).not.toBe("coach");
  });
  it("rejects failed signature or identity verification",async()=>{
    expect(await authorizeCoach(jwt(),config,async()=>{throw new Error("invalid signature")},1000)).toBe("unauthenticated");
  });
  it.each([{coachIds:[]},{clientId:""},{audience:""},{audience:"https://wrong.test"}])("fails closed for incomplete config %j",async overrides=>{
    const verify=vi.fn(async()=>user);
    expect(await authorizeCoach(jwt(),{...config,...overrides},verify,1000)).not.toBe("coach");
    expect(verify).not.toHaveBeenCalled();
  });
  it("never calls report loader for incorrect audience",async()=>{
    const load=vi.fn();
    const request=new Request(config.resource,{method:"POST",headers:{authorization:"Bearer "+jwt({aud:"authenticated"})},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"get_side_hustle_report",arguments:{report_id:"SH-20261202-ABCDEF"}}})});
    const response=await handleMcp(request,{load,authorize:token=>authorizeCoach(token,config,async()=>user,1000)},config.resource);
    expect(response.status).toBe(403);expect(load).not.toHaveBeenCalled();expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
