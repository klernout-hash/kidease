import { Link } from "@tanstack/react-router";
import { Baby, GraduationCap, Languages, School, Smile, Sparkles, Utensils } from "lucide-react";
import type { CopyKey } from "@/lib/copy";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

const TILES: Array<{
  id: string;
  labelKey: CopyKey;
  icon: typeof Sparkles;
  search: { age?: string; openings?: "1"; meals?: "1"; spoken?: string };
  featured?: boolean;
  /** Parent iPad uses Meals and French instead of School-age. */
  parentWide?: boolean;
  guestOnly?: boolean;
}> = [
  { id: "open", labelKey: "openNow", icon: Sparkles, search: { openings: "1" }, featured: true },
  { id: "infant", labelKey: "infant", icon: Baby, search: { age: "infant" } },
  { id: "toddler", labelKey: "toddler", icon: Smile, search: { age: "toddler" } },
  { id: "preschool", labelKey: "preschool", icon: GraduationCap, search: { age: "preschool" } },
  { id: "school-age", labelKey: "schoolAge", icon: School, search: { age: "school-age" }, guestOnly: true },
  { id: "meals", labelKey: "filterMeals", icon: Utensils, search: { meals: "1" }, parentWide: true },
  { id: "french", labelKey: "msv2French", icon: Languages, search: { spoken: "fr" }, parentWide: true },
];

/** Five equal age tiles on a phone. A chip row from tablet width. Parent iPad swaps School-age for Meals and French. */
export function ExploreAgeTiles({ audience = "guest" }: { audience?: "guest" | "parent" }) {
  const { t, locale } = useCopy();
  const to = localePath("/search", locale);
  const tiles = TILES.filter((tile) => audience === "parent" || !tile.parentWide);
  return (
    <div className={cn("mt-3 grid grid-cols-5 gap-1.5 min-[700px]:flex", audience === "parent" ? "min-[700px]:flex-nowrap" : "min-[700px]:flex-wrap")} data-ke="explore-age-tiles" data-audience={audience} role="group" aria-label={t("exploreCategories")}>
      {tiles.map((tile) => {
        const Icon = tile.icon;
        return (
          <Link
            key={tile.id}
            to={to}
            search={tile.search}
            data-ke={`age-tile-${tile.id}`}
            className={cn(
              "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-2 text-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-[700px]:w-auto min-[700px]:flex-row min-[700px]:rounded-full min-[700px]:px-3",
              tile.featured ? "bg-fg text-white" : "bg-surface text-muted shadow-1",
            )}
          >
            <Icon className="size-4 shrink-0" strokeWidth={2.2} aria-hidden />
            <span className="max-w-full truncate text-[10.5px] font-bold leading-tight tracking-[-0.02em] min-[700px]:text-[13px]">
              {tile.id === "french" ? (locale === "fr" ? "Français" : "French") : t(tile.labelKey)}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
