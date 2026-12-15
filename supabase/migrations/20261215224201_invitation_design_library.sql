-- Booking-scoped artwork and a separate class of anonymized staff templates.
create table public.invitation_design_library (
 id uuid primary key default gen_random_uuid(),
 booking_id uuid references public.facility_bookings(id) on delete cascade,
 kind text not null check (kind in ('version','theme','scene','layout','draft','template')),
 title text not null check(length(title) between 1 and 160),
 favorite boolean not null default false,
 contents jsonb not null check(jsonb_typeof(contents)='object'),
 inspection jsonb,
 draft_key text unique,
 updated_at timestamptz not null default now(),
 check ((kind='template')=(booking_id is null)),
 check ((kind='draft')=(draft_key is not null))
);
create index invitation_design_library_by_party on public.invitation_design_library(booking_id,updated_at desc);
alter table public.invitation_design_library enable row level security;
revoke all on public.invitation_design_library from anon,authenticated,public;
grant select,insert,update,delete on public.invitation_design_library to service_role;
-- Archive both the previous design on the first change and the new confirmed design.
create function public.capture_invitation_version() returns trigger
 language plpgsql security invoker set search_path='' as $$
begin
 if new.invitation is null or new.invitation::jsonb is not distinct from old.invitation::jsonb then return new; end if;
 if old.invitation is not null and jsonb_typeof(old.invitation::jsonb)='object' and not exists(
  select 1 from public.invitation_design_library where booking_id=new.id and kind='version'
 ) then
 insert into public.invitation_design_library(booking_id,kind,title,contents,updated_at)
 values(new.id,'version',left(coalesce(nullif(trim(old.party_theme),''),'Previous design'),160),old.invitation::jsonb,now()-interval '1 microsecond');
 end if;
 if jsonb_typeof(new.invitation::jsonb)='object' then
 insert into public.invitation_design_library(booking_id,kind,title,contents)
 values(new.id,'version',left(coalesce(nullif(trim(new.party_theme),''),'Saved design'),160),new.invitation::jsonb);
 end if;
 return new;
end;
$$;
revoke execute on function public.capture_invitation_version() from public,anon,authenticated;
create trigger capture_invitation_version after update of invitation on public.facility_bookings
 for each row execute function public.capture_invitation_version();
