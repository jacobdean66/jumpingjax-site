"use client";

import SceneLayers from "./SceneLayers";
import ModalStudio from "./ModalStudio";
import { gameDayProvider, gameDayGroup, isGameDay, directorIdeas, readStyle, styleNotes, cartoonTag, locationTag } from "@/lib/social-posts/scene-ideas";
import { partyCast, castPlan, studio } from "@/lib/social-posts/party-cast";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { birthdayGroup, roomNotes, reviseScenePrompt, sceneCorrection, correctionLimit } from "@/lib/social-posts/scene-correction";
import { isRoomPhoto, roomCastUrl, peopleDirection, scenePrefix } from "@/lib/social-posts/play-scene";
import type { SocialPost } from "@/lib/social-posts/social-post-data";

type Job = { kind: "image" | "video"; recover?: boolean; id: string };
type Props = {
  category:string;product:string;
  preferModal?: boolean;
  videoFailed: boolean; month: number; post: SocialPost; token: string; motion: string; pendingVideo: string | null;
  canEditFrame: boolean; lastVideoId: string | null; blocked: string | null; owner: boolean;
};

function CartoonPreview({ notes, source }: { notes: string; source: string }) {
  const [playing, setPlaying] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setTick(n => (n+1)%160), 1000/16);
    return () => clearInterval(timer);
  }, [playing]);
  const actions = castPlan(notes);
  return <button type="button" className="grid place-items-center gap-1 rounded-xl bg-slate-950 p-1 text-xs font-semibold text-white"
    onClick={() => setPlaying(!playing)}>
    <span className="relative block aspect-[4/3] h-[26svh] max-h-64 max-w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={source} alt="Original Jumping Jax room" className="absolute inset-0 h-full w-full" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(partyCast(notes,tick/16))} alt="Cartoon group" className="absolute inset-0 h-full w-full" />
    </span>
    <span>{playing ? "Pause" : "Play preview"} · {actions.length} {actions.length===1?"kid":"kids"} · {Array.from(new Set(actions)).join(", ")}</span>
  </button>;
}

