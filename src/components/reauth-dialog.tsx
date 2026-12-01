import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/password-field";
import {
  confirmReauthOtp,
  confirmReauthPassword,
  startReauthOtp,
} from "@/lib/server/reauth";
import {
  ADMIN_REAUTH_GRACE_MINUTES,
  isReauthRequiredMessage,
  REAUTH_REQUIRED_MESSAGE,
  reauthMessageOf,
  REAUTH_WINDOW_MINUTES,
} from "@/lib/reauth";
import { presentAuthCopy } from "@/lib/auth/present-auth-copy";
import { hourlyOtpWaitCopy, twoFactorResendWaitCopy } from "@/lib/two-factor-start";
import { TurnstileField, useTurnstileToken } from "@/components/turnstile-field";
import { useCopy } from "@/lib/use-copy";

export function isReauthRequired(err: unknown): boolean {
  if (err instanceof Error && err.name === "ReauthRequiredError") return true;
  return isReauthRequiredMessage(reauthMessageOf(err));
}

export async function withReauth<T>(action: () => Promise<T>, prompt: () => Promise<boolean>): Promise<T> {
  try {
    return await action();
  } catch (err) {
    if (!isReauthRequired(err)) throw err;
    const ok = await prompt();
    if (!ok) throw new Error(REAUTH_REQUIRED_MESSAGE);
    return action();
  }
}

