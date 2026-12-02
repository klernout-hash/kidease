/**
 * India pilot storage. Takes the shared `Sql` surface so the PGlite test can
 * run the real statements against every migration
 * (scripts/india-tables.test.mjs).
 *
 * Isolation rules, each proven by that test:
 *  - Every statement here names only India's own tables (migration 0244):
 *    account_markets, market_controls, in_centres, in_centre_members,
 *    in_tour_requests, in_tour_replies. No Canadian table is read or written.
 *  - No other file names an in_* table, so no Canadian query can return an
 *    India row.
 *  - A parent reads only their own requests. A centre reads only requests sent
 *    to a centre it is a member of. There is no "read by id" without the
 *    caller's own user id in the WHERE clause.
 *  - The public list shows only an active, verified, unexpired centre in the
 *    served city, and never fake staging data in production.
 *
 * Callers must pass the market guard first (market-guard.server.ts). This file
 * does not decide whether India is on.
 */
import type { Sql } from "../db.ts";
import {
  ANSWERABLE_STATUSES,
  statusAfterReply,
  type CentreType,
  type TourReplyInput,
  type TourReplyKind,
  type TourRequestInput,
  type TourRequestStatus,
  type TourSlot,
} from "../india/tour-rules.ts";
import { marketPauseKey, type PauseRow } from "../jurisdictions/pause.ts";
import { countryCode } from "../jurisdictions/registry.ts";
import { PAUSABLE_FLOWS, type AccountMarket, type CountryCode } from "../jurisdictions/types.ts";

/** Where and when a public read happens. `production` hides fake staging data. */
export type ListingContext = { cityId: string; today: string; production: boolean };

/** What the public may see of a centre. The evidence record stays internal. */
export type PublicCentre = {
  id: string;
  name: string;
  centreType: CentreType;
  locality: string;
  pinCode: string;
  addressLine: string | null;
};

type CentreRow = {
  id: string;
  name: string;
  centre_type: string;
  locality: string;
  pin_code: string;
  address_line: string | null;
};

const PUBLIC_CENTRE_COLUMNS = "c.id, c.name, c.centre_type, c.locality, c.pin_code, c.address_line";

/**
 * The one listing rule, as SQL over alias `c`. $1 city, $2 today, $3 production.
 * Same rule as centreListing() in ../india/tour-rules.ts.
 */
const LISTED_CENTRE_SQL = `c.city_id = $1
  and c.status = 'active'
  and c.verified_at is not null and c.verified_by is not null and c.evidence_source is not null
  and (c.evidence_expires_on is null or c.evidence_expires_on >= $2::date)
  and (c.is_synthetic = false or $3::boolean = false)`;

function publicCentre(row: CentreRow): PublicCentre {
  return {
    id: row.id,
    name: row.name,
    centreType: row.centre_type === "preschool" ? "preschool" : "daycare",
    locality: row.locality,
    pinCode: row.pin_code,
    addressLine: row.address_line,
  };
}

// ------------------------------------------------------------ account market

