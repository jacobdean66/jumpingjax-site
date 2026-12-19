import { activeGame, matchLocalGame } from "./occasion";
import { scenePrefix } from "../social-posts/play-scene";
import { createHash, randomUUID } from "node:crypto";
import { createServiceRoleClient } from "../supabase/admin";
import { discover, competitors } from "./sources";
import { score, learning } from "./engine";

// Owner cookies are scoped to one installation. Never accept a browser tenant or API key.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = Record<string, any>;
const hash = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const tenant = () =>
  new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname;
const db = () => createServiceRoleClient();
export const rows = () => db().from("viral_entries");
export const read = (kind: string) =>
  rows().select("*").eq("tenant", tenant()).eq("kind", kind);
export async function list(kind: string, count = 1) {
  const { data, error } = await read(kind)
    .order("created", { ascending: false })
    .limit(count);
  if (error) throw error;
  return data.map((r) => ({ ...r.payload, id: r.id, created: r.created }));
}
// Retain older drafts and outcomes in the learning sample when fresh searches fill the feed.
export async function library() {
  const [recent, saved] = await Promise.all([
    list("result", 100),
    read("result")
      .or("payload->draft.not.is.null,payload->metrics.not.is.null")
      .order("created", { ascending: false })
      .limit(75)
      .throwOnError(),
  ]);
  const byId = new Map(recent.map((r) => [r.id, r]));
  for (const r of saved.data)
    byId.set(r.id, { ...r.payload, id: r.id, created: r.created });
  return [...byId.values()];
}
export async function add(
  kind: string,
  payload: Data,
  fingerprint?: string,
  state = "done",
) {
  const { data, error } = await rows()
    .insert({ tenant: tenant(), kind, payload, fingerprint, state })
    .select()
    .single();
  if (error?.code === "23505" && fingerprint)
    return (
      await read(kind).eq("fingerprint", fingerprint).single().throwOnError()
    ).data!;
  if (error) throw error;
  return data;
}
export async function get(kind: string, id: string) {
  const { data, error } = await read(kind).eq("id", id).single();
  if (error) throw Error("Entry unavailable.");
  return data;
}
export async function patch(r: Data, payload: Data) {
  const change = rows()
    .update({ payload: { ...r.payload, ...payload }, attempts: r.attempts + 1 })
    .eq("attempts", r.attempts)
    .eq("tenant", tenant())
    .eq("id", r.id)
    .eq("kind", "result"); // The draft RPC can also update postId independently.
  const guarded = r.payload.postId
    ? change.eq("payload->>postId", r.payload.postId)
    : change.is("payload->>postId", null);
  const { data, error } = await guarded.select("id").single();
  if (error || !data) throw Error("Entry changed. Refresh and retry.");
}
export async function settings() {
  const s = (await list("settings"))[0]?.settings;
  if (!s) throw Error("Install the business profile first.");
  return s;
}
const trim = (v: unknown) =>
  String(v ?? "")
    .trim()
    .slice(0, 2000);
