/**
 * One header on every page of the website (a laptop or desktop with a mouse, 1024px and
 * wider). Kyle approved, 4 Dec 2026:
 * - Visitor: logo, For daycares, the menu pill.
 * - Parent: logo, bell, the menu pill. No tab links.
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
  | "search"
  | "appearance"
  | "accessibility"
  | "guides"
  | "tour"
  | "terms"
  | "privacy"
  | "alerts"
  | "requests"
  | "tour-calendar"
  | "waitlists"
  | "daily-care"
  | "centre-tools"
  | "children"
  | "family"
  | "documents"
  | "stories"
  | "notifications"
  | "payments"
  | "pay"
  | "resources"
  | "blocked"
  | "legal"
  | "delete-account"
  | "profile-card"
  | "hours-spots"
  | "badges"
  | "inspection-sync"
  | "subsidy"
  | "sep";

/** One column block of the laptop menu panel (Kyle approved, 5 Dec 2026). */
export type AccountMenuGroupId =
  | "find-care"
  | "your-care"
  | "your-family"
  | "settings"
  | "help"
  | "legal"
  | "your-centre"
  | "compliance"
  | "account";
export type AccountMenuCard = "sign-in" | "profile" | "claim" | "see-as-parent";
export type AccountMenuPanel = {
  /** Columns the groups flow into on a laptop: a visitor's short list needs two. */
  columns: 2 | 3;
  /** Cards across the top of the panel, left to right. */
  cards: readonly AccountMenuCard[];
  /** Groups in reading order. The panel flows them down three columns. */
  groups: readonly { id: AccountMenuGroupId; rows: readonly AccountMenuMarker[] }[];
  /** Quiet rows at the foot: Sign out, Delete account. */
  footer: readonly AccountMenuMarker[];
};

/**
 * The grouped "Menu" panel a laptop opens from the menu pill, for a visitor and a parent.
 * Phones and tablets keep their own Menu page. Blocked list is left out for a visitor:
 * there is nobody to block until they sign in. No Upgrade or My plan row.
 */
export function accountMenuPanel(account: WebsiteHeaderAccount): AccountMenuPanel | null {
  switch (account) {
    case "visitor":
      return {
        columns: 2,
        cards: ["sign-in", "claim"],
        groups: [
          { id: "find-care", rows: ["search", "saved"] },
          { id: "settings", rows: ["language", "appearance", "accessibility"] },
          { id: "help", rows: ["help", "guides", "tour"] },
          { id: "legal", rows: ["terms", "privacy"] },
        ],
        footer: [],
      };
    case "parent":
      return {
        columns: 3,
        cards: ["profile", "claim"],
        groups: [
          { id: "find-care", rows: ["search", "saved", "alerts"] },
          { id: "your-care", rows: ["messages", "tours", "tour-calendar", "waitlists", "daily-care", "centre-tools"] },
          { id: "your-family", rows: ["children", "family", "documents", "stories"] },
          { id: "settings", rows: ["account", "notifications", "payments", "pay", "language"] },
          { id: "help", rows: ["help", "guides", "resources", "blocked"] },
          { id: "legal", rows: ["legal"] },
        ],
        footer: ["sign-out", "delete-account"],
      };
    case "daycare":
      return {
        columns: 3,
        cards: ["profile", "see-as-parent"],
        groups: [
          { id: "your-centre", rows: ["hours-spots", "team", "licence-documents", "badges", "earnings"] },
          { id: "compliance", rows: ["inspection-sync", "subsidy"] },
          { id: "account", rows: ["account", "notifications", "language", "help", "legal"] },
        ],
        footer: ["sign-out", "delete-account"],
      };
    default:
      return null;
  }
}

const CARD_MARKERS: Record<AccountMenuCard, readonly AccountMenuMarker[]> = {
  "sign-in": ["sign-in", "create-account"],
  profile: ["profile"],
  claim: ["claim"],
  "see-as-parent": ["see-as-parent"],
};

/**
 * The menu pill's list, in order, for each account. "sep" is a divider line. Rows whose page
 * the person cannot open (a daycare without Earnings, say) are left out by the pill itself.
 * Everything a tab used to reach on the website is in this list or in the daycare tabs.
 */
export function accountMenuPlan(account: WebsiteHeaderAccount): readonly AccountMenuMarker[] {
  const panel = accountMenuPanel(account);
  if (panel) return [...panel.cards.flatMap((card) => CARD_MARKERS[card]), ...panel.groups.flatMap((group) => group.rows), ...panel.footer];
  switch (account) {
    case "visitor":
    case "parent":
      return [];
    case "daycare":
      return [];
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
