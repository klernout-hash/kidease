import type { CopyKey } from "./copy.ts";
import { toolsForBillAccess } from "./centre-tools.ts";
import { navGrantAllows, staffDeskBlocked, type StaffGrants } from "./staff-permissions.ts";
import type { ParentUrlTab } from "./parent-tab.ts";
import { CENTRE_TOOLS } from "./centre-tools.ts";
import { frenchPath, isFrenchDeskPath, isFrPath, stripLocalePrefix } from "./locale-path.ts";

export type DeskId = "admin" | "support" | "daycare" | "parent";

/** Phone tabs: Today, Requests, Listings, Messages, Account. */
export const DAYCARE_PRIMARY_NAV_IDS = ["today", "requests", "listings", "messages", "account"] as const;
export type DaycarePrimaryNavId = (typeof DAYCARE_PRIMARY_NAV_IDS)[number];

/** Phone tabs: Search, Saved, Requests, Messages, Account. */
export const PARENT_PRIMARY_NAV_IDS = ["search", "saved", "bookings", "messages", "account"] as const;
export type ParentPrimaryNavId = (typeof PARENT_PRIMARY_NAV_IDS)[number];

const PHONE_PRIMARY_NAV: Partial<Record<DeskId, readonly string[]>> = {
  daycare: DAYCARE_PRIMARY_NAV_IDS,
  parent: PARENT_PRIMARY_NAV_IDS,
};

export type DeskIcon = "credit-card";

export type DeskItem = {
  id: string;
  label: string;
  hint?: string;
  labelKey?: CopyKey;
  hintKey?: CopyKey;
  href?: string;
  search?: Record<string, string>;
  icon?: DeskIcon;
  /** Hidden on the production site. Stays available in local and preview builds. */
  devOnly?: boolean;
};

