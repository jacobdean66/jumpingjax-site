-- Transactional Meta account binding and Page credential rotation.
-- Service role only. Every validation failure returns before the first write.
-- Any storage failure rolls the whole call back, so the previous binding or
-- credential stays active.

do $$
begin
  if exists (
    select 1 from public.social_meta_publication_target_bindings
    where binding_state = 'active'
    group by publication_target_id having count(*) > 1
  ) then
    raise exception 'Duplicate active Meta bindings exist. Review them before applying this migration.';
  end if;
  if exists (
    select 1 from public.social_credential_vault_records
    where provider = 'meta' and credential_kind = 'page_access_ref' and lifecycle_phase = 'active'
    group by publication_target_id, provider_account_id, account_ref_id having count(*) > 1
  ) then
    raise exception 'Duplicate active Meta Page credentials exist. Review them before applying this migration.';
  end if;
end;
$$;

create unique index if not exists social_meta_one_active_binding
  on public.social_meta_publication_target_bindings (publication_target_id)
  where binding_state = 'active';

create unique index if not exists social_meta_one_active_page_credential
  on public.social_credential_vault_records (publication_target_id, provider_account_id, account_ref_id)
  where provider = 'meta' and credential_kind = 'page_access_ref' and lifecycle_phase = 'active';

-- The one unambiguous latest connected login for a target, or null.
create or replace function public.current_social_meta_session(p_target text)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  with connected as (
    select session_id, updated_at, max(updated_at) over () as latest
    from public.social_oauth_sessions
    where provider = 'meta' and lifecycle_state = 'connected' and publication_target_id = p_target
  )
  select case when count(*) = 1 then min(session_id) end from connected where updated_at = latest;
$$;

