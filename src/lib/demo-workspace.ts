/**
 * Admin > Demo workspace. Rules and the fictional data set, with no database.
 *
 * Kyle signs up three @kidease.ca accounts himself, flags them as demo here,
 * then loads or resets one fictional Winnipeg centre with a week of history.
 * Every row this plan writes carries is_demo = 1 and a `demo-ws-` id, and it
 * only ever names the three flagged accounts and the demo centres.
 *
 * Truth: the centre is fictional and says so in its description. No photo
 * is invented (the listing shows the branded placeholder). The $10-a-day pill
 * comes from the stored Manitoba fee-program code, which the app's own
 * province rule (listingSubsidy) turns into a pill. Bills are demo rows in
 * Stripe test mode with no Stripe ids, so loading never calls Stripe.
 */

import { parentChargeQuote } from "./connect-payments.ts";
import { MB_FUNDED_10_DAY } from "./fee-program.ts";
import { serializePreferredTimes, tourStatusBody, tourSystemBody } from "./threads.ts";
import { zonedLocalToUtc } from "./tour-calendar.ts";

import { DEMO_ID_PREFIX } from "./demo-account.ts";

export { DEMO_ID_PREFIX };
export { DEMO_EMAIL_DOMAIN, checkDemoMarkEmail, isDemoWorkspaceEmail, type DemoMarkCheck } from "./demo-account.ts";
export const DEMO_TIME_ZONE = "America/Winnipeg";

export type DemoRole = "owner" | "staff" | "parent";

/** The three accounts Kyle signs up. Load and reset use only these. */
export const DEMO_ACCOUNTS: Record<DemoRole, { email: string; name: string; profileRole: "provider" | "parent" }> = {
  owner: { email: "demo-daycare@kidease.ca", name: "Sarah Thompson", profileRole: "provider" },
  staff: { email: "demo-staff@kidease.ca", name: "Jordan Lee", profileRole: "provider" },
  parent: { email: "demo-parent@kidease.ca", name: "Maya Chen", profileRole: "parent" },
};

export const DEMO_ROLES: readonly DemoRole[] = ["owner", "staff", "parent"];

export const DEMO_CENTRE_NAME = "Maple Grove Early Learning Centre";
export const DEMO_CLAIM_CENTRE_NAME = "Maple Grove Early Learning Centre – St. Vital";

/** Manitoba funded centres: the parent fee is at most CA$10 for an eligible 4–10 hour day. */
export const DEMO_MB_DAILY_FEE_CENTS = 1000;

export function demoFlagOn(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t" || value === "true";
}

/** A fixed id inside the demo namespace. Reset deletes only rows it can prove are demo. */
export function demoId(kind: string, n: number | string = 1): string {
  return `${DEMO_ID_PREFIX}${kind}-${n}`;
}

export function isDemoRowId(id: string | null | undefined): boolean {
  return String(id || "").startsWith(DEMO_ID_PREFIX);
}

/** Unguessable listing link part. Kept across resets so a shared demo link keeps working. */
export function isDemoToken(value: string | null | undefined): boolean {
  return /^[a-f0-9]{20}$/.test(String(value || ""));
}

export function demoCentreIds(token: string) {
  return {
    centreId: `${DEMO_ID_PREFIX}centre-${token}`,
    centreSlug: `maple-grove-early-learning-centre-${token}`,
    claimCentreId: `${DEMO_ID_PREFIX}claim-centre-${token}`,
    claimCentreSlug: `maple-grove-early-learning-centre-st-vital-${token}`,
  };
}

export function tokenFromDemoCentreId(id: string | null | undefined): string | null {
  const match = /^demo-ws-centre-([a-f0-9]{20})$/.exec(String(id || ""));
  return match ? match[1] : null;
}

/* ---------- time, always relative to "now" in Winnipeg ---------- */

