import { lazy, Suspense, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  Accessibility,
  Ban,
  Bell,
  BookOpen,
  BadgeCheck,
  Building2,
  Calendar,
  ClipboardCheck,
  ChevronRight,
  CircleHelp,
  Clock,
  CreditCard,
  Eye,
  FileText,
  Globe,
  Heart,
  Layers,
  MessageCircle,
  LogOut,
  Settings,
  Share2,
  Search,
  Shield,
  ShieldCheck,
  Sprout,
  Sun,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { DeskSwitcher } from "@/components/desk-switcher";
import { FirstRunMenuLinks } from "@/components/first-run";
import { LanguageSelect } from "@/components/language-select";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useRoleChrome } from "@/components/role-chrome";
import { useSessionDesks } from "@/components/session-desks";
import { HapticsSetting } from "@/components/haptics-setting";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { signOut } from "@/lib/auth/client";
import { accountSearch, deskQueryForViewer } from "@/lib/desks";
import { accountDeskPath, deskHrefForLocale, inboxListPath, menuDeskPath, parentDeskPath, providerDeskPath, visibleDeskNav } from "@/lib/desk-nav";
import { startGuestViewCookie } from "@/lib/guest-view";
import { localePath } from "@/lib/locale-path";
import { notificationSettingsCopy } from "@/lib/notification-settings-copy";
import { safetyText } from "@/lib/safety";
import { signOutTarget } from "@/lib/sign-out-target";
import { useAppStore } from "@/lib/store";
import type { CopyKey } from "@/lib/copy";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

/**
 * The phone Profile tab and the daycare Menu in the look Kyle approved on 4 Dec 2026:
 * white page, system font, a big title, cards with 24px corners and plain lists.
 * - Visitor: "Sign in to start planning", one Sign in button, a plain list.
 * - Parent: photo and name card, "Run a daycare?" card, grouped lists.
 * - Daycare: "See KidEase as a parent" navy card near the top, nine rows.
 * Every page the old Menu opened stays one or two taps away; only the grouping changed.
 */

const AppearanceControl = lazy(() =>
  import("@/components/appearance-control").then((m) => ({ default: m.AppearanceControl })),
);

const TEXT_SIZE_LABEL: Record<string, CopyKey> = { md: "textSizeMd", lg: "textSizeLg", xl: "textSizeXl" };

function RowInner({ icon: Icon, label, value, chevron = true }: { icon: LucideIcon; label: string; value?: ReactNode; chevron?: boolean }) {
  return (
    <>
      <Icon className="ke-profile-icon" strokeWidth={1.7} aria-hidden />
      <span className="ke-profile-label">{label}</span>
      {value ? <span className="ke-profile-value">{value}</span> : null}
      {chevron ? <ChevronRight className="ke-profile-chevron" strokeWidth={2.2} aria-hidden /> : null}
    </>
  );
}

function ProfileRow({
  icon,
  label,
  value,
  to,
  search,
  href,
  onClick,
  marker,
}: {
  icon: LucideIcon;
  label: string;
  value?: ReactNode;
  to?: string;
  search?: Record<string, string>;
  href?: string;
  onClick?: () => void;
  marker?: string;
}) {
  if (href) {
    return (
      <a href={href} onClick={onClick} className="ke-profile-row" data-nav={marker}>
        <RowInner icon={icon} label={label} value={value} />
      </a>
    );
  }
  return (
    <Link to={to ?? "/"} search={search} onClick={onClick} className="ke-profile-row" data-nav={marker}>
      <RowInner icon={icon} label={label} value={value} />
    </Link>
  );
}

/** A row that holds its own control (language, text size) instead of opening a page. */
function LanguageRow() {
  const { t } = useCopy();
  return (
    <div className="ke-profile-row" data-nav="language">
      <Globe className="ke-profile-icon" strokeWidth={1.7} aria-hidden />
      <span className="ke-profile-label">{t("language")}</span>
      <LanguageSelect className="ke-profile-select" />
    </div>
  );
}

/** Appearance opens in place: text size (and haptics on a phone app). Nothing new to load. */
function AppearanceRow() {
  const { t } = useCopy();
  const textScale = useAppStore((s) => s.textScale);
  return (
    <details className="ke-profile-hub" data-nav="appearance">
      <summary className="ke-profile-row">
        <RowInner icon={Sun} label={t("appearance")} value={t(TEXT_SIZE_LABEL[textScale] ?? "textSizeMd")} />
      </summary>
      <div className="ke-profile-hub-body">
        <Suspense fallback={null}>
          <AppearanceControl />
        </Suspense>
        <HapticsSetting />
      </div>
    </details>
  );
}

