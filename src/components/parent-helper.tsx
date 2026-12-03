import { useState } from "react";
import { TurnstileField, useTurnstileToken } from "@/components/turnstile-field";
import { Button } from "@/components/ui/button";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { AI_FLAGS } from "@/lib/ai/flags";
import { helpBubbleDistinctId } from "@/lib/ai/help-bubble";
import { parentHelperEventProps } from "@/lib/ai/event-props";
import { useAiFeatureFlag } from "@/lib/ai/use-ai-flag";
import { capturePostHogEvent } from "@/lib/posthog";
import { askParentHelper, estimateSubsidy } from "@/lib/server/parent-helper";
import { useCopy } from "@/lib/use-copy";

export function ParentHelperPanel({ collapsed = false }: { collapsed?: boolean } = {}) {
  const on = useAiFeatureFlag(AI_FLAGS.parentHelper);
  const { user } = useCurrentUserState();
  const { t, locale } = useCopy();
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [path, setPath] = useState<string | null>(null);
  const [subsidy, setSubsidy] = useState("");
  const [busy, setBusy] = useState(false);
  const [needChallenge, setNeedChallenge] = useState(false);
  const { onToken, takeChallenge, resetSignal, reset } = useTurnstileToken();
  if (!on) return null;

  function ask(next?: string) {
    const text = (typeof next === "string" ? next : question).trim();
    if (!text || busy) return;
    const token = takeChallenge();
    if (needChallenge && !token) {
      setAnswer(t("helpBotChallenge"));
      return;
    }
    setBusy(true);
    void askParentHelper({
      data: { question: text, distinctId: helpBubbleDistinctId(user?.id), turnstileToken: token, locale },
    })
      .then((res) => {
        if ("error" in res) {
          setNeedChallenge(res.error === "turnstile");
          setAnswer(
            res.error === "turnstile" ? t("helpBotChallenge") : res.error === "rate_limited" ? t("helpBotLimited") : t("parentHelperUnknown"),
          );
          setPath(null);
          capturePostHogEvent("parent_helper_unknown", {});
          return;
        }
        setNeedChallenge(false);
        reset();
        setAnswer(res.answer);
        setPath(res.path);
        capturePostHogEvent(res.known ? "parent_helper_asked" : "parent_helper_unknown", parentHelperEventProps({ path: res.path || "" }));
      })
      .catch(() => {
        setAnswer(t("parentHelperUnknown"));
        setPath(null);
        capturePostHogEvent("parent_helper_unknown", {});
      })
      .finally(() => setBusy(false));
  }

  function estimate(province: "AB" | "CA" | "MB") {
    setBusy(true);
    void estimateSubsidy({ data: { province } })
      .then((res) => {
        if ("error" in res || !res.known) {
          setSubsidy(t("parentHelperSubsidyUnknown"));
          return;
        }
        setSubsidy(`${res.label} ${res.amount}`);
        capturePostHogEvent("parent_helper_subsidy", parentHelperEventProps({ path: res.path }));
      })
      .catch(() => setSubsidy(t("parentHelperSubsidyUnknown")))
      .finally(() => setBusy(false));
  }

  const body = (
    <>
      <p className="mt-1 text-sm text-muted">{t("parentHelperLead")}</p>
      {!answer ? (
        <div className="mt-3 flex flex-col gap-2">
          {(["helpBotQ1", "helpBotQ2", "helpBotQ3", "helpBotQ4"] as const).map((key) => (
            <button
              key={key}
              type="button"
              disabled={busy}
              onClick={() => ask(t(key))}
              className="min-h-11 w-full rounded-2xl bg-bg px-3 py-2 text-start text-sm font-medium leading-5 text-primary ring-1 ring-border"
            >
              {t(key)}
            </button>
          ))}
        </div>
      ) : null}
      <label className="mt-3 block text-sm font-medium">
        {t("parentHelperAsk")}
        <textarea
          className="mt-1 min-h-24 w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
      </label>
      {needChallenge ? (
        <div className="mt-3">
          <TurnstileField onToken={onToken} resetSignal={resetSignal} />
        </div>
      ) : null}
      <Button type="button" className="mt-2 min-h-11" disabled={busy} onClick={() => ask()}>
        {busy ? t("parentHelperWorking") : t("parentHelperAsk")}
      </Button>
      {answer ? (
        <p className="mt-3 text-sm" role="status">
          {answer}
          {path ? (
            <>
              {" "}
              <a href={path} className="font-medium text-primary">
                {t("parentHelperCite").replace("{path}", path)}
              </a>
            </>
          ) : null}
        </p>
      ) : null}
      <h3 className="mt-4 text-sm font-semibold">{t("parentHelperTour")}</h3>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
        {(["parentHelperQ1", "parentHelperQ2", "parentHelperQ3", "parentHelperQ4"] as const).map((key) => (
          <li key={key}>{t(key)}</li>
        ))}
      </ul>
      <h3 className="mt-4 text-sm font-semibold">{t("parentHelperSubsidy")}</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" variant="secondary" className="min-h-11" disabled={busy} onClick={() => estimate("AB")}>
          Alberta
        </Button>
        <Button type="button" variant="secondary" className="min-h-11" disabled={busy} onClick={() => estimate("CA")}>
          Canada
        </Button>
        <Button type="button" variant="secondary" className="min-h-11" disabled={busy} onClick={() => estimate("MB")}>
          Manitoba
        </Button>
      </div>
      {subsidy ? <p className="mt-2 text-sm">{subsidy}</p> : null}
    </>
  );

  if (collapsed) {
    return (
      <details
        className="mt-6 min-h-11 rounded-xl bg-surface ring-1 ring-border"
        data-ke="parent-helper"
      >
        <summary className="flex min-h-11 cursor-pointer select-none items-center px-4 text-sm font-semibold touch-manipulation">
          {t("parentHelperTitle")}
        </summary>
        <div className="px-4 pb-4">{body}</div>
      </details>
    );
  }

  return (
    <section className="mt-8 rounded-xl bg-surface p-4 ring-1 ring-border" data-ke="parent-helper">
      <h2 className="font-display text-xl">{t("parentHelperTitle")}</h2>
      {body}
    </section>
  );
}
