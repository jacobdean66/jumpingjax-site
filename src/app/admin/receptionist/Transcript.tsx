"use client";
import { useEffect, useState } from "react";
type Line = {
  role: "caller" | "assistant";
  text: string;
  delivery: string;
  occurredAt: number;
};
type Conversation = { events: Line[]; expiresAt?: number };
const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "America/New_York",
});
export function Transcript({ id }: { id: string }) {
  const [result, set] = useState<Conversation | null | "error">(null);
  const [attempt, retry] = useState(0);
  const [full, expand] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await fetch("/api/admin/receptionist/conversation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
          cache: "no-store",
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const data: Conversation = await r.json();
        if (controller.signal.aborted) return;
        if (!Array.isArray(data.events)) throw Error();
        if (data.expiresAt) {
          const left = data.expiresAt - Date.now();
          if (left <= 0) {
            set({ events: [] });
            return;
          }
          timer = setTimeout(() => set({ events: [] }), left);
        }
        set(data);
      } catch {
        if (!controller.signal.aborted) set("error");
      }
    };
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, attempt]);
  const events = result && result !== "error" ? result.events : [];
  return (
    <section className="call-text" aria-label="Call transcript">
      <div className="line">
        <h3>Call transcript</h3>
        <button
          type="button"
          disabled={!result}
          onClick={() => {
            set(null);
            retry((n) => n + 1);
          }}
        >
          {result === "error" ? "Retry" : "Refresh transcript"}
        </button>
      </div>
      {!result ? (
        <p role="status">Loading conversation…</p>
      ) : result === "error" ? (
        <p role="alert">Couldn’t load the transcript. Try again.</p>
      ) : !events.length ? (
        <p>
          No saved dialogue is available for this call. It may have expired or
          never been saved.
        </p>
      ) : (
        <>
          <small>
            Owner only · Eastern time · Speech recognition can make mistakes.
          </small>
          {events.slice(0, full ? undefined : 4).map((e, i) => (
            <div className={e.role === "caller" ? "caller" : "jax"} key={i}>
              <strong>{e.role === "caller" ? "Caller" : "Jax"}</strong>{" "}
              <time>{clock.format(e.occurredAt)}</time>
              {e.delivery === "interrupted"
                ? " · Interrupted"
                : e.delivery === "sent"
                  ? " · Sent"
                  : ""}
              <div>{e.text}</div>
            </div>
          ))}
          {events.length > 4 && (
            <button
              type="button"
              aria-expanded={full}
              onClick={() => expand(!full)}
            >
              {full
                ? "Show fewer messages"
                : "Show all " + events.length + " messages"}
            </button>
          )}
          {result.expiresAt && (
            <small>
              Available until{" "}
              {new Date(result.expiresAt).toLocaleString("en-US", {
                timeZone: "America/New_York",
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
              ET
            </small>
          )}
        </>
      )}
    </section>
  );
}
export function PastTranscript({ id }: { id: string }) {
  const [open, show] = useState(false);
  return open ? (
    <Transcript key={id} id={id} />
  ) : (
    <button type="button" onClick={() => show(true)}>
      Read transcript
    </button>
  );
}
