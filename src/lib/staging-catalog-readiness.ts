/** Read-only staging catalog readiness; never reports ready from container health alone. */
export type StagingCatalogConfig = {
  siteOrigin: string | undefined;
  requestHost: string | null;
  vercelEnvironment: string | undefined;
  supabaseOrigin: string | undefined;
  hasServiceKey: boolean;
};

type ProbeResult =
  | { httpStatus: 404; status: 'not_found' }
  | { httpStatus: 503; status: 'unavailable'; reason: 'config_missing' | 'catalog_read_failed' | 'empty_catalog' }
  | { httpStatus: 200; status: 'ready'; approvedRentalCount: number };

function trustedStagingOrigin(value: string | undefined): boolean {
  const match = /^https:\/\/(?:(?:([1-9][0-9]{0,9})\.)?jjx-staging\.185\.183\.52\.5\.sslip\.io)\/?$/.exec(value ?? '');
  return Boolean(match && (!match[1] || Number(match[1]) <= 2147483647));
}

function isolatedSupabaseOrigin(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co') &&
      url.hostname !== 'agoqprldqphqrlotopau.supabase.co' &&
      url.href === `https://${url.hostname}/`;
  } catch {
    return false;
  }
}

export async function probeStagingCatalog(
  config: StagingCatalogConfig,
  loadApprovedRentals: () => Promise<readonly unknown[]>,
): Promise<ProbeResult> {
  if (config.vercelEnvironment === 'production' || !trustedStagingOrigin(config.siteOrigin) ||
      config.requestHost !== new URL(config.siteOrigin!).host) {
    return {httpStatus: 404, status: 'not_found'};
  }
  if (!config.hasServiceKey || !isolatedSupabaseOrigin(config.supabaseOrigin)) {
    return {httpStatus: 503, status: 'unavailable', reason: 'config_missing'};
  }
  try {
    const rentals = await loadApprovedRentals();
    if (!Array.isArray(rentals) || rentals.length === 0) {
      return {httpStatus: 503, status: 'unavailable', reason: 'empty_catalog'};
    }
    return {httpStatus: 200, status: 'ready', approvedRentalCount: rentals.length};
  } catch {
    return {httpStatus: 503, status: 'unavailable', reason: 'catalog_read_failed'};
  }
}
