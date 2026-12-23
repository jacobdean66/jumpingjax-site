import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function migration(name: string) {
  return readFile(new URL("../../../../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
}

test("only the holder of a live schedule lease can update the post", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table social_posts(id uuid primary key, status text, posted_at timestamptz,
        scheduled_for timestamptz, error_message text, updated_at timestamptz);
      create table social_publication_targets(publication_target_id uuid primary key);
      create table social_execution_authorizations(authorization_id text primary key);
      insert into social_posts(id) values(gen_random_uuid());
      insert into social_publication_targets values(gen_random_uuid());
      insert into social_execution_authorizations values('fixture');
    `);
    await db.exec(await migration("20260925130000_create_social_meta_scheduled_publications"));
    await db.exec(`
      select create_social_meta_scheduled_publication(
        (select id from social_posts), (select publication_target_id from social_publication_targets),
        'page', 'fixture', now()-interval '1 minute', 'operator');
    `);
    await db.exec(await migration("20261211043000_fence_social_meta_schedule_completion"));
    const claim = () => db.query<{schedule_id:string;claim_token:string}>(
      "select schedule_id,claim_token from claim_due_social_meta_scheduled_publications(1)");
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(claim(), {code:"42501"});
      await assert.rejects(db.query("select finish_social_meta_scheduled_publication(null,null,null,null,null,null)"), {code:"42501"});
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await assert.rejects(db.query("select finish_social_meta_scheduled_publication(null,null,null,null,null)"), {code:"42501"});
    const [first] = (await claim()).rows;
    assert.ok(first.claim_token);
    assert.deepEqual((await claim()).rows, []);
    const finish = (token: string, state: string) => db.query(
      "select finish_social_meta_scheduled_publication($1,$2,$3,'external','fixture','')",
      [first.schedule_id, token, state]);
    await db.exec("update social_meta_scheduled_publications set lease_expires_at=now()-interval '1 second'");
    await assert.rejects(finish(first.claim_token, "failed"), /no longer current/);
    const [second] = (await claim()).rows;
    assert.equal(first.schedule_id, second.schedule_id);
    assert.notEqual(first.claim_token, second.claim_token);
    await assert.rejects(finish(first.claim_token, "recovery_required"), /no longer current/);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select status from social_posts")).rows, [{status:"scheduled"}]);
    await db.exec("set role service_role");
    await finish(second.claim_token, "published");
    await assert.rejects(finish(second.claim_token, "failed"), /no longer current/);
    assert.deepEqual((await claim()).rows, []);
    await db.exec("reset role");
    assert.deepEqual((await db.query(`select status,state,claim_token,attempt_count from social_posts
      join social_meta_scheduled_publications on social_post_id=id`)).rows,
      [{status:"posted",state:"published",claim_token:null,attempt_count:2}]);
  } finally { await db.close(); }
});
