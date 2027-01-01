# Driver & Dispatch API (staging only)

A server API for the native iPhone Driver & Dispatch app: one working day of deliveries and pickups, with the
rules for every step, limited to what each person may see. It is off by default, serves invented data only and
sends nothing to any customer. It has not been deployed and its database tables have not been created anywhere.

## What is here

| Piece | Where |
|---|---|
| Rules: apply a change to the day, refusals, what a driver may see | `src/lib/dispatch/rules.ts` |
| Request handling | `src/lib/dispatch/http.ts`, routes under `src/app/api/dispatch/v1/` |
| Storage interface, in-memory store | `src/lib/dispatch/store.ts` |
| Database store | `src/lib/dispatch/supabase-store.ts` |
| Adapters (messages, payment links, documents, navigation, bookings) | `src/lib/dispatch/adapters.ts` |
| Switches | `src/lib/dispatch/config.ts` |
| Invented day and staff | `src/lib/dispatch/synthetic.ts` |
| Database tables (not applied) | `supabase/migrations/20270101230000_dispatch_api_staging.sql` |
| Tests | `npm run test:dispatch` |

## Routes

All answers are JSON. Refusals are `{ "error": "..." }`.

| Method | Path | Answer |
|---|---|---|
| POST | `/api/dispatch/v1/session` | `{username, password, deviceId, deviceLabel}` → `{ok, sessionToken, driver: {id, name}, role, expiresAt}`; 401 on a bad login |
| DELETE | `/api/dispatch/v1/session` | ends the session → `{ok}` |
| GET | `/api/dispatch/v1/snapshot` | the day, limited to the caller |
| POST | `/api/dispatch/v1/events` | one change, with an `Idempotency-Key` header → `{ok, duplicate}`; 400, 403, 404, 409, 422 on refusal |
| PUT or POST | `/api/dispatch/v1/media/{id}` | `{contentType, data}` (base64) → `{ok}`; the same id replaces |
| GET | `/api/dispatch/v1/agreements/{orderRef}` | `{contentType: "application/pdf", data}` (base64) |

Sign-in is a new route, not `/api/driver/mobile/session`. That older route is unchanged: it answers without a
role, its tokens do not expire, it can hand a token over in a web address, and it signs real drivers in against
the live database. The dispatch route gives tokens that expire (12 hours by default), are stored only as a hash,
are read only from the `Authorization: Bearer` header and open nothing but this API. A website admin or driver
session does not work here, and a dispatch token does not work as a website session. **The phone app must point
its sign-in at `/api/dispatch/v1/session`.**

A key that was already accepted answers 200 with `duplicate: true` and changes nothing. A refused change is not
remembered, so the phone can send it again after the cause is fixed. Two changes arriving together are both
kept: each save checks the day's version and the loser reloads and tries again (503 with `Retry-After` if the
day stays busy).

## Switches

All default to off or the safest value. Set them only on a staging deployment.

| Variable | Default | Effect |
|---|---|---|
| `DISPATCH_API_ENABLED` | off | Every route answers 404 unless this is exactly `true`. |
| `DISPATCH_API_DATA` | `synthetic` | `synthetic`: invented customers, addresses, staff and equipment, created fresh each business day (Eastern time). `bookings`: not built; every request answers 501. |
| `DISPATCH_API_DEMO_PASSWORD` | unset | Password for the invented staff `alex`, `sam` (drivers), `dana` (dispatcher), `owner`. Unset or under 12 characters: nobody can sign in. There is no built-in password. |
| `DISPATCH_SUPABASE_URL`, `DISPATCH_SUPABASE_SERVICE_ROLE_KEY` | unset | The staging database that holds the dispatch tables. Never taken from the website's main database settings; unset answers 503. |
| `DISPATCH_SESSION_HOURS` | 12 | How long a sign-in lasts, at most 24. |
| `DISPATCH_TRACKING_ENABLED` | off | Off: no employee position is accepted or stored. On: only for someone clocked in, off break, who switched tracking on themselves; the last position is removed at clock-out. |
| `DISPATCH_COMMUNICATIONS_ENABLED` | off | Reserved. Snapshots say `communicationsEnabled: false` and nothing is sent either way, because no sending adapter exists. |
| `DISPATCH_PAYMENT_LINKS_ENABLED` | off | Reserved, same as above for payment links. |
| `DISPATCH_API_STORE` | database | `memory` keeps the day in the server process for local development. Ignored in production builds. |

Customer messages, calls, emails and payment links are written down (in the day itself and in
`dispatch_integration_requests`, always `sent = false`) and never sent. This code calls no email, text, phone or
payment provider. It holds no card data, no customer phone number or email and no employee phone number. Uploaded
photos and signatures are described (type, size, checksum) but the image itself is not kept.

## The database change has not been applied

`supabase/migrations/20270101230000_dispatch_api_staging.sql` creates five tables (`dispatch_days`,
`dispatch_events`, `dispatch_media`, `dispatch_sessions`, `dispatch_integration_requests`) and one function
(`dispatch_commit_event`). Row level security is on for every table with no policies, and access is revoked from
everyone but the service role.

It has been run only inside the test suite's throwaway in-process database. **It has not been applied to any
real database.**

The Supabase link in this repository (`supabase/.temp`) points at PRODUCTION. Do not run `supabase db push`,
`supabase db reset` or `supabase migration up` from a checkout: they would apply this file, and every other
pending one, to the live database. Because the file sits in `supabase/migrations`, anyone who later pushes
migrations to production on purpose will create these (empty, locked-down) tables there too; move the file out
first if that is not wanted.

## Turning it on for staging

1. Create or choose a STAGING Supabase project. Never the production one.
2. In that project's SQL editor, run the migration file above by hand.
3. In Deployment Studio, on a staging or preview deployment of this branch (not production), set:
   `DISPATCH_API_ENABLED=true`, `DISPATCH_API_DEMO_PASSWORD` (12 or more characters, not a common word),
   `DISPATCH_SUPABASE_URL` and `DISPATCH_SUPABASE_SERVICE_ROLE_KEY` for the staging project. Add
   `DISPATCH_TRACKING_ENABLED=true` only if location should be tested.
4. Build and release that staging deployment through Deployment Studio, and check there and at the staging
   address that `/api/dispatch/v1/snapshot` answers 401 without a sign-in (404 means the switch is still off).
5. Point a test build of the phone app at the staging address and sign in as `dana` with the demo password.

Production needs no change: with the variables unset every dispatch route answers 404.

## What remains

- **Bookings adapter.** Building the day from real bookings (`booking_rental_items`, planner trailers as crews,
  per-unit equipment records) and individual staff sign-in for it. Only the interfaces exist
  (`DayDataSource`, `DispatchAccounts` in `adapters.ts`).
- **Real providers.** Sending customer messages through the business phone and email systems and creating
  payment links. Only interfaces with a disabled implementation exist.
- **Stored documents and media.** Real signed agreements, and keeping uploaded photos and signatures in private
  storage.
- **Phone app.** Change its sign-in path to `/api/dispatch/v1/session`.
- **Housekeeping for launch.** Clearing expired sessions and old events (keys should be kept at least 7 days),
  and a shared rate limiter if more than one server instance runs.

## Warning from the sign-in hardening on this branch

This branch also carries the change that turned off the shared driver password. Once that reaches the live
site, a driver who has no individual login cannot sign in to the existing driver pages or the older phone
tracker. Before releasing it, give every assigned driver their own login under Admin → Change Password → Driver
Passwords (that page lists assigned drivers who still have none). `DRIVER_SHARED_PASSWORD` (12 or more
characters) is only a short-term bridge.
