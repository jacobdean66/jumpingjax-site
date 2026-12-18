import { evidence } from "./evidence";
import { postLink } from "./profiles";
import { directory as market, updateDirectory } from "./market";
import { activeGame, matchLocalGame } from "./occasion";
import { scenePrefix } from "../social-posts/play-scene";
import { createHash } from "node:crypto";
import { createServiceRoleClient } from "../supabase/admin";
import { discover, competitors, identify } from "./sources";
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
export async function search(s: Data, q: Data) {
  const query = Object.fromEntries(
    Object.entries(q)
      .map(([k, v]) => [k, trim(v).slice(0, 150)])
      .sort(),
  );
  const fingerprint = hash([s, query, Math.floor(Date.now() / 900000)]);
  const prev = await read("search")
    .eq("fingerprint", fingerprint)
    .maybeSingle();
  if (prev.data?.state === "done")
    return { ...prev.data.payload, searchId: prev.data.id };
  const run = await add("search", { query }, fingerprint, "running");
  if (
    prev.data?.state === "running" &&
    Date.now() - Date.parse(run.created) < 60000
  )
    throw Error("Search running. Retry shortly.");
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
    await rows()
      .update({ payload, state: "done" })
      .eq("tenant", tenant())
      .eq("id", run.id)
      .throwOnError();
    return { ...payload, searchId: run.id };
  } catch (e) {
    await rows()
      .update({ state: "failed" })
      .eq("tenant", tenant())
      .eq("id", run.id);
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
  let savedReview: string | undefined;
  const latest = (await list("settings"))[0];
  const s = latest?.settings;
  if (!s) throw Error("Install the business profile first.");
  if (action === "saveCompetitorPost") {
    const competitor = trim(body.competitor);
    const link = postLink(competitor, trim(body.url));
    const description = trim(body.description);
    if (!identify(competitor) || !link || !description)
      throw Error(
        "Entry needs a post link from the selected platform and a caption or notes.",
      );
    if (body.published && !(Date.parse(body.published) <= Date.now()))
      throw Error("Entry needs a valid publication time in the past.");
    const details = evidence.parse(body);
    const item = {
      ...link,
      competitor,
      description,
      title: description.slice(0, 90),
      format: "Saved link",
      published: body.published ? new Date(body.published).toISOString() : null,
      ...details,
    };
    const saved = await add(
      "result",
      { item, score: score(item, s, await library()) },
      hash(["saved-post", competitor, item]),
    );
    savedReview = saved.id;
  } else if (action === "business" || action === "accounts") {
    if (body.version !== latest.id)
      throw Error("Entry changed. Refresh and retry.");
    const directory =
      action === "business"
        ? updateDirectory(latest.directory, body.business)
        : latest.directory;
    let accounts: string[] = s.competitors || [];
    if (action === "accounts") {
      if (
        !Array.isArray(body.accounts) ||
        body.accounts.length > 32 ||
        body.accounts.some(
          (v: unknown) =>
            typeof v !== "string" || v.length > 150 || !identify(v),
        )
      )
        throw Error(
          "Entry needs up to 32 direct profile links or YouTube handles.",
        );
      accounts = [...new Set<string>(body.accounts)];
    } else {
      const previous = market(latest.directory).find(
        (b) => b.id === body.business.id,
      )?.social;
      if (previous && accounts.includes(previous)) {
        const current = directory.at(-1);
        accounts = [
          ...new Set(
            accounts
              .map((c) =>
                c === previous ? (current.hidden ? "" : current.social) : c,
              )
              .filter(Boolean),
          ),
        ];
      }
    }
    await add("settings", {
      directory,
      settings: { ...s, competitors: accounts },
    });
  } else if (action === "calendar") {
    const match = await calendarMatch(s);
    if (!match)
      throw Error(
        "Entry unavailable. No verified game and rental match for this date.",
      );
    id = match.id;
  } else if (action === "settings")
    await add("settings", {
      settings: profile({ ...body.settings, competitors: s.competitors }),
      directory: latest.directory,
    });
  else if (action === "restore")
    await add("settings", {
      settings: (await get("settings", id)).payload.settings,
      restored: id,
      directory: latest.directory,
    });
  else if (action === "search") report = await search(s, body.query || {});
  else if (action === "revisit") {
    // Only read an existing search in this owner realm. Never rerun discovery.
    const previous = await get("search", id);
    if (previous.state !== "done" || !Array.isArray(previous.payload.ids))
      throw Error("Entry unavailable.");
    report = { ...previous.payload, searchId: previous.id };
  } else if (action === "video") {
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
  if (report?.ids?.length) {
    // A group can predate the normal 100-item feed.
    const missing = report.ids.filter(
      (key: string) => !history.some((item) => item.id === key),
    );
    if (missing.length) {
      const older = await read("result").in("id", missing).throwOnError();
      history.push(
        ...older.data.map((row) => ({
          ...row.payload,
          id: row.id,
          created: row.created,
        })),
      );
    }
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
  const order = new Map<string, number>();
  priority.forEach((key: string, index: number) => order.set(key, index));
  history.sort(
    (a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size),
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
    savedReview,
    calendar: activeGame(current)?.title,
    directory: versions[0].directory,
    versions: versions.map(({ id, created, settings }) => ({
      id,
      created,
      settings,
    })),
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
    searchId: report?.searchId,
  };
}

// Competitor posts have their own pagination so general research cannot push them out.
export async function competitorFeed(account: string, offset: number) {
  let query = read("result").not("payload->item->>competitor", "is", null);
  if (account) query = query.eq("payload->item->>competitor", account);
  const start = Number.isSafeInteger(offset) && offset > 0 ? offset : 0;
  const { data } = await query
    .order("created", { ascending: false })
    .order("id")
    .range(start, start + 24)
    .throwOnError();
  const recent = start ? [] : await list("search", 40);
  const scans: Record<string, { message: string; created: string }> = {};
  for (const report of recent)
    for (const status of report.status || []) {
      const [profile, ...rest] = status.split(" · ");
      if (
        !scans[profile] &&
        identify(profile) &&
        (/\.com\//.test(profile) || profile === report.query?.competitor)
      )
        scans[profile] = { message: rest.join(" · "), created: report.created };
    }
  return {
    posts: data
      .slice(0, 24)
      .map((row) => ({ ...row.payload, id: row.id, created: row.created })),
    next: data.length > 24 ? start + 24 : null,
    scans,
  };
}
