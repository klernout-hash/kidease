import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { requestsWaiting, todayKey, toursBookedOn, type TodayLead, type TodayTour } from "@/lib/host-style-today";
import { hasListedHours } from "@/lib/listing-readiness";
import { standardAgeLabelsForListing } from "@/lib/standard-age-groups";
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
  const roomBands = [
    { en: "Infants", fr: "Nourrissons", spots: (listing: Daycare) => listing.spotsInfant || 0 },
    { en: "Toddlers", fr: "Tout-petits", spots: (listing: Daycare) => listing.spotsToddler || 0 },
    { en: "Preschool", fr: "Préscolaire", spots: (listing: Daycare) => listing.spotsPreschool || 0 },
  ] as const;
  const namedRooms = listings
    .flatMap((listing) => standardAgeLabelsForListing(listing, fr ? "fr" : "en"))
    .filter((label, index, all) => all.indexOf(label) === index);
  const roomCards = roomBands.map((band) => {
    const known = listings.filter((listing) => listing.availabilityKnown === true);
    const count = known.reduce((sum, listing) => sum + band.spots(listing), 0);
    return {
      label: fr ? band.fr : band.en,
      detail: known.length
        ? fr
          ? `${count} ${count === 1 ? "enfant" : "enfants"}`
          : `${count} ${count === 1 ? "child" : "children"}`
        : namedRooms.length
          ? fr
            ? "Aucune salle confirmée."
            : "No room confirmed."
          : fr
            ? "Aucune salle confirmée."
            : "No room confirmed.",
    };
  });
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
          <div className="flex items-center gap-4">
            <div className="relative grid size-24 shrink-0 place-items-center" aria-hidden="true" data-ke="today-arrival-ring">
              <div className="absolute inset-0 rounded-full bg-[conic-gradient(#8ef0b2_0_12%,rgba(255,255,255,0.22)_12%_100%)]" />
              <div className="relative grid size-[4.4rem] place-items-center rounded-full bg-[#1A3790]">
                <span className="font-display text-3xl font-extrabold leading-none">0</span>
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[clamp(1.35rem,2.4vw,1.85rem)] font-extrabold tracking-[-0.03em]">
                {fr ? "Aucune arrivée enregistrée" : "No arrivals recorded"}
              </p>
              <p className="mt-1 text-sm text-white/80">
                {fr ? "Personne n'est en route." : "No one is arriving."}
              </p>
            </div>
          </div>
          <a
            href="#provider-check-in"
            className="mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-white px-4 text-base font-semibold text-[#1A3790] touch-manipulation"
          >
            {fr ? "Faire l'arrivée" : "Check in"}
          </a>
        </article>
        <div className="grid grid-cols-3 gap-3" data-ke="today-tiles">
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
          <article className="rounded-[1.4rem] bg-[#e5f6ea] px-4 py-4" data-ke="today-spots">
            <p className="font-display text-3xl font-extrabold tabular-nums text-[#146c36]">{confirmed.length ? openSpots : 0}</p>
            <h3 className="mt-1 font-semibold">{fr ? "Places ouvertes" : "Open spots"}</h3>
            {confirmed.length ? null : <p className="mt-1 text-sm text-[#146c36]">{fr ? "Pas confirmé." : "Not confirmed."}</p>}
          </article>
        </div>
        <article className="min-w-0 rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-up-next">
          <h3 className="font-display text-lg font-extrabold">{fr ? "À suivre" : "Up next"}</h3>
          {booked.length === 0 ? (
            <p className="mt-2 text-sm text-muted">{fr ? "Aucune visite réservée aujourd'hui." : "No tours booked today."}</p>
          ) : (
            <ul className="mt-2 divide-y divide-border text-sm">
              {booked.slice(0, 4).map((tour) => {
                const slot = tour.preferredTimes?.find((item) => item.time || item.date);
                const who = tour.childName || tour.parentName || (fr ? "Visite" : "Tour");
                return (
                  <li key={tour.id} className="flex items-center gap-3 py-2">
                    <span className="w-14 shrink-0 text-sm font-semibold tabular-nums text-muted">{slot?.time || ""}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{who}</p>
                      <span className="mt-1 inline-flex rounded-full bg-[#efe8ff] px-2 py-0.5 text-xs font-semibold text-[#5b3cc4]">{fr ? "Visite" : "Tour"}</span>
                    </div>
                    <Link to="/provider" search={{ desk: "tours" }} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#eef1ff] px-3 text-sm font-semibold text-[#1A3790]">
                      {fr ? "Ouvrir" : "Open"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-1 divide-y divide-border" data-ke="today-timeline">
            <div data-ke="daycare-desk" data-settled={settled ? "1" : "0"}>{children}</div>
          </div>
        </article>
        <article className="min-w-0 rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-rooms">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-lg font-extrabold">{fr ? "Salles" : "Rooms"}</h3>
            <p className="text-sm font-semibold text-[#1A3790]">{fr ? "Horaire" : "Staff rota"}</p>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 min-[700px]:grid-cols-3">
            {roomCards.map((room) => (
              <div key={room.label} className="rounded-[1.25rem] bg-white p-3 ring-1 ring-border" data-ke="today-room-card">
                <span className="grid size-9 place-items-center rounded-full bg-[#e8eeff] text-sm font-bold text-[#1A3790]" aria-hidden="true">
                  {room.label.slice(0, 1)}
                </span>
                <p className="mt-3 text-sm font-semibold text-fg">{room.label}</p>
                <p className="mt-1 text-sm text-muted">{room.detail}</p>
              </div>
            ))}
          </div>
        </article>
        <article className="rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-arriving">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-lg font-extrabold">{fr ? "Arrivées" : "Arriving now"}</h3>
            <p className="text-sm text-muted">{fr ? "Aucune attendue" : "None expected"}</p>
          </div>
          <ul className="mt-2 divide-y divide-border">
            <li className="py-3 text-sm text-muted">{fr ? "Personne n'est en route." : "No one is arriving."}</li>
          </ul>
        </article>
      </div>
    </section>
  );
}
