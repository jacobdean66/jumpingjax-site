-- Only server-side service role handlers can access photo metadata and files.
create table public.party_memory_albums (
  booking_id uuid primary key references public.facility_bookings(id) on delete cascade,
  enabled boolean not null default false,
  paused boolean not null default false,
  revision uuid not null default gen_random_uuid(),
  video uuid,
  dirty boolean not null default false,
  retry_at timestamptz not null default now()
);
create table public.party_memory_photos (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.party_memory_albums on delete cascade,
  owner_hash text not null,
  checksum text not null,
  approved boolean not null default false,
  consent_at timestamptz not null default now(),
  unique (booking_id,checksum)
);
create table public.party_memory_devices (
  booking_id uuid not null references public.party_memory_albums on delete cascade,
  owner_hash text not null,
  guest_id uuid not null references public.facility_party_guests(id) on delete cascade,
  email_hash text not null,
  challenge text,
  requested_at timestamptz not null default now(),
  attempts int not null default 0,
  verified boolean not null default false,
  notify boolean not null default false,
  notified_at timestamptz,
  primary key (booking_id,owner_hash)
);
alter table public.party_memory_albums enable row level security;
alter table public.party_memory_photos enable row level security;
alter table public.party_memory_devices enable row level security;
revoke all on public.party_memory_albums, public.party_memory_photos, public.party_memory_devices from public, anon, authenticated;
grant select,insert,update,delete on public.party_memory_albums, public.party_memory_photos, public.party_memory_devices to service_role;

create function public.refresh_party_memory_album() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform 1 from public.party_memory_albums where booking_id=new.booking_id and enabled and not paused for update;
    if not found or (select count(*) from public.party_memory_photos where booking_id=new.booking_id)>=100 then
      raise exception 'Album closed or full';
    end if;
  end if;
  if (tg_op <> 'DELETE' and new.approved) or (tg_op <> 'INSERT' and old.approved) then
    update public.party_memory_albums set revision=gen_random_uuid(),dirty=true,retry_at=now()
    where booking_id=coalesce(new.booking_id,old.booking_id);
  end if;
  return coalesce(new,old);
end $$;
revoke execute on function public.refresh_party_memory_album() from public, anon, authenticated;
create trigger party_memory_change before insert or update or delete on public.party_memory_photos
for each row execute function public.refresh_party_memory_album();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('party-memories','party-memories',false,52428800,array['image/jpeg','video/mp4']);
create policy party_memories_service_only on storage.objects as restrictive for all to anon,authenticated
using (bucket_id <> 'party-memories') with check (bucket_id <> 'party-memories');

-- Storage files must be deleted through the Storage API, including files
-- left behind when a booking is removed or an upload is interrupted.
create function public.party_memory_garbage() returns table(path text)
language sql stable security invoker set search_path = '' as $$
 select o.name from storage.objects o
 left join public.party_memory_albums a on split_part(o.name,'/',1)=a.booking_id::text
 left join public.facility_bookings b on a.booking_id=b.id
 where o.bucket_id='party-memories' and (
  b.end_time < now()-interval '30 days' or
  (o.created_at<now()-interval '1 hour' and
   (a.booking_id is null or
     (split_part(o.name,'/',2)<>coalesce(a.video::text,'')||'.mp4'
      and not exists(select 1 from public.party_memory_photos p where p.booking_id=a.booking_id and o.name=p.booking_id::text||'/'||p.id::text||'.jpg')))))
 limit 500
$$;
revoke execute on function public.party_memory_garbage() from public,anon,authenticated;
grant execute on function public.party_memory_garbage() to service_role;
