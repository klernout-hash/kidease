# Cutover runbook: `kidease_app`

This role is prepared only. Do not point the live site at it, and do not turn row security on for the table owner, until the gaps below are closed and Kyle says so.

`003_app_role.sql` is applied by hand. `scripts/migrate.mjs` does not read `migrations-rls/`, and a production build does not treat this file as a pending migration. Merging the pull request does not connect to a database.

## Migration 0240 (normal ledger)

`migrations/0240_app_role_prep.sql` ships the same role and grants through `scripts/migrate.mjs`, so they are recorded in `_migrations` and re-applied grants stay in step with the code. It is idempotent: it is safe when `003_app_role.sql` was already applied by hand, and safe to run again. It still adds no login, no password, no row-security bypass, no `FORCE ROW LEVEL SECURITY`, and no change to `DATABASE_URL`.

Two additions over `003`:

- `kidease_app` gets `kidease_child_family_shadow` **with inherit**, so the 13 read policies from `#1152` apply to it. A transaction that sets `app.user_id` sees only that family's rows on those tables. No context sees none. Writes are still refused (gap 3 below). `scripts/app-role-migration.test.mjs` proves this on PGlite.
- `update (body)` on `messages`, for the lazy at-rest sealing of message bodies (`MESSAGE_BODY_KEY`).

A login that cannot create or grant roles gets a notice instead of a failed deploy. Undo with `migrations/down/0240_app_role_prep.sql` (drops `kidease_app` only).

## What the file does

- Creates `kidease_app` if it is missing: no login, no inheritance, no superuser, no createdb, no createrole, no replication, and no row-security bypass.
- Lets the table owner `SET ROLE kidease_app` for a check. That is membership, not a change to the owner's login or bypass attribute.
- Grants usage on `public`, connect on the current database, and the table privileges the app and its jobs actually use. Better Auth tables (`user`, `session`, `account`, `verification`, `rateLimit`, `twoFactor`) get select, insert, update, and delete because the auth library writes them.
- Grants use of sequences that already exist, so identity inserts keep working.
- Grants execute on `kidease_rls.user_id()` when that function is already there.

A missing table is skipped, so the file can be checked on a small fixture. Run it again after new tables ship, before any cutover, so those tables are granted too. This file does not set default privileges for future tables.

## What it does not do

- It does not change the current database login.
- It does not turn row security on for table owners.
- It does not change who owns a table.
- It does not take any grant away from the current login.
- It does not change `DATABASE_URL` or any other environment variable.

The live app, crons, webhooks, and the backup job keep using the table owner. That login bypasses row security, so today's policies still do not filter its queries.

## Later cutover (Kyle's OK required)

Do this on a Neon branch copied from production first. Do not do it on the production branch until that copy passes.

1. Create a Neon backup branch.
2. As the table owner, apply `001_child_family_role.sql`, then `002_child_family_policies.sql`, if they are not already applied. Then apply `003_app_role.sql`.
3. Give the role a password only when you are ready to try a connection. That step is not in `003`:

   `ALTER ROLE kidease_app WITH LOGIN PASSWORD '…'`

   Store the password in 1Password. Do not print it in a pull request or a log.

4. The environment variable that would later carry the new connection string is a **new** variable, `DATABASE_URL_APP`. Do not replace production `DATABASE_URL` in this step. `src/lib/db.ts` reads `DATABASE_URL` only. Switching means a later change that points `DATABASE_URL` at `DATABASE_URL_APP` after the checks below pass. That code change is not in this pull request.
5. On the Neon branch, run the app as `kidease_app` and also as the current owner.

### Verify

- As the current owner: a parent still sees their own child, medicine, attendance, and family documents. A provider still records attendance and medicine. Staff can still write a pickup check. An admin still reads more than one family. A cron that writes those tables still commits. No request returns 500 for a case that works today.
- As `kidease_app`: the same parent, provider, staff, and admin actions on the 13 child and family tables do **not** succeed yet. See the gaps. Ordinary tables that are not under row security, such as public listings and sign-in (`user`, `session`), still read and write.
- `select rolbypassrls from pg_roles where rolname = 'kidease_app'` is false.
- `select relforcerowsecurity from pg_class` is false for the 13 tables.

### Roll back

As the table owner, run `rollback_003.sql`. It drops `kidease_app` only. Policies, the shadow role, owners, and rows stay. If you had set `DATABASE_URL` to this role, point it back at the owner login. Running the rollback twice is safe.

If you had run `ALTER ROLE kidease_app WITH LOGIN`, the rollback still drops the role. Connections that were using it stop. The owner login is unaffected.

## Site risk if row security were forced, or if `DATABASE_URL` moved to this role, today

That switch would break signed-in child and family pages. Do not do it with the policies as they are.

Forcing row security on the owner would still not filter the owner, because that login bypasses row security. The policies start to matter only when the connection is `kidease_app` (no bypass, not the owner). That switch would break signed-in care even without forcing, because row security is already enabled on these 13 tables and no policy names `kidease_app`.

Reads would come back empty. Writes would fail with a row-security error and the request would 500 when the route does not catch it.

Public search uses `daycares` and is not one of these 13 tables, so the directory can keep loading. Sign-in uses `user` and `session`, which are not under row security, so a password login can still succeed. The desks that load children, bookings, medicine, attendance, or family files would not.

### Gaps that make a switch unsafe

1. The server never sets `app.user_id`. The only setters are `scripts/child-family-rls-shadow.sql` and the row-security tests.
2. The 13 policies allow `select` only for `kidease_child_family_shadow`, and only when `kidease_rls.user_id()` matches the parent. They do not mention `kidease_app`. With no matching policy, that role sees no rows and cannot write.
3. There is no insert, update, or delete policy on any of the 13 tables. Parent edits (children, family documents, medicine), provider attendance and medicine logs, staff pickup checks, and admin corrections would fail.
4. `bookings` is shared by parents, providers, and billing. The policy only lets the shadow role read a row whose `user_id` is the session parent. A provider desk or an admin reading another family would see nothing.
5. `care_medications`, `care_medication_logs`, and `attendance` also require a booking owned by that same parent. A staff member recording a dose is a different user, so the parent policy would hide the row even if it were copied onto `kidease_app`.
6. Medicine and attendance rows that have no owned booking stay hidden. `#1152` already called that out.
7. `immunization_views` has row security and a parent read policy, and no application query references it. `003` does not grant it. A hidden reader would get permission denied.
8. `child_pickup_checks` and `child_profile_access` are granted insert only, matching the queries in the app. A later read of those tables would be permission denied.
9. These tables are not granted, because no application or job SQL references them: `admin_trusted_devices`, `centre_crm_rules`, `centre_pipeline_stages`, `demand_report_runs`, `fee_caps`, `funding_formats`, `incident_deadlines`, `invoice_autopay`, `invoice_instalments`, `licence_terms`, `lifecycle_milestones`, `payroll_journal`, `payroll_punch_audits`, `provider_screening_requirements`, `retention_rules`, `saved_payment_methods`, `screening_rules`, `story_corner_books`, `thread_files`, `top_rated_history`, `top_rated_status`. A missed query against one of them would 500 after a switch.
10. Crons, webhooks, government reads, support tools, and the backup job use the same owner login as the website. They would lose these 13 tables too. The app would also need a per-request `set_config('app.user_id', …, true)` inside the same transaction as the query, after the user is authenticated. That wiring is not in this change.

Do not add `FORCE ROW LEVEL SECURITY` until those gaps are closed and a branch rehearsal shows the same rows for parent, provider, staff, admin, government, and cron paths.
