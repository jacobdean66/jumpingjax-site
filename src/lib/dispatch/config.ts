// Switches for the staging-only Driver & Dispatch API. Everything is off, or
// at its safest value, unless an environment variable says otherwise.

import type { Settings } from "./types";

export type DispatchDataMode = "synthetic" | "bookings";

export type DispatchConfig = {
  /** DISPATCH_API_ENABLED. Every dispatch route answers 404 unless this is exactly "true". */
  enabled: boolean;
  /** DISPATCH_API_DATA. "synthetic" (default) serves invented data only. */
  data: DispatchDataMode;
  /** DISPATCH_COMMUNICATIONS_ENABLED. Asked for; takes effect only with a sending adapter, and none exists. */
  communicationsRequested: boolean;
  /** DISPATCH_PAYMENT_LINKS_ENABLED. Asked for; takes effect only with a payment adapter, and none exists. */
  paymentLinksRequested: boolean;
  /** DISPATCH_TRACKING_ENABLED. Off: no employee position is accepted or stored. */
  trackingEnabled: boolean;
  /** DISPATCH_SESSION_HOURS. How long a sign-in lasts (default 12, at most 24). */
  sessionTtlMs: number;
  /** DISPATCH_API_DEMO_PASSWORD. Password for the invented staff. Unset or under 12 characters: nobody can sign in. */
  demoPassword: string | null;
  /** DISPATCH_API_STORE. "memory" keeps the day in this process; refused in production builds. */
  store: "supabase" | "memory";
};

type Env = Record<string, string | undefined>;
const on = (value: string | undefined) => value === "true";

export function readDispatchConfig(env: Env = process.env): DispatchConfig {
  const hours = Number(env.DISPATCH_SESSION_HOURS);
  const password = env.DISPATCH_API_DEMO_PASSWORD ?? "";
  return {
    enabled: on(env.DISPATCH_API_ENABLED),
    data: env.DISPATCH_API_DATA === "bookings" ? "bookings" : "synthetic",
    communicationsRequested: on(env.DISPATCH_COMMUNICATIONS_ENABLED),
    paymentLinksRequested: on(env.DISPATCH_PAYMENT_LINKS_ENABLED),
    trackingEnabled: on(env.DISPATCH_TRACKING_ENABLED),
    sessionTtlMs: (Number.isFinite(hours) && hours > 0 ? Math.min(hours, 24) : 12) * 3600 * 1000,
    demoPassword: password.length >= 12 ? password : null,
    store: env.DISPATCH_API_STORE === "memory" && env.NODE_ENV !== "production" ? "memory" : "supabase",
  };
}

/**
 * The settings every snapshot carries. Customer messages and payment links
 * read as on only when the switch is "true" AND an adapter that can really
 * send is installed, so the day never claims something was sent when it was not.
 */
export function effectiveSettings(config: DispatchConfig, adapters: { communicationsCanSend: boolean; paymentLinksCanSend: boolean }): Settings {
  return {
    simulated: config.data === "synthetic",
    communicationsEnabled: config.communicationsRequested && adapters.communicationsCanSend,
    paymentLinksEnabled: config.paymentLinksRequested && adapters.paymentLinksCanSend,
    trackingEnabled: config.trackingEnabled,
  };
}
