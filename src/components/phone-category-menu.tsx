import { Link, useRouterState } from "@tanstack/react-router";
import { DeskSwitcher } from "@/components/desk-switcher";
import { MenuGlyph, MenuRow } from "@/components/menu-row";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useSessionDesks } from "@/components/session-desks";
import { staffPhoneMarkerAllowed } from "@/lib/staff-permissions";
import { signOut } from "@/lib/auth/client";
import { deskHrefForLocale, menuDeskPath, providerDeskPath, visibleDeskNav } from "@/lib/desk-nav";
import { localePath } from "@/lib/locale-path";
import { signOutTarget } from "@/lib/sign-out-target";
import { useRoleChrome } from "@/components/role-chrome";
import type { MenuIconId } from "@/lib/menu-icons";
import { useCopy } from "@/lib/use-copy";

type Row = {
  en: string;
  fr: string;
  icon: MenuIconId;
  to: string;
  search?: Record<string, string>;
  marker: string;
};

type Group = { en: string; fr: string; rows: Row[] };

function hostGroups(pathname: string): Group[] {
  const desk = providerDeskPath(pathname);
  const menu = menuDeskPath(pathname);
  return [
    {
      en: "Your centre",
      fr: "Votre centre",
      rows: [
        {
          en: "Listings",
          fr: "Fiches",
          icon: "daycare",
          to: desk,
          search: { desk: "listings" },
          marker: "listings",
        },
        {
          en: "Hours and open spots",
          fr: "Heures et places",
          icon: "howItWorks",
          to: desk,
          search: { desk: "hours" },
          marker: "hours",
        },
        {
          en: "Licence",
          fr: "Permis",
          icon: "verify",
          to: desk,
          search: { desk: "licence" },
          marker: "licence",
        },
        {
          en: "Documents",
          fr: "Documents",
          icon: "privacy",
          to: desk,
          search: { desk: "documents" },
          marker: "centre-documents",
        },
        // Badges is not listed here: OwnerComplianceMenu already shows it, owner-only, under
        // Business (the same place as the laptop menu). Two rows showed on phones (Dec 5 E2E).
      ],
    },
    {
      en: "Families",
      fr: "Familles",
      rows: [
        {
          en: "Requests",
          fr: "Demandes",
          icon: "claim",
          to: desk,
          search: { desk: "requests" },
          marker: "requests",
        },
        {
          en: "Tours",
          fr: "Visites",
          icon: "tourChecklist",
          to: desk,
          search: { desk: "tours" },
          marker: "tours",
        },
        {
          en: "Calendar",
          fr: "Calendrier",
          icon: "explore",
          to: desk,
          search: { desk: "calendar" },
          marker: "calendar",
        },
      ],
    },
    {
      en: "Team",
      fr: "Équipe",
      rows: [
        {
          en: "Employees",
          fr: "Employés",
          icon: "team",
          to: desk,
          search: { desk: "employees" },
          marker: "employees",
        },
        {
          en: "Screening",
          fr: "Vérifications",
          icon: "privacy",
          to: desk,
          search: { desk: "screening" },
          marker: "screening",
        },
      ],
    },
    {
      en: "Money",
      fr: "Argent",
      rows: [
        {
          en: "Earnings",
          fr: "Revenus",
          icon: "terms",
          to: desk,
          search: { desk: "money" },
          marker: "money",
        },
      ],
    },
    accountGroup(menu),
    helpGroup(menu),
  ];
}

