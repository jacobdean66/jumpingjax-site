import assert from "node:assert/strict";
import { test } from "node:test";

import { selectMetaSessions } from "./social-meta-session-selection.ts";
type SocialOAuthSessionRow = Parameters<typeof selectMetaSessions>[0][number];

const stamp = "2026-07-14T10:00:00.123456Z";
function login(id: string, time = stamp, target = "a"): SocialOAuthSessionRow {
  return {
    session_id: id, intent_id: id, provider: "meta", publication_target_id: target,
    lifecycle_state: "connected", connected_at: time, created_at: time, updated_at: time,
    access_credential_ref_id: null, refresh_credential_ref_id: null,
    provider_account_id: null, callback_event_id: null, admin_actor_id: "fixture",
  };
}

const current = login("new");
const older = login("old", "2026-07-14T10:00:00.123455Z");

test("equal latest instants never select a login or revive an older session", () => {
  for (const time of [stamp, "2026-07-14T12:00:00.123456+02:00"]) {
    const peer = login("peer", time);
    for (const rows of [[current, peer, older], [older, peer, current]]) {
      const { selected, ambiguous } = selectMetaSessions(rows);
      assert.equal(selected.size, 0);
      assert.deepEqual([...ambiguous], ["a"]);
    }
  }
});

test("one microsecond distinguishes the current login from an older tie", () => {
  const tie = login("peer", older.updated_at);
  for (const rows of [[current, older, tie], [older, tie, current]]) {
    const { selected, ambiguous } = selectMetaSessions(rows);
    assert.equal(selected.get("a"), current);
    assert.equal(ambiguous.size, 0);
  }
});

test("a tie stays local to one target and pending or denied attempts cannot mask a connection", () => {
  const other = login("other", stamp, "b");
  const { selected, ambiguous } = selectMetaSessions([
    { ...other, lifecycle_state: "awaiting_callback" },
    { ...other, lifecycle_state: "denied" },
    current, other, login("peer"),
  ]);
  assert.deepEqual([...selected], [["b", other]]);
  assert.deepEqual([...ambiguous], ["a"]);
});

test("malformed timestamps and missing session identities block stale fallback", () => {
  for (const bad of [login("bad", "2026-02-31T12:00:00Z"), login("bad", ""), login("")]) {
    const { selected, ambiguous } = selectMetaSessions([bad, older]);
    assert.equal(selected.size, 0);
    assert.equal(ambiguous.has("a"), true);
  }
});

test("truncated results withhold every target on the uncertain timestamp boundary", () => {
  const rows = [current, login("b1", older.updated_at, "b"), login("c1", older.updated_at, "c")];
  const { selected, ambiguous } = selectMetaSessions(rows, true);
  assert.deepEqual([...selected], [["a", current]]);
  assert.deepEqual([...ambiguous].sort(), ["b", "c"]);
  assert.equal(selectMetaSessions(rows, false).selected.size, 3);
});
