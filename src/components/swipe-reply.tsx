import { useRef, type ReactNode } from "react";
import { Reply } from "lucide-react";
import { hapticSelection } from "@/lib/native";
import { replyDragDistance, SWIPE_REPLY_MAX_PX, SWIPE_REPLY_TRIGGER_PX } from "@/lib/message-groups";
import { cn } from "@/lib/utils";

/**
 * Swipe a bubble toward the reading end to reply (Messages on iOS, Google
 * Messages). Touch only and an extra: the reply box below always works
 * without it, for a mouse, keyboard or screen reader. Vertical scrolling stays with the browser
 * (touch-action: pan-y in native-feel.css).
 */
export function SwipeReply({
  enabled,
  onReply,
  children,
  className,
}: {
  enabled: boolean;
  onReply: () => void;
  children: ReactNode;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; dir: "ltr" | "rtl"; live: boolean; armed: boolean } | null>(null);

  function setOffset(px: number, dir: "ltr" | "rtl") {
    const node = box.current;
    if (!node) return;
    node.style.transform = px ? `translateX(${dir === "rtl" ? -px : px}px)` : "";
    if (hint.current) hint.current.style.opacity = String(Math.min(1, px / SWIPE_REPLY_TRIGGER_PX));
  }

  function end() {
    const state = drag.current;
    drag.current = null;
    if (!box.current) return;
    box.current.dataset.dragging = "false";
    setOffset(0, state?.dir ?? "ltr");
    if (state?.armed) onReply();
  }

  if (!enabled) return <div className={className}>{children}</div>;

  return (
    <div className={cn("relative", className)}>
      <span
        ref={hint}
        className="pointer-events-none absolute inset-y-0 start-0 grid w-8 place-items-center text-muted opacity-0"
        aria-hidden
      >
        <Reply className="size-4 rtl:-scale-x-100" />
      </span>
      <div
        ref={box}
        data-ke="swipe-reply"
        onPointerDown={(event) => {
          if (event.pointerType !== "touch") return;
          const dir = window.getComputedStyle(event.currentTarget).direction === "rtl" ? "rtl" : "ltr";
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dir, live: false, armed: false };
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state || state.id !== event.pointerId) return;
          const dx = event.clientX - state.x;
          const dy = event.clientY - state.y;
          if (!state.live) {
            if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
              drag.current = null;
              return;
            }
            if (Math.abs(dx) < 8) return;
            state.live = true;
            event.currentTarget.dataset.dragging = "true";
          }
          const toward = replyDragDistance(dx, state.dir);
          // Rubber band past the trigger point.
          const shown = toward <= SWIPE_REPLY_TRIGGER_PX ? toward : Math.min(SWIPE_REPLY_MAX_PX, SWIPE_REPLY_TRIGGER_PX + (toward - SWIPE_REPLY_TRIGGER_PX) * 0.3);
          const armed = toward >= SWIPE_REPLY_TRIGGER_PX;
          if (armed && !state.armed) void hapticSelection();
          state.armed = armed;
          setOffset(shown, state.dir);
        }}
        onPointerUp={end}
        onPointerCancel={() => {
          if (drag.current) drag.current.armed = false;
          end();
        }}
      >
        {children}
      </div>
    </div>
  );
}
