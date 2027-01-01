import { dispatchHandlers } from "@/lib/dispatch/runtime";

export const dynamic = "force-dynamic";

// Sign-in for the Driver & Dispatch phone app. Separate from
// /api/driver/mobile/session: these tokens expire, open only the dispatch
// API and are read from the Authorization header alone.
export async function POST(req: Request) {
  return dispatchHandlers().signIn(req);
}

export async function DELETE(req: Request) {
  return dispatchHandlers().signOut(req);
}
