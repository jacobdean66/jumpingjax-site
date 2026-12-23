import { loadBirthdayPartiesForDay } from "@/lib/open-play/birthday-parties";
import { businessDayYmdFromInstant } from "@/lib/open-play/business-day";
import { isYmd } from "@/lib/open-play/pricing";
import { PartyCheckInClient } from "./PartyCheckInClient";

export const dynamic = "force-dynamic";

type Props = {
  searchParams?: Promise<{
    booking?: string;
    date?: string;
  }>;
};

function clean(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

export default async function FacilityPartyCheckInPage({ searchParams }: Props) {
  const resolved = await searchParams;
  const bookingId = clean(resolved?.booking);
  const partyDate = clean(resolved?.date) || null;

  if (!bookingId) {
    const date = partyDate && isYmd(partyDate) ? partyDate : businessDayYmdFromInstant(new Date());
    const parties = await loadBirthdayPartiesForDay(date, true).catch(() => null);
    return (
      <main className="min-h-screen bg-cyan-100 px-4 py-8 text-slate-950 sm:px-6 sm:py-12">
        <section className="mx-auto w-full max-w-xl rounded-[1.75rem] border-2 border-white bg-white/95 px-4 py-6 text-center shadow-[0_18px_48px_rgba(8,145,178,0.16)] sm:px-7 sm:py-8">
          <p className="text-xs font-black uppercase tracking-[0.16em] text-orange-800">
            Jumping Jax party RSVP
          </p>
          <h1 className="mt-2 text-3xl font-black tracking-tight">
            Choose your birthday party
          </h1>
          <p className="mt-3 text-sm font-semibold leading-6 text-slate-600">
            {parties?.length ? "Check the name and time before choosing." : parties ? "No parties listed for this date." : "We couldn’t load the parties. Try your invitation QR."}
          </p>
          <form className="my-4 flex flex-wrap items-end gap-3 text-left">
            <label className="font-bold">Party date
              <input className="block rounded-xl border p-3" type="date" name="date" defaultValue={date} required />
            </label>
            <button type="submit" className="rounded-xl bg-cyan-800 p-3 font-bold text-white">Show parties</button>
          </form>
          {parties?.map(party => (
            <a key={party.id} className="mt-3 block rounded-2xl border-2 border-orange-200 bg-orange-50 p-4 text-left text-lg font-bold" href={`/facility-party-check-in?booking=${encodeURIComponent(party.id)}&date=${date}`}>
              {party.label}
            </a>
          ))}
        </section>
      </main>
    );
  }

  return <PartyCheckInClient key={bookingId} bookingId={bookingId} partyDate={partyDate} />;
}
