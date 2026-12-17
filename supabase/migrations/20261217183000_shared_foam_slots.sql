-- Two interchangeable machines. All timestamps are venue-local wall times.
create function public.foam_minutes(foam text, rental text) returns integer
language sql immutable set search_path=public,pg_temp as $$
 select case coalesce(nullif(trim(foam),''),trim(rental))
  when '30 minutes' then 30 when '1 hour' then 60 when '2 hours' then 120 end
$$;
revoke all on function public.foam_minutes(text,text) from public,anon,authenticated;
grant execute on function public.foam_minutes(text,text) to service_role;

-- Extend the tail of each party by one hour, including the candidate. Never pad both ends.
-- Peak concurrent use is what matters, even when two disjoint holds intersect one long request.
create function public.foam_slots(p_day date,p_minutes integer,p_exclude bigint default null)
returns table(slot time,remaining integer) language sql stable set search_path=public,pg_temp as $$
 with holds as materialized (
  select case when b.status='blocked' then 2 else x.qty end as qty,
   case when b.status='blocked' or b.event_start_time is null or m.mins is null then int4range(null,null)
    else int4range(extract(epoch from b.event_start_time)::int,
      extract(epoch from b.event_start_time)::int+60*(m.mins+60),'[)') end as busy
  from public.bookings b
  cross join lateral (select sum(units)::int qty from (
    select sku,max(n) as units from (
     select b.rental_item as sku,1 as n union all
     select i.rental_item,i.quantity from public.booking_rental_items i where i.booking_id=b.id
    ) lines where sku in ('foam-party','uv-glow-foam-party') group by sku
  ) by_kind) x
  cross join lateral (select public.foam_minutes(b.foam_duration,b.duration) as mins) m
  where b.event_date=p_day and b.status in ('approved','pending','blocked')
   and b.id is distinct from p_exclude and x.qty>0
 ), segments as materialized (
  select s, coalesce(sum(h.qty),0)::int as used
  from generate_series(480,1350,30) s left join holds h on h.busy && int4range(s*60,(s+30)*60,'[)')
  group by s
 )
 select (time '00:00'+make_interval(mins=>t))::time, greatest(0,2-max(used))
 from generate_series(480,1200,30) t join segments on s>=t and s<t+p_minutes+60
 where p_minutes in (30,60,120) and p_day is not null group by t order by t
$$;
revoke all on function public.foam_slots(date,integer,bigint) from public,anon,authenticated;
grant execute on function public.foam_slots(date,integer,bigint) to service_role;

create or replace function public.rental_stock_window(p_slug text,p_start date,p_end date,p_exclude bigint default null)
returns jsonb language plpgsql stable set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if p_slug in ('foam-party','uv-glow-foam-party') then
  -- Day views report the best remaining half-hour window. The slot RPC narrows it by duration.
  with active as (
   select distinct b.event_date as day from public.bookings b
   where b.event_date between p_start and p_end and b.status in ('pending','approved','blocked') and b.id is distinct from p_exclude and
    (b.rental_item in ('foam-party','uv-glow-foam-party') or exists (
      select 1 from public.booking_rental_items i where i.booking_id=b.id and i.rental_item in ('foam-party','uv-glow-foam-party')))
  ), days as (
   select day, (select max(remaining) from public.foam_slots(day,30,p_exclude)) as units from active
  )
  select jsonb_build_object('capacity',2,'remaining',coalesce(min(units),2),
   'days',coalesce(jsonb_object_agg(to_char(day,'YYYY-MM-DD'),units),'{}'::jsonb)) into result from days;
  return result;
 end if;
 with stock as (select coalesce((select units from public.rental_stock where slug=p_slug),1) as units),
 holds as (
  select b.event_date+d as day, sum(case when b.status='blocked' then s.units else coalesce(i.quantity,1) end) as used
  from public.bookings b cross join stock s
  left join public.booking_rental_items i on i.booking_id=b.id and i.rental_item=p_slug
  cross join lateral generate_series(greatest(0,p_start-b.event_date),
    least(greatest(coalesce(b.span_days,1)::int,1)-1,p_end-b.event_date)) d
  where b.status in ('pending','approved','blocked') and b.id is distinct from p_exclude
    and (i.booking_id is not null or b.rental_item=p_slug) and b.event_date<=p_end
    and b.event_date+greatest(coalesce(b.span_days,1)::int,1)>p_start
  group by 1
 )
 select jsonb_build_object('capacity',units,'remaining',greatest(0,units-coalesce((select max(used) from holds),0)),
   'days',coalesce((select jsonb_object_agg(to_char(day,'YYYY-MM-DD'),greatest(0,units-used)) from holds),'{}'::jsonb)) into result from stock;
 return result;
end $$;
create or replace function public.assert_rental_reservation(p_id text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.bookings%rowtype; line record; stock jsonb; machines integer:=0; mins integer; available integer;
begin
 select * into b from public.bookings where id=p_id::bigint;
 if not found or b.status not in ('pending','approved','blocked') then return; end if;
 for line in select rental_item, max(quantity) qty from (
    select b.rental_item,1 as quantity union all
    select rental_item,quantity from public.booking_rental_items where booking_id=b.id
 ) r group by rental_item loop
    if line.rental_item in ('foam-party','uv-glow-foam-party') then
      machines:=machines+line.qty;
      continue;
    end if;
    stock := public.rental_stock_window(line.rental_item,b.event_date,b.event_date+greatest(1,b.span_days::int)-1,b.id);
    if (stock->>'remaining')::int < (case when b.status='blocked' then greatest(1,(stock->>'capacity')::int) else line.qty end) then
      raise exception using errcode='P0001',message='booking_conflict',detail=format('%s has %s left',line.rental_item,stock->>'remaining');
    end if;
 end loop;
 if machines=0 then return; end if;
 if b.status='blocked' then
   if exists(select from public.foam_slots(b.event_date,30,b.id) where remaining<2) then
    raise exception using errcode='P0001',message='booking_conflict',detail='Foam already reserved';
   end if;
   return;
 end if;
 mins:=public.foam_minutes(b.foam_duration,b.duration);
 select remaining into available from public.foam_slots(b.event_date,mins,b.id) where slot=b.event_start_time;
 if coalesce(available,0)<machines then
   raise exception using errcode='P0001',message='booking_conflict',detail='Select an available foam start time';
 end if;
end $$;

-- Keep the existing transaction guard for all writers, including time-only changes.
create trigger foam_time_lock before update of event_start_time,foam_duration,duration on public.bookings
 for each statement execute function public.lock_rental_reservations();
create trigger foam_quantity_lock before update of quantity on public.booking_rental_items
 for each statement execute function public.lock_rental_reservations();
create function public.check_foam_time_edit() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.rental_item in ('foam-party','uv-glow-foam-party') or exists (
  select from public.booking_rental_items where booking_id=new.id and rental_item in ('foam-party','uv-glow-foam-party')
 ) then
  perform public.assert_rental_reservation(new.id::text);
 end if;
 return new;
end $$;
revoke all on function public.check_foam_time_edit() from public,anon,authenticated;
create trigger foam_time_check after update of event_start_time,foam_duration,duration on public.bookings
 for each row when ((old.event_start_time,old.foam_duration,old.duration) is distinct from (new.event_start_time,new.foam_duration,new.duration))
 execute function public.check_foam_time_edit();
