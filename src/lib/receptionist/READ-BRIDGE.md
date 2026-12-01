# Receptionist website read bridge

This branch stages a read-only catalog route and canonical calendar adapter. It does not submit forms or change the live website.

## Ownership and rollout

- Website source owner: `/opt/permanent-agent-production/source`; branch `codex/signalwire-read-bridge-20261201` is isolated in the local worktree. The deployed release and its manifest remain untouched.
- After the website release owner reviews the branch, merge or cherry-pick its commit into a fresh release worktree, run the site release gates there, and deploy through the existing website pipeline. First verify `/api/receptionist/catalog` from the production host returns schema 1 with expected public items and no fallback prices. Wire the phone catalog client only after that verification.
- The calendar adapter uses the existing public `/api/facility/unavailable` and `/api/unavailable-dates` endpoints. It can be invoked in the website service; it is not exposed as a new public route here. The party result is a short-lived request window, never a reservation. Rental holds cannot prove inventory, delivery, or final price.
- A browser/phone caller must use the exact tenant `jumping-jax`; it must treat unverified or expired results as unavailable for confirmation. No admin credentials or customer data enter these read paths.

## Rollback

Revert the single integration commit from the website release or restore the previous release manifest; disable the phone catalog client first if it was enabled. The existing public calendar endpoints and booking flows are unchanged. No database migration or data rollback is required.

## Verification

- Candidate suites: 5 catalog tests and 4 calendar tests passed.
- Worktree integration suite: 2 tests passed against the actual route and canonical site evaluator.
- Full `tsc --noEmit --pretty false` passed after fixing bridge import and declaration types. `tsx --test src/lib/receptionist/read-bridge.test.mts` passed 2/2; plain Node does not resolve the site's `@/` alias.
- The isolated worktree's symlinked `node_modules` causes a Turbopack filesystem-root error. `next build --webpack` completed with exit 0, including compilation, TypeScript, 185 static pages and traces. Re-run the normal production pipeline in the release owner's clean worktree before deployment. This branch is not production deployed or operational.

## Rental request dependency and next safe step

- `/api/unavailable-dates` reports existing booking holds for a listed item, including cart items. A date absent from that list is `no-hold-found`, not verified physical stock, delivery capacity, a final price, or a reservation.
- The existing customer checkout verifies the delivery address through `/api/rentals/address-distance`, which calls Google Geocoding and Distance Matrix with the website's `GOOGLE_MAPS_API_KEY`. Its route has a 30 requests/hour limiter. `prepareRentalBooking` computes the estimated delivery fee from submitted `distance_miles`; `/api/book` inserts a pending request and runs the delivery route planner afterward. Do not let a phone caller supply arbitrary miles or treat the post-insert planner as a pre-submit cost guard.
- Smallest safe phone path: collect the item/date/address and contact fields; use a narrowly scoped server adapter to call the existing address-distance route once, retain the canonical address and calculated miles with a short-lived receipt, recheck item holds, read back every required field plus the website's estimated total and pending-request status, then submit to `/api/book` only after explicit caller approval. If Maps is unavailable, the receipt expires, or cost cannot be verified, offer a human handoff or a non-price inquiry. Do not say stock or booking is confirmed.
- The website release owner must own the route and `GOOGLE_MAPS_API_KEY` billing/quota review before enabling phone submissions. Add a per-call address lookup limit and a daily spend ceiling to the phone adapter; no new paid service or key is needed for the isolated read bridge.
