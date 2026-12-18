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
  calls?: { live: number; open: number; limited: boolean };
  inventory?: { total: number; approved: number; matches: Item[] };
  publicRentals?: { title: string; slug: string; price: number | null }[];
  source?: { path: string; excerpt: string };
  github?: string;
  vercel?: string;
  supabase?: Record<string, number | null>;
  page?: string;
};
export type Reply = { answer: string; model?: string; evidence: Evidence };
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
