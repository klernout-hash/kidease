import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { NoticeCard, PillButton } from "@/components/desk-kit";
import { Button } from "@/components/ui/button";
import { getEmailCodePreference, setParentEmailCode } from "@/lib/server/second-factor";
import { useCopy } from "@/lib/use-copy";
import {
  formatDeadlineDay,
  HEALTH_BANNER_HIDDEN_COOKIE,
  HEALTH_BANNER_HIDDEN_KEY,
  healthBannerCanHide,
  healthBannerMode,
} from "@/lib/second-factor-policy";

function readBannerHidden(): string | null {
  try {
    return window.localStorage.getItem(HEALTH_BANNER_HIDDEN_KEY);
  } catch {
    return null;
  }
}

function writeBannerCookie(day: string | null): void {
  try {
    document.cookie = day
      ? `${HEALTH_BANNER_HIDDEN_COOKIE}=${encodeURIComponent(day)}; Path=/; Max-Age=31536000; SameSite=Lax`
      : `${HEALTH_BANNER_HIDDEN_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
  } catch {
    /* cookies off: the server paints the full banner, the browser folds it */
  }
}

function writeBannerHidden(day: string | null): void {
  writeBannerCookie(day);
  try {
    if (day) window.localStorage.setItem(HEALTH_BANNER_HIDDEN_KEY, day);
    else window.localStorage.removeItem(HEALTH_BANNER_HIDDEN_KEY);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

export function EmailCodeSetting() {
  const { t } = useCopy();
  const [optedIn, setOptedIn] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getEmailCodePreference()
      .then((row) => {
        if (!cancelled) setOptedIn(row.optedIn);
      })
      .catch(() => {
        if (!cancelled) setNote(t("accountPasswordFailed"));
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function toggle() {
    setBusy(true);
    setNote(null);
    try {
      const next = !optedIn;
      const saved = await setParentEmailCode({ data: { enabled: next } });
      setOptedIn(saved.optedIn);
      setNote(saved.optedIn ? t("emailCodeSavedOn") : t("emailCodeSavedOff"));
    } catch {
      setNote(t("accountPasswordFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 space-y-3 rounded-xl bg-surface p-5 shadow-card ring-1 ring-border" data-ke="email-code-setting">
      <h2 className="font-display text-lg tracking-[-0.02em]">{t("emailCodeTitle")}</h2>
      <p className="text-[13px] text-muted">{t("emailCodeLead")}</p>
      <Button type="button" variant={optedIn ? "outline" : "primary"} className="min-h-11 w-full" disabled={!ready || busy} onClick={() => void toggle()}>
        {optedIn ? t("emailCodeOff") : t("emailCodeOn")}
      </Button>
      {optedIn ? (
        <Button type="button" variant="outline" className="min-h-11 w-full" asChild>
          <Link to="/verify-2fa" search={{ next: "/account" }}>
            {t("healthCodeAction")}
          </Link>
        </Button>
      ) : null}
      {note ? <p className="text-sm">{note}</p> : null}
    </section>
  );
}

export type HealthBannerSeed = { providerPrompt: boolean; providerLocked: boolean; graceEndsDay: string | null; hiddenFor?: string | null };

const HealthBannerSeedContext = createContext<HealthBannerSeed | null>(null);

/** Server render: this account's banner state, so the banner is in the first paint (no late shift). */
export function HealthBannerSeedProvider({ seed, children }: { seed: HealthBannerSeed | null; children?: ReactNode }) {
  return <HealthBannerSeedContext.Provider value={seed}>{children}</HealthBannerSeedContext.Provider>;
}

export function HealthSecondFactorBanner({
  initial: given,
}: {
  initial?: HealthBannerSeed | null;
} = {}) {
  const seeded = useContext(HealthBannerSeedContext);
  const initial = given ?? seeded;
  const { t, locale } = useCopy();
  const [state, setState] = useState<{
    prompt: boolean;
    locked: boolean;
    deadlineDay: string | null;
    hiddenFor: string | null;
  } | null>(() =>
    initial
      ? { prompt: initial.providerPrompt, locked: initial.providerLocked, deadlineDay: initial.graceEndsDay, hiddenFor: initial.hiddenFor ?? null }
      : null,
  );

  useEffect(() => {
    let cancelled = false;
    void getEmailCodePreference()
      .then((row) => {
        if (!cancelled) {
          const hiddenFor = readBannerHidden();
          // A choice made before the cookie existed: copy it so the next server render folds too.
          if (hiddenFor) writeBannerCookie(hiddenFor);
          setState({
            prompt: row.providerPrompt,
            locked: row.providerLocked,
            deadlineDay: row.graceEndsDay ?? null,
            hiddenFor,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setState(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!state) return null;
  const mode = healthBannerMode(state);
  if (mode === "none") return null;
  // N-25: the server picks the day; every device shows that same day.
  const date = formatDeadlineDay(state.deadlineDay, locale);
  const setHidden = (day: string | null) => {
    writeBannerHidden(day);
    setState((prev) => (prev ? { ...prev, hiddenFor: day } : prev));
  };

  if (mode === "folded") {
    return (
      <section className="ke-desk-notice" data-ke="health-second-factor-folded">
        <p className="ke-desk-body min-w-0">{t("healthCodeFolded").replace("{date}", date)}</p>
        <div className="ke-desk-notice-actions">
          <Link
            to="/verify-2fa"
            search={{ next: "/provider" }}
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
          >
            {t("healthCodeAction")}
          </Link>
          <button
            type="button"
            className="inline-flex min-h-11 touch-manipulation items-center text-muted underline underline-offset-4"
            data-ke="health-second-factor-show"
            onClick={() => setHidden(null)}
          >
            {t("healthCodeShow")}
          </button>
        </div>
      </section>
    );
  }

  const canHide = healthBannerCanHide(state);
  const message = state.locked || !date ? t("healthCodeLocked") : t("healthCodePrompt").replace("{date}", date);
  return (
    <NoticeCard
      marker="health-second-factor"
      title={locale === "fr" ? "À traiter." : "Needs your attention."}
      action={
        <>
          <PillButton type="button" asChild>
            <Link to="/verify-2fa" search={{ next: "/provider" }}>
              {t("healthCodeAction")}
            </Link>
          </PillButton>
          {canHide ? (
            <PillButton
              type="button"
              tone="soft"
              data-ke="health-second-factor-hide"
              onClick={() => setHidden(state.deadlineDay)}
            >
              {t("healthCodeHide")}
            </PillButton>
          ) : null}
        </>
      }
    >
      {message}
    </NoticeCard>
  );
}
