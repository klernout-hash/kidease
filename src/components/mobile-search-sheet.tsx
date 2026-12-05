import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { List, Map, MapPin, Search, SlidersHorizontal, X } from "lucide-react";
import { isInCanada } from "@/lib/canada-origin";
import { isGenericCareQuery } from "@/lib/generic-care-query";
import { useAppStore } from "@/lib/store";
import { LocationConsentCard } from "@/components/location-consent";
import { DaycareNameField } from "@/components/daycare-name-field";
import { PlaceSearch, resolveLocationQuery, type ResolvedPlace } from "@/components/place-search";
import { SEARCH_STARTS, type SearchStart } from "@/lib/search-start";
import { geocode, postalSearchLabel, reverseGeocode } from "@/lib/geo";
import { popularHomeCities } from "@/lib/home-popular-cities";
import { getDeviceLocation, hapticLight } from "@/lib/native";
import {
  applyDateFlex,
  changeCount,
  CHILD_BANDS,
  childTotal,
  DATE_FLEX,
  emptyMobileSearch,
  MOBILE_CATEGORIES,
  nextStep,
  pickStartDate,
  readMobileSearches,
  rememberMobileSearch,
  resultsHeadline,
  resultsSubline,
  savedToDraft,
  SCHEDULES,
  setStep,
  mobileSearchParams,
  whereAnswer,
  whenAnswer,
  whoAnswer,
  writeMobileSearches,
  type ChildBand,
  type DateFlex,
  type MobileCategory,
  type MobileSearchDraft,
  type MobileSearchParams,
  type ScheduleChoice,
} from "@/lib/mobile-search-v2";
import { localIsoDate as isoDay } from "@/lib/explore-search";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";
import type { CopyKey } from "@/lib/copy";
import { cn } from "@/lib/utils";

export type SearchSheetPlace = ResolvedPlace & { source: "manual" | "gps" };

const START_COPY: Record<SearchStart, CopyKey> = {
  now: "searchStartNow",
  "this-month": "searchStartThisMonth",
  "next-month": "searchStartNextMonth",
};
const RADIUS_KM_OPTIONS = [1, 5, 10, 15, 25, 40, 50];

const CATEGORY_KEY: Record<MobileCategory, CopyKey> = {
  all: "msv2All",
  centre: "msv2Centres",
  home: "msv2Homes",
  open: "msv2OpenNow",
  "before-after": "msv2BeforeAfter",
  french: "msv2French",
};

const BAND_KEY: Record<ChildBand, CopyKey> = {
  infant: "msv2Infant",
  toddler: "msv2Toddler",
  preschool: "msv2Preschool",
  "school-age": "msv2SchoolAge",
};

const FLEX_KEY: Record<DateFlex, CopyKey> = {
  exact: "msv2Exact",
  "two-weeks": "msv2TwoWeeks",
  month: "msv2WithinMonth",
  "school-year": "msv2SchoolYear",
};

const SCHEDULE_KEY: Record<ScheduleChoice, CopyKey> = {
  "full-time": "msv2FullTime",
  "part-time": "msv2PartTime",
  "before-after": "msv2SchedSchool",
  "drop-in": "msv2DropIn",
};

function RadiusField({ value, onChange }: { value: number; onChange: (km: number) => void }) {
  const { t } = useCopy();
  return (
    <label className="grid gap-1 text-sm font-semibold">
      {t("searchRadius")}
      <select
        data-ke="msv2-radius"
        className="ke-pill-select min-h-11 w-full max-w-[12rem] appearance-none rounded-full bg-white py-0 pl-4 pr-10 text-base font-semibold text-[#0D1433] ring-1 ring-border touch-manipulation dark:bg-[#1c2538] dark:text-[#E6EBF5]"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {[...new Set([...RADIUS_KM_OPTIONS, value])]
          .sort((a, b) => a - b)
          .map((km) => (
            <option key={km} value={km}>
              {km} km
            </option>
          ))}
      </select>
    </label>
  );
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduce(media.matches);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, []);
  return reduce;
}

