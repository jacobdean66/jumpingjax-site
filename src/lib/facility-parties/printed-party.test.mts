import test from "node:test";
import assert from "node:assert/strict";
import { printedPartyUrl } from "./printed-party";
import { GET } from "../../app/party/[slug]/route";

test("printed URL uses only a first name and opens the existing RSVP-protected list", async (t) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://guest-test.supabase.co";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only-key";
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const url = printedPartyUrl(id, "Émma Example");
  const slug = url.split("/").pop()!;
  assert.match(slug, /^emma-[a-z0-9]{18}$/);
  let expired = false, memories=false;
  t.mock.method(globalThis, "fetch", async (source: string | Request) => {
    const query = new URL(new Request(source).url);
    assert.equal(query.hostname, "guest-test.supabase.co");
    if(query.pathname.endsWith("/party_memory_albums")){
      assert.equal(query.searchParams.get("enabled"),"eq.true");
      assert.equal(query.searchParams.get("paused"),"eq.false");
      assert.ok(Math.abs(Date.now()-30*86400000-Date.parse(query.searchParams.get("facility_bookings.end_time")!.slice(3)))<5000);
      return Response.json(memories?[{booking_id:id}]:[]);
    }
    assert.equal(query.searchParams.get("select"), "id");
    assert.equal(query.searchParams.get("status"), "in.(approved,confirmed)");
    const cutoff = Date.parse(query.searchParams.get("end_time")!.slice(3));
    assert.ok(Math.abs(Date.now() - 86400000 - cutoff) < 5000);
    return Response.json(
      expired ? [] : [{ id: id.replace(/a$/, "b") }, { id }],
    );
  });
  const visit = (value: string) =>
    GET(new Request(url), { params: Promise.resolve({ slug: value }) });
  const response = await visit(slug);
  assert.equal(response.status, 307);
  assert.equal(
    response.headers.get("Location"),
    `/facility-party-check-in?booking=${id}#guest-list`,
  );
  assert.equal(response.headers.get("Set-Cookie"), null);
  assert.equal((await visit(slug.replace("emma", "alex"))).status, 404);
  expired = true;
  assert.equal((await visit(slug)).status, 404);
  memories=true;
  assert.equal((await visit(slug)).headers.get("Location"),"/party-memories?booking="+id);
});
