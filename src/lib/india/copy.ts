/**
 * Words for the India screens only: Indian English (en-IN) and Kannada (kn-IN).
 * Pure; tested in scripts/india-copy.test.mjs.
 *
 * This is NOT part of the Canadian language system. It does not touch
 * copy-en.ts, copy-fr.ts or the eight packs in src/lib/i18n, and Kannada stays
 * a pending language on the Canadian site. A Canadian page never reads this
 * file and an India page never reads those.
 *
 * The Kannada text was written by the engineering assistant. No native speaker
 * has reviewed it. The playbook makes that review a launch requirement
 * ("native-language review of UI, system messages, notices and support").
 *
 * Rules for every line here:
 *  - plain words for a tired parent on a phone;
 *  - no legal text. Notice pages are the owner's and counsel's to write;
 *  - no promise of SMS, push, chat, payment or anything else that is off;
 *  - no field that asks about a child.
 */
import { resolveLanguage } from "../jurisdictions/resolve.ts";

export const INDIA_LOCALE_TAGS = ["en-IN", "kn-IN"] as const;
export type IndiaLocaleTag = (typeof INDIA_LOCALE_TAGS)[number];

/** The name of each language, written in that language. The same in both packs. */
export const INDIA_LANGUAGE_NAMES: Readonly<Record<IndiaLocaleTag, string>> = {
  "en-IN": "English",
  "kn-IN": "ಕನ್ನಡ",
};

const EN_IN = {
  // What KidEase is, why it helps, the one next step.
  brandLine: "KidEase helps families find childcare.",
  listTitle: "Daycares and preschools in {city}",
  listLead: "See verified centres and ask one for a tour.",
  pilotNote: "KidEase is in a pilot. For now it lists centres in {city} only.",
  testDataBanner: "Test data. These centres are not real.",
  languageLabel: "Language",

  // A centre on the list.
  verifiedBadge: "Verified",
  verifiedHelp: "KidEase checked this centre before listing it.",
  typeDaycare: "Daycare",
  typePreschool: "Preschool",
  pinLabel: "PIN code",
  askTour: "Ask for a tour",
  emptyList: "No centres are listed yet. Please check again soon.",

  // Before the first request.
  signInToAsk: "Sign in to ask for a tour.",
  signIn: "Sign in",
  confirmTitle: "Before you continue",
  confirmAdult: "I am an adult, and I am looking for childcare in {city}, India.",
  confirmButton: "Confirm",

  // The tour request form.
  formTitle: "Ask {centre} for a tour",
  formAdultOnly:
    "This form is for adults. Do not enter a child's name, age or any other detail about a child.",
  fieldName: "Your name",
  fieldPhone: "Mobile number",
  fieldPhoneHelp: "Ten digits. We add +91.",
  fieldEmail: "Email",
  fieldContactHelp:
    "Give a mobile number or an email. The centre uses it to reach you about your tour.",
  fieldDate: "Preferred date",
  fieldSlot: "Time of day",
  slotMorning: "Morning",
  slotAfternoon: "Afternoon",
  slotEvening: "Evening",
  noPayment: "You do not pay anything on KidEase to ask for a tour.",
  submitRequest: "Send request",

  // Form errors.
  errName: "Enter your own name, using letters only.",
  errContact: "Enter a mobile number or an email.",
  errPhone: "Enter a ten-digit Indian mobile number.",
  errEmail: "Enter a valid email address.",
  errDate: "Pick a date from tomorrow up to {days} days from now.",
  errSlot: "Pick a time of day.",
  errForm: "This form could not be sent as it is. Refresh the page and try again.",
  errAlreadyOpen: "You already have an open request with this centre.",
  errCentreNotListed: "This centre is not listed right now.",
  errGeneric: "Something went wrong. Please try again.",
  errAdult: "Tick the box to confirm you are an adult.",

  // After sending.
  sentTitle: "Request sent",
  sentBody: "{centre} can now see your request. The reply will show under My tour requests.",

  // A parent's own requests.
  myToursTitle: "My tour requests",
  myToursEmpty: "You have not asked for a tour yet.",
  browseCentres: "See centres",
  youAsked: "You asked for {date}, {slot}.",
  statusRequested: "Waiting for the centre",
  statusConfirmed: "Tour confirmed",
  statusDeclined: "The centre said no",
  statusNewTime: "The centre offered another time",
  statusCancelled: "You cancelled this request",
  replyProposed: "The centre offered {date}, {slot}.",
  cancelRequest: "Cancel request",

  // A centre's requests.
  deskTitle: "Tour requests for your centre",
  deskEmpty: "No tour requests yet.",
  deskAsked: "{name} asked for {date}, {slot}.",
  deskContact: "Contact",
  deskWaiting: "Waiting for your reply",
  deskCancelled: "The family cancelled this request",
  deskNoChildData: "Do not ask families for a child's details through KidEase.",
  replyConfirm: "Confirm tour",
  replyDecline: "Decline",
  replyPropose: "Offer another time",
  replySent: "Reply sent",
  replyNotAllowed: "This request can no longer be answered.",

  // When KidEase cannot help here.
  cityNotServedTitle: "KidEase is not in this city yet",
  cityNotServedBody: "For now KidEase lists centres in {city} only.",
  goToCity: "See centres in {city}",
  pausedTitle: "New tour requests are paused",
  pausedBody: "You cannot send a new request right now. Your earlier requests and help still work.",
  wrongMarketTitle: "This account is for KidEase Canada",
  wrongMarketBody:
    "India pages are not open to a Canadian account. Your account and your records have not changed.",
  goHome: "Go to KidEase Canada",

  // Link labels. The pages themselves are the owner's to write.
  linkTerms: "Terms",
  linkPrivacy: "Privacy",
  linkSupport: "Help",
  linkComplaints: "Complaints",
  linkUrgentSafety: "Urgent safety concern",

  // Places.
  cityBengaluru: "Bengaluru",
  cityPune: "Pune",
  cityChennai: "Chennai",
} as const;

