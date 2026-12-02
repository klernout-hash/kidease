import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, LoaderCircle } from "lucide-react";
import { hapticLight } from "@/lib/native";
import { nativeFeelCopy } from "@/lib/native-feel-copy";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

export const PULL_TRIGGER_PX = 64;
const PULL_MAX_PX = 96;

function scrollParent(node: HTMLElement | null): HTMLElement | null {
  let el = node?.parentElement ?? null;
  while (el) {
    const style = window.getComputedStyle(el);
    if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight) return el;
    el = el.parentElement;
  }
  return null;
}

function atTop(node: HTMLElement | null): boolean {
  const parent = scrollParent(node);
  if (parent) return parent.scrollTop <= 0;
  return (window.scrollY || document.documentElement.scrollTop) <= 0;
}

/**
 * Pull down from the top of a list to reload it, as in Mail and Gmail.
 * Touch only; the list still refreshes on its own (polling, Try again) for
 * a mouse or keyboard. Starts only when the list is already scrolled to the
 * top, so normal scrolling is untouched.
 */
export function PullToRefresh({
  onRefresh,
  children,
  className,
}: {
  onRefresh: () => Promise<unknown> | void;
  children: ReactNode;
  className?: string;
}) {
  const { locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  const root = useRef<HTMLDivElement>(null);
  const [pull, setPull] = useState(0);
  const [pulling, setPulling] = useState(false);
  const [busy, setBusy] = useState(false);
  const live = useRef({ pull: 0, busy: false, onRefresh });
  live.current.onRefresh = onRefresh;
  live.current.busy = busy;
  const armed = pull >= PULL_TRIGGER_PX;

  // Native listeners: React touch handlers are passive and cannot stop the
  // page from bouncing while the list is being pulled.
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    let start: { x: number; y: number } | null = null;
    const set = (px: number) => {
      live.current.pull = px;
      setPull(px);
    };
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || live.current.busy || !atTop(node)) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    };
    const onMove = (event: TouchEvent) => {
      if (!start) return;
      const dy = event.touches[0].clientY - start.y;
      const dx = event.touches[0].clientX - start.x;
      if (dy <= 0 || Math.abs(dx) > dy) {
        if (live.current.pull) set(0);
        if (dy < -4 || Math.abs(dx) > 12) start = null;
        setPulling(false);
        return;
      }
      if (event.cancelable) event.preventDefault();
      const next = Math.min(PULL_MAX_PX, dy * 0.5);
      if (next >= PULL_TRIGGER_PX && live.current.pull < PULL_TRIGGER_PX) void hapticLight();
      setPulling(true);
      set(next);
    };
    const onEnd = async () => {
      if (!start) return;
      start = null;
      setPulling(false);
      if (live.current.pull < PULL_TRIGGER_PX || live.current.busy) {
        set(0);
        return;
      }
      setBusy(true);
      set(PULL_TRIGGER_PX * 0.75);
      try {
        await live.current.onRefresh();
      } finally {
        setBusy(false);
        set(0);
      }
    };
    const end = () => void onEnd();
    node.addEventListener("touchstart", onStart, { passive: true });
    node.addEventListener("touchmove", onMove, { passive: false });
    node.addEventListener("touchend", end);
    node.addEventListener("touchcancel", end);
    return () => {
      node.removeEventListener("touchstart", onStart);
      node.removeEventListener("touchmove", onMove);
      node.removeEventListener("touchend", end);
      node.removeEventListener("touchcancel", end);
    };
  }, []);

  const label = busy ? copy.pullRefreshing : armed ? copy.pullRelease : copy.pullRefresh;
  return (
    <div ref={root} className={cn("relative", className)} data-ke="pull-refresh" data-pulling={pulling ? "true" : "false"}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-center gap-2 overflow-hidden text-xs font-medium text-muted"
        style={{ height: `${pull}px`, opacity: pull ? Math.min(1, pull / PULL_TRIGGER_PX) : 0 }}
        aria-hidden={!busy}
        role={busy ? "status" : undefined}
      >
        {busy ? (
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <ArrowDown className={cn("size-4 transition-transform", armed && "rotate-180")} aria-hidden />
        )}
        <span>{label}</span>
      </div>
      <div data-ke="pull-refresh-body" style={{ transform: pull ? `translateY(${pull}px)` : undefined }}>
        {children}
      </div>
    </div>
  );
}
