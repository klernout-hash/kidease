import { useEffect, useState, type ReactNode } from "react";
import { dedupedQuery } from "@/lib/fn-query";
import { LISTING_SPACES_SHARE_MS } from "@/lib/centre-desk-reads";
import { Baby, CalendarCheck, Check, GraduationCap, Mail, Smile, Sparkles, UserCheck } from "lucide-react";
import { listListingSpaces } from "@/lib/server/listing-spaces";
import { Link } from "@tanstack/react-router";
import { DeskHeader, StatusChip } from "@/components/desk-kit";
import { DeviceDate } from "@/components/device-date";
import { confirmedOpenSpots, confirmedOpenSpotsTotal, requestsWaiting, todayKey, toursBookedOn, upNextLeadState, type TodayLead, type TodayTour } from "@/lib/host-style-today";
import { hasListedHours } from "@/lib/listing-readiness";
import type { Daycare } from "@/lib/types";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";

export type TodayRoom = { name: string; amenities?: string; accessibility?: string };

type RoomFact = {
  label: string;
  kids: number;
  staff: number;
  cap: number;
  inRatio: boolean;
  here: number;
  capacity: number;
  arriving: number;
  door: string;
  arrivals: { name: string; room: string; when: string }[];
};

const ROOM_ICONS = [Baby, Smile, GraduationCap];
const ROOM_TONES = [
  "bg-[#E1F3FC] text-[#0A6699]",
  "bg-[#EFEAFF] text-[#5A3BD6]",
  "bg-[#FFF3D6] text-[#8A5A00]",
];
const ARRIVE_TONES = ["ke-av-2", "ke-av-5", "ke-av-3", "ke-av-4"];

function minutesOf(stamp: string): number {
  const match = /(\d{1,2}):(\d{2})/.exec(stamp);
  if (!match) return 24 * 60;
  let hour = Number(match[1]);
  // Morning stamps under 8 are afternoon on this desk (1:00 is 1 PM).
  if (hour > 0 && hour < 8) hour += 12;
  return hour * 60 + Number(match[2]);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "•";
}

