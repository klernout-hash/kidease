import { useState } from "react";
import { Link } from "@tanstack/react-router";
import * as Popover from "@radix-ui/react-popover";
import { Block, LegalPage } from "@/components/legal-doc";
import { PageNotFound } from "@/components/page-not-found";
import { Shell } from "@/components/shell";
import { COUNTRY_PACKS, legalPageModel, legalPath, type LegalPageModel } from "@/lib/jurisdictions/legal-pages";
import { getJurisdiction } from "@/lib/jurisdictions/registry";
import type { CountryCode, LegalDocKind, LegalLocale } from "@/lib/jurisdictions/types";
import { useCopy } from "@/lib/use-copy";

const LOCALE_NAMES: Record<LegalLocale, string> = { en: "English", fr: "Français", hi: "हिन्दी" };

/** "You're viewing the India terms · Change". Each country's name in its own pack language. */
export function JurisdictionSwitch({
  model,
  available,
}: {
  model: Pick<LegalPageModel, "country" | "doc" | "viewingLine" | "ui" | "locale">;
  available: CountryCode[];
}) {
  const locale = model.locale;
  const [open, setOpen] = useState(false);
  if (available.length <= 1) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-2 text-sm text-muted" data-ke="jurisdiction-switch" data-country={model.country}>
      <span>{model.viewingLine}</span>
      <span aria-hidden>·</span>
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-4 hover:underline touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {model.ui.change}
          </button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            sideOffset={6}
            align="start"
            aria-label={model.ui.chooseCountry}
            className="z-50 min-w-[12rem] rounded-xl border border-border bg-surface p-2 shadow-lg"
          >
            <p className="px-2 py-1 text-xs font-medium text-subtle">{model.ui.chooseCountry}</p>
            <ul>
              {available.map((code) => {
                const j = getJurisdiction(code);
                const to = legalPath(code, model.doc) ?? legalPath(code, "terms") ?? "/terms";
                const label = j.name[locale] ?? j.name.en;
                return (
                  <li key={code}>
                    <a
                      href={to}
                      aria-current={code === model.country ? "page" : undefined}
                      className="flex min-h-11 items-center rounded-lg px-2 text-sm hover:bg-muted/10 aria-[current=page]:font-semibold"
                      onClick={() => setOpen(false)}
                    >
                      {label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** Canada at /legal/ca/<doc> when another country is on: the same Canadian page plus the switch. */
export function CanadaLegalAlias({ doc, available }: { doc: LegalDocKind; available: CountryCode[] }) {
  const { locale } = useCopy();
  const model = legalPageModel({ country: "CA", doc, requestedLocale: locale === "fr" ? "fr" : "en" });
  if (!model) return <PageNotFound />;
  return <LegalPage doc={model.legalDoc} banner={<JurisdictionSwitch model={model} available={available} />} />;
}

/**
 * Pack-only legal page (India). Every string comes from the country's pack:
 * no Canadian nav, contact block or footer copy is rendered inside <main>.
 */
export function CountryLegalPage({
  country,
  doc,
  requestedLocale,
  available,
}: {
  country: CountryCode;
  doc: LegalDocKind;
  requestedLocale: string | null;
  available: CountryCode[];
}) {
  const model = legalPageModel({ country, doc, requestedLocale });
  if (!model) return <PageNotFound />;
  const d = model.legalDoc;
  const base = legalPath(country, doc) ?? "/";
  return (
    <Shell>
      <main
        className="ke-gutter mx-auto w-full min-w-0 max-w-2xl py-10 md:py-14"
        data-ke="country-legal-page"
        data-country={country}
        lang={model.locale}
      >
        <JurisdictionSwitch model={model} available={available} />
        {model.draft ? (
          <p role="note" className="mb-4 rounded-lg border border-amber-500/60 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900" data-ke="legal-draft">
            {model.ui.draftBanner}
          </p>
        ) : null}
        <nav aria-label={model.ui.languageLabel} className="mb-4 flex flex-wrap gap-x-3 text-sm">
          {model.locales.map((code) => (
            <a
              key={code}
              href={code === "en" ? base : `${base}?lang=${code}`}
              lang={code}
              aria-current={code === model.locale ? "true" : undefined}
              className="inline-flex min-h-11 items-center underline-offset-4 hover:underline aria-[current=true]:font-semibold"
            >
              {LOCALE_NAMES[code]}
            </a>
          ))}
        </nav>
        {model.fallbackNote ? <p className="mb-4 text-sm text-muted">{model.fallbackNote}</p> : null}
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-subtle">{model.termsForUsers}</p>
        <h1 className="mt-2 font-display text-3xl md:text-4xl">{d.title}</h1>
        <p className="mt-2 text-sm text-subtle">{d.updated}</p>
        <p className="mt-2 text-sm text-muted">{model.contractingLine}</p>
        {d.intro.map((para) => (
          <p key={para} className="mt-4 text-muted">
            {para}
          </p>
        ))}
        {model.siblings.length ? (
          <nav className="mt-6 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted" aria-label={model.termsForUsers}>
            {model.siblings.map((s) => (
              <a key={s.kind} href={model.locale === "en" ? s.path : `${s.path}?lang=${model.locale}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                {s.label}
              </a>
            ))}
          </nav>
        ) : null}
        <div className="mt-8 space-y-8">
          {d.sections.map((section) => (
            <section key={section.id} id={section.id}>
              <h2 className="font-display text-xl">{section.title}</h2>
              {section.blocks.map((block, i) => (
                <Block key={`${section.id}-${i}`} block={block} locale={model.locale} />
              ))}
            </section>
          ))}
        </div>
        <section className="mt-8" aria-labelledby="officer-heading" data-ke="grievance-officer">
          <h2 id="officer-heading" className="font-display text-xl">
            {d.contactLead}
          </h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm text-muted">
            {model.officerRows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="font-medium text-fg">{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <p className="mt-6 text-xs text-subtle">{d.disclaimer}</p>
      </main>
    </Shell>
  );
}

/** Grievance page with placeholders: never rendered publicly. Offers a way forward. */
export function GrievanceUnavailable({ country, requestedLocale }: { country: CountryCode; requestedLocale: string | null }) {
  const model = legalPageModel({ country, doc: "privacy", requestedLocale });
  const ui = model?.ui ?? COUNTRY_PACKS[country].ui.en;
  return (
    <Shell>
      <main className="ke-gutter mx-auto w-full min-w-0 max-w-2xl py-16" data-ke="grievance-unavailable" data-country={country}>
        <h1 className="font-display text-3xl">{ui.grievanceUnavailableTitle}</h1>
        <p className="mt-4 text-muted">{ui.grievanceUnavailableBody}</p>
        <p className="mt-6">
          <Link to="/legal/$country/$doc" params={{ country: country.toLowerCase(), doc: "privacy" }} className="inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline">
            {ui.backToPrivacy}
          </Link>
        </p>
      </main>
    </Shell>
  );
}
