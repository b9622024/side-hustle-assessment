# MCP deployment gate

Branch base: staging (not the older main branch). No database migration or assessment writes.
Route: POST /api/mcp. Tool: get_side_hustle_report. Calls getCoachAssessment and buildFullAssessmentJson, the same data and serializer as the coach page.

## Before enabling
- Existing coach login is a shared password; it is not an individual OAuth identity. Supabase Auth currently has no users. Provision individually authorized coach accounts and disable open signup if appropriate.
- Enable Supabase OAuth 2.1 server, configure a consent/login UI and registered ChatGPT client with PKCE and approved redirect URI. Configure an access-token hook to issue a resource-specific audience and verify OAuth client_id claim. Do not issue these claims to other clients.
- Set server-only MCP_COACH_USER_IDS (comma-separated UUIDs), MCP_OAUTH_CLIENT_ID, MCP_OAUTH_AUDIENCE (resource-specific audience). Leave unset until configured: requests fail closed. Do not copy the database service key or shared coach password to ChatGPT.
- Metadata currently uses production origin; test on preview with an explicitly configured separate resource origin before production. Confirm issuer metadata, resource binding, token expiry and revocation behavior.
- Run npm ci, npm run validate, npm run build. Verify MCP initialization, tools/list, valid call, invalid ID, missing ID, no token, non-coach, wrong client/audience, and JSON deep equality with the existing coach export. Do not log personal data.
- Verify actual production branch and preview deployment in Vercel; do not merge into main (older source) or promote until all checks pass.
- Register the private MCP connection in ChatGPT with OAuth; verify a fresh conversation. Existing analysis plugin should call this tool, then use its current pre-consultation rules, not generate a full script by default.

Status: implementation scaffold only; OAuth provisioning and end-to-end verification pending.