/** The market on file for an account, or null (a Canadian account). */
export async function readAccountMarket(sql: Sql, userId: string): Promise<AccountMarket | null> {
  const rows = await sql.query<{ market: string; city_id: string | null; confirmed_by: string }>(
    "select market, city_id, confirmed_by from account_markets where user_id = $1 limit 1",
    [userId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    // Kept as stored. The guard refuses a value that is not a known country.
    market: row.market as CountryCode,
    cityId: row.city_id,
    confirmedBy: row.confirmed_by === "admin" ? "admin" : "adult",
  };
}

/**
 * Put a market on file for an account. Written once: an account that already
 * has a market keeps it, whatever is passed. Returns true when a row was added.
 */
export async function writeAccountMarket(
  sql: Sql,
  input: { userId: string; account: AccountMarket },
): Promise<boolean> {
  const market = countryCode(input.account.market);
  if (!market) return false;
  const rows = await sql.query<{ user_id: string }>(
    `insert into account_markets (user_id, market, city_id, confirmed_by)
     values ($1, $2, $3, $4)
     on conflict (user_id) do nothing
     returning user_id`,
    [input.userId, market, input.account.cityId, input.account.confirmedBy],
  );
  return rows.length > 0;
}

// --------------------------------------------------------------------- pause

/** The stored pause rows for one market. Feed them to marketPause(). */
export async function readMarketPauseRows(sql: Sql, market: CountryCode): Promise<PauseRow[]> {
  const keys = PAUSABLE_FLOWS.map((flow) => marketPauseKey(market, flow));
  return sql.query<PauseRow>(
    "select key, value from market_controls where key = any($1::text[])",
    [keys],
  );
}

/** Set one market control row (for example a pause row to 'open' or 'paused'). */
export async function setMarketControl(
  sql: Sql,
  input: { key: string; value: string; updatedBy: string | null },
): Promise<void> {
  await sql.query(
    `insert into market_controls (key, value, updated_by)
     values ($1, $2, $3)
     on conflict (key) do update
       set value = excluded.value, updated_by = excluded.updated_by, updated_at = now()`,
    [input.key, input.value, input.updatedBy],
  );
}

// ------------------------------------------------------------------- centres

/** The public list for the served city. */
export async function listCentres(sql: Sql, context: ListingContext): Promise<PublicCentre[]> {
  const rows = await sql.query<CentreRow>(
    `select ${PUBLIC_CENTRE_COLUMNS}
     from in_centres c
     where ${LISTED_CENTRE_SQL}
     order by c.name, c.id
     limit 200`,
    [context.cityId, context.today, context.production],
  );
  return rows.map(publicCentre);
}

/** One centre, only if it is on the public list. */
export async function getListedCentre(
  sql: Sql,
  context: ListingContext & { centreId: string },
): Promise<PublicCentre | null> {
  const rows = await sql.query<CentreRow>(
    `select ${PUBLIC_CENTRE_COLUMNS}
     from in_centres c
     where ${LISTED_CENTRE_SQL} and c.id = $4
     limit 1`,
    [context.cityId, context.today, context.production, context.centreId],
  );
  return rows[0] ? publicCentre(rows[0]) : null;
}

/** The centres an account may answer for. */
export async function listMemberCentreIds(sql: Sql, userId: string): Promise<string[]> {
  const rows = await sql.query<{ centre_id: string }>(
    "select centre_id from in_centre_members where user_id = $1 order by centre_id",
    [userId],
  );
  return rows.map((row) => row.centre_id);
}

// ---------------------------------------------------------- fake staging data

export type SyntheticCentreInput = {
  id: string;
  cityId: string;
  name: string;
  centreType: CentreType;
  locality: string;
  pinCode: string;
};

/**
 * Fake staging data only: add or refresh one centre marked is_synthetic, with
 * a stand-in verification record so it can be listed outside production. A
 * centre that is not synthetic is never changed. Returns true when a row was
 * written.
 */
export async function upsertSyntheticCentre(sql: Sql, centre: SyntheticCentreInput): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `insert into in_centres
       (id, city_id, name, centre_type, locality, pin_code, status, verified_at, verified_by,
        evidence_source, is_synthetic)
     values ($1, $2, $3, $4, $5, $6, 'active', now(), 'synthetic-fixture', 'synthetic-fixture', true)
     on conflict (id) do update
       set city_id = excluded.city_id, name = excluded.name, centre_type = excluded.centre_type,
           locality = excluded.locality, pin_code = excluded.pin_code, status = 'active',
           updated_at = now()
       where in_centres.is_synthetic = true
     returning id`,
    [centre.id, centre.cityId, centre.name, centre.centreType, centre.locality, centre.pinCode],
  );
  return rows.length > 0;
}

/** Fake staging data only: let an account answer for a synthetic centre. */
export async function addSyntheticCentreMember(
  sql: Sql,
  input: { centreId: string; userId: string },
): Promise<boolean> {
  const rows = await sql.query<{ centre_id: string }>(
    `insert into in_centre_members (centre_id, user_id, role)
     select c.id, $2, 'owner'
     from in_centres c
     where c.id = $1 and c.is_synthetic = true
     on conflict (centre_id, user_id) do nothing
     returning centre_id`,
    [input.centreId, input.userId],
  );
  return rows.length > 0;
}

