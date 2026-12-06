export const accountTiles = {
  parent: ["messages", "tours", "saved", "wallet"],
  provider: ["messages", "tours", "listing", "earnings"],
} as const;

export const quickActionCopy = {
  en: {
    account: "Your account",
    newActivity: "New activity",
    reviews: (count: number) => `(${count} ${count === 1 ? "review" : "reviews"})`,
    tourToday: (time: string) => `Tour today at ${time}`,
    childAge: (age: number) => `1 child, age ${age}`,
    startsIn: (minutes: number) => `Starts in ${minutes} min`,
    familyOffers: (count: number) =>
      count > 1 ? `${count} families want your open spot` : "You have an open spot offer",
    spotOpened: (child: string | undefined) =>
      child ? `A spot opened for ${child}` : "A spot opened for your family",
    ageGroups: { infant: "Infants", toddler: "Toddlers", preschool: "Preschool" },
    replyBy: (expires: string) => `Reply by ${expires}`,
    newMessage: (name: string | null) => (name ? `New message from ${name}` : "New message"),
    messagePreview: (body: string) => `“${body}”`,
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
    account: "Votre compte",
    newActivity: "Nouveauté",
    reviews: (count: number) => `(${count} avis)`,
    tourToday: (time: string) => `Visite aujourd’hui à ${time}`,
    childAge: (age: number) => `1 enfant de ${age} ans`,
    startsIn: (minutes: number) => `Commence dans ${minutes} min`,
    familyOffers: (count: number) =>
      count > 1 ? `${count} familles veulent votre place` : "Une offre de place est en cours",
    spotOpened: (child: string | undefined) =>
      child ? `Une place s’est libérée pour ${child}` : "Une place s’est libérée",
    ageGroups: { infant: "Poupons", toddler: "Tout-petits", preschool: "Préscolaire" },
    replyBy: (expires: string) => `Réponse d’ici le ${expires}`,
    newMessage: (name: string | null) => (name ? `Nouveau message de ${name}` : "Nouveau message"),
    messagePreview: (body: string) => `« ${body} »`,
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
