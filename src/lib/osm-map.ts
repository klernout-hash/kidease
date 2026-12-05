/**
 * The one map for search, listing, area and government pages: Google Maps.
 *
 * There is no second map provider. If the Google script, the key
 * (`gm_authFailure`) or the daily quota fails, the caller shows the calm
 * "map is not available" note and the list stays usable.
 */
import { readClientStoreChannel } from "./native-entitlements.ts";
import {
  createGoogleKidEaseMap,
  mountGoogleHtmlMarker,
  mountGoogleYouAreHere,
} from "./google-map.ts";

/** How long to wait for the first idle frame before the Retry button. */
export const MAP_STYLE_WAIT_MS = 12_000;
/**
 * Listing preview. If tiles have not painted by then, show Map unavailable
 * instead of the empty style background.
 */
export const LISTING_MAP_TILE_WAIT_MS = 5_000;
/**
 * Search-map skeleton stays up through the style wait so a slow first
 * paint is not replaced by "Map is taking too long" too early.
 */
export const MAP_VIEW_WAIT_MS = 28_000;

export const MAP_LOAD_TIMEOUT = "Map timed out";

export type LatLng = { lat: number; lng: number };

export type MapPoint = {
  lat(): number;
  lng(): number;
};

export type MapListener = { remove(): void };

type Padding = { top: number; right: number; bottom: number; left: number };

export type CircleStyle = {
  strokeColor: string;
  strokeOpacity: number;
  strokeWeight: number;
  fillColor: string;
  fillOpacity: number;
  clickable?: boolean;
  zIndex?: number;
};

export type KidEaseMap = {
  destroy(): void;
  resize(): void;
  setCenter(position: LatLng): void;
  getCenter(): MapPoint | null | undefined;
  getZoom(): number | undefined;
  setZoom(zoom: number): void;
  panTo(position: LatLng): void;
  fitBounds(bounds: { isEmpty(): boolean }, padding?: number | Padding): void;
  getBounds(): { getNorthEast(): MapPoint; getSouthWest(): MapPoint } | null | undefined;
  getDiv(): HTMLElement;
  setMapTypeId(id: string): void;
  addListener(name: string, fn: () => void): MapListener;
};

export type KidEaseCircle = {
  setCenter(center: LatLng): void;
  setRadius(radius: number): void;
  setOptions(style: Partial<CircleStyle>): void;
  setMap(map: KidEaseMap | null): void;
  getBounds(): { isEmpty(): boolean } | null | undefined;
};

export type KidEaseOverlay = {
  onAdd(): void;
  draw(): void;
  onRemove(): void;
  setMap(map: KidEaseMap | null): void;
  getPanes(): { overlayMouseTarget: HTMLElement } | null | undefined;
  getProjection(): {
    fromLatLngToDivPixel(point: MapPoint): { x: number; y: number } | null | undefined;
    fromLatLngToContainerPixel(point: MapPoint): { x: number; y: number } | null | undefined;
  } | null | undefined;
};

export type KidEaseMaps = {
  event: {
    addListener(map: KidEaseMap, name: string, fn: () => void): MapListener;
    addListenerOnce(map: KidEaseMap, name: string, fn: () => void): MapListener;
    removeListener(listener?: MapListener | null): void;
    trigger(map: KidEaseMap, name: string): void;
    clearInstanceListeners(map: KidEaseMap): void;
  };
  LatLng: new (lat: number, lng: number) => MapPoint;
  LatLngBounds: new (sw?: LatLng, ne?: LatLng) => {
    extend(point: LatLng): void;
    isEmpty(): boolean;
    getSouthWest(): MapPoint;
    getNorthEast(): MapPoint;
  };
  Circle: new (opts: { map: KidEaseMap; center: LatLng; radius: number } & CircleStyle) => KidEaseCircle;
  OverlayView: new () => KidEaseOverlay;
};


export type KidEaseMapInput = {
  center: LatLng;
  zoom: number;
  mapTypeId: "roadmap" | "hybrid" | "satellite";
  cooperative?: boolean;
  /** Defaults to MAP_STYLE_WAIT_MS. */
  tileWaitMs?: number;
  signal?: AbortSignal;
  /** Google rejected the key after the map was shown. Show the "map not available" note. */
  onAuthFailure?: () => void;
};

