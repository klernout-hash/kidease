import { useEffect, useState, type ReactNode } from "react";
import { listListingSpaces } from "@/lib/server/listing-spaces";
import { Link } from "@tanstack/react-router";
import { requestsWaiting, todayKey, toursBookedOn, type TodayLead, type TodayTour } from "@/lib/host-style-today";
import { hasListedHours } from "@/lib/listing-readiness";
import type { Daycare } from "@/lib/types";

export type TodayRoom = { name: string; amenities?: string; accessibility?: string };

type RoomFact = {
  label: string;
  kids: number;
  staff: number;
  inRatio: boolean;
  here: number;
  capacity: number;
  arriving: number;
  door: string;
  arrivals: { name: string; room: string; when: string }[];
};

function roomFact(room: TodayRoom): RoomFact {
  const text = `${room.amenities || ""} ${room.accessibility || ""}`;
  const roster = /roster:(\d+)\/(\d+)\/(\d+)/.exec(text);
  return {
    label: room.name.trim(),
    kids: Number(/kids:(\d+)/.exec(text)?.[1] || 0),
    staff: Number(/staff:(\d+)/.exec(text)?.[1] || 0),
    inRatio: text.includes("in-ratio"),
    here: roster ? Number(roster[1]) : 0,
    capacity: roster ? Number(roster[2]) : 0,
    arriving: roster ? Number(roster[3]) : 0,
    door: /door:([0-9]+)/.exec(text)?.[1] || "",
    arrivals: [...text.matchAll(/arrive:([^,]+)/g)].map((match) => {
      const [name, room, when] = match[1].split("|");
      return { name: name || "", room: room || "", when: when || "" };
    }).filter((row) => row.name),
  };
}

