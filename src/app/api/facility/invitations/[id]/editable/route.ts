import { GET as approvedInvitation } from "../approved/route";
import {
  buildEditableInvitationPptx,
  editableInvitationFileName,
} from "@/lib/facility-parties/invitations/editable-pptx";
import { loadFacilityInvitationView } from "@/lib/facility-parties/invitations/load-invitation";
import { InvitationArtworkRequiredError } from "@/lib/facility-parties/invitations/artwork-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Props = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: Props) {
  const { id } = await params;
  try {
    const view = await loadFacilityInvitationView(id);
    if (!view) return Response.json({ error: "Invitation not found." }, { status: 404, headers: { "cache-control": "private, no-store" } });
    if(view.releaseErrors?.length)return Response.json({error:"Review the invitation details before downloading."},{status:409});
    if (view.snapshot.approvedPrint) {
      const url = new URL(_request.url);
      url.searchParams.set("format", "pdf");
      return approvedInvitation(new Request(url), { params: Promise.resolve({ id }) });
    }

    const content = await buildEditableInvitationPptx({
      snapshot: view.snapshot,
      childName: view.childName,
      childAge: view.childAge,
      customerPhone: view.customerPhone,
      dateLabel: view.dateLabel,
      timeLabel: view.timeLabel,
      qrUrl: view.qrUrl,
      waiverUrl: view.waiverUrl,
      invitationQuantity: view.invitationQuantity,
    });
    const fileName = editableInvitationFileName(view.childName);

    return new Response(Buffer.from(content), {
      status: 200,
      headers: {
        "content-type":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof InvitationArtworkRequiredError) return Response.json({ error: error.message, code: error.code }, { status: 409, headers: { "cache-control": "private, no-store" } });
    return Response.json({ error: "We couldn’t prepare your invitation. Please try downloading again." }, {
      status: 503,
      headers: { "cache-control": "private, no-store" },
    });
  }
}