/** Swap these labels anytime. Ids stay stable. */
export const DESK_NAV: Record<DeskId, DeskItem[]> = {
  admin: [
    { id: "queue", label: "Home", hint: "Waiting on you", labelKey: "adminNavHome", hintKey: "adminNavHomeHint" },
    { id: "incomplete", label: "Needs complete", hint: "Partial provider listings", labelKey: "adminIncompleteNav", hintKey: "adminIncompleteNavHint" },
    { id: "winnipeg", label: "Winnipeg gaps", hint: "Ages, fees, real photos", labelKey: "adminWinnipegNav", hintKey: "adminWinnipegNavHint" },
    { id: "verify", label: "Licence and photos", hint: "Review uploads", labelKey: "adminNavVerify", hintKey: "adminNavVerifyHint" },
    { id: "daycares", label: "Daycares", hint: "By province", labelKey: "adminNavDaycares", hintKey: "adminNavDaycaresHint" },
    { id: "trust", label: "Registries", hint: "Licensing bodies and parent reports", labelKey: "adminNavRegistries", hintKey: "adminNavRegistriesHint" },
    { id: "screening", label: "Screening", hint: "Document review", labelKey: "adminNavScreening", hintKey: "adminNavScreeningHint" },
    { id: "documents", label: "Documents", hint: "Checklist and score", labelKey: "adminNavDocuments", hintKey: "adminNavDocumentsHint" },
    { id: "mail", label: "Messages", hint: "Mail", labelKey: "adminNavMail", hintKey: "adminNavMailHint" },
    { id: "contracts", label: "Contracts", hint: "Provider agreement + enrolment packs", labelKey: "adminNavContracts", hintKey: "adminNavContractsHint" },
    { id: "money", label: "Bills", hint: "Parent bills and fees", labelKey: "adminNavBills", hintKey: "adminNavBillsHint" },
    { id: "people", label: "Users", hint: "Parents and daycare accounts. Role, created date, and linked daycare", labelKey: "adminNavPeople", hintKey: "adminNavPeopleHint", href: "/admin", search: { tab: "people" } },
    { id: "government", label: "Government users", hint: "Invite or revoke", labelKey: "adminNavGovernment", hintKey: "adminNavGovernmentHint", href: "/admin/government" },
    { id: "activity", label: "Activity", hint: "Platform log", labelKey: "adminNavActivity", hintKey: "adminNavActivityHint" },
    { id: "reviews", label: "Reviews", hint: "Publish or hide gated parent reviews", labelKey: "adminNavReviews", hintKey: "adminNavReviewsHint" },
    { id: "chat", label: "Chat lab", hint: "Scaffold only", href: "/admin-chat", devOnly: true },
    { id: "ranking", label: "Demand and supply", hint: "Searches vs openings", labelKey: "adminNavRanking", hintKey: "adminNavRankingHint", href: "/admin-ranking" },
    { id: "truth", label: "Listing changes", hint: "Approve each change", labelKey: "adminTruthTitle", hintKey: "adminNavTruthHint", href: "/admin-truth" },
    { id: "spam", label: "Spam and fraud", hint: "High scores only", labelKey: "adminSpamTitle", hintKey: "adminNavSpamHint", href: "/admin-spam" },
    { id: "trust-queue", label: "Trust queue", hint: "Reports and identity", labelKey: "adminNavTrustQueue", hintKey: "adminNavTrustQueueHint", href: "/admin-trust" },
    { id: "triage", label: "Support drafts", hint: "Drafts are not sent", labelKey: "adminTriageTitle", hintKey: "adminNavTriageHint", href: "/admin-triage" },
    { id: "vacancies", label: "Provincial openings", hint: "Manitoba and New Brunswick", labelKey: "adminNavVacancies", hintKey: "adminNavVacanciesHint", href: "/admin-vacancies" },
    { id: "qc-home", label: "Quebec home daycares", hint: "Correction and removal requests", labelKey: "adminNavQcHome", hintKey: "adminNavQcHomeHint", href: "/admin-qc-home" },
    { id: "hidden-listings", label: "Hidden listings", hint: "Closed, duplicate or non-registry rows", href: "/admin-listing-suppressions" },
    { id: "ai", label: "AI usage", hint: "Calls, cost, failures", labelKey: "adminNavAi", hintKey: "adminNavAiHint", href: "/admin-ai" },
    { id: "features", label: "Features", hint: "On, off, or a split", labelKey: "adminNavFeatures", hintKey: "adminNavFeaturesHint", href: "/admin/features" },
    { id: "outbound", label: "Outbound safety", hint: "Switches, daily limits, test mode", labelKey: "adminNavOutbound", hintKey: "adminNavOutboundHint", href: "/admin/outbound" },
    { id: "demo", label: "Demo workspace", hint: "Load or reset client demo data", labelKey: "adminNavDemo", hintKey: "adminNavDemoHint", href: "/admin/demo" },
    // Admin desk test #35: these three already live on the Daycares tab. Kyle only (admin desk guard).
    { id: "site-tools", label: "Site tools", hint: "QA listings toggle, site health, location checker", href: "/admin", search: { tab: "daycares", stat: "all" } },
    { id: "email-health", label: "Email health", hint: "Bounces and suppressed addresses", labelKey: "adminNavEmailHealth", href: "/admin-email-health" },
    { id: "connect", label: "Payments and payouts", hint: "Connect accounts, payouts, and charges", labelKey: "adminNavConnect", hintKey: "adminNavConnectHint", href: "/admin", search: { tab: "payouts" } },
    { id: "quickbooks", label: "QuickBooks", hint: "Saved for one centre at a time", labelKey: "adminNavQuickBooks", href: "/provider", search: { desk: "money" } },
    { id: "payroll", label: "Payroll", hint: "Centre tool, not a platform payroll", labelKey: "adminNavPayroll", href: "/provider", search: { desk: "tools" } },
    { id: "subsidy-tool", label: "Subsidy", hint: "Centre billing tool", labelKey: "adminNavSubsidy", href: "/provider", search: { desk: "tools" } },
    { id: "support", label: "Support", hint: "Cases and refunds", labelKey: "adminNavSupport", hintKey: "adminNavSupportHint", href: "/support" },
    { id: "support-inbox", label: "Support inbox", hint: "Live chats from parents and daycares", labelKey: "adminNavSupportInbox", hintKey: "adminNavSupportInboxHint", href: "/admin-support" },
    { id: "profile", label: "Profile", labelKey: "profile", href: "/account", search: { tab: "profile", section: "profile", desk: "admin" } },
    { id: "appearance", label: "Appearance", labelKey: "appearance", href: "/account", search: { tab: "profile", section: "appearance", desk: "admin" } },
    { id: "delete", label: "Delete account", labelKey: "deleteAccount", href: "/account", search: { tab: "profile", section: "delete", desk: "admin" } },
    { id: "notify-prefs", label: "Notification preferences", labelKey: "notificationPrefs", href: "/account", search: { tab: "profile", section: "alerts", desk: "admin" } },
    { id: "security", label: "Login and security", labelKey: "loginSecurity", href: "/account", search: { tab: "profile", section: "security", desk: "admin" } },
    { id: "email-sms", label: "Email and SMS", labelKey: "emailAndSms", href: "/account", search: { tab: "profile", section: "email-sms", desk: "admin" } },
    { id: "account", label: "Account", hint: "Profile and preferences", labelKey: "account", hintKey: "adminNavAccountHint", href: "/account", search: { tab: "profile", desk: "admin" } },
  ],
  support: [
    { id: "inbox", label: "Inbox", hint: "Open cases", labelKey: "adminNavInbox", hintKey: "adminNavInboxHint", href: "/support" },
    { id: "support-inbox", label: "Support inbox", hint: "Live chats", labelKey: "adminNavSupportInbox", hintKey: "adminNavSupportInboxHint", href: "/admin-support" },
    { id: "new", label: "New case", hint: "Open a case", labelKey: "adminNavNewCase", hintKey: "adminNavNewCaseHint" },
    { id: "account", label: "Account", hint: "Profile and preferences", labelKey: "account", hintKey: "adminNavAccountHint", href: "/account", search: { tab: "profile", desk: "support" } },
    { id: "delete", label: "Delete account", labelKey: "deleteAccount", href: "/account", search: { tab: "profile", section: "delete", desk: "support" } },
  ],
  daycare: [
    { id: "today", label: "Today", hint: "What needs you now", labelKey: "todayHome", hintKey: "deskNavTodayHint", href: "/provider", search: { desk: "today" } },
    { id: "messages", label: "Messages", hint: "Parent inquiries + tours", labelKey: "messages", hintKey: "deskNavMessagesHint", href: "/inbox", search: { view: "centre" } },
    { id: "tours", label: "Tour times", hint: "When families can visit", labelKey: "tourTimes", hintKey: "deskNavToursHint", href: "/provider", search: { desk: "tours" } },
    { id: "calendar", label: "Calendar", hint: "Open spots by day", labelKey: "navCalendar", hintKey: "deskNavCalendarHint", href: "/provider", search: { desk: "calendar" } },
    { id: "listings", label: "Listings", hint: "Spots, photos, fees", labelKey: "deskNavListings", hintKey: "deskNavListingsHint", href: "/provider", search: { desk: "listings" } },
    { id: "insights", label: "Insights", hint: "Views, tours, and spots", labelKey: "deskNavInsights", hintKey: "deskNavInsightsHint", href: "/provider", search: { desk: "insights" } },
    { id: "top-rated", label: "Badges", hint: "Your tier, progress, and what is missing", labelKey: "badgesNav", hintKey: "deskNavBadgesHint", href: "/provider", search: { desk: "top-rated" } },
    { id: "requests", label: "Requests", hint: "Tours, waitlist, and spots", labelKey: "navRequestsShort", hintKey: "deskNavRequestsHint", href: "/provider", search: { desk: "requests" } },
    { id: "leads", label: "Families", hint: "Which step each family is on", labelKey: "leadTrackerNav", hintKey: "leadTrackerNavHint", href: "/provider/leads" },
    { id: "employees", label: "Employees", hint: "Add an employee", labelKey: "employeesTitle", hintKey: "deskNavEmployeesHint", href: "/provider", search: { desk: "employees" } },
    { id: "screening", label: "Screening", hint: "Required documents", labelKey: "listingCoachOpenScreening", hintKey: "deskNavScreeningHint", href: "/provider", search: { desk: "screening" } },
    { id: "learning", label: "Learning", hint: "Goals, stories, and plans", labelKey: "learningNav", hintKey: "learningNavHint", href: "/provider", search: { desk: "learning" } },
    { id: "hours", label: "Hours", hint: "Clock in and clock out", labelKey: "staffHoursNav", hintKey: "staffHoursNavHint", href: "/provider", search: { desk: "hours" } },
    { id: "shift", label: "My shift", hint: "Check in and check out", labelKey: "navMyShift", href: "/provider", search: { desk: "shift" } },
    { id: "pay", label: "Pay day", hint: "Pay your staff", labelKey: "navPayDay", href: "/provider", search: { desk: "pay" } },
    { id: "books", label: "Books", hint: "Money in and money out", labelKey: "navBooks", href: "/provider", search: { desk: "books" } },
    { id: "tools", label: "Centre tools", hint: "Menus, checklists, billing helpers", labelKey: "centreToolsNav", hintKey: "centreToolsNavHint", href: "/provider", search: { desk: "tools" } },
    { id: "centre-care", label: "Care", hint: "Check-in, logs, and family files", labelKey: "dailyCare", hintKey: "dailyCareHint", href: "/provider", search: { desk: "care" } },
    { id: "money", label: "Earnings", hint: "Payouts, invoices, and payment history", labelKey: "deskNavMoney", hintKey: "deskNavMoneyHint", href: "/provider", search: { desk: "money" } },
    { id: "inspection-sync", label: "Inspection sync", labelKey: "navInspectionSync", href: "/provider/inspection-sync" },
    { id: "subsidy", label: "Subsidy", labelKey: "navProviderSubsidy", href: "/provider/subsidy" },
    { id: "licence", label: "Licence", hint: "Trust checklist + photo", labelKey: "listingCoachOpenLicence", hintKey: "deskNavLicenceHint", href: "/provider", search: { desk: "licence" } },
    { id: "centre-documents", label: "Documents", hint: "Insurance, policies, and handbook", labelKey: "deskNavDocuments", hintKey: "deskNavDocumentsHint", href: "/provider", search: { desk: "documents" } },
    { id: "contract", label: "Contract", hint: "Agreement + enrolment packs", labelKey: "deskNavContract", hintKey: "deskNavContractHint", href: "/provider", search: { desk: "contract" } },
    { id: "promote", label: "Promote", hint: "Promote and add-ons", labelKey: "deskNavPromote", hintKey: "deskNavPromoteHint", href: "/provider", search: { desk: "promote" } },
    { id: "post-job", label: "Post a daycare job", labelKey: "postDaycareJob", href: "/jobs/post" },
    { id: "subscription", label: "Upgrade", hint: "Pro, Network, and add-ons", labelKey: "deskNavSubscription", hintKey: "deskNavSubscriptionHint", icon: "credit-card", href: "/provider/subscription" },
    { id: "profile", label: "Profile", labelKey: "profile", href: "/account", search: { tab: "profile", section: "profile", desk: "director" } },
    { id: "appearance", label: "Appearance", labelKey: "appearance", href: "/account", search: { tab: "profile", section: "appearance", desk: "director" } },
    { id: "delete", label: "Delete account", labelKey: "deleteAccount", href: "/account", search: { tab: "profile", section: "delete", desk: "director" } },
    { id: "notify-prefs", label: "Notification preferences", labelKey: "notificationPrefs", href: "/account", search: { tab: "profile", section: "alerts", desk: "director" } },
    { id: "security", label: "Login and security", labelKey: "loginSecurity", href: "/account", search: { tab: "profile", section: "security", desk: "director" } },
    { id: "email-sms", label: "Email and SMS", labelKey: "emailAndSms", href: "/account", search: { tab: "profile", section: "email-sms", desk: "director" } },
    { id: "claim", label: "Claim a centre", labelKey: "deskNavClaim", href: "/claim" },
    { id: "add", label: "Add a new Daycare listing", hint: "Another location", labelKey: "deskNavAddListing", hintKey: "deskNavAddListingHint" },
    { id: "account", label: "Account", hint: "Sign-in and preferences", labelKey: "account", hintKey: "deskNavAccountHint", href: "/account", search: { tab: "profile", desk: "director" } },
  ],
  parent: [
    { id: "explore", label: "Home", hint: "Matches near you", labelKey: "exploreForYou", hintKey: "deskNavForYouHint", href: "/parent", search: { tab: "explore" } },
    { id: "care", label: "Daily care", hint: "Presence, journal, meds, rooms", labelKey: "dailyCare", hintKey: "dailyCareHint", href: "/parent", search: { tab: "care" } },
    { id: "children", label: "Children", hint: "Up to 4 profiles", labelKey: "children", hintKey: "childrenLimit", href: "/parent", search: { tab: "children" } },
    { id: "family", label: "Share family", hint: "Another parent, their own login", labelKey: "shareFamilyNav", hintKey: "shareFamilyNavHint", href: "/parent", search: { tab: "family" } },
    { id: "bookings", label: "Requests", hint: "Tours, waitlist, and spots", labelKey: "navRequestsShort", hintKey: "deskNavBookingsHint", href: "/parent", search: { tab: "enrolled" } },
    { id: "waitlists", label: "Waitlists", hint: "Your spot requests", labelKey: "navWaitlists", hintKey: "deskNavWaitlistsHint", href: "/parent", search: { tab: "waitlists" } },
    { id: "saved", label: "Saved", hint: "5 free · 10 on Plus", labelKey: "saved", hintKey: "deskNavShortlistHint", href: "/parent", search: { tab: "saved" } },
    { id: "alerts", label: "Search alerts", hint: "Saved searches + notify", labelKey: "searchAlerts", hintKey: "deskNavAlertsHint", href: "/parent", search: { tab: "alerts" } },
    { id: "payments", label: "Pay", hint: "Bills from your centre", labelKey: "payments", hintKey: "deskNavPaymentsHint", href: "/parent", search: { tab: "payments" } },
    { id: "messages", label: "Messages", hint: "Centre threads + tours", labelKey: "messages", hintKey: "deskNavParentMessagesHint", href: "/inbox", search: { view: "family" } },
    { id: "search", label: "Search", labelKey: "search", href: "/search" },
    { id: "upgrade", label: "Upgrade", hint: "Parent Plus", labelKey: "deskNavUpgrade", hintKey: "deskNavUpgradeHint", icon: "credit-card", href: "/parent", search: { tab: "subscription" } },
    { id: "profile", label: "Profile", labelKey: "profile", href: "/account", search: { tab: "profile", section: "profile", desk: "parent" } },
    { id: "appearance", label: "Appearance", labelKey: "appearance", href: "/account", search: { tab: "profile", section: "appearance", desk: "parent" } },
    { id: "delete", label: "Delete account", labelKey: "deleteAccount", href: "/account", search: { tab: "profile", section: "delete", desk: "parent" } },
    { id: "notify-prefs", label: "Notification preferences", labelKey: "notificationPrefs", href: "/account", search: { tab: "profile", section: "alerts", desk: "parent" } },
    { id: "security", label: "Login and security", labelKey: "loginSecurity", href: "/account", search: { tab: "profile", section: "security", desk: "parent" } },
    { id: "email-sms", label: "Email and SMS", labelKey: "emailAndSms", href: "/account", search: { tab: "profile", section: "email-sms", desk: "parent" } },
    { id: "centre-tools", label: "From your daycare", hint: "Menus, notes, and bills", labelKey: "parentCentreToolsNav", hintKey: "parentCentreToolsNavHint", href: "/parent", search: { tab: "centre" } },
    { id: "documents", label: "Documents", hint: "Immunization records and subsidy forms", labelKey: "familyDocs", hintKey: "familyDocsHint", href: "/parent", search: { tab: "documents" } },
    { id: "stories", label: "Learning stories", hint: "Notes from your daycare", labelKey: "parentStoriesNav", hintKey: "parentStoriesHint", href: "/parent", search: { tab: "stories" } },
    { id: "tour-calendar", label: "Tour calendar", hint: "Visit times and a notice reminder", labelKey: "inboxTourCalendar", hintKey: "deskNavToursHint", href: "/parent", search: { tab: "tours" } },
    { id: "account", label: "Account", hint: "Family profile and alerts", labelKey: "account", hintKey: "deskNavParentAccountHint", href: "/account", search: { tab: "profile", desk: "parent" } },
  ],
};

