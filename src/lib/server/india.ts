/**
 * India's own server functions. Every one names the India surface and an
 * action, and asks the market guard before it reads or writes anything.
 *
 * - India off (every deployment today): the answer is "not-found" before any
 *   session or database read. The pages then show the normal 404.
 * - These functions do NOT use authMiddleware. That middleware is the Canadian
 *   surface and refuses an India account. They use the session-only middleware
 *   and the guard with surface "IN", which refuses a Canadian account.
 * - Rows are read and written only through india-store.ts.
 *
 * Pilot scope: a guest can look at the list. A tour request needs a signed-in
 * India account. There is no India sign-up here; pilot accounts are invited.
 */
import { createServerFn } from "@tanstack/react-start";
import { sessionBearerMiddleware } from "@/lib/auth/middleware";
import { indiaCentreId, indiaGateState, type IndiaGateState } from "@/lib/india/surface";
import {
  ANSWERABLE_STATUSES,
  TOUR_MAX_DAYS_AHEAD,
  indiaToday,
  parseTourReply,
  parseTourRequest,
  type TourFieldError,
} from "@/lib/india/tour-rules";
import {
  getMarket,
  guardMarketRequest,
  isPausableFlow,
  marketPause,
  servedCities,
  type AccountMarket,
  type Capability,
  type CountryCode,
} from "@/lib/jurisdictions";
import type { Sql } from "@/lib/db";
import type {
  ListingContext,
  PublicCentre,
  TourReplyRecord,
  TourRequestRecord,
} from "@/lib/server/india-store";

const SURFACE: CountryCode = "IN";

type Gate = {
  available: readonly CountryCode[];
  cityId: string;
  userId: string | null;
  stored: AccountMarket | null;
  sql: Sql;
  listing: ListingContext;
  /** Ask the guard about one action for this caller. */
  state: (capability: Capability) => Promise<IndiaGateState>;
};

/**
 * Gather what the server knows for one India request. Returns null when India
 * is off or its pilot city setting names no known city: the caller answers
 * "not-found" and nothing else has been read.
 */
async function indiaGate(bearerToken: string | undefined): Promise<Gate | null> {
  const { marketsOn } = await import("@/lib/server/market-guard.server");
  const available = marketsOn();
  if (!available.includes(SURFACE)) return null;
  const served = servedCities(getMarket(SURFACE));
  const city = served && served.length === 1 ? served[0] : null;
  if (!city) return null;

  const { getSessionUser } = await import("@/lib/auth/verify.server");
  const user = await getSessionUser(bearerToken);
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const store = await import("@/lib/server/india-store");
  const stored = user ? await store.readAccountMarket(sql, user.id) : null;
  const account = user ? { stored } : null;

  return {
    available,
    cityId: city.id,
    userId: user?.id ?? null,
    stored,
    sql,
    listing: {
      cityId: city.id,
      today: indiaToday(),
      // Fake staging data is never listed in production.
      production: String(process.env.VERCEL_ENV || "").trim().toLowerCase() === "production",
    },
    state: async (capability) => {
      // A pause row that cannot be read means paused.
      const pause = isPausableFlow(capability)
        ? marketPause(SURFACE, await store.readMarketPauseRows(sql, SURFACE).catch(() => null))
        : null;
      return indiaGateState(
        guardMarketRequest({
          available,
          surface: SURFACE,
          account,
          capability,
          cityId: city.id,
          pause,
        }),
      );
    },
  };
}

export type IndiaHomeData =
  | { state: Exclude<IndiaGateState, "ok"> }
  | { state: "ok"; cityId: string; centres: PublicCentre[]; signedIn: boolean; testData: boolean };

/** The list of verified centres in the pilot city. Open to guests. */
export const loadIndiaHome = createServerFn({ method: "GET" })
  .middleware([sessionBearerMiddleware])
  .handler(async ({ context }): Promise<IndiaHomeData> => {
    const gate = await indiaGate(context.bearerToken);
    if (!gate) return { state: "not-found" };
    const state = await gate.state("browseListings");
    if (state !== "ok") return { state };
    const { listCentres } = await import("@/lib/server/india-store");
    return {
      state: "ok",
      cityId: gate.cityId,
      centres: await listCentres(gate.sql, gate.listing),
      signedIn: gate.userId !== null,
      testData: !gate.listing.production,
    };
  });

