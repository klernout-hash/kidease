import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, Search } from "lucide-react";
import { RouteBack } from "@/components/menu-leaf-back";
import { NotificationBell } from "@/components/notification-bell";
import { deskWorkSnapshot, publishDeskSearch, subscribeDeskWork } from "@/lib/desk-work";
import { useRoleChrome } from "@/components/role-chrome";
import { stripLocalePrefix } from "@/lib/locale-path";
import { useSessionDesks } from "@/components/desk-switcher";
import { useWebsiteLayout } from "@/lib/use-website-layout";
import { useCopy } from "@/lib/use-copy";
import { useRouterState } from "@tanstack/react-router";

function placeholderFor(role: string, path: string, fr: boolean): string {
  if (role === "government") return fr ? "Chercher les centres permis" : "Search licensed centres";
  if (role === "admin" || role === "support") return fr ? "Chercher centres, comptes, billets" : "Search centres, users, tickets";
  if (path.includes("listings")) return fr ? "Chercher vos centres" : "Search your centres";
  return fr ? "Chercher familles, personnel, visites" : "Search families, staff, tours";
}

/** Roles whose desk uses the work header (switcher, search, bell). */
export function workDeskRole(role: string | null | undefined): boolean {
  return role === "provider" || role === "admin" || role === "government" || role === "support";
}

/** On desktop, staff and oversight desks keep their tools just below the site header. */
export function useDeskToolsBelowHeader(): boolean {
  const website = useWebsiteLayout();
  const { role } = useRoleChrome();
  const { session } = useSessionDesks();
  return website && (role !== "provider" || session?.centreRole === "staff" || session?.centreRole === "read_only");
}

/** Centre switcher and search for work desks. */
export function DeskWorkHeader({ belowHeader = false }: { belowHeader?: boolean }) {
  const chrome = useRoleChrome();
  const { locale } = useCopy();
  const fr = locale === "fr";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.searchStr });
  const work = useSyncExternalStore(subscribeDeskWork, deskWorkSnapshot, deskWorkSnapshot);
  const role = chrome.role || "";
  // Pages outside the desk route (inbox, inspection sync, subsidy) keep the centre
  // name the desk last showed, instead of falling back to "Daycare desk".
  const [lastLabel, setLastLabel] = useState("");
  useEffect(() => {
    const key = `ke-desk-work-label-${role}`;
    try {
      if (work.label) sessionStorage.setItem(key, work.label);
      else setLastLabel(sessionStorage.getItem(key) || "");
    } catch {
      /* private mode */
    }
  }, [work.label, role]);
  if (!workDeskRole(role)) return null;
  const path = `${stripLocalePrefix(pathname)}${search || ""}`;
  const fallback = role === "government" ? "Government desk" : role === "admin" || role === "support" ? "Admin desk" : "Daycare desk";
  const label = work.label || lastLabel || fallback;
  return (
    <div className="ke-gutter mx-auto flex min-h-14 w-full items-center gap-3 py-2" data-ke="desk-work-header">
      {belowHeader ? null : <RouteBack placement="app" className="ke-work-back" />}
      <details className="relative shrink-0">
        <summary className="switcher flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full bg-white px-3 text-sm font-bold text-[#0D1433] dark:bg-[#1c2538] dark:text-[#E6EBF5]">
          {/* dir="auto": a Latin centre name in Arabic is cut at its end, not its start. */}
          <span dir="auto" className="max-w-[12rem] truncate min-[900px]:max-w-[18rem]">{label}</span>
          <ChevronDown className="size-4" aria-hidden="true" />
        </summary>
        {work.options.length ? (
          <div className="absolute left-0 z-30 mt-1 min-w-52 rounded-2xl bg-white p-2 shadow-card ring-1 ring-border dark:bg-[#1c2538]">
            {work.options.map((option) => (
              <a key={option.id} href={option.href} className="flex min-h-11 items-center rounded-xl px-2 text-sm font-medium hover:bg-surface-2">
                {option.label}
              </a>
            ))}
          </div>
        ) : null}
      </details>
      <label className="search relative min-w-0 flex-1">
        <span className="sr-only">{placeholderFor(role, path, fr)}</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          type="search"
          enterKeyHint="search"
          data-ke="desk-work-search"
          placeholder={placeholderFor(role, path, fr)}
          className="h-11 w-full rounded-full bg-white pl-9 pr-3 text-sm ring-1 ring-border dark:bg-[#1c2538]"
          onChange={(event) => publishDeskSearch(event.target.value)}
          onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
        />
      </label>
      {belowHeader ? null : <NotificationBell />}
    </div>
  );
}
