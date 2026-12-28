"use client";
import { useState } from "react";
import { characterName, distinctCharacters, castSchema } from "@/lib/facility-parties/invitations/cast";

export type CastList = {
  names: string[];
  sources: { url: string; title: string }[];
  selected: string[];
};

export function InvitationCast({ cast, change, disabled, theme, closeLabel }: {
  theme?: string;
  closeLabel?: string;
  cast: CastList;
  change: (next: CastList | null) => void;
  disabled: boolean;
}) {
  const [extra, setExtra] = useState("");
  const names = distinctCharacters(extra.split(","));
  const added = distinctCharacters([...cast.names, ...names]);
  const valid = names.length > 0 && names.every(name => characterName.safeParse(name).success) && castSchema.safeParse(added).success;
  return <fieldset disabled={disabled} className="my-3 min-w-0 rounded-xl bg-white p-2 text-base text-slate-950">
    <legend className="rounded-lg bg-white px-2 font-bold">{theme || "Characters"} · {cast.selected.length} selected</legend>
    {cast.sources.length ? <details>
      <summary>Cast sources</summary>
      {cast.sources.map(source => <a key={source.url} className="block break-words underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>)}
    </details> : cast.names.length > 0 && <p>These are suggestions. Choose only the names you want.</p>}
    {cast.selected.length > 5 && <p>Smaller groups are easier to see in the picture.</p>}
    <div className="my-2 flex flex-wrap gap-3 font-bold text-indigo-800">
      <button type="button" onClick={() => change({...cast, selected: cast.names})}>Select all</button>
      <button type="button" onClick={() => change({...cast, selected: []})}>Clear selection</button>
      {closeLabel !== "" && <button type="button" onClick={() => change(null)}>{closeLabel || "Close cast"}</button>}
    </div>
    <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr))]">
      {cast.names.map(name => <label key={name} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 p-2 font-semibold [overflow-wrap:anywhere] ${cast.selected.includes(name) ? "border-sky-700 bg-sky-50 text-sky-950" : "border-slate-200 bg-white"}`}>
        <input className="size-5 shrink-0 accent-sky-800" type="checkbox" checked={cast.selected.includes(name)} onChange={event => change({...cast,
          selected: event.target.checked ? [...cast.selected, name] : cast.selected.filter(item => item !== name)
        })} />{name}
      </label>)}
    </div>
    <details open={!cast.names.length || undefined}><summary className="cursor-pointer py-3 font-bold text-sky-800">Add a missing name</summary>
    <label className="block">Separate names with commas
      <input className="mt-1 block w-full rounded-lg border p-2 text-base" value={extra} maxLength={3000}
        onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
        onChange={e => setExtra(e.target.value)} />
    </label>
    {extra.trim() && !valid && <p role="alert">Use short character names, up to 150 names and 3,000 characters in total.</p>}
    <button className="mt-2 font-bold text-indigo-800 disabled:opacity-50" type="button" disabled={!valid} onClick={() => {
      change({...cast, names: added, selected: distinctCharacters([...cast.selected, ...names])});
      setExtra("");
    }}>Add names</button></details>
  </fieldset>;
}
