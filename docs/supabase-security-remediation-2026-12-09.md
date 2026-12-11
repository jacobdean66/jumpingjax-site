# Supabase security remediation — December 9, 2026

Affected project: `jjx-staging` (`iyxzrbhqwyfqkhelhoow`). This work did not inspect or change another Supabase project.

## Findings and cause

The December 8 Supabase email reported `rls_disabled_in_public` from its December 6 scan. Live inspection confirmed three affected tables: `public.social_publication_metric_observations`, `public.social_publication_metric_evidence`, and `public.route_assignment_history`. All three had RLS disabled, no policies, and broad `anon` and `authenticated` grants. Their creation migrations omitted RLS protection.

The live Security Advisor also reported 77 warnings:

- 49 functions had no fixed `search_path`.
- 14 `SECURITY DEFINER` functions were executable by `anon`, and the same 14 were executable by `authenticated` (28 warnings). Five are trigger functions; nine are server-side social protection/publishing RPCs. Existing social migrations revoked access from the named browser roles but left PostgreSQL's inherited `PUBLIC` execution privilege intact.

Current repository source confirmed that metric persistence, durable idempotency/rate limiting, and Meta publication claim RPCs use `createServiceRoleClient()`. Route history has a creation migration but no current application references; live inspection found no function bodies referencing the table. The live function bodies and existing configurations were inspected before altering function settings.

## Applied changes

`20261209160000_protect_server_only_history_and_metrics.sql` enables RLS on the three tables and revokes all table privileges from `PUBLIC`, `anon`, and `authenticated`. Revoking privileges also blocks operations such as TRUNCATE that RLS does not govern. No browser policies are created: default deny is intentional for these server-only records. Existing service-role access remains intact.

`20261209161000_harden_advisor_flagged_functions.sql` fixes the search path of the 49 reviewed functions to `pg_catalog, pg_temp`, preserving bodies and existing fixed configurations. Their application object references are schema-qualified. It also revokes execution from `PUBLIC`, `anon`, and `authenticated` on the 14 reviewed privileged functions, preserving existing service-role execution grants. Its guard aborts if a targeted privileged function lacks existing service-role execution access.

Both migrations were applied through the authenticated Supabase SQL editor and recorded under their exact versions in `supabase_migrations.schema_migrations`. No unrelated migrations were replayed. No customer rows were read, edited, or deleted.

## Verification

- The rerun live Security Advisor reports **0 errors and 0 warnings**.
- All three tables report RLS enabled; `anon` and `authenticated` have no table privileges; service-role SELECT and INSERT privileges remain true.
- All 14 targeted privileged functions deny execution to both browser roles and retain service-role execution access.
- The remaining **84 informational notices** are exclusively `rls_enabled_no_policy`. They describe default-deny RLS tables, not newly granted public access; no permissive policies were added to silence these notices.
- `scripts/test-security-advisor-sql.mjs` passed against disposable PGlite 0.3.14. It verifies browser SELECT/INSERT/UPDATE/DELETE/TRUNCATE denial, privileged RPC denial, server reads/inserts and rate-limit behavior, trigger behavior under a caller-controlled search path, preservation of already-fixed paths, and repeatable migrations.

Run the isolated check with `node scripts/test-security-advisor-sql.mjs` when `@electric-sql/pglite` is installed. Alternatively set `PGLITE_MODULE` to its local ESM entry URL, following the existing SQL test convention.

These checks verify access controls and representative database behavior. They are not a full application flow test or a forensic investigation of past access. The alert does not establish whether unauthorized access occurred.
