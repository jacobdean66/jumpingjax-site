import DeskLink from "./receptionist/DeskLink";
import Link from "next/link";
import { BrainCircuit, CalendarClock, CreditCard, Mail, Megaphone, ReceiptText, TicketCheck, Truck } from "lucide-react";
import type { AdminRole } from "@/lib/admin/delivery-auth";
import { AdminNavigation } from "./AdminNavigation";
import { AdminMotionToggle } from "./AdminExperience";
import "./admin-home-theme.css";
import "./front-desk.css";

const stations = [
  { label: "Check-in", href: "/admin/check-in#check-in-desk", icon: TicketCheck },
  { label: "Invitations", href: "/admin/front-desk/invitations", icon: Mail },
  { label: "Invoices", href: "/admin/invoices", icon: ReceiptText },
  { label: "Payments", href: "/admin/payments", icon: CreditCard },
  { label: "Rentals", href: "/admin/rentals", icon: Truck },
  { label: "Facility Parties", href: "/admin/facility", icon: CalendarClock },
];

export function FrontDeskDashboard({ role, name }: { role: AdminRole; name: string }) {
  return <main className="admin-home-theme jax-dashboard">
    <header className="ah-topbar jax-topbar">
      <div className="desk-bar">
        <Link href="/admin" aria-label="Jumping Jax" className="ah-brand jax-brand text-2xl font-black">
          <span className="jax-brand-mark" aria-hidden="true">J</span>
          <span className="hidden sm:inline">Jumping Jax</span>
        </Link>
        <h1><Link className="desk-sol" href="/admin/receptionist" prefetch={false}>Agent &amp; Receptionist</Link></h1>
        <p className="ah-lede hidden truncate text-xs font-semibold lg:block">{name} · {role === "owner" ? "Owner" : "Front desk"}</p>
        <AdminMotionToggle />
        <AdminNavigation role={role} variant="home"><DeskLink /></AdminNavigation>
      </div>
    </header>
    <div className="desk-stage">
      <nav className="desk-map" aria-label="Front desk shortcuts">
        <div className="desk-orbit" aria-hidden="true" />
        {stations.map(({ label, href, icon: Icon }) => (
          <Link key={href} href={href} prefetch={false} className="desk-node">
            <Icon aria-hidden="true" />
            {label}
          </Link>
        ))}
        {role === "owner" && (
          <Link className="desk-node desk-marketing" href="/admin/social-posts" prefetch={false}>
            <Megaphone aria-hidden="true" />
            Marketing Studio
          </Link>
        )}
        <Link className="desk-node desk-center" href="/admin/schedule" prefetch={false}>
          <BrainCircuit aria-hidden="true" />
          Schedule
        </Link>
      </nav>
    </div>
  </main>;
}
