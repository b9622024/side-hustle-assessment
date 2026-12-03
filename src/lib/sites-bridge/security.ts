import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const PATH = "/api/integrations/sites/report";
export const FIXTURE_ID = "SH-20990101-000001";
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const REPORT = /^SH-\d{8}-[A-F0-9]{6}$/;
const HEX = /^[a-f0-9]{64}$/;
const NONCE = /^[a-f0-9]{32}$/;
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
type Env = Record<string, string | undefined>;
type Config = { secret: string; service: string; coaches: string[]; realReports: boolean };
export function config(env: Env): Config | null {
  if (!["preview", "production"].includes(env.VERCEL_ENV ?? "") || env.SITES_BRIDGE_ENABLED !== "true") return null;
  const secret = env.SITES_BRIDGE_HMAC_SECRET ?? "";
  const service = env.SITES_BRIDGE_SERVICE_ID ?? "";
  const coaches = (env.SITES_BRIDGE_COACH_IDS ?? "").split(",").map(x => x.trim()).filter(Boolean);
  if (!HEX.test(secret) || !ID.test(service) || !coaches.length || coaches.some(x => !ID.test(x))) return null;
  return { secret, service, coaches, realReports: env.SITES_BRIDGE_REAL_REPORTS_ENABLED === "true" };
}
export function canonical(service: string, coach: string, timestamp: string, nonce: string, body: Uint8Array) {
  return ["sites-bridge-v1", "POST", PATH, service, coach, timestamp, nonce, createHash("sha256").update(body).digest("hex")].join("\n");
}
export function sign(secret: string, message: string) {
  return createHmac("sha256", Buffer.from(secret, "hex")).update(message, "utf8").digest("hex");
}
export async function claimNonce(c: Config, nonce: string, rpc: (hash: string) => PromiseLike<{data: unknown; error: unknown}>) {
  const hash = createHash("sha256").update("sh:sites:v1:" + c.service + ":" + nonce).digest("hex");
  const {data, error} = await rpc(hash);
  if (error || typeof data !== "boolean") throw new Error("NONCE_STORE_UNAVAILABLE");
  return data;
}
function reply(status: number, code: string) { return Response.json({ error: code }, { status, headers }); }
export async function handleBridge(request: Request, env: Env, deps: {
  now?: () => number;
  claim: (c: Config, nonce: string) => Promise<boolean>;
  fixture: () => unknown;
  load?: (reportId: string) => Promise<unknown | null>;
}) {
  const c = config(env);
  if (!c) return reply(503, "BRIDGE_DISABLED");
  const url = new URL(request.url);
  if (request.method !== "POST" || url.pathname !== PATH || url.search || request.headers.has("origin")) return reply(400, "INVALID_REQUEST");
  const service = request.headers.get("x-sites-service") ?? "";
  const coach = request.headers.get("x-sites-coach") ?? "";
  const timestamp = request.headers.get("x-sites-timestamp") ?? "";
  const nonce = request.headers.get("x-sites-nonce") ?? "";
  const signature = request.headers.get("x-sites-signature") ?? "";
  if (!ID.test(service) || !ID.test(coach) || !/^\d{10}$/.test(timestamp) || !NONCE.test(nonce) || !HEX.test(signature)) return reply(401, "UNAUTHORIZED");
  if (Math.abs(Math.floor((deps.now?.() ?? Date.now()) / 1000) - Number(timestamp)) > 60) return reply(401, "UNAUTHORIZED");
  if (service !== c.service || !c.coaches.includes(coach)) return reply(403, "FORBIDDEN");
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return reply(415, "INVALID_CONTENT_TYPE");
  const reader = request.body?.getReader();
  if (!reader) return reply(400, "INVALID_REQUEST");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) { await reader.cancel(); return reply(413, "BODY_TOO_LARGE"); }
      chunks.push(value);
    }
  } catch { return reply(400, "INVALID_REQUEST"); }
  const body = Buffer.concat(chunks);
  const expected = sign(c.secret, canonical(service, coach, timestamp, nonce, body));
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(signature, "hex"))) return reply(401, "UNAUTHORIZED");
  let input: unknown;
  try { input = JSON.parse(new TextDecoder("utf-8", {fatal:true}).decode(body)); } catch { return reply(400, "INVALID_REQUEST"); }
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).length !== 1 || !("report_id" in input) || typeof input.report_id !== "string" || !REPORT.test(input.report_id)) return reply(400, "INVALID_REPORT_ID");
  try {
    if (!await deps.claim(c, nonce)) return reply(409, "REPLAY_REJECTED");
  } catch { return reply(503, "NONCE_STORE_UNAVAILABLE"); }
  if (input.report_id === FIXTURE_ID) return Response.json(deps.fixture(), { headers });
  if (!c.realReports) return reply(404, "REPORT_NOT_FOUND");
  if (!deps.load) return reply(503, "BRIDGE_DISABLED");
  try {
    const report = await deps.load(input.report_id);
    return report === null ? reply(404, "REPORT_NOT_FOUND") : Response.json(report, { headers });
  } catch {
    return reply(503, "REPORT_LOOKUP_UNAVAILABLE");
  }
}