function profile(v: Data) {
  const strings = Object.fromEntries(
    [
      "business",
      "location",
      "industry",
      "audience",
      "brand",
      "facts",
      "cta",
    ].map((k) => [k, trim(v[k])]),
  );
  const values = (x: unknown) =>
    Array.isArray(x) ? x.map(trim).filter(Boolean).slice(0, 32) : [];
  if (!strings.business || !values(v.topics).length)
    throw Error("Provide a business and at least one topic.");
  return {
    ...strings,
    topics: values(v.topics),
    competitors: values(v.competitors),
    threshold: Math.max(1, Math.min(100, Number(v.threshold) || 75)),
    revisions: Number(v.revisions) > 0 ? 1 : 0,
  };
}
export async function search(s: Data, q: Data, schedule?: Data) {
  const query = Object.fromEntries(
    Object.entries(q)
      .map(([k, v]) => [k, trim(v).slice(0, 150)])
      .sort(),
  );
  const fingerprint = schedule ? hash(["daily", schedule.id, query]) : hash([s, query, Math.floor(Date.now() / 900000)]);
  // The unique search row is the claim. Only a confirmed fresh insert may
  // consume provider quota, even if an earlier request timed out.
  const owner = tenant();
  const readSearch = async () => {
    const { data, error } = await read("search")
      .eq("fingerprint", fingerprint)
      .maybeSingle();
    if (error || data === undefined) throw Error("Entry unavailable.");
    if (data !== null && data.state !== "done")
      throw Error("Search running or unconfirmed. Wait for the next search window.");
    return data;
  };
  const existing = await readSearch();
  if (existing) return existing.payload;

  const id = randomUUID();
  const { data: run, error } = schedule ? await db().rpc("studio_viral_begin_search", {
    p_tenant: owner, p_id: schedule.id, p_attempts: schedule.attempts,
    p_lease: schedule.lease, p_day: schedule.fingerprint, p_search: id,
    p_fingerprint: fingerprint, p_query: query,
  }).single() : await rows()
    .insert({ id, tenant: owner, kind: "search", payload: { query }, fingerprint, state: "running" })
    .select()
    .single();
  if (error?.code === "23505") {
    const winner = await readSearch();
    if (winner) return winner.payload;
    throw Error("Entry unavailable.");
  }
  if (error) throw error;
  if (run?.id !== id || run.tenant !== owner || run.kind !== "search" ||
      run.fingerprint !== fingerprint || run.state !== "running")
    throw Error("Entry unavailable.");

  const finish = (change: Data) => rows()
    .update(change)
    .eq("tenant", owner)
    .eq("kind", "search")
    .eq("fingerprint", fingerprint)
    .eq("id", id)
    .eq("state", "running");
  try {
    const { items, status } = await discover(
      s,
      query,
      JSON.parse(process.env.VIRAL_CONNECTIONS || "{}"),
    );
    const history = await library();
    const ranked = items
      .slice(0, 30)
      .map((item) => ({
        item: { ...item, occasion: matchLocalGame(item, s) },
        score: score(item, s, history),
        query,
      }))
      .sort((a, b) => b.score.total - a.score.total);
    const ids: string[] = [];
    if (ranked.length) {
      const batch = ranked.map((payload, i) => ({
        tenant: tenant(),
        kind: "result",
        payload,
        fingerprint: hash([fingerprint, payload.item.url]),
        created: new Date(Date.now() - i).toISOString(),
      }));
      await rows()
        .upsert(batch, {
          onConflict: "tenant,kind,fingerprint",
          ignoreDuplicates: true,
        })
        .throwOnError();
      const { data } = await read("result")
        .in(
          "fingerprint",
          batch.map((x) => x.fingerprint),
        )
        .order("created", { ascending: false })
        .throwOnError();
      ids.push(...data.map((x) => x.id));
    }
    const payload = { query, status, ids };
    const completed = await finish({ payload, state: "done" }).select("id").single();
    if (completed.error || completed.data?.id !== id) throw Error("Entry unavailable.");
    return payload;
  } catch (e) {
    // A lost completion reply must never downgrade an already committed result.
    await finish({ state: "failed" });
    throw e;
  }
}
export async function calendarMatch(s: Data) {
  const item = activeGame(s);
  if (!item) return;
  return add(
    "result",
    { item, score: score(item, s, await library()) },
    "sports-" + item.eventAt + "-" + item.url,
  );
}
export async function handle({ action, id, ...body }: Data) {
  let report;
  const s = await settings();
  if (action === "calendar") {
    const match = await calendarMatch(s);
    if (!match)
      throw Error(
        "Entry unavailable. No verified game and rental match for this date.",
      );
    id = match.id;
  } else if (action === "settings")
    await add("settings", { settings: profile(body.settings) });
  else if (action === "restore")
    await add("settings", {
      settings: (await get("settings", id)).payload.settings,
      restored: id,
    });
  else if (action === "search") report = await search(s, body.query || {});
  else if (action === "video") {
    const raw = body.item;
    const item = {
      url: "",
      title: trim(raw.title),
      description: trim(raw.description),
      published: null,
      platform: "local",
      metrics: raw.metrics || {},
      analysis: raw.analysis,
    };
    await add(
      "result",
      { item, score: score(item, s, await library()) },
      hash([item, Date.now() >> 12]),
    );
  } else if (action === "generate") {
    const r = await get("result", id);
    if (r.payload.postId) throw Error("Open the saved draft to edit it.");
    if (
      r.payload.item.occasion &&
      (!activeGame(s) || Date.parse(r.payload.item.eventAt) <= Date.now())
    )
      throw Error("Entry is out of season. Refresh the game search.");
    const job = await add(
      "job",
      { target: id, settings: s },
      hash([id, s, Math.floor(Date.now() / 600000)]),
      "queued",
    );
    return { job: job.id };
  } else if (action === "poll") {
    const job = await get("job", id);
    if (job.state === "failed")
      throw Error("Review failed. Start a new run after ten minutes.");
    if (job.state !== "done") return { job: id };
    id = job.payload.target;
  } else if (action === "rollback") {
    const snapshot = (await get("snapshot", id)).payload;
    id = snapshot.id;
    const r = await get("result", id);
    const previous = snapshot.previous;
    await patch(r, {
      metrics: previous.metrics ?? null,
      observed: previous.observed ?? null,
      ...(r.payload.postId
        ? {}
        : { draft: previous.draft ?? null, preview: previous.preview ?? null }),
    });
  } else if (action === "metrics") {
    const r = await get("result", id);
    const metrics = Object.fromEntries(
      Object.entries(body.metrics).filter(
        ([k, v]) =>
          /^(views|likes|comments|shares|saves|watchTime|visits|inquiries|bookings|revenue)$/.test(
            k,
          ) &&
          typeof v === "number" &&
          v >= 0,
      ),
    );
    await patch(r, { metrics, observed: new Date().toISOString() });
  } else if (action === "draft") {
    await db()
      .rpc("viral_save", { p_tenant: tenant(), p_id: id })
      .throwOnError();
  } else if (action !== "load") throw Error("Unknown action.");
  const [history, versions, last, used, snapshots] = await Promise.all([
    library(),
    list("settings", 30),
    list("search"),
    read("job").gte("created", new Date(Date.now() - 86400000).toISOString()),
    read("snapshot")
      .order("created", { ascending: false })
      .limit(20)
      .throwOnError(),
  ]);
  if (
    id &&
    !history.some((e) => e.id === id) &&
    ["calendar", "poll", "draft", "studio", "generate"].includes(action)
  ) {
    const row = await get("result", id);
    history.unshift({ ...row.payload, id, created: row.created });
  }
  const linked = history.flatMap((r) => (r.postId ? [r.postId] : []));
  if (linked.length) {
    const { data } = await db()
      .from("social_posts")
      .select("id,goal")
      .in("id", linked)
      .eq("status", "draft")
      .eq("media_type", "video");
    const scenes = new Set(
      data?.filter((p) => p.goal?.startsWith(scenePrefix)).map((p) => p.id),
    );
    for (const entry of history) entry.sceneReady = scenes.has(entry.postId);
  }
  const current = versions[0].settings;
  const priority = report?.ids ?? (id ? [id] : []);
  history.sort(
    (a, b) => Number(priority.includes(b.id)) - Number(priority.includes(a.id)),
  );
  const insights = [
    ...competitors(
      history.map((x) => x.item),
      current,
    ),
    ...learning(history).map(
      (x) => x.topic + " · " + x.bookingsPer1000 + " bookings per 1,000 views",
    ),
  ];
  return {
    history,
    calendar: activeGame(current)?.title,
    versions,
    settings: current,
    insights,
    status: report?.status ?? last[0]?.status ?? [],
    usage: used.data?.length ?? 0,
    snapshots: snapshots.data.map((r) => ({
      id: r.id,
      created: r.created,
      title: r.payload.previous.item.title,
      metrics: r.payload.previous.metrics,
      brief: r.payload.previous.draft?.title,
    })),
    matched: report?.ids,
  };
}
