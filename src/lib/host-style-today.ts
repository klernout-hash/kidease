/**
 * The daycare Today screen: arrivals, tours booked today, and requests waiting.
 * The listing checklist is separate and quieter. No invented counts.
 */

import { isOpenLeadStatus, type LeadStatus } from "./lead-requests.ts";

export type TodayTour = {
  id: string;
  status: string;
  parentName?: string | null;
  childName?: string | null;
  preferredTimes?: ReadonlyArray<{ date: string; time?: string }>;
  respondedAt?: string | null;
};

export type TodayLead = { status: string };

const BOOKED = new Set(["accepted", "completed"]);

export function todayKey(at = new Date()): string {
  const y = at.getFullYear();
  const m = String(at.getMonth() + 1).padStart(2, "0");
  const d = String(at.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function onDay(value: string | null | undefined, day: string): boolean {
  return String(value || "").slice(0, 10) === day;
}

/** Tours the centre has accepted for this calendar day. Pending requests are not booked. */
export function toursBookedOn(tours: readonly TodayTour[], day: string): TodayTour[] {
  return tours.filter((tour) => {
    if (!BOOKED.has(tour.status)) return false;
    const times = tour.preferredTimes ?? [];
    if (times.some((slot) => onDay(slot.date, day))) return true;
    return times.length === 0 && onDay(tour.respondedAt, day);
  });
}

export function requestsWaiting(leads: readonly TodayLead[], tours: readonly TodayTour[]): number {
  const openLeads = leads.filter((lead) => isOpenLeadStatus(lead.status as LeadStatus)).length;
  const pendingTours = tours.filter((tour) => tour.status === "pending").length;
  return openLeads + pendingTours;
}

export function finishListingCopy(locale: "en" | "fr", missing: number): { title: string; body: string } | null {
  if (missing <= 0) return null;
  if (locale === "fr") {
    return {
      title: "Terminer votre fiche",
      body: missing === 1 ? "Il reste un détail sur votre fiche." : `Il reste ${missing} détails sur votre fiche.`,
    };
  }
  return {
    title: "Finish your listing",
    body: missing === 1 ? "One detail is still missing on your listing." : `${missing} details are still missing on your listing.`,
  };
}

export type OpenSpotsListing = {
  availabilityKnown?: boolean | null;
  spotsInfant?: number | null;
  spotsToddler?: number | null;
  spotsPreschool?: number | null;
};

/**
 * One source for "open spots are set" on Today and on the Listings checklist:
 * the centre confirmed its availability. Saved numbers alone do not count.
 */
export function openSpotsConfirmed(listing: OpenSpotsListing | null | undefined): boolean {
  return listing?.availabilityKnown === true;
}

/** Confirmed open spots for one centre, or null when the centre has not confirmed them. */
export function confirmedOpenSpots(listing: OpenSpotsListing | null | undefined): number | null {
  if (!listing || !openSpotsConfirmed(listing)) return null;
  return (listing.spotsInfant || 0) + (listing.spotsToddler || 0) + (listing.spotsPreschool || 0);
}

/**
 * Confirmed open spots across the centres Today is showing. An owner with several
 * centres and none picked sees them all, so the tile adds up the ones that confirmed.
 * Null when none of them has confirmed (the tile then shows a dash, never a guess).
 */
export function confirmedOpenSpotsTotal(listings: ReadonlyArray<OpenSpotsListing | null | undefined>): number | null {
  let total: number | null = null;
  for (const listing of listings) {
    const count = confirmedOpenSpots(listing);
    if (count != null) total = (total ?? 0) + count;
  }
  return total;
}

type DatedLead = { message?: string | null; createdAt?: string | null };

/**
 * Up next is today and later. A row with its own clock time ("10:00|Tour · …") is
 * today's. A plain enquiry has no time: it is next when it came in today, and
 * overdue (shown in orange with its date) when it came in on an earlier day.
 */
export function upNextLeadState(lead: DatedLead, day: string): "next" | "overdue" {
  const text = String(lead.message || "");
  if (text.includes("|") && /^\s*\d{1,2}:\d{2}/.test(text)) return "next";
  const created = String(lead.createdAt || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(created) && created < day) return "overdue";
  return "next";
}
