export function previewBootstrapEnabled(env: Record<string,string|undefined>) {
  return env.VERCEL_ENV === "preview" && env.MCP_ENABLED !== "true" && env.MCP_DCR_BOOTSTRAP === "true";
}
export function oauthDiscoveryResponse(metadata: string) {
  return new Response(null,{status:401,headers:{"Cache-Control":"no-store","WWW-Authenticate":'Bearer resource_metadata="'+metadata+'"'}});
}
export function approvedCallback(actual: string, expected: string) {
  try {
    const a = new URL(actual), b = new URL(expected);
    return a.protocol === "https:" && a.origin === "https://chatgpt.com" && !a.username && !a.password && !a.hash && a.href === b.href;
  } catch {return false;}
}
