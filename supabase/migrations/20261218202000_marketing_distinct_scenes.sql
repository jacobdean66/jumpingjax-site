drop index public.marketing_active_purchase;
create unique index marketing_active_purchase on public.marketing_jobs(owner_id,md5(source_id),md5(prompt),engine,duration) where state in ('submitting','processing','saving') and source_id not like 'journey:%';
