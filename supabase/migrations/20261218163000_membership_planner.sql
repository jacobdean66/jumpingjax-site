create table public.membership_planner_cards (
  id text primary key,
  fields jsonb not null check (jsonb_typeof(fields) = 'object'),
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.membership_planner_cards enable row level security;
revoke all on public.membership_planner_cards from public, anon, authenticated;
grant select,insert,update on public.membership_planner_cards to service_role;

create function public.membership_planner_attendance()
returns table(month_start date, visits bigint, kids bigint, returning_kids bigint, weekdays bigint, linked_parties bigint)
language sql stable security invoker set search_path = '' as $$
  with dates as (
    select (now() at time zone 'America/New_York')::date as today
  ), months as (
    select (date_trunc('month',today) - n*interval '1 month')::date as m
    from dates cross join generate_series(0,3) n
  ), counts as (
    select date_trunc('month',business_day_ymd::date)::date as m, identity_key,
      count(*) filter(where facility_party_booking_id is null) as entries,
      count(distinct business_day_ymd) filter(where facility_party_booking_id is null) as days,
      count(*) filter(where facility_party_booking_id is null and extract(isodow from business_day_ymd::date)<=5) as weekday,
      count(*) filter(where facility_party_booking_id is not null) as parties
    from public.open_play_desk_attendance, dates
    where role='child' and deleted_at is null and business_day_ymd::date between (select min(m) from months) and today
    group by 1,2
  )
  select m,coalesce(sum(entries),0)::bigint,count(identity_key) filter(where entries>0),
    count(identity_key) filter(where days>1),coalesce(sum(weekday),0)::bigint,coalesce(sum(parties),0)::bigint
  from months left join counts using(m) group by m order by m desc
$$;
revoke all on function public.membership_planner_attendance() from public, anon, authenticated;
grant execute on function public.membership_planner_attendance() to service_role;