export function ReauthDialog({
  open,
  onClose,
  onVerified,
  showBiometric = false,
  onBiometric,
}: {
  open: boolean;
  onClose: () => void;
  onVerified: () => void;
  showBiometric?: boolean;
  onBiometric?: () => Promise<boolean>;
}) {
  const [mode, setMode] = useState<"password" | "otp">("password");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const { token, onToken, reset: resetTurnstile, takeChallenge, resetSignal, required: turnstileRequired, onRequired } =
    useTurnstileToken();
  const { t, locale } = useCopy();

  if (!open) return null;

  async function onBiometricClick() {
    if (!onBiometric) return;
    setBusy(true);
    setError(null);
    try {
      const ok = await onBiometric();
      if (!ok) throw new Error("Use your password instead.");
      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm.");
    } finally {
      setBusy(false);
    }
  }

  async function onPassword(e: React.FormEvent) {
    e.preventDefault();
    // The dialog often sits inside the form it protects (child profile, B-org #37).
    // Do not let this submit reach that form.
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      const challenge = takeChallenge();
      if (turnstileRequired && !challenge) {
        throw new Error("Please complete the security check, then try again.");
      }
      await confirmReauthPassword({ data: { password, turnstileToken: challenge } });
      setPassword("");
      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm.");
      resetTurnstile();
    } finally {
      setBusy(false);
    }
  }

  async function onSendCode() {
    if (wait > 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await startReauthOtp();
      const seconds = "waitSeconds" in res && typeof res.waitSeconds === "number" ? res.waitSeconds : 0;
      if (!res.sent && seconds > 0) {
        setWait(seconds);
        setNotice("hourly" in res && res.hourly ? hourlyOtpWaitCopy(seconds) : twoFactorResendWaitCopy(seconds));
      } else if (res.sent) {
        setNotice("A code is on its way. Use the latest email.");
        setMode("otp");
      } else {
        setError("Please wait a moment, then try again.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send a code.");
    } finally {
      setBusy(false);
    }
  }

  async function onOtp(e: React.FormEvent) {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      const challenge = takeChallenge();
      if (turnstileRequired && !challenge) {
        throw new Error("Please complete the security check, then try again.");
      }
      await confirmReauthOtp({ data: { code, turnstileToken: challenge } });
      setCode("");
      onVerified();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm.");
      resetTurnstile();
    } finally {
      setBusy(false);
    }
  }

  // Portal to <body> so the dialog's own <form> is never nested in the page form.
  // Nested, a password submit fell through to a native POST /login (?error=script) and lost the edit.
  const body = (
    <div className="ke-safe-x fixed inset-0 z-50 grid items-end justify-items-center bg-fg/40 py-4 sm:items-center [--ke-pad-x:1rem]" role="dialog" aria-modal="true" data-ke="reauth-dialog">
      <div className="w-full max-w-md rounded-xl bg-surface p-5 shadow-card ring-1 ring-border">
        <h2 className="font-display text-xl tracking-[-0.02em]">{t("reauthTitle")}</h2>
        <p className="mt-2 text-sm text-muted">
          {t("reauthLead")
            .replace("{grace}", String(ADMIN_REAUTH_GRACE_MINUTES))
            .replace("{window}", String(REAUTH_WINDOW_MINUTES))}
        </p>
        {mode === "password" ? (
          <form method="post" action="/login" onSubmit={onPassword} className="mt-4 space-y-3 ph-no-capture">
            <PasswordField
              label={t("resetPasswordCurrent")}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            <TurnstileField onToken={onToken} resetSignal={resetSignal} onRequired={onRequired} />
            {error ? <p className="text-sm text-danger">{presentAuthCopy(locale, error)}</p> : null}
            {notice ? <p className="text-sm text-muted">{presentAuthCopy(locale, notice)}</p> : null}
            <Button type="submit" className="w-full" disabled={busy || !password || (turnstileRequired && !token.trim())}>
              {busy ? t("reauthChecking") : t("reauthConfirmPassword")}
            </Button>
            {showBiometric ? (
              <Button type="button" variant="secondary" className="w-full min-h-11" disabled={busy} onClick={() => void onBiometricClick()}>
                {t("reauthPhoneLock")}
              </Button>
            ) : null}
          </form>
        ) : (
          <form onSubmit={onOtp} className="mt-4 space-y-3 ph-no-capture">
            <label className="block text-sm">
              {t("reauthEmailCode")}
              <input
                className="ke-input mt-1 tracking-[0.3em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                maxLength={6}
              />
            </label>
            <TurnstileField onToken={onToken} resetSignal={resetSignal} onRequired={onRequired} />
            {error ? <p className="text-sm text-danger">{presentAuthCopy(locale, error)}</p> : null}
            {notice ? <p className="text-sm text-muted">{presentAuthCopy(locale, notice)}</p> : null}
            <Button type="submit" className="w-full" disabled={busy || code.length !== 6 || (turnstileRequired && !token.trim())}>
              {busy ? t("reauthChecking") : t("reauthConfirmCode")}
            </Button>
          </form>
        )}
        <div className="mt-3 flex flex-wrap gap-3 text-sm">
          <button
            type="button"
            className="min-h-11 font-medium text-primary underline-offset-4 hover:underline"
            disabled={busy}
            onClick={() => {
              if (mode === "otp") void onSendCode();
              else {
                setMode("otp");
                void onSendCode();
              }
            }}
          >
            {wait > 0 ? presentAuthCopy(locale, twoFactorResendWaitCopy(wait)) : mode === "otp" ? t("reauthSendCode") : t("reauthUseEmailCode")}
          </button>
          {mode === "otp" ? (
            <button
              type="button"
              className="min-h-11 font-medium text-muted underline-offset-4 hover:underline"
              onClick={() => setMode("password")}
            >
              {t("reauthUsePassword")}
            </button>
          ) : null}
          <button type="button" className="min-h-11 text-muted underline-offset-4 hover:underline" onClick={onClose}>
            {t("cancel")}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document === "undefined" ? body : createPortal(body, document.body);
}

export function useReauthPrompt() {
  const [open, setOpen] = useState(false);
  const [showBiometric, setShowBiometric] = useState(false);
  const [waiter, setWaiter] = useState<{ resolve: (ok: boolean) => void } | null>(null);

  useEffect(() => {
    let cancel = false;
    void import("@/lib/persistent-session-client")
      .then((mod) => mod.biometricStepUpAvailable())
      .then((ok) => {
        if (!cancel) setShowBiometric(ok);
      })
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, []);

  function prompt(): Promise<boolean> {
    return new Promise((resolve) => {
      setWaiter({ resolve });
      setOpen(true);
    });
  }

  const dialog: ReactNode = (
    <ReauthDialog
      open={open}
      showBiometric={showBiometric}
      onBiometric={async () => {
        const { confirmBiometricStepUp } = await import("@/lib/persistent-session-client");
        return confirmBiometricStepUp();
      }}
      onClose={() => {
        setOpen(false);
        waiter?.resolve(false);
        setWaiter(null);
      }}
      onVerified={() => {
        setOpen(false);
        waiter?.resolve(true);
        setWaiter(null);
      }}
    />
  );

  return { prompt, dialog };
}
