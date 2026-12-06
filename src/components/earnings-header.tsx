import { Link } from "@tanstack/react-router";
import { Settings } from "lucide-react";
import { useCopy } from "@/lib/use-copy";

export function EarningsHeader({
  title,
  gear = false,
}: {
  title: string;
  gear?: boolean;
}) {
  const { t } = useCopy();
  return (
    <div className="flex items-center gap-2">
      <span className="size-11 shrink-0" aria-hidden />
      <h1 className="min-w-0 flex-1 truncate text-center font-display text-xl">{title}</h1>
      {gear ? (
        <Link
          to="/menu"
          search={{ screen: "earnings", view: "payouts" }}
          aria-label={t("earningsPayoutSettings")}
          data-ke="earnings-gear"
          className="ke-press grid size-11 shrink-0 place-items-center rounded-full text-fg touch-manipulation hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Settings className="size-5" aria-hidden />
        </Link>
      ) : (
        <span className="size-11 shrink-0" aria-hidden />
      )}
    </div>
  );
}
