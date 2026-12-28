"use client";
import { PartyEmailSignup } from "./PartyEmailSignup";
import { useLayoutEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { browserLink, socialPayload, type SocialLink } from "@/lib/analytics/direct-social";
import { RentalSetupPhoto } from "./RentalSetupPhoto";
import { RentalAgreementCheckout, type CheckoutAgreement } from "./RentalAgreementCheckout";

import Link from "next/link";
import { foamMinutes } from "@/lib/rentals/foam-schedule";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { rentalReservedDates } from "@/lib/rentals/rental-period";
import { queryRentalUnavailableYmds } from "@/lib/supabase/booking-queries";
import {
  useBookingStore,
  type RentalCartItem,
} from "@/store/bookingStore";
import {
  FOAM_DURATION_OPTIONS,
  MOCK_DURATION_OPTIONS,
  ONE_DAY_RENTAL_DURATION,
  enumerateRange,
  formatDisplayDate,
  rangeHasBlocked,
} from "@/lib/mockBooking";
import {
  cartContainsFoamParty,
  cartContainsStandardRental,
  estimateCartGrandTotal,
  estimateCartRentalSubtotal,
  estimateMileageFee,
  estimateRentalDeliveryFee,
  foamDurationOptionsForCart,
  isFoamPartyRentalItem,
  normalizeDistanceMiles,
} from "@/lib/rentals/rental-pricing-text";
import { BookingDateCalendar } from "./BookingDateCalendar";
import { BookingSummary } from "./BookingSummary";
import { CustomerForm, type CustomerFields } from "./CustomerForm";
import { DurationSelector } from "./DurationSelector";
import { rentalStepErrors, type RentalCheckoutStep } from "@/lib/rentals/checkout-validation";
import { StickyReserveBar } from "./StickyReserveBar";
import { trackLead } from "@/lib/analytics/client";
import { calculateInflatableDiscount, DEFAULT_PROMOTION_SLUGS } from "@/lib/rentals/ad-promotion";
import { RentalPromotionEntry, useRentalPromotion } from "./RentalPromotion";

const emptyDraftCart: RentalCartItem[] = [];

export type RentalBookingPanelProps = {
  isolatedDraft?: boolean;
  draftDate?: string;
  rental_item: string;
  rentalTitle: string;
  startingPrice: number;
  catalogPrices: Record<string, number>;
  promotionEligibleSlugs?: string[];
  initialUnavailableYmds: string[];
  availabilityLoadError: "not_configured" | "read_failed" | null;
};

const emptyCustomer: CustomerFields = {
  customerName: "",
  customerEmail: "",
  customerPhone: "",
  eventAddress: "",
  distanceMiles: "",
  setupSurface: "",
  setupAccess: "",
  setupNotes: "",
  paymentMethod: "",
};

const STANDARD_DELIVERY_WINDOWS = [
  "7:00 AM - 10:00 AM",
  "10:00 AM - 1:00 PM",
  "1:00 PM - 4:00 PM",
  "4:00 PM - 7:00 PM",
] as const;

const FRIDAY_DELIVERY_WINDOWS = [
  "Friday 7:00 AM - 10:00 AM",
  "Friday 10:00 AM - 1:00 PM",
  "Friday 1:00 PM - 4:00 PM",
  "Friday 4:00 PM - 7:00 PM",
] as const;

const PARTY_START_TIMES = [
  ["08:00", "8:00 AM"],
  ["08:30", "8:30 AM"],
  ["09:00", "9:00 AM"],
  ["09:30", "9:30 AM"],
  ["10:00", "10:00 AM"],
  ["10:30", "10:30 AM"],
  ["11:00", "11:00 AM"],
  ["11:30", "11:30 AM"],
  ["12:00", "12:00 PM"],
  ["12:30", "12:30 PM"],
  ["13:00", "1:00 PM"],
  ["13:30", "1:30 PM"],
  ["14:00", "2:00 PM"],
  ["14:30", "2:30 PM"],
  ["15:00", "3:00 PM"],
  ["15:30", "3:30 PM"],
  ["16:00", "4:00 PM"],
  ["16:30", "4:30 PM"],
  ["17:00", "5:00 PM"],
  ["17:30", "5:30 PM"],
  ["18:00", "6:00 PM"],
  ["18:30", "6:30 PM"],
  ["19:00", "7:00 PM"],
  ["19:30", "7:30 PM"],
  ["20:00", "8:00 PM"],
] as const;

function isFridayOrSaturday(ymd: string | null): boolean {
  if (!ymd) return false;
  const [year, month, day] = ymd.split("-").map(Number);
  if (!year || !month || !day) return false;
  const dayOfWeek = new Date(year, month - 1, day).getDay();
  return dayOfWeek === 5 || dayOfWeek === 6;
}

const RENTAL_SUCCESS_STORAGE_KEY = "jumpingjax-rental-booking-success-id";

type PersistedSubmitSuccess = {
  id: string;
  slug: string;
};

function readPersistedSubmitSuccess(slug: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(RENTAL_SUCCESS_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "id" in parsed &&
      "slug" in parsed &&
      typeof (parsed as PersistedSubmitSuccess).id === "string" &&
      typeof (parsed as PersistedSubmitSuccess).slug === "string" &&
      (parsed as PersistedSubmitSuccess).slug === slug
    ) {
      return (parsed as PersistedSubmitSuccess).id;
    }
    sessionStorage.removeItem(RENTAL_SUCCESS_STORAGE_KEY);
    return null;
  } catch {
    sessionStorage.removeItem(RENTAL_SUCCESS_STORAGE_KEY);
    return null;
  }
}

function writePersistedSubmitSuccess(id: string, slug: string): void {
  const payload: PersistedSubmitSuccess = { id, slug };
  sessionStorage.setItem(RENTAL_SUCCESS_STORAGE_KEY, JSON.stringify(payload));
}

function clearPersistedSubmitSuccess(): void {
  sessionStorage.removeItem(RENTAL_SUCCESS_STORAGE_KEY);
}

function parseBookingId(data: unknown): string | null {
  if (!data || typeof data !== "object" || !("id" in data)) {
    return null;
  }
  const rawId = (data as { id: unknown }).id;
  if (typeof rawId === "string" && rawId.trim()) {
    return rawId.trim();
  }
  if (typeof rawId === "number" && Number.isFinite(rawId)) {
    return String(rawId);
  }
  return null;
}

type RentalAddToRequestButtonProps = {
  rental_item: string;
  rental_name: string;
  starting_price: number;
  variant?: "hero" | "compact";
  keepShoppingHref?: string;
};

const viewCartClassName = {
  hero: "inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-cyan-400 px-6 py-3 text-center text-base font-bold text-black transition hover:bg-cyan-300 active:scale-[0.98] sm:min-h-14 sm:text-lg",
  compact:
    "inline-flex min-h-11 w-full items-center justify-center rounded-full bg-cyan-400 px-4 py-2.5 text-center text-sm font-bold text-black transition hover:bg-cyan-300 active:scale-[0.98]",
} as const;

