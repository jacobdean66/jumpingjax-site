import { useRef, useState } from "react";
import { inspect, shortlist, type Candidate } from "./album-selection";

export default function Album({
  apply,
  disabled,
}: {
  apply: (files: File[]) => Promise<void>;
  disabled: boolean;
}) {
  const [picks, setPicks] = useState<Candidate[]>([]),
    [message, setMessage] = useState(""),
    [running, setRunning] = useState(false),
    [limit, setLimit] = useState(8);
  const stop = useRef(false);
  async function scan(files: File[]) {
    if (files.length < 2 || files.length > 1000) {
      setMessage("Choose between 2 and 1,000 pictures.");
      return;
    }
    setRunning(true);
    stop.current = false;
    setPicks([]);
    const rows: Candidate[] = [];
    for (const [i, file] of files.entries()) {
      if (stop.current) {
        setRunning(false);
        setMessage("Selection cancelled.");
        return;
      }
      setMessage("Scanning " + (i + 1) + " of " + files.length);
      try {
        rows.push(await inspect(file));
      } catch {
        continue;
      }
    }
    const result = shortlist(rows, limit);
    setPicks(result);
    setRunning(false);
    setMessage(
      result.length +
        " selected. " +
        (files.length - rows.length) +
        " unreadable or oversized. " +
        result.filter((p) => p.fallback).length +
        " selected using file dates. Check the order and subject before continuing.",
    );
  }
  return (
    <details className="rounded-2xl border border-slate-500 p-3">
      <summary className="cursor-pointer font-bold">
        Auto-select from an album
      </summary>
      <p className="my-2 text-sm">
        Choose up to 1,000 pictures of one person. We compare sharpness and
        exposure, skip similar shots and spread picks across the timeline.
        Capture dates come first, then file dates. No identity matching.
      </p>
      <label>
        Maximum picks{" "}
        <select
          disabled={running}
          className="rounded-lg p-2"
          value={limit}
          onChange={(e) => {
            setLimit(Number(e.target.value));
            setPicks([]);
            setMessage("");
          }}
        >
          {[4, 6, 8, 10, 12].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <input
        aria-label="Choose album photos"
        disabled={running || disabled}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp"
        className="my-3 block w-full min-w-0"
        onChange={(e) => {
          void scan(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
      <p role="status">{message}</p>
      {running && (
        <button
          onClick={() => {
            stop.current = true;
          }}
        >
          Cancel selection
        </button>
      )}
      <div className="grid grid-cols-3 gap-2 my-3">
        {picks.map((p, i) => (
          <button
            key={i}
            title={"Remove " + p.file.name}
            onClick={() => setPicks(picks.filter((x) => x !== p))}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.thumb} alt={p.file.name} className="rounded-lg" />
            {new Date(p.time).getFullYear()} ×
          </button>
        ))}
      </div>
      {picks.length > 0 && (
        <button
          disabled={picks.length < 2 || disabled}
          className="rounded-xl border p-3"
          onClick={() => void apply(picks.map((x) => x.file))}
        >
          Replace timeline with {picks.length} picks
        </button>
      )}
    </details>
  );
}
