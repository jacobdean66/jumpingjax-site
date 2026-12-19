import { createHash } from "node:crypto";
import { createServiceRoleClient } from "@/lib/supabase/admin";

const BUCKET = "admin-push-subscriptions";

export type StoredPushSubscription = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string | null;
};

function pathFor(endpoint: string) {
  return `${createHash("sha256").update(endpoint).digest("hex")}.json`;
}

async function ensureBucket() {
  const client = createServiceRoleClient();
  const { error } = await client.storage.createBucket(BUCKET, { public: false });
  if (error && !error.message.toLowerCase().includes("already")) throw error;
}

export async function savePushSubscription(subscription: StoredPushSubscription) {
  await ensureBucket();
  const client = createServiceRoleClient();
  const { error } = await client.storage.from(BUCKET).upload(
    pathFor(subscription.endpoint),
    Buffer.from(JSON.stringify(subscription), "utf8"),
    { contentType: "application/json", upsert: true },
  );
  if (error) throw error;
}

export async function listPushSubscriptions(): Promise<StoredPushSubscription[]> {
  const client = createServiceRoleClient();
  const files: string[] = [];
  // Keyset pagination stays stable when another caller removes earlier files.
  let after = "";
  for (;;) {
    const { data, error } = await client.rpc("list_scheduler_push_subscription_paths", { p_after: after });
    if (error) throw error;
    if (!Array.isArray(data) || data.some(name => typeof name !== "string")) throw new Error("Invalid push subscription listing.");
    files.push(...data);
    if (data.length < 100) break;
    const next = data[data.length - 1];
    if (next <= after) throw new Error("Push subscription pagination did not advance.");
    after = next;
  }
  const subscriptions: StoredPushSubscription[] = [];
  for (const file of files) {
    const { data: blob, error } = await client.storage.from(BUCKET).download(file);
    if (error) {
      // An unsubscribe or another run may remove a captured path. Other storage
      // failures abort before any claims or provider calls, rather than omit users.
      if ("statusCode" in error && [404, 400].includes(Number(error.statusCode)) && /not.found|does not exist/i.test(error.message)) continue;
      throw error;
    }
    if (!blob) throw new Error("Push subscription could not be read.");
    const value = JSON.parse(await blob.text()) as StoredPushSubscription;
    if (!value.endpoint || !value.keys?.auth || !value.keys?.p256dh) continue;
    subscriptions.push(value);
  }
  return subscriptions;
}

export async function removePushSubscription(endpoint: string) {
  const client = createServiceRoleClient();
  const { error } = await client.storage.from(BUCKET).remove([pathFor(endpoint)]);
  if (error) throw error;
}
