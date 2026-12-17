-- Additive, no historical rewrites. Run with the migration role.
-- The old RPC still owns its budget row lock, request dedup and approval checks.
create or replace function public.modal_wan_new_duration()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if jsonb_typeof(new.spec) is distinct from 'object' then
    raise exception 'Invalid Wan spec' using errcode='22023';
  end if;
  if not (new.spec ? 'seconds') then
    new.spec := new.spec || '{"seconds":10}'::jsonb;
  elsif jsonb_typeof(new.spec->'seconds') is distinct from 'number'
    or (new.spec->>'seconds') !~ '^(6|7|8|9|10)$' then
    raise exception 'Wan requires 6 to 10 whole seconds' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function public.modal_wan_new_duration() from public, anon, authenticated;
create or replace trigger modal_wan_new_duration
  before insert on public.modal_video_jobs
  for each row when (new.engine = 'wan')
  execute function public.modal_wan_new_duration();
