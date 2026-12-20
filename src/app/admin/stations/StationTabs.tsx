"use client";

import { useState } from "react";
import { CalendarDays, ExternalLink, House, TicketCheck } from "lucide-react";

const stations = [
  { id: "parties", label: "Parties", path: "/admin/facility", icon: CalendarDays },
  { id: "check-in", label: "Check-in", path: "/admin/check-in", icon: TicketCheck },
] as const;
type Station = typeof stations[number]["id"];

export function StationTabs({ initial }: { initial: Station }) {
  const [active, setActive] = useState(initial);
  const [both, setBoth] = useState(false);
  function open(id: Station) {
    if (id !== initial) setBoth(true);
    setActive(id);
  }

  // Each screen owns its own document so even a form submission or date
  // change can reload one screen without clearing the other one's work.
  function connect(frame: HTMLIFrameElement) {
    const doc = frame.contentDocument;
    if (!doc || doc.documentElement.hasAttribute("data-station-bound")) return;
    doc.documentElement.setAttribute("data-station-bound", "");
    doc.addEventListener("click", event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.defaultPrevented) return;
      const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin) return;
      const station = stations.find(s => (
        url.pathname === s.path && !url.search && (!url.hash || url.hash === "#check-in-desk")
      ) || (
        url.pathname === "/admin/stations" && url.searchParams.get("open") === s.id
      ));
      if (station && station.id !== frame.dataset.station) {
        event.preventDefault();
        event.stopPropagation();
        doc.querySelectorAll(".admin-navigation details[open]").forEach(el => el.removeAttribute("open"));
        open(station.id);
      } else if (url.pathname === "/admin/stations" || (link.closest(".admin-navigation") && url.pathname !== frame.dataset.path)) {
        event.preventDefault();
        event.stopPropagation();
        if (!station) location.assign(url.href);
      }
    }, true);
  }

  const current = stations.find(s => s.id === active)!;
  return <div className="flex h-dvh flex-col bg-slate-100">
    <nav aria-label="Front desk screens" className="flex shrink-0 items-center justify-center gap-1 bg-slate-950 p-1.5 text-white sm:gap-3 print:hidden">
      <a href="/admin" aria-label="Front Desk" title="Front Desk" className="flex size-11 items-center justify-center rounded-xl hover:bg-slate-700"><House size={20} /></a>
      {stations.map(({ id, label, icon: Icon }) =>
        <button key={id} type="button" aria-pressed={active === id} onClick={() => open(id)}
          className="flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm font-bold hover:bg-slate-700 aria-pressed:bg-cyan-300 aria-pressed:text-slate-950 sm:px-6">
          <Icon size={18} aria-hidden />{label}
        </button>)}
      <a href={current.path} target="_blank" rel="noopener" title={`Open ${current.label} separately`}
        aria-label={`Open ${current.label} separately`} className="flex size-11 items-center justify-center rounded-xl hover:bg-slate-700"><ExternalLink size={19} /></a>
    </nav>
    {stations.map(({ id, label, path }) => (both || initial === id) &&
      <iframe key={id} title={label} data-station={id} data-path={path} src={path}
        ref={frame => { if (frame?.contentDocument?.readyState === "complete") connect(frame); }}
        onLoad={event => connect(event.currentTarget)}
        hidden={active !== id} className="min-h-0 w-full flex-1 border-0" />)}
  </div>;
}