export type DaycareDesk =
  | "today"
  | "requests"
  | "money"
  | "listings"
  | "insights"
  | "top-rated"
  | "tours"
  | "calendar"
  | "licence"
  | "documents"
  | "contract"
  | "promote"
  | "employees"
  | "screening"
  | "staff"
  | "stories"
  | "sites"
  | "learning"
  | "hours"
  | "tools"
  | "care"
  | "pay"
  | "books"
  | "shift"
  | "documents"
  | "contracts";

const PROVIDER_DESK_IDS: readonly DaycareDesk[] = [
  "today",
  "requests",
  "money",
  "listings",
  "insights",
  "top-rated",
  "tours",
  "calendar",
  "licence",
  "documents",
  "contract",
  "contracts",
  "promote",
  "employees",
  "screening",
  "staff",
  "stories",
  "sites",
  "learning",
  "hours",
  "tools",
  "care",
  "pay",
  "books",
  "shift",
];

/** Direct /provider?desk=requests stays on Requests even if the router search is empty on first paint. */
export function providerDeskFromQuery(validated: string | null | undefined, searchStr: string | null | undefined): DaycareDesk {
  const chosen = normalizeProviderDesk(validated) ?? normalizeProviderDesk(deskParam(searchStr));
  return chosen ?? "today";
}

