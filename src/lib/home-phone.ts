/**
 * Small pure helpers for the phone and tablet home page (approved mock-up, 3 Dec 2026).
 */

/** The two KidEase pictures stacked on the "Continue your search" card. */
export const KIDEASE_CARD_PHOTOS = ["/photos/demo/daycare-02.webp", "/photos/demo/daycare-07.webp"] as const;

/** "Winnipeg, MB" and "winnipeg" are the same city. Postal codes and blanks never match. */
export function cityOfLabel(label: string | null | undefined): string {
  const first = (label || "").split(",")[0]?.trim() ?? "";
  if (!first || /\d/.test(first)) return "";
  return first;
}

/**
 * The city for the "Based on your <city> search" row: the last place searched on this
 * device, but only when it is the city the home page is already showing. The row lists the
 * centres loaded for that city, so naming any other city would be untrue.
 */
export function basedOnSearchCity(lastSearchLabel: string | null | undefined, shownPlaceLabel: string | null | undefined): string {
  const searched = cityOfLabel(lastSearchLabel);
  const shown = cityOfLabel(shownPlaceLabel);
  if (!searched || !shown) return "";
  return searched.toLowerCase() === shown.toLowerCase() ? shown : "";
}

/** "St. Vital, Winnipeg" when a neighbourhood is known, otherwise the city. */
export function cardPlaceLine(neighbourhoodOrCity: string | null | undefined, city: string | null | undefined): string {
  const area = (neighbourhoodOrCity || "").trim();
  const town = (city || "").trim();
  if (!area) return town;
  if (!town || area.toLowerCase() === town.toLowerCase()) return area;
  return `${area}, ${town}`;
}

/** A past search as the device kept it: the place, the age groups asked for, the start date. */
export type LastSearch = { where: string; ages: readonly string[]; from: string };

/**
 * The newer of the two things this device remembers about searching: the phone search
 * sheet's saved search (place, ages, start date) and the search page's recent place.
 * Nothing is read from the account and nothing is made up: missing parts stay empty.
 */
export function lastSearchOnDevice(
  sheet: { where: string; from: string; counts: Record<string, number>; at: string } | null | undefined,
  recent: { label: string; at: string } | null | undefined,
): LastSearch | null {
  const sheetWhere = (sheet?.where || "").trim();
  const recentLabel = (recent?.label || "").trim();
  const fromSheet = sheetWhere && (!recentLabel || (sheet?.at || "") >= (recent?.at || ""));
  if (fromSheet && sheet) {
    const ages = Object.entries(sheet.counts || {}).filter(([, n]) => Number(n) > 0).map(([band]) => band);
    return { where: sheetWhere, ages, from: sheet.from || "" };
  }
  if (recentLabel) return { where: recentLabel, ages: [], from: "" };
  return null;
}

/** "Jan 2027" for an ISO day, in the reader's language. Empty for anything that is not a day. */
export function monthYearLabel(isoDay: string | null | undefined, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDay || "").trim());
  if (!match) return "";
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  if (Number.isNaN(date.getTime())) return "";
  const options = { month: "short", year: "numeric", timeZone: "UTC" } as const;
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return new Intl.DateTimeFormat("en", options).format(date);
  }
}

/** "Winnipeg · Infant · Jan 2027": the place, then the ages and the start month when they were given. */
export function continueSearchLine(search: LastSearch | null | undefined, ageLabels: readonly string[], locale: string): string {
  if (!search?.where) return "";
  const place = cityOfLabel(search.where) || search.where;
  return [place, ageLabels.filter(Boolean).join(", "), monthYearLabel(search.from, locale)].filter(Boolean).join(" · ");
}
