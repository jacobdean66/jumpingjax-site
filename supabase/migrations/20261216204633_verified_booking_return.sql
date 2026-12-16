-- Only server-side service actions. No customer fields or usable credentials in receipts.
create table public.booking_return_challenges (
 id uuid primary key, email_digest text not null, code_digest text not null,
 created_at timestamptz not null default now(), attempts int not null default 0
);
create index booking_return_expiry on public.booking_return_challenges(created_at);
create table public.booking_return_receipts (
 operation uuid primary key, booking_kind text not null, booking_id text not null,
 action text not null, target text not null, previous_date date not null,
 credit_cents int not null default 0, credit_until date,
 created_at timestamptz not null default now()
);
create index booking_return_history on public.booking_return_receipts(booking_kind,booking_id);
create unique index booking_return_one_credit on public.booking_return_receipts(booking_kind,booking_id) where credit_cents>0;
alter table public.booking_return_challenges enable row level security;
alter table public.booking_return_receipts enable row level security;
revoke all on public.booking_return_challenges,public.booking_return_receipts from public,anon,authenticated;
grant select,insert,update,delete on public.booking_return_challenges to service_role;
grant select,insert on public.booking_return_receipts to service_role;

create function public.booking_return_access(p_id uuid,p_email text,p_code text,p_create boolean)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_match boolean;
begin
 if p_email !~ '^[a-f0-9]{64}$' or p_code !~ '^[a-f0-9]{64}$' then return false; end if;
 if p_create then
  perform pg_advisory_xact_lock(hashtextextended('booking-return:'||p_email,0));
  delete from public.booking_return_challenges where created_at<now()-interval '1 hour';
  if (select count(*) from public.booking_return_challenges where email_digest=p_email)>=4
   or exists(select from public.booking_return_challenges where email_digest=p_email and created_at>now()-interval '1 minute') then return false; end if;
  insert into public.booking_return_challenges(id,email_digest,code_digest) values(p_id,p_email,p_code);
  return true;
 end if;
 update public.booking_return_challenges set attempts=case when code_digest=p_code then 5 else attempts+1 end
 where id=p_id and email_digest=p_email and attempts<5 and created_at>now()-interval '10 minutes'
 returning code_digest=p_code into v_match;
 return coalesce(v_match,false);
end;$$;

-- Opaque compare-and-swap revision. Include line items, invoice and posted ledger.
create function public.booking_return_revision(p_kind text,p_id text,p_email text)
returns text language sql stable security invoker set search_path='' as $$
 with owned as (
  select to_jsonb(b) as body from public.bookings b where p_kind='rental' and b.id::text=p_id and lower(btrim(b.customer_email))=p_email
  union all
  select to_jsonb(f) from public.facility_bookings f where p_kind='facility' and f.id::text=p_id and lower(btrim(f.email))=p_email
 )
 select encode(sha256(convert_to(jsonb_build_array(o.body,
  (select jsonb_agg(to_jsonb(i) order by i.id) from public.booking_rental_items i where p_kind='rental' and i.booking_id::text=p_id),
  (select jsonb_agg(to_jsonb(p) order by p.id) from public.booking_payment_entries p where p.booking_kind=p_kind and p.booking_id=p_id),
  (select jsonb_agg(to_jsonb(i) order by i.id) from public.booking_invoices i where i.booking_kind=p_kind and i.booking_id=p_id)
 )::text,'UTF8')),'hex') from owned o;
$$;
revoke execute on function public.booking_return_revision(text,text,text) from public,anon,authenticated;
grant execute on function public.booking_return_revision(text,text,text) to service_role;

