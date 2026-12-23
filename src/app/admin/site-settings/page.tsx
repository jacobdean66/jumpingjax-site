import { easternDate } from "@/lib/holiday-hours";
import Image from "next/image";
import { activeHomepagePhoto, resolveHomepagePlan } from "@/lib/homepage-photo";
import { loadHomepagePhoto, homepagePhotoRevision } from "@/lib/admin/homepage-photo-store";
import { loadSiteSettings } from "@/lib/admin/site-settings";
import {
  formatUsd,
  priceFacilityPartyWithConfig,
} from "@/lib/facility-parties/pricing";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import {
  AdminAuthError,
  AdminHeader,
  AdminNav,
  AdminShell,
} from "../_components";
import SocialPostsInstructionManual from "./SocialPostsInstructionManual";

export const dynamic = "force-dynamic";

type Props = {
  searchParams?: Promise<{ token?: string; message?: string; error?: string; photo?: string }>;
};

type PriceInput = {
  name: string;
  label: string;
  help: string;
  value: number;
};

const inputClassName =
  "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base font-semibold text-slate-950 outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200";

function settingsHref(token: string, path: string): string {
  const query = token ? `?token=${encodeURIComponent(token)}` : "";
  return `${path}${query}`;
}

function FormFooter({ label }: { label: string }) {
  return (
    <div className="mt-5 border-t border-slate-200 pt-5">
      <button
        type="submit"
        className="inline-flex rounded-full bg-slate-950 px-5 py-3 text-sm font-black text-white transition hover:bg-slate-800"
      >
        {label}
      </button>
    </div>
  );
}

