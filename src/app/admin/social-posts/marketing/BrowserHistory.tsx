"use client";
import { useState, useRef, useEffect } from "react";
import { api } from "./api";

const origin = "https://ai-video-app-orcin.vercel.app";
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
  return data;
}
export default function BrowserHistory({
  refresh,
}: {
  refresh: () => Promise<unknown>;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [rows, set] = useState<Row[]>([]),
    [busy, working] = useState(false),
    [message, tell] = useState("");
  useEffect(() => {
    function receive(e: MessageEvent) {
      if (
        e.origin !== origin ||
        !frame.current ||
        e.source !== frame.current.contentWindow ||
        e.data?.type !== "jjx-ad-history"
      )
        return;
      try {
        set(parse(e.data.rows));
        tell("");
      } catch {
        tell("Could not read the previous ads.");
      }
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, []);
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
      <summary>Recover from this browser</summary>
      <p>
        Use the device and browser where you made the ad. Up to five recent
        prompts may be available. Expired video links cannot restore footage.
      </p>
      {!rows.length && !busy && (
        <iframe
          ref={frame}
          loading="lazy"
          title="Previous AI Ads"
          src={origin + "/history"}
          style={{ width: "100%", border: 0, height: 155 }}
        />
      )}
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
      <p>
        If the list is empty,{" "}
        <a href={origin + "/history"} target="_blank" rel="noopener noreferrer">
          open the original site
        </a>{" "}
        to download your history. Keep that file private.
      </p>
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
