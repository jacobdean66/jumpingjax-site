import "./admin-navigation.css";
import "./admin-experience.css";
import { AdminExperience } from "./AdminExperience";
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

export default function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return <AdminExperience>{children}</AdminExperience>;
}
