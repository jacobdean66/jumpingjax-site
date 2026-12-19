import { verifyAdminAccess } from "@/lib/admin/session";
import { normalizeUpload, storeThemePng } from "@/lib/facility-parties/invitations/theme-artwork-store";
import { registerUpload } from "@/lib/facility-parties/invitations/theme-asset-catalog";
import { signThemeSelection } from "@/lib/facility-parties/invitations/theme-token";
import { confirmInvitationWorkflow } from "@/lib/facility-parties/invitations/workflow";
import { uncertainInvitationIdentity } from "@/lib/facility-parties/invitations/artwork-policy";

export async function POST(request: Request) {
  const auth = await verifyAdminAccess();
  if (!auth.ok) return Response.json({ error: "Sign in to upload pictures." }, { status: 401 });
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return Response.json({ error: "Upload from the invitation dashboard." }, { status: 403 });
  }
  const length = Number(request.headers.get("content-length"));
  if (!length || length > 4 * 1024 * 1024 + 8192) {
    return Response.json({ error: "Choose a picture up to 4 MB." }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const file = form?.get("picture");
  const label = String(form?.get("theme") ?? "").trim();
  if (!(file instanceof File) || file.size > 4 * 1024 * 1024 || form?.get("confirmed") !== "true" ||
      !label || label.length > 160 || uncertainInvitationIdentity(label, "")) {
    return Response.json({ error: "Enter a definite party theme and confirm your picture." }, { status: 400 });
  }
  const png = await normalizeUpload(Buffer.from(await file.arrayBuffer())).catch(() => null);
  if (!png) return Response.json({ error: "Choose a still JPG, PNG or WebP at least 240 pixels on each side and up to 24 megapixels." }, { status: 400 });
  try {
    const candidate = await registerUpload(label, await storeThemePng(png));
    const selectionToken = signThemeSelection(label, candidate);
    return Response.json(await confirmInvitationWorkflow({ selectionToken, confirmed: true }), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Couldn’t save this picture. Please try again." }, { status: 503 });
  }
}
