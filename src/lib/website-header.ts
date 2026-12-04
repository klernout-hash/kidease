/**
 * One header on every page of the website (a laptop or desktop with a mouse, 1024px and
 * wider). Kyle approved, 4 Dec 2026:
 * - Visitor: logo, search where the page has it, For daycares, the menu pill.
 * - Parent: logo, search, bell, the menu pill. No tab links.
 * - Daycare: logo, four centred tabs (Today, Calendar, Listings, Messages), bell, the menu pill.
 * - Centre staff, admin, support and government: logo, bell, the menu pill. Their links live
 *   in the pill's list.
 * Phones and tablets keep their bottom tab bar. This file has no imports, so the tests
 * read the same plan the header draws.
 */

export type WebsiteHeaderAccount = "visitor" | "parent" | "daycare" | "staff" | "admin" | "government";

export const DAYCARE_HEADER_TABS = ["today", "calendar", "listings", "messages"] as const;
export type DaycareHeaderTab = (typeof DAYCARE_HEADER_TABS)[number];

/** Every tab marker the bottom bar can draw (app-tab-bar.tsx). */
export const BOTTOM_BAR_TABS = [
  "explore",
  "saved",
  "bookings",
  "messages",
  "me",
  "profile",
  "today",
  "calendar",
  "listings",
  "room",
  "menu",
  "overview",
  "queue",
  "centres",
  "users",
  "inspections",
  "reports",
] as const;

/** The tab links the website header shows for this account: four for a daycare, none for anyone else. */
export function websiteHeaderTabs(account: WebsiteHeaderAccount): readonly DaycareHeaderTab[] {
  return account === "daycare" ? DAYCARE_HEADER_TABS : [];
}

/** Which account a bottom bar belongs to. `staffDesk` is a centre staff or read-only member. */
export function websiteHeaderAccount(barKind: string | null | undefined, staffDesk: boolean): WebsiteHeaderAccount {
  if (barKind === "daycare") return staffDesk ? "staff" : "daycare";
  if (barKind === "parent") return "parent";
  if (barKind === "admin") return "admin";
  if (barKind === "government") return "government";
  return "visitor";
}

export type AccountMenuMarker =
  | "sign-in"
  | "create-account"
  | "claim"
  | "help"
  | "language"
  | "messages"
  | "tours"
  | "saved"
  | "profile"
  | "account"
  | "sign-out"
  | "team"
  | "licence-documents"
  | "earnings"
  | "see-as-parent"
  | "today"
  | "room"
  | "overview"
  | "queue"
  | "centres"
  | "users"
  | "inspections"
  | "reports"
  | "menu"
  | "sep";

/**
 * The menu pill's list, in order, for each account. "sep" is a divider line. Rows whose page
 * the person cannot open (a daycare without Earnings, say) are left out by the pill itself.
 * Everything a tab used to reach on the website is in this list or in the daycare tabs.
 */
export function accountMenuPlan(account: WebsiteHeaderAccount): readonly AccountMenuMarker[] {
  switch (account) {
    case "visitor":
      return ["sign-in", "create-account", "sep", "claim", "help", "language"];
    case "parent":
      return ["messages", "tours", "saved", "sep", "profile", "account", "claim", "sep", "help", "sign-out"];
    case "daycare":
      return ["team", "licence-documents", "earnings", "sep", "see-as-parent", "account", "sep", "help", "sign-out"];
    case "staff":
      return ["today", "room", "messages", "sep", "menu", "account", "sep", "help", "sign-out"];
    case "admin":
      return ["overview", "queue", "centres", "users", "sep", "menu", "account", "sep", "help", "sign-out"];
    case "government":
      return ["overview", "centres", "inspections", "reports", "sep", "menu", "account", "sep", "help", "sign-out"];
  }
}

/** Rows that carry an unread count in the list. The pill shows a dot when any of them is above 0. */
export function accountMenuUnreadRows(account: WebsiteHeaderAccount): readonly AccountMenuMarker[] {
  if (account === "parent") return ["messages", "tours"];
  if (account === "staff") return ["messages"];
  return [];
}
