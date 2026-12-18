-- Owner-only endpoints use the server client. Existing Social Posts rows stay authoritative.
create table public.marketing_library (
 id text primary key, title text not null, kind text not null check(kind in ('image','video','audio','concept')),
 origin text not null, storage_path text, url text, prompt text, campaign text,
 metadata jsonb not null default '{}', created_at timestamptz not null default now()
);
create table public.marketing_feedback (
 id text primary key, vote smallint not null default 0 check(vote between -1 and 1),
 views integer not null default 0 check(views>=0), responses integer not null default 0 check(responses>=0),
 inquiries integer not null default 0 check(inquiries>=0), bookings integer not null default 0 check(bookings>=0),
 spend numeric(12,3) not null default 0 check(spend>=0), notes text not null default '',
 updated_at timestamptz not null default now()
);
create table public.marketing_jobs (
 id uuid primary key, owner_id text not null, source_id text not null, title text not null,
 prompt text not null, engine text not null, duration integer not null check (duration in (5,10)),
 estimate numeric(9,3) not null, campaign text,
 state text not null check(state in ('submitting','processing','saving','ready','failed','uncertain')),
 prediction text unique, detail text, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index marketing_jobs_owner_recent on public.marketing_jobs(owner_id,created_at desc);
create index marketing_library_recent on public.marketing_library(created_at desc);
alter table public.marketing_library enable row level security;
alter table public.marketing_feedback enable row level security;
alter table public.marketing_jobs enable row level security;
revoke all on public.marketing_library,public.marketing_feedback,public.marketing_jobs from anon, authenticated, public;
grant select,insert,update on public.marketing_library,public.marketing_feedback,public.marketing_jobs to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('marketing-studio','marketing-studio',false,52428800,array['video/mp4','video/quicktime','image/jpeg','image/webp','image/png','audio/mpeg','audio/mp4','audio/wav','audio/webm','audio/x-wav','audio/ogg']);
