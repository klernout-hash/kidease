/**
 * Buttons on a notification: Reply on a new message, Approve tour on a new
 * tour request (daycare side). Pure: scripts/native-feel.test.mjs covers it.
 *
 * No button acts silently. Reply opens the thread with the reply box
 * focused (?compose=1). Approve tour opens the thread on that tour card
 * (?tour=<id>), where the daycare taps Accept. Inline text reply from the
 * lock screen and one-tap approve need the native category handlers listed
 * in docs/native-feel.md (next store build).
 *
 * Web push (sw.js) shows the buttons today on Android Chrome and desktop.
 * APNs gets `aps.category` and FCM gets `data.category`; the apps show
 * buttons once the store build registers those categories.
 */

import { nativeFeelCopy } from "./native-feel-copy.ts";

export type NotificationActionCategory = "message" | "tour_request";
export type NotificationActionId = "reply" | "approve_tour" | "open";

export const APNS_CATEGORY_IDS: Record<NotificationActionCategory, string> = {
  message: "KE_MESSAGE",
  tour_request: "KE_TOUR_REQUEST",
};

const INBOX_THREAD = /^(?:\/fr)?\/inbox\/([^/?#]+)/;

function pathOf(url: string): { path: string; search: URLSearchParams } | null {
  const raw = String(url || "").trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw, "https://www.kidease.ca");
    return { path: parsed.pathname, search: parsed.searchParams };
  } catch {
    return null;
  }
}

/**
 * The caller's explicit category wins. Otherwise a link to one inbox thread
 * is a message. A tour request is never guessed from the link: only the
 * daycare-side tour alert passes it, so a parent never sees "Approve".
 */
export function notificationActionCategory(input: {
  url?: string | null;
  category?: NotificationActionCategory | null;
}): NotificationActionCategory | null {
  if (input.category === "message" || input.category === "tour_request") {
    if (input.category === "tour_request" && !pathOf(input.url || "")?.search.get("tour")) return "message";
    return input.category;
  }
  const parsed = pathOf(input.url || "");
  if (parsed && INBOX_THREAD.test(parsed.path)) return "message";
  return null;
}

export type NotificationButton = { action: NotificationActionId; title: string };

export function notificationButtons(category: NotificationActionCategory | null, locale = "en"): NotificationButton[] {
  if (!category) return [];
  const copy = nativeFeelCopy(locale);
  if (category === "tour_request") {
    return [
      { action: "approve_tour", title: copy.notifApproveTour },
      { action: "reply", title: copy.notifReply },
    ];
  }
  return [{ action: "reply", title: copy.notifReply }];
}

/** Where a tap on a button goes. Same-origin paths only. */
export function notificationActionUrl(url: string, action: string | null | undefined): string {
  const parsed = pathOf(url);
  if (!parsed || !parsed.path.startsWith("/")) return "/notifications";
  const search = new URLSearchParams(parsed.search);
  if (action === "reply" && INBOX_THREAD.test(parsed.path)) search.set("compose", "1");
  if (action === "approve_tour" && search.get("tour")) search.delete("compose");
  const query = search.toString();
  return `${parsed.path}${query ? `?${query}` : ""}`;
}

/** Extra APNs fields. `thread-id` groups a thread's alerts like Messages does. */
export function apnsActionFields(url: string, category: NotificationActionCategory | null): { category?: string; "thread-id"?: string } {
  if (!category) return {};
  const thread = INBOX_THREAD.exec(pathOf(url)?.path || "")?.[1];
  return {
    category: APNS_CATEGORY_IDS[category],
    ...(thread ? { "thread-id": thread.slice(0, 64) } : {}),
  };
}

/** Extra FCM data (strings only, per FCM). The Android handler reads these. */
export function fcmActionData(category: NotificationActionCategory | null, locale = "en"): Record<string, string> {
  if (!category) return {};
  return {
    category: APNS_CATEGORY_IDS[category],
    actions: JSON.stringify(notificationButtons(category, locale)),
  };
}

/** Web push payload fields read by public/sw.js. */
export function webPushActionFields(category: NotificationActionCategory | null, locale = "en"): { actions?: NotificationButton[] } {
  if (!category) return {};
  return { actions: notificationButtons(category, locale) };
}