type HubChild = { label: string; to: string; search?: Record<string, string>; marker: string };

/**
 * Two or more pages under one row ("Team", "Licence and documents"). Tapping opens the
 * row in place and lists each page, so nothing that had its own place is lost.
 */
function HubRow({ icon, label, items, marker }: { icon: LucideIcon; label: string; items: HubChild[]; marker: string }) {
  if (!items.length) return null;
  if (items.length === 1) {
    const only = items[0]!;
    return <ProfileRow icon={icon} label={label} to={only.to} search={only.search} marker={only.marker} />;
  }
  return (
    <details className="ke-profile-hub" data-nav={marker}>
      <summary className="ke-profile-row">
        <RowInner icon={icon} label={label} />
      </summary>
      <div className="ke-profile-hub-body">
        {items.map((item) => (
          <Link key={item.marker} to={item.to} search={item.search} className="ke-profile-subrow" data-nav={item.marker}>
            <span>{item.label}</span>
            <ChevronRight className="ke-profile-chevron" strokeWidth={2.2} aria-hidden />
          </Link>
        ))}
      </div>
    </details>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="ke-profile-group" aria-label={title}>
      <h2>{title}</h2>
      <div className="ke-profile-rows">{children}</div>
    </section>
  );
}

function SignOutBlock() {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chrome = useRoleChrome();
  return (
    <div className="ke-profile-out" data-ke="menu-account-actions">
      {/* N-37: Sign out comes first. It is never below Delete account. */}
      <button
        type="button"
        data-ke="menu-sign-out"
        className="ke-profile-btn ke-profile-btn-soft"
        onClick={() => void signOut(signOutTarget({ role: chrome.role, pathname, locale }))}
      >
        <LogOut className="size-5" strokeWidth={1.9} aria-hidden />
        {t("signOut")}
      </button>
      <Link to={localePath("/delete-account", locale)} data-ke="menu-delete-account" className="ke-profile-delete">
        {t("deleteAccount")}
      </Link>
    </div>
  );
}

function ProfileCard({ to, search, subtitle, navy = false }: { to: string; search: Record<string, string>; subtitle: string; navy?: boolean }) {
  const { t } = useCopy();
  const { user } = useCurrentUserState();
  const name = user?.displayName || user?.primaryEmail || t("account");
  return (
    <Link to={to} search={search} className="ke-profile-card ke-profile-me" data-ke="menu-profile-card">
      <ProfileAvatar
        userId={user?.id}
        fallback={user?.profileImageUrl}
        name={user?.displayName}
        className={cn("ke-profile-avatar", navy && "ke-profile-avatar-navy")}
      />
      <span className="ke-profile-me-text">
        <strong>{name}</strong>
        <span>{subtitle}</span>
      </span>
      <ChevronRight className="ke-profile-chevron" strokeWidth={2.2} aria-hidden />
    </Link>
  );
}

function ClaimCard() {
  const { t, locale } = useCopy();
  return (
    <Link to={localePath("/claim", locale)} className="ke-profile-card ke-profile-promo" data-ke="menu-claim-card">
      <span className="ke-profile-me-text">
        <strong>{t("profileClaimTitle")}</strong>
        <span>{t("profileClaimBody")}</span>
      </span>
      <span className="ke-profile-art" aria-hidden>
        <Building2 className="size-7" strokeWidth={1.8} />
      </span>
    </Link>
  );
}