function deskParam(searchStr: string | null | undefined): string {
  const raw = String(searchStr || "");
  const query = raw.startsWith("?") ? raw.slice(1) : raw;
  return new URLSearchParams(query).get("desk") || "";
}

/** Words a director might type or bookmark for a tab, mapped to the tab's real id. */
export const PROVIDER_DESK_ALIASES: Record<string, string> = {
  overview: "today",
  earnings: "money",
  payouts: "money",
  billing: "money",
  bills: "money",
};

export function providerDeskAlias(value: string | null | undefined): string {
  const raw = String(value || "").trim().toLowerCase();
  return PROVIDER_DESK_ALIASES[raw] ?? raw;
}

function normalizeProviderDesk(value: string | null | undefined): DaycareDesk | null {
  const desk = providerDeskAlias(value);
  return (PROVIDER_DESK_IDS as readonly string[]).includes(desk) ? (desk as DaycareDesk) : null;
}

export function providerNavSearch(id: string): { desk: DaycareDesk } {
  if (
    id === "today" ||
    id === "money" ||
    id === "listings" ||
    id === "insights" ||
    id === "top-rated" ||
    id === "tours" ||
    id === "calendar" ||
    id === "licence" ||
    id === "documents" ||
    id === "contract" ||
    id === "promote" ||
    id === "employees" ||
    id === "screening" ||
    id === "learning" ||
    id === "hours" ||
    id === "tools" ||
    id === "care" ||
    id === "pay" ||
    id === "books" ||
    id === "shift"
  ) {
    return { desk: id };
  }
  if (id === "centre-care") return { desk: "care" };
  if (id === "add") return { desk: "listings" };
  if (id === "requests") return { desk: "requests" };
  return { desk: "today" };
}

