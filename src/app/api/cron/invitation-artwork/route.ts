import { processInvitation } from "@/lib/facility-parties/invitations/prepare";
export const maxDuration = 240;
export async function GET(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  if (process.env.VERCEL_ENV === "preview")
    return new Response(null, { status: 403 });
  return Response.json({ state: await processInvitation() });
}
