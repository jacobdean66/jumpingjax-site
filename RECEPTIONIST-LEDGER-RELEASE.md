# Isolated receptionist facility ledger candidate

Branch `codex/facility-payment-reader-20261203`, commit `4f9ff7f` stages a read-only website route at `/api/internal/receptionist/facility-ledger`.

The route is unavailable unless a distinct 32-byte hex `RECEPTIONIST_LEDGER_HMAC_KEY` is configured. It accepts a short-lived signed POST scoped to Jumping Jax, a facility booking ID, and a nonce. It reads the existing booking payment store and returns only payment IDs, status, purpose, integer cents, booking ID, and observation time. No payer details, receipt email, card reference, notes, or admin credential are returned.

The isolated Contabo client at `../facility-ledger-client.mjs` signs a fixed-host request, enforces a three-second timeout and bounded response, and feeds the existing staged $50 verifier. Cross-project synthetic integration passed 2/2; website route/projection tests passed 3/3; focused ESLint, targeted typecheck, and whole-site `tsc --noEmit --incremental false` passed on current GitHub main plus this patch. No website deployment, key provisioning, payment read, booking commit, customer contact, or carrier test occurred.

Before activation: complete whole-site type checking without an active call, independently review authentication and data projection, provision the same distinct key on Vercel and Contabo without logging it, deploy the website route, verify one authorized read-only synthetic booking receipt, wire the client to the existing verifier, and keep `allowCommit:false` until booking and deposit acceptance tests pass. Do not equate a posted $50 ledger row with a confirmed booking unless trusted website booking evidence is also present and both receipts match the same call-bound booking ID.
