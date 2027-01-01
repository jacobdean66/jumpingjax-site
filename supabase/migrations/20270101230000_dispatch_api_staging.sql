-- Driver & Dispatch API (staging only).
--
-- NOT APPLIED ANYWHERE. Apply it by hand to a STAGING database only, never to
-- production. See docs/dispatch-api-staging.md.
--
-- Every table has row level security on and no policies, and all access is
-- revoked from public, anon and authenticated: only the service role, used by
-- the server, can read or write. Nothing here holds a customer phone number,
-- an email address, card data or an employee's personal phone number.

-- One row per working day: the whole day as one document, with a version
-- number so two writers cannot overwrite each other.
create table public.dispatch_days (
  business_date date primary key,
  state jsonb not null,
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.dispatch_days enable row level security;
revoke all on public.dispatch_days from public, anon, authenticated;
grant select, insert, update, delete on public.dispatch_days to service_role;

-- Every accepted change, keyed by the phone's Idempotency-Key, with the
-- answer first given so a repeat gets the same answer and changes nothing.
create table public.dispatch_events (
  idempotency_key text primary key check (char_length(idempotency_key) between 1 and 200),
  business_date date not null references public.dispatch_days(business_date) on delete cascade,
  actor_id text not null,
  event_type text not null,
  event jsonb not null,
  answer_status integer not null,
  answer jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.dispatch_events enable row level security;
revoke all on public.dispatch_events from public, anon, authenticated;
grant select, insert, update, delete on public.dispatch_events to service_role;
create index dispatch_events_by_day on public.dispatch_events(business_date, created_at);

-- A description of each uploaded photo or signature. The image itself is not
-- stored by the staging API.
create table public.dispatch_media (
  id text primary key check (char_length(id) between 1 and 128),
  content_type text not null,
  byte_size integer not null check (byte_size > 0),
  sha256 text not null,
  uploaded_by text not null,
  business_date date not null,
  updated_at timestamptz not null default now()
);
alter table public.dispatch_media enable row level security;
revoke all on public.dispatch_media from public, anon, authenticated;
grant select, insert, update, delete on public.dispatch_media to service_role;

-- Phone sign-ins. Only a hash of the token is kept. Every session expires.
create table public.dispatch_sessions (
  token_hash text primary key,
  employee_id text not null,
  role text not null check (role in ('owner', 'dispatcher', 'driver')),
  device_id text,
  device_label text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > created_at)
);
alter table public.dispatch_sessions enable row level security;
revoke all on public.dispatch_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.dispatch_sessions to service_role;
create index dispatch_sessions_expiry on public.dispatch_sessions(expires_at);

-- Customer messages and payment links that were asked for. Nothing is sent:
-- the check makes "sent" impossible to record until a later change allows it.
create table public.dispatch_integration_requests (
  id text primary key,
  kind text not null check (kind in ('communication', 'paymentLink')),
  business_date date not null,
  job_id text not null,
  detail jsonb not null default '{}'::jsonb,
  requested_at timestamptz not null,
  sent boolean not null default false check (sent = false),
  created_at timestamptz not null default now()
);
alter table public.dispatch_integration_requests enable row level security;
revoke all on public.dispatch_integration_requests from public, anon, authenticated;
grant select, insert, update, delete on public.dispatch_integration_requests to service_role;

-- Saves a change and the day it produces together, or neither.
--   'duplicate'  the key was already saved; nothing changed
--   'conflict'   the day moved on since the caller read it; nothing changed
--   'ok'         saved
create function public.dispatch_commit_event(
  p_date date,
  p_expected_version integer,
  p_state jsonb,
  p_key text,
  p_actor_id text,
  p_event jsonb,
  p_answer_status integer,
  p_answer jsonb
) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  if exists (select 1 from public.dispatch_events where idempotency_key = p_key) then
    return 'duplicate';
  end if;

  update public.dispatch_days
     set state = p_state, version = version + 1, updated_at = now()
   where business_date = p_date and version = p_expected_version;
  if not found then
    return 'conflict';
  end if;

  insert into public.dispatch_events (idempotency_key, business_date, actor_id, event_type, event, answer_status, answer)
  values (p_key, p_date, p_actor_id, coalesce(p_event->>'type', ''), p_event, p_answer_status, p_answer);
  return 'ok';
exception
  -- The same key arrived twice at once: undo this call's day update as well.
  when unique_violation then
    return 'duplicate';
end $$;
revoke all on function public.dispatch_commit_event(date, integer, jsonb, text, text, jsonb, integer, jsonb) from public, anon, authenticated;
grant execute on function public.dispatch_commit_event(date, integer, jsonb, text, text, jsonb, integer, jsonb) to service_role;
