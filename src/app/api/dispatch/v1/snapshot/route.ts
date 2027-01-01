import { dispatchHandlers } from "@/lib/dispatch/runtime";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return dispatchHandlers().snapshot(req);
}
