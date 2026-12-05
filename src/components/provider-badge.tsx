import { Star } from "lucide-react";
import type { BadgeTier } from "@/lib/badge-tiers";
import type { CopyKey } from "@/lib/copy";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

export const BADGE_TIER_LABEL: Record<BadgeTier, CopyKey> = {
  rising: "badgeRising",
  gold: "badgeGold",
  elite: "badgeElite",
};

export const BADGE_TIER_TAG: Record<BadgeTier, CopyKey> = {
  rising: "badgeRisingTag",
  gold: "badgeGoldTag",
  elite: "badgeEliteTag",
};

const TONE: Record<BadgeTier, string> = {
  rising: "bg-white/92 text-[#222] ring-1 ring-black/10",
  gold: "bg-[#FDF3DC] text-[#6B4A0B] ring-1 ring-[#E9C46A]",
  elite: "bg-[#222] text-[#F6D77A] ring-1 ring-[#222]",
};

const STAR: Record<BadgeTier, string> = {
  rising: "text-[#8A8A8A]",
  gold: "fill-[#D9A520] text-[#D9A520]",
  elite: "fill-[#F6D77A] text-[#F6D77A]",
};

export function isBadgeTierValue(value: unknown): value is BadgeTier {
  return value === "rising" || value === "gold" || value === "elite";
}

/** The pill itself. Shown only for a tier earned from stored data. */
export function BadgeTierPill({ tier, compact = false, className }: { tier: BadgeTier; compact?: boolean; className?: string }) {
  const { t } = useCopy();
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-semibold leading-none",
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs",
        TONE[tier],
        className,
      )}
      data-ke="provider-badge"
      data-tier={tier}
    >
      <Star className={cn(compact ? "size-3" : "size-3.5", STAR[tier])} strokeWidth={2} aria-hidden />
      {t(BADGE_TIER_LABEL[tier])}
    </span>
  );
}

/** Card and listing badge. Nothing at all unless the centre earned a tier. */
export function ProviderBadge({
  tier,
  compact = false,
  href,
  className,
}: {
  tier?: string | null;
  compact?: boolean;
  /** On the listing page the badge links to how badges work. Never inside a card link. */
  href?: string;
  className?: string;
}) {
  const { t } = useCopy();
  if (!isBadgeTierValue(tier)) return null;
  const label = `${t(BADGE_TIER_LABEL[tier])}. ${t("badgeTip")}`;
  if (href) {
    return (
      <a href={href} className={cn("inline-flex min-h-11 items-center", className)} aria-label={label} title={t("badgeTip")}>
        <BadgeTierPill tier={tier} compact={compact} />
      </a>
    );
  }
  return (
    <span className={cn("inline-flex", className)} role="img" aria-label={label} title={t("badgeTip")}>
      <BadgeTierPill tier={tier} compact={compact} />
    </span>
  );
}
