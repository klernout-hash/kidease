import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import {
  clamp,
  HELP_POSITION_KEY,
  isHelpDrag,
  parseHelpPosition,
  serializeHelpPosition,
  snapSide,
  type HelpPosition,
} from "@/lib/help-bubble-position";

const bottomBars = '[data-ke="app-tab-bar"], [data-ke="listing-sticky-bar"], [data-ke="role-switch-pill"], .ke-above-tabs';
const header = "header.ke-site-header";
type Point = { x: number; y: number };

export function useHelpBubblePosition() {
  const frameRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const gesture = useRef<{ id: number; start: Point; origin: Point; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [position, setPosition] = useState<HelpPosition | null>(null);
  const [drag, setDrag] = useState<Point | null>(null);
  const [settling, setSettling] = useState(false);
  const [offset, setOffset] = useState<Point | null>(null);

  useEffect(() => {
    try {
      setPosition(parseHelpPosition(window.localStorage.getItem(HELP_POSITION_KEY)));
    } catch {
      // The launcher also works when storage is blocked.
    }
  }, []);

  useEffect(() => {
    const frame = frameRef.current;
    const button = buttonRef.current;
    if (!frame || !button) return;
    let pending = 0;
    const observed = new Set<Element>();
    const measure = () => {
      const height = document.documentElement.clientHeight;
      let bottom = 0;
      let top = 0;
      const chrome = new Set(document.querySelectorAll(`${header}, ${bottomBars}`));
      for (const element of observed) {
        if (!chrome.has(element)) {
          observer.unobserve(element);
          observed.delete(element);
        }
      }
      for (const element of chrome) {
        if (!observed.has(element)) {
          observer.observe(element);
          observed.add(element);
        }
        const rect = element.getBoundingClientRect();
        if (!rect.height || rect.bottom <= 0 || rect.top >= height) continue;
        // A side rail (app landscape) spans the full height: it is not a bottom bar.
        if (!element.matches(header) && rect.height > height * 0.5) continue;
        if (element.matches(header)) top = Math.max(top, rect.bottom);
        else bottom = Math.max(bottom, height - rect.top);
      }
      frame.style.setProperty("--ke-help-header", `${top}px`);
      frame.style.setProperty("--ke-help-bars", `${bottom}px`);
      const bounds = frame.getBoundingClientRect();
      const width = button.offsetWidth;
      const buttonHeight = button.offsetHeight;
      const fits = bounds.height >= buttonHeight && bounds.width >= width;
      frame.toggleAttribute("data-no-room", !fits && buttonHeight > 0);
      if (!position) {
        setOffset(null);
        return;
      }
      const x = position.side === "left" ? width - bounds.width : 0;
      const y = clamp(position.y * height, bounds.top, bounds.bottom - buttonHeight)
        - (bounds.bottom - buttonHeight);
      setOffset((previous) => previous?.x === x && previous.y === y ? previous : { x, y });
    };
    const schedule = () => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(measure);
    };
    // Perf (INP/TBT): the page adds and removes many elements while it starts up and
    // on every update. Measuring after each one forced a layout every frame. A bar can
    // only appear or go with such a change, so wait until the changes settle.
    let quiet = 0;
    const afterChanges = () => {
      window.clearTimeout(quiet);
      quiet = window.setTimeout(schedule, 200);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(frame);
    observer.observe(button);
    const mutations = new MutationObserver(afterChanges);
    mutations.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    // First measure on the next frame, not inside React's commit (a forced layout).
    schedule();
    return () => {
      window.clearTimeout(quiet);
      cancelAnimationFrame(pending);
      observer.disconnect();
      mutations.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);
    };
  }, [position]);

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0 || gesture.current) return;
    const rect = event.currentTarget.getBoundingClientRect();
    gesture.current = {
      id: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      origin: { x: rect.left, y: rect.top },
      moved: false,
    };
    suppressClick.current = false;
    setSettling(false);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updateDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = gesture.current;
    const frame = frameRef.current;
    if (!active || active.id !== event.pointerId || !frame) return;
    const dx = event.clientX - active.start.x;
    const dy = event.clientY - active.start.y;
    active.moved ||= isHelpDrag(dx, dy);
    if (!active.moved) return;
    const bounds = frame.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = event.currentTarget;
    const x = clamp(active.origin.x + dx, bounds.left, bounds.right - width);
    const y = clamp(active.origin.y + dy, bounds.top, bounds.bottom - height);
    setDrag({ x: x - (bounds.right - width), y: y - (bounds.bottom - height) });
    return { side: snapSide(x + width / 2, (bounds.left + bounds.right) / 2),
      y: clamp(y / document.documentElement.clientHeight, 0, 1) };
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    const next = updateDrag(event);
    gesture.current = null;
    if (!next) return;
    suppressClick.current = true;
    const bounds = frameRef.current!.getBoundingClientRect();
    const button = event.currentTarget;
    setOffset({
      x: next.side === "left" ? button.offsetWidth - bounds.width : 0,
      y: next.y * document.documentElement.clientHeight - (bounds.bottom - button.offsetHeight),
    });
    setPosition(next);
    setDrag(null);
    setSettling(true);
    try {
      window.localStorage.setItem(HELP_POSITION_KEY, serializeHelpPosition(next));
    } catch {
      // The current position still applies for this page.
    }
  }

  function cancelDrag(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id !== event.pointerId) return;
    suppressClick.current = gesture.current.moved;
    gesture.current = null;
    setDrag(null);
  }

  function onClickCapture(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0 || !suppressClick.current) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  const current = drag ?? offset;
  return {
    frameRef,
    side: position?.side ?? "right",
    buttonProps: {
      ref: buttonRef,
      "data-dragging": drag ? "" : undefined,
      "data-settling": settling ? "" : undefined,
      style: current ? { translate: `${current.x}px ${current.y}px` } : undefined,
      onPointerDown,
      onPointerMove: updateDrag,
      onPointerUp,
      onPointerCancel: cancelDrag,
      onLostPointerCapture: cancelDrag,
      onClickCapture,
      onDragStart: (event: MouseEvent) => event.preventDefault(),
      onTransitionEnd: () => setSettling(false),
    },
  };
}
