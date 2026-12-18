import { createServiceRoleClient } from "../supabase/admin";
import { resolveActiveBoundMetaPageForPublicationTarget } from "../social-posts/oauth/social-meta-asset-binding-service";
import {
  loadConnectedMetaOAuthSession,
  loadMetaPageAccessTokenForPublicationTarget,
  loadMetaAccessTokenForPublicationTarget,
} from "../social-posts/oauth/social-oauth-token-loader";
import { list, read, rows, tenant } from "./store";
import { directory } from "./market";
import { identify } from "./sources";
import extras from "./extra-profiles.json";
import { recent, uploads, week, type Activity, type Snapshot } from "./week";

const fingerprint = "competitor-week-v1";
async function graph(path: string, token: string, signal: AbortSignal) {
  const r = await fetch("https://graph.facebook.com/v25.0/" + path, {
    headers: { Authorization: "Bearer " + token },
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]),
  });
  if (!r.ok)
    throw Error([400, 401, 403].includes(r.status) ? "access" : "offline");
  return r.json();
}
async function meta(signal: AbortSignal) {
  const config = JSON.parse(process.env.VIRAL_CONNECTIONS || "{}");
  let fb: string = config.facebookToken || "",
    ig: string = config.instagramToken || "",
    id: string = config.instagramId || "";
  const { data } = await createServiceRoleClient()
    .from("social_meta_publication_target_bindings")
    .select("publication_target_id,oauth_session_id")
    .eq("asset_kind", "facebook_page")
    .eq("binding_state", "active")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data?.publication_target_id) {
    const publicationTargetId = data.publication_target_id;
    const session = await loadConnectedMetaOAuthSession(publicationTargetId);
    if (session.ok && session.session.session_id === data.oauth_session_id) {
      const page =
        await resolveActiveBoundMetaPageForPublicationTarget(
          publicationTargetId,
        );
      if (page.ok && /^\d+$/.test(page.pageId)) {
        const pageToken = await loadMetaPageAccessTokenForPublicationTarget({
          publicationTargetId,
          pageId: page.pageId,
        });
        if (pageToken.ok) fb = pageToken.accessToken;
        if (!id || !ig) {
          const user = await loadMetaAccessTokenForPublicationTarget({
            publicationTargetId,
          });
          const token =
            user.ok && user.sessionId === data.oauth_session_id
              ? user.accessToken
              : fb;
          if (token) {
            const linked = await graph(
              page.pageId + "?fields=instagram_business_account",
              token,
              signal,
            ).catch(() => null);
            if (linked?.instagram_business_account?.id) {
              id = linked.instagram_business_account.id;
              ig = token;
            }
          }
        }
      }
    }
  }
  return { fb, ig, id };
}
async function collect(
  accounts: string[],
  previous?: Snapshot,
): Promise<Snapshot> {
  const now = Date.now(),
    signal = AbortSignal.timeout(22000);
  const coverage: Record<string, string> = {},
    posts: Activity[] = [];
  const { fb, ig, id } = await meta(signal).catch(() => ({
    fb: "",
    ig: "",
    id: "",
  }));
  const pending = accounts.slice();
  async function work() {
    while (pending.length) {
      const account = pending.shift()!;
      const profile = identify(account);
      if (!profile) continue;
      const user = profile.id;
      try {
        if (profile.platform === "youtube" && /^UC[\w-]{22}$/.test(user)) {
          const response = await fetch(
            "https://www.youtube.com/feeds/videos.xml?channel_id=" + user,
            {
              redirect: "error",
              cache: "no-store",
              signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
            },
          );
          if (!response.ok) throw Error();
          posts.push(...uploads(await response.text(), account, user));
        } else if (
          profile.platform === "facebook" &&
          fb &&
          /^[\w.-]+$/.test(user) &&
          ![".", "..", "me"].includes(user.toLowerCase())
        ) {
          const result = await graph(
            user +
              "/posts?fields=message,created_time,permalink_url&limit=100&since=" +
              Math.floor((now - week) / 1000),
            fb,
            signal,
          );
          if (!Array.isArray(result.data)) throw Error();
          for (const v of result.data)
            if (v.permalink_url)
              posts.push({
                account,
                published: v.created_time,
                title: v.message?.slice(0, 320) || "Facebook post",
                url: new URL(v.permalink_url, "https://www.facebook.com").href,
              });
        } else if (
          profile.platform === "instagram" &&
          ig &&
          id &&
          /^[\w.]{1,30}$/.test(user)
        ) {
          const fields =
            "business_discovery.username(" +
            user +
            "){media.limit(50){caption,permalink,timestamp,media_type,like_count,comments_count}}";
          const result = await graph(
            id + "?fields=" + encodeURIComponent(fields),
            ig,
            signal,
          );
          const media = result.business_discovery?.media?.data;
          if (!Array.isArray(media)) throw Error("access");
          for (const v of media)
            if (v.permalink)
              posts.push({
                account,
                published: v.timestamp,
                title: v.caption?.slice(0, 320) || "Instagram post",
                url: v.permalink,
                likes: v.like_count,
                comments: v.comments_count,
              });
        } else {
          coverage[account] = "Profile only";
          continue;
        }
        coverage[account] = "Checked";
      } catch (e) {
        coverage[account] =
          e instanceof Error && e.message === "access"
            ? "Meta access limited"
            : "Unavailable";
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, work));
  const retained = (previous?.posts || []).filter(
    (p) => accounts.includes(p.account) && coverage[p.account] !== "Checked",
  );
  return {
    checked: new Date(now).toISOString(),
    posts: recent([...posts, ...retained], Date.now()),
    coverage,
  };
}

export async function weeklyActivity(refresh = false) {
  const [latest] = await list("settings");
  const profiles = directory(latest?.directory)
    .filter((b) => !b.hidden)
    .map((b) => {
      const other = (extras as Record<string, string[]>)[b.id] || [];
      const primary = b.social;
      const urls = [...new Set([primary, ...other].filter(Boolean))];
      return { name: b.name, urls };
    })
    .filter((b) => b.urls.length);
  const accounts = [
    ...new Set([
      ...profiles.flatMap((b) => b.urls),
      ...((latest?.settings?.competitors || []) as string[]),
    ]),
  ];
  const { data } = await read("schedule")
    .eq("fingerprint", fingerprint)
    .maybeSingle();
  let snapshot: Snapshot = data?.payload;
  if (
    !snapshot ||
    Date.now() - Date.parse(snapshot.checked) > (refresh ? 60000 : 3600000) ||
    accounts.some((a) => !snapshot.coverage[a])
  ) {
    snapshot = await collect(
      accounts.filter(
        (a) =>
          a !== "https://youtube.com/@kangarookidsrentalssc" ||
          !accounts.includes(
            "https://youtube.com/channel/UCZttfDKBLyB4ZN1ZowlNO-A",
          ),
      ),
      snapshot,
    );
    for (const a of accounts) snapshot.coverage[a] ??= "Profile only";
    await rows()
      .upsert(
        {
          tenant: tenant(),
          kind: "schedule",
          fingerprint,
          payload: snapshot,
          state: "done",
          created: snapshot.checked,
        },
        { onConflict: "tenant,kind,fingerprint" },
      )
      .throwOnError();
  }
  const saved = await read("result")
    .not("payload->item->>competitor", "is", null)
    .gte(
      "payload->item->>published",
      new Date(Date.now() - week).toISOString().slice(0, 10),
    )
    .order("created", { ascending: false })
    .limit(500);
  const items: Activity[] = (saved.data || [])
    .map((r) => r.payload.item)
    .filter((v) => v?.published && v.url)
    .map((v) => ({
      account: v.competitor,
      title: v.title,
      url: v.url,
      published: v.published,
      views: v.metrics?.views,
      likes: v.metrics?.likes,
      comments: v.metrics?.comments,
    }));
  return {
    ...snapshot,
    profiles,
    posts: recent(
      [...snapshot.posts, ...items].filter((p) => accounts.includes(p.account)),
      Date.now(),
    ),
  };
}
