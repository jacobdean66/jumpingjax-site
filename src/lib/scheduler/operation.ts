import { createServiceRoleClient } from "@/lib/supabase/admin";

type Kind = "google-reporting" | "morning-brief";
type Claim<T> = { claimed: true; token: string; slot: string } | { claimed: false; state: string; result: T | null };
export type OperationStore = {
  claim<T>(kind: Kind, resource: string): Promise<Claim<T>>;
  transition(kind: Kind, resource: string, slot: string, token: string, action: string, result?: unknown): Promise<boolean>;
};
const store: OperationStore = {
  async claim<T>(kind: Kind, resource: string) {
    const { data, error } = await createServiceRoleClient().rpc("claim_scheduler_operation", { p_kind: kind, p_resource: resource });
    if (error) throw error;
    if (!data || typeof data.claimed !== "boolean") throw new Error("Invalid scheduler claim response.");
    return data as Claim<T>;
  },
  async transition(kind, resource, slot, token, action, result = null) {
    const { data, error } = await createServiceRoleClient().rpc("transition_scheduler_operation", {
      p_kind: kind, p_resource: resource, p_slot: slot, p_token: token, p_action: action, p_result: result,
    });
    if (error) throw error;
    return data === true;
  },
};

// Call start immediately before transport. Any error after that fence, including a
// lost acknowledgement of start/completion, must not make the slot retryable.
export async function runScheduledOperation<T>(kind: Kind, resource: string,
  operation: (start: () => Promise<void>) => Promise<T>, persistence: OperationStore = store,
): Promise<{ state: string; result: T | null }> {
  const claim = await persistence.claim<T>(kind, resource);
  if (!claim.claimed) return { state: claim.state, result: claim.result };
  let starting = false;
  let started = false;
  const transition = (action: string, result?: unknown) => persistence.transition(kind, resource, claim.slot, claim.token, action, result);
  try {
    const result = await operation(async () => {
      if (starting) throw new Error("Scheduler transport already started.");
      starting = true;
      if (!await transition("start")) throw new Error("Scheduler preparation lease lost.");
      started = true;
    });
    if (!starting) {
      if (!await transition("release")) throw new Error("Scheduler preparation release failed.");
      return { state: "not_started", result };
    }
    if (!started) throw new Error("Scheduler transport fence failed.");
    if (!await transition("completed", result)) throw new Error("Scheduler completion was not recorded.");
    return { state: "completed", result };
  } catch (error) {
    try { await transition(starting ? "uncertain" : "release"); } catch { /* Fail closed; preserve durable fence/lease. */ }
    throw error;
  }
}