export function localDay(now: Date, timeZone = DEMO_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isWeekday(day: string): boolean {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  return dow >= 1 && dow <= 5;
}

/** The `count` weekdays before `day`, oldest first. */
export function weekdaysBefore(day: string, count: number): string[] {
  const out: string[] = [];
  let cursor = addDays(day, -1);
  while (out.length < count) {
    if (isWeekday(cursor)) out.unshift(cursor);
    cursor = addDays(cursor, -1);
  }
  return out;
}

/** A Winnipeg wall-clock time as an instant. */
export function atLocal(day: string, clock: string, timeZone = DEMO_TIME_ZONE): Date {
  const at = zonedLocalToUtc(day, clock, timeZone);
  if (!at) throw new Error(`Bad demo time ${day} ${clock}`);
  return at;
}

function firstMondayOnOrAfter(day: string): string {
  let cursor = day;
  while (new Date(`${cursor}T12:00:00Z`).getUTCDay() !== 1) cursor = addDays(cursor, 1);
  return cursor;
}

/** Leo starts on the first Monday of January 2027, or of next month once that has passed. */
export function demoStartDate(today: string): string {
  const january = firstMondayOnOrAfter("2027-01-01");
  if (today < january) return january;
  const [y, m] = today.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return firstMondayOnOrAfter(next);
}

/** Weekdays from `start` to the end of its month. January 1 is a statutory holiday. */
export function billableDays(start: string): number {
  const month = start.slice(0, 7);
  let n = 0;
  for (let cursor = start; cursor.slice(0, 7) === month; cursor = addDays(cursor, 1)) {
    if (isWeekday(cursor) && !cursor.endsWith("-01-01")) n += 1;
  }
  return n;
}

/**
 * The spot offer expires at 5 p.m. today. Late in the day (less than half an
 * hour left) it moves to 5 p.m. tomorrow so a fresh reset never shows an expired offer.
 */
export function spotOfferExpiry(now: Date, today: string): Date {
  const todayFive = atLocal(today, "17:00");
  if (todayFive.getTime() - now.getTime() >= 30 * 60_000) return todayFive;
  return atLocal(addDays(today, 1), "17:00");
}

/* ---------- the data set ---------- */

export type DemoUsers = Record<DemoRole, string>;

export type DemoTable =
  | "provider_daycares"
  | "centre_members"
  | "care_rooms"
  | "care_roster_assignments"
  | "staff_shifts"
  | "ece_certificates"
  | "listing_spaces"
  | "availability"
  | "children"
  | "conversations"
  | "messages"
  | "conversation_reads"
  | "bookings"
  | "tour_requests"
  | "lead_requests"
  | "daycare_waitlist"
  | "spot_offers"
  | "invoices"
  | "invoice_items"
  | "payments"
  | "attendance"
  | "child_check_events"
  | "daily_journals"
  | "absence_reports"
  | "listing_claims"
  | "safety_reports"
  | "reviews";

export type DemoRow = { table: DemoTable; values: Record<string, unknown> };

export type DemoCentreRow = Record<string, unknown> & { id: string; slug: string };

export type DemoPlan = {
  today: string;
  centre: DemoCentreRow;
  claimCentre: DemoCentreRow;
  rows: DemoRow[];
  summary: {
    centreSlug: string;
    tourAt: string;
    offerExpiresAt: string;
    certExpiresOn: string;
    startDate: string;
  };
};

const HOURS = "Monday to Friday, 7:30 a.m. to 5:30 p.m.";
const HOURS_FR = "Du lundi au vendredi, de 7 h 30 à 17 h 30.";

const DESCRIPTION =
  "A bright, play-based centre with three rooms: Infants, Toddlers and Preschool. Our early childhood educators plan each day around outdoor time, stories, music and hands-on learning. Hot lunch and two snacks are made on site. Families get daily notes, check-in times and messages in KidEase. This is a KidEase demonstration listing. It is not a real centre and does not accept enrolments.";
const DESCRIPTION_FR =
  "Un centre lumineux axé sur le jeu, avec trois salles : poupons, bambins et préscolaire. Nos éducatrices et éducateurs de la petite enfance planifient chaque journée autour du jeu dehors, des histoires, de la musique et de l’apprentissage pratique. Le dîner chaud et deux collations sont préparés sur place. Les familles reçoivent les notes du jour, les heures d’arrivée et les messages dans KidEase. Ceci est une fiche de démonstration KidEase. Ce n’est pas un vrai centre et il n’accepte pas d’inscriptions.";

function centreBase(input: { id: string; slug: string; now: Date }) {
  return {
    id: input.id,
    slug: input.slug,
    city: "Winnipeg",
    province: "MB",
    lat: 49.8462,
    lng: -97.1215,
    hours: HOURS,
    hours_fr: HOURS_FR,
    age_min_months: 3,
    age_max_months: 72,
    infant_monthly: null,
    toddler_monthly: null,
    preschool_monthly: null,
    part_time_monthly: null,
    rating_x10: 0,
    review_count: 0,
    google_rating_x10: null,
    google_review_count: null,
    license_number: null,
    languages: "en,fr",
    amenities: "",
    // Empty: the app draws its branded placeholder. Never another centre's photos.
    photos: "",
    verified: 0,
    visibility: "admin_only",
    is_test: 1,
    is_demo: 1,
    listing_active: 1,
    timezone: DEMO_TIME_ZONE,
    facility_type: "child_care_centre",
    merged_into: null,
    import_fault: null,
  };
}

function iso(at: Date): string {
  return at.toISOString();
}

export function buildDemoPlan(input: { now: Date; token: string; users: DemoUsers; claimCode: string }): DemoPlan {
  const { now, users } = input;
  if (!isDemoToken(input.token)) throw new Error("Bad demo token");
  const ids = demoCentreIds(input.token);
  const today = localDay(now);
  const tomorrow = addDays(today, 1);
  const day = (offset: number, clock: string) => atLocal(addDays(today, offset), clock);
  // Messages from earlier today never land in the future, whatever time Kyle resets.
  const earlierToday = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000);
  const startDate = demoStartDate(today);
  const startMonth = startDate.slice(0, 7);
  const owner = DEMO_ACCOUNTS.owner.name;
  const staff = DEMO_ACCOUNTS.staff.name;
  const parent = DEMO_ACCOUNTS.parent.name;
  const child = "Leo Chen";
  const rows: DemoRow[] = [];
  const add = (table: DemoTable, values: Record<string, unknown>) => rows.push({ table, values });

  const centre: DemoCentreRow = {
    ...centreBase({ id: ids.centreId, slug: ids.centreSlug, now }),
    name: DEMO_CENTRE_NAME,
    name_fr: "Centre d’apprentissage Maple Grove",
    tagline: "Play-based care for infants, toddlers and preschoolers in Winnipeg.",
    tagline_fr: "Garde axée sur le jeu pour poupons, bambins et enfants d’âge préscolaire à Winnipeg.",
    description: DESCRIPTION,
    description_fr: DESCRIPTION_FR,
    address: "245 Maple Grove Way",
    postal_code: "R2M 0A1",
    phone: "204-555-0142",
    contact_email: DEMO_ACCOUNTS.owner.email,
    director_name: owner,
    spots_infant: 0,
    spots_toddler: 1,
    spots_preschool: 2,
    confirmed_open_spots: 3,
    waitlist: 1,
    licensed_capacity: 44,
    ages_confirmed: 1,
    // The app's Manitoba rule turns this stored code into the pill. No badge is written here.
    fee_program: MB_FUNDED_10_DAY,
    claim_status: "approved",
    claimed_at: iso(day(-30, "09:00")),
    last_vacancy_updated_at: iso(earlierToday(120)),
    spots_updated_at: iso(earlierToday(120)),
  };

  const claimCentre: DemoCentreRow = {
    ...centreBase({ id: ids.claimCentreId, slug: ids.claimCentreSlug, now }),
    name: DEMO_CLAIM_CENTRE_NAME,
    name_fr: "Centre d’apprentissage Maple Grove – Saint-Vital",
    tagline: "Second site for the admin claim queue demo.",
    tagline_fr: "Deuxième site pour la démo de la file des réclamations.",
    description:
      "A second Maple Grove site waiting for a claim review. This is a KidEase demonstration listing. It is not a real centre.",
    description_fr:
      "Un deuxième site Maple Grove en attente d’une vérification de réclamation. Ceci est une fiche de démonstration KidEase. Ce n’est pas un vrai centre.",
    address: "88 Riverbend Crescent",
    postal_code: "R2N 1B2",
    lat: 49.8136,
    lng: -97.1102,
    phone: "204-555-0177",
    contact_email: DEMO_ACCOUNTS.owner.email,
    director_name: owner,
    spots_infant: 0,
    spots_toddler: 0,
    spots_preschool: 0,
    confirmed_open_spots: null,
    waitlist: 0,
    licensed_capacity: null,
    ages_confirmed: 0,
    fee_program: null,
    claim_status: "pending",
    claimed_at: null,
    last_vacancy_updated_at: null,
    spots_updated_at: null,
  };

  /* Centre, owner, staff, rooms. */
  add("provider_daycares", { user_id: users.owner, daycare_id: centre.id });
  add("centre_members", {
    id: demoId("member", 1),
    daycare_id: centre.id,
    user_id: users.staff,
    role: "staff",
    status: "active",
    invited_by: users.owner,
    created_at: iso(day(-30, "10:00")),
    is_demo: 1,
  });
  const rooms = [
    { key: "infants", name: "Infants", band: "infant", capacity: 8, staff: ["Priya Nair", "Amélie Roy"] },
    { key: "toddlers", name: "Toddlers", band: "toddler", capacity: 12, staff: [staff, "Daniel Okafor"] },
    { key: "preschool", name: "Preschool", band: "preschool", capacity: 24, staff: ["Grace Kim", "Luc Martin", "Hannah Wiebe"] },
  ];
  rooms.forEach((room, i) => {
    add("care_rooms", {
      id: demoId("room", room.key),
      daycare_id: centre.id,
      name: room.name,
      capacity: room.capacity,
      sort_order: i,
    });
    add("listing_spaces", {
      id: demoId("space", room.key),
      daycare_id: centre.id,
      name: `${room.name} room`,
      space_type: "care",
      sort_order: i,
    });
  });
  add("listing_spaces", {
    id: demoId("space", "yard"),
    daycare_id: centre.id,
    name: "Outdoor play yard",
    space_type: "outdoor",
    sort_order: rooms.length,
  });
  const shiftDays = [today, tomorrow].filter(isWeekday);
  let shiftN = 0;
  for (const shiftDay of shiftDays) {
    for (const room of rooms) {
      room.staff.forEach((name, i) => {
        shiftN += 1;
        add("staff_shifts", {
          id: demoId("shift", shiftN),
          daycare_id: centre.id,
          staff_name: name,
          role: "ece",
          room_band: room.band,
          starts_at: iso(atLocal(shiftDay, i % 2 === 0 ? "07:30" : "09:00")),
          ends_at: iso(atLocal(shiftDay, i % 2 === 0 ? "16:00" : "17:30")),
          created_by: users.owner,
          staff_user_id: name === staff ? users.staff : null,
        });
      });
    }
    add("care_roster_assignments", {
      id: demoId("roster", shiftDay),
      daycare_id: centre.id,
      room_id: demoId("room", "toddlers"),
      staff_user_id: users.staff,
      staff_name: staff,
      day: shiftDay,
      assigned_by: users.owner,
    });
  }
  const certExpiresOn = addDays(today, 25);
  add("ece_certificates", {
    id: demoId("cert", 1),
    daycare_id: centre.id,
    staff_name: staff,
    province: "MB",
    certificate_number: "ECE-DEMO-2207",
    level: "ECE II",
    expires_on: certExpiresOn,
    created_by: users.owner,
    created_at: iso(day(-30, "10:15")),
    is_demo: 1,
  });

  /* Open spots by age for this month and the next five. */
  const firstMonth = today.slice(0, 7);
  for (let i = 0; i < 6; i += 1) {
    const [y, m] = firstMonth.split("-").map(Number);
    const month = new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7);
    const leoMonth = month >= startMonth;
    add("availability", {
      daycare_id: centre.id,
      month,
      infant: 0,
      toddler: leoMonth ? 0 : 1,
      preschool: 2,
    });
  }

  /* The family. Leo is about two years and four months old. */
  const birth = addDays(today, -(2 * 365 + 122));
  const leoId = demoId("child", "leo");
  add("children", {
    id: leoId,
    user_id: users.parent,
    name: child,
    preferred_name: "Leo",
    birthdate: birth,
    notes: "Loves trucks, the sand table and story time.",
    likes: "Trucks, bubbles, books about animals",
    comfort_item: "Blue blanket",
    nap_routine: "Naps about 90 minutes after lunch.",
    home_language: "English and Cantonese",
    photo_ok: false,
    created_at: iso(day(-8, "20:00")),
    is_demo: 1,
  });

  const convo = demoId("convo", 1);
  const bookingId = demoId("booking", 1);
  const tourId = demoId("tour", 1);
  const tourAt = atLocal(tomorrow, "10:00");
  const tourTimes = [{ date: tomorrow, time: "10:00" }];
  const tourNote = "Leo’s dad, Daniel, hasn’t seen the centre yet. Could he join me for a short tour?";

  const messages: Array<{ at: Date; sender: "parent" | "provider" | "system"; body: string; kind?: string }> = [
    {
      at: day(-7, "09:10"),
      sender: "parent",
      body: "Hello! We’re looking for a full-time toddler spot for our son Leo (2) starting in January. Do you have space in the Toddler room?",
    },
    {
      at: day(-7, "13:25"),
      sender: "provider",
      body: `Hi Maya, thank you for thinking of Maple Grove! We have one toddler spot opening on ${startDate}. I have Leo’s request and will confirm by tomorrow.`,
    },
    {
      at: day(-6, "10:02"),
      sender: "provider",
      body: `Good news: Leo’s spot for ${startDate} is confirmed. Gradual entry visits help toddlers settle in. Would short days this week work, 8:30 a.m. to 1 p.m.?`,
    },
    {
      at: day(-6, "12:40"),
      sender: "parent",
      body: "That’s wonderful, thank you! Short days this week would be perfect.",
    },
    {
      at: day(-5, "08:15"),
      sender: "system",
      kind: "system",
      body: tourSystemBody({ parentName: parent, childName: "Leo", daycareName: DEMO_CENTRE_NAME, times: tourTimes, note: tourNote }),
    },
    {
      at: day(-4, "11:30"),
      sender: "system",
      kind: "system",
      body: tourStatusBody({
        status: "accepted",
        daycareName: DEMO_CENTRE_NAME,
        note: `Daniel is very welcome. The tour is booked for ${tomorrow} at 10:00 a.m. Please use the front entrance.`,
      }),
    },
    {
      at: day(-3, "16:45"),
      sender: "parent",
      body: "Leo talked about the sand table all evening. Thank you, Jordan!",
    },
    {
      at: day(-2, "10:20"),
      sender: "provider",
      body: `One more thing for Leo’s file: could you upload his immunization record before ${startDate}? You can add it on Leo’s profile in KidEase.`,
    },
    {
      at: day(-2, "19:10"),
      sender: "parent",
      body: "Will do. I’ll upload it this week.",
    },
    {
      at: earlierToday(110),
      sender: "parent",
      body: "Leo woke up with a cold, so he’ll stay home today. I marked him away in the app.",
    },
    {
      at: earlierToday(60),
      sender: "provider",
      body: "Feel better, Leo! Also, a full-time toddler spot opened for an earlier start. If you’d like Leo to start early, you can accept the offer in KidEase until 5 p.m.",
    },
  ];
  add("conversations", {
    id: convo,
    user_id: users.parent,
    daycare_id: centre.id,
    last_at: iso(messages[messages.length - 1].at),
    is_demo: 1,
  });
  messages.forEach((m, i) => {
    add("messages", {
      id: demoId("msg", String(i + 1).padStart(2, "0")),
      conversation_id: convo,
      sender: m.sender,
      body: m.body,
      kind: m.kind ?? "chat",
      created_at: iso(m.at),
      is_demo: 1,
    });
  });
  // Unread badges: the centre has not read Maya's sick-day note, and Maya has not read the offer.
  add("conversation_reads", { conversation_id: convo, user_id: users.owner, last_read_at: iso(day(-2, "19:30")) });
  add("conversation_reads", { conversation_id: convo, user_id: users.parent, last_read_at: iso(earlierToday(100)) });

  add("bookings", {
    id: bookingId,
    user_id: users.parent,
    daycare_id: centre.id,
    child_id: leoId,
    start_month: startMonth,
    start_date: startDate,
    schedule: "full",
    days: "mon,tue,wed,thu,fri",
    age_group: "toddler",
    status: "accepted",
    monthly_amount: Math.round((billableDays(startDate) * DEMO_MB_DAILY_FEE_CENTS) / 100),
    parent_note: "Full time in the Toddler room, Monday to Friday.",
    parent_name: parent,
    conversation_id: convo,
    created_at: iso(day(-7, "09:12")),
    status_updated_at: iso(day(-6, "10:02")),
    is_demo: 1,
  });

  add("tour_requests", {
    id: tourId,
    conversation_id: convo,
    user_id: users.parent,
    daycare_id: centre.id,
    child_id: leoId,
    child_name: "Leo",
    preferred_times: serializePreferredTimes(tourTimes),
    parent_note: tourNote,
    status: "accepted",
    centre_note: "Front entrance. Jordan will meet you in the Toddler room.",
    responded_by: users.owner,
    responded_at: iso(day(-4, "11:30")),
    parent_first_name: "Maya",
    parent_last_name: "Chen",
    contact_email: DEMO_ACCOUNTS.parent.email,
    created_at: iso(day(-5, "08:15")),
    is_demo: 1,
  });
  add("lead_requests", {
    id: demoId("lead", 1),
    kind: "tour",
    status: "confirmed",
    user_id: users.parent,
    daycare_id: centre.id,
    message: tourNote,
    source_kind: "tour_request",
    source_id: tourId,
    conversation_id: convo,
    responded_by: users.owner,
    responded_at: iso(day(-4, "11:30")),
    parent_first_name: "Maya",
    parent_last_name: "Chen",
    contact_email: DEMO_ACCOUNTS.parent.email,
    created_at: iso(day(-5, "08:15")),
    updated_at: iso(day(-4, "11:30")),
    is_demo: 1,
  });

  /* Waitlist for an earlier start, and the open offer. */
  const waitlistId = demoId("waitlist", 1);
  const offerExpires = spotOfferExpiry(now, today);
  add("daycare_waitlist", {
    id: waitlistId,
    daycare_id: centre.id,
    user_id: users.parent,
    age_group: "toddler",
    child_label: child,
    note: "Earlier start if a full-time toddler spot opens.",
    status: "offered",
    joined_at: iso(day(-6, "12:45")),
    updated_at: iso(earlierToday(60)),
    start_date: addDays(today, 7),
    rank_order: 1,
    is_demo: 1,
  });
  add("spot_offers", {
    id: demoId("offer", 1),
    waitlist_id: waitlistId,
    daycare_id: centre.id,
    user_id: users.parent,
    age_group: "toddler",
    status: "open",
    offered_at: iso(earlierToday(60)),
    expires_at: iso(offerExpires),
    created_at: iso(earlierToday(60)),
    is_demo: 1,
  });

  /* Gradual entry: check-ins and daily notes for the last three weekdays. */
  const visitDays = weekdaysBefore(today, 3);
  const notes = [
    "First short day. Leo watched the others for a while, then joined the sand table. He ate most of his lunch.",
    "Leo said goodbye at the door with only a few tears. Favourite part: bubbles outside. Short rest on his blanket.",
    "Big day! Leo helped water the plants and sat for two stories. He asked for “more trucks” at clean-up.",
  ];
  visitDays.forEach((visit, i) => {
    const n = i + 1;
    const checkIn = atLocal(visit, i === 1 ? "08:41" : "08:34");
    const checkOut = atLocal(visit, i === 2 ? "13:06" : "12:58");
    add("attendance", {
      id: demoId("att", n),
      daycare_id: centre.id,
      booking_id: bookingId,
      conversation_id: convo,
      child_name: child,
      parent_user_id: users.parent,
      day: visit,
      drop_off: i === 1 ? "08:41" : "08:34",
      pick_up: i === 2 ? "13:06" : "12:58",
      status: "departed",
      notes: "Gradual entry visit",
      updated_by: users.staff,
      created_at: iso(checkIn),
      is_demo: 1,
    });
    add("child_check_events", {
      id: demoId("chk-in", n),
      daycare_id: centre.id,
      booking_id: bookingId,
      child_name: child,
      parent_user_id: users.parent,
      action: "check_in",
      at: iso(checkIn),
      pickup_name: "",
      recorded_by: users.staff,
      idempotency_key: demoId("chk-in-key", n),
      local_day: visit,
      reason: "",
      created_at: iso(checkIn),
      is_demo: 1,
    });
    add("child_check_events", {
      id: demoId("chk-out", n),
      daycare_id: centre.id,
      booking_id: bookingId,
      child_name: child,
      parent_user_id: users.parent,
      action: "check_out",
      at: iso(checkOut),
      pickup_name: parent,
      recorded_by: users.staff,
      idempotency_key: demoId("chk-out-key", n),
      local_day: visit,
      reason: "",
      created_at: iso(checkOut),
      is_demo: 1,
    });
    add("daily_journals", {
      id: demoId("journal", n),
      daycare_id: centre.id,
      booking_id: bookingId,
      conversation_id: convo,
      child_id: leoId,
      child_name: child,
      parent_user_id: users.parent,
      author_user_id: users.staff,
      day: visit,
      body: notes[i] ?? notes[0],
      photos: "[]",
      created_at: iso(atLocal(visit, "12:30")),
      updated_at: iso(atLocal(visit, "12:30")),
      is_demo: 1,
    });
  });

  /* Today: Maya reported Leo sick. Same shape as saveParentAbsenceReport. */
  const absenceId = demoId("att", "today");
  add("attendance", {
    id: absenceId,
    daycare_id: centre.id,
    booking_id: bookingId,
    conversation_id: convo,
    child_name: child,
    parent_user_id: users.parent,
    day: today,
    status: "sick",
    updated_by: users.parent,
    created_at: iso(earlierToday(112)),
    is_demo: 1,
  });
  add("absence_reports", {
    id: `ab_${absenceId}`,
    daycare_id: centre.id,
    parent_user_id: users.parent,
    child_name: child,
    day: today,
    province: "MB",
    band: "toddler",
    children_now: null,
    ratio_status: null,
    created_at: iso(earlierToday(112)),
    is_demo: 1,
  });

  /* Bills: one paid, one due. Stripe test mode, no Stripe ids, so nothing calls Stripe. */
  const bill = (input: {
    n: number;
    period: string;
    cents: number;
    status: "paid" | "sent";
    item: string;
    sentAt: Date;
    paidAt?: Date;
    dueAt: string;
  }) => {
    const quote = parentChargeQuote({ invoiceCents: input.cents, province: "MB", daycareId: centre.id });
    const id = demoId("bill", input.n);
    add("invoices", {
      id,
      number: `KE-DEMO-${String(input.n).padStart(4, "0")}`,
      booking_id: bookingId,
      parent_user_id: users.parent,
      daycare_id: centre.id,
      child_id: leoId,
      period: input.period,
      status: input.status,
      currency: "cad",
      subtotal: Math.round(input.cents / 100),
      platform_fee: Math.round(quote.kidEaseFeeCents / 100),
      total: Math.round(input.cents / 100),
      amount_cents: input.cents,
      platform_fee_cents: quote.kidEaseFeeCents,
      net_cents: quote.centreReceivesCents,
      due_at: input.dueAt,
      paid_at: input.paidAt ? iso(input.paidAt) : null,
      sent_at: iso(input.sentAt),
      issued_by: "provider",
      memo: "Demo bill in Stripe test mode. No real charge.",
      created_by: users.owner,
      created_at: iso(input.sentAt),
      updated_at: iso(input.paidAt ?? input.sentAt),
      is_demo: 1,
    });
    add("invoice_items", {
      id: demoId("bill-item", input.n),
      invoice_id: id,
      description: input.item,
      quantity: 1,
      amount: input.cents,
      sort_order: 0,
    });
    if (input.status === "paid" && input.paidAt) {
      add("payments", {
        id: demoId("payment", input.n),
        user_id: users.parent,
        booking_id: bookingId,
        daycare_id: centre.id,
        amount: Math.round(input.cents / 100),
        method: "card",
        status: "paid",
        reference: "Stripe test mode (demo)",
        invoice_id: id,
        period: input.period,
        platform_fee: Math.round(quote.kidEaseFeeCents / 100),
        net_amount: Math.round(quote.centreReceivesCents / 100),
        created_at: iso(input.paidAt),
        is_demo: 1,
      });
    }
  };
  bill({
    n: 1,
    period: today.slice(0, 7),
    cents: visitDays.length * DEMO_MB_DAILY_FEE_CENTS,
    status: "paid",
    item: `Gradual entry, ${visitDays.length} days`,
    sentAt: day(-4, "15:00"),
    paidAt: day(-3, "20:12"),
    dueAt: addDays(today, -1),
  });
  bill({
    n: 2,
    period: startMonth,
    cents: billableDays(startDate) * DEMO_MB_DAILY_FEE_CENTS,
    status: "sent",
    item: `Child care, ${startMonth} (${billableDays(startDate)} days)`,
    sentAt: day(-1, "09:30"),
    dueAt: addDays(today, 7),
  });

  /* Admin desk: one claim, one safety report, one review to moderate. */
  add("listing_claims", {
    id: demoId("claim", 1),
    daycare_id: claimCentre.id,
    user_id: users.owner,
    code: input.claimCode,
    status: "pending",
    created_at: iso(day(-1, "14:05")),
    is_demo: 1,
  });
  add("safety_reports", {
    id: demoId("safety", 1),
    target_kind: "listing",
    daycare_id: claimCentre.id,
    reporter_user_id: users.parent,
    reporter_name: parent,
    reporter_email: DEMO_ACCOUNTS.parent.email,
    reason: "misleading",
    detail: "The St. Vital listing shows Saturday hours, but the centre told me it is closed on weekends.",
    status: "open",
    created_at: iso(day(-1, "18:20")),
    due_at: iso(new Date(day(-1, "18:20").getTime() + 24 * 3_600_000)),
    is_demo: 1,
  });
  add("reviews", {
    id: demoId("review", 1),
    daycare_id: centre.id,
    user_id: users.parent,
    author: "Maya C.",
    rating: 5,
    body: "Warm, organized team. Jordan made Leo’s first visits easy, and the daily notes are lovely.",
    body_fr: "Équipe chaleureuse et organisée. Jordan a rendu les premières visites de Leo faciles, et les notes du jour sont charmantes.",
    status: "pending",
    locale: "en",
    created_at: iso(day(-1, "21:00")),
    is_demo: 1,
  });

  return {
    today,
    centre,
    claimCentre,
    rows,
    summary: {
      centreSlug: centre.slug,
      tourAt: iso(tourAt),
      offerExpiresAt: iso(offerExpires),
      certExpiresOn,
      startDate,
    },
  };
}
