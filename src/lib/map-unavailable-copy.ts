/**
 * Calm note shown in place of the map when Google Maps does not load
 * (script error, key rejected, or the daily quota is used up).
 * There is no second map. The list on the page stays usable.
 */
export type MapUnavailableCopy = {
  title: string;
  /** Only where a list of centres is on the same page (search). */
  listNote: string;
  openInMaps: string;
};

const EN: MapUnavailableCopy = {
  title: "The map is not available right now.",
  listNote: "The list below has every centre.",
  openInMaps: "Open in Maps",
};

const FR: MapUnavailableCopy = {
  title: "La carte n’est pas disponible pour le moment.",
  listNote: "La liste ci-dessous contient toutes les garderies.",
  openInMaps: "Ouvrir dans Plans",
};

export function mapUnavailableCopy(locale: string | null | undefined): MapUnavailableCopy {
  return locale === "fr" ? FR : EN;
}
