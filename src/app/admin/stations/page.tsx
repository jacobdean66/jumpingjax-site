import { verifyAdminAccess } from "@/lib/admin/session";
import { AdminAuthError } from "../_components";
import { StationTabs } from "./StationTabs";

export const dynamic = "force-dynamic";

export default async function StationsPage({ searchParams }: {
  searchParams: Promise<{ open?: string }>;
}) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return <AdminAuthError reason={auth.reason} />;
  const { open } = await searchParams;
  return <StationTabs initial={open === "parties" || open === "check-in" ? open : "home"} />;
}
