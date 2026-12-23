import { PartyMemories } from "@/components/facility-parties/PartyMemories";
import { isUuid } from "@/lib/facility-parties/check-in";
import { notFound } from "next/navigation";
export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function Memories({
  searchParams,
}: {
  searchParams: Promise<{ booking?: string }>;
}) {
  const id = (await searchParams).booking ?? "";
  if (!isUuid(id)) notFound();
  return (
    <main className="mx-auto max-w-2xl p-4">
      <h1 className="text-2xl font-black">Jumping Jax</h1>
      <PartyMemories id={id} standalone />
    </main>
  );
}
