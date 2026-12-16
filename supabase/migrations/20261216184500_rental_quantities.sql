-- One stored line per SKU, including pre-quantity bookings (one unit).
alter table public.booking_rental_items
 add column quantity integer not null default 1 check(quantity > 0),
 add column unit_price numeric(12,2) check(unit_price >= 0);
create table public.rental_stock (
 slug text primary key, units integer not null check(units >= 0), source text not null,
 updated_at timestamptz not null default now()
);
alter table public.rental_stock enable row level security;
revoke all on public.rental_stock from public, anon, authenticated;
grant select on public.rental_stock to service_role;
insert into public.rental_stock(slug,units,source) values
 ('chairs',100,'Equipment schedule 2026-11-28'),
 ('8-ft-table',15,'Equipment schedule 2026-11-28'),
 ('6-ft-table',2,'Owner 2026-12-16'),
 ('generator',5,'Owner 2026-12-16');

-- Materialize only days on which the item has holds. Grouping by date avoids
-- summing unrelated days. The header and its matching child count once.
create function public.rental_stock_window(p_slug text,p_start date,p_end date,p_exclude bigint default null)
returns jsonb language sql stable set search_path=public,pg_temp as $$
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
   'days',coalesce((select jsonb_object_agg(to_char(day,'YYYY-MM-DD'),greatest(0,units-used)) from holds),'{}'::jsonb)) from stock
$$;
revoke all on function public.rental_stock_window(text,date,date,bigint) from public,anon,authenticated;
grant execute on function public.rental_stock_window(text,date,date,bigint) to service_role;

create or replace function public.assert_rental_reservation(p_id text) returns void
language plpgsql security definer set search_path=public,pg_temp as $$
declare b public.bookings%rowtype; line record; stock jsonb;
begin
 select * into b from public.bookings where id=p_id::bigint;
 if not found or b.status not in ('pending','approved','blocked') then return; end if;
 for line in select rental_item, max(quantity) qty from (
    select b.rental_item,1 as quantity union all
    select rental_item,quantity from public.booking_rental_items where booking_id=b.id
 ) r group by rental_item loop
    stock := public.rental_stock_window(line.rental_item,b.event_date,b.event_date+greatest(1,b.span_days::int)-1,b.id);
    if (stock->>'remaining')::int < (case when b.status='blocked' then greatest(1,(stock->>'capacity')::int) else line.qty end) then
      raise exception using errcode='P0001',message='booking_conflict',detail=format('%s has %s left',line.rental_item,stock->>'remaining');
    end if;
 end loop;
end $$;
create trigger rental_quantity_check after update of quantity on public.booking_rental_items
 for each row execute function public.check_rental_reservation();
create trigger rental_stock_write_lock before insert or update or delete on public.rental_stock
 for each statement execute function public.lock_rental_reservations();
