import { create } from "zustand";
import { CANADA_CAMERA } from "./canada-origin";
import { originPickIsRemembered } from "./default-origin";
import { writeSavedOrigin, type StoredOrigin } from "./geo";
import { isTrustedListingDistanceOrigin } from "./listing-distance-origin";
import type { OriginSource } from "./presence";
import { applyDocumentLocale } from "./languages";
import type { AgeGroup, Locale } from "./types";
import { writeDistanceUnit, type DistanceUnit } from "./units";
import { writeLocationConsent, type LocationConsent } from "./location-consent";
import { clampRadiusKm } from "./proximity";
import type { CommuteMode } from "./commute-isochrone";
import { parseAnchorMode, writeDualAnchorPrefs, type AnchorMode } from "./dual-anchor";
import { applyTheme, persistThemePreference, shownThemePreference, writeThemePreference, type ResolvedTheme, type ThemePreference } from "./theme";
import { writeTextScale, type TextScale } from "./text-scale";
import { DEFAULT_SEARCH_SORT } from "./search-sort";

export type SortKey = "distance" | "price" | "rating" | "availability" | "recommended" | "match" | "urgency" | "best";

type Origin = { lat: number; lng: number; label: string; explicit?: boolean; chosen?: boolean };


type SearchState = {
  locale: Locale;
  /** True after this browser picked a language. Location must not replace it. */
  localeLocked: boolean;
  setLocale: (locale: Locale, opts?: { lock?: boolean }) => void;
  origin: Origin & { trustedForListingDistance: boolean };
  /** `remember: false` applies a place for this visit without saving it as the parent's choice. */
  setOrigin: (origin: Origin, source?: OriginSource, opts?: { remember?: boolean }) => void;
  /** True while the current origin is a place the parent picked (now, or remembered from before). */
  originChosen: boolean;
  workOrigin: Origin | null;
  setWorkOrigin: (origin: Origin | null) => void;
  anchorMode: AnchorMode;
  setAnchorMode: (mode: AnchorMode) => void;
  commuteMode: CommuteMode;
  setCommuteMode: (mode: CommuteMode) => void;
  located: boolean;
  setLocated: (v: boolean) => void;
  originSource: OriginSource | null;
  originAt: number | null;
  setLiveFix: (lat: number, lng: number, label: string) => void;
  touchGps: () => void;
  radiusKm: number;
  setRadiusKm: (n: number) => void;
  sort: SortKey;
  setSort: (s: SortKey) => void;
  ageGroup: "any" | AgeGroup;
  setAgeGroup: (a: "any" | AgeGroup) => void;
  view: "map" | "list";
  setView: (v: "map" | "list") => void;
  query: string;
  setQuery: (q: string) => void;
  liveOnly: boolean;
  setLiveOnly: (v: boolean) => void;
  distanceUnit: DistanceUnit;
  setDistanceUnit: (unit: DistanceUnit) => void;
  locationConsent: LocationConsent;
  setLocationConsent: (v: LocationConsent) => void;
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
  textScale: TextScale;
  setTextScale: (scale: TextScale) => void;
};

export const useAppStore = create<SearchState>()((set) => ({
  locale: "en",
  localeLocked: false,
  setLocale: (locale, opts) => {
    if (opts?.lock) {
      try {
        window.localStorage.setItem("kidease-locale", locale);
      } catch {
        /* ignore */
      }
    }
    applyDocumentLocale(locale);
    set((state) => ({
      locale,
      localeLocked: opts?.lock ? true : state.localeLocked,
    }));
  },
  origin: { ...CANADA_CAMERA, trustedForListingDistance: false },
  setOrigin: (origin, source = "manual", opts) => {
    const next = { lat: origin.lat, lng: origin.lng, label: origin.label };
    const picked = originPickIsRemembered(source, opts);
    if (picked) {
      const stored: StoredOrigin = { ...next, explicit: true, source, chosen: true };
      writeSavedOrigin(stored);
    }
    // A remembered place keeps the flag it was saved with; re-applying it never rewrites storage.
    const originChosen = picked || (source === "saved" && origin.chosen === true);
    set({
      origin: { ...next, trustedForListingDistance: isTrustedListingDistanceOrigin(next, source, originChosen) },
      located: source !== "default",
      originSource: source,
      originAt: Date.now(),
      originChosen,
    });
  },
  originChosen: false,
  workOrigin: null,
  setWorkOrigin: (workOrigin) => {
    set((state) => {
      writeDualAnchorPrefs({ work: workOrigin, mode: state.anchorMode });
      return { workOrigin };
    });
  },
  anchorMode: "home",
  setAnchorMode: (mode) => {
    const anchorMode = parseAnchorMode(mode);
    set((state) => {
      writeDualAnchorPrefs({ work: state.workOrigin, mode: anchorMode });
      return { anchorMode };
    });
  },
  commuteMode: "drive",
  setCommuteMode: (commuteMode) => set({ commuteMode }),
  located: false,
  setLocated: (located) => set({ located }),
  originSource: null,
  originAt: null,
  setLiveFix: (lat, lng, label) => {
    const origin = { lat, lng, label };
    set({
      origin: { ...origin, trustedForListingDistance: isTrustedListingDistanceOrigin(origin, "gps", true) },
      located: true,
      originSource: "gps",
      originAt: Date.now(),
      originChosen: true,
    });
  },
  touchGps: () => set({ located: true, originSource: "gps", originAt: Date.now() }),
  radiusKm: 25,
  setRadiusKm: (n) => set({ radiusKm: clampRadiusKm(n) }),
  sort: DEFAULT_SEARCH_SORT,
  setSort: (sort) => set({ sort }),
  ageGroup: "any",
  setAgeGroup: (ageGroup) => set({ ageGroup }),
  view: "list",
  setView: (view) => set({ view }),
  query: "",
  setQuery: (query) => set({ query }),
  liveOnly: false,
  setLiveOnly: (liveOnly) => {
    try {
      window.localStorage.setItem("kidease-live-only", liveOnly ? "1" : "0");
    } catch {
      /* ignore */
    }
    set({ liveOnly });
  },
  distanceUnit: "km",
  setDistanceUnit: (distanceUnit) => {
    writeDistanceUnit(distanceUnit);
    set({ distanceUnit });
  },
  locationConsent: "unset",
  setLocationConsent: (locationConsent) => {
    writeLocationConsent(locationConsent);
    set({ locationConsent });
  },
  theme: "system",
  resolvedTheme: "light",
  setTheme: (theme) => {
    writeThemePreference(theme);
    const resolvedTheme = applyTheme(shownThemePreference(theme));
    set({ theme, resolvedTheme });
    persistThemePreference(theme);
  },
  textScale: "md",
  setTextScale: (textScale) => {
    writeTextScale(textScale);
    set({ textScale });
  },
}));
