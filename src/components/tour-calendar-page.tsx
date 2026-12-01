import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";
import { FirstRunExample } from "@/components/first-run";
import { TourCountSummary } from "@/components/tour-count-summary";
import {
  eventsFromTours,
  eventsOnDay,
  monthCells,
  tourCalendarDayLabel,
  tourReminderPlan,
  type CalendarEvent,
} from "@/lib/desk-features";
import { buildTourIcs } from "@/lib/tour-ics";
import { loadDeskFeatureFlags } from "@/lib/server/desk-features";
import { parentTourCounts, selectParentTours } from "@/lib/parent-request-rows";
import { listTourRequests } from "@/lib/server/tours";
import { saveTourVisitReminder } from "@/lib/server/tour-calendar";
import { summarizeTourCounts, tourCountLine } from "@/lib/tour-counts";
import type { TourRequest } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";

const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAYS_FR = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

function downloadIcs(event: CalendarEvent) {
  const start = new Date(event.startAt);
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  const text = buildTourIcs({
    uid: event.tourId,
    title: `Tour: ${event.title}`,
    start,
    end,
    location: event.location,
    description: "KidEase visit. This file does not email anyone.",
  });
  const blob = new Blob([text], { type: "text/calendar" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "kidease-tour.ics";
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Parent page, and the daycare tour desk when the flag is on.
 * When the flag is off, parents see a way home. Daycares see nothing extra.
 */
export function TourCalendarPage({ audience }: { audience: "parent" | "provider" }) {
  const { locale } = useCopy();
  const fr = locale === "fr";
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [tours, setTours] = useState<TourRequest[]>([]);
  const [toursReady, setToursReady] = useState(false);
  const [cursor, setCursor] = useState(() => new Date());
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadDeskFeatureFlags()
      .then((flags) => setEnabled(flags.tourCalendar))
      .catch(() => setEnabled(false));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void listTourRequests({ data: { desk: audience === "provider" ? "centre" : "parent" } })
      .then((rows) => {
        setTours(rows);
        if (audience === "parent") {
          // Same selector as parent home: past visits drop off.
          const selection = selectParentTours(rows, new Date());
          setEvents(eventsFromTours([...selection.upcoming, ...selection.needsReply]));
        } else {
          setEvents(eventsFromTours(rows));
        }
        setToursReady(true);
      })
      .catch(() => {
        setTours([]);
        setEvents([]);
        setToursReady(true);
      });
  }, [audience, enabled]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth() + 1;
  const cells = useMemo(() => monthCells(year, month), [year, month]);
  const day = picked || "";
  const dayEvents = eventsOnDay(events, day);
  const selected = dayEvents[0] ?? null;

  if (enabled === null) {
    return audience === "provider" ? null : <p className="text-sm text-muted">{fr ? "Ouverture du calendrier." : "Opening the calendar."}</p>;
  }
  if (!enabled) {
    if (audience === "provider") return null;
    return (
      <section data-ke="tour-calendar-off">
        <p className="text-sm font-semibold text-primary">KidEase</p>
        <h1 className="mt-2 font-display text-3xl">{fr ? "Calendrier des visites" : "Tour calendar"}</h1>
        <p className="mt-3 text-base">
          {fr
            ? "KidEase montre les heures de visite qu’une garderie a publiées."
            : "KidEase shows the visit times a daycare has posted."}
        </p>
        <p className="mt-2 text-sm text-muted">{fr ? "Cette étape est éteinte. Aucun courriel n’est envoyé." : "This step is off. No email is sent."}</p>
        <div className="mt-6">
          <Button asChild>
            <Link to="/">{fr ? "Accueil" : "Go home"}</Link>
          </Button>
        </div>
      </section>
    );
  }

  const title = fr ? "Calendrier des visites" : "Tour calendar";
  const monthLabel = cursor.toLocaleDateString(fr ? "fr-CA" : "en-CA", { month: "long", year: "numeric" });
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  const upcoming = [...events]
    .filter((event) => event.startAt.slice(0, 10) >= today)
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .filter((event, index, all) => all.findIndex((item) => item.tourId === event.tourId) === index)
    .slice(0, 6);

  async function remind() {
    if (!selected) return;
    const plan = tourReminderPlan(selected.startAt);
    if (!plan.ok) {
      toast.error(fr ? "C’est trop proche pour un rappel." : "That visit is too soon for a reminder.");
      return;
    }
    setBusy(true);
    try {
      const saved = await saveTourVisitReminder({
        data: { tourId: selected.tourId, centre: selected.title, startAt: selected.startAt },
      });
      if (!saved.ok) {
        toast.error(fr ? "Le rappel n’est pas ouvert." : "Reminders are not open.");
        return;
      }
      toast.success(fr ? "Rappel enregistré dans vos avis. Aucun courriel." : "Reminder saved in your notices. No email.");
    } catch {
      toast.error(fr ? "Ouvrez une session pour continuer." : "Sign in to continue.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section data-ke="tour-calendar" data-tour="provider-tours" className="space-y-4">
      <div>
        <h1 className="font-display text-3xl" data-tour="provider-tours-title">{title}</h1>
        <p className="mt-2 text-base text-muted">
          {fr
            ? "Vos visites à venir. Les rappels restent dans vos avis."
            : "Your upcoming visits. Reminders stay in your notices."}
        </p>
        {toursReady ? (
          <div className="mt-4">
            <TourCountSummary
              counts={
                audience === "parent"
                  ? parentTourCounts(selectParentTours(tours, now))
                  : summarizeTourCounts({ requests: tours.map((tour) => ({ status: tour.status, kind: "tour" })) })
              }
              locale={locale}
            />
          </div>
        ) : null}
      </div>
      {toursReady ? (
        upcoming.length ? (
          <section data-ke="tour-upcoming" aria-labelledby="tour-upcoming-title" className="rounded-[22px] bg-white px-4 py-3 shadow-[var(--desk-shadow)]">
            <h2 id="tour-upcoming-title" className="font-display text-lg font-extrabold">{fr ? "Visites à venir" : "Upcoming tours"}</h2>
            <ul className="mt-1">
              {upcoming.map((event) => {
                const confirmed = event.status === "accepted";
                return (
                  <li key={event.id} className="flex items-center gap-3 border-t border-[#E7EBF4] py-2.5 first:border-t-0" data-ke="tour-upcoming-row">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-bold">{event.title}</span>
                      <span className="block text-[13px] text-muted">{upcomingWhen(event.startAt, fr)}</span>
                    </span>
                    <span
                      data-status={confirmed ? "good" : "wait"}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-bold ${confirmed ? "bg-[#E2F7EE] text-[#0E9F6E]" : "bg-[#FFF3D6] text-[#B26F00]"}`}
                    >
                      <span aria-hidden="true">{confirmed ? "✓" : "•"}</span>
                      {confirmed ? (fr ? "Confirmée" : "Confirmed") : fr ? "En attente de réponse" : "Waiting for reply"}
                    </span>
                    {audience === "provider" ? (
                      <Link
                        to="/provider"
                        search={{ desk: "requests" }}
                        data-ke="tour-upcoming-open"
                        className={`inline-flex min-h-11 shrink-0 items-center rounded-full px-3.5 text-[13.5px] font-bold ${confirmed ? "bg-[#EBF0FF] text-[#2B4FD8]" : "bg-[#1A3790] text-white"}`}
                      >
                        {confirmed ? (fr ? "Ouvrir" : "Open") : fr ? "Répondre" : "Reply"}
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : audience === "provider" ? null : (
          <EmptyState
            title={fr ? "Aucune visite prévue" : "No tours booked yet"}
            body={fr ? "Choisissez une garderie et demandez une visite. Elle apparaîtra ici." : "Pick a daycare and ask for a visit. It shows up here."}
            action={fr ? "Trouver un centre à visiter" : "Find a centre to tour"}
            actionTo="/search"
          />
        )
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl capitalize">{monthLabel}</h2>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => setCursor(new Date(year, month - 2, 1))}>
            {fr ? "Mois précédent" : "Previous month"}
          </Button>
          <Button type="button" variant="secondary" className="min-h-11" onClick={() => setCursor(new Date(year, month, 1))}>
            {fr ? "Mois suivant" : "Next month"}
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {(fr ? WEEKDAYS_FR : WEEKDAYS_EN).map((label) => (
          <div key={label} className="py-1">{label}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => {
          const dayEvents = eventsOnDay(events, cell.day);
          const count = dayEvents.length;
          const on = cell.day === picked;
          const dayCounts = summarizeTourCounts({
            requests: [...new Map(dayEvents.map((event) => [event.tourId, event.status])).entries()].map(([, status]) => ({
              status,
              kind: "tour" as const,
            })),
          });
          return (
            <button
              key={cell.day}
              type="button"
              aria-label={`${tourCalendarDayLabel(cell.day, count, locale)}. ${tourCountLine(dayCounts, locale)}`}
              aria-pressed={on}
              aria-current={cell.day === today ? "date" : undefined}
              className={`min-h-11 rounded-lg text-sm ${cell.inMonth ? "text-fg" : "text-subtle"} ${on ? "bg-primary text-primary-fg" : "bg-surface ring-1 ring-border"}`}
              onClick={() => setPicked(cell.day)}
            >
              {Number(cell.day.slice(-2))}
              {count ? <span aria-hidden="true" className="mx-auto mt-0.5 block h-1.5 w-1.5 rounded-full bg-current" /> : null}
            </button>
          );
        })}
      </div>
      {events.length === 0 ? (
        audience === "provider" ? (
          <div>
            <p className="text-sm text-muted">{fr ? "Aucune visite ouverte." : "No open visit."}</p>
            <FirstRunExample id="provider-tours" />
          </div>
        ) : null
      ) : (
        <div className="rounded-2xl bg-surface p-4 ring-1 ring-border">
          <h2 className="font-display text-xl">{picked ? picked : fr ? "Choisissez un jour" : "Pick a day"}</h2>
          {dayEvents.length === 0 ? <p className="mt-2 text-sm text-muted">{fr ? "Rien ce jour-là." : "Nothing on this day."}</p> : null}
          <ul className="mt-2 space-y-2">
            {dayEvents.map((event) => (
              <li key={event.id} className="text-sm">
                <p className="font-medium">{event.title}</p>
                <p className="text-muted">{event.startAt.slice(11, 16)}</p>
                <button type="button" className="mt-1 inline-flex min-h-11 items-center text-sm font-medium text-primary" onClick={() => downloadIcs(event)}>
                  {fr ? "Télécharger le fichier calendrier" : "Download the calendar file"}
                </button>
              </li>
            ))}
          </ul>
          <Button type="button" className="mt-4" variant={audience === "provider" ? "secondary" : "primary"} disabled={!selected || busy} onClick={() => void remind()}>
            {fr ? "Enregistrer un rappel" : "Save a reminder"}
          </Button>
        </div>
      )}
    </section>
  );
}

/** "Tue, Dec 1 · 10:00": the visit's own local wall time, as the centre posted it. */
function upcomingWhen(startAt: string, fr: boolean): string {
  const day = startAt.slice(0, 10);
  const time = startAt.slice(11, 16);
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parts) return time;
  const date = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]), 12));
  const label = new Intl.DateTimeFormat(fr ? "fr-CA" : "en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(date);
  return time ? `${label} · ${time}` : label;
}
