import type { PublicFacilityParty } from "@/lib/facility-parties/check-in";
export function FamilyNotes({
  notes,
}: {
  notes: NonNullable<PublicFacilityParty["host"]>["notes"];
}) {
  if (!notes.length) return null;
  return (
    <section className="my-3 rounded-xl bg-amber-50 p-3 text-sm text-slate-950">
      <h3 className="font-black">Private family replies</h3>
      {notes.map((n, i) => (
        <div
          className="mt-2 break-words border-t border-amber-200 pt-2"
          key={i}
        >
          <strong>
            {n.names} · {n.decision}
          </strong>
          {n.message && <p>{n.message}</p>}
          {n.dietary && (
            <p className="font-bold text-red-900">
              Dietary needs · {n.dietary}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