export default async function AdminSiteSettingsPage({ searchParams }: Props) {
  const resolved = await searchParams;
  const token = resolved?.token ?? "";
  const auth = await verifyAdminOwnerAccess(token);

  if (!auth.ok) {
    return <AdminAuthError reason={auth.reason} />;
  }

  const [settings, photoSetting] = await Promise.all([loadSiteSettings(), loadHomepagePhoto()]);
  const now = new Date();
  const homepagePhoto = activeHomepagePhoto(photoSetting, now);
  const photoPlan = resolveHomepagePlan(photoSetting, now);
  const photoRevision = homepagePhotoRevision(photoSetting);
  const today = easternDate(now);
  const tomorrow = new Date(Date.parse(today + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  const photoDateClass = inputClassName + " min-w-0 max-w-full [min-inline-size:0]";
  const priceRows = [
    {
      label: "10 kid public party",
      context: "Room 10, 90 minutes",
      price: priceFacilityPartyWithConfig(
        {
          partyKind: "public",
          roomId: "room-10",
          date: "2026-07-15",
          durationMinutes: 90,
          addonSubtotal: 0,
        },
        settings.facilityPricing,
      ).packagePrice,
    },
    {
      label: "20 kid public party",
      context: "Room 20, 90 minutes, Wednesday/Thursday",
      price: priceFacilityPartyWithConfig(
        {
          partyKind: "public",
          roomId: "room-20",
          date: "2026-07-15",
          durationMinutes: 90,
          addonSubtotal: 0,
        },
        settings.facilityPricing,
      ).packagePrice,
    },
    {
      label: "20 kid private party",
      context: "Room 20, 90 minutes, Monday–Thursday baseline",
      price: priceFacilityPartyWithConfig(
        {
          partyKind: "private",
          roomId: "room-20",
          date: "2026-07-13",
          durationMinutes: 90,
          addonSubtotal: 0,
        },
        settings.facilityPricing,
      ).packagePrice,
    },
  ];
  const priceInputs: PriceInput[] = [
    {
      name: "publicRoom10",
      label: "10 kid public party",
      help: "Room 10, 90 minutes",
      value: settings.facilityPricing.publicRoom10,
    },
    {
      name: "publicRoom20Weekday",
      label: "20 kid public party, Wed/Thu",
      help: "Room 20, 90 minutes",
      value: settings.facilityPricing.publicRoom20Weekday,
    },
    {
      name: "publicRoom20Weekend",
      label: "20 kid public party, Fri/Sat",
      help: "Room 20, 90 minutes",
      value: settings.facilityPricing.publicRoom20Weekend,
    },
    {
      name: "privateWeekday90",
      label: "Private party, Mon–Thu, 90 minutes",
      help: "Full facility",
      value: settings.facilityPricing.privateWeekday90,
    },
    {
      name: "privateWeekday120",
      label: "Private party, Mon–Thu, 120 minutes",
      help: "Full facility",
      value: settings.facilityPricing.privateWeekday120,
    },
    {
      name: "privateWeekend90",
      label: "Private party, Fri/Sat/Sun, 90 minutes",
      help: "Full facility",
      value: settings.facilityPricing.privateWeekend90,
    },
    {
      name: "privateWeekend120",
      label: "Private party, Fri/Sat/Sun, 120 minutes",
      help: "Full facility",
      value: settings.facilityPricing.privateWeekend120,
    },
    {
      name: "privateAny180",
      label: "Private party, any day, 180 minutes",
      help: "Full facility",
      value: settings.facilityPricing.privateAny180,
    },
  ];

  return (
    <AdminShell>
      <AdminHeader eyebrow="Owner Settings" title="Website Settings" />
      <AdminNav token={token} role={auth.role} active="site-settings" />

      {resolved?.message ? (
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-black text-emerald-900">
          {resolved.message}
        </div>
      ) : null}
      {resolved?.error ? (
        <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm font-black text-rose-900">
          {resolved.error}
        </div>
      ) : null}

      <details className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-lg font-black text-slate-950 [&::-webkit-details-marker]:hidden">Rental Catalog<span aria-hidden="true" className="text-sky-700">＋</span></summary>
        <div className="border-t border-slate-200 p-4 sm:p-5">
      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-sky-700">
          Rental Catalog
        </p>
        <h2 className="mt-2 text-2xl font-black">Add or change rental items</h2>
        <p className="mt-2 max-w-3xl text-sm font-semibold leading-relaxed text-slate-600">
          Rental item names, prices, descriptions, categories, photos, and
          visibility are edited in the Inventory editor.
        </p>
        <p className="mt-5 text-sm font-bold text-amber-800">
          The inventory editor is temporarily hidden while its authorization and
          production workflow receive separate validation.
        </p>
      </section>
        </div>
      </details>

      <details className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-lg font-black text-slate-950 [&::-webkit-details-marker]:hidden">Social Posts<span aria-hidden="true" className="text-sky-700">＋</span></summary>
        <div className="border-t border-slate-200 p-4 sm:p-5">
      <SocialPostsInstructionManual
        socialPostsHref={settingsHref(token, "/admin/social-posts")}
      />
        </div>
      </details>

      <details className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-lg font-black text-slate-950 [&::-webkit-details-marker]:hidden">Party Pricing<span aria-hidden="true" className="text-sky-700">＋</span></summary>
        <div className="border-t border-slate-200 p-4 sm:p-5">
<form
        action="/api/admin/site-settings"
        method="post"
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="action" value="facility-pricing" />
        <div className="border-b border-slate-200 pb-4">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-sky-700">
            Facility Party Prices
          </p>
          <h2 className="mt-2 text-2xl font-black">Change party prices</h2>
          <p className="mt-2 max-w-4xl text-sm font-semibold leading-relaxed text-slate-600">
            These prices feed the facility party page, customer price preview,
            and the server total saved on each booking.
          </p>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {priceRows.map((row) => (
            <div
              key={row.label}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4"
            >
              <p className="font-black text-slate-950">{row.label}</p>
              <p className="mt-1 text-sm font-semibold text-slate-500">
                {row.context}
              </p>
              <p className="mt-2 text-2xl font-black text-slate-950">
                {formatUsd(row.price)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {priceInputs.map((field) => (
            <label key={field.name} className="block">
              <span className="text-sm font-black text-slate-900">
                {field.label}
              </span>
              <span className="mt-0.5 block text-xs font-semibold text-slate-500">
                {field.help}
              </span>
              <input
                type="number"
                name={field.name}
                min="0"
                step="0.01"
                defaultValue={field.value}
                className={inputClassName}
              />
            </label>
          ))}
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Tax percent
            </span>
            <span className="mt-0.5 block text-xs font-semibold text-slate-500">
              Enter 7 for 7%.
            </span>
            <input
              type="number"
              name="taxPercent"
              min="0"
              max="100"
              step="0.01"
              defaultValue={settings.facilityPricing.taxRate * 100}
              className={inputClassName}
            />
          </label>
        </div>
        <FormFooter label="Save facility prices" />
      </form>
        </div>
      </details>

      <details className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-lg font-black text-slate-950 [&::-webkit-details-marker]:hidden">Business Hours<span aria-hidden="true" className="text-sky-700">＋</span></summary>
        <div className="border-t border-slate-200 p-4 sm:p-5">
<form
        action="/api/admin/site-settings"
        method="post"
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="action" value="business-hours" />
        <div className="border-b border-slate-200 pb-4">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-sky-700">
            Business Info
          </p>
          <h2 className="mt-2 text-2xl font-black">Change website hours</h2>
          <p className="mt-2 text-sm font-semibold text-slate-600">
            Use the Closed checkbox for days that should show as closed.
          </p>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {settings.businessHours.map((row, index) => (
            <div key={row.day} className="rounded-xl bg-slate-50 p-4">
              <label className="block">
                <span className="text-sm font-black text-slate-900">
                  {row.day}
                </span>
                <input
                  type="text"
                  name={`hours-${index}`}
                  defaultValue={row.hours}
                  className={inputClassName}
                />
              </label>
              <label className="mt-3 flex items-center gap-2 text-sm font-black text-slate-700">
                <input
                  type="checkbox"
                  name={`closed-${index}`}
                  defaultChecked={row.closed === true}
                  className="h-4 w-4 accent-sky-600"
                />
                Closed
              </label>
            </div>
          ))}
        </div>
        <FormFooter label="Save hours" />
      </form>
        </div>
      </details>

      <details id="homepage-photo" open={resolved?.photo === "1" || undefined} className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-lg font-black text-slate-950 [&::-webkit-details-marker]:hidden">Homepage Photos<span aria-hidden="true" className="text-sky-700">＋</span></summary>
        <div className="border-t border-slate-200 p-4 sm:p-5">
          <p className="text-sm font-semibold text-slate-600">Manage the public photo above Open Play hours. Photos change automatically at midnight Eastern on their scheduled start dates, without changing business hours.</p>
          {!photoPlan && <p role="alert" className="mt-3 text-sm font-bold text-red-700">Photo storage could not be checked. Refresh before editing.</p>}
          <section className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-xl font-black">Current homepage photo</h2>
            {homepagePhoto ? (
              <>
                <p className="mt-2 text-sm font-bold text-emerald-800">Showing now{homepagePhoto.expiresOn ? ` through ${homepagePhoto.expiresOn}` : ""}.</p>
                <Image src={homepagePhoto.src} alt={homepagePhoto.alt} width={homepagePhoto.width} height={homepagePhoto.height} unoptimized={homepagePhoto.src.startsWith("/api/")} className="mt-3 max-h-80 w-auto max-w-full rounded-lg object-contain" />
                {!auth.identity.readOnly && (
                  <>
                    <form action="/api/admin/site-settings/homepage-photo" method="post" className="mt-4 grid gap-3">
                      <input type="hidden" name="action" value="save-end" />
                      <input type="hidden" name="revision" value={photoRevision} />
                      <input type="hidden" name="id" value={homepagePhoto.id} />
                      <label className="block min-w-0 text-sm font-black text-slate-900">Show through (optional)
                        <input type="date" name="expiresOn" defaultValue={homepagePhoto.expiresOn ?? ""} min={today} className={photoDateClass} />
                        <span className="mt-1 block text-xs font-semibold text-slate-500">Leave blank to keep showing until the next scheduled photo starts or you replace or remove it.</span>
                      </label>
                      <button type="submit" className="w-fit rounded-full bg-slate-950 px-5 py-3 text-sm font-black text-white">Save show-through date</button>
                    </form>
                    <form action="/api/admin/site-settings/homepage-photo" method="post" className="mt-3">
                      <input type="hidden" name="action" value="remove" />
                      <input type="hidden" name="revision" value={photoRevision} />
                      <input type="hidden" name="id" value={homepagePhoto.id} />
                      <button type="submit" className="rounded-full border border-red-300 px-5 py-3 text-sm font-black text-red-800 hover:bg-red-50">Remove current photo</button>
                    </form>
                  </>
                )}
              </>
            ) : <p className="mt-2 text-sm font-bold text-slate-500">No photo currently showing.</p>}
          </section>
          {photoPlan && !auth.identity.readOnly && (
            <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-xl font-black">Upload or schedule a photo</h2>
              <form action="/api/admin/site-settings/homepage-photo" method="post" encType="multipart/form-data" className="mt-4 grid gap-4">
                <input type="hidden" name="action" value="upload" />
                <input type="hidden" name="revision" value={photoRevision} />
                <label className="block min-w-0 text-sm font-black text-slate-900">Choose a photo
                  <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required className={inputClassName + " min-w-0 max-w-full"} />
                  <span className="mt-1 block text-xs font-semibold text-slate-500">JPG, PNG or WebP, up to 3 MB. Only upload images intended for public viewing.</span>
                </label>
                <label className="block text-sm font-black text-slate-900">Image description (optional)
                  <input type="text" name="alt" maxLength={180} placeholder="Homepage announcement" className={inputClassName} />
                </label>
                <label className="block min-w-0 text-sm font-black text-slate-900">Start showing (optional)
                  <input type="date" name="startsOn" min={today} className={photoDateClass} />
                  <span className="mt-1 block text-xs font-semibold text-slate-500">Leave blank to publish now. A future date schedules the next photo.</span>
                </label>
                <label className="block min-w-0 text-sm font-black text-slate-900">Show through (optional)
                  <input type="date" name="expiresOn" min={today} className={photoDateClass} />
                  <span className="mt-1 block text-xs font-semibold text-slate-500">Leave blank to show until another photo replaces it.</span>
                </label>
                <FormFooter label="Upload or schedule photo" />
              </form>
            </section>
          )}
          <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-xl font-black">Scheduled photos</h2>
            {!photoPlan?.scheduled.length && <p className="mt-2 text-sm font-semibold text-slate-500">No upcoming photos scheduled.</p>}
            {photoPlan?.scheduled.map(({startsOn,photo}) => (
              <article key={photo.id} className="mt-4 rounded-xl border border-slate-200 p-3">
                <div className="flex items-start gap-3">
                  <Image src={`/api/admin/site-settings/homepage-photo?v=${photo.id}`} alt={photo.alt} width={photo.width} height={photo.height} unoptimized className="h-24 w-24 shrink-0 rounded-lg object-contain bg-slate-50" />
                  <div className="min-w-0"><p className="font-black break-words">{photo.alt}</p><p className="text-sm font-semibold text-slate-600">Starts {startsOn}{photo.expiresOn ? ` · Through ${photo.expiresOn}` : ""}</p></div>
                </div>
                {!auth.identity.readOnly && (
                  <>
                    <form action="/api/admin/site-settings/homepage-photo" method="post" className="mt-3 grid gap-3">
                      <input type="hidden" name="action" value="save-scheduled" />
                      <input type="hidden" name="revision" value={photoRevision} />
                      <input type="hidden" name="id" value={photo.id} />
                      <label className="block min-w-0 text-sm font-black text-slate-900">Start showing
                        <input type="date" name="startsOn" required defaultValue={startsOn} min={tomorrow} className={photoDateClass} />
                      </label>
                      <label className="block min-w-0 text-sm font-black text-slate-900">Show through
                        <input type="date" name="expiresOn" defaultValue={photo.expiresOn ?? ""} min={tomorrow} className={photoDateClass} />
                      </label>
                      <button type="submit" className="w-fit rounded-full bg-slate-950 px-5 py-3 text-sm font-black text-white">Save schedule</button>
                    </form>
                    <form action="/api/admin/site-settings/homepage-photo" method="post" className="mt-3">
                      <input type="hidden" name="action" value="cancel-scheduled" />
                      <input type="hidden" name="revision" value={photoRevision} />
                      <input type="hidden" name="id" value={photo.id} />
                      <button type="submit" className="rounded-full border border-red-300 px-5 py-3 text-sm font-black text-red-800">Cancel scheduled photo</button>
                    </form>
                  </>
                )}
              </article>
            ))}
          </section>
        </div>
      </details>

      <details className="mt-3 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-lg font-black text-slate-950 [&::-webkit-details-marker]:hidden">Website Text<span aria-hidden="true" className="text-sky-700">＋</span></summary>
        <div className="border-t border-slate-200 p-4 sm:p-5">
<form
        action="/api/admin/site-settings"
        method="post"
        className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="action" value="website-text" />
        <div className="border-b border-slate-200 pb-4">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-sky-700">
            Website Text
          </p>
          <h2 className="mt-2 text-2xl font-black">Change website text</h2>
          <p className="mt-2 text-sm font-semibold text-slate-600">
            This stores the owner-editable copy for the main website pages.
          </p>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Business tagline
            </span>
            <input
              type="text"
              name="businessTagline"
              defaultValue={settings.websiteText.businessTagline}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Contact phone
            </span>
            <input
              type="text"
              name="contactPhone"
              defaultValue={settings.websiteText.contactPhone}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Contact email
            </span>
            <input
              type="email"
              name="contactEmail"
              defaultValue={settings.websiteText.contactEmail}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Contact address
            </span>
            <input
              type="text"
              name="contactAddress"
              defaultValue={settings.websiteText.contactAddress}
              className={inputClassName}
            />
          </label>
          <label className="block md:col-span-2">
            <span className="text-sm font-black text-slate-900">
              Business description
            </span>
            <textarea
              name="businessDescription"
              rows={3}
              defaultValue={settings.websiteText.businessDescription}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Home page title
            </span>
            <input
              type="text"
              name="homeTitle"
              defaultValue={settings.websiteText.homeTitle}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Rentals page title
            </span>
            <input
              type="text"
              name="rentalsTitle"
              defaultValue={settings.websiteText.rentalsTitle}
              className={inputClassName}
            />
          </label>
          <label className="block md:col-span-2">
            <span className="text-sm font-black text-slate-900">
              Home page description
            </span>
            <textarea
              name="homeDescription"
              rows={3}
              defaultValue={settings.websiteText.homeDescription}
              className={inputClassName}
            />
          </label>
          <label className="block md:col-span-2">
            <span className="text-sm font-black text-slate-900">
              Rentals page description
            </span>
            <textarea
              name="rentalsDescription"
              rows={3}
              defaultValue={settings.websiteText.rentalsDescription}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Facility parties title
            </span>
            <input
              type="text"
              name="facilityPartiesTitle"
              defaultValue={settings.websiteText.facilityPartiesTitle}
              className={inputClassName}
            />
          </label>
          <label className="block">
            <span className="text-sm font-black text-slate-900">
              Contact page title
            </span>
            <input
              type="text"
              name="contactTitle"
              defaultValue={settings.websiteText.contactTitle}
              className={inputClassName}
            />
          </label>
          <label className="block md:col-span-2">
            <span className="text-sm font-black text-slate-900">
              Facility parties description
            </span>
            <textarea
              name="facilityPartiesDescription"
              rows={3}
              defaultValue={settings.websiteText.facilityPartiesDescription}
              className={inputClassName}
            />
          </label>
          <label className="block md:col-span-2">
            <span className="text-sm font-black text-slate-900">
              Contact page description
            </span>
            <textarea
              name="contactDescription"
              rows={3}
              defaultValue={settings.websiteText.contactDescription}
              className={inputClassName}
            />
          </label>
        </div>
        <FormFooter label="Save website text" />
      </form>
        </div>
      </details>
    </AdminShell>
  );
}
