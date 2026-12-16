import {
  getGoogleCalendarDestinations,
  summarizeGoogleCalendarError,
  syncGoogleCalendarDestinations,
  updateGoogleCalendarEvent,
} from "@/lib/google/calendar";

import {
  buildRentalCalendarDescription,
  foamDurationLabelForBooking,
  isFoamPartyRentalItem,
  rentalCalendarDateTimes,
} from "@/lib/rentals/rental-pricing-text";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import { withRentalCalendarSync } from "@/lib/bookings/rental-calendar-removal";

type RentalEditRow = {
  id: number | string;
  status: string;
  customer_name: string | null;
  customer_email: string | null;
  customer_phone: string | null;
  rental_item: string;
  rental_name: string | null;
  event_date: string;
  duration: string | null;
  foam_duration: string | null;
  span_days: number | null;
  event_address: string | null;
  delivery_time: string | null;
  event_start_time: string | null;
  requested_delivery_window: string | null;
  distance_miles: number | null;
  delivery_fee: number | null;
  mileage_fee: number | null;
  setup_location: string | null;
  setup_surface: string | null;
  setup_access: string | null;
  setup_notes: string | null;
  payment_method: string | null;
  subtotal: number | null;
  total: number | null;
  google_calendar_generation: number;
  google_calendar_event_id: string | null;
  google_calendar_secondary_event_id: string | null;
  google_foam_calendar_event_id: string | null;
};

export async function syncApprovedRentalCalendar(input: {
  supabase: ReturnType<typeof createServiceRoleClient>;
  booking: RentalEditRow;
  items: {
    rental_item: string;
    rental_name: string | null;
    quantity?: number;
    unit_price?: number | null;
  }[];
}): Promise<boolean> {
  return withRentalCalendarSync(
    input.supabase,
    String(input.booking.id),
    input.booking.google_calendar_generation,
    true,
    async () => {
      const spanDays =
        typeof input.booking.span_days === "number" &&
        input.booking.span_days >= 1
          ? input.booking.span_days
          : 1;
      const durationLabel = input.booking.duration?.trim() || "One Day";
      const customerName = input.booking.customer_name?.trim() || "Guest";
      const rentalLabel =
        input.booking.rental_name?.trim() || input.booking.rental_item;
      const eventDate = String(input.booking.event_date).slice(0, 10);
      const { start, end } = rentalCalendarDateTimes(
        eventDate,
        input.booking.delivery_time,
        spanDays,
        input.booking.event_start_time,
      );

      const calendarItems = input.items.map((item) => ({
        rental_item: item.rental_item,
        rental_name: item.rental_name ?? undefined,
        quantity: item.quantity,
        unit_price: item.unit_price,
      }));
      const rentalOnlyItems = calendarItems.filter(
        (item) => !isFoamPartyRentalItem(item.rental_item),
      );
      const foamItems = calendarItems.filter((item) =>
        isFoamPartyRentalItem(item.rental_item),
      );
      const foamDurationLabel = foamDurationLabelForBooking(
        calendarItems,
        durationLabel,
        input.booking.foam_duration,
      );

      let ok = true;

      if (rentalOnlyItems.length > 0) {
        const description = buildRentalCalendarDescription({
          items: rentalOnlyItems,
          durationLabel:
            rentalOnlyItems.length === calendarItems.length
              ? durationLabel
              : "One Day",
          foamDurationLabel,
          spanDays,
          total: input.booking.total,
          deliveryFee: input.booking.delivery_fee,
          mileageFee: input.booking.mileage_fee,
          distanceMiles: input.booking.distance_miles,
          eventDateYmd: eventDate,
          deliveryTime: input.booking.delivery_time,
          eventStartTime: input.booking.event_start_time,
          requestedDeliveryWindow: input.booking.requested_delivery_window,
          customerName,
          customerPhone: input.booking.customer_phone,
          customerEmail: input.booking.customer_email,
          eventAddress: input.booking.event_address,
          setupSurface: input.booking.setup_surface,
          setupAccess: input.booking.setup_access,
          setupNotes: input.booking.setup_notes,
          paymentMethod: input.booking.payment_method,
          bookingId: String(input.booking.id),
        });

        try {
          const sync = await syncGoogleCalendarDestinations({
            title: `Rental - ${rentalLabel} - ${customerName}`,
            description,
            start,
            end,
            idempotencyKeyBase: `rental-${input.booking.id}-calendar-v1${input.booking.google_calendar_generation ? `-g${input.booking.google_calendar_generation}` : ""}`,
            primaryEventId: input.booking.google_calendar_event_id,
            secondaryEventId: input.booking.google_calendar_secondary_event_id,
          });

          if (
            sync.primaryStatus === "failed" ||
            sync.secondaryStatus === "failed"
          ) {
            ok = false;
          }

          const { error: calendarIdError } = await input.supabase
            .from("bookings")
            .update({
              google_calendar_id: getGoogleCalendarDestinations().primary,
              google_calendar_secondary_id:
                getGoogleCalendarDestinations().secondary,
              google_calendar_event_id:
                sync.primaryEventId ?? input.booking.google_calendar_event_id,
              google_calendar_secondary_event_id:
                sync.secondaryEventId ??
                input.booking.google_calendar_secondary_event_id,
            })
            .eq("id", input.booking.id);

          if (calendarIdError) {
            console.error(
              "[api/admin/rentals/edit] calendar id save error",
              calendarIdError.code,
            );
            ok = false;
          }
        } catch (error) {
          console.error(
            "[api/admin/rentals/edit] calendar sync failed",
            summarizeGoogleCalendarError(error),
          );
          ok = false;
        }
      }

      if (foamItems.length > 0 && input.booking.google_foam_calendar_event_id) {
        const foamCalendarDuration = foamDurationLabel ?? durationLabel;
        const foamDescription = buildRentalCalendarDescription({
          items: foamItems,
          durationLabel: foamCalendarDuration,
          foamDurationLabel: foamCalendarDuration,
          spanDays,
          total: input.booking.total,
          deliveryFee: input.booking.delivery_fee,
          mileageFee: input.booking.mileage_fee,
          distanceMiles: input.booking.distance_miles,
          eventDateYmd: eventDate,
          deliveryTime: input.booking.delivery_time,
          eventStartTime: input.booking.event_start_time,
          requestedDeliveryWindow: input.booking.requested_delivery_window,
          customerName,
          customerPhone: input.booking.customer_phone,
          customerEmail: input.booking.customer_email,
          eventAddress: input.booking.event_address,
          setupSurface: input.booking.setup_surface,
          setupAccess: input.booking.setup_access,
          setupNotes: input.booking.setup_notes,
          paymentMethod: input.booking.payment_method,
          bookingId: String(input.booking.id),
        });

        const foamCalendarId =
          process.env.GOOGLE_FOAM_CALENDAR_ID?.trim() || "primary";

        try {
          const updatedId = await updateGoogleCalendarEvent({
            eventId: input.booking.google_foam_calendar_event_id,
            title: `Foam Party - ${customerName}`,
            description: foamDescription,
            start,
            end,
            calendarId: foamCalendarId,
          });
          if (!updatedId) ok = false;
        } catch (error) {
          console.error(
            "[api/admin/rentals/edit] foam calendar update failed",
            summarizeGoogleCalendarError(error),
          );
          ok = false;
        }
      }

      return ok;
    },
  );
}