function parentGroups(pathname: string, locale: string, signedIn: boolean): Group[] {
  const menu = menuDeskPath(pathname);
  const parent = locale === "fr" ? "/fr/parent" : "/parent";
  return [
    {
      en: "Find care",
      fr: "Trouver une garde",
      rows: [
        {
          en: "Search",
          fr: "Recherche",
          icon: "explore",
          to: localePath("/search", locale),
          marker: "search",
        },
        {
          en: "Saved",
          fr: "Favoris",
          icon: "saved",
          to: parent,
          search: { tab: "saved" },
          marker: "saved",
        },
        {
          en: "Children",
          fr: "Enfants",
          icon: "parent",
          to: parent,
          search: { tab: "children" },
          marker: "children",
        },
      ],
    },
    {
      en: "Your care",
      fr: "Votre garde",
      rows: [
        {
          en: "Requests and tours",
          fr: "Demandes et visites",
          icon: "tourChecklist",
          to: parent,
          search: { tab: "enrolled" },
          marker: "requests",
        },
        {
          en: "Waitlists",
          fr: "Listes d'attente",
          icon: "claim",
          to: parent,
          search: { tab: "waitlists" },
          marker: "waitlists",
        },
        {
          en: "Daily care",
          fr: "Soins du jour",
          icon: "howItWorks",
          to: parent,
          search: { tab: "care" },
          marker: "care",
        },
        ...(signedIn
          ? [
              {
                en: "Pay",
                fr: "Payer",
                icon: "benefits" as const,
                to: parent,
                search: { tab: "payments" },
                marker: "payments",
              },
              {
                en: "Tour calendar",
                fr: "Calendrier des visites",
                icon: "howItWorks" as const,
                to: parent,
                search: { tab: "tours" },
                marker: "tour-calendar",
              },
              {
                en: "From your daycare",
                fr: "De votre garderie",
                icon: "daycare" as const,
                to: parent,
                search: { tab: "centre" },
                marker: "centre-tools",
              },
              {
                en: "Search alerts",
                fr: "Alertes de recherche",
                icon: "notifications" as const,
                to: parent,
                search: { tab: "alerts" },
                marker: "alerts",
              },
            ]
          : []),
      ],
    },
    ...(signedIn
      ? [
          {
            en: "My family",
            fr: "Ma famille",
            rows: [
              {
                en: "Share family",
                fr: "Partager la famille",
                icon: "share" as const,
                to: parent,
                search: { tab: "family" },
                marker: "family",
              },
              {
                en: "Documents",
                fr: "Documents",
                icon: "privacy" as const,
                to: parent,
                search: { tab: "documents" },
                marker: "documents",
              },
              {
                en: "Learning stories",
                fr: "Histoires d'apprentissage",
                icon: "howItWorks" as const,
                to: parent,
                search: { tab: "stories" },
                marker: "stories",
              },
            ],
          },
        ]
      : []),
    accountGroup(menu),
    helpGroup(menu),
  ];
}

function accountGroup(menu: string): Group {
  return {
    en: "Account",
    fr: "Compte",
    rows: [
      {
        en: "Account settings",
        fr: "Paramètres du compte",
        icon: "settings",
        to: menu,
        search: { screen: "account" },
        marker: "account",
      },
      {
        en: "Notifications",
        fr: "Notifications",
        icon: "notifications",
        to: menu,
        search: { screen: "notifications" },
        marker: "notifications",
      },
      {
        en: "Language",
        fr: "Langue",
        icon: "language",
        to: menu,
        search: { screen: "language" },
        marker: "language",
      },
    ],
  };
}

function helpGroup(menu: string): Group {
  return {
    en: "Help",
    fr: "Aide",
    rows: [
      {
        en: "Get help",
        fr: "Aide",
        icon: "help",
        to: menu,
        search: { section: "help" },
        marker: "help",
      },
      {
        en: "Guides",
        fr: "Guides",
        icon: "howItWorks",
        to: menu,
        search: { section: "guides" },
        marker: "guides",
      },
      {
        en: "Legal",
        fr: "Juridique",
        icon: "privacy",
        to: menu,
        search: { section: "legal" },
        marker: "legal",
      },
      {
        en: "Blocked list",
        fr: "Liste des personnes bloquées",
        icon: "privacy",
        to: menu,
        search: { screen: "blocked" },
        marker: "blocked",
      },
    ],
  };
}

const GUEST_HIDDEN = new Set([
  "requests",
  "waitlists",
  "care",
  "account",
  "notifications",
  "saved",
  "children",
]);

