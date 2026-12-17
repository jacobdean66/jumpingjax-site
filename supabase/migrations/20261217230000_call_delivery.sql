-- Private call rows expire after five minutes and are removed on disconnect.
alter table public.booking_return_calls
 add column delivery_draft jsonb,
 add column draft_revision text,
 add column deposit_text_at timestamptz;

-- Atomically reserve a single attempt. Never automatically retry an uncertain SMS.
create function public.claim_call_deposit_text(p_call text,p_session text,p_id text,p_email text,p_revision text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.facility_bookings f where f.id::text=p_id and lower(btrim(f.email))=p_email
   and f.status='pending' and f.start_time>now() and f.deposit_paid_override is not true and f.total>=50 for update;
 if not found or p_revision is null or public.booking_return_revision('facility',p_id,p_email) is distinct from p_revision
   or exists(select from public.booking_payment_entries where booking_kind='facility' and booking_id=p_id and status is distinct from 'voided')
 then return false; end if;
 update public.booking_return_calls set deposit_text_at=clock_timestamp()
 where call_hash=p_call and session_hash=p_session and booking_id=p_id and booking_kind='facility'
   and expires>clock_timestamp() and deposit_text_at is null;
 return found;
end $$;
revoke all on function public.claim_call_deposit_text(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.claim_call_deposit_text(text,text,text,text,text) to service_role;