export type IndiaCentreData =
  | { state: Exclude<IndiaGateState, "ok"> }
  | {
      state: "ok";
      cityId: string;
      centre: PublicCentre;
      /** Whether this caller can send a request now. */
      ask: "ok" | "sign-in" | "paused";
      /** First and last day a tour can be asked for (YYYY-MM-DD, India time). */
      minDate: string;
      maxDate: string;
      testData: boolean;
    };

function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** One listed centre and whether this caller can ask it for a tour. */
export const loadIndiaCentre = createServerFn({ method: "GET" })
  .middleware([sessionBearerMiddleware])
  .validator((input: { centreId?: string } | undefined) => ({
    centreId: indiaCentreId(input?.centreId),
  }))
  .handler(async ({ context, data }): Promise<IndiaCentreData> => {
    const gate = await indiaGate(context.bearerToken);
    if (!gate || !data.centreId) return { state: "not-found" };
    const state = await gate.state("browseListings");
    if (state !== "ok") return { state };
    const { getListedCentre } = await import("@/lib/server/india-store");
    const centre = await getListedCentre(gate.sql, { ...gate.listing, centreId: data.centreId });
    if (!centre) return { state: "not-found" };
    const asking = gate.userId === null ? "sign-in" : await gate.state("tourRequests");
    return {
      state: "ok",
      cityId: gate.cityId,
      centre,
      ask: asking === "ok" ? "ok" : asking === "paused" ? "paused" : "sign-in",
      minDate: addDays(gate.listing.today, 1),
      maxDate: addDays(gate.listing.today, TOUR_MAX_DAYS_AHEAD),
      testData: !gate.listing.production,
    };
  });

export type IndiaFormError = TourFieldError | "adult" | "already-open" | "centre-not-listed";

export type IndiaActionResult =
  | { ok: true }
  | { ok: false; state: Exclude<IndiaGateState, "ok"> }
  | { ok: false; state: "ok"; errors: IndiaFormError[] };

/**
 * An adult asks a centre for a tour. The caller must be a signed-in India
 * account, tick the adult box, and send only the fields the pilot collects.
 */
export const requestIndiaTour = createServerFn({ method: "POST" })
  .middleware([sessionBearerMiddleware])
  .validator((input: { form?: unknown; adult?: unknown } | undefined) => ({
    form: input?.form,
    adult: input?.adult === true,
  }))
  .handler(async ({ context, data }): Promise<IndiaActionResult> => {
    const gate = await indiaGate(context.bearerToken);
    if (!gate) return { ok: false, state: "not-found" };
    if (gate.userId === null) return { ok: false, state: "sign-in" };
    const state = await gate.state("tourRequests");
    if (state !== "ok") return { ok: false, state };
    if (!data.adult) return { ok: false, state: "ok", errors: ["adult"] };
    const parsed = parseTourRequest(data.form, gate.listing.today);
    if (!parsed.ok) return { ok: false, state: "ok", errors: parsed.errors };
    const { createTourRequest } = await import("@/lib/server/india-store");
    const created = await createTourRequest(gate.sql, {
      id: `intr_${crypto.randomUUID().replace(/-/g, "")}`,
      parentUserId: gate.userId,
      context: gate.listing,
      request: parsed.value,
    });
    if (!created.created) return { ok: false, state: "ok", errors: [created.reason] };
    return { ok: true };
  });

export type IndiaTourItem = TourRequestRecord & { replies: TourReplyRecord[]; open: boolean };

export type IndiaToursData =
  | { state: Exclude<IndiaGateState, "ok"> }
  | {
      state: "ok";
      cityId: string;
      /** Requests this account sent. */
      mine: IndiaTourItem[];
      /** Requests sent to centres this account answers for. */
      desk: IndiaTourItem[];
      answersForCentre: boolean;
      minDate: string;
      maxDate: string;
      testData: boolean;
    };

