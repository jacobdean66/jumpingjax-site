import assert from "node:assert/strict";
import test from "node:test";

import { createPageHistoryHandler, type PageHistoryDependencies, type PageStyle, type PageStyleReport } from "./social-page-history-service";

const PAGE = "104000000000001", OTHER = "999000000000009", TARGET = "target-1";
const TOKEN = "EAAfakePageTokenDoNotLeak";
const ORIGIN = "https://site.example";
const MARK = "zebraquartz"; // appears in every fake caption and in no request input

type Post = { id: string; from: { id: string }; created_time: string; message?: string };
const post = (n: number, page = PAGE, message: string | null = `Bounce house ${MARK} party number ${n}! Book your weekend ${n % 2 ? "😀" : ""}`): Post =>
  ({ id: page + "_" + (1000 + n), from: { id: page }, created_time: new Date(Date.UTC(2024, 0, 1 + n)).toISOString(), ...(message === null ? {} : { message }) });

function setup(posts: Post[], overrides: Partial<PageHistoryDependencies> = {}, respond?: (url: URL, call: number) => Response | null) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const state = { owner: true, session: "session-1", binding: "binding-1", page: PAGE, credentialPage: PAGE, ref: "cred-1", credential: true };
  const fakeFetch = (async (input: URL | RequestInfo, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push({ url, init });
    const custom = respond?.(url, calls.length);
    if (custom) return custom;
    const start = Number(url.searchParams.get("after") ?? 0), end = start + 100;
    const body = { data: posts.slice(start, end), paging: end < posts.length ? { cursors: { after: String(end) }, next: "https://graph.facebook.com/next" } : {} };
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;
  const handle = createPageHistoryHandler({
    ownerVerified: async () => state.owner,
    connectedSession: async () => state.session ? { ok: true, session: { session_id: state.session } } : { ok: false },
    boundPage: async () => state.page ? { ok: true, pageId: state.page, bindingId: state.binding, assetKind: "facebook_page" } : { ok: false },
    pageCredential: async ({ pageId }) => state.credential ? { ok: true, accessToken: TOKEN, credentialRefId: state.ref, pageId: state.credentialPage === PAGE ? pageId : state.credentialPage } : { ok: false },
    fetch: fakeFetch, graphVersion: "v25.0", clock: () => Date.UTC(2026, 11, 28, 12),
    ...overrides,
  });
  const ask = (body: unknown, extra: Partial<{ origin: string | null; contentType: string | null; signal: AbortSignal }> = {}) =>
    handle({ origin: ORIGIN, expectedOrigin: ORIGIN, contentType: "application/json", body, signal: new AbortController().signal, ...extra });
  return { ask, calls, state };
}
const request = (id?: string) => ({ target: TARGET, id, facts: "bounce house parties" });
const clean = (value: unknown) => {
  const text = JSON.stringify(value);
  assert.ok(!text.includes(TOKEN) && !text.includes("EAA"), "credential in output");
  assert.ok(!text.toLowerCase().includes(MARK), "caption text in output");
  return text;
};
const styleKeys = "count,cta,ctaPercent,direct,emoji,emphatic,length,offer,question,tag,we";

test("pages through history with GET requests on the bound Page only", async () => {
  const { ask, calls } = setup(Array.from({ length: 600 }, (_, n) => post(n)));
  const first = await ask(request());
  assert.equal(first.status, 200);
  assert.equal(first.body.done, false);
  assert.equal(first.body.endReached, false);
  assert.equal(first.body.report, null);
  assert.equal(first.body.posts, 400);
  const second = await ask(request(first.body.id as string));
  assert.equal(second.status, 200);
  assert.equal(second.body.done, true);
  assert.equal(second.body.posts, 600);
  assert.equal(second.body.count, 600);
  assert.equal(calls.length, 6);
  for (const { url, init } of calls) {
    assert.equal(init.method, "GET");
    assert.equal(init.body, undefined);
    assert.equal(url.origin + url.pathname, "https://graph.facebook.com/v25.0/" + PAGE + "/published_posts");
    assert.equal(url.searchParams.get("fields"), "id,from{id},created_time,message");
    assert.equal(url.searchParams.has("access_token"), false);
    assert.equal(init.redirect, "error");
  }
  clean(first.body); clean(second.body);
  // A finished scan cannot be continued or replayed.
  assert.equal((await ask(request(first.body.id as string))).status, 409);
});

test("copied report has the exact versioned shape and only numbers, dates and fixed labels", async () => {
  const { ask } = setup([...Array.from({ length: 30 }, (_, n) => post(n)), post(29), post(40, PAGE, null), post(41, PAGE, "12345 !!!")]);
  const reply = await ask(request());
  const report = reply.body.report as PageStyleReport & { recent: PageStyle; earlier: PageStyle };
  assert.equal(Object.keys(report).sort().join(), "complete,count,duplicates,earlier,format,newest,oldest,page,recent,scannedAt,skipped,version");
  assert.deepEqual(report.page, { id: PAGE, profile: "https://www.facebook.com/" + PAGE });
  assert.equal(report.format, "jaxai-page-style");
  assert.equal(report.version, 1);
  assert.equal(report.scannedAt, "2026-12-28T12:00:00.000Z");
  assert.equal(report.scannedAt.length, 24);
  assert.equal(report.complete, true);
  assert.equal(report.duplicates, 1);
  assert.equal(report.skipped, 2);
  assert.equal(report.oldest, "2024-01-01");
  assert.equal(report.newest, "2024-02-11");
  assert.equal(report.count, 30);
  assert.equal(report.count, report.recent.count + report.earlier.count);
  for (const style of [report.recent, report.earlier]) {
    assert.equal(Object.keys(style).sort().join(), styleKeys);
    for (const [key, value] of Object.entries(style)) {
      if (key === "cta") assert.ok(["message", "call", "book", "comment", "visit", "none"].includes(value as string));
      else assert.ok(Number.isInteger(value) && (value as number) >= 0 && (key === "count" || key === "length" || (value as number) <= 100), key);
    }
  }
  assert.equal(report.recent.cta, "book");
  assert.equal(report.recent.emphatic, 100);
  const text = clean(reply.body);
  assert.ok(!/idea|avoid|guidance|topic/.test(JSON.stringify(report)));
  assert.ok(!text.includes("guidance") && !text.includes("recentStyle") && !text.includes("digest"));
});

test("a Page with no usable captions yields empty statistics, not invented ones", async () => {
  const { ask } = setup([post(1, PAGE, null)]);
  const report = (await ask(request())).body.report as Record<string, unknown>;
  assert.equal(report.count, 0);
  assert.equal(report.recent, null);
  assert.equal(report.earlier, null);
  assert.equal(report.skipped, 1);
});

test("refuses anyone but the owner, cross-site and non-JSON requests before touching the connection", async () => {
  const anonymous = setup([post(1)]);
  anonymous.state.owner = false;
  assert.equal((await anonymous.ask(request())).status, 403);
  const { ask, calls } = setup([post(1)]);
  assert.equal((await ask(request(), { origin: "https://evil.example" })).status, 403);
  assert.equal((await ask(request(), { origin: null })).status, 403);
  assert.equal((await ask(request(), { contentType: "text/plain" })).status, 403);
  assert.equal((await ask({ target: "../x", facts: "" })).status, 403);
  assert.equal((await ask({ target: TARGET, facts: "x".repeat(501) })).status, 403);
  assert.equal((await ask(null)).status, 403);
  assert.equal(calls.length + anonymous.calls.length, 0);
});

test("owner access lost during the scan stops it", async () => {
  const ctx: ReturnType<typeof setup> = setup(Array.from({ length: 250 }, (_, n) => post(n)), {}, (_url, call) => { if (call === 2) ctx.state.owner = false; return null; });
  const reply = await ctx.ask(request());
  assert.equal(reply.status, 409);
  assert.equal(ctx.calls.length, 2);
  clean(reply.body);
});

test("wrong Page: mismatched credential, unbound target and foreign posts are refused or skipped", async () => {
  const mismatch = setup([post(1)]);
  mismatch.state.credentialPage = OTHER;
  assert.equal((await mismatch.ask(request())).status, 403);
  const unbound = setup([post(1)]);
  unbound.state.page = "";
  assert.equal((await unbound.ask(request())).status, 403);
  const disconnected = setup([post(1)]);
  disconnected.state.session = "";
  assert.equal((await disconnected.ask(request())).status, 403);
  assert.equal(mismatch.calls.length + unbound.calls.length + disconnected.calls.length, 0);
  const foreign = setup([...Array.from({ length: 6 }, (_, n) => post(n)), post(7, OTHER), { ...post(8), from: { id: OTHER } }]);
  const reply = await foreign.ask(request());
  assert.equal(reply.body.count, 6);
  assert.equal(reply.body.skipped, 2);
  // Rebinding to another Page between requests invalidates the scan id.
  const moved = setup(Array.from({ length: 600 }, (_, n) => post(n)));
  const first = await moved.ask(request());
  moved.state.page = OTHER;
  const next = await moved.ask(request(first.body.id as string));
  assert.equal(next.status, 409);
  assert.ok(moved.calls.every(c => c.url.pathname.includes("/" + PAGE + "/")));
});

test("revoked or expired access is reported without provider text", async () => {
  const expired = setup([], {}, () => new Response(JSON.stringify({ error: { code: 190, type: "OAuthException", message: "Error validating access token " + TOKEN } }), { status: 400 }));
  const reply = await expired.ask(request());
  assert.equal(reply.status, 409);
  assert.equal(reply.body.reason, "access_expired");
  assert.deepEqual(Object.keys(reply.body).sort(), ["error", "reason"]);
  clean(reply.body);
  // Local revocation: the vaulted credential disappears or is replaced mid-scan.
  let ctx: ReturnType<typeof setup>;
  ctx = setup(Array.from({ length: 250 }, (_, n) => post(n)), {}, (_url, call) => { if (call === 2) ctx.state.credential = false; return null; });
  assert.equal((await ctx.ask(request())).status, 409);
  assert.equal(ctx.calls.length, 2);
  ctx = setup(Array.from({ length: 50 }, (_, n) => post(n)), {}, (_url, call) => { if (call === 1) ctx.state.ref = "cred-2"; return null; });
  const rotated = await ctx.ask(request());
  assert.ok([403, 409].includes(rotated.status));
  assert.equal(rotated.body.report, undefined);
  const gone = setup([post(1)]);
  gone.state.credential = false;
  assert.equal((await gone.ask(request())).status, 403);
  assert.equal(gone.calls.length, 0);
});

test("missing permission is reported without provider text", async () => {
  const { ask } = setup([], {}, () => new Response(JSON.stringify({ error: { code: 200, message: "(#200) Requires pages_read_engagement for " + TOKEN } }), { status: 403 }));
  const reply = await ask(request());
  assert.equal(reply.status, 409);
  assert.equal(reply.body.reason, "permission_missing");
  clean(reply.body);
});

test("incomplete history never produces a report", async () => {
  const broken = setup([], {}, () => new Response(JSON.stringify({ data: [post(1)], paging: { next: "https://graph.facebook.com/next" } }), { status: 200 }));
  const reply = await broken.ask(request());
  assert.equal(reply.status, 409);
  assert.equal(reply.body.reason, "interrupted");
  assert.equal(reply.body.report, undefined);
  const failing = setup(Array.from({ length: 300 }, (_, n) => post(n)), {}, (_url, call) => call === 3 ? new Response("{}", { status: 500 }) : null);
  assert.equal((await failing.ask(request())).status, 409);
  const thrown = setup([post(1)], { fetch: (async () => { throw Error("network " + TOKEN); }) as typeof fetch });
  clean((await thrown.ask(request())).body);
  const partial = setup(Array.from({ length: 450 }, (_, n) => post(n)));
  const first = await partial.ask(request());
  assert.equal(first.body.done, false);
  assert.equal(first.body.report, null);
  assert.deepEqual(first.body.reasons, ["More posts remain to be read."]);
});

test("nothing is logged", async () => {
  const seen: unknown[] = [];
  const names = ["log", "info", "warn", "error", "debug"] as const;
  const original = names.map(n => console[n]);
  names.forEach(n => { console[n] = (...args: unknown[]) => { seen.push(args); }; });
  try {
    await setup(Array.from({ length: 8 }, (_, n) => post(n))).ask(request());
    await setup([], {}, () => new Response(JSON.stringify({ error: { code: 190 } }), { status: 400 })).ask(request());
  } finally { names.forEach((n, i) => { console[n] = original[i]; }); }
  assert.equal(seen.length, 0);
});
