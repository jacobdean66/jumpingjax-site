-- Each Social Posts installation binds one owner realm to its Supabase project.
create table public.viral_entries(
 tenant text not null, id uuid default gen_random_uuid(), created timestamptz not null default now(),
 kind text not null check(kind in ('settings','result','search','job','snapshot','weekly','schedule','performance')),
 fingerprint text, payload jsonb not null default '{}', state text not null default 'done',
 lease timestamptz, attempts int not null default 0,
 primary key(tenant,id), unique(tenant,kind,fingerprint)
);
create index viral_history on public.viral_entries(tenant,kind,created desc);
alter table public.viral_entries enable row level security;
revoke all on public.viral_entries from public,anon,authenticated;
grant select,insert,update on public.viral_entries to service_role;

create function public.viral_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and old.kind='result' and old.payload is distinct from new.payload then
   insert into public.viral_entries(tenant,kind,payload) values(old.tenant,'snapshot',jsonb_build_object('id',old.id,'previous',old.payload));
 elsif tg_op='INSERT' and new.kind in ('search','job') then
   perform pg_advisory_xact_lock(hashtext(new.tenant),hashtext(new.kind));
   if (select count(*) from public.viral_entries where tenant=new.tenant and kind=new.kind and created>now()-interval '24 hours') >= (case when new.kind='job' then 12 else 100 end) then
    raise exception 'Daily research limit reached';
   end if;
 end if;
 return new;
end $$;
revoke execute on function public.viral_guard() from public,anon,authenticated;
create trigger viral_guard before insert or update on public.viral_entries for each row execute function public.viral_guard();

create function public.viral_save(p_tenant text,p_id uuid) returns uuid language plpgsql set search_path='' as $$
declare body jsonb; post uuid;
begin
 select payload into strict body from public.viral_entries where tenant=p_tenant and kind='result' and id=p_id for update;
 if body->>'postId' is not null then return (body->>'postId')::uuid; end if;
 if body#>>'{draft,script}' is null then raise exception 'Generate first'; end if;
 insert into public.social_posts(title,caption,prompt,goal,media_type,status,post_placement)
 values(left(body#>>'{draft,title}',160),body#>>'{draft,caption}',body#>>'{draft,script}','Booking inquiries','video','draft','reel') returning id into post;
 update public.viral_entries set payload=body||jsonb_build_object('postId',post) where tenant=p_tenant and id=p_id;
 return post;
end $$;
revoke execute on function public.viral_save(text,uuid) from public,anon,authenticated;
grant execute on function public.viral_save(text,uuid) to service_role;
