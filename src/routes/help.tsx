import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Building2,
  CalendarDays,
  ChevronRight,
  CircleDollarSign,
  Mail,
  MessageCircle,
  PlayCircle,
  Search,
  ShieldCheck,
  TriangleAlert,
  User,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/lib/use-copy";
import { submitPublicMessage } from "@/lib/server/notify";
import { TurnstileField, useTurnstileToken } from "@/components/turnstile-field";
import { publicFormErrorMessage } from "@/lib/public-form-error";
import { SUPPORT_INBOX_EMAIL } from "@/lib/support";
import { companyAddress, PRIVACY_CONTACT_EMAIL } from "@/lib/company";
import { safetyText } from "@/lib/safety";
import { ParentHelperPanel } from "@/components/parent-helper";
import { AI_FLAGS } from "@/lib/ai/flags";
import { useAiFeatureFlag } from "@/lib/ai/use-ai-flag";
import { pickCopy, UI_COPY, WELCOME_PARENT, WELCOME_PROVIDER } from "@/lib/first-run";
import { loadFirstRunFlag, requestReplay, useFirstRunFlag } from "@/lib/first-run-client";
import {
  guideArticle,
  HELP_POPULAR,
  HELP_TOPICS,
  helpEntriesFor,
  helpEntry,
  searchHelpEntries,
  type HelpAudience,
  type HelpEntry,
  type HelpTopicId,
} from "@/lib/help-topics";
import { localePath } from "@/lib/locale-path";
import { MARKETING_PAGE_SEO, pageSeoHead } from "@/lib/page-seo";

const TOPIC_ICONS: Record<HelpTopicId, typeof Search> = {
  finding: Search,
  tours: CalendarDays,
  fees: CircleDollarSign,
  account: User,
  daycares: Building2,
  safety: ShieldCheck,
};

export const Route = createFileRoute("/help")({
  head: () => pageSeoHead(MARKETING_PAGE_SEO.help),
  component: Help,
});

