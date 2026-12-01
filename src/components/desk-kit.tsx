import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Shared desk kit. Every size, colour, radius and shadow comes from the
 * tokens in src/desk-kit.css (measured from the locked screens).
 */

export function DeskPage({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("ke-desk-page", className)} data-ke="desk-page">
      {children}
    </div>
  );
}

export function DeskHeader({
  eyebrow,
  title,
  action,
  as = "h1",
  size = "page",
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  as?: "h1" | "h2";
  /** "section" is the smaller card-title size for a heading inside a page. */
  size?: "page" | "section";
  className?: string;
}) {
  const Title = as;
  return (
    <header className={cn("ke-desk-header", className)} data-ke="desk-kit-header">
      <div className="min-w-0">
        {eyebrow ? <p className="ke-desk-eyebrow">{eyebrow}</p> : null}
        <Title className={size === "section" ? "ke-desk-card-title" : "ke-desk-title"}>{title}</Title>
      </div>
      {action ? <div className="ke-desk-header-action">{action}</div> : null}
    </header>
  );
}

export function Card({
  children,
  className,
  as: Tag = "section",
}: {
  children: ReactNode;
  className?: string;
  as?: "section" | "article" | "div";
}) {
  return <Tag className={cn("ke-desk-card", className)}>{children}</Tag>;
}

export function StatTile({
  label,
  value,
  detail,
  marker,
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  detail?: ReactNode;
  marker?: string;
  className?: string;
}) {
  return (
    <div className={cn("ke-desk-stat", className)} data-ke={marker}>
      <dt className="ke-desk-caption">{label}</dt>
      <dd className="ke-desk-stat-value whitespace-nowrap hyphens-none">{value}</dd>
      {detail ? <p className="ke-desk-caption">{detail}</p> : null}
    </div>
  );
}

export function ChipRow({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div className="ke-desk-chips" role="list" aria-label={label}>
      {children}
    </div>
  );
}

export function PillButton({
  children,
  tone = "primary",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "soft"; asChild?: boolean }) {
  return (
    <Button variant={tone === "primary" ? "primary" : "outline"} className={cn("ke-desk-pill", className)} {...props}>
      {children}
    </Button>
  );
}

export function ListRow({
  title,
  meta,
  action,
  marker,
}: {
  title: ReactNode;
  meta?: ReactNode;
  action?: ReactNode;
  marker?: string;
}) {
  return (
    <div className="ke-desk-row" data-ke={marker}>
      <div className="min-w-0">
        <p className="ke-desk-row-title">{title}</p>
        {meta ? <p className="ke-desk-caption">{meta}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="ke-desk-card ke-desk-empty" data-ke="desk-empty">
      <h2 className="ke-desk-card-title">{title}</h2>
      {body ? <p className="ke-desk-body">{body}</p> : null}
      {action}
    </section>
  );
}

/** Compact attention card. Replaces a full-width banner. */
export function NoticeCard({
  title,
  children,
  action,
  marker = "desk-notice",
}: {
  title?: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  marker?: string;
}) {
  return (
    <section className="ke-desk-notice" data-ke={marker}>
      <p className="ke-desk-body min-w-0">
        {title ? <span className="font-semibold">{title} </span> : null}
        {children}
      </p>
      {action ? <div className="ke-desk-notice-actions">{action}</div> : null}
    </section>
  );
}

export type StatusTone = "act" | "wait" | "good" | "info" | "closed";

const STATUS_CLASS: Record<StatusTone, string> = {
  act: "bg-[#FFEBE5] text-[#E5553B]",
  wait: "bg-[#FFF3D6] text-[#B26F00]",
  good: "bg-[#E2F7EE] text-[#0E9F6E]",
  info: "bg-[#E1F3FC] text-[#0F86C9]",
  closed: "bg-[#EEF1F7] text-[#6B7591]",
};
const STATUS_MARK: Record<StatusTone, string> = { act: "!", wait: "•", good: "✓", info: "i", closed: "–" };

/**
 * One status colour code on every desk, always a word plus a mark, never colour
 * alone: orange act now, amber due soon or waiting, green good, blue info, grey closed.
 */
export function StatusChip({
  tone,
  children,
  marker,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  marker?: string;
  className?: string;
}) {
  return (
    <span
      data-ke={marker}
      data-status={tone}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-bold",
        STATUS_CLASS[tone],
        className,
      )}
    >
      <span aria-hidden="true">{STATUS_MARK[tone]}</span>
      {children}
    </span>
  );
}