function roomFact(room: TodayRoom): RoomFact {
  const text = `${room.amenities || ""} ${room.accessibility || ""}`;
  const roster = /roster:(\d+)\/(\d+)\/(\d+)/.exec(text);
  return {
    label: room.name.trim(),
    kids: Number(/kids:(\d+)/.exec(text)?.[1] || 0),
    staff: Number(/staff:(\d+)/.exec(text)?.[1] || 0),
    cap: Number(/cap:(\d+)/.exec(text)?.[1] || 0),
    inRatio: text.includes("in-ratio"),
    here: roster ? Number(roster[1]) : 0,
    capacity: roster ? Number(roster[2]) : 0,
    arriving: roster ? Number(roster[3]) : 0,
    door: /door:([0-9]+)/.exec(text)?.[1] || "",
    arrivals: [...text.matchAll(/arrive:([^,]+)/g)].map((match) => {
      const [name, roomName, when] = match[1].split("|");
      return { name: name || "", room: roomName || "", when: when || "" };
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
  headerAction,
  greetingName,
  children,
}: {
  locale: "en" | "fr";
  leads: readonly (TodayLead & { kind?: string; message?: string | null; createdAt?: string | null })[];
  tours: readonly TodayTour[];
  listings: readonly Daycare[];
  /** Named rooms saved for this centre. Empty means no room is confirmed. */
  rooms?: readonly TodayRoom[];
  owner: boolean;
  now?: Date;
  settled?: boolean;
  attention?: ReactNode;
  /** A small link beside the title (View your centre page), not a line above the date. */
  headerAction?: ReactNode;
  /** The owner's first name from the account, for "Good morning, {name}". Empty: date only. */
  greetingName?: string;
  children?: ReactNode;
}) {
  const fr = locale === "fr";
  // Dates follow the language on screen (de, ar …), not only English or French.
  const dateLocale = intlLocale(useCopy().locale);
  const day = todayKey(now);
  const booked = toursBookedOn(tours, day);
  const waiting = requestsWaiting(leads, tours);
  void owner;
  // Never formatted straight into the header: see DeviceDate (server day and wording can differ from the device's).
  const dateLabel = <DeviceDate locale={dateLocale} options={{ weekday: "long", month: "short", day: "numeric" }} now={now} />;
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
  const staffOn = roomCards.reduce((sum, room) => sum + room.staff, 0);
  const allRatio = roomCards.length > 0 && roomCards.every((room) => room.inRatio);
  const ring = roster && roster.capacity > 0 ? Math.round((roster.here / roster.capacity) * 100) : 0;
  const [showDoor, setShowDoor] = useState(false);
  // Time of day comes from this device's clock after mount, so the server's UTC
  // hour never paints the wrong greeting.
  const [dayPart, setDayPart] = useState<"" | "morning" | "afternoon" | "evening">("");
  useEffect(() => {
    const hour = new Date().getHours();
    setDayPart(hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening");
  }, []);
  const greeting = greetingName && dayPart
    ? (fr
      ? `${dayPart === "evening" ? "Bonsoir" : "Bonjour"}, ${greetingName}`
      : `Good ${dayPart}, ${greetingName}`)
    : "";
  // Same source as the Listings checklist ("Set open spots by age"): counted only
  // when a centre confirmed its availability. One centre on screen (one picked, or
  // the owner has one): that centre. Several on screen: the total of those that
  // confirmed. Reading only the first of several showed a dash while others had spots.
  const focusListing = listings.length === 1 ? listings[0] : null;
  const openSpotCount = focusListing ? confirmedOpenSpots(focusListing) : confirmedOpenSpotsTotal(listings);
  const nextItems = [
    ...booked.map((tour) => {
      const slot = tour.preferredTimes?.find((item) => item.time || item.date);
      const who = tour.childName || tour.parentName || (fr ? "Visite" : "Tour");
      const time = slot?.time || "";
      return {
        key: tour.id,
        time,
        minutes: minutesOf(time),
        title: who.toLowerCase().includes("tour") ? who : `${fr ? "Visite" : "Tour"} · ${who}`,
        tag: fr ? "Visite" : "Tour",
        tone: "bg-[#EFEAFF] text-[#5A3BD6]",
        desk: "tours" as const,
        action: fr ? "Ouvrir" : "Open",
        primary: false,
      };
    }),
    ...leads.filter((lead) => lead.message).map((lead, index) => {
      const [stamp, title] = String(lead.message).includes("|") ? String(lead.message).split("|") : ["", String(lead.message)];
      const message = String(title).toLowerCase().includes("message");
      const request = lead.kind === "waitlist";
      // A licence or document task is an upload: the one act-now step in the list.
      const upload = !request && !message && /licen|document|certif|permis|renouvel/i.test(String(title || ""));
      const overdue = upNextLeadState(lead, day) === "overdue";
      const createdLabel = overdue && lead.createdAt
        ? new Date(lead.createdAt).toLocaleDateString(dateLocale, { month: "short", day: "numeric" })
        : "";
      return {
        key: `${lead.message}-${index}`,
        time: overdue ? createdLabel : stamp,
        // Overdue rows lead the list; then today's rows by time.
        minutes: overdue ? -1 : minutesOf(stamp),
        title: title || "",
        tag: overdue
          ? (fr ? "En retard" : "Overdue")
          : request ? (fr ? "Demande" : "Request") : message ? "Message" : (fr ? "Action" : "Action"),
        tone: overdue
          ? "bg-[#FFEBE5] text-[#B33A22]"
          : request ? "bg-[#FFF3D6] text-[#8A5A00]" : message ? "bg-[#E1F3FC] text-[#0A6699]" : "bg-[#FFEBE5] text-[#B33A22]",
        desk: upload ? ("documents" as const) : ("requests" as const),
        action: request
          ? (fr ? "Voir" : "Review")
          : message
            ? (fr ? "Répondre" : "Reply")
            : upload
              ? (fr ? "Téléverser" : "Upload")
              : (fr ? "Ouvrir" : "Open"),
        primary: upload,
      };
    }),
  ].sort((a, b) => a.minutes - b.minutes).slice(0, 6);
  return (
    <section className="w-full min-w-0 space-y-3" data-ke="host-style-today">
      <DeskHeader
        as="h2"
        className="flex-wrap"
        eyebrow={greeting ? <><span data-ke="today-greeting">{greeting}</span> · {dateLabel}</> : dateLabel}
        title={fr ? "Aujourd'hui" : "Today"}
        action={
        <div className="flex flex-wrap items-center gap-2" data-ke="today-header-actions">
          {headerAction}
          {hours ? (
            <p className="inline-flex min-h-11 items-center rounded-full bg-[#e5f6ea] px-3 text-sm font-semibold text-[#146c36]">
              {fr ? "Ouvert" : "Open"} · {hours}
            </p>
          ) : null}
        </div>
        }
      />
      {attention ? (
        <div data-ke="today-attention" className="rounded-[18px] bg-white px-3 py-2 shadow-[var(--desk-shadow)] dark:bg-[#1c2538]">
          {attention}
        </div>
      ) : null}
      <div data-ke="today-grid">
        <article className="ke-today-hero text-white" data-ke="today-arrivals">
          <div className="flex items-center gap-4">
            <div
              className="ke-today-ring shrink-0"
              aria-hidden="true"
              data-ke="today-arrival-ring"
              style={{ background: roster ? `conic-gradient(#7CF0C4 0 ${ring}%, rgba(255,255,255,.18) ${ring}% 100%)` : "rgba(255,255,255,.18)" }}
            >
              <div className="ke-today-ring-core">
                {roster ? (
                  <>
                    <div className="text-[27px] font-extrabold leading-none">{roster.here}</div>
                    <div className="text-[11px] font-semibold text-white/85">{fr ? `sur ${roster.capacity}` : `of ${roster.capacity} here`}</div>
                  </>
                ) : (
                  <>
                    <div className="text-[27px] font-extrabold leading-none" data-ke="today-ring-zero">0</div>
                    <div className="text-[11px] font-semibold text-white/85">{fr ? "présents" : "here"}</div>
                  </>
                )}
              </div>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[20px] font-extrabold leading-tight">
                {roster
                  ? (fr ? `${roster.arriving} arrivent avant 9 h 30` : `${roster.arriving} arriving by 9:30`)
                  : (fr ? "Aucune arrivée pour l’instant" : "No arrivals yet")}
              </p>
              {roster ? (
                <p className="mt-1 text-[13px] font-medium text-white/80">
                  {allRatio && staffOn
                    ? (fr ? `Toutes les salles en ratio · ${staffOn} au travail` : `All rooms in ratio · ${staffOn} staff on shift`)
                    : (fr ? "Personne n'est en route." : "No one is arriving.")}
                </p>
              ) : null}
              {roomCards.some((room) => room.cap > 0) ? (
                <div className="mt-3.5 flex flex-wrap gap-x-4 gap-y-2.5" data-ke="today-room-bars">
                  {roomCards.filter((room) => room.cap > 0).map((room) => (
                    <div key={room.label} className="min-w-0 flex-1">
                      <div className="flex justify-between gap-2 text-[11.5px] font-bold text-white/90">
                        <span className="min-w-0 truncate">{room.label}</span>
                        <span>{room.kids}/{room.cap}</span>
                      </div>
                      <div className="mt-1.5 h-2 overflow-hidden rounded bg-white/20">
                        <div className="h-full rounded bg-[#7CF0C4]" style={{ width: `${Math.min(100, Math.round((room.kids / room.cap) * 1000) / 10)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="mt-[18px] flex flex-wrap gap-2.5" data-ke="today-hero-actions">
            <a href="#provider-check-in" className="ke-today-hero-btn ke-today-hero-btn-white">
              <UserCheck className="size-[19px]" aria-hidden="true" />
              {fr ? "Faire l'arrivée" : "Check in arrivals"}
            </a>
            {door ? (
              <button type="button" className="ke-today-hero-btn ke-today-hero-btn-glass" onClick={() => setShowDoor((open) => !open)}>
                {showDoor ? door : (fr ? "Code de porte" : "Show door code")}
              </button>
            ) : null}
          </div>
        </article>
        <div className="grid grid-cols-3 gap-3" data-ke="today-tiles">
          <article className="ke-today-tile bg-[#EFEAFF]" data-ke="today-tours">
            <div className="flex items-start justify-between">
              <p className="font-display text-[26px] font-extrabold tabular-nums tracking-[-0.5px] text-[#5A3BD6]">{booked.length}</p>
              <CalendarCheck className="size-5 text-[#5A3BD6]" aria-hidden="true" />
            </div>
            <h3 className="mt-0.5 text-[13px] font-bold text-[#4B5675]">{fr ? "Visites aujourd'hui" : "Tours today"}</h3>
          </article>
          <article className="ke-today-tile bg-[#FFF3D6]" data-ke="today-requests">
            <div className="flex items-start justify-between">
              <p className="font-display text-[26px] font-extrabold tabular-nums tracking-[-0.5px] text-[#8A5A00]">{waiting}</p>
              <Mail className="size-5 text-[#8A5A00]" aria-hidden="true" />
            </div>
            <h3 className="mt-0.5 text-[13px] font-bold text-[#4B5675]">{fr ? "Demandes en attente" : "Requests waiting"}</h3>
          </article>
          <article className="ke-today-tile bg-[#E2F7EE]" data-ke="today-spots">
            <div className="flex items-start justify-between">
              <p className="font-display text-[26px] font-extrabold tabular-nums tracking-[-0.5px] text-[#0B6E4D]">{openSpotCount ?? "—"}</p>
              <Sparkles className="size-5 text-[#0B6E4D]" aria-hidden="true" />
            </div>
            <h3 className="mt-0.5 text-[13px] font-bold text-[#4B5675]">{fr ? "Places ouvertes" : "Open spots"}</h3>
          </article>
        </div>
        <article className="min-w-0 rounded-[22px] bg-white px-[18px] py-4 shadow-[var(--desk-shadow)] dark:bg-[#1c2538]" data-ke="today-up-next">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h3 className="font-display text-base font-extrabold">{fr ? "À suivre" : "Up next"}</h3>
            <Link to="/provider" search={{ desk: "calendar" }} data-ke="today-see-day" className="inline-flex min-h-11 items-center text-[13.5px] font-bold text-[#2B4FD8]">
              {fr ? "Voir la journée" : "See day"}
            </Link>
          </div>
          <ul className="text-sm">
            {nextItems.map((item) => (
              <li key={item.key} className="flex items-center gap-3 border-t border-[#E7EBF4] py-3">
                <span className="w-12 shrink-0 text-[13.5px] font-extrabold tabular-nums">{item.time}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14.5px] font-bold">{item.title}</p>
                  <span className={`mt-1 inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-semibold ${item.tone}`}>{item.tag}</span>
                </div>
                <Link
                  to="/provider"
                  search={{ desk: item.desk }}
                  data-ke="today-next-action"
                  className={`inline-flex h-9 min-h-11 shrink-0 items-center rounded-full px-3.5 text-[13.5px] font-bold ${item.primary ? "bg-[#1A3790] text-white" : "bg-[#EBF0FF] text-[#2B4FD8]"}`}
                >
                  {item.action}
                </Link>
              </li>
            ))}
            {nextItems.length === 0 ? (
              <li className="py-2 text-sm text-muted">{fr ? "Aucune visite réservée aujourd'hui." : "No tours booked today."}</li>
            ) : null}
          </ul>
        </article>
        <article className="min-w-0 rounded-[22px] bg-white px-[18px] py-4 shadow-[var(--desk-shadow)] dark:bg-[#1c2538]" data-ke="today-rooms">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h3 className="font-display text-base font-extrabold">{fr ? "Salles" : "Rooms"}</h3>
            <Link to="/provider" search={{ desk: "staff" }} data-ke="today-staff-rota" className="inline-flex min-h-11 items-center text-[13.5px] font-bold text-[#2B4FD8]">
              {fr ? "Horaire du personnel" : "Staff rota"}
            </Link>
          </div>
          {roomCards.length ? (
            <ul className="text-sm">
              {roomCards.map((room, index) => {
                const Icon = ROOM_ICONS[index % ROOM_ICONS.length];
                const known = room.kids > 0 || room.staff > 0;
                return (
                  <li key={room.label} className="flex items-center gap-3 border-t border-[#E7EBF4] py-2.5 first:border-t-0" data-ke="today-room-card">
                    <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${ROOM_TONES[index % ROOM_TONES.length]}`} aria-hidden="true">
                      <Icon className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-bold text-[#0D1433] dark:text-[#E6EBF5]">{room.label}</span>
                      {known ? (
                        <span className="block text-[12.5px] font-semibold text-[#4B5675]">
                          {room.kids} {fr ? "enfants" : "kids"} · {room.staff} {fr ? "personnel" : "staff"}
                        </span>
                      ) : null}
                    </span>
                    {room.inRatio ? (
                      <StatusChip tone="good" marker="today-room-ratio">{fr ? "En ratio" : "In ratio"}</StatusChip>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <div data-ke="today-room-card" className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted">{fr ? "Ajoutez vos salles pour suivre les ratios ici." : "Add your rooms to see ratios here."}</p>
              <Link to="/provider" search={{ desk: "listings" }} data-ke="today-add-rooms" className="inline-flex min-h-11 items-center rounded-full bg-[#EBF0FF] px-4 text-[13.5px] font-bold text-[#2B4FD8]">
                {fr ? "Ajouter des salles" : "Add rooms"}
              </Link>
            </div>
          )}
        </article>
        {roster?.arrivals.length ? (
        <article className="rounded-[22px] bg-white px-[18px] py-4 shadow-[var(--desk-shadow)] dark:bg-[#1c2538]" data-ke="today-arriving">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-base font-extrabold">{fr ? "Arrivées" : "Arriving now"}</h3>
            {roster?.arriving ? <span className="inline-flex h-6 items-center rounded-full bg-[#E1F3FC] px-2 text-[11.5px] font-semibold text-[#0A6699]">{roster.arriving} {fr ? "attendues" : "expected"}</span> : null}
          </div>
          <div className={roster?.arrivals.length ? "grid grid-cols-1 gap-2.5 min-[700px]:grid-cols-2" : ""}>
            {(roster?.arrivals.length ? roster.arrivals : []).map((child, index) => (
              <div key={`${child.name}-${child.when}`} className="flex items-center gap-2.5 rounded-[18px] bg-[#F6F8FD] p-2.5">
                <span className={`grid size-10 place-items-center rounded-full text-sm font-extrabold text-white ${ARRIVE_TONES[index % ARRIVE_TONES.length]}`} aria-hidden="true">{initials(child.name)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">{child.name}</span>
                  <span className="block whitespace-nowrap text-[11.5px] font-semibold text-[#4B5675]">{[child.room, child.when].filter(Boolean).join(" · ")}</span>
                </span>
                <a href="#provider-check-in" className="inline-flex h-[34px] min-h-11 items-center gap-1 rounded-full bg-[#1A3790] px-3 text-[13px] font-bold text-white" data-ke="today-check-in">
                  <Check className="size-4" strokeWidth={2.6} aria-hidden="true" />
                  {fr ? "Arrivé" : "In"}
                </a>
              </div>
            ))}
          </div>
        </article>
        ) : null}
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
    void dedupedQuery(`listing-spaces:${daycareId}`, LISTING_SPACES_SHARE_MS, () => listListingSpaces({ data: { daycareId } }))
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