// ------------------------------------------------------------- tour requests

export type TourRequestRecord = {
  id: string;
  centreId: string;
  centreName: string;
  adultName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  preferredDate: string;
  preferredSlot: TourSlot;
  status: TourRequestStatus;
};

type TourRequestRow = {
  id: string;
  centre_id: string;
  centre_name: string;
  adult_name: string;
  contact_phone: string | null;
  contact_email: string | null;
  preferred_date: string;
  preferred_slot: string;
  status: string;
};

const TOUR_REQUEST_COLUMNS = `r.id, r.centre_id, c.name as centre_name, r.adult_name, r.contact_phone,
  r.contact_email, r.preferred_date::text as preferred_date, r.preferred_slot, r.status`;

function tourRequest(row: TourRequestRow): TourRequestRecord {
  return {
    id: row.id,
    centreId: row.centre_id,
    centreName: row.centre_name,
    adultName: row.adult_name,
    contactPhone: row.contact_phone,
    contactEmail: row.contact_email,
    preferredDate: row.preferred_date,
    preferredSlot: row.preferred_slot as TourSlot,
    status: row.status as TourRequestStatus,
  };
}

export type CreateTourRequestResult =
  | { created: true; id: string }
  | { created: false; reason: "centre-not-listed" | "already-open" };

/**
 * Store an adult's tour request. `request` must come from parseTourRequest().
 * Only a centre on the public list can be asked, and one adult can hold one
 * open request per centre. A request to a fake staging centre is itself
 * marked fake.
 */
export async function createTourRequest(
  sql: Sql,
  input: { id: string; parentUserId: string; context: ListingContext; request: TourRequestInput },
): Promise<CreateTourRequestResult> {
  const { context, request } = input;
  const centre = await getListedCentre(sql, { ...context, centreId: request.centreId });
  if (!centre) return { created: false, reason: "centre-not-listed" };
  const rows = await sql.query<{ id: string }>(
    `insert into in_tour_requests
       (id, centre_id, parent_user_id, city_id, adult_name, contact_phone, contact_email,
        preferred_date, preferred_slot, is_synthetic)
     select $5, c.id, $6, c.city_id, $7, $8, $9, $10::date, $11, c.is_synthetic
     from in_centres c
     where ${LISTED_CENTRE_SQL} and c.id = $4
       and not exists (
         select 1 from in_tour_requests open
         where open.centre_id = c.id and open.parent_user_id = $6
           and open.status = any($12::text[])
       )
     returning id`,
    [
      context.cityId,
      context.today,
      context.production,
      request.centreId,
      input.id,
      input.parentUserId,
      request.adultName,
      request.contactPhone,
      request.contactEmail,
      request.preferredDate,
      request.preferredSlot,
      [...ANSWERABLE_STATUSES],
    ],
  );
  if (!rows[0]) return { created: false, reason: "already-open" };
  return { created: true, id: rows[0].id };
}

/** A parent's own requests. Nobody else's. */
export async function listTourRequestsForParent(
  sql: Sql,
  parentUserId: string,
): Promise<TourRequestRecord[]> {
  const rows = await sql.query<TourRequestRow>(
    `select ${TOUR_REQUEST_COLUMNS}
     from in_tour_requests r
     join in_centres c on c.id = r.centre_id
     where r.parent_user_id = $1
     order by r.created_at desc, r.id
     limit 100`,
    [parentUserId],
  );
  return rows.map(tourRequest);
}

/** Requests sent to the centres this account is a member of. No other centre's. */
export async function listTourRequestsForMember(
  sql: Sql,
  memberUserId: string,
): Promise<TourRequestRecord[]> {
  const rows = await sql.query<TourRequestRow>(
    `select ${TOUR_REQUEST_COLUMNS}
     from in_tour_requests r
     join in_centres c on c.id = r.centre_id
     join in_centre_members m on m.centre_id = r.centre_id and m.user_id = $1
     order by r.created_at desc, r.id
     limit 200`,
    [memberUserId],
  );
  return rows.map(tourRequest);
}