export type IndiaCopyKey = keyof typeof EN_IN;

/** Engineering translation. Not reviewed by a native speaker. */
const KN_IN: Readonly<Record<IndiaCopyKey, string>> = {
  brandLine: "KidEase ಕುಟುಂಬಗಳಿಗೆ ಮಕ್ಕಳ ಆರೈಕೆ ಕೇಂದ್ರಗಳನ್ನು ಹುಡುಕಲು ಸಹಾಯ ಮಾಡುತ್ತದೆ.",
  listTitle: "{city}: ಡೇಕೇರ್ ಮತ್ತು ಪ್ರಿಸ್ಕೂಲ್‌ಗಳು",
  listLead: "ಪರಿಶೀಲಿಸಿದ ಕೇಂದ್ರಗಳನ್ನು ನೋಡಿ ಮತ್ತು ಭೇಟಿಗಾಗಿ ಕೇಳಿ.",
  pilotNote: "KidEase ಈಗ ಪ್ರಾಯೋಗಿಕ ಹಂತದಲ್ಲಿದೆ. ಸದ್ಯಕ್ಕೆ {city} ಕೇಂದ್ರಗಳು ಮಾತ್ರ ಪಟ್ಟಿಯಲ್ಲಿವೆ.",
  testDataBanner: "ಪರೀಕ್ಷಾ ಮಾಹಿತಿ. ಈ ಕೇಂದ್ರಗಳು ನಿಜವಾದವುಗಳಲ್ಲ.",
  languageLabel: "ಭಾಷೆ",

  verifiedBadge: "ಪರಿಶೀಲಿಸಲಾಗಿದೆ",
  verifiedHelp: "ಪಟ್ಟಿಗೆ ಸೇರಿಸುವ ಮೊದಲು KidEase ಈ ಕೇಂದ್ರವನ್ನು ಪರಿಶೀಲಿಸಿದೆ.",
  typeDaycare: "ಡೇಕೇರ್",
  typePreschool: "ಪ್ರಿಸ್ಕೂಲ್",
  pinLabel: "ಪಿನ್ ಕೋಡ್",
  askTour: "ಭೇಟಿಗಾಗಿ ಕೇಳಿ",
  emptyList: "ಇನ್ನೂ ಯಾವುದೇ ಕೇಂದ್ರಗಳು ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಸಮಯದ ನಂತರ ಮತ್ತೆ ನೋಡಿ.",

  signInToAsk: "ಭೇಟಿಗಾಗಿ ಕೇಳಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.",
  signIn: "ಸೈನ್ ಇನ್ ಮಾಡಿ",
  confirmTitle: "ಮುಂದುವರಿಯುವ ಮೊದಲು",
  confirmAdult: "ನಾನು ವಯಸ್ಕ ವ್ಯಕ್ತಿ. ನಾನು {city}, ಭಾರತದಲ್ಲಿ ಮಕ್ಕಳ ಆರೈಕೆಗಾಗಿ ಹುಡುಕುತ್ತಿದ್ದೇನೆ.",
  confirmButton: "ದೃಢೀಕರಿಸಿ",

  formTitle: "{centre}: ಭೇಟಿಗಾಗಿ ಕೇಳಿ",
  formAdultOnly:
    "ಈ ಫಾರ್ಮ್ ವಯಸ್ಕರಿಗಾಗಿ. ಮಗುವಿನ ಹೆಸರು, ವಯಸ್ಸು ಅಥವಾ ಮಗುವಿನ ಬಗ್ಗೆ ಬೇರೆ ಯಾವುದೇ ವಿವರವನ್ನು ನಮೂದಿಸಬೇಡಿ.",
  fieldName: "ನಿಮ್ಮ ಹೆಸರು",
  fieldPhone: "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ",
  fieldPhoneHelp: "ಹತ್ತು ಅಂಕಿಗಳು. +91 ಅನ್ನು ನಾವು ಸೇರಿಸುತ್ತೇವೆ.",
  fieldEmail: "ಇಮೇಲ್",
  fieldContactHelp:
    "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಅಥವಾ ಇಮೇಲ್ ನೀಡಿ. ನಿಮ್ಮ ಭೇಟಿಯ ಬಗ್ಗೆ ನಿಮ್ಮನ್ನು ಸಂಪರ್ಕಿಸಲು ಕೇಂದ್ರವು ಇದನ್ನು ಬಳಸುತ್ತದೆ.",
  fieldDate: "ನಿಮಗೆ ಅನುಕೂಲವಾದ ದಿನಾಂಕ",
  fieldSlot: "ದಿನದ ಸಮಯ",
  slotMorning: "ಬೆಳಿಗ್ಗೆ",
  slotAfternoon: "ಮಧ್ಯಾಹ್ನ",
  slotEvening: "ಸಂಜೆ",
  noPayment: "ಭೇಟಿಗಾಗಿ ಕೇಳಲು KidEase ನಲ್ಲಿ ನೀವು ಯಾವುದೇ ಹಣ ಪಾವತಿಸಬೇಕಾಗಿಲ್ಲ.",
  submitRequest: "ವಿನಂತಿ ಕಳುಹಿಸಿ",

  errName: "ನಿಮ್ಮ ಹೆಸರನ್ನು ನಮೂದಿಸಿ. ಅಕ್ಷರಗಳನ್ನು ಮಾತ್ರ ಬಳಸಿ.",
  errContact: "ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಅಥವಾ ಇಮೇಲ್ ನಮೂದಿಸಿ.",
  errPhone: "ಹತ್ತು ಅಂಕಿಗಳ ಭಾರತೀಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆಯನ್ನು ನಮೂದಿಸಿ.",
  errEmail: "ಸರಿಯಾದ ಇಮೇಲ್ ವಿಳಾಸವನ್ನು ನಮೂದಿಸಿ.",
  errDate: "ನಾಳೆಯಿಂದ ಮುಂದಿನ {days} ದಿನಗಳೊಳಗಿನ ಒಂದು ದಿನಾಂಕವನ್ನು ಆರಿಸಿ.",
  errSlot: "ದಿನದ ಸಮಯವನ್ನು ಆರಿಸಿ.",
  errForm: "ಈ ಫಾರ್ಮ್ ಅನ್ನು ಹೀಗೆ ಕಳುಹಿಸಲು ಆಗಲಿಲ್ಲ. ಪುಟವನ್ನು ರಿಫ್ರೆಶ್ ಮಾಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  errAlreadyOpen: "ಈ ಕೇಂದ್ರಕ್ಕೆ ನೀವು ಕಳುಹಿಸಿದ ಒಂದು ವಿನಂತಿ ಈಗಾಗಲೇ ತೆರೆದಿದೆ.",
  errCentreNotListed: "ಈ ಕೇಂದ್ರ ಸದ್ಯ ಪಟ್ಟಿಯಲ್ಲಿಲ್ಲ.",
  errGeneric: "ಏನೋ ತಪ್ಪಾಗಿದೆ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  errAdult: "ನೀವು ವಯಸ್ಕರು ಎಂದು ದೃಢೀಕರಿಸಲು ಚೌಕವನ್ನು ಗುರುತಿಸಿ.",

  sentTitle: "ವಿನಂತಿ ಕಳುಹಿಸಲಾಗಿದೆ",
  sentBody:
    "{centre} ಈಗ ನಿಮ್ಮ ವಿನಂತಿಯನ್ನು ನೋಡಬಹುದು. ಉತ್ತರವು ‘ನನ್ನ ಭೇಟಿ ವಿನಂತಿಗಳು’ ಪುಟದಲ್ಲಿ ಕಾಣಿಸುತ್ತದೆ.",

  myToursTitle: "ನನ್ನ ಭೇಟಿ ವಿನಂತಿಗಳು",
  myToursEmpty: "ನೀವು ಇನ್ನೂ ಯಾವುದೇ ಭೇಟಿಗಾಗಿ ಕೇಳಿಲ್ಲ.",
  browseCentres: "ಕೇಂದ್ರಗಳನ್ನು ನೋಡಿ",
  youAsked: "ನೀವು ಕೇಳಿದ್ದು: {date}, {slot}.",
  statusRequested: "ಕೇಂದ್ರದ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ",
  statusConfirmed: "ಭೇಟಿ ದೃಢಪಟ್ಟಿದೆ",
  statusDeclined: "ಕೇಂದ್ರವು ನಿರಾಕರಿಸಿದೆ",
  statusNewTime: "ಕೇಂದ್ರವು ಬೇರೆ ಸಮಯವನ್ನು ಸೂಚಿಸಿದೆ",
  statusCancelled: "ನೀವು ಈ ವಿನಂತಿಯನ್ನು ರದ್ದುಪಡಿಸಿದ್ದೀರಿ",
  replyProposed: "ಕೇಂದ್ರವು ಸೂಚಿಸಿದ್ದು: {date}, {slot}.",
  cancelRequest: "ವಿನಂತಿ ರದ್ದುಮಾಡಿ",

  deskTitle: "ನಿಮ್ಮ ಕೇಂದ್ರಕ್ಕೆ ಬಂದ ಭೇಟಿ ವಿನಂತಿಗಳು",
  deskEmpty: "ಇನ್ನೂ ಯಾವುದೇ ಭೇಟಿ ವಿನಂತಿಗಳಿಲ್ಲ.",
  deskAsked: "{name} ಕೇಳಿದ್ದು: {date}, {slot}.",
  deskContact: "ಸಂಪರ್ಕ",
  deskWaiting: "ನಿಮ್ಮ ಉತ್ತರಕ್ಕಾಗಿ ಕಾಯಲಾಗುತ್ತಿದೆ",
  deskCancelled: "ಕುಟುಂಬವು ಈ ವಿನಂತಿಯನ್ನು ರದ್ದುಪಡಿಸಿದೆ",
  deskNoChildData: "KidEase ಮೂಲಕ ಕುಟುಂಬಗಳಿಂದ ಮಗುವಿನ ವಿವರಗಳನ್ನು ಕೇಳಬೇಡಿ.",
  replyConfirm: "ಭೇಟಿಯನ್ನು ದೃಢೀಕರಿಸಿ",
  replyDecline: "ನಿರಾಕರಿಸಿ",
  replyPropose: "ಬೇರೆ ಸಮಯವನ್ನು ಸೂಚಿಸಿ",
  replySent: "ಉತ್ತರ ಕಳುಹಿಸಲಾಗಿದೆ",
  replyNotAllowed: "ಈ ವಿನಂತಿಗೆ ಇನ್ನು ಉತ್ತರಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.",

  cityNotServedTitle: "KidEase ಈ ನಗರದಲ್ಲಿ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ",
  cityNotServedBody: "ಸದ್ಯಕ್ಕೆ KidEase {city} ಕೇಂದ್ರಗಳನ್ನು ಮಾತ್ರ ಪಟ್ಟಿ ಮಾಡುತ್ತದೆ.",
  goToCity: "{city} ಕೇಂದ್ರಗಳನ್ನು ನೋಡಿ",
  pausedTitle: "ಹೊಸ ಭೇಟಿ ವಿನಂತಿಗಳನ್ನು ತಾತ್ಕಾಲಿಕವಾಗಿ ನಿಲ್ಲಿಸಲಾಗಿದೆ",
  pausedBody:
    "ಸದ್ಯ ಹೊಸ ವಿನಂತಿಯನ್ನು ಕಳುಹಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ. ನಿಮ್ಮ ಹಿಂದಿನ ವಿನಂತಿಗಳು ಮತ್ತು ಸಹಾಯ ಎಂದಿನಂತೆ ಲಭ್ಯವಿವೆ.",
  wrongMarketTitle: "ಈ ಖಾತೆ KidEase ಕೆನಡಾಕ್ಕೆ ಸೇರಿದೆ",
  wrongMarketBody:
    "ಕೆನಡಾ ಖಾತೆಗೆ ಭಾರತದ ಪುಟಗಳು ತೆರೆದಿಲ್ಲ. ನಿಮ್ಮ ಖಾತೆ ಮತ್ತು ನಿಮ್ಮ ದಾಖಲೆಗಳಲ್ಲಿ ಯಾವುದೇ ಬದಲಾವಣೆ ಆಗಿಲ್ಲ.",
  goHome: "KidEase ಕೆನಡಾಕ್ಕೆ ಹೋಗಿ",

  linkTerms: "ನಿಯಮಗಳು",
  linkPrivacy: "ಗೌಪ್ಯತೆ",
  linkSupport: "ಸಹಾಯ",
  linkComplaints: "ದೂರುಗಳು",
  linkUrgentSafety: "ತುರ್ತು ಸುರಕ್ಷತಾ ಕಾಳಜಿ",

  cityBengaluru: "ಬೆಂಗಳೂರು",
  cityPune: "ಪುಣೆ",
  cityChennai: "ಚೆನ್ನೈ",
};

