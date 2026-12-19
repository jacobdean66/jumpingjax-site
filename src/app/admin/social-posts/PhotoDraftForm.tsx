"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { photoDrafts } from "@/lib/social-posts/photo-drafts";

export default function PhotoDraftForm({ options, token }: { options: typeof photoDrafts; token: string }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const item = options[index];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const caption = String(new FormData(event.currentTarget).get("caption") ?? "").trim();
    if (!caption) return setError("Add a caption before saving.");
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/social-posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token, title: item.title, caption, business_focus: item.focus,
          prompt: "Use the original Jumping Jax photo for " + item.title,
          media_type: "image", media_url: item.image, source_image_url: item.image,
          platforms: ["facebook"], post_placement: "feed",
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.post?.id) throw new Error(data.error || "Check the draft library before retrying.");
      router.push("/admin/social-posts/" + data.post.id + (token ? "?token=" + encodeURIComponent(token) : ""));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Check the draft library before retrying.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900">
      <h2 className="text-xl font-black">Facebook photo draft</h2>
      <p className="mb-4 text-sm">Use a website photo and edit the caption. No AI charges. Saving leaves the post unpublished.</p>
      <fieldset disabled={saving} className="grid min-w-0 gap-4 sm:grid-cols-[12rem_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.image} alt={item.title} className="h-48 w-full object-contain" />
        <div className="grid min-w-0 gap-3">
          <select aria-label="Choose an offer" className="w-full rounded-lg border p-2" value={index}
            onChange={e => { setIndex(Number(e.target.value)); setError(""); }}>
            {options.map((o, i) => <option key={o.image} value={i}>{o.title}</option>)}
          </select>
          {options.map((o, i) => (
            <textarea key={o.image} hidden={i !== index} disabled={i !== index} name="caption"
              aria-label="Facebook caption" className="w-full rounded-lg border p-3" rows={6} required defaultValue={o.caption} />
          ))}
          {error && <p role="alert" className="text-red-800">{error}</p>}
          <button className="rounded-full bg-violet-700 p-3 font-bold text-white" type="submit">
            {saving ? "Saving…" : "Save photo draft for review"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
