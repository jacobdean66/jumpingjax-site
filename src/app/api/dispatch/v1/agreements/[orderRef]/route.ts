import { dispatchHandlers } from "@/lib/dispatch/runtime";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ orderRef: string }> }) {
  return dispatchHandlers().agreement(req, (await params).orderRef);
}
