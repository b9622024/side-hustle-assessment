-- Applied separately via Supabase migration sites_bridge_private_nonce_store.
create schema sites_bridge_private;
revoke all on schema sites_bridge_private from public, anon, authenticated, service_role;
grant usage on schema sites_bridge_private to service_role;
create table sites_bridge_private.nonces (nonce_hash text primary key check (nonce_hash ~ '^[a-f0-9]{64}$'), expires_at timestamptz not null);
alter table sites_bridge_private.nonces enable row level security;
revoke all on table sites_bridge_private.nonces from public, anon, authenticated, service_role;
grant select (nonce_hash, expires_at), insert (nonce_hash, expires_at), delete on sites_bridge_private.nonces to service_role;
create index sites_bridge_nonces_expiry_idx on sites_bridge_private.nonces (expires_at);
create function public.claim_sites_bridge_nonce(p_nonce_hash text)
returns boolean language plpgsql volatile security invoker set search_path = '' as $$
declare claimed boolean; now_at timestamptz := pg_catalog.clock_timestamp();
begin
 if p_nonce_hash is null or p_nonce_hash !~ '^[a-f0-9]{64}$' then raise exception 'invalid nonce hash' using errcode = '22023'; end if;
 delete from sites_bridge_private.nonces where expires_at <= now_at;
 insert into sites_bridge_private.nonces(nonce_hash, expires_at) values (p_nonce_hash, now_at + interval '180 seconds') on conflict (nonce_hash) do nothing returning true into claimed;
 return coalesce(claimed, false);
end;
$$;
revoke all on function public.claim_sites_bridge_nonce(text) from public, anon, authenticated, service_role;
grant execute on function public.claim_sites_bridge_nonce(text) to service_role;
notify pgrst, 'reload schema';
