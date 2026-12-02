-- REVIEW TEMPLATE ONLY. Do not enable until preview URL, OAuth client and existing hook are checked.
-- Replace all three placeholders with actual registered client ID and exact preview MCP resource.
-- This changes no assessment rows. Existing hook, if any, must be preserved/integrated.
begin;
create function public.side_hustle_mcp_access_token_hook(event jsonb)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare
  claims jsonb := event->'claims';
  approved_client constant text := 'REPLACE_WITH_REGISTERED_OAUTH_CLIENT_ID';
  approved_coach constant text := 'REPLACE_WITH_APPROVED_COACH_UID';
  resource constant text := 'REPLACE_WITH_EXACT_HTTPS_PREVIEW_MCP_URL';
begin
  if approved_client like 'REPLACE_%' or approved_coach like 'REPLACE_%' or resource like 'REPLACE_%' then
    return jsonb_build_object('claims', claims);
  end if;
  if claims->>'client_id' = approved_client
    and event->>'user_id' = approved_coach
    and claims->>'sub' = approved_coach
    and claims->>'role' = 'authenticated'
    and claims->>'is_anonymous' = 'false'
    and event->>'authentication_method' in ('oauth_provider/authorization_code','token_refresh')
  then
    claims := jsonb_set(claims, '{aud}', to_jsonb(resource));
  end if;
  return jsonb_build_object('claims', claims);
end;
$$;
revoke all on function public.side_hustle_mcp_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.side_hustle_mcp_access_token_hook(jsonb) to supabase_auth_admin;
commit;
-- Rollback: disable this hook in Authentication > Hooks first; then drop this function.
-- Verify signed token audience AND Supabase getUser acceptance before enabling report access.
