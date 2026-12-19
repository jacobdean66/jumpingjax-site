"use client";

import {PartyReminders} from "@/components/facility-parties/PartyReminders";
import {FamilyNotes} from "@/components/facility-parties/FamilyNotes";
import type {roster} from "@/lib/facility-parties/household";
import { useMemo, useState, useEffect } from "react";

import { businessDayYmdFromInstant } from "@/lib/open-play/business-day";
import type { FacilityPartyGuest } from "@/lib/facility-parties/check-in";

function formatDob(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [year, month, day] = ymd.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
}


export function FacilityPartyGuestListClient({
  bookingId,
  initialGuests,
  partyDate,
}: {
  bookingId: string;
  initialGuests: FacilityPartyGuest[];
  partyDate: string | null;
}) {
  const [guests, setGuests] = useState(initialGuests);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [rosterData,setRoster]=useState<ReturnType<typeof roster>&{deliveryAlerts:number|null;reminderHealth:{last:string|null;overdue:boolean}|null}>();
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
   if(pendingId)return;
   const ctrl=new AbortController();
   let timer:number;
   async function load(){
   try{
    const res=await fetch("/api/admin/facility/"+encodeURIComponent(bookingId)+"/guest-list",{cache:"no-store",signal:ctrl.signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!ctrl.signal.aborted){setRoster(data);setGuests(data.confirmed);setOffline(false)}
   }catch{if(!ctrl.signal.aborted)setOffline(true)}
   if(!ctrl.signal.aborted)timer=window.setTimeout(load,15000)
   }
   void load();
   return ()=>{ctrl.abort();clearTimeout(timer)}
  },[bookingId,pendingId]);

  const isToday = partyDate === businessDayYmdFromInstant(new Date());
  const checkedInCount = useMemo(
    () => guests.filter((guest) => Boolean(guest.checkedInAt)).length,
    [guests],
  );

  async function setPresent(guest: FacilityPartyGuest, present: boolean) {
    if (pendingId) return;
    setPendingId(guest.id);
    setError(null);
    try {
      const response = await fetch(
        `/api/admin/facility/${encodeURIComponent(bookingId)}/guest-list/${encodeURIComponent(
          guest.id,
        )}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ present }),
        },
      );
      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; guest?: FacilityPartyGuest; error?: string }
        | null;
      if (!response.ok || !payload?.ok || !payload.guest) {
        throw new Error(payload?.error || "Could not update this guest.");
      }
      setGuests((current) =>
        current.map((item) => (item.id === guest.id ? payload.guest! : item)),
      );
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not update this guest.",
      );
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="mt-6 space-y-4">
      {rosterData?.deliveryAlerts===null&&<p role="status">Reminder status unavailable. Guest list updates are still active.</p>}
      {Boolean(rosterData?.deliveryAlerts)&&<p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-950">
        {rosterData?.deliveryAlerts} reminder {rosterData?.deliveryAlerts===1?"delivery needs":"deliveries need"} review. Check failed messages and any still sending after 15 minutes in the history below.
      </p>}
      {rosterData?.reminderHealth===null&&<p role="status">Last reminder check unavailable.</p>}
      {rosterData?.reminderHealth&&<p role={rosterData.reminderHealth.overdue?"alert":"status"} className={rosterData.reminderHealth.overdue?"rounded-xl bg-amber-50 p-3 text-sm text-amber-950":"text-sm text-slate-600"}>
        {rosterData.reminderHealth.overdue?"Reminder checks overdue. Check the reminder scheduler. ":""}
        {rosterData.reminderHealth.last?"Last reminder check "+new Date(rosterData.reminderHealth.last).toLocaleString("en-US",{timeZone:"America/New_York",month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}):"No completed check in the last 24 hours."}
      </p>}
      <PartyReminders id={bookingId} staff/>
      {offline&&<p role="alert">Live updates paused. Retrying…</p>}
      {rosterData&&<>
       <FamilyNotes notes={rosterData.notes}/>
       {rosterData.pending.length>0&&<div className="rounded-2xl bg-white p-4"><h2 className="font-bold">Awaiting waiver · {rosterData.pending.length}</h2>
       {rosterData.pending.map(({id,person:p})=><p key={id}>{p.first} {p.last} · {p.role}</p>)}</div>}
      </>}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-2xl font-black text-slate-950">Guest list</h2>
            <p className="mt-1 text-sm font-semibold text-slate-600">
              {checkedInCount} of {guests.length+(rosterData?.pending.length??0)} guests confirmed here.
            </p>
          </div>
          <p className="rounded-full bg-cyan-50 px-4 py-2 text-sm font-black text-cyan-950">
            {isToday ? "Confirm each guest as they arrive" : "Arrivals can be confirmed on the party date"}
          </p>
        </div>
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-900"
          >
            {error}
          </p>
        ) : null}
      </div>

      {guests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center shadow-sm">
          <p className="text-lg font-black text-slate-950">No waiver matches yet</p>
          <p className="mt-2 text-sm font-semibold text-slate-600">
            Guests will appear here after they scan the invitation QR and find or
            sign their waiver.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {guests.map((guest) => {
            const present = Boolean(guest.checkedInAt);
            const valid = !!partyDate && guest.waiverExpiresOn > partyDate;
            return (
              <article
                key={guest.id}
                className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[1fr_auto] sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl font-black text-slate-950">
                      {guest.firstName} {guest.lastName}
                    </h3>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-black ${
                        present
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {present ? "Here" : !valid ? "Review waiver" : isToday ? "Pre-checked in" : "RSVP saved"}
                    </span>
                  </div>
                  <dl className="mt-2 grid gap-1 text-sm font-semibold text-slate-600 sm:grid-cols-3">
                    <div>
                      <dt className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                        DOB
                      </dt>
                      <dd>{formatDob(guest.dob)}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                        Waiver signer
                      </dt>
                      <dd>{guest.signerName}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                        Waiver valid through
                      </dt>
                      <dd>{formatDob(guest.waiverExpiresOn)}</dd>
                    </div>
                  </dl>
                </div>
                <button
                  type="button"
                  disabled={!!pendingId || (!present && !isToday)}
                  onClick={() => {
                    void setPresent(guest, !present);
                  }}
                  className={`inline-flex min-h-12 items-center justify-center rounded-full px-5 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-60 ${
                    present
                      ? "border-2 border-emerald-200 bg-white text-emerald-900 hover:bg-emerald-50"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  {pendingId === guest.id
                    ? "Saving..."
                    : present
                      ? "Undo arrival"
                      : isToday ? "Confirm arrival" : "Awaiting party day"}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
