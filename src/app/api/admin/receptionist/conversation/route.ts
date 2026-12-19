import { createHmac } from "node:crypto";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { privateJson, validateOwnerPost } from "@/lib/security/request-guard";
import {
  getPermanentAgentConnection,
  permanentAgentOwnerScope,
} from "@/lib/agent-manager/permanent-agent-connection";
export async function POST(request: Request) {
  const auth = await verifyAdminOwnerAccess();
  if (!auth.ok || auth.identity.readOnly)
    return privateJson({ error: "Owner required." }, 403);
  const blocked = validateOwnerPost(request);
  if (blocked) return blocked;
  const id = (await request.json().catch(() => null))?.id;
  if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id))
    return privateJson({}, 400);
  const upstream = getPermanentAgentConnection(),
    key = process.env.RECEPTIONIST_DESK_HMAC_KEY;
  if (!upstream || !key || !/^[a-f0-9]{64}$/.test(key))
    return privateJson({}, 503);
  const time = Date.now();
  const signature = createHmac("sha256", Buffer.from(key, "hex"))
    .update("owner-transcript:" + time + ":" + id)
    .digest("hex");
  try {
    const result = await fetch(
      new URL("/api/internal/jumping-jax/conversation", upstream.origin),
      {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + upstream.token,
          "X-Jumping-Jax-Owner": permanentAgentOwnerScope(
            "jax:owner:" + auth.identity.id,
          ),
        },
        body: JSON.stringify({ id, time, signature }),
      },
    );
    if (result.status === 404) return privateJson({ events: [] });
    if (result.ok) return privateJson(await result.json());
  } catch {}
  return privateJson({}, 503);
}
