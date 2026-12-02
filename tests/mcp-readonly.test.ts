import { describe, it, expect, vi } from "vitest";
import { handleMcp } from "../src/lib/mcp/protocol";
import { parseOAuthPayload } from "../src/lib/mcp/token";
const id = "SH-20261202-ABCDEF";
const metadata = "https://example.test/.well-known/oauth-protected-resource/api/mcp";
const req = (method: string, params: unknown = {}, token = "test") => new Request("https://example.test/api/mcp", { method: "POST", headers: token ? { authorization: "Bearer " + token } : {}, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
const call = (report_id: string) => ({ name: "get_side_hustle_report", arguments: { report_id } });
describe("MCP read-only protocol", () => {
  it("rejects unauthenticated calls before data access", async () => {
    const load = vi.fn(); const authorize = vi.fn();
    expect((await handleMcp(req("tools/call", call(id), ""), { load, authorize }, metadata)).status).toBe(401);
    expect(load).not.toHaveBeenCalled(); expect(authorize).not.toHaveBeenCalled();
  });
  it("rejects non-coach calls before data access", async () => {
    const load = vi.fn();
    expect((await handleMcp(req("tools/call", call(id)), { load, authorize: async () => "forbidden" }, metadata)).status).toBe(403);
    expect(load).not.toHaveBeenCalled();
  });
  it("rejects invalid IDs and exposes only the read-only tool", async () => {
    const load = vi.fn(); const deps = { load, authorize: async () => "coach" as const };
    const invalid = await (await handleMcp(req("tools/call", call("bad")), deps, metadata)).json();
    expect(invalid.error.code).toBe(-32602); expect(load).not.toHaveBeenCalled();
    const list = await (await handleMcp(req("tools/list"), deps, metadata)).json();
    expect(list.result.tools).toHaveLength(1); expect(list.result.tools[0].annotations.readOnlyHint).toBe(true);
  });
  it("returns exact loaded JSON, with no transformation", async () => {
    const report = { report_meta: { report_id: id }, consultation_context: { saved: true }, readiness: { score: 4.2 } };
    const load = vi.fn(async () => report);
    const result = await (await handleMcp(req("tools/call", call(id)), { load, authorize: async () => "coach" }, metadata)).json();
    expect(load).toHaveBeenCalledWith(id);
    expect(result.result.structuredContent).toEqual(report);
    expect(JSON.parse(result.result.content[0].text)).toEqual(report);
  });
  it("does not leak errors or missing reports", async () => {
    for (const load of [async () => null, async () => { throw new Error("secret"); }]) {
      const r = await (await handleMcp(req("tools/call", call(id)), { load, authorize: async () => "coach" }, metadata)).json();
      expect(r.result.isError).toBe(true); expect(JSON.stringify(r)).not.toContain("secret");
    }
  });
});

describe("MCP token and runtime input validation", () => {
  it.each(["", "Bearer", "Bearer ", "Basic abc", "Bearer abc def"])("rejects invalid authorization header %s before authorization or lookup", async (header) => {
    const authorize = vi.fn(); const load = vi.fn();
    const request = new Request("https://example.test/api/mcp", { method: "POST", headers: { authorization: header }, body: "{}" });
    expect((await handleMcp(request, { authorize, load }, metadata)).status).toBe(401);
    expect(authorize).not.toHaveBeenCalled(); expect(load).not.toHaveBeenCalled();
  });
  it.each(["", "abc", "abc..def", "abc.e30", "abc.e30.def.extra", "abc.!.def", "abc.bm90LWpzb24.def", "abc.bnVsbA.def", "abc.W10.def", "abc.MQ.def"])("rejects malformed JWT %s", token => {
    expect(parseOAuthPayload(token)).toBeNull();
  });
  it("parses well-formed payload without treating it as authenticated", () => {
    const payload = { client_id: "test-client", aud: ["resource"] };
    expect(parseOAuthPayload("abc." + Buffer.from(JSON.stringify(payload)).toString("base64url") + ".def")).toEqual(payload);
  });
  it("denies rejected authorization before lookup", async () => {
    const load = vi.fn();
    const response = await handleMcp(req("tools/call", call(id)), { load, authorize: async () => { throw new Error("invalid token"); } }, metadata);
    expect(response.status).toBe(401); expect(load).not.toHaveBeenCalled();
  });
  it.each([undefined, null, 123, {}, "unsupported"])("negotiates a defined protocol version for %s", async protocolVersion => {
    const response = await handleMcp(req("initialize", { protocolVersion }), { load: vi.fn(), authorize: async () => "coach" }, metadata);
    expect((await response.json()).result.protocolVersion).toBe("2025-11-25");
  });
  it("preserves supported protocol versions", async () => {
    const response = await handleMcp(req("initialize", { protocolVersion: "2025-06-18" }), { load: vi.fn(), authorize: async () => "coach" }, metadata);
    expect((await response.json()).result.protocolVersion).toBe("2025-06-18");
  });
  it.each([null, [], "bad", 1])("rejects malformed tool arguments %s", async args => {
    const load = vi.fn();
    const response = await handleMcp(req("tools/call", { name: "get_side_hustle_report", arguments: args }), { load, authorize: async () => "coach" }, metadata);
    expect((await response.json()).error.code).toBe(-32602);
    expect(load).not.toHaveBeenCalled();
  });
});
