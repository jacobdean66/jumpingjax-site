import { facilityAutomationAccess, finalizeFacilityBooking, reviewedFacilityTotalMatches } from "@/lib/receptionist/automatic-confirmation";
import { createApprovalToken } from "@/lib/bookings/approval-token";
import { POST as confirmFacilityBooking } from "@/app/api/facility/confirm/route";
import { NextRequest, NextResponse } from "next/server";
import { validateCustomerOffer } from "@/lib/analytics/customer-offer-store";
import { facilityGoogleDiscount } from "@/lib/analytics/customer-offer";
import { verifyAdminAccess } from "@/lib/admin/session";
import { overridePartyTotal, parsePartyTotal } from "@/lib/facility-parties/total-edit";

import {
  listPrivateSlotDispositions,
  listPublicSaturdaySlotDispositions,
} from "@/lib/facility-parties/availability";
import { isFacilityBookingYmdWithinHorizon } from "@/lib/facility-parties/booking-horizon";
import { FACILITY_PARTY_BUFFER_MINUTES } from "@/lib/facility-parties/constants";
import type {
  FacilityRoomId,
  PrivateDurationMinutes,
} from "@/lib/facility-parties/types";
import {
  BIRTHDAY_BALLOON_AGE_ERROR,
  facilityAddonsForStorage,
  formatFacilityAddonsForEmail,
  getBirthdayBalloonDigits,
  resolveFacilityAddons,
} from "@/lib/facility-parties/addons";
import {
  formatFacilityPricingLines,
  priceFacilityPartyWithConfig,
} from "@/lib/facility-parties/pricing";
import {
  buildFacilityWaiverInvitationUrl,
  formatInvitationDeliveryPreferences,
  invitationTemplateLabel,
  normalizeInvitationCreationPreference,
  normalizeInvitationDeliveryPreferences,
  normalizeInvitationQuantity,
  normalizeInvitationTemplateId,
} from "@/lib/facility-parties/invitations";
import { loadSiteSettings } from "@/lib/admin/site-settings";
import { getFacilityOwnerEmails } from "@/lib/email/resend";
import { isValidEmailAddress } from "@/lib/email/address";
import {
  facilityConfirmLink,
  resolveRentalEmailSiteUrl,
} from "@/lib/rentals/rental-site-url";
import { rateLimit } from "@/lib/rate-limit";
import { FACILITY_AVAILABILITY_BLOCKING_STATUSES } from "@/lib/facility-parties/availability-source";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  FACILITY_TIME_ZONE,
  facilityLocalDateTimeToUtc,
} from "@/lib/facility-parties/zoned-time";
import { formatMinutesLabel } from "@/lib/facility-parties/time";
import {
  initializeBookingWorkflow,
  recordWorkflowOutcome,
} from "@/lib/bookings/workflow-state";
import { sendBookingOperationalAlert } from "@/lib/bookings/operational-alert";
import { sendDurableBookingEmail } from "@/lib/bookings/durable-email";
import {
  invitationSnapshotFromChoice,
  facilityInvitationShareUrl,
  facilityInvitationSheetShareUrl,
} from "@/lib/facility-parties/invitations/snapshot";
import { buildCustomerInvitationEmailSection } from "@/lib/facility-parties/invitations/content";
import { buildOptionalInvitationEmailHtml } from "@/lib/facility-parties/invitations/email-html";
import { assertConfirmedArtworkAvailable, verifyBookedInvitation } from "@/lib/facility-parties/invitations/booking-evidence";
import { readConfirmedTheme } from "@/lib/facility-parties/invitations/theme-token";
import { buildHostGuestListUrl } from "@/lib/facility-parties/host-guest-list";

const FACILITY_BOOKING_HORIZON_ERROR =
  "Facility party requests are available from today through December 31, 2027.";

