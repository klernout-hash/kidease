import { useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, MessageCircle, Minus, X } from "lucide-react";
import { BADGE_TIER_LABEL, BADGE_TIER_TAG, BadgeTierPill } from "@/components/provider-badge";
import {
  BADGE_AT_RISK_DAYS,
  BADGE_TIERS,
  badgeTierRank,
  nextBadgeTier,
  type BadgeCheck,
  type BadgeTier,
} from "@/lib/badge-tiers";
import type { CopyKey } from "@/lib/copy";
import { intlLocale } from "@/lib/languages";
import { localePath } from "@/lib/locale-path";
import { loadMyBadges, type BadgeCentreStatus, type BadgeDeskResult } from "@/lib/server/badges";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ""));
}

const CHECK_LABEL: Record<BadgeCheck["id"], CopyKey> = {
  rating: "badgesRuleRating",
  reviews: "badgesRuleReviews",
  replies: "badgesRuleReplies",
  spots: "badgesRuleSpots",
  documents: "badgesRuleDocuments",
};

/** Owner desk: tier, real progress per rule, what is missing, at-risk warning, appeal. */
export function BadgesDesk({ centreId = null }: { centreId?: string | null }) {
  const { t } = useCopy();
  const [result, setResult] = useState<BadgeDeskResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setResult(null);
    void loadMyBadges()
      .then((row) => live && setResult(row))
      .catch(() => live && setResult({ ok: false, error: "load" }));
    return () => {
      live = false;
    };
  }, [attempt]);

  return (
    <section className="mx-auto max-w-3xl px-4 py-6" data-ke="badges-desk">
      <h1 className="font-display text-2xl">{t("badgesDeskTitle")}</h1>
      <p className="mt-2 text-sm text-muted">{t("badgesDeskLead")}</p>
      {result == null ? (
        <div role="status" aria-live="polite" className="mt-6 space-y-3" aria-label={t("loading")}>
          <div className="h-28 animate-pulse rounded-2xl bg-surface ring-1 ring-border" />
          <div className="h-64 animate-pulse rounded-2xl bg-surface ring-1 ring-border" />
        </div>
      ) : !result.ok ? (
        <div className="mt-6 rounded-2xl bg-surface p-5 text-sm ring-1 ring-border" role="alert">
          <p>{result.error === "not_yours" ? t("badgesNoCentre") : t("badgesLoadFailed")}</p>
          {result.error === "load" ? (
            <button type="button" className="mt-3 min-h-11 font-semibold text-primary underline underline-offset-4" onClick={() => setAttempt((n) => n + 1)}>
              {t("tryAgain")}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          {!result.tableReady ? (
            <p className="mt-6 rounded-2xl bg-surface-2 p-4 text-sm ring-1 ring-border" data-ke="badges-not-live">
              {t("badgesNotLive")}
            </p>
          ) : null}
          {/* The centre picked in the header, when there is one. Otherwise every centre on the account. */}
          {(() => {
            const picked = centreId ? result.centres.filter((centre) => centre.id === centreId) : [];
            const shown = picked.length ? picked : result.centres;
            return shown.map((centre) => <CentreBadges key={centre.id} centre={centre} showName={shown.length > 1} />);
          })()}
          <Appeal />
        </>
      )}
    </section>
  );
}

function CentreBadges({ centre, showName }: { centre: BadgeCentreStatus; showName: boolean }) {
  const { t, locale } = useCopy();
  const held = centre.held;
  const next = nextBadgeTier(held);
  const [view, setView] = useState<BadgeTier>(centre.atRiskSince != null && held !== "none" ? held : (next ?? "elite"));
  const checks = centre.checks[view];
  const missing = checks.filter((check) => !check.pass);
  const anyUntracked = checks.some((check) => !check.tracked);
  const date = (at: number) => new Intl.DateTimeFormat(intlLocale(locale), { month: "long", day: "numeric", year: "numeric" }).format(new Date(at));
  const gatesFail = !centre.gates.licence || !centre.gates.safety;
  const movingUp = badgeTierRank(centre.qualified) > badgeTierRank(held);

  return (
    <article className="mt-6 space-y-4" data-ke="badges-centre">
      {showName ? <h2 className="text-lg font-semibold">{centre.name}</h2> : null}

      <div className="rounded-2xl bg-surface p-5 ring-1 ring-border" data-ke="badges-current">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("badgesYourTier")}</p>
        {held === "none" ? (
          <p className="mt-2 text-xl font-semibold">{t("badgesNoneYet")}</p>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <BadgeTierPill tier={held} />
            <span className="text-sm text-muted">{t(BADGE_TIER_TAG[held])}</span>
          </div>
        )}
        <p className="mt-3 text-sm">
          {next ? fill(t("badgesNextTier"), { tier: t(BADGE_TIER_LABEL[next]) }) : t("badgesTopTier")}
        </p>
        {movingUp && !gatesFail && centre.qualified !== "none" ? (
          <p className="mt-2 text-sm text-primary" data-ke="badges-moving-up">
            {fill(t("badgesQualifiesNow"), { tier: t(BADGE_TIER_LABEL[centre.qualified]) })}
          </p>
        ) : null}
      </div>

      {centre.atRiskSince != null && held !== "none" ? (
        <div className="flex gap-3 rounded-2xl bg-[#FFF4E5] p-4 text-sm text-[#5C3B00] ring-1 ring-[#F2C27B]" role="status" data-ke="badges-at-risk">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            {fill(t("badgesAtRisk"), {
              tier: t(BADGE_TIER_LABEL[held]),
              date: date(centre.atRiskSince + BADGE_AT_RISK_DAYS * DAY_MS),
            })}
          </p>
        </div>
      ) : null}

      {gatesFail ? (
        <div className="space-y-2 rounded-2xl bg-[#FDECEC] p-4 text-sm text-[#6B1414] ring-1 ring-[#F1B5B5]" role="status" data-ke="badges-gates">
          {!centre.gates.licence ? <p>{t("badgesGateLicenceFail")}</p> : null}
          {!centre.gates.safety ? <p>{t("badgesGateSafetyFail")}</p> : null}
        </div>
      ) : null}

      <div className="rounded-2xl bg-surface ring-1 ring-border">
        <div className="flex flex-wrap gap-2 border-b border-border p-3" role="tablist" aria-label={t("badgesTierPicker")}>
          {BADGE_TIERS.map((tier) => (
            <button
              key={tier}
              type="button"
              role="tab"
              aria-selected={view === tier}
              className={cn(
                "min-h-11 rounded-full px-4 text-sm font-semibold",
                view === tier ? "bg-fg text-surface" : "text-muted ring-1 ring-border",
              )}
              onClick={() => setView(tier)}
            >
              {t(BADGE_TIER_LABEL[tier])}
            </button>
          ))}
        </div>
        <p className="px-5 pt-4 text-sm font-semibold" data-ke="badges-summary">
          {missing.length === 0 && !gatesFail
            ? fill(t("badgesAllMet"), { tier: t(BADGE_TIER_LABEL[view]) })
            : fill(t("badgesMissingCount"), { n: missing.length + (gatesFail ? 1 : 0), tier: t(BADGE_TIER_LABEL[view]) })}
        </p>
        <ul className="divide-y divide-border px-5 pb-2" data-ke="badges-checks">
          {checks.map((check) => (
            <CheckRow key={check.id} check={check} centre={centre} />
          ))}
        </ul>
        {anyUntracked ? (
          <p className="border-t border-border px-5 py-3 text-xs text-muted" data-ke="badges-untracked-note">
            {t("badgesNotTrackedNote")}
          </p>
        ) : null}
      </div>
    </article>
  );
}

