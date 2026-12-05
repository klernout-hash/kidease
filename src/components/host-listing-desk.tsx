import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Building2, Check, ChevronLeft, ChevronRight, Circle, LayoutGrid, List, Plus, Search, X } from "lucide-react";
import { localePath } from "@/lib/locale-path";
import { BuildingPhoto } from "@/components/building-photo";
import { CapacityForm } from "@/components/provider-listing-forms";
import { KidEaseApprovalStrip } from "@/components/kidease-approval";
import { ProviderTrustChecklist } from "@/components/provider-trust";
import { publicApprovalEligible } from "@/lib/approve-live";
import { MAX_LISTING_PHOTOS, kidEaseListingPhoto, realManagedListingPhotos } from "@/lib/listing-photo";
import { centrePublication, filterOwnedCentres } from "@/lib/host-listings-overview";
import { listingCompleteness } from "@/lib/listing-readiness";
import {
  CENTRE_SECTIONS,
  GUIDE_SECTIONS,
  sectionSummary,
  sectionTitle,
  type FamilyGuide,
  type HostSection,
} from "@/lib/host-listing";
import { hostCopy } from "@/lib/host-listing-copy";
import { loadFamilyGuide, saveFamilyGuide } from "@/lib/server/host-calendar";
import { listTourRequests, respondTourRequest } from "@/lib/server/tours";
import type { TourRequest } from "@/lib/types";
import { useCentreWrite } from "@/lib/use-centre-write";
import { useCopy } from "@/lib/use-copy";
import { startGuestViewCookie } from "@/lib/guest-view";
import { cn } from "@/lib/utils";
import { openSpotsConfirmed } from "@/lib/host-style-today";
import type { Daycare } from "@/lib/types";

const VIEW_KEY = "ke-host-listing-view";

