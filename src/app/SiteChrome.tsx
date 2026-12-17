"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { trackLead } from "@/lib/analytics/client";
import { useRentalPromotion } from "@/components/booking/RentalPromotion";

export function SiteChrome() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const promotionCode = useRentalPromotion();

  if (pathname === "/campaigns/backyard-takeover" || pathname === "/visit" || pathname.startsWith("/visit/") || pathname === "/offers/inflatables-15" || (promotionCode && (pathname === "/rentals" || pathname.startsWith("/rentals/")))) {
    return (
      <header aria-label={pathname === "/campaigns/backyard-takeover" ? "Backyard Takeover header" : "Rental offer header"} className="border-b border-cyan-300/20 bg-[#071326] text-white">
        <div className="h-1 bg-[linear-gradient(90deg,#f97316_0%,#facc15_22%,#22c55e_45%,#06b6d4_68%,#ec4899_100%)]" />
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-5 py-3">
          <Link href="/" className="inline-flex min-h-11 items-center text-lg font-black text-pink-300">Jumping Jax</Link>
          <a href="tel:8649331420" className="inline-flex min-h-11 items-center rounded-full border border-white/25 px-3 text-sm font-bold" onClick={() => trackLead("phone_click", { link_location: "offer_header" })}>864-933-1420</a>
        </div>
      </header>
    );
  }

  if (pathname.startsWith("/nominate")) {
    return (
      <header className="border-b-4 border-pink-400 bg-white shadow-[0_8px_0_rgba(236,72,153,0.12)]">
        <div className="h-2 bg-[linear-gradient(90deg,#f97316_0%,#facc15_22%,#22c55e_45%,#06b6d4_68%,#ec4899_100%)]" />
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Image
            src="/logo.png"
            alt="Jumping Jax Inflatable Rentals and Parties"
            width={430}
            height={220}
            priority
            className="h-auto w-28 sm:w-36"
          />
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-slate-950 px-5 py-2 text-sm font-black text-white transition hover:bg-pink-600"
          >
            View website
          </Link>
        </div>
      </header>
    );
  }

  if (
    pathname.startsWith("/admin") ||
    pathname.startsWith("/rental-agreement/") ||
    pathname.startsWith("/check-in") ||
    pathname === "/facility-parties/guest-list" ||
    pathname === "/facility-parties/reminder-settings" ||
    pathname === "/facility-party-check-in" ||
    pathname.startsWith("/facility-parties/invitations/") ||
    pathname.startsWith("/waiver") ||
    pathname.startsWith("/driver") ||
    pathname.startsWith("/logistics")
  ) {
    return null;
  }

  return (
    <header className="overflow-x-hidden border-b-4 border-pink-400 bg-white/95 shadow-[0_10px_0_rgba(236,72,153,0.12)] backdrop-blur">
      <div className="h-2 bg-[linear-gradient(90deg,#f97316_0%,#facc15_22%,#22c55e_45%,#06b6d4_68%,#ec4899_100%)]" />
      <div className="bg-slate-950 px-4 py-2 text-center text-sm font-bold text-white sm:text-base">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-1 sm:flex-row sm:gap-6">
          <a
            href="tel:8649331420"
            className="hover:text-yellow-300"
            onClick={() =>
              trackLead("phone_click", { link_location: "site_header" })
            }
          >
            864-933-1420
          </a>
          <a
            href="https://www.google.com/maps/search/?api=1&query=559%20Beaudrot%20Rd%2C%20Greenwood%2C%20SC%2029649"
            className="hover:text-yellow-300"
          >
            559 Beaudrot Rd, Greenwood, SC
          </a>
        </div>
      </div>
      <div className="mx-auto grid w-full max-w-6xl gap-3 px-4 py-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
        <Link
          href="/"
          className="inline-flex w-fit rotate-[-1deg] rounded-full bg-pink-500 px-5 py-2 text-lg font-black tracking-wide text-white shadow-[0_5px_0_rgba(190,24,93,0.35)] transition hover:rotate-0 hover:bg-pink-600"
        >
          Jumping Jax
        </Link>
        <Link href="/manage" className="inline-flex min-h-11 items-center justify-center rounded-full bg-sky-100 px-4 font-bold text-sky-950 hover:bg-sky-200">My bookings</Link>
        <nav className="hidden w-full min-w-0 grid-cols-1 gap-2 text-xs font-semibold md:flex md:w-auto md:flex-wrap md:items-center md:justify-end md:text-base">
          <Link
            href="/"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-cyan-100 px-3 py-2 text-center leading-tight text-cyan-950 shadow-[0_4px_0_rgba(14,116,144,0.15)] transition hover:-translate-y-0.5 hover:bg-cyan-200 md:px-4"
          >
            Home
          </Link>
          <Link
            href="/facility-parties"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-lime-100 px-3 py-2 text-center leading-tight text-lime-950 shadow-[0_4px_0_rgba(77,124,15,0.15)] transition hover:-translate-y-0.5 hover:bg-lime-200 md:px-4"
          >
            Facility Parties
          </Link>
          <Link
            href="/rentals"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-pink-100 px-3 py-2 text-center leading-tight text-pink-950 shadow-[0_4px_0_rgba(190,24,93,0.15)] transition hover:-translate-y-0.5 hover:bg-pink-200 md:px-4"
          >
            Rentals
          </Link>
          <Link
            href="/rentals/foam-parties"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-sky-100 px-3 py-2 text-center leading-tight text-sky-950 shadow-[0_4px_0_rgba(3,105,161,0.15)] transition hover:-translate-y-0.5 hover:bg-sky-200 md:px-4"
          >
            Foam Parties
          </Link>
          <Link
            href="/ads"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-purple-100 px-3 py-2 text-center leading-tight text-purple-950 shadow-[0_4px_0_rgba(126,34,206,0.15)] transition hover:-translate-y-0.5 hover:bg-purple-200 md:px-4"
          >
            Ads
          </Link>
          <Link
            href="/campaigns/air-hockey-tournament"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-emerald-100 px-3 py-2 text-center leading-tight text-emerald-950 shadow-[0_4px_0_rgba(4,120,87,0.15)] transition hover:-translate-y-0.5 hover:bg-emerald-200 md:px-4"
          >
            Air Hockey
          </Link>
          <Link
            href="/#contact"
            className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-orange-100 px-3 py-2 text-center leading-tight text-orange-950 shadow-[0_4px_0_rgba(194,65,12,0.15)] transition hover:-translate-y-0.5 hover:bg-orange-200 md:px-4"
          >
            Contact
          </Link>
          <Link
            href="/waiver"
            className="jj-pop-button flex min-h-11 min-w-0 items-center justify-center rounded-full bg-lime-300 px-3 py-2 text-center font-black leading-tight text-slate-950 transition hover:bg-lime-200 md:px-5"
          >
            Waiver
          </Link>
          <Link
            href="/rentals"
            className="jj-pop-button flex min-h-11 min-w-0 items-center justify-center rounded-full bg-yellow-300 px-3 py-2 text-center font-black leading-tight text-slate-950 transition hover:bg-yellow-200 md:px-5"
          >
            Book Now
          </Link>
        </nav>
        {isHome ? (
          <nav className="grid w-full max-w-[16rem] grid-cols-2 gap-2 justify-self-center text-xs font-semibold md:hidden">
            <div className="grid grid-rows-2 gap-2">
              <Link
                href="/rentals"
                className="flex aspect-square min-h-11 min-w-0 items-center justify-center rounded-2xl bg-pink-100 px-3 py-2 text-center text-sm font-black leading-tight text-pink-950 shadow-[0_4px_0_rgba(190,24,93,0.15)] transition hover:-translate-y-0.5 hover:bg-pink-200"
              >
                Rentals
              </Link>
              <Link
                href="/facility-parties"
                className="flex aspect-square min-h-11 min-w-0 items-center justify-center rounded-2xl bg-lime-100 px-3 py-2 text-center text-sm font-black leading-tight text-lime-950 shadow-[0_4px_0_rgba(77,124,15,0.15)] transition hover:-translate-y-0.5 hover:bg-lime-200"
              >
                Facility Parties
              </Link>
            </div>
            <div className="grid grid-rows-7 gap-2">
              <Link
                href="/"
                className="flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-cyan-100 px-3 py-2 text-center leading-tight text-cyan-950 shadow-[0_4px_0_rgba(14,116,144,0.15)] transition hover:-translate-y-0.5 hover:bg-cyan-200"
              >
                Home
              </Link>
              <Link
                href="/rentals/foam-parties"
                className="flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-sky-100 px-3 py-2 text-center leading-tight text-sky-950 shadow-[0_4px_0_rgba(3,105,161,0.15)] transition hover:-translate-y-0.5 hover:bg-sky-200"
              >
                Foam Parties
              </Link>
              <Link
                href="/ads"
                className="flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-purple-100 px-3 py-2 text-center leading-tight text-purple-950 shadow-[0_4px_0_rgba(126,34,206,0.15)] transition hover:-translate-y-0.5 hover:bg-purple-200"
              >
                Ads
              </Link>
              <Link
                href="/campaigns/air-hockey-tournament"
                className="flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-emerald-100 px-3 py-2 text-center leading-tight text-emerald-950 shadow-[0_4px_0_rgba(4,120,87,0.15)] transition hover:-translate-y-0.5 hover:bg-emerald-200"
              >
                Air Hockey
              </Link>
              <Link
                href="/#contact"
                className="flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-orange-100 px-3 py-2 text-center leading-tight text-orange-950 shadow-[0_4px_0_rgba(194,65,12,0.15)] transition hover:-translate-y-0.5 hover:bg-orange-200"
              >
                Contact
              </Link>
              <Link
                href="/waiver"
                className="jj-pop-button flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-lime-300 px-3 py-2 text-center font-black leading-tight text-slate-950 transition hover:bg-lime-200"
              >
                Waiver
              </Link>
              <Link
                href="/rentals"
                className="jj-pop-button flex min-h-11 min-w-0 items-center justify-center rounded-xl bg-yellow-300 px-3 py-2 text-center font-black leading-tight text-slate-950 transition hover:bg-yellow-200"
              >
                Book Now
              </Link>
            </div>
          </nav>
        ) : (
          <nav className="site-mobile-nav grid w-full min-w-0 grid-cols-1 gap-2 text-xs font-semibold md:hidden">
            <Link
              href="/"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-cyan-100 px-3 py-2 text-center leading-tight text-cyan-950 shadow-[0_4px_0_rgba(14,116,144,0.15)] transition hover:-translate-y-0.5 hover:bg-cyan-200"
            >
              Home
            </Link>
            <Link
              href="/facility-parties"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-lime-100 px-3 py-2 text-center leading-tight text-lime-950 shadow-[0_4px_0_rgba(77,124,15,0.15)] transition hover:-translate-y-0.5 hover:bg-lime-200"
            >
              Facility Parties
            </Link>
            <Link
              href="/rentals"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-pink-100 px-3 py-2 text-center leading-tight text-pink-950 shadow-[0_4px_0_rgba(190,24,93,0.15)] transition hover:-translate-y-0.5 hover:bg-pink-200"
            >
              Rentals
            </Link>
            <Link
              href="/rentals/foam-parties"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-sky-100 px-3 py-2 text-center leading-tight text-sky-950 shadow-[0_4px_0_rgba(3,105,161,0.15)] transition hover:-translate-y-0.5 hover:bg-sky-200"
            >
              Foam Parties
            </Link>
            <Link
              href="/ads"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-purple-100 px-3 py-2 text-center leading-tight text-purple-950 shadow-[0_4px_0_rgba(126,34,206,0.15)] transition hover:-translate-y-0.5 hover:bg-purple-200"
            >
              Ads
            </Link>
            <Link
              href="/campaigns/air-hockey-tournament"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-emerald-100 px-3 py-2 text-center leading-tight text-emerald-950 shadow-[0_4px_0_rgba(4,120,87,0.15)] transition hover:-translate-y-0.5 hover:bg-emerald-200"
            >
              Air Hockey
            </Link>
            <Link
              href="/#contact"
              className="flex min-h-11 min-w-0 items-center justify-center rounded-full bg-orange-100 px-3 py-2 text-center leading-tight text-orange-950 shadow-[0_4px_0_rgba(194,65,12,0.15)] transition hover:-translate-y-0.5 hover:bg-orange-200"
            >
              Contact
            </Link>
            <Link
              href="/waiver"
              className="jj-pop-button flex min-h-11 min-w-0 items-center justify-center rounded-full bg-lime-300 px-3 py-2 text-center font-black leading-tight text-slate-950 transition hover:bg-lime-200"
            >
              Waiver
            </Link>
            <Link
              href="/rentals"
              className="jj-pop-button flex min-h-11 min-w-0 items-center justify-center rounded-full bg-yellow-300 px-3 py-2 text-center font-black leading-tight text-slate-950 transition hover:bg-yellow-200"
            >
              Book Now
            </Link>
          </nav>
        )}
      </div>
      <div className="jj-party-ribbon px-4 py-2 text-center text-xs font-black uppercase text-white sm:text-sm">
        Open Play | Birthday Parties | Water Slides | Foam Parties | Bounce Houses
      </div>
    </header>
  );
}
