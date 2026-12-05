import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link, useRouterState } from "@tanstack/react-router";
import { Menu, UserRound } from "lucide-react";
import { AccountMenuPanelContent, PANEL_ICONS, startTour, type PanelRow } from "@/components/account-menu-panel";
import { CountBadge } from "@/components/count-badge";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useRoleChrome } from "@/components/role-chrome";
import { useSessionDesks } from "@/components/session-desks";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { signOut } from "@/lib/auth/client";
import { attentionForItem } from "@/lib/attention";
import { accountSearch, highlightDesk, parseDeskQuery } from "@/lib/desks";
import { accountDeskPath, deskHrefForLocale, inboxListPath, menuDeskPath, parentDeskPath, providerDeskPath, visibleDeskNav } from "@/lib/desk-nav";
import { startGuestViewCookie } from "@/lib/guest-view";
import { languageMeta } from "@/lib/languages";
import { localePath } from "@/lib/locale-path";
import { bottomBarKind } from "@/lib/role-access";
import { governmentHomePath, signOutTarget } from "@/lib/sign-out-target";
import type { Locale } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";
import { notificationSettingsCopy } from "@/lib/notification-settings-copy";
import { safetyText } from "@/lib/safety";
import {
  accountMenuPanel,
  accountMenuPlan,
  accountMenuUnreadRows,
  websiteHeaderAccount,
  type AccountMenuGroupId,
  type AccountMenuMarker,
  type WebsiteHeaderAccount,
} from "@/lib/website-header";

/**
 * Website header on a laptop (Kyle, 4 Dec 2026): one round button, menu lines and the
 * photo, like Airbnb's. It opens a short list for the person who is looking. The order
 * of every list is accountMenuPlan (src/lib/website-header.ts):
 * - Visitor and parent: the grouped "Menu" panel (src/components/account-menu-panel.tsx),
 *   rows from accountMenuPanel. Kyle approved the draft on 5 Dec 2026. A visitor keeps Sign in,
 *   Create account, Claim your daycare, Get help and Language; Blocked list is parent-only.
 * - Daycare: Team, Licence and documents, Earnings, See KidEase as a parent, Account settings,
 *   Get help, Sign out. Today, Calendar, Listings and Messages are the header's centred tabs.
 * - Centre staff, admin and government: the links their tabs had, then Menu, Account settings,
 *   Get help, Sign out. The website header shows them no tabs.
 * Unread messages and tours put a dot on the button and a count on their row.
 * The button is still a link to /menu, so a new tab or a click before the page is ready
 * opens the full Menu.
 */

type Entry =
  | { kind: "link"; label: string; to: string; search?: Record<string, string>; bold?: boolean; marker: string; count?: number }
  | { kind: "href"; label: string; href: string; onSelect?: () => void; marker: string }
  | { kind: "action"; label: string; onSelect: () => void; marker: string }
  | { kind: "sep"; marker: string };

const itemClass =
  "flex min-h-11 w-full cursor-pointer select-none items-center gap-3 px-[18px] text-[15px] text-[#222] outline-none data-[highlighted]:bg-[#f7f7f7] dark:text-fg dark:data-[highlighted]:bg-surface-2";

