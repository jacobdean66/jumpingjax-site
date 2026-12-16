import {
  formatFacilityCalendarDescription,
  type FacilityBookingCalendarFields,
} from "@/lib/facility-parties/calendar-description";
import { createServiceRoleClient } from "@/lib/supabase/admin";
import {
  evaluateGoogleCalendarProjection,
  summarizeGoogleCalendarError,
  syncGoogleCalendarDestinations,
} from "@/lib/google/calendar";

type FacilityEditRow = FacilityBookingCalendarFields & {
  status: string;
};

export async function syncConfirmedFacilityCalendar(input: {
  supabase: ReturnType<typeof createServiceRoleClient>;
  booking: FacilityEditRow;
}): Promise<boolean> {
  const facilityCalendarId =
    process.env.GOOGLE_FACILITY_CALENDAR_ID?.trim() || "primary";

  try {
    const sync = await syncGoogleCalendarDestinations({
      title: `${input.booking.party_label ?? "Facility party"} - ${input.booking.customer_name}`,
      description: formatFacilityCalendarDescription(input.booking),
      start: input.booking.start_time,
      end: input.booking.end_time,
      idempotencyKeyBase: `facility-${input.booking.id}-calendar-v1`,
      primaryEventId: input.booking.google_calendar_event_id,
      secondaryEventId: input.booking.google_calendar_secondary_event_id,
      primaryCalendarId: facilityCalendarId,
    });

    const projection = evaluateGoogleCalendarProjection(sync);
    const { error: calendarIdError } = await input.supabase
      .from("facility_bookings")
      .update({
        google_calendar_event_id:
          sync.primaryEventId ?? input.booking.google_calendar_event_id,
        google_calendar_secondary_event_id:
          sync.secondaryEventId ??
          input.booking.google_calendar_secondary_event_id,
      })
      .eq("id", input.booking.id);

    if (calendarIdError) {
      console.error(
        "[api/admin/facility/edit] calendar id save error",
        calendarIdError.code,
      );
      return false;
    }

    return !projection.hardFailed;
  } catch (error) {
    console.error(
      "[api/admin/facility/edit] calendar sync failed",
      summarizeGoogleCalendarError(error),
    );
    return false;
  }
}
