import { describe, it, expect, vi } from "vitest";
import { handleMcp } from "../src/lib/mcp/protocol";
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
