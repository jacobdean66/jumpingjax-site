"use client";
import { useState } from "react";
import { api } from "./api";

type Row = { id: string; prompt: string; duration: number; createdAt: string };
function parse(data: unknown): Row[] {
  if (
    !Array.isArray(data) ||
    !data.length ||
    data.length > 5 ||
    !data.every(
      (x) =>
        typeof x?.id === "string" &&
        typeof x.prompt === "string" &&
        typeof x.createdAt === "string" &&
        [5, 10].includes(x.duration),
    )
  )
    throw Error();
  return data.map(({ id, prompt, duration, createdAt }) => ({
    id, prompt, duration, createdAt,
  }));
}
export default function BrowserHistory({
  refresh,
}: {
  refresh: () => Promise<unknown>;
}) {
  const [rows, set] = useState<Row[]>([]),
    [busy, working] = useState(false),
    [message, tell] = useState("");
  async function save(row: Row) {
    if (
      !confirm(
        "Save this prompt and available media privately? Confirm you have permission to reuse them. No new render will run.",
      )
    )
      return;
    working(true);
    try {
      const result = await api({
        ...row,
        op: "history",
        consent: "private-import",
      });
      set((old) => old.filter((x) => x.id !== row.id));
      tell(
        result.missing
          ? "Prompt saved. Some original media was unavailable."
          : "Saved privately in AI Ads.",
      );
      await refresh();
    } catch {
      tell(
        "Could not confirm the import. Check your library. Importing the same record again is safe.",
      );
    } finally {
      working(false);
    }
  }
  return (
    <details>
      <summary>Import saved AI Ads</summary>
      <p>
        Choose your private history JSON file to review up to five prompts.
        Only ads you select will be saved. Expired video links cannot restore footage.
      </p>
      {rows.map((x) => (
        <article key={x.id}>
          <small>
            {new Date(x.createdAt).toLocaleDateString()} · {x.duration} seconds
          </small>
          <p style={{ overflowWrap: "anywhere" }}>{x.prompt.slice(0, 200)}</p>
          <button disabled={busy} onClick={() => save(x)}>
            Import privately
          </button>
        </article>
      ))}
      {message && <p role="status">{message}</p>}
      <label>
        Import history file
        <input
          disabled={busy}
          type="file"
          accept=".json,application/json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            set([]);
            try {
              if (file.size > 500000) throw Error();
              set(parse(JSON.parse(await file.text())));
              tell("");
            } catch {
              tell("Choose the AI Ads history JSON file.");
            }
          }}
        />
      </label>
    </details>
  );
}
