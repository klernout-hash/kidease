import "./app-tab-bar.css";
import { Link, useRouterState } from "@tanstack/react-router";
import { Building2, Calendar, ClipboardCheck, ClipboardList, Heart, Home, Menu, MessageCircle, MessageSquare, Search, Smile, User, Users } from "lucide-react";
import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { CountBadge } from "@/components/count-badge";
import { useSessionDesks } from "@/components/session-desks";
import { useRoleChrome } from "@/components/role-chrome";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { attentionForItem } from "@/lib/attention";
import { failClosedUnread } from "@/lib/notifications";
import { highlightDesk, parseDeskQuery } from "@/lib/desks";
import { bottomBarKindInShell } from "@/lib/native-admin";
import { bottomBarKind } from "@/lib/role-access";
import { hapticLight, isNative } from "@/lib/native";
import { useNativeHidesAdmin } from "@/lib/use-native-shell";
import { nativeStoreTabs, type NativeStoreTabId } from "@/lib/native-store-tabs";
import { deskHrefForLocale, inboxListPath, menuDeskPath, parentDeskPath, providerDeskPath } from "@/lib/desk-nav";
import { allows, type StaffGrants } from "@/lib/staff-permissions";
import { localePath, stripLocalePrefix } from "@/lib/locale-path";
import { governmentHomePath } from "@/lib/sign-out-target";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";
import { createAppTabOwnership } from "@/lib/app-tab-ownership";
import { websiteHeaderAccount, websiteHeaderTabs } from "@/lib/website-header";

const tabOwnership = createAppTabOwnership();

/**
 * One tab set per desk. Phones and tablets show it as the bottom bar. The website (a laptop
 * with a mouse) shows only a daycare's Today, Calendar, Listings and Messages, centred in the
 * top header; every other account gets no tab links there, and their links live in the menu
 * pill (Kyle, 4 Dec 2026). `data-website-tabs` and `data-header-tab` mark what the website
 * header may show (websiteHeaderTabs in src/lib/website-header.ts; styles.css ke-website-nav).
 * Guest: Explore, Saved, Profile. No Tours and no Messages before sign-in.
 * Parent: Explore, Saved, Tours, Messages, Me.
 * Daycare: Today, Calendar, Listings, Messages, Menu.
 * Staff: Today, My room, Messages, Me.
 * Admin: Overview, Queue, Centres, Users, Menu.
 * Government: Overview, Centres, Inspections, Reports, Menu.
 */

