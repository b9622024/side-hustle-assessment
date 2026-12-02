import { parseOAuthPayload } from "./token";
export type CoachIdentity = "coach" | "unauthenticated" | "forbidden";
type VerifiedUser = { id: string; is_anonymous?: boolean; email_confirmed_at?: string };
export type OAuthConfig = { issuer: string; resource: string; audience: string; clientId: string; coachIds: string[] };
export async function authorizeCoach(token: string, config: OAuthConfig, verify: (token: string) => Promise<VerifiedUser | null>, now = Date.now()/1000): Promise<CoachIdentity> {
  const payload = parseOAuthPayload(token);
  if (!payload || typeof payload.exp !== "number" || !Number.isFinite(payload.exp) || payload.exp <= now || payload.iss !== config.issuer || payload.role !== "authenticated" || typeof payload.sub !== "string") return "unauthenticated";
  if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || payload.nbf > now)) return "unauthenticated";
  if (!config.issuer || !config.clientId || !config.audience || config.audience !== config.resource || !config.coachIds.length) return "forbidden";
  const audiences: unknown[] = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (payload.client_id !== config.clientId || !audiences.includes(config.audience) || !config.coachIds.includes(payload.sub)) return "forbidden";
  try {
    const user = await verify(token);
    if (!user || user.is_anonymous || !user.email_confirmed_at) return "unauthenticated";
    if (user.id !== payload.sub || !config.coachIds.includes(user.id)) return "forbidden";
    return "coach";
  } catch { return "unauthenticated"; }
}