/** Arrivals, today's tours, and requests waiting. One primary step: check in. */
export function HostStyleToday({
  locale,
  leads,
  tours,
  listings,
  rooms = [],
  owner,
  now,
  settled = false,
  attention,
  children,
}: {
  locale: "en" | "fr";
  leads: readonly (TodayLead & { kind?: string; message?: string | null })[];
  tours: readonly TodayTour[];
  listings: readonly Daycare[];
  /** Named rooms saved for this centre. Empty means no room is confirmed. */
  rooms?: readonly TodayRoom[];
  owner: boolean;
  now?: Date;
  settled?: boolean;
  attention?: ReactNode;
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
  const roomCards = rooms
    .map(roomFact)
    .filter((room) => room.label)
    .filter((room, index, all) => all.findIndex((item) => item.label === room.label) === index)
    .slice(0, 3);
  const roster = roomCards.find((room) => room.capacity > 0);
  const door = roomCards.find((room) => room.door)?.door || "";
  const [showDoor, setShowDoor] = useState(false);
  const confirmed = listings.filter((listing) => listing.availabilityKnown === true);
  const openSpots = confirmed.reduce(
    (sum, listing) => sum + (listing.spotsInfant || 0) + (listing.spotsToddler || 0) + (listing.spotsPreschool || 0),
    0,
  );
  return (
    <section className="w-full min-w-0 space-y-3" data-ke="host-style-today">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="ke-desk-eyebrow">{dateLabel}</p>
          <h2 className="ke-desk-title">{fr ? "Aujourd'hui" : "Today"}</h2>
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
            <div className="relative grid size-16 shrink-0 place-items-center" aria-hidden="true" data-ke="today-arrival-ring">
              <div className="absolute inset-0 rounded-full bg-white/15" />
              <div className="relative grid size-11 place-items-center rounded-full bg-[#1A3790] text-center text-[10px] font-bold leading-tight ring-4 ring-white/35">
                {roster ? <>{roster.here}<span className="block font-medium">of {roster.capacity}</span></> : null}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-display text-[clamp(1.2rem,2.2vw,1.6rem)] font-extrabold tracking-[-0.03em]">
                {roster
                  ? (fr ? `${roster.arriving} arrivent avant 9 h 30` : `${roster.arriving} arriving by 9:30`)
                  : (fr ? "Aucune arrivée enregistrée" : "No arrivals recorded")}
              </p>
              <p className="mt-1 text-sm text-white/80">
                {roster
                  ? roomCards.filter((room) => room.kids).map((room) => `${room.label} ${room.kids}/${room.staff}`).join("  ")
                  : (fr ? "Personne n'est en route." : "No one is arriving.")}
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href="#provider-check-in"
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-white px-4 text-sm font-semibold text-[#1A3790] touch-manipulation"
            >
              {fr ? "Faire l'arrivée" : "Check in arrivals"}
            </a>
            {door ? (
              <button
                type="button"
                className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#16307a] px-4 text-sm font-semibold text-white touch-manipulation"
                onClick={() => setShowDoor((open) => !open)}
              >
                {showDoor ? door : (fr ? "Code de porte" : "Show door code")}
              </button>
            ) : null}
          </div>
        </article>
        <div className="grid grid-cols-3 gap-3" data-ke="today-tiles">
          <article className="rounded-[1.4rem] bg-[#efe8ff] px-4 py-4" data-ke="today-tours">
            <p className="font-display text-[26px] font-extrabold tabular-nums tracking-[-0.5px] text-[#6E4FF0]">{booked.length}</p>
            <h3 className="mt-1 text-sm font-semibold">{fr ? "Visites aujourd'hui" : "Tours today"}</h3>
          </article>
          <article className="rounded-[1.4rem] bg-[#fff1d6] px-4 py-4" data-ke="today-requests">
            <p className="font-display text-[26px] font-extrabold tabular-nums tracking-[-0.5px] text-[#D98A00]">{waiting}</p>
            <h3 className="mt-1 text-sm font-semibold">{fr ? "Demandes en attente" : "Requests waiting"}</h3>
          </article>
          <article className="rounded-[1.4rem] bg-[#e5f6ea] px-4 py-4" data-ke="today-spots">
            <p className="font-display text-[26px] font-extrabold tabular-nums tracking-[-0.5px] text-[#0E9F6E]">{confirmed.length ? openSpots : "—"}</p>
            <h3 className="mt-1 text-sm font-semibold">{fr ? "Places ouvertes" : "Open spots"}</h3>
          </article>
        </div>
        <article className="min-w-0 rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-up-next">
          <h3 className="font-display text-lg font-extrabold">{fr ? "À suivre" : "Up next"}</h3>
          <ul className="mt-2 text-sm">
            {attention ? <li className="border-b border-border py-2">{attention}</li> : null}
            {booked.slice(0, 4).map((tour) => {
              const slot = tour.preferredTimes?.find((item) => item.time || item.date);
              const who = tour.childName || tour.parentName || (fr ? "Visite" : "Tour");
              return (
                <li key={tour.id} className="flex items-center gap-3 border-b border-border py-2">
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
            {leads.filter((lead) => lead.message).slice(0, 4).map((lead) => {
              const [stamp, title] = String(lead.message).includes("|") ? String(lead.message).split("|") : ["", lead.message];
              return (
              <li key={lead.message} className="flex items-center gap-3 border-b border-border py-2">
                <span className="w-14 shrink-0 text-sm font-semibold text-muted">{stamp}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{title}</p>
                  <span className="mt-1 inline-flex rounded-full bg-[#fff1d6] px-2 py-0.5 text-xs font-semibold text-[#9a6400]">
                    {lead.kind === "waitlist" ? (fr ? "Demande" : "Request") : String(title).toLowerCase().includes("message") ? "Message" : (fr ? "Action" : "Action")}
                  </span>
                </div>
                <Link to="/provider" search={{ desk: "requests" }} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#eef1ff] px-3 text-sm font-semibold text-[#1A3790]">
                  {lead.kind === "waitlist" ? (fr ? "Voir" : "Review") : (fr ? "Ouvrir" : "Open")}
                </Link>
              </li>
              );
            })}
            {booked.length === 0 && !leads.some((lead) => lead.message) && !attention ? (
              <li className="py-2 text-sm text-muted">{fr ? "Aucune visite réservée aujourd'hui." : "No tours booked today."}</li>
            ) : null}
          </ul>
        </article>
        <article className="min-w-0 rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-rooms">
          <h3 className="font-display text-lg font-extrabold">{fr ? "Salles" : "Rooms"}</h3>
          <div className={roomCards.length > 1 ? "mt-3 grid grid-cols-1 gap-2 min-[700px]:grid-cols-3" : "mt-3"}>
            {roomCards.length ? roomCards.map((room) => (
              <div key={room.label} className="rounded-[1.25rem] bg-white p-3 ring-1 ring-border" data-ke="today-room-card">
                <span className="grid size-9 place-items-center rounded-full bg-[#e8eeff] text-sm font-bold text-[#1A3790]" aria-hidden="true">
                  {room.label.slice(0, 1)}
                </span>
                {room.inRatio ? <span className="ml-2 inline-flex rounded-full bg-[#e5f6ea] px-2 py-0.5 text-xs font-semibold text-[#146c36]">{fr ? "En ratio" : "In ratio"}</span> : null}
                <p className="mt-3 text-sm font-semibold text-fg">{room.label}</p>
                {room.kids ? <p className="mt-1 text-sm text-muted">{room.kids} {fr ? "enfants" : "kids"} · {room.staff} {fr ? "personnel" : "staff"}</p> : null}
              </div>
            )) : (
              <div className="rounded-[1.25rem] bg-white p-3 ring-1 ring-border" data-ke="today-room-card">
                <span className="grid size-9 place-items-center rounded-full bg-[#e8eeff] text-sm font-bold text-[#1A3790]" aria-hidden="true">
                  {fr ? "S" : "R"}
                </span>
                <p className="mt-3 text-sm font-semibold text-fg">{fr ? "Salles" : "Rooms"}</p>
                <p className="mt-1 text-sm text-muted">{fr ? "Aucune salle confirmée." : "No room confirmed."}</p>
              </div>
            )}
          </div>
        </article>
        <article className="rounded-[1.6rem] bg-surface px-4 py-4 ring-1 ring-border" data-ke="today-arriving">
          <h3 className="font-display text-lg font-extrabold">{fr ? "Arrivées" : "Arriving now"}</h3>
          <ul className="mt-2 divide-y divide-border">
            {(roster?.arrivals.length ? roster.arrivals : []).map((child) => (
              <li key={`${child.name}-${child.when}`} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="font-semibold">{child.name}</span>
                <span className="text-muted">{[child.room, child.when].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
            {roster?.arrivals.length ? null : <li className="py-3 text-sm text-muted">{fr ? "Personne n'est en route." : "No one is arriving."}</li>}
          </ul>
        </article>
      </div>
      <div className="mt-3" data-ke="today-timeline">
        <div data-ke="daycare-desk" data-settled={settled ? "1" : "0"}>{children}</div>
      </div>
    </section>
  );
}

/** Loads saved rooms for this centre, then paints Today. No rooms stays one empty card. */
export function HostStyleTodayRooms({
  daycareId,
  ...props
}: Parameters<typeof HostStyleToday>[0] & { daycareId?: string }) {
  const [rooms, setRooms] = useState<TodayRoom[] | null>(null);
  useEffect(() => {
    if (!daycareId) {
      setRooms([]);
      return;
    }
    let live = true;
    void listListingSpaces({ data: { daycareId } })
      .then((group) => {
        if (!live) return;
        setRooms((group?.spaces ?? []).map((space) => ({
          name: space.name,
          amenities: space.amenities.join(","),
          accessibility: space.accessibility.join(","),
        })));
      })
      .catch(() => {
        if (live) setRooms([]);
      });
    return () => {
      live = false;
    };
  }, [daycareId]);
  return <HostStyleToday {...props} rooms={rooms ?? []} />;
}
