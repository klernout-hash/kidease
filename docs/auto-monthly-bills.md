# Automatic monthly bills (KB-6)

Once a month, each active booking at a centre on the allow-list gets one bill. It is a one-off
Stripe Connect invoice, the same one a centre sends by hand. There is no Stripe Subscription.
`SUBSCRIPTIONS_ENABLED` is never read.

## Flags and settings

| Name | Default | What it does |
| --- | --- | --- |
| `FEATURE_AUTO_MONTHLY_BILLS` | off | Off: `/api/auto-bills` answers 204 and touches nothing. On: dry run. |
| `FEATURE_AUTO_MONTHLY_BILLS_LIVE` | off | With the flag above on, creates and sends real bills. |
| `AUTO_BILLS_ONLY_DAYCARE_IDS` | empty | Comma-separated centre ids, or `*` for every centre. Live with this empty bills nobody. A dry run with it empty previews every centre. |

`CRON_SECRET` is the existing cron secret. The cron runs daily at 12:00 UTC (`vercel.json`).

## What the job does

1. Picks bookings with `status = 'active'` and `monthly_amount > 0` at a centre whose Stripe account has
   `charges_enabled = 1` and an `acct_` id, and whose id is on the allow-list. Demo rows are skipped.
2. Skips a booking with an open withdrawal notice (`withdrawals.id = 'wd_' + booking id`). A cancelled or
   paused booking is not `active`, so it is never picked.
3. Works out the month in the centre's own time zone (from its province). Every centre bills on the 1st,
   centre time. The due date is the 1st plus 7 days.
4. Skips a booking that already has a bill for that month, under any status, or any open bill created
   this month. `invoices` has `unique (booking_id, period)` (migration 0013), so two runs can never
   double-bill. A voided bill still blocks the month: the centre sends a replacement by hand.
5. Creates the bill with `createBillCore` (created by `system:auto-bills`) and sends it with
   `sendBillCore`, which is what the Send button runs: thread message, `attachConnectBill`, parent notice.
6. At most 200 bills per run. The rest go on the next daily run.
7. Logs one `automation_runs` row (`auto-monthly-bills`) with counts and booking ids only.
8. Tells the centre ("12 bills sent for December") when something went out or failed.

The amount is always `bookings.monthly_amount`. Prorations and extras stay manual.

## Pay mode

The parent's saved choice decides, as for any bill:

- Manual (default): a pay link. The parent pays by card or bank debit. Stripe invoice due in 30 days.
- Automatic with a saved default payment method: Stripe charges it when the invoice is finalized.
- Automatic with no saved method: a normal pay link instead (the job asks for this; hand-sent bills are unchanged).

The parent pays exactly the bill. KidEase's 3% fee is the Connect application fee, paid by the centre.

## Rollout

1. Merge with both flags off. Nothing changes.
2. Set `FEATURE_AUTO_MONTHLY_BILLS=1` only. Read the `automation_runs` log for a day.
3. Set `AUTO_BILLS_ONLY_DAYCARE_IDS` to one QA centre and `FEATURE_AUTO_MONTHLY_BILLS_LIVE=1`.
4. Widen the allow-list, then `*`.

Turn it off at any time with `FEATURE_AUTO_MONTHLY_BILLS=0`. Bills already sent stay sent.

No database change is needed: the job uses existing tables and columns only.
