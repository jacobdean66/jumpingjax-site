import Link from "next/link";
import { verifyAdminAccess } from "@/lib/admin/session";
import { AdminNavigation } from "../AdminNavigation";
import { AdminTokenGate } from "../AdminTokenGate";
import "../receptionist/desk.css";
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return <AdminTokenGate />;
  if (auth.identity.readOnly)
    return <Link href="/admin">Return to dashboard</Link>;
  return (
    <main className="rd">
      <div className="rd-wrap">
        <AdminNavigation role={auth.role} />
        <section className="desk">
          <header className="line">
            <Link href="/admin/receptionist">← Receptionist</Link>
            <Link href="/admin/customers">All customers</Link>
          </header>
          {children}
        </section>
      </div>
    </main>
  );
}
