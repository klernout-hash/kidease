import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { hapticLight } from "@/lib/native";
import { cn } from "@/lib/utils";

export type SheetAction = {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  onSelect: () => void;
};

/**
 * A phone action sheet: slides up from the bottom on a phone (iOS action
 * sheet / Material bottom sheet), a small centred card from `sm` up.
 * Escape, the backdrop, Cancel and Android back close it (android-back.ts
 * sends Escape first; this sheet consumes it so Back does not leave the page).
 */
export function ActionSheet({
  open,
  title,
  actions,
  cancelLabel,
  onClose,
}: {
  open: boolean;
  title?: string;
  actions: SheetAction[];
  cancelLabel: string;
  onClose: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    first.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="ke-safe-x fixed inset-0 z-[95] flex items-end justify-center bg-fg/40 [--ke-pad-x:0.5rem] sm:items-center" role="presentation" data-ke="action-sheet">
      <button type="button" className="absolute inset-0 cursor-default" aria-label={cancelLabel} tabIndex={-1} onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title || cancelLabel}
        className="relative z-10 mb-[max(0.5rem,env(safe-area-inset-bottom))] w-full max-w-md space-y-2 sm:mb-0"
      >
        <div className="overflow-hidden rounded-2xl bg-bg shadow-card ring-1 ring-border">
          {title ? <p className="truncate border-b border-border px-4 py-3 text-center text-sm font-medium text-muted">{title}</p> : null}
          <ul>
            {actions.map((action, index) => (
              <li key={action.id} className={cn(index > 0 && "border-t border-border")}>
                <button
                  ref={index === 0 ? first : undefined}
                  type="button"
                  className={cn(
                    "flex min-h-12 w-full items-center gap-3 px-4 text-start text-base touch-manipulation hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40",
                    action.danger ? "text-danger" : "text-fg",
                  )}
                  onClick={() => {
                    void hapticLight();
                    onClose();
                    action.onSelect();
                  }}
                >
                  {action.icon ? <span className="shrink-0 text-muted" aria-hidden>{action.icon}</span> : null}
                  <span className="min-w-0 flex-1">{action.label}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          className="min-h-12 w-full rounded-2xl bg-bg text-base font-semibold text-primary shadow-card ring-1 ring-border touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          onClick={onClose}
        >
          {cancelLabel}
        </button>
      </div>
    </div>,
    document.body,
  );
}