export type TourReplyRecord = {
  id: string;
  kind: TourReplyKind;
  proposedDate: string | null;
  proposedSlot: TourSlot | null;
};

/**
 * The replies to one request, for the parent who sent it or a member of the
 * centre it was sent to. Anyone else gets an empty list.
 */
export async function listTourReplies(
  sql: Sql,
  input: { requestId: string; viewerUserId: string },
): Promise<TourReplyRecord[]> {
  const rows = await sql.query<{
    id: string;
    kind: string;
    proposed_date: string | null;
    proposed_slot: string | null;
  }>(
    `select p.id, p.kind, p.proposed_date::text as proposed_date, p.proposed_slot
     from in_tour_replies p
     join in_tour_requests r on r.id = p.request_id
     where p.request_id = $1
       and (
         r.parent_user_id = $2
         or exists (
           select 1 from in_centre_members m
           where m.centre_id = r.centre_id and m.user_id = $2
         )
       )
     order by p.created_at, p.id`,
    [input.requestId, input.viewerUserId],
  );
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind as TourReplyKind,
    proposedDate: row.proposed_date,
    proposedSlot: row.proposed_slot as TourSlot | null,
  }));
}

/**
 * A centre answers a request. `reply` must come from parseTourReply(). One
 * statement: the reply is stored and the request's status moves together, and
 * only when the responder is a member of that request's centre and the request
 * can still be answered. Returns the new status, or null. Null says nothing
 * about why, so it cannot be used to probe for another centre's requests.
 */
export async function replyToTourRequest(
  sql: Sql,
  input: { id: string; requestId: string; responderUserId: string; reply: TourReplyInput },
): Promise<TourRequestStatus | null> {
  const next = statusAfterReply(input.reply.kind);
  const rows = await sql.query<{ status: string }>(
    `with allowed as (
       select r.id, r.centre_id
       from in_tour_requests r
       join in_centre_members m on m.centre_id = r.centre_id and m.user_id = $2
       where r.id = $1 and r.status = any($8::text[])
     ),
     reply as (
       insert into in_tour_replies
         (id, request_id, centre_id, responder_user_id, kind, proposed_date, proposed_slot)
       select $3, a.id, a.centre_id, $2, $4, $5::date, $6
       from allowed a
       returning request_id
     )
     update in_tour_requests r
     set status = $7, updated_at = now()
     from reply
     where r.id = reply.request_id
     returning r.status`,
    [
      input.requestId,
      input.responderUserId,
      input.id,
      input.reply.kind,
      input.reply.proposedDate,
      input.reply.proposedSlot,
      next,
      [...ANSWERABLE_STATUSES],
    ],
  );
  return rows[0] ? (rows[0].status as TourRequestStatus) : null;
}

/** A parent withdraws their own open request. Returns true when one was cancelled. */
export async function cancelTourRequest(
  sql: Sql,
  input: { requestId: string; parentUserId: string },
): Promise<boolean> {
  const rows = await sql.query<{ id: string }>(
    `update in_tour_requests
     set status = 'cancelled', updated_at = now()
     where id = $1 and parent_user_id = $2 and status = any($3::text[])
     returning id`,
    [input.requestId, input.parentUserId, [...ANSWERABLE_STATUSES]],
  );
  return rows.length > 0;
}

// ------------------------------------------------------------------ deletion

/**
 * Remove everything India holds for one account: its requests (and the replies
 * to them), its centre memberships and its market on file. Replies the account
 * wrote for a centre stay with that centre's requests. Returns rows removed.
 */
export async function deleteIndiaAccountData(sql: Sql, userId: string): Promise<number> {
  const rows = await sql.query<{ removed: number }>(
    `with gone_requests as (
       delete from in_tour_requests where parent_user_id = $1 returning 1
     ),
     gone_members as (
       delete from in_centre_members where user_id = $1 returning 1
     ),
     gone_market as (
       delete from account_markets where user_id = $1 returning 1
     )
     select (select count(*) from gone_requests)
          + (select count(*) from gone_members)
          + (select count(*) from gone_market) as removed`,
    [userId],
  );
  return Number(rows[0]?.removed ?? 0);
}
