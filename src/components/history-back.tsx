import { useEffect, useState, type AnchorHTMLAttributes } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { ChevronLeft } from "lucide-react";
import {
  hrefFor,
  labelKeyForLocation,
  readHistoryIndex,
  recordScreen,
  resolveHistoryBack,
  type HistoryBackDecision,
} from "@/lib/screen-history";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

/** Records each screen under the router history index. Mount once at the root. */
export function ScreenHistoryRecorder() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search });
  const searchKey = hrefFor(pathname, search);
  useEffect(() => {
    const index = readHistoryIndex(window.history.state);
    recordScreen(index, { href: searchKey, labelKey: labelKeyForLocation(pathname, search) });
  }, [pathname, search, searchKey]);
  return null;
}

/**
 * Chevron plus the previous screen's name.
 * History wins. A cold open replaces to the parent route so a section
 * link cannot push a second Profile on top of Wallet.
 */
export function HistoryBack({
  fallbackHref,
  fallbackLabel,
  fallbackAria,
  marker = "history-back",
  className,
  onFallback,
  canUsePrevious,
  onLocalBack,
  ...rest
}: {
  fallbackHref: string;
  fallbackLabel: string;
  fallbackAria?: string;
  marker?: string;
  className?: string;
  onFallback?: () => void;
  canUsePrevious?: (href: string) => boolean;
  onLocalBack?: () => void;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "onClick" | "className">) {
  const { t } = useCopy();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useRouterState({ select: (s) => s.location.search });
  const currentHref = hrefFor(pathname, search);
  const [resolved, setResolved] = useState<{ currentHref: string; fallbackHref: string; decision: HistoryBackDecision }>();
  const decision = resolved?.currentHref === currentHref && resolved.fallbackHref === fallbackHref ? resolved.decision : undefined;

  useEffect(() => {
    const index = readHistoryIndex(window.history.state);
    setResolved({
      currentHref,
      fallbackHref,
      decision: resolveHistoryBack({
        index,
        currentHref,
        fallbackHref,
        fallbackLabelKey: "back",
        browserPrevious: previousDocumentEntry(),
        canUsePrevious,
      }),
    });
  }, [currentHref, fallbackHref, canUsePrevious]);

  const useHistory = !onLocalBack && decision?.via === "history";
  const historyLabel = t(decision?.labelKey ?? "back");
  const label = useHistory ? historyLabel : fallbackLabel;
  const aria = useHistory
    ? (decision.labelKey === "back" ? t("backPreviousPage") : t("backToPrevious").replace("{name}", historyLabel))
    : (fallbackAria ?? fallbackLabel);

  return (
    <a
      {...rest}
      href={useHistory ? decision.href : fallbackHref}
      data-ke={marker}
      data-back-via={useHistory ? "history" : "fallback"}
      data-back-ready={decision ? "" : undefined}
      data-back-label={label}
      aria-label={aria}
      title={aria}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (onLocalBack) {
          onLocalBack();
          return;
        }
        const index = readHistoryIndex(window.history.state);
        const next = resolveHistoryBack({
          index,
          currentHref: hrefFor(pathname, search),
          fallbackHref,
          fallbackLabelKey: "back",
        });
        if (next.via === "history") {
          window.history.back();
          return;
        }
        if (onFallback) {
          onFallback();
          return;
        }
        router.history.replace(fallbackHref);
      }}
      className={cn(
        "inline-flex min-h-11 min-w-11 max-w-[12rem] items-center gap-0.5 rounded-full pr-2 text-sm font-semibold text-primary touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        className,
      )}
    >
      <ChevronLeft className="size-6 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{label}</span>
    </a>
  );
}

/** Chromium can also attest the preceding same-origin entry across document loads. */
function previousDocumentEntry() {
  type Entry = { index: number; url: string | null };
  const navigation = (window as Window & {
    navigation?: { currentEntry: Entry | null; entries(): Entry[] };
  }).navigation;
  const index = navigation?.currentEntry?.index ?? 0;
  const previous = navigation?.entries()[index - 1];
  if (!previous?.url) return undefined;
  const url = new URL(previous.url);
  if (url.origin !== window.location.origin) return undefined;
  const search = Object.fromEntries(url.searchParams);
  return { href: hrefFor(url.pathname, search), labelKey: labelKeyForLocation(url.pathname, search) };
}
