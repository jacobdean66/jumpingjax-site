"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { sceneCorrection, correctionLimit } from "@/lib/social-posts/scene-correction";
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
  const [useFrame, setUseFrame] = useState(canEditFrame);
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
  return <section className="my-4 grid grid-cols-1 [overflow-wrap:anywhere] gap-3 rounded-2xl border border-violet-200 bg-white p-4 text-sm text-slate-900">
    <h2 className="text-xl font-black">Photo to video · {post.title}</h2>
    <div className="grid grid-cols-2 gap-2">
      {[post.source_image_url, frame].map((url, i) => url && <figure key={i} className="min-w-0">
        <a href={url} target="_blank" rel="noopener noreferrer" className="block">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={i ? "Generated scene" : "Original photo"} className="max-h-80 w-full rounded-lg object-contain" />
        <span className="flex min-h-11 items-center underline">{i ? "View AI frame" : "View original"}</span>
        </a>
      </figure>)}
    </div>
    {!job && !post.media_url && <div className="grid min-w-0 gap-2 rounded-xl border border-slate-300 p-3">
      <label htmlFor="scene-notes" className="text-base font-bold">What should change?</label>
      <textarea id="scene-notes" className="w-full rounded-lg border p-3 text-base" rows={4} maxLength={correctionLimit}
        value={notes} disabled={busy} onChange={e => setNotes(e.target.value)}
        placeholder="Add two more children. Have one bounce while the others cheer. Fix the extra hand." />
      <p>Describe who should be there, what they do or what looks wrong. These notes guide the image and video. Your public caption stays the same.</p>
      {dirty ? <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={button} onClick={saveChanges}>Save changes · free</button>
        <button type="button" disabled={busy} className="min-h-11 px-2 underline" onClick={() => setNotes(savedNotes)}>Cancel</button>
      </div> : savedNotes && <p role="status">{stale ? "Changes saved. Render a new frame to see them." : "Scene instructions saved."}</p>}
      {!dirty && savedNotes && frame && canEditFrame && <label className="grid gap-1">Start the next image from
        <select value={useFrame ? "frame" : "original"} disabled={busy} onChange={e => setUseFrame(e.target.value === "frame")} className="min-h-11 w-full rounded-lg border p-2">
          <option value="frame">Current AI frame</option>
          <option value="original">Original photo</option>
        </select>
      </label>}
    </div>}
    <details><summary className="min-h-11 py-3">View saved scene plan</summary><p>{motion}</p></details>
    {blocked && <p role="alert">{blocked}</p>}
    {error && <p role="alert">{error}</p>}
    {job ? <div role="status">{error ? <button className={button} onClick={() => setError("")}>Resume status check</button> :
      "Rendering " + (job.kind === "image" ? "first frame" : "video") + "… You can reopen this draft to check progress."}</div> :
      post.media_url ? <p>Review the rendered clip below for accurate equipment, natural movement and safe play before sharing.</p> :
      dirty ? <p>Save or cancel your changes before rendering or approving.</p> :
      <div className="grid gap-3">
        {stale && !savedNotes && <p>The photo or prompt changed. Create a new first frame.</p>}
        {frame && !stale && !approved && <>
          <p>Check the equipment, layout, proportions, faces and play activity. Approve only if they look right.</p>
          <button disabled={busy || !owner} className={button} onClick={() => start("approve")}>{owner ? "Approve this frame for animation" : "Owner review needed"}</button>
        </>}
        {approved && !stale && <>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={high} onChange={e => setHigh(e.target.checked)} /> High quality (may cost more)</label>
          <button disabled={busy || !!blocked} className={button} onClick={() => start("video")}>Render 5-second {high ? "high quality" : "draft"} video · paid</button>
        </>}
        <button disabled={busy || !!blocked} className={button} onClick={() => start("image")}>{savedNotes ? "Render revised image" : frame ? "Regenerate themed first frame" : "Create themed first frame"} · paid</button>
        <p>Each render uses provider credits. Nothing is published automatically.</p>
      </div>}
  </section>;
}
