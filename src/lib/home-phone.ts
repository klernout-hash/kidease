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
