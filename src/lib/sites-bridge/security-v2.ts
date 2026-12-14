import { createHash, createPublicKey, verify } from "node:crypto";

// Independent ECDSA P-256 bridge (v2). Does not touch the v1 HMAC endpoint,
// scoring logic, or the customer database.
// Public key only — no private/secret key is stored server-side.
export const PATH_V2 = "/api/integrations/sites/report-v2";
export const FIXTURE_ID = "SH-20990101-000001";
export const SERVICE_ID_V2 = "side-hustle-sites-production-v2";
export const KEY_ID_V2 =
  "eac1265eaf74c06e8d5bb7da54cb0e8ac52b30c3f585387d48d51fa106e82ea2";
// SPKI DER Base64. Verified: sha256(DER) === KEY_ID_V2, curve prime256v1.
export const PUBLIC_KEY_SPKI_B64 =
  "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEzsv0Ig1q0SvdJEbifi6HdrGibcytAQ36MxNEPUXRRBTot8xmzHGEr7bLM5iGbZ8hq7ldjZYOkD3x/yhxySp23w==";

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const REPORT = /^SH-\d{8}-[A-F0-9]{6}$/;
const SIG_HEX = /^[a-f0-9]{128}$/; // IEEE-P1363 r||s, 64 bytes
const NONCE = /^[a-f0-9]{32}$/;
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
type Env = Record<string, string | undefined>;
export type ConfigV2 = { coaches: string[]; realReports: boolean };

export function configV2(env: Env): ConfigV2 | null {
  // Default OFF: requires explicit SITES_BRIDGE_V2_ENABLED=true in
  // preview/production. Real reports default OFF separately.
  if (!["preview", "production"].includes(env.VERCEL_ENV ?? "")) return null;
  if (env.SITES_BRIDGE_V2_ENABLED !== "true") return null;
  // Independent v2 whitelist; does not reuse the v1 HMAC coach list.
  const coaches = (env.SITES_BRIDGE_V2_COACH_IDS ?? "")
    .split(",").map((x) => x.trim()).filter(Boolean);
  if (!coaches.length || coaches.some((x) => !ID.test(x))) return null;
  return {
    coaches,
    realReports: env.SITES_BRIDGE_V2_REAL_REPORTS_ENABLED === "true",
  };
}

export function canonicalV2(
  service: string, keyId: string, coach: string,
  timestamp: string, nonce: string, body: Uint8Array,
) {
  // LF-joined, no trailing newline. SHA256(body) as lowercase hex,
  // matching the v1 convention.
  return [
    "sites-bridge-v2", "POST", PATH_V2, service, keyId, coach,
    timestamp, nonce, createHash("sha256").update(body).digest("hex"),
  ].join("\n");
}

export function verifySignatureV2(message: string, signatureHex: string) {
  try {
    const key = createPublicKey({
      key: Buffer.from(PUBLIC_KEY_SPKI_B64, "base64"),
      format: "der", type: "spki",
    });
    return verify(
      "sha256", Buffer.from(message, "utf8"),
      { key, dsaEncoding: "ieee-p1363" },
      Buffer.from(signatureHex, "hex"),
    );
  } catch {
    return false;
  }
}

export async function claimNonceV2(
  nonce: string,
  rpc: (hash: string) => PromiseLike<{ data: unknown; error: unknown }>,
) {
  // Separate namespace from v1 so nonces never collide across bridges.
  const hash = createHash("sha256")
    .update("sh:sites:v2:" + SERVICE_ID_V2 + ":" + nonce).digest("hex");
  const { data, error } = await rpc(hash);
  if (error || typeof data !== "boolean")
    throw new Error("NONCE_STORE_UNAVAILABLE");
  return data;
}

function reply(status: number, code: string) {
  return Response.json({ error: code }, { status, headers });
}

export async function handleBridgeV2(request: Request, env: Env, deps: {
  now?: () => number;
  claim: (nonce: string) => Promise<boolean>;
  fixture: () => unknown;
  load?: (reportId: string) => Promise<unknown | null>;
}) {
  const c = configV2(env);
  if (!c) return reply(503, "BRIDGE_DISABLED");
  const url = new URL(request.url);
  if (request.method !== "POST" || url.pathname !== PATH_V2 || url.search ||
      request.headers.has("origin")) return reply(400, "INVALID_REQUEST");
  const service = request.headers.get("x-sites-service") ?? "";
  const keyId = request.headers.get("x-sites-key-id") ?? "";
  const coach = request.headers.get("x-sites-coach") ?? "";
  const timestamp = request.headers.get("x-sites-timestamp") ?? "";
  const nonce = request.headers.get("x-sites-nonce") ?? "";
  const signature = request.headers.get("x-sites-signature") ?? "";
  if (!ID.test(service) || !ID.test(coach) || !/^\d{10}$/.test(timestamp) ||
      !NONCE.test(nonce) || !SIG_HEX.test(signature))
    return reply(401, "UNAUTHORIZED");
  if (Math.abs(Math.floor((deps.now?.() ?? Date.now()) / 1000) -
      Number(timestamp)) > 60) return reply(401, "UNAUTHORIZED");
  if (service !== SERVICE_ID_V2 || keyId !== KEY_ID_V2 ||
      !c.coaches.includes(coach)) return reply(403, "FORBIDDEN");
  if (request.headers.get("content-type")?.split(";")[0]?.trim()
      .toLowerCase() !== "application/json")
    return reply(415, "INVALID_CONTENT_TYPE");
  const reader = request.body?.getReader();
  if (!reader) return reply(400, "INVALID_REQUEST");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1024) { await reader.cancel(); return reply(413, "BODY_TOO_LARGE"); }
      chunks.push(value);
    }
  } catch { return reply(400, "INVALID_REQUEST"); }
  const body = Buffer.concat(chunks);
  if (!verifySignatureV2(
    canonicalV2(service, keyId, coach, timestamp, nonce, body), signature))
    return reply(401, "UNAUTHORIZED");
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch { return reply(400, "INVALID_REQUEST"); }
  if (!input || typeof input !== "object" || Array.isArray(input) ||
      Object.keys(input).length !== 1 || !("report_id" in input) ||
      typeof input.report_id !== "string" || !REPORT.test(input.report_id))
    return reply(400, "INVALID_REPORT_ID");
  try {
    if (!await deps.claim(nonce)) return reply(409, "REPLAY_REJECTED");
  } catch { return reply(503, "NONCE_STORE_UNAVAILABLE"); }
  if (input.report_id === FIXTURE_ID)
    return Response.json(deps.fixture(), { headers });
  // Real reports stay off until SITES_BRIDGE_V2_REAL_REPORTS_ENABLED=true,
  // set only after fixture acceptance passes.
  if (!c.realReports) return reply(404, "REPORT_NOT_FOUND");
  if (!deps.load) return reply(503, "BRIDGE_DISABLED");
  try {
    const report = await deps.load(input.report_id);
    return report === null
      ? reply(404, "REPORT_NOT_FOUND")
      : Response.json(report, { headers });
  } catch {
    return reply(503, "REPORT_LOOKUP_UNAVAILABLE");
  }
}
