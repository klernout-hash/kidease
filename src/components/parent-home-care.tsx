import { useEffect, useMemo, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { attendanceCopy } from "@/lib/attendance-handoff";
import { isEnrolledBookingStatus } from "@/lib/daily-care";
import { parentDeskPath } from "@/lib/desk-nav";
import { centreClockLabel } from "@/lib/parent-arrival";
import { parentHomeCareRows, type ParentHomeCareSnapshot } from "@/lib/parent-home-care";
import { listMyChildAttendance } from "@/lib/server/child-checkin";
import { listDailyJournals } from "@/lib/server/daily-care";
import { loadDeskFeatureFlags } from "@/lib/server/desk-features";
import { LOADER_SETTLE_MS, withTimeout } from "@/lib/timeout";
import type { Booking } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";
import { useParentRequestScope } from "@/lib/use-parent-request-scope";
import { cachedRead } from "@/lib/offline-client";
import { OfflineCopyNote } from "@/components/offline-banner";

type CareState =
  { kind: "loading" } | { kind: "error" } | { kind: "ready"; snapshot: ParentHomeCareSnapshot };

/** Read-only home snapshot. Existing server functions keep their own access and feature gates. */
export function ParentHomeCare({ bookings, userId }: { bookings: Booking[]; userId: string }) {
  const { issue, generation } = useParentRequestScope(userId);
  const enrolled = useMemo(
    () => bookings.filter((booking) => isEnrolledBookingStatus(booking.status)),
    [bookings],
  );
  const identity = `${userId}:${generation}:${enrolled.map((booking) => `${booking.id}:${booking.daycareId}`).join("|")}`;
  const [result, setResult] = useState<{ identity: string; state: CareState }>({
    identity,
    state: { kind: "loading" },
  });
  const [attempt, setAttempt] = useState(0);
  // FEATURE_OFFLINE_QUEUE: when offline, the last saved copy and its time.
  const [savedAt, setSavedAt] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const request = issue("care");
    setResult({ identity, state: { kind: "loading" } });
    const load = async (): Promise<ParentHomeCareSnapshot> => {
      const [attendance, flags] = await Promise.all([
        listMyChildAttendance(),
        loadDeskFeatureFlags(),
      ]);
      if (!live || !request.isCurrent()) throw new Error("Care request ended");
      const ids = new Set(enrolled.map((booking) => booking.id));
      const children = attendance.children.filter((child) => ids.has(child.bookingId));
      const notes = flags.dailyLogs
        ? await Promise.all(
            children.map((child) => {
              const booking = enrolled.find((item) => item.id === child.bookingId)!;
              return listDailyJournals({
                data: { bookingId: booking.id, daycareId: booking.daycareId, day: child.localDay },
              });
            }),
          )
        : [];
      return {
        attendanceEnabled: attendance.enabled,
        journalsEnabled: flags.dailyLogs,
        attendance: children,
        journals: notes.flatMap((note) => note.items),
      };
    };
    void cachedRead("child-day", userId, () => withTimeout(load(), LOADER_SETTLE_MS, "Care snapshot timed out"))
      .then(({ data: snapshot, savedAt: copyAt }) => {
        if (live && request.isCurrent()) {
          setSavedAt(copyAt);
          setResult({ identity, state: { kind: "ready", snapshot } });
        }
      })
      .catch(() => {
        if (live && request.isCurrent()) {
          request.cancel();
          setResult({ identity, state: { kind: "error" } });
        }
      });
    return () => {
      live = false;
      request.cancel();
    };
  }, [identity, enrolled, attempt, issue, userId]);

  const state: CareState = result.identity === identity ? result.state : { kind: "loading" };
  return (
    <>
      <ParentHomeCareContent
        bookings={enrolled}
        state={state}
        onRetry={() => setAttempt((value) => value + 1)}
      />
      {state.kind === "ready" ? <OfflineCopyNote savedAt={savedAt} /> : null}
    </>
  );
}