-- Caller is the website server after verification and explicit review. Check
-- identity and the reviewed revision again under the same lock as the write.
create function public.booking_return_apply(p_operation uuid,p_kind text,p_id text,p_email text,p_version text,p_action text,p_target date,p_slot jsonb,p_calendars jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 today date := (now() at time zone 'America/New_York')::date;
 b public.bookings%rowtype; f public.facility_bookings%rowtype;
 old_date date; credit int:=0; paid bigint; deposited boolean; r jsonb; rec public.booking_return_receipts%rowtype;
 start_at timestamptz; end_at timestamptz; expected text;
begin
 if (p_action in ('move','cancel') and p_kind in ('facility','rental') and
     p_email<>'' and p_version<>'' and p_id<>'' and p_operation is not null) is not true then raise exception 'invalid'; end if;
 if (p_action='move')<>(p_target is not null) then raise exception 'invalid'; end if;
 expected:=coalesce(p_target::text,'cancel');
 perform pg_advisory_xact_lock(hashtextextended('change:'||p_operation,0));
 select * into rec from public.booking_return_receipts where operation=p_operation;
 if found then
  if (rec.booking_kind,rec.booking_id,rec.action,rec.target) is distinct from (p_kind,p_id,p_action,expected) then raise exception 'conflict';end if;
  return to_jsonb(rec);
 end if;
 if p_kind='rental' then
  -- Acquire the existing BEFORE STATEMENT inventory guard before row locks.
  update public.bookings set status=status where false;
  select * into b from public.bookings where id::text=p_id for update;
  if not found or lower(btrim(b.customer_email)) is distinct from p_email or b.status is null or b.status not in ('pending','approved')
     or b.event_date is null or b.event_date<=today or b.delivery_truck is not null or b.planned_arrival_time is not null
     or coalesce(b.delivery_route_status,'unplanned') not in ('','unplanned')
     or exists(select from public.booking_rental_items i where i.booking_id=b.id and
        (i.delivery_truck is not null or i.delivery_date is not null or i.planned_arrival_time is not null
         or coalesce(i.delivery_route_status,'unplanned') not in ('','unplanned'))) then raise exception 'staff_review'; end if;
  old_date:=b.event_date;
 else
  select * into f from public.facility_bookings where id=p_id::uuid for update;
  if not found or lower(btrim(f.email)) is distinct from p_email or f.status is null or f.status not in ('pending','confirmed')
   or f.start_time is null or f.start_time<=now() then raise exception 'staff_review';end if;
  old_date:=(f.start_time at time zone 'America/New_York')::date;
 end if;
 if public.booking_return_revision(p_kind,p_id,p_email) is distinct from p_version then raise exception 'stale'; end if;
 if exists(select from public.booking_payment_entries where booking_kind=p_kind and booking_id=p_id and status='needs_review') then raise exception 'staff_review'; end if;
 select coalesce(sum(amount_cents),0),coalesce(bool_or(payment_purpose='deposit' and amount_cents=5000),false)
 into paid,deposited from public.booking_payment_entries where booking_kind=p_kind and booking_id=p_id and status='posted';
 if p_action='cancel' then
  if p_kind='facility' then
   if exists(select from public.booking_return_receipts where booking_kind=p_kind and booking_id=p_id and credit_cents>0) then raise exception 'staff_review';end if;
   if paid=5000 and deposited then credit:=5000;
   elsif paid<>0 or f.status='confirmed' or deposited then raise exception 'staff_review';end if;
   r:=public.cancel_facility_booking_atomic(f.id);
   if r->>'outcome' is distinct from 'cancelled' then raise exception 'conflict';end if;
  else
   if paid<>0 or b.payment_confirmed_at is not null then raise exception 'staff_review';end if;
   r:=public.cancel_rental_with_calendar_removal(p_id,p_calendars);
   if r->>'status' is distinct from 'cancelled' then raise exception 'conflict';end if;
   update public.bookings set cancellation_source='customer' where id=b.id;
  end if;
 else
  if p_target<=today or (p_target=old_date and p_kind='rental') or p_target>date '2027-12-31' then raise exception 'invalid_date';end if;
  if p_kind='facility' then
   start_at:=(p_slot->>'start')::timestamptz; end_at:=(p_slot->>'end')::timestamptz;
   if (start_at>now() and (start_at at time zone 'America/New_York')::date=p_target
       and end_at-start_at=f.end_time-f.start_time and p_slot->>'time'<>'') is not true then raise exception 'invalid_slot'; end if;
   r:=public.reschedule_facility_booking_atomic(f.id,start_at,end_at,p_target::text,p_slot->>'time','{}'::jsonb);
   if r->>'outcome' is distinct from 'updated' or (r->>'start_time')::timestamptz is distinct from start_at or (r->>'end_time')::timestamptz is distinct from end_at then raise exception 'conflict';end if;
   update public.booking_invoices set payload=jsonb_set(payload,'{eventDate}',to_jsonb(p_target::text))
     where booking_kind=p_kind and booking_id=p_id and payload is not null;
  else
   r:=public.edit_rental_booking_atomic(p_id,to_jsonb(b)||jsonb_build_object('event_date',p_target),null,null);
   if r->>'event_date' is distinct from p_target::text then raise exception 'conflict'; end if;
  end if;
 end if;
 insert into public.booking_return_receipts(operation,booking_kind,booking_id,action,target,previous_date,credit_cents,credit_until)
 values(p_operation,p_kind,p_id,p_action,expected,old_date,credit,case when credit>0 then (today+interval '12 months')::date end)
 returning * into rec;
 return to_jsonb(rec);
end;$$;
revoke execute on function public.booking_return_access(uuid,text,text,boolean),public.booking_return_apply(uuid,text,text,text,text,text,date,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.booking_return_access(uuid,text,text,boolean),public.booking_return_apply(uuid,text,text,text,text,text,date,jsonb,jsonb) to service_role;

-- Disposable read scope only, between an authenticated browser and the current call.
create table public.booking_return_calls (
 call_hash text primary key, pair_hash text unique not null, expires timestamptz not null,
 session_hash text, email_digest text, booking_kind text, booking_id text
);
create index booking_return_call_expiry on public.booking_return_calls(expires);
alter table public.booking_return_calls enable row level security;
revoke all on public.booking_return_calls from public,anon,authenticated;
grant select,insert,update,delete on public.booking_return_calls to service_role;
