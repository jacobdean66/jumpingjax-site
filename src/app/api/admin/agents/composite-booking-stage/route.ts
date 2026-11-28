import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { loadLiveCompositeAvailabilityBlocks } from "@/lib/agent-manager/composite-availability-service";
import { buildStagedCompositeBookingIntent } from "@/lib/agent-manager/composite-booking-intent";
import { persistCompositeBookingIntent } from "@/lib/agent-manager/composite-booking-intent-service";
import { parseCompositeBookingRequest } from "@/lib/agent-manager/composite-booking-request";
import { validateOwnerPost } from "@/lib/security/request-guard";
import { handleCompositeBookingStage } from "@/lib/agent-manager/composite-booking-stage-handler";

export async function POST(request: Request) {
  return handleCompositeBookingStage(request, {
    verify: verifyAdminOwnerAccess,
    guard: validateOwnerPost,
    parse: parseCompositeBookingRequest,
    loadBlocks: loadLiveCompositeAvailabilityBlocks,
    build: buildStagedCompositeBookingIntent,
    persist: persistCompositeBookingIntent,
  });
}

