import { dispatchHandlers } from "@/lib/dispatch/runtime";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function PUT(req: Request, { params }: Context) {
  return dispatchHandlers().media(req, (await params).id);
}

export async function POST(req: Request, { params }: Context) {
  return dispatchHandlers().media(req, (await params).id);
}