export function parentNavSearch(id: string): { tab?: ParentUrlTab } {
  if (id === "saved") return { tab: "saved" };
  if (id === "bookings") return { tab: "enrolled" };
  if (id === "waitlists") return { tab: "waitlists" };
  if (id === "payments") return { tab: "payments" };
  if (id === "alerts") return { tab: "alerts" };
  if (id === "children") return { tab: "children" };
  if (id === "family") return { tab: "family" };
  if (id === "care") return { tab: "care" };
  if (id === "explore") return { tab: "explore" };
  if (id === "documents") return { tab: "documents" };
  if (id === "tour-calendar") return { tab: "tours" };
  if (id === "centre-tools") return { tab: "centre" };
  if (id === "stories") return { tab: "stories" };
  if (id === "learning") return { tab: "learning" };
  return {};
}

/** Parent desk stays on /fr when the page is already French. */
export function parentDeskPath(pathname: string): "/parent" | "/fr/parent" {
  return isFrPath(pathname) ? "/fr/parent" : "/parent";
}

/** Inbox list stays on /fr when the page is already French. */
export function inboxListPath(pathname: string): "/inbox" | "/fr/inbox" {
  return isFrPath(pathname) ? "/fr/inbox" : "/inbox";
}

/** Account stays on /fr when the page is already French. */
export function accountDeskPath(pathname: string): "/account" | "/fr/account" {
  return isFrPath(pathname) ? "/fr/account" : "/account";
}

/** Menu stays on /fr when the page is already French. */
export function menuDeskPath(pathname: string): "/menu" | "/fr/menu" {
  return isFrPath(pathname) ? "/fr/menu" : "/menu";
}

/** Daycare desk stays on /fr when the page is already French. Child routes stay English. */
export function providerDeskPath(pathname: string): "/provider" | "/fr/provider" {
  return isFrPath(pathname) ? "/fr/provider" : "/provider";
}

