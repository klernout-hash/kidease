import { useCallback, useRef, type MouseEvent, type PointerEvent } from "react";
import { hapticSelection } from "@/lib/native";

export const LONG_PRESS_MS = 480;
const MOVE_CANCEL_PX = 10;

/**
 * Press and hold a row for its menu, like Messages and Gmail. Touch holds
 * for about half a second; a right click (or Android's own long-press
 * "contextmenu") opens it at once. The tap that ends a hold does not also
 * open the row. Keyboard users reach the same actions elsewhere (thread Details).
 */
export function useLongPress(onLongPress: () => void, enabled = true) {
  const timer = useRef<number | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);

  const clear = useCallback(() => {
    if (timer.current !== undefined) window.clearTimeout(timer.current);
    timer.current = undefined;
    start.current = null;
  }, []);

  const fire = useCallback(() => {
    fired.current = true;
    clear();
    void hapticSelection();
    onLongPress();
  }, [clear, onLongPress]);

  if (!enabled) return {};

  return {
    "data-ke-long-press": "true",
    onPointerDown: (event: PointerEvent) => {
      fired.current = false;
      if (event.pointerType !== "touch") return;
      start.current = { x: event.clientX, y: event.clientY };
      timer.current = window.setTimeout(fire, LONG_PRESS_MS);
    },
    onPointerMove: (event: PointerEvent) => {
      const s = start.current;
      if (!s) return;
      if (Math.abs(event.clientX - s.x) > MOVE_CANCEL_PX || Math.abs(event.clientY - s.y) > MOVE_CANCEL_PX) clear();
    },
    onPointerUp: clear,
    onPointerCancel: clear,
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault();
      if (!fired.current) fire();
    },
    onClickCapture: (event: MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
