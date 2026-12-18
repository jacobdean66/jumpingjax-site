"use client";
import { useEffect, useRef, useState } from "react";

const tracks = [
  ["pop", "Pop · Bright Side"],
  ["cinematic", "Cinematic · The Ascent"],
  ["lofi", "Lo-fi · Late Checkout"],
  ["country", "Country · County Line"],
  ["dance", "Dance · Neon Steps"],
  ["ambient", "Ambient · Blue Hour"],
];
const field =
  "mt-1 block w-full min-w-0 rounded-xl border border-slate-500 bg-slate-950 p-3 text-base";
export default function Music({
  file,
  change,
  loading,
  setLoading,
}: {
  file: File | null;
  change: (file: File | null) => void;
  loading: boolean;
  setLoading: (value: boolean) => void;
}) {
  const preview = useRef<HTMLAudioElement>(null),
    [error, setError] = useState("");
  useEffect(() => {
    if (!file || !preview.current) return;
    const url = URL.createObjectURL(file);
    preview.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const current =
    tracks.find(([, label]) => file?.name === label + ".mp3")?.[0] ??
    (file ? "custom" : "");
  async function choose(id: string) {
    setError("");
    const track = tracks.find(([key]) => key === id);
    if (!track) {
      change(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/journey-music/" + id + ".mp3", {
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok || !res.headers.get("content-type")?.startsWith("audio/"))
        throw Error();
      change(
        new File([await res.blob()], track[1] + ".mp3", { type: "audio/mpeg" }),
      );
    } catch {
      setError("Couldn’t load that track. Try again or upload music.");
    } finally {
      setLoading(false);
    }
  }
  return (
    <div className="min-w-0 space-y-2">
      <label className="block">
        Music genre
        <select
          className={field}
          disabled={loading}
          value={current}
          onChange={(e) => void choose(e.target.value)}
        >
          <option value="">No music</option>
          {tracks.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
          {current === "custom" && (
            <option value="custom">Uploaded music</option>
          )}
        </select>
      </label>
      {loading && <p role="status">Loading music…</p>}
      {file && (
        <>
          <p className="break-all text-sm">{file.name} · Loops to fit</p>
          <audio
            className="w-full"
            aria-label="Preview music"
            controls
            loop
            ref={preview}
          />
          <button
            type="button"
            className="min-h-11 underline"
            disabled={loading}
            onClick={() => change(null)}
          >
            Remove music
          </button>
        </>
      )}
      <label className="block text-sm">
        Or upload your own music
        <input
          className={field}
          type="file"
          accept="audio/*"
          disabled={loading}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.size > 16000000) {
              setError("Choose music under 16 MB.");
              return;
            }
            setError("");
            change(f);
          }}
        />
      </label>
      {error && (
        <p role="alert" className="text-amber-300">
          {error}
        </p>
      )}
    </div>
  );
}
