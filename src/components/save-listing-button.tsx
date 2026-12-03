import { markMeaningfulAction } from "@/lib/prompt-manager";
import { Heart } from "lucide-react";
import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { parentSignupSearch } from "@/lib/auth/parent-login";
import { guestSaveHref, saveLoginTo, saveReturnPath } from "@/lib/qa-fixes";
import { addGuestShortlist } from "@/lib/guest-shortlist";
import { capturePostHogEvent } from "@/lib/posthog";
import { SIGNUP_FUNNEL_EVENT, signupFunnelPayload, signupPromptStep } from "@/lib/signup-funnel";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { listSavedIds, saveDaycare, unsaveDaycare } from "@/lib/server/family";
import {
  loadShortlistIds,
  markShortlistCache,
  readShortlistCache,
  SHORTLIST_EVENT,
  stashPendingSave,
} from "@/lib/shortlist";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { captureRankingEvent } from "@/lib/ranking/events";
import { rankingContextFor } from "@/lib/ranking/context";

const HEART_SAVED = "#FF385C";

export type SaveListingAppearance = "photo" | "ghost" | "bar";

async function hydrateShortlistCache(userId: string) {
  const ids = await loadShortlistIds(userId, listSavedIds);
  return new Set(ids);
}

export function SaveListingButton({
  daycareId,
  nextPath,
  appearance = "photo",
  framed = true,
  showLabel = false,
  className,
}: {
  daycareId: string;
  nextPath?: string;
  appearance?: SaveListingAppearance;
  /** White chip on listing photos. Listing hero keeps the plain overlay heart. */
  framed?: boolean;
  /** Ghost only: write the word beside the heart (the listing title row on the website). */
  showLabel?: boolean;
  className?: string;
}) {
  const { t, locale } = useCopy();
  const navigate = useNavigate();
  const { user, isPending } = useCurrentUserState();
  const fallbackPath = useRouterState({ select: (s) => s.location.pathname });
  const fallbackSearch = useRouterState({ select: (s) => s.location.searchStr });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    function sync() {
      const cache = readShortlistCache(user?.id);
      if (cache) setSaved(cache.has(daycareId));
    }
    sync();
    window.addEventListener(SHORTLIST_EVENT, sync);
    return () => window.removeEventListener(SHORTLIST_EVENT, sync);
  }, [daycareId, user?.id]);

  useEffect(() => {
    if (isPending) return;
    if (!user) {
      setSaved(false);
      return;
    }
    let live = true;
    void hydrateShortlistCache(user.id)
      .then((ids) => {
        if (live) setSaved(ids.has(daycareId));
      })
      .catch(() => {
        if (!live) return;
        const cache = readShortlistCache(user.id);
        if (cache) setSaved(cache.has(daycareId));
      });
    return () => {
      live = false;
    };
  }, [user, isPending, daycareId]);

  function goLogin() {
    stashPendingSave(daycareId);
    addGuestShortlist({ id: daycareId });
    capturePostHogEvent(SIGNUP_FUNNEL_EVENT, signupFunnelPayload(signupPromptStep("save"), { source: "listing" }));
    setSheet(false);
    void navigate({
      to: saveLoginTo(locale === "fr" ? "fr" : "en"),
      search: parentSignupSearch(saveReturnPath(fallbackPath, fallbackSearch, nextPath), "save"),
    });
  }

  async function onSave(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (!user) {
      goLogin();
      return;
    }
    setBusy(true);
    const next = !saved;
    setSaved(next);
    markShortlistCache(daycareId, next, user.id);
    try {
      const res = next ? await saveDaycare({ data: daycareId }) : await unsaveDaycare({ data: daycareId });
      const nowSaved = res.saved;
      setSaved(nowSaved);
      markShortlistCache(daycareId, nowSaved, user.id);
      if (nowSaved) {
        markMeaningfulAction("save");
        const ctx = rankingContextFor(daycareId);
        captureRankingEvent("listing_saved", {
          listing_id: daycareId,
          position: ctx.position,
          sort: ctx.sort,
          variant: ctx.variant,
        });
      }
      confirmAction(t, nowSaved ? "listingSaved" : "listingRemoved");
    } catch {
      setSaved(!next);
      markShortlistCache(daycareId, !next, user.id);
      // Signed in already: say the save failed, not "sign in".
      toast.error(t("saveRetry"));
    } finally {
      setBusy(false);
    }
  }

  const label = saved ? t("unsave") : t("save");
  const guestHref = guestSaveHref(fallbackPath, fallbackSearch, locale === "fr" ? "fr" : "en");

  if (!user) {
    return (
      <>
      <a
        href={guestHref}
        aria-label={label}
        data-ke="save-listing"
        onClick={(e) => {
          e.preventDefault();
          setSheet(true);
        }}
        className={cn(
          appearance === "photo"
            ? cn(
                "pointer-events-auto absolute end-2 top-2 z-20 grid min-h-[44px] min-w-[44px] place-items-center rounded-full",
                framed ? "size-12 bg-surface text-fg ring-1 ring-border" : "size-11 text-white",
              )
            : "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-fg",
          className,
        )}
      >
        <Heart className={appearance === "photo" ? "size-7 text-current" : "size-4"} />
        {showLabel && appearance !== "photo" ? <span className="ms-2">{label}</span> : null}
      </a>
      {sheet && typeof document !== "undefined"
        ? createPortal(
            <div
              className="ke-safe-x fixed inset-0 z-[80] grid items-end justify-items-center bg-[rgba(13,20,51,0.42)] pt-4 [--ke-pad-x:0px] backdrop-blur-[2px] min-[700px]:items-center min-[700px]:p-4"
              role="presentation"
              data-ke="save-signin-sheet"
              onClick={(event) => {
                if (event.target === event.currentTarget) setSheet(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="save-signin-title"
                className="w-full max-w-md rounded-t-[28px] bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-[#0D1433] shadow-[0_-8px_30px_rgba(13,20,51,0.18)] min-[700px]:rounded-[24px] min-[700px]:pb-5 min-[700px]:shadow-[0_14px_36px_rgba(13,20,51,0.18)] dark:bg-[#1c2538] dark:text-[#E6EBF5]"
              >
                <h2 id="save-signin-title" className="font-display text-xl">{t("signIn")}</h2>
                <p className="mt-2 text-sm text-muted">{t("signupWhySave")}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button type="button" className="min-h-11" onClick={goLogin}>{t("signIn")}</Button>
                  <Button type="button" variant="secondary" className="min-h-11" onClick={() => setSheet(false)}>{t("close")}</Button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      </>
    );
  }

  if (appearance === "ghost") {
    return (
      <Button
        type="button"
        variant="ghost"
        onClick={(e) => void onSave(e)}
        aria-label={label}
        aria-pressed={saved}
        className={className}
        disabled={busy}
      >
        <Heart className={cn("size-4", saved && "fill-current text-danger")} aria-hidden />
        {showLabel ? <span>{label}</span> : null}
      </Button>
    );
  }

  if (appearance === "bar") {
    return (
      <Button
        type="button"
        variant="secondary"
        size="icon"
        onClick={(e) => void onSave(e)}
        aria-label={label}
        aria-pressed={saved}
        className={className}
        disabled={busy}
      >
        <Heart className={cn("size-5", saved && "fill-current text-danger")} aria-hidden />
      </Button>
    );
  }

  return (
    <button
      type="button"
      data-ke="save-listing"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => void onSave(e)}
      className={cn(
        "pointer-events-auto absolute end-2 top-2 z-20 grid min-h-[44px] min-w-[44px] place-items-center rounded-full",
        framed
          ? "size-12 bg-surface text-fg ring-1 ring-border"
          : "size-11 text-white",
        className,
      )}
      aria-label={label}
      aria-pressed={saved}
      disabled={busy}
    >
      {framed ? (
        <Heart
          className={cn("size-7", saved ? "text-[#FF385C]" : "text-current")}
          strokeWidth={saved ? 2 : 2.25}
          fill={saved ? HEART_SAVED : "none"}
          aria-hidden
        />
      ) : (
        <Heart
          className={cn("size-[22px] drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]", saved ? "text-[#FF385C]" : "text-current")}
          strokeWidth={1.7}
          fill={saved ? HEART_SAVED : "rgba(0,0,0,0.28)"}
          aria-hidden
        />
      )}
    </button>
  );
}
