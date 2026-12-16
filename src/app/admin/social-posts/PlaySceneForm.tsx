"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { cartoonTag } from "@/lib/social-posts/scene-ideas";
import { reviseScenePrompt } from "@/lib/social-posts/scene-correction";
import { buildPlayScene, type SceneSource } from "@/lib/social-posts/play-scene";

export default function PlaySceneForm({ sources, token, preferModal }: { preferModal?:boolean; sources: SceneSource[]; token: string }) {
  const router = useRouter();
  const [index, select] = useState(0);
  const [preset, setPreset] = useState("Birthday party");
  const [custom, setCustom] = useState("");
  const theme = preset || custom;
  const [cartoon, setCartoon] = useState(!preferModal);
  const [promotion, setPromotion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const source = sources[index];
  if (!source) return <p>No play photos available.</p>;
  const { motion, ...draft } = buildPlayScene(source, theme, promotion);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !theme.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/social-posts", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, prompt: reviseScenePrompt(draft.prompt, cartoon ? cartoonTag : ""), token }),
      });
      const data = await response.json();
      if (!response.ok || !data.post?.id) throw new Error(data.error || "Check your draft library before retrying.");
      router.push("/admin/social-posts/" + data.post.id + (preferModal ? "?engine=modal" : token ? "?token=" + encodeURIComponent(token) : ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the video draft.");
      setBusy(false);
    }
  }

  return <form onSubmit={save} className="rounded-2xl border border-violet-200 bg-white p-3 text-slate-900">
    <h2 className="text-xl font-black">Make a video from a photo</h2>
    <p className="mt-1 text-sm">Five-second Reel · Review the image before animating.</p>
    <fieldset disabled={busy} className="mt-2 grid min-w-0 gap-2 sm:grid-cols-[14rem_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={source.url} alt={source.title} className="sp-source-preview w-full rounded-xl bg-slate-50 object-contain" />
      <div className="grid min-w-0 gap-1 text-sm">
        <label>Facility or inflatable
          <select className="block min-h-11 w-full rounded-lg border p-2" value={index} onChange={e => select(Number(e.target.value))}>
            {sources.map((s, i) => <option key={s.url} value={i}>{s.title}</option>)}
          </select>
        </label>
        <label>Promotion theme
          <select value={preset} onChange={e => setPreset(e.target.value)} className="block min-h-11 w-full rounded-lg border p-2">
            {["Birthday party", "Winter wonderland", "School field day", "Neighborhood cookout", "Neon arcade", "Tropical luau", "Space adventure"].map(t => <option key={t}>{t}</option>)}
            <option value="">Custom theme…</option>
          </select>
        </label>
        {!preset && <label>Custom theme
          <input required maxLength={80} value={custom} onChange={e => setCustom(e.target.value)}
            placeholder="Type your own theme" className="block min-h-11 w-full rounded-lg border p-2" />
        </label>}
        <div role="group" aria-label="Animation style" className="mt-1 grid grid-cols-2 gap-1">
          <button type="button" className="sp-choice" aria-pressed={cartoon} onClick={() => setCartoon(true)}>Cartoon</button>
          <button type="button" className="sp-choice" aria-pressed={!cartoon} onClick={() => setCartoon(false)}>Realistic</button>
        </div>
        <details><summary className="min-h-11 cursor-pointer py-3">Caption &amp; promotion</summary><label>Promotional caption (optional)
          <textarea rows={2} maxLength={700} value={promotion} onChange={e => setPromotion(e.target.value)} className="block min-h-11 w-full rounded-lg border p-2" placeholder="Add your offer or use the suggested caption" />
        </label>
          <p className="whitespace-pre-line break-words text-sm">{draft.caption}</p>
        </details>
      </div>
    </fieldset>
    {source.category === "facility" ? <p className="mb-2 text-xs">Real room locked · Only people on the mats change.</p> : <details className="my-3 text-sm"><summary className="min-h-11 py-3">Preview the scene plan</summary><p>{cartoon ? "Cartoon · Original inflatable design in a themed setting." : motion}</p></details>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy || !theme.trim()} className="rounded-full bg-violet-700 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Create video draft · free"}</button>
    <p className="mt-2 text-xs">{source.category === "facility" && cartoon ? "Facility cartoons are free. Nothing auto-posts." : "Image and video renders cost credits. Nothing auto-posts."}</p>
  </form>;
}