export function AppTabBar() {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const bare = stripLocalePrefix(pathname);
  const tab = useRouterState({ select: (s) => (s.location.search as { tab?: string }).tab });
  const desk = useRouterState({ select: (s) => (s.location.search as { desk?: string }).desk });
  const view = useRouterState({ select: (s) => (s.location.search as { view?: string }).view });
  const stat = useRouterState({ select: (s) => (s.location.search as { stat?: string }).stat });
  const chrome = useRoleChrome();
  const { session, sticky } = useSessionDesks();
  const hideAdmin = useNativeHidesAdmin();
  const kind = bottomBarKindInShell(
    bottomBarKind({
      role: chrome.role,
      pathname,
      pending: chrome.pending,
      highlightedDesk: highlightDesk(pathname, sticky, parseDeskQuery(desk)),
    }),
    hideAdmin,
  );
  const [native, setNative] = useState(false);
  useEffect(() => {
    setNative(isNative());
    if (/Android|Silk|Kindle|HarmonyOS|HuaweiBrowser/i.test(navigator.userAgent)) {
      document.documentElement.dataset.tabPlatform = "android";
    }
  }, []);
  // The surviving Shell must take over even if it mounted before the old one left.
  const [token] = useState(() => Symbol("app-tab-bar"));
  const primary = useSyncExternalStore(
    tabOwnership.subscribe,
    () => tabOwnership.isPrimary(token),
    () => true,
  );
  useLayoutEffect(() => tabOwnership.mount(token), [token]);
  // Keyboard open (visual viewport shrinks): hide the bar rather than lifting it mid-screen.
  useEffect(() => {
    if (!primary) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    const check = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      const el = document.activeElement as HTMLElement | null;
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (covered > 120 || (typing && covered > 40)) root.dataset.keyboard = "open";
      else delete root.dataset.keyboard;
    };
    check();
    vv.addEventListener("resize", check);
    vv.addEventListener("scroll", check);
    window.addEventListener("focusin", check);
    window.addEventListener("focusout", check);
    return () => {
      vv.removeEventListener("resize", check);
      vv.removeEventListener("scroll", check);
      window.removeEventListener("focusin", check);
      window.removeEventListener("focusout", check);
      delete root.dataset.keyboard;
    };
  }, [primary]);
  const storeTabs = native ? nativeStoreTabs(kind) : null;
  const staffDesk = kind === "daycare" && (session?.centreRole === "staff" || session?.centreRole === "read_only");
  const daycareGrants = session?.centreOwner ? null : session?.centreGrants;
  const daycareTabs = kind === "daycare" && !staffDesk && !storeTabs ? daycareTabCount(daycareGrants, session?.hostListing === true) : 0;
  const requestBadge = attentionForItem(session?.attention, "bookings");
  const notificationBadge = failClosedUnread(session?.notificationUnread);
  // Phone tabs (approved mock-up, 3 Dec 2026): a red dot on Messages when there are unread
  // messages, and the signed-in person's initials on the last tab.
  const messageDot = attentionForItem(session?.attention, "messages") > 0;
  const { user } = useCurrentUserState();
  const initials = tabInitials(chrome.guestView ? null : user?.displayName);
  const menuActive = bare === "/menu" || bare.startsWith("/menu/");
  const headerTabs = storeTabs ? [] : websiteHeaderTabs(websiteHeaderAccount(kind, staffDesk));

  if (!primary) return null;

  return (
    <>
      <nav
        data-ke="app-tab-bar"
        data-bar={storeTabs ? "store" : kind}
        data-website-tabs={headerTabs.length ? "" : undefined}
        className="ke-floating-tabs ke-app-only fixed inset-x-0 bottom-0 z-50 hidden border-t border-border bg-surface pb-[var(--ke-safe-bottom,env(safe-area-inset-bottom))] pl-[var(--ke-safe-left,env(safe-area-inset-left))] pr-[var(--ke-safe-right,env(safe-area-inset-right))] [[data-channel=app]_&]:block"
      >
        <div
          className={cn(
            "mx-auto grid w-full max-w-none gap-x-[8px] px-1 pt-1",
            // Guests: three tabs. Tours and Messages are for signed-in accounts only.
            kind === "guest" && !storeTabs
              ? "grid-cols-3"
              : storeTabs || staffDesk
              ? "grid-cols-4"
              : daycareTabs > 0 && daycareTabs !== 5
                ? "grid-cols-[repeat(var(--ke-tab-cols),minmax(0,1fr))]"
                : "grid-cols-5",
          )}
          style={daycareTabs > 0 && daycareTabs !== 5 ? ({ "--ke-tab-cols": daycareTabs } as CSSProperties) : undefined}
        >
          {storeTabs
            ? storeTabs.map((item) => (
                <Tab
                  key={item.id}
                  to={deskHrefForLocale(item.to, pathname)}
                  search={item.search}
                  label={t(item.id === "search" ? "search" : item.id === "saved" ? "saved" : item.id === "messages" ? "messages" : "account")}
                  icon={item.id === "search" ? Search : item.id === "saved" ? Heart : item.id === "messages" ? MessageCircle : Menu}
                  active={storeTabActive(item.id, pathname, tab)}
                  onClick={() => {
                    void hapticLight();
                  }}
                />
              ))
            : null}
          {!storeTabs && kind === "daycare" && !staffDesk ? (
            <DaycareTabs
              pathname={pathname}
              bare={bare}
              desk={desk}
              view={view}
              menuActive={menuActive || (bare.startsWith("/provider") && desk === "money")}
              hostListing={session?.hostListing === true}
              grants={session?.centreOwner ? null : session?.centreGrants}
              headerTabs={headerTabs}
              messageCount={session?.unreadCentre ?? 0}
              tourCount={requestBadge}
            />
          ) : null}
          {!storeTabs && staffDesk ? (
            <>
              <Tab
                to={providerDeskPath(pathname)}
                search={{ desk: "today" }}
                label={t("todayHome")}
                icon={Home}
                marker="today"
                active={
                  (bare === "/provider" || bare === "/provider/") &&
                  (!desk || desk === "today" || desk === "requests")
                }
              />
              <Tab
                to={providerDeskPath(pathname)}
                search={{ desk: "care" }}
                label={t("navMyRoom")}
                icon={Smile}
                marker="room"
                active={bare.startsWith("/provider") && desk === "care"}
              />
              <Tab
                to={inboxListPath(pathname)}
                search={{ view: "centre" }}
                label={t("messages")}
                icon={MessageCircle}
                marker="messages"
                active={bare.startsWith("/inbox") && view !== "family"}
              />
              <Tab to={menuDeskPath(pathname)} label={t("navMe")} icon={User} marker="me" active={menuActive || bare.startsWith("/account")} />
            </>
          ) : null}
          {kind === "parent" && !storeTabs ? (
            <>
              <Tab
                to={localePath("/", locale)}
                label={t("explore")}
                icon={Search}
                marker="explore"
                active={bare === "/" || bare.startsWith("/search") || bare.startsWith("/daycare")}
              />
              <Tab
                to={parentDeskPath(pathname)}
                search={{ tab: "saved" }}
                label={t("saved")}
                icon={Heart}
                marker="saved"
                active={bare.startsWith("/parent") && tab === "saved"}
              />
              <Tab
                to={parentDeskPath(pathname)}
                search={{ tab: "tours" }}
                label={t("navTours")}
                icon={Calendar}
                marker="bookings"
                dot={requestBadge > 0}
                active={bare.startsWith("/parent") && (tab === "tours" || tab === "requests" || tab === "enrolled" || tab === "waitlists")}
              />
              <Tab
                to={inboxListPath(pathname)}
                search={{ view: "family" }}
                label={t("messages")}
                icon={MessageCircle}
                phoneIcon={MessageSquare}
                marker="messages"
                dot={messageDot}
                active={bare.startsWith("/inbox")}
              />
              {/* The phone home has no header row, so the unread notifications count rides on the
                  last tab. It opens the Menu, where the bell sits at the top. Under 900px the tab
                  reads "Profile", as in the approved mock-up; wider screens keep "Me". */}
              <Tab to={menuDeskPath(pathname)} label={t("navMe")} phoneLabel={t("profile")} icon={User} marker="me" badge={notificationBadge} initials={initials} active={menuActive || bare.startsWith("/account")} />
            </>
          ) : null}
          {kind === "admin" && !storeTabs ? (
            <>
              <Tab to="/admin" search={{ tab: "queue" }} label={t("navOverview")} icon={Home} marker="overview" includeSearch active={pathname.startsWith("/admin") && (!tab || tab === "queue") && stat !== "waiting"} />
              <Tab to="/admin" search={{ tab: "queue", stat: "waiting" }} label={t("navQueue")} icon={ClipboardList} marker="queue" includeSearch active={pathname.startsWith("/admin") && tab === "queue" && stat === "waiting"} />
              <Tab to="/admin" search={{ tab: "daycares" }} label={t("navCentres")} icon={Building2} marker="centres" active={pathname.startsWith("/admin") && tab === "daycares"} />
              <Tab to="/admin" search={{ tab: "people" }} label={t("navUsers")} icon={Users} marker="users" active={pathname.startsWith("/admin") && tab === "people"} />
              <MenuTab active={menuActive} />
            </>
          ) : null}
          {kind === "government" && !storeTabs ? (
            <>
              <Tab to={governmentHomePath(pathname, locale)} label={t("navOverview")} icon={Home} marker="overview" active={bare === "/gov" || bare === "/gov/" || (bare.startsWith("/gov/") && !bare.startsWith("/gov/centres") && !bare.startsWith("/gov/inspection-sync") && !bare.startsWith("/gov/reports"))} />
              <Tab to={locale === "fr" ? "/fr/gov/centres" : "/gov/centres"} label={t("navCentres")} icon={Building2} marker="centres" active={bare.startsWith("/gov/centres")} />
              <Tab to={locale === "fr" ? "/fr/gov/inspection-sync" : "/gov/inspection-sync"} label={t("navInspections")} icon={ClipboardCheck} marker="inspections" active={bare.startsWith("/gov/inspection-sync")} />
              <Tab to={locale === "fr" ? "/fr/gov/reports" : "/gov/reports"} label={t("navReports")} icon={ClipboardList} marker="reports" active={bare.startsWith("/gov/reports")} />
              <MenuTab active={menuActive} />
            </>
          ) : null}
          {kind === "guest" && !storeTabs ? (
            <>
              <Tab
                to={localePath("/", locale)}
                label={t("explore")}
                icon={Search}
                marker="explore"
                active={bare === "/" || bare.startsWith("/search") || bare.startsWith("/daycare")}
              />
              <Tab
                to={localePath("/login", locale)}
                search={{ next: "/parent?tab=saved" }}
                label={t("saved")}
                icon={Heart}
                marker="saved"
                active={false}
              />
              {/* Explore, Saved, Profile, like Airbnb's signed-out app. Tours and Messages never
                  show for a visitor who is not signed in (Kyle, 3 Dec 2026). Sign in, For
                  daycares, Help and language all live under Profile. */}
              <Tab
                to={menuDeskPath(pathname)}
                label={t("profile")}
                icon={User}
                marker="profile"
                active={menuActive || bare === "/login" || bare.startsWith("/login/")}
              />
            </>
          ) : null}
        </div>
      </nav>
    </>
  );
}

