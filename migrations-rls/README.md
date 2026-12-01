# Child and family row-level security shadow

Use a disposable Neon branch or local PostgreSQL with the KidEase schema through 0236 and synthetic families. Connect as the schema and table owner. Run `001_child_family_role.sql` then `002_child_family_policies.sql` with `psql -v ON_ERROR_STOP=1`. Run `scripts/child-family-rls-shadow.sql` separately for each synthetic parent using `psql --set=parent_id=...`. Discard the branch after review to roll back the experiment.

The restricted role grants read access for the parent flows under review. Centre, delegated family, staff, and write access need application-role parity checks before any rollout. Legacy attendance and medication rows without an owned booking remain hidden in this prototype and must be accounted for in the comparison. Keep the role detached from live application logins.

The server must authenticate the user before setting context. In a single transaction and on the same connection, set the restricted role, set `app.user_id` with parameterized `select set_config('app.user_id', $1, true)`, then read. End the transaction to clear context. The setting is an application assertion and the role must never be made available to a client or exposed through arbitrary SQL.

For C5 and C6, first compare parent, centre, staff, delegated, and service flows on synthetic data. Monitor result-count mismatches and query latency before proposing staged enforcement. Keep the existing access path until parity and rollback have been reviewed and approved by Kyle.

## Production rollout (approved by Kyle, 2026-11-29)

These files are applied by hand, not by `scripts/migrate.mjs`, and are not recorded in `_migrations`.

- Before applying, create a Neon backup branch from the production branch.
- Apply `001` then `002` as the table owner in one transaction each.
- The application, cron jobs, webhooks and the backup job all connect as the table owner, which has `BYPASSRLS` and is not subject to these policies (RLS is enabled, not forced). Their reads and writes are unchanged. The shadow role is `NOLOGIN` and no application path uses it yet.
- Any other role that later gets access to these tables sees no rows unless a policy allows it.
- The quarterly restore test restores with `--no-privileges`. Errors about the missing shadow role are expected there and are non-fatal.

Rollback: run `rollback_002_001.sql` as the table owner. It drops the policies, disables RLS on the 13 tables, drops the 4 indexes, the grants, the function, the schema and the role. It never touches data, and running it twice is safe.

## Application role (not in use)

`003_app_role.sql` creates `kidease_app` with no login and no row-security bypass, plus the grants the app and its jobs use. It does not change the current login, table owners, or policies, and it does not turn row security on for the table owner. The cutover steps, the checks, and the gaps that would break the site if this role were used today are in `APP_ROLE.md`. Roll that role back with `rollback_003.sql` only. That file leaves the policies and the shadow role in place.