function CheckRow({ check, centre }: { check: BadgeCheck; centre: BadgeCentreStatus }) {
  const { t, locale } = useCopy();
  const fmt = (value: number, digits = 0) =>
    value.toLocaleString(intlLocale(locale), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  let detail: string;
  switch (check.id) {
    case "rating":
      detail = centre.empty.rating
        ? fill(t("badgesProgRatingNone"), { target: fmt(check.target, 1) })
        : fill(t("badgesProgRating"), { current: fmt(check.current, 2), target: fmt(check.target, 1) });
      break;
    case "reviews":
      detail = fill(t("badgesProgReviews"), { current: check.current, target: check.target });
      break;
    case "replies":
      detail = centre.empty.replies
        ? fill(t("badgesProgRepliesNone"), { target: check.target })
        : fill(t("badgesProgReplies"), { current: check.current, target: check.target });
      break;
    case "spots":
      detail = centre.empty.spots
        ? fill(t("badgesProgSpotsNone"), { target: check.target })
        : check.current === 0
          ? fill(t("badgesProgSpotsToday"), { target: check.target })
          : fill(t("badgesProgSpots"), { current: check.current, target: check.target });
      break;
    default:
      detail = check.tracked
        ? fill(t("badgesProgDocs"), { current: check.current, target: check.target })
        : fill(t("badgesProgCertsUntracked"), { current: check.current, target: check.target });
  }
  const state = !check.tracked ? "untracked" : check.pass ? "met" : "missing";
  const Icon = state === "met" ? Check : state === "missing" ? X : Minus;
  return (
    <li className="flex items-start gap-3 py-3" data-ke="badges-check" data-check={check.id} data-state={state}>
      <span
        className={cn(
          "mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full",
          state === "met" ? "bg-[#E6F4EA] text-[#1E6B34]" : state === "missing" ? "bg-[#FDECEC] text-[#9B1C1C]" : "bg-surface-2 text-muted",
        )}
        aria-hidden
      >
        <Icon className="size-3.5" strokeWidth={2.5} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{t(CHECK_LABEL[check.id])}</p>
        <p className="text-sm text-muted tabular-nums">{detail}</p>
      </div>
      <span
        className={cn(
          "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
          state === "met" ? "text-[#1E6B34]" : state === "missing" ? "text-[#9B1C1C]" : "text-muted",
        )}
      >
        {state === "met" ? t("badgesMet") : state === "missing" ? t("badgesMissing") : t("badgesNotTracked")}
      </span>
    </li>
  );
}

function Appeal() {
  const { t, locale } = useCopy();
  return (
    <div className="mt-6 rounded-2xl bg-surface p-5 ring-1 ring-border" data-ke="badges-appeal">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <MessageCircle className="size-4" aria-hidden />
        {t("badgesAppealTitle")}
      </h2>
      <p className="mt-2 text-sm text-muted">{t("badgesAppealBody")}</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
        <a href={localePath("/contact", locale)} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">
          {t("badgesAppealCta")}
        </a>
        <a href={localePath("/badges", locale)} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted underline underline-offset-4">
          <Clock className="size-3.5" aria-hidden />
          {t("badgesPublicLink")}
        </a>
      </div>
    </div>
  );
}
