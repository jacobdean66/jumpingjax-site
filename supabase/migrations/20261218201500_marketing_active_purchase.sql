create unique index marketing_active_purchase on public.marketing_jobs(owner_id,md5(source_id),md5(prompt),engine,duration) where state in ('submitting','processing','saving');
alter table public.marketing_jobs drop constraint marketing_jobs_duration_check;
alter table public.marketing_jobs add constraint marketing_jobs_duration_check check(duration in (0,5,10));
