export type DeviceSettingsCopy = {
  section: string;
  autoLabel: string;
  autoHint: string;
  zoneLabel: string;
  zonePick: string;
  zoneUnknown: string;
  saved: string;
  saveFailed: string;
  signIn: string;
  hapticsLabel: string;
  hapticsHint: string;
  on: string;
  off: string;
};

const EN: DeviceSettingsCopy = {
  section: "Date and time",
  autoLabel: "Set time zone automatically",
  autoHint: "Uses your phone or computer clock. Message times show in this zone. Tours show the daycare’s time.",
  zoneLabel: "Time zone",
  zonePick: "Choose your time zone",
  zoneUnknown: "Not set",
  saved: "Time zone saved.",
  saveFailed: "We could not save your time zone. Try again.",
  signIn: "Sign in to save your time zone.",
  hapticsLabel: "Haptics",
  hapticsHint: "A small buzz when you tap or save.",
  on: "On",
  off: "Off",
};

const FR: DeviceSettingsCopy = {
  section: "Date et heure",
  autoLabel: "Régler le fuseau horaire automatiquement",
  autoHint: "Utilise l’horloge de votre téléphone ou ordinateur. L’heure des messages suit ce fuseau. Les visites indiquent l’heure de la garderie.",
  zoneLabel: "Fuseau horaire",
  zonePick: "Choisissez votre fuseau horaire",
  zoneUnknown: "Non défini",
  saved: "Fuseau horaire enregistré.",
  saveFailed: "Nous n’avons pas pu enregistrer votre fuseau horaire. Réessayez.",
  signIn: "Connectez-vous pour enregistrer votre fuseau horaire.",
  hapticsLabel: "Vibrations",
  hapticsHint: "Une petite vibration quand vous touchez ou enregistrez.",
  on: "Oui",
  off: "Non",
};

export function deviceSettingsCopy(locale: string | null | undefined): DeviceSettingsCopy {
  return locale === "fr" ? FR : EN;
}
