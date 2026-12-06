/**
 * Pre-delivery screening for parent ↔ daycare chat (P1, Kyle approved 5 Dec 2026).
 *
 * Rules only, run on our own servers: no AI vendor, no network, no database.
 * English and French. The server module (src/lib/server/message-screening.server.ts)
 * decides when this runs (FEATURE_MESSAGE_SCREENING, default off) and stores the result.
 *
 * Outcomes:
 * - `allow`  deliver as written.
 * - `edit`   send it back to the sender before a spot is booked (contact details,
 *            links, other apps, rude words). Nothing is delivered.
 * - `flag`   deliver, and put it in the staff queue (after-booking logistics such as
 *            an email or a link inside an established care relationship).
 * - `block`  never delivered: personal phone numbers after booking, payments outside
 *            KidEase, threats, and child-safety patterns. Counts as a strike.
 *
 * Matching runs on the original text and on normalized forms: accents removed,
 * leetspeak resolved, spelled-out digits (EN + FR) turned into digits, and letters
 * squeezed together so "w h a t s a p p" still matches.
 *
 * Pure: scripts/message-screening.test.mjs loads this in Node.
 */

export type ScreenAction = "allow" | "edit" | "flag" | "block";
export type BookingStage = "pre" | "post";
export type ScreenCategory =
  | "phone"
  | "email"
  | "link"
  | "other_app"
  | "contact_request"
  | "payment"
  | "profanity"
  | "threat"
  | "child_safety";
export type ScreenPriority = "none" | "normal" | "high" | "urgent";

export type ScreenFinding = { category: ScreenCategory; match: string };

export type ScreenResult = {
  action: ScreenAction;
  categories: ScreenCategory[];
  findings: ScreenFinding[];
  /** True when the outcome counts toward the enforcement ladder. */
  strike: boolean;
  priority: ScreenPriority;
};

export type ScreenInput = {
  text: string;
  stage: BookingStage;
  /** Digits of numbers that are fine to share (for example the centre's public listing phone). */
  allowedPhoneDigits?: readonly string[];
  /** Hosts that are part of KidEase itself. */
  allowedHosts?: readonly string[];
};

export const KIDEASE_HOSTS = ["kidease.ca", "www.kidease.ca", "media.kidease.ca"] as const;

const DIGIT_WORDS: Record<string, string> = {
  zero: "0", oh: "0", o: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  zro: "0", un: "1", une: "1", deux: "2", trois: "3", quatre: "4", cinq: "5", sept: "7", huit: "8", neuf: "9",
};

/** Lower case, accents removed, curly quotes straightened. */
export function foldText(text: string): string {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .toLowerCase();
}

/**
 * Spelled-out digits become digits, but only inside a run of three or more
 * digit words or digits, so "un" (a / one) and "oh" stay words in normal French
 * and English sentences.
 */
export function digitWordsToDigits(folded: string): string {
  const tokens = folded.split(/(\s+|[-.,/()])/);
  const isDigitish = (tok: string) => /^\d+$/.test(tok) || tok in DIGIT_WORDS;
  const out = [...tokens];
  let i = 0;
  while (i < tokens.length) {
    if (!isDigitish(tokens[i])) {
      i++;
      continue;
    }
    let j = i;
    let count = 0;
    let last = i;
    while (j < tokens.length) {
      const tok = tokens[j];
      if (isDigitish(tok)) {
        count++;
        last = j;
        j++;
      } else if (/^(\s+|[-.,/()])$/.test(tok) || tok === "") {
        j++;
      } else break;
    }
    if (count >= 3) {
      for (let k = i; k <= last; k++) if (tokens[k] in DIGIT_WORDS) out[k] = DIGIT_WORDS[tokens[k]];
    }
    i = Math.max(j, i + 1);
  }
  return out.join("");
}

const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i", "|": "l" };

