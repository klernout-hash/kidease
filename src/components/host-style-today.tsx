import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { finishListingCopy, requestsWaiting, todayKey, toursBookedOn, type TodayLead, type TodayTour } from "@/lib/host-style-today";
import { listingCompleteness } from "@/lib/listing-readiness";
import type { Daycare } from "@/lib/types";

/** Arrivals, today's tours, and requests waiting. One primary step: open requests when any are waiting. */
export function HostStyleToday({
  locale,
  leads,
  tours,
  listings,
  owner,
  now,
  children,
}: {
  locale: "en" | "fr";
  leads: readonly TodayLead[];
  tours: readonly TodayTour[];
  listings: readonly Daycare[];
  owner: boolean;
  now?: Date;
  children?: ReactNode;
}) {
  const fr = locale === "fr";
  const day = todayKey(now);
  const booked = toursBookedOn(tours, day);
  const waiting = requestsWaiting(leads, tours);
  const missing = listings[0] ? listingCompleteness(listings[0]).missing.length : 0;
  const finish = owner ? finishListingCopy(locale, missing) : null;
  const dateLabel = (now ?? new Date()).toLocaleDateString(fr ? "fr-CA" : "en-CA", { weekday: "long", month: "short", day: "numeric" });
  return (
    <section className="space-y-3" data-ke="host-style-today">
      <div>
        <p className="text-sm text-muted">{dateLabel}</p>
        <h2 className="font-display text-[clamp(1.6rem,3vw,2rem)] font-extrabold tracking-[-0.03em]">{fr ? "Aujourd'hui" : "Today"}</h2>
      </div>
      <div className="grid gap-3 min-[900px]:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]">
        <div className="space-y-3">
          <article className="rounded-[1.6rem] bg-[#1A3790] px-5 py-5 text-white" data-ke="today-arrivals">
            <p className="font-display text-2xl font-extrabold tracking-[-0.03em]">
              {fr ? "Aucune arrivée enregistrée" : "No arrivals recorded"}
            </p>
            <p className="mt-1 text-sm text-white/80">
              {fr ? "Personne n'est en route." : "No one is arriving."}
            </p>
            <a
              href="#provider-check-in"
              className="mt-3 inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-semibold text-[#1A3790] touch-manipulation"
            >
              {fr ? "Faire l'arrivée" : "Check in"}
            </a>
          </article>
          <div className="grid grid-cols-2 gap-3">
            <article className="rounded-[1.4rem] bg-[#efe8ff] px-4 py-4" data-ke="today-tours">
              <p className="font-display text-3xl font-extrabold tabular-nums text-[#5b3cc4]">{booked.length}</p>
              <h3 className="mt-1 font-semibold">{fr ? "Visites aujourd'hui" : "Tours today"}</h3>
            </article>
            <article className="rounded-[1.4rem] bg-[#fff1d6] px-4 py-4" data-ke="today-requests">
              <p className="font-display text-3xl font-extrabold tabular-nums text-[#9a6400]">{waiting}</p>
              <h3 className="mt-1 font-semibold">{fr ? "Demandes en attente" : "Requests waiting"}</h3>
              {waiting > 0 ? (
                <Link
                  to="/provider"
                  search={{ desk: "requests" }}
                  className="mt-2 inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-fg touch-manipulation"
                >
                  {fr ? "Ouvrir les demandes" : "Open requests"}
                </Link>
              ) : (
                <p className="mt-1 text-sm text-[#6b5420]">{fr ? "Rien n'attend." : "Nothing is waiting."}</p>
              )}
            </article>
          </div>
          {finish ? (
            <details className="rounded-[1.4rem] bg-surface px-4 py-3 text-sm ring-1 ring-border" data-ke="finish-listing">
              <summary className="flex min-h-11 cursor-pointer items-center font-medium">{finish.title}</summary>
              <p className="mt-2 text-muted">{finish.body}</p>
              <Link to="/provider" search={{ desk: "listings" }} className="mt-2 inline-flex min-h-11 items-center font-medium text-primary">
                {fr ? "Ouvrir la fiche" : "Open the listing"}
              </Link>
            </details>
          ) : null}
        </div>
        <div className="space-y-3">
          <article className="rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-up-next">
            <h3 className="font-display text-lg font-extrabold">{fr ? "À suivre" : "Up next"}</h3>
            {booked.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{fr ? "Aucune visite réservée aujourd'hui." : "No tours booked today."}</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm">
                {booked.slice(0, 4).map((tour) => (
                  <li key={tour.id} className="font-semibold">{tour.childName || tour.parentName || (fr ? "Visite" : "Tour")}</li>
                ))}
              </ul>
            )}
          </article>
          <article className="rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-rooms">
            <h3 className="font-display text-lg font-extrabold">{fr ? "Salles" : "Rooms"}</h3>
            <p className="mt-2 text-sm text-muted">{fr ? "Aucune salle pour ce centre." : "No rooms for this centre."}</p>
          </article>
          {children}
        </div>
      </div>
    </section>
  );
}
