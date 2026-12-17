begin;
create table public.phone_edit_sessions (
 call_hash text primary key, email text not null, pin_hash text,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '5 minutes',
 attempts integer not null default 0, verified boolean not null default false,
 session_id uuid not null default gen_random_uuid(), draft jsonb, closed boolean not null default false
);
create index phone_edit_limit on public.phone_edit_sessions(email,created_at);
create table public.phone_edit_requests (
 id uuid primary key, kind text not null, booking_id text not null, revision text not null,
 requested jsonb not null, created_at timestamptz not null default now(), notified boolean not null default false
);
alter table public.phone_edit_sessions enable row level security;
alter table public.phone_edit_requests enable row level security;
revoke all on public.phone_edit_sessions,public.phone_edit_requests from public,anon,authenticated;
grant select,insert,update,delete on public.phone_edit_sessions,public.phone_edit_requests to service_role;
create function public.phone_edit_access(p_call text,p_action text,p_email text default null,p_pin text default null,p_data jsonb default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare s public.phone_edit_sessions; result jsonb;
begin
 if p_action='send' then
  perform pg_advisory_xact_lock(hashtext('phone-edits'));
  delete from public.phone_edit_sessions where created_at<=now()-interval '1 hour';
  if p_pin is null or p_email is null or (select count(*) from public.phone_edit_sessions)>=60 or
   (select count(*) from public.phone_edit_sessions where email=p_email)>=2 or
   exists(select from public.phone_edit_sessions where email=p_email and created_at>now()-interval '1 minute') then return null; end if;
  insert into public.phone_edit_sessions(call_hash,email,pin_hash) values(p_call,p_email,p_pin) on conflict do nothing;
  if found then return 'true'; end if;
  return null;
 end if;
 select * into s from public.phone_edit_sessions where call_hash=p_call for update;
 if not found or s.closed then return null; end if;
 if p_action='close' or s.expires_at<=clock_timestamp() then
  update public.phone_edit_sessions set closed=true,pin_hash=null,draft=null where call_hash=p_call;
  return null;
 end if;
 if p_action='verify' then
  if s.verified or s.attempts>=3 then return null; end if;
  if s.pin_hash is distinct from p_pin then
   update public.phone_edit_sessions set attempts=attempts+1,closed=attempts>=2,
    pin_hash=case when attempts>=2 then null else pin_hash end where call_hash=p_call;
   return jsonb_build_object('remaining',2-s.attempts);
  end if;
  update public.phone_edit_sessions set verified=true,pin_hash=null,expires_at=now()+interval '10 minutes'
    where call_hash=p_call returning * into s;
 elsif not s.verified then return null;
 end if;
 result:=jsonb_build_object('email',s.email,'id',s.session_id,'expires',floor(extract(epoch from s.expires_at)*1000));
 if p_action='stage' then
  update public.phone_edit_sessions set draft=p_data where call_hash=p_call;
 elsif p_action='commit' then
  if s.draft is null or (s.draft->>'ticket') is distinct from (p_data->>'ticket') or (s.draft->>'until')::bigint<=extract(epoch from clock_timestamp())*1000 then return null; end if;
  result:=result||jsonb_build_object('draft',s.draft);
  update public.phone_edit_sessions set draft=null where call_hash=p_call;
 elsif p_action not in ('verify','read') then return null;
 end if;
 return result;
end $$;
create function public.phone_edit_detail(p_kind text,p_id text,p_email text,p_revision text,p_ticket uuid,p_change jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare v text:=p_change->>'value';
begin
 if p_kind='facility' then
  perform from public.facility_bookings where id=p_id::uuid and start_time>now() and status in ('pending','confirmed') for update;
 elsif p_kind='rental' then
  perform from public.bookings where id=p_id::bigint and event_date>(now() at time zone 'America/New_York')::date and status in ('pending','approved') for update;
 else return false; end if;
 if not found or p_revision is null or public.booking_return_revision(p_kind,p_id,p_email) is distinct from p_revision then return false; end if;
 if p_change->>'type'='party' and p_kind='facility' and length(v) between 1 and 80 then
  case p_change->>'field'
   when 'theme' then update public.facility_bookings set party_theme=v where id=p_id::uuid;
   when 'child name' then update public.facility_bookings set child_name=v where id=p_id::uuid;
   when 'age' then update public.facility_bookings set child_age=v where id=p_id::uuid;
   when 'balloon colors' then update public.facility_bookings set balloon_colors=v where id=p_id::uuid;
   when 'tablecloth colors' then update public.facility_bookings set table_cloth_colors=v where id=p_id::uuid;
   else return false;
  end case;
 elsif p_change->>'type' in ('items','staff') then
  insert into public.phone_edit_requests(id,kind,booking_id,revision,requested) values(p_ticket,p_kind,p_id,p_revision,p_change);
 else return false; end if;
 return true;
end $$;
revoke all on function public.phone_edit_access(text,text,text,text,jsonb),public.phone_edit_detail(text,text,text,text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.phone_edit_access(text,text,text,text,jsonb),public.phone_edit_detail(text,text,text,text,uuid,jsonb) to service_role;
commit;
