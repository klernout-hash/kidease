export const accountTiles = {
  parent: ["messages", "tours", "saved", "wallet"],
  provider: ["messages", "tours", "listing", "earnings"],
} as const;

export const quickActionCopy = {
  en: {
    messages: "Messages",
    tours: "Tours",
    saved: "Saved",
    wallet: "Wallet",
    listing: "Listing",
    earnings: "Earnings",
    parent: "Parent",
    verified: "Verified",
    start: "Get started",
    book: ["Book a tour", "See a centre in person"],
    wait: ["Join a waitlist", "Get in line for a spot"],
    message: ["Message a centre", "Ask about spots and fees"],
  },
  fr: {
    messages: "Messages",
    tours: "Visites",
    saved: "Favoris",
    wallet: "Portefeuille",
    listing: "Fiche",
    earnings: "Revenus",
    parent: "Parent",
    verified: "Vérifié",
    start: "Pour commencer",
    book: ["Réserver une visite", "Visitez un service de garde"],
    wait: ["Joindre une liste d’attente", "Inscrivez-vous pour une place"],
    message: ["Écrire à un service de garde", "Informez-vous sur les places et les frais"],
  },
} as const;

export function showGetStarted(
  viewer: "guest" | "parent" | "other",
  hasActivity: boolean | undefined,
) {
  return viewer === "guest" || (viewer === "parent" && hasActivity === false);
}

export function selectLiveStatus<T, O, M>(tour: T | null, offer: O | null, message: M | null) {
  if (tour) return { kind: "tour" as const, value: tour };
  if (offer) return { kind: "offer" as const, value: offer };
  if (message) return { kind: "message" as const, value: message };
  return null;
}