const keepShoppingClassName = {
  hero: "inline-flex min-h-12 flex-1 items-center justify-center rounded-full border border-white/25 bg-white/5 px-6 py-3 text-center text-base font-bold text-white transition hover:bg-white/10 active:scale-[0.98] sm:min-h-14 sm:text-lg",
  compact:
    "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-white/25 bg-white/5 px-4 py-2.5 text-center text-sm font-bold text-white transition hover:bg-white/10 active:scale-[0.98]",
} as const;

export function RentalAddToRequestButton({
  rental_item,
  rental_name,
  starting_price,
  variant = "hero",
  keepShoppingHref = "/rentals",
}: RentalAddToRequestButtonProps) {
  const addRentalToCart = useBookingStore((s) => s.addRentalToCart);
  const inCart = useBookingStore((s) =>
    s.rentalCartItems.some((item) => item.rental_item === rental_item),
  );

  const addClassName =
    variant === "compact"
      ? "inline-flex min-h-11 w-full items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/10 px-4 py-2.5 text-center text-sm font-bold text-cyan-100 transition hover:bg-cyan-400/20 active:scale-[0.98]"
      : "inline-flex min-h-14 w-full items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/10 px-6 py-4 text-center text-lg font-bold text-cyan-100 transition hover:bg-cyan-400/20 active:scale-[0.98] sm:text-xl";

  if (inCart) {
    return (
      <div
        className={
          variant === "compact"
            ? "w-full space-y-2"
            : "w-full space-y-3 sm:flex-1"
        }
        aria-live="polite"
      >
        <p
          className={
            variant === "compact"
              ? "text-center text-sm font-bold text-emerald-300"
              : "text-center text-base font-bold text-emerald-300 sm:text-lg"
          }
        >
          Added to cart
        </p>
        <div
          className={
            variant === "compact"
              ? "flex flex-col gap-2"
              : "flex flex-col gap-3 sm:flex-row"
          }
        >
          <Link href={keepShoppingHref} className={keepShoppingClassName[variant]}>
            Keep shopping
          </Link>
          <a href="#book-rental" className={viewCartClassName[variant]}>
            {variant === "compact" ? "View cart" : "View cart / checkout"}
          </a>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() =>
        addRentalToCart({ rental_item, rental_name, starting_price })
      }
      className={addClassName}
    >
      Add to cart
    </button>
  );
}

export function RentalGoToBookingRequestButton({
  variant = "hero",
  ensureInCart,
}: {
  variant?: "hero" | "compact";
  ensureInCart?: Pick<RentalCartItem, "rental_item" | "rental_name">;
}) {
  const addRentalToCart = useBookingStore((s) => s.addRentalToCart);

  return (
    <a
      href="#book-rental"
      className={viewCartClassName[variant]}
      onClick={() => {
        if (ensureInCart) {
          addRentalToCart(ensureInCart);
        }
      }}
    >
      {variant === "compact" ? "View cart" : "View cart / checkout"}
    </a>
  );
}

export function RentalCartButton({ className }: { className?: string }) {
  const count = useBookingStore((s) => s.rentalCartItems.length);

  return (
    <a
      href="#book-rental"
      className={
        className ??
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-cyan-300/40 bg-cyan-400/15 px-5 py-2.5 text-sm font-bold text-cyan-50 shadow-sm transition hover:bg-cyan-400/25 active:scale-[0.98] sm:text-base"
      }
      aria-label={`Rental cart, ${count} item${count === 1 ? "" : "s"}`}
    >
      Rental Cart ({count})
    </a>
  );
}

export function RentalCartStatus() {
  return <RentalCartButton />;
}

type RentalCardCartActionsProps = {
  rental_item: string;
  rental_name: string;
  starting_price: number;
  keepShoppingHref?: string;
};

export function RentalCardCartActions({
  rental_item,
  rental_name,
  starting_price,
  keepShoppingHref = "/rentals",
}: RentalCardCartActionsProps) {
  const inCart = useBookingStore((s) =>
    s.rentalCartItems.some((item) => item.rental_item === rental_item),
  );

  return (
    <div className="mt-3 flex flex-col gap-2">
      <RentalAddToRequestButton
        rental_item={rental_item}
        rental_name={rental_name}
        starting_price={starting_price}
        variant="compact"
        keepShoppingHref={keepShoppingHref}
      />
      {!inCart && <RentalGoToBookingRequestButton variant="compact" />}
    </div>
  );
}

