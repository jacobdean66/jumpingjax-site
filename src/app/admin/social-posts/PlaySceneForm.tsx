"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { buildPlayScene, type SceneSource } from "@/lib/social-posts/play-scene";

export default function PlaySceneForm({ sources, token }: { sources: SceneSource[]; token: string }) {
  const router = useRouter();
  const [index, select] = useState(0);
  const [preset, setPreset] = useState("Birthday party");
  const [custom, setCustom] = useState("");
  const theme = preset || custom;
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
        body: JSON.stringify({ ...draft, token }),
      });
      const data = await response.json();
      if (!response.ok || !data.post?.id) throw new Error(data.error || "Check your draft library before retrying.");
      router.push("/admin/social-posts/" + data.post.id + (token ? "?token=" + encodeURIComponent(token) : ""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the video draft.");
      setBusy(false);
    }
  }

  return <form onSubmit={save} className="mt-5 rounded-2xl border border-violet-200 bg-white p-5 text-slate-900">
    <h2 className="text-xl font-black">Make a video from a photo</h2>
    <p className="mt-1 text-sm">Pick the scene for a five-second Reel. Review the generated first frame before animating it.</p>
    <fieldset disabled={busy} className="mt-4 grid min-w-0 gap-4 sm:grid-cols-[14rem_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={source.url} alt={source.title} className="h-52 w-full rounded-xl bg-slate-50 object-contain" />
      <div className="grid min-w-0 gap-3 text-sm">
        <label>Facility or inflatable
          <select className="mt-1 block w-full rounded-lg border p-3" value={index} onChange={e => select(Number(e.target.value))}>
            {sources.map((s, i) => <option key={s.url} value={i}>{s.title}</option>)}
          </select>
        </label>
        <label>Promotion theme
          <select value={preset} onChange={e => setPreset(e.target.value)} className="mt-1 block w-full rounded-lg border p-3">
            {["Birthday party", "Winter wonderland", "School field day", "Neighborhood cookout", "Neon arcade", "Tropical luau", "Space adventure"].map(t => <option key={t}>{t}</option>)}
            <option value="">Custom theme…</option>
          </select>
        </label>
        {!preset && <label>Custom theme
          <input required maxLength={80} value={custom} onChange={e => setCustom(e.target.value)}
            placeholder="Type your own theme" className="mt-1 block w-full rounded-lg border p-3" />
        </label>}
        <label>Promotional caption (optional)
          <textarea rows={2} maxLength={700} value={promotion} onChange={e => setPromotion(e.target.value)} className="mt-1 block w-full rounded-lg border p-3" placeholder="Add your offer or use the suggested caption" />
        </label>
      </div>
    </fieldset>
    <p className="mt-3 whitespace-pre-line break-words rounded-xl bg-slate-50 p-3 text-sm">{draft.caption}</p>
    {source.category === "facility" ? <p className="my-3 text-sm">The real room stays fixed. Choose the group and their actions on the mats after saving.</p> : <details className="my-3 text-sm"><summary className="min-h-11 py-3">Preview the scene plan</summary><p>{draft.prompt}</p><p className="mt-2">{motion}</p></details>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy || !theme.trim()} className="rounded-full bg-violet-700 px-5 py-3 font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Save video draft and review scene"}</button>
    <p className="mt-2 text-xs">Saving is free. Image and video renders are separate paid actions. Nothing posts automatically.</p>
  </form>;
}