function MonthCalendar({
  selected,
  locale,
  onPick,
}: {
  selected: string;
  locale: string;
  onPick: (iso: string) => void;
}) {
  const today = new Date();
  const todayIso = isoDay(today);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(selected) ? new Date(`${selected}T12:00:00`) : today;
  const [cursor, setCursor] = useState(() => new Date(parsed.getFullYear(), parsed.getMonth(), 1));
  const tag = intlLocale(locale);
  const monthLabel = cursor.toLocaleDateString(tag, { month: "long", year: "numeric" });
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const canPrev = cursor.getTime() > monthStart.getTime();
  const lead = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
  const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(tag, { weekday: "narrow" }),
  );
  return (
    <div data-ke="msv2-calendar">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className="grid size-12 place-items-center rounded-full text-fg disabled:opacity-30"
          aria-label={locale === "fr" ? "Mois précédent" : "Previous month"}
          disabled={!canPrev}
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
        >
          ‹
        </button>
        <p className="text-base font-semibold text-fg">{monthLabel}</p>
        <button
          type="button"
          className="grid size-12 place-items-center rounded-full text-fg"
          aria-label={locale === "fr" ? "Mois suivant" : "Next month"}
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
        >
          ›
        </button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-base font-semibold text-muted">
        {weekdays.map((day, i) => (
          <span key={`${day}-${i}`} className="py-1">
            {day}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {Array.from({ length: lead }, (_, i) => (
          <span key={`pad-${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = new Date(cursor.getFullYear(), cursor.getMonth(), i + 1);
          const iso = isoDay(date);
          const past = iso < todayIso;
          const on = iso === selected;
          return (
            <button
              key={iso}
              type="button"
              disabled={past}
              aria-pressed={on}
              className={cn(
                "mx-auto grid size-11 place-items-center rounded-full text-base",
                on
                  ? "bg-primary font-semibold text-primary-fg"
                  : past
                    ? "text-muted/40"
                    : "text-fg",
              )}
              onClick={() => onPick(iso)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MobileSearchHome({
  initialDraft,
  origin,
  radiusKm,
  onCommit,
  follow,
}: {
  initialDraft?: MobileSearchDraft;
  origin?: { lat: number; lng: number; label?: string | null };
  radiusKm: number;
  onCommit: (params: MobileSearchParams, place?: SearchSheetPlace) => void;
  /** Home page only: keep a small search pill on screen once this bar has scrolled away. */
  follow?: "guest" | "account";
}) {
  const { t, locale } = useCopy();
  const [draft, setDraft] = useState<MobileSearchDraft>(() => initialDraft ?? emptyMobileSearch());
  useEffect(() => {
    if (initialDraft) setDraft(initialDraft);
  }, [initialDraft]);
  const [open, setOpen] = useState(false);
  const openSheet = () => {
    setDraft((current) => ({ ...current, km: radiusKm }));
    setOpen(true);
  };
  // Website three-field bar (Kyle, 2 Dec 2026): each field opens the search at its own step.
  const openAt = (step: "where" | "when" | "who") => {
    setDraft((current) => setStep({ ...current, km: radiusKm }, step));
    setOpen(true);
  };
  // The search stays with the reader (Kyle, 3 Dec 2026, "as Airbnb does"): when the bar
  // has scrolled out of view a small pill takes its place at the top of the screen, and
  // leaves again when the bar is back. Nothing is shown twice, and nothing moves on scroll.
  const barRef = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const [coveredTop, setCoveredTop] = useState(0);
  useEffect(() => {
    const bar = barRef.current;
    if (!follow || !bar || typeof IntersectionObserver === "undefined") return;
    let watch: IntersectionObserver | null = null;
    const start = () => {
      watch?.disconnect();
      // Whatever is pinned over the top of the page (the header, when this screen has one).
      const header = document.querySelector<HTMLElement>("header.ke-site-header");
      const covered =
        header && getComputedStyle(header).display !== "none"
          ? Math.round(header.getBoundingClientRect().bottom)
          : 0;
      const top = Math.max(0, covered);
      setCoveredTop(top);
      watch = new IntersectionObserver(
        ([entry]) => {
          if (!entry) return;
          // Only a bar that left through the top counts; one still below the fold does not.
          setAway(!entry.isIntersecting && entry.boundingClientRect.bottom <= top + 1);
        },
        { rootMargin: `-${top}px 0px 0px 0px`, threshold: 0 },
      );
      watch.observe(bar);
    };
    start();
    window.addEventListener("resize", start);
    return () => {
      window.removeEventListener("resize", start);
      watch?.disconnect();
    };
  }, [follow]);
  // Same order as the website bar: where · child's age · start.
  const filled = [whereAnswer(draft), whoAnswer(draft, locale), whenAnswer(draft, locale)]
    .filter(Boolean)
    .join(" · ");
  return (
    <div data-ke="msv2-home" className="mx-auto w-full max-w-[45rem]">
      <div
        ref={barRef}
        className="sticky top-[var(--ke-header-h,3.5rem)] z-30 -mx-1 bg-bg/95 px-1 pb-2 pt-1 backdrop-blur-md"
      >
        <div className="flex items-center gap-1 rounded-full bg-white p-1.5 shadow-card ring-1 ring-border dark:bg-[#1c2538]">
          {/* Website only (shown by styles.css, ke-website-search): Where · Child's age · Start date. */}
          <div data-ke="srch3" role="search" aria-label={t("msv2FindNear")} className="hidden">
            {(
              [
                [
                  "where",
                  "srch3Where",
                  whereAnswer(draft) || origin?.label?.split(",")[0].trim() || t("srch3WhereHint"),
                ],
                ["who", "srch3Age", whoAnswer(draft, locale) || t("srch3AgeHint")],
                ["when", "srch3Start", whenAnswer(draft, locale) || t("srch3StartHint")],
              ] as const
            ).map(([step, label, value]) => (
              <button
                key={step}
                type="button"
                data-ke={`srch3-${step}`}
                {...(step === "where" ? { "data-search-entry": "" } : {})}
                className="srch3-seg touch-manipulation"
                aria-haspopup="dialog"
                onClick={() => openAt(step)}
              >
                <span className="srch3-label">{t(label)}</span>
                <span className="srch3-value">{value}</span>
              </button>
            ))}
            <button
              type="button"
              data-ke="srch3-go"
              className="srch3-go touch-manipulation"
              aria-label={t("srch3Search")}
              onClick={() => openAt("where")}
            >
              <Search className="size-5" strokeWidth={2.6} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            data-ke="msv2-pill"
            data-search-entry=""
            data-tour="search-where"
            className="flex min-h-14 min-w-0 flex-1 touch-manipulation items-center gap-3 rounded-full px-1.5 text-start"
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              openSheet();
            }}
          >
            <span
              className="grid size-11 shrink-0 place-items-center rounded-full bg-[#1A3790] text-white"
              aria-hidden="true"
            >
              <Search className="size-5" strokeWidth={2.4} />
            </span>
            {/* Phone and tablet home (approved mock-up, 3 Dec 2026): one centred line,
                magnifier and "Start your search". Shown by styles.css; hidden elsewhere. */}
            <span
              data-ke="msv2-pill-start"
              className="hidden min-w-0 flex-1 items-center justify-center gap-2.5"
            >
              <Search className="size-[18px] shrink-0" strokeWidth={2.4} aria-hidden="true" />
              <span className="min-w-0 truncate">{filled || t("homeStartSearch")}</span>
            </span>
            <span data-ke="msv2-pill-text" className="min-w-0 flex-1">
              <span className="sr-only">{t("msv2FindNear")}</span>
              {filled ? (
                <span className="block truncate text-[15px] font-bold leading-tight text-fg">
                  {filled}
                </span>
              ) : (
                <>
                  <span className="block truncate text-[15px] font-bold leading-tight text-fg">
                    {t("msv2PillTitle")}
                  </span>
                  <span
                    data-ke="msv2-pill-hint"
                    className="mt-0.5 line-clamp-2 block text-[12.5px] leading-snug text-muted"
                  >
                    {t("msv2PillHint")}
                  </span>
                </>
              )}
            </span>
          </button>
          <button
            type="button"
            data-ke="msv2-home-filters"
            className="grid size-11 min-h-11 min-w-11 shrink-0 touch-manipulation place-items-center rounded-full text-[#1A3790] ring-1 ring-border"
            aria-label={t("filters")}
            onClick={openSheet}
          >
            <SlidersHorizontal className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div
          data-ke="msv2-categories"
          className="mt-2 flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {MOBILE_CATEGORIES.map((id) => {
            const on = draft.category === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                data-ke={`msv2-cat-${id}`}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full px-3 text-base font-semibold",
                  on ? "bg-primary text-primary-fg" : "bg-surface text-fg ring-1 ring-border",
                )}
                onClick={() => setDraft((cur) => ({ ...cur, category: id }))}
              >
                {t(CATEGORY_KEY[id])}
              </button>
            );
          })}
        </div>
      </div>
      {follow && away && !open && typeof document !== "undefined"
        ? createPortal(
            <div
              data-ke="msv2-follow"
              data-follow={follow}
              data-under-header={coveredTop > 0 ? "" : undefined}
              className="ke-search-follow"
              style={{ "--ke-follow-top": `${coveredTop}px` } as CSSProperties}
            >
              <button
                type="button"
                data-ke="msv2-follow-pill"
                data-search-entry=""
                className="ke-search-follow-pill touch-manipulation"
                aria-label={filled ? `${t("msv2FindNear")}: ${filled}` : t("msv2FindNear")}
                onClick={openSheet}
              >
                <span className="ke-search-follow-icon" aria-hidden="true">
                  <Search className="size-[18px]" strokeWidth={2.4} />
                </span>
                <span className="ke-search-follow-wide min-w-0 truncate">
                  {filled || t("msv2PillTitle")}
                </span>
                <span className="ke-search-follow-phone min-w-0 truncate">
                  {filled || t("homeStartSearch")}
                </span>
              </button>
            </div>,
            document.body,
          )
        : null}
      {open ? (
        <SearchSheet
          draft={draft}
          origin={origin}
          onChange={setDraft}
          onClose={() => setOpen(false)}
          onCommit={(params, next, place) => {
            setDraft(next);
            setOpen(false);
            onCommit(params, place);
          }}
        />
      ) : null}
    </div>
  );
}

export function MobileSearchResults({
  draft,
  origin,
  countLabel,
  onCommit,
  onFilters,
  filtersOpen = false,
  filterCount = 0,
  showMobileActions = false,
  mapOn = false,
  onMap,
  chips,
  nearYou = false,
  exploreLook = false,
}: {
  draft: MobileSearchDraft;
  origin?: { lat: number; lng: number; label?: string | null };
  countLabel: string;
  onCommit: (params: MobileSearchParams, place?: SearchSheetPlace) => void;
  onFilters: () => void;
  filtersOpen?: boolean;
  filterCount?: number;
  showMobileActions?: boolean;
  mapOn?: boolean;
  onMap?: () => void;
  chips: { id: string; label: string; on: boolean; onToggle: () => void }[];
  /** A care word ("daycare") with no place: say "near you", not "in daycare". */
  nearYou?: boolean;
  /**
   * The Explore look (3 Dec 2026): the category chips with their pictures sit under the
   * search pill, the quick filters move into the Filters sheet, and the Map control is the
   * page's floating pill. When this is on, the old quick-chip row and Map button are not drawn.
   */
  exploreLook?: boolean;
}) {
  const { t, locale } = useCopy();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(draft);
  useEffect(() => setCurrent(draft), [draft]);
  const headline = resultsHeadline(whereAnswer(draft), locale, nearYou);
  const sub = resultsSubline(draft, locale);
  return (
    <div
      data-ke="msv2-results"
      className="sticky top-[var(--ke-header-h,3.5rem)] z-30 bg-bg/95 pb-2 backdrop-blur-md"
    >
      <div className="mx-auto flex w-full max-w-[45rem] items-center gap-2">
        <button
          type="button"
          data-ke="msv2-back"
          className="grid size-12 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full text-fg"
          aria-label={t("back")}
          onClick={() => {
            if (window.history.length > 1) window.history.back();
          }}
        >
          ‹
        </button>
        <button
          type="button"
          data-ke="msv2-summary"
          data-search-entry=""
          data-tour="search-where"
          className={cn(
            "min-h-14 min-w-0 flex-1 touch-manipulation rounded-full bg-surface px-4 py-2 text-start ring-1 ring-border",
            exploreLook && "flex items-center gap-3",
          )}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            setOpen(true);
          }}
        >
          {exploreLook ? (
            <Search
              className="ke-search-pill-icon size-[18px] shrink-0"
              strokeWidth={2.4}
              aria-hidden
            />
          ) : null}
          <span className={exploreLook ? "block min-w-0 flex-1" : "contents"}>
            <span className="block truncate text-base font-semibold text-fg">{headline}</span>
            {sub ? <span className="block truncate text-base text-muted">{sub}</span> : null}
          </span>
        </button>
        {exploreLook ? (
          <button
            type="button"
            data-ke="msv2-filters"
            className="ke-search-filters-round relative grid size-11 min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full bg-surface text-fg ring-1 ring-border"
            aria-label={filterCount ? `${t("filters")} · ${filterCount}` : t("filters")}
            aria-expanded={filtersOpen}
            aria-controls="search-filters"
            onClick={onFilters}
          >
            <SlidersHorizontal className="size-5" aria-hidden />
            {filterCount ? (
              <span className="ke-search-filters-count" aria-hidden="true">
                {filterCount}
              </span>
            ) : null}
          </button>
        ) : null}
      </div>
      {/* From 768px the wide filter row below owns the chips, Filters and Map, and the
          page heading owns the count, so this row and count show only on a phone. */}
      {exploreLook ? null : (
        <div className="mt-2 flex items-center gap-2 md:hidden" data-ke="msv2-view-controls">
          <div
            data-ke="msv2-result-chips"
            className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:none]"
            role="group"
            aria-label={t("searchRowFilters")}
          >
            {chips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                aria-pressed={chip.on}
                className={cn(
                  "inline-flex h-11 shrink-0 items-center rounded-full px-3 text-base font-semibold",
                  chip.on ? "bg-primary text-primary-fg" : "bg-surface text-fg ring-1 ring-border",
                )}
                onClick={chip.onToggle}
              >
                {chip.label}
              </button>
            ))}
          </div>
          {showMobileActions ? (
            <button
              type="button"
              data-ke="msv2-filters"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-3 text-sm font-semibold text-fg ring-1 ring-border md:hidden"
              aria-expanded={filtersOpen}
              aria-controls="search-filters"
              onClick={onFilters}
            >
              <SlidersHorizontal className="size-4" aria-hidden />
              {t("filters")}
              {filterCount ? ` · ${filterCount}` : ""}
            </button>
          ) : null}
          {showMobileActions && onMap ? (
            <button
              type="button"
              data-ke="msv2-map-toggle"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-3 text-sm font-semibold text-fg ring-1 ring-border md:hidden"
              aria-pressed={mapOn}
              onClick={onMap}
            >
              {mapOn ? (
                <List className="size-4" aria-hidden />
              ) : (
                <Map className="size-4" aria-hidden />
              )}
              {mapOn ? t("list") : t("map")}
            </button>
          ) : null}
        </div>
      )}
      {countLabel ? (
        <p className="px-1 pt-1 text-base text-muted md:hidden" data-ke="msv2-count">
          {countLabel}
        </p>
      ) : null}
      {open ? (
        <SearchSheet
          draft={current}
          origin={origin}
          onChange={setCurrent}
          onClose={() => {
            setCurrent(draft);
            setOpen(false);
          }}
          onCommit={(params, next, place) => {
            setCurrent(next);
            setOpen(false);
            onCommit(params, place);
          }}
        />
      ) : null}
    </div>
  );
}

/** True while the current history entry is the one the open sheet pushed. */
function ownsHistoryEntry(): boolean {
  if (typeof window === "undefined") return false;
  const state = window.history.state as { msv2?: unknown } | null;
  return Boolean(state && state.msv2 === 1);
}

function SearchSheet({
  draft,
  origin,
  onChange,
  onClose,
  onCommit,
}: {
  draft: MobileSearchDraft;
  origin?: { lat: number; lng: number; label?: string | null };
  onChange: (next: MobileSearchDraft) => void;
  onClose: () => void;
  onCommit: (
    params: MobileSearchParams,
    draft: MobileSearchDraft,
    place?: SearchSheetPlace,
  ) => void;
}) {
  const { t, locale } = useCopy();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reduce = useReducedMotion();
  const whereId = useId();
  const nameId = useId();
  const [place, setPlace] = useState<SearchSheetPlace>();
  const [locationError, setLocationError] = useState(false);
  const locationConsent = useAppStore((state) => state.locationConsent);
  const [askLocation, setAskLocation] = useState(false);
  const setLocationConsent = useAppStore((state) => state.setLocationConsent);
  const [submitting, setSubmitting] = useState(false);
  const pendingCommit = useRef<() => void>(undefined);
  const [recent] = useState(() => readMobileSearches());
  const pushed = useRef(false);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return;
    const trigger = document.activeElement;
    if (!node.open) node.showModal();
    history.pushState({ ...history.state, msv2: 1 }, "");
    pushed.current = true;
    const onPop = () => {
      pushed.current = false;
      node.close();
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
      if (pendingCommit.current) pendingCommit.current();
      else closeRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (node.open) node.close();
    };
  }, []);

  function close() {
    if (pushed.current && ownsHistoryEntry()) {
      pushed.current = false;
      history.back();
      return;
    }
    pushed.current = false;
    onClose();
  }

  const cities = popularHomeCities(
    origin ? { lat: origin.lat, lng: origin.lng, label: origin.label || undefined } : undefined,
    locale === "fr" ? "fr" : "en",
  );
  const recentLabels = new Set(recent.map((item) => item.where.toLowerCase()));
  const whereFilled = whereAnswer(draft);
  const whenFilled = draft.start ? t(START_COPY[draft.start]) : whenAnswer(draft, locale);
  const whoFilled = whoAnswer(draft, locale);

  function chooseWhere(hit: ResolvedPlace, source: SearchSheetPlace["source"] = "manual") {
    const selected = { ...hit, source };
    setPlace(selected);
    setLocationError(false);
    onChange({ ...draft, where: hit.label, nearMe: source === "gps" });
    return selected;
  }

  async function chooseNearMe() {
    setAskLocation(false);
    const pos = await getDeviceLocation({ precise: true });
    setLocationConsent(pos ? "granted" : "denied");
    if (!dialogRef.current?.open) return;
    if (!pos || !isInCanada(pos.lat, pos.lng)) {
      setLocationError(true);
      return;
    }
    const label = reverseGeocode(pos.lat, pos.lng) || t("nearMe");
    chooseWhere({ lat: pos.lat, lng: pos.lng, label }, "gps");
  }

  function goNext() {
    const next = nextStep(draft.step);
    if (next === "search") {
      void submit();
      return;
    }
    onChange(setStep(draft, next));
  }

  async function submit(selection = draft, selected = place) {
    if (submitting) return;
    setSubmitting(true);
    const query = selection.where.trim();
    const hit =
      selected?.label === query ? selected : query ? await resolveLocationQuery(query) : null;
    if (!dialogRef.current?.open) {
      setSubmitting(false);
      return;
    }
    if (query && !hit && !isGenericCareQuery(query)) {
      setLocationError(true);
      setSubmitting(false);
      onChange(setStep(selection, "where"));
      return;
    }
    const resolved: SearchSheetPlace | undefined = hit
      ? {
          ...hit,
          label: postalSearchLabel(query) || hit.label,
          source: selected?.label === query ? selected.source : "manual",
        }
      : undefined;
    const next = resolved ? { ...selection, where: resolved.label } : selection;
    const saved = rememberMobileSearch(recent, next);
    writeMobileSearches(saved);
    void hapticLight();
    const commit = () => onCommit({ ...mobileSearchParams(next), km: next.km }, next, resolved);
    // Only step back over the sheet's own history entry. If the router replaced it
    // while the sheet was open, Back would leave the page and drop the search.
    if (pushed.current && ownsHistoryEntry()) {
      pendingCommit.current = commit;
      history.back();
      return;
    }
    pushed.current = false;
    commit();
  }

  const last = draft.step === "who";
  if (typeof document === "undefined") return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-modal="true"
      aria-labelledby={titleId}
      data-ke="msv2-sheet"
      data-step={draft.step}
      className={cn(
        "msv2-dialog fixed inset-0 z-50 m-0 h-dvh w-full max-w-none rounded-none border-0 bg-transparent p-0 text-fg shadow-none",
        reduce ? "motion-reduce:transition-opacity" : "transition-transform duration-300",
      )}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col px-4 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex shrink-0 justify-end">
          <button
            type="button"
            data-ke="msv2-close"
            className="grid size-11 min-h-11 min-w-11 place-items-center rounded-full bg-white shadow-card dark:bg-[#1c2538]"
            aria-label={t("msv2Close")}
            onClick={close}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 pb-3 pt-3">
          <StepCard
            open={draft.step === "where"}
            title={t("msv2Where")}
            titleId={draft.step === "where" ? titleId : undefined}
            answer={whereFilled}
            placeholder={t("msv2AddLocation")}
            onOpen={() => onChange(setStep(draft, "where"))}
          >
            <div data-ke="msv2-where-input">
              <PlaceSearch
                id={whereId}
                value={draft.where}
                onChange={(where) => {
                  setPlace(undefined);
                  setLocationError(false);
                  onChange({ ...draft, where, nearMe: false });
                }}
                onResolved={chooseWhere}
                onEnter={() => void submit()}
                onEnterResolved={(hit) => {
                  const selected = chooseWhere(hit);
                  void submit({ ...draft, where: hit.label, nearMe: false }, selected);
                }}
                placeholder={t("msv2WherePh")}
                ariaLabel={t("msv2Where")}
                ariaDescribedBy={locationError ? `${whereId}-error` : undefined}
                invalid={locationError}
                origin={origin}
                inputClassName="min-h-14 w-full rounded-2xl bg-bg px-4 text-base ring-1 ring-border"
                alwaysSuggest
                emptyMenu={{
                  title: t("whereSuggested"),
                  nearby: t("nearMe"),
                  nearbyHint: t("whereNearbyHint"),
                  onNearby: () => {
                    if (locationConsent === "granted") void chooseNearMe();
                    else setAskLocation(true);
                  },
                  cities: cities.flatMap(({ q, label }) => {
                    const hit = geocode(q || label);
                    if (!hit || !recentLabels.has((q || label).toLowerCase())) return [];
                    return [{ ...hit, label: q || label }];
                  }),
                }}
              />
            </div>
            {askLocation ? (
              <div className="mt-3">
                <LocationConsentCard
                  onAllow={() => void chooseNearMe()}
                  onLater={() => setAskLocation(false)}
                />
              </div>
            ) : null}
            {locationError ? (
              <p id={`${whereId}-error`} role="alert" className="mt-2 text-sm text-danger">
                {t("searchWhereNotFound")}
              </p>
            ) : null}
            {recent.length ? (
              <div className="mt-3 space-y-1" data-ke="msv2-recents">
                {recent.map((item) => (
                  <ListButton
                    key={`${item.where}-${item.at}`}
                    label={item.where}
                    hint={locale === "fr" ? "Récent" : "Recent"}
                    onClick={() => {
                      setPlace(undefined);
                      setLocationError(false);
                      const { where, from, dateFlex, schedule, counts } = savedToDraft(item);
                      onChange({
                        ...draft,
                        where,
                        from,
                        to: "",
                        dateFlex,
                        schedule,
                        counts,
                        start: "",
                        nearMe: false,
                      });
                    }}
                  />
                ))}
              </div>
            ) : null}
            <div className="mt-4 grid gap-3" data-ke="msv2-where-extra">
              <RadiusField value={draft.km} onChange={(km) => onChange({ ...draft, km })} />
              <div className="grid gap-1" data-ke="msv2-name-field">
                <label id={`${nameId}-label`} htmlFor={nameId} className="text-sm font-semibold">
                  {t("searchDaycare")}
                </label>
                <DaycareNameField
                  id={nameId}
                  labelId={`${nameId}-label`}
                  value={draft.name}
                  onChange={(name) => onChange({ ...draft, name })}
                  placeholder={t("searchDaycareHint")}
                  inputClassName="min-h-11 w-full rounded-xl bg-bg px-3 text-base ring-1 ring-border"
                />
              </div>
            </div>
          </StepCard>

          <StepCard
            open={draft.step === "when"}
            title={t("msv2When")}
            titleId={draft.step === "when" ? titleId : undefined}
            answer={whenFilled}
            placeholder={t("msv2AddDate")}
            onOpen={() => onChange(setStep(draft, "when"))}
          >
            <div data-ke="msv2-when-body">
              <div className="mb-3 flex gap-2" role="tablist" aria-label={t("msv2When")}>
                <Tab
                  on={draft.dateFlex === "" || draft.dateFlex === "exact"}
                  label={t("msv2StartTab")}
                  onClick={() => onChange({ ...draft, dateFlex: "exact" })}
                />
                <Tab
                  on={
                    draft.dateFlex === "two-weeks" ||
                    draft.dateFlex === "month" ||
                    draft.dateFlex === "school-year"
                  }
                  label={t("msv2Flexible")}
                  onClick={() => onChange(applyDateFlex(draft, "two-weeks"))}
                />
              </div>
              <div className="mb-3 flex flex-wrap gap-2" data-ke="msv2-starts">
                {SEARCH_STARTS.map((start) => (
                  <Chip
                    key={start}
                    on={draft.start === start}
                    label={t(START_COPY[start])}
                    onClick={() =>
                      onChange({
                        ...draft,
                        start: draft.start === start ? "" : start,
                        from: "",
                        to: "",
                        dateFlex: "",
                      })
                    }
                  />
                ))}
              </div>
              <MonthCalendar
                selected={draft.from}
                locale={locale}
                onPick={(iso) => onChange(pickStartDate(draft, iso))}
              />
              <div className="mt-3 flex flex-wrap gap-2" data-ke="msv2-flex">
                {DATE_FLEX.map((id) => (
                  <Chip
                    key={id}
                    dataFlex={id}
                    on={draft.dateFlex === id}
                    label={t(FLEX_KEY[id])}
                    onClick={() =>
                      onChange(
                        applyDateFlex({ ...draft, from: draft.from || isoDay(new Date()) }, id),
                      )
                    }
                  />
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2" data-ke="msv2-schedule">
                {SCHEDULES.map((id) => (
                  <Chip
                    key={id}
                    on={draft.schedule === id}
                    label={t(SCHEDULE_KEY[id])}
                    onClick={() =>
                      onChange({ ...draft, schedule: draft.schedule === id ? "" : id })
                    }
                  />
                ))}
              </div>
            </div>
          </StepCard>

          <StepCard
            open={draft.step === "who"}
            title={t("msv2Who")}
            titleId={draft.step === "who" ? titleId : undefined}
            answer={whoFilled}
            placeholder={t("msv2AddChild")}
            onOpen={() => onChange(setStep(draft, "who"))}
          >
            <div className="space-y-3">
              {CHILD_BANDS.map((band) => {
                const count = draft.counts[band];
                return (
                  <div key={band} className="flex items-center justify-between gap-3">
                    <p className="text-base font-semibold text-fg">{t(BAND_KEY[band])}</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        className="grid size-12 place-items-center rounded-full ring-1 ring-border disabled:text-muted"
                        aria-label={t("msv2Fewer")}
                        disabled={count <= 0}
                        onClick={() => onChange(changeCount(draft, band, -1))}
                      >
                        −
                      </button>
                      <span
                        className="w-6 text-center text-base font-semibold"
                        data-ke={`msv2-count-${band}`}
                      >
                        {count}
                      </span>
                      <button
                        type="button"
                        className="grid size-12 place-items-center rounded-full ring-1 ring-border"
                        aria-label={t("msv2More")}
                        onClick={() => onChange(changeCount(draft, band, 1))}
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="mt-3 text-base font-semibold text-primary underline"
              onClick={() => onChange(changeCount(draft, "preschool", 1))}
            >
              {t("msv2AddAnother")}
            </button>
            <div className="mt-4 space-y-2">
              <Toggle
                on={draft.subsidy}
                label={t("msv2Subsidy")}
                onClick={() => onChange({ ...draft, subsidy: !draft.subsidy })}
              />
              <Toggle
                on={draft.accessibility}
                label={t("msv2Access")}
                onClick={() => onChange({ ...draft, accessibility: !draft.accessibility })}
              />
              <Toggle
                on={draft.french}
                label={t("msv2FrenchProgram")}
                onClick={() => onChange({ ...draft, french: !draft.french })}
              />
            </div>
            <p className="sr-only">{childTotal(draft.counts)}</p>
          </StepCard>
        </div>
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-transparent bg-transparent px-1 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            data-ke="msv2-reset"
            className="min-h-12 px-2 text-base font-semibold text-[#2B4FD8] no-underline"
            onClick={() => {
              if (last) {
                const cleared = { ...emptyMobileSearch(), category: draft.category };
                onChange(cleared);
                setPlace(undefined);
                setLocationError(false);
              } else if (draft.step === "when") {
                onChange({ ...draft, from: "", to: "", start: "", dateFlex: "", schedule: "" });
              } else {
                onChange({
                  ...draft,
                  where: "",
                  name: "",
                  nearMe: false,
                  km: emptyMobileSearch().km,
                });
                setPlace(undefined);
                setLocationError(false);
              }
            }}
          >
            {last ? t("msv2Clear") : t("msv2Reset")}
          </button>
          {last ? (
            <button
              type="button"
              data-ke="msv2-search"
              disabled={submitting}
              className="inline-flex h-12 min-w-36 items-center justify-center gap-2 rounded-full bg-primary px-5 text-base font-semibold text-primary-fg"
              onClick={() => void submit()}
            >
              <Search className="size-4" aria-hidden="true" />
              {t("searchSubmit")}
            </button>
          ) : (
            <button
              type="button"
              data-ke="msv2-next"
              className="inline-flex h-12 min-w-28 items-center justify-center rounded-full bg-primary px-5 text-base font-semibold text-primary-fg"
              onClick={goNext}
            >
              {t("msv2Next")}
            </button>
          )}
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

function StepCard({
  open,
  title,
  titleId,
  answer,
  placeholder,
  onOpen,
  children,
}: {
  open: boolean;
  title: string;
  titleId?: string;
  answer: string;
  placeholder: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  if (!open) {
    return (
      <button
        type="button"
        data-ke="msv2-closed"
        className="flex min-h-14 w-full shrink-0 items-center justify-between gap-3 rounded-full bg-white px-5 text-start shadow-card dark:bg-[#1c2538]"
        onClick={onOpen}
      >
        <span className="text-base font-semibold text-fg">{title}</span>
        <span className={cn("truncate text-base", answer ? "font-semibold text-fg" : "text-muted")}>
          {answer || placeholder}
        </span>
      </button>
    );
  }
  return (
    <section
      data-ke="msv2-open"
      className="min-h-0 space-y-3 overflow-y-auto px-4 pb-3 w-full max-h-[calc(100%-6.75rem)] shrink rounded-[1.5rem] bg-white pt-4 shadow-card dark:bg-[#1c2538]"
      aria-labelledby={titleId}
    >
      <h2 id={titleId} className="mb-3 text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ListButton({
  label,
  hint,
  onClick,
}: {
  label: string;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-ke="msv2-recent-row"
      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start touch-manipulation"
      onClick={onClick}
    >
      <span
        className="grid size-11 shrink-0 place-items-center rounded-full bg-[#EEF2FB] text-[#0D1433] dark:text-[#E6EBF5]"
        aria-hidden="true"
      >
        <MapPin className="size-5" strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-base font-semibold text-fg">{label}</span>
        {hint ? <span className="text-sm text-muted">{hint}</span> : null}
      </span>
    </button>
  );
}

function Tab({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      className={cn(
        "h-11 flex-1 rounded-full text-base font-semibold",
        on ? "bg-[#1A3790] text-white" : "bg-white text-fg ring-1 ring-border dark:bg-[#1c2538]",
      )}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function Chip({
  on,
  label,
  onClick,
  dataFlex,
}: {
  on: boolean;
  label: string;
  onClick: () => void;
  dataFlex?: string;
}) {
  return (
    <button
      type="button"
      data-flex={dataFlex}
      aria-pressed={on}
      className={cn(
        "inline-flex h-11 items-center rounded-full px-3 text-base font-semibold",
        on ? "bg-primary text-primary-fg" : "bg-surface ring-1 ring-border",
      )}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="flex min-h-12 w-full items-center justify-between gap-3 text-start text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      onClick={onClick}
    >
      <span>{label}</span>
      <span className={cn("ke-switch-track", on && "is-on")} aria-hidden>
        <span className="ke-switch-thumb" />
      </span>
    </button>
  );
}
