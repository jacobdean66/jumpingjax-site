-- Store only the signed digest of the code, address, party, owner and preferences.
create table public.facility_party_email_codes(
 booking_id uuid references public.facility_bookings(id) on delete cascade,
 owner_hash text not null,
 digest text not null,
 issued_at timestamptz not null default clock_timestamp(),
 attempts integer not null default 0,
 primary key(booking_id,owner_hash)
);
alter table public.facility_party_email_codes enable row level security;
revoke all on public.facility_party_email_codes from public,anon,authenticated;
grant select,insert,update,delete on public.facility_party_email_codes to service_role;
create index party_codes_issued on public.facility_party_email_codes(issued_at);

create function public.confirm_party_reminders(p_booking uuid,p_owner text,p_digest text,p_recipient text,p_audience text,p_preferences jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare challenge public.facility_party_email_codes%rowtype;
begin
 select * into challenge from public.facility_party_email_codes
 where booking_id=p_booking and owner_hash=p_owner for update;
 if not found or challenge.issued_at<=clock_timestamp()-interval '10 minutes' or challenge.attempts>=5 then return false; end if;
 if challenge.digest is distinct from p_digest then
  update public.facility_party_email_codes set attempts=attempts+1 where booking_id=p_booking and owner_hash=p_owner;
  return false;
 end if;
 delete from public.facility_party_email_codes where booking_id=p_booking and owner_hash=p_owner;
 -- A stop recorded after the code was issued wins, even across browsers.
 insert into public.facility_party_subscriptions as s
 (booking_id,channel,audience,owner_hash,recipient,preferences,consent_at)
 values(p_booking,'email',p_audience,p_owner,p_recipient,p_preferences,clock_timestamp())
 on conflict(booking_id,channel,recipient) do update set
 audience=excluded.audience,owner_hash=excluded.owner_hash,preferences=excluded.preferences,
 consent_at=excluded.consent_at,disabled_at=null
 where s.disabled_at is null or s.disabled_at<challenge.issued_at;
 if not found then return false; end if;
 update public.facility_party_subscriptions set disabled_at=clock_timestamp()
 where booking_id=p_booking and owner_hash=p_owner and channel='email' and recipient<>p_recipient and disabled_at is null;
 return true;
end;
$$;
revoke execute on function public.confirm_party_reminders(uuid,text,text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.confirm_party_reminders(uuid,text,text,text,text,jsonb) to service_role;
