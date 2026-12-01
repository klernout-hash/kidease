/**
 * N-67: things this device remembers about the person who was signed in.
 * Sign out drops them so the next person on a shared phone or tablet does
 * not see the last person's recently viewed daycares, their "pick up where
 * you left off" link, their searches or their saved search place and budget.
 *
 * Device settings (language, theme, text size) are not listed here. They
 * belong to the device, not the account.
 *
 * No app imports, so node tests load this file directly.
 */

export const ACCOUNT_SCOPED_LOCAL_KEYS = [
  "kidease-recent",
  "kidease-resume-path",
  "kidease-recent-searches",
  "kidease-search-memory",
  "kidease-origin",
  // N-25: "Hide for now" on the email-code banner belongs to the signed-in person.
  "ke.healthCodeBanner.hiddenFor",
] as const;

/** Cookie copies of account choices (the server render reads them). */
export const ACCOUNT_SCOPED_COOKIES = ["ke_hcb_hidden"] as const;

/** Lets open screens (for example the home "Recently viewed" row) refresh. */
export const ACCOUNT_SCOPED_CLEARED_EVENTS = ["kidease-recent"] as const;

export function clearAccountScopedStorage(storage?: Pick<Storage, "removeItem"> | null): void {
  let target = storage ?? null;
  if (!target) {
    if (typeof window === "undefined") return;
    try {
      target = window.localStorage;
    } catch {
      return;
    }
  }
  for (const key of ACCOUNT_SCOPED_LOCAL_KEYS) {
    try {
      target.removeItem(key);
    } catch {
      /* storage unavailable */
    }
  }
  if (typeof document !== "undefined") {
    for (const name of ACCOUNT_SCOPED_COOKIES) {
      try {
        document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
      } catch {
        /* cookies off */
      }
    }
  }
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
    for (const name of ACCOUNT_SCOPED_CLEARED_EVENTS) {
      try {
        window.dispatchEvent(new Event(name));
      } catch {
        /* old WebView without Event constructor */
      }
    }
  }
}
