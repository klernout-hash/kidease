# Restore drill (timed)

Goal: prove we can bring the database back from the **encrypted weekly dump** and record how long it took (recovery time). This is a rehearsal. It never touches the live Neon `main` branch, Vercel env, or the R2 bucket contents.

Who: KidEase Bot or Kyle, with Kyle's OK for the run. Background: [docs/backups.md](../backups.md) and [docs/backup-encryption.md](../backup-encryption.md).

Rules:

- **No deletions** in R2 (`kidease-db-backups`) or Neon. Do not remove old unencrypted dumps as part of this drill: that is a separate task that needs Kyle's yes.
- Never print the database URL, the R2 keys, or the age identity. Never paste them into a chat or an issue.
- The decrypted dump is personal data (children's records, PIPEDA / Law 25). Keep it only on the runner or a restricted machine.

## Fast path: the GitHub workflow (about 10 minutes)

1. Write down the start time (America/Winnipeg) in the drill log below.
2. GitHub → Actions → **db-restore-test** → Run workflow on `main`.
3. The job downloads the newest `weekly/YYYY-MM-DD.dump.age`, decrypts it with `BACKUP_ENCRYPTION_IDENTITY`, restores into a throwaway PostGIS 18 container, checks `daycares` and `profiles` have rows, and discards the container.
4. When it is green, write down the end time and the dump key the log names. Recovery time = end − start.
5. If it fails: copy the failing step name (not the log values) into the log and stop. Tell Kyle.

## Full path: restore into a new Neon branch (about 30 to 60 minutes)

Use this once a quarter, or before a big migration, to time a realistic recovery.

1. **Start the clock.** Note the time.
2. **Pick the dump.** Cloudflare → R2 → `kidease-db-backups` → `weekly/`. Choose the newest `*.dump.age` (for example `weekly/2026-11-29.dump.age`). Note the key.
3. **Download** to a restricted folder (the R2 key scoped to `kidease-db-backups`, from 1Password):
   ```sh
   aws s3 cp s3://kidease-db-backups/weekly/<date>.dump.age ./db.dump.age \
     --endpoint-url https://<account-id>.r2.cloudflarestorage.com --region auto
   ```
4. **Decrypt** with the age identity from the backup vault (file path only, never pasted inline):
   ```sh
   age --decrypt --identity /secure/path/to/identity --output db.dump db.dump.age
   pg_restore --list db.dump | head
   ```
   Note the time (download + decrypt done).
5. **Make an empty target.** Neon console → project `kidease-db` → Branches → **New branch** named `restore-drill-YYYYMMDD`, empty (or a separate scratch project). Copy its **unpooled** connection string into an environment variable in this shell only.
6. **Restore:**
   ```sh
   pg_restore --no-owner --no-privileges --dbname "$DRILL_URL" db.dump
   ```
   A few errors about Neon-only roles or extensions are expected. Note the time.
7. **Check** (read-only queries on the drill branch):
   - `select count(*) from daycares;` is close to the live catalogue count (about 37,356 public listings in late Nov 2026).
   - `select count(*) from profiles;` is above zero.
   - `select max(created_at) from profiles;` is close to the dump date.
   - `select name from _migrations order by name desc limit 1;` matches the newest file in `migrations/` at that date.
8. **Stop the clock.** Recovery time = step 8 − step 1.
9. **Tidy up without touching backups:** leave the drill branch for Kyle to remove, or ask him to remove it in the Neon console. Remove the local `db.dump` and `db.dump.age` files from this machine (scratch copies only; nothing in R2 is deleted).

Going live from a restore (pointing Vercel `DATABASE_URL` at a restored branch) is **not** part of a drill. It is an owner-approved production change.

## Drill log

| Date | Who | Path | Dump key | Start | End | Recovery time | Result / notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | |
