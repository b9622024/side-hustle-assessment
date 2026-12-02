import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../src/app/.well-known/oauth-protected-resource/api/mcp/route";

const resource = "https://preview.example.test/api/mcp";
const issuer = "https://example.supabase.co";
beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("MCP_ENABLED", "false");
  vi.stubEnv("MCP_DCR_BOOTSTRAP", "true");
  vi.stubEnv("MCP_RESOURCE_URL", resource);
  vi.stubEnv("SUPABASE_URL", issuer);
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret-test-value");
});
afterEach(() => vi.unstubAllEnvs());

describe("MCP metadata diagnostics", () => {
  it("returns standard OAuth metadata when preview discovery is ready", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({resource, authorization_servers:[issuer+"/auth/v1"], scopes_supported:["openid"], bearer_methods_supported:["header"]});
  });
  it.each([
    ["MCP_DCR_BOOTSTRAP", "false", "bootstrap_enabled"],
    ["VERCEL_ENV", "", "system_environment_present"],
    ["VERCEL_ENV", "development", "preview_environment"],
    ["MCP_RESOURCE_URL", "invalid-sensitive-config-value", "resource_url_valid"],
    ["SUPABASE_URL", "", "supabase_url_configured"]
  ])("returns only boolean diagnostics for %s", async (key, value, field) => {
    vi.stubEnv(key,value);
    const res = GET();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.text();
    const diagnostics = JSON.parse(body);
    expect(Object.keys(diagnostics).sort()).toEqual(["preview_environment","system_environment_present","bootstrap_enabled","report_access_enabled","resource_url_valid","supabase_url_configured","discovery_enabled"].sort());
    expect(Object.values(diagnostics).every(v => typeof v === "boolean")).toBe(true);
    expect(diagnostics[field]).toBe(false);
    expect(diagnostics.report_access_enabled).toBe(false);
    for (const secret of [resource,issuer,"secret-test-value","invalid-sensitive-config-value"]) expect(body).not.toContain(secret);
  });
  it("does not expose diagnostics or discovery in production with report access disabled", async () => {
    vi.stubEnv("VERCEL_ENV","production");
    const res = GET();
    expect(res.status).toBe(503);
    expect(await res.text()).toBe("");
  });
});