/** Start the Maps script only once the host is on screen. */
export function whenMapHostVisible(el: HTMLElement, signal?: AbortSignal): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (signal?.aborted) return Promise.reject(closedMap());
  if (mapHostOnScreen(el) || typeof IntersectionObserver === "undefined") return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      io.disconnect();
      signal?.removeEventListener("abort", onAbort);
      if (err) reject(err);
      else resolve();
    };
    const onAbort = () => finish(closedMap());
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) finish();
      },
      { root: null, rootMargin: "0px", threshold: 0.01 },
    );
    signal?.addEventListener("abort", onAbort);
    io.observe(el);
  });
}

function closedMap() {
  const err = new Error("Map closed");
  err.name = "AbortError";
  return err;
}

function mapHostOnScreen(el: HTMLElement) {
  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return false;
  const height = window.innerHeight || document.documentElement.clientHeight;
  const width = window.innerWidth || document.documentElement.clientWidth;
  return rect.bottom > 0 && rect.right > 0 && rect.top < height && rect.left < width;
}

export function mapTypeIdFor(base: "roadmap" | "satellite"): "roadmap" | "hybrid" {
  return base === "satellite" ? "hybrid" : "roadmap";
}

export type ListingOverlay = {
  setMap(map: KidEaseMap | null): void;
  getElement(): HTMLElement;
  setZIndex(z: number): void;
};

type GoogleMarkerMap = Parameters<typeof mountGoogleHtmlMarker>[0]["map"];

export function createListingOverlay(opts: {
  map: KidEaseMap;
  position: LatLng;
  content: HTMLElement;
  onClick?: () => void;
  centered?: boolean;
  zIndex?: number;
  collision?: string;
}): ListingOverlay {
  return mountGoogleHtmlMarker({
    map: opts.map as unknown as GoogleMarkerMap,
    position: opts.position,
    content: opts.content,
    centered: opts.centered,
    onClick: opts.onClick,
    zIndex: opts.zIndex,
  });
}

export type MovableDot = {
  setPosition(position: LatLng): void;
  setMap(map: KidEaseMap | null): void;
};

export function createYouAreHereDot(opts: { map: KidEaseMap; position: LatLng }): MovableDot {
  return mountGoogleYouAreHere({ map: opts.map as unknown as GoogleMarkerMap, position: opts.position });
}

/**
 * Inline on every map host so the box always fills its parent, even if a
 * stylesheet sets `position: relative` on it. A 0px-tall host shows only the
 * parent `bg-map` colour.
 */
export const mapHostStyle = {
  position: "absolute" as const,
  inset: 0,
  width: "100%",
  height: "100%",
};

/** WKWebView reports a zero box until layout. A 0×0 map stays grey. */
export function mapHostHasSize(el: HTMLElement) {
  return el.clientWidth >= 32 && el.clientHeight >= 32;
}

export function waitForMapHost(el: HTMLElement, ms: number): Promise<boolean> {
  if (mapHostHasSize(el)) return Promise.resolve(true);
  if (ms <= 0) return Promise.resolve(mapHostHasSize(el));
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      ro.disconnect();
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(mapHostHasSize(el)), ms);
    const ro = new ResizeObserver(() => {
      if (mapHostHasSize(el)) finish(true);
    });
    ro.observe(el);
  });
}

/** True when the listing box should be replaced by the "map not available" note. */
export function listingMapGiveUp(input: {
  validCoords: boolean;
  hostSized: boolean;
  sawTile: boolean;
  elapsedMs: number;
  errored: boolean;
}): boolean {
  if (!input.validCoords || input.errored) return true;
  // A 0px host never paints. Tiles in a zero box still count as a miss.
  if (!input.hostSized) return input.elapsedMs >= LISTING_MAP_TILE_WAIT_MS;
  if (input.sawTile) return false;
  return input.elapsedMs >= LISTING_MAP_TILE_WAIT_MS;
}

/**
 * One Google map for the host. A script error, `gm_authFailure` or a quota
 * stop rejects; the caller shows the "map not available" note. There is no
 * second map provider. Huawei never loads the map.
 */
export async function createKidEaseMap(
  el: HTMLElement,
  input: KidEaseMapInput,
): Promise<{ map: KidEaseMap; maps: KidEaseMaps; tilesReady: boolean }> {
  await whenMapHostVisible(el, input.signal);
  if (input.signal?.aborted) throw closedMap();
  if (readClientStoreChannel() === "huawei") {
    const err = new Error("Map is not available on this device");
    err.name = "MapUnavailableError";
    throw err;
  }
  const created = await createGoogleKidEaseMap(el, input);
  return created as unknown as { map: KidEaseMap; maps: KidEaseMaps; tilesReady: boolean };
}
