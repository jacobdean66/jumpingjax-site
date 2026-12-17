-- Keep the first release time across edits. Late approvals must not renew access.
alter table public.party_memory_albums add column video_available_at timestamptz;
update public.party_memory_albums a set video_available_at=b.end_time+interval '5 minutes'
from public.facility_bookings b where b.id=a.booking_id and a.video is not null;
create index party_memory_video_cleanup on public.party_memory_albums(video_available_at)
where video is not null;

-- Service-only scheduler health, containing no customer identifiers.
create table public.party_memory_schedule (
  singleton boolean primary key default true check(singleton),
  completed_at timestamptz not null default now()
);
alter table public.party_memory_schedule enable row level security;
revoke all on public.party_memory_schedule from public, anon, authenticated;
grant select,insert,update on public.party_memory_schedule to service_role;