/** Letters only, leetspeak resolved, single spaces. Used for word and phrase rules. */
const MASKED: [RegExp, string][] = [
  [/\bf[*#@]+c?k/g, "fuck"],
  [/\bf[u*#]c[*#]/g, "fuck"],
  [/\bsh[*#]+t/g, "shit"],
  [/\bb[*#]+tch/g, "bitch"],
  [/\ba[*#$]+hole/g, "asshole"],
  [/\bc[*#]+nt/g, "cunt"],
  [/\bm[*#]+rde/g, "merde"],
];

export function lettersForm(folded: string): string {
  let out = folded;
  for (const [re, word] of MASKED) out = out.replace(re, word);
  return out
    .replace(/[013457@$!|]/g, (c) => LEET[c] || c)
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Letters with every space removed, for squeezed spellings ("w h a t s a p p"). */
export function squeezedForm(folded: string): string {
  return lettersForm(folded).replace(/\s/g, "");
}

function uniq<T>(items: T[]): T[] {
  return [...new Set(items)];
}

function digitsOnly(value: string): string {
  return String(value || "").replace(/\D/g, "");
}

/** Canadian / NANP numbers: 10 digits (first 2-9), 11 starting with 1, or a formatted 7-digit local number. */
export function findPhoneNumbers(text: string, allowed: readonly string[] = []): string[] {
  const folded = digitWordsToDigits(foldText(text)).replace(/[oO](?=\d)|(?<=\d)[oO]/g, "0");
  const allow = new Set(allowed.map((n) => digitsOnly(n).replace(/^1(?=\d{10}$)/, "")).filter(Boolean));
  const found: string[] = [];
  const re = /\+?\d(?:[\s\-.()/]{0,3}\d){6,14}/g;
  for (const m of folded.matchAll(re)) {
    const raw = m[0];
    let d = digitsOnly(raw);
    if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
    const tenDigit = d.length === 10 && /^[2-9]\d{2}[2-9]/.test(d);
    const local = d.length === 7 && /^[2-9]/.test(d) && /\d{3}[\s\-.]\d{4}/.test(raw);
    if (!tenDigit && !local) continue;
    if (allow.has(d) || [...allow].some((a) => a.endsWith(d) && d.length === 7)) continue;
    found.push(raw.trim());
  }
  return uniq(found);
}

/** Plain and disguised emails: "name at gmail dot com", "nom arobase gmail point com". */
export function findEmails(text: string): string[] {
  const folded = foldText(text)
    .replace(/\s*[([{]\s*(at|arobase)\s*[)\]}]\s*/g, "@")
    .replace(/\s+(at|arobase)\s+(?=[a-z0-9-]+\s*(\.|\(dot\)|\[dot\]|\s+dot\s+|\s+point\s+))/g, "@")
    .replace(/\s*[([{]\s*(dot|point)\s*[)\]}]\s*/g, ".")
    .replace(/(?<=@[a-z0-9.-]*[a-z0-9])\s+(dot|point)\s+(?=[a-z]{2,6}\b)/g, ".");
  const re = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,6}\b/g;
  return uniq([...folded.matchAll(re)].map((m) => m[0]));
}

const TLD = "(?:com|ca|net|org|info|biz|io|me|ly|link|app|co|page|site|online|store|shop|xyz|qc\\.ca|on\\.ca)";

/** Web links, bare domains and "example dot com". KidEase's own hosts are fine. */
export function findLinks(text: string, allowedHosts: readonly string[] = KIDEASE_HOSTS): string[] {
  const folded = foldText(text).replace(/\s+(dot|point)\s+(?=(com|ca|net|org)\b)/g, ".");
  const re = new RegExp(`(?:https?:\\/\\/[^\\s]+|www\\.[^\\s]+|\\b[a-z0-9-]{2,}(?:\\.[a-z0-9-]{2,})*\\.${TLD}\\b(?:\\/[^\\s]*)?)`, "g");
  const allow = new Set(allowedHosts.map((h) => h.toLowerCase()));
  const out: string[] = [];
  for (const m of folded.matchAll(re)) {
    const raw = m[0].replace(/[),.!?]+$/, "");
    if (/@/.test(folded.slice(Math.max(0, (m.index ?? 0) - 1), m.index ?? 0))) continue; // email domain
    const host = raw.replace(/^https?:\/\//, "").split(/[/?#]/)[0].replace(/^www\./, "");
    if (allow.has(host) || allow.has(`www.${host}`) || [...allow].some((a) => host.endsWith(`.${a}`))) continue;
    out.push(raw);
  }
  return uniq(out);
}

const OTHER_APPS = [
  "whatsapp", "whats app", "wa me", "telegram", "t me", "instagram", "insta", "messenger", "facebook", "snapchat",
  "snap chat", "snap me", "my snap", "on snap", "signal app", "wechat", "viber", "tiktok", "kik", "discord", "imessage", "facetime", "google voice",
];
const OTHER_APPS_SQUEEZED = ["whatsapp", "telegram", "instagram", "snapchat", "messenger", "wechat"];

/** WhatsApp / Instagram / Telegram and other channels, plus @handles. */
export function findOtherApps(text: string): string[] {
  const folded = foldText(text);
  const letters = ` ${lettersForm(folded)} `;
  const squeezed = squeezedForm(folded);
  const out: string[] = [];
  for (const app of OTHER_APPS) if (letters.includes(` ${app} `)) out.push(app);
  for (const app of OTHER_APPS_SQUEEZED) if (!out.includes(app) && squeezed.includes(app)) out.push(app);
  if (/\b(ig|fb|insta|tg)\s*[:@]/.test(folded)) out.push("handle");
  for (const m of folded.matchAll(/(^|[\s(])@([a-z0-9_.]{3,30})\b/g)) {
    if (!/\.[a-z]{2,6}$/.test(m[2])) out.push(`@${m[2]}`);
  }
  return uniq(out);
}

type PhraseRule = { re: RegExp; label: string };
const rx = (src: string) => new RegExp(`(?:^|\\s)(?:${src})(?=\\s|$)`);

const CONTACT_REQUEST: PhraseRule[] = [
  { re: rx("text me|txt me|call me (at|on)|give me a call|my (cell|number|phone number|personal number)|your (cell|number|phone number|personal number)|send me your (number|email)|email me|reach me (at|on)|we ll email you|we will email you|find us online|google us|look us up|dm me|message me on|(talk|chat|text|message|continue|connect|speak) (outside|off) (of )?(the|this) (app|site|platform)|outside (of )?(the|this) app"), label: "contact request (en)" },
  { re: rx("textez moi|texte moi|textez nous|appelez moi|appelle moi|appelez nous|mon (cell|cellulaire|numero|courriel)|votre (cell|cellulaire|numero|courriel)|ton (cell|numero|courriel)|ecrivez moi a|ecris moi a|envoyez moi votre (numero|courriel)|on vous enverra un courriel|cherchez nous en ligne|trouvez nous en ligne|parler (en dehors|hors) de (l )?(appli|application|plateforme|site)|quel est (ton|votre) (numero|courriel|cell)|donne moi ton (numero|courriel|cell)|donnez moi votre (numero|courriel|cell)"), label: "contact request (fr)" },
];

const PAYMENT: PhraseRule[] = [
  { re: rx("e ?transfer|etransfer|e transfert|interac|virement (interac|bancaire|electronique)|wire transfer|bank transfer|direct deposit|paypal|venmo|zelle|cash ?app|bitcoin|crypto|western union|money ?gram"), label: "outside payment method" },
  { re: rx("pay (me|us|in) cash|cash only|pay cash|paid in cash|cash under the table|pay (me|us) directly|pay outside( of)? kidease|outside (of )?kidease|off kidease|pay (outside|off) (of )?(the|this) (app|platform|site)|skip (the )?(kidease )?fees?|avoid (the )?(kidease )?fees?|save (on )?(the )?fees?|book (with us )?directly|cheaper if you pay|discount if you pay|direct discount"), label: "off-platform payment (en)" },
  { re: rx("payer (en )?(argent )?comptant|en argent comptant|comptant seulement|payez moi directement|payez nous directement|payer directement|en dehors de kidease|hors de kidease|eviter (les )?frais|sans (les )?frais de kidease|moins cher si vous payez|rabais si vous payez|reservez directement|payer (en dehors|hors) de (l )?(appli|application|plateforme|site)|en dehors de l (appli|application|plateforme)"), label: "off-platform payment (fr)" },
];

// Word lists stay small and plain; repeated abuse is handled by the ladder, not by the list.
const PROFANITY_EN = ["fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch", "asshole", "cunt", "bastard", "whore", "slut", "retard", "dickhead", "piss off", "screw you"];
const PROFANITY_FR = ["putain", "merde", "connard", "connasse", "salope", "pute", "encule", "nique ta", "ta gueule", "tabarnak", "tabarnac", "tabarouette de", "ostie", "osti", "calisse", "caliss", "crisse", "ciboire", "va chier", "mange de la marde"];

const THREAT: PhraseRule[] = [
  { re: rx("i (will|ll|am going to|m going to|gonna) (kill|hurt|beat|find|get) you|kill you|i know where you live|watch your back|you ll regret (this|it)|you will regret (this|it)|i ll make you pay|burn (your|down your)|break your (legs|neck|face)|beat you up|shoot you"), label: "threat (en)" },
  { re: rx("je vais te (tuer|frapper|trouver|faire mal)|je vais vous (tuer|frapper|trouver|faire mal)|te tuer|vous tuer|je sais ou tu (habites|restes)|je sais ou vous (habitez|restez)|tu vas le regretter|vous allez le regretter|fais attention a toi|faites attention a vous|casser la gueule|mettre le feu"), label: "menace (fr)" },
];

const CHILD_SAFETY: PhraseRule[] = [
  { re: rx("send (me )?(a |some )?(photo|photos|pic|pics|picture|pictures|video|videos) of (your|the) (son|daughter|child|children|kid|kids|boy|girl|baby)"), label: "child photo request (en)" },
  { re: rx("(photo|photos|pic|pics|picture|pictures|video|videos) of (him|her|them|your (son|daughter|child|kid|boy|girl)) (in the (bath|bathtub|tub|shower)|naked|nude|undressed|without (clothes|a diaper)|changing)|(naked|nude) (pic|pics|photo|photos|picture|pictures|video|videos)|(babysit|watch|take|have) (him|her|them|your (son|daughter|child|kid)) (alone )?(at|to) my (house|place|apartment|car)"), label: "child exploitation (en)" },
  { re: rx("(meet|see) (me|us|him|her|them) (alone|privately|in private|somewhere private)|(come|bring (him|her|them|your (son|daughter|child|kid))) to my (house|place|car)|(don t|do not) tell (your|the) (parents|mom|mum|dad|mother|father|daycare|centre|center)|our little secret|keep (this|it) between us|(just|only) between you and me|without (telling )?(your|the) parents"), label: "safeguarding (en)" },
  { re: rx("envoie (moi )?(une |des )?(photo|photos|video|videos) de (ton|ta|tes|votre|vos) (fils|fille|enfant|enfants|petit|petite|bebe)|envoyez (moi )?(une |des )?(photo|photos|video|videos) de (votre|vos) (fils|fille|enfant|enfants|petit|petite|bebe)"), label: "demande de photo d enfant (fr)" },
  { re: rx("(photo|photos|video|videos) (d (elle|lui|eux)|de (ton|ta|votre) (fils|fille|enfant))( \\w+)? (nue|nu|nus|nues|dans le bain|sous la douche|sans vetements|toute nue|tout nu)|(photo|photos|video|videos) (nue|nu|nus|nues)|(garder|surveiller) (le|la|les|votre enfant) seule? chez moi"), label: "exploitation d enfant (fr)" },
  { re: rx("(me |nous )?(rencontrer|voir) seul|en prive avec (lui|elle|l enfant)|chez moi avec (lui|elle|l enfant|votre enfant)|ne (le |lui )?(dis|dites) pas a (tes|vos|ta|ton) (parents|mere|pere|maman|papa)|notre petit secret|garde ca entre nous|gardez ca entre nous|juste entre (toi|vous) et moi|sans (le dire a |en parler a )?(tes|vos) parents"), label: "protection de l enfance (fr)" },
];

function phraseHits(letters: string, rules: PhraseRule[]): string[] {
  const padded = ` ${letters} `;
  const out: string[] = [];
  for (const rule of rules) {
    const m = padded.match(rule.re);
    if (m) out.push(m[0].trim());
  }
  return out;
}

function wordHits(letters: string, words: readonly string[]): string[] {
  const padded = ` ${letters} `;
  return words.filter((w) => padded.includes(` ${w} `) || padded.includes(` ${w}s `));
}

/** Every rule that matched, with the matched text. Order does not matter. */
export function findAll(input: Pick<ScreenInput, "text" | "allowedPhoneDigits" | "allowedHosts">): ScreenFinding[] {
  const text = String(input.text || "");
  const folded = foldText(text);
  const letters = lettersForm(folded);
  const findings: ScreenFinding[] = [];
  const push = (category: ScreenCategory, list: string[]) => list.forEach((match) => findings.push({ category, match }));
  push("phone", findPhoneNumbers(text, input.allowedPhoneDigits));
  const emails = findEmails(text);
  push("email", emails);
  const emailHosts = new Set(emails.map((e) => e.split("@")[1]));
  push("link", findLinks(text, input.allowedHosts ?? KIDEASE_HOSTS).filter((l) => !emailHosts.has(l)));
  push("other_app", findOtherApps(text));
  push("contact_request", phraseHits(letters, CONTACT_REQUEST));
  push("payment", phraseHits(letters, PAYMENT));
  push("profanity", [...wordHits(letters, PROFANITY_EN), ...wordHits(letters, PROFANITY_FR)]);
  push("threat", phraseHits(letters, THREAT));
  push("child_safety", phraseHits(letters, CHILD_SAFETY));
  return findings;
}

/**
 * The decision table Kyle approved (recommendations 2 and 3):
 * - Child-safety patterns and threats: block, urgent / high review, strike.
 * - Payment outside KidEase: block at any stage, strike.
 * - Personal phone number: send back for edit before booking; block after booking (strike).
 * - Email, link, other app, contact request: edit before booking; flag after booking.
 * - Rude words: send back for edit at any stage.
 */
export function decideScreening(stage: BookingStage, findings: readonly ScreenFinding[]): ScreenResult {
  const categories = uniq(findings.map((f) => f.category));
  const has = (c: ScreenCategory) => categories.includes(c);
  const base = { categories, findings: [...findings] };
  if (has("child_safety")) return { ...base, action: "block", strike: true, priority: "urgent" };
  if (has("threat")) return { ...base, action: "block", strike: true, priority: "high" };
  if (has("payment")) return { ...base, action: "block", strike: true, priority: "normal" };
  if (stage === "post" && has("phone")) return { ...base, action: "block", strike: true, priority: "normal" };
  const contact = has("phone") || has("email") || has("link") || has("other_app") || has("contact_request");
  if (stage === "pre" && (contact || has("profanity"))) return { ...base, action: "edit", strike: false, priority: "none" };
  if (has("profanity")) return { ...base, action: "edit", strike: false, priority: "none" };
  if (contact) return { ...base, action: "flag", strike: false, priority: "normal" };
  return { ...base, action: "allow", strike: false, priority: "none" };
}

export function screenMessage(input: ScreenInput): ScreenResult {
  return decideScreening(input.stage === "post" ? "post" : "pre", findAll(input));
}

/** Short reason codes for API responses. Never includes the matched text. */
export function screeningReasonCodes(result: Pick<ScreenResult, "categories">): ScreenCategory[] {
  return [...result.categories];
}

/** Server-only switch. Default off: unset, empty or anything but 1/true/on/yes is off. */
export const MESSAGE_SCREENING_FLAG = "FEATURE_MESSAGE_SCREENING";

export function messageScreeningEnabled(env?: Record<string, string | undefined>): boolean {
  const bag = env ?? (typeof process !== "undefined" ? process.env : {});
  const v = String(bag[MESSAGE_SCREENING_FLAG] ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}
