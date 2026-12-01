import { useEffect, useId, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouteContext } from "@tanstack/react-router";
import { Check, X } from "lucide-react";
import { useChooseLocale } from "@/components/language-select";
import {
  detectedSheetLocale,
  LANG_SHEET_DISMISS_KEY,
  languageSheetOptions,
  shouldShowLanguageSheet,
  type SheetLanguage,
} from "@/lib/india-language-sheet";
import type { ShippedLocale } from "@/lib/languages";
import { readLocaleCookie, regionFromSearch, writeRegionHintCookie } from "@/lib/locale-geo";
import type { VisitorLocaleHint } from "@/lib/locale-choice";
import type { CopyKey } from "@/lib/copy-en";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(LANG_SHEET_DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberDismissed() {
  try {
    window.localStorage.setItem(LANG_SHEET_DISMISS_KEY, "1");
  } catch {
    /* private mode: it may show again next visit */
  }
}

function LanguageOption({
  lang,
  name,
  checked,
  suggested,
  suggestedLabel,
  onSelect,
}: {
  lang: SheetLanguage;
  name: string;
  checked: boolean;
  suggested: boolean;
  suggestedLabel: string;
  onSelect: (code: ShippedLocale) => void;
}) {
  return (
    <label
      data-ke="lang-sheet-option"
      data-code={lang.code}
      className={cn(
        "flex min-h-11 w-full cursor-pointer touch-manipulation items-center gap-3 rounded-xl px-3 py-2 text-start ring-1 ring-border",
        "has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
        checked ? "bg-surface-2 ring-2 ring-primary" : "bg-surface hover:bg-surface-2",
      )}
    >
      <input
        type="radio"
        name={name}
        value={lang.code}
        checked={checked}
        onChange={() => onSelect(lang.code)}
        className="sr-only"
      />
      <span lang={lang.bcp47} dir={lang.rtl ? "rtl" : "ltr"} className="min-w-0 flex-1 break-words text-base font-medium text-fg">
        {lang.native}
      </span>
      {suggested ? <span className="shrink-0 text-xs text-muted">{suggestedLabel}</span> : null}
      <Check className={cn("size-4 shrink-0 text-primary", checked ? "opacity-100" : "opacity-0")} aria-hidden="true" />
    </label>
  );
}

/**
 * The sheet's contents. Rendered inside Dialog.Content, which provides the
 * focus trap, Escape and the labelled modal role.
 */
export function LanguageSheetBody({
  t,
  primary,
  other,
  selected,
  detected,
  showOther,
  onSelect,
  onShowOther,
  onContinue,
}: {
  t: (key: CopyKey) => string;
  primary: SheetLanguage[];
  other: SheetLanguage[];
  selected: ShippedLocale;
  detected: ShippedLocale;
  showOther: boolean;
  onSelect: (code: ShippedLocale) => void;
  onShowOther: () => void;
  onContinue: () => void;
}) {
  const name = useId();
  const otherId = useId();
  // A pre-selected "other" language (never from detection) keeps its list open.
  const otherOpen = showOther || other.some((lang) => lang.code === selected);
  const option = (lang: SheetLanguage) => (
    <li key={lang.code}>
      <LanguageOption
        lang={lang}
        name={name}
        checked={lang.code === selected}
        suggested={lang.code === detected}
        suggestedLabel={t("langSheetSuggested")}
        onSelect={onSelect}
      />
    </li>
  );
  return (
    <>
      <div className="flex shrink-0 items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <Dialog.Title className="break-words font-display text-xl text-fg">{t("langSheetTitle")}</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm leading-6 text-muted">{t("langSheetLead")}</Dialog.Description>
        </div>
        <Dialog.Close asChild>
          <button
            type="button"
            data-ke="lang-sheet-close"
            className="grid size-11 shrink-0 touch-manipulation place-items-center rounded-full text-fg hover:bg-surface-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={t("langSheetClose")}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </Dialog.Close>
      </div>
      <fieldset className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
        <legend className="sr-only">{t("langSheetTitle")}</legend>
        <ul className="grid gap-2" data-ke="lang-sheet-primary">
          {primary.map(option)}
        </ul>
        {other.length ? (
          <div className="mt-3">
            <button
              type="button"
              data-ke="lang-sheet-other"
              aria-expanded={otherOpen}
              aria-controls={otherId}
              onClick={onShowOther}
              className="inline-flex min-h-11 touch-manipulation items-center rounded-full px-3 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {t("langSheetOther")}
            </button>
            {otherOpen ? (
              <ul id={otherId} className="mt-2 grid gap-2" data-ke="lang-sheet-others">
                {other.map(option)}
              </ul>
            ) : null}
          </div>
        ) : null}
      </fieldset>
      <div className="shrink-0 border-t border-border px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          data-ke="lang-sheet-continue"
          onClick={onContinue}
          className="ke-button inline-flex h-11 min-h-[44px] w-full touch-manipulation items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-fg shadow-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t("langSheetContinue")}
        </button>
      </div>
    </>
  );
}

/**
 * India first visit, no saved language: offer English and every shipped
 * Indian language once. Continue saves like the menu picker. Close, Escape
 * or a tap outside keeps the detected default and is remembered.
 */
export function IndiaLanguageSheet() {
  const { t } = useCopy();
  const hint = useRouteContext({ from: "__root__", select: (s) => s.visitorLocale }) as VisitorLocaleHint | undefined;
  const choose = useChooseLocale();
  const [open, setOpen] = useState(false);
  const [detected, setDetected] = useState<ShippedLocale>("en");
  const [selected, setSelected] = useState<ShippedLocale>("en");
  const [showOther, setShowOther] = useState(false);
  const [{ primary, other }] = useState(languageSheetOptions);

  useEffect(() => {
    // kidease.co.in forwards with ?region=in: keep it as a region hint only.
    if (regionFromSearch(window.location.search) === "in") writeRegionHintCookie("in");
    const show = shouldShowLanguageSheet({
      india: hint?.india === true,
      explicit: Boolean(hint?.explicit),
      savedLocale: readLocaleCookie(document.cookie),
      dismissed: readDismissed(),
    });
    if (!show) return;
    const pick = detectedSheetLocale({
      hintLocale: hint?.locale,
      hintSource: hint?.source,
      navigatorLanguages: typeof navigator !== "undefined" ? navigator.languages : [],
    });
    setDetected(pick);
    setSelected(pick);
    setOpen(true);
    // Once per page load; a later choice or dismissal closes it for good.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!open) return null;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) return;
        rememberDismissed();
        setOpen(false);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-fg/40" />
        <Dialog.Content
          aria-modal="true"
          data-ke="lang-sheet"
          style={{ zIndex: 110 }}
          className={cn(
            "ke-safe-x fixed inset-x-0 bottom-0 z-[110] flex max-h-[85dvh] w-full flex-col rounded-t-2xl bg-surface shadow-lift ring-1 ring-border outline-none",
            "sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-h-[calc(100dvh-2rem)] sm:w-[min(28rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl",
          )}
        >
          <LanguageSheetBody
            t={t}
            primary={primary}
            other={other}
            selected={selected}
            detected={detected}
            showOther={showOther}
            onSelect={setSelected}
            onShowOther={() => setShowOther((value) => !value)}
            onContinue={() => choose(selected, () => setOpen(false))}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
