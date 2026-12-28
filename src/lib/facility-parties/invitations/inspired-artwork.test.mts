import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { inspirationRequest, inspiredArtwork } from "./inspired-artwork";
import { confirmInvitationTheme } from "./theme-search-service";
import { readConfirmedTheme, readThemeSelection } from "./theme-token";
import { approveCatalogTheme } from "./theme-asset-catalog";
import { invitationSnapshotFromChoice } from "./snapshot";

const makeImage = (background: string) =>
  sharp({ create: { width: 320, height: 320, channels: 3, background } }).jpeg().toBuffer();
const jpeg = (bytes: Buffer) => "data:image/jpeg;base64," + bytes.toString("base64");

test("combine a pasted picture, theme and instructions, then require a signed preview before saving", async context => {
  const env = {
    ADMIN_SESSION_SECRET: "test-invitation-session-secret-at-least-32-characters",
    INVITATION_THEME_TOKEN_SECRET: "test-invitation-theme-key-at-least-32-characters",
    NEXT_PUBLIC_SUPABASE_URL: "https://inspiration-test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "test", REPLICATE_API_TOKEN: "test", IMAGE_PROVIDER: "replicate",
    AGENT_ALLOW_PROCESS_LOCAL_PROTECTION: "1", VERCEL: "", VERCEL_ENV: "",
  };
  const saved = new Map(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  context.after(() => saved.forEach((value, key) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }));

  const reference = jpeg(await makeImage("#8800cc"));
  const artwork = await makeImage("#00ff00");
  const brief = { theme: "Fortnite", description: "Use a llama with comic bursts", reference };
  const generate = inspirationRequest.parse({ ...brief, action: "generate", requestId: randomUUID() });
  assert.equal(inspirationRequest.safeParse({ ...generate, description: " " }).success, false);
  assert.equal(inspirationRequest.safeParse({ ...generate, reference: "https://example.com/image.jpg" }).success, false);
  let starts = 0, polls = 0, approvals = 0;
  let output: string | null = null;
  let stored: Buffer | undefined;
  let asset: Record<string, unknown> | undefined;
  context.mock.method(globalThis, "fetch", async (source: string | Request, init?: RequestInit) => {
    const req = new Request(source, init);
    const url = new URL(req.url);
    if (url.hostname === "api.replicate.com") {
      if (req.method === "POST") {
        starts++;
        const { input } = await req.json();
        if (input.input_image === undefined) {
          assert.match(input.prompt, /Bluey/);
          if (starts === 3) {
            assert.match(input.prompt, /^Show exactly 4 characters, each once:/);
            assert.match(input.prompt, /"Bluey","Bingo","Bandit","Chilli"/);
            assert.match(input.prompt, /4 distinct characters exactly once/);
          }
          assert.match(input.prompt, /scary with an AI takeover twist/);
          return Response.json({ id: "job1", status: "starting" });
        }
        if (starts === 4) {
          assert.match(input.prompt, /Bingo \(Bluey\)/);
          assert.match(input.prompt, /Chase \(PAW Patrol\)/);
          assert.doesNotMatch(input.prompt, /Bandit|Marshall/);
          return Response.json({ id: "job4", status: "starting" });
        }
        assert.match(input.input_image, /^data:image\/jpeg;base64,/);
        assert.match(input.prompt, /Fortnite/);
        assert.ok(input.prompt.includes(brief.description));
        return Response.json({ id: "job1", status: "starting" });
      }
      assert.equal(url.pathname, "/v1/predictions/job1");
      polls++;
      return Response.json({ id: "job1", status: output ? "succeeded" : "processing", output });
    }
    assert.equal(url.hostname, "inspiration-test.supabase.co");
    if (url.pathname.startsWith("/storage/v1/object/")) {
      if (req.method === "POST") {
        stored = Buffer.from(await req.arrayBuffer());
        return Response.json({ Key: "test.png" });
      }
      return new Response(stored, { headers: { "content-type": "image/png" } });
    }
    assert.equal(url.pathname, "/rest/v1/invitation_theme_assets");
    if (req.method === "POST") {
      asset = await req.json();
      return new Response(null, { status: 201 });
    }
    if (req.method === "PATCH") approvals++;
    return Response.json(asset);
  });

  const staff = "staff1";
  const first = await inspiredArtwork(generate, staff);
  assert.equal(first.status, 202);
  assert.deepEqual(await inspiredArtwork(generate, staff), first);
  assert.equal(starts, 1);
  const { ticket } = first.body as { ticket: string };
  const status = { action: "status" as const, ticket };
  assert.equal((await inspiredArtwork(status, "staff2")).status, 400);
  assert.equal((await inspiredArtwork({ ...status, ticket: ticket + "x" }, staff)).status, 400);
  assert.equal(polls, 0);
  assert.equal((await inspiredArtwork(status, staff)).status, 202);
  output = "https://example.com/untrusted.jpg";
  await assert.rejects(inspiredArtwork(status, staff), /invalid_image_host/);
  assert.equal(stored, undefined);
  const gateway = "ai-gateway-outputs.0d37909e38d3e99c29fa2cd343ac421a.r2.cloudflarestorage.com";
  for (const bad of [gateway + ".example.org", "other.r2.cloudflarestorage.com", "other." + gateway]) {
    output = "https://" + bad + "/result.jpg";
    await assert.rejects(inspiredArtwork(status, staff), /invalid_image_host/);
  }
  output = "https://" + gateway + "/result.jpg?signature=test";
  const generated = await inspiredArtwork(status, staff, async url => {
    assert.equal(url, output);
    return makeImage("#FF0000");
  });
  assert.equal(generated.status, 200);
  assert.equal(approvals, 0);
  assert.equal(asset?.approval_status, "pending");
  assert.ok(!JSON.stringify(asset).includes(brief.description));
  const { candidate } = generated.body as { candidate: { selectionToken: string } };
  const selection = readThemeSelection(candidate.selectionToken);
  assert.equal(selection?.candidate.label, brief.theme);
  assert.equal(selection?.candidate.inspiration?.pattern, "burst");
  assert.match(selection?.candidate.inspiration?.primary ?? "", /^#8[78]0[01]C/);
  const design = await confirmInvitationTheme({ selectionToken: candidate.selectionToken, confirmed: true },
    { persist: (_url, choice) => approveCatalogTheme(choice) });
  assert.equal(approvals, 1);
  const theme = readConfirmedTheme(design.confirmationToken, brief.theme);
  assert.ok(theme);
  for (const index of [0, 1, 2]) {
    const snapshot = invitationSnapshotFromChoice(brief.theme, index, 0, "", theme);
    assert.deepEqual(snapshot.confirmedTheme?.inspiration, selection?.candidate.inspiration);
  }

  const styled = await inspiredArtwork({ ...brief, action: "style", artwork: jpeg(artwork) }, staff);
  assert.equal(styled.status, 200);
  assert.equal(starts, 1);
  const [red, green, blue] = await sharp(stored).resize(1, 1).raw().toBuffer();
  assert.ok(green > 250 && red < 5 && blue < 5, "the second picture is displayed instead of the purple reference");
  assert.equal(approvals, 1);

  const idea = { action: "generate" as const, theme: "Bluey", description: "Make it scary with an AI takeover twist", requestId: randomUUID() };
  const request = inspirationRequest.parse(idea);
  assert.equal(inspirationRequest.safeParse({ ...idea, scene: {mode:"revise",labels:["Bluey"],extra:[]} }).success, false);
  const started = await inspiredArtwork(request, staff);
  assert.equal(started.status, 202);
  assert.deepEqual(await inspiredArtwork(request, staff), started);
  assert.equal(starts, 2);
  output = "https://images.replicate.delivery/signed/result.jpg";
  const nextTicket = (started.body as {ticket:string}).ticket;
  const preview = await inspiredArtwork({action:"status", ticket:nextTicket}, staff, async () => artwork);
  const choice = readThemeSelection((preview.body as {candidate:{selectionToken:string}}).candidate.selectionToken);
  assert.equal(choice?.candidate.label, "Bluey");
  assert.match(choice?.candidate.inspiration?.primary ?? "", /^#00FF0/);
  assert.equal(approvals, 1);
  assert.ok(!JSON.stringify(asset).includes(idea.description));
  const group = inspirationRequest.parse({...idea,requestId:randomUUID(),cast:["Bluey","Bingo","Bandit","Chilli","bingo"]});
  const groupJob = await inspiredArtwork(group,staff);
  assert.equal(groupJob.status,202);
  assert.equal(starts,3);
  const labels = ["Bluey", "PAW Patrol"];
  const combined = inspirationRequest.parse({
    ...idea, theme: labels.join(" + "), requestId:randomUUID(), reference,
    scene:{mode:"combine", labels, extra:[jpeg(artwork)]},
    cast:[{theme:labels[0], names:["Bingo"]}, {theme:labels[1], names:["Chase"]}],
  });
  assert.equal((await inspiredArtwork(combined,staff)).status,202);
  assert.equal(starts,4);
  assert.equal(approvals,1);
});
