import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { requestsWaiting, todayKey, toursBookedOn, type TodayLead, type TodayTour } from "@/lib/host-style-today";
import { hasListedHours } from "@/lib/listing-readiness";
import type { Daycare } from "@/lib/types";

/** Arrivals, today's tours, and requests waiting. One primary step: check in. */
export function HostStyleToday({
  locale,
  leads,
  tours,
  listings,
  owner,
  now,
  settled = false,
  children,
}: {
  locale: "en" | "fr";
  leads: readonly TodayLead[];
  tours: readonly TodayTour[];
  listings: readonly Daycare[];
  owner: boolean;
  now?: Date;
  settled?: boolean;
  children?: ReactNode;
}) {
  const fr = locale === "fr";
  const day = todayKey(now);
  const booked = toursBookedOn(tours, day);
  const waiting = requestsWaiting(leads, tours);
  void owner;
  const dateLabel = (now ?? new Date()).toLocaleDateString(fr ? "fr-CA" : "en-CA", { weekday: "long", month: "short", day: "numeric" });
  const hours = listings
    .map((listing) => (fr ? listing.hoursFr || listing.hours : listing.hours))
    .find((value) => hasListedHours(value));
  const confirmed = listings.filter((listing) => listing.availabilityKnown === true);
  const openSpots = confirmed.reduce(
    (sum, listing) => sum + (listing.spotsInfant || 0) + (listing.spotsToddler || 0) + (listing.spotsPreschool || 0),
    0,
  );
  return (
    <section className="w-full min-w-0 space-y-3" data-ke="host-style-today">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{dateLabel}</p>
          <h2 className="font-display text-[clamp(1.6rem,3vw,2rem)] font-extrabold tracking-[-0.03em]">{fr ? "Aujourd'hui" : "Today"}</h2>
        </div>
        {hours ? (
          <p className="inline-flex min-h-11 items-center rounded-full bg-[#e5f6ea] px-3 text-sm font-semibold text-[#146c36]">
            {fr ? "Ouvert" : "Open"} · {hours}
          </p>
        ) : null}
      </div>
      <div data-ke="today-grid">
        <article className="rounded-[1.6rem] bg-gradient-to-br from-[#1A3790] to-[#2B4FD8] px-5 py-5 text-white" data-ke="today-arrivals">
          <p className="font-display text-[clamp(1.35rem,2.4vw,1.85rem)] font-extrabold tracking-[-0.03em]">
            {fr ? "Aucune arrivée enregistrée" : "No arrivals recorded"}
          </p>
          <p className="mt-1 max-w-md text-sm text-white/80">
            {fr ? "Personne n'est en route." : "No one is arriving."}
          </p>
          <a
            href="#provider-check-in"
            className="mt-3 inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-semibold text-[#1A3790] touch-manipulation"
          >
            {fr ? "Faire l'arrivée" : "Check in"}
          </a>
        </article>
        <div className={`grid gap-3 ${confirmed.length ? "grid-cols-3" : "grid-cols-2"}`} data-ke="today-tiles">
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
          {confirmed.length ? (
            <article className="rounded-[1.4rem] bg-[#e5f6ea] px-4 py-4" data-ke="today-spots">
              <p className="font-display text-3xl font-extrabold tabular-nums text-[#146c36]">{openSpots}</p>
              <h3 className="mt-1 font-semibold">{fr ? "Places ouvertes" : "Open spots"}</h3>
            </article>
          ) : null}
        </div>
        <article className="h-full min-w-0 rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-up-next">
          <h3 className="font-display text-lg font-extrabold">{fr ? "À suivre" : "Up next"}</h3>
          {booked.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{fr ? "Aucune visite réservée aujourd'hui." : "No tours booked today."}</p>
          ) : (
            <ul className="mt-2 space-y-2 text-sm">
              {booked.slice(0, 4).map((tour) => (
                <li key={tour.id} className="flex items-center justify-between gap-3 py-2">
                  <p className="font-semibold">{tour.childName || tour.parentName || (fr ? "Visite" : "Tour")}</p>
                  <Link to="/provider" search={{ desk: "tours" }} className="inline-flex min-h-11 items-center rounded-full bg-surface-2 px-3 text-sm font-semibold">
                    {fr ? "Ouvrir" : "Open"}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-1 divide-y divide-border" data-ke="today-timeline">
            <div data-ke="daycare-desk" data-settled={settled ? "1" : "0"}>{children}</div>
          </div>
        </article>
        <article className="h-full min-w-0 rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-rooms">
          <h3 className="font-display text-lg font-extrabold">{fr ? "Salles" : "Rooms"}</h3>
          <p className="mt-2 text-sm text-muted">{fr ? "Aucune salle pour ce centre." : "No rooms for this centre."}</p>
        </article>
      </div>
    </section>
  );
}
