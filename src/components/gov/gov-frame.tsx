import { govTownMatches } from "@/lib/gov/town-search";
import { useEffect, useRef, type ReactNode } from "react";
import { Shell } from "@/components/shell";
import { GovHelp } from "@/components/gov/gov-help";
import { signOut } from "@/lib/auth/client";
import { govCopy, govPath } from "@/lib/gov/copy";
import { GOV_MENU, govGroupOf, govMenuHref, govMenuLabel, type GovSection } from "@/lib/gov/menu";
import { govGroupPages, govPageHref, govPageTitle, type GovLeaf } from "@/lib/gov/desk";
import { regionLabel } from "@/lib/gov/places";
import { setDeskWork } from "@/lib/desk-work";
import type { GovLocale } from "@/lib/gov/aggregate";

function withSearch(path: string, province: string, region: string, city: string) {
  const query = new URLSearchParams();
  if (province) query.set("province", province);
  if (region && region !== "ALL") query.set("region", region);
  if (city && city !== "ALL") query.set("city", city);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

export function scrollGovMain() {
  if (typeof document === "undefined") return;
  document.getElementById("gov-main")?.scrollIntoView({ block: "start" });
}

export function GovFrame({
  locale,
  section,
  page,
  province,
  region: regionProp,
  city: cityProp,
  regions,
  cities: citiesProp,
  asOf,
  orgName,
  onFilter: onFilterProp,
  onSearch: onSearchProp,
  search: searchProp,
  summary,
  children,
}: {
  locale: GovLocale;
  section: GovSection;
  /** A desk page outside the dashboard view. Sets the title, language link, and group row. */
  page?: GovLeaf;
  province: string;
  region?: string;
  city?: string;
  /** Filters show only when regions are passed (dashboard sections). */
  regions?: string[];
  cities?: string[];
  asOf: string;
  orgName: string;
  search?: string;
  onSearch?: (value: string) => void;
  onFilter?: (next: { region?: string; city?: string }) => void;
  summary?: ReactNode;
  children: ReactNode;
}) {
  const copy = govCopy(locale);
  const fr = locale === "fr";
  const other: GovLocale = fr ? "en" : "fr";
  const title = page ? govPageTitle(page, locale) : govMenuLabel(section, locale);
  const group = govGroupOf(page ?? section);
  const groupPages = group === "overview" ? [] : govGroupPages(group);
  const region = regionProp ?? "ALL";
  const city = cityProp ?? "ALL";
  const cities = citiesProp ?? [];
  const search = searchProp ?? "";
  const onSearch = onSearchProp ?? (() => undefined);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;
  const onFilter = onFilterProp ?? (() => undefined);
  const otherHref = page ? govPageHref(other, page) : govMenuHref(other, section);
  useEffect(() => {
    document.title = title;
    scrollGovMain();
  }, [title, section]);
  useEffect(() => {
    setDeskWork({
      label: fr ? "Bureau du gouvernement" : "Government desk",
      options: [
        { id: "overview", label: fr ? "Aperçu" : "Overview", href: fr ? "/fr/gov" : "/gov" },
        { id: "centres", label: fr ? "Centres" : "Centres", href: fr ? "/fr/gov/centres" : "/gov/centres" },
        { id: "inspections", label: fr ? "Inspections" : "Inspections", href: fr ? "/fr/gov/inspection-sync" : "/gov/inspection-sync" },
        { id: "reports", label: fr ? "Rapports" : "Reports", href: fr ? "/fr/gov/reports" : "/gov/reports" },
      ],
    });
    function onDeskSearch(event: Event) {
      onSearchRef.current(String((event as CustomEvent<string>).detail || ""));
    }
    window.addEventListener("kidease-desk-search", onDeskSearch);
    return () => {
      window.removeEventListener("kidease-desk-search", onDeskSearch);
      setDeskWork({ label: "", options: [] });
    };
  }, [fr]);

  const searchNeedle = search.trim().toLowerCase();
  const townMatches = govTownMatches(cities, search);
  return (
    <Shell>
    <div className={`w-full overflow-x-hidden bg-bg pl-[var(--ke-safe-left,env(safe-area-inset-left))] pr-[var(--ke-safe-right,env(safe-area-inset-right))] text-fg ${page === "settings" ? "" : "min-h-dvh"}`} data-ke-shell="desk">
      <a href="#gov-main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:bg-surface focus:px-3 focus:py-2">
        {title}
      </a>
      <header className="mx-auto hidden w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 [[data-desk=0]_&]:flex" data-ke="gov-header">
        <p className="font-display text-lg">KidEase</p>
        <div className="flex flex-wrap items-center gap-2">
          <GovHelp locale={locale} />
          <a
            href={withSearch(otherHref, province, region, city)}
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium underline-offset-4 hover:underline"
          >
            {copy.language}
          </a>
          <a
            href={fr ? "/fr/delete-account" : "/delete-account"}
            data-ke="gov-delete-account"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium touch-manipulation"
          >
            {copy.deleteAccount}
          </a>
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium touch-manipulation"
            onClick={() => void signOut(govPath(locale, "login"))}
          >
            {copy.signOut}
          </button>
        </div>
      </header>
      <nav className="mx-auto hidden w-full flex-wrap gap-1 px-4 pt-2 [[data-desk=0]_&]:flex" aria-label={fr ? "Pages du bureau" : "Government desk pages"}>
        {GOV_MENU.map((item) => {
          const current = item.id === group;
          return (
            <a
              key={item.id}
              href={withSearch(govMenuHref(locale, item.id), province, region, city)}
              data-ke="gov-task"
              data-view={item.id}
              aria-current={current ? "page" : undefined}
              className={
                current
                  ? "inline-flex min-h-11 items-center rounded-full bg-surface px-3 text-sm font-semibold ring-1 ring-border touch-manipulation"
                  : "inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted touch-manipulation"
              }
              onClick={() => scrollGovMain()}
            >
              {fr ? item.fr : item.en}
            </a>
          );
        })}
      </nav>
      {groupPages.length > 1 ? (
          <div className="mx-auto flex w-full flex-wrap gap-1 px-4 pb-2" data-ke="gov-subnav">
            {groupPages.map((item) => {
              const current = page ? item.leaf === page : item.leaf === section;
              return (
                <a
                  key={item.leaf}
                  href={withSearch(govPageHref(locale, item.leaf), province, region, city)}
                  data-ke="gov-subtask"
                  aria-current={current ? "page" : undefined}
                  className={
                    current
                      ? "inline-flex min-h-11 shrink-0 items-center rounded-full bg-surface-2 px-3 text-sm font-semibold underline underline-offset-4 touch-manipulation"
                      : "inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm text-muted touch-manipulation"
                  }
                >
                  {fr ? item.fr : item.en}
                </a>
              );
            })}
          </div>
        ) : null}
      <main id="gov-main" className={`mx-auto w-full px-4 ${page === "settings" ? "pb-5" : "pb-16"}`} data-ke="gov-dashboard">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted">{new Date().toLocaleDateString(fr ? "fr-CA" : "en-CA", { weekday: "long", month: "short", day: "numeric" })}</p>
            <h1 className="ke-desk-title font-display" data-ke="gov-heading">{title}</h1>
          </div>
          {regions && group === "overview" ? (
            <label className="text-sm font-semibold">
              <span className="sr-only">{copy.region}</span>
              <select
                className="h-11 min-w-40 rounded-full bg-white px-3 text-sm ring-1 ring-border"
                value={region}
                data-ke="gov-region"
                onChange={(event) => onFilter({ region: event.target.value, city: "ALL" })}
              >
                {regions.map((item) => (
                  <option key={item} value={item}>
                    {item === "ALL" ? (fr ? "Toutes les régions" : "All regions") : regionLabel(item, locale)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
        <p className="mt-2 text-sm text-muted">{copy.org}: {orgName}</p>
        {/* Server and browser ICU can spell a.m./zone names slightly differently. */}
        <p className="mt-1 text-base" data-ke="gov-as-of" suppressHydrationWarning>
          {copy.asOf} {asOf}
        </p>
        {summary}
        {regions && group !== "overview" ? (
        <div className={`sticky ${groupPages.length > 1 ? "top-28" : "top-14"} z-20 -mx-4 mt-4 border-b border-border bg-bg px-4 py-3`} data-ke="gov-filters">
          <label className="block text-sm font-medium" htmlFor="gov-search">
            {fr ? "Chercher un centre, un permis ou une ville" : "Search a centre, licence, or town"}
            <input
              id="gov-search"
              className="ke-input mt-1 w-full"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || !townMatches.length) return;
                event.preventDefault();
                onFilter({ city: townMatches[0] });
                onSearch("");
              }}
              aria-describedby="gov-search-result"
              data-ke="gov-search"
            />
          </label>
          <div id="gov-search-result" className="mt-2" role="status" aria-live="polite" data-ke="gov-search-result">
            {searchNeedle.length >= 2 ? (
              townMatches.length ? (
                <>
                  <p className="text-sm text-muted">
                    {fr ? "Choisissez une ville pour filtrer les chiffres." : "Pick a town to filter the numbers."}
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {townMatches.map((town) => (
                      <li key={town}>
                        <button
                          type="button"
                          className="inline-flex min-h-11 items-center rounded-full bg-surface px-3 text-sm font-medium ring-1 ring-border touch-manipulation"
                          onClick={() => {
                            onFilter({ city: town });
                            onSearch("");
                          }}
                        >
                          {town}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-sm text-muted">
                  {fr
                    ? `Aucune ville ne correspond à « ${search.trim()} ». Les chiffres ne changent pas.`
                    : `No town matches "${search.trim()}". The numbers have not changed.`}
                </p>
              )
            ) : null}
          </div>
          <details className="mt-3 rounded-[1.4rem] bg-surface px-4 py-2 ring-1 ring-border">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">{fr ? "Province, région et ville" : "Province, region, and city"}</summary>
          <form className="mt-3 grid gap-3 pb-3 sm:grid-cols-3" onSubmit={(event) => event.preventDefault()}>
            <label className="block text-sm font-medium">
              {copy.province}
              <select className="ke-input mt-1 w-full" value={province} disabled data-ke="gov-province-lock">
                <option value={province}>{province}</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              {copy.region}
              <select
                className="ke-input mt-1 w-full"
                value={region}
                onChange={(event) => onFilter({ region: event.target.value, city: "ALL" })}
              >
                {regions.map((item) => (
                  <option key={item} value={item}>
                    {item === "ALL" ? (fr ? "Toutes les régions" : "All regions") : regionLabel(item, locale)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              {copy.city}
              <select className="ke-input mt-1 w-full" value={city} onChange={(event) => onFilter({ city: event.target.value })}>
                {cities.map((item) => (
                  <option key={item} value={item}>
                    {item === "ALL" ? (fr ? "Toutes les villes" : "All cities") : item}
                  </option>
                ))}
              </select>
            </label>
          </form>
          </details>
          <div className="relative mt-3" data-ke="gov-pills">
            <div className="flex min-w-0 gap-2 overflow-x-auto pr-10">
              <a className="inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-semibold text-primary" href={fr ? "/fr/search" : "/search"} data-ke="gov-browse-public">
                {fr ? "Voir les fiches publiques" : "Browse public listings"}
              </a>
              {region !== "ALL" ? (
                <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-surface px-3 text-sm ring-1 ring-border" onClick={() => onFilter({ region: "ALL", city: "ALL" })}>
                  {regionLabel(region, locale)}
                </button>
              ) : null}
              {city !== "ALL" ? (
                <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-surface px-3 text-sm ring-1 ring-border" onClick={() => onFilter({ city: "ALL" })}>
                  {city}
                </button>
              ) : null}
            </div>
            <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-bg to-transparent" data-ke="gov-pill-fade" aria-hidden="true" />
          </div>
        </div>
        ) : null}
        {children}
      </main>
    </div>
    </Shell>
  );
}