export function AccountMenuPill({ signedIn }: { signedIn: boolean }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const queryDesk = useRouterState({ select: (s) => (s.location.search as { desk?: string }).desk });
  const chrome = useRoleChrome();
  const { user } = useCurrentUserState();
  const { session, sticky } = useSessionDesks();
  const menu = menuDeskPath(pathname);
  const headerUser = chrome.guestView ? null : user;
  const staffViewer = session?.centreRole === "staff" || session?.centreRole === "read_only";
  // Same account the bottom bar is drawn for, so the list and the tabs always agree.
  const barKind = bottomBarKind({
    role: chrome.role,
    pathname,
    pending: chrome.pending,
    highlightedDesk: highlightDesk(pathname, sticky, parseDeskQuery(queryDesk)),
  });
  const account: WebsiteHeaderAccount = !signedIn
    ? "visitor"
    : chrome.role === "support"
      ? "admin"
      : websiteHeaderAccount(barKind === "guest" ? "parent" : barKind, staffViewer);
  const daycare = account === "daycare" || account === "staff";
  const accountTo = accountDeskPath(pathname);
  const accountQuery = accountSearch(sticky, session?.centreRole);
  const help = localePath("/help", locale);
  const claim = localePath("/claim", locale);
  const desk = providerDeskPath(pathname);
  const parent = parentDeskPath(pathname);
  const doSignOut = () => void signOut(signOutTarget({ role: chrome.role, pathname, locale }));
  const unread: Partial<Record<AccountMenuMarker, number>> = {
    messages: attentionForItem(session?.attention, "messages"),
    tours: attentionForItem(session?.attention, "bookings"),
  };
  // A daycare's Messages count sits on its Messages tab; the dot still shows here.
  const dotRows: readonly AccountMenuMarker[] = account === "daycare" ? ["messages"] : accountMenuUnreadRows(account);
  const hasUnread = dotRows.some((marker) => (unread[marker] ?? 0) > 0);
  const countRows = new Set(accountMenuUnreadRows(account));
  // Team, Licence and documents, and Earnings only for a daycare account that can open them.
  const deskEntries = daycare
    ? visibleDeskNav("daycare", { centreOwner: session?.centreOwner, centreRole: session?.centreRole, centreLinked: session?.centreLinked })
    : [];
  const deskLink = (id: string, label: string, marker: AccountMenuMarker): Entry | null => {
    const item = deskEntries.find((entry) => entry.id === id);
    if (!item?.href) return null;
    return { kind: "link", label, to: deskHrefForLocale(item.href, pathname), search: item.search, bold: true, marker };
  };
  const gov = (path: string) => deskHrefForLocale(path, pathname);

  const entryFor = (marker: AccountMenuMarker, index: number): Entry | null => {
    switch (marker) {
      case "sep":
        return { kind: "sep", marker: `sep-${index}` };
      case "sign-in":
        return { kind: "link", label: t("signIn"), to: localePath("/login", locale), search: { intent: "in" }, bold: true, marker };
      case "create-account":
        return { kind: "link", label: t("profileCreateAccount"), to: localePath("/login", locale), search: { intent: "up" }, marker };
      case "claim":
        return { kind: "link", label: t("accountMenuClaim"), to: claim, marker };
      case "help":
        return { kind: "link", label: t("menuGetHelp"), to: help, marker };
      case "language":
        return { kind: "link", label: t("accountMenuLanguage").replace("{name}", languageMeta(locale as Locale).native), to: menu, marker };
      case "messages":
        return {
          kind: "link",
          label: t("messages"),
          to: inboxListPath(pathname),
          search: { view: daycare ? "centre" : "family" },
          bold: true,
          marker,
          count: countRows.has("messages") ? unread.messages : 0,
        };
      case "tours":
        return { kind: "link", label: t("navTours"), to: parent, search: { tab: "tours" }, bold: true, marker, count: countRows.has("tours") ? unread.tours : 0 };
      case "saved":
        return { kind: "link", label: t("saved"), to: parent, search: { tab: "saved" }, bold: true, marker };
      case "profile":
        return { kind: "link", label: t("profile"), to: menu, marker };
      case "account":
        return { kind: "link", label: t("menuAccountSettings"), to: accountTo, search: accountQuery, marker };
      case "sign-out":
        return { kind: "action", label: t("signOut"), onSelect: doSignOut, marker };
      case "team":
        return deskLink("employees", t("menuTeam"), marker);
      case "licence-documents":
        return deskLink("licence", t("menuLicenceDocs"), marker);
      case "earnings":
        return deskLink("money", t("deskNavMoney"), marker);
      case "see-as-parent":
        return staffViewer
          ? null
          : { kind: "href", label: t("guestViewAsParent"), href: localePath("/", locale), onSelect: () => startGuestViewCookie(), marker };
      case "today":
        return { kind: "link", label: t("todayHome"), to: desk, search: { desk: "today" }, bold: true, marker };
      case "room":
        return { kind: "link", label: t("navMyRoom"), to: desk, search: { desk: "care" }, bold: true, marker };
      case "menu":
        return { kind: "link", label: t("navMenu"), to: menu, marker };
      case "overview":
        return account === "government"
          ? { kind: "link", label: t("navOverview"), to: governmentHomePath(pathname, locale), bold: true, marker }
          : { kind: "link", label: t("navOverview"), to: "/admin", search: { tab: "queue" }, bold: true, marker };
      case "queue":
        return { kind: "link", label: t("navQueue"), to: "/admin", search: { tab: "queue", stat: "waiting" }, bold: true, marker };
      case "centres":
        return account === "government"
          ? { kind: "link", label: t("navCentres"), to: gov("/gov/centres"), bold: true, marker }
          : { kind: "link", label: t("navCentres"), to: "/admin", search: { tab: "daycares" }, bold: true, marker };
      case "users":
        return { kind: "link", label: t("navUsers"), to: "/admin", search: { tab: "people" }, bold: true, marker };
      case "inspections":
        return { kind: "link", label: t("navInspections"), to: gov("/gov/inspection-sync"), bold: true, marker };
      case "reports":
        return { kind: "link", label: t("navReports"), to: gov("/gov/reports"), bold: true, marker };
      default:
        return null;
    }
  };

  const panel = accountMenuPanel(account);
  const groupTitles: Record<AccountMenuGroupId, string> = {
    "find-care": t("menuFindCare"),
    "your-care": t("menuYourCare"),
    "your-family": t("menuGroupFamily"),
    settings: t("menuGroupSettings"),
    help: t("menuGroupHelp"),
    legal: t("menuGroupLegal"),
    "your-centre": t("menuGroupCentre"),
    compliance: t("menuGroupCompliance"),
    account: t("menuGroupAccount"),
  };
  // A daycare row opens only when the account can open that desk page (same rule as the phone Menu).
  const deskRow = (marker: AccountMenuMarker, label: string, ids: string[]): PanelRow | null => {
    const icon = PANEL_ICONS[marker];
    const item = ids.map((id) => deskEntries.find((entry) => entry.id === id)).find((entry) => entry?.href);
    if (!icon || !item?.href) return null;
    return { marker, icon, label, to: deskHrefForLocale(item.href, pathname), search: item.search };
  };
  const panelRow = (marker: AccountMenuMarker): PanelRow | null => {
    const icon = PANEL_ICONS[marker];
    if (!icon) return null;
    const base = { marker, icon };
    switch (marker) {
      case "hours-spots":
        return { ...base, label: t("menuHoursSpots"), to: desk, search: { desk: session?.hostListing === true ? "calendar" : "listings" } };
      case "team":
        return deskRow(marker, t("menuTeam"), ["employees", "screening"]);
      case "licence-documents":
        return deskRow(marker, t("menuLicenceDocs"), ["licence", "centre-documents"]);
      case "badges":
        return deskRow(marker, t("badgesNav"), ["top-rated"]);
      case "inspection-sync":
        return deskRow(marker, t("navInspectionSync"), ["inspection-sync"]);
      case "subsidy":
        return deskRow(marker, t("navProviderSubsidy"), ["subsidy"]);
      case "earnings":
        return deskEntries.some((entry) => entry.id === "money") ? { ...base, label: t("deskNavMoney"), to: menu, search: { screen: "earnings" } } : null;
      case "search":
        return { ...base, label: t("search"), to: localePath("/search", locale) };
      case "saved":
        return { ...base, label: t("saved"), to: parent, search: { tab: "saved" } };
      case "alerts":
        return { ...base, label: t("searchAlerts"), to: parent, search: { tab: "alerts" } };
      case "messages":
        return { ...base, label: t("messages"), to: inboxListPath(pathname), search: { view: "family" }, count: countRows.has("messages") ? unread.messages : 0 };
      case "tours":
        return { ...base, label: t("menuRequestsTours"), to: parent, search: { tab: "enrolled" }, count: countRows.has("tours") ? unread.tours : 0 };
      case "tour-calendar":
        return { ...base, label: t("inboxTourCalendar"), to: parent, search: { tab: "tours" } };
      case "waitlists":
        return { ...base, label: t("navWaitlists"), to: parent, search: { tab: "waitlists" } };
      case "daily-care":
        return { ...base, label: t("dailyCare"), to: parent, search: { tab: "care" } };
      case "centre-tools":
        return { ...base, label: t("parentCentreToolsNav"), to: parent, search: { tab: "centre" } };
      case "children":
        return { ...base, label: t("children"), to: parent, search: { tab: "children" } };
      case "family":
        return { ...base, label: t("shareFamilyNav"), to: parent, search: { tab: "family" } };
      case "documents":
        return { ...base, label: t("familyDocs"), to: parent, search: { tab: "documents" } };
      case "stories":
        return { ...base, label: t("parentStoriesNav"), to: parent, search: { tab: "stories" } };
      case "account":
        return { ...base, label: t("menuAccountSettings"), to: accountTo, search: accountQuery };
      case "notifications":
        return { ...base, label: notificationSettingsCopy(locale).title, to: menu, search: { screen: "notifications" } };
      case "payments":
        return { ...base, label: t("earningsPayments"), to: menu, search: { screen: "payments" } };
      case "pay":
        return { ...base, label: t("payments"), to: parent, search: { tab: "payments" } };
      case "language":
        return { ...base, label: t("menuPanelLanguage"), to: menu, value: languageMeta(locale as Locale).native };
      case "appearance":
        return { ...base, label: t("appearance"), to: menu };
      case "accessibility":
        return { ...base, label: t("menuAccessibility"), to: localePath("/accessibility", locale) };
      case "help":
        return { ...base, label: t("menuGetHelp"), to: help };
      case "guides":
        return { ...base, label: t("menuGuides"), to: menu, search: { section: "guides" } };
      case "tour":
        return { ...base, label: t("menuTakeTour"), to: menu, onSelect: startTour };
      case "resources":
        return { ...base, label: t("menuResources"), to: menu, search: { section: "resources" } };
      case "blocked":
        return { ...base, label: safetyText(locale).blockedListTitle, to: menu, search: { screen: "blocked" } };
      case "legal":
        return { ...base, label: t("menuPrivacyLegal"), to: menu, search: { section: "legal" } };
      case "privacy":
        return { ...base, label: t("privacy"), to: menu, search: { section: "legal" } };
      case "terms":
        return { ...base, label: t("menuTermsOfUse"), to: localePath("/terms", locale) };
      default:
        return null;
    }
  };

  const planned = accountMenuPlan(account)
    .map((marker, index) => entryFor(marker, index))
    .filter((entry): entry is Entry => entry !== null);
  // No divider at the top, at the bottom, or twice in a row once a row is left out.
  const entries = planned.filter(
    (entry, index) =>
      entry.kind !== "sep" || (index > 0 && index < planned.length - 1 && planned[index - 1]?.kind !== "sep"),
  );

  let avatar: ReactNode;
  if (headerUser) {
    avatar = (
      // The account photo stays marked as the header avatar, so checks that look for it still find it.
      <span data-ke="header-avatar" aria-hidden="true" className="contents">
        <ProfileAvatar
          userId={headerUser.id}
          fallback={headerUser.profileImageUrl}
          name={headerUser.displayName}
          size="sm"
          className={cn("text-white", daycare ? "bg-[#1a3790]" : "bg-[#6a6a6a]")}
        />
      </span>
    );
  } else if (signedIn) {
    avatar = (
      <span data-ke="header-avatar" aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-[#6a6a6a] text-white">
        <UserRound className="size-4" strokeWidth={2.25} />
      </span>
    );
  } else {
    avatar = (
      <span data-ke="header-login" aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-[#6a6a6a] text-white">
        <UserRound className="size-4" strokeWidth={2.25} />
      </span>
    );
  }

  // Earnings lives under the Menu, so the pill carries the highlight while it is open.
  const pillActive = pathname.includes("/provider") && queryDesk === "money";
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <a
          href={menu}
          data-ke="desk-menu-button"
          data-active={pillActive ? "" : undefined}
          data-menu="account-pill"
          data-unread={hasUnread ? "" : undefined}
          aria-label={t(hasUnread ? "accountMenuUnread" : "accountMenuLabel")}
          title={t("accountMenuLabel")}
          onClick={(event) => {
            // A plain click opens the list; a new-tab click follows the link to /menu.
            if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}
          className="relative flex h-12 min-h-11 shrink-0 items-center gap-2.5 rounded-full border border-[#dddddd] data-[active]:border-primary data-[active]:ring-2 data-[active]:ring-primary/30 bg-white pl-3.5 pr-1.5 text-[#222] shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition-shadow duration-150 ease-out hover:shadow-[0_2px_12px_rgba(0,0,0,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[state=open]:shadow-[0_2px_12px_rgba(0,0,0,0.16)] touch-manipulation dark:border-border dark:bg-[#1c2538] dark:text-fg"
        >
          <Menu className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
          {avatar}
          {hasUnread ? (
            <span
              data-ke="account-pill-dot"
              aria-hidden="true"
              className="absolute right-1 top-1 size-2.5 rounded-full bg-danger ring-2 ring-white dark:ring-[#1c2538]"
            />
          ) : null}
        </a>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          data-ke="account-menu"
          style={{ fontFamily: '-apple-system, "SF Pro Text", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' }}
          className={cn(
            "z-[90] rounded-2xl bg-white shadow-[0_8px_28px_rgba(0,0,0,0.16)] outline-none dark:bg-[#1c2538]",
            panel ? cn("max-h-[calc(100dvh-96px)] overflow-y-auto rounded-3xl p-6", panel.columns === 2 ? "w-[min(760px,calc(100vw-48px))]" : "w-[min(920px,calc(100vw-48px))]") : "w-[260px] py-2",
          )}
        >
          {panel ? (
            <AccountMenuPanelContent
              panel={panel}
              title={t("navMenu")}
              groupTitle={(id) => groupTitles[id]}
              rowFor={panelRow}
              cards={{
                signIn: {
                  title: t("menuSignInCard"),
                  body: t("profileSignInBody"),
                  signIn: t("signIn"),
                  createAccount: t("profileCreateAccount"),
                  signInTo: localePath("/login", locale),
                  createTo: localePath("/login", locale),
                },
                profile: {
                  name: headerUser?.displayName || headerUser?.primaryEmail || t("account"),
                  subtitle: t("menuViewProfile"),
                  to: accountTo,
                  search: accountQuery,
                  avatar: avatar,
                },
                seeAsParent: {
                  title: t("guestViewAsParent"),
                  body: t("menuSeeAsParentBody"),
                  href: localePath("/", locale),
                  onSelect: () => startGuestViewCookie(),
                },
                claim: { title: t("profileClaimTitle"), body: t("profileClaimBody"), to: claim },
              }}
              signOut={doSignOut}
              signOutLabel={t("signOut")}
              deleteHref={localePath("/delete-account", locale)}
              deleteLabel={t("deleteAccount")}
            />
          ) : null}
          {(panel ? [] : entries).map((entry) => {
            if (entry.kind === "sep") return <DropdownMenu.Separator key={entry.marker} className="my-2 h-px bg-[#ebebeb] dark:bg-border" />;
            if (entry.kind === "action") {
              return (
                <DropdownMenu.Item key={entry.marker} className={itemClass} onSelect={entry.onSelect} data-nav={entry.marker}>
                  {entry.label}
                </DropdownMenu.Item>
              );
            }
            if (entry.kind === "href") {
              return (
                <DropdownMenu.Item key={entry.marker} asChild onSelect={entry.onSelect}>
                  <a href={entry.href} className={itemClass} data-nav={entry.marker}>
                    {entry.label}
                  </a>
                </DropdownMenu.Item>
              );
            }
            return (
              <DropdownMenu.Item key={entry.marker} asChild>
                <Link
                  to={entry.to}
                  search={entry.search}
                  className={itemClass}
                  data-nav={entry.marker}
                >
                  {/* The weight sits on the text itself, so no link style in the desk can thin it. */}
                  <span className={entry.bold ? "font-bold" : undefined} style={entry.bold ? { fontWeight: 700 } : undefined}>
                    {entry.label}
                  </span>
                  {entry.count ? <CountBadge count={entry.count} marker="account-menu-count" className="ms-auto" /> : null}
                </Link>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
