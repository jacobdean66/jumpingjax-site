# Self-hosted staging readiness

This branch prepares a container image for a **non-production** Jumping Jax site. It does not configure a public domain, database, scheduler, or provider accounts.

## Build and runtime

- Build with `docker build -f Dockerfile.staging` using only staging values for the three `NEXT_PUBLIC_*` build arguments. These browser-visible values are embedded in the bundle and must never point to production Supabase. Supply private credentials only at container runtime through the host's secret store.
- The image uses Next.js standalone output on this Docker build only. Vercel builds keep their current configuration. It runs as the `node` user on port 3000.
- Keep this container behind private access until the staging database, authentication, and outbound integrations are checked. Do not copy production `.env.local` or production Vercel variables.

## Release gates

1. Compare this branch with current GitHub `main` before merge; the staging branch may be behind new production commits. Keep this PR draft until isolated end-to-end acceptance and owner-approved production cutover.
2. Create a separate Supabase project. Review every repository migration against a fresh database and apply only an explicit, ordered plan. The recorded production history diverges from local files (`docs/supabase-migration-history-audit-2026-09-28.md`), so never bulk-push to production or infer safety from object presence.
3. Configure staging-only Supabase URL, browser key, service role, admin credentials/session secret, and canonical staging URL. Verify no runtime variable resolves to production Supabase or `jumpingjaxllc.com` for writes.
4. Audit outbound paths before exercising them: Resend email, Google Calendar/Ads/Maps, Stripe/payment routes, Meta/WhatsApp, Trigger.dev, OpenAI and other model providers, web push, and phone or receptionist bridges. Use test accounts, inert recipients, and disabled feature gates where available.
5. The repository's `vercel.json` declares seven scheduled routes. This image has no scheduler, but the routes remain callable with `CRON_SECRET`; do not provision a scheduler or copy the production secret for staging acceptance.
6. Smoke-test public pages, admin login, booking read/write with synthetic data, storage uploads, and one deliberate safe integration path after isolation is verified. Record results before any public exposure.

## Known portability risks

- `next.config.ts` currently allows image optimization from one hard-coded production Supabase Storage hostname. Images stored in a new staging project may fail optimization until its hostname is added explicitly.
- Vercel provides request and environment metadata automatically. Self-hosted runtime needs a trusted proxy, canonical URL, forwarded headers, TLS, and explicit runtime secrets. Routes that depend on Vercel-specific behavior need acceptance tests.
- Production is a broad Next.js app with native modules such as `sharp`; a successful container build and representative image/invitation smoke test are required before considering the image ready.
- No schema clone or production data copy is included. Real customer records should not be used for staging acceptance.