/** Support desk stays on /fr when the page is already French. */
export function supportDeskPath(pathname: string): "/support" | "/fr/support" {
  return isFrPath(pathname) ? "/fr/support" : "/support";
}

/** Thread links stay on /fr when the page is already French. */
export function inboxThreadTo(pathname: string): "/inbox/$id" | "/fr/inbox/$id" {
  return isFrPath(pathname) ? "/fr/inbox/$id" : "/inbox/$id";
}

export const DESK_META: Record<DeskId, { eyebrow: string; title: string; eyebrowKey?: CopyKey; titleKey?: CopyKey }> = {
  admin: { eyebrow: "Operator", title: "Admin" },
  support: { eyebrow: "Support", title: "Cases" },
  daycare: { eyebrow: "Daycare", title: "Daycare desk", eyebrowKey: "deskDirector", titleKey: "daycareDeskTitle" },
  parent: { eyebrow: "Parent", title: "Family desk", eyebrowKey: "deskParent", titleKey: "familyDeskTitle" },
};

type DeskNavOpts = {
  providerSubscriptions?: boolean;
  showPayCtas?: boolean;
  /** Daycare Subscription and parent plan chrome. Off until SUBSCRIPTIONS_ENABLED. */
  subscriptionsEnabled?: boolean;
  centreOwner?: boolean;
  centreRolePending?: boolean;
  /** Active centre member. Owner-only items stay hidden for staff unless this is true. */
  centreLinked?: boolean;
  /** Merged grants for a staff login. Owners leave this empty and see the full desk. */
  centreGrants?: StaffGrants | null;
  /** Manager preset may invite Staff and Lead. */
  centreCanInvite?: boolean;
  /** Centre role for a member login. Staff and read-only lose owner-only desks. */
  centreRole?: string | null;
  /** Province learning pack. Hidden until FEATURE_CURRICULUM_PACK is on. */
  curriculumPack?: boolean;
  /** Second parent invite. Hidden until FEATURE_COPARENT_LINK or FEATURE_COPARENT_EMAIL is on. */
  coparentLink?: boolean;
  coparentEmail?: boolean;
  /** Staff hours. Hidden until FEATURE_STAFF_TIMESHEETS is on. */
  staffTimesheets?: boolean;
  /** Pay day. Hidden until FEATURE_PROVIDER_PAYROLL is on. Owner only. */
  providerPayroll?: boolean;
  /** Books. Hidden until FEATURE_PROVIDER_BOOKS is on. Owner only. */
  providerBooks?: boolean;
  /** Centre tool ids that are on. Empty hides the Centre tools desk. */
  centreTools?: string[];
  /** Parent document vault. Hidden until FEATURE_FAMILY_VAULT is on. */
  familyVault?: boolean;
  /** QR kiosk, logs, news, and the family vault. Off unless one flag is on. */
  careDesk?: boolean;
  /** Tour calendar page. Hidden until FEATURE_TOUR_CALENDAR is on. */
  tourCalendar?: boolean;
  /** Listing editor calendar. Hidden until FEATURE_HOST_LISTING is on. */
  hostListing?: boolean;
  /** Daycare Insights. Hidden until FEATURE_PROVIDER_INSIGHTS is on. */
  providerInsights?: boolean;
  /** KidEase Top Rated page. Hidden until FEATURE_TOP_RATED_BADGE is on. */
  topRated?: boolean;
  /** Family steps. Hidden until FEATURE_CENTRE_LEAD_TRACKER is on. */
  leadTracker?: boolean;
  /** Live support inbox. Hidden until FEATURE_LIVE_SUPPORT_CHAT is on. */
  liveSupport?: boolean;
};

/** Today, Listings, Calendar, and Insights sit together. Calendar arrives with FEATURE_HOST_LISTING. */
export const HOST_LISTING_SIBLING_IDS = ["today", "listings", "calendar", "insights"] as const;

export function hostListingSiblingIds(insightsOn: boolean): string[] {
  return HOST_LISTING_SIBLING_IDS.filter((id) => insightsOn || id !== "insights");
}

/**
 * Daycare Upgrade, Subscription, and Promote are not on the desk.
 * Parent Upgrade still follows SUBSCRIPTIONS_ENABLED.
 */
const OWNER_ONLY_NAV = new Set([
  "money",
  "licence",
  "contract",
  "promote",
  "subscription",
  "add",
  "claim",
  "employees",
  "post-job",
  "top-rated",
  "pay",
  "books",
]);

const PARENT_TOOL_IDS = new Set<string>(CENTRE_TOOLS.filter((tool) => tool.parent && tool.id !== "offline").map((tool) => tool.id));

/** A new daycare has no centre yet. Keep the claim step and account links. */
const BEFORE_CENTRE_NAV = new Set([
  "today",
  "claim",
  "profile",
  "appearance",
  "delete",
  "notify-prefs",
  "security",
  "email-sms",
  "account",
]);

