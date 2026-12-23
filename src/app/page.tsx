import Image from "next/image";
import Link from "next/link";
import { BACKYARD_LANDING_PATH, entriesAreOpen } from "@/lib/admin/backyard-tracking";
import { loadBackyardCampaign } from "@/lib/admin/backyard-takeover-store";
import { loadBackyardSettings } from "@/lib/admin/backyard-tracking-store";
import {
  CATEGORY_BROWSE_ORDER,
  CATEGORY_COPY,
  HOMEPAGE_HERO_ASSET,
  homeFeaturedRentals,
  rentalDetailPath,
} from "@/data/rentals";
import {
  DEFAULT_SITE_SETTINGS,
  loadSiteSettings,
} from "@/lib/admin/site-settings";
import {
  generateHomeMetadata,
  generateOrganizationSchema,
  createJsonLdScript,
} from "@/lib/metadata";
import { location } from "@/data/site";
import { activeHomepagePhoto } from "@/lib/homepage-photo";
import { loadHomepagePhoto } from "@/lib/admin/homepage-photo-store";
import { holidayDisplayRows, holidayHoursActive, holidayOpeningHours, regularPublicHours } from "@/lib/holiday-hours";

const FEATURED_IMAGE_SIZES =
  "(max-width: 768px) 94vw, (max-width: 1200px) 33vw, 400px";

const SERVICE_AREAS = location.serviceAreas;

export const dynamic = "force-dynamic";
export const metadata = generateHomeMetadata();

