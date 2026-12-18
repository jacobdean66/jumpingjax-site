export type Item = {
  id: string;
  slug: string;
  title: string;
  category_id: string;
  is_active: boolean;
  public_visible: boolean;
  starting_price: number | null;
  updated_at: string | null;
  source: string | null;
};
export type Evidence = {
  missing?: string[];
  repairs?: {
    worker: {
      configured: boolean;
      connected: boolean;
      lastSeenAt: string | null;
    };
    recent: { status: string; page: string; checks?: unknown }[];
  };
  handbook?: { topic: string; body: string }[];
  weekend?: {
    status: "unavailable" | "observed";
    saturday: string;
    sunday: string;
    items?: {
      title: string;
      blockedSaturday: boolean;
      blockedSunday: boolean;
    }[];
  };
  calls?: { live: number; open: number; limited: boolean };
  inventory?: { total: number; approved: number; matches: Item[] };
  publicRentals?: { title: string; slug: string; price: number | null }[];
  source?: { path: string; excerpt: string };
  github?: string;
  vercel?: string;
  supabase?: Record<string, number | null>;
  page?: string;
};
export type Reply = {
  work?: import("./work").Work;
  warning?: string;
  visual?: boolean;
  answer: string;
  model?: string;
  evidence: Evidence;
};
export const listed = (item: Item) =>
  item.is_active && item.public_visible && item.source !== "admin-deleted";
export function matchItems(items: Item[], question: string) {
  const words = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const tokens = new Set(words(question));
  return items
    .map((item) => {
      const name = words(item.title + " " + item.slug);
      const score = question.split(/[/?#\s]/).includes(item.slug)
        ? 1000
        : new Set(
            name.filter(
              (w) =>
                tokens.has(w) &&
                !["the", "a", "and", "for", "in", "to", "of"].includes(w),
            ),
          ).size;
      return { score, item };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((r) => r.item);
}

export function relevantHandbook(
  question: string,
  entries: { topic: string; body: string; category: string }[],
) {
  const words = [
    ...new Set(question.toLowerCase().match(/[a-z]{3,}/g) ?? []),
  ].filter(
    (w) =>
      ![
        "the",
        "and",
        "for",
        "how",
        "what",
        "can",
        "you",
        "our",
        "with",
        "that",
        "does",
        "are",
      ].includes(w),
  );
  return entries
    .filter((row) => row.category === "Handbook")
    .map((row) => ({
      row,
      score: words.reduce(
        (n, w) =>
          n +
          (row.topic.toLowerCase().includes(w)
            ? 3
            : row.body.toLowerCase().includes(w)
              ? 1
              : 0),
        0,
      ),
    }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ row }) => ({ topic: row.topic, body: row.body.slice(0, 600) }));
}

export function siteDeployment(statuses: { context: string; state: string }[]) {
  return statuses.find(({ context }) =>
    /^Vercel [–-] jumpingjax-site$/i.test(context),
  );
}
