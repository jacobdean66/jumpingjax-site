"use client";
import Ideas from "../../marketing/Ideas";
import {SaveMedia} from "../../marketing/SaveMedia";
import Music from "../Music";
import { flushSync } from "react-dom";
import { useDraftCheckpoint, useOnRestore, useField } from "../draft";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowDown, Plus, Trash2 } from "lucide-react";
import {
  cameras,
  looks,
  preset,
  templates,
  type Direction,
} from "@/lib/social-posts/directed-journey";
import { plan, storySchema, type Story } from "@/lib/social-posts/auto-journey";
import { prepare, type Shot } from "../engine";
import { pollJob, loadClip, animateScene, generateScene } from "../cinematic";
import { renderBatch } from "../queue";
import { SaveReel } from "../Journey";

const field =
  "mt-1 block w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-base";
const btn =
  "min-h-11 rounded-xl border border-slate-500 px-3 py-2 text-sm font-bold disabled:opacity-40";
const primary = btn + " bg-teal-300 text-slate-950";
type Scene = Direction & {
  key: string;
  frame?: Shot;
  video?: HTMLVideoElement;
  frameKey?: string;
  motionKey?: string;
  uploaded?: boolean;
};
const starter = (name: keyof typeof templates) =>
  preset(name).map((scene, i): Scene => ({ ...scene, key: name + i }));

