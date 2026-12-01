/**
 * Screen-reader pass. FEATURE_A11Y_PASS defaults off.
 * Punjabi, Tagalog, and Simplified Chinese already ship in the language packs.
 * This file adds the skip-link labels for those languages.
 */

export const A11Y_PASS_FLAG = "FEATURE_A11Y_PASS";

const SKIP: Record<string, string> = {
  en: "Skip to main content",
  fr: "Aller au contenu principal",
  zh: "跳到主要内容",
  yue: "跳去主要內容",
  pa: "ਮੁੱਖ ਸਮੱਗਰੀ ਤੇ ਜਾਓ",
  es: "Saltar al contenido principal",
  ar: "انتقل إلى المحتوى الرئيسي",
  tl: "Lumaktaw sa pangunahing nilalaman",
  it: "Vai al contenuto principale",
  de: "Zum Hauptinhalt springen",
  hi: "मुख्य सामग्री पर जाएँ",
  ta: "முதன்மை உள்ளடக்கத்திற்குச் செல்",
};

function flagOn(raw: string | undefined): boolean {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  return v === "1" || v === "true" || v === "on" || v === "yes";
}

export function a11yPassEnabled(env?: Record<string, string | undefined>): boolean {
  const bag = env ?? (typeof process !== "undefined" ? process.env : {});
  return flagOn(bag[A11Y_PASS_FLAG]) || flagOn(bag[`VITE_${A11Y_PASS_FLAG}`]);
}

export function skipLinkLabel(locale: string): string {
  return SKIP[locale] ?? SKIP.en;
}

/** Relative luminance contrast. WCAG 2.2 AA text needs 4.5. */
export function contrastRatio(foreground: string, background: string): number {
  const L1 = luminance(foreground);
  const L2 = luminance(background);
  const light = Math.max(L1, L2);
  const dark = Math.min(L1, L2);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(hex: string): number {
  const raw = hex.replace("#", "");
  const channels = [0, 2, 4].map((index) => {
    const value = parseInt(raw.slice(index, index + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export const A11Y_PAIRS = [
  { name: "text on background", fg: "#1c2438", bg: "#f6f3ee" },
  { name: "muted on surface", fg: "#5c6578", bg: "#fffcf8" },
  { name: "body on page", fg: "#141210", bg: "#f7f7f8" },
  { name: "secondary on page", fg: "#3c3832", bg: "#f7f7f8" },
  { name: "secondary on card", fg: "#514c46", bg: "#ffffff" },
  { name: "primary button", fg: "#ffffff", bg: "#1a3790" },
  { name: "dark body on page", fg: "#f4f1ea", bg: "#101218" },
  { name: "dark secondary on card", fg: "#c5cad6", bg: "#1c212c" },
  { name: "dark primary button", fg: "#0e1424", bg: "#8eabef" },
  { name: "dark primary link", fg: "#8eabef", bg: "#101218" },
] as const;
