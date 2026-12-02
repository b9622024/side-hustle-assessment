import { describe, it, expect, vi } from "vitest";
import { handleBridge, canonical, sign, PATH, FIXTURE_ID, claimNonce, config } from "../src/lib/sites-bridge/security";
const now = 1796256000000;
const secret = "a".repeat(64);
const env = { VERCEL_ENV:"preview", SITES_BRIDGE_ENABLED:"true", SITES_BRIDGE_REAL_REPORTS_ENABLED:"false", SITES_BRIDGE_HMAC_SECRET:secret, SITES_BRIDGE_SERVICE_ID:"test-service", SITES_BRIDGE_COACH_IDS:"coach1", SITES_BRIDGE_REDIS_URL:"https://test.upstash.io", SITES_BRIDGE_REDIS_TOKEN:"test-only" };
function request(opts: { coach?:string; service?:string; timestamp?:string; nonce?:string; body?:string; signature?:string; origin?:string; contentType?:string; query?:string } = {}) {
  const coach=opts.coach??"coach1", service=opts.service??"test-service", timestamp=opts.timestamp??String(now/1000), nonce=opts.nonce??"b".repeat(32), body=opts.body??JSON.stringify({report_id:FIXTURE_ID});
  return new Request("https://preview.example.com"+PATH+(opts.query??""), {method:"POST",body,headers:{"content-type":opts.contentType??"application/json","x-sites-coach":coach,"x-sites-service":service,"x-sites-timestamp":timestamp,"x-sites-nonce":nonce,"x-sites-signature":opts.signature??sign(secret,canonical(service,coach,timestamp,nonce,Buffer.from(body))),...(opts.origin?{origin:opts.origin}:{})}});
}
function deps() { return {now:()=>now,claim:vi.fn(async()=>true),fixture:vi.fn(()=>({report_meta:{synthetic:true}}))}; }
describe("Sites bridge",()=>{
 it("returns fixture and no-store",async()=>{const d=deps();const r=await handleBridge(request(),env,d);expect(r.status).toBe(200);expect(r.headers.get("cache-control")).toContain("no-store");expect(await r.json()).toEqual({report_meta:{synthetic:true}});});
 for (const [name,patch] of Object.entries({disabled:{SITES_BRIDGE_ENABLED:"false"},production:{VERCEL_ENV:"production"},real:{SITES_BRIDGE_REAL_REPORTS_ENABLED:"true"},missingSecret:{SITES_BRIDGE_HMAC_SECRET:""},missingCoach:{SITES_BRIDGE_COACH_IDS:""},badRedis:{SITES_BRIDGE_REDIS_URL:"https://evil.example"},missingToken:{SITES_BRIDGE_REDIS_TOKEN:""}})) it("fails closed: "+name,async()=>{const d=deps();expect((await handleBridge(request(),{...env,...patch},d)).status).toBe(503);expect(d.claim).not.toHaveBeenCalled();expect(d.fixture).not.toHaveBeenCalled();});
 for (const [name,opts,status] of [
 ["wrong coach",{coach:"other"},403],["wrong service",{service:"other"},403],["old",{timestamp:String(now/1000-61)},401],["future",{timestamp:String(now/1000+61)},401],["bad signature",{signature:"0".repeat(64)},401],["bad nonce",{nonce:"xyz"},401],["bad JSON",{body:"{"},400],["extra field",{body:'{"report_id":"SH-20990101-000001","extra":1}'},400],["invalid ID",{body:'{"report_id":"wrong"}'},400],["origin",{origin:"https://example.com"},400],["query",{query:"?foo=1"},400],["large",{body:"a".repeat(1025)},413],["type",{contentType:"text/plain"},415]
 ] as const) it("rejects "+name,async()=>{const d=deps();expect((await handleBridge(request(opts),env,d)).status).toBe(status);expect(d.claim).not.toHaveBeenCalled();expect(d.fixture).not.toHaveBeenCalled();});
 it("rejects unsigned",async()=>{const d=deps();expect((await handleBridge(new Request("https://preview.example.com"+PATH,{method:"POST"}),env,d)).status).toBe(401);});
 it("never loads a non-fixture report",async()=>{const d=deps();expect((await handleBridge(request({body:'{"report_id":"SH-20990101-000002"}'}),env,d)).status).toBe(404);expect(d.fixture).not.toHaveBeenCalled();});
 it("rejects replay",async()=>{const d=deps();d.claim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);expect((await handleBridge(request(),env,d)).status).toBe(200);expect((await handleBridge(request(),env,d)).status).toBe(409);expect(d.fixture).toHaveBeenCalledTimes(1);});
 it("fails closed when nonce store fails",async()=>{const d=deps();d.claim.mockRejectedValueOnce(new Error("offline"));expect((await handleBridge(request(),env,d)).status).toBe(503);expect(d.fixture).not.toHaveBeenCalled();});
 it("uses atomic Redis SET NX EX",async()=>{const f=vi.fn(async(_url:unknown,_init:unknown)=>Response.json({result:"OK"}));expect(await claimNonce(config(env)!,"b".repeat(32),f as unknown as typeof fetch)).toBe(true);expect(JSON.parse((f.mock.calls[0]?.[1] as RequestInit).body as string)).toEqual(["SET","sh:sites:v1:test-service:"+"b".repeat(32),"1","NX","EX",180]);});
 it("interprets Redis null as replay",async()=>{expect(await claimNonce(config(env)!,"b".repeat(32),async()=>Response.json({result:null}))).toBe(false);});
 it("rejects unexpected Redis response",async()=>{await expect(claimNonce(config(env)!,"b".repeat(32),async()=>Response.json({result:1}))).rejects.toThrow();});
});
