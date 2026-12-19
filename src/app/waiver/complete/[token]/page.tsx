import { linkedBirthday, BirthdayHeader, type PartyQuery } from "../../BirthdayHeader";
import type { Metadata } from "next";

import { businessDayYmdFromInstant } from "@/lib/open-play/business-day";
import { loadBirthdayPartiesForDay } from "@/lib/open-play/birthday-parties";
import { WaiverCompleteClient } from "./WaiverCompleteClient";

export const metadata: Metadata = {
  title: "Waiver confirmation",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function WaiverCompletePage({
  params, searchParams,
}: {
  searchParams: Promise<PartyQuery>;
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const businessDayYmd = businessDayYmdFromInstant(new Date());
  const query = await searchParams;
  const party = await linkedBirthday(query);
  const birthdayParties = query.source === "facility-party" && query.booking ? [] : await loadBirthdayPartiesForDay(businessDayYmd, true).catch(() => []);
  return (
    <WaiverCompleteClient
      key={token + (party?.id ?? "")}
      birthday={party && <BirthdayHeader party={party} />}
      birthdayParties={birthdayParties}
      businessDayYmd={businessDayYmd}
    />
  );
}
