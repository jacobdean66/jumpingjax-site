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
  return <fieldset disabled={disabled} className="my-3 min-w-0 rounded-xl bg-white p-3 text-sm text-slate-950">
    <legend className="rounded-lg bg-white px-2 font-bold">{theme || "Characters"} · {cast.selected.length} selected</legend>
    {cast.sources.length ? <details>
      <summary>Cast sources</summary>
      {cast.sources.map(source => <a key={source.url} className="block break-words underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>)}
    </details> : cast.names.length > 0 && <p>Unverified suggestions or added names</p>}
    <p>Check for missing names. Large groups may lose detail or leave characters out.</p>
    <div className="my-2 flex flex-wrap gap-3 font-bold text-indigo-800">
      <button type="button" onClick={() => change({...cast, selected: cast.names})}>Select all</button>
      <button type="button" onClick={() => change({...cast, selected: []})}>Clear selection</button>
      <button type="button" onClick={() => change(null)}>{closeLabel || "Close cast"}</button>
    </div>
    <div className="flex max-h-52 flex-wrap gap-2 overflow-auto">
      {cast.names.map(name => <label key={name} className="flex min-h-10 items-center gap-2 rounded-lg bg-indigo-50 px-2">
        <input type="checkbox" checked={cast.selected.includes(name)} onChange={event => change({...cast,
          selected: event.target.checked ? [...cast.selected, name] : cast.selected.filter(item => item !== name)
        })} />{name}
      </label>)}
    </div>
    <label className="mt-3 block">Add names separated by commas
      <input className="mt-1 block w-full rounded-lg border p-2 text-base" value={extra} maxLength={3000}
        onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
        onChange={e => setExtra(e.target.value)} />
    </label>
    {extra.trim() && !valid && <p role="alert">Use short character names, up to 150 names and 3,000 characters in total.</p>}
    <button className="mt-2 font-bold text-indigo-800 disabled:opacity-50" type="button" disabled={!valid} onClick={() => {
      change({...cast, names: added, selected: distinctCharacters([...cast.selected, ...names])});
      setExtra("");
    }}>Add names</button>
  </fieldset>;
}
