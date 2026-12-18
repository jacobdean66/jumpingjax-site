import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import {
  getPermanentAgentConnection,
  permanentAgentOwnerScope,
} from "@/lib/agent-manager/permanent-agent-connection";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import { requestSchema, decision } from "@/lib/receptionist/desk/assist";
export const maxDuration = 35;
export async function POST(request: Request) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return privateJson({ error: "Owner required." }, 403);
  const rejected = validateOwnerPost(request);
  if (rejected) return rejected;
  const parsed = requestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return privateJson(
      {
        error:
          "Use a short task without credentials, contact or payment details.",
      },
      400,
    );
  const upstream = getPermanentAgentConnection();
  if (!upstream) return privateJson({ error: "Jax is offline." }, 503);
  const { goal, context, controls, image, previous } = parsed.data;
  const body = JSON.stringify({
    mode: "assist",
    screen: image,
    question: goal,
    history: [],
    context: {
      view: context,
      previous,
      controls: controls.map((c, i) => [i + 1, c.verb, c.label, c.choices]),
    },
  });
  if (Buffer.byteLength(body) - (image?.length ?? 0) > 35000)
    return privateJson(
      { error: "Too many controls. Narrow your view and try again." },
      413,
    );
  try {
    const r = await fetch(
      new URL("/api/internal/jumping-jax/sol", upstream.origin),
      {
        method: "POST",
        body,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(27000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + upstream.token,
          "X-Jumping-Jax-Owner": permanentAgentOwnerScope(
            "jax:owner:" + auth.identity.id,
          ),
        },
      },
    );
    if (r.ok) return privateJson(decision(await r.json(), controls));
    if (r.status === 429)
      return privateJson(
        { error: "Jax is busy. Please try again later." },
        429,
      );
  } catch {}
  return privateJson(
    { error: "Jax could not verify a next step. No new action was taken." },
    502,
  );
}
