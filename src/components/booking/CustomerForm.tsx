"use client";

import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";

import type { CheckoutErrors, RentalCheckoutStep } from "@/lib/rentals/checkout-validation";

export type CustomerFields = {
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  eventAddress: string;
  distanceMiles: string;
  setupSurface: string;
  setupAccess: string;
  setupNotes: string;
  paymentMethod: string;
};

type Props = {
  step: RentalCheckoutStep;
  errors: CheckoutErrors;
  value: CustomerFields;
  onChange: Dispatch<SetStateAction<CustomerFields>>;
};

type AddressDistanceResult = {
  formattedAddress: string;
  latitude: number;
  longitude: number;
  distanceMiles: number;
  distanceText: string | null;
  durationText: string | null;
  originAddress: string;
};

export function CustomerForm({ value, onChange, step, errors }: Props) {
  const verificationId = useRef(0);
  const [addressResult, setAddressResult] =
    useState<AddressDistanceResult | null>(null);
  const [addressLoading, setAddressLoading] = useState(false);
  const [addressError, setAddressError] = useState<string | null>(null);

  const patch = (partial: Partial<CustomerFields>) =>
    onChange(previous => ({ ...previous, ...partial }));

  const [outsideSelected, setOutsideSelected] = useState(false);
  const inside = value.setupSurface === "Indoor";
  const outside = !inside && (outsideSelected || ["Grass", "Concrete", "Asphalt", "Outdoor / other surface"].includes(value.setupSurface));
  function chooseLocation(location: "Inside" | "Outside" | "Decide later") {
    if ((inside && location === "Inside") || (outside && location === "Outside")) return;
    setOutsideSelected(location === "Outside");
    patch({
      setupSurface: location === "Inside" ? "Indoor" : location === "Outside" ? "" : "Decide later",
      setupAccess: "",
    });
  }

  const mapSrc = useMemo(() => {
    if (!addressResult) return null;
    const query = encodeURIComponent(
      `${addressResult.latitude},${addressResult.longitude}`,
    );
    return `https://www.google.com/maps?q=${query}&z=15&output=embed`;
  }, [addressResult]);

  const routeUrl = useMemo(() => {
    if (!addressResult) return null;
    const origin = encodeURIComponent(addressResult.originAddress);
    const destination = encodeURIComponent(addressResult.formattedAddress);
    return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}&travelmode=driving`;
  }, [addressResult]);

  const verifyAddress = async () => {
    const currentVerification = ++verificationId.current;
    setAddressLoading(true);
    setAddressError(null);
    setAddressResult(null);

    try {
      const res = await fetch("/api/rentals/address-distance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: value.eventAddress }),
      });
      const data = (await res.json().catch(() => null)) as
        | (Partial<AddressDistanceResult> & { error?: string })
        | null;

      if (
        !res.ok ||
        !data?.formattedAddress ||
        typeof data.distanceMiles !== "number"
      ) {
        throw new Error(data?.error || "We could not verify that address.");
      }

      const nextResult: AddressDistanceResult = {
        formattedAddress: data.formattedAddress,
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        distanceMiles: data.distanceMiles,
        distanceText: data.distanceText ?? null,
        durationText: data.durationText ?? null,
        originAddress: data.originAddress ?? "559 Beaudrot Rd, Greenwood, SC",
      };

      if (currentVerification !== verificationId.current) return;
      setAddressResult(nextResult);
      patch({
        eventAddress: nextResult.formattedAddress,
        distanceMiles: String(nextResult.distanceMiles),
      });
    } catch (error) {
      if (currentVerification !== verificationId.current) return;
      setAddressError(
        error instanceof Error
          ? error.message
          : "We could not verify that address.",
      );
    } finally {
      if (currentVerification === verificationId.current) setAddressLoading(false);
    }
  };

  const onAddressChange = (eventAddress: string) => {
    verificationId.current++;
    setAddressLoading(false);
    setAddressResult(null);
    setAddressError(null);
    patch({ eventAddress, distanceMiles: "" });
  };

  return (
    <div className={step === 4 ? "hidden" : "grid gap-4 sm:grid-cols-2"}>
        {(step === 1 || step === 2) && (
          <fieldset className="sm:col-span-2 rounded-xl border border-cyan-300/30 p-4">
            <legend className="px-1 text-base font-bold text-white">Will setup be inside or outside?</legend>
            <div className="flex flex-wrap gap-2">
              {(["Inside", "Outside", "Decide later"] as const).map((location) => {
                const chosen = location === "Inside" ? inside : location === "Outside" ? outside : !outside && value.setupSurface === "Decide later";
                return (
                  <button type="button" key={location} onClick={() => chooseLocation(location)}
                    aria-pressed={chosen}
                    className={`min-h-11 rounded-xl border px-4 font-bold ${chosen ? "border-cyan-200 bg-cyan-200 text-slate-950" : "border-white/30 text-white hover:bg-white/10"}`}>
                    {location}
                  </button>
                );
              })}
            </div>
            {inside && <p className="mt-3 text-sm text-cyan-100">For inflatables, check the clear height below lights, fans and beams. Include that height and the narrowest doorway in your setup notes. Our team will check the fit.</p>}
            {outside && <p className="mt-3 text-sm text-cyan-100">Choose the ground surface in delivery details. Include gates, slopes and power access in your notes.</p>}
            {value.setupNotes && <p className="mt-2 text-sm text-slate-300">If you changed locations, check your setup notes before continuing.</p>}
          </fieldset>
        )}
        <label className={step === 1 ? "block sm:col-span-2" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Full name
          </span>
          <input
            type="text"
            name="customerName"
            aria-invalid={Boolean(errors.customerName)}
            aria-describedby={errors.customerName ? "error-customerName" : undefined}
            required
            autoComplete="name"
            value={value.customerName}
            onChange={(e) => patch({ customerName: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition placeholder:text-slate-600 focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
            placeholder="Jordan Lee"
          />

          {errors.customerName && <p id="error-customerName" className="mt-2 text-sm font-semibold text-rose-200">{errors.customerName}</p>}
        </label>
        <label className={step === 1 ? "block" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Email
          </span>
          <input
            type="email"
            name="customerEmail"
            aria-invalid={Boolean(errors.customerEmail)}
            aria-describedby={errors.customerEmail ? "error-customerEmail" : undefined}
            required
            autoComplete="email"
            value={value.customerEmail}
            onChange={(e) => patch({ customerEmail: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition placeholder:text-slate-600 focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
            placeholder="you@example.com"
          />

          {errors.customerEmail && <p id="error-customerEmail" className="mt-2 text-sm font-semibold text-rose-200">{errors.customerEmail}</p>}
        </label>
        <label className={step === 1 ? "block" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Phone
          </span>
          <input
            type="tel"
            name="customerPhone"
            aria-invalid={Boolean(errors.customerPhone)}
            aria-describedby={errors.customerPhone ? "error-customerPhone" : undefined}
            required
            autoComplete="tel"
            value={value.customerPhone}
            onChange={(e) => patch({ customerPhone: e.target.value })}
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition placeholder:text-slate-600 focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
            placeholder="(864) 555-0199"
          />

          {errors.customerPhone && <p id="error-customerPhone" className="mt-2 text-sm font-semibold text-rose-200">{errors.customerPhone}</p>}
        </label>
        <label className={step === 2 ? "block sm:col-span-2" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Event address
          </span>
          <textarea
            name="eventAddress"
            aria-invalid={Boolean(errors.eventAddress)}
            aria-describedby={errors.eventAddress ? "error-eventAddress" : undefined}
            required
            rows={3}
            value={value.eventAddress}
            onChange={(e) => onAddressChange(e.target.value)}
            className="mt-1.5 w-full resize-y rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition placeholder:text-slate-600 focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
            placeholder="Street, city, ZIP — helps us plan delivery"
          />
          <button
            type="button"
            onClick={verifyAddress}
            disabled={addressLoading || value.eventAddress.trim().length < 8}
            className="mt-3 inline-flex min-h-11 items-center justify-center rounded-full bg-cyan-400 px-5 py-2.5 text-sm font-black uppercase tracking-wide text-black transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:bg-white/20 disabled:text-slate-600"
          >
            {addressLoading ? "Checking address..." : "Verify address"}
          </button>
          {addressError && (
            <p className="mt-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
              {addressError}
            </p>
          )}
          {addressResult && (
            <div className="mt-3 space-y-3 rounded-xl border border-emerald-300/25 bg-emerald-300/[0.06] p-3 text-sm text-slate-200">
              <div>
                <p className="font-semibold text-emerald-100">
                  Address verified
                </p>
                <p className="mt-1 text-slate-300">
                  {addressResult.formattedAddress}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  {addressResult.distanceText ??
                    `${addressResult.distanceMiles} miles`}{" "}
                  estimated driving one way from {addressResult.originAddress}
                  {addressResult.durationText
                    ? ` - about ${addressResult.durationText} driving`
                    : ""}
                </p>
                {routeUrl && (
                  <a
                    href={routeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex text-xs font-bold text-emerald-100 underline decoration-emerald-200/50 underline-offset-4 hover:text-white"
                  >
                    Open driving route in Google Maps
                  </a>
                )}
              </div>
              {mapSrc && (
                <iframe
                  title="Verified event address map"
                  src={mapSrc}
                  className="h-56 w-full rounded-lg border border-white/10"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              )}
            </div>
          )}

          {errors.eventAddress && <p id="error-eventAddress" className="mt-2 text-sm font-semibold text-rose-200">{errors.eventAddress}</p>}
        </label>
        <label className={step === 2 ? "block" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Delivery miles (calculated)
          </span>
          <input
            type="number"
            name="distanceMiles"
            min="0"
            step="0.1"
            inputMode="decimal"
            value={value.distanceMiles}
            onChange={(e) => patch({ distanceMiles: e.target.value })}
            readOnly
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-[#071326]/60 px-3 py-3 text-base text-slate-200 outline-none"
            placeholder="Verify address first"
          />
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Estimated driving distance from Google Maps. The first 25 miles
            are included; after that, mileage is $2 per one-way mile.
          </p>
        </label>
        <label className={step === 2 && !inside && (outside || value.setupSurface !== "Decide later") ? "block" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {outside ? "Outdoor surface" : "Setup location and surface"}
          </span>
          <select
            name="setupSurface"
            aria-invalid={Boolean(errors.setupSurface)}
            aria-describedby={errors.setupSurface ? "error-setupSurface" : undefined}
            required
            value={value.setupSurface}
            onChange={(e) => patch({ setupSurface: e.target.value })}
            className="mt-1.5 w-full appearance-none rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
          >
            <option value="">Choose location and surface</option>
            {!outside && <option value="Indoor">Inside</option>}
            {outside && <option value="Outdoor / surface undecided">Outside — decide surface later</option>}
            <option value="Grass">Outside on grass</option>
            <option value="Concrete">Outside on concrete</option>
            <option value="Asphalt">Outside on asphalt</option>
            <option value="Outdoor / other surface">Outside on another surface</option>
            <option value="Other / unsure">Other / unsure</option>
            <option value="Decide later">Decide later</option>
          </select>

          {errors.setupSurface && <p id="error-setupSurface" className="mt-2 text-sm font-semibold text-rose-200">{errors.setupSurface}</p>}
        </label>
        <label className={step === 2 ? "block sm:col-span-2" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {inside ? "Building access" : "Setup access"}
          </span>
          <select
            name="setupAccess"
            aria-invalid={Boolean(errors.setupAccess)}
            aria-describedby={errors.setupAccess ? "error-setupAccess" : undefined}
            required
            value={value.setupAccess}
            onChange={(e) => patch({ setupAccess: e.target.value })}
            className="mt-1.5 w-full appearance-none rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
          >
            <option value="">Select access</option>
            <option value="Decide later">Decide later</option>
            <option value="Vehicle can drive to setup area">
              {inside ? "Vehicle can reach the indoor setup area" : "Vehicle can drive to setup area"}
            </option>
            <option value="Hand trucks required">Hand trucks required</option>
            <option value="Stairs, hills, or narrow gate">
              {inside ? "Stairs or a narrow doorway" : "Stairs, hills, or narrow gate"}
            </option>
            <option value="Other / unsure">Other / unsure</option>
          </select>

          {errors.setupAccess && <p id="error-setupAccess" className="mt-2 text-sm font-semibold text-rose-200">{errors.setupAccess}</p>}
        </label>
        <label className={step === 3 ? "block sm:col-span-2" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Payment preference
          </span>
          <select
            name="paymentMethod"
            aria-invalid={Boolean(errors.paymentMethod)}
            aria-describedby={errors.paymentMethod ? "error-paymentMethod" : undefined}
            required
            value={value.paymentMethod}
            onChange={(e) => patch({ paymentMethod: e.target.value })}
            className="mt-1.5 w-full appearance-none rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
          >
            <option value="">Select payment method</option>
            <option value="Decide later">Decide later</option>
            <option value="Cash">Cash</option>
            <option value="Card">Card</option>
          </select>

          {errors.paymentMethod && <p id="error-paymentMethod" className="mt-2 text-sm font-semibold text-rose-200">{errors.paymentMethod}</p>}
        </label>
        <label className={step === 2 ? "block sm:col-span-2" : "hidden"}>
          <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
            {inside ? "Setup notes — ceiling clearance, doorway width and power" : "Setup notes — enter details or choose an answer below"}
          </span>
          <textarea
            name="setupNotes"
            required
            aria-invalid={Boolean(errors.setupNotes)}
            aria-describedby={errors.setupNotes ? "error-setupNotes" : undefined}
            rows={3}
            value={value.setupNotes}
            onChange={(e) => patch({ setupNotes: e.target.value })}
            className="mt-1.5 w-full resize-y rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition placeholder:text-slate-600 focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
            placeholder={inside ? "Clear height, doorway width, stairs, elevator or outlet location" : "Gate width, slope, stairs, power location, or anything we should know"}
          />
          <span className="mt-3 flex flex-wrap gap-3">
            {["No additional notes", "Decide later"].map((answer) => (
              <button key={answer} type="button" aria-pressed={value.setupNotes === answer}
                onClick={() => patch({ setupNotes: answer })}
                className="min-h-11 rounded-full border border-cyan-300/50 px-4 py-2 text-sm font-bold text-cyan-100">{answer}</button>
            ))}
          </span>

          {errors.setupNotes && <p id="error-setupNotes" className="mt-2 text-sm font-semibold text-rose-200">{errors.setupNotes}</p>}
        </label>
    </div>
  );
}
