import { lazy, Suspense, useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useRouterState } from "@tanstack/react-router";
import { X } from "lucide-react";
import { helpLauncherVisible } from "@/lib/help-launcher";
import { useCopy } from "@/lib/use-copy";

const HelpBotPanel = lazy(() =>
  import("@/components/help-bot").then((m) => ({ default: m.HelpBotPanel })),
);

/** Navigation dismisses even a panel whose lazy import is still in flight. */
export function LiveChatSlot() {
  const location = useRouterState({ select: (s) => s.location });
  if (!helpLauncherVisible(location.pathname)) return null;
  return <HelpLauncher key={location.href} />;
}

const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [role="button"], [role="link"], [tabindex]:not([tabindex="-1"])';
const OWN_CHROME = '[data-ke="app-tab-bar"], [data-ke="shell-sidebar"]';

/**
 * Nov 28 (Kyle): the floating bubble never sits on top of a link or control.
 * While one is under it, the bubble steps aside (fades out, takes no taps) and
 * comes back once the spot is clear. Help is also in Menu, so it is never lost.
 */
function useStepAside(open: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const button = node.firstElementChild as HTMLElement | null;
      const box = button?.getBoundingClientRect();
      if (!button || !box || !box.width) return;
      const keep = open || node.contains(document.activeElement);
      let covering = false;
      if (!keep) {
        const gap = 4;
        for (const el of document.querySelectorAll(INTERACTIVE)) {
          if (node.contains(el) || el.closest(OWN_CHROME)) continue;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (r.right > box.left - gap && r.left < box.right + gap && r.bottom > box.top - gap && r.top < box.bottom + gap) {
            if (el.closest('[aria-hidden="true"], [inert]') || getComputedStyle(el).visibility === "hidden") continue;
            // Clipped by a scroller (carousel cards past the edge) is not "under" the bubble.
            const x = (Math.max(r.left, box.left) + Math.min(r.right, box.right)) / 2;
            const y = (Math.max(r.top, box.top) + Math.min(r.bottom, box.bottom)) / 2;
            const top = document.elementsFromPoint?.(x, y).find((hit) => !node.contains(hit));
            if (top && !el.contains(top)) continue;
            covering = true;
            break;
          }
        }
      }
      if (covering) node.dataset.covering = "1";
      else delete node.dataset.covering;
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(check);
    };
    schedule();
    const settle = window.setTimeout(schedule, 1200);
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.addEventListener("resize", schedule, { passive: true });
    node.addEventListener("focusout", schedule);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
    observer?.observe(document.body);
    observer?.observe(node);
    return () => {
      window.clearTimeout(settle);
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      node.removeEventListener("focusout", schedule);
      observer?.disconnect();
    };
  }, [open]);
  return ref;
}

/** Keep the dialog shell available while the chat code loads. */
function HelpLauncher() {
  const { t } = useCopy();
  const [open, setOpen] = useState(false);
  const ref = useStepAside(open);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <div ref={ref} className="ke-help-bot" data-ke="help-launcher">
        <Dialog.Trigger asChild>
          <button
            type="button"
            className="flex min-h-11 min-w-11 touch-manipulation select-none flex-col items-center gap-1 rounded-2xl bg-surface px-2.5 py-2 shadow-lift ring-1 ring-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            aria-label={t("helpBot")}
          >
            <img
              src="/logo-transparent.svg?v=17"
              alt=""
              width={44}
              height={44}
              className="size-11 object-contain"
              style={{ width: 44, height: 44, maxWidth: 44, maxHeight: 44, objectFit: "contain" }}
            />
            <span className="max-w-[4.75rem] whitespace-normal text-center text-[12px] font-semibold leading-tight text-primary">
              {t("helpBot")}
            </span>
          </button>
        </Dialog.Trigger>
      </div>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-fg/40" />
        {/* The shared dialog rule overrides utility z-index values. */}
        <Dialog.Content
          aria-modal="true"
          aria-describedby={undefined}
          data-ke="help-dialog"
          style={{ zIndex: 110 }}
          className="fixed left-1/2 top-1/2 z-[110] flex max-h-[calc(100dvh-2rem)] w-[min(24rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-y-auto overscroll-contain rounded-2xl bg-surface shadow-lift ring-1 ring-border outline-none"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 bg-primary px-4 py-3 text-primary-fg">
            <div className="min-w-0">
              <Dialog.Title className="break-words text-sm font-semibold">
                {t("helpBot")}
              </Dialog.Title>
              <p className="text-xs leading-4 text-primary-fg/80">{t("helpBotLead")}</p>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="grid size-11 shrink-0 touch-manipulation place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
                aria-label={t("close")}
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>
          {open ? (
            <Suspense
              fallback={
                <p className="p-4 text-sm" role="status">
                  {t("loading")}
                </p>
              }
            >
              <HelpBotPanel />
            </Suspense>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
