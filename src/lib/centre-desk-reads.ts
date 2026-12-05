/**
 * How long parts of the daycare desk share one read of the same centre data.
 * Listings mounted Today, the rooms editor and the waitlist button together and
 * each asked for itself (Dec 5 E2E: Listings took ~6 s, 36 requests). Short on
 * purpose: writes ask the server again.
 */
export const LISTING_SPACES_SHARE_MS = 10_000;
export const WAITLIST_PULSE_SHARE_MS = 10_000;

export const waitlistPulseKey = (daycareId: string) => `waitlist-pulse:${daycareId}`;
