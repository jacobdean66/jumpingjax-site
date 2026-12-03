import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  RentalAddToRequestButton,
  RentalBookingPanel,
  RentalCartButton,
} from "@/components/booking/RentalBookingPanel";
import { RentalAvailabilityScrollCue } from "@/components/rental-detail/RentalAvailabilityScrollCue";
import RentalGallery from "@/components/rental-detail/RentalGallery";
import { RelatedRentals } from "@/components/rentals/RelatedRentals";
import { RentalPromotionNotice } from "@/components/booking/RentalPromotion";
import {
  CATEGORY_COPY,
  RENTALS,
  isCategoryId,
} from "@/data/rentals";
import { isFoamPartyRentalItem } from "@/lib/rentals/rental-pricing-text";
import { isInflatablePromotionCategory } from "@/lib/rentals/ad-promotion";
import {
  getWebsiteRentalInCategory,
  loadWebsiteRentals,
} from "@/lib/rentals/public-catalog";
import {
  createJsonLdScript,
  generateBreadcrumbSchema,
  generateMetadata as buildPageMetadata,
  generateProductSchema,
  getCanonicalUrl,
} from "@/lib/metadata";

type Props = { params: Promise<{ category: string; slug: string }> };

export const dynamic = "force-dynamic";

export function generateStaticParams() {
  return RENTALS.map((r) => ({
    category: r.categoryId,
    slug: r.slug,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { category, slug } = await params;
  const websiteRentals = await loadWebsiteRentals();
  const rental = websiteRentals.find(
    (item) => item.categoryId === category && item.slug === slug,
  );
  if (!rental) return { title: "Rental | Jumping Jax" };
  return buildPageMetadata({
    title: `${rental.title} Rental in Greenwood, SC`,
    description: `Rent the ${rental.title} from Jumping Jax for birthdays and events in Greenwood, SC. View details, pricing, and request your date online.`,
    canonicalUrl: getCanonicalUrl(`/rentals/${category}/${slug}`),
    ogImage: rental.imageSrc,
    keywords: [
      `${rental.title} rental Greenwood SC`,
      `${CATEGORY_COPY[rental.categoryId].title.toLowerCase()} Greenwood SC`,
      "inflatable rentals Greenwood SC",
    ],
  });
}

export default async function RentalDetailPage({ params }: Props) {
  const { category, slug } = await params;
  if (!isCategoryId(category)) notFound();

  const websiteRentals = await loadWebsiteRentals();
  const rental = await getWebsiteRentalInCategory(category, slug);
  if (!rental) notFound();

  const initialUnavailableYmds: string[] = [];
  const availabilityLoadError = null;

  const cat = CATEGORY_COPY[rental.categoryId];
  const detailPath = `/rentals/${rental.categoryId}/${rental.slug}`;

  return (
    <main className="min-h-screen scroll-smooth bg-[#071326] px-4 pb-8 pt-8 text-white sm:px-6 sm:pt-10 lg:px-8">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={createJsonLdScript([
          generateBreadcrumbSchema([
            { name: "Home", path: "/" },
            { name: "Rentals", path: "/rentals" },
            { name: cat.title, path: `/rentals/${rental.categoryId}` },
            { name: rental.title, path: detailPath },
          ]),
          generateProductSchema(
            rental.title,
            rental.description,
            rental.startingPrice,
            rental.imageSrc,
            detailPath,
            cat.title,
          ),
        ])}
      />
      <article className="mx-auto max-w-4xl pb-28 sm:pb-32">
        <nav className="text-sm font-semibold text-slate-400">
          <Link href="/rentals" className="text-cyan-200 hover:text-cyan-100">
            Rentals
          </Link>
          <span className="mx-2 text-slate-600">/</span>
          <Link
            href={`/rentals/${rental.categoryId}`}
            className="text-cyan-200 hover:text-cyan-100"
          >
            {cat.title}
          </Link>
          <span className="mx-2 text-slate-600">/</span>
          <span className="text-slate-200">{rental.title}</span>
        </nav>

        <div className="mt-6">
          <RentalGallery rental={rental} />
        </div>
        <header className="mt-6">
          <span className="inline-flex rounded-full border border-cyan-200/25 bg-cyan-300/15 px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-cyan-100">
            {cat.title}
          </span>
          <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-5xl">
            {rental.title}
          </h1>
          <p className="mt-3 max-w-2xl text-pretty text-sm text-slate-200 sm:text-base">
            {rental.description}
          </p>
        </header>

        <RentalAvailabilityScrollCue />

        <div className="mt-5"><RentalPromotionNotice dark /></div>

        {rental.dimensions && Object.values(rental.dimensions).some((value) => value != null) && (
          <section className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6">
            <h2 className="text-sm font-black uppercase tracking-wide text-cyan-200">Dimensions</h2>
            <p className="mt-3 text-base text-slate-200">
              {[
                ["Length", rental.dimensions.lengthFt],
                ["Width", rental.dimensions.widthFt],
                ["Height", rental.dimensions.heightFt],
              ].filter((entry) => entry[1] != null).map(([label, value]) => `${label}: ${value} ft`).join(" · ")}
            </p>
          </section>
        )}

        <section className="mt-8 rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6">
          <h2 className="text-sm font-black uppercase tracking-wide text-cyan-200">
            Pricing
          </h2>
          <p className="mt-3 text-3xl font-black text-white">
            {isFoamPartyRentalItem(rental.slug)
              ? `Packages from $${rental.startingPrice}`
              : `$${rental.startingPrice} — One Day`}
          </p>
          <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed text-slate-300">
            {isFoamPartyRentalItem(rental.slug)
              ? "Choose a foam party package below. Delivery is estimated separately."
              : "The listed catalog price is the standard one-day rental price. Delivery is estimated separately."}
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6">
          <h2 className="text-sm font-black uppercase tracking-wide text-cyan-200">
            Age recommendations
          </h2>
          <p className="mt-3 text-base leading-relaxed text-slate-200">
            {rental.ageRecommendation}
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6">
          <h2 className="text-sm font-black uppercase tracking-wide text-cyan-200">
            Setup requirements
          </h2>
          <ul className="mt-4 list-inside list-disc space-y-2 text-slate-200 marker:text-cyan-400">
            {rental.setupRequirements.map((req) => (
              <li key={req} className="ps-1 leading-relaxed">
                {req}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-slate-300">
              Add rentals to your cart, then checkout below.
            </p>
            <RentalCartButton />
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch">
            <RentalAddToRequestButton
              rental_item={rental.slug}
              rental_name={rental.title}
              starting_price={rental.startingPrice}
              keepShoppingHref={`/rentals/${rental.categoryId}`}
            />
            <Link
              href={`/rentals/${rental.categoryId}`}
              className="inline-flex min-h-14 flex-1 items-center justify-center rounded-full border border-white/25 bg-white/5 px-6 py-4 text-center text-lg font-bold text-white transition hover:bg-white/10 active:scale-[0.98] sm:text-xl"
            >
              Back to {cat.title}
            </Link>
          </div>
        </section>

        <div className="mt-10">
          <RentalBookingPanel
            rental_item={rental.slug}
            rentalTitle={rental.title}
            startingPrice={rental.startingPrice}
            catalogPrices={Object.fromEntries(
              websiteRentals.map((item) => [item.slug, item.startingPrice]),
            )}
            promotionEligibleSlugs={websiteRentals.filter(item => isInflatablePromotionCategory(item.categoryId)).map(item => item.slug)}
            initialUnavailableYmds={initialUnavailableYmds}
            availabilityLoadError={availabilityLoadError}
          />
        </div>

        <RelatedRentals rental={rental} />
      </article>
    </main>
  );
}
