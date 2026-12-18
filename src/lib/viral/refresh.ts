import { weeklyActivity } from "./weekly-reader";
import { trendList } from "./now";
import type { Snapshot } from "./plays";
import { read, rows, tenant, search, settings } from "./store";

const fingerprint = "current-trend-cards-v1";
export async function savedCharts(): Promise<Snapshot | null> {
  const { data, error } = await read("schedule")
    .eq("fingerprint", fingerprint)
    .maybeSingle();
  if (error) throw error;
  return data?.payload ?? null;
}
async function charts() {
  const result = await trendList();
  if (!result.signals.length) throw Error("No usable chart data");
  await rows()
    .upsert(
      {
        tenant: tenant(),
        kind: "schedule",
        fingerprint,
        payload: result,
        state: "done",
        created: result.checked,
      },
      { onConflict: "tenant,kind,fingerprint" },
    )
    .throwOnError();
  return result;
}
async function connected() {
  const profile = await settings();
  // Empty keyword lets each connector use its own feed. Rotate the first topic
  // used by providers that require a query without changing the saved profile.
  const topics: string[] = profile.topics;
  const first = Math.floor(Date.now() / 21600000) % topics.length;
  const from = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
  return search(
    { ...profile, topics: [...topics.slice(first), ...topics.slice(0, first)] },
    { from },
  );
}
export async function refreshSources() {
  const [cards, feed, activity] = await Promise.allSettled([
    charts(),
    connected(),
    weeklyActivity(true),
  ]);
  return {
    activity: activity.status === "fulfilled",
    charts: cards.status === "fulfilled",
    research: feed.status === "fulfilled",
    unavailable:
      cards.status === "fulfilled" ? cards.value.unavailable.length : null,
  };
}
