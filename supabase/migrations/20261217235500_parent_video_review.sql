alter table public.party_memory_albums
  add column review_closed boolean not null default false,
  add column video_approved boolean not null default false,
  add column parent_notice text;
-- A decision only applies to the exact set of photos previewed.
create function public.reset_party_video_review() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.revision is distinct from old.revision then
    new.video_approved=false;
    new.parent_notice=null;
  end if;
  return new;
end $$;
revoke execute on function public.reset_party_video_review() from public,anon,authenticated;
create trigger party_video_changed before update of revision on public.party_memory_albums
for each row execute function public.reset_party_video_review();

-- Inserts and finalization serialize on the same album row.
create function public.finish_party_review(p_booking uuid,p_revision uuid) returns boolean
language plpgsql set search_path='' as $$
begin
  perform 1 from public.party_memory_albums where booking_id=p_booking
    and enabled and not paused and revision=p_revision and not review_closed for update;
  if not found or exists(select 1 from public.party_memory_photos where booking_id=p_booking and not approved)
    or not exists(select 1 from public.party_memory_photos where booking_id=p_booking and approved)
    then return false; end if;
  update public.party_memory_albums set review_closed=true,
    dirty=dirty or video is distinct from revision
    where booking_id=p_booking;
  return true;
end $$;
revoke execute on function public.finish_party_review(uuid,uuid) from public,anon,authenticated;
grant execute on function public.finish_party_review(uuid,uuid) to service_role;
create or replace function public.refresh_party_memory_album() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform 1 from public.party_memory_albums where booking_id=new.booking_id and enabled and not paused and not review_closed for update;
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
