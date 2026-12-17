alter table public.facility_bookings
  add column if not exists deposit_paid_override boolean;

-- A new posted deposit supersedes an earlier manual correction.
create or replace function public.reset_facility_deposit_override()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.facility_bookings set deposit_paid_override = null
    where id::text = new.booking_id and deposit_paid_override is not null;
  return new;
end;
$$;
revoke all on function public.reset_facility_deposit_override() from public, anon, authenticated;

create or replace trigger reset_facility_deposit_override
after insert or update of status on public.booking_payment_entries
for each row when (new.booking_kind = 'facility' and new.entry_type = 'facility_deposit' and new.status = 'posted')
execute function public.reset_facility_deposit_override();
