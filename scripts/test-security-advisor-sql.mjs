// Disposable PostgreSQL-compatible test only. No live project or secrets used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const db = new PGlite();
const migration = name => readFile(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
  create table public.social_publication_metric_observations(id integer primary key);
  create table public.social_publication_metric_evidence(id integer primary key);`);
await db.exec(await migration('20260819174500_create_route_assignment_history'));
await db.exec(await migration('20260807190000_create_social_agent_durable_protection'));
const inventory = await migration('20260607101500_create_rental_inventory_items');
await db.exec(inventory.match(/create or replace function public\.set_updated_at\(\)[\s\S]*?\$\$;/i)[0]);
await db.exec(`create table public.advisor_trigger_test(id int primary key, updated_at timestamptz);
  create trigger touch before update on public.advisor_trigger_test for each row execute function public.set_updated_at();
  insert into public.advisor_trigger_test values(1, '2000-01-01');
  grant usage on schema public to anon, authenticated, service_role;
  grant all on all tables in schema public to anon, authenticated, service_role;
  grant execute on all functions in schema public to anon, authenticated, service_role;`);
const first = await migration('20261209160000_protect_server_only_history_and_metrics');
const second = await migration('20261209161000_harden_advisor_flagged_functions');
await db.exec(first); await db.exec(second);
// Reapplying must preserve the same protection and existing function settings.
await db.exec(first); await db.exec(second);
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`);
  for (const table of ['social_publication_metric_observations', 'social_publication_metric_evidence', 'route_assignment_history']) {
    for (const operation of [`select * from public.${table}`, `insert into public.${table}(id) values(null)`, `update public.${table} set id=id`, `delete from public.${table}`, `truncate public.${table}`]) {
      await assert.rejects(db.exec(operation), /permission denied/);
    }
  }
  await assert.rejects(db.query("select public.social_agent_rate_limit_hit('test','test',1,60000)"), /permission denied/);
  await db.exec('reset role');
}
await db.exec('set role service_role');
await db.exec('insert into public.social_publication_metric_observations values(1); insert into public.social_publication_metric_evidence values(1)');
assert.equal((await db.query('select count(*)::int n from public.social_publication_metric_observations')).rows[0].n, 1);
const hit = async () => (await db.query("select public.social_agent_rate_limit_hit('test','test',1,60000) result")).rows[0].result;
assert.equal((await hit()).limited, false); assert.equal((await hit()).limited, true);
// An arbitrary caller path cannot break the trigger's built-in resolution.
await db.exec("set search_path = pg_temp; update public.advisor_trigger_test set id=id where id=1");
assert.equal((await db.query("select updated_at > '2000-01-01'::timestamptz touched from public.advisor_trigger_test")).rows[0].touched, true);
await db.exec('reset role; reset search_path');
assert.deepEqual((await db.query("select proconfig from pg_proc where oid='public.set_updated_at()'::regprocedure")).rows[0].proconfig, ['search_path=pg_catalog, pg_temp']);
assert.deepEqual((await db.query("select proconfig from pg_proc where oid='public.social_agent_rate_limit_hit(text,text,integer,integer)'::regprocedure")).rows[0].proconfig, ['search_path=public']);
await db.close();
console.log('PASS: browser reads/writes/truncate and privileged RPCs denied; server reads/writes/RPCs and trigger behavior preserved; migrations idempotent.');
