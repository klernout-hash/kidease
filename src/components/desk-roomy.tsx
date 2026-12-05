import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Roomy desk pages (Requests, Earnings): a centred column with air around every card,
 * instead of the compact .ke-dense squeeze. Approved drafts: 5 Dec 2026.
 */

/** Up to two initials from a name, "AW" for "Amelia Wright". Falls back to one dot. */
export function initialsOf(name: string | null | undefined): string {
  const letters = String(name || "")
    .replace(/[^\p{L}\s'-]/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "·";
}

export function RoomyAvatar({ name }: { name: string | null | undefined }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-11 shrink-0 place-items-center rounded-full bg-soft text-[15px] font-bold text-primary"
    >
      {initialsOf(name)}
    </span>
  );
}

/** The one page column. 920px wide on a laptop, full width with side space on a phone. */
export function RoomyColumn({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("mx-auto w-full max-w-[920px] pb-16 pt-2 md:pt-4", className)}>
      {children}
    </div>
  );
}

export function RoomyTitle({
  title,
  lead,
  dataKe = "roomy-title",
  dataTour,
}: {
  title: string;
  lead?: string;
  dataKe?: string;
  dataTour?: string;
}) {
  return (
    <header>
      <h1
        className="font-display text-[28px] font-extrabold leading-[34px] tracking-[-0.02em] text-fg md:text-[32px] md:leading-[38px]"
        data-ke={dataKe}
        data-tour={dataTour}
      >
        {title}
      </h1>
      {lead ? (
        <p className="mt-1.5 max-w-[640px] text-[15px] leading-[23px] text-muted">{lead}</p>
      ) : null}
    </header>
  );
}

/** A section heading with its count on the right: "Lead inbox      2 waiting". */
export function RoomyHeading({
  title,
  count,
  hint,
}: {
  title: string;
  count?: string;
  hint?: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[20px] font-bold leading-[26px] tracking-[-0.01em] text-fg">
          {title}
        </h2>
        {count ? (
          <span className="shrink-0 text-[13px] text-muted" data-ke="roomy-count">
            {count}
          </span>
        ) : null}
      </div>
      {hint ? <p className="mt-1 text-sm leading-[21px] text-muted">{hint}</p> : null}
    </div>
  );
}

/** White card, 22px corners, soft shadow, 18px (phone) to 22px (laptop) padding. */
export const roomyCard =
  "rounded-[22px] bg-surface p-[18px] shadow-1 ring-1 ring-border md:p-[22px]";
/** The styled reply box: 16px corners, 15px text, focus ring in the brand blue. */
export const roomyTextarea =
  "ke-textarea !min-h-[76px] w-full resize-none !rounded-2xl !border-[#d5dbea] !px-4 !py-3 !text-[15px] !leading-[22px] placeholder:text-[#8a91a8]";
export const roomyLabel = "block text-[13px] font-semibold text-fg";

/** Label + control for a roomy form: 13px label, 48px control, optional "CA$" prefix. */
export function RoomyField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1.5 text-[13px] font-semibold text-fg">
      <span>{label}</span>
      {children}
    </label>
  );
}
export const roomyInput =
  "ke-input !h-12 !rounded-2xl !border-[#d5dbea] !px-4 !text-[15px] font-normal";
