import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link } from "@tanstack/react-router";
import {
  Accessibility,
  Award,
  Ban,
  Bell,
  BadgeCheck,
  BookOpen,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  Clock,
  CreditCard,
  FileText,
  Eye,
  Heart,
  Landmark,
  Languages,
  Layers,
  MessageCircle,
  Route,
  Search,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Sprout,
  Sun,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { CountBadge } from "@/components/count-badge";
import type { AccountMenuGroupId, AccountMenuMarker, AccountMenuPanel } from "@/lib/website-header";
import { WELCOME_PARENT } from "@/lib/first-run";
import { requestReplay } from "@/lib/first-run-client";
import { cn } from "@/lib/utils";

/**
 * The grouped "Menu" a laptop opens from the menu pill, for a visitor and a parent
 * (Kyle approved the draft, 5 Dec 2026). Same words and rows as the phone and tablet Menu
 * pages, drawn wide: a title, cards across the top, then the groups in three columns.
 * The rows come from accountMenuPanel (src/lib/website-header.ts).
 */

export type PanelRow = {
  marker: AccountMenuMarker;
  label: string;
  icon: LucideIcon;
  to?: string;
  search?: Record<string, string>;
  /** Shown on the right in place of the chevron, e.g. the language name. */
  value?: string;
  count?: number;
  onSelect?: () => void;
};

export type PanelCards = {
  signIn: { title: string; body: string; signIn: string; createAccount: string; signInTo: string; createTo: string };
  profile: { name: string; subtitle: string; to: string; search?: Record<string, string>; avatar: ReactNode };
  seeAsParent: { title: string; body: string; href: string; onSelect: () => void };
  claim: { title: string; body: string; to: string };
};

const itemFocus =
  "outline-none data-[highlighted]:bg-[#f7f7f7] dark:data-[highlighted]:bg-surface-2";

function Row({ row }: { row: PanelRow }) {
  const Icon = row.icon;
  const inner = (
    <>
      <Icon className="size-[22px] shrink-0" strokeWidth={1.7} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
      {row.count ? <CountBadge count={row.count} marker="account-menu-count" /> : null}
      {row.value ? <span className="shrink-0 text-[13px] text-[#6a6a6a] dark:text-subtle">{row.value}</span> : <ChevronRight className="size-[18px] shrink-0 text-[#8a8a8a]" aria-hidden="true" />}
    </>
  );
  const cls = cn(
    "flex min-h-11 w-full cursor-pointer select-none items-center gap-3 rounded-lg border-b border-[#ebebeb] px-1 text-[14px] text-[#222] dark:border-border dark:text-fg",
    itemFocus,
  );
  if (row.to) {
    return (
      <DropdownMenu.Item asChild onSelect={row.onSelect}>
        <Link to={row.to} search={row.search} className={cls} data-nav={row.marker}>
          {inner}
        </Link>
      </DropdownMenu.Item>
    );
  }
  return (
    <DropdownMenu.Item className={cls} onSelect={row.onSelect} data-nav={row.marker}>
      {inner}
    </DropdownMenu.Item>
  );
}

function CardLink({ to, search, marker, children, tone }: { to: string; search?: Record<string, string>; marker: string; children: ReactNode; tone?: "plain" | "navy" }) {
  return (
    <DropdownMenu.Item asChild>
      <Link
        to={to}
        search={search}
        data-nav={marker}
        className={cn(
          "flex min-h-14 items-center gap-3 rounded-2xl px-4 py-3 outline-none",
          tone === "navy" ? "bg-primary text-primary-fg" : "bg-white text-[#222] shadow-[0_0_0_1px_#ebebeb,0_2px_8px_rgba(0,0,0,0.06)] dark:bg-[#1c2538] dark:text-fg dark:shadow-[0_0_0_1px_var(--border)]",
          itemFocus,
        )}
      >
        {children}
      </Link>
    </DropdownMenu.Item>
  );
}

export function AccountMenuPanelContent({
  panel,
  title,
  groupTitle,
  rowFor,
  cards,
  signOut,
  deleteHref,
  deleteLabel,
  signOutLabel,
}: {
  panel: AccountMenuPanel;
  title: string;
  groupTitle: (id: AccountMenuGroupId) => string;
  rowFor: (marker: AccountMenuMarker) => PanelRow | null;
  cards: PanelCards;
  signOut: () => void;
  deleteHref: string;
  deleteLabel: string;
  signOutLabel: string;
}) {
  return (
    <div data-ke="account-menu-panel">
      <h2 className="mb-4 text-[22px] font-bold tracking-[-0.02em] text-[#222] dark:text-fg">{title}</h2>
      <div className="grid grid-cols-2 gap-3">
        {panel.cards.map((card) => {
          if (card === "sign-in") {
            return (
              <div key={card} className="flex flex-col gap-3 rounded-2xl bg-primary p-4 text-primary-fg" data-ke="menu-panel-sign-in">
                <div>
                  <p className="text-[17px] font-bold">{cards.signIn.title}</p>
                  <p className="mt-0.5 text-[13px] opacity-85">{cards.signIn.body}</p>
                </div>
                <div className="flex gap-2">
                  <DropdownMenu.Item asChild>
                    <Link to={cards.signIn.signInTo} search={{ intent: "in" }} data-nav="sign-in" className={cn("inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-white px-3 text-sm font-bold text-primary", itemFocus)}>
                      {cards.signIn.signIn}
                    </Link>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item asChild>
                    <Link to={cards.signIn.createTo} search={{ intent: "up" }} data-nav="create-account" className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full px-3 text-sm font-bold text-primary-fg outline-none ring-[1.5px] ring-inset ring-white data-[highlighted]:bg-white/10">
                      {cards.signIn.createAccount}
                    </Link>
                  </DropdownMenu.Item>
                </div>
              </div>
            );
          }
          if (card === "profile") {
            return (
              <CardLink key={card} to={cards.profile.to} search={cards.profile.search} marker="profile">
                {cards.profile.avatar}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-bold">{cards.profile.name}</span>
                  <span className="block text-[13px] text-[#6a6a6a] dark:text-subtle">{cards.profile.subtitle}</span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-[#8a8a8a]" aria-hidden="true" />
              </CardLink>
            );
          }
          if (card === "see-as-parent") {
            return (
              <DropdownMenu.Item asChild key={card} onSelect={cards.seeAsParent.onSelect}>
                <a
                  href={cards.seeAsParent.href}
                  data-nav="see-as-parent"
                  className={cn("flex min-h-14 items-center gap-3 rounded-2xl bg-primary px-4 py-3 text-primary-fg outline-none", itemFocus)}
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-fg/15">
                    <Eye className="size-[22px]" strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold">{cards.seeAsParent.title}</span>
                    <span className="block text-[13px] opacity-85">{cards.seeAsParent.body}</span>
                  </span>
                  <ChevronRight className="size-[18px] shrink-0" aria-hidden="true" />
                </a>
              </DropdownMenu.Item>
            );
          }
          return (
            <CardLink key={card} to={cards.claim.to} marker="claim">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-soft text-primary">
                <Building2 className="size-[22px]" strokeWidth={1.8} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold">{cards.claim.title}</span>
                <span className="block text-[13px] text-[#6a6a6a] dark:text-subtle">{cards.claim.body}</span>
              </span>
              <ChevronRight className="size-[18px] shrink-0 text-[#8a8a8a]" aria-hidden="true" />
            </CardLink>
          );
        })}
      </div>
      <div className={cn("mt-5 gap-x-8", panel.columns === 2 ? "[column-count:2]" : "[column-count:3]")}>
        {panel.groups.map((group) => {
          const rows = group.rows.map((marker) => rowFor(marker)).filter((row): row is PanelRow => row !== null);
          if (!rows.length) return null;
          return (
            <section key={group.id} className="mb-4 break-inside-avoid" aria-label={groupTitle(group.id)} data-menu-group={group.id}>
              <h3 className="mb-1 text-[15px] font-bold text-[#222] dark:text-fg">{groupTitle(group.id)}</h3>
              {rows.map((row) => (
                <Row key={row.marker} row={row} />
              ))}
            </section>
          );
        })}
        {panel.footer.length ? (
          <div className="break-inside-avoid pt-1">
            {panel.footer.includes("sign-out") ? (
              <DropdownMenu.Item className={cn("flex min-h-11 cursor-pointer items-center rounded-lg px-1 text-[14px] font-bold text-danger", itemFocus)} onSelect={signOut} data-nav="sign-out">
                {signOutLabel}
              </DropdownMenu.Item>
            ) : null}
            {panel.footer.includes("delete-account") ? (
              <DropdownMenu.Item asChild>
                <Link to={deleteHref} data-nav="delete-account" className={cn("flex min-h-11 items-center rounded-lg px-1 text-[12.5px] text-[#6a6a6a] underline-offset-4 hover:underline dark:text-subtle", itemFocus)}>
                  {deleteLabel}
                </Link>
              </DropdownMenu.Item>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export const PANEL_ICONS: Partial<Record<AccountMenuMarker, LucideIcon>> = {
  search: Search,
  saved: Heart,
  alerts: Bell,
  messages: MessageCircle,
  tours: ClipboardCheck,
  "tour-calendar": CalendarDays,
  waitlists: BadgeCheck,
  "daily-care": BookOpen,
  "centre-tools": Building2,
  children: Users,
  family: Share2,
  documents: FileText,
  stories: Sprout,
  account: Settings,
  notifications: Bell,
  payments: CreditCard,
  pay: Wallet,
  language: Languages,
  appearance: Sun,
  accessibility: Accessibility,
  help: CircleHelp,
  guides: BookOpen,
  resources: Layers,
  blocked: Ban,
  legal: Shield,
  privacy: Shield,
  terms: FileText,
  tour: Route,
  "hours-spots": Clock,
  team: Users,
  "licence-documents": ShieldCheck,
  badges: Award,
  earnings: Wallet,
  "inspection-sync": ClipboardCheck,
  subsidy: Landmark,
};

export function startTour() {
  requestReplay(WELCOME_PARENT);
}
