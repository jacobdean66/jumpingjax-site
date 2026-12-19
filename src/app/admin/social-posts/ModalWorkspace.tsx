import { videoBudget } from "@/lib/social-posts/modal-budget";
import Link from "next/link";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { scenePrefix } from "@/lib/social-posts/play-scene";
import { playSources } from "@/lib/social-posts/play-sources";
import type { SocialPost } from "@/lib/social-posts/social-post-data";
import { studio } from "@/lib/social-posts/party-cast";

export async function ModalStatus() {
  try {
    const db = createServiceRoleClient();
    const [{ data: health }, { data: control }] = await Promise.all([
      db
        .from("modal_video_health")
        .select("checked_at,connected,deployed")
        .single(),
      db
        .from("modal_video_control")
        .select(
          "enabled,engines,expires,heartbeat,allowance_cents,baseline_cents,cap_cents,cycle_start",
        )
        .single(),
    ]);
    if (!control) throw new Error("Missing video controls");
    const fresh = health && Date.now() - Date.parse(health.checked_at) < 660000;
    const holds = control?.cycle_start
      ? await db
          .from("modal_video_jobs")
          .select("reserve")
          .gte("created_at", control.cycle_start)
          .throwOnError()
      : { data: [] };
    const budget = videoBudget(
      control,
      holds.data.map((h) => h.reserve),
    );
    const available =
      fresh &&
      health.connected &&
      health.deployed > 0 &&
      budget.engines.length > 0;
    return (
      <aside
        aria-label="Modal workspace status"
        className="grid gap-1 rounded-xl border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100"
      >
        <div className="flex flex-wrap justify-between gap-2 font-bold">
          <span>
            {!fresh
              ? "Modal status unavailable"
              : health.connected
                ? "Modal connected"
                : "Modal connection unavailable"}
          </span>
          <span style={{ color: available ? "#67e8cb" : "#f5c27b" }}>
            {available ? "Renderer online" : "Rendering locked"}
          </span>
        </div>
        {budget.limit > 0 && (
          <p>
            USD ${(budget.limit / 100).toFixed(2)} cycle limit · $
            {(budget.available / 100).toFixed(2)} available after holds and the
            $3 reserve.
          </p>
        )}
        {available && budget.engines.includes("wan") && (
          <p>
            Wan 2.2 · 6–10 seconds · $2.80 reserved per request. Review the still
            before rendering.
          </p>
        )}
        {!available && (
          <p>
            {fresh && health.connected && health.deployed === 0
              ? "No video functions deployed. "
              : ""}
            {control?.allowance_cents === 0
              ? "No render credits authorized. "
              : ""}
            {control?.enabled && budget.available < 230
              ? "Insufficient remaining allowance. "
              : ""}
            You can prepare a draft without starting a GPU job.
          </p>
        )}
        {fresh && (
          <small>
            Workspace checked{" "}
            {new Date(health.checked_at).toISOString().slice(11, 16)} UTC ·
            updates every five minutes
          </small>
        )}
      </aside>
    );
  } catch {
    return (
      <p role="status">Modal status unavailable. Refresh to check again.</p>
    );
  }
}

export default function ModalWorkspace({ posts }: { posts: SocialPost[] }) {
  const photos = playSources();
  const scenes = posts.filter(
    (p) =>
      p.media_type === "video" &&
      p.status === "draft" &&
      p.goal?.startsWith(scenePrefix) &&
      photos.some((source) => source.url === p.source_image_url) &&
      p.image_generation_provider !== studio,
  );
  return (
    <section className="grid min-w-0 gap-4">
      <ModalStatus />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-black">Video drafts</h2>
        <Link
          href="/admin/social-posts/new?engine=modal"
          className="inline-flex min-h-11 items-center rounded-full border border-slate-500 px-4 font-bold"
        >
          New video draft
        </Link>
      </div>
      <p className="text-sm">
        Choose a scene, prepare a still and review it. Approved stills unlock
        the engine selector. Rendering always needs a separate action.
      </p>
      {!scenes.length && (
        <p>
          No video scenes yet. Start a draft or prepare a catalog photo from a
          saved research brief.
        </p>
      )}
      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        {scenes.map((p) => {
          const photo = photos.find((s) => s.url === p.source_image_url)!;
          const current =
            p.generated_image_url &&
            p.image_generation_status === "succeeded" &&
            p.prompt === p.image_generation_prompt &&
            p.original_image_url === p.source_image_url;
          const stage = p.media_url
            ? "View video"
            : !current
              ? "Prepare still"
              : p.generated_image_url === p.approved_image_url
                ? "Choose engine"
                : "Review still";
          return (
            <Link
              prefetch={false}
              key={p.id}
              href={"/admin/social-posts/" + p.id + "?engine=modal"}
              className="flex min-w-0 items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-3"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.url}
                loading="lazy"
                alt=""
                className="size-16 shrink-0 rounded-lg bg-white object-contain"
              />
              <div className="grid min-w-0 gap-1">
                <strong className="truncate">{p.title || photo.title}</strong>
                <small className="truncate">{photo.title}</small>
                <span className="text-sm font-bold text-teal-300">
                  {stage} →
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
