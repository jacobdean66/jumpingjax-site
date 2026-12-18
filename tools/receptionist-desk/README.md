# Jumping Jax Receptionist

The admin route is /admin/receptionist. Apply the receptionist_desk migration before releasing the website. Only server routes use the service role. Existing Call Intake remains owner-only. No contact data belongs in logs, the learning library, or the settings fields.

## Phone integration

Use a distinct random 32-byte hex RECEPTIONIST_DESK_HMAC_KEY on the website and the private media worker. Use the canonical HTTPS origin without a redirect. Keep production off until both sides are configured. The optional connector requires trusted, admitted call scopes. Start after admission and forward accepted signed booking fields through receipt. Pass only a category to turn. After callback storage succeeds, invoke callback. End on hangup. Poll every ten seconds. An unavailable desk must not delay speech. The connector uses best-effort delivery. Reconcile missed events against carrier records before relying on counts.

The only recognition response is a possible prior contact and a verification requirement. Never use that flag to read out a name, address, balance or payment method. The signed transfer command acknowledges a request, never a successful connection. A settings revision stays pending until an explicitly installed consumer applies it. Do not send policy notes to a model as instructions. No automatic outreach or card charges.

## Customer profile handoff

The optional service-role-only RPC receptionist_customer_cards(p text,e text) is consumed by src/lib/receptionist/desk/cards.ts. Return up to 50 rows with exactly id (string), href (admin path), name, address, brand and last4 (four characters). The last three fields may be null. A missing RPC leaves booking and call history available. Accept normalized ten-digit US numbers or lower-case emails. Return alternative candidates individually with a stable ID, same-site admin href, display name, optional address and masked payment label. Never return payment tokens or credentials. Verify the selected identity before disclosing details. A booking address is an event location. Do not promote it to a default address. Ledger totals reflect posted booking entries only.

## Checks

Run node --import tsx --test src/lib/receptionist/desk/desk.test.mts src/lib/admin/front-desk-navigation.test.mts. Use synthetic phone events and check duplicate delivery, conflicting identifiers, closed calls, owner controls, offline behavior and posted versus pending payments. Verify authorized retention and deletion of desk rows before enabling production. Deleting a session cascades to its review actions. The existing private callback queue is separate.
