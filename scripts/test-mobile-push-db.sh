#!/usr/bin/env bash
# Synthetic data in a disposable instance only. No host ports, volumes or database URL.
set -euo pipefail
cd "$(dirname "$0")/.."
db=$(docker run --pull=never --rm -d --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17-alpine)
trap 'docker rm -f "$db" >/dev/null' EXIT
for i in {1..60}; do
  docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break
  sleep 1
done
{
  echo 'create role anon; create role authenticated; create role service_role bypassrls;'
  cat supabase/migrations/20270101200000_staff_push_devices.sql
  cat <<'SQL'
begin;
set local role service_role;
insert into staff_push_devices values
(repeat('a',64),'com.example.demo','development','A','employee','1'),
(repeat('a',64),'com.example.demo','production','A','employee','1');
insert into staff_push_devices values (repeat('a',64),'com.example.demo','development','B','employee','2')
on conflict (token,bundle_id,environment) do update set owner_id=excluded.owner_id;
delete from staff_push_devices where owner_id='A' and environment='development';
do $$
begin
  if (select count(*) from staff_push_devices) <> 2
    or not exists(select from staff_push_devices where owner_id='B' and environment='development')
    or not exists(select from staff_push_devices where owner_id='A' and environment='production')
    then raise exception 'ownership or environment mismatch'; end if;
  if has_table_privilege('anon','staff_push_devices','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated','staff_push_devices','SELECT,INSERT,UPDATE,DELETE')
    then raise exception 'unexpected public grant'; end if;
end $$;
rollback;
SQL
} | docker exec -i "$db" psql -X -U postgres -v ON_ERROR_STOP=1