export function visibleDeskNav(desk: DeskId, opts?: DeskNavOpts): DeskItem[] {
  if (desk === "daycare" && opts?.centreRolePending) return [];
  return DESK_NAV[desk].filter((item) => {
    if (item.devOnly && import.meta.env?.PROD === true) return false;
    if (desk === "daycare" && opts?.centreLinked === false && !BEFORE_CENTRE_NAV.has(item.id)) return false;
    if (desk === "daycare" && item.id === "screening" && opts?.centreOwner === false) return false;
    if (desk === "daycare" && (item.id === "inspection-sync" || item.id === "subsidy")) {
      return opts?.centreOwner === true && opts.centreRole === "owner";
    }
    if (desk === "daycare" && opts && staffDeskBlocked(item.id, opts)) return false;
    if (item.id === "learning") return opts?.curriculumPack === true;
    if (item.id === "family") return opts?.coparentLink === true || opts?.coparentEmail === true;
    if (item.id === "hours") return opts?.staffTimesheets === true;
    if (item.id === "shift") return opts?.providerPayroll === true;
    if (item.id === "pay") return opts?.providerPayroll === true;
    if (item.id === "books") return opts?.providerBooks === true;
    if (item.id === "tools") {
      const canEditBills = opts?.centreOwner === true || opts?.centreGrants?.bills === "edit";
      return toolsForBillAccess(opts?.centreTools ?? [], canEditBills).length > 0;
    }
    if (item.id === "centre-tools") return (opts?.centreTools ?? []).some((id) => PARENT_TOOL_IDS.has(id));
    if (item.id === "documents") return opts?.familyVault === true;
    if (item.id === "centre-care") return opts?.careDesk === true;
    if (item.id === "tour-calendar") return opts?.tourCalendar === true;
    if (item.id === "calendar") return opts?.hostListing === true;
    if (item.id === "tours" && opts?.hostListing === true) return false;
    if (item.id === "insights") return opts?.providerInsights === true;
    if (item.id === "leads") return opts?.leadTracker === true;
    if (item.id === "support-inbox") return opts?.liveSupport === true;
    if (item.id === "promote" || item.id === "subscription") return false;
    if (item.id === "upgrade") return opts?.subscriptionsEnabled === true;
    if (opts?.centreGrants && !navGrantAllows(opts.centreGrants, item.id)) return false;
    if (OWNER_ONLY_NAV.has(item.id) && opts?.centreOwner === false) {
      if (item.id === "money" && opts.centreGrants && opts.centreGrants.bills !== "none") return true;
      if (item.id === "employees" && opts.centreCanInvite) return true;
      return false;
    }
    return true;
  });
}

