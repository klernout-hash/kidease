import { useEffect, useState } from "react";
import { useQuickActions } from "@/components/live-status-card";
import { useRoleChrome } from "@/components/role-chrome";
import { localePath } from "@/lib/locale-path";
import { listTourRequests } from "@/lib/server/tours";
import type { TourRequest } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function clock(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? "PM" : "AM";
  const shown = hour % 12 || 12;
  return `${shown}:${match[2]} ${suffix}`;
}

/** The parent's next accepted tour, from their own tour requests. */
export function ParentNextTour() {
  const chrome = useRoleChrome();
  const { locale } = useCopy();
  const parent = chrome.role === "parent" && !chrome.guestView;
  const [tour, setTour] = useState<TourRequest | null>(null);
  // Home shows one status card at a time: the live status card (tour today,
  // spot offer, new message) wins, and this upcoming-tour card fills in otherwise.
  const { data: live } = useQuickActions("parent", parent);

  useEffect(() => {
    if (!parent) return;
    let live = true;
    void listTourRequests({ data: { desk: "parent" } })
      .then((rows) => {
        if (!live) return;
        const next = rows.find((row) => row.status === "accepted" && row.preferredTimes.some((slot) => slot.date && slot.time));
        setTour(next ?? null);
      })
      .catch(() => {
        if (live) setTour(null);
      });
    return () => {
      live = false;
    };
  }, [parent]);

  const slot = tour?.preferredTimes.find((item) => item.date && item.time);
  if (!parent || !tour || !slot || live?.status) return null;
  const when = new Date(`${slot.date}T12:00:00`);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const fr = locale === "fr";
  const heading = dayKey(when) === dayKey(tomorrow)
    ? (fr ? `Visite demain · ${clock(slot.time)}` : `Tour tomorrow · ${clock(slot.time)}`)
    : (fr ? `Visite · ${clock(slot.time)}` : `Tour · ${clock(slot.time)}`);
  const weekday = when.toLocaleDateString(fr ? "fr-CA" : "en-CA", { weekday: "short" }).replace(".", "").slice(0, 3).toUpperCase();
  return (
    <a
      href={localePath(tour.daycareSlug ? `/daycare/${tour.daycareSlug}` : "/tours", locale)}
      data-ke="parent-next-tour"
      className="mt-3.5 flex min-h-11 items-center gap-3 rounded-[20px] bg-[#EFEAFF] px-3.5 py-3 touch-manipulation"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-white leading-none text-[#5A3BD6]">
        <span className="text-[10px] font-extrabold">{weekday}</span>
        <span className="text-[17px] font-extrabold">{when.getDate()}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-extrabold text-[#0D1433]">{heading}</span>
        <span className="mt-0.5 block truncate text-[11.5px] font-semibold text-[#4B5675]">{tour.status === "accepted" ? (fr ? "Confirmée · " : "Confirmed · ") : ""}{tour.daycareName}</span>
      </span>
      <span className="inline-flex h-[34px] min-h-11 items-center rounded-full bg-[#6E4FF0] px-3 text-[13.5px] font-bold text-white">
        {fr ? "Y aller" : "Go"}
      </span>
    </a>
  );
}
