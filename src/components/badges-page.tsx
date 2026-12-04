import { CalendarCheck, MessageCircle, ShieldCheck, Star } from "lucide-react";
import { Shell } from "@/components/shell";
import { BADGE_TIER_LABEL, BADGE_TIER_TAG, BadgeTierPill } from "@/components/provider-badge";
import { BADGE_AT_RISK_DAYS, BADGE_TIER_RULES, BADGE_TIERS, type BadgeTier } from "@/lib/badge-tiers";
import { intlLocale } from "@/lib/languages";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

/** Public: how a daycare earns each KidEase badge. The numbers come from badge-tiers.ts. */
export function BadgesPage() {
  const { t, locale } = useCopy();
  const number = (value: number) => value.toLocaleString(intlLocale(locale));
  const rows: Array<{ label: string; value: (tier: BadgeTier) => string }> = [
    { label: t("badgesRuleRating"), value: (tier) => `${number(BADGE_TIER_RULES[tier].minRating)}+` },
    { label: t("badgesRuleReviews"), value: (tier) => `${BADGE_TIER_RULES[tier].minReviews}+` },
    { label: t("badgesRuleReplies"), value: (tier) => `${BADGE_TIER_RULES[tier].minReplyPct}%+` },
    { label: t("badgesRuleSpots"), value: (tier) => fill(t("badgesDays"), { n: BADGE_TIER_RULES[tier].spotDays }) },
    {
      label: t("badgesRuleDocuments"),
      value: (tier) => (BADGE_TIER_RULES[tier].needsCertificates ? t("badgesDocsGold") : t("badgesDocsRising")),
    },
  ];
  return (
    <Shell>
      <main className="ke-gutter mx-auto max-w-4xl py-10 md:py-16" data-ke="badges-page">
        <p className="text-sm font-semibold tracking-wide text-primary">{t("badgesPageKicker")}</p>
        <h1 className="mt-2 text-3xl md:text-5xl">{t("badgesPageTitle")}</h1>
        <p className="mt-4 max-w-prose text-lg text-muted">{t("badgesPageLead")}</p>

        <ol className="mt-8 grid gap-3 md:grid-cols-3" data-ke="badges-ladder">
          {BADGE_TIERS.map((tier, index) => (
            <li key={tier} className="rounded-2xl bg-surface p-5 ring-1 ring-border">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {fill(t("badgesTierStep"), { n: index + 1 })}
              </p>
              <BadgeTierPill tier={tier} className="mt-3" />
              <p className="mt-3 text-sm text-muted">{t(BADGE_TIER_TAG[tier])}</p>
            </li>
          ))}
        </ol>

        <h2 className="mt-12 text-2xl">{t("badgesCriteriaTitle")}</h2>
        {/* Wide: one table. Phone: one card per rule, three tiers side by side. */}
        <div className="mt-4 hidden overflow-hidden rounded-2xl ring-1 ring-border md:block">
          <table className="w-full text-start text-sm" data-ke="badges-table">
            <thead className="bg-surface-2">
              <tr>
                <th scope="col" className="px-4 py-3 text-start font-semibold">{t("badgesCriteriaCol")}</th>
                {BADGE_TIERS.map((tier) => (
                  <th key={tier} scope="col" className="px-4 py-3 text-start font-semibold">{t(BADGE_TIER_LABEL[tier])}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label} className="border-t border-border">
                  <th scope="row" className="px-4 py-3 text-start font-normal text-muted">{row.label}</th>
                  {BADGE_TIERS.map((tier) => (
                    <td key={tier} className="px-4 py-3 font-semibold tabular-nums">{row.value(tier)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-4 space-y-3 md:hidden" data-ke="badges-rules-phone">
          {rows.map((row) => (
            <li key={row.label} className="rounded-2xl bg-surface p-4 ring-1 ring-border">
              <p className="text-sm text-muted">{row.label}</p>
              <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
                {BADGE_TIERS.map((tier) => (
                  <div key={tier}>
                    <dt className="text-xs text-muted">{t(BADGE_TIER_LABEL[tier])}</dt>
                    <dd className="font-semibold tabular-nums">{row.value(tier)}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted">{t("badgesWindowNote")}</p>

        <h2 className="mt-12 text-2xl">{t("badgesGatesTitle")}</h2>
        <ul className="mt-4 space-y-3">
          <Point icon={ShieldCheck} text={t("badgesGateLicence")} />
          <Point icon={ShieldCheck} text={t("badgesGateSafety")} />
        </ul>

        <h2 className="mt-12 text-2xl">{t("badgesHowTitle")}</h2>
        <ul className="mt-4 space-y-3">
          <Point icon={CalendarCheck} text={t("badgesHowMonthly")} />
          <Point icon={Star} text={t("badgesHowUp")} />
          <Point icon={CalendarCheck} text={fill(t("badgesHowDown"), { days: BADGE_AT_RISK_DAYS })} />
          <Point icon={MessageCircle} text={t("badgesHowAppeal")} />
        </ul>

        <p className="mt-12 rounded-2xl bg-surface p-5 text-sm text-muted ring-1 ring-border">
          {t("badgesNotGov")}{" "}
          <a href={localePath("/search", locale)} className="font-semibold text-primary underline underline-offset-4">
            {t("badgesFindCta")}
          </a>
        </p>
      </main>
    </Shell>
  );
}

function Point({ icon: Icon, text }: { icon: typeof Star; text: string }) {
  return (
    <li className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <span>{text}</span>
    </li>
  );
}
