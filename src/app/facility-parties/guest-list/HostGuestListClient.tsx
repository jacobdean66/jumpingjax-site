"use client";
import { PartyMemories } from "@/components/facility-parties/PartyMemories";
import { useEffect, useState, type ReactNode } from "react";
import {PartyReminders} from "@/components/facility-parties/PartyReminders";
import {FamilyNotes} from "@/components/facility-parties/FamilyNotes";
import { PartyGuestList } from "../../facility-party-check-in/PartyGuestList";
import type { PublicFacilityParty } from "@/lib/facility-parties/check-in";
import { FACILITY_INVITATION_VENUE as venue } from "@/lib/facility-parties/invitations/snapshot";

function calendar(id: string, start: string, end: string) {
  const stamp = (s: string) =>
    new Date(s).toISOString().replace(/[-:]|\.000/g, "");
  return (
    "data:text/calendar;charset=utf-8," +
    encodeURIComponent(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Jumping Jax//Parties//EN",
        "BEGIN:VEVENT",
        "UID:" + id + "@jumpingjaxllc.com",
        "DTSTAMP:" + stamp(new Date().toISOString()),
        "DTSTART:" + stamp(start),
        "DTEND:" + stamp(end),
        "SUMMARY:Party at Jumping Jax",
        "LOCATION:" + venue.address.replaceAll(",", "\\,"),
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
    )
  );
}

export function HostGuestListClient({
  bookingId,
  token,
  start,
  end,
  balance,
  children,
}: {
  bookingId: string;
  token: string;
  start: string | null;
  end: string | null;
  balance: string | null;
  children: ReactNode;
}) {
  const [party, setParty] = useState<PublicFacilityParty | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    let timer: number;
    async function refresh() {
      try {
        const params = new URLSearchParams({ booking: bookingId, token });
        const res = await fetch(
          "/api/facility-party/host-guest-list?" + params,
          {
            cache: "no-store",
            signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(12000)]),
          },
        );
        if (res.status === 403 || res.status === 404) {
          setParty(null);
          setError(
            "This party link is unavailable. Use the latest booking email.",
          );
          return;
        }
        const body = await res.json();
        if (!res.ok || !body.party?.host) throw Error();
        setParty(body.party);
        setError("");
        setNow(Date.now());
      } catch {
        if (!ctrl.signal.aborted)
          setError("Live updates paused. Retrying shortly.");
      }
      if (!ctrl.signal.aborted) timer = window.setTimeout(refresh, 15000);
    }
    void refresh();
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [bookingId, token]);
  const host = party?.host;
  const minutes = start ? Math.ceil((Date.parse(start) - now) / 60000) : NaN;
  const countdown =
    minutes > 1440
      ? Math.floor(minutes / 1440) +
        "d " +
        Math.floor((minutes % 1440) / 60) +
        "h to go"
      : minutes > 0
        ? Math.floor(minutes / 60) + "h " + (minutes % 60) + "m to go"
        : end && Date.parse(end) > now
          ? "Party time"
          : "Party ended";
  const link =
    "inline-flex items-center min-h-11 rounded-full bg-white/15 px-4 text-sm font-bold";
  return (
    <main className="min-h-screen bg-gradient-to-b from-cyan-100 to-indigo-50 px-3 py-5 text-slate-950">
      <div className="mx-auto max-w-xl space-y-4">
        {error && (
          <p role="alert" className="rounded-xl bg-white p-4 text-red-800">
            {error}{" "}
            <a className="underline" href="/facility-parties/guest-list">
              Recover access
            </a>
          </p>
        )}
        {!party || !host ? (
          !error && <p role="status">Opening your party dashboard…</p>
        ) : (
          <>
            <header className="rounded-3xl bg-slate-950 p-5 text-white shadow-sm">
              <div className="flex flex-wrap justify-between gap-2 text-xs font-bold uppercase tracking-wider text-cyan-200">
                <span>Jumping Jax · Host</span>
                <span>
                  {host.pending
                    ? "Pending confirmation"
                    : Number.isFinite(minutes)
                      ? countdown
                      : "Confirmed"}
                </span>
              </div>
              <h1 className="my-3 break-words text-3xl font-black">
                {party.title}
              </h1>
              <p className="font-bold">{party.partyLabel}</p>
              <p>
                {party.date} · {party.time}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  className={link}
                  rel="noreferrer"
                  href={
                    "https://www.google.com/maps/dir/?api=1&destination=" +
                    encodeURIComponent(venue.address)
                  }
                >
                  Directions
                </a>
                {start &&
                  end &&
                  Number.isFinite(minutes) &&
                  Number.isFinite(Date.parse(end)) && (
                    <a
                      className={link}
                      download="jumping-jax.ics"
                      href={calendar(bookingId, start, end)}
                    >
                      Add to calendar
                    </a>
                  )}
              </div>
              {balance !== null && (
                <p className="mt-4 border-t border-white/20 pt-3 text-sm">
                  Remaining balance <strong>{balance}</strong>
                </p>
              )}
            </header>
            <p className="px-1 text-sm text-slate-700">
              Bookmark this private page. Only share the guest invitation.
            </p>
            <section className="rounded-3xl bg-white p-4 shadow-sm">
              <h2 className="text-xl font-black">Your guest list</h2>
              <div className="my-3 grid grid-cols-2 gap-2">
                {[
                  ["Adults", host.adults],
                  ["Children", host.children],
                  ["Still expected", party.expectedGuests.length],
                  ["Checked in", party.checkedInGuests.length],
                ].map(([label, n]) => (
                  <div
                    key={label}
                    className="rounded-2xl bg-sky-50 p-3 text-sm font-semibold text-sky-950"
                  >
                    <strong className="block text-2xl">{n}</strong>
                    {label}
                  </div>
                ))}
              </div>
              <p className="font-bold">
                {host.validWaivers} waivers valid for the party date
              </p>
              {host.review.length > 0 && (
                <p className="text-amber-900">
                  Check waivers for {host.review.join(", ")}
                </p>
              )}
              {host.pending && (
                <p>Guests can RSVP once the party is confirmed.</p>
              )}
              <FamilyNotes notes={host.notes??[]}/>
              <PartyGuestList party={party} />
            </section>
            {children}
            <PartyMemories host={token} id={bookingId} key={bookingId}/>
            <PartyReminders id={bookingId} host={token}/>
          </>
        )}
      </div>
    </main>
  );
}