export function Help() {
  const { t, locale } = useCopy();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");

  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { onToken, reset: resetTurnstile, takeChallenge, resetSignal, required: turnstileRequired, onRequired } =
    useTurnstileToken();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const challenge = takeChallenge();
    if (turnstileRequired && !challenge) {
      setFormError(t("turnstileRequired"));
      setSent(false);
      return;
    }
    setBusy(true);
    setFormError(null);
    setSent(false);
    try {
      await submitPublicMessage({
        data: { kind: "support", form: "help", name, email, body, turnstileToken: challenge, locale: locale === "fr" ? "fr" : "en" },
      });
      setSent(true);
      confirmAction(t, "contactSent");
      setBody("");
    } catch (err) {
      console.error("[kidease-contact]", err);
      const message = publicFormErrorMessage(
        err,
        t("contactSendFailed").replace("{email}", SUPPORT_INBOX_EMAIL),
        t("turnstileRequired"),
      );
      setFormError(message);
      toast.error(message);
      resetTurnstile();
    } finally {
      setBusy(false);
    }
  }

  // The questions come from answers the app already has: guide articles (English and French) and the FAQ.
  const guideLocale = locale === "fr" ? "fr" : "en";
  const firstRun = useFirstRunFlag();
  const helperOn = useAiFeatureFlag(AI_FLAGS.parentHelper);
  useEffect(() => {
    void loadFirstRunFlag();
  }, []);
  const [query, setQuery] = useState("");
  const [audience, setAudience] = useState<"all" | HelpAudience>("all");
  const [topic, setTopic] = useState<HelpTopicId | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [contactsOpen, setContactsOpen] = useState(false);
  const topicPanel = useRef<HTMLElement>(null);
  const contacts = useRef<HTMLElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#safety-contacts") return;
    setContactsOpen(true);
  }, []);

  function question(entry: HelpEntry): string {
    if (entry.kind === "guide") {
      const article = guideArticle(entry.guideId);
      return article ? pickCopy(guideLocale, article.title) : "";
    }
    return t(entry.q);
  }
  function answer(entry: HelpEntry): string {
    if (entry.kind === "guide") {
      const article = guideArticle(entry.guideId);
      return article ? pickCopy(guideLocale, article.body) : "";
    }
    return entry.kind === "faq" ? t(entry.a) : "";
  }
  const only = audience === "all" ? undefined : audience;
  const searching = query.trim().length > 1;
  const shown: HelpEntry[] = searching
    ? searchHelpEntries(query, only, (entry) => `${question(entry)} ${answer(entry)}`)
    : only
      ? helpEntriesFor({ audience: only })
      : HELP_POPULAR.map((id) => helpEntry(id)).filter((entry): entry is HelpEntry => Boolean(entry));
  const topicEntries = topic ? helpEntriesFor({ topic }) : [];
  const tourKey = audience === "provider" ? WELCOME_PROVIDER : WELCOME_PARENT;

  function row(entry: HelpEntry) {
    const article = entry.kind === "guide" ? guideArticle(entry.guideId) : undefined;
    return (
      <details key={entry.id} className="ke-nl-row" data-ke="help-article" data-entry={entry.id}>
        <summary>
          <span>{question(entry)}</span>
          <ChevronRight aria-hidden="true" />
        </summary>
        <div className="ke-nl-row-body">
          {entry.kind === "place" ? (
            <Link to={entry.to} search={{ tab: entry.tab }} className="ke-nl-link">
              {t(entry.label)}
            </Link>
          ) : (
            <p>{answer(entry)}</p>
          )}
          {article && firstRun === true ? (
            <button
              type="button"
              className="ke-nl-link"
              data-ke="replay-tour"
              data-tour-key={article.replay}
              onClick={() => requestReplay(article.replay)}
            >
              {pickCopy(guideLocale, UI_COPY.replay)}
            </button>
          ) : null}
        </div>
      </details>
    );
  }

  function pickTopic(next: HelpTopicId) {
    setTopic((current) => (current === next ? null : next));
    window.setTimeout(() => topicPanel.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
  }

  function showContacts() {
    setContactsOpen(true);
    window.setTimeout(() => contacts.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
  }

  return (
    <Shell>
      <main className="ke-gutter mx-auto w-full max-w-none" data-ke="help-page">
        <div className="ke-nl-wrap">
          <header className="ke-nl-hero ke-nl-center">
            <h1 className="ke-nl-h1">{t("helpHeadline")}</h1>
            <p className="ke-nl-sub">{t("helpSub")}</p>
            <label className="ke-nl-pill">
              <Search aria-hidden="true" />
              <input
                type="text"
                inputMode="search"
                data-ke="help-guide-search"
                aria-label={t("helpSearchPh")}
                placeholder={t("helpSearchPh")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                autoComplete="off"
                enterKeyHint="search"
              />
            </label>
            <div className="ke-nl-chips" role="group" aria-label={t("helpBrowse")}>
              {(
                [
                  ["all", "helpChipAll"],
                  ["parent", "helpChipParents"],
                  ["provider", "helpChipDaycares"],
                ] as const
              ).map(([id, key]) => (
                <button
                  key={id}
                  type="button"
                  className="ke-nl-chip"
                  aria-pressed={audience === id}
                  data-ke={`help-audience-${id}`}
                  onClick={() => setAudience(id)}
                >
                  {t(key)}
                </button>
              ))}
            </div>
          </header>

          <section data-ke="help-guide" aria-labelledby="help-questions-title">
            <h2 id="help-questions-title" className="ke-nl-h2">
              {searching ? t("helpResults") : t("helpPopular")}
            </h2>
            {shown.length === 0 ? (
              <p className="ke-nl-card ke-nl-empty" data-ke="help-guide-empty" role="status">
                {t("helpNoResults")}
              </p>
            ) : (
              <div className="ke-nl-card ke-nl-rows">{shown.map((entry) => row(entry))}</div>
            )}
          </section>

          <section aria-labelledby="help-topics-title">
            <h2 id="help-topics-title" className="ke-nl-h2">
              {t("helpBrowse")}
            </h2>
            <div className="ke-nl-grid">
              {HELP_TOPICS.map((item) => {
                const Icon = TOPIC_ICONS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="ke-nl-card ke-nl-topic"
                    data-ke="help-topic"
                    data-topic={item.id}
                    aria-expanded={topic === item.id}
                    aria-controls="help-topic-panel"
                    onClick={() => pickTopic(item.id)}
                  >
                    <span className="ke-nl-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <b>{t(item.title)}</b>
                    <span>{t(item.sub)}</span>
                  </button>
                );
              })}
            </div>
            {topic ? (
              <section
                ref={topicPanel}
                id="help-topic-panel"
                className="ke-nl-card ke-nl-rows ke-nl-topic-panel"
                data-ke="help-topic-panel"
                aria-label={t(HELP_TOPICS.find((item) => item.id === topic)?.title ?? "helpBrowse")}
              >
                <h3>{t(HELP_TOPICS.find((item) => item.id === topic)?.title ?? "helpBrowse")}</h3>
                {topicEntries.map((entry) => row(entry))}
                {topic === "safety" ? (
                  <>
                    <Link to={localePath("/report", locale)} className="ke-nl-row ke-nl-row-link">
                      <span>{t("reportSafetyConcern")}</span>
                      <ChevronRight aria-hidden="true" />
                    </Link>
                    <Link to={localePath("/privacy", locale)} className="ke-nl-row ke-nl-row-link">
                      <span>{t("privacy")}</span>
                      <ChevronRight aria-hidden="true" />
                    </Link>
                    <button type="button" className="ke-nl-row ke-nl-row-link" onClick={showContacts}>
                      <span>{t("helpContactsLink")}</span>
                      <ChevronRight aria-hidden="true" />
                    </button>
                  </>
                ) : null}
              </section>
            ) : null}
          </section>

          {firstRun === true || helperOn ? (
            <section aria-labelledby="help-more-title">
              <h2 id="help-more-title" className="ke-nl-h2">
                {t("helpMoreWays")}
              </h2>
              <div className="ke-nl-cols">
                {firstRun === true ? (
                  <button
                    type="button"
                    className="ke-nl-card ke-nl-wide"
                    data-ke="replay-welcome"
                    data-tour-key={tourKey}
                    onClick={() => requestReplay(tourKey)}
                  >
                    <span className="ke-nl-icon ke-nl-icon-lg" aria-hidden="true">
                      <PlayCircle />
                    </span>
                    <span className="ke-nl-wide-text">
                      <b>{t("helpTourTitle")}</b>
                      <span>{t("helpTourSub")}</span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                ) : null}
                {helperOn ? (
                  <button
                    type="button"
                    className="ke-nl-card ke-nl-wide"
                    data-ke="help-ask"
                    aria-expanded={askOpen}
                    onClick={() => setAskOpen((open) => !open)}
                  >
                    <span className="ke-nl-icon ke-nl-icon-lg" aria-hidden="true">
                      <MessageCircle />
                    </span>
                    <span className="ke-nl-wide-text">
                      <b>{t("helpAskTitle")}</b>
                      <span>{t("helpAskSub")}</span>
                    </span>
                    <ChevronRight aria-hidden="true" />
                  </button>
                ) : null}
              </div>
              {askOpen ? (
                <div className="ke-nl-helper">
                  <ParentHelperPanel />
                </div>
              ) : null}
            </section>
          ) : null}

          <section aria-labelledby="help-still-title">
            <h2 id="help-still-title" className="ke-nl-h2">
              {t("helpStillTitle")}
            </h2>
            <div className="ke-nl-card ke-nl-pad">
              <p>{t("helpStillBody")}</p>
              <div className="ke-nl-actions">
                <button
                  type="button"
                  className="ke-nl-btn"
                  data-ke="help-message-open"
                  aria-expanded={formOpen || sent}
                  onClick={() => setFormOpen((open) => !open)}
                >
                  <Mail aria-hidden="true" />
                  {t("helpSendMessage")}
                </button>
                <a href={`mailto:${SUPPORT_INBOX_EMAIL}`} className="ke-nl-btn ke-nl-btn-soft">
                  {SUPPORT_INBOX_EMAIL}
                </a>
              </div>
              {sent ? (
                <div className="ke-nl-thanks" data-ke="help-thanks" role="status">
                  <p>{t("supportSent")}</p>
                </div>
              ) : formOpen ? (
                <form className="ke-nl-form space-y-3" onSubmit={send}>
                  <label className="block text-sm font-medium">
                    {t("name")}
                    <input
                      required
                      className="ke-input mt-1"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      autoComplete="name"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    {t("email")}
                    <input
                      required
                      type="email"
                      className="ke-input mt-1"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    {t("writeMessage")}
                    <textarea
                      required
                      rows={5}
                      className="ke-textarea mt-1"
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                    />
                  </label>
                  <TurnstileField onToken={onToken} resetSignal={resetSignal} onRequired={onRequired} />
                  {formError ? (
                    <p className="text-sm text-danger" data-ke="help-error" role="alert">
                      {formError}
                    </p>
                  ) : null}
                  <Button type="submit" className="w-full" size="lg" disabled={busy}>
                    {t("send")}
                  </Button>
                </form>
              ) : null}
            </div>
          </section>

          <Link to={localePath("/report", locale)} className="ke-nl-safety" data-ke="help-report">
            <span>
              <TriangleAlert aria-hidden="true" />
              {t("reportSafetyConcern")}
            </span>
            <ChevronRight aria-hidden="true" />
          </Link>
          <p className="ke-nl-fine">
            {t("helpContactsLead")}{" "}
            <button type="button" className="ke-nl-link" aria-expanded={contactsOpen} aria-controls="safety-contacts" onClick={showContacts}>
              {t("helpContactsLink")}
            </button>
          </p>
          {contactsOpen ? <SafetyContact locale={locale} sectionRef={contacts} /> : null}
        </div>
      </main>
    </Shell>
  );
}

/** The safety and privacy contacts, word for word as before; now its own section opened from one link. */
function SafetyContact({ locale, sectionRef }: { locale: string; sectionRef: React.RefObject<HTMLElement | null> }) {
  const text = safetyText(locale);
  const address = companyAddress(locale === "fr" ? "fr" : "en");
  return (
    <section ref={sectionRef} id="safety-contacts" className="ke-nl-card ke-nl-pad ke-nl-contacts" data-ke="safety-contact">
      <h2 className="ke-nl-h3">{text.helpTitle}</h2>
      <p className="mt-2 text-sm text-muted">{text.helpLead}</p>
      <p className="mt-2 text-sm text-muted">{text.helpReview}</p>
      <ul className="mt-4 space-y-2 text-sm">
        <li>
          <span className="font-medium">{text.helpEmail}: </span>
          <a className="inline-flex min-h-11 items-center max-md:break-all text-primary underline-offset-4 hover:underline" href={`mailto:${SUPPORT_INBOX_EMAIL}`}>
            {SUPPORT_INBOX_EMAIL}
          </a>
        </li>
        <li>
          <span className="font-medium">{text.helpPrivacy}: </span>
          <a className="inline-flex min-h-11 items-center max-md:break-all text-primary underline-offset-4 hover:underline" href={`mailto:${PRIVACY_CONTACT_EMAIL}`}>
            {PRIVACY_CONTACT_EMAIL}
          </a>
        </li>
        {address ? (
          <li>
            <span className="font-medium">{text.helpMail}: </span>
            {address}
          </li>
        ) : null}
      </ul>
    </section>
  );
}
