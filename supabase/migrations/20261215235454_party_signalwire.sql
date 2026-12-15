alter table public.facility_party_deliveries
 add column signalwire_sid uuid,
 add column receipt_checked_at timestamptz,
 add column receipt text check(receipt in ('delivered','failed','unknown'));
create index party_sms_pending on public.facility_party_deliveries(receipt_checked_at nulls first)
 where channel='sms' and status='sent' and receipt is null;
create table public.facility_party_sms_codes(
 booking_id uuid references public.facility_bookings(id) on delete cascade,
 owner_hash text not null,
 digest text not null,
 issued_at timestamptz not null default clock_timestamp(),
 attempts integer not null default 0,
 primary key(booking_id,owner_hash)
);
create table public.facility_party_sms_limits(
 recipient_hash text not null,
 issued_at timestamptz not null default clock_timestamp()
);
create index party_sms_issued on public.facility_party_sms_limits(issued_at);
alter table public.facility_party_sms_codes enable row level security;
alter table public.facility_party_sms_limits enable row level security;
revoke all on public.facility_party_sms_codes, public.facility_party_sms_limits from public,anon,authenticated;
grant select,insert,update,delete on public.facility_party_sms_codes, public.facility_party_sms_limits to service_role;
create function public.request_party_sms(p_booking uuid,p_owner text,p_digest text,p_hash text)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(168512513);
 delete from public.facility_party_sms_codes where issued_at<clock_timestamp()-interval '10 minutes';
 delete from public.facility_party_sms_limits where issued_at<clock_timestamp()-interval '1 hour';
 if (select count(*) from public.facility_party_sms_limits)>=100 or
    (select count(*) from public.facility_party_sms_limits where recipient_hash=p_hash)>=3 or
    exists(select 1 from public.facility_party_sms_limits where recipient_hash=p_hash and issued_at>clock_timestamp()-interval '60 seconds') then return false; end if;
 insert into public.facility_party_sms_limits(recipient_hash) values(p_hash);
 insert into public.facility_party_sms_codes(booking_id,owner_hash,digest) values(p_booking,p_owner,p_digest)
 on conflict(booking_id,owner_hash) do update set digest=excluded.digest,issued_at=excluded.issued_at,attempts=0;
 return true;
end;
$$;
revoke execute on function public.request_party_sms(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.request_party_sms(uuid,text,text,text) to service_role;
create function public.confirm_party_sms(p_booking uuid,p_owner text,p_digest text,p_recipient text,p_audience text,p_preferences jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare challenge public.facility_party_sms_codes%rowtype;
begin
 select * into challenge from public.facility_party_sms_codes
 where booking_id=p_booking and owner_hash=p_owner for update;
 if not found or challenge.issued_at<=clock_timestamp()-interval '10 minutes' or challenge.attempts>=5 then return false; end if;
 if challenge.digest is distinct from p_digest then
  update public.facility_party_sms_codes set attempts=attempts+1 where booking_id=p_booking and owner_hash=p_owner;
  return false;
 end if;
 delete from public.facility_party_sms_codes where booking_id=p_booking and owner_hash=p_owner;
 -- A stop recorded after the code was issued wins, even across browsers.
 insert into public.facility_party_subscriptions as s
 (booking_id,channel,audience,owner_hash,recipient,preferences,consent_at)
 values(p_booking,'sms',p_audience,p_owner,p_recipient,p_preferences,clock_timestamp())
 on conflict(booking_id,channel,recipient) do update set
 audience=excluded.audience,owner_hash=excluded.owner_hash,preferences=excluded.preferences,
 consent_at=excluded.consent_at,disabled_at=null
 where s.disabled_at is null or s.disabled_at<challenge.issued_at;
 if not found then return false; end if;
 update public.facility_party_subscriptions set disabled_at=clock_timestamp()
 where booking_id=p_booking and owner_hash=p_owner and channel='sms' and recipient<>p_recipient and disabled_at is null;
 return true;
end;
$$;
revoke execute on function public.confirm_party_sms(uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.confirm_party_sms(uuid,text,text,text,text,jsonb) to service_role;
