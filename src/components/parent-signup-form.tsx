import { Link, useRouter } from "@tanstack/react-router";
import { authBackFallback, currentAuthBackFallback } from "@/lib/auth/auth-back";
import { useEffect, useState, type FormEvent } from "react";
import { authClient, signIn, turnstileFetchOptions } from "@/lib/auth/client";
import { authClientErrorMessage, friendlyAuthError } from "@/lib/auth/login-errors";
import { presentAuthCopy } from "@/lib/auth/present-auth-copy";
import { continueAfterSignIn } from "@/lib/auth/login-funnel";
import { parentMobileIssue, smsOptInWasBlocked } from "@/lib/parent-sms-consent";
import { toast } from "sonner";
import { stashParentSmsOptIn } from "@/lib/parent-sms-consent";
import { saveParentSmsOptIn } from "@/lib/server/parent-sms-consent";
import { setRole } from "@/lib/server/family";
import { confirmAdultAge } from "@/lib/server/adult-confirm";
import { localPasswordIssue } from "@/lib/password-hygiene";
import { LOGIN_CONTINUE_MS, LOGIN_POST_MS } from "@/lib/auth/login-stall";
import { withTimeout, withTimeoutFallback } from "@/lib/timeout";
import { confirmAction } from "@/lib/success-confirm";
import { useCopy } from "@/lib/use-copy";
import { rememberRole } from "@/components/role-boot";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/password-field";
import { PasswordRules } from "@/components/password-rules";
import { TurnstileField, useTurnstileToken } from "@/components/turnstile-field";
import { ParentSmsFields } from "@/components/parent-sms-fields";
import { SocialSignInButtons } from "@/components/social-sign-in-buttons";
import { ContinueAgeNotice } from "@/components/continue-age-notice";
import { markAdultConfirmedForSession } from "@/lib/adult-confirm";
import { nativeSocialPlatform, providersForNativeShell } from "@/lib/auth/native-oauth";
import { type GrokProvider } from "@/lib/auth/providers";
import { facebookNewUserCallbackPath, socialSignupCallbackPath } from "@/lib/auth/social-callback";
import { getSignInProviders } from "@/lib/server/sign-in-providers";
import { isNative } from "@/lib/native";
import { useNativeHidesAdmin, useStoreChannel } from "@/lib/use-native-shell";

function rememberToken(data: { token?: string | null } | null | undefined) {
  const token = data?.token;
  if (!token || typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem("grok-auth.bearer-token", token);
  } catch {
    /* ignore */
  }
}

