import { dispatchHandlers } from "@/lib/dispatch/runtime";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return dispatchHandlers().events(req);
}
