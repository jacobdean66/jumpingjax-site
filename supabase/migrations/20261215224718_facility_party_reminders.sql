-- Delivery is opt-in. The server verifies contact ownership before scheduling.
create table public.facility_party_subscriptions (
 id uuid primary key default gen_random_uuid(),
 booking_id uuid not null references public.facility_bookings(id) on delete cascade,
 channel text not null check(channel in ('email','sms')),
 audience text not null check(audience in ('guest','host')),
 recipient text not null,
 owner_hash text not null,
 preferences jsonb not null,
 consent_at timestamptz not null default now(),
 disabled_at timestamptz,
 unique(booking_id,channel,recipient)
);
create index party_subscriptions_active on public.facility_party_subscriptions(booking_id,owner_hash) where disabled_at is null;
create table public.facility_party_deliveries (
 delivery_key text primary key,
 booking_id uuid not null references public.facility_bookings(id) on delete cascade,
 subscription_id uuid not null references public.facility_party_subscriptions(id) on delete cascade,
 event text not null,
 channel text not null,
 status text not null check(status in ('sending','sent','failed','skipped')),
 created_at timestamptz not null default now(),
 reason text
);
create index party_deliveries_status on public.facility_party_deliveries(status,created_at);
create index party_deliveries_booking on public.facility_party_deliveries(booking_id,created_at desc);
alter table public.facility_party_subscriptions enable row level security;
alter table public.facility_party_deliveries enable row level security;
revoke all on public.facility_party_subscriptions,public.facility_party_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.facility_party_subscriptions,public.facility_party_deliveries to service_role;
