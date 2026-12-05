import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Bell, ChevronRight, CircleHelp, Gift, Globe, Lock, ShieldCheck, Smile, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useCopy } from "@/lib/use-copy";
import { localePath } from "@/lib/locale-path";

/**
 * Parent Account hub (Kyle picked option B, Dec 5).
 * A profile card, then four short groups of rows. Each row opens one sub-page.
 * Laptop: identity card on the left with Sign out and a quiet Delete account,
 * the groups on the right. Tablet and phone: card on top, one list below.
 */
export type AccountHubSection =
  | "profile"
  | "children"
  | "security"
  | "alerts"
  | "wallet"
  | "appearance"
  | "export"
  | "refer"
  | "delete";

export type AccountHubRowId =
  | "personal"
  | "children"
  | "security"
  | "notifications"
  | "wallet"
  | "language"
  | "privacy"
  | "help"
  | "share";

export type AccountHubGroup = {
  id: "family" | "account" | "prefs" | "support";
  rows: AccountHubRowId[];
};

/** Group and row order. The order is the design, so tests read it. */
export const ACCOUNT_HUB_GROUPS: AccountHubGroup[] = [
  { id: "family", rows: ["personal", "children"] },
  { id: "account", rows: ["security", "notifications", "wallet"] },
  { id: "prefs", rows: ["language", "privacy"] },
  { id: "support", rows: ["help", "share"] },
];

/** Which account section each row opens. Help is a page of its own. */
export const ACCOUNT_HUB_TARGET: Record<AccountHubRowId, AccountHubSection | "help"> = {
  personal: "profile",
  children: "children",
  security: "security",
  notifications: "alerts",
  wallet: "wallet",
  language: "appearance",
  privacy: "export",
  help: "help",
  share: "refer",
};

const ICON: Record<AccountHubRowId, LucideIcon> = {
  personal: UserRound,
  children: Smile,
  security: ShieldCheck,
  notifications: Bell,
  wallet: Wallet,
  language: Globe,
  privacy: Lock,
  help: CircleHelp,
  share: Gift,
};

export type AccountHubProps = {
  userId: string;
  photo?: string | null;
  name: string;
  email: string;
  city?: string | null;
  /** Rows to show. A row the viewer may not open is left out. */
  rows: ReadonlySet<AccountHubRowId>;
  /** Short preview on the right of a row (Visa ···· 4242, English, On). */
  values: Partial<Record<AccountHubRowId, string>>;
  /** Rows whose preview is still loading show a quiet skeleton instead of an empty value. */
  pending?: Partial<Record<AccountHubRowId, boolean>>;
  cityPending?: boolean;
  showDelete: boolean;
  accountTo: string;
  sectionSearch: (section: AccountHubSection) => Record<string, unknown>;
  viewProfileSearch: Record<string, unknown>;
  onSignOut: () => void;
};

function HubRow({
  id,
  label,
  value,
  pending,
  to,
  search,
  helpTo,
}: {
  id: AccountHubRowId;
  label: string;
  value?: string;
  pending?: boolean;
  to: string;
  search: Record<string, unknown>;
  helpTo: string;
}) {
  const Icon = ICON[id];
  const cls =
    "flex min-h-[52px] items-center gap-3.5 border-t border-border px-[18px] text-[15px] font-semibold text-fg touch-manipulation first:border-t-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40 lg:text-[15.5px]";
  const body: ReactNode = (
    <>
      <Icon className="size-[22px] shrink-0 text-primary" strokeWidth={1.8} aria-hidden />
      <span className="min-w-0 truncate">{label}</span>
      {value ? (
        <span className="ms-auto max-w-[45%] truncate text-sm font-medium text-subtle" data-ke={`account-hub-value-${id}`}>
          {value}
        </span>
      ) : pending ? (
        <span className="ms-auto h-3.5 w-20 animate-pulse rounded-full ke-skeleton motion-reduce:animate-none" aria-hidden data-ke={`account-hub-skeleton-${id}`} />
      ) : (
        <span className="ms-auto" aria-hidden />
      )}
      <ChevronRight className="size-[18px] shrink-0 text-muted" aria-hidden />
    </>
  );
  if (ACCOUNT_HUB_TARGET[id] === "help") {
    return (
      <Link to={helpTo} data-ke={`account-hub-row-${id}`} className={cls}>
        {body}
      </Link>
    );
  }
  return (
    <Link to={to} search={search} data-ke={`account-hub-row-${id}`} className={cls}>
      {body}
    </Link>
  );
}

