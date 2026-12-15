import { PartyReminders } from "@/components/facility-parties/PartyReminders";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ id?: string; proof?: string }>;
}) {
  const { id, proof } = await searchParams;
  return id && proof ? (
    <PartyReminders id={id} proof={proof} />
  ) : (
    <p>Open the link from your reminder.</p>
  );
}
