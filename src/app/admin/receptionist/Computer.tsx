"use client";
import { useEffect, useRef, useState } from "react";
import { useBrowserFeature } from "./Work";
import Image from "next/image";
import { directory } from "@/lib/receptionist/desk/pages";
import {
  allowed,
  type Decision,
  type View,
} from "@/lib/receptionist/desk/assist";
import { pageView } from "./controlled-page";

interface Desktop extends EventTarget {
  postMessage: (v: unknown) => void;
}
function bridge() {
  return (window as unknown as { chrome?: { webview?: Desktop } }).chrome
    ?.webview;
}
const pages = directory("owner").filter(
  (p) =>
    !/^\/admin\/(?:receptionist|agents|security|account|staff)(?:\/|$)/.test(
      p.href,
    ),
);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export function Computer() {
  const windows = useBrowserFeature(() =>
    /Windows NT/i.test(navigator.userAgent),
  );
  const [page, select] = useState("/admin/inventory"),
    [url, open] = useState(""),
    [goal, type] = useState(""),
    [busy, lock] = useState(false),
    [status, tell] = useState(""),
    [proposal, offer] = useState(""),
    [native, show] = useState<View | null>(null);
  const frame = useRef<HTMLIFrameElement>(null),
    panel = useRef<HTMLDetailsElement>(null),
    generation = useRef(0),
    pending = useRef<null | (() => Promise<void>)>(null),
    controller = useRef<AbortController | null>(null);
  const last = useRef<string[]>([]);
  function cancel() {
    generation.current++;
    controller.current?.abort();
    pending.current = null;
    offer("");
    lock(false);
  }
  function stop() {
    cancel();
    open("");
    show(null);
    last.current = [];
    tell("");
    bridge()?.postMessage({ kind: "stop" });
  }
  useEffect(() => {
    const version = generation;
    const host = bridge();
    function receive(event: Event) {
      const data = (event as MessageEvent).data;
      if (data?.kind === "stop") {
        cancel();
        show(null);
        tell("Window disconnected.");
        return;
      }
      if (data?.kind === "error") {
        cancel();
        show(null);
        tell("Window changed or action cancelled. Share it again to continue.");
        return;
      }
      if (
        data?.kind !== "snapshot" ||
        !data.ticket ||
        !Array.isArray(data.controls)
      )
        return;
      cancel();
      open("");
      show(data);
      tell("Review this window before asking Jax.");
      if (panel.current) {
        panel.current.open = true;
        panel.current.scrollIntoView({ block: "start" });
      }
    }
    host?.addEventListener("message", receive);
    return () => {
      host?.removeEventListener("message", receive);
      controller.current?.abort();
      version.current++;
    };
  }, []);
  async function plan(previous: string[] = []) {
    cancel();
    const id = generation.current;
    lock(true);
    tell(previous.length ? "Checking the result…" : "Reading this view…");
    try {
      if (previous.length) await wait(1100);
      if (id !== generation.current) return;
      const source = native
        ? null
        : frame.current
          ? pageView(frame.current)
          : null;
      const view = native ?? source?.view;
      if (!view) throw Error("Choose a window or open a page first.");
      const abort = new AbortController();
      controller.current = abort;
      const r = await fetch("/api/admin/receptionist/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: abort.signal,
        body: JSON.stringify({
          goal: goal.trim(),
          previous,
          context: view.context,
          controls: view.controls,
          image: view.image,
        }),
      });
      const result: Decision & { error?: string } = await r.json();
      if (generation.current !== id) return;
      if (!r.ok) throw Error(result.error || "Jax could not review this view.");
      tell(result.answer);
      const step = result.step;
      if (!step) return;
      const c = view.controls[step.index - 1];
      if (!allowed(c, step.value))
        throw Error("No matching control. Refresh and retry.");
      const label = [
        c.verb,
        c.label,
        c.verb === "fill" || step.value ? JSON.stringify(step.value) : "",
      ]
        .join(" ")
        .trim();
      if (
        previous.length >= 8 ||
        (!c.verb.startsWith("scroll") &&
          previous.at(-1) === label.slice(0, 200))
      ) {
        tell(
          "Jax stopped to avoid repeating an action. Check the current window.",
        );
        return;
      }
      offer(label);
      pending.current = async () => {
        if (generation.current !== id) return;
        cancel();
        try {
          if (native) {
            const host = bridge();
            if (!host) throw Error("Reopen the Windows companion.");
            host.postMessage({ kind: "apply", ticket: view.ticket, ...step });
            show(null);
            tell(
              "Confirm in the Windows companion. Review the refreshed window after the action.",
            );
            return;
          }
          if (!source) throw Error("Page closed.");
          source.apply(step);
          last.current = [...previous, label.slice(0, 200)];
          await plan(last.current);
        } catch (e) {
          tell((e as Error).message);
        }
      };
    } catch (e) {
      if (id === generation.current) tell((e as Error).message);
    } finally {
      if (id === generation.current) lock(false);
    }
  }
  return (
    <details
      className="work-box jax-computer"
      ref={panel}
      onToggle={(e) => {
        if (!e.currentTarget.open) stop();
      }}
    >
      <summary>Computer control</summary>
      <p>
        Open a Jumping Jax page here, then ask Jax to look or make an edit. You
        approve each step.{" "}
        {windows && "Use the Windows companion to share other apps."}
      </p>
      {!native && (
        <div className="line">
          <select
            aria-label="Page to control"
            value={page}
            onChange={(e) => {
              stop();
              select(e.target.value);
            }}
          >
            {pages.map((p) => (
              <option key={p.href} value={p.href}>
                {p.group} · {p.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              stop();
              open(page);
              tell("Opening page…");
              requestAnimationFrame(() =>
                frame.current?.scrollIntoView({ block: "center" }),
              );
              if (url === page && frame.current) frame.current.src = page;
            }}
          >
            Open page
          </button>
        </div>
      )}
      {windows && (
        <a className="jax-download" href="/Jax-Windows.zip" download>
          Download Windows companion (x64)
        </a>
      )}
      {(url || native) && (
        <>
          <button className="jax-stop" onClick={stop}>
            Stop control
          </button>
          {native?.image && (
            <Image
              unoptimized
              width={800}
              height={500}
              src={native.image}
              alt="Selected window preview"
            />
          )}
          {url && (
            <iframe
              ref={frame}
              title="Controlled site page"
              src={url}
              sandbox="allow-scripts allow-same-origin allow-forms allow-modals"
              onLoad={() => {
                if (!busy && !pending.current) tell("");
                if (pending.current) {
                  cancel();
                  tell("Page changed. Ask again for the current controls.");
                }
              }}
            />
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              last.current = [];
              void plan();
            }}
          >
            <textarea
              aria-label="Computer task"
              rows={2}
              placeholder="Find the blue slide and open its editor"
              maxLength={650}
              value={goal}
              onChange={(e) => {
                cancel();
                type(e.target.value);
                tell("");
              }}
            />
            <button className="primary" disabled={busy || !goal.trim()}>
              Ask about this view
            </button>
          </form>
        </>
      )}
      <p role="status">{status}</p>
      {proposal && (
        <div className="sol-item">
          <strong>{proposal}</strong>
          <div className="line">
            <button
              className="primary"
              onClick={() => void pending.current?.()}
            >
              {native ? "Review on Windows" : "Apply and check"}
            </button>
            <button
              onClick={() => {
                cancel();
                tell("Cancelled.");
              }}
            >
              Cancel step
            </button>
          </div>
        </div>
      )}
    </details>
  );
}