export function VisitorProfile() {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const menu = menuDeskPath(pathname);
  return (
    <>
      <h1 className="ke-profile-title">{t("profile")}</h1>
      <p className="ke-profile-lead">{t("profileSignInLead")}</p>
      <p className="ke-profile-sub">{t("profileSignInBody")}</p>
      <Link
        to={localePath("/login", locale)}
        search={{ intent: "in", next: menu }}
        data-ke="menu-sign-in"
        className="ke-profile-btn ke-profile-btn-navy"
      >
        {t("signIn")}
      </Link>
      <p className="ke-profile-fine">
        {t("profileNoAccount")}{" "}
        <Link to={localePath("/login", locale)} search={{ intent: "up", next: menu }} data-ke="menu-create-account">
          {t("profileCreateAccount")}
        </Link>
      </p>
      <div className="ke-profile-rows ke-profile-rows-top">
        <LanguageRow />
        <AppearanceRow />
        <ProfileRow icon={Accessibility} label={t("menuAccessibility")} to={localePath("/accessibility", locale)} marker="accessibility" />
        <ProfileRow icon={CircleHelp} label={t("menuGetHelp")} to={menu} search={{ section: "help" }} marker="help" />
        <ProfileRow icon={BookOpen} label={t("menuGuides")} to={menu} search={{ section: "guides" }} marker="guides" />
        <ProfileRow icon={FileText} label={t("menuTermsOfUse")} to={localePath("/terms", locale)} marker="terms" />
        <ProfileRow icon={Shield} label={t("privacy")} to={menu} search={{ section: "legal" }} marker="legal" />
      </div>
      <FirstRunMenuLinks />
      <Link to={localePath("/claim", locale)} className="ke-profile-link" data-ke="menu-claim-link">
        {t("profileClaimLink")}
      </Link>
    </>
  );
}

export function ParentProfile() {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const { session, sticky } = useSessionDesks();
  const menu = menuDeskPath(pathname);
  const parent = parentDeskPath(pathname);
  const account = accountDeskPath(pathname);
  const accountQuery = accountSearch(sticky, session?.centreRole);
  const family = (tab: string) => ({ tab });
  // The same groups, rows and order as the laptop's Menu panel (accountMenuPanel in
  // src/lib/website-header.ts): Kyle approved one Menu for every device on 5 Dec 2026.
  return (
    <>
      <h1 className="ke-profile-title">{t("navMenu")}</h1>
      <ProfileCard to={account} search={accountQuery} subtitle={t("menuViewProfile")} />
      <ClaimCard />
      <Group title={t("menuFindCare")}>
        <ProfileRow icon={Search} label={t("search")} to={localePath("/search", locale)} marker="search" />
        <ProfileRow icon={Heart} label={t("saved")} to={parent} search={family("saved")} marker="saved" />
        {user ? <ProfileRow icon={Bell} label={t("searchAlerts")} to={parent} search={family("alerts")} marker="alerts" /> : null}
      </Group>
      <Group title={t("menuYourCare")}>
        <ProfileRow icon={MessageCircle} label={t("messages")} to={inboxListPath(pathname)} search={{ view: "family" }} marker="messages" />
        <ProfileRow icon={ClipboardCheck} label={t("menuRequestsTours")} to={parent} search={family("enrolled")} marker="tours" />
        {user ? <ProfileRow icon={Calendar} label={t("inboxTourCalendar")} to={parent} search={family("tours")} marker="tour-calendar" /> : null}
        <ProfileRow icon={BadgeCheck} label={t("navWaitlists")} to={parent} search={family("waitlists")} marker="waitlists" />
        <ProfileRow icon={BookOpen} label={t("dailyCare")} to={parent} search={family("care")} marker="daily-care" />
        {user ? <ProfileRow icon={Building2} label={t("parentCentreToolsNav")} to={parent} search={family("centre")} marker="centre-tools" /> : null}
      </Group>
      <Group title={t("menuGroupFamily")}>
        <ProfileRow icon={Users} label={t("children")} to={parent} search={family("children")} marker="children" />
        {user ? (
          <>
            <ProfileRow icon={Share2} label={t("shareFamilyNav")} to={parent} search={family("family")} marker="family" />
            <ProfileRow icon={FileText} label={t("familyDocs")} to={parent} search={family("documents")} marker="documents" />
            <ProfileRow icon={Sprout} label={t("parentStoriesNav")} to={parent} search={family("stories")} marker="stories" />
          </>
        ) : null}
      </Group>
      <Group title={t("menuGroupSettings")}>
        <ProfileRow icon={Settings} label={t("menuAccountSettings")} to={account} search={accountQuery} marker="account" />
        {user ? (
          <ProfileRow icon={Bell} label={notificationSettingsCopy(locale).title} to={menu} search={{ screen: "notifications" }} marker="notification-settings" />
        ) : null}
        {user ? <ProfileRow icon={CreditCard} label={t("earningsPayments")} to={menu} search={{ screen: "payments" }} marker="payments" /> : null}
        {user ? <ProfileRow icon={Wallet} label={t("payments")} to={parent} search={family("payments")} marker="pay" /> : null}
        <LanguageRow />
      </Group>
      <Group title={t("menuGroupHelp")}>
        <ProfileRow icon={CircleHelp} label={t("menuGetHelp")} to={menu} search={{ section: "help" }} marker="help" />
        <ProfileRow icon={BookOpen} label={t("menuGuides")} to={menu} search={{ section: "guides" }} marker="guides" />
        <ProfileRow icon={Layers} label={t("menuResources")} to={menu} search={{ section: "resources" }} marker="resources" />
        <ProfileRow icon={Ban} label={safetyText(locale).blockedListTitle} to={menu} search={{ screen: "blocked" }} marker="blocked" />
      </Group>
      <Group title={t("menuGroupLegal")}>
        <ProfileRow icon={Shield} label={t("menuPrivacyLegal")} to={menu} search={{ section: "legal" }} marker="legal" />
      </Group>
      <FirstRunMenuLinks />
      <DeskSwitcher />
      {user ? <SignOutBlock /> : null}
    </>
  );
}