export function OwnerComplianceMenu({ ownerDesk }: { ownerDesk: boolean }) {
  const { t } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { session, ready } = useSessionDesks();
  const chrome = useRoleChrome();
  if (!ownerDesk || !ready || chrome.guestView) return null;
  const entries = visibleDeskNav("daycare", {
    centreOwner: session?.centreOwner,
    centreRole: session?.centreRole,
    centreLinked: session?.centreLinked,
  });
  const compliance = entries.filter(
    (item) => item.id === "inspection-sync" || item.id === "subsidy",
  );
  // Badges (stage 1): owners reach the Badges desk from the Menu. Staff never see it (owner-only).
  const badges = entries.find((item) => item.id === "top-rated");
  if (!compliance.length && !badges) return null;
  return (
    <>
      {badges ? (
        <nav
          className="ke-menu-group mt-6"
          aria-label={t("navBusiness")}
          data-ke="owner-business-menu"
        >
          <h2 className="px-3 py-2 text-sm font-semibold">{t("navBusiness")}</h2>
          <MenuRow
            to={deskHrefForLocale(badges.href!, pathname)}
            search={badges.search}
            label={t("badgesNav")}
            icon="rate"
            marker="top-rated"
          />
        </nav>
      ) : null}
      {compliance.length ? (
        <nav
          className="ke-menu-group mt-6"
          aria-label={t("navComplianceFunding")}
          data-ke="owner-compliance-menu"
        >
          <h2 className="px-3 py-2 text-sm font-semibold">{t("navComplianceFunding")}</h2>
          {compliance.map((item) => (
            <MenuRow
              key={item.id}
              to={deskHrefForLocale(item.href!, pathname)}
              label={item.labelKey ? t(item.labelKey) : item.label}
              icon={item.id === "inspection-sync" ? "verify" : "benefits"}
              marker={item.id}
            />
          ))}
        </nav>
      ) : null}
    </>
  );
}

export function PhoneCategoryMenu({ host }: { host: boolean }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const { session } = useSessionDesks();
  const chrome = useRoleChrome();
  const fr = locale === "fr";
  const signedIn = Boolean(user);
  const staffView = host && session?.centreOwner === false;
  const grants = staffView ? session?.centreGrants : null;
  const groups = (host ? hostGroups(pathname) : parentGroups(pathname, locale, signedIn))
    .map((group) => ({
      ...group,
      rows: staffView
        ? group.rows.filter((row) =>
            staffPhoneMarkerAllowed(row.marker, grants, session?.centreCanInvite === true),
          )
        : group.rows,
    }))
    .map((group) => ({
      ...group,
      rows: signedIn ? group.rows : group.rows.filter((row) => !GUEST_HIDDEN.has(row.marker)),
    }))
    .filter((group) => group.rows.length > 0);
  const name = user?.displayName || user?.primaryEmail || t("account");
  return (
    <section className="ke-phone-cats" data-ke="phone-menu-groups">
      <header className="ke-phone-cats-title">
        <h1>{t("navMenu")}</h1>
      </header>
      {signedIn ? (
        <Link
          to={menuDeskPath(pathname)}
          search={{ screen: "account" }}
          className="ke-phone-cats-profile"
        >
          <span aria-hidden="true">{(user?.displayName || "K").slice(0, 1).toUpperCase()}</span>
          <span>
            <strong>{name}</strong>
            <em>{fr ? "Voir le profil" : "View profile"}</em>
          </span>
        </Link>
      ) : (
        <Link
          to={localePath("/login", locale)}
          search={{ intent: "in", next: menuDeskPath(pathname) }}
          className="ke-press mt-4 flex min-h-24 items-center rounded-[1.25rem] bg-primary px-5 text-lg font-semibold text-primary-fg touch-manipulation"
          data-ke="menu-sign-in"
        >
          {t("menuSignInCard")}
        </Link>
      )}
      <OwnerComplianceMenu ownerDesk={host} />
      {groups.map((group) => (
        <nav key={group.en} aria-label={fr ? group.fr : group.en}>
          <h2>{fr ? group.fr : group.en}</h2>
          {group.rows.map((row) => (
            <MenuRow
              key={row.marker}
              to={row.to}
              search={row.search}
              label={
                staffView && row.marker === "hours"
                  ? fr
                    ? "Vos heures"
                    : "Your hours"
                  : fr
                    ? row.fr
                    : row.en
              }
              icon={row.icon}
              marker={`phone-${row.marker}`}
            />
          ))}
        </nav>
      ))}
      <DeskSwitcher />
      {user ? (
        <div className="ke-phone-cats-actions" data-ke="menu-account-actions">
          {/* N-37: Sign out comes first. It is never below Delete account. */}
          <button
            type="button"
            data-ke="menu-sign-out"
            onClick={() => void signOut(signOutTarget({ role: chrome.role, pathname, locale }))}
          >
            <MenuGlyph id="logout" />
            {t("signOut")}
          </button>
          <Link to={localePath("/delete-account", locale)} data-ke="menu-delete-account">
            {t("deleteAccount")}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
