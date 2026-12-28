// Owner-only, read-only Facebook Page history scan. Server-only.
// Reads the Page already bound to the publication target with GET requests and
// returns style statistics and coverage. Captions, the Page credential and
// provider error text never reach the response or a log.
import { historyScanner } from "./social-history.mjs";

export const PAGE_STYLE_REPORT_FORMAT = "jaxai-page-style" as const;
export const PAGE_STYLE_REPORT_VERSION = 1 as const;
const MINIMUM_CAPTIONS = 5;

type Failure = { ok: false };
export type PageHistoryDependencies = Readonly<{
  ownerVerified: () => Promise<boolean>;
  connectedSession: (target: string) => Promise<{ ok: true; session: { session_id: string } } | Failure>;
  boundPage: (target: string) => Promise<{ ok: true; pageId: string; bindingId: string; assetKind: string } | Failure>;
  pageCredential: (input: { publicationTargetId: string; pageId: string }) =>
    Promise<{ ok: true; accessToken: string; credentialRefId: string; pageId: string } | Failure>;
  fetch: typeof fetch;
  graphVersion: string;
  clock?: () => number;
}>;
export type PageHistoryRequest = Readonly<{
  origin: string | null;
  expectedOrigin: string;
  contentType: string | null;
  body: unknown;
  signal: AbortSignal;
}>;
export type PageStyle = Readonly<{
  count: number; length: number; emoji: number; question: number; direct: number; we: number;
  emphatic: number; tag: number; offer: number;
  cta: "message" | "call" | "book" | "comment" | "visit" | "none"; ctaPercent: number;
}>;
// Numbers, dates and fixed labels only. No caption words, ideas or covered terms.
export type PageStyleReport = Readonly<{
  format: typeof PAGE_STYLE_REPORT_FORMAT;
  version: typeof PAGE_STYLE_REPORT_VERSION;
  page: { id: string; profile: string };
  scannedAt: string;
  // The provider listed no further pages. Older or restricted posts may still be missing.
  complete: boolean;
  count: number; skipped: number; duplicates: number;
  oldest: string | null; newest: string | null;
  recent: PageStyle | null; earlier: PageStyle | null;
}>;
export type PageHistoryReply = Readonly<{ status: number; body: Record<string, unknown> }>;

const refused: PageHistoryReply = { status: 403, body: { error: "Verify owner access and the current Facebook Page connection." } };
const failures: Record<string, string> = {
  access_expired: "Facebook no longer accepts this Page connection. Reconnect the Page, then scan again. No post was created.",
  permission_missing: "This connection may not read the Page's posts. Reconnect with Page read permission, then scan again. No post was created.",
  interrupted: "Scan interrupted. Verify Page read access and start again. No post was created.",
};

// Provider error codes only. The message can quote request details, so it is never read.
function failureKind(status: number, body: unknown): string {
  const error = (body as { error?: { code?: unknown; type?: unknown } } | null)?.error;
  const code = typeof error?.code === "number" ? error.code : 0;
  if (code === 190 || error?.type === "OAuthException" && status === 401) return "access_expired";
  if (code === 10 || code === 200 || code >= 200 && code <= 299 || status === 403) return "permission_missing";
  return "interrupted";
}

