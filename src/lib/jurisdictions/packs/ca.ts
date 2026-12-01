/**
 * CANADA legal pack. Points at the existing, live Canadian documents exactly
 * as /terms, /privacy and /cookies build them. Do not edit Canadian legal
 * text here: scripts/jurisdictions.test.mjs snapshots it byte for byte.
 * The UI strings below are new (country control, chip, notices), EN and FR.
 */
import { COOKIES_V2_EN, COOKIES_V2_FR, PRIVACY_V2_EN, PRIVACY_V2_FR, TERMS_V2_EN, TERMS_V2_FR } from "../../legal-copy";
import { SMS_PRIVACY_EN, SMS_PRIVACY_FR, SMS_TERMS_EN, SMS_TERMS_FR, withSmsSection } from "../../sms-legal";
import type { CountryPack, PackUi } from "./types.ts";

const UI_EN: PackUi = {
  docName: { terms: "terms", privacy: "privacy policy", cookies: "cookie policy", grievance: "complaints page" },
  viewing: "You're viewing the Canada {doc}",
  change: "Change",
  chooseCountry: "Choose a country",
  termsForUsers: "Terms for users in Canada",
  draftBanner: "",
  marketChip: "Daycares in Canada",
  bookingGoverned: "This booking is governed by Canadian rules.",
  chargedIn: "Charged in {currency}",
  grievanceUnavailableTitle: "This page is not used in Canada",
  grievanceUnavailableBody: "For privacy questions, see the privacy policy.",
  officerLabels: { name: "Name", email: "Email", address: "Address", phone: "Phone", ack: "Reply", resolve: "Resolution" },
  officerPending: "Not listed",
  hours: "{n} hours",
  days: "{n} days",
  languageLabel: "Language",
  emailFooter: "",
  backToPrivacy: "Read the privacy policy",
};

const UI_FR: PackUi = {
  docName: { terms: "conditions", privacy: "politique de confidentialité", cookies: "politique sur les témoins", grievance: "page des plaintes" },
  viewing: "Vous consultez : {doc} (Canada)",
  change: "Changer",
  chooseCountry: "Choisir un pays",
  termsForUsers: "Conditions pour les utilisateurs au Canada",
  draftBanner: "",
  marketChip: "Services de garde au Canada",
  bookingGoverned: "Cette réservation est régie par les règles canadiennes.",
  chargedIn: "Facturé en {currency}",
  grievanceUnavailableTitle: "Cette page n’est pas utilisée au Canada",
  grievanceUnavailableBody: "Pour toute question sur la vie privée, consultez la politique de confidentialité.",
  officerLabels: { name: "Nom", email: "Courriel", address: "Adresse", phone: "Téléphone", ack: "Réponse", resolve: "Résolution" },
  officerPending: "Non indiqué",
  hours: "{n} heures",
  days: "{n} jours",
  languageLabel: "Langue",
  emailFooter: "",
  backToPrivacy: "Lire la politique de confidentialité",
};

export const CA_PACK: CountryPack = {
  country: "CA",
  docs: {
    "ca.terms": { en: withSmsSection(TERMS_V2_EN, SMS_TERMS_EN), fr: withSmsSection(TERMS_V2_FR, SMS_TERMS_FR) },
    "ca.privacy": { en: withSmsSection(PRIVACY_V2_EN, SMS_PRIVACY_EN), fr: withSmsSection(PRIVACY_V2_FR, SMS_PRIVACY_FR) },
    "ca.cookies": { en: COOKIES_V2_EN, fr: COOKIES_V2_FR },
  },
  ui: { en: UI_EN, fr: UI_FR },
};