export function ParentSignupForm({ providers: initialProviders = [] }: { providers?: GrokProvider[] }) {
  const { t, locale } = useCopy();
  const router = useRouter();
  const storeChannel = useStoreChannel();
  const hideAdmin = useNativeHidesAdmin();
  const [providers, setProviders] = useState<GrokProvider[]>(initialProviders);
  const shownProviders = providersForNativeShell(providers, {
    native: hideAdmin,
    platform: nativeSocialPlatform({ native: hideAdmin, channel: storeChannel }),
  });

  useEffect(() => {
    let cancelled = false;
    void getSignInProviders()
      .then((rows) => {
        if (!cancelled) setProviders(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const {
    token,
    onToken,
    reset: resetTurnstile,
    takeChallenge,
    resetSignal,
    required: turnstileRequired,
    onRequired,
  } = useTurnstileToken();

  const loginPath = locale === "fr" ? "/fr/login" : "/login";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const phoneIssue = parentMobileIssue(phone);
      if (phoneIssue) throw new Error(phoneIssue);
      const hygiene = localPasswordIssue(password, email);
      if (hygiene) throw new Error(hygiene);
      const challenge = takeChallenge();
      if (turnstileRequired && !challenge) {
        throw new Error("Please complete the security check, then try again.");
      }
      const res = await withTimeout(
        authClient.signUp.email({
          email,
          password,
          name: name || email.split("@")[0],
          fetchOptions: turnstileFetchOptions(challenge),
        }),
        LOGIN_POST_MS,
        "sign-in-timeout",
      );
      if (res.error) throw new Error(friendlyAuthError(authClientErrorMessage(res.error)));
      rememberToken(res.data);
      rememberRole("parent");
      await withTimeoutFallback(confirmAdultAge(), LOGIN_CONTINUE_MS, undefined);
      await withTimeoutFallback(setRole({ data: "parent" }), LOGIN_CONTINUE_MS, undefined);
      const savedSms = await withTimeoutFallback(
        saveParentSmsOptIn({ data: { phone, smsConsent, locale } }),
        LOGIN_CONTINUE_MS,
        undefined,
      );
      if (smsOptInWasBlocked(savedSms)) toast.message(t("smsUnreachable"));
      confirmAction(t, "accountCreated");
      await continueAfterSignIn({
        next: "/parent",
        desk: "parent",
        role: "parent",
        locale: locale === "fr" ? "fr" : "en",
        method: "email",
      });
    } catch (err) {
      setError(friendlyAuthError(authClientErrorMessage(err)) || "Sign-in failed");
      resetTurnstile();
      setBusy(false);
    }
  }

  return (
    <main className="ke-auth-viewport mx-auto grid w-full min-w-0 place-items-center overflow-x-hidden px-[clamp(0.75rem,3vw,2rem)] py-8 sm:py-10">
      <div className="w-full min-w-0 max-w-md rounded-xl bg-surface p-4 shadow-card ring-1 ring-border sm:p-8">
        <form method="post" action="/signup" onSubmit={onSubmit} className="space-y-3 ph-no-capture" data-ke="parent-signup">
          <div className="flex justify-center pb-2">
            <BrandMark size="md" />
          </div>
          <h1 className="font-display text-2xl sm:text-3xl">{t("createParentAccount")}</h1>
          <p className="text-sm text-muted">{t("loginLeadParent")}</p>
          {shownProviders.length ? (
            <div data-ke="social-sign-in">
              <SocialSignInButtons
                providers={shownProviders}
                disabled={busy}
                onSocial={(providerId) => {
                  setBusy(true);
                  setError(null);
                  markAdultConfirmedForSession();
                  rememberRole("parent");
                  stashParentSmsOptIn(phone, smsConsent);
                  const staged = socialSignupCallbackPath({
                    intent: "up",
                    role: "parent",
                    desk: "parent",
                    next: "/parent",
                    loginPath,
                  });
                  void signIn(providerId, {
                    callbackURL: staged ?? "/parent",
                    errorCallbackURL: loginPath,
                    ...(providerId === "facebook"
                      ? {
                          newUserCallbackURL: facebookNewUserCallbackPath({
                            role: "parent",
                            desk: "parent",
                            next: "/parent",
                            locale,
                          }),
                        }
                      : {}),
                  })
                    .then(() => {
                      if (isNative()) setBusy(false);
                    })
                    .catch((err) => {
                      setError(friendlyAuthError(authClientErrorMessage(err)) || "Sign-in failed");
                      setBusy(false);
                    });
                }}
              />
              <div className="mt-3">
                <ContinueAgeNotice />
              </div>
              <div className="mt-4 flex items-center gap-3 text-xs uppercase tracking-wider text-subtle">
                <span className="h-px flex-1 bg-border" />
                {t("orEmail")}
                <span className="h-px flex-1 bg-border" />
              </div>
            </div>
          ) : (
            <ContinueAgeNotice />
          )}
          <label className="block text-sm" htmlFor="parent-signup-name">
            {t("name")}
            <input
              id="parent-signup-name"
              className="ke-input mt-1"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
              autoComplete="name"
            />
          </label>
          <label className="block text-sm" htmlFor="parent-signup-email">
            {t("email")}
            <input
              id="parent-signup-email"
              type="email"
              required
              className="ke-input mt-1"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })}
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect="off"
              inputMode="email"
              enterKeyHint="next"
            />
          </label>
          <PasswordField
            label={t("password")}
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
          />
          <PasswordRules password={password} />
          <ParentSmsFields
            phone={phone}
            onPhone={setPhone}
            consent={smsConsent}
            onConsent={setSmsConsent}
          />
          <TurnstileField onToken={onToken} resetSignal={resetSignal} onRequired={onRequired} />
          {error ? (
            <p className="text-sm text-danger" role="alert" data-ke="auth-error">
              {presentAuthCopy(locale, error)}
            </p>
          ) : null}
          <Button
            type="submit"
            size="lg"
            className="w-full min-h-12"
            data-ke="parent-signup-submit"
            disabled={busy || (turnstileRequired && !token.trim())}
          >
            {busy ? t("openingDesk") : t("createAccount")}
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-subtle">
          <a
            href={authBackFallback({ locale: locale === "fr" ? "fr" : "en" })}
            data-ke-auth-back=""
            onClick={(e) => {
              e.preventDefault();
              if (router.history.canGoBack()) {
                router.history.back();
                return;
              }
              window.location.replace(currentAuthBackFallback(null, locale === "fr" ? "fr" : "en"));
            }}
            className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            {t("back")}
          </a>
        </p>
        <p className="mt-4 text-sm text-muted">
          <Link
            to="/login"
            search={{ intent: "in", role: "parent", desk: "parent" }}
            className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
          >
            {t("haveAccount")}
          </Link>
        </p>
      </div>
    </main>
  );
}
