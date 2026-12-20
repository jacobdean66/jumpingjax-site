import "@fontsource/fredoka/latin-700.css";
import { verifyAdminAccess } from "@/lib/admin/session";
import { isValidBookingId } from "@/lib/admin/booking-edit";
import { AdminAuthError } from "@/app/admin/_components";
import { PrintButton } from "@/app/admin/PrintButton";
import { QualityGate } from "@/components/facility-parties/QualityGate";
import { PrintRun, RunSheet } from "@/components/facility-parties/PrintRun";
import { quickQuantity } from "@/lib/facility-parties/invitations/quick";
import { quickView } from "@/lib/facility-parties/invitations/quick-view";
export default async function QuickPrint({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ count?: string }>;
}) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;
  const { id } = await params;
  const count = quickQuantity((await searchParams).count ?? "");
  if (!count || !isValidBookingId(id))
    return <p>Check party and print quantity.</p>;
  const info = await quickView(id);
  if (!("view" in info)) return <p>{info.message}</p>;
  const { view, album, guestUrl } = info;
  return (
    <QualityGate card={view} id={id} paper="letter">
      <div className="mx-auto max-w-4xl p-4 print:p-0 print:max-w-none">
        <div className="my-4 space-y-2 print:hidden">
          <h1 className="text-lg font-bold">
            {count} invitations · {count / 4} double-sided sheets
          </h1>
          <p>Choose two-sided printing and one copy in the printer dialog.</p>
          <PrintButton
            autoPrint
            choosePrinter
            label="Choose printer and print"
            invitation={{ bookingId: id, sourceText: view.snapshot.sourceText }}
          />
        </div>
        <PrintRun quantity={count}>
          <RunSheet {...view} album={album} guestUrl={guestUrl} />
        </PrintRun>
      </div>
    </QualityGate>
  );
}
