import "./admin-navigation.css";
import "./admin-experience.css";
import { AdminExperience } from "./AdminExperience";
import { DashboardLaunch } from "./DashboardLaunch";
import { FrontDeskDashboard } from "./FrontDeskDashboard";
import { verifyAdminAccess } from "@/lib/admin/session";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Jumping Jax Admin",
  applicationName: "Jumping Jax Operations",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "Jumping Jax",
    statusBarStyle: "black-translucent",
  },
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const auth = await verifyAdminAccess();
  return (
    <AdminExperience>
      {children}
      <DashboardLaunch
        home={
          auth.ok ? (
            <FrontDeskDashboard role={auth.role} name={auth.identity.name} />
          ) : null
        }
      />
    </AdminExperience>
  );
}
