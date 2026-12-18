"use client";
import Ideas from "../marketing/Ideas";
import {SaveMedia} from "../marketing/SaveMedia";
import { flushSync } from "react-dom";
import Music from "./Music";
import { useDraftCheckpoint, useOnRestore, useField } from "./draft";
import { useEffect, useRef, useState } from "react";
import Album from "./Album";
import { loadClip, pollJob, generatePair } from "./cinematic";
import Link from "next/link";
import { sourceFiles, painter, prepare, type Shot } from "./engine";

const button =
  "min-h-11 rounded-xl border border-slate-500 px-3 font-semibold disabled:opacity-40";
const input = "block w-full min-w-0 rounded-xl border border-slate-500 p-2";
const primary = button + " bg-teal-300 text-slate-950";
export default function Journey({
  initial,
  onStart,
}: {
  onStart?: (file: File) => void;
  initial?: { shots: Shot[]; seconds: number; clip: Blob | null };
} = {}) {
  const saveCheckpoint = useDraftCheckpoint();
  const prefix = initial ? "result." : "manual.";
  const [shots, setShots] = useField<Shot[]>(
      prefix + "shots",
      initial?.shots ?? [],
    ),
    [title, setTitle] = useField(prefix + "title", ""),
    [brand, setBrand] = useField(prefix + "brand", !initial),
    [seconds, setSeconds] = useField(prefix + "seconds", initial?.seconds ?? 3);
  const [loadingMusic, setLoadingMusic] = useState(false);
  const [music, setMusic] = useField<File | null>(prefix + "music", null),
    [position, setPosition] = useState(0);
  const [gpu, setGpu] = useState(false),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [clip, setClip] = useField<{ blob: Blob; url: string } | null>(
    prefix + "clip",
    () =>
      initial?.clip
        ? { blob: initial.clip, url: URL.createObjectURL(initial.clip) }
        : null,
  );
  const canvas = useRef<HTMLCanvasElement>(null),
    preview = useRef<ReturnType<typeof painter> | null>(null),
    controller = useRef<AbortController | null>(null);
  const videos = useRef(
    new Set<HTMLVideoElement>(
      shots.flatMap((s) => (s.cinematic ? [s.cinematic.video] : [])),
    ),
  );
  useEffect(() => {
    const pool = videos.current;
    return () => {
      for (const video of pool) {
        video.pause();
        URL.revokeObjectURL(video.src);
      }
    };
  }, []);
  const pairs = Math.max(0, shots.length - 1),
    duration = Math.round(pairs * seconds * 100) / 100;
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  useEffect(
    () => () => {
      if (clip) URL.revokeObjectURL(clip.url);
    },
    [clip],
  );
  useEffect(() => {
    if (!canvas.current || !pairs) return;
    if (!preview.current) {
      preview.current = painter(canvas.current);
      setGpu(preview.current.available);
    }
    if (!controller.current)
      preview.current.draw(shots, position, title, brand);
  }, [shots, pairs, position, title, brand]);
  function reset() {
    setClip(null);

    setError("");
  }
  function edit(next: Shot[], index: number) {
    reset();
    preview.current?.stop();
    next = next.map((s, i) =>
      s.cinematic && s.cinematic.end !== next[i + 1]?.id
        ? { ...s, cinematic: undefined }
        : s,
    );
    for (const video of videos.current) {
      if (!next.some((s) => s.cinematic?.video === video)) {
        video.pause();
        URL.revokeObjectURL(video.src);
        videos.current.delete(video);
      }
    }
    setShots(next);
    setPosition(Math.max(0, Math.min(index, next.length - 2)) + 0.5);
  }
  async function add(files: File[], replace = false) {
    if (!files.length) return;
    if (
      !replace &&
      (shots.length + files.length > 12 ||
        (shots.length + files.length - 1) * seconds > 55)
    ) {
      setError("Use up to 12 photos and 55 seconds at a time.");
      return;
    }
    const next = replace ? [] : [...shots];
    try {
      for (const file of files) {
        setBusy("Preparing photo " + (next.length + 1));
        const shot = await prepare(file);

        next.push(shot);
      }
      edit(next, !replace && shots.length ? shots.length - 1 : 0);
    } catch {
      setError(
        "Could not read the selection. Use JPEG, PNG or WebP under 16 MB each.",
      );
    } finally {
      setBusy("");
    }
  }
  const [pending, setPending] = useField<{ job: string; index: number } | null>(
    prefix + "pending",
    null,
  );
  useOnRestore(() => {
    if (pending) void cinematic(pending.index, pending.job);
  });
  async function cinematic(i: number, resume?: string) {
    const first = shots[i],
      last = shots[i + 1];
    if (
      !resume &&
      !window.confirm(
        "Send photos " +
          (i + 1) +
          " and " +
          (i + 2) +
          " to Replicate for one five-second Seedance Pro transition? Estimated charge $0.30. By continuing you approve this pair and confirm permission for external AI processing, including guardian consent for minors. Previous renders may also be billed.",
      )
    )
      return;
    setError("");
    setBusy(resume ? "Checking existing render…" : "Starting paid transition…");
    const job = new AbortController();
    controller.current = job;
    try {
      const video = resume
        ? await loadClip(await pollJob(resume, "motion", setBusy, job.signal))
        : await generatePair(
            first,
            last,
            setBusy,
            job.signal,
            false,
            (job) => setPending({ job, index: i }),
            async (reference) => {
              flushSync(() =>
                setPending(reference ? { job: reference, index: i } : null),
              );
              await saveCheckpoint();
            },
          );
      videos.current.add(video);
      edit(
        shots.map((row) =>
          row === first ? { ...row, cinematic: { end: last.id, video } } : row,
        ),
        i,
      );
      setPending(null);
      setSeconds(5);
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : "Render interrupted.") +
          " No automatic retry. Check provider activity before paying again.",
      );
    } finally {
      controller.current = null;
      setBusy("");
    }
  }
  async function render() {
    preview.current?.stop();
    reset();
    setBusy("Recording");
    const job = new AbortController();
    controller.current = job;
    try {
      const { encode } = await import("./auto/encode");
      const blob = await encode(
        canvas.current!,
        shots,
        duration,
        job.signal,
        (n) => setBusy("Recording " + n + "%"),
        undefined,
        { title, brand, music },
      );
      setClip({ blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Recording failed.");
    } finally {
      preview.current?.stop();
      controller.current = null;
      setBusy("");
    }
  }
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-12">
      <header>
        {initial ? (
          <h2 className="text-2xl font-black">Your journey</h2>
        ) : (
          <h2 className="text-2xl font-black">Manual photo sequence</h2>
        )}
        <p className="mt-2">
          {initial
            ? "Review your scenes, add music or change the title. Make MP4 again after editing."
            : "Build a vertical reel from 2–12 photos. Choose clear, front-facing portraits of the same person, earliest first."}
        </p>
        <p className="mt-1 text-sm text-teal-200">
          Local effects stay on this device. Paid AI sends only the approved
          pair to Replicate.
        </p>
        {pending && !busy && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className={primary}
              onClick={() => cinematic(pending.index, pending.job)}
            >
              Resume pair {pending.index + 1} · Free
            </button>
            <button
              className={button}
              onClick={() => {
                if (
                  window.confirm(
                    "Forget the submitted transition? This won’t cancel charges.",
                  )
                ) {
                  setPending(null);
                  setError("");
                }
              }}
            >
              Forget pending transition
            </button>
          </div>
        )}
      </header>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <fieldset disabled={!!busy || !!pending} className="min-w-0 space-y-4">
          <label className="block font-bold">
            Add photos
            <input
              className={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                void add(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </label>
          <Album disabled={!!busy} apply={(files) => add(files, true)} />
          <ol className="space-y-2">
            {shots.map((s, i) => {
              const next = shots[i + 1],
                canMorph = gpu && s.points.length > 0 && !!next?.points.length;
              const update = (patch: Partial<Shot>) =>
                edit(
                  shots.map((row) => (row === s ? { ...row, ...patch } : row)),
                  i,
                );
              const move = (j: number) => {
                const copy = [...shots];
                copy.splice(i, 1);
                copy.splice(j, 0, s);
                edit(copy, j);
              };
              return (
                <li
                  key={s.id}
                  className="flex items-start gap-3 rounded-2xl bg-slate-900 p-3"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    className="w-16 rounded-lg"
                    src={s.thumb}
                    alt={"Photo " + (i + 1)}
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <label className="block text-sm">
                      {i + 1} ·{" "}
                      {s.points.length
                        ? "Face located"
                        : "No single face located"}
                      <span className="block mt-2">
                        On-screen caption (optional)
                      </span>
                      <input
                        className={input}
                        maxLength={32}
                        placeholder="Example: Age 10 or 2012"
                        value={s.label}
                        onChange={(e) => update({ label: e.target.value })}
                      />
                    </label>
                    {onStart && (
                      <button
                        type="button"
                        className="my-2 rounded-xl border border-teal-400 px-3 py-2 font-bold text-teal-200"
                        onClick={() => {
                          const file = sourceFiles.get(s.image);
                          if (file) onStart(file);
                        }}
                      >
                        Set ages &amp; destination with this photo →
                      </button>
                    )}
                    <div className="flex flex-wrap gap-1">
                      <button
                        className={button}
                        aria-label={"Move photo " + (i + 1) + " earlier"}
                        disabled={!i}
                        onClick={() => move(i - 1)}
                      >
                        ↑
                      </button>
                      <button
                        className={button}
                        aria-label={"Move photo " + (i + 1) + " later"}
                        disabled={!next}
                        onClick={() => move(i + 1)}
                      >
                        ↓
                      </button>
                      <button
                        className={button}
                        onClick={() =>
                          edit(
                            shots.filter((x) => x !== s),
                            i,
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                    {next && (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <button
                          className={button}
                          onClick={() => {
                            reset();
                            setPosition(i + 0.5);
                            canvas.current?.parentElement?.scrollIntoView({
                              block: "center",
                            });
                          }}
                        >
                          Review {i + 1} → {i + 2}
                        </button>
                        <button
                          className={button}
                          onClick={() => void cinematic(i)}
                        >
                          {s.cinematic ? "Redo" : "Cinematic AI"} · ~$0.30
                        </button>
                        {s.cinematic ? (
                          <>
                            <span>Seedance · 5s</span>
                            <button
                              className={button}
                              onClick={() => update({ cinematic: undefined })}
                            >
                              Use local effect
                            </button>
                            <video
                              className="w-full max-w-48 rounded-xl"
                              src={s.cinematic.video.src}
                              muted
                              playsInline
                              controls
                            />
                          </>
                        ) : canMorph ? (
                          <select
                            aria-label={"Transition " + (i + 1)}
                            className="rounded-lg p-2"
                            value={s.fade ? "fade" : "morph"}
                            onChange={(e) =>
                              update({ fade: e.target.value === "fade" })
                            }
                          >
                            <option value="morph">Face morph</option>
                            <option value="fade">Dissolve</option>
                          </select>
                        ) : (
                          <span>
                            Dissolve ·{" "}
                            {gpu
                              ? "needs two clear portraits"
                              : "WebGL unavailable"}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <label className="block">
            Opening title
            <input
              className={input}
              placeholder="Through the years"
              maxLength={60}
              value={title}
              onChange={(e) => {
                reset();
                setTitle(e.target.value);
              }}
            />
          </label>
          <Ideas kind="Title" label="Opening title" max={60} context={{journey:true}} change={v=>{reset();setTitle(v)}}/>
          <label className="block">
            Seconds per transition
            <select
              className={input}
              value={seconds}
              disabled={shots.some((s) => s.cinematic)}
              onChange={(e) => {
                reset();
                setSeconds(Number(e.target.value));
              }}
            >
              {![2, 3, 5].includes(seconds) && (
                <option value={seconds}>{seconds.toFixed(2)} · auto</option>
              )}
              {[2, 3, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <Music
            file={music}
            loading={loadingMusic}
            setLoading={setLoadingMusic}
            change={(file) => {
              setMusic(file);
              setClip(null);
            }}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={brand}
              onChange={(e) => {
                reset();
                setBrand(e.target.checked);
              }}
            />
            Show Jumping Jax branding
          </label>
        </fieldset>
        <div className="min-w-0">
          <div className="space-y-3 lg:sticky lg:top-4">
            <div className="mx-auto aspect-[9/16] w-full max-w-[28.125dvh] overflow-hidden rounded-2xl bg-slate-950">
              <canvas
                hidden={!pairs || !!clip}
                className="h-full w-full"
                width="720"
                height="1280"
                ref={canvas}
              />
              {!pairs && (
                <div className="flex h-full items-center justify-center p-5 text-center">
                  Add {2 - shots.length} more photo{shots.length ? "" : "s"} to
                  preview
                </div>
              )}
              {clip && (
                <video
                  className="h-full w-full"
                  playsInline
                  controls
                  src={clip.url}
                />
              )}
            </div>
            <div className="text-sm">
              {pairs} {pairs === 1 ? "transition" : "transitions"} · {duration}s
              · 720 × 1280
            </div>
            {!clip && pairs > 0 && (
              <input
                className="w-full"
                aria-label="Scrub through journey"
                type="range"
                min="0"
                max={pairs}
                step=".01"
                disabled={!!busy}
                value={position}
                onChange={(e) => setPosition(Number(e.target.value))}
              />
            )}
            {busy && <p role="status">{busy}</p>}
            {pairs > 0 && shots.slice(0, -1).some((s) => !s.cinematic) && (
              <p className="text-amber-200">
                Pairs without an AI clip use local effects and may dissolve. For
                action shots, choose Direct scenes.
              </p>
            )}
            {busy.startsWith("Recording") ? (
              <button
                className={button}
                onClick={() => controller.current?.abort()}
              >
                Cancel
              </button>
            ) : (
              <button
                className={primary}
                disabled={loadingMusic || !!busy || !!pending || !pairs}
                onClick={render}
              >
                Make MP4
              </button>
            )}
            {error && (
              <p role="alert" className="text-amber-300">
                {error}
              </p>
            )}
            {clip && (
              <div className="space-y-3">
                <a
                  className="block font-bold underline"
                  href={clip.url}
                  download="photo-journey.mp4"
                >
                  Download MP4
                </a>
                <button disabled={!!busy} className={button} onClick={reset}>
                  Back to preview
                </button>
                <SaveMedia key={"private"+clip.url} media={clip.blob} title="Photo Journey reel"/>
<SaveReel
                  prefix={prefix}
                  key={clip.url}
                  clip={clip}
                  title={title}
                  busy={busy}
                  setBusy={setBusy}
                  setError={setError}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SaveReel({
  prefix,
  clip,
  title,
  busy,
  setBusy,
  setError,
}: {
  prefix: string;
  clip: { blob: Blob; url: string };
  title: string;
  busy: string;
  setBusy: (s: string) => void;
  setError: (s: string) => void;
}) {
  const [consent, setConsent] = useState(false),
    [saved, setSaved] = useState("");
  const [caption, setCaption] = useField(prefix + "caption", "");
  async function save() {
    if (!clip || !consent || busy || saved) return;
    setBusy("Saving");
    setError("");
    try {
      const form = new FormData();
      form.append("video", clip.blob, "journey.mp4");
      form.append("title", title);
      form.append("caption", caption);
      form.append("consent", "yes");
      const response = await fetch("/api/social-posts/photo-journey", {
        method: "POST",
        body: form,
      });
      const result = await response.json();
      if (!response.ok || !result.id)
        throw Error(result.error || "Draft could not be saved.");
      setSaved(result.id);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Check the draft library before trying again.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <>
      {" "}
      {saved ? (
        <Link className="block underline" href={"/admin/social-posts/" + saved}>
          Open saved draft →
        </Link>
      ) : clip.blob.size > 3900000 ? (
        <p>Over the draft upload limit. Shorten the journey to save it here.</p>
      ) : (
        <>
          <label className="block">
            Post caption
            <textarea
              className={input}
              disabled={!!busy}
              maxLength={2000}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            <input
              type="checkbox"
              disabled={!!busy}
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />{" "}
            I have permission for everyone shown, including guardian consent for
            minors, and rights to the music. Saving uploads this video to a
            public URL. It won’t post to social channels.
          </label>
          <button
            className={primary}
            disabled={!consent || !!busy}
            onClick={save}
          >
            Save reel draft
          </button>
        </>
      )}
    </>
  );
}