CREATE OR REPLACE FUNCTION public.create_rental_booking_atomic_v2(p_booking jsonb, p_items jsonb, p_idempotency_key text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_existing_id public.bookings.id%type;
  v_booking_id public.bookings.id%type;
  v_event_date date := (p_booking->>'event_date')::date;
  v_span_days integer := greatest(coalesce((p_booking->>'span_days')::integer, 1), 1);
  v_item jsonb;
begin
  if nullif(trim(p_idempotency_key), '') is null
     or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception using errcode = '22023', message = 'invalid_booking_input';
  end if;

  if p_items is null or v_span_days > 30 or not exists(select 1 from jsonb_array_elements(p_items) x where x->>'rental_item'=p_booking->>'rental_item')
     or exists(select 1 from jsonb_array_elements(p_items) x where x ? 'quantity' and
        (jsonb_typeof(x->'quantity') <> 'number' or x->>'quantity' !~ '^[1-9][0-9]*$'))
     or (select count(distinct x->>'rental_item') from jsonb_array_elements(p_items) x) <> jsonb_array_length(p_items)
  then raise exception 'invalid_booking_input'; end if;
  perform pg_advisory_xact_lock(hashtextextended('quantity-request:'||p_idempotency_key,0));
  select id into v_existing_id
  from public.bookings
  where idempotency_key = p_idempotency_key;
  if v_existing_id is not null then
    if (select jsonb_object_agg(rental_item,quantity) from public.booking_rental_items where booking_id=v_existing_id)
         is distinct from (select jsonb_object_agg(x->>'rental_item',coalesce((x->>'quantity')::int,1)) from jsonb_array_elements(p_items) x)
    then raise exception 'agreement_idempotency_conflict'; end if;
    return v_existing_id::text;
  end if;

  for v_item in
    select jsonb_build_object(
      'rental_item', item.value->>'rental_item',
      'lock_date', lock_date::text
    )
    from jsonb_array_elements(p_items) item
    cross join generate_series(
      v_event_date,
      v_event_date + (v_span_days - 1),
      interval '1 day'
    ) lock_date
    order by item.value->>'rental_item', lock_date
  loop
    perform pg_advisory_xact_lock(
      hashtextextended((v_item->>'rental_item') || ':' || (v_item->>'lock_date'), 0)
    );
  end loop;

  -- Serialized parent and line triggers validate the full quantities atomically.

  insert into public.bookings (
    rental_item, rental_name, customer_name, customer_email, customer_phone,
    event_date, duration, foam_duration, span_days, event_address, delivery_time,
    event_start_time, requested_delivery_window, distance_miles, delivery_fee,
    mileage_fee, setup_location, setup_surface, setup_access, setup_notes,
    payment_method, subtotal, total, status, idempotency_key
  ) values (
    p_booking->>'rental_item', p_booking->>'rental_name',
    p_booking->>'customer_name', p_booking->>'customer_email',
    p_booking->>'customer_phone', v_event_date, p_booking->>'duration',
    nullif(trim(coalesce(p_booking->>'foam_duration', '')), ''),
    v_span_days,
    p_booking->>'event_address', nullif(p_booking->>'delivery_time', '')::time,
    nullif(p_booking->>'event_start_time', '')::time,
    p_booking->>'requested_delivery_window',
    nullif(p_booking->>'distance_miles', '')::numeric,
    coalesce((p_booking->>'delivery_fee')::numeric, 0),
    coalesce((p_booking->>'mileage_fee')::numeric, 0),
    p_booking->>'setup_location', p_booking->>'setup_surface',
    p_booking->>'setup_access', p_booking->>'setup_notes',
    p_booking->>'payment_method', (p_booking->>'subtotal')::numeric,
    (p_booking->>'total')::numeric, 'pending', p_idempotency_key
  ) returning id into v_booking_id;

  insert into public.booking_rental_items (booking_id, rental_item, rental_name, quantity, unit_price)
  select v_booking_id, value->>'rental_item', value->>'rental_name', coalesce((value->>'quantity')::integer,1), (value->>'unit_price')::numeric
  from jsonb_array_elements(p_items);

  return v_booking_id::text;
end;
$function$;
CREATE OR REPLACE FUNCTION public.update_rental_booking_atomic(p_booking_id bigint, p_booking jsonb, p_items jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking public.bookings%rowtype;
  v_item jsonb;
  v_event_date date := (p_booking->>'event_date')::date;
  v_span_days integer;
  v_primary_item jsonb;
  v_existing_item_count integer;
begin
  if jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0
     or jsonb_array_length(p_items) > 50 then
    raise exception using errcode = '22023', message = 'invalid_rental_items';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'booking_not_found';
  end if;
  if v_booking.status not in ('pending', 'approved') then
    raise exception using errcode = 'P0001', message = 'booking_not_editable';
  end if;

  v_span_days := greatest(coalesce(v_booking.span_days, 1), 1)::integer;

  if exists (
    select 1
    from jsonb_array_elements(p_items) item
    group by item.value->>'rental_item'
    having count(*) > 1
  ) then
    raise exception using errcode = '22023', message = 'duplicate_rental_item';
  end if;

  for v_item in
    select jsonb_build_object(
      'rental_item', item.value->>'rental_item',
      'lock_date', lock_date::text
    )
    from jsonb_array_elements(p_items) item
    cross join generate_series(
      v_event_date,
      v_event_date + (v_span_days - 1),
      interval '1 day'
    ) lock_date
    order by item.value->>'rental_item', lock_date
  loop
    perform pg_advisory_xact_lock(
      hashtextextended((v_item->>'rental_item') || ':' || (v_item->>'lock_date'), 0)
    );
  end loop;

  -- Serialized parent and line triggers validate the full quantities atomically.

  select count(*) into v_existing_item_count
  from public.booking_rental_items
  where booking_id = p_booking_id;

  if v_existing_item_count > 0 then
    if v_existing_item_count <> jsonb_array_length(p_items)
       or exists (
         select 1
         from jsonb_array_elements(p_items) item
         where nullif(item.value->>'row_id', '') is null
            or not exists (
              select 1
              from public.booking_rental_items existing_item
              where existing_item.id = (item.value->>'row_id')::uuid
                and existing_item.booking_id = p_booking_id
            )
       ) then
      raise exception using errcode = 'P0001', message = 'rental_items_changed';
    end if;

    -- Temporary unique values allow two line items to be swapped safely.
    update public.booking_rental_items
    set rental_item = '__admin_edit__' || id::text
    where booking_id = p_booking_id;

    for v_item in select value from jsonb_array_elements(p_items)
    loop
      update public.booking_rental_items
      set rental_item = v_item->>'rental_item',
          quantity = coalesce((v_item->>'quantity')::int,quantity),
          unit_price = (v_item->>'unit_price')::numeric,
          rental_name = v_item->>'rental_name'
      where id = (v_item->>'row_id')::uuid
        and booking_id = p_booking_id;
    end loop;
  else
    insert into public.booking_rental_items (booking_id, rental_item, rental_name, quantity, unit_price)
    select p_booking_id, value->>'rental_item', value->>'rental_name', coalesce((value->>'quantity')::integer,1), (value->>'unit_price')::numeric
    from jsonb_array_elements(p_items);
  end if;

  v_primary_item := p_items->0;
  update public.bookings
  set rental_item = v_primary_item->>'rental_item',
      rental_name = v_primary_item->>'rental_name',
      customer_name = p_booking->>'customer_name',
      customer_email = nullif(trim(coalesce(p_booking->>'customer_email', '')), ''),
      customer_phone = nullif(trim(coalesce(p_booking->>'customer_phone', '')), ''),
      event_date = v_event_date,
      event_start_time = nullif(p_booking->>'event_start_time', '')::time,
      requested_delivery_window = nullif(trim(coalesce(p_booking->>'requested_delivery_window', '')), ''),
      event_address = p_booking->>'event_address',
      setup_location = nullif(trim(coalesce(p_booking->>'setup_location', '')), ''),
      setup_surface = nullif(trim(coalesce(p_booking->>'setup_surface', '')), ''),
      setup_access = nullif(trim(coalesce(p_booking->>'setup_access', '')), ''),
      setup_notes = nullif(trim(coalesce(p_booking->>'setup_notes', '')), ''),
      payment_method = p_booking->>'payment_method'
  where id = p_booking_id;

  return p_booking_id::text;
end;
$function$;
CREATE OR REPLACE FUNCTION public.restore_cancelled_rental_atomic(p_booking_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_booking public.bookings%rowtype;
  v_items text[];
  v_item text;
  v_lock_date date;
  v_conflict_item text;
  v_conflict_date date;
  v_unavailable_item text;
  v_span_days integer;
begin
  select * into v_booking
  from public.bookings
  where id::text = p_booking_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;

  -- A successful retry is a no-op, so duplicate button presses are safe.
  if lower(btrim(v_booking.status::text)) = 'pending' then
    return jsonb_build_object(
      'outcome', 'already_restored',
      'booking_id', v_booking.id::text,
      'status', v_booking.status
    );
  end if;

  if lower(btrim(v_booking.status::text)) not in ('cancelled', 'canceled') then
    return jsonb_build_object(
      'outcome', 'invalid_status',
      'booking_id', v_booking.id::text,
      'status', v_booking.status
    );
  end if;

  select array_agg(distinct rental_item order by rental_item)
  into v_items
  from (
    select nullif(trim(v_booking.rental_item), '') as rental_item
    union all
    select nullif(trim(bri.rental_item), '')
    from public.booking_rental_items bri
    where bri.booking_id = v_booking.id
  ) items
  where rental_item is not null;

  if coalesce(array_length(v_items, 1), 0) = 0 then
    return jsonb_build_object('outcome', 'missing_items');
  end if;

  v_span_days := greatest(coalesce(v_booking.span_days, 1), 1)::integer;

  -- Uses the same item/date advisory-lock keys as atomic customer booking.
  foreach v_item in array v_items loop
    for v_lock_date in
      select day::date
      from generate_series(
        v_booking.event_date,
        v_booking.event_date + (v_span_days - 1),
        interval '1 day'
      ) day
      order by day
    loop
      perform pg_advisory_xact_lock(
        hashtextextended(v_item || ':' || v_lock_date::text, 0)
      );
    end loop;
  end loop;

  -- Staff availability only. Website approval (public_visible) must not block restore.
  select rii.slug into v_unavailable_item
  from public.rental_inventory_items rii
  where rii.slug = any(v_items)
    and rii.is_active is false
  order by rii.slug
  limit 1;

  if v_unavailable_item is not null then
    return jsonb_build_object(
      'outcome', 'inventory_unavailable',
      'item', v_unavailable_item,
      'date', v_booking.event_date::text
    );
  end if;

  foreach v_item in array v_items loop
    select key::date into v_conflict_date
    from jsonb_each_text(public.rental_stock_window(v_item,v_booking.event_date,v_booking.event_date+v_span_days::int-1,v_booking.id)->'days')
    where value::int < coalesce((select quantity from public.booking_rental_items where booking_id=v_booking.id and rental_item=v_item),1)
    order by key limit 1;
    if found then v_conflict_item := v_item; exit; end if;
  end loop;
  if v_conflict_item is not null then
    return jsonb_build_object(
      'outcome', 'booking_conflict',
      'item', v_conflict_item,
      'date', v_conflict_date::text
    );
  end if;

  -- Previous active status is not stored reliably, so restoration is pending.
  -- Current route columns are cleared; customer, item, price, notes, and booking
  -- history remain on the original records.
  update public.bookings
  set status = 'pending',
      delivery_truck = null,
      delivery_sequence = null,
      planned_arrival_time = null,
      planned_setup_start = null,
      planned_setup_end = null,
      delivery_route_status = 'unplanned'
  where id = v_booking.id;

  update public.booking_rental_items
  set delivery_date = null,
      delivery_truck = null,
      trailer_load = null,
      delivery_sequence = null,
      planned_arrival_time = null,
      planned_setup_start = null,
      planned_setup_end = null,
      delivery_route_status = 'unplanned',
      pickup_date = null,
      pickup_time = null,
      pickup_truck = null,
      pickup_trailer_load = null,
      pickup_sequence = null,
      pickup_route_status = 'unplanned'
  where booking_id = v_booking.id;

  return jsonb_build_object(
    'outcome', 'restored',
    'booking_id', v_booking.id::text,
    'status', 'pending'
  );
end;
$function$;

create function public.rental_stock_for_date(p_slugs text[],p_day date)
returns jsonb language sql stable set search_path=public,pg_temp as $$
 select jsonb_object_agg(slug,public.rental_stock_window(slug,p_day,p_day)->'remaining')
 from unnest(p_slugs) slug
$$;
revoke all on function public.rental_stock_for_date(text[],date) from public,anon,authenticated;
grant execute on function public.rental_stock_for_date(text[],date) to service_role;

revoke all on function public.update_rental_booking_atomic(bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.update_rental_booking_atomic(bigint,jsonb,jsonb) to service_role;
