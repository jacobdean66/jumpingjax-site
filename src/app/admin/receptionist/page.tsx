import Link from "next/link";
import { verifyAdminAccess } from "@/lib/admin/session";
import { AdminNavigation } from "../AdminNavigation";
import { AdminTokenGate } from "../AdminTokenGate";
import Desk from "./Desk";
import "./desk.css";
export const dynamic = "force-dynamic";
export default async function Receptionist() {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return <AdminTokenGate />;
  if (auth.identity.readOnly)
    return <Link href="/admin">Return to dashboard</Link>;
  return (
    <main className="rd">
      <div className="rd-wrap">
        <AdminNavigation role={auth.role} />
        <Desk owner={auth.role === "owner"} staff={auth.identity.name} />
      </div>
    </main>
  );
}