/** A signed-in India account's own requests, and its centre's requests if it has one. */
export const loadIndiaTours = createServerFn({ method: "GET" })
  .middleware([sessionBearerMiddleware])
  .handler(async ({ context }): Promise<IndiaToursData> => {
    const gate = await indiaGate(context.bearerToken);
    if (!gate) return { state: "not-found" };
    // Reading earlier requests keeps working while new requests are paused.
    const state = await gate.state("browseListings");
    if (state !== "ok") return { state };
    if (gate.userId === null) return { state: "sign-in" };
    const viewerUserId = gate.userId;
    const store = await import("@/lib/server/india-store");
    const withReplies = async (rows: TourRequestRecord[]): Promise<IndiaTourItem[]> =>
      Promise.all(
        rows.slice(0, 50).map(async (row) => ({
          ...row,
          replies: await store.listTourReplies(gate.sql, { requestId: row.id, viewerUserId }),
          open: ANSWERABLE_STATUSES.includes(row.status),
        })),
      );
    const [mine, desk, centres] = await Promise.all([
      store.listTourRequestsForParent(gate.sql, viewerUserId).then(withReplies),
      store.listTourRequestsForMember(gate.sql, viewerUserId).then(withReplies),
      store.listMemberCentreIds(gate.sql, viewerUserId),
    ]);
    return {
      state: "ok",
      cityId: gate.cityId,
      mine,
      desk,
      answersForCentre: centres.length > 0,
      minDate: addDays(gate.listing.today, 1),
      maxDate: addDays(gate.listing.today, TOUR_MAX_DAYS_AHEAD),
      testData: !gate.listing.production,
    };
  });

/** A centre answers a request: confirm, decline, or another date and time of day. */
export const replyIndiaTour = createServerFn({ method: "POST" })
  .middleware([sessionBearerMiddleware])
  .validator((input: { requestId?: string; reply?: unknown } | undefined) => ({
    requestId: String(input?.requestId || "").slice(0, 80),
    reply: input?.reply,
  }))
  .handler(async ({ context, data }): Promise<IndiaActionResult> => {
    const gate = await indiaGate(context.bearerToken);
    if (!gate) return { ok: false, state: "not-found" };
    if (gate.userId === null) return { ok: false, state: "sign-in" };
    const state = await gate.state("providerTourReply");
    if (state !== "ok") return { ok: false, state };
    const parsed = parseTourReply(data.reply, gate.listing.today);
    if (!parsed.ok) return { ok: false, state: "ok", errors: parsed.errors };
    const { replyToTourRequest } = await import("@/lib/server/india-store");
    const next = await replyToTourRequest(gate.sql, {
      id: `inrp_${crypto.randomUUID().replace(/-/g, "")}`,
      requestId: data.requestId,
      responderUserId: gate.userId,
      reply: parsed.value,
    });
    // Not this centre's request, or already settled. One answer for both.
    if (!next) return { ok: false, state: "ok", errors: ["kind"] };
    return { ok: true };
  });

/** A parent withdraws their own open request. */
export const cancelIndiaTour = createServerFn({ method: "POST" })
  .middleware([sessionBearerMiddleware])
  .validator((input: { requestId?: string } | undefined) => ({
    requestId: String(input?.requestId || "").slice(0, 80),
  }))
  .handler(async ({ context, data }): Promise<IndiaActionResult> => {
    const gate = await indiaGate(context.bearerToken);
    if (!gate) return { ok: false, state: "not-found" };
    if (gate.userId === null) return { ok: false, state: "sign-in" };
    const state = await gate.state("browseListings");
    if (state !== "ok") return { ok: false, state };
    const { cancelTourRequest } = await import("@/lib/server/india-store");
    const done = await cancelTourRequest(gate.sql, {
      requestId: data.requestId,
      parentUserId: gate.userId,
    });
    return done ? { ok: true } : { ok: false, state: "ok", errors: ["kind"] };
  });