export default function PlaySceneRender({ category,product,preferModal, videoFailed, month, post, token, motion, canEditFrame, pendingVideo, lastVideoId, blocked, owner }: Props) {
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
  const room = isRoomPhoto(post.source_image_url);
  const [progress, setProgress] = useState("");
  const [checks, setChecks] = useState(0);
  const saved = readStyle(room ? roomNotes(sceneCorrection(post.prompt)) : sceneCorrection(post.prompt));
  const savedNotes = saved.notes;
  const [cartoon, setCartoon] = useState(post.media_url ? true : saved.cartoon);
  const [group, chooseGroup] = useState("Product play");
  const ideas = directorIdeas(category,product,month,10);
  const [layers,openLayers]=useState(false);
  const [visited,visit]=useState(false);
  const [notes, setNotes] = useState(savedNotes);
  const [useFrame, setUseFrame] = useState(canEditFrame && !savedNotes.startsWith(locationTag) && saved.cartoon === readStyle(sceneCorrection(post.image_generation_prompt)).cartoon);
  const party = room && post.campaign_id === "birthday-parties";
  const dirty = notes.trim() !== savedNotes || cartoon !== saved.cartoon;
  const instructions = styleNotes(notes, cartoon);
  const limit = correctionLimit - (cartoon ? cartoonTag.length + 1 : 0);
  const obsolete = room && post.generated_image_url && !roomCastUrl(post.generated_image_url, post.id);
  const frame = !obsolete && post.image_generation_status === "succeeded" ? post.generated_image_url : null;
  const local = room && cartoon;
  const gameDay = room && !cartoon && isGameDay(notes);
  const canRecover = room && !local && !gameDay && !dirty && post.image_generation_status === "failed" &&
    post.image_generation_provider === "replicate" && post.prompt === post.image_generation_prompt && post.image_prediction_id;
  const freeVideo = local && post.image_generation_provider === studio;
  const approved = frame && frame === post.approved_image_url;
  const stale = Boolean(frame && (post.prompt !== post.image_generation_prompt || post.source_image_url !== post.original_image_url));

  useEffect(() => {
    if (!job || error) return;
    const query = new URLSearchParams({ token, predictionId: job.id });
    if (job.recover) query.set("recover","1");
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
        setChecks(attempts + 1);
        if (++attempts >= 120) throw new Error("Still waiting. Resume checking without starting another render.");
        timer = setTimeout(check, 5000);
      } catch (err) {
        if (!stopped) setError(err instanceof Error ? err.message : "Status check paused.");
      }
    }
    timer = setTimeout(check, job.recover || job.id.startsWith(studio) || job.id.startsWith(gameDayProvider) ? 100 : 3000);
    return () => { stopped = true; clearTimeout(timer); };
  }, [job, error, base, token, router]);

  async function copyScene() {
    if (locked.current || !post.prompt || !post.goal || instructions.length > correctionLimit) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const prompt = reviseScenePrompt(room ? peopleDirection(post.goal.slice(scenePrefix.length), "") : post.prompt, instructions);
      const response = await fetch("/api/social-posts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, title: post.title, goal: post.goal, campaign_id: post.campaign_id, prompt,
          caption: post.caption, source_image_url: post.source_image_url, business_focus: post.business_focus,
          media_type: "video", post_placement: "reel", platforms: post.platforms,
          motion_preset: "kids-playing", camera_preset: "static" }),
      });
      const data = await response.json();
      if (!response.ok || !data.post?.id) throw new Error(data.error || "Check drafts before retrying.");
      router.push("/admin/social-posts/" + data.post.id + (preferModal ? "?engine=modal" : token ? "?token=" + encodeURIComponent(token) : ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a draft.");
      locked.current = false;
      setBusy(false);
    }
  }

  async function saveChanges() {
    if (!dirty || job || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(base, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action: "edit_scene", notes: instructions, expectedUpdate: post.updated_at }),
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

  async function start(kind: "image" | "approve" | "video", catalogOnly = false) {
    if (dirty) return;
    if (locked.current || job) return;
    locked.current = true;
    setBusy(true);
    setError("");
    const approve = kind === "approve";
    setProgress(approve ? "Saving approval…" : kind === "video" ? "Starting video…" : "Starting image…");
    const payload = approve ? { action: "accept_image", expectedImageUrl: frame } :
      kind === "image" ? { mode: "edit", catalogOnly,
        editFrame: !catalogOnly && !room && savedNotes && useFrame && frame ? frame : undefined, finalImagePrompt: post.prompt, sourceImageUrl: post.source_image_url } :
      { finalPrompt: motion, sourceImageUrl: frame, qualityMode: high ? "high" : "draft" };
    try {
      const res = await fetch(base + (approve ? "" : kind === "image" ? "/generate-image" : "/generate-media"), {
        method: approve ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, ...payload, idempotencyKey: post.id + "-" + (catalogOnly ? "catalog" : kind) + "-" + (kind === "video" && lastVideoId ? lastVideoId : post.updated_at) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.compliance?.summary || data.error || "Unable to start.");
      if (kind === "approve" || (catalogOnly && data.generatedImageUrl)) {
        setProgress(catalogOnly ? "Catalog still saved. Review it before rendering." : "");
        router.refresh();
        locked.current=false;
        setBusy(false);
        return;
      }
      if (!data.predictionId) throw new Error("No render ID. Reload before retrying.");
      setProgress("");
      setJob({ kind, id: data.predictionId });
    } catch (err) {
      setProgress("");
      setError(err instanceof Error ? err.message : "Check the draft before retrying.");
    }
    locked.current = false;
    setBusy(false);
  }

  const button = "min-h-11 rounded-full bg-violet-700 px-4 py-2 font-bold text-white disabled:opacity-50";
  const source = post.source_image_url;
  const styles = <div className="grid grid-cols-2 gap-1" role="group" aria-label="Next animation style">
    {[true, false].map(value => <button type="button" key={String(value)} className="sp-choice" aria-pressed={cartoon === value}
      disabled={busy} onClick={() => { setCartoon(value); setUseFrame(false); setError(""); }}>
      {cartoon === value ? "✓ " : ""}{value ? "Cartoon" : "Realistic"}
    </button>)}
  </div>;
  const groups = Array.from(new Set(ideas.map(idea=>idea.group)));
  const activeGroup = groups.includes(group) ? group : groups[0];
  const suggestions = <><label>Idea collection<select className="block min-h-11 w-full rounded-xl" value={activeGroup} disabled={busy} onChange={e=>chooseGroup(e.target.value)}>
    {groups.map(name=><option key={name}>{name}</option>)}
  </select></label><div className="grid grid-cols-2 gap-2" role="group" aria-label="Video ideas">
    {ideas.filter(idea=>idea.group===activeGroup).map(idea => <button type="button" className="min-w-0 rounded-xl border border-slate-300 p-2 text-left aria-pressed:bg-indigo-100" key={idea.label} disabled={busy}
      aria-pressed={notes === idea.prompt} onClick={() => { setNotes(idea.prompt); setUseFrame(false); setError(""); }}>
      <small className="block font-bold text-indigo-700">{idea.group}</small><strong>{idea.label}</strong><span className="block text-xs">{idea.hook}</span>
    </button>)}
  </div></>;
  const input = <textarea id="scene-notes" aria-label={room ? "People and actions" : "Scene changes"} className="w-full rounded-lg border px-2 py-1 text-base leading-5"
    rows={post.media_url ? 3 : 2} maxLength={limit} value={notes} disabled={busy}
    onChange={e => { setNotes(e.target.value); setError(""); }}
    placeholder={room ? "Describe the people and their actions" : "Describe a setting and action"} />;
  const legacyControls = <>
          <p role="status" className="font-bold">Image approved. Tap Render to start the video.</p>
          {!freeVideo && <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={high} onChange={e => setHigh(e.target.checked)} /> High quality (may cost more)</label>}
          <button disabled={busy || !!blocked} className={button} onClick={() => start("video")}>Render 10s {cartoon ? "cartoon" : "video"}{!freeVideo && high ? " · high quality" : ""} · {freeVideo ? "free" : "paid"}</button>
        </>;
  const pending = !job && !post.media_url && !dirty && stale;
  return <section className="grid min-w-0 grid-cols-1 gap-2 rounded-2xl border border-slate-700 bg-white p-3 text-sm text-slate-900 [overflow-wrap:anywhere]">
    {owner && source && <div className="grid min-w-0 gap-1 rounded-xl bg-slate-50 p-1">
      <button type="button" className="min-h-12 rounded-xl bg-indigo-800 p-3 font-bold text-white" aria-expanded={layers} onClick={()=>{visit(true);openLayers(!layers)}}>{layers?"Close layer editor":"Paint cartoon areas & add kids"}</button>
      {visited&&<div hidden={!layers}><SceneLayers base={base} photo={frame&&!stale?frame:source} room={room} visible={layers}/></div>}
    </div>}
    {!post.media_url && <>
      {gameDay && source && (!frame || stale || dirty) ?
        <figure className="grid justify-items-center gap-1 rounded-xl bg-slate-950 p-1">
          <div className="sp-game-day">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={source} alt="Original Jumping Jax play floor" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={gameDayGroup} alt="Five kids celebrating in red and blue shirts with a supervising adult" />
          </div>
          <figcaption className="text-xs font-bold">Game Day preview · Original room</figcaption>
        </figure> : local && source && (!frame || stale || dirty) ? <CartoonPreview key={notes} notes={notes} source={source} /> :
      <div className={frame ? "grid grid-cols-2 gap-2" : "grid grid-cols-1"}>
        {[source, frame].map((url, i) => url && <a key={i} href={url} target="_blank" rel="noopener noreferrer"
          className="relative min-w-0 overflow-hidden rounded-xl bg-slate-950">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={i ? "Generated scene" : "Original photo"} className="sp-frame w-full object-contain" />
          <span className="block py-1 text-center text-xs font-bold text-sky-200">{i ? stale ? "Previous image" : gameDay ? "Saved Game Day" : freeVideo ? "Saved cartoon" : post.image_generation_provider==="catalog-still" ? "Catalog still" : "AI image" : "Original"} ↗</span>
        </a>)}
      </div>}
      {room && <p role="status" className="text-xs font-semibold">
        {gameDay ? "Save this picture for free. Video rendering is separate and paid." : local ? "Real room · Supports 1–9 kids, hops, claps, cheers, waves and dance." : "Original room locked · Only people on the mats can change."}
        {obsolete ? " Previous image blocked. Create a new image to continue." : ""}
      </p>}
      {!job && !dirty && post.prompt === post.image_generation_prompt && post.image_generation_status === "failed" && (!local || post.image_generation_provider === studio) && (!gameDay || post.image_generation_provider === gameDayProvider) && !error && <p role="alert">{post.error_message}</p>}
      {!job && <>
        {canRecover && <button className={button} disabled={busy} onClick={() => {
          setError(""); setJob({kind:"image",id:canRecover,recover:true});
        }}>Retry last result · free</button>}
        <details open={dirty || (!frame && !local && !gameDay) || undefined}>
        <summary className="min-h-11 cursor-pointer py-3 font-bold">{cartoon ? "Cartoon" : "Realistic"} · Edit style &amp; choose a video idea</summary>
        <div className="grid gap-1">
        {styles}
        <p className="text-xs">Choose a 10-second scene. The AI uses the action plan. For precise placement or timing, use the layer editor above.</p>
        {suggestions}
        <div className="flex items-center justify-between gap-1">
          <label htmlFor="scene-notes" className="font-bold">{room ? "People and actions" : "What should change?"}</label>
          {party && notes !== birthdayGroup && <button type="button" disabled={busy} className="min-h-11 px-1 text-xs font-bold text-sky-300 underline"
            onClick={() => { setNotes(birthdayGroup); setError(""); }}>Try 7 kids</button>}
        </div>
        {input}
        </div>
        </details>
        {notes.length > limit && <p role="alert">Shorten your instructions by {notes.length-limit} characters.</p>}
        {dirty ? <>
          <div className="flex gap-3">
            <button type="button" disabled={busy || notes.length > limit} className={button + " flex-1"} onClick={saveChanges}>{busy ? "Saving…" : "Save instructions · free"}</button>
            <button type="button" disabled={busy} className="min-h-11 px-2 underline" onClick={() => { setNotes(savedNotes); setCartoon(saved.cartoon); setError(""); }}>Cancel</button>
          </div>
          <p className="text-xs">{gameDay ? "Save your instructions and the Game Day picture for free." : local ? "Save instructions, then save the cartoon for free." : "Saving keeps the current image. Rendering a new one costs credits."}</p>
        </> : <>
          {pending && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 font-bold text-emerald-900">
            Instructions saved. Render below to update the image.
          </p>}
          {!room && savedNotes && frame && canEditFrame && <label className="flex items-center gap-2 text-xs font-bold">Start from
            <select value={useFrame ? "frame" : "original"} disabled={busy} onChange={e => setUseFrame(e.target.value === "frame")} className="min-h-11 min-w-0 flex-1 rounded-lg border p-2">
              <option value="frame">Current AI image</option>
              <option value="original">Original photo</option>
            </select>
          </label>}
        </>}
      </>}
    </>}
    {videoFailed && !job && !error && approved && !stale && <p role="alert">Last video failed. No new clip was saved. Review your image before retrying.</p>}
    {blocked && <p role="alert">{blocked}</p>}
    {error && <p role="alert">{error}</p>}
    {!job && progress && <p role="status" className="font-bold">{progress}</p>}
    {job ? <div role="status" className="rounded-xl border p-3 font-bold">{error ? <button className={button} onClick={() => setError("")}>Resume status check</button> :
      <><progress className="block w-full" />{job.kind === "image" ? "Image" : "Video"} rendering… {checks ? "Checked " + checks + " times. " : ""}You can reopen this draft to check progress.</>}</div> :
      post.media_url ? <>
        <p role="status" className="text-xs font-bold">{obsolete ? "Old clip · Room changed. Use the original for your next draft." : "Video ready · Tap play to review"}</p>
        <video src={post.media_url} poster={post.generated_image_url ?? undefined} controls playsInline preload="metadata" className="mx-auto h-[32svh] max-h-96 w-full rounded-xl bg-black object-contain" />
        <label className="text-xs font-bold" htmlFor="scene-notes">{ideas.length + (room ? " ideas · Real room locked for next draft" : " ideas for your inflatable · Tap to try")}</label>
        {suggestions}
        {styles}
        {input}
        {notes.length > limit && <p role="alert">Shorten your instructions by {notes.length-limit} characters.</p>}
        <button className={button} disabled={busy || notes.length > limit} onClick={copyScene}>{busy ? "Creating draft…" : cartoon ? "New cartoon draft · free" : "New realistic draft · free"}</button>
        <p className="text-xs">{gameDay ? "Keeps this clip. Game Day image is free. Video costs credits." : local ? "Keeps this clip. Facility cartoons are free." : "Keeps this clip. Image and video renders cost credits."}</p>
      </> :
      !dirty && <>
        {frame && !stale && !approved && <>
          <p className="text-xs">Check the equipment, people and play activity before approving.</p>
          <button disabled={busy || !owner} className={button} onClick={() => start("approve")}>{owner ? "Approve image · free" : "Owner review needed"}</button>
        </>}
        {approved && !stale && <>
          {owner && !freeVideo ? <ModalStudio preferModal={preferModal} key={frame!} base={base} token={token} original={frame!} room={room} canStart blocked={busy||!!blocked} legacy={legacyControls}/> : legacyControls}
        </>}
        {!room && owner && source && (!frame || stale) && <button type="button" className={button} disabled={busy || !!blocked}
          onClick={()=>start("image",true)}>Use catalog still · no new people</button>}
        <button disabled={busy || !!blocked} className={frame && !stale ? "min-h-11 rounded-full border border-slate-500 font-bold" : button} onClick={() => start("image")}>
          {busy ? "Working…" : gameDay ? "Save Game Day image · free" : local ? "Save cartoon image · free" : cartoon && (!frame || stale) ? "Create cartoon image · paid" : obsolete ? "Create image with original room · paid" : pending ? "Render revised image · paid" : frame ? "Regenerate image · paid" : "Create image · paid"}
        </button>
      </>}
    {!post.media_url && <details><summary className="min-h-11 cursor-pointer py-3 font-semibold">Saved animation plan</summary><p>{room ? (savedNotes || "Kids hop and clap on the mats with an adult nearby.") : motion}</p></details>}
  </section>;
}