/** Phone primaries for Parent / Daycare. Admin and Support stay a full list. */
export function visiblePrimaryDeskNav(desk: DeskId, opts?: DeskNavOpts): DeskItem[] {
  const items = visibleDeskNav(desk, opts);
  const ids = PHONE_PRIMARY_NAV[desk];
  if (!ids) return items;
  const order = new Map(ids.map((id, i) => [id, i]));
  return items
    .filter((item) => order.has(item.id))
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/** Phone More sheet: every remaining Parent / Daycare destination. Account last. */
export function visibleSecondaryDeskNav(desk: DeskId, opts?: DeskNavOpts): DeskItem[] {
  const items = visibleDeskNav(desk, opts);
  const ids = PHONE_PRIMARY_NAV[desk];
  if (!ids) return [];
  const primary = new Set<string>(ids);
  const rest = items.filter((item) => !primary.has(item.id) && item.id !== "account");
  const account = items.filter((item) => item.id === "account" && !primary.has(item.id));
  return [...rest, ...account];
}

export type DeskGroup = {
  id: string;
  label: string;
  labelKey?: CopyKey;
  /** First paint. Visitors can still collapse the group. */
  open?: boolean;
  itemIds: readonly string[];
};

/** Same groups in the desktop sidebar and the phone sheet. */
export const DESK_GROUPS: Record<DeskId, DeskGroup[]> = {
  parent: [
    { id: "family", label: "Family desk", labelKey: "familyDeskTitle", open: true, itemIds: ["explore", "saved", "bookings", "waitlists", "messages"] },
    { id: "my-family", label: "My family", labelKey: "navMyFamily", open: true, itemIds: ["children", "family", "care", "payments", "documents", "stories", "tour-calendar", "centre-tools"] },
    { id: "search-tools", label: "Search tools", labelKey: "navSearchTools", open: true, itemIds: ["search", "alerts"] },
    { id: "account", label: "Account", labelKey: "account", open: true, itemIds: ["profile", "appearance", "upgrade"] },
    // Delete account sits last, under Settings, as a quiet danger row on every desk (Dec 5).
    { id: "settings", label: "Settings", labelKey: "settings", open: true, itemIds: ["notify-prefs", "security", "email-sms", "delete"] },
  ],
  daycare: [
    // The five places a director uses every day, like a host's Today, Calendar, Listings, Messages.
    { id: "desk", label: "Daycare desk", labelKey: "daycareDeskTitle", open: true, itemIds: ["today", "calendar", "listings", "messages", "requests"] },
    { id: "business", label: "Business", labelKey: "navBusiness", open: true, itemIds: ["money", "insights", "leads", "tours", "top-rated", "promote"] },
    { id: "team", label: "Team", labelKey: "navTeam", itemIds: ["employees", "hours", "screening", "learning", "tools", "centre-care"] },
    { id: "compliance", label: "Compliance and funding", labelKey: "navComplianceFunding", open: true, itemIds: ["inspection-sync", "subsidy", "licence", "centre-documents", "contract"] },
    { id: "grow", label: "Grow", labelKey: "navGrow", itemIds: ["post-job", "add", "claim"] },
    { id: "account", label: "Account", labelKey: "account", open: true, itemIds: ["profile", "appearance", "subscription"] },
    // Delete account sits last, under Settings, as a quiet danger row (Dec 5 E2E).
    { id: "settings", label: "Settings", labelKey: "settings", itemIds: ["notify-prefs", "security", "email-sms", "delete"] },
  ],
  admin: [
    { id: "ops", label: "Operations", labelKey: "navOperations", open: true, itemIds: ["queue", "people", "connect", "mail"] },
    { id: "review", label: "Review", labelKey: "navReview", open: true, itemIds: ["verify", "truth", "reviews", "screening", "documents", "spam", "trust", "trust-queue"] },
    { id: "listings-data", label: "Listings data", labelKey: "navListingsData", itemIds: ["daycares", "incomplete", "winnipeg", "vacancies", "ranking", "qc-home"] },
    { id: "support", label: "Support", labelKey: "support", itemIds: ["support", "support-inbox", "triage"] },
    { id: "people", label: "People and money", labelKey: "navPeopleMoney", itemIds: ["money", "quickbooks", "payroll", "subsidy-tool", "contracts", "government"] },
    { id: "system", label: "System", labelKey: "navSystem", itemIds: ["site-tools", "activity", "ai", "features", "outbound", "demo", "email-health", "chat"] },
    { id: "account", label: "Account", labelKey: "account", itemIds: ["profile", "appearance"] },
    { id: "settings", label: "Settings", labelKey: "settings", itemIds: ["notify-prefs", "security", "email-sms", "delete"] },
  ],
  support: [
    { id: "cases", label: "Support", labelKey: "support", open: true, itemIds: ["inbox", "support-inbox", "new"] },
    { id: "account", label: "Account", labelKey: "account", itemIds: ["account", "delete"] },
  ],
};

const DESK_GROUP_KEY = "ke-desk-group";

export function deskGroupStorageKey(desk: string, groupId: string): string {
  return `${DESK_GROUP_KEY}:${desk}:${groupId}`;
}

/** Remember which sidebar groups the visitor left open. A route change must not snap them shut. */
export function readDeskGroupOpen(desk: string, groupId: string, fallback: boolean): boolean {
  if (typeof sessionStorage === "undefined") return fallback;
  try {
    const saved = sessionStorage.getItem(deskGroupStorageKey(desk, groupId));
    if (saved === "1") return true;
    if (saved === "0") return false;
  } catch {
    /* private mode */
  }
  return fallback;
}

export function writeDeskGroupOpen(desk: string, groupId: string, open: boolean): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(deskGroupStorageKey(desk, groupId), open ? "1" : "0");
  } catch {
    /* private mode */
  }
}

export function bindDeskGroup(
  node: HTMLDetailsElement | null,
  desk: string,
  groupId: string,
  fallback: boolean,
): void {
  if (!node || node.dataset.keGroup === "1") return;
  node.dataset.keGroup = "1";
  node.open = readDeskGroupOpen(desk, groupId, fallback);
}

/** Stable id for one sidebar destination. Buttons without a URL use their id. */
export function sidebarDestination(item: DeskItem): string {
  if (!item.href) return `id:${item.id}`;
  const query = item.search ? new URLSearchParams(item.search).toString() : "";
  return query ? `${item.href}?${query}` : item.href;
}

/** Every sidebar link a desk shows, for the owner and flag options given. */
export function sidebarDestinations(desk: DeskId, opts?: DeskNavOpts): string[] {
  return visibleDeskGroups(desk, visibleDeskNav(desk, opts))
    .flatMap((row) => row.items.map(sidebarDestination))
    .sort();
}

/** Desk links stay on /fr when the page is already French. */
export function deskHrefForLocale(href: string, pathname: string): string {
  if (!isFrPath(pathname)) return href;
  const q = href.indexOf("?");
  const pathOnly = q >= 0 ? href.slice(0, q) : href;
  const search = q >= 0 ? href.slice(q) : "";
  if (!isFrenchDeskPath(pathOnly)) return href;
  return `${frenchPath(pathOnly)}${search}`;
}

export function deskPathIsCurrent(href: string, pathname: string): boolean {
  const pathOnly = (href.split("?")[0] || href).replace(/\/$/, "") || "/";
  const here = stripLocalePrefix(pathname);
  const there = stripLocalePrefix(pathOnly);
  return here === there || (there !== "/" && here.startsWith(`${there}/`));
}

export function visibleDeskGroups(
  desk: DeskId,
  items: DeskItem[],
): { group: DeskGroup; items: DeskItem[] }[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  return DESK_GROUPS[desk]
    .map((group) => ({
      group,
      items: group.itemIds.flatMap((id) => {
        const item = byId.get(id);
        return item ? [item] : [];
      }),
    }))
    .filter((row) => row.items.length > 0);
}
