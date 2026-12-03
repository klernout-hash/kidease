/**
 * "Use my location" prompt (Kyle, 3 Dec 2026). When the city on screen is only a guess
 * (the network's city, or the directory default), the home and search pages show one small
 * card: use my location, choose a city, or not now. A network guess can be a province off
 * (a Winnipeg connection that opens on Regina), and only the person can fix that.
 *
 * Nothing here asks the browser for location. That happens only when the person taps
 * "Use my location". The answer stays on this device (localStorage); nothing is sent.
 *
 * public/look-boot.js reads the same two keys before first paint so the card never
 * flashes for someone who already answered. Keep the key names and shapes in step.
 */

export const LOCATION_PROMPT_KEY = "kidease-place-prompt";
/** "Not now" hides the prompt on this device for 30 days. */
export const LOCATION_PROMPT_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000;

export type PlaceSource = "gps" | "manual" | "saved" | "ip" | "default";

/**
 * True when the place on screen was not picked by the person: the network's city, the
 * directory default, or an old save that was never marked as a choice. Unknown (null)
 * is not a guess yet: the page has not worked out the place.
 */
export function placeIsGuess(source: PlaceSource | null | undefined, chosen: boolean): boolean {
  if (!source) return false;
  if (source === "gps" || source === "manual") return false;
  if (source === "saved") return !chosen;
  return true;
}

/** The stored "not now" time, or 0 when the prompt was never put off (or storage is unreadable). */
export function parsePromptSnooze(raw: string | null | undefined): number {
  if (!raw) return 0;
  try {
    const value = JSON.parse(raw) as { until?: unknown };
    return typeof value.until === "number" && Number.isFinite(value.until) ? value.until : 0;
  } catch {
    return 0;
  }
}

export function promptIsSnoozed(until: number, now: number): boolean {
  return until > now;
}

export type LocationPromptInput = {
  source: PlaceSource | null | undefined;
  /** The current place is one the person picked (now, or remembered). */
  chosen: boolean;
  /** Stored "not now" time in ms, 0 when never dismissed. */
  snoozedUntil: number;
  now: number;
  /** Who is looking. Daycare, admin and government accounts are not searching for care. */
  role: "guest" | "parent" | "other";
  /** A signed-in parent's account is still being checked for a place they chose before. */
  accountPending?: boolean;
  /** City name to show. No city, no prompt: there is nothing to correct. */
  city: string;
};

export function shouldShowLocationPrompt(input: LocationPromptInput): boolean {
  if (input.role === "other") return false;
  if (input.accountPending) return false;
  if (!input.city.trim()) return false;
  if (!placeIsGuess(input.source, input.chosen)) return false;
  return !promptIsSnoozed(input.snoozedUntil, input.now);
}

export function readPromptSnooze(): number {
  if (typeof window === "undefined") return 0;
  try {
    return parsePromptSnooze(window.localStorage.getItem(LOCATION_PROMPT_KEY));
  } catch {
    return 0;
  }
}

/** "Not now": 30 days of quiet on this device. Returns the time it ends. */
export function snoozeLocationPrompt(now: number = Date.now()): number {
  const until = now + LOCATION_PROMPT_SNOOZE_MS;
  if (typeof window === "undefined") return until;
  try {
    window.localStorage.setItem(LOCATION_PROMPT_KEY, JSON.stringify({ until }));
    document.documentElement.dataset.placePrompt = "off";
  } catch {
    /* private mode: the prompt stays away for this page only */
  }
  return until;
}

export type LocateResult = { ok: true; lat: number; lng: number } | { ok: false; reason: "denied" | "outside" };

/**
 * What a location read means. No fix (the person said no, the browser has no location, or
 * it timed out) and a fix outside Canada both end the same way for the person: choose a city.
 */
export function locateResult(
  fix: { lat: number; lng: number } | null | undefined,
  inCanada: (lat: number, lng: number) => boolean,
): LocateResult {
  if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return { ok: false, reason: "denied" };
  if (!inCanada(fix.lat, fix.lng)) return { ok: false, reason: "outside" };
  return { ok: true, lat: fix.lat, lng: fix.lng };
}

/** The city part of a place label ("Regina, SK" → "Regina"). */
export function promptCity(label: string | null | undefined): string {
  return (label || "").split(",")[0]!.trim();
}

/**
 * Open the search that is already on the page, at its place field. The home and search
 * pages each have one search entry; the prompt never builds a second place picker.
 */
export function openPlaceSearch(root: ParentNode | null = typeof document === "undefined" ? null : document): boolean {
  if (!root) return false;
  const entries = Array.from(root.querySelectorAll<HTMLElement>("[data-search-entry]"));
  const entry = entries.find((el) => el.offsetParent !== null) ?? entries[0];
  if (!entry) return false;
  entry.click();
  return true;
}

/**
 * The search page writes the place it settled on into its own address ("?q=Regina, SK") so
 * the page can be shared and reloaded. When that place was only a guess, reading it back
 * from the address must not turn it into "a city the person chose". The page notes the
 * guess it wrote (this tab only), and a matching place in the address stays a guess.
 */
export const AUTO_PLACE_KEY = "kidease-auto-place";

function samePlace(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = (a || "").trim().toLowerCase();
  return left.length > 0 && left === (b || "").trim().toLowerCase();
}

export function parseAutoPlace(raw: string | null | undefined, place: string | null | undefined): "ip" | "default" | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { label?: unknown; source?: unknown };
    if (typeof value.label !== "string" || !samePlace(value.label, place)) return null;
    return value.source === "ip" || value.source === "default" ? value.source : null;
  } catch {
    return null;
  }
}

/** Remember (for this tab) that the page itself wrote this guessed place into the address. */
export function noteAutoPlace(label: string, source: PlaceSource | null | undefined, chosen: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if ((source === "ip" || source === "default") && placeIsGuess(source, chosen) && label.trim()) {
      window.sessionStorage.setItem(AUTO_PLACE_KEY, JSON.stringify({ label: label.trim(), source }));
    } else {
      window.sessionStorage.removeItem(AUTO_PLACE_KEY);
    }
  } catch {
    /* no storage: a reload may treat the place as typed */
  }
}

/** The guess behind a place in the address, or null when the person typed or picked it. */
export function autoPlaceSource(place: string | null | undefined): "ip" | "default" | null {
  if (typeof window === "undefined") return null;
  try {
    return parseAutoPlace(window.sessionStorage.getItem(AUTO_PLACE_KEY), place);
  } catch {
    return null;
  }
}

export function clearAutoPlace(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(AUTO_PLACE_KEY);
  } catch {
    /* ignore */
  }
}
