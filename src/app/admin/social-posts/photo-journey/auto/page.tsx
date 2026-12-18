import Link from "next/link";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { AdminAuthError } from "@/app/admin/auth-gate";
import AutoJourney from "./AutoJourney";

export default async function AutoJourneyPage() {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return <AdminAuthError reason={auth.ok ? "invalid_token" : auth.reason} />;
  return (
    <main className="sp-page">
      <section className="sp-container">
        <Link
          className="inline-block py-3"
          href="/admin/social-posts/photo-journey"
        >
          ← Photo Journey
        </Link>
        <AutoJourney owner={auth.identity.id} />
      </section>
    </main>
  );
}