export function HostListingsDesk({
  listings,
  onSaved,
  onOpenChange,
  onCreateListing,
  initialSection,
  initialCentre,
}: {
  listings: Daycare[];
  onSaved: () => void | Promise<void>;
  onOpenChange?: (open: boolean) => void;
  /** Opens the existing create-listing form. Claim stays a link to /claim. */
  onCreateListing?: () => void;
  initialSection?: HostSection | null;
  initialCentre?: string | null;
}) {
  const { t, locale } = useCopy();
  const copy = hostCopy(locale);
  const canAdd = useCentreWrite("listing");
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<"cards" | "rows">("cards");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const dialogTitleId = useId();
  const open = listings.find((row) => row.id === openId) ?? null;
  const noPhoto = locale === "fr" ? "Photo non disponible" : "Photo not available";

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(VIEW_KEY);
      if (saved === "rows" || saved === "cards") setView(saved);
    } catch {
      /* private mode */
    }
    try {
      const queued = sessionStorage.getItem("ke-desk-search");
      if (queued) {
        setQuery(queued);
        setSearchOpen(true);
      }
    } catch {
      /* private mode */
    }
    function onDeskSearch(event: Event) {
      const value = String((event as CustomEvent<string>).detail || "");
      setQuery(value);
      setSearchOpen(value.length > 0);
    }
    window.addEventListener("kidease-desk-search", onDeskSearch);
    return () => window.removeEventListener("kidease-desk-search", onDeskSearch);
  }, []);

  useEffect(() => {
    if (!initialSection || !listings.length) return;
    const id = listings.some((row) => row.id === initialCentre) ? initialCentre : listings[0]?.id;
    if (!id) return;
    setOpenId(id);
    onOpenChange?.(true);
  }, [initialSection, initialCentre, listings, onOpenChange]);

  useEffect(() => {
    if (!addOpen) return;
    const root = dialogRef.current;
    const items = () =>
      Array.from(root?.querySelectorAll<HTMLElement>("button, a[href]") ?? []).filter((el) => !el.hasAttribute("disabled"));
    items()[0]?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setAddOpen(false);
        queueMicrotask(() => (returnFocus.current ?? addRef.current)?.focus());
        return;
      }
      if (event.key !== "Tab" || !root) return;
      const focusable = items();
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [addOpen]);

  function choose(id: string | null) {
    setOpenId(id);
    onOpenChange?.(id != null);
  }

  function setViewMode(next: "cards" | "rows") {
    setView(next);
    try {
      sessionStorage.setItem(VIEW_KEY, next);
    } catch {
      /* private mode */
    }
  }

  function openAdd() {
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : addRef.current;
    setAddOpen(true);
  }

  function closeAdd() {
    setAddOpen(false);
    queueMicrotask(() => (returnFocus.current ?? addRef.current)?.focus());
  }

  function cancelSearch() {
    setQuery("");
    setSearchOpen(false);
  }

  function startCreate() {
    closeAdd();
    if (onCreateListing) {
      onCreateListing();
      return;
    }
    const el = document.getElementById("list-new");
    if (el instanceof HTMLDetailsElement) el.open = true;
    el?.scrollIntoView({ block: "start" });
  }

  if (open) {
    return (
      <HostEditor
        daycare={open}
        onBack={() => choose(null)}
        onSaved={onSaved}
        initialSection={open.id === (initialCentre || listings[0]?.id) ? initialSection : null}
      />
    );
  }

  const matches = filterOwnedCentres(listings, query);
  const listed = matches.filter((row) => centrePublication(row.live) === "listed");
  const unpublished = matches.filter((row) => centrePublication(row.live) === "unpublished");
  const groups = [
    listed.length ? { id: "listed" as const, label: copy.listed, rows: listed } : null,
    unpublished.length ? { id: "unpublished" as const, label: copy.notPublished, rows: unpublished } : null,
  ].filter((group) => group != null);

  return (
    <div className="pb-8" data-ke="host-listings" data-view={view}>
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-balance font-display text-[1.75rem] font-bold leading-tight md:text-[2rem]">{copy.yourCentres}</h1>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-border touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={copy.searchCentres}
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(true);
              queueMicrotask(() => searchRef.current?.focus());
            }}
          >
            <Search className="size-5" aria-hidden />
          </button>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-border touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={view === "cards" ? copy.listView : copy.cardView}
            aria-pressed={view === "rows"}
            onClick={() => setViewMode(view === "cards" ? "rows" : "cards")}
          >
            {view === "cards" ? <List className="size-5" aria-hidden /> : <LayoutGrid className="size-5" aria-hidden />}
          </button>
          {canAdd ? (
          <button
            ref={addRef}
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-border touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={copy.addCentre}
            aria-haspopup="dialog"
            aria-expanded={addOpen}
            onClick={openAdd}
          >
            <Plus className="size-5" aria-hidden />
          </button>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        className="mt-3 inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-fg touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-ke="host-add-another"
        onClick={openAdd}
      >
        {copy.addAnother}
      </button>
      {searchOpen ? (
        <div className="mt-3 flex items-center gap-2">
          <label className="sr-only" htmlFor="host-centre-search">
            {copy.searchCentres}
          </label>
          <input
            ref={searchRef}
            id="host-centre-search"
            type="search"
            enterKeyHint="search"
            value={query}
            placeholder={copy.searchPlaceholder}
            data-ke="host-listings-search"
            className="h-11 min-w-0 flex-1 rounded-full border border-border bg-surface px-4 text-base text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onChange={(event) => setQuery(event.target.value)}
            onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                cancelSearch();
              }
            }}
          />
          <button
            type="button"
            className="inline-flex min-h-11 items-center px-2 text-sm font-medium touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={cancelSearch}
          >
            {t("cancel")}
          </button>
        </div>
      ) : null}
      {!listings.length ? (
        <section className="mt-6" data-ke="host-listings-empty">
          <p className="text-sm text-muted">{copy.emptyListings}</p>
        </section>
      ) : null}
      {listings.length && !matches.length ? (
        <section className="mt-6" data-ke="host-listings-empty">
          <p className="text-sm text-muted">{copy.noSearchMatch}</p>
          <button
            type="button"
            className="mt-3 inline-flex min-h-11 items-center font-medium text-primary touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={cancelSearch}
          >
            {copy.clearSearch}
          </button>
        </section>
      ) : null}
      {matches[0] ? <ListingStandout row={matches[0]} fr={locale === "fr"} /> : null}
      <div className="mt-4 space-y-6">
        {groups.map((group) => (
          <section key={group.id} aria-label={group.label}>
            <h2 className="text-sm font-semibold text-fg">{group.label}</h2>
            {view === "rows" ? (
              <ul className="mt-1 divide-y divide-border">
                {group.rows.map((row) => (
                  <li key={row.id}>
                    <CentreRow row={row} copy={copy} noPhoto={noPhoto} layout="rows" onOpen={() => choose(row.id)} />
                  </li>
                ))}
              </ul>
            ) : (
              <ul className="mt-3 grid gap-5 sm:grid-cols-2">
                {group.rows.map((row) => (
                  <li key={row.id}>
                    <CentreRow row={row} copy={copy} noPhoto={noPhoto} layout="cards" onOpen={() => choose(row.id)} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
      {addOpen ? (
        <div className="ke-safe-x fixed inset-0 z-[60] flex items-end justify-center md:items-center" role="presentation">
          <button type="button" className="absolute inset-0 bg-fg/40" aria-label={t("close")} onClick={closeAdd} />
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={dialogTitleId}
            data-ke="host-add-centre"
            className="relative z-10 w-full max-w-lg rounded-t-2xl bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 shadow-card ring-1 ring-border md:rounded-2xl md:pb-5"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id={dialogTitleId} className="font-display text-2xl font-bold">
                {copy.addCentre}
              </h2>
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-full touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={t("close")}
                onClick={closeAdd}
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <p className="mt-1 text-sm text-muted">{copy.addChooserLead}</p>
            <div className="mt-4 flex flex-col gap-2">
              <Link
                to="/claim"
                className="inline-flex min-h-11 items-center rounded-xl px-3 text-base font-semibold text-fg touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={closeAdd}
              >
                {t("providerOnboardingClaim")}
              </Link>
              <button
                type="button"
                className="inline-flex min-h-11 items-center rounded-xl px-3 text-start text-base font-semibold text-fg touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-ke="host-add-create"
                onClick={startCreate}
              >
                {t("providerOnboardingListNew")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function ListingDeskHeader({ listings, onAdd }: { listings: Daycare[]; onAdd?: () => void }) {
  const { locale } = useCopy();
  const fr = locale === "fr";
  const live = listings.filter((row) => row.live).length;
  if (!listings.length) return null;
  return (
    <div className="mb-3 flex w-full min-w-0 flex-wrap items-end justify-between gap-3 min-[900px]:flex-nowrap" data-ke="listings-desk-header">
      <div className="min-w-0">
        <p className="ke-desk-eyebrow">{listings.length} {fr ? (listings.length === 1 ? "centre" : "centres") : (listings.length === 1 ? "centre" : "centres")} · {live} {fr ? "en ligne" : "live"}</p>
        <h2 className="ke-desk-title">{fr ? "Fiches" : "Listings"}</h2>
      </div>
      <div className="ml-auto flex flex-wrap justify-end gap-2">
        <Link to="/claim" className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-semibold text-[#1A3790] ring-1 ring-border">
          {fr ? "Trouver mon centre" : "Find my centre to claim"}
        </Link>
        {onAdd ? (
          <button type="button" className="inline-flex min-h-11 items-center rounded-full bg-[#1A3790] px-4 text-sm font-semibold text-white" onClick={onAdd}>
            {fr ? "Ajouter un centre" : "Add a centre"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function tourInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "•";
}

export function ListingCardGrid({ listings }: { listings: Daycare[] }) {
  const { locale } = useCopy();
  const copy = hostCopy(locale);
  const fr = locale === "fr";
  const noPhoto = fr ? "Photo non disponible" : "Photo not available";
  const [tours, setTours] = useState<TourRequest[]>([]);
  useEffect(() => {
    let live = true;
    void listTourRequests({ data: { desk: "centre" } })
      .then((rows) => {
        if (live) setTours(rows.filter((row) => row.status === "pending"));
      })
      .catch(() => {
        if (live) setTours([]);
      });
    return () => {
      live = false;
    };
  }, [listings.length]);
  if (!listings.length) return null;
  const standout = [...listings].sort((a, b) => listingCompleteness(a).score - listingCompleteness(b).score)[0];
  return (
    <div className="mb-4" data-ke="locked-listing-grid">
      <ul className="grid justify-start gap-4 min-[1100px]:grid-cols-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(16rem, 1fr))" }}>
        {listings.map((row) => (
          <li key={row.id}>
            <CentreRow
              row={row}
              copy={copy}
              noPhoto={noPhoto}
              layout="cards"
              onOpen={() => document.querySelector('[data-ke="age-open-spots"], [data-ke="my-listing-health"]')?.scrollIntoView({ block: "start" })}
            />
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-4 min-[900px]:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="rounded-[22px] bg-white px-[18px] py-4 shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)]" data-ke="listing-tour-requests">
          <div className="mb-1 flex items-center justify-between gap-3">
            <h2 className="font-display text-base font-extrabold">{fr ? "Demandes de visite" : "Tour requests from your listings"}</h2>
            <Link to="/provider" search={{ desk: "tours" }} className="text-sm font-bold text-[#2B4FD8]">{fr ? "Toutes" : "All requests"}</Link>
          </div>
          {tours.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{fr ? "Aucune demande de visite." : "No tour requests yet."}</p>
          ) : (
            <ul>
              {tours.slice(0, 6).map((tour) => {
                const slot = tour.preferredTimes[0];
                const detail = [tour.parentNote, slot?.time, tour.daycareName].filter(Boolean).join(" · ");
                return (
                  <li key={tour.id} className="flex items-center gap-3 border-t border-[#E7EBF4] py-2.5">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#FFB454] to-[#F07A3B] text-[13px] font-extrabold text-white" aria-hidden="true">{tourInitials(tour.childName || tour.parentName || "Tour")}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{tour.childName || tour.parentName || (fr ? "Visite" : "Tour")}</span>
                      <span className="block truncate text-[11.5px] font-semibold text-[#4B5675]">{detail}</span>
                    </span>
                    <button
                      type="button"
                      className="inline-flex h-[34px] min-h-11 items-center rounded-full bg-[#EBF0FF] px-3 text-[13px] font-bold text-[#2B4FD8] touch-manipulation"
                      onClick={() => { void respondTourRequest({ data: { tourId: tour.id, status: "accepted" } }).then(() => setTours((prev) => prev.filter((item) => item.id !== tour.id))); }}
                    >
                      {fr ? "Accepter" : "Accept"}
                    </button>
                    <Link to="/provider" search={{ desk: "tours" }} className="inline-flex h-[34px] min-h-11 items-center rounded-full bg-white px-3 text-[13px] font-bold text-[#0D1433] shadow-[inset_0_0_0_1.5px_#E7EBF4]">
                      {fr ? "Autre heure" : "New time"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <ListingStandout row={standout} fr={fr} />
      </div>
    </div>
  );
}

function ListingStandout({ row, fr }: { row: Daycare; fr: boolean }) {
  const complete = listingCompleteness(row);
  const items = [
    {
      on: Boolean(row.name && (row.address || "").trim() && row.city && complete.hasLicense),
      label: fr ? "Nom, adresse et permis" : "Name, address and licence",
      section: "name" as const,
    },
    { on: complete.hasPhoto, label: fr ? "Ajouter des photos" : "Add photos", section: "photos" as const },
    { on: openSpotsConfirmed(row), label: fr ? "Places ouvertes par âge" : "Set open spots by age", section: "ages" as const },
  ];
  return (
    <section className="rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)]" data-ke="listing-standout">
      <h2 className="font-display text-lg font-extrabold">{fr ? `Faire ressortir ${row.name}` : `Make ${row.name} stand out`}</h2>
      <ul className="mt-3 grid gap-2.5">
        {items.map((item) => (
          <li key={item.label}>
            <Link
              to="/provider"
              search={{ desk: "listings", centre: row.id, section: item.section }}
              data-ke="listing-standout-row"
              className="flex min-h-11 items-center gap-2.5 rounded-xl text-sm font-semibold no-underline touch-manipulation hover:bg-surface-2"
            >
              {item.on ? (
                <span className="grid size-[22px] shrink-0 place-items-center rounded-full bg-[#0E9F6E] text-white" aria-hidden="true"><Check className="size-3.5" strokeWidth={3} /></span>
              ) : (
                <span className="grid size-[22px] shrink-0 place-items-center rounded-full shadow-[inset_0_0_0_2px_#E7EBF4]" aria-hidden="true"><Circle className="size-3 text-transparent" /></span>
              )}
              <span className="min-w-0 flex-1">{item.label}</span>
              <span className="sr-only">{item.on ? (fr ? "Fait" : "Done") : (fr ? "Encore ouvert" : "Still open")}</span>
              <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CentreRow({
  row,
  copy,
  noPhoto,
  layout,
  onOpen,
}: {
  row: Daycare;
  copy: ReturnType<typeof hostCopy>;
  noPhoto: string;
  layout: "cards" | "rows";
  onOpen: () => void;
}) {
  const photo = realManagedListingPhotos(row.photos)[0] ?? "";
  const published = centrePublication(row.live) === "listed";
  const fr = copy.listed === "Publiée";
  const status = published ? (fr ? "En ligne" : "Live") : fr ? "Brouillon" : "Draft";
  const complete = listingCompleteness(row);
  const pct = Math.round((complete.score / 5) * 100);
  const spotChips = row.availabilityKnown
    ? [
        row.spotsToddler > 0 ? `${fr ? "Tout-petit" : "Toddler"} ${row.spotsToddler} ${fr ? "ouverte" : "open"}` : (fr ? "Tout-petit complet" : "Toddler full"),
        row.spotsPreschool > 0 ? `${fr ? "Préscolaire" : "Preschool"} ${row.spotsPreschool}` : (fr ? "Préscolaire complet" : "Preschool full"),
        row.spotsInfant > 0 ? `${fr ? "Nourrisson" : "Infant"} ${row.spotsInfant} ${fr ? "ouverte" : "open"}` : (fr ? "Nourrisson complet" : "Infant full"),
      ]
    : [];
  const action = complete.ready
    ? fr ? "Modifier les places et les heures" : "Edit spots and hours"
    : fr ? "Continuer la fiche" : "Continue setup";
  const alt = photo ? row.name : "";
  const coverClass =
    layout === "rows"
      ? "size-16 shrink-0 rounded-xl object-cover"
      : "h-[150px] w-full rounded-[18px] object-cover";
  return (
    <button
      type="button"
      data-ke="host-listing-card"
      data-layout={layout}
      className={
        layout === "rows"
          ? "flex min-h-11 w-full items-center gap-3 py-3 text-start touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          : "flex w-full flex-col rounded-[24px] bg-white p-3 text-start shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      }
      onClick={onOpen}
    >
      <span className={layout === "rows" ? "relative shrink-0" : "relative block"}>
        {photo ? (
          <BuildingPhoto src={photo} alt={alt} className={coverClass} width={layout === "rows" ? 128 : 640} height={layout === "rows" ? 128 : 300} />
        ) : (
          <span
            className={
              layout === "rows"
                ? "grid size-16 place-items-center rounded-xl bg-[#e7eef8] px-1 text-center text-[11px] leading-tight text-muted"
                : "ke-draft-photo grid h-[150px] w-full place-items-center rounded-[18px]"
            }
            data-ke="host-card-no-photo"
          >
            <span className="sr-only">{noPhoto}</span>
            {/* Branded placeholder: the building mark and one plain next step, never a blank box. */}
            <span className="flex flex-col items-center gap-1.5" aria-hidden={layout === "cards" ? undefined : true}>
              <Building2 className={layout === "rows" ? "size-6 text-[#1A3790]/60" : "size-9 text-[#1A3790]/55"} strokeWidth={1.6} aria-hidden="true" />
              {layout === "cards" ? (
                <span className="ke-draft-photo-label text-[11.5px] font-bold text-[#636C86]">{fr ? "Ajouter 3 photos" : "Add 3 photos"}</span>
              ) : null}
            </span>
          </span>
        )}
        {layout === "cards" ? (
          <span className={`absolute left-2.5 top-2.5 inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-semibold ${published ? "bg-[#E2F7EE] text-[#0B6E4D]" : "bg-[#FFF3D6] text-[#8A5A00]"}`}>
            {status}
          </span>
        ) : null}
      </span>
      <span className={layout === "rows" ? "min-w-0 flex-1" : "mt-3 flex items-start gap-2.5"}>
        <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-extrabold leading-tight text-fg">{row.name}</span>
        <span className="mt-0.5 block truncate text-[11.5px] font-semibold leading-5 text-[#4B5675]">{row.city}</span>
        </span>
        {layout === "cards" ? (
          <span
            className="ke-lock-ring shrink-0"
            style={{ background: `conic-gradient(#2B4FD8 0 ${pct}%, #E7EBF4 ${pct}% 100%)` }}
            aria-label={`${pct}%`}
          >
            <span>{pct}%</span>
          </span>
        ) : null}
      </span>
      <span className={layout === "rows" ? "hidden" : "block"}>
        {layout === "cards" ? (
          <span className="mt-2 flex flex-wrap gap-1">
            {spotChips.length ? spotChips.map((chip) => {
              const full = /full|complet/i.test(chip);
              const sun = /preschool|préscolaire/i.test(chip) && !full;
              const tone = full ? "bg-[#EEF1F7] text-[#4B5675]" : sun ? "bg-[#FFF3D6] text-[#8A5A00]" : "bg-[#E2F7EE] text-[#0B6E4D]";
              return <span key={chip} className={`inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-semibold ${tone}`}>{chip}</span>;
            }) : (
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium text-muted">{fr ? "Aucune place indiquée" : "No spots set"}</span>
            )}
          </span>
        ) : null}
        {layout === "cards" ? (
          <span className={`mt-3 flex h-10 min-h-11 w-full items-center justify-center rounded-full px-4 text-[13.5px] font-bold ${complete.ready ? "bg-[#EBF0FF] text-[#2B4FD8]" : "bg-[#1A3790] text-white"}`}>
            {action}
          </span>
        ) : null}
      </span>
      {layout === "rows" ? (
        <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-[12px] font-semibold leading-4 text-fg ring-1 ring-border">
          {status}
        </span>
      ) : null}
    </button>
  );
}

function PublishedPreview({ slug, locale, prominent = false }: { slug: string; locale: string; prominent?: boolean }) {
  if (!slug) return null;
  const label = locale === "fr" ? "Aperçu de la fiche publiée" : "Preview published listing";
  return (
    <p className={prominent ? "" : "mt-3 text-sm"} data-ke="host-preview">
      <a
        href={localePath(`/daycare/${slug}`, locale)}
        target="_blank"
        rel="noreferrer"
        // Opens the listing the way a family sees it (guest view), with a bar back to the desk.
        onClick={() => startGuestViewCookie()}
        className={
          prominent
            ? "inline-flex min-h-11 items-center justify-center rounded-full bg-[#11151C] px-4 text-sm font-semibold text-white touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:bg-white dark:text-[#11151C]"
            : "inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline"
        }
      >
        {label}
      </a>
      {prominent ? null : (
        <span className="mt-1 block text-muted">
          {locale === "fr"
            ? "Ouvre la page que les parents voient. Ce n’est pas un brouillon."
            : "Opens the page parents see. This is not a draft."}
        </span>
      )}
    </p>
  );
}

function pickSections(source: readonly HostSection[], ids: readonly HostSection[]): HostSection[] {
  return source.filter((id) => ids.includes(id));
}

function sectionGroups(tab: "centre" | "guide", locale: string): Array<{ title: string; ids: HostSection[] }> {
  const fr = locale === "fr";
  if (tab === "guide") {
    return [
      { title: fr ? "Arrivée" : "Arrival", ids: pickSections(GUIDE_SECTIONS, ["dropoff", "bring"]) },
      { title: fr ? "Guide écrit" : "Written guide", ids: pickSections(GUIDE_SECTIONS, ["handbook"]) },
      { title: fr ? "Joindre le centre" : "Reach the centre", ids: pickSections(GUIDE_SECTIONS, ["contact"]) },
    ];
  }
  return [
    { title: fr ? "Nom" : "Name", ids: pickSections(CENTRE_SECTIONS, ["name", "french"]) },
    { title: fr ? "Lieu et heures" : "Place and hours", ids: pickSections(CENTRE_SECTIONS, ["location"]) },
    {
      title: fr ? "Âges, programmes et frais" : "Ages, programs and fees",
      ids: pickSections(CENTRE_SECTIONS, ["ages", "programs", "fees", "languages"]),
    },
    {
      title: fr ? "Repas, lieux et sécurité" : "Meals, place and safety",
      ids: pickSections(CENTRE_SECTIONS, ["meals", "amenities", "safety", "policies"]),
    },
    { title: fr ? "Mots pour les familles" : "Words for families", ids: pickSections(CENTRE_SECTIONS, ["promo", "values"]) },
    { title: fr ? "Vérification" : "Checks", ids: pickSections(CENTRE_SECTIONS, ["health"]) },
  ];
}

function HostEditor({
  daycare,
  onBack,
  onSaved,
  initialSection,
}: {
  daycare: Daycare;
  onBack: () => void;
  onSaved: () => void | Promise<void>;
  initialSection?: HostSection | null;
}) {
  const { t, locale } = useCopy();
  const copy = hostCopy(locale);
  const [tab, setTab] = useState<"centre" | "guide">("centre");
  const [section, setSection] = useState<HostSection | null>(initialSection ?? null);
  const [guide, setGuide] = useState<FamilyGuide | null>(null);

  useEffect(() => {
    let live = true;
    void loadFamilyGuide({ data: daycare.id })
      .then((row) => {
        if (live) setGuide(row);
      })
      .catch(() => {
        if (live) setGuide({ dropoff: "", bring: "", handbook: "" });
      });
    return () => {
      live = false;
    };
  }, [daycare.id]);

  async function saveGuide(next: FamilyGuide) {
    await saveFamilyGuide({ data: { daycareId: daycare.id, ...next } });
    setGuide(next);
  }

  const [dirty, setDirty] = useState(false);

  function leaveSection() {
    if (dirty) {
      const ok = window.confirm(
        locale === "fr"
          ? "Quitter sans enregistrer? Les changements non enregistrés seront perdus."
          : "Leave without saving? Unsaved changes will be lost.",
      );
      if (!ok) return;
    }
    setDirty(false);
    setSection(null);
  }

  if (section) {
    return (
      <div data-ke="host-section" data-section={section} className="mx-auto w-full max-w-[720px] pb-16">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center gap-1 self-start text-sm font-medium touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={leaveSection}
          >
            <ChevronLeft className="size-5" aria-hidden />
            {t("back")}
          </button>
          <PublishedPreview slug={daycare.slug} locale={locale} prominent />
        </div>
        <h2 className="mt-2 text-balance text-[24px] font-semibold leading-[30px]">{sectionTitle(section, locale)}</h2>
        <p className="mt-1 text-[14px] leading-5 text-muted">
          {locale === "fr"
            ? "Les changements restent ici jusqu’à l’enregistrement. L’aperçu ouvre la fiche publiée, pas un brouillon."
            : "Changes stay here until you save. Preview opens the published listing, not a draft."}
        </p>
        <CapacityForm
          daycare={daycare}
          mode="listing"
          focus={section}
          guide={guide}
          onGuide={saveGuide}
          onDirtyChange={setDirty}
          onSaved={() => {
            setDirty(false);
            void onSaved();
          }}
        />
        {section === "health" ? (
          <div className="mt-4 space-y-3">
            <KidEaseApprovalStrip eligible={publicApprovalEligible(daycare)} audience="daycare" />
            <ProviderTrustChecklist daycare={daycare} onSaved={() => void onSaved()} />
          </div>
        ) : null}
      </div>
    );
  }

  const photos = realManagedListingPhotos(daycare.photos);
  const cover = photos[0] ?? "";
  const stack = photos.slice(0, 3);

  return (
    <div data-ke="host-editor" className="mx-auto w-full max-w-[1120px] pb-16">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-1">
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t("back")}
            onClick={onBack}
          >
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <div className="min-w-0 pt-2">
            <p className="text-[14px] leading-5 text-muted">{copy.editor}</p>
            <h2 className="text-balance text-[24px] font-semibold leading-[30px]">{daycare.name}</h2>
          </div>
        </div>
        <PublishedPreview slug={daycare.slug} locale={locale} prominent />
      </div>
      <button
        type="button"
        data-ke="host-cover"
        data-section="photos"
        className="mt-4 w-full rounded-[16px] bg-surface p-4 text-start ring-1 ring-border touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => setSection("photos")}
      >
        <span className="block text-[16px] font-semibold leading-[22px]">{locale === "fr" ? "Visite photo" : "Photo tour"}</span>
        <span className="mt-0.5 block text-[14px] leading-5 text-muted">
          {photos.length
            ? `${photos.length} ${locale === "fr" ? "photos" : photos.length === 1 ? "photo" : "photos"} / ${MAX_LISTING_PHOTOS}`
            : locale === "fr"
              ? `Aucune photo à vous · 0 / ${MAX_LISTING_PHOTOS}`
              : `No photos of your own yet · 0 / ${MAX_LISTING_PHOTOS}`}
        </span>
        {cover ? (
          <span className="relative mt-3 block h-48" data-ke="photo-tour-stack">
            {stack.map((src, index) => (
              <span key={src} className="absolute w-[88%]" style={{ left: `${index * 6}%`, top: `${index * 8}px`, bottom: `${(stack.length - 1 - index) * 8}px` }}>
                <BuildingPhoto
                  src={src}
                  alt=""
                  className="h-full w-full rounded-2xl object-cover shadow-card ring-1 ring-border"
                  width={640}
                  height={400}
                />
              </span>
            ))}
            <span className="absolute bottom-2 left-2 z-[1] rounded-full bg-black/70 px-2.5 py-1 text-[12px] font-medium text-white" data-ke="photo-tour-count">
              {photos.length} {locale === "fr" ? "photos" : photos.length === 1 ? "photo" : "photos"}
            </span>
          </span>
        ) : (
          // No photos of its own: show the listing's KidEase picture, labelled, never saved.
          // If that picture cannot load, BuildingPhoto paints the branded frame ("Photo not available").
          <span className="mt-3 block" data-ke="host-cover-empty">
            <span className="relative block h-48" data-ke="desk-kidease-photo">
              <BuildingPhoto
                src={kidEaseListingPhoto(daycare.id)}
                alt=""
                className="h-full w-full rounded-2xl object-cover ring-1 ring-border"
                width={640}
                height={400}
              />
              <span className="absolute bottom-2 left-2 right-2 z-[1] w-fit max-w-[calc(100%-1rem)] rounded-full bg-black/70 px-2.5 py-1 text-[12px] font-medium text-white">
                {t("deskKidEasePhoto")}
              </span>
            </span>
            <span className="mt-2 block text-sm text-muted">
              {locale === "fr" ? "Ajouter des photos du centre. Pas de photo d’enfant." : "Add photos of the centre. Do not add a photo of a child."}
            </span>
          </span>
        )}
        <span className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary">
          {cover ? (locale === "fr" ? "Gérer les photos" : "Manage photos") : locale === "fr" ? "Ajouter des photos" : "Add photos"}
        </span>
      </button>
      <div role="tablist" aria-label={copy.editor} className="mt-5 inline-flex max-w-full rounded-full bg-[#F7F8FA] p-1 ring-1 ring-black/5 dark:bg-[#11151C] dark:ring-white/10">
        {(
          [
            ["centre", copy.yourCentre],
            ["guide", copy.familyGuide],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={cn(
              "min-h-11 rounded-full px-4 text-sm font-semibold touch-manipulation",
              tab === id ? "bg-surface text-fg shadow-card" : "text-muted",
            )}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6 space-y-6">
        {sectionGroups(tab, locale).map((group) => (
          <section key={group.title} data-ke="host-section-group" aria-label={group.title}>
            <h3 className="text-[18px] font-semibold leading-6">{group.title}</h3>
            <ul className="mt-3 space-y-3">
              {group.ids.map((id) => (
                <li key={id}>
                  <button
                    type="button"
                    data-ke="host-section-card"
                    data-section={id}
                    className="flex w-full items-center gap-3 rounded-[16px] bg-surface px-4 py-4 text-start shadow-card ring-1 ring-border/80 touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => setSection(id)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[16px] font-semibold leading-[22px]">{sectionTitle(id, locale)}</span>
                      <span className="mt-0.5 block text-[14px] leading-5 text-muted">{sectionSummary(id, daycare, locale, guide)}</span>
                    </span>
                    <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-3 text-[13px] leading-5 text-muted">
        {locale === "fr"
          ? "L’aperçu ouvre la fiche publiée, pas un brouillon. Les faits du registre restent verrouillés."
          : "Preview opens the published listing, not a draft. Registry facts stay locked."}
      </p>
      <a
        href={localePath(`/daycare/${daycare.slug}`, locale)}
        onClick={() => startGuestViewCookie()}
        data-ke="host-view-fab"
        className="fixed bottom-6 left-1/2 z-30 hidden min-h-11 -translate-x-1/2 items-center rounded-full bg-[#11151C] px-5 text-sm font-semibold text-white shadow-lg touch-manipulation md:inline-flex"
      >
        {locale === "fr" ? "Voir" : "View"}
      </a>
    </div>
  );
}
