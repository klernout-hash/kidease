import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The quiet "⋯" button at the end of a card's action row. It opens a short list under it
 * (Block this family lives here, so it is one tap away but never next to Confirm).
 * Closes on an outside tap or Escape. A dialog opened from a row stays mounted while the
 * list is open, so the list is only closed by the person, never by the dialog.
 */
export function RowMoreMenu({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (box.current && event.target instanceof Node && !box.current.contains(event.target))
        setOpen(false);
    };
    const esc = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className={cn("relative ms-auto", className)} data-ke="row-more-menu">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((cur) => !cur)}
        className="grid size-11 touch-manipulation place-items-center rounded-full bg-surface text-muted ring-1 ring-border hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <MoreHorizontal className="size-[18px]" aria-hidden="true" />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute bottom-full right-0 z-30 mb-2 w-56 rounded-2xl bg-surface p-1.5 shadow-lift ring-1 ring-border"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
