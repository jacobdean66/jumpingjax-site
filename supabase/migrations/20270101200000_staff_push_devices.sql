-- iPhones that receive staff alerts. Service role only: tokens and owners are
-- never readable with the public key.
create table public.staff_push_devices (
  token text not null check (token ~ '^[0-9a-f]{64,200}$'),
  bundle_id text not null check (char_length(bundle_id) between 3 and 155),
  environment text not null check (environment in ('development', 'production')),
  owner_id text not null,
  owner_role text not null check (owner_role in ('owner', 'employee', 'driver')),
  app_version text not null check (char_length(app_version) <= 40),
  updated_at timestamptz not null default now(),
  primary key (token, bundle_id, environment)
);
create index staff_push_devices_owner on public.staff_push_devices (owner_id);
alter table public.staff_push_devices enable row level security;
revoke all on public.staff_push_devices from anon, authenticated;
grant select, insert, update, delete on public.staff_push_devices to service_role;