export const INDIA_COPY: Readonly<Record<IndiaLocaleTag, Readonly<Record<IndiaCopyKey, string>>>> =
  {
    "en-IN": EN_IN,
    "kn-IN": KN_IN,
  };

export const INDIA_COPY_KEYS = Object.keys(EN_IN) as IndiaCopyKey[];

export function isIndiaLocaleTag(value: unknown): value is IndiaLocaleTag {
  return typeof value === "string" && (INDIA_LOCALE_TAGS as readonly string[]).includes(value);
}

export type IndiaLanguage = {
  tag: IndiaLocaleTag;
  /** "preference" when the person's own choice was used, otherwise the market default. */
  source: "preference" | "market-default";
};

/**
 * The language for an India screen. `preference` is the person's saved or
 * chosen language ("kn", "kn-IN", "en-IN", ...). Anything India does not offer,
 * French and Hindi included, reads Indian English. This picks words only: it
 * never picks a market, and the market is never read from the language.
 */
export function indiaLanguage(preference?: string | null): IndiaLanguage {
  const decision = resolveLanguage({ market: "IN", preference });
  if (decision.kind === "tag" && isIndiaLocaleTag(decision.tag)) {
    return { tag: decision.tag, source: decision.source };
  }
  return { tag: "en-IN", source: "market-default" };
}

export type IndiaCopyVars = Readonly<Record<string, string | number>>;

/** One line of India copy. A `{name}` with no value is left out, never shown raw. */
export function indiaText(tag: IndiaLocaleTag, key: IndiaCopyKey, vars?: IndiaCopyVars): string {
  const line = INDIA_COPY[tag][key] ?? EN_IN[key];
  return line.replace(/\{([a-z]+)\}/g, (_match, name: string) =>
    vars && Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : "",
  );
}

export type IndiaCopy = {
  tag: IndiaLocaleTag;
  source: IndiaLanguage["source"];
  /** Both India languages read left to right. */
  dir: "ltr";
  t: (key: IndiaCopyKey, vars?: IndiaCopyVars) => string;
};

/** Everything an India screen needs to write its words in the person's language. */
export function indiaCopy(preference?: string | null): IndiaCopy {
  const { tag, source } = indiaLanguage(preference);
  return { tag, source, dir: "ltr", t: (key, vars) => indiaText(tag, key, vars) };
}
