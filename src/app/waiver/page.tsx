import { linkedBirthday, BirthdayHeader, type PartyQuery } from "./BirthdayHeader";
import type { Metadata } from "next";

import { WaiverFormClient } from "./WaiverFormClient";

export const metadata: Metadata = {
  title: "Waiver",
  description:
    "Complete a Jumping Jax participant waiver. Mobile-friendly signing for adults and guardians.",
  robots: {
    index: false,
    follow: false,
  },
};

export const dynamic = "force-dynamic";

export default async function WaiverPage({ searchParams }: { searchParams: Promise<PartyQuery> }) {
  const query = await searchParams;
  const party = await linkedBirthday(query);
  if (query.source === "facility-party" && query.booking && !party)
    return <main className="mx-auto max-w-lg p-6"><h1 className="text-2xl font-black">We couldn’t verify this birthday</h1><p>Try the invitation again or ask the front desk to check your party link.</p></main>;
  return <WaiverFormClient key={party?.id} linkedDate={party?.date} birthday={party && <BirthdayHeader party={party} />} />;
}
