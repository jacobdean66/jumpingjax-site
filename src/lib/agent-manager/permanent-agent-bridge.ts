import { productionRuntime } from "@/lib/deployment-runtime";
import "server-only";
import { getPermanentAgentConnection, permanentAgentOwnerScope } from "./permanent-agent-connection";
import { verifyAdminOwnerAccess } from "@/lib/admin/session";
import { readChatRequest } from "@/lib/agent-manager/chat-pictures-server";
import { privateJson, safeOwnerAuthError, validateOwnerPost } from "@/lib/security/request-guard";
import { isInventoryRemovalQuestion, readInventoryEvidence } from "./inventory-evidence";
import { isNextWeekendSlideQuestion, readNextWeekendSlideEvidence } from "./slide-availability-evidence";

const routes = {
  ask: "/api/internal/jumping-jax/ask",
  projects: "/api/internal/jumping-jax/projects",
  "published-knowledge": "/api/internal/jumping-jax/published",
} as const;

export function permanentAgentConfigured() {
  return getPermanentAgentConnection() !== null;
}

export async function permanentAgentRoute(area: keyof typeof routes, request?: Request) {
  const access = await verifyAdminOwnerAccess();
  if (!access.ok) return safeOwnerAuthError(access.reason);

  let body: string | undefined;
  if (request) {
    const browserRequest = productionRuntime()
      ? new Request(new URL(`/api/admin/agents/${area}`, "https://jumpingjaxllc.com"), {
          method: request.method, headers: request.headers,
        })
      : request;
    const rejected = validateOwnerPost(browserRequest);
    if (rejected) return rejected;
    try {
      const payload = await readChatRequest(request, 14000) as Record<string, unknown>;
      if (area === "ask" && payload.action === "ask" && typeof payload.question === "string" &&
          isInventoryRemovalQuestion(payload.question)) {
        payload.inventoryEvidence = await readInventoryEvidence(payload.question);
      }
      if (area === "ask" && payload.action === "ask" && typeof payload.question === "string" &&
          isNextWeekendSlideQuestion(payload.question)) {
        payload.slideAvailabilityEvidence = await readNextWeekendSlideEvidence();
      }
      body = JSON.stringify(payload);
    } catch {
      return privateJson({ error: "Invalid Permanent Agent request." }, 400);
    }
  }

  const upstream = getPermanentAgentConnection();
  const unavailable = () => privateJson({ error: "Permanent Agent’s private connection is unavailable." }, 503);
  if (!upstream) return unavailable();
  try {
    const response = await fetch(new URL(routes[area], upstream.origin), {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${upstream.token}`,
        "X-Jumping-Jax-Owner": permanentAgentOwnerScope(access.identity.id),
        "Content-Type": "application/json",
      },
      body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok && ![400, 404, 409, 429].includes(response.status)) return unavailable();
    return privateJson(await response.json(), response.status);
  } catch {
    return unavailable();
  }
}
