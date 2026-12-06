export type WidgetTour = { startAt: string; centreName: string };

export type HomeWidgetSnapshot = {
  nextTour?: WidgetTour;
  savedCentres?: number;
  openSpotAlerts?: number;
};

export type TourDayCard = WidgetTour & {
  endAt: string;
  timeZone: string;
  directionsPath: string;
  messagePath: string;
};

export type NativeHomeData = {
  snapshot: HomeWidgetSnapshot;
  card?: TourDayCard;
  locale: "en" | "fr";
};

export function homeWidgetSnapshot(
  nextTour: WidgetTour | undefined,
  savedCentres: number,
  openSpotAlerts: number,
): HomeWidgetSnapshot {
  return {
    ...(nextTour ? { nextTour } : {}),
    ...(savedCentres > 0 ? { savedCentres } : {}),
    ...(openSpotAlerts > 0 ? { openSpotAlerts } : {}),
  };
}
