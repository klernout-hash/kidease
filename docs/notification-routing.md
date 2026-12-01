# Notification routing (approved blueprint)

The rulebook lives in `src/lib/notification-routing.ts`. Every alert asks it
four things: which tier it is, who gets it, which channels it uses, and whether
it can go out right now. `scripts/notification-routing.test.mjs` checks every
event in the table.

## Tiers

| Tier | What | Channels | Can be turned off | Quiet hours (21:00 to 07:00, recipient's zone) |
| --- | --- | --- | --- | --- |
| 1 Safety | Incident or injury, late pickup, child not arrived 30 min after expected, emergency closure, ratio about to break | In-app, push, email, and SMS as a fallback only when SMS is on | No | Ignored |
| 2 Action needed | Tour request, spot offer, reply waiting, bill due or failed, document request, licence, insurance or certificate expiring (30, 7 and 1 days) | In-app, push, email | Push and email only. In-app always stays | Ignored |
| 3 Updates | Daily notes, photos, check-in and pickup, tour reminders, request status changes | In-app, push | Yes | Held until 07:00 |
| 4 Marketing | Spots near you, tips, claim reminders | Email with express consent, push only when opted in, always with unsubscribe | Yes | Held until 07:00 |

Every alert uses the recipient's own language, shows local Canadian time with
the zone, is sent once per event (dedupe key), and links to the exact screen.
A bell row is written so the badge count matches. Nobody is notified about
their own action.

## Who gets centre alerts

`listCentreRecipients` (`src/lib/server/thread-access.ts`) returns the owners
and every active manager or staff login whose grant covers the area:

| Area | Events |
| --- | --- |
| requests (view) | Parent requests, tour requests, slot bookings, tour changes, spot offers answered or lapsed |
| messages (view) | Parent messages |
| calendar (view) | Tour reminders |
| listing (edit) | Photo or review needs attention |
| documents (edit) | Licence, first aid and screening expiry; compliance reminders |
| bills (view) | Bill paid |

The same list feeds the bell, email, push and SMS.

## Admin

Admin is not told about each message. Real-time admin alerts are only
escalations, reported threads, reply SLA breaches (48 hours with no reply),
safety reports and platform-wide payment failures. Everything else waits for
the daily digest email. Per-message events are stored with
`delivery: "digest"` so they still count in the digest.

Reply SLA (`/api/automations?job=reply-sla`, hourly): at 24 hours with no
centre reply the owner gets a nudge (bell, push, email if the push does not
land). At 48 hours the thread is flagged in the admin bell and one admin email
goes out. Only parent messages from the last 7 days are checked.

## Government

Government gets an aggregate weekly digest only. No child data, nothing in
real time, and `FEATURE_GOV_OVERSIGHT` stays off.

Serious-incident, ratio-failure and new-complaint routing to the province is
not built in this change. Today the compliance jobs
(`compliance-incidents.ts`, `compliance-ratios.ts`, `compliance-complaints.ts`)
write rows only, behind their own flags (`FEATURE_INCIDENTS`,
`FEATURE_RATIO_MONITOR`, `FEATURE_GOV_COMPLAINTS`), which stay off. Any future
route must send counts only, in the weekly digest.

## GHL

GHL is KidEase's company CRM only. It gets contact identity and form tags.
Message content and child data never go there. `ghlSafeBody` drops any such
key before a request leaves, and the routing test checks every form.

## Flags

This change turns no flag on. `FEATURE_PUSH` and `FEATURE_SMS` still gate the
device push and the text exactly as before.
