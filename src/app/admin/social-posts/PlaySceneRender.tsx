"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { birthdayGroup, sceneCorrection, correctionLimit } from "@/lib/social-posts/scene-correction";
import { facilityPhoto } from "@/lib/social-posts/play-scene";
import type { SocialPost } from "@/lib/social-posts/social-post-data";

type Job = { kind: "image" | "video"; id: string };
type Props = {
  post: SocialPost; token: string; motion: string; pendingVideo: string | null;
  canEditFrame: boolean; lastVideoId: string | null; blocked: string | null; owner: boolean;
};

export default function PlaySceneRender({ post, token, motion, canEditFrame, pendingVideo, lastVideoId, blocked, owner }: Props) {
  const router = useRouter();
  const base = "/api/social-posts/" + post.id;
  const [job, setJob] = useState<Job | null>(() => {
    if (pendingVideo) return { kind: "video", id: pendingVideo };
    if (post.image_prediction_id && ["starting", "processing"].includes(post.image_generation_status ?? "")) {
      return { kind: "image", id: post.image_prediction_id };
    }
    return null;
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const [high, setHigh] = useState(false);
  const savedNotes = sceneCorrection(post.prompt);
  const [notes, setNotes] = useState(savedNotes);
  const [useFrame, setUseFrame] = useState(canEditFrame && savedNotes !== birthdayGroup);
  const party = post.source_image_url?.endsWith(facilityPhoto) && post.campaign_id === "birthday-parties";
  const dirty = notes.trim() !== savedNotes;
  const frame = post.image_generation_status === "succeeded" ? post.generated_image_url : null;
  const approved = frame && frame === post.approved_image_url;
  const stale = Boolean(frame && (post.prompt !== post.image_generation_prompt || post.source_image_url !== post.original_image_url));

  useEffect(() => {
    if (!job || error) return;
    const query = new URLSearchParams({ token, predictionId: job.id });
    const path = job.kind === "video" ? "/media-status?" : "/image-status?";
    let stopped = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const res = await fetch(base + path + query, { cache: "no-store" });
        const data = await res.json();
        if (stopped) return;
        if (["failed", "canceled"].includes(data.status)) {
          setJob(null);
          setError(data.error || "Render failed. Check the scene before retrying.");
          router.refresh();
          return;
        }
        if (!res.ok) throw new Error(data.error || "Unable to check render.");
        if (data.status === "succeeded" && (data.mediaUrl || data.generatedImageUrl)) {
          setBusy(true);
          router.refresh();
          return;
        }
        if (++attempts >= 120) throw new Error("Still waiting. Resume checking without starting another render.");
        timer = setTimeout(check, 5000);
      } catch (err) {
        if (!stopped) setError(err instanceof Error ? err.message : "Status check paused.");
      }
    }
    timer = setTimeout(check, 3000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [job, error, base, token, router]);

  async function saveChanges() {
    if (!dirty || job || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(base, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "edit_scene", notes: notes.trim(), expectedUpdate: post.updated_at }),
      });
      const data = await res.json();
      if (!res.ok || !data.post) throw new Error(data.error || "Could not save changes.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
      locked.current = false;
      setBusy(false);
    }
  }

  async function start(kind: "image" | "approve" | "video") {
    if (dirty) return;
    if (locked.current || job) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const approve = kind === "approve";
    const payload = approve ? { action: "accept_image", expectedImageUrl: frame } :
      kind === "image" ? { mode: "edit",
        editFrame: savedNotes && useFrame && frame ? frame : undefined, finalImagePrompt: post.prompt, sourceImageUrl: post.source_image_url } :
      { finalPrompt: motion, sourceImageUrl: frame, qualityMode: high ? "high" : "draft" };
    try {
      const res = await fetch(base + (approve ? "" : kind === "image" ? "/generate-image" : "/generate-media"), {
        method: approve ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...payload, idempotencyKey: post.id + "-" + kind + "-" + (kind === "video" && lastVideoId ? lastVideoId : post.updated_at) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.compliance?.summary || data.error || "Unable to start.");
      if (kind === "approve") { router.refresh(); return; }
      if (!data.predictionId) throw new Error("No render ID. Reload before retrying.");
      setJob({ kind, id: data.predictionId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Check the draft before retrying.");
    }
    locked.current = false;
    setBusy(false);
  }

  const button = "min-h-11 rounded-full bg-violet-700 px-4 py-2 font-bold text-white disabled:opacity-50";
  const source = post.source_image_url;
  const pending = !job && !post.media_url && !dirty && stale;
  return <section className="grid min-w-0 grid-cols-1 gap-2 rounded-2xl border border-slate-700 bg-white p-3 text-sm text-slate-900 [overflow-wrap:anywhere]">
    {!post.media_url && <>
      <div className={frame ? "grid grid-cols-2 gap-2" : "grid grid-cols-1"}>
        {[source, frame].map((url, i) => url && <a key={i} href={url} target="_blank" rel="noopener noreferrer"
          className="relative min-w-0 overflow-hidden rounded-xl bg-slate-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={i ? "Generated scene" : "Original photo"} className="sp-frame w-full object-contain" />
          <span className="block py-1 text-center text-xs font-bold text-sky-200">{i ? stale ? "Previous image" : "AI image" : "Original"} ↗</span>
        </a>)}
      </div>
      {!job && <>
        <div className="flex items-center justify-between gap-1">
          <label htmlFor="scene-notes" className="font-bold">What should change?</label>
          {party && notes !== birthdayGroup && <button type="button" disabled={busy} className="min-h-11 px-1 text-xs font-bold text-sky-300 underline"
            onClick={() => { setNotes(birthdayGroup); setError(""); }}>Try 7 kids</button>}
        </div>
        <textarea id="scene-notes" className="w-full rounded-lg border px-3 py-2 text-base leading-5" rows={3} maxLength={correctionLimit}
          value={notes} disabled={busy} onChange={e => { setNotes(e.target.value); setError(""); }}
          placeholder="Describe the group, their actions or what to fix." />
        {dirty ? <>
          <div className="flex gap-3">
            <button type="button" disabled={busy} className={button + " flex-1"} onClick={saveChanges}>{busy ? "Saving…" : "Save instructions · free"}</button>
            <button type="button" disabled={busy} className="min-h-11 px-2 underline" onClick={() => { setNotes(savedNotes); setError(""); }}>Cancel</button>
          </div>
          <p className="text-xs">Saving keeps the current image. Rendering a new one costs credits.</p>
        </> : <>
          {pending && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 font-bold text-emerald-900">
            Instructions saved. Render below to update the image.
          </p>}
          {savedNotes && frame && canEditFrame && <label className="flex items-center gap-2 text-xs font-bold">Start from
            <select value={useFrame ? "frame" : "original"} disabled={busy} onChange={e => setUseFrame(e.target.value === "frame")} className="min-h-11 min-w-0 flex-1 rounded-lg border p-2">
              <option value="frame">Current AI image</option>
              <option value="original">Original photo</option>
            </select>
          </label>}
        </>}
      </>}
    </>}
    {blocked && <p role="alert">{blocked}</p>}
    {error && <p role="alert">{error}</p>}
    {job ? <div role="status">{error ? <button className={button} onClick={() => setError("")}>Resume status check</button> :
      "Rendering " + (job.kind === "image" ? "image" : "video") + "… Reopen this draft anytime to check progress."}</div> :
      post.media_url ? <p>Review the clip below for accurate equipment, natural movement and safe play.</p> :
      !dirty && <>
        {frame && !stale && !approved && <>
          <p className="text-xs">Check the equipment, people and play activity before approving.</p>
          <button disabled={busy || !owner} className={button} onClick={() => start("approve")}>{owner ? "Approve for animation" : "Owner review needed"}</button>
        </>}
        {approved && !stale && <>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={high} onChange={e => setHigh(e.target.checked)} /> High quality (may cost more)</label>
          <button disabled={busy || !!blocked} className={button} onClick={() => start("video")}>Render 5-second {high ? "high quality" : "draft"} video · paid</button>
        </>}
        <button disabled={busy || !!blocked} className={frame && !stale ? "min-h-11 rounded-full border border-slate-500 font-bold" : button} onClick={() => start("image")}>
          {busy ? "Working…" : pending ? "Render revised image · paid" : frame ? "Regenerate image · paid" : "Create image · paid"}
        </button>
      </>}
    <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Saved animation plan</summary><p>{motion}</p></details>
  </section>;
}