create or replace function public.bind_social_meta_asset(
  p_binding_id text,
  p_publication_target_id text,
  p_discovered_asset_id text,
  p_oauth_session_id text,
  p_admin_actor_id text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_target public.social_publication_targets%rowtype;
  v_parent public.social_publication_targets%rowtype;
  v_asset public.social_meta_discovered_assets%rowtype;
  v_active public.social_meta_publication_target_bindings%rowtype;
  v_parent_asset text;
  v_prior text;
  v_replaced boolean := false;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(trim(p_binding_id), '') = '' or coalesce(trim(p_admin_actor_id), '') = ''
     or coalesce(trim(p_oauth_session_id), '') = '' or coalesce(trim(p_discovered_asset_id), '') = '' then
    return jsonb_build_object('ok', false, 'code', 'binding_request_invalid');
  end if;

  -- The target row lock serializes every bind for this destination.
  select * into v_target from public.social_publication_targets
    where publication_target_id::text = p_publication_target_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'publication_target_not_found');
  end if;

  -- Hold the login so it cannot be disconnected or expire mid-bind.
  perform 1 from public.social_oauth_sessions
    where provider = 'meta' and publication_target_id = p_publication_target_id
    order by session_id for share;
  if public.current_social_meta_session(p_publication_target_id) is distinct from p_oauth_session_id then
    return jsonb_build_object('ok', false, 'code', 'oauth_session_not_connected');
  end if;

  select a.* into v_asset from public.social_meta_discovered_assets a
    join public.social_meta_asset_discovery_runs r on r.discovery_run_id = a.discovery_run_id
    where a.discovered_asset_id = p_discovered_asset_id and r.outcome = 'success'
      and r.oauth_session_id = a.oauth_session_id and r.publication_target_id = p_publication_target_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'discovered_asset_not_found');
  end if;
  if v_asset.oauth_session_id <> p_oauth_session_id then
    return jsonb_build_object('ok', false, 'code', 'oauth_session_mismatch');
  end if;

  if not v_target.enabled or not v_target.owner_managed or v_asset.provider <> 'meta'
     or v_target.platform <> v_asset.publication_target_platform
     or v_target.target_type <> v_asset.asset_kind
     or v_target.target_type <> v_asset.publication_target_type
     or v_asset.external_asset_id !~ '^[1-9][0-9]{0,29}$'
     or v_target.external_target_id <> v_asset.external_asset_id then
    return jsonb_build_object('ok', false, 'code', 'asset_identity_mismatch');
  end if;

  if v_target.platform = 'instagram' then
    select * into v_parent from public.social_publication_targets
      where publication_target_id::text = v_target.metadata ->> 'parentPageTargetId' for share;
    if found then
      select a.external_asset_id into v_parent_asset
        from public.social_meta_publication_target_bindings b
        join public.social_meta_discovered_assets a on a.discovered_asset_id = b.discovered_asset_id
        where b.publication_target_id = v_parent.publication_target_id::text
          and b.binding_state = 'active' and b.asset_kind = 'facebook_page'
          and a.asset_kind = 'facebook_page' and a.oauth_session_id = b.oauth_session_id
          and b.oauth_session_id = public.current_social_meta_session(v_parent.publication_target_id::text);
    end if;
    if v_parent_asset is null or not v_parent.enabled or v_parent.platform <> 'facebook'
       or v_parent.external_target_id <> v_parent_asset
       or v_target.metadata ->> 'parentPageId' is distinct from v_parent_asset
       or v_asset.parent_external_asset_id is distinct from v_parent_asset then
      return jsonb_build_object('ok', false, 'code', 'parent_page_unverified');
    end if;
  end if;

  select * into v_active from public.social_meta_publication_target_bindings
    where publication_target_id = p_publication_target_id and binding_state = 'active' for update;
  if found and v_active.discovered_asset_id = p_discovered_asset_id
     and v_active.oauth_session_id = p_oauth_session_id
     and v_target.metadata #>> '{metaAssetBinding,bindingId}' = v_active.binding_id then
    -- A double tap or a retry after a lost reply returns the same binding.
    return jsonb_build_object('ok', true, 'bindingId', v_active.binding_id, 'replayed', true);
  end if;

  for v_prior in
    update public.social_meta_publication_target_bindings
      set binding_state = 'superseded', superseded_at = v_now
      where publication_target_id = p_publication_target_id and binding_state = 'active'
      returning binding_id
  loop
    v_replaced := true;
    insert into public.social_meta_binding_audit_events
      (audit_event_id, binding_id, publication_target_id, action, outcome, sanitized_detail, admin_actor_id)
      values ('meta-binding-audit:' || gen_random_uuid(), v_prior, p_publication_target_id,
        'supersede', 'success', 'meta_asset_binding_superseded', p_admin_actor_id);
  end loop;

  insert into public.social_meta_publication_target_bindings
    (binding_id, publication_target_id, oauth_session_id, discovered_asset_id, asset_kind,
     external_asset_id_redacted, binding_state, admin_actor_id)
    values (p_binding_id, p_publication_target_id, p_oauth_session_id, p_discovered_asset_id,
      v_asset.asset_kind, v_asset.external_asset_id_redacted, 'active', p_admin_actor_id);

  update public.social_publication_targets set
    display_name = v_asset.display_name,
    updated_at = v_now,
    metadata = metadata || jsonb_build_object('metaAssetBinding', jsonb_build_object(
      'bindingId', p_binding_id, 'discoveredAssetId', p_discovered_asset_id,
      'oauthSessionId', p_oauth_session_id, 'assetKind', v_asset.asset_kind,
      'boundAt', to_char(v_now at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
    where publication_target_id = v_target.publication_target_id;

  insert into public.social_meta_binding_audit_events
    (audit_event_id, binding_id, publication_target_id, action, outcome, sanitized_detail, admin_actor_id)
    values ('meta-binding-audit:' || gen_random_uuid(), p_binding_id, p_publication_target_id,
      case when v_replaced then 'rebind' else 'create' end, 'success', 'meta_asset_binding_success', p_admin_actor_id);

  return jsonb_build_object('ok', true, 'bindingId', p_binding_id, 'replayed', false);
end;
$$;

-- Replace one Page credential. Retire, create, lifecycle and audit commit together.
create or replace function public.rotate_social_meta_page_credential(
  p_oauth_session_id text,
  p_account jsonb,
  p_vault jsonb,
  p_lifecycle jsonb,
  p_audit jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_vault public.social_credential_vault_records%rowtype;
  v_lifecycle public.social_credential_lifecycle_states%rowtype;
  v_account public.social_credential_provider_accounts%rowtype;
  v_audit public.social_credential_audit_events%rowtype;
  v_retired integer;
begin
  v_vault := jsonb_populate_record(null::public.social_credential_vault_records, p_vault);
  v_lifecycle := jsonb_populate_record(null::public.social_credential_lifecycle_states, p_lifecycle);
  v_account := jsonb_populate_record(null::public.social_credential_provider_accounts, p_account);
  v_audit := jsonb_populate_record(null::public.social_credential_audit_events, p_audit);

  if v_vault.provider is distinct from 'meta' or v_vault.credential_kind is distinct from 'page_access_ref'
     or v_vault.lifecycle_phase is distinct from 'active' or v_lifecycle.lifecycle_phase is distinct from 'active'
     or v_vault.revoked_at is not null or v_vault.superseded_at is not null
     or v_lifecycle.credential_ref_id is distinct from v_vault.credential_ref_id
     or v_audit.credential_ref_id is distinct from v_vault.credential_ref_id
     or v_audit.action is distinct from 'create' or v_audit.outcome is distinct from 'success'
     or v_lifecycle.account_ref_id is distinct from v_vault.account_ref_id
     or v_account.provider is distinct from 'meta'
     or v_account.provider_account_id is distinct from v_vault.provider_account_id
     or v_account.account_ref_id is distinct from v_vault.account_ref_id
     or v_account.publication_target_id is distinct from v_vault.publication_target_id then
    return jsonb_build_object('ok', false, 'code', 'page_credential_invalid');
  end if;

  -- Same lock as binding, so a rebind and a rotation cannot interleave.
  perform 1 from public.social_publication_targets
    where publication_target_id::text = v_vault.publication_target_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'publication_target_not_found');
  end if;
  perform 1 from public.social_oauth_sessions
    where provider = 'meta' and publication_target_id = v_vault.publication_target_id
    order by session_id for share;
  if public.current_social_meta_session(v_vault.publication_target_id) is distinct from p_oauth_session_id then
    return jsonb_build_object('ok', false, 'code', 'oauth_session_not_connected');
  end if;

  insert into public.social_credential_provider_accounts select v_account.*
    on conflict (provider_account_id) do nothing;
  update public.social_credential_vault_records
    set lifecycle_phase = 'superseded', superseded_at = clock_timestamp()
    where provider = 'meta' and credential_kind = 'page_access_ref' and lifecycle_phase = 'active'
      and publication_target_id = v_vault.publication_target_id
      and provider_account_id = v_vault.provider_account_id
      and account_ref_id = v_vault.account_ref_id;
  get diagnostics v_retired = row_count;
  insert into public.social_credential_vault_records select v_vault.*;
  insert into public.social_credential_lifecycle_states select v_lifecycle.*;
  insert into public.social_credential_audit_events select v_audit.*;
  return jsonb_build_object('ok', true, 'supersededCount', v_retired);
end;
$$;

revoke all on function public.current_social_meta_session(text) from public, anon, authenticated;
revoke all on function public.bind_social_meta_asset(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.rotate_social_meta_page_credential(text, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.current_social_meta_session(text) to service_role;
grant execute on function public.bind_social_meta_asset(text, text, text, text, text) to service_role;
grant execute on function public.rotate_social_meta_page_credential(text, jsonb, jsonb, jsonb, jsonb) to service_role;