export default function Director({
  story,
  files,
  busy,
  setBusy,
}: {
  story: Story;
  files: (File | undefined)[];
  busy: string;
  setBusy: (text: string) => void;
}) {
  const saveCheckpoint = useDraftCheckpoint();
  const [rows, setRows] = useField("direct.rows", () => starter("Journey"));
  const [look, setLook] = useField<(typeof looks)[number]>(
      "direct.look",
      "Live action",
    ),
    [ending, setEnding] = useField("direct.ending", "");
  const [loadingMusic, setLoadingMusic] = useState(false);
  const [title, setTitle] = useField("direct.title", ""),
    [endText, setEndText] = useField("direct.endText", ""),
    [music, setMusic] = useField<File | null>("direct.music", null);
  const [error, setError] = useState(""),
    [clip, setClip] = useField<{ blob: Blob; url: string } | null>(
      "direct.clip",
      null,
    );
  const canvas = useRef<HTMLCanvasElement>(null),
    controller = useRef<AbortController | null>(null),
    pool = useRef(new Set(rows.flatMap((r) => (r.video ? [r.video.src] : []))));
  useEffect(() => {
    const urls = pool.current;
    return () => {
      controller.current?.abort();
      for (const url of urls) URL.revokeObjectURL(url);
    };
  }, []);
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  const alert = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: "center" });
  }, [error]);
  const duration = rows.reduce((n, r) => n + r.seconds, 0);
  const project: Story = {
    ...story,
    duration: Math.min(duration, 30),
    cinematic: true,
    director: {
      look,
      ending,
      scenes: rows.map(({ action, setting, camera, seconds }) => ({
        action,
        setting,
        camera,
        seconds,
      })),
    },
  };
  const timeline = plan(project);
  const valid =
    storySchema.safeParse(project).success &&
    files.every((f) => f && f.size <= 16000000);
  const missing = rows.filter((r) => !r.frame && !r.video).length;
  const unfilmed = rows.filter((r) => !r.video).length;
  const keys = rows.map((r, i) => {
    const step = timeline.steps[i];
    const frame = JSON.stringify([
      story.kind,
      story.destination,
      story.people.slice(0, step.people),
      files
        .slice(0, step.people)
        .map((f) => [f?.name, f?.lastModified, f?.size]),
      story.showFaces,
      step.ages,
      look,
      r.setting,
      r.action,
      r.camera,
      i === rows.length - 1,
    ]);
    return {
      frame,
      motion: JSON.stringify([
        r.action,
        r.camera,
        r.setting,
        look,
        story.destination,
        i === rows.length - 1 ? ending : null,
      ]),
    };
  });
  function release(row: Scene) {
    if (row.video) {
      row.video.pause();
      URL.revokeObjectURL(row.video.src);
      pool.current.delete(row.video.src);
    }
  }
  function update(key: string, patch: Partial<Scene>) {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );
    setClip(null);
  }
  function move(i: number, by: number) {
    const next = [...rows];
    next.splice(i + by, 0, ...next.splice(i, 1));
    setRows(next);
    setClip(null);
  }
  async function upload(row: Scene, file: File) {
    if (
      row.video &&
      !window.confirm(
        "Replacing the opening image removes this clip. Continue?",
      )
    )
      return;
    setBusy("Preparing image");
    setError("");
    try {
      const frame = await prepare(file, false);
      release(row);
      update(row.key, { frame, video: undefined, uploaded: true });
    } catch {
      setError("Use a JPEG, PNG or WebP under 16 MB.");
    } finally {
      setBusy("");
    }
  }
  const [recent, setRecent] = useState<{
    key: string;
    takes: { created: string; job: string }[];
  } | null>(null);
  async function recover(row: Scene, source?: File | string) {
    if (busy || controller.current) return;
    if (
      source &&
      row.video &&
      !window.confirm("Replace this scene’s current clip?")
    )
      return;
    const job = new AbortController();
    controller.current = job;
    setError("");
    setBusy("Checking recent clips…");
    try {
      if (!source) {
        const res = await fetch("/api/social-posts/photo-journey/transition", {
          method: "POST",
          headers: { "x-journey-scene": "recent" },
          signal: job.signal,
        });
        if (!res.ok)
          throw Error(
            "Couldn’t check recent clips. Try again or import the downloaded MP4.",
          );
        setRecent({ key: row.key, takes: (await res.json()).takes });
        return;
      }
      setBusy("Recovering clip…");
      const blob =
        typeof source === "string"
          ? await pollJob(
              source,
              "action",
              () => setBusy("Recovering clip…"),
              job.signal,
            )
          : source;
      if (blob.size > 50000000) throw Error("Choose an MP4 under 50 MB.");
      const { Input, BlobSource, MP4 } = await import("mediabunny");
      const input = new Input({ source: new BlobSource(blob), formats: [MP4] });
      try {
        const track = await input.getPrimaryVideoTrack();
        if (!track || !((await track.computeDuration()) > 0))
          throw Error("Choose an MP4 with a video track.");
      } finally {
        input.dispose();
      }
      job.signal.throwIfAborted();
      const video = await loadClip(blob);
      release(row);
      pool.current.add(video.src);
      update(row.key, { video, motionKey: keys[rows.indexOf(row)].motion });
      setRecent(null);
    } catch (e) {
      if (!job.signal.aborted)
        setError(e instanceof Error ? e.message : "Unable to recover clip.");
    } finally {
      controller.current = null;
      setBusy("");
    }
  }
  type Pending = { job: string; kind: "frame" | "motion"; index: number };
  const [pending, setPending] = useField<Pending | Pending[] | null>(
    "direct.pending",
    null,
  );
  async function run(
    kind: "frame" | "motion" | "export",
    indices: number[],
    resumeJobs?: Pending[],
  ) {
    if (controller.current || busy || (jobs.length && !resumeJobs)) return;
    if (!resumeJobs && kind !== "export") {
      if (!valid) {
        setError("Complete the portraits, ages and destination first.");
        return;
      }
      const cost = (indices.length * (kind === "frame" ? 0.039 : 0.3)).toFixed(
        2,
      );
      if (
        !window.confirm(
          "Approve " +
            indices.length +
            (kind === "frame"
              ? " opening image(s)"
              : " five-second action clip(s)") +
            " for about $" +
            cost +
            "? Up to two scenes start at once. Stopping cannot cancel charges for submitted scenes. Selected images and directions go to Replicate. Confirm rights and consent for everyone shown, including guardians for minors. Redoing a scene replaces its previous version.",
        )
      )
        return;
    }
    const job = new AbortController();
    controller.current = job;
    const signal = job.signal;
    setBusy("Preparing…");
    setError("");
    try {
      if (kind === "export") {
        setBusy("Exporting…");
        const { exportScenes } = await import("./export-scenes");
        const videos = rows.map((row) => {
          if (!row.video) throw Error("Finish all clips first.");
          return row.video;
        });
        const blob = await exportScenes(
          canvas.current!,
          duration,
          signal,
          (n) => setBusy("Exporting " + n + "%"),
          {
            videos,
            seconds: rows.map((r) => r.seconds),
            title,
            endText,
            music,
          },
          () =>
            setBusy("Exporting with browser fallback · Keep this page open"),
        );
        setClip({ blob, url: URL.createObjectURL(blob) });
        return;
      }
      const refs: Shot[] = [];
      if (!resumeJobs && kind === "frame")
        for (const file of files) {
          signal.throwIfAborted();
          refs.push(await prepare(file!, false));
        }
      const active = new Map<number, string>();
      let completed = 0;
      const report = () =>
        setBusy(
          completed +
            "/" +
            indices.length +
            " complete · " +
            [...active.values()].join(" · "),
        );
      await renderBatch(indices, signal, async (i) => {
        const resume = resumeJobs?.find((p) => p.index === i)?.job;
        if (resumeJobs && !resume) throw Error("Missing render reference.");
        const remember = (job: string) =>
          setPending((previous) => [
            ...(previous ? [previous].flat() : []).filter((p) => p.index !== i),
            { job, index: i, kind },
          ]);
        const checkpoint = async (reference: string | null) => {
          flushSync(() => {
            if (reference) remember(reference);
            else
              setPending((old) =>
                old ? [old].flat().filter((p) => p.index !== i) : null,
              );
          });
          await saveCheckpoint();
        };
        signal.throwIfAborted();
        const row = rows[i];
        const label =
          "Scene " +
          (i + 1) +
          (kind === "frame" ? " · Opening image" : " · Action clip");
        const status = (s: string) => {
          active.set(i, "Scene " + (i + 1) + " · " + s);
          report();
        };
        active.set(i, label);
        report();
        if (kind === "frame") {
          const file = resume
            ? new File(
                [await pollJob(resume, "still", status, signal)],
                "scene.jpg",
                { type: "image/jpeg" },
              )
            : await generateScene(
                refs.slice(0, timeline.steps[i].people),
                project,
                i,
                status,
                signal,
                remember,
                checkpoint,
              );
          const frame = await prepare(file, false);
          release(row);
          update(row.key, {
            frame,
            frameKey: keys[i].frame,
            uploaded: false,
            video: undefined,
          });
        } else {
          if (!row.frame) throw Error("Choose an opening image first.");
          const video = resume
            ? await loadClip(await pollJob(resume, "action", status, signal))
            : await animateScene(
                row.frame,
                project,
                i,
                status,
                signal,
                remember,
                checkpoint,
              );
          release(row);
          pool.current.add(video.src);
          update(row.key, { video, motionKey: keys[i].motion });
        }
        completed++;
        active.delete(i);
        report();
        setPending((previous) =>
          previous ? [previous].flat().filter((p) => p.index !== i) : null,
        );
      });
    } catch (e) {
      setError(
        (signal.aborted
          ? "Stopped."
          : e instanceof Error
            ? e.message
            : "Generation interrupted.") +
          (kind === "export"
            ? " Your clips are still here."
            : " Completed work stays here. Resume existing renders or use Recover clip before paying again."),
      );
    } finally {
      controller.current = null;
      setBusy("");
    }
  }
  const jobs = pending ? [pending].flat() : [];
  function resumeExisting() {
    if (jobs.length)
      void run(
        jobs[0].kind,
        jobs.map((j) => j.index),
        jobs,
      );
  }
  useOnRestore(resumeExisting);
  const status = (
    <>
      {busy && (
        <div
          role="status"
          className="pointer-events-none fixed bottom-2 left-1/2 z-50 flex w-[94vw] max-w-lg -translate-x-1/2 items-center justify-between gap-2 rounded-xl bg-slate-800 p-2 text-sm shadow-xl"
        >
          <p>{busy}</p>
          {busy !== "Saving" && busy !== "Preparing image" && (
            <button
              className={btn + " pointer-events-auto shrink-0"}
              onClick={() => {
                controller.current?.abort();
              }}
            >
              {busy.startsWith("Exporting") ? "Cancel export" : "Stop queue"}
            </button>
          )}
        </div>
      )}
      {error && (
        <p ref={alert} role="alert" className="text-amber-300">
          {error}
        </p>
      )}
    </>
  );
  return (
    <div className="min-w-0 space-y-4">
      <nav
        aria-label="Scene progress"
        className="rounded-2xl border border-slate-700 bg-slate-900 p-3"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <strong>
            {rows.length - unfilmed} of {rows.length} clips ready · {duration}s
          </strong>
          <a className="text-teal-200 underline" href="#journey-export">
            Review &amp; export ↓
          </a>
        </div>
        <div
          className="grid gap-2"
          style={{
            gridTemplateColumns: "repeat(" + rows.length + ",minmax(0,1fr))",
          }}
        >
          {rows.map((r, i) => {
            const job = jobs.find((j) => j.index === i);
            const state = job
              ? busy
                ? job.job.startsWith("journey-")
                  ? "Sending"
                  : "Active"
                : "Resume"
              : r.video
                ? "Ready"
                : r.frame
                  ? "Image"
                  : "Plan";
            return (
              <a
                key={r.key}
                href={"#journey-shot-" + i}
                className="overflow-hidden rounded-xl border border-slate-600 bg-slate-950 text-center"
              >
                <div className="relative h-16 overflow-hidden bg-slate-800">
                  {r.frame && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={r.frame.thumb}
                      className="w-full object-cover"
                      style={{ height: "100%" }}
                      alt=""
                    />
                  )}
                  <span className="absolute left-1 top-1 rounded bg-black/75 px-1.5 text-sm font-bold text-white">
                    {i + 1}
                  </span>
                </div>
                <span
                  className={
                    "block py-2 text-xs font-semibold " +
                    (job
                      ? "text-amber-200"
                      : r.video
                        ? "text-teal-200"
                        : "text-slate-300")
                  }
                >
                  {state}
                </span>
              </a>
            );
          })}
        </div>
      </nav>
      <fieldset
        className="min-w-0 space-y-4"
        disabled={!!busy || jobs.length > 0}
      >
        <div className="rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6">
          <h2 className="text-xl font-black">3 · Direct the scenes</h2>
          <p className="mt-2 text-sm">
            Each shot starts with one image. The people perform the action you
            describe, then the video cuts to the next shot. No photo blending.
          </p>
          <p className="mt-3 text-sm text-teal-200">
            Choose a story outline or write your own. Leave a setting or action
            blank for AI to decide. You can try one shot before making the rest.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {(Object.keys(templates) as (keyof typeof templates)[]).map(
              (name) => (
                <button
                  key={name}
                  className={btn}
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Replace your current scenes and clips with the " +
                          name +
                          " outline?",
                      )
                    )
                      return;
                    rows.forEach(release);
                    setRows(starter(name));
                    setEnding("");
                    setClip(null);
                    setError("");
                  }}
                >
                  {name}
                </button>
              ),
            )}
          </div>
          <label className="mt-4 block">
            Visual style
            <select
              className={field}
              value={look}
              onChange={(e) => setLook(e.target.value as typeof look)}
            >
              {looks.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        {rows.map((r, i) => {
          const last = i === rows.length - 1;
          const step = timeline.steps[i];
          const patch = (p: Partial<Scene>) => update(r.key, p);
          return (
            <section
              id={"journey-shot-" + i}
              key={r.key}
              className="min-w-0 space-y-3 rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <h3 className="font-black text-teal-200">
                  Scene {i + 1}
                  {last ? " · Finale" : i === 0 ? " · Opening" : ""}
                </h3>
                <div className="flex gap-1">
                  <button
                    className={btn}
                    aria-label={"Move scene " + (i + 1) + " earlier"}
                    disabled={!i}
                    onClick={() => move(i, -1)}
                  >
                    <ArrowUp size={16} />
                  </button>
                  <button
                    className={btn}
                    aria-label={"Move scene " + (i + 1) + " later"}
                    disabled={last}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDown size={16} />
                  </button>
                  <button
                    className={btn}
                    aria-label={"Remove scene " + (i + 1)}
                    disabled={rows.length === 1}
                    onClick={() => {
                      if (
                        (r.frame || r.video) &&
                        !window.confirm("Remove this scene and its media?")
                      )
                        return;
                      release(r);
                      setRows(rows.filter((x) => x !== r));
                      setClip(null);
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <p className="text-sm">
                {step.people === 1 ? "Age" : "Ages"}{" "}
                {step.ages
                  .slice(0, step.people)
                  .map((n) => (Number.isFinite(n) ? n : "—"))
                  .join(" / ")}{" "}
                · {r.seconds}s
              </p>
              <label className="block">
                Setting
                <input
                  className={field}
                  placeholder={
                    last
                      ? story.destination || "Your ending location"
                      : "Let AI choose"
                  }
                  maxLength={180}
                  value={r.setting}
                  onChange={(e) => patch({ setting: e.target.value })}
                />
              </label>
              <Ideas context={{journey:true,theme:story.destination}} kind="Setting" max={180} value={r.setting} change={setting=>patch({setting})}/>
              <label className="block">
                What happens on screen?
                <textarea
                  className={field}
                  rows={3}
                  maxLength={260}
                  placeholder="Let AI choose the action"
                  value={r.action}
                  onChange={(e) => patch({ action: e.target.value })}
                />
              </label>
              <Ideas context={{journey:true,theme:story.destination}} kind="Action" max={260} value={r.action} change={action=>patch({action})}/>
              <div className="grid grid-cols-2 gap-3">
                <label>
                  Camera
                  <select
                    className={field}
                    value={r.camera}
                    onChange={(e) =>
                      patch({ camera: e.target.value as Direction["camera"] })
                    }
                  >
                    {Object.keys(cameras).map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Playback
                  <select
                    className={field}
                    value={r.seconds}
                    onChange={(e) => patch({ seconds: Number(e.target.value) })}
                  >
                    {[3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} seconds
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {last && (
                <><label className="block font-bold">
                  How should it end?
                  <textarea
                    rows={2}
                    className={field}
                    maxLength={240}
                    placeholder="She waves to the crowd. The camera pulls back to reveal the whole family."
                    value={ending}
                    onChange={(e) => {
                      setEnding(e.target.value);
                      setClip(null);
                    }}
                  />
                </label><Ideas kind="Reaction" label="Final action" max={240} value={ending} context={{journey:true,theme:story.destination}} change={v=>{setEnding(v);setClip(null)}}/></>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  disabled={!valid}
                  className={btn}
                  onClick={() => run("frame", [i])}
                >
                  {r.frame ? "Redo image" : "Make image"} · ~$0.04
                </button>
                <label
                  className={btn + " relative cursor-pointer overflow-hidden"}
                >
                  Use own image
                  <input
                    aria-label={"Opening image " + (i + 1)}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="absolute inset-0 w-full opacity-0"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(r, f);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className={btn} onClick={() => recover(r)}>
                  Recover clip · Free
                </button>
                <label
                  className={btn + " relative cursor-pointer overflow-hidden"}
                >
                  Import MP4
                  <input
                    type="file"
                    aria-label={"Import MP4 for scene " + (i + 1)}
                    accept="video/mp4,.mp4"
                    className="absolute inset-0 w-full opacity-0"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void recover(r, file);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
              {recent?.key === r.key && (
                <div className="grid gap-2 text-sm" role="status">
                  <p>
                    {recent.takes.length
                      ? "Select a recent Photo Journey clip for this scene. Check the preview before exporting."
                      : "No recent clips available. If you saved a video, use Import MP4."}
                  </p>
                  {recent.takes.map((take) => (
                    <button
                      key={take.job}
                      className={btn}
                      onClick={() => recover(r, take.job)}
                    >
                      Use clip from {new Date(take.created).toLocaleString()}
                    </button>
                  ))}
                </div>
              )}
              {(r.frame || r.video) && (
                <>
                  <div className="flex gap-3">
                    {r.frame && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        className="w-2/5 rounded-xl object-contain"
                        src={r.frame.thumb}
                        alt={"Scene " + (i + 1) + " opening"}
                      />
                    )}
                    {r.video && (
                      <video
                        controls
                        playsInline
                        preload="none"
                        poster={r.frame?.thumb}
                        src={r.video.src}
                        className="w-1/2 rounded-xl"
                      />
                    )}
                  </div>
                  {r.uploaded ? (
                    <p className="text-sm">
                      Your image sets the cast, age and location for this shot.
                    </p>
                  ) : (
                    r.frame &&
                    r.frameKey !== keys[i].frame && (
                      <p className="text-amber-300">
                        Setup changed. Redo the image to apply it or keep this
                        take.
                      </p>
                    )
                  )}
                  {r.video && r.motionKey !== keys[i].motion && (
                    <p className="text-amber-300">
                      Direction changed. Redo motion to apply it or keep this
                      take.
                    </p>
                  )}
                  <button
                    disabled={!valid || !r.frame}
                    className={primary}
                    onClick={() => run("motion", [i])}
                  >
                    {r.video ? "Redo motion" : "Animate scene"} · ~$0.30
                  </button>
                  {r.video&&<SaveMedia key={r.video.src} media={r.video.src} title={"Take "+(i+1)}/>}
                  {r.video && (
                    <a
                      className="ml-3 text-sm underline"
                      href={r.video.src}
                      download={"scene-" + (i + 1) + ".mp4"}
                    >
                      Download take
                    </a>
                  )}
                </>
              )}
            </section>
          );
        })}
        {rows.length < 4 && (
          <button
            className={btn + " flex items-center gap-2"}
            onClick={() => {
              setRows([
                ...rows.slice(0, -1),
                {
                  key: crypto.randomUUID(),
                  setting: "",
                  action: "",
                  camera: "Follow",
                  seconds: 5,
                },
                rows[rows.length - 1],
              ]);
              setClip(null);
            }}
          >
            <Plus size={16} />
            Insert scene before finale
          </button>
        )}
      </fieldset>
      <section
        id="journey-export"
        className="space-y-3 rounded-3xl border border-teal-400 bg-slate-900 p-4"
      >
        <h2 className="text-xl font-bold">4 · Review &amp; export</h2>
        <p>
          {rows.length} scenes · {duration} seconds · 720 × 1280
        </p>
        <p className="text-sm">
          If a render stops, resume it for free. If no request is saved, use
          Recover clip on the scene. Review opening images before paying for
          motion. AI takes are five seconds each. Playback adjusts their speed.
          Changes to timing, titles and music are free.
        </p>
        {!valid && (
          <p className="text-amber-200">
            Complete each portrait, both ages and the destination.
          </p>
        )}
        {jobs.length > 0 ? (
          <div className="space-y-2 rounded-xl bg-slate-950 p-3">
            <p>Submitted scenes · {jobs.map((j) => j.index + 1).join(", ")}</p>
            {!busy && (
              <>
                <p>
                  Check existing renders without paying again. Completed clips
                  stay in this journey.
                </p>
                <button className={primary} onClick={resumeExisting}>
                  Resume existing renders · Free
                </button>
                <button
                  className={btn}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Forget these render references? This does not cancel submitted work. Starting over may cost extra.",
                      )
                    ) {
                      setPending(null);
                      setError("");
                    }
                  }}
                >
                  Forget pending renders
                </button>
              </>
            )}
          </div>
        ) : missing > 0 ? (
          <button
            className={primary}
            disabled={!valid || !!busy}
            onClick={() =>
              run(
                "frame",
                rows.flatMap((r, i) => (r.frame || r.video ? [] : [i])),
              )
            }
          >
            Make {missing} missing images · ~${(missing * 0.039).toFixed(2)}
          </button>
        ) : unfilmed > 0 ? (
          <button
            className={primary}
            disabled={!valid || !!busy}
            onClick={() =>
              run(
                "motion",
                rows.flatMap((r, i) => (r.video ? [] : [i])),
              )
            }
          >
            Animate {unfilmed} remaining scenes · ~$
            {(unfilmed * 0.3).toFixed(2)}
          </button>
        ) : null}
        <p className="text-sm">
          Estimated remaining cost ~$
          {(missing * 0.039 + unfilmed * 0.3).toFixed(2)}. Each paid request
          needs your confirmation. Nothing posts automatically.
        </p>
        <fieldset
          disabled={busy.startsWith("Exporting") || busy === "Saving"}
          className="min-w-0 space-y-3"
          onChange={() => setClip(null)}
        >
          <label className="block">
            Opening title
            <input
              className={field}
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
              <Ideas context={{journey:true,theme:story.destination}} kind="Title" label="Opening title" max={60} change={setTitle}/>
          <label className="block">
            Final words on screen
            <input
              className={field}
              maxLength={60}
              value={endText}
              onChange={(e) => setEndText(e.target.value)}
            />
          </label>
              <Ideas context={{journey:true,theme:story.destination}} kind="Ending" label="Final words" max={60} change={setEndText}/>
          <Music
            file={music}
            loading={loadingMusic}
            setLoading={setLoadingMusic}
            change={(file) => {
              setMusic(file);
              setClip(null);
            }}
          />
          <button
            className={primary}
            disabled={loadingMusic || jobs.length > 0 || !!unfilmed || !!busy}
            onClick={() => run("export", [])}
          >
            Make MP4
          </button>
        </fieldset>
        {status}
        <canvas
          hidden
          ref={canvas}
          width="720"
          height="1280"
          className="mx-auto max-w-48 rounded-xl"
        />
        {clip && (
          <>
            <video
              className="mx-auto w-full max-w-72 rounded-xl"
              src={clip.url}
              controls
              playsInline
            />
            <a
              className="block font-bold underline"
              href={clip.url}
              download="directed-journey.mp4"
            >
              Download MP4
            </a>
            <SaveMedia key={"private"+clip.url} media={clip.blob} title="Photo Journey reel"/>
<SaveReel
              prefix="direct."
              key={clip.url}
              clip={clip}
              title={title}
              busy={busy}
              setBusy={setBusy}
              setError={setError}
            />
          </>
        )}
      </section>
    </div>
  );
}
