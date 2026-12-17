"use client";
import { useEffect, useRef, useState } from "react";
import { Camera, Plus, WandSparkles, ArrowRight, Check, X } from "lucide-react";
import {
  ages,
  defaultPerson,
  endings,
  facial,
  hair,
  plan,
  storySchema,
  type Person,
  type Story,
} from "@/lib/social-posts/auto-journey";
import { prepare, type Shot } from "../engine";
import { generatePair, generateScene } from "../cinematic";
import Journey from "../Journey";

const field =
  "mt-1 block w-full min-w-0 rounded-xl border border-slate-600 bg-slate-950 p-3 text-base";
const panel =
  "min-w-0 rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6";
const examples = {
  Person: "Reunited with my sister at a family picnic",
  Place: "A lighthouse on the coast of Maine",
  Event: "Our granddaughter’s graduation in spring",
  Theme: "A moon garden filled with glowing flowers",
};
type Portrait = { key: string; file?: File; appearance: Person };
function newPortrait(key: string): Portrait {
  return { key, appearance: { ...defaultPerson } };
}
function PortraitCard({
  row,
  index,
  update,
  remove,
}: {
  row: Portrait;
  index: number;
  update: (p: Portrait) => void;
  remove: () => void;
}) {
  const photo = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!row.file || !photo.current) return;
    const url = URL.createObjectURL(row.file);
    photo.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [row.file]);
  const change = (patch: Partial<Person>) =>
    update({ ...row, appearance: { ...row.appearance, ...patch } });
  const p = row.appearance;
  return (
    <div className="rounded-2xl border border-slate-700 p-3">
      <div className="flex items-center gap-3">
        <label className="relative flex h-24 w-20 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-teal-300 bg-slate-950 focus-within:ring-2">
          {row.file ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={photo}
              alt={"Portrait " + (index + 1)}
              className="h-full w-full object-cover"
            />
          ) : (
            <Camera aria-hidden />
          )}
          <input
            aria-label={"Portrait " + (index + 1)}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="absolute inset-0 w-full cursor-pointer opacity-0"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) update({ ...row, file });
              e.target.value = "";
            }}
          />
        </label>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold">
            {index === 0 ? "Starting photo" : "Person " + (index + 1)}
          </h3>
          <p className="truncate text-sm text-teal-200">
            {row.file?.name || "Tap the camera to add a portrait"}
          </p>
          <p className="text-sm">
            {p.age} · {p.hair}
          </p>
        </div>
        {index > 0 && (
          <button
            type="button"
            className="p-3"
            aria-label={"Remove person " + (index + 1)}
            onClick={remove}
          >
            <X size={18} />
          </button>
        )}
      </div>
      <details open={index === 0}>
        <summary className="mt-2 cursor-pointer py-2 font-semibold text-teal-200">
          Appearance over time
        </summary>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <label>
            Aging
            <select
              className={field}
              value={p.age}
              onChange={(e) => change({ age: e.target.value as Person["age"] })}
            >
              {ages.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            Hair
            <select
              className={field}
              value={p.hair}
              onChange={(e) =>
                change({ hair: e.target.value as Person["hair"] })
              }
            >
              {hair.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label>
            Final hair color
            <input
              className={field}
              maxLength={40}
              placeholder="Auto, silver, auburn…"
              value={p.color}
              onChange={(e) => change({ color: e.target.value })}
            />
          </label>
          <label>
            Facial details
            <select
              className={field}
              value={p.face}
              onChange={(e) =>
                change({ face: e.target.value as Person["face"] })
              }
            >
              {facial.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            Other changes
            <input
              className={field}
              maxLength={140}
              placeholder="Freckles, smile lines, a velvet jacket…"
              value={p.notes}
              onChange={(e) => change({ notes: e.target.value })}
            />
          </label>
        </div>
      </details>
    </div>
  );
}

type Result = { shots: Shot[]; seconds: number; clip: Blob | null };
export default function AutoJourney() {
  const [portraits, setPortraits] = useState<Portrait[]>([
    newPortrait("first"),
  ]);
  const [duration, setDuration] = useState("15"),
    [years, setYears] = useState("30");
  const [kind, setKind] = useState<Story["kind"]>("Event"),
    [destination, setDestination] = useState("");
  const [showFaces, setShowFaces] = useState(true),
    [meet, setMeet] = useState(false),
    [cinematic, setCinematic] = useState(true);
  const [consent, setConsent] = useState(false),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null),
    [frames, setFrames] = useState<string[]>([]);
  const controller = useRef<AbortController | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const story: Story = {
    duration: Number(duration),
    years: Number(years),
    people: portraits.map((p) => p.appearance),
    showFaces,
    meetAtEnd: portraits.length > 1 && meet,
    kind,
    destination,
    cinematic,
  };
  const timing = plan(story);
  const valid =
    years !== "" &&
    storySchema.safeParse(story).success &&
    portraits.every((p) => p.file && p.file.size <= 16000000);
  async function build() {
    if (!valid || !consent || controller.current) return;
    const job = new AbortController();
    controller.current = job;
    const signal = job.signal;
    const shots: Shot[] = [];
    setConsent(false);
    setFrames([]);
    setError("");
    setBusy("Preparing portraits");
    let clip: Blob | null = null;
    try {
      const { videoCodec, encode } = await import("./encode");
      await videoCodec();
      const refs: Shot[] = [];
      for (const p of portraits) {
        refs.push(await prepare(p.file!, !cinematic && portraits.length === 1));
        signal.throwIfAborted();
      }
      shots.push(refs[0]);
      setFrames([refs[0].thumb]);
      for (const [i, step] of timing.steps.entries()) {
        signal.throwIfAborted();
        const label = "Scene " + (i + 1) + " of " + timing.steps.length;
        setBusy(label);
        const file = await generateScene(
          refs.slice(0, step.people),
          story,
          i,
          (msg) => setBusy(label + " · " + msg),
          signal,
        );
        const shot = await prepare(file, !cinematic && step.people === 1);
        shots.push(shot);
        setFrames(shots.map((s) => s.thumb));
      }
      if (cinematic) {
        for (let i = 0; i < shots.length - 1; i++) {
          signal.throwIfAborted();
          const label = "Motion " + (i + 1) + " of " + timing.steps.length;
          setBusy(label);
          const video = await generatePair(
            shots[i],
            shots[i + 1],
            (msg) => setBusy(label + " · " + msg),
            signal,
            true,
          );
          shots[i].cinematic = { video, end: shots[i + 1].id };
        }
      }
      signal.throwIfAborted();
      setBusy("Recording · keep this tab visible");
      clip = await encode(canvas.current!, shots, story.duration, signal, (n) =>
        setBusy("Recording · " + n + "%"),
      );
    } catch (e) {
      setError(
        (signal.aborted
          ? "Stopped."
          : e instanceof Error
            ? e.message
            : "Could not complete the journey.") +
          " Completed scenes are kept. Submitted jobs may still be billed. No automatic retries.",
      );
    } finally {
      controller.current = null;
      setBusy("");
      if (shots.length >= 2)
        setResult({ shots, seconds: timing.seconds, clip });
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }
  if (result)
    return (
      <div>
        <button
          className="mb-4 rounded-xl border px-4 py-2"
          onClick={() => {
            if (
              window.confirm(
                "Leave this result and return to setup? Download your video first to keep it.",
              )
            ) {
              setResult(null);
              setFrames([]);
              setError("");
            }
          }}
        >
          Edit setup
        </button>
        {error && (
          <p role="alert" className="mb-3 text-amber-300">
            {error}
          </p>
        )}
        <Journey initial={result} />
      </div>
    );
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-12">
      <header>
        <h1 className="text-3xl font-black tracking-tight">Auto Journey</h1>
        <p className="mt-2 max-w-2xl">
          Choose who’s in the story and where it ends. AI imagines the moments
          in between.
        </p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <fieldset
          disabled={!!busy}
          className="min-w-0 space-y-4"
          onChange={() => setConsent(false)}
        >
          <section className={panel + " space-y-3"}>
            <h2 className="text-lg font-bold">1 · People</h2>
            <p className="text-sm">
              One clear portrait per person. JPEG, PNG or WebP up to 16 MB.
              Leave appearance on “Surprise me” for automatic changes.
            </p>
            {portraits.map((row, i) => (
              <PortraitCard
                key={row.key}
                row={row}
                index={i}
                update={(p) =>
                  setPortraits(
                    portraits.map((x) => (x.key === row.key ? p : x)),
                  )
                }
                remove={() => {
                  setConsent(false);
                  setPortraits(portraits.filter((p) => p.key !== row.key));
                }}
              />
            ))}
            {portraits.length < 3 && (
              <button
                type="button"
                className="flex min-h-11 items-center gap-2 rounded-xl border border-teal-400 px-4 font-bold text-teal-200"
                onClick={() => {
                  setConsent(false);
                  setPortraits([
                    ...portraits,
                    newPortrait(crypto.randomUUID()),
                  ]);
                }}
              >
                <Plus size={16} />
                Add person
              </button>
            )}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={showFaces}
                onChange={(e) => setShowFaces(e.target.checked)}
              />
              Show faces clearly
            </label>
            {portraits.length > 1 && (
              <label className="block">
                When do the others join?
                <select
                  className={field}
                  value={meet ? "end" : "early"}
                  onChange={(e) => setMeet(e.target.value === "end")}
                >
                  <option value="early">After the opening photo</option>
                  <option value="end">At the destination</option>
                </select>
              </label>
            )}
          </section>
          <section className={panel + " space-y-4"}>
            <h2 className="text-lg font-bold">2 · Time and destination</h2>
            <div className="grid grid-cols-2 gap-3">
              <label>
                Video seconds
                <input
                  className={field}
                  type="number"
                  min={3}
                  max={30}
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                />
                <small>3–30 seconds</small>
              </label>
              <label>
                Years passing
                <input
                  className={field}
                  type="number"
                  min={0}
                  max={80}
                  value={years}
                  onChange={(e) => setYears(e.target.value)}
                />
                <small>0–80 years</small>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {endings.map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={kind === option}
                  className={
                    "rounded-xl border px-2 py-3 text-sm font-bold " +
                    (kind === option
                      ? "border-teal-300 bg-teal-950 text-teal-200"
                      : "border-slate-600")
                  }
                  onClick={() => {
                    setKind(option);
                    setConsent(false);
                  }}
                >
                  {option}
                </button>
              ))}
            </div>
            <label className="block">
              Where should the story end?
              <textarea
                rows={3}
                className={field}
                placeholder={examples[kind]}
                maxLength={240}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              />
            </label>
            {kind === "Person" && (
              <p className="text-sm text-teal-200">
                For a specific person, add their portrait above and choose “At
                the destination”.
              </p>
            )}
          </section>
        </fieldset>
        <aside className={panel + " space-y-4 lg:sticky lg:top-4"}>
          <h2 className="text-lg font-bold">Your timeline</h2>
          <div className="flex items-center gap-2 text-sm">
            <span>Today</span>
            <ArrowRight size={16} />
            <span className="break-words">
              {destination.trim() || "Your destination"}
            </span>
          </div>
          <ol className="space-y-2 border-l border-teal-500 pl-3 text-sm">
            {timing.steps.map((step) => (
              <li key={step.number} className="flex justify-between gap-2">
                <strong>
                  {step.number === timing.steps.length
                    ? "Arrival"
                    : "Scene " + step.number}
                </strong>
                <span>
                  +{step.year} yr · {step.people}{" "}
                  {step.people === 1 ? "person" : "people"}
                </span>
              </li>
            ))}
          </ol>
          <label className="block">
            Motion
            <select
              className={field}
              disabled={!!busy}
              value={cinematic ? "ai" : "local"}
              onChange={(e) => {
                setCinematic(e.target.value === "ai");
                setConsent(false);
              }}
            >
              <option value="ai">Cinematic AI</option>
              <option value="local">Local morph or dissolve</option>
            </select>
          </label>
          <p className="text-sm">
            {timing.steps.length} generated scenes
            {cinematic
              ? " + " + timing.steps.length + " AI clips"
              : " + local motion"}{" "}
            · <strong>~${timing.price}</strong>
          </p>
          <p className="text-sm">
            Aging is imagined. Faces may vary. Use private individuals with
            permission. Images and directions go to Replicate for generation.
            Nothing posts automatically.
          </p>
          <label className="block text-sm">
            <input
              type="checkbox"
              disabled={!!busy}
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />{" "}
            I approve this paid sequence and have permission for everyone shown,
            including guardian consent for minors.
          </label>
          {busy ? (
            <div className="space-y-3">
              <p role="status" className="text-teal-200">
                {busy}
              </p>
              <div className="flex gap-1">
                {frames.map((src, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={i}
                    className="w-1/6 rounded-lg"
                    src={src}
                    alt={"Scene " + i}
                  />
                ))}
              </div>
              <button
                className="rounded-xl border p-3"
                onClick={() => controller.current?.abort()}
              >
                Stop remaining work
              </button>
            </div>
          ) : (
            <button
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal-300 px-3 py-3 font-black text-slate-950 disabled:opacity-50"
              disabled={!valid || !consent}
              onClick={build}
            >
              {valid && consent ? (
                <WandSparkles size={18} />
              ) : (
                <Check size={18} />
              )}
              Create journey · ~${timing.price}
            </button>
          )}
          {!valid && (
            <p className="text-sm">
              Add all portraits, a destination and valid times to continue.
            </p>
          )}
          {error && (
            <p role="alert" className="text-amber-300">
              {error}
            </p>
          )}
          <canvas
            hidden={!busy.startsWith("Recording")}
            ref={canvas}
            width="720"
            height="1280"
            className="mx-auto max-w-44 rounded-xl"
          />
        </aside>
      </div>
    </div>
  );
}
