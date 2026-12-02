/**
 * How the India screens show dates, phone numbers, places and the fixed
 * choices (time of day, status, centre type, form errors). Pure; tested in
 * scripts/india-copy.test.mjs. India screens only.
 */
import { getMarket } from "../jurisdictions/registry.ts";
import { type IndiaCopyKey, type IndiaCopyVars, type IndiaLocaleTag, indiaText } from "./copy.ts";
import {
  TOUR_MAX_DAYS_AHEAD,
  isoDate,
  type CentreType,
  type TourFieldError,
  type TourRequestStatus,
  type TourSlot,
} from "./tour-rules.ts";

/**
 * A calendar date (YYYY-MM-DD) in words. English reads day before month:
 * "Thu, 10 December 2026". Kannada uses the platform's standard Kannada
 * pattern. A date with no time has no time zone, so it is never shifted. A
 * value that is not a real date is shown as nothing.
 */
export function formatIndiaDate(date: unknown, tag: IndiaLocaleTag): string {
  const day = isoDate(date);
  if (!day) return "";
  return new Intl.DateTimeFormat(tag, {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
    numberingSystem: "latn",
  }).format(new Date(`${day}T00:00:00Z`));
}

/** "+919876543210" as "+91 98765 43210". Anything else is returned unchanged. */
export function formatIndiaPhone(phone: string | null | undefined): string {
  const value = String(phone ?? "");
  const code = getMarket("IN").callingCode;
  const match = new RegExp(`^\\${code}([0-9]{5})([0-9]{5})$`).exec(value);
  return match ? `${code} ${match[1]} ${match[2]}` : value;
}

const SLOT_KEYS: Readonly<Record<TourSlot, IndiaCopyKey>> = {
  morning: "slotMorning",
  afternoon: "slotAfternoon",
  evening: "slotEvening",
};

const STATUS_KEYS: Readonly<Record<TourRequestStatus, IndiaCopyKey>> = {
  requested: "statusRequested",
  confirmed: "statusConfirmed",
  declined: "statusDeclined",
  new_time_proposed: "statusNewTime",
  cancelled: "statusCancelled",
};

const CENTRE_TYPE_KEYS: Readonly<Record<CentreType, IndiaCopyKey>> = {
  daycare: "typeDaycare",
  preschool: "typePreschool",
};

const CITY_KEYS: Readonly<Record<string, IndiaCopyKey>> = {
  bengaluru: "cityBengaluru",
  pune: "cityPune",
  chennai: "cityChennai",
};

/**
 * The line to show for each thing the form checks. A field the form never
 * shows (a tampered or out-of-date page) gets the general "refresh" line.
 */
const FIELD_ERROR_KEYS: Readonly<Record<TourFieldError, IndiaCopyKey>> = {
  "not-an-object": "errForm",
  "unknown-field": "errForm",
  centreId: "errCentreNotListed",
  adultName: "errName",
  contact: "errContact",
  contactPhone: "errPhone",
  contactEmail: "errEmail",
  preferredDate: "errDate",
  preferredSlot: "errSlot",
  kind: "errForm",
  proposedDate: "errDate",
  proposedSlot: "errSlot",
};

export function slotLabel(slot: TourSlot, tag: IndiaLocaleTag): string {
  return indiaText(tag, SLOT_KEYS[slot]);
}

export function statusLabel(status: TourRequestStatus, tag: IndiaLocaleTag): string {
  return indiaText(tag, STATUS_KEYS[status]);
}

export function centreTypeLabel(type: CentreType, tag: IndiaLocaleTag): string {
  return indiaText(tag, CENTRE_TYPE_KEYS[type]);
}

/** A served city's name in the person's language. An unknown id is shown as nothing. */
export function cityLabel(cityId: string, tag: IndiaLocaleTag): string {
  const key = CITY_KEYS[String(cityId).trim().toLowerCase()];
  return key ? indiaText(tag, key) : "";
}

/** The words for a form error, in the person's language. */
export function fieldErrorText(error: TourFieldError, tag: IndiaLocaleTag): string {
  const vars: IndiaCopyVars = { days: TOUR_MAX_DAYS_AHEAD };
  return indiaText(tag, FIELD_ERROR_KEYS[error] ?? "errGeneric", vars);
}
