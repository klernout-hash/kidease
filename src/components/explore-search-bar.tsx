import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { LocateFixed, Search } from "lucide-react";
import { ChipButton } from "@/components/chip";
import { DaycareNameField } from "@/components/daycare-name-field";
import { PlaceSearch, type ResolvedPlace } from "@/components/place-search";
import { formatExploreDateRange, localIsoDate, startWindowForDate } from "@/lib/explore-search";
import { isNeutralCanadaOrigin } from "@/lib/default-origin";
import { nearestCities } from "@/lib/geo";
import { DISMISS_POPOVERS } from "@/lib/dismiss-popovers";
import type { CopyKey } from "@/lib/copy";
import { SEARCH_STARTS, type SearchStart } from "@/lib/search-start";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

const START_COPY: Record<SearchStart, CopyKey> = {
  now: "searchStartNow",
  "this-month": "searchStartThisMonth",
  "next-month": "searchStartNextMonth",
};

const RADIUS_KM_OPTIONS = [5, 10, 25, 50] as const;

function WhenCalendar({
  selected,
  locale,
  onPick,
}: {
  selected: string;
  locale: string;
  onPick: (iso: string) => void;
}) {
  const today = new Date();
  const todayIso = localIsoDate(today);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(selected) ? new Date(`${selected}T12:00:00`) : today;
  const [cursor, setCursor] = useState(() => new Date(parsed.getFullYear(), parsed.getMonth(), 1));
  const tag = locale === "fr" ? "fr-CA" : "en-CA";
  const monthLabel = cursor.toLocaleDateString(tag, { month: "long", year: "numeric" });
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const canPrev = cursor.getTime() > monthStart.getTime();
  const lead = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();
  const count = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(tag, { weekday: "narrow" }),
  );
  return (
    <div data-ke="when-calendar">
      <div className="flex items-center justify-between">
        <button
          type="button"
          className="grid size-11 place-items-center rounded-full text-fg hover:bg-surface-2 disabled:opacity-30"
          aria-label={locale === "fr" ? "Mois précédent" : "Previous month"}
          disabled={!canPrev}
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
        >
          ‹
        </button>
        <p className="text-sm font-semibold text-fg">{monthLabel}</p>
        <button
          type="button"
          className="grid size-11 place-items-center rounded-full text-fg hover:bg-surface-2"
          aria-label={locale === "fr" ? "Mois suivant" : "Next month"}
          onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
        >
          ›
        </button>
      </div>
      <div className="mt-2 grid grid-cols-7 text-center text-xs font-medium text-muted">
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
          const iso = localIsoDate(date);
          const past = iso < todayIso;
          const on = iso === selected;
          return (
            <button
              key={iso}
              type="button"
              disabled={past}
              aria-pressed={on}
              className={`mx-auto grid size-11 place-items-center rounded-full text-sm ${
                on
                  ? "bg-fg font-semibold text-bg"
                  : past
                    ? "text-muted/40"
                    : "text-fg hover:bg-surface-2"
              }`}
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

function SearchRadiusSelect({
  value,
  onChange,
  quiet = false,
}: {
  value: number;
  onChange: (km: number) => void;
  quiet?: boolean;
}) {
  const { t } = useCopy();
  return (
    <select
      data-ke="search-radius"
      aria-label={t("searchRadius")}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      onClick={(e) => e.stopPropagation()}
      className={
        quiet
          ? "h-[44px] min-w-[9rem] max-w-[10rem] max-lg:min-w-[9rem] max-lg:max-w-none max-lg:pl-2 max-lg:pr-7 shrink-0 cursor-pointer rounded-full border border-border bg-transparent pl-3 pr-7 font-normal text-muted"
          : "h-11 min-w-[9rem] max-w-[10rem] max-lg:min-w-[9rem] max-lg:max-w-none max-lg:pl-2 max-lg:pr-7 shrink-0 rounded-full bg-bg pl-3 pr-7 text-sm font-medium text-fg ring-1 ring-border"
      }
    >
      {(RADIUS_KM_OPTIONS.includes(value as (typeof RADIUS_KM_OPTIONS)[number])
        ? RADIUS_KM_OPTIONS
        : [...RADIUS_KM_OPTIONS, value].sort((a, b) => a - b)
      ).map((km) => (
        <option key={km} value={km}>
          {km} km
        </option>
      ))}
    </select>
  );
}

export type ExploreSearchBarValues = {
  where: string;
  name: string;
  from: string;
  to: string;
};

type Field = "where" | "when" | "name";

export function ExploreSearchBar({
  values,
  onWhereChange,
  onWhereResolved,
  onNameChange,
  onDatesChange,
  onStartChange,
  start,
  onSubmit,
  onLocate,
  origin,
  className,
  startCollapsed = false,
  compactSubmit = false,
  prominent = false,
  childSummary,
  childAges,
  onChildAge,
  radiusKm,
  onRadiusChange,
}: {
  values: ExploreSearchBarValues;
  onWhereChange: (q: string) => void;
  onWhereResolved: (place: ResolvedPlace) => void;
  onNameChange: (name: string) => void;
  onDatesChange: (next: { from: string; to: string }) => void;
  start?: SearchStart | "";
  onStartChange?: (start: SearchStart | "") => void;
  onSubmit: (where?: string, resolved?: ResolvedPlace) => Promise<boolean>;
  onLocate?: () => void;
  origin?: { lat: number; lng: number; label?: string | null; source?: string | null };
  className?: string;
  /** Results and home open as one pill; tap expands where → schedule → child. */
  startCollapsed?: boolean;
  /** Round icon button, for the home browse bar. */
  compactSubmit?: boolean;
  /** Home bar: one slim 56px pill, wider than the results bar. */
  prominent?: boolean;
  childSummary?: string;
  childAges?: { id: string; label: string; on: boolean }[];
  onChildAge?: (id: string) => void;
  /** Kilometres around the city already shown in the where field. */
  radiusKm?: number;
  onRadiusChange?: (km: number) => void;
}) {
  const { t, locale } = useCopy();
  const navigate = useNavigate();
  const whereId = useId();
  const nameId = useId();
  const whereLabelId = useId();
  const whereErrorId = useId();
  const whenLabelId = useId();
  const nameLabelId = useId();
  const whenPanelId = useId();
  const wrap = useRef<HTMLFormElement>(null);
  const [active, setActive] = useState<Field | null>(null);
  const [expanded, setExpanded] = useState(!startCollapsed);
  const [placeNotFound, setPlaceNotFound] = useState(false);
  const submitting = useRef(false);

  async function submitPlace(typed: string, resolved?: ResolvedPlace) {
    if (submitting.current) return;
    submitting.current = true;
    try {
      if (await onSubmit(typed, resolved)) {
        setPlaceNotFound(false);
        if (startCollapsed) setExpanded(false);
      } else {
        setPlaceNotFound(true);
        setExpanded(true);
      }
    } finally {
      submitting.current = false;
    }
  }
  const dateLabel = formatExploreDateRange(values.from, values.to, locale);
  const startLabel = start ? t(START_COPY[start]) : "";
  const whenLabel = dateLabel || (onStartChange ? startLabel : "") || t("searchWhenHint");
  const whenFilled = Boolean(dateLabel || start);
  const fieldLabel = prominent
    ? "block h-5 whitespace-nowrap text-[16px] font-semibold leading-5 text-fg"
    : "block text-[12px] font-semibold leading-4 text-fg";
  const fieldValue = prominent
    ? "mt-0 h-4 w-full min-w-0 truncate bg-transparent !text-[12px] font-normal leading-4 text-muted outline-none placeholder:font-normal placeholder:!text-[12px] placeholder:text-muted"
    : "mt-0.5 h-6 w-full min-w-0 bg-transparent text-base leading-5 text-fg outline-none placeholder:text-muted";
  const destinationCities =
    origin && !isNeutralCanadaOrigin(origin) ? nearestCities(origin, 6) : [];
  const submitControl = (
    <button
      type="submit"
      data-ke="search-submit"
      className={
        compactSubmit
          ? `grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full bg-primary text-primary-fg shadow-card transition-colors duration-150 ease-out hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 touch-manipulation ${
              prominent ? "size-[44px]" : "size-12"
            }`
          : "inline-flex h-11 min-h-[44px] min-w-[44px] shrink-0 touch-manipulation items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-fg shadow-card hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      }
      aria-label={t("findChildcare")}
    >
      {compactSubmit ? <Search className={prominent ? "size-4" : "size-5"} strokeWidth={2.25} /> : null}
      <span className={compactSubmit ? "sr-only" : undefined}>{t("searchSubmit")}</span>
    </button>
  );

  useEffect(() => {
    function onDoc(event: MouseEvent) {
      if (!wrap.current?.contains(event.target as Node)) setActive(null);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setActive(null);
    }
    function onDismiss() {
      setActive(null);
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener(DISMISS_POPOVERS, onDismiss);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(DISMISS_POPOVERS, onDismiss);
    };
  }, []);

  function segmentClass(field: Field, index: number) {
    return cn(
      "relative flex min-w-0 flex-1 flex-col justify-center overflow-visible px-3 text-left transition-colors duration-150 ease-out",
      prominent ? "h-[56px] min-h-[56px] px-3 py-1 lg:h-[56px] lg:px-4 lg:py-1" : "min-h-[2.75rem] py-1 lg:px-4",
      index === 0 && "rounded-t-[2rem] lg:rounded-none lg:rounded-l-full",
      index === 2 && "rounded-b-[2rem] lg:rounded-none lg:rounded-r-full",
      index > 0 &&
        (prominent
          ? "lg:before:absolute lg:before:left-0 lg:before:top-1/2 lg:before:h-7 lg:before:w-px lg:before:-translate-y-1/2 lg:before:bg-border"
          : "lg:before:absolute lg:before:left-0 lg:before:top-1/2 lg:before:h-6 lg:before:w-px lg:before:-translate-y-1/2 lg:before:bg-border"),
      active === field ? "z-30 bg-surface-2" : "hover:bg-surface-2/90",
    );
  }

  if (!expanded) {
    const whereLine = values.where.trim() || t("findChildcare");
    const meta = [whenFilled ? whenLabel : "", childSummary].filter(Boolean).join(" · ");
    return (
      <form
        method="get"
        action={locale === "fr" ? "/fr/search" : "/search"}
        className={cn("relative z-[35] w-full overflow-visible", className)}
        aria-label={t("searchBarAria")}
        data-tour="parent-search"
        onSubmit={(e) => {
          e.preventDefault();
          void submitPlace(values.where);
        }}
      >
        <div className="flex min-h-14 w-full items-center gap-[8px] rounded-full bg-surface py-1 pl-4 pr-1.5 shadow-card ring-1 ring-border">
          <button
            type="button"
            data-ke="search-pill"
            data-tour="search-where"
            className="flex min-h-[44px] min-w-[44px] flex-1 items-center gap-3 text-left"
            aria-expanded={false}
            aria-label={t("searchBarAria")}
            onClick={() => setExpanded(true)}
          >
            <Search className="size-5 shrink-0 text-fg" strokeWidth={2.25} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-fg">{whereLine}</span>
              {meta ? <span className="block truncate text-xs text-muted">{meta}</span> : null}
            </span>
          </button>
          {onRadiusChange && radiusKm != null ? (
            <SearchRadiusSelect value={radiusKm} onChange={onRadiusChange} quiet={prominent} />
          ) : null}
          <button
            type="submit"
            data-ke="search-submit"
            className="inline-flex h-11 min-h-[44px] min-w-[44px] shrink-0 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-fg shadow-card hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            {t("searchSubmit")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      ref={wrap}
      method="get"
      action={locale === "fr" ? "/fr/search" : "/search"}
      className={cn("relative z-[35] w-full overflow-visible", className)}
      aria-label={t("searchBarAria")}
      data-tour="parent-search"
      data-search-row="where-when-name"
      onSubmit={(e) => {
        e.preventDefault();
        setActive(null);
        const input = e.currentTarget.querySelector("[data-ke=where-field] input");
        const typed = input instanceof HTMLInputElement ? input.value : values.where;
        void submitPlace(typed);
      }}
    >
      {startCollapsed ? (
        <div className="mb-2 flex justify-end">
          <button
            type="button"
            className="min-h-11 px-2 text-sm font-medium text-muted"
            onClick={() => {
              setActive(null);
              setExpanded(false);
            }}
          >
            {t("close")}
          </button>
        </div>
      ) : null}
      <div
        className={cn(
          "relative z-50 flex flex-col divide-y divide-border overflow-visible rounded-[1.5rem] bg-surface shadow-card ring-1 ring-border/80 lg:items-stretch lg:divide-y-0 lg:rounded-full",
          prominent
            ? "lg:grid lg:h-[56px] lg:min-h-[56px] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
            : "min-h-[8.4rem] lg:min-h-[2.75rem] lg:flex-row lg:flex-wrap",
        )}
      >
        <div
          data-tour="search-where"
          className={cn(
            segmentClass("where", 0),
            "touch-manipulation",
            prominent ? "lg:min-w-0" : "lg:min-w-[12rem] lg:flex-[1.2]",
          )}
          onClick={() => {
            setActive("where");
            document.getElementById(whereId)?.focus();
          }}
        >
          <div className="flex min-w-0 items-center gap-2">
            <div data-ke="where-field" className="min-w-0 flex-1">
              <label
                id={whereLabelId}
                htmlFor={whereId}
                className={fieldLabel}
              >
                {t("searchWhere")}
              </label>
              <PlaceSearch
                id={whereId}
                name="q"
                value={values.where}
                onChange={(text) => {
                  setPlaceNotFound(false);
                  onWhereChange(text);
                }}
                onResolved={(place) => {
                  setPlaceNotFound(false);
                  onWhereChange(place.label);
                  onWhereResolved(place);
                }}
                onEnterResolved={(place) => {
                  setActive(null);
                  void submitPlace(place.label, place);
                }}
                placeholder={t("searchWhereHint")}
                origin={origin}
                ariaLabelledBy={whereLabelId}
                ariaDescribedBy={placeNotFound ? whereErrorId : undefined}
                invalid={placeNotFound || undefined}
                className={prominent ? "h-4 min-h-0" : "min-h-6"}
                onCentre={(hit) => {
                  void navigate({ to: "/daycare/$slug", params: { slug: hit.slug } });
                }}
                emptyMenu={{
                  title: t("whereSuggested"),
                  nearby: t("whereNearby"),
                  nearbyHint: t("whereNearbyHint"),
                  onNearby: onLocate,
                  cities: destinationCities,
                }}
                inputClassName={fieldValue}
              />
            </div>
            {(onRadiusChange && radiusKm != null) || onLocate ? (
              <div
                data-ke="where-controls"
                className="flex shrink-0 items-center gap-1"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
              >
                {onLocate ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLocate();
                    }}
                    className={
                      prominent
                        ? "grid size-[44px] shrink-0 place-items-center rounded-full text-muted hover:bg-bg hover:text-fg"
                        : "grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-bg hover:text-fg"
                    }
                    aria-label={t("useLocation")}
                  >
                    <LocateFixed className="size-5" />
                  </button>
                ) : null}
                {onRadiusChange && radiusKm != null ? (
                  <SearchRadiusSelect value={radiusKm} onChange={onRadiusChange} quiet={prominent} />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className={cn(segmentClass("when", 1), prominent && "lg:min-w-0")}>
          <button
            type="button"
            className="min-h-[44px] w-full min-w-0 text-left"
            aria-expanded={active === "when"}
            aria-controls={whenPanelId}
            onClick={() => setActive((cur) => (cur === "when" ? null : "when"))}
          >
            <span id={whenLabelId} className={fieldLabel}>
              {t("searchWhen")}
            </span>
            <span
              className={cn(
                prominent
                  ? "mt-0 block h-4 truncate text-[12px] font-normal leading-4 text-muted"
                  : "mt-0.5 block h-5 truncate text-base leading-5",
                !prominent && (whenFilled ? "text-fg" : "text-muted"),
              )}
            >
              {whenLabel}
            </span>
          </button>
          {active === "when" ? (
            <div
              id={whenPanelId}
              role="group"
              aria-labelledby={whenLabelId}
              className="absolute left-2 right-2 top-full z-30 mt-1.5 rounded-2xl bg-surface p-3 shadow-lift ring-1 ring-border max-md:static max-md:inset-auto max-md:z-auto max-md:mt-2 max-md:w-full lg:left-0 lg:right-auto lg:w-[22rem]"
            >
              {onStartChange ? (
                <div className="mb-3 flex flex-wrap gap-2">
                  {SEARCH_STARTS.map((window) => (
                    <ChipButton
                      key={window}
                      on={start === window}
                      aria-pressed={start === window}
                      onClick={() => {
                        if (start === window) {
                          onStartChange("");
                          onDatesChange({ from: "", to: "" });
                        } else {
                          onDatesChange({ from: "", to: "" });
                          onStartChange(window);
                        }
                        setActive(null);
                      }}
                    >
                      {t(START_COPY[window])}
                    </ChipButton>
                  ))}
                </div>
              ) : null}
              <WhenCalendar
                selected={values.from}
                locale={locale}
                onPick={(iso) => {
                  onDatesChange({ from: iso, to: "" });
                  onStartChange?.(startWindowForDate(iso));
                  setActive(null);
                }}
              />
              <p className="mt-3 text-xs text-muted">{t("searchWhenNote")}</p>
              {values.from || values.to || start ? (
                <button
                  type="button"
                  className="mt-2 min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline"
                  onClick={() => {
                    onDatesChange({ from: "", to: "" });
                    onStartChange?.("");
                    setActive(null);
                  }}
                >
                  {t("searchClearDates")}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div
          className={cn(
            segmentClass("name", 2),
            prominent ? "max-lg:pr-16 lg:min-w-0" : "lg:min-w-[14rem] lg:pr-1.5",
          )}
          onClick={prominent ? (event) => {
            if (event.target instanceof Element && event.target.closest("a,button,input,label,select,textarea,[role=button]")) return;
            document.getElementById(nameId)?.focus();
          } : undefined}
        >
          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 flex-1">
              <label
                id={nameLabelId}
                htmlFor={nameId}
                className={fieldLabel}
              >
                {t("searchDaycare")}
              </label>
              <DaycareNameField
                id={nameId}
                labelId={nameLabelId}
                value={values.name}
                onChange={onNameChange}
                placeholder={t("searchDaycareHint")}
                inputClassName={fieldValue}
                onFocus={() => setActive("name")}
              />
            </div>
            {prominent ? null : submitControl}
          </div>
          {childAges?.length && active === "name" && onChildAge && values.name.trim().length < 2 ? (
            <div className="absolute left-2 right-2 top-full z-30 mt-1.5 rounded-xl bg-surface p-3 shadow-card ring-1 ring-border max-md:static max-md:inset-auto max-md:z-auto max-md:mt-2 max-md:w-full lg:left-auto lg:right-0 lg:w-[22rem]">
              <p className="text-sm font-semibold text-fg">{t("searchChildAge")}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {childAges.map((age) => (
                  <ChipButton
                    key={age.id}
                    on={age.on}
                    aria-pressed={age.on}
                    onClick={() => onChildAge(age.id)}
                  >
                    {age.label}
                  </ChipButton>
                ))}
              </div>
            </div>
          ) : null}
        </div>
        {prominent ? (
          <div className="absolute right-2 bottom-1.5 z-40 lg:static lg:right-auto lg:bottom-auto lg:z-auto lg:flex lg:items-center lg:self-center lg:pr-1.5">
            {submitControl}
          </div>
        ) : null}
      </div>
      {placeNotFound ? (
        <p id={whereErrorId} role="alert" className="mt-2 px-3 text-sm font-medium text-destructive">
          {t("searchWhereNotFound")}
        </p>
      ) : null}
    </form>
  );
}
