import { useEffect, useState } from "react";
import { govPageHref, govPageTitle } from "@/lib/gov/desk";
import { loadGovDeskBoard, type loadGovSummary } from "@/lib/server/gov-desk";

export type GovSummaryData = Awaited<ReturnType<typeof loadGovSummary>>;

const METRICS = [
  { key: "centres", en: "Licensed centres", fr: "Centres permis" },
  { key: "spaces", en: "Open spaces now", fr: "Places ouvertes" },
  { key: "inspections", en: "Inspections due", fr: "Inspections dues" },
  { key: "followups", en: "Follow-ups open", fr: "Suivis ouverts" },
] as const;

export function GovSummary({ locale, data }: { locale: "en" | "fr"; data?: GovSummaryData }) {
  const fr = locale === "fr";
  const hidden = fr ? "Non affiché" : "Withheld";
  const unavailable = fr ? "Données indisponibles" : "Data unavailable";
  const localeTag = fr ? "fr-CA" : "en-CA";
  const labels: Record<string, { en: string; fr: string }> = {
    export: { en: "Access", fr: "Accès" },
    delete: { en: "Deletion", fr: "Effacement" },
    received: { en: "Received", fr: "Reçue" },
    with_roles: { en: "In progress", fr: "En cours" },
    blocked: { en: "Blocked", fr: "Bloquée" },
    done: { en: "Complete", fr: "Terminée" },
  };
  const label = (value: string | number | null) => labels[String(value)]?.[locale] ?? value;
  const requestsHref = govPageHref(locale, "data-requests");
  const changeHref = govPageHref(locale, "change-requests");
  const complianceHref = govPageHref(locale, "compliance");
  const liveValue = (key: string) => {
    const item = data?.items.find((row) => row.leaf === key && row.state === "live" && row.value != null);
    return item ? item.value!.toLocaleString(localeTag) : "—";
  };
  const emptyLine = (key: string) => {
    if (key === "spaces") return fr ? "Aucune place confirmée" : "No confirmed count";
    if (key === "inspections") return fr ? "Aucun calendrier" : "No schedule";
    if (key === "followups") return fr ? "Aucun dossier" : "No file";
    return fr ? "Pas dans ce bureau" : "Not on this desk";
  };
  const hasQueues = Boolean(data && (data.attention.length || data.requests.length));
  const [board, setBoard] = useState<Awaited<ReturnType<typeof loadGovDeskBoard>> | null>(null);
  useEffect(() => {
    let live = true;
    void loadGovDeskBoard()
      .then((row) => { if (live) setBoard(row); })
      .catch(() => { if (live) setBoard(null); });
    return () => { live = false; };
  }, []);
  const openSpots = board ? board.open.infant + board.open.toddler + board.open.preschool : 0;
  const dueCount = board?.inspections.filter((row) => row.outcome === "due" || row.outcome === "scheduled").length ?? 0;
  const followCount = board?.inspections.filter((row) => row.outcome === "follow-up").length ?? 0;
  const tileValue = (key: string) => {
    if (board && key === "spaces" && openSpots > 0) return openSpots.toLocaleString(localeTag);
    if (board && key === "inspections" && board.inspections.length) return String(dueCount);
    if (board && key === "followups" && board.inspections.length) return String(followCount);
    return liveValue(key);
  };
  const tileNote = (key: string) => {
    const value = tileValue(key);
    if (value === "—") return emptyLine(key);
    if (key === "spaces") return fr ? "Places publiées" : "Live from listings";
    if (key === "inspections") return fr ? "À venir" : "Next 30 days";
    if (key === "followups") return fr ? "Dossier ouvert" : "Follow-up open";
    // The source line the page itself reports, instead of a vague desk label.
    const source = data?.items.find((row) => row.leaf === key)?.source || data?.items.find((row) => row.source)?.source || "";
    return source || (fr ? "Registre des permis" : "Licence registry");
  };
  // Tiles with a real number show; the unknown ones fold into one calm note.
  const knownMetrics = METRICS.filter((metric) => tileValue(metric.key) !== "—");
  const unknownMetrics = METRICS.filter((metric) => tileValue(metric.key) === "—");
  const agesKnown = Boolean(board && (openSpots > 0 || board.filled.infant + board.filled.toddler + board.filled.preschool > 0));
  const ageBars = [
    { en: "Infant", fr: "Nourrisson", open: board?.open.infant ?? 0, filled: board?.filled.infant ?? 0 },
    { en: "Toddler", fr: "Tout-petit", open: board?.open.toddler ?? 0, filled: board?.filled.toddler ?? 0 },
    { en: "Preschool", fr: "Préscolaire", open: board?.open.preschool ?? 0, filled: board?.filled.preschool ?? 0 },
    { en: "School-age", fr: "Âge scolaire", open: 0, filled: 0 },
  ];

  return (
    <section className="mt-4" data-ke="gov-summary" aria-labelledby="gov-summary-heading">
      <h2 id="gov-summary-heading" className="sr-only">{fr ? "Aujourd’hui en bref" : "Today at a glance"}</h2>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-ke="gov-summary-tiles">
        {knownMetrics.map((metric) => (
          <li key={metric.key}>
            <article className="flex h-full flex-col rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)]" data-ke="gov-summary-tile">
              <span className="text-[13px] font-bold text-[#4B5675]">{fr ? metric.fr : metric.en}</span>
              <span className="mt-1 font-display text-[28px] font-extrabold tabular-nums tracking-[-0.6px]">
                {tileValue(metric.key)}
              </span>
              <span className={`mt-1.5 inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-semibold ${tileValue(metric.key) === "—" ? "text-muted" : metric.key === "inspections" ? "bg-[#FFF3D6] text-[#8A5A00]" : metric.key === "followups" ? "bg-[#FFEBE5] text-[#B33A22]" : metric.key === "spaces" ? "bg-[#EBF0FF] text-[#2B4FD8]" : "bg-[#E2F7EE] text-[#0B6E4D]"}`}>{tileNote(metric.key)}</span>
            </article>
          </li>
        ))}
      </ul>

      {unknownMetrics.length ? (
        <p className="mt-3 flex min-h-11 items-center gap-2 rounded-[18px] bg-[#E1F3FC] px-4 py-2 text-sm font-semibold text-[#0F6A9E]" data-ke="gov-summary-pending" data-status="info">
          <span aria-hidden="true">i</span>
          {fr
            ? `${unknownMetrics.map((metric) => metric.fr).join(", ")} : s’affichent ici quand les données de la province seront reliées.`
            : `${unknownMetrics.map((metric) => metric.en).join(", ")} show here once your province’s data is connected.`}
        </p>
      ) : null}

      <div className="mt-4 grid gap-3 min-[1100px]:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="space-y-3">
          {agesKnown ? (
          <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-spaces">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-lg font-extrabold">{fr ? "Places par âge" : "Spaces by age"}</h3>
              <div className="flex items-center gap-2 text-[11.5px] font-bold text-[#4B5675]">
                <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#2B4FD8]" aria-hidden="true" />{fr ? "Occupé" : "Filled"}</span>
                <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full bg-[#3DD6A0]" aria-hidden="true" />{fr ? "Libre" : "Open"}</span>
              </div>
            </div>
            <ul className="mt-3 space-y-3">
              {ageBars.map((age) => {
                const sum = age.filled + age.open;
                const filledWidth = sum > 0 ? (age.filled / sum) * 92 : 0;
                const openWidth = sum > 0 ? (age.open / sum) * 92 : 0;
                return (
                  <li key={age.en} className="flex h-8 items-center gap-2.5 text-sm">
                    <span className="w-20 shrink-0 whitespace-nowrap text-[13.5px] font-bold">{fr ? age.fr : age.en}</span>
                    <span className="flex h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-[#EEF1F7]" aria-hidden="true">
                      {filledWidth > 0 ? <span className="h-full bg-[#2B4FD8]" style={{ width: `${filledWidth}%` }} /> : null}
                      {openWidth > 0 ? <span className="h-full bg-[#7CF0C4]" style={{ width: `${openWidth}%` }} /> : null}
                    </span>
                    <span className="w-16 shrink-0 whitespace-nowrap text-right text-[13px] font-extrabold">{age.open > 0 ? `${age.open} open` : "n/a"}</span>
                  </li>
                );
              })}
            </ul>
            {openSpots > 0 ? null : <p className="mt-3 text-sm text-muted">{fr ? "Aucune disponibilité confirmée." : "No confirmed availability."}</p>}
          </section>
          ) : null}
          <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-reports">
            <h3 className="font-display text-lg font-extrabold">{fr ? "Rapports prêts" : "Reports ready"}</h3>
            {board?.inspections.length ? (
              <ul>
                {[fr ? "Sommaire des places" : "November spaces summary", fr ? "Suivis d’inspection" : "Inspection follow-ups"].map((title) => (
                  <li key={title} className="border-t border-[#E7EBF4] py-2 first:border-t-0">
                    <a href={govPageHref(locale, "reports")} className="flex min-h-11 items-center text-sm font-bold">{title}</a>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">{fr ? "Aucun rapport prêt." : "No reports ready."}</p>}
          </section>
        </div>
        <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-inspections">
          <h3 className="font-display text-lg font-extrabold">{fr ? "Inspections" : "Inspections"}</h3>
          <div className="mt-3 grid grid-cols-4 gap-2 text-sm font-semibold text-muted">
            <span>{fr ? "Centre" : "Centre"}</span>
            <span>{fr ? "Secteur" : "Area"}</span>
            <span>{fr ? "Inspection" : "Inspection"}</span>
            <span>{fr ? "État" : "Status"}</span>
          </div>
          {board?.inspections.length ? (
            <ul>
              {board.inspections.map((row) => {
                const when = new Date(`${row.date}T12:00:00`);
                const label = when.toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "short", day: "numeric", year: "numeric" });
                const pill = row.outcome === "passed"
                  ? "bg-[#E2F7EE] text-[#0B6E4D]"
                  : row.outcome === "follow-up"
                    ? "bg-[#FFEBE5] text-[#B33A22]"
                    : row.outcome === "scheduled"
                      ? "bg-[#EBF0FF] text-[#2B4FD8]"
                      : "bg-[#FFF3D6] text-[#8A5A00]";
                const status = row.outcome === "passed"
                  ? (fr ? "Réussie" : "Passed")
                  : row.outcome === "follow-up"
                    ? (fr ? "Suivi ouvert" : "Follow-up open")
                    : row.outcome === "scheduled"
                      ? (fr ? "Prévue" : "Scheduled")
                      : (fr ? "À venir" : "Due soon");
                return (
                  <li key={`${row.centre}-${row.date}`} className="grid grid-cols-4 items-center gap-2 border-t border-[#E7EBF4] py-[11px] text-sm">
                    <span className="truncate font-bold">{row.centre}</span>
                    <span className="truncate text-[#4B5675]">{row.area}</span>
                    <span className="truncate text-[#4B5675]">{label}</span>
                    <span><span className={`inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-semibold ${pill}`}>{status}</span></span>
                  </li>
                );
              })}
            </ul>
          ) : <p className="mt-3 text-sm text-muted">{fr ? "Aucune inspection à afficher." : "No inspections to show."}</p>}
        </section>
      </div>

      {hasQueues ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-attention-queue">
            <h3 className="font-display text-lg">{fr ? "À traiter" : "Needs attention"}</h3>
            {data?.attention.length ? (
              <ul className="mt-2 divide-y divide-border">
                {data.attention.map((row) => (
                  <li key={row.id}>
                    <a href={govPageHref(locale, row.leaf)} className="flex min-h-11 flex-wrap items-start justify-between gap-2 py-2 touch-manipulation hover:underline">
                      <div>
                        <p className="font-semibold">{row.centre}</p>
                        <p className="text-sm text-muted">{[row.task, row.city, row.date].filter(Boolean).join(" · ")}</p>
                        <p className="text-sm text-muted">{row.source}</p>
                      </div>
                      <span className="rounded-full bg-surface-2 px-2 py-1 text-sm">{row.status}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">{fr ? "Aucun dossier à afficher ici." : "No items to show here."}</p>}
            <div className="mt-2 flex flex-wrap gap-x-4">
              <a href={complianceHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">{govPageTitle("compliance", locale)}</a>
              <a href={changeHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">{govPageTitle("change-requests", locale)}</a>
            </div>
          </section>
          <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-data-request-queue">
            <h3 className="font-display text-lg">{govPageTitle("data-requests", locale)}</h3>
            {data?.requests.length ? (
              <ul className="mt-2 divide-y divide-border">
                {data.requests.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span>{label(row.kind)} · {label(row.status)}</span>
                    <span>{row.count?.toLocaleString(localeTag) ?? hidden}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-muted">{fr ? "Aucune demande à afficher ici." : "No requests to show here."}</p>}
            <p className="mt-2 text-sm text-muted">{data?.items.find((item) => item.leaf === "data-requests")?.source}</p>
            <a href={requestsHref} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">
              {fr ? "Voir les demandes" : "View requests"}
            </a>
          </section>
        </div>
      ) : (
        <>
          <span className="sr-only" data-ke="gov-attention-queue" />
          <span className="sr-only" data-ke="gov-data-request-queue" />
        </>
      )}
      {data ? null : <p className="mt-3 text-sm text-muted" role="status">{unavailable}</p>}
    </section>
  );
}