const actions = ["message", "call", "book", "comment", "visit", "none"] as const;
const whole = (n: unknown, max: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;
// Copy named numeric fields only, and drop the block if anything is out of range.
function pageStyle(value: unknown): PageStyle | null {
  const s = value as Record<string, unknown> | null | undefined;
  if (!s || !whole(s.count, 50000) || s.count < 1 || !whole(s.length, 1000) || !whole(s.ctaPercent, 100) ||
      !actions.includes(s.cta as PageStyle["cta"])) return null;
  const percent = ["emoji", "question", "direct", "we", "emphatic", "tag", "offer"] as const;
  if (!percent.every(k => whole(s[k], 100))) return null;
  return { count: s.count, length: s.length, emoji: s.emoji as number, question: s.question as number, direct: s.direct as number,
    we: s.we as number, emphatic: s.emphatic as number, tag: s.tag as number, offer: s.offer as number,
    cta: s.cta as PageStyle["cta"], ctaPercent: s.ctaPercent };
}

export function createPageHistoryHandler(deps: PageHistoryDependencies) {
  const clock = deps.clock ?? Date.now;
  const scanner = historyScanner(clock);
  if (!/^v[1-9][0-9]*\.0$/.test(deps.graphVersion)) throw Error("Check the Graph version.");

  return async function handle(request: PageHistoryRequest): Promise<PageHistoryReply> {
    if (!request.origin || request.origin !== request.expectedOrigin ||
        !request.contentType?.toLowerCase().startsWith("application/json") ||
        !(await deps.ownerVerified())) return refused;
    const input = request.body as { target?: unknown; id?: unknown; facts?: unknown } | null;
    if (!input || typeof input !== "object") return refused;
    const { target, id, facts } = input;
    if (typeof target !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(target) ||
        (id !== undefined && (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id))) ||
        typeof facts !== "string" || facts.length > 500) return refused;

    let kind = "interrupted";
    try {
      const session = await deps.connectedSession(target);
      const page = await deps.boundPage(target);
      if (!session.ok || !session.session.session_id || !page.ok || page.assetKind !== "facebook_page" ||
          !/^[1-9][0-9]{0,29}$/.test(page.pageId)) return refused;
      const { pageId, bindingId } = page;
      const sessionId = session.session.session_id;
      const load = () => deps.pageCredential({ publicationTargetId: target, pageId });
      const grant = await load();
      if (!grant.ok || grant.pageId !== pageId || !grant.accessToken) return refused;
      const { credentialRefId } = grant;
      const scope = JSON.stringify([target, pageId, sessionId, bindingId, credentialRefId, facts]);
      // Rechecked before and after every provider read, and once more before replying.
      const valid = async () => {
        if (request.signal.aborted || !(await deps.ownerVerified())) return false;
        const [nowSession, nowPage, nowGrant] = await Promise.all([deps.connectedSession(target), deps.boundPage(target), load()]);
        return nowSession.ok && nowSession.session.session_id === sessionId &&
          nowPage.ok && nowPage.pageId === pageId && nowPage.bindingId === bindingId &&
          nowGrant.ok && nowGrant.pageId === pageId && nowGrant.credentialRefId === credentialRefId;
      };
      const result = await scanner.scan({
        scope, pageId, id, facts, valid,
        read: async (path: string, query: Record<string, string>) => {
          // The scanner only asks for this Page's published posts. Refuse anything else.
          if (path !== "/" + pageId + "/published_posts") throw Error("Unexpected read");
          const url = new URL("https://graph.facebook.com/" + deps.graphVersion + path);
          url.search = new URLSearchParams(query).toString();
          const response = await deps.fetch(url, {
            method: "GET", headers: { Authorization: "Bearer " + grant.accessToken },
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]),
            cache: "no-store", redirect: "error", credentials: "omit",
          });
          const body: unknown = await response.json();
          if (response.status !== 200 || (body as { error?: unknown } | null)?.error) kind = failureKind(response.status, body);
          return { status: response.status, body };
        },
      });
      if (!(await valid())) {
        try { scanner.forget(result.id, scope); } catch {}
        return refused;
      }
      if (result.done) scanner.forget(result.id, scope);

      const reasons: string[] = [];
      if (!result.done) reasons.push("More posts remain to be read.");
      if (result.skipped) reasons.push(result.skipped + " posts had no usable text or were not authored by this Page.");
      if (result.done) reasons.push("Facebook may withhold older or restricted posts.");
      if (result.done && result.count < MINIMUM_CAPTIONS) reasons.push("Fewer than " + MINIMUM_CAPTIONS + " usable captions.");
      const review = result.review;
      const recent = pageStyle(review?.recentStyle), earlier = pageStyle(review?.earlierStyle);
      // Only a finished scan has statistics. The Page address is built from its id: no name is stored here.
      const report: PageStyleReport | null = result.done && review ? {
        format: PAGE_STYLE_REPORT_FORMAT, version: PAGE_STYLE_REPORT_VERSION,
        page: { id: pageId, profile: "https://www.facebook.com/" + pageId },
        scannedAt: new Date(clock()).toISOString(),
        complete: true,
        count: (recent?.count ?? 0) + (earlier?.count ?? 0), skipped: result.skipped, duplicates: result.duplicates,
        oldest: result.oldest, newest: result.newest, recent, earlier,
      } : null;
      // Explicit fields only. Nothing from the provider response is passed through.
      return { status: 200, body: {
        id: result.id, done: result.done, posts: result.posts, count: result.count, skipped: result.skipped,
        duplicates: result.duplicates, oldest: result.oldest, newest: result.newest, coverage: result.coverage,
        endReached: result.done, reasons,
        review: review ? { recent: review.recent, earlier: review.earlier, recentCount: review.recentCount,
          earlierCount: review.earlierCount, idea: review.idea, avoid: review.avoid } : null,
        report,
      } };
    } catch {
      return { status: 409, body: { error: failures[kind], reason: kind } };
    }
  };
}
