// Builds the handlers a deployment uses, from the environment.

import {
  bookingsAccounts, bookingsDayData, DisabledCustomerCommunications, DisabledPaymentLinks, storedDocuments, syntheticDocuments,
} from "./adapters";
import { readDispatchConfig } from "./config";
import { createDispatchHandlers, syntheticAccounts, type DispatchRuntime } from "./http";
import { MemoryDispatchStore, type DispatchStore } from "./store";
import { SupabaseDispatchStore } from "./supabase-store";
import { syntheticWorld } from "./synthetic";

const stores: { memory?: DispatchStore; supabase?: DispatchStore } = {};

export function defaultDispatchRuntime(): DispatchRuntime {
  const config = () => readDispatchConfig();
  const synthetic = config().data === "synthetic";
  const kind = config().store;
  const store = (stores[kind] ??= kind === "memory" ? new MemoryDispatchStore() : new SupabaseDispatchStore());
  const record = (request: Parameters<DispatchStore["recordIntegrationRequest"]>[0]) => store.recordIntegrationRequest(request);
  return {
    config,
    store,
    now: () => Date.now(),
    dayData: synthetic ? { seed: async ({ date, now, settings }) => syntheticWorld(now, date, settings) } : bookingsDayData,
    accounts: synthetic ? syntheticAccounts(config) : bookingsAccounts,
    // Disabled implementations are the only ones that exist.
    communications: new DisabledCustomerCommunications(record),
    paymentLinks: new DisabledPaymentLinks(record),
    documents: synthetic ? syntheticDocuments : storedDocuments,
  };
}

export function dispatchHandlers() {
  return createDispatchHandlers(defaultDispatchRuntime());
}
