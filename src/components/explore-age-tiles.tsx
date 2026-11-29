import { Link } from "@tanstack/react-router";
import { Baby, GraduationCap, School, Smile, Sparkles } from "lucide-react";
import type { CopyKey } from "@/lib/copy";
import { localePath } from "@/lib/locale-path";
import { useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

const TILES: Array<{
  id: string;
  labelKey: CopyKey;
  icon: typeof Sparkles;
  search: { age?: string; openings?: "1" };
  featured?: boolean;
}> = [
  { id: "open", labelKey: "openNow", icon: Sparkles, search: { openings: "1" }, featured: true },
  { id: "infant", labelKey: "infant", icon: Baby, search: { age: "infant" } },
  { id: "toddler", labelKey: "toddler", icon: Smile, search: { age: "toddler" } },
  { id: "preschool", labelKey: "preschool", icon: GraduationCap, search: { age: "preschool" } },
  { id: "school-age", labelKey: "schoolAge", icon: School, search: { age: "school-age" } },
];

/** Five equal age tiles. Open now is first. Words wrap instead of clipping in French. */
export function ExploreAgeTiles() {
  const { t, locale } = useCopy();
  const to = localePath("/search", locale);
  return (
    <div className="mt-3 grid grid-cols-5 gap-1.5" data-ke="explore-age-tiles" role="group" aria-label={t("exploreCategories")}>
      {TILES.map((tile) => {
        const Icon = tile.icon;
        return (
          <Link
            key={tile.id}
            to={to}
            search={tile.search}
            data-ke={`age-tile-${tile.id}`}
            className={cn(
              "flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-2xl px-0.5 py-2 text-center touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              tile.featured ? "bg-fg text-white" : "bg-surface text-muted shadow-1",
            )}
          >
            <Icon className="size-4 shrink-0" strokeWidth={2.2} aria-hidden />
            <span className="max-w-full text-balance text-[10.5px] font-bold leading-tight tracking-[-0.02em]">{t(tile.labelKey)}</span>
          </Link>
        );
      })}
    </div>
  );
}
