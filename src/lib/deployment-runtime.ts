// Deployment identity and job authority are separate. No headers select an environment.
// Next replaces static NEXT_PUBLIC reads at build time. Job authorization must
// check the running server's configuration even when the image is reused.
function runtimeSiteUrl(): string | undefined {
  return Reflect.get(process.env, "NEXT_PUBLIC_SITE_URL");
}

export function stagingOrigin(): string | null {
  const marker = process.env.JUMPINGJAX_STAGING_SITE_URL;
  if (marker === undefined) {
    if (runtimeSiteUrl()?.includes("jjx-staging.185.183.52.5.sslip.io"))
      throw new Error("Missing staging origin");
    return null;
  }
  if (process.env.VERCEL_ENV !== undefined || process.env.JJX_SELF_HOSTED_ENV !== undefined)
    throw new Error("Conflicting deployment identity");
  for (const host of ["jjx-staging.185.183.52.5.sslip.io", "252.jjx-staging.185.183.52.5.sslip.io"]) {
    if (marker === "https://" + host || marker === "https://" + host + "/") return "https://" + host;
  }
  throw new Error("Unrecognized staging origin");
}

export function productionRuntime(): boolean {
  if (process.env.JUMPINGJAX_STAGING_SITE_URL !== undefined ||
      runtimeSiteUrl()?.includes("jjx-staging.185.183.52.5.sslip.io")) return false;
  if (process.env.JJX_SELF_HOSTED_ENV === undefined) return process.env.VERCEL_ENV === "production";
  return process.env.VERCEL_ENV === undefined && process.env.VERCEL === undefined &&
    process.env.NODE_ENV === "production" && process.env.JJX_SELF_HOSTED_ENV === "production" &&
    runtimeSiteUrl() === "https://jumpingjaxllc.com";
}

export function partyJobsEnabled(): boolean {
  return productionRuntime() && (process.env.JJX_SELF_HOSTED_ENV === undefined ||
    process.env.JJX_PARTY_JOBS_ENABLED === "true");
}