export function DaycareMenu({ summary }: { summary: ReactNode }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const { session } = useSessionDesks();
  const menu = menuDeskPath(pathname);
  const desk = providerDeskPath(pathname);
  const account = accountDeskPath(pathname);
  const accountQuery = { tab: "profile", desk: deskQueryForViewer("provider", session?.centreRole) };
  const entries = visibleDeskNav("daycare", {
    centreOwner: session?.centreOwner,
    centreRole: session?.centreRole,
    centreLinked: session?.centreLinked,
  });
  const pick = (ids: string[]): HubChild[] =>
    ids.flatMap((id) => {
      const item = entries.find((entry) => entry.id === id);
      if (!item?.href) return [];
      return [{ label: item.labelKey ? t(item.labelKey) : item.label, to: deskHrefForLocale(item.href, pathname), search: item.search, marker: id }];
    });
  const team = pick(["employees", "screening"]);
  const licence = pick(["licence", "centre-documents", "inspection-sync", "subsidy", "top-rated"]);
  const money = entries.some((entry) => entry.id === "money");
  return (
    <>
      <h1 className="ke-profile-title">{t("navMenu")}</h1>
      <ProfileCard to={account} search={accountQuery} subtitle={t("profileShowProfile")} navy />
      {/* A daycare stays on its daily desk; this opens the public site as a family sees it. */}
      <a
        href={localePath("/", locale)}
        onClick={() => startGuestViewCookie()}
        className="ke-profile-switch"
        data-nav="see-as-parent"
        data-ke="menu-see-as-parent"
      >
        <span className="ke-profile-switch-icon" aria-hidden>
          <Eye className="size-6" strokeWidth={1.9} />
        </span>
        <span className="ke-profile-me-text">
          <strong>{t("guestViewAsParent")}</strong>
          <span>{t("menuSeeAsParentBody")}</span>
        </span>
        <ChevronRight className="size-5 shrink-0" strokeWidth={2.2} aria-hidden />
      </a>
      {summary}
      <Group title={t("menuGroupCentre")}>
        <ProfileRow
          icon={Clock}
          label={t("menuHoursSpots")}
          to={desk}
          search={{ desk: session?.hostListing === true ? "calendar" : "listings" }}
          marker="hours-spots"
        />
        <HubRow icon={Users} label={t("menuTeam")} items={team} marker="team" />
        <HubRow icon={ShieldCheck} label={t("menuLicenceDocs")} items={licence} marker="licence-documents" />
        {money ? <ProfileRow icon={Wallet} label={t("deskNavMoney")} to={menu} search={{ screen: "earnings" }} marker="money" /> : null}
      </Group>
      <Group title={t("menuGroupAccount")}>
        <ProfileRow icon={Settings} label={t("menuAccountSettings")} to={account} search={accountQuery} marker="account" />
        {user ? (
          <ProfileRow icon={Bell} label={notificationSettingsCopy(locale).title} to={menu} search={{ screen: "notifications" }} marker="notification-settings" />
        ) : null}
        <LanguageRow />
        <ProfileRow icon={CircleHelp} label={t("menuGetHelp")} to={menu} search={{ section: "help" }} marker="help" />
        <ProfileRow icon={Shield} label={t("menuPrivacyLegal")} to={menu} search={{ section: "legal" }} marker="legal" />
      </Group>
      <FirstRunMenuLinks />
      <DeskSwitcher />
      {user ? <SignOutBlock /> : null}
    </>
  );
}
