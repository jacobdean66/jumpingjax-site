import {
  add,
  calendarMatch,
  read,
  rows,
  get,
  patch,
  list,
  library,
  tenant,
  handle,
  settings,
  search,
} from "../../src/lib/viral/store";
import { generate, learning } from "../../src/lib/viral/engine";
import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";

import { renderSpot } from "./spot";
async function work() {
  const { data } = await read("job")
    .or(
      "state.eq.queued,and(state.eq.running,lease.lt." +
        new Date().toISOString() +
        ")",
    )
    .order("created")
    .limit(1)
    .throwOnError();
  const job = data[0];
  if (!job) return false;
  const attempts = job.attempts + 1;
  const jobs = (payload: Record<string, unknown>) =>
    rows().update(payload).eq("tenant", tenant()).eq("id", job.id);
  const { data: claim } = await jobs({
    state: "running",
    lease: new Date(Date.now() + 600000).toISOString(),
    attempts,
  })
    .eq("attempts", job.attempts)
    .select()
    .throwOnError();
  if (!claim.length) return false;
  try {
    if (attempts > 2) throw Error("expired");
    const row = await get("result", job.payload.target);
    if (!row.payload.postId && row.payload.reviewJob !== job.id) {
      const draft = await generate(
        row.payload.item,
        job.payload.settings,
        await library(),
      );
      const preview = await renderSpot(draft, row.id, job.id);
      const fresh = await get("result", row.id);
      if (!fresh.payload.postId)
        await patch(fresh, { draft, preview, reviewJob: job.id });
      console.log(job.id, draft.status, draft.compute);
    }
    await jobs({ state: "done" }).throwOnError();
  } catch (e) {
    console.error("generation failed", job.id, (e as Error).message);
    await jobs({ state: "failed" }).throwOnError();
  }
  return true;
}
if (process.argv[2] === "example") {
  const id = (await library()).find(
    (x) => x.item.title === "Christmas Craft Fair",
  ).id;
  console.log(await handle({ action: "generate", id }));
  while (await work()) {}
  console.log(JSON.stringify((await get("result", id)).payload.draft));
  process.exit();
}
// Fixed tasks only. No inputs, webhooks to arbitrary URLs, provider calls for renders or publishing.
async function cycle() {
  const date = new Date(),
    day = date.toISOString().slice(0, 10);
  const s = await settings();
  const topic =
    s.topics[Math.floor(date.getTime() / 86400000) % s.topics.length];
  const reports = [];
  for (const query of [
    { platform: "events" },
    { platform: "trends" },
    { keyword: topic, platform: "dailymotion" },
    ...s.competitors.slice(0, 5).map((competitor: string) => ({ competitor })),
  ]) {
    const result = await search({ ...s, competitors: [] }, query);
    reports.push(result);
  }
  const calendar = await calendarMatch(s);
  const history = await library();
  const ids = new Set(reports.flatMap((r) => r.ids));
  const choice =
    history.find((h) => h.id === calendar?.id && !h.draft) ??
    history
      .filter(
        (h) =>
          ids.has(h.id) &&
          !h.draft &&
          !h.item.competitor &&
          s.topics.some((t: string) =>
            t
              .toLowerCase()
              .split(/\s+/)
              .some(
                (w) => w.length > 4 && h.item.title.toLowerCase().includes(w),
              ),
          ),
      )
      .sort((a, b) => b.score.total - a.score.total)[0];
  if (choice)
    await add(
      "job",
      {
        target: choice.id,
        settings: s,
        request: "prepare storyboard for owner video review",
      },
      "daily-" + day,
      "queued",
    );
  const actual = history
    .filter((r) => r.metrics)
    .map(({ id, score, metrics, observed }) => ({
      id,
      predicted: score.total,
      metrics,
      observed,
    }));
  await add("performance", { actual, source: "owner observations" }, day);
  if (date.getUTCDay() === 1)
    await add("weekly", { learning: learning(history), actual }, day);
  return {
    topic,
    selected: choice?.id ?? null,
    reports,
    observations: actual.length,
  };
}
async function requestCycle() {
  const key = new Date().toISOString().slice(0, 10);
  const run = await add("schedule", {}, key, "queued");
  if (run.state === "done") return { state: "cached" };
  if (run.attempts >= 3) throw Error("schedule exhausted");
  const { data } = await rows()
    .update({
      state: "running",
      attempts: run.attempts + 1,
      lease: new Date(Date.now() + 180000).toISOString(),
    })
    .eq("tenant", tenant())
    .eq("id", run.id)
    .eq("attempts", run.attempts)
    .or("state.eq.queued,state.eq.failed,lease.lt." + new Date().toISOString())
    .select()
    .throwOnError();
  if (!data.length) return { state: "running" };
  try {
    const payload = await cycle();
    await rows()
      .update({ state: "done", payload })
      .eq("tenant", tenant())
      .eq("id", run.id)
      .throwOnError();
    return {
      state: "done",
      selected: payload.selected,
      observations: payload.observations,
    };
  } catch (e) {
    await rows()
      .update({ state: "failed" })
      .eq("tenant", tenant())
      .eq("id", run.id);
    throw e;
  }
}
if (process.env.VIRAL_BIND)
  createServer(async (req, res) => {
    if (
      req.socket.remoteAddress !== process.env.VIRAL_N8N ||
      req.url != "/daily" ||
      req.method !== "POST"
    ) {
      res.writeHead(403).end();
      return;
    }
    try {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(await requestCycle()));
    } catch (e) {
      console.error((e as Error).message);
      res.writeHead(503).end();
    }
  }).listen(17861, process.env.VIRAL_BIND);
for (;;) {
  try {
    if (await work()) continue;
  } catch (e) {
    console.error("poll error", (e as Error).message);
  }
  await sleep(12000);
}
