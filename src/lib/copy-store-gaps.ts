export function storeGapCopy(locale: string) {
  return locale === "fr"
    ? {
        microsoftSubtitle: "Windows 10 et 11",
        platforms: "Android, Windows et le Web",
        approximateLocation: "Emplacement approximatif",
        tourAlerts: "Recevez un rappel le jour de votre visite.",
      }
    : {
        microsoftSubtitle: "Windows 10 and 11",
        platforms: "Android, Windows and the web",
        approximateLocation: "Approximate location",
        tourAlerts: "Get a reminder on the day of your tour.",
      };
}
