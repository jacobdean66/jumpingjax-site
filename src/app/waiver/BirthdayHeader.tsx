import { loadPublicFacilityParty } from "@/lib/facility-parties/check-in-service";

export type PartyQuery = { source?: string; booking?: string };

export async function linkedBirthday(query: PartyQuery) {
  if (query.source !== "facility-party" || typeof query.booking !== "string" || !query.booking) return null;
  const party = await loadPublicFacilityParty(query.booking).catch(() => null);
  if (!party) return null;
  return { id: party.id, title: party.title, date: party.date, time: party.time };
}

export function BirthdayHeader({ party }: { party: NonNullable<Awaited<ReturnType<typeof linkedBirthday>>> }) {
  return (
    <header className="mb-5 rounded-2xl border-2 border-orange-200 bg-orange-50 p-4 text-left text-orange-950">
      <p className="text-xs font-black uppercase tracking-widest text-orange-800">Birthday party selected</p>
      <p className="mt-1 break-words text-3xl font-black">{party.title}’s birthday</p>
      <p className="mt-1 font-bold">{[party.date, party.time].filter(Boolean).join(" · ")}</p>
    </header>
  );
}