export function AccountHub(props: AccountHubProps) {
  const { t, locale } = useCopy();
  const helpTo = localePath("/help", locale);
  const labels: Record<AccountHubRowId, string> = {
    personal: t("accountHubPersonalInfo"),
    children: t("children"),
    security: t("loginSecurity"),
    notifications: t("accountHubNotifications"),
    wallet: t("walletTitle"),
    language: t("accountHubLanguage"),
    privacy: t("accountHubPrivacy"),
    help: t("menuGetHelp"),
    share: t("referFriend"),
  };
  const headings: Record<AccountHubGroup["id"], string> = {
    family: t("accountHubGroupFamily"),
    account: t("accountHubGroupAccount"),
    prefs: t("accountHubGroupPrefs"),
    support: t("accountHubGroupSupport"),
  };
  const sub = [t("accountHubParentRole"), props.city].filter(Boolean).join(" · ");

  return (
    <div
      data-ke="account-hub"
      className="mx-auto grid w-full max-w-[680px] gap-x-10 pb-4 lg:max-w-[1080px] lg:grid-cols-[330px_minmax(0,1fr)]"
    >
      <h1 className="font-display text-[1.65rem] font-extrabold tracking-[-0.02em] max-md:sr-only lg:col-start-1 lg:mb-[18px] lg:text-[2rem]">
        {t("account")}
      </h1>
      {/* On laptop this column holds the identity card and the exit actions. Below laptop its children join the page flow. */}
      <div className="contents lg:col-start-1 lg:row-start-2 lg:block">
        <section
          data-ke="account-hub-card"
          aria-label={props.name}
          className="order-1 mt-3 flex items-center gap-3.5 rounded-[20px] border border-border bg-surface px-3.5 py-3 shadow-sm md:mt-4 md:gap-[18px] md:rounded-3xl md:p-[22px] lg:mt-0 lg:flex-col lg:rounded-b-none lg:border-b-0 lg:px-7 lg:pb-5 lg:pt-7 lg:text-center"
        >
          <ProfileAvatar
            userId={props.userId}
            fallback={props.photo}
            name={props.name}
            size="sm"
            className="size-[52px] bg-primary text-primary-fg md:size-[72px] lg:size-[104px] [&>span]:text-lg md:[&>span]:text-2xl lg:[&>span]:text-4xl"
          />
          <div className="min-w-0 flex-1 lg:flex-none lg:w-full">
            <p className="truncate text-[17px] font-extrabold md:text-xl lg:mt-1 lg:text-[22px]" data-ke="account-hub-name">
              {props.name}
            </p>
            {sub || props.cityPending ? (
              <p className="flex items-center gap-1.5 truncate text-[12.5px] text-subtle md:text-sm lg:mt-1 lg:justify-center">
                <span className="truncate">{sub}</span>
                {props.cityPending ? <span className="inline-block h-3 w-14 animate-pulse rounded-full ke-skeleton motion-reduce:animate-none" aria-hidden data-ke="account-hub-skeleton-city" /> : null}
              </p>
            ) : null}
            {props.email ? <p className="hidden truncate text-sm text-subtle md:block lg:mt-0.5" data-ke="account-hub-email">{props.email}</p> : null}
          </div>
          <Link
            to={props.accountTo}
            search={props.viewProfileSearch}
            data-ke="account-hub-view-profile"
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-2 text-sm font-bold text-primary touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:border-[1.5px] md:border-primary md:px-5 lg:mt-3 lg:w-full"
          >
            {t("accountHubViewProfile")}
          </Link>
        </section>

        <div
          data-ke="account-session-actions"
          className="order-3 mt-3 flex items-center justify-between gap-3 md:mt-[22px] lg:mt-0 lg:flex-col lg:rounded-b-3xl lg:border lg:border-t-0 lg:border-border lg:bg-surface lg:px-7 lg:pb-6 lg:pt-0 lg:shadow-sm"
        >
          <span aria-hidden className="hidden w-full border-t border-border lg:mb-5 lg:block" />
          <button
            type="button"
            data-ke="account-sign-out"
            onClick={props.onSignOut}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full border-[1.5px] border-fg bg-surface px-5 text-[15px] font-bold text-fg touch-manipulation lg:w-full"
          >
            {t("signOut")}
          </button>
          {props.showDelete ? (
            <Link
              to={props.accountTo}
              search={props.sectionSearch("delete")}
              data-ke="account-section-delete"
              className="inline-flex min-h-11 items-center justify-center rounded-full px-1 text-sm font-bold text-danger touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              {t("deleteAccount")}
            </Link>
          ) : null}
        </div>
      </div>

      <nav
        data-ke="account-sections"
        aria-label={t("menuAccountSettings")}
        className="order-2 mt-3 space-y-3 md:mt-5 md:space-y-5 lg:col-start-2 lg:row-start-2 lg:mt-0 lg:space-y-4"
      >
        {ACCOUNT_HUB_GROUPS.map((group) => {
          const rows = group.rows.filter((row) => props.rows.has(row));
          if (!rows.length) return null;
          return (
            <section key={group.id} data-ke={`account-hub-group-${group.id}`}>
              <h2 className="mb-2 hidden ps-1 text-xs font-bold uppercase tracking-[0.06em] text-subtle md:block">{headings[group.id]}</h2>
              <div className="overflow-hidden rounded-[20px] border border-border bg-surface shadow-sm">
                {rows.map((row) => {
                  const target = ACCOUNT_HUB_TARGET[row];
                  const section = target === "help" ? "profile" : target;
                  return (
                    <HubRow
                      key={row}
                      id={row}
                      label={labels[row]}
                      value={props.values[row]}
                      pending={props.pending?.[row] === true}
                      to={props.accountTo}
                      search={props.sectionSearch(section)}
                      helpTo={helpTo}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
      </nav>
    </div>
  );
}

/** "Winnipeg, MB" from a saved place. A street address has digits, so it is left out. */
export function cityFromPlaceLabel(label: string | null | undefined): string | null {
  const text = String(label ?? "").trim();
  if (!text || /\d/.test(text) || text.length > 40) return null;
  return text;
}