/** Kept separate so synthetic previews can render the actual home content. */
export function ParentHomeCareContent({
  bookings,
  state,
  onRetry,
}: {
  bookings: Booking[];
  state: CareState;
  onRetry: () => void;
}) {
  const { locale, t } = useCopy();
  const fr = locale === "fr";
  const copy = attendanceCopy(locale);
  const parentPath = parentDeskPath(
    useRouterState({ select: (router) => router.location.pathname }),
  );
  const rows =
    state.kind === "ready"
      ? parentHomeCareRows(bookings, state.snapshot)
      : bookings
          .filter((booking) => isEnrolledBookingStatus(booking.status))
          .map((booking) => ({ booking, attendance: undefined, journal: undefined }));
  return (
    <section
      className="ph-no-capture mt-4 space-y-3"
      data-ke="parent-home-care"
      aria-busy={state.kind === "loading"}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">
          {fr ? "La journée de votre enfant" : "Your child's day"}
        </h2>
        <Link
          to={parentPath}
          search={{ tab: "care" }}
          className="inline-flex min-h-11 min-w-11 items-center rounded-md px-2 text-sm font-medium text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          {fr ? "Ouvrir les soins du jour" : "Open daily care"}
        </Link>
      </div>
      {state.kind === "error" ? (
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-muted" role="alert">
            {fr
              ? "Les nouvelles du jour ne sont pas disponibles. Réessayez ou ouvrez les soins du jour."
              : "Today's care updates couldn't be loaded. Try again or open daily care."}
          </p>
          <Button type="button" variant="secondary" className="mt-3" onClick={onRetry}>
            {fr ? "Réessayer" : "Try again"}
          </Button>
        </div>
      ) : null}
      <ul className="space-y-3">
        {rows.map(({ booking, attendance, journal }) => (
          <li
            key={booking.id}
            className="min-w-0 space-y-2 break-words rounded-xl border border-border bg-surface p-4"
            data-ke="parent-home-care-child"
          >
            <div>
              <h3 className="font-medium">
                {booking.childName || attendance?.childName || (fr ? "Votre enfant" : "Your child")}
              </h3>
              <p className="text-sm text-muted">{booking.daycareName}</p>
            </div>
            <div className="min-h-[12rem] space-y-2">
              {state.kind === "loading" ? (
                <p className="text-sm text-muted" role="status">
                  {fr ? "Recherche des nouvelles du jour…" : "Checking today's care updates…"}
                </p>
              ) : state.kind === "error" ? (
                <p className="text-sm text-muted">
                  {fr
                    ? "Ouvrez les soins du jour pour voir les détails disponibles."
                    : "Open daily care to see available details."}
                </p>
              ) : attendance ? (
                <>
                  <p className="text-xs text-muted">
                    <time dateTime={attendance.localDay}>{careDayLabel(attendance.localDay, attendance.timeZone, fr)}</time>
                  </p>
                  <p className="text-sm" data-ke="parent-home-care-status">
                    {!state.snapshot.attendanceEnabled
                      ? fr
                        ? "Les arrivées et départs confirmés ne sont pas encore offerts."
                        : "Confirmed arrivals and pickups are not available yet."
                      : !attendance.events.length
                        ? t("careNoArrivalConfirmed")
                        : attendance.status === "here"
                          ? copy.here
                          : attendance.status === "picked_up"
                            ? copy.pickedUp
                            : t("careNoArrivalConfirmed")}
                  </p>
                  {state.snapshot.attendanceEnabled && attendance.lastUpdated ? (
                    <p className="text-xs text-muted">
                      {t("careAttendanceUpdated")
                        .replace("{name}", attendance.lastUpdated.name || t("careCentreStaff"))
                        .replace(
                          "{time}",
                          centreClockLabel(
                            attendance.lastUpdated.at,
                            fr ? "fr" : "en",
                            attendance.timeZone,
                          ),
                        )}
                    </p>
                  ) : null}
                  <div>
                    <h4 className="text-sm font-medium">
                      {fr ? "Dernière note du jour · aperçu" : "Latest note today · preview"}
                    </h4>
                    <p
                      className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-muted"
                      data-ke="parent-home-care-note"
                    >
                      {!state.snapshot.journalsEnabled
                        ? fr
                          ? "Le journal du jour n’est pas encore offert."
                          : "Daily notes are not available yet."
                        : journal?.body ||
                          (fr
                            ? "Aucune note pour l’instant aujourd’hui."
                            : "No notes yet today.")}
                    </p>
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted">
                  {fr
                    ? "Les détails du jour ne sont pas disponibles sur ce compte. Ouvrez les soins du jour ou demandez au centre."
                    : "Today's care details are not available on this account. Open daily care or ask the centre."}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * "Today · Mon, Nov 30 · CST": a local day with a short zone label, never the raw
 * ISO day or an IANA zone id.
 */
export function careDayLabel(localDay: string, timeZone: string, fr: boolean, now = new Date()): string {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDay || "");
  if (!parts) return localDay;
  const date = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12));
  const day = new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  let zone = "";
  let today = "";
  try {
    zone = new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { timeZone, timeZoneName: "short" })
      .formatToParts(now)
      .find((part) => part.type === "timeZoneName")?.value || "";
    today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  } catch {
    zone = "";
  }
  const lead = today === localDay ? `${fr ? "Aujourd’hui" : "Today"} · ` : "";
  return `${lead}${day}${zone ? ` · ${zone}` : ""}`;
}
