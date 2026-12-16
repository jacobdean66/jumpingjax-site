create table public.modal_video_control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 cap_cents int not null default 2700 check(cap_cents between 0 and 2700),
 allowance_cents int not null default 0 check(allowance_cents between 0 and 3000),
 baseline_cents int not null default 0 check(baseline_cents>=0),
 cycle_start timestamptz, expires timestamptz,
 heartbeat timestamptz, engines text[] not null default '{}',
 check(expires <= cycle_start + interval '32 days')
);
insert into public.modal_video_control default values;
create table public.modal_video_jobs (
 id uuid primary key default gen_random_uuid(), post_id uuid not null references public.social_posts(id),
 request_id uuid unique not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 engine text not null check(engine in ('ltx','wan')), spec jsonb not null,
 state text not null default 'queued' check(state in ('queued','starting','rendering','reviewing','canceling','canceled','failed','rejected','review','approved')),
 reserve int not null check(reserve>0), call_id text, result text, detail text, metrics jsonb, reviews jsonb,
 approved_at timestamptz
);
create unique index modal_video_active on public.modal_video_jobs(post_id) where state in ('queued','starting','rendering','reviewing','canceling');
create index modal_video_history on public.modal_video_jobs(created_at);
alter table public.modal_video_control enable row level security;
alter table public.modal_video_jobs enable row level security;
revoke all on public.modal_video_jobs,public.modal_video_control from public,anon,authenticated;
grant select,insert,update on public.modal_video_jobs,public.modal_video_control to service_role;
create function public.modal_video_submit(p_post uuid,p_request uuid,p_engine text,p_spec jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare c public.modal_video_control; job uuid; spent bigint; cost int;
begin
 select * into strict c from public.modal_video_control for update;
 select id into job from public.modal_video_jobs where request_id=p_request and post_id=p_post;
 if found then return job; end if;
 if not (c.enabled and c.heartbeat > now()-interval '90 seconds' and now()>=c.cycle_start
   and now()+interval '60 minutes'<c.expires and p_engine=any(c.engines)) is true then
   raise exception 'Rendering locked'; end if;
 cost:=case when p_engine='ltx' then 230 else 280 end;
 select coalesce(sum(reserve),0) into spent from public.modal_video_jobs where created_at>=c.cycle_start;
 if spent+cost+c.baseline_cents>least(c.cap_cents,c.allowance_cents-300) then raise exception 'Credit reserve protected'; end if;
 if not exists(select 1 from public.social_posts where id=p_post and status='draft' and media_url is null
  and approved_image_url=p_spec->>'approved' and generated_image_url=approved_image_url
  and original_image_url=source_image_url and image_generation_prompt=prompt and image_generation_status='succeeded') then
  raise exception 'Approval changed'; end if;
 insert into public.modal_video_jobs(post_id,request_id,engine,spec,reserve)
 values(p_post,p_request,p_engine,p_spec,cost) returning id into job;
 return job;
end $$;
revoke all on function public.modal_video_submit(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.modal_video_submit(uuid,uuid,text,jsonb) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('modal-video-private','modal-video-private',false,52428800,array['video/mp4']);