function getFacilityDateParts(value: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: FACILITY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    date: `${getPart("year")}-${getPart("month")}-${getPart("day")}`,
    minutes: Number(getPart("hour")) * 60 + Number(getPart("minute")),
  };
}

function isFacilityRoomId(value: string): value is FacilityRoomId {
  return value === "room-10" || value === "room-20";
}

function isPrivateDuration(value: number): value is PrivateDurationMinutes {
  return value === 90 || value === 120 || value === 180;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidEmail(value: unknown): value is string {
  return isValidEmailAddress(value);
}

function buildAbsoluteAdminInvitationLink(
  siteUrl: string,
  bookingId: string,
): string {
  const url = new URL(
    `/admin/facility/${encodeURIComponent(bookingId)}/invitations`,
    `${siteUrl.replace(/\/+$/, "")}/`,
  );
  return url.toString();
}

export async function POST(req: NextRequest) {
  const automation = facilityAutomationAccess(req, process.env);
  if (automation.rejection) return NextResponse.json({ error: automation.rejection.error }, { status: automation.rejection.status });
  async function admitAutomation() {
    const client = createServiceRoleClient();
    const { data: owner, error: ownerError } = await client.from("admin_staff_users").select("id,role,is_active").eq("id", "owner").maybeSingle();
    const { data: settings, error: settingsError } = await client.from("agent_manager_settings").select("emergency_stop").eq("singleton", true).single();
    return !ownerError && !settingsError && owner?.role === "owner" && owner.is_active === true && settings?.emergency_stop === false;
  }
  const limited = rateLimit(req, {
    scope: "facility-booking",
    limit: 8,
    windowMs: 60 * 60 * 1000,
  });
  if (limited) return limited;
  if (automation.automated) {
    try { if (!await admitAutomation()) return NextResponse.json({ error: "Owner access or emergency-stop admission could not be verified." }, { status: 503 }); }
    catch { return NextResponse.json({ error: "Automatic booking admission is unavailable." }, { status: 503 }); }
  }


  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 64 * 1024) {
    return NextResponse.json({ error: "Request body is too large" }, { status: 413 });
  }

  try {
    const body = await req.json();
    let staffPriceEdit: { total: number; reason: string; by: string; at: string } | undefined;
    if (body.staff_total !== undefined) {
      const auth = await verifyAdminAccess();
      if (!auth.ok) return NextResponse.json({ error: "Staff sign-in is required to change a party's cost." }, { status: 401 });
      const total = parsePartyTotal(body.staff_total);
      const reason = typeof body.staff_total_reason === "string" ? body.staff_total_reason.trim() : "";
      if (total === null || !reason || reason.length > 500) return NextResponse.json({ error: "Enter a valid total cost and a price change reason." }, { status: 400 });
      staffPriceEdit = { total, reason, by: auth.identity.name, at: new Date().toISOString() };
    }

    const {
      party_kind,
      room,
      booking_date,
      start_minutes,
      end_minutes,
      customer_name,
      email,
      phone,
      parent_name,
      child_name,
      child_gender,
      child_age,
      party_theme,
      invitation_option_index,
      invitation_alternates_used,
      invitation_theme_token,
      balloon_colors,
      table_cloth_colors,
      drink_choice,
      payment_method,
      invitation_delivery_preference,
      invitation_creation_preference,
      invitation_template_id,
      invitation_quantity,
      deposit_acknowledged,
      notes,
      addon_selections,
      idempotency_key,
    } = body;

    if (!isFacilityBookingYmdWithinHorizon(booking_date, new Date())) {
      return NextResponse.json(
        { error: FACILITY_BOOKING_HORIZON_ERROR },
        { status: 400 },
      );
    }

    const balloonDigits = getBirthdayBalloonDigits(child_age);
    if (addon_selections?.customBirthdayBalloons === true && !balloonDigits) {
      return NextResponse.json({ error: BIRTHDAY_BALLOON_AGE_ERROR }, { status: 400 });
    }
    // Balloon quantity and price come from validated age, never client add-on totals or digits.
    const resolvedAddons = resolveFacilityAddons(addon_selections, balloonDigits);
    const storedAddons = facilityAddonsForStorage(resolvedAddons);
    const addonsEmailText = formatFacilityAddonsForEmail(resolvedAddons);
    const invitationPreferences = normalizeInvitationDeliveryPreferences(
      invitation_delivery_preference,
    );
    const invitationPreference = invitationPreferences[0] ?? "print";
    const invitationCreationPreference = normalizeInvitationCreationPreference(
      invitation_creation_preference,
    );
    const confirmedInvitationTheme = readConfirmedTheme(invitation_theme_token, String(party_theme ?? ""));
    if (invitationCreationPreference === "create" && !confirmedInvitationTheme) {
      return NextResponse.json({ error: "Search for your theme and confirm the correct picture before creating invitations.", code: "theme_confirmation_required" }, { status: 409 });
    }
    const invitationTemplateId = normalizeInvitationTemplateId(
      invitation_template_id,
    );
    const invitationQuantity = normalizeInvitationQuantity(invitation_quantity);
    const invitationPreferenceLabel =
      formatInvitationDeliveryPreferences(invitationPreferences);
    const invitationTemplateName = invitationTemplateLabel(invitationTemplateId);
    const bookingContactName = isNonEmptyString(parent_name)
      ? parent_name.trim()
      : isNonEmptyString(customer_name)
        ? customer_name.trim()
        : "";

    if (
      (party_kind !== "public" && party_kind !== "private") ||
      typeof room !== "string" ||
      !isNonEmptyString(booking_date) ||
      !Number.isInteger(start_minutes) ||
      !Number.isInteger(end_minutes) ||
      start_minutes < 0 ||
      end_minutes > 24 * 60 ||
      !isNonEmptyString(idempotency_key) ||
      idempotency_key.length > 128
    ) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    if (
      !bookingContactName ||
      !isValidEmail(email) ||
      !isNonEmptyString(phone) ||
      bookingContactName.length > 120 ||
      email.length > 254 ||
      phone.length > 40 ||
      String(notes ?? "").length > 2000
    ) {
      return NextResponse.json(
        { error: "Enter your name, a valid email address, and phone number. Keep notes under 2,000 characters." },
        { status: 400 },
      );
    }

    const startDate = facilityLocalDateTimeToUtc(booking_date, start_minutes);
    const endDate = facilityLocalDateTimeToUtc(booking_date, end_minutes);
    if (
      !startDate ||
      !endDate ||
      startDate >= endDate
    ) {
      return NextResponse.json(
        { error: "Invalid booking window" },
        { status: 400 },
      );
    }

    const facilityOwnerEmails = getFacilityOwnerEmails();
    const siteUrl = resolveRentalEmailSiteUrl(req.url);

    const supabase = createServiceRoleClient();
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();
    const startParts = getFacilityDateParts(startDate);
    const durationMinutes = (endDate.getTime() - startDate.getTime()) / 60000;
    const siteSettings = await loadSiteSettings();
    const standardPricing = priceFacilityPartyWithConfig(
      {
        partyKind: party_kind,
        roomId: room as FacilityRoomId,
        date: startParts.date,
        durationMinutes,
        addonSubtotal: resolvedAddons.subtotal,
      },
      siteSettings.facilityPricing,
    );
    let googleCode = "";
    if (body.promotion_code) {
      if (staffPriceEdit) return NextResponse.json({error:"Use either the Google offer or a staff price adjustment."},{status:400});
      try { googleCode = await validateCustomerOffer(body.promotion_code,email,"facility",idempotency_key); }
      catch(error) { return NextResponse.json({error:error instanceof Error ? error.message : "Your Google offer could not be checked."},{status:400}); }
    }
    const pricing = staffPriceEdit ? overridePartyTotal(standardPricing, staffPriceEdit.total) : facilityGoogleDiscount(standardPricing,googleCode);
    const googleDiscount = googleCode ? Math.round(standardPricing.packagePrice*15)/100 : 0;

    if (pricing.missingPrice) {
      return NextResponse.json(
        { error: "Facility pricing is not configured for this party option" },
        { status: 400 },
      );
    }

    if (automation.automated && !reviewedFacilityTotalMatches(body.total, pricing.total)) {
      return NextResponse.json({ error: "Review the current party total with the customer before booking; the saved quote is missing or has changed.", code: "quote_refresh_required", total: pricing.total }, { status: 409 });
    }

    const pricingLines = [...formatFacilityPricingLines(pricing),...(googleCode ? [`Google code: ${googleCode}. Savings: $${googleDiscount.toFixed(2)} on the base party package; add-ons excluded.`] : [])];
    const storedReadableDate = booking_date;
    const storedReadableTime = `${formatMinutesLabel(start_minutes)} - ${formatMinutesLabel(end_minutes)}`;
    const storedPartyLabel = party_kind === "private" ? "Private Party" : "Public Play Party";

    if (party_kind === "public") {
      if (!isFacilityRoomId(room)) {
        return NextResponse.json(
          { error: "Invalid public booking room" },
          { status: 400 },
        );
      }

      const validPublicSlot = listPublicSaturdaySlotDispositions(
        startParts.date,
        room,
        [],
      ).some(
        (slot) =>
          slot.startMinutes === startParts.minutes &&
          slot.endMinutes - slot.startMinutes === durationMinutes,
      );

      if (!validPublicSlot) {
        return NextResponse.json(
          { error: "Invalid public booking window" },
          { status: 400 },
        );
      }

      const bufferedStartIso = new Date(
        startDate.getTime() - FACILITY_PARTY_BUFFER_MINUTES * 60 * 1000,
      ).toISOString();
      const bufferedEndIso = new Date(
        endDate.getTime() + FACILITY_PARTY_BUFFER_MINUTES * 60 * 1000,
      ).toISOString();
      const { data: conflicts, error: conflictError } = await supabase
        .from("facility_bookings")
        .select("id,party_kind,room,start_time,end_time")
        .in("status", [...FACILITY_AVAILABILITY_BLOCKING_STATUSES])
        .or(`idempotency_key.is.null,idempotency_key.neq.${JSON.stringify(idempotency_key.trim())}`)
        .lt("start_time", bufferedEndIso)
        .gt("end_time", bufferedStartIso);

      if (conflictError) {
        return NextResponse.json(
          { error: "Unable to verify facility availability" },
          { status: 503 },
        );
      }

      const hasConflict = (conflicts ?? []).some((booking) => {
        if (booking.party_kind === "private") return true;
        return (
          booking.room === room &&
          new Date(booking.start_time).getTime() < endDate.getTime() &&
          new Date(booking.end_time).getTime() > startDate.getTime()
        );
      });
      if (hasConflict) {
        return NextResponse.json(
          { error: "Booking window is unavailable" },
          { status: 409 },
        );
      }
    }

    if (party_kind === "private") {
      if (room !== "room-20" || !isPrivateDuration(durationMinutes)) {
        return NextResponse.json(
          { error: "Invalid private booking window" },
          { status: 400 },
        );
      }

      const validPrivateSlot = listPrivateSlotDispositions(
        startParts.date,
        durationMinutes,
        [],
      ).some((slot) => slot.startMinutes === startParts.minutes);

      if (!validPrivateSlot) {
        return NextResponse.json(
          { error: "Invalid private booking window" },
          { status: 400 },
        );
      }

      const bufferedStartIso = new Date(
        startDate.getTime() - FACILITY_PARTY_BUFFER_MINUTES * 60 * 1000,
      ).toISOString();
      const bufferedEndIso = new Date(
        endDate.getTime() + FACILITY_PARTY_BUFFER_MINUTES * 60 * 1000,
      ).toISOString();

      const { data: conflicts, error: conflictError } = await supabase
        .from("facility_bookings")
        .select("id")
        .in("status", [...FACILITY_AVAILABILITY_BLOCKING_STATUSES])
        .or(`idempotency_key.is.null,idempotency_key.neq.${JSON.stringify(idempotency_key.trim())}`)
        .lt("start_time", bufferedEndIso)
        .gt("end_time", bufferedStartIso)
        .limit(1);

      if (conflictError) {
        return NextResponse.json(
          { error: "Unable to verify facility availability" },
          { status: 503 },
        );
      }

      if (conflicts && conflicts.length > 0) {
        return NextResponse.json(
          { error: "Booking window is unavailable" },
          { status: 409 },
        );
      }
    }

    const invitationSnapshot = invitationSnapshotFromChoice(
      String(party_theme ?? ""),
      invitation_option_index,
      invitation_alternates_used,
      `${String(balloon_colors ?? "")} ${String(table_cloth_colors ?? "")}`,
      confirmedInvitationTheme ?? undefined,
    );
    if (confirmedInvitationTheme) {
      try { await assertConfirmedArtworkAvailable(supabase, confirmedInvitationTheme); }
      catch { return NextResponse.json({ error: 'Your confirmed picture is temporarily unavailable. Your booking details have been kept. Please retry.', code: 'theme_artwork_unavailable' }, { status: 503 }); }
    }
    const bookingData = {
          party_kind,
          room,
          start_time: startIso,
          end_time: endIso,
          customer_name: bookingContactName,
          email,
          phone,
          parent_name: bookingContactName,
          child_name: String(child_name ?? "").trim(),
          child_gender: String(child_gender ?? "").trim(),
          child_age: String(child_age ?? "").trim(),
          party_theme: String(party_theme ?? "").trim(),
          invitation: {
            ...invitationSnapshot,
            ...(invitationCreationPreference
              ? { creationPreference: invitationCreationPreference }
              : {}),
            deliveryPreference: invitationPreference,
          },
          balloon_colors: String(balloon_colors ?? "").trim(),
          table_cloth_colors: String(table_cloth_colors ?? "").trim(),
          drink_choice: String(drink_choice ?? "").trim(),
          payment_method: String(payment_method ?? "").trim(),
          invitation_delivery_preference: invitationPreferences.join(","),
          invitation_template_id: invitationTemplateId,
          invitation_quantity: invitationQuantity,
          deposit_acknowledged: deposit_acknowledged === true,
          notes: [notes,googleCode ? `Google offer ${googleCode}: 15% off base package. Savings $${googleDiscount.toFixed(2)} before tax; add-ons excluded.` : ""].filter(Boolean).join("\n"),
          readable_date: storedReadableDate,
          readable_time: storedReadableTime,
          party_label: storedPartyLabel,
          addon_selections: storedAddons,
          facility_package_price: pricing.packagePrice,
          addon_subtotal: pricing.addonSubtotal,
          subtotal: pricing.subtotal,
          tax: pricing.tax,
          total: pricing.total,
          pricing_details: {
            taxRate: pricing.taxRate,
            source: "facility-party-price-sheet",
            ...(staffPriceEdit ? { staffTotalEdit: { ...staffPriceEdit, previousTotal: standardPricing.total } } : {}),
          },
        };
    const { data, error } = await supabase.rpc(googleCode ? "book_with_google_customer_offer" : "create_facility_booking_atomic", {
      p_booking: bookingData,
      p_idempotency_key: idempotency_key.trim(),
      ...(googleCode ? {p_kind:"facility",p_code:googleCode,p_discount:googleDiscount,p_items:[],p_agreement:{}} : {}),
    });

    if (error) {
      if (/offer_|invalid_offer/.test(error.message ?? "")) return NextResponse.json({error:"This Google offer could not be used. It may already be attached to another booking. Check your personal code on the Google offer page."},{status:409});
      if (error.message?.includes("booking_conflict")) {
        return NextResponse.json(
          { error: "Booking window is unavailable" },
          { status: 409 },
        );
      }
      console.error("[facility] atomic booking RPC failed", {
        code: error.code,
      });
      return NextResponse.json(
        { error: "Unable to save facility booking" },
        { status: 503 },
      );
    }
    const bookingId = typeof data === "string" ? data : "";
    if (!bookingId) {
      return NextResponse.json(
        { error: "Unable to save facility booking" },
        { status: 503 },
      );
    }
    if (confirmedInvitationTheme && !await verifyBookedInvitation(supabase, bookingId, confirmedInvitationTheme, invitationSnapshot.optionIndex)) {
      return NextResponse.json({ error: 'Your booking was saved, but its invitation could not be verified. Keep this page open and retry the same request.', code: 'invitation_verification_pending', bookingId }, { status: 503 });
    }
    const { error: invitationUpdateError } = await supabase
      .from("facility_bookings")
      .update({
        invitation_delivery_preference: invitationPreferences.join(","),
        invitation_template_id: invitationTemplateId,
        invitation_quantity: invitationQuantity,
      })
      .eq("id", bookingId);
    if (invitationUpdateError) {
      console.error("[facility] invitation choice update failed", {
        code: invitationUpdateError.code,
      });
    }
    await initializeBookingWorkflow(supabase, "facility", bookingId);

    let emailsSent = false;
    let ownerNotificationFailed = facilityOwnerEmails.length === 0;
    let ownerNotificationSent = false;
    let customerReceiptFailed = false;
    const waiverInvitationLink = buildFacilityWaiverInvitationUrl({
      siteUrl, bookingId, partyDate: storedReadableDate,
    });

    try {
      const confirmLink = siteUrl
        ? facilityConfirmLink(siteUrl, bookingId, "confirm")
        : "Unavailable - use the authenticated admin dashboard";
      const rejectLink = siteUrl
        ? facilityConfirmLink(siteUrl, bookingId, "reject")
        : "Unavailable - use the authenticated admin dashboard";
      const adminInvitationLink = buildAbsoluteAdminInvitationLink(
        siteUrl,
        bookingId,
      );

      const adminEmailText = [
        "New facility booking request",
        "",
        `Booking ID: ${bookingId}`,
        `Customer: ${bookingContactName}`,
        `Parent name: ${bookingContactName}`,
        `Email: ${email}`,
        `Phone: ${phone}`,
        `Child name: ${String(child_name ?? "").trim()}`,
        `Child gender: ${String(child_gender ?? "").trim()}`,
        `Child age: ${String(child_age ?? "").trim()}`,
        `Party theme: ${String(party_theme ?? "").trim()}`,
        `Invitations: ${invitationPreferenceLabel}`,
        `Invitation design: ${invitationTemplateName}`,
        `Invitation quantity: ${invitationQuantity}`,
        `Balloon colors: ${String(balloon_colors ?? "").trim()}`,
        `Table cloth colors: ${String(table_cloth_colors ?? "").trim()}`,
        `Drink choice: ${String(drink_choice ?? "").trim()}`,
        `Payment method: ${String(payment_method ?? "").trim()}`,
        `Deposit acknowledgement: ${
          deposit_acknowledged === true ? "Checked" : "Not checked"
        }`,
        `Party: ${storedPartyLabel}`,
        `Date: ${storedReadableDate}`,
        `Time: ${storedReadableTime}`,
        `Party kind: ${party_kind}`,
        `Room: ${room}`,
        `Start time: ${startIso}`,
        `End time: ${endIso}`,
        notes?.trim() ? `Notes: ${String(notes).trim()}` : "Notes: (none)",
        "",
        addonsEmailText,
        ...pricingLines,
        "",
        `Invitation preview: ${adminInvitationLink}`,
        `Guest waiver link: ${waiverInvitationLink}`,
        `Confirm link: ${confirmLink}`,
        `Reject link: ${rejectLink}`,
      ].join("\n");

      for (const ownerEmail of facilityOwnerEmails) {
        const { error: adminEmailError } = await sendDurableBookingEmail({
          supabase,
          messageKey: `facility-${bookingId}-owner-${ownerEmail}-v1`,
          kind: "facility",
          bookingId,
          purpose: "owner_notification",
          to: ownerEmail,
          subject: "New facility booking request",
          text: adminEmailText,
        });

        if (adminEmailError) {
          ownerNotificationFailed = true;
          console.error("BOOKING EMAIL ERROR", {
            ownerEmail,
            adminEmailError,
          });
        } else {
          ownerNotificationSent = true;
          emailsSent = true;
        }
      }
    } catch (emailError) {
      ownerNotificationFailed = true;
      console.error("OWNER BOOKING EMAIL ERROR", emailError);
    }

    try {
      const invitationUrl = siteUrl
        ? facilityInvitationShareUrl(siteUrl, bookingId)
        : "";
      const printableInvitationUrl = siteUrl
        ? facilityInvitationSheetShareUrl(siteUrl, bookingId)
        : "";
      const invitationEmailSection = invitationCreationPreference === "create"
        ? buildCustomerInvitationEmailSection({
            childName: String(child_name ?? "").trim(),
            childAge: String(child_age ?? "").trim(),
            customerPhone: String(phone).trim(),
            dateLabel: storedReadableDate,
            timeLabel: storedReadableTime,
            themeText: String(party_theme ?? "").trim(),
            invitationUrl,
            printableUrl: printableInvitationUrl,
            waiverUrl: waiverInvitationLink,
          })
        : ["We can call or email you to finish your party details and invitations."];

      const hostGuestListUrl = buildHostGuestListUrl(siteUrl, bookingId);
      const customerEmailText = [
        `Hi ${bookingContactName},`,
        "",
        "We received your facility booking request. It is waiting for confirmation from Jumping Jax.",
        `View your party guest list: ${hostGuestListUrl}`,
        "Keep this host link for yourself. Your guest list is available now, even before you choose invitations. Guests can RSVP once your party is confirmed.",
        "",
        `Party: ${storedPartyLabel}`,
        `Date: ${storedReadableDate}`,
        `Time: ${storedReadableTime}`,
        `Invitations: ${invitationPreferenceLabel}`,
        `Invitation design: ${invitationTemplateName}`,
        `Invitation quantity: ${invitationQuantity}`,
        `Drink choice: ${String(drink_choice ?? "").trim()}`,
        `Payment method: ${String(payment_method ?? "").trim()}`,
        pricing.total === 0 ? "This party is free. No deposit or payment is due." : `Deposit: $50 due within one week of making this reservation, paid directly to Jumping Jax.`,
        "",
        ...invitationEmailSection,
        "",
        addonsEmailText,
        ...pricingLines,
        "",
        "A second email will be sent once your booking is confirmed.",
      ]
        .filter((line): line is string => line !== null)
        .join("\n");
      const invitationEmailHtml = invitationCreationPreference === "create"
        ? buildOptionalInvitationEmailHtml({
            snapshot: invitationSnapshot,
            siteUrl,
            plainText: customerEmailText,
            childName: String(child_name ?? "").trim(),
            childAge: String(child_age ?? "").trim(),
            customerPhone: String(phone).trim(),
            dateLabel: storedReadableDate,
            timeLabel: storedReadableTime,
            themeText: String(party_theme ?? "").trim(),
            invitationUrl,
            printableUrl: printableInvitationUrl,
            waiverUrl: waiverInvitationLink,
          })
        : undefined;
      const safeHostUrl = hostGuestListUrl.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
      const hostEmailSection = `<p style="font-family:Arial,sans-serif"><a href="${safeHostUrl}" style="display:inline-block;padding:12px 18px;background:#0369a1;color:white;border-radius:12px;text-decoration:none;font-weight:bold">View your party guest list</a><br>Keep this host link for yourself. You can view your list before choosing invitations.</p>`;
      const receiptInvitationHtml = invitationEmailHtml?.replace("Forward this email or use", "Use");
      const customerEmailHtml = receiptInvitationHtml
        ? receiptInvitationHtml.includes("</body>")
          ? receiptInvitationHtml.replace("</body>", `${hostEmailSection}</body>`)
          : receiptInvitationHtml + hostEmailSection
        : hostEmailSection + `<div style="font-family:Arial,sans-serif;white-space:pre-line">${customerEmailText.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</div>`;

      const { error: customerEmailError } = await sendDurableBookingEmail({
        supabase,
        messageKey: `facility-${bookingId}-customer-receipt-v1`,
        kind: "facility",
        bookingId,
        purpose: "initial_customer_receipt",
        to: email,
        subject: "Your Jumping Jax facility booking request was received",
        text: customerEmailText,
        html: customerEmailHtml,
      });

      if (customerEmailError) {
        customerReceiptFailed = true;
        console.error("CUSTOMER BOOKING REQUEST EMAIL ERROR", customerEmailError);
      } else {
        emailsSent = true;
      }
    } catch (emailError) {
      customerReceiptFailed = true;
      console.error("CUSTOMER BOOKING EMAIL ERROR", emailError);
    }

    await recordWorkflowOutcome({
      supabase,
      kind: "facility",
      bookingId,
      step: "initial_customer_email",
      outcome: customerReceiptFailed ? "failed" : "sent",
      safeErrorClass: customerReceiptFailed ? "email_delivery_failed" : undefined,
    });
    await recordWorkflowOutcome({
      supabase,
      kind: "facility",
      bookingId,
      step: "owner_notification",
      outcome: ownerNotificationFailed || !ownerNotificationSent ? "failed" : "sent",
      safeErrorClass:
        ownerNotificationFailed || !ownerNotificationSent
          ? "owner_notification_failed"
          : undefined,
    });
    if (customerReceiptFailed) {
      await sendBookingOperationalAlert({
        kind: "facility",
        bookingId,
        step: "initial_customer_email",
        safeErrorClass: "email_delivery_failed",
      });
    }
    if (ownerNotificationFailed || !ownerNotificationSent) {
      await sendBookingOperationalAlert({
        kind: "facility",
        bookingId,
        step: "owner_notification",
        safeErrorClass: "owner_notification_failed",
      });
    }

    if (automation.automated) {
      const outcome = await finalizeFacilityBooking({
        bookingId: String(bookingId),
        loadStatus: async id => {
          const { data: saved, error: statusError } = await supabase.from("facility_bookings").select("status").eq("id", id).maybeSingle();
          if (statusError) throw Error("Booking status unavailable");
          return saved?.status ?? null;
        },
        loadSideEffects: async id => {
          const { data: saved, error: workflowError } = await supabase.from("booking_integration_workflows").select("calendar_status,decision_email_status").eq("booking_kind", "facility").eq("booking_id", id).maybeSingle();
          if (workflowError) throw Error("Booking integration status unavailable");
          return saved;
        },
        confirm: async id => {
          if (!await admitAutomation()) throw Error("Automatic booking admission changed");
          const token = createApprovalToken({ bookingKind: "facility", bookingId: id, action: "confirm" });
          return confirmFacilityBooking(new Request("https://jumpingjaxllc.com/api/facility/confirm?token=" + encodeURIComponent(token), { method: "POST" }));
        },
      });
      return NextResponse.json({ success: true, id: bookingId, emailsSent, ...outcome });
    }
    return NextResponse.json({ success: true, id: bookingId, emailsSent });
  } catch {
    return NextResponse.json(
      { error: "Server error" },
      { status: 500 },
    );
  }
}
