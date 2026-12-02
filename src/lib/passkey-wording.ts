/**
 * Passkey sign-in uses the phone's own unlock. Name it the way the platform
 * does: Face ID / Touch ID on Apple, fingerprint or face unlock on Android, and
 * a plain "fingerprint or face" elsewhere. Copy strings carry {biometric}.
 */
export type BiometricPlatform = "apple" | "android" | "other";

const APPLE_STORES = new Set(["apple"]);
const ANDROID_STORES = new Set(["google", "samsung", "huawei", "amazon"]);

export function biometricPlatform(storeChannel: string, userAgent = ""): BiometricPlatform {
  if (APPLE_STORES.has(storeChannel)) return "apple";
  if (ANDROID_STORES.has(storeChannel)) return "android";
  if (/Android/i.test(userAgent)) return "android";
  if (/iPhone|iPad|iPod|Macintosh/i.test(userAgent)) return "apple";
  return "other";
}

export const BIOMETRIC_KEY = {
  apple: "passkeyBiometricApple",
  android: "passkeyBiometricAndroid",
  other: "passkeyBiometricOther",
} as const;

/** Fill {biometric}. A name that opens the sentence gets a capital letter. */
export function withBiometric(text: string, name: string): string {
  if (!text.includes("{biometric}")) return text;
  const filled = text.replace("{biometric}", name);
  if (text.startsWith("{biometric}") && name) return filled.charAt(0).toLocaleUpperCase() + filled.slice(1);
  return filled;
}
