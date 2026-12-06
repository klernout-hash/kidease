import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { menuIcon, type MenuIconId } from "@/lib/menu-icons";
import { cn } from "@/lib/utils";

const rowClass =
  "ke-press flex min-h-14 items-center justify-between gap-3 border-b border-border px-1 text-[15px] text-fg last:border-b-0";
const drawerClass =
  "flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-[15px] font-medium text-fg hover:bg-surface";

export function MenuGlyph({ id, className, strokeWidth = 2.25 }: { id: MenuIconId; className?: string; strokeWidth?: number }) {
  const Icon = menuIcon(id);
  return <Icon className={cn("size-5 shrink-0 text-fg", className)} strokeWidth={strokeWidth} aria-hidden />;
}

export function MenuRow({
  to,
  search,
  label,
  href,
  icon,
  badge,
  appearance = "page",
  onClick,
  marker,
  emphasis = false,
  className,
  variant,
  dataMarker,
  disabled,
}: {
  to?: string;
  search?: Record<string, string>;
  label: string;
  href?: string;
  icon: MenuIconId;
  badge?: ReactNode;
  appearance?: "page" | "drawer";
  onClick?: () => void;
  marker?: string;
  emphasis?: boolean;
  className?: string;
  variant?: "grouped" | "account";
  dataMarker?: string;
  disabled?: boolean;
}) {
  const action = Boolean(onClick && !to && !href);
  const row = cn(
    appearance === "drawer" ? drawerClass : rowClass,
    variant && "touch-manipulation focus-visible:outline-2 focus-visible:outline-ring",
    variant === "account" && "min-h-[calc(64rem/14)] gap-[calc(16rem/14)] px-0 text-[length:calc(16rem/14)] last:border-b",
    action && "w-full text-start",
    emphasis && "font-semibold text-primary",
    className,
  );
  const trailing =
    appearance === "page" && !action ? (
      <span className="flex items-center gap-2">
        {badge}
        {variant === "account"
          ? <ChevronRight className="size-[calc(20rem/14)] shrink-0 text-muted" strokeWidth={1.75} aria-hidden />
          : <span className="ke-menu-chevron" aria-hidden />}
      </span>
    ) : (
      badge
    );
  const inner = (
    <>
      <span className={cn("flex min-w-0 items-center gap-3", variant === "account" && "gap-[calc(20rem/14)]")}>
        <MenuGlyph id={icon} className={variant === "account" ? "size-[calc(24rem/14)]" : undefined} strokeWidth={variant === "account" ? 1.75 : undefined} />
        <span className={appearance === "drawer" || variant ? "min-w-0 whitespace-normal break-words leading-snug" : "min-w-0 truncate"}>{label}</span>
      </span>
      {trailing}
    </>
  );
  if (action) {
    return (
      <button type="button" disabled={disabled} onClick={onClick} className={row} data-nav={marker} data-ke={dataMarker}>
        {inner}
      </button>
    );
  }
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" onClick={onClick} className={row} data-nav={marker} data-ke={dataMarker}>
        {inner}
      </a>
    );
  }
  return (
    <Link to={to ?? "/"} search={search} onClick={onClick} className={row} data-nav={marker} data-ke={dataMarker}>
      {inner}
    </Link>
  );
}
