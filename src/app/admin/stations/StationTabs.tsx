"use client";

import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ExternalLink, House } from "lucide-react";
import { stationLabel, recordVisit } from "./visits";

const subscribe = () => () => {};
const ids = [0, 1] as const;
type Tab = typeof ids[number];

// The outer app owns the tabs. Inside either tab /admin is the ordinary
// dashboard, including when a client-side navigation returns there.
export function StationTabs({ initial = "home", children }: {
  initial?: "parties" | "check-in" | "home";
  children?: ReactNode;
}) {
  const topLevel = useSyncExternalStore(subscribe, () => window === window.top, () => false);
  if (!topLevel) return children ?? null;
  const start = initial === "parties" ? "/admin/facility" : initial === "check-in" ? "/admin/check-in" : "/admin";
  return <Workspace start={start} />;
}

function Workspace({ start }: { start: string }) {
  const [active, setActive] = useState<Tab>(0);
  const [both, setBoth] = useState(false);
  const [labels, setLabels] = useState([stationLabel(start), stationLabel("/admin")]);
  const frames = useRef<(HTMLIFrameElement | null)[]>([]);
  const visits = useRef<string[][]>([[], []]);

  function connect(frame: HTMLIFrameElement, id: Tab) {
    if (frames.current[id] === frame) return;
    frames.current[id] = frame;
    function observe() {
      const url = frame.contentDocument?.location;
      if (!url || url.origin !== location.origin) return;
      const label = stationLabel(url.pathname);
      setLabels(old => old[id] === label ? old : old.map((v, i) => i === id ? label : v));
      recordVisit(visits.current[id], url);
    }
    frame.addEventListener("load", observe);
    frame.addEventListener("station-visit", observe);
    frame.addEventListener("station-back", event => {
      event.preventDefault();
      const stack = visits.current[id];
      stack.pop();
      frame.contentWindow?.location.replace(stack.at(-1) ?? "/admin");
    });
    observe();
  }

  return <div className="flex h-dvh flex-col bg-slate-100">
    <nav aria-label="Admin tabs" className="flex shrink-0 items-center justify-center gap-1 bg-slate-950 p-1.5 text-white sm:gap-3 print:hidden">
      <button type="button" aria-label="Front Desk in this tab" title="Front Desk in this tab"
        onClick={() => frames.current[active]?.contentWindow?.location.assign("/admin")}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-700"><House size={20} /></button>
      {ids.map(id =>
        <button key={id} type="button" aria-pressed={active === id} aria-label={`Tab ${id + 1}, ${labels[id]}`}
          onClick={() => { if (id === 1) setBoth(true); setActive(id); }}
          className="flex min-h-11 min-w-0 max-w-60 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-bold hover:bg-slate-700 aria-pressed:bg-cyan-300 aria-pressed:text-slate-950 sm:px-5">
          <span className="shrink-0 rounded-md border border-current px-1.5 text-xs">{id + 1}</span>
          <span className="truncate">{labels[id]}</span>
        </button>)}
      <button type="button" title="Open current page separately" aria-label="Open current page separately"
        onClick={() => {
          const url = frames.current[active]?.contentDocument?.location;
          if (url?.origin === location.origin) window.open(url.href, "_blank", "noopener");
        }}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-700"><ExternalLink size={19} /></button>
    </nav>
    {ids.map(id => (id === 0 || both) &&
      <iframe key={id} title={`Tab ${id + 1}`} data-station={id} src={id === 0 ? start : "/admin"}
        ref={frame => { if (frame) connect(frame, id); }}
        hidden={active !== id} className="min-h-0 w-full flex-1 border-0" />)}
  </div>;
}
