import { govPageHref, govPageTitle } from "@/lib/gov/desk";
import type { loadGovSummary } from "@/lib/server/gov-desk";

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
  const ages = [
    { en: "Infant", fr: "Nourrisson" },
    { en: "Toddler", fr: "Tout-petit" },
    { en: "Preschool", fr: "Préscolaire" },
    { en: "School-age", fr: "Âge scolaire" },
  ];
  const hasQueues = Boolean(data && (data.attention.length || data.requests.length));

  return (
    <section className="mt-4" data-ke="gov-summary" aria-labelledby="gov-summary-heading">
      <h2 id="gov-summary-heading" className="sr-only">{fr ? "Aujourd’hui en bref" : "Today at a glance"}</h2>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-ke="gov-summary-tiles">
        {METRICS.map((metric) => (
          <li key={metric.key}>
            <article className="flex h-full flex-col rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)]" data-ke="gov-summary-tile">
              <span className="text-[13px] font-bold text-[#4B5675]">{fr ? metric.fr : metric.en}</span>
              <span className="mt-1 font-display text-[28px] font-extrabold tabular-nums tracking-[-0.6px]">
                {liveValue(metric.key)}
              </span>
              <span className="mt-1 text-sm text-muted">{liveValue(metric.key) === "—" ? emptyLine(metric.key) : fr ? "Chiffre du bureau." : "From this desk."}</span>
            </article>
          </li>
        ))}
      </ul>

      <div className="mt-4 grid gap-3 min-[1100px]:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <div className="space-y-3">
          <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-spaces">
            <h3 className="font-display text-lg font-extrabold">{fr ? "Places par âge" : "Spaces by age"}</h3>
            <ul className="mt-3 space-y-3">
              {ages.map((age) => (
                <li key={age.en} className="flex min-h-11 items-center gap-2.5 text-sm">
                  <span className="w-20 shrink-0 font-bold">{fr ? age.fr : age.en}</span>
                  <span className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-[#EEF1F7]" aria-hidden="true" />
                  <span className="w-24 shrink-0 text-right text-[13px] font-semibold text-[#4B5675]">{fr ? "Pas confirmé" : "Not confirmed"}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-muted">{fr ? "Aucune disponibilité confirmée." : "No confirmed availability."}</p>
          </section>
          <section className="rounded-[1.5rem] bg-surface p-4 ring-1 ring-border" data-ke="gov-reports">
            <h3 className="font-display text-lg font-extrabold">{fr ? "Rapports prêts" : "Reports ready"}</h3>
            <p className="mt-2 text-sm text-muted">{fr ? "Aucun rapport prêt." : "No reports ready."}</p>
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
          <p className="mt-3 text-sm text-muted">{fr ? "Aucune inspection à afficher." : "No inspections to show."}</p>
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
