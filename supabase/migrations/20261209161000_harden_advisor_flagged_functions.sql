-- Only functions reviewed in the jjx-staging Security Advisor are targeted.
-- Existing fixed search paths and function bodies are preserved. All reviewed
-- application object references are qualified; built-ins resolve in pg_catalog.
do $hardening$
declare
  target record;
begin
  for target in
    select p.oid::regprocedure as signature
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f'
      and p.proname = any (array[
        'prevent_social_execution_attempt_evidence_mutation',
        'prevent_social_execution_session_mutation',
        'validate_social_publication_execution_evidence_scope',
        'prevent_social_publication_execution_intent_changes',
        'set_updated_at',
        'set_social_posts_updated_at',
        'set_social_post_assets_updated_at',
        'prevent_social_owner_approval_proposal_changes',
        'prevent_social_owner_approval_event_changes',
        'validate_social_publication_execution_result_scope',
        'prevent_social_publication_execution_result_changes',
        'prevent_social_publication_execution_evidence_changes',
        'prevent_social_credential_audit_event_changes',
        'prevent_social_oauth_callback_event_mutation',
        'prevent_social_meta_binding_audit_event_mutation',
        'prevent_social_execution_authorization_mutation',
        'prevent_social_execution_attempt_mutation',
        'validate_social_publication_ledger_outcome_scope',
        'validate_social_publication_ledger_evidence_scope',
        'prevent_social_publication_ledger_attempt_changes',
        'prevent_social_publication_ledger_outcome_changes',
        'prevent_social_publication_ledger_evidence_changes',
        'prevent_social_publication_schedule_intent_changes',
        'validate_social_publication_publisher_result_scope',
        'validate_social_publication_publisher_evidence_scope',
        'prevent_social_publication_publisher_request_changes',
        'prevent_social_publication_publisher_result_changes',
        'prevent_social_publication_publisher_evidence_changes',
        'prevent_social_publication_metric_observation_mutation',
        'prevent_social_publication_metric_evidence_mutation',
        'prevent_append_only_mutation',
        'prevent_published_waiver_version_mutation',
        'jj_expires_on_from_signed_at',
        'jj_age_years_on_date',
        'jj_open_play_unit_price',
        'enforce_waiver_template_current_version',
        'enforce_waiver_submission_version_binding',
        'prevent_completed_waiver_submission_mutation',
        'enforce_waiver_participant_guardian',
        'prevent_waiver_participant_mutation',
        'prevent_waiver_signature_mutation',
        'prevent_waiver_document_destructive_mutation',
        'enforce_open_play_attendee_integrity',
        'prevent_open_play_attendee_rewrite',
        'enforce_open_play_payment_entry_insert',
        'prevent_open_play_visit_rewrite',
        'touch_air_hockey_updated_at',
        'air_hockey_signup_player_name',
        'prevent_open_play_checkout_payment_rewrite'
      ])
      and not exists (
        select 1 from unnest(p.proconfig) setting
        where setting like 'search_path=%'
      )
  loop
    execute format('alter function %s set search_path = pg_catalog, pg_temp', target.signature);
  end loop;

  -- Trigger functions are not API endpoints. The other listed RPCs are called
  -- exclusively by createServiceRoleClient() in the server-side social stores.
  -- service_role already has EXECUTE; retain it rather than widen privileges.
  for target in
    select p.oid::regprocedure as signature, p.oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosecdef
      and p.proname = any (array[
        'invalidate_rental_agreements',
        'invalidate_rental_item_agreements',
        'prevent_security_audit_mutation',
        'social_agent_idempotency_begin',
        'social_agent_idempotency_complete',
        'social_agent_idempotency_fail',
        'social_agent_rate_limit_hit',
        'social_meta_organic_publish_claim_begin',
        'social_meta_organic_publish_claim_get',
        'social_meta_organic_publish_complete',
        'social_meta_organic_publish_fail',
        'social_meta_organic_publish_mark_meta_invoked',
        'supersede_facility_party_agreements_on_booking_change',
        'sync_air_hockey_players_from_signup'
      ])
  loop
    if not has_function_privilege('service_role', target.oid, 'EXECUTE') then
      raise exception 'service_role must already have EXECUTE on %', target.signature;
    end if;
    execute format('revoke execute on function %s from public, anon, authenticated', target.signature);
  end loop;
end;
$hardening$;

