# Staging email safety

Booking receipts, owner booking notices, rental agreement messages, and booking operational alerts use a fail-closed runtime policy.

- An explicit `JUMPINGJAX_STAGING_SITE_URL` marker or trusted staging URL selects staging mode. Staging sends require an exact recipient in `JJX_STAGING_EMAIL_ALLOWLIST` and a distinct `JJX_STAGING_RESEND_API_KEY`. The allowlist defaults empty. The two known owner addresses are denied even if listed.
- Missing or ambiguous environment identity denies these sends. Production sends require both `VERCEL_ENV=production` and exact `NEXT_PUBLIC_SITE_URL=https://jumpingjaxllc.com`, then use `RESEND_API_KEY`.
- **Before merging this guard into main or deploying it to Vercel production**, independently verify those two non-secret production environment values and run a production-mode provider test with a mock or approved sink. The current staging work does not establish that production has `NEXT_PUBLIC_SITE_URL` set.
- Keep `RESEND_API_KEY` and `RESEND_INBOX_API_KEY` absent from self-hosted staging. Several non-booking routes still access these keys directly; the booking guard does not cover driver status/closeout, nominations and giveaway, invoice/schedule email, or birthday coupon sends. Keep cron sending disabled until those paths have equivalent recipient controls.

Do not put a real customer or owner address in the staging allowlist. Use a provider test sink and a separate staging-only provider key when an email acceptance test is authorized.
