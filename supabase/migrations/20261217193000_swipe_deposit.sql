-- Preserve the purpose of unlinked receipts without creating booking credit.
alter table public.mobile_payment_receipts add column payment_purpose text
  check (payment_purpose in ('deposit','balance','payment'));

create function public.swipe_fifty_purpose(note text) returns text
language sql immutable set search_path = pg_catalog as $$
  select case
    when note ~* '\mpurpose:\s*(payment|balance|deposit)\M' then
      substring(lower(note) from '\mpurpose:\s*(payment|balance|deposit)\M')
    when note ~* '\m(balance|final|paid in full|full payment)\M' then 'balance'
    when note ~* '\m(not (a )?deposit|non[- ]?deposit|no deposit|tip|add[- ]?on|partial payment|regular payment|general payment|other)\M' then 'payment'
    when note ~* '\mdeposit\M' then 'deposit'
    when note ~* '\mfee\M|(^|\|)\s*payment\s*($|\|)' then 'payment'
    else 'deposit' end;
$$;
revoke all on function public.swipe_fifty_purpose(text) from public, anon, authenticated;
grant execute on function public.swipe_fifty_purpose(text) to service_role;

create or replace function public.attach_swipesimple_payment(
  p_transaction_id text, p_booking_kind text, p_booking_id text,
  p_existing_payment_id uuid, p_applied_cents integer, p_recorded_by text, p_reason text
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare t public.swipesimple_transaction_imports%rowtype; e public.booking_payment_entries%rowtype; v_id uuid; v_purpose text;
begin
  select * into t from public.swipesimple_transaction_imports where transaction_id = p_transaction_id for update;
  if not found or lower(t.result) <> 'approved' or lower(t.transaction_type) <> 'sale' then
    return jsonb_build_object('outcome','not_approved_sale');
  end if;
  if p_booking_kind is null or p_booking_id is null or p_booking_kind not in ('facility','rental') or p_applied_cents is null or p_applied_cents <= 0
    or p_applied_cents > t.amount_cents or nullif(trim(p_recorded_by),'') is null or length(trim(coalesce(p_reason,''))) < 10 then
    return jsonb_build_object('outcome','invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('booking-payment:' || p_booking_kind || ':' || p_booking_id,0));
  perform pg_advisory_xact_lock(hashtextextended('payment-reference:' || lower(t.transaction_number),0));
  if t.payment_entry_id is not null then
    select * into e from public.booking_payment_entries where id = t.payment_entry_id;
    return jsonb_build_object('outcome',case when e.booking_kind=p_booking_kind and e.booking_id=p_booking_id and e.amount_cents=p_applied_cents then 'already_attached' else 'conflict' end,'id',e.id);
  end if;
  if p_booking_kind='facility' then
    perform 1 from public.facility_bookings where id::text=p_booking_id for update;
  else
    perform 1 from public.bookings where id::text=p_booking_id for update;
  end if;
  if not found then return jsonb_build_object('outcome','booking_not_found'); end if;
  -- Find a payment already bearing this receipt before creating any credit.
  if p_existing_payment_id is null then
    select id into p_existing_payment_id from public.booking_payment_entries
    where provider_transaction_id=t.transaction_id or processor_reference=t.transaction_number limit 1;
  end if;
  if p_existing_payment_id is not null then
    select * into e from public.booking_payment_entries where id=p_existing_payment_id for update;
    if not found or e.booking_kind<>p_booking_kind or e.booking_id<>p_booking_id or e.amount_cents<>p_applied_cents
      or e.status<>'posted' or e.payment_method<>'card'
      or (e.provider_transaction_id is not null and e.provider_transaction_id<>t.transaction_id) then
      return jsonb_build_object('outcome','conflict');
    end if;
    update public.booking_payment_entries set provider_transaction_id=t.transaction_id,
      processor_reference=t.transaction_number, payer_name=nullif(t.payer_name,''), payer_email=t.payer_email,
      paid_at=t.paid_at, processing_fee_cents=t.amount_cents-p_applied_cents,
      notes=concat_ws(E'\n',notes,'Processor verified: ' || p_reason) where id=e.id returning id into v_id;
  else
    -- An unlinked payment may already be this deposit; require explicit review.
    if exists(select 1 from public.booking_payment_entries where booking_kind=p_booking_kind and booking_id=p_booking_id
      and status='posted' and amount_cents=p_applied_cents and provider_transaction_id is null) then
      return jsonb_build_object('outcome','existing_payment_requires_review');
    end if;
    v_purpose := case when p_applied_cents=5000 then
      coalesce((select payment_purpose from mobile_payment_receipts where lower(processor_reference)=lower(t.transaction_number)),
        swipe_fifty_purpose(concat_ws(' | ', t.review_note, t.reference, p_reason)))
      when p_booking_kind='facility' then 'deposit' else 'payment' end;
    if p_booking_kind='facility' and v_purpose='deposit' and exists(
      select 1 from booking_payment_entries where booking_kind='facility' and booking_id=p_booking_id
        and status='posted' and payment_purpose='deposit') then
      return jsonb_build_object('outcome','deposit_exists');
    end if;
    insert into public.booking_payment_entries (
      booking_kind,booking_id,entry_type,payment_method,amount_cents,processing_fee_cents,
      processor_reference,provider_transaction_id,recorded_by,paid_at,payer_name,payer_email,source,payment_purpose,notes
    ) values (
      p_booking_kind,p_booking_id,case when p_booking_kind='rental' then 'rental_payment' when v_purpose='deposit' then 'facility_deposit' else 'facility_payment' end,
      'card',p_applied_cents,t.amount_cents-p_applied_cents,t.transaction_number,t.transaction_id,
      p_recorded_by,t.paid_at,nullif(t.payer_name,''),t.payer_email,'swipesimple',
      v_purpose,p_reason
    ) returning id into v_id;
  end if;
  update public.swipesimple_transaction_imports set payment_entry_id=v_id,reviewed_at=now(),
    reviewed_by=p_recorded_by,review_note=p_reason where transaction_id=t.transaction_id;
  return jsonb_build_object('outcome','attached','id',v_id);
end;
$$;

create or replace function public.record_mobile_payment(p_payment jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_request uuid := (p_payment->>'request_id')::uuid;
  v_reference text := trim(p_payment->>'processor_reference');
  v_payer text := trim(p_payment->>'payer_name');
  v_paid_at timestamptz := (p_payment->>'paid_at')::timestamptz;
  v_amount integer := (p_payment->>'amount_cents')::integer;
  v_fee integer := (p_payment->>'processing_fee_cents')::integer;
  v_kind text := nullif(p_payment->>'booking_kind','');
  v_booking text := nullif(p_payment->>'booking_id','');
  v_receipt public.mobile_payment_receipts%rowtype;
  v_entry public.booking_payment_entries%rowtype;
  v_result jsonb;
  v_count integer;
  v_import public.swipesimple_transaction_imports%rowtype;
  v_existed boolean := false;
begin
  if v_amount=5000 and nullif(p_payment->>'payment_purpose','') is null then
    p_payment := p_payment || jsonb_build_object('payment_purpose','deposit','automatic',true);
  end if;
  if v_request is null or coalesce(v_reference,'') !~ '^[a-zA-Z0-9-]{1,120}$'
    or coalesce(length(v_payer),0) not between 1 and 160
    or v_paid_at is null or not isfinite(v_paid_at) or v_paid_at > now() + interval '5 minutes'
    or v_amount is null or v_amount not between 1 and 10000000 or v_fee is null or v_fee not between 0 and v_amount
    or (v_kind is null) <> (v_booking is null) or (v_kind is not null and v_kind not in ('facility','rental'))
    or coalesce(p_payment->>'payment_purpose','') not in ('deposit','payment','balance')
    or (v_kind='facility' and p_payment->>'payment_purpose'='deposit' and v_amount<>5000)
    or nullif(trim(p_payment->>'recorded_by'),'') is null then
    return jsonb_build_object('outcome','invalid');
  end if;
  -- Same lock order as record_booking_payment_v2, including for retries.
  perform pg_advisory_xact_lock(hashtextextended('payment-request:' || v_request::text,0));
  if v_kind is not null then
    perform pg_advisory_xact_lock(hashtextextended('booking-payment:' || v_kind || ':' || v_booking,0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment-reference:' || lower(v_reference),0));
  select * into v_receipt from mobile_payment_receipts where request_id=v_request;
  if found and lower(v_receipt.processor_reference) <> lower(v_reference) then
    return jsonb_build_object('outcome','conflict');
  end if;
  select * into v_receipt from mobile_payment_receipts where lower(processor_reference)=lower(v_reference) for update;
  v_existed := found;
  if v_existed and (v_receipt.amount_cents <> v_amount or v_receipt.processing_fee_cents <> v_fee
    or v_receipt.payer_name <> v_payer or v_receipt.paid_at <> v_paid_at) then
    return jsonb_build_object('outcome','conflict');
  end if;

  select * into v_import from swipesimple_transaction_imports where lower(transaction_number)=lower(v_reference);
  if found and (lower(v_import.result)<>'approved' or lower(v_import.transaction_type)<>'sale'
    or v_import.amount_cents<>v_amount+v_fee) then
    return jsonb_build_object('outcome','conflict');
  end if;

  if v_amount=5000 and p_payment->>'automatic'='true' then
    p_payment := p_payment || jsonb_build_object('payment_purpose',coalesce(v_receipt.payment_purpose,
      swipe_fifty_purpose(concat_ws(' | ',v_import.review_note,v_import.reference))));
  end if;

  -- A full transaction number is required; names and amounts are never used to guess a booking.
  select count(*) into v_count from booking_payment_entries where lower(trim(processor_reference))=lower(v_reference);
  if v_count > 1 then return jsonb_build_object('outcome','ambiguous_reference'); end if;
  select * into v_entry from booking_payment_entries where lower(trim(processor_reference))=lower(v_reference) for update;
  if found then
    if v_entry.status <> 'posted' or v_entry.payment_method <> 'card' or v_entry.amount_cents <> v_amount
      or v_entry.processing_fee_cents <> v_fee
      or (v_kind is not null and (v_entry.booking_kind <> v_kind or v_entry.booking_id <> v_booking
        or v_entry.payment_purpose <> p_payment->>'payment_purpose'))
      or (v_receipt.payment_entry_id is not null and v_receipt.payment_entry_id <> v_entry.id) then
      return jsonb_build_object('outcome','reference_exists');
    end if;
  elsif v_receipt.payment_entry_id is not null then
    return jsonb_build_object('outcome','conflict');
  elsif v_kind is not null then
    -- This existing writer protects against repeat credits and duplicate deposits.
    v_result := record_booking_payment_v2(p_payment || jsonb_build_object('payment_method','card'));
    if coalesce(v_result->>'outcome','') not in ('created','duplicate') then return v_result; end if;
    select * into v_entry from booking_payment_entries where id=(v_result->>'id')::uuid;
  end if;

  if v_existed then
    update mobile_payment_receipts set payment_entry_id=v_entry.id where id=v_receipt.id;
    return jsonb_build_object('outcome',case when v_receipt.payment_entry_id is null and v_entry.id is not null then 'linked' else 'duplicate' end,
      'id',v_receipt.id,'payment_entry_id',v_entry.id);
  end if;
  insert into mobile_payment_receipts (request_id,processor_reference,payer_name,paid_at,amount_cents,processing_fee_cents,payment_entry_id,recorded_by,payment_purpose)
  values (v_request,v_reference,v_payer,v_paid_at,v_amount,v_fee,v_entry.id,p_payment->>'recorded_by',coalesce(v_entry.payment_purpose,p_payment->>'payment_purpose')) returning * into v_receipt;
  return jsonb_build_object('outcome','created','id',v_receipt.id,'payment_entry_id',v_entry.id);
end;
$$;
