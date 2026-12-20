create table public.invitation_jobs (
  booking_id uuid primary key references public.facility_bookings(id) on delete cascade,
  request_id uuid not null default gen_random_uuid(),
  palette text,
  state text not null default 'queued' check (state in ('queued','working','review','ready')),
  updated_at timestamptz not null default now()
);
alter table public.invitation_jobs enable row level security;
revoke all on public.invitation_jobs from public, anon, authenticated;
grant select,insert,update,delete on public.invitation_jobs to service_role;
create index invitation_jobs_pending on public.invitation_jobs(state,updated_at);

create function public.queue_party_invitation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.invitation->'partyMemories' = 'true'::jsonb then
    insert into public.party_memory_albums(booking_id,enabled) values(new.id,true)
      on conflict (booking_id) do nothing;
  end if;
  if new.status in ('confirmed','approved') and new.start_time > now()
     and nullif(trim(new.party_theme),'') is not null
     and coalesce(new.invitation->>'creationPreference','') <> 'office_generic'
     and not (jsonb_strip_nulls(coalesce(new.invitation,'{}')) ?| array['confirmedTheme','studioRevision','studio','approvedPrint','design','customHeadline','backDesign'])
     and (tg_op='INSERT' or old.status is distinct from new.status or old.party_theme is distinct from new.party_theme)
  then
    insert into public.invitation_jobs(booking_id) values (new.id)
    on conflict (booking_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.queue_party_invitation() from public,anon,authenticated;
create trigger queue_party_invitation after insert or update of status,party_theme
on public.facility_bookings for each row execute function public.queue_party_invitation();