export function RentalBookingPanel({
  isolatedDraft = false,
  draftDate,
  rental_item: slug,
  rentalTitle,
  startingPrice,
  catalogPrices,
  promotionEligibleSlugs = DEFAULT_PROMOTION_SLUGS,
  initialUnavailableYmds,
  availabilityLoadError,
}: RentalBookingPanelProps) {
  const promotionCode = useRentalPromotion();
  const [step, setStep] = useState<RentalCheckoutStep>(1);
  const [attemptedStep, setAttemptedStep] = useState<RentalCheckoutStep | null>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitIdempotencyKey = useRef<string | null>(null);

  const [selectedYmd, setSelectedYmd] = useState<string | null>(draftDate ?? null);
  const [clickedBlockedYmd, setClickedBlockedYmd] = useState<string | null>(null);
  const [durationId, setDurationId] = useState(ONE_DAY_RENTAL_DURATION.id);
  const [secondDayQuoteRequested, setSecondDayQuoteRequested] = useState(false);
  const [foamDurationId, setFoamDurationId] = useState(
    FOAM_DURATION_OPTIONS[0]!.id,
  );
  const [customer, setCustomer] = useState<CustomerFields>(emptyCustomer);
  const [deliveryTime, setDeliveryTime] = useState("");
  const [requestedStartTime, setEventStartTime] = useState("");

  const rentalCartItems = useBookingStore((s) => isolatedDraft ? emptyDraftCart : s.rentalCartItems);
  const removeRentalFromCart = useBookingStore((s) => s.removeRentalFromCart);

  const [optimisticBlockedYmds, setOptimisticBlockedYmds] = useState(
    () => new Set<string>(),
  );
  const [agreement, setAgreement] = useState<CheckoutAgreement | null>(null);
  const [agreementPath, setAgreementPath] = useState<string | null>(null);
  const [signLater, setSignLater] = useState(false);
  const [signingEmailSent, setSigningEmailSent] = useState<boolean | null>(null);
  const [agreementRefresh, setAgreementRefresh] = useState(0);
  const [setupPhoto, setSetupPhoto] = useState<File | null>(null);
  const [setupPhotoPreparing, setSetupPhotoPreparing] = useState(false);
  const [setupPhotoResult, setSetupPhotoResult] = useState<"saved" | "unavailable" | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successId, setSuccessId] = useState<string | null>(null);
  const [restoredSuccessId, setRestoredSuccessId] = useState<string | null>(null);
  const [submitEmailsSent, setSubmitEmailsSent] = useState<boolean | null>(null);

  const clearSubmitSuccess = () => {
    clearPersistedSubmitSuccess();
    setSuccessId(null);
    setRestoredSuccessId(null);
    setSubmitEmailsSent(null);
    setSetupPhotoResult(null);
    setSigningEmailSent(null);
    setAgreementPath(null);
  };

  useEffect(() => {
    if (isolatedDraft) return;
    const timeoutId = window.setTimeout(() => {
      setRestoredSuccessId(readPersistedSubmitSuccess(slug));
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [slug, isolatedDraft]);

  const activeSuccessId = successId ?? restoredSuccessId;

  const skipCartSuccessClear = useRef(true);
  useEffect(() => {
    if (skipCartSuccessClear.current) {
      skipCartSuccessClear.current = false;
      return;
    }
    clearSubmitSuccess();
  }, [rentalCartItems]);

  const priceCartItem = useMemo(
    () =>
      (item: RentalCartItem): RentalCartItem => {
        const catalogPrice = catalogPrices[item.rental_item];
        return Number.isFinite(catalogPrice)
          ? { ...item, starting_price: catalogPrice }
          : item;
      },
    [catalogPrices],
  );

  const currentRentalItem = useMemo(
    (): RentalCartItem => ({
      rental_item: slug,
      rental_name: rentalTitle,
      starting_price: startingPrice,
    }),
    [slug, rentalTitle, startingPrice],
  );

  const selectedRentalItems = useMemo((): RentalCartItem[] => {
    if (rentalCartItems.length === 0) {
      return [currentRentalItem];
    }
    if (rentalCartItems.some((item) => item.rental_item === slug)) {
      return rentalCartItems.map(priceCartItem);
    }
    return [
      currentRentalItem,
      ...rentalCartItems.map(priceCartItem),
    ];
  }, [rentalCartItems, slug, currentRentalItem, priceCartItem]);

  const isFoamOnlyCart = selectedRentalItems.every((item) =>
    isFoamPartyRentalItem(item.rental_item),
  );
  const hasFoamParty = cartContainsFoamParty(selectedRentalItems);
  const hasStandardRental = cartContainsStandardRental(selectedRentalItems);
  const isMixedFoamCart = hasFoamParty && hasStandardRental;
  const foamDurationOptions = foamDurationOptionsForCart(selectedRentalItems);
  const durationOptions = isFoamOnlyCart
    ? foamDurationOptions
    : MOCK_DURATION_OPTIONS;

  const selectedDurationId = durationOptions.some(
    (option) => option.id === durationId,
  )
    ? durationId
    : durationOptions[0]!.id;

  const selectedFoamDurationId = foamDurationOptions.some(
    (option) => option.id === foamDurationId,
  )
    ? foamDurationId
    : foamDurationOptions[0]!.id;

  const displayCartItems = useMemo((): RentalCartItem[] => {
    if (rentalCartItems.length > 0) {
      return rentalCartItems.map(priceCartItem);
    }
    return [currentRentalItem];
  }, [rentalCartItems, currentRentalItem, priceCartItem]);

  const currentPageIncludedAtSubmit =
    rentalCartItems.length > 0 &&
    !rentalCartItems.some((item) => item.rental_item === slug);
  const showFridayDeliveryPrompt = isFridayOrSaturday(selectedYmd);
  const selectedDeliveryTime =
    !showFridayDeliveryPrompt && deliveryTime.startsWith("Friday ")
      ? ""
      : deliveryTime;

  type ClientFetchState =
    | { status: "idle" }
    | { status: "skipped" }
    | { status: "pending" }
    | {
        status: "ok";
        ymds: string[];
        stock: Record<string,{capacity:number;days:Record<string,number>}>;
        unavailableByRentalItem: Record<string, string[]>;
      }
    | { status: "error" };

  const [clientFetch, setClientFetch] = useState<ClientFetchState>({
    status: "pending",
  });
  const [fetchSlug, setFetchSlug] = useState(slug);
  if (!activeSuccessId && slug !== fetchSlug) {
    setFetchSlug(slug);
    setClientFetch({ status: "pending" });
  }

  useEffect(() => {
    let cancelled = false;
    const rentalItemsToCheck = Array.from(
      new Set(
        selectedRentalItems
          .map((item) => item.rental_item.trim())
          .filter(Boolean),
      ),
    );

    void (async () => {
      try {
        const results = await Promise.all(
          rentalItemsToCheck.map((rentalItem) =>
            queryRentalUnavailableYmds(rentalItem, 6),
          ),
        );
        if (cancelled) return;
        if (results.every((result) => result.error === "not_configured")) {
          setClientFetch({ status: "skipped" });
        } else if (results.some((result) => result.error === "read_failed")) {
          setClientFetch({ status: "error" });
        } else {
          const stock = Object.fromEntries(rentalItemsToCheck.map((slug,i) => [slug,{
            capacity:results[i]?.capacity ?? 1, days:results[i]?.remainingByDate ?? {},
          }]));
          const unavailableByRentalItem = Object.fromEntries(
            rentalItemsToCheck.map((rentalItem, index) => [
              rentalItem,
              [...(results[index]?.ymds ?? []), ...Object.entries(stock[rentalItem]!.days)
                .filter(([,left]) => left < (selectedRentalItems[index]?.quantity ?? 1)).map(([day])=>day)],
            ]),
          );

          setClientFetch({
            status: "ok",
            stock,
            ymds: [...new Set(Object.values(unavailableByRentalItem).flat())].sort(),
            unavailableByRentalItem,
          });
        }
      } catch {
        if (!cancelled) setClientFetch({ status: "error" });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedRentalItems]);

  const effectiveUnavailableYmds =
    clientFetch.status === "ok" ? clientFetch.ymds : initialUnavailableYmds;

  const blockedSet = useMemo(() => {
    const s = new Set(effectiveUnavailableYmds);
    optimisticBlockedYmds.forEach((d) => s.add(d));
    return s;
  }, [effectiveUnavailableYmds, optimisticBlockedYmds]);

  const duration = useMemo(
    () => durationOptions.find((d) => d.id === selectedDurationId),
    [durationOptions, selectedDurationId],
  );

  const foamDuration = useMemo(
    () =>
      hasFoamParty
        ? foamDurationOptions.find((d) => d.id === selectedFoamDurationId)
        : undefined,
    [hasFoamParty, foamDurationOptions, selectedFoamDurationId],
  );

  const effectiveFoamDurationLabel = isFoamOnlyCart
    ? duration?.label ?? null
    : foamDuration?.label ?? null;

  const machines = selectedRentalItems.reduce((sum,item) =>
    sum + (isFoamPartyRentalItem(item.rental_item) ? item.quantity ?? 1 : 0), 0);
  const minutes = foamMinutes(effectiveFoamDurationLabel);
  const [refreshSlots, refresh] = useState(0);
  const slotKey = hasFoamParty && selectedYmd && minutes ? selectedYmd + "/" + minutes + "/" + machines + "/" + refreshSlots : null;
  const [calendar, setCalendar] = useState<{key:string; slots:{time:string;available:boolean}[] | null}>();
  useEffect(() => {
    if (!slotKey) return;
    const controller = new AbortController();
    fetch("/api/unavailable-dates?foam_minutes=" + minutes + "&units=" + machines + "&date=" + selectedYmd,
      {cache:"no-store",signal:controller.signal})
      .then(async response => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (data.date !== selectedYmd || data.minutes !== minutes || !Array.isArray(data.slots) || data.slots.length !== 25) throw Error();
        if (!controller.signal.aborted) setCalendar({key:slotKey,slots:data.slots});
      }).catch(() => { if (!controller.signal.aborted) setCalendar({key:slotKey,slots:null}); });
    return () => controller.abort();
  }, [slotKey, minutes, selectedYmd, machines]);
  const slots = calendar?.key === slotKey ? calendar?.slots : undefined;
  const starts = new Set(slots?.filter(row => row.available === true).map(row => row.time));
  const eventStartTime = hasFoamParty && !starts.has(requestedStartTime) ? "" : requestedStartTime;

  const selectionValid = useMemo(() => {
    if (!selectedYmd || !duration) return false;
    if (selectedRentalItems.some(i => (i.quantity ?? 1) > (clientFetch.status === "ok" ? clientFetch.stock[i.rental_item]?.capacity ?? 1 : 1))) return false;
    return !rangeHasBlocked(selectedYmd, duration.spanDays, blockedSet);
  }, [selectedYmd, duration, blockedSet, selectedRentalItems, clientFetch]);

  const clickedBlockedUnavailableItems = useMemo(() => {
    if (!clickedBlockedYmd || clientFetch.status !== "ok") return [];

    return selectedRentalItems.filter((item) => {
      const unavailableYmds =
        clientFetch.unavailableByRentalItem[item.rental_item] ?? [];
      return unavailableYmds.includes(clickedBlockedYmd);
    });
  }, [clickedBlockedYmd, clientFetch, selectedRentalItems]);

  const selectionMessage = useMemo(() => {
    if (!selectedYmd) return "Pick a start date to see your estimate.";
    if (!duration) return undefined;
    if (!selectionValid) {
      return "That rental date is unavailable. Choose another date.";
    }
    return "Looks good — complete checkout below and submit your request.";
  }, [selectedYmd, duration, selectionValid]);

  const selectionMessageTone = useMemo((): "info" | "warn" | "ok" => {
    if (!selectedYmd) return "info";
    if (!selectionValid) return "warn";
    return "ok";
  }, [selectedYmd, selectionValid]);

  const errorsForStep = (target: RentalCheckoutStep) => rentalStepErrors(target, customer, selectedDeliveryTime, eventStartTime);
  const fieldErrors = attemptedStep === step ? errorsForStep(step) : {};
  const customerOk = [1, 2, 3].every(target => Object.keys(errorsForStep(target as RentalCheckoutStep)).length === 0);

  function goToStep(target: RentalCheckoutStep) {
    setStep(target);
    setAttemptedStep(null);
    setSubmitError(null);
    window.requestAnimationFrame(() => {
      stepHeading.current?.focus();
      stepHeading.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  function showMissingAnswers(target: RentalCheckoutStep, errors: Record<string, string>) {
    setStep(target);
    setAttemptedStep(target);
    window.requestAnimationFrame(() => {
      const name = Object.keys(errors)[0];
      const field = document.querySelector<HTMLElement>(`#booking-form [name="${name}"]`);
      field?.focus();
      field?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }

  function continueStep() {
    if (!selectionValid) {
      setSubmitError("Choose an available rental date before continuing.");
      document.getElementById("rental-date")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const errors = errorsForStep(step);
    if (Object.keys(errors).length) { showMissingAnswers(step, errors); return; }
    if (step < 4) goToStep((step + 1) as RentalCheckoutStep);
  }

  const distanceMiles = normalizeDistanceMiles(customer.distanceMiles);
  const deliveryFee = selectionValid && duration
    ? estimateRentalDeliveryFee(distanceMiles)
    : null;
  const mileageFee = selectionValid && duration
    ? estimateMileageFee(distanceMiles)
    : null;

  const undiscountedSubtotal =
    selectionValid && duration
      ? estimateCartRentalSubtotal(
          selectedRentalItems,
          duration.label,
          duration.spanDays,
          effectiveFoamDurationLabel,
        )
      : null;
  const promotionDiscount = selectionValid && duration
    ? calculateInflatableDiscount(promotionCode, selectedRentalItems, promotionEligibleSlugs, duration.label, duration.spanDays, effectiveFoamDurationLabel)
    : 0;
  const subtotal = undiscountedSubtotal == null ? null : Math.round((undiscountedSubtotal - promotionDiscount) * 100) / 100;
  const undiscountedTotal =
    selectionValid && duration
      ? estimateCartGrandTotal(
          selectedRentalItems,
          duration.label,
          duration.spanDays,
          deliveryFee ?? undefined,
          effectiveFoamDurationLabel,
        )
      : null;

  const totalAmount = undiscountedTotal == null ? null : Math.round((undiscountedTotal - promotionDiscount) * 100) / 100;
  const totalDisplay =
    totalAmount !== null ? `$${totalAmount.toFixed(2)}` : null;

  const reserveReason = !selectionValid
    ? "Complete a valid rental date first."
      : hasFoamParty && !eventStartTime ? "Choose an available foam party start time."
      : selectedRentalItems.length === 0
        ? "Add at least one rental to your request."
        : subtotal == null || totalAmount == null
          ? "A rental price is unavailable. Refresh the page before submitting your request."
      : !customerOk
        ? "Add your contact details, verify the event address, choose setup details, choose payment method, choose a delivery window, and add the party start time to continue."
        : undefined;

  const bookingPayload = {
          promotion_code: promotionCode,
          customer_name: customer.customerName,
          customer_phone: customer.customerPhone,
          customer_email: customer.customerEmail,
          event_date: selectedYmd ?? "",
          rental_item: slug,
          rental_items: selectedRentalItems,
          event_address: customer.eventAddress,
          requested_delivery_window: selectedDeliveryTime,
          event_start_time: eventStartTime,
          distance_miles: distanceMiles,
          delivery_fee: deliveryFee ?? 0,
          mileage_fee: mileageFee ?? 0,
          setup_surface: customer.setupSurface,
          setup_access: customer.setupAccess,
          setup_notes: customer.setupNotes,
          second_day_quote_requested: !isFoamOnlyCart && secondDayQuoteRequested,
          payment_method: customer.paymentMethod,
          duration: duration?.label ?? "",
          foam_duration: effectiveFoamDurationLabel ?? "",
          span_days: duration?.spanDays ?? 1,
          subtotal: subtotal ?? 0,
          total: totalAmount ?? 0,
  };
  const bookingFingerprint = JSON.stringify(bookingPayload);
  const socialRoute = usePathname();
  const socialQuery = useSearchParams();
  // Clear consent before the next interaction whenever this booking changes.
  // Never attach the fingerprint, URL or contact data to the campaign choice.
  const [socialChoice, setSocialChoice] = useState<SocialLink | null>(null);
  const [socialSource, setSocialSource] = useState<SocialLink["source"] | null>(null);
  const activeChoice = useRef<SocialLink | null>(null);
  useLayoutEffect(() => {
    const reset = () => {
      activeChoice.current = null;
      setSocialChoice(null);
      setSocialSource(browserLink(isolatedDraft)?.source ?? null);
    };
    reset();
    // Invalidate immediately even when history moves away and back before a
    // React render. The router dependencies cover older browsers on navigation.
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    navigation?.addEventListener("currententrychange", reset);
    window.addEventListener("popstate", reset);
    window.addEventListener("pagehide", reset);
    window.addEventListener("pageshow", reset);
    return () => {
      navigation?.removeEventListener("currententrychange", reset);
      window.removeEventListener("popstate", reset);
      window.removeEventListener("pagehide", reset);
      window.removeEventListener("pageshow", reset);
    };
  }, [bookingFingerprint, isolatedDraft, slug, activeSuccessId, signLater, setupPhoto, socialRoute, socialQuery]);
  const consentedSocialLink = () => {
    const choice = activeChoice.current;
    if (!choice || choice !== socialChoice || activeSuccessId || isSubmitting) return {};
    return socialPayload(choice, browserLink(isolatedDraft), true);
  };
  const agreementReady = signLater ? promotionDiscount === 0 : (agreement?.requestFingerprint === bookingFingerprint && agreement.acknowledged);
  const submitBlocked = Boolean(reserveReason) || !agreementReady || isSubmitting;

  const serverLoadOk = availabilityLoadError === null;

  const availabilityBanner = useMemo(() => {
    if (clientFetch.status === "ok") {
      return null;
    }

    if (clientFetch.status === "skipped") {
      return {
        tone: "warn" as const,
        text: "Live availability is not connected yet (missing Supabase environment variables). All dates appear open until this is configured.",
      };
    }

    if (clientFetch.status === "pending") {
      if (availabilityLoadError === "read_failed") {
        return {
          tone: "warn" as const,
          text: "We could not load live holds from the server. Try refreshing the page. To avoid double-booking, confirm dates with Jumping Jax before paying.",
        };
      }
      return null;
    }

    if (clientFetch.status === "error") {
      if (!serverLoadOk || availabilityLoadError === "read_failed") {
        return {
          tone: "warn" as const,
          text: "We could not load live holds from the server. Try refreshing the page. To avoid double-booking, confirm dates with Jumping Jax before paying.",
        };
      }
      return null;
    }

    return null;
  }, [availabilityLoadError, clientFetch.status, serverLoadOk]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (isSubmitting || (step === 4 && setupPhotoPreparing)) return;
    if (step < 4) { continueStep(); return; }
    for (const target of [1, 2, 3] as RentalCheckoutStep[]) {
      const errors = errorsForStep(target);
      if (Object.keys(errors).length) { showMissingAnswers(target, errors); return; }
    }
    setSubmitError(null);
    clearSubmitSuccess();

    if (reserveReason || !agreementReady) {
      setSubmitError(reserveReason ?? "Review the agreement, check the acknowledgment, and type your full legal name to sign.");
      document
        .getElementById("checkout-form")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    setIsSubmitting(true);
    submitIdempotencyKey.current ??= crypto.randomUUID();

    try {
      const payload = JSON.stringify({ ...bookingPayload, ...consentedSocialLink(), idempotency_key: submitIdempotencyKey.current, agreement_sign_later: signLater, agreement_signer_name: agreement?.signerName, agreement_acknowledged: agreement?.acknowledged, agreement_preview_token: agreement?.previewToken });
      const form = setupPhoto ? new FormData() : null;
      if (form && setupPhoto) {
        form.set("booking", payload);
        form.set("setup_photo", setupPhoto, "setup-photo");
      }
      const res = await fetch("/api/book", {
        method: "POST",
        headers: form ? undefined : { "Content-Type": "application/json" },
        body: form ?? payload,
      });

      const data: unknown = await res.json().catch(() => null);

      if (!res.ok) {
        const apiError =
          data &&
          typeof data === "object" &&
          "error" in data &&
          typeof (data as { error?: unknown }).error === "string"
            ? (data as { error: string }).error
            : `Request failed (${res.status})`;
        if (data && typeof data === "object" && "agreementRefreshRequired" in data) { setAgreement(null); setAgreementRefresh(n => n + 1); }
        if (hasFoamParty && res.status === 409) refresh(n => n + 1);
        setSubmitError(apiError);
        document
          .getElementById("book-rental")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }

      const id = parseBookingId(data);
      const emailsSent =
        data != null &&
        typeof data === "object" &&
        "emailsSent" in data &&
        (data as { emailsSent?: unknown }).emailsSent === true;
      const message =
        data &&
        typeof data === "object" &&
        "message" in data &&
        typeof (data as { message?: unknown }).message === "string"
          ? (data as { message: string }).message
          : undefined;

      if (res.ok && id) {
        trackLead("rental_request", {
          transaction_id: id,
          rental_slug: slug,
          rental_count: selectedRentalItems.length,
          value: totalAmount ?? 0,
        });
        setSubmitEmailsSent(emailsSent);
        setSetupPhotoResult(!setupPhoto ? null : data && typeof data === "object" && "setupPhotoStatus" in data && (data.setupPhotoStatus === "saved" || data.setupPhotoStatus === "existing") ? "saved" : "unavailable");
        setSetupPhoto(null);
        if (data && typeof data === "object" && "signedAgreementPath" in data && typeof data.signedAgreementPath === "string") setAgreementPath(data.signedAgreementPath);
        if (data && typeof data === "object" && "signingAgreementPath" in data && typeof data.signingAgreementPath === "string") setAgreementPath(data.signingAgreementPath);
        if (signLater && data && typeof data === "object" && "agreementEmailSent" in data && !("signedAgreementPath" in data && data.signedAgreementPath)) setSigningEmailSent(data.agreementEmailSent === true);
        if (!isolatedDraft) writePersistedSubmitSuccess(id, slug);
        setSuccessId(id);
        if (selectedYmd && duration && !hasFoamParty) {
          setOptimisticBlockedYmds((prev) => {
            const next = new Set(prev);
            for (const d of enumerateRange(selectedYmd, duration.spanDays)) {
              next.add(d);
            }
            return next;
          });
        }
        document
          .getElementById("book-rental")
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else {
        setSubmitError(
          message ?? "We could not save your request. Please try again.",
        );
      }
    } catch (err) {
      console.error("Booking failed", err);
      setSubmitError(
        err instanceof Error ? err.message : "Network error. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (activeSuccessId) {
    return (
      <section
        id="book-rental"
        className="scroll-mt-28 pb-24 sm:scroll-mt-32 sm:pb-28"
        aria-labelledby="book-rental-success-heading"
      >
        <div className="rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-400/10 via-transparent to-transparent p-1">
          <div
            className="rounded-[0.9rem] border border-white/10 bg-[#071326]/60 p-5 sm:p-7"
            role="status"
          >
            <h2
              id="book-rental-success-heading"
              className="text-sm font-black uppercase tracking-[0.12em] text-cyan-200"
            >
              Request submitted
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-200">
              Your rental request is pending approval.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              You will receive an email once Jumping Jax confirms your booking.
            </p>
            {signingEmailSent !== null && <p className="mt-3 text-sm font-bold text-cyan-100">{signingEmailSent ? "The agreement signing link was emailed to the customer. The agreement remains unsigned until the customer signs." : "The request was saved, but the signing link could not be emailed. Open the rental in the dashboard to prepare or resend it."}</p>}
            {agreementPath ? <a href={agreementPath} target="_blank" rel="noreferrer" className="mt-4 inline-flex rounded-full bg-white px-5 py-3 text-sm font-black text-slate-950">{signingEmailSent !== null ? "Open customer signing link" : "View your signed rental agreement"}</a> : null}
            {setupPhotoResult === "saved" && <p className="mt-3 text-sm text-cyan-100">Your setup photo was saved with your request.</p>}
            {setupPhotoResult === "unavailable" && <p className="mt-3 rounded-xl border border-amber-400/35 p-3 text-sm text-amber-100">Your request was saved, but the optional setup photo couldn’t be saved. Please don’t submit again. Contact Jumping Jax with your booking request ID if you’d like to share the photo.</p>}
            {submitEmailsSent === false && (
              <p className="mt-3 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-sm leading-relaxed text-amber-100">
                Your request was saved, but we could not send a confirmation
                email from the server. Jumping Jax will still follow up using
                the phone number and email you provided.
              </p>
            )}
            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              Booking request ID:{" "}
              <span className="font-mono text-xs text-white">
                {activeSuccessId}
              </span>
            </p>
            <div className="mt-6 border-t border-white/10 pt-6">
              <p className="text-sm font-black text-white">Rental payment</p>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Wait for approval before paying. Contact our team with your booking number for payment instructions.
              </p>
              <Link
                href="/contact"
                className="mt-4 inline-flex min-h-12 items-center justify-center rounded-md bg-cyan-300 px-5 py-3 text-sm font-black text-slate-950 hover:bg-cyan-200"
              >
                Contact Jumping Jax
              </Link>
            </div>
          </div>
        </div>
        <PartyEmailSignup />
      </section>
    );
  }

  return (
    <form id="booking-form" onSubmit={handleSubmit} noValidate>
      <fieldset disabled={isSubmitting} className="min-w-0 border-0 p-0">
      <section
        id="book-rental"
        className="scroll-mt-28 pb-24 sm:scroll-mt-32 sm:pb-28"
        aria-labelledby="book-rental-heading"
      >
        <div className="rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-400/10 via-transparent to-transparent p-1">
          <div className="rounded-[0.9rem] border border-white/10 bg-[#071326]/60 p-5 sm:p-7">
            <h2
              id="book-rental-heading"
              className="text-sm font-black uppercase tracking-[0.12em] text-cyan-200"
            >
              Rental Cart
            </h2>
            <p className="mt-1 text-base font-bold text-white sm:text-lg">
              Checkout request
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
              Review your cart, then complete the checkout form below to send
              one request for everything. Unavailable days reflect pending,
              approved, and blocked bookings in our system.
            </p>

            <RentalPromotionEntry discount={promotionDiscount} eligibleItems={selectedRentalItems.some(item => promotionEligibleSlugs.includes(item.rental_item))} />

            {availabilityBanner && (
              <p
                className={
                  availabilityBanner.tone === "warn"
                    ? "mt-4 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-xs leading-relaxed text-amber-100 sm:text-sm"
                    : "mt-4 text-xs text-slate-400"
                }
                role="status"
              >
                {availabilityBanner.text}
              </p>
            )}

            {submitError && (
              <p
                className="mt-4 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-100"
                role="alert"
              >
                {submitError}
              </p>
            )}

            <div className="mt-6 rounded-2xl border-2 border-cyan-400/35 bg-cyan-400/10 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-black uppercase tracking-wide text-cyan-100">
                  Your cart
                </h3>
                <span className="rounded-full border border-cyan-300/40 bg-cyan-300/15 px-2.5 py-0.5 text-xs font-bold tabular-nums text-cyan-50">
                  {displayCartItems.length}
                </span>
              </div>
              <ul
                className="mt-3 space-y-2"
                aria-label="Cart items"
              >
                {displayCartItems.map((item) => {
                  const stock = clientFetch.status === "ok" && clientFetch.stock[item.rental_item];
                  const left = stock && selectedYmd ? Math.min(...rentalReservedDates(selectedYmd,duration?.spanDays ?? 1)
                    .map(day => stock.days[day] ?? stock.capacity)) : null;
                  const isFallback =
                    rentalCartItems.length === 0 &&
                    item.rental_item === slug;

                  return (
                    <li
                      key={item.rental_item}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/15 bg-[#071326]/50 px-3 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-white">
                          {item.rental_name}
                        </span>
                        {stock && !isFoamPartyRentalItem(item.rental_item) && stock.capacity > 1 && <label className="block text-sm text-cyan-100">
                          Quantity <select className="rounded bg-slate-800 p-2" value={item.quantity ?? 1}
                            onChange={event => {
                              const quantity = Number(event.target.value);
                              useBookingStore.setState({rentalCartItems: selectedRentalItems.map(line =>
                                line.rental_item === item.rental_item ? {...line,quantity} : line)});
                            }}>
                            {Array.from({length:Math.max(stock.capacity,item.quantity ?? 1)},(_,i)=>
                              <option key={i} value={i+1}>{i+1}</option>)}
                          </select>
                          <span role="status">{left === null ? " Choose a date to check stock" :
                            " " + left + " left for your dates" + (left < (item.quantity ?? 1) ? " — reduce quantity or change dates" : "")}</span>
                        </label>}
                        {isFallback && (
                          <span className="mt-0.5 block text-xs text-cyan-100/70">
                            On this page — add to cart or checkout below
                          </span>
                        )}
                      </div>
                      {!isFallback && (
                        <button
                          type="button"
                          onClick={() =>
                            removeRentalFromCart(item.rental_item)
                          }
                          className="shrink-0 text-xs font-bold uppercase tracking-wider text-rose-300 hover:text-rose-200"
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
              {currentPageIncludedAtSubmit && (
                <p className="mt-3 text-xs leading-relaxed text-cyan-100/80">
                  <span className="font-semibold text-cyan-50">
                    {rentalTitle}
                  </span>{" "}
                  (this page) will also be included when you submit.
                </p>
              )}
              <p className="mt-3 text-xs leading-relaxed text-cyan-100/80">
                Add more with{" "}
                <a
                  href="#related-rentals"
                  className="font-semibold text-cyan-50 underline decoration-cyan-200/50 underline-offset-2 hover:text-white"
                >
                  related rentals below
                </a>{" "}
                or browse other units, then return here to checkout.
              </p>
            </div>

            <div
              id="checkout-form"
              className="mt-8 space-y-6 scroll-mt-28 sm:scroll-mt-32"
            >
              <details open={!selectedYmd || !selectionValid} className="rounded-2xl border border-white/15 p-4">
                <summary className="cursor-pointer font-bold text-cyan-100">{selectedYmd ? `Rental date: ${formatDisplayDate(selectedYmd)} — change date or duration` : "Choose your rental date"}</summary>
                <div id="rental-date" className="mt-4 scroll-mt-28">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                    1. Date
                  </h3>
                  <div className="mt-3">
                    <BookingDateCalendar
                      value={selectedYmd}
                      onChange={(ymd) => {
                        setClickedBlockedYmd(null);
                        if (hasFoamParty) setEventStartTime("");
                        setSelectedYmd(ymd);
                      }}
                      blocked={blockedSet}
                      onBlockedDateClick={(ymd) => {
                        setSelectedYmd(null);
                        setClickedBlockedYmd(ymd);
                      }}
                      blockedPopoverYmd={
                        clickedBlockedUnavailableItems.length > 0
                          ? clickedBlockedYmd
                          : null
                      }
                      renderBlockedPopover={(ymd) => {
                        if (clickedBlockedUnavailableItems.length === 0) {
                          return null;
                        }
                        return (
                          <>
                            <p className="font-semibold text-amber-50">
                              {clickedBlockedUnavailableItems.length === 1
                                ? `${clickedBlockedUnavailableItems[0]!.rental_name} is unavailable on ${formatDisplayDate(ymd)}.`
                                : `Unavailable on ${formatDisplayDate(ymd)}:`}
                            </p>
                            {clickedBlockedUnavailableItems.length > 1 && (
                              <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
                                {clickedBlockedUnavailableItems.map((item) => (
                                  <li key={item.rental_item}>
                                    {item.rental_name}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </>
                        );
                      }}
                    />
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-400">
                    2. {isFoamOnlyCart ? "Foam time" : "Rental duration"}
                  </h3>
                  <div className="mt-3 space-y-4">
                    {isFoamOnlyCart ? (
                      <DurationSelector
                        options={durationOptions}
                        value={selectedDurationId}
                        onChange={id => { if (isFoamOnlyCart) setEventStartTime(""); setDurationId(id); }}
                      />
                    ) : (
                      <div className="space-y-3 rounded-2xl border border-cyan-300/40 bg-cyan-400/10 px-4 py-4 text-sm text-cyan-50">
                        <p className="font-bold">Rental duration: {ONE_DAY_RENTAL_DURATION.label}</p>
                        <p>Need a second day? We&apos;ll call you with a discounted quote based on how busy the weekend is. Extra days are not automatically free.</p>
                        <label className="flex cursor-pointer items-start gap-3 font-bold">
                          <input type="checkbox" checked={secondDayQuoteRequested} onChange={event => setSecondDayQuoteRequested(event.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-cyan-400" />
                          Request a discounted quote for a second day
                        </label>
                        {secondDayQuoteRequested && <p role="status">Your current estimate covers one day. The second day is priced and reserved after you confirm the quote.</p>}
                      </div>
                    )}
                    {isMixedFoamCart && (
                      <div>
                        <p className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
                          Foam time
                        </p>
                        <DurationSelector
                          options={foamDurationOptions}
                          value={selectedFoamDurationId}
                          onChange={id => { setEventStartTime(""); setFoamDurationId(id); }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </details>

              {hasFoamParty && (
                <div className="rounded-2xl border border-cyan-300/35 p-4">
                  <label htmlFor="foam-start" className="font-bold text-cyan-100">Foam party start time</label>
                  <select id="foam-start" name="eventStartTime" required value={eventStartTime}
                    className="mt-2 w-full rounded-xl bg-[#071326] p-3 text-white"
                    disabled={!starts.size} onChange={e => setEventStartTime(e.target.value)}>
                    <option value="">{!slotKey ? "Choose a date and duration" : slots === undefined ? "Checking times…" :
                      slots === null ? "Unable to check times" : !starts.size ? "No times available" : "Select a start time"}</option>
                    {PARTY_START_TIMES.filter(([time]) => starts.has(time)).map(([time,label]) =>
                      <option key={time} value={time}>{label}</option>)}
                  </select>
                  <p role="status" className="mt-2 text-sm text-slate-200">
                    {
                      slots === null ? <button type="button" className="underline" onClick={() => refresh(n => n+1)}>Try checking times again</button> :
                      slots && !starts.size ? "Try another date or a shorter party." :
                      "Times reflect your full foam order. Delivery is scheduled separately."}
                  </p>
                </div>
              )}

              <div className="rounded-2xl border border-cyan-300/35 bg-white/[0.04] p-4 sm:p-6">
                <p className="text-xs font-black uppercase tracking-wide text-cyan-200" aria-live="polite">Step {step} of 4</p>
                <div className="mt-3 flex gap-2" aria-hidden="true">{[1, 2, 3, 4].map(number => <div key={number} className={`h-1.5 flex-1 rounded-full ${number <= step ? "bg-cyan-300" : "bg-white/15"}`} />)}</div>
                <h3 ref={stepHeading} tabIndex={-1} className="mt-5 scroll-mt-28 text-xl font-black text-white outline-none">{["Your information", "Delivery and setup", "Timing and payment", "Review and agreement"][step - 1]}</h3>
                <p className="mb-5 mt-2 text-sm text-slate-300">{step === 4 ? "Review your booking, then choose how the customer will sign the agreement." : "Complete each required answer below to continue. Optional questions are labeled."}</p>
                {Object.keys(fieldErrors).length > 0 && <p role="alert" className="mb-4 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3 text-sm text-rose-100">Please complete the highlighted answers before continuing.</p>}
                <div className={step === 4 ? "space-y-4" : "hidden"}>
                <BookingSummary
                  cartItems={selectedRentalItems}
                  selectedYmd={selectedYmd}
                  duration={duration}
                  foamDuration={
                    isMixedFoamCart ? foamDuration : undefined
                  }
                  selectionValid={selectionValid}
                  selectionMessage={selectionMessage}
                  selectionMessageTone={selectionMessageTone}
                  distanceMiles={customer.distanceMiles}
                  promotionDiscount={promotionDiscount}
                />
                {!isFoamOnlyCart && secondDayQuoteRequested && <p className="rounded-xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">Second-day quote requested. We&apos;ll call you with discounted pricing. The second day is not included in this estimate.</p>}
                <dl className="grid gap-3 text-sm text-slate-200 sm:grid-cols-2">
                  <div><dt className="font-bold text-white">Contact</dt><dd>{customer.customerName}<br />{customer.customerEmail}<br />{customer.customerPhone}</dd></div>
                  <div><dt className="font-bold text-white">Delivery and setup</dt><dd>{customer.eventAddress}<br />{customer.setupSurface} · {customer.setupAccess}</dd></div>
                  <div><dt className="font-bold text-white">Timing</dt><dd>Party: {eventStartTime === "Decide later" ? "Decide later" : PARTY_START_TIMES.find(([value]) => value === eventStartTime)?.[1]}<br />Delivery: {selectedDeliveryTime}</dd></div>
                  <div><dt className="font-bold text-white">Payment preference</dt><dd>{customer.paymentMethod}</dd></div>
                </dl>
                </div>
                <CustomerForm step={step} errors={fieldErrors} value={customer} onChange={setCustomer} />
                <div className={step === 3 ? "mt-5" : "hidden"}>
                  {!hasFoamParty && (
                  <label className="mb-5 block">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Official party start time
                    </span>
                    <select
                      name="eventStartTime"
                      aria-invalid={Boolean(fieldErrors.eventStartTime)}
                      aria-describedby={fieldErrors.eventStartTime ? "error-eventStartTime" : undefined}
                      required
                      value={eventStartTime}
                      onChange={(e) => setEventStartTime(e.target.value)}
                      className="mt-1.5 w-full appearance-none rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
                    >
                      <option value="">Select official start time</option>
                      <option value="Decide later">Decide later</option>
                      {PARTY_START_TIMES.map(([value, label]) => (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.eventStartTime && <p id="error-eventStartTime" className="mt-2 text-sm font-semibold text-rose-200">{fieldErrors.eventStartTime}</p>}
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">
                      This is when your party officially starts. It is separate
                      from the delivery window and will appear on the booking
                      details.
                    </p>
                  </label>
                  )}
                  <label className="block">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Requested delivery window
                    </span>
                    <select
                      name="deliveryTime"
                      aria-invalid={Boolean(fieldErrors.deliveryTime)}
                      aria-describedby={fieldErrors.deliveryTime ? "error-deliveryTime" : undefined}
                      required
                      value={selectedDeliveryTime}
                      onChange={(e) => setDeliveryTime(e.target.value)}
                      className="mt-1.5 w-full appearance-none rounded-xl border border-white/15 bg-[#071326]/80 px-3 py-3 text-base text-white outline-none ring-cyan-400/0 transition focus:border-cyan-400/50 focus:ring-2 focus:ring-cyan-400/30 aria-[invalid=true]:border-rose-400 aria-[invalid=true]:ring-2 aria-[invalid=true]:ring-rose-400/25"
                    >
                      <option value="">Select a 3-hour delivery window</option>
                      <option value="Decide later">Decide later</option>
                      {showFridayDeliveryPrompt && (
                        <optgroup label="Friday delivery recommended">
                          {FRIDAY_DELIVERY_WINDOWS.map((window) => (
                            <option key={window} value={window}>
                              {window} (recommended)
                            </option>
                          ))}
                        </optgroup>
                      )}
                      <optgroup label="Standard delivery windows">
                        {STANDARD_DELIVERY_WINDOWS.map((window) => (
                          <option key={window} value={window}>
                            {window}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                    {fieldErrors.deliveryTime && <p id="error-deliveryTime" className="mt-2 text-sm font-semibold text-rose-200">{fieldErrors.deliveryTime}</p>}
                    {showFridayDeliveryPrompt && (
                      <p className="mt-2 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                        Friday delivery is recommended for Friday and Saturday
                        events when available. It helps us route weekend
                        deliveries and gives setup more breathing room.
                      </p>
                    )}
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">
                      This is a requested delivery window. Jumping Jax will
                      confirm the final delivery plan after reviewing the route.
                    </p>
                  </label>
                </div>
                <div className={step === 4 ? "block" : "hidden"}>
            {socialSource && !isolatedDraft && (
              <label className="mt-6 flex min-h-11 items-start gap-3 py-3 text-sm text-white">
                <input type="checkbox" className="mt-1" disabled={isSubmitting} checked={Boolean(socialChoice)} onChange={(event) => {
                  const current = browserLink(isolatedDraft);
                  const choice = event.target.checked && current && current.source === socialSource
                    ? current : null;
                  activeChoice.current = choice;
                  setSocialChoice(choice);
                }} />
                <span>Optional. Let Jumping Jax save the {socialSource === "facebook" ? "Facebook" : "Instagram"} post code with this rental to count bookings from that post. This does not sign you up for messages or affect your booking.</span>
              </label>
            )}
            <div className="mt-6 rounded-2xl border border-cyan-400/40 bg-cyan-400/5 p-4 text-sm text-white sm:p-6">
              <p className="font-black">Who will sign the rental agreement?</p>
              <label className="mt-3 flex items-start gap-3"><input type="radio" name="agreementSigning" checked={!signLater} onChange={() => setSignLater(false)} className="mt-1" /> <span>The customer is here and will sign now</span></label>
              <label className="mt-3 flex items-start gap-3"><input type="radio" name="agreementSigning" checked={signLater} disabled={promotionDiscount > 0} onChange={() => setSignLater(true)} className="mt-1" /> <span>Email the customer a link to sign later</span></label>
              {promotionDiscount > 0 && <p className="mt-3 text-amber-200">With this Google offer, the customer needs to sign during checkout. Contact Jumping Jax for help.</p>}
              {signLater && promotionDiscount === 0 && <p className="mt-3 text-cyan-100">We will email the signing link to {customer.customerEmail || "the customer's email"}. The agreement stays unsigned until the customer signs it.</p>}
            </div>
            {!signLater && <RentalAgreementCheckout key={`${bookingFingerprint}:${agreementRefresh}`} payload={bookingPayload} requestFingerprint={bookingFingerprint} enabled={!reserveReason} onChange={setAgreement} />}
            {step === 4 && <RentalSetupPhoto photo={setupPhoto} setPhoto={setSetupPhoto} setPreparing={setSetupPhotoPreparing} />}
                </div>
            <div className="mt-8 flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-400 sm:max-w-xs">
                {step < 4 ? "Your answers are kept when you go back." : reserveReason ?? (!agreementReady ? "Review the agreement, check the acknowledgment, and type your full legal name to sign." : "Your request is ready to submit.")}
              </p>
              <div className="flex w-full gap-3 sm:w-auto">
              {step > 1 && <button type="button" onClick={() => goToStep((step - 1) as RentalCheckoutStep)} className="min-h-12 rounded-full border border-white/25 px-6 py-3 font-bold text-white">Back</button>}
              <button
                type={step === 4 ? "submit" : "button"}
                onClick={step < 4 ? continueStep : undefined}
                disabled={step === 4 ? submitBlocked || setupPhotoPreparing : isSubmitting}
                className="inline-flex min-h-12 flex-1 items-center justify-center rounded-full bg-cyan-400 px-6 py-3 text-sm font-black text-black shadow-lg shadow-cyan-950/25 transition hover:bg-cyan-300 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:min-h-14 sm:text-base"
              >
                {isSubmitting ? "Sending…" : step === 4 ? "Submit request" : "Continue"}
              </button>
              </div>
            </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <StickyReserveBar
        totalDisplay={totalDisplay}
        disabledReason={step < 4 ? `Step ${step} of 4: ${["Your information", "Delivery and setup", "Timing and payment"][step - 1]}` : reserveReason ?? (!agreementReady ? "Review and sign the rental agreement to continue." : undefined)}
        buttonLabel={step < 4 ? "Continue" : isSubmitting ? "Sending…" : "Submit request"}
        onContinue={step < 4 ? continueStep : undefined}
        submitDisabled={step === 4 ? submitBlocked || setupPhotoPreparing : isSubmitting}
      />
      </fieldset>
    </form>
  );
}
