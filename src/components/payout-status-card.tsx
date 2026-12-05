import { Check, Landmark } from "lucide-react";
import { Link, useRouterState } from "@tanstack/react-router";
import { menuDeskPath } from "@/lib/desk-nav";
import { useCopy } from "@/lib/use-copy";

/** Connected, not set up yet, or still unknown. The words come from the stored Stripe row. */
export function PayoutStatusCard({ status }: { status: "on" | "off" | "unknown" }) {
  const { t } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const body =
    status === "on"
      ? t("earningsPayoutsOn")
      : status === "off"
        ? t("earningsPayoutsOff")
        : t("earningsPayoutsLater");
  const on = status === "on";
  return (
    <section
      className={`flex items-start gap-3.5 rounded-[22px] p-[18px] ring-1 md:p-[22px] ${on ? "bg-[#e9f7ef] ring-[#bfe5cd]" : "bg-surface shadow-1 ring-border"}`}
      data-ke="payout-status"
      data-status={status}
    >
      <span
        aria-hidden="true"
        className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? "bg-[#1f8a4c] text-white" : "bg-soft text-primary"}`}
      >
        {on ? <Check className="size-5" /> : <Landmark className="size-5" />}
      </span>
      <div className="min-w-0">
        <h3 className="font-display text-base font-bold leading-[22px]">{t("connectPayouts")}</h3>
        <p className="mt-0.5 text-sm leading-[22px] text-muted">{body}</p>
        {on ? null : (
          <Link
            to={menuDeskPath(pathname)}
            search={{ screen: "earnings", view: "payouts" }}
            className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            {t("connectOnboarding")}
          </Link>
        )}
      </div>
    </section>
  );
}
