/** Keep self-hosted staging mail on an explicit sink and a separate provider key. */
type EmailEnvironment = Record<string, string | undefined>;

const protectedOwnerRecipients = new Set([
  "jacobdean1166@gmail.com",
  "karen.mcclain.jumpingjaxllc@gmail.com",
]);

export function isStagingEmailRuntime(env: EmailEnvironment = process.env): boolean {
  if (Object.prototype.hasOwnProperty.call(env, "JUMPINGJAX_STAGING_SITE_URL")) return true;
  return /^https:\/\/(?:[1-9][0-9]{0,9}\.)?jjx-staging\.185\.183\.52\.5\.sslip\.io\/?$/i
    .test(env.NEXT_PUBLIC_SITE_URL?.trim() ?? "");
}

function isVerifiedProductionEmailRuntime(env: EmailEnvironment): boolean {
  return !isStagingEmailRuntime(env) && env.VERCEL_ENV === "production" &&
    /^https:\/\/jumpingjaxllc\.com\/?$/i.test(env.NEXT_PUBLIC_SITE_URL?.trim() ?? "");
}

export function isRestrictedEmailRuntime(env: EmailEnvironment = process.env): boolean {
  return !isVerifiedProductionEmailRuntime(env);
}

export function outboundEmailKey(to: string, env: EmailEnvironment = process.env): string | null {
  const productionKey = env.RESEND_API_KEY?.trim() || null;
  if (isVerifiedProductionEmailRuntime(env)) return productionKey;
  if (!isStagingEmailRuntime(env)) return null;

  const recipient = to.trim().toLowerCase();
  const allowed = (env.JJX_STAGING_EMAIL_ALLOWLIST ?? "")
    .split(/[,;\s]+/).filter(Boolean).map(value => value.toLowerCase());
  const stagingKey = env.JJX_STAGING_RESEND_API_KEY?.trim() || null;
  if (!recipient || protectedOwnerRecipients.has(recipient) ||
      !allowed.includes(recipient) || !stagingKey || stagingKey === productionKey) return null;
  return stagingKey;
}
