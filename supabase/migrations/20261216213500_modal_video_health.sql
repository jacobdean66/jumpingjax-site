-- Status mirror only. Never used as spending authorization.
create table public.modal_video_health(
 singleton boolean primary key default true check(singleton),
 checked_at timestamptz not null default now(),
 connected boolean not null,
 deployed integer check(deployed>=0)
);
alter table public.modal_video_health enable row level security;
revoke all on table public.modal_video_health from public,anon,authenticated;
grant select,insert,update on table public.modal_video_health to service_role;