/** Up to two initials from a display name: "Jonny Doe" gives "JD". Empty when there is no name. */
export function tabInitials(name: string | null | undefined): string {
  return (name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function daycareTabCount(grants: StaffGrants | null | undefined, hostListing: boolean): number {
  return daycareTabPlan(grants, hostListing).length;
}

function daycareTabPlan(
  grants: StaffGrants | null | undefined,
  hostListing: boolean,
): Array<"today" | "calendar" | "listings" | "messages" | "menu"> {
  const show = (area: "calendar" | "listing" | "messages" | "requests") => !grants || allows(grants, area, "view");
  const plan: Array<"today" | "calendar" | "listings" | "messages" | "menu"> = ["today"];
  if (hostListing ? show("calendar") : show("requests")) plan.push("calendar");
  if (show("listing")) plan.push("listings");
  if (show("messages")) plan.push("messages");
  plan.push("menu");
  return plan;
}

function DaycareTabs({
  pathname,
  bare,
  desk,
  view,
  menuActive,
  hostListing,
  grants,
  headerTabs,
  messageCount,
  tourCount,
}: {
  pathname: string;
  bare: string;
  desk?: string;
  view?: string;
  menuActive: boolean;
  hostListing: boolean;
  grants: StaffGrants | null | undefined;
  headerTabs: readonly string[];
  messageCount: number;
  tourCount: number;
}) {
  const { t } = useCopy();
  const calendarDesk = hostListing ? "calendar" : "tours";
  const plan = daycareTabPlan(grants, hostListing);
  return (
    <>
      {plan.includes("today") ? (
        <Tab
          to={providerDeskPath(pathname)}
          search={{ desk: "today" }}
          label={t("todayHome")}
          icon={Building2}
          marker="today"
          headerTab={headerTabs.includes("today")}
          active={
            (bare === "/provider" || bare === "/provider/") &&
            (!desk || desk === "today" || desk === "requests")
          }
        />
      ) : null}
      {plan.includes("calendar") ? (
        <Tab
          to={providerDeskPath(pathname)}
          search={{ desk: calendarDesk }}
          label={t("navCalendar")}
          icon={Calendar}
          marker="calendar"
          dot={tourCount > 0}
          headerTab={headerTabs.includes("calendar")}
          // Tours and the host calendar are the same tab: keep it lit on either.
          active={bare.startsWith("/provider") && (desk === "calendar" || desk === "tours")}
        />
      ) : null}
      {plan.includes("listings") ? (
        <Tab
          to={providerDeskPath(pathname)}
          search={{ desk: "listings" }}
          label={t("deskNavListings")}
          icon={ClipboardList}
          marker="listings"
          headerTab={headerTabs.includes("listings")}
          active={bare.startsWith("/provider") && desk === "listings"}
        />
      ) : null}
      {plan.includes("messages") ? (
        <Tab
          to={inboxListPath(pathname)}
          search={{ view: "centre" }}
          label={t("messages")}
          icon={MessageCircle}
          marker="messages"
          headerTab={headerTabs.includes("messages")}
          webBadge={messageCount}
          dot={messageCount > 0}
          active={bare.startsWith("/inbox") && view !== "family"}
        />
      ) : null}
      <MenuTab active={menuActive} />
    </>
  );
}

function storeTabActive(id: NativeStoreTabId, pathname: string, tab: string | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  if (id === "search") {
    return bare === "/" || bare.startsWith("/search") || bare.startsWith("/daycare");
  }
  if (id === "saved") return bare.startsWith("/parent") && tab === "saved";
  if (id === "messages") return bare.startsWith("/inbox");
  return bare === "/menu" || pathname.startsWith("/account");
}

function MenuTab({ active }: { active: boolean }) {
  const { t } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return <Tab to={menuDeskPath(pathname)} search={{}} label={t("navMenu")} icon={Menu} marker="menu" active={active} />;
}

function Tab({
  to,
  label,
  icon: Icon,
  active,
  search,
  marker,
  badge = 0,
  dot = false,
  initials = "",
  phoneLabel,
  phoneIcon: PhoneIcon,
  phoneOnly = false,
  onClick,
  includeSearch = false,
  headerTab = false,
  webBadge = 0,
}: {
  to: string;
  label: string;
  icon: typeof Search;
  active: boolean;
  search?: Record<string, string>;
  marker?: string;
  badge?: number;
  /** A small red dot, drawn on phones only (styles.css), for unread messages. */
  dot?: boolean;
  /** Initials for the signed-in person, drawn on phones only in place of the icon. */
  initials?: string;
  /** A different word under 900px (styles.css). Wider screens keep `label`. */
  phoneLabel?: string;
  /** A different icon under 900px (styles.css). Wider screens keep `icon`. */
  phoneIcon?: typeof Search;
  /** A tab that exists under 900px only (styles.css hides it on wider screens). */
  phoneOnly?: boolean;
  onClick?: () => void;
  includeSearch?: boolean;
  /** One of the daycare's four tabs that the website header shows (styles.css ke-website-nav). */
  headerTab?: boolean;
  /** An unread count drawn on the website header only; phones and tablets keep their bar as it is. */
  webBadge?: number;
}) {
  return (
    <Link
      to={to}
      search={search}
      onClick={onClick}
      // Start loading the destination's code on touch or hover, so a tab tap switches at once.
      preload="intent"
      activeOptions={includeSearch ? { includeSearch: true, exact: false } : undefined}
      data-ke="app-tab"
      data-nav={marker}
      data-phone-only={phoneOnly ? "" : undefined}
      data-header-tab={headerTab ? "" : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "ke-press relative flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-0.5 overflow-hidden px-0.5 text-center text-[0.72rem] font-medium leading-[1.15] tracking-[-0.01em] touch-manipulation",
        active ? "text-primary" : "text-muted",
      )}
    >
      <span className={cn("relative grid h-8 min-w-12 place-items-center rounded-2xl px-2", active && "bg-soft text-interactive")}>
        <Icon
          className="size-5 shrink-0"
          strokeWidth={active ? 2.2 : 1.7}
          fill={active && Icon === Heart ? "currentColor" : "none"}
          aria-hidden
        />
        {PhoneIcon ? (
          <span data-ke="tab-icon-phone" className="hidden" aria-hidden="true">
            <PhoneIcon strokeWidth={active ? 2.2 : 1.7} aria-hidden />
          </span>
        ) : null}
        {initials ? (
          <span data-ke="tab-avatar" className="hidden" aria-hidden="true">
            {initials}
          </span>
        ) : null}
        {dot ? <span data-ke="tab-dot" className="hidden" aria-hidden="true" /> : null}
        <CountBadge count={badge} className="absolute -end-1.5 -top-1.5" />
      </span>
      <span className="w-full break-words text-[11px] font-semibold leading-tight">
        {phoneLabel && phoneLabel !== label ? (
          <>
            <span data-ke="tab-label-wide">{label}</span>
            <span data-ke="tab-label-phone" className="hidden">
              {phoneLabel}
            </span>
          </>
        ) : (
          label
        )}
        <CountBadge count={webBadge} marker="tab-web-badge" className="hidden" />
      </span>
    </Link>
  );
}
