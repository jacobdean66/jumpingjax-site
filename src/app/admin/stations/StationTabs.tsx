"use client";

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { ExternalLink, House, Plus, X } from "lucide-react";
import { stationLabel, recordVisit } from "./visits";

const subscribe = () => () => {};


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
  const [active, setActive] = useState(0);
  const [tabs, setTabs] = useState([
    { id: 0, label: stationLabel(start), loaded: true },
    { id: 1, label: "Front Desk", loaded: false },
  ]);
  const nextId = useRef(2);
  const frames = useRef(new Map<number, HTMLIFrameElement>());
  const selected = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [active, tabs.length]);

  function addTab() {
    const id = nextId.current++;
    setTabs(old => [...old, { id, label: "Front Desk", loaded: true }]);
    setActive(id);
  }

  function closeTab(id: number, index: number) {
    if (!window.confirm(`Close tab ${index + 1}? Any unsaved changes in this tab will be lost.`)) return;
    if (active === id) setActive((tabs[index + 1] ?? tabs[index - 1]).id);
    frames.current.delete(id);
    setTabs(old => old.filter(tab => tab.id !== id));
  }

  function connect(frame: HTMLIFrameElement, id: number) {
    if (frames.current.get(id) === frame) return;
    frames.current.set(id, frame);
    const stack: string[] = [];
    function observe() {
      const url = frame.contentDocument?.location;
      if (!url || url.origin !== location.origin) return;
      const label = stationLabel(url.pathname);
      setTabs(old => old.find(tab => tab.id === id)?.label === label ? old :
        old.map(tab => tab.id === id ? { ...tab, label } : tab));
      recordVisit(stack, url);
    }
    frame.addEventListener("load", observe);
    frame.addEventListener("station-visit", observe);
    frame.addEventListener("station-back", event => {
      event.preventDefault();
      stack.pop();
      frame.contentWindow?.location.replace(stack.at(-1) ?? "/admin");
    });
    observe();
  }

  return <div className="flex h-dvh flex-col bg-slate-100">
    <nav aria-label="Admin tabs" className="flex shrink-0 items-center justify-center gap-1 bg-slate-950 p-1.5 text-white sm:gap-3 print:hidden">
      <button type="button" aria-label="Front Desk in this tab" title="Front Desk in this tab"
        onClick={() => frames.current.get(active)?.contentWindow?.location.assign("/admin")}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-700"><House size={20} /></button>
      <div className="flex min-w-0 gap-1 overflow-x-auto overscroll-x-contain">
        {tabs.map(({ id, label, loaded }, index) =>
          <div key={id} ref={active === id ? selected : null}
            className={`flex shrink-0 items-center rounded-xl ${active === id ? "bg-cyan-300 text-slate-950" : "bg-slate-800 text-white"}`}>
            <button type="button" aria-pressed={active === id} aria-label={`Tab ${index + 1}, ${label}`}
              onClick={() => {
                if (!loaded) setTabs(old => old.map(tab => tab.id === id ? { ...tab, loaded: true } : tab));
                setActive(id);
              }}
              className="flex min-h-11 max-w-36 items-center gap-1.5 rounded-xl px-2 text-sm font-bold hover:bg-black/10 sm:max-w-60 sm:px-4">
              <span className="shrink-0 rounded-md border border-current px-1.5 text-xs">{index + 1}</span>
              <span className="truncate">{label}</span>
            </button>
            {id >= 2 && <button type="button" aria-label={`Close tab ${index + 1}`} title="Close tab"
              onClick={() => closeTab(id, index)}
              className="flex size-11 items-center justify-center rounded-xl hover:bg-black/15"><X size={17} /></button>}
          </div>)}
      </div>
      <button type="button" aria-label="New tab" title="New tab" onClick={addTab}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-700 hover:bg-slate-600"><Plus size={23} /></button>
      <button type="button" title="Open current page separately" aria-label="Open current page separately"
        onClick={() => {
          const url = frames.current.get(active)?.contentDocument?.location;
          if (url?.origin === location.origin) window.open(url.href, "_blank", "noopener");
        }}
        className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-700"><ExternalLink size={19} /></button>
    </nav>
    {tabs.map(({ id, loaded }, index) => loaded &&
      <iframe key={id} title={`Tab ${index + 1}`} data-station={id} src={id === 0 ? start : "/admin"}
        ref={frame => { if (frame) connect(frame, id); }}
        hidden={active !== id} className="min-h-0 w-full flex-1 border-0" />)}
  </div>;
}