export default async function Home() {
  let settings = DEFAULT_SITE_SETTINGS;
  try {
    settings = await loadSiteSettings();
  } catch {
    settings = DEFAULT_SITE_SETTINGS;
  }
  const now = new Date();
  const holiday = holidayHoursActive(now);
  const homepagePhoto = activeHomepagePhoto(await loadHomepagePhoto(), now);
  const regularHours = regularPublicHours(settings.businessHours, now);
  const organizationSchema = {
    ...generateOrganizationSchema({ ...settings, businessHours: regularHours }),
    ...(holiday ? { specialOpeningHoursSpecification: holidayOpeningHours } : {}),
  };
  const featured = homeFeaturedRentals();
  const backyard = await Promise.all([loadBackyardCampaign(), loadBackyardSettings()])
    .then(([campaign, settings]) => ({ campaign, settings }))
    .catch(() => null);
  const backyardOpen = backyard && entriesAreOpen(backyard.campaign, backyard.settings);
  const giveawayMonth = backyardOpen ? new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "America/New_York" }).format(new Date(backyard.settings.closesAt)) : "";
  const phoneHref = `tel:${settings.websiteText.contactPhone.replace(/\D/g, "")}`;
  const mapsHref = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    settings.websiteText.contactAddress,
  )}`;

  return (
    <main className="overflow-x-hidden bg-[#fff8e8] text-slate-950">
      <script type="application/ld+json" dangerouslySetInnerHTML={createJsonLdScript(organizationSchema)} />
      {/* HERO — Next/Image for bandwidth-aware delivery + stable layout box */}
      <section className="relative flex min-h-[100svh] items-center justify-center px-4 py-20 sm:py-24">
        <div className="absolute inset-0">
          <Image
            src={HOMEPAGE_HERO_ASSET.src}
            alt={HOMEPAGE_HERO_ASSET.alt}
            fill
            priority
            fetchPriority="high"
            sizes="100vw"
            quality={82}
            className="object-cover object-center"
          />
        </div>

        <div className="absolute inset-0 bg-gradient-to-b from-sky-950/45 via-cyan-800/10 to-[#fff8e8]" />

        <div className="relative z-10 mx-auto max-w-5xl px-2 text-center text-white">
          <p className="mx-auto mb-4 w-fit rounded-full border border-white/60 bg-sky-950/75 px-4 py-2 text-xs font-black uppercase tracking-[0.16em] shadow-sm sm:text-sm">
            Greenwood, SC Inflatable &amp; Party Rentals
          </p>
          <div className="relative mx-auto mb-6 h-36 w-[min(92vw,34rem)] drop-shadow-[0_18px_28px_rgba(8,18,45,0.58)] sm:h-48 sm:w-[min(78vw,46rem)]">
            <Image
              src="/logo.png"
              alt="Jumping Jax Inflatable Rentals & Parties logo"
              fill
              priority
              sizes="(max-width: 640px) 92vw, 46rem"
              className="object-contain"
            />
          </div>
          <div className="mx-auto mb-5 flex max-w-3xl flex-col items-center justify-center gap-2 rounded-3xl border border-white/50 bg-white/90 px-4 py-3 text-sm font-black text-slate-950 shadow-lg shadow-sky-950/20 sm:flex-row sm:gap-5 sm:text-base">
            <a href={phoneHref} className="hover:text-pink-700">
              {settings.websiteText.contactPhone}
            </a>
            <span className="hidden h-5 w-px bg-slate-300 sm:block" />
            <a
              href={mapsHref}
              className="hover:text-pink-700"
            >
              {settings.websiteText.contactAddress}
            </a>
          </div>
          <h1 className="mb-6 text-3xl font-black leading-tight tracking-tight drop-shadow-md sm:text-5xl md:text-6xl">
            {settings.websiteText.homeTitle}
          </h1>

          <p className="mx-auto mb-10 max-w-3xl text-pretty text-lg font-semibold leading-snug text-white drop-shadow sm:text-xl md:text-2xl">
            {settings.websiteText.homeDescription}
          </p>

          <div className="flex flex-col items-center justify-center gap-4 sm:flex-row sm:gap-5">
            <Link
              href="/rentals"
              className="inline-flex min-h-14 w-full max-w-[280px] items-center justify-center rounded-full bg-yellow-300 px-8 text-lg font-bold text-slate-950 shadow-lg shadow-sky-950/25 transition duration-200 hover:bg-yellow-200 hover:shadow-xl active:scale-[0.98] sm:min-h-[3.5rem]"
            >
              Browse Inflatable Rentals
            </Link>

            <Link
              href="/facility-parties"
              className="inline-flex min-h-14 w-full max-w-[280px] items-center justify-center rounded-full border border-white/70 bg-white/90 px-8 text-lg font-bold text-pink-700 backdrop-blur transition duration-200 hover:bg-white active:scale-[0.98] sm:min-h-[3.5rem]"
            >
              Book a Birthday Party
            </Link>
          </div>
        </div>
      </section>

      {holiday && (
        <aside aria-label="Holiday Open Play hours" className="bg-red-700 px-4 py-5 text-center text-white">
          <p className="text-lg font-black">Holiday Open Play Hours • December 21 – January 4</p>
          <p className="mt-1 font-semibold">Closed Christmas Eve and Christmas Day.</p>
          <Link href="#open-play" className="mt-2 inline-flex min-h-11 items-center rounded-full bg-white px-5 font-bold text-red-800 underline">
            See the full holiday schedule
          </Link>
        </aside>
      )}

      {/* CURRENT ADS & GIVEAWAYS */}
      <section className="relative overflow-hidden bg-purple-100 px-4 py-14 sm:px-6 sm:py-18">
        <div className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-pink-300/60" />
        <div className="absolute -bottom-24 -right-12 h-64 w-64 rounded-full bg-cyan-300/60" />
        <div className="relative mx-auto grid max-w-6xl overflow-hidden rounded-[2rem] border-4 border-white bg-white shadow-[0_18px_50px_rgba(126,34,206,0.22)] lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="p-6 sm:p-9 lg:p-10">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/ads"
                className="inline-flex rounded-full bg-purple-600 px-4 py-2 text-xs font-black uppercase tracking-[0.16em] text-white transition hover:bg-purple-700"
              >
                Ads
              </Link>
              <span className="rounded-full bg-yellow-300 px-4 py-2 text-xs font-black uppercase tracking-wide text-slate-950">
                {backyardOpen ? `${giveawayMonth} giveaway · Enter free` : "Current promotions"}
              </span>
            </div>
            <h2 className="mt-5 text-balance text-3xl font-black tracking-tight text-slate-950 sm:text-5xl">
              {backyardOpen ? `${giveawayMonth} Giveaway: win a Backyard Takeover!` : "Giveaways, deals and big fun!"}
            </h2>
            <p className="mt-4 max-w-3xl text-pretty text-base font-semibold leading-7 text-slate-700 sm:text-lg">
              {backyardOpen ? backyard.campaign.prize : "See our current promotions and community campaigns in one place."}
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href={backyardOpen ? BACKYARD_LANDING_PATH : "/ads"}
                className="inline-flex min-h-13 items-center justify-center rounded-full bg-orange-500 px-7 py-3 text-center text-base font-black text-white shadow-[0_6px_0_#c2410c] transition hover:-translate-y-0.5 hover:bg-orange-400"
              >
                {backyardOpen ? "Enter the giveaway" : "See current promotions"}
              </Link>
              <Link
                href="/ads"
                className="inline-flex min-h-13 items-center justify-center rounded-full border-2 border-pink-300 bg-pink-50 px-7 py-3 text-center text-base font-black text-pink-800 transition hover:-translate-y-0.5 hover:bg-pink-100"
              >
                View all ads &amp; giveaways
              </Link>
            </div>
          </div>
          <Link
            href="/ads"
            className="flex min-h-36 items-center justify-center bg-[linear-gradient(135deg,#f9a8d4_0%,#facc15_48%,#67e8f9_100%)] px-8 py-10 text-center text-slate-950 transition hover:brightness-105 lg:min-h-full lg:w-72"
          >
            <span>
              <span className="block text-xs font-black uppercase tracking-[0.18em]">See all</span>
              <span className="mt-2 block text-3xl font-black leading-none">Ads &amp;<br />Giveaways</span>
            </span>
          </Link>
        </div>
      </section>

      {/* INDOOR FACILITY */}
      <section id="open-play" className="bg-cyan-100 px-4 py-20 sm:px-6">
        <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
          <div>
            <span className="inline-flex rounded-full border border-cyan-200 bg-white px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-cyan-800">
              Indoor Play Area
            </span>
            <h2 className="mt-5 text-balance text-3xl font-black tracking-tight sm:text-5xl">
              Come play indoors, then party in a real party room.
            </h2>
            <p className="mt-5 text-pretty text-base leading-8 text-slate-700 sm:text-lg">
              Jumping Jax is an indoor play area in Greenwood with open play
              hours, inflatable fun, seating for families, concessions, and
              birthday party options. Families choose us because kids can move,
              bounce, slide, and celebrate in one place while parents have a
              simple reservation process and a team that handles the setup.
            </p>
          </div>

          <div className="rounded-3xl border-2 border-white bg-white/80 p-5 shadow-[0_14px_36px_rgba(6,182,212,0.16)] sm:p-6">
            {homepagePhoto && (
              <div className="mb-6 overflow-hidden rounded-2xl border-2 border-cyan-100 bg-white shadow-[0_10px_24px_rgba(6,182,212,0.14)]">
                <Image
                  src={homepagePhoto.src}
                  alt={homepagePhoto.alt}
                  width={homepagePhoto.width}
                  height={homepagePhoto.height}
                  unoptimized={homepagePhoto.src.startsWith("/api/")}
                  sizes="(max-width: 1024px) 92vw, 28rem"
                  className="h-auto w-full object-contain"
                />
              </div>
            )}
            <h3 className="text-2xl font-black">{holiday ? "Holiday Open Play Hours" : "Open Play Hours"}</h3>
            {holiday && <p className="mt-2 text-sm font-bold text-red-800">December 21, 2026 – January 4, 2027</p>}
            <div className="mt-5 grid gap-3 text-base font-semibold text-slate-800">
              {(holiday ? holidayDisplayRows : regularHours).map((row) => (
                <p key={row.day} className={row.closed && holiday ? "font-black text-red-700" : undefined}>
                  {row.day}: {row.hours}
                </p>
              ))}
            </div>
            <Link
              href="/facility-parties"
              className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-pink-500 px-6 text-base font-bold text-white shadow-sm shadow-pink-900/20 transition hover:bg-pink-600 active:scale-[0.99]"
            >
              Request a Facility Party
            </Link>
          </div>
        </div>
      </section>

      {/* FEATURED — strongest SKUs first (see HOMEPAGE_FEATURED in data/rentals) */}
      <section className="bg-pink-50 px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto mb-14 max-w-3xl text-center">
            <span className="inline-flex rounded-full border border-pink-200 bg-pink-100 px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-pink-800">
              Popular right now
            </span>
            <h2 className="mt-5 text-balance text-3xl font-black tracking-tight sm:text-5xl">
              Popular inflatable rentals in Greenwood, SC
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-pretty text-base leading-7 text-slate-600 sm:text-lg">
              Compare bounce houses, water slides, combos, and other party rentals,
              then open any card for details and online booking.
            </p>
          </div>

          <div className="grid gap-8 md:grid-cols-3 md:gap-7 lg:gap-8">
            {featured.map((rental, index) => (
              <div
                key={rental.id}
                className="flex min-h-0 flex-col overflow-hidden rounded-2xl border-2 border-cyan-100 bg-white p-6 shadow-[0_14px_36px_rgba(236,72,153,0.16)] sm:p-7"
              >
                <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-2xl bg-slate-900">
                  {rental.imageSrc ? (
                    <Image
                      src={rental.imageSrc}
                      alt={rental.imageAlt}
                      fill
                      priority={index === 0}
                      fetchPriority={index === 0 ? "high" : "low"}
                      sizes={FEATURED_IMAGE_SIZES}
                      quality={index === 0 ? 82 : 74}
                      className="object-cover object-center"
                    />
                  ) : null}
                </div>

                <h3 className="mt-5 line-clamp-2 min-h-[2.75rem] text-pretty text-xl font-bold leading-snug sm:text-2xl">
                  {rental.title}
                </h3>

                <p className="mt-3 line-clamp-3 min-h-[4rem] flex-1 text-pretty text-sm leading-relaxed text-slate-600 sm:text-base">
                  {rental.shortDescription}
                </p>

                <p className="mt-4 text-sm font-semibold text-pink-700">
                  From ${rental.startingPrice}
                </p>

                <Link
                  href={rentalDetailPath(rental)}
                  className="mt-6 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-cyan-500 px-6 text-center text-base font-bold text-white shadow-sm shadow-cyan-900/20 transition duration-200 hover:bg-cyan-600 active:scale-[0.99] sm:min-h-14"
                >
                  View details & book
                </Link>
              </div>
            ))}
          </div>

          <div className="mt-14 flex flex-col items-center gap-4 border-t border-sky-100 pt-12 text-center sm:flex-row sm:justify-center sm:gap-6">
            <p className="max-w-md text-sm leading-relaxed text-slate-600">
              Want the full lineup? Browse by category—water slides, combos, dry
              slides, and more.
            </p>
            <Link
              href="/rentals"
              className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full border border-pink-200 bg-pink-100 px-8 py-3 text-base font-bold text-pink-800 transition hover:bg-pink-200"
            >
              Browse all categories
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap justify-center gap-2 sm:gap-3">
            {CATEGORY_BROWSE_ORDER.slice(0, 5).map((id) => (
              <Link
                key={id}
                href={`/rentals/${id}`}
                className="rounded-full border border-cyan-100 bg-white px-4 py-2 text-xs font-bold uppercase tracking-wide text-cyan-800 shadow-sm transition hover:border-cyan-300 hover:bg-cyan-50 sm:text-sm"
              >
                {CATEGORY_COPY[id].title}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* WHY CHOOSE US */}
      <section className="bg-lime-100 px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-5xl text-center">
          <h2 className="mb-14 text-balance text-3xl font-black sm:text-5xl">
            Why Greenwood Families Choose Jumping Jax
          </h2>

          <div className="grid gap-10 md:grid-cols-3 md:gap-8">
            <div>
              <h3 className="mb-3 text-2xl font-bold text-pink-700">
                Clean Equipment
              </h3>

              <p className="text-pretty text-slate-600">
                Every inflatable is cleaned and inspected at delivery.
              </p>
            </div>

            <div>
              <h3 className="mb-3 text-2xl font-bold text-cyan-700">
                Reliable Delivery
              </h3>

              <p className="text-pretty text-slate-600">
                On-time setup and pickup across surrounding areas.
              </p>
            </div>

            <div>
              <h3 className="mb-3 text-2xl font-bold text-lime-700">
                Easy Booking
              </h3>

              <p className="text-pretty text-slate-600">
                Send your request online. No Facebook message is required to
                start a booking.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SERVICE AREAS */}
      <section className="bg-cyan-100 px-4 py-24 sm:px-6">
        <div className="mx-auto max-w-5xl text-center">
          <h2 className="mb-10 text-balance text-3xl font-black sm:text-5xl">
            Inflatable Rental Delivery Around Greenwood, SC
          </h2>

          <p className="mx-auto mb-10 max-w-3xl text-pretty text-base leading-7 text-slate-700 sm:text-lg">
            Jumping Jax provides bounce house rentals, water slide rentals, foam
            parties, and party equipment across Greenwood and nearby communities.
            {" "}<Link href="/service-area" className="font-bold text-cyan-800 underline">Confirm delivery for your event location</Link>.
          </p>

          <div className="flex flex-wrap justify-center gap-3 text-lg sm:gap-4">
            {SERVICE_AREAS.map((area, index) => {
              const colors = [
                "bg-pink-500",
                "bg-cyan-500",
                "bg-lime-500",
                "bg-orange-500",
                "bg-sky-500",
                "bg-fuchsia-500",
                "bg-emerald-500",
                "bg-amber-500",
              ];
              return (
                <span
                  key={area}
                  className={`${colors[index % colors.length]} rounded-full px-6 py-3 font-bold text-white`}
                >
                  {area}
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* CONTACT */}
      <section id="contact" className="bg-white px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-5xl text-center">
          <span className="inline-flex rounded-full border border-pink-200 bg-pink-100 px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-pink-800">
            Contact Us
          </span>
          <h2 className="mt-5 text-balance text-3xl font-black tracking-tight sm:text-5xl">
            Need help choosing the right party setup?
          </h2>
          <div className="mt-8 grid gap-4 text-lg font-bold sm:grid-cols-3">
            <a
              href={phoneHref}
              className="rounded-3xl border-2 border-cyan-100 bg-cyan-50 px-5 py-6 text-cyan-900 transition hover:bg-cyan-100"
            >
              {settings.websiteText.contactPhone}
            </a>
            <a
              href={`mailto:${settings.websiteText.contactEmail}`}
              className="rounded-3xl border-2 border-pink-100 bg-pink-50 px-5 py-6 text-pink-900 transition hover:bg-pink-100"
            >
              {settings.websiteText.contactEmail}
            </a>
            <a
              href={mapsHref}
              className="rounded-3xl border-2 border-yellow-100 bg-yellow-50 px-5 py-6 text-yellow-950 transition hover:bg-yellow-100"
            >
              {settings.websiteText.contactAddress}
            </a>
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="bg-yellow-300 px-4 py-24 text-center text-slate-950 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <h2 className="mb-6 text-balance text-4xl font-black sm:text-6xl">
            Ready To Book Your Event?
          </h2>

          <p className="mb-10 text-pretty text-lg font-medium sm:text-2xl">
            Reserve your inflatable rental today before dates fill up.
          </p>

          <Link
            href="/rentals"
            className="inline-flex min-h-14 items-center justify-center rounded-full bg-black px-10 py-4 text-xl font-bold text-white shadow-lg shadow-black/25 transition hover:bg-slate-900 active:scale-[0.98]"
          >
            Start Your Booking
          </Link>
        </div>
      </section>
    </main>
  );
}
