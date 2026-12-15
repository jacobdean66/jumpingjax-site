-- Household response data is accessible only through server-side handlers.
create table public.facility_party_responses (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.facility_bookings(id) on delete cascade,
  owner_hash text not null check(length(owner_hash)=64),
  family_hash text not null check(length(family_hash)=64),
  decision text not null check(decision in ('attending','maybe','declined','cancelled')),
  people jsonb not null check(jsonb_typeof(people)='array' and jsonb_array_length(people) between 1 and 20),
  birthday_message text not null default '' check(length(birthday_message)<=320),
  dietary_notes text not null default '' check(length(dietary_notes)<=500),
  updated_at timestamptz not null default now(),
  unique (booking_id,owner_hash)
);
create unique index facility_party_one_family on public.facility_party_responses(booking_id,family_hash) where decision <> 'cancelled';
alter table public.facility_party_responses enable row level security;
revoke all on public.facility_party_responses from public,anon,authenticated;
grant select,insert,update,delete on public.facility_party_responses to service_role;

-- An upsert for an existing waiver must never transfer household access.
alter table public.facility_party_guests add column response_owner_hash text check(length(response_owner_hash)=64);
create function public.keep_party_response_owner() returns trigger
 language plpgsql security invoker set search_path = '' as $$
begin
 new.response_owner_hash := old.response_owner_hash;
 return new;
end;
$$;
revoke execute on function public.keep_party_response_owner() from public, anon, authenticated;
create trigger keep_party_response_owner before update of response_owner_hash on public.facility_party_guests
 for each row execute function public.keep_party_response_owner();
