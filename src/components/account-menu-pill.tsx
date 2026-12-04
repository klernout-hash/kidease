import type { ReactNode } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Link, useRouterState } from "@tanstack/react-router";
import { Menu, UserRound } from "lucide-react";
import { ProfileAvatar } from "@/components/profile-avatar";
import { useRoleChrome } from "@/components/role-chrome";
import { useSessionDesks } from "@/components/session-desks";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { signOut } from "@/lib/auth/client";
import { accountSearch } from "@/lib/desks";
import { accountDeskPath, inboxListPath, menuDeskPath, parentDeskPath, providerDeskPath } from "@/lib/desk-nav";
import { startGuestViewCookie } from "@/lib/guest-view";
import { languageMeta } from "@/lib/languages";
import { localePath } from "@/lib/locale-path";
import { signOutTarget } from "@/lib/sign-out-target";
import type { Locale } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

/**
 * Website header on a laptop (Kyle, 4 Dec 2026): one round button, menu lines and the
 * photo, like Airbnb's. It opens a short list for the person who is looking:
 * - Visitor: Sign in, Create account, Claim your daycare, Get help, Language.
 * - Parent: Messages, Tours, Saved, Profile, Account settings, Claim your daycare, Get help, Sign out.
 * - Daycare: Today, Messages, Listings, See KidEase as a parent, Account settings, Get help, Sign out.
 * The button is still a link to /menu, so a new tab or a click before the page is ready
 * opens the full Menu.
 */

type Entry =
  | { kind: "link"; label: string; to: string; search?: Record<string, string>; bold?: boolean; marker: string }
  | { kind: "href"; label: string; href: string; onSelect?: () => void; marker: string }
  | { kind: "action"; label: string; onSelect: () => void; marker: string }
  | { kind: "sep"; marker: string };

const itemClass =
  "flex min-h-11 w-full cursor-pointer select-none items-center px-[18px] text-[15px] text-[#222] outline-none data-[highlighted]:bg-[#f7f7f7] dark:text-fg dark:data-[highlighted]:bg-surface-2";

export function AccountMenuPill({ signedIn }: { signedIn: boolean }) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const chrome = useRoleChrome();
  const { user } = useCurrentUserState();
  const { session, sticky } = useSessionDesks();
  const menu = menuDeskPath(pathname);
  const headerUser = chrome.guestView ? null : user;
  const staffViewer = session?.centreRole === "staff" || session?.centreRole === "read_only";
  const daycare = chrome.role === "provider";
  const accountTo = accountDeskPath(pathname);
  const accountQuery = accountSearch(sticky, session?.centreRole);
  const help = localePath("/help", locale);
  const claim = localePath("/claim", locale);
  const doSignOut = () => void signOut(signOutTarget({ role: chrome.role, pathname, locale }));

  let entries: Entry[];
  if (!signedIn) {
    const language = t("accountMenuLanguage").replace("{name}", languageMeta(locale as Locale).native);
    entries = [
      { kind: "link", label: t("signIn"), to: localePath("/login", locale), search: { intent: "in" }, bold: true, marker: "sign-in" },
      { kind: "link", label: t("profileCreateAccount"), to: localePath("/login", locale), search: { intent: "up" }, marker: "create-account" },
      { kind: "sep", marker: "s1" },
      { kind: "link", label: t("accountMenuClaim"), to: claim, marker: "claim" },
      { kind: "link", label: t("menuGetHelp"), to: help, marker: "help" },
      { kind: "link", label: language, to: menu, marker: "language" },
    ];
  } else if (daycare) {
    const desk = providerDeskPath(pathname);
    entries = [
      { kind: "link", label: t("todayHome"), to: desk, search: { desk: "today" }, bold: true, marker: "today" },
      { kind: "link", label: t("messages"), to: inboxListPath(pathname), search: { view: "centre" }, bold: true, marker: "messages" },
      ...(staffViewer
        ? []
        : ([
            { kind: "link", label: t("deskNavListings"), to: desk, search: { desk: "listings" }, bold: true, marker: "listings" },
          ] as Entry[])),
      { kind: "sep", marker: "s1" },
      ...(staffViewer
        ? []
        : ([
            { kind: "href", label: t("guestViewAsParent"), href: localePath("/", locale), onSelect: () => startGuestViewCookie(), marker: "see-as-parent" },
          ] as Entry[])),
      { kind: "link", label: t("menuAccountSettings"), to: accountTo, search: accountQuery, marker: "account" },
      { kind: "sep", marker: "s2" },
      { kind: "link", label: t("menuGetHelp"), to: help, marker: "help" },
      { kind: "action", label: t("signOut"), onSelect: doSignOut, marker: "sign-out" },
    ];
  } else if (chrome.role === "parent" || !chrome.role) {
    const parent = parentDeskPath(pathname);
    entries = [
      { kind: "link", label: t("messages"), to: inboxListPath(pathname), search: { view: "family" }, bold: true, marker: "messages" },
      { kind: "link", label: t("navTours"), to: parent, search: { tab: "tours" }, bold: true, marker: "tours" },
      { kind: "link", label: t("saved"), to: parent, search: { tab: "saved" }, bold: true, marker: "saved" },
      { kind: "sep", marker: "s1" },
      { kind: "link", label: t("profile"), to: menu, marker: "profile" },
      { kind: "link", label: t("menuAccountSettings"), to: accountTo, search: accountQuery, marker: "account" },
      { kind: "link", label: t("accountMenuClaim"), to: claim, marker: "claim" },
      { kind: "sep", marker: "s2" },
      { kind: "link", label: t("menuGetHelp"), to: help, marker: "help" },
      { kind: "action", label: t("signOut"), onSelect: doSignOut, marker: "sign-out" },
    ];
  } else {
    // Admin, support and government keep their own Menu page; the list points there.
    entries = [
      { kind: "link", label: t("navMenu"), to: menu, bold: true, marker: "menu" },
      { kind: "link", label: t("menuAccountSettings"), to: accountTo, search: accountQuery, marker: "account" },
      { kind: "sep", marker: "s1" },
      { kind: "link", label: t("menuGetHelp"), to: help, marker: "help" },
      { kind: "action", label: t("signOut"), onSelect: doSignOut, marker: "sign-out" },
    ];
  }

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

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <a
          href={menu}
          data-ke="desk-menu-button"
          data-menu="account-pill"
          aria-label={t("accountMenuLabel")}
          title={t("accountMenuLabel")}
          onClick={(event) => {
            // A plain click opens the list; a new-tab click follows the link to /menu.
            if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) event.preventDefault();
          }}
          className="flex h-12 min-h-11 shrink-0 items-center gap-2.5 rounded-full border border-[#dddddd] bg-white pl-3.5 pr-1.5 text-[#222] shadow-[0_2px_8px_rgba(0,0,0,0.08)] transition-shadow duration-150 ease-out hover:shadow-[0_2px_12px_rgba(0,0,0,0.16)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary data-[state=open]:shadow-[0_2px_12px_rgba(0,0,0,0.16)] touch-manipulation dark:border-border dark:bg-[#1c2538] dark:text-fg"
        >
          <Menu className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
          {avatar}
        </a>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={10}
          data-ke="account-menu"
          style={{ fontFamily: '-apple-system, "SF Pro Text", "Inter", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif' }}
          className="z-[90] w-[260px] rounded-2xl bg-white py-2 shadow-[0_8px_28px_rgba(0,0,0,0.16)] outline-none dark:bg-[#1c2538]"
        >
          {entries.map((entry) => {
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
                </Link>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
