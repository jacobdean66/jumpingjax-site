-- Keep business records separate from caller assertions and from staff decisions.
create table public.receptionist_sessions (
 id text primary key,
 seq bigint not null,
 started timestamptz not null,
 seen timestamptz not null default now(),
 phase text not null check(phase in ('live','resolved','missed','callback','manager','quote','pending','booked','review')),
 channel text not null,
 phone text, email text, name text, summary text, address text,
 booking_id text, kind text,
 estimate integer,
 task jsonb not null default '{}', revision integer not null default 0
);
create index receptionist_started on public.receptionist_sessions(started desc);
create index receptionist_phone on public.receptionist_sessions(phone);
create index receptionist_email on public.receptionist_sessions(email);
create table public.receptionist_preferences (
 id boolean primary key default true check(id),
 settings jsonb not null default '{}', revision integer not null default 0,
 actor text, heartbeat timestamptz, capabilities text[] default '{}', applied integer
);
insert into public.receptionist_preferences(id) values(true);
create table public.receptionist_actions (
 id uuid primary key default gen_random_uuid(), session_id text references public.receptionist_sessions on delete cascade,
 actor text not null, action text not null, detail text,
 created timestamptz not null default now(), result text
);
create index receptionist_action_session on public.receptionist_actions(session_id,created desc);
alter table public.receptionist_sessions enable row level security;
alter table public.receptionist_preferences enable row level security;
alter table public.receptionist_actions enable row level security;
revoke all on public.receptionist_sessions,public.receptionist_preferences,public.receptionist_actions from public,anon,authenticated;
grant select,insert,update,delete on public.receptionist_sessions,public.receptionist_preferences,public.receptionist_actions to service_role;

create function public.receptionist_ingest(event jsonb) returns boolean language plpgsql security invoker set search_path='' as $$
begin
 insert into public.receptionist_sessions as s(id,seq,started,phase,channel,phone,email,name,summary,address,kind,booking_id,estimate)
 select id,seq,started,phase,channel,phone,email,name,summary,address,kind,booking_id,estimate
 from jsonb_populate_record(null::public.receptionist_sessions,event)
 on conflict(id) do update set seq=excluded.seq,seen=now(),phase=excluded.phase,
 phone=excluded.phone,email=excluded.email,name=excluded.name,summary=excluded.summary,address=excluded.address,
 kind=excluded.kind,booking_id=excluded.booking_id,estimate=excluded.estimate,
 revision=s.revision
 where s.seq<excluded.seq and s.started=excluded.started and s.channel=excluded.channel
 and (s.phase='live' or excluded.phase<>'live');
 return found;
end $$;

-- Only exact normalized contacts. Return separate candidates even for shared numbers.
create function public.receptionist_matches(p text,e text) returns table(
 kind text,id text,name text,phone text,email text,address text,day text,status text,total numeric
) language sql stable security invoker set search_path='' as $$
 with candidates as (
 select 'rental'::text k,b.id::text i,b.customer_name::text n,b.customer_phone::text ph,b.customer_email::text em,
 b.event_address::text a,b.event_date::text d,b.status::text st,b.total::numeric t from public.bookings b
 union all select 'facility',f.id::text,f.customer_name,f.phone,f.email,null,(f.start_time at time zone 'America/New_York')::date::text,f.status::text,f.total from public.facility_bookings f
 ), normalized as (
 select k,i,n,regexp_replace(regexp_replace(ph,'[^0-9]','','g'),'^1([0-9]{10})$','\1') pn,lower(trim(em)) en,a,d,st,t from candidates
 )
 select * from normalized where (p ~ '^[0-9]{10}$' and pn=p) or (e like '%@%' and en=e)
 order by d desc nulls last limit 51
$$;
revoke execute on function public.receptionist_matches(text,text),public.receptionist_ingest(jsonb) from public,anon,authenticated;
grant execute on function public.receptionist_matches(text,text),public.receptionist_ingest(jsonb) to service_role;
