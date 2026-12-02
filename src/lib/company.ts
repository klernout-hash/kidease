/**
 * One place for the legal operator facts governments ask to see.
 * Leave a string empty to hide that line. Never render a bracket placeholder.
 */

export const COMPANY_LEGAL_NAME = "10037493 Manitoba Ltd.";
export const CRA_BUSINESS_NUMBER = "725275721";

/**
 * The one official company address (Kyle, 1 Dec 2026). Every surface that
 * shows it (About, Help, Privacy, Terms trader block, email footers, schema.org
 * JSON-LD) reads these parts. scripts/company-address.test.mjs checks it.
 */
export const COMPANY_STREET = "91 William Gibson Bay";
export const COMPANY_CITY = "Winnipeg";
export const COMPANY_PROVINCE_CODE = "MB";
export const COMPANY_POSTAL_CODE = "R2C 5L7";
export const COMPANY_COUNTRY_CODE = "CA";

/** Street address. Empty hides the line on About and Privacy. */
export const COMPANY_ADDRESS_EN = `${COMPANY_STREET}, ${COMPANY_CITY}, Manitoba, Canada, ${COMPANY_POSTAL_CODE}`;
/** French postal form. Empty hides the line. */
export const COMPANY_ADDRESS_FR = `${COMPANY_STREET}, ${COMPANY_CITY} (Manitoba) Canada ${COMPANY_POSTAL_CODE}`;

/** Canada Post short form for email footers (CASL mailing address). Empty hides the line. */
export const COMPANY_MAILING_ADDRESS = `${COMPANY_STREET}, ${COMPANY_CITY} ${COMPANY_PROVINCE_CODE} ${COMPANY_POSTAL_CODE}`;

/** Empty hides the personal name and keeps the title plus privacy email. */
export const PRIVACY_OFFICER_NAME = "Kyle Lernout";
export const PRIVACY_CONTACT_EMAIL = "privacy@kidease.ca";

const PRIVACY_OFFICER_TITLE_EN = "Privacy Officer";
const PRIVACY_OFFICER_TITLE_FR = "Responsable de la protection des renseignements personnels";

export function companyOperatorLine(locale: "en" | "fr"): string {
  if (locale === "fr") {
    return `KidEase est exploité par ${COMPANY_LEGAL_NAME}, une société canadienne. Numéro d’entreprise de l’ARC : ${CRA_BUSINESS_NUMBER}.`;
  }
  return `KidEase is operated by ${COMPANY_LEGAL_NAME}, a Canadian corporation. CRA Business Number: ${CRA_BUSINESS_NUMBER}.`;
}

export function companyAddress(locale: "en" | "fr"): string {
  const value = locale === "fr" ? COMPANY_ADDRESS_FR : COMPANY_ADDRESS_EN;
  return value.trim();
}

export function privacyOfficerTitle(locale: "en" | "fr"): string {
  return locale === "fr" ? PRIVACY_OFFICER_TITLE_FR : PRIVACY_OFFICER_TITLE_EN;
}

/** Name when set, otherwise title and privacy email with no placeholder. */
export function privacyOfficerLine(locale: "en" | "fr"): string {
  const title = privacyOfficerTitle(locale);
  const name = PRIVACY_OFFICER_NAME.trim();
  if (!name) return `${title}, ${PRIVACY_CONTACT_EMAIL}`;
  return `${name}, ${title}, ${PRIVACY_CONTACT_EMAIL}`;
}
