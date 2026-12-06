import { publicMonthlyFee } from "@/lib/listing-fee";
import { FEATURE_SPONSORED_LISTINGS } from "@/lib/sponsored-flag";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { LocateFixed, Minus, Navigation, Plus, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { isSafeSitemapSlug } from "@/lib/sitemap";
import type { CopyKey } from "@/lib/copy";
import type { DaycareCard, Locale } from "@/lib/types";
import { cn, displayCentreName, displayListingText, money } from "@/lib/utils";
import { useAppStore } from "@/lib/store";
import { useCopy } from "@/lib/use-copy";
import { getDeviceLocation, hapticLight } from "@/lib/native";
import { useStoreChannel } from "@/lib/use-native-shell";
import { StoreMapFallback } from "@/components/store-map-fallback";
import { MapUnavailable } from "@/components/map-unavailable";
import {
  MAP_RADIUS_FIT_PAD,
  mapZoomForRadius,
  openDirections,
  placePinPopup,
  radiusFitPadding,
  readMapBase,
  writeMapBase,
  type MapBase,
  type PinPopupBox,
} from "@/lib/maps";
import { bboxFromRadius } from "@/lib/proximity";
import {
  RADIUS_CIRCLE_ALT_STYLE,
  RADIUS_CIRCLE_STYLE,
  boundsCoverRadiusFrame,
  radiusCircleFrame,
  radiusFrameKey,
} from "@/lib/map-radius-frame";
import { mapPinToCard } from "@/lib/map-pin-card";
import {
  MAP_DRAW_MARGIN_PX,
  MAP_FETCH_DEBOUNCE_MS,
  bboxCovers,
  bboxIntersects,
  cacheMapBbox,
  clusterAriaLabel,
  clusterBubbleFontPx,
  clusterBubblePx,
  clusterCountLabel,
  clusterStepZoom,
  coerceMapViewPins,
  decodeMapPinsWire,
  expandBboxByPx,
  MAP_DOT_HIT_PX,
  mapBatchRetryDelayMs,
  mapCameraMoved,
  mapCanvasFrame,
  mapLoadMode,
  mapLogoPinPx,
  mapPinCanvasPoint,
  mapPinPlaceLine,
  mapPinTapPx,
  mapPointerIsTap,
  mapTileKey,
  mapTilesForCamera,
  mapViewCacheKey,
  listPinsForCamera,
  markerCount,
  markersForMapView,
  projectMapRows,
  pickNearestMapDot,
  pointInBbox,
  runMapTileBatch,
  viewportNeedsFetch,
  readMapViewCache,
  sanitizeMapBbox,
  writeMapViewCache,
  type MapBbox,
  type MapPin,
  type MapViewData,
} from "@/lib/map-cluster";
import { mapPinDetail, mapPinTiles, mapPinsInView } from "@/lib/server/map-pins";
import {
  createKidEaseMap,
  createListingOverlay,
  createYouAreHereDot,
  mapHostStyle,
  mapTypeIdFor,
  MAP_VIEW_WAIT_MS,
  MAP_LOAD_TIMEOUT,
  whenMapHostVisible,
  type KidEaseCircle,
  type KidEaseMap,
  type KidEaseMaps,
  type KidEaseOverlay,
  type ListingOverlay,
  type MovableDot,
} from "@/lib/osm-map";
import { BuildingPhoto } from "@/components/building-photo";
import { mapPinThumb } from "@/lib/listing-photo";
import { standardAgeLabelsForListing } from "@/lib/standard-age-groups";
import { UNMEASURED_DISTANCE_KM, isDoorPin } from "@/lib/card-distance";
import { parentDistanceLabel } from "@/lib/distance-label";
import { originIsParentLocation } from "@/lib/presence";
import { displayDistanceFor } from "@/lib/units";
import { plausibleListingKm } from "@/lib/plausible-distance";
import { honestVacancy } from "@/lib/now-loops";
import { publicApprovalEligible, publicBrowseClaim } from "@/lib/approve-live";
import { showCardLivePill } from "@/lib/card-photo-pills";
import { listingSubsidy } from "@/lib/fee-program";
import { SubsidyPill } from "@/components/subsidy-pill";
import { ClaimListingCta } from "@/components/claim-listing-cta";
import { useRoleChrome } from "@/components/role-chrome";
import { showVerifiedCheck } from "@/lib/listing-verified";
import { VerifiedCheck } from "@/components/verified-check";
import { createCoalescedTask } from "@/lib/coalesced-task";
import { waitForMapRetry, withMapReadDeadline } from "@/lib/map-read";
import { uniqueCentres } from "@/lib/same-centre";

function searchCardsToMapPins(items: DaycareCard[]): MapPin[] {
  const pins: MapPin[] = [];
  // Same rule as the list: one centre, one pin, the live/claimed record kept.
  for (const item of uniqueCentres(items)) {
    if (!item?.id || !Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
    pins.push({
      id: item.id,
      slug: item.slug || "",
      name: item.name || "",
      nameFr: item.nameFr || "",
      lat: item.lat,
      lng: item.lng,
      address: item.address || "",
      city: item.city || "",
      province: item.province || "",
      postalCode: item.postalCode || "",
    });
  }
  return pins;
}

type Props = {
  items: DaycareCard[];
  /** Search history entry whose camera should be restored on Back. */
  backEntryKey?: string;
  /** Draw only these items, without loading nearby directory listings. */
  itemsOnly?: boolean;
  /**
   * What the itemsOnly items are. "saved" is a parent's shortlist. "results" is
   * the search page drawing its listed cards while the scoped pins load: it must
   * not say "Saved centres only" (a daycare saw that on search, Dec 5 E2E).
   */
  itemsSource?: "saved" | "results";
  /** Complete filtered search set. An empty array is a scoped, empty search. */
  searchPins?: MapPin[];
  origin: { lat: number; lng: number };
  secondOrigin?: { lat: number; lng: number } | null;
  radiusKm: number;
  /** List-card hover. The popup opens only after a pin tap, not from this. */
  activeSlug?: string | null;
  onSelect: (slug: string | null) => void;
  onRelocate?: (pos: { lat: number; lng: number }) => void;
  onLocate?: () => void;
  onFallback?: () => void;
  /** Place name shown if the embedded map does not load. */
  placeLabel?: string | null;
};

/** Brand map pin: same smiling teardrop as the KidEase logo. */
const PIN_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true">
  <path fill="#ffffff" d="M50 3c22 0 40 17.4 40 39.2 0 16-10 29.4-25.2 42.2L50 99 35.2 84.4C20 71.6 10 58.2 10 42.2 10 20.4 28 3 50 3z"/>
  <path fill="#1A3790" d="M50 6c20.4 0 37 16.2 37 36.2 0 14.6-9.2 27.4-23.4 39.2L50 96 36.4 81.4C22.2 69.6 13 56.8 13 42.2 13 22.2 29.6 6 50 6z"/>
  <circle cx="50" cy="42" r="22" fill="#fff"/>
  <path fill="none" stroke="#1A3790" stroke-width="4" stroke-linecap="round" d="M39 40c2.2-4 6.2-4 8.4 0"/>
  <path fill="none" stroke="#1A3790" stroke-width="4" stroke-linecap="round" d="M52.6 40c2.2-4 6.2-4 8.4 0"/>
  <path fill="none" stroke="#1A3790" stroke-width="4" stroke-linecap="round" d="M41 51c5.4 7 12.6 7 18 0"/>
</svg>`;

/** One shared image for every unselected pin. The browser decodes it once. */
const LOGO_PIN_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(PIN_SVG)}`;

type AnyPin = {
  setMap(map: KidEaseMap | null): void;
  hitTest?(event: { clientX: number; clientY: number }): DotItem | null;
};

type DotItem = DaycareCard | MapPin;

type SlugPin = AnyPin & {
  setActive(on: boolean): void;
};

const MAP_CLUSTER_PAD = { top: 72, right: 64, bottom: 28, left: 16 };

const searchCameras = new Map<string, { centre: { lat: number; lng: number }; zoom: number }>();

export function MapView(props: Props) {
  const channel = useStoreChannel();
  if (channel === "huawei") return <StoreMapFallback />;
  return <OsmMapView {...props} />;
}

function OsmMapView({
  items,
  backEntryKey,
  itemsOnly = false,
  itemsSource = "saved",
  searchPins: searchPinsIn,
  origin,
  secondOrigin,
  radiusKm,
  onSelect,
  onRelocate,
  onLocate,
  onFallback,
  placeLabel,
}: Props) {
  // One pin per centre, by the same rule the list uses (uniqueCentres).
  const searchPins = useMemo(() => (searchPinsIn === undefined ? undefined : uniqueCentres(searchPinsIn)), [searchPinsIn]);
  const host = useRef<HTMLDivElement>(null);
  const mapRef = useRef<KidEaseMap | null>(null);
  const mapsApiRef = useRef<KidEaseMaps | null>(null);
  const overlayFactoryRef = useRef<typeof createListingOverlay | null>(null);
  const pinsRef = useRef<AnyPin[]>([]);
  const pinHitRef = useRef<(event: { clientX: number; clientY: number }) => DotItem | null>(() => null);
  const youRef = useRef<MovableDot | null>(null);
  const workYouRef = useRef<MovableDot | null>(null);
  const circleRef = useRef<KidEaseCircle | null>(null);
  const circle2Ref = useRef<KidEaseCircle | null>(null);
  const markersBySlug = useRef(new Map<string, SlugPin>());
  const popupRef = useRef<HTMLDivElement>(null);
  const popupBoxRef = useRef<PinPopupBox | null>(null);
  const popupPointRef = useRef<{ x: number; y: number; mapWidth: number; mapHeight: number } | null>(null);
  const popupSlugRef = useRef<string | null>(null);
  const pinClickAt = useRef(0);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const originRef = useRef(origin);
  originRef.current = origin;
  const secondOriginRef = useRef(secondOrigin);
  secondOriginRef.current = secondOrigin ?? null;
  const radiusRef = useRef(radiusKm);
  radiusRef.current = radiusKm;
  /** Set when the parent pans or zooms. Cleared when the search or radius changes. */
  const userMovedRef = useRef(false);

  const locale = useAppStore((s) => s.locale);
  const { t } = useCopy();
  const [ready, setReady] = useState(false);
  const [basemapReady, setBasemapReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(12);
  const [base, setBase] = useState<MapBase>("roadmap");
  const [picked, setPicked] = useState<string | null>(null);
  const [pickedPin, setPickedPin] = useState<MapPin | null>(null);
  const [viewData, setViewData] = useState<MapViewData | null>(null);
  const searchScoped = !itemsOnly && searchPins !== undefined;
  const [mapEpoch, setMapEpoch] = useState(0);
  const [locating, setLocating] = useState(false);
  const [loadGen, setLoadGen] = useState(0);
  const appliedViewKey = useRef("");
  const loadedView = useRef<MapViewData | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const searchPinsRef = useRef(searchPins);
  searchPinsRef.current = searchPins;
  const detailSeq = useRef(0);
  const tileCache = useRef(new Map<string, { box: MapBbox; pins: MapPin[] }>());
  const openPinRef = useRef<(item: DotItem) => void>(() => {});
  openPinRef.current = (item) => {
    pinClickAt.current = Date.now();
    const seq = ++detailSeq.current;
    const fromList = itemsRef.current.find((row) => row.id === item.id || (item.slug && row.slug === item.slug));
    if (fromList) {
      setPicked(fromList.slug);
      setPickedPin(null);
      onSelectRef.current(fromList.slug);
      return;
    }
    if (itemsOnly) return;
    setPicked(item.id);
    if (!("fromPrice" in item)) {
      setPickedPin({
        id: item.id,
        slug: item.slug || "",
        name: item.name,
        nameFr: "nameFr" in item ? item.nameFr || "" : "",
        lat: item.lat,
        lng: item.lng,
        address: "address" in item ? item.address || "" : "",
        city: "city" in item ? item.city || "" : "",
        province: "province" in item ? item.province || "" : "",
        postalCode: "postalCode" in item ? item.postalCode || "" : "",
      });
    }
    if (item.slug) onSelectRef.current(item.slug);
    else onSelectRef.current(null);
    if ("fromPrice" in item) return;
    if (item.slug && "address" in item && item.address) return;
    void mapPinDetail({ data: { id: item.id } }).then((pin) => {
      if (detailSeq.current !== seq || !pin) return;
      if (searchPinsRef.current && !searchPinsRef.current.some((match) => match.id === pin.id)) return;
      setPicked(pin.slug || pin.id);
      setPickedPin(pin);
      if (pin.slug) onSelectRef.current(pin.slug);
    });
  };

  useEffect(() => {
    setBase(readMapBase());
  }, []);

  const selected = useMemo(() => {
    if (!picked) return null;
    const fromList = items.find((item) => item.slug === picked || item.id === picked);
    if (fromList) return fromList;
    if (!itemsOnly && pickedPin && (pickedPin.slug === picked || pickedPin.id === picked)) return mapPinToCard(pickedPin, origin);
    return null;
  }, [items, itemsOnly, picked, pickedPin, origin]);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const dismissRef = useRef<() => void>(() => {});
  dismissRef.current = () => {
    popupBoxRef.current = null;
    setPicked(null);
    onSelectRef.current(null);
  };

  useEffect(() => {
    if (itemsOnly || !searchPins || !picked) return;
    if (searchPins.some((pin) => pin.id === picked || pin.slug === picked)) return;
    detailSeq.current += 1;
    setPicked(null);
    setPickedPin(null);
    onSelectRef.current(null);
  }, [itemsOnly, searchPins, picked]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismissRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let map: KidEaseMap | null = null;
    let watchdog = 0;
    const ac = new AbortController();
    const markers = markersBySlug.current;

    void (async () => {
      try {
        await whenMapHostVisible(el, ac.signal);
      } catch {
        return;
      }
      if (cancelled) return;
      watchdog = window.setTimeout(() => {
        if (cancelled) return;
        setLoadError(MAP_LOAD_TIMEOUT);
        setBasemapReady(false);
        setReady(false);
      }, MAP_VIEW_WAIT_MS);
      try {
        el.innerHTML = "";
        const framed = originRef.current;
        const created = await createKidEaseMap(el, {
          center: { lat: framed.lat, lng: framed.lng },
          zoom: mapZoomForRadius(radiusRef.current),
          mapTypeId: mapTypeIdFor(readMapBase()),
          signal: ac.signal,
          onAuthFailure: () => {
            if (cancelled) return;
            setLoadGen((n) => n + 1);
          },
        });
        if (cancelled) {
          created.map.destroy();
          return;
        }
        map = created.map;
        const latest = originRef.current;
        map.setCenter({ lat: latest.lat, lng: latest.lng });
        map.addListener("zoom_changed", () => {
          const next = map?.getZoom();
          if (typeof next === "number") setZoom(Math.round(next));
        });
        const startZoom = map.getZoom();
        if (typeof startZoom === "number") setZoom(Math.round(startZoom));
        mapRef.current = map;
        mapsApiRef.current = created.maps;
        overlayFactoryRef.current = createListingOverlay;
        setLoadError(null);
        setBasemapReady(true);
        setReady(true);
        setMapEpoch((n) => n + 1);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : MAP_LOAD_TIMEOUT);
          setBasemapReady(false);
          setReady(false);
        }
      } finally {
        window.clearTimeout(watchdog);
      }
    })();

    return () => {
      cancelled = true;
      ac.abort();
      window.clearTimeout(watchdog);
      setReady(false);
      setBasemapReady(false);
      if (map) mapsApiRef.current?.event.clearInstanceListeners(map);
      for (const pin of pinsRef.current) pin.setMap(null);
      pinsRef.current = [];
      pinHitRef.current = () => null;
      youRef.current?.setMap(null);
      youRef.current = null;
      workYouRef.current?.setMap(null);
      workYouRef.current = null;
      circleRef.current?.setMap(null);
      circleRef.current = null;
      circle2Ref.current?.setMap(null);
      circle2Ref.current = null;
      markers.clear();
      map?.destroy();
      mapRef.current = null;
      mapsApiRef.current = null;
      overlayFactoryRef.current = null;
    };
  }, [loadGen]);

  useEffect(() => {
    const map = mapRef.current;
    const el = host.current;
    if (!map || !el || !ready) return;
    const ro = new ResizeObserver(() => {
      mapsApiRef.current?.event.trigger(map, "resize");
    });
    ro.observe(el);
    mapsApiRef.current?.event.trigger(map, "resize");
    return () => ro.disconnect();
  }, [ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    map.setMapTypeId(mapTypeIdFor(base));
    writeMapBase(base);
  }, [base, ready]);

  const itemsFrameKey = itemsOnly ? searchCardsToMapPins(items).map((pin) => `${pin.id}:${pin.lat}:${pin.lng}`).join(",") : "";

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    const el = host.current;
    if (!map || !maps || !el || !ready) return;
    const point = originRef.current;
    const frameKey = radiusFrameKey(point, radiusKm, secondOriginRef.current);
    const cameraKey = backEntryKey ? `${backEntryKey}:${frameKey}` : null;
    const savedCamera = cameraKey ? searchCameras.get(cameraKey) : undefined;
    userMovedRef.current = Boolean(savedCamera);

    const fit = () => {
      if (itemsOnly) {
        circleRef.current?.setMap(null);
        circle2Ref.current?.setMap(null);
        youRef.current?.setMap(null);
        workYouRef.current?.setMap(null);
        const saved = searchCardsToMapPins(itemsRef.current);
        if (!saved.length) return;
        const first = saved[0];
        if (saved.length === 1) {
          map.setCenter({ lat: first.lat, lng: first.lng });
          map.setZoom(13);
          return;
        }
        const bounds = new maps.LatLngBounds(
          { lat: first.lat, lng: first.lng },
          { lat: first.lat, lng: first.lng },
        );
        for (const pin of saved.slice(1)) bounds.extend({ lat: pin.lat, lng: pin.lng });
        map.fitBounds(bounds, el.clientWidth > 0 ? radiusFitPadding(el.clientWidth) : MAP_RADIUS_FIT_PAD);
        return;
      }
      const home = originRef.current;
      const other = secondOriginRef.current;
      const frame = radiusCircleFrame(home, radiusRef.current);
      const box = bboxFromRadius(home, frame.radiusKm);
      map.setCenter({ lat: home.lat, lng: home.lng });
      if (circleRef.current) {
        circleRef.current.setMap(map);
        circleRef.current.setCenter({ lat: home.lat, lng: home.lng });
        circleRef.current.setRadius(frame.meters);
        circleRef.current.setOptions(RADIUS_CIRCLE_STYLE);
      } else {
        circleRef.current = new maps.Circle({
          map,
          center: { lat: home.lat, lng: home.lng },
          radius: frame.meters,
          ...RADIUS_CIRCLE_STYLE,
        });
      }
      if (other) {
        const work = radiusCircleFrame(other, radiusRef.current);
        if (circle2Ref.current) {
          circle2Ref.current.setCenter({ lat: other.lat, lng: other.lng });
          circle2Ref.current.setRadius(work.meters);
          circle2Ref.current.setOptions(RADIUS_CIRCLE_ALT_STYLE);
          circle2Ref.current.setMap(map);
        } else {
          circle2Ref.current = new maps.Circle({
            map,
            center: { lat: other.lat, lng: other.lng },
            radius: work.meters,
            ...RADIUS_CIRCLE_ALT_STYLE,
          });
        }
        if (workYouRef.current) {
          workYouRef.current.setPosition({ lat: other.lat, lng: other.lng });
          workYouRef.current.setMap(map);
        } else {
          workYouRef.current = createYouAreHereDot({
            map,
            position: { lat: other.lat, lng: other.lng },
          });
        }
      } else {
        circle2Ref.current?.setMap(null);
        workYouRef.current?.setMap(null);
      }
      const bounds = new maps.LatLngBounds(
        { lat: box.minLat, lng: box.minLng },
        { lat: box.maxLat, lng: box.maxLng },
      );
      if (other) {
        const workBox = bboxFromRadius(other, frame.radiusKm);
        bounds.extend({ lat: workBox.minLat, lng: workBox.minLng });
        bounds.extend({ lat: workBox.maxLat, lng: workBox.maxLng });
      }
      const pad = el.clientWidth > 0 ? radiusFitPadding(el.clientWidth) : MAP_RADIUS_FIT_PAD;
      if (savedCamera) {
        map.setCenter(savedCamera.centre);
        map.setZoom(savedCamera.zoom);
      } else {
        map.fitBounds(bounds, pad);
      }
      youRef.current?.setPosition({ lat: home.lat, lng: home.lng });
    };

    fit();
    let framing = true;
    const markMoved = () => {
      userMovedRef.current = true;
    };
    const idle = maps.event?.addListenerOnce?.(map, "idle", () => {
      if (!framing || userMovedRef.current) return;
      if (itemsOnly) return;
      const home = originRef.current;
      const frame = radiusCircleFrame(home, radiusRef.current);
      const visible = map.getBounds?.();
      const ne = visible?.getNorthEast?.();
      const sw = visible?.getSouthWest?.();
      const framed =
        ne &&
        sw &&
        boundsCoverRadiusFrame(
          { minLat: sw.lat(), maxLat: ne.lat(), minLng: sw.lng(), maxLng: ne.lng() },
          frame,
        );
      if (framed) return;
      fit();
    });
    const drag = maps.event.addListener(map, "dragstart", markMoved);
    const rememberCamera = cameraKey ? maps.event.addListener(map, "idle", () => {
      const centre = map.getCenter?.();
      const zoom = map.getZoom();
      if (!centre || typeof zoom !== "number") return;
      searchCameras.delete(cameraKey);
      searchCameras.set(cameraKey, { centre: { lat: centre.lat(), lng: centre.lng() }, zoom });
      const oldest = searchCameras.keys().next().value;
      if (searchCameras.size > 20 && oldest) searchCameras.delete(oldest);
    }) : null;
    el.addEventListener("wheel", markMoved, { passive: true });
    el.addEventListener("touchmove", markMoved, { passive: true });
    el.addEventListener("dblclick", markMoved);
    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (!framing || userMovedRef.current) return;
        if (radiusFrameKey(originRef.current, radiusRef.current, secondOriginRef.current) !== frameKey) return;
        maps.event.trigger(map, "resize");
        fit();
      }, 80);
    });
    ro.observe(el);
    if (itemsOnly) {
      youRef.current?.setMap(null);
    } else if (youRef.current) {
      youRef.current.setPosition({ lat: point.lat, lng: point.lng });
      youRef.current.setMap(map);
    } else {
      youRef.current = createYouAreHereDot({
        map,
        position: { lat: point.lat, lng: point.lng },
      });
    }
    return () => {
      framing = false;
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      el.removeEventListener("wheel", markMoved);
      el.removeEventListener("touchmove", markMoved);
      el.removeEventListener("dblclick", markMoved);
      if (idle) maps.event?.removeListener?.(idle);
      maps.event.removeListener(drag);
      if (rememberCamera) maps.event.removeListener(rememberCamera);
    };
  }, [origin.lat, origin.lng, secondOrigin?.lat, secondOrigin?.lng, radiusKm, ready, mapEpoch, itemsOnly, itemsFrameKey, backEntryKey]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    if (itemsOnly) return;
    // Search maps must never replace matching results with worldwide viewport tiles.
    if (!map || !maps || !ready || searchScoped) return;
    let cancelled = false;
    let timer = 0;
    let request = 0;
    let scheduledCamera = "";
    let inflightKey = "";
    const pendingTiles = new Set<string>();
    const readLifetime = new AbortController();

    const publishTiles = (visible: MapBbox, zoomNow: number) => {
      const drawBox = expandBboxByPx(visible, zoomNow, MAP_DRAW_MARGIN_PX);
      const seen = new Set<string>();
      const pins: MapPin[] = [];
      for (const entry of tileCache.current.values()) {
        if (!bboxIntersects(entry.box, drawBox)) continue;
        for (const pin of entry.pins) {
          if (seen.has(pin.id) || !pointInBbox(pin, drawBox)) continue;
          seen.add(pin.id);
          pins.push(pin);
        }
      }
      const signature = `${zoomNow}:${pins.length}:${drawBox.minLat.toFixed(3)}:${drawBox.minLng.toFixed(3)}:${drawBox.maxLat.toFixed(3)}:${drawBox.maxLng.toFixed(3)}`;
      if (appliedViewKey.current === signature) return;
      appliedViewKey.current = signature;
      const data: MapViewData = {
        mode: "pins",
        pins,
        total: pins.length,
        truncated: false,
        bbox: drawBox,
        zoom: zoomNow,
      };
      loadedView.current = data;
      setViewData(data);
    };

    const reads = createCoalescedTask(async () => {
      await whenMapHostVisible(map.getDiv(), readLifetime.signal);
      if (cancelled) return;
      const bounds = map.getBounds?.();
      const ne = bounds?.getNorthEast?.();
      const sw = bounds?.getSouthWest?.();
      const zoomNow = map.getZoom?.();
      if (!ne || !sw || typeof zoomNow !== "number") return;
      const visible = sanitizeMapBbox({
        minLat: sw.lat(),
        maxLat: ne.lat(),
        minLng: sw.lng(),
        maxLng: ne.lng(),
      });
      if (!visible) return;
      if (mapLoadMode(zoomNow) === "pins") {
        const hostEl = map.getDiv?.();
        const tiles = mapTilesForCamera(
          visible,
          zoomNow,
          hostEl?.clientWidth || 360,
          hostEl?.clientHeight || 480,
        );
        const missing = tiles.filter((tile) => {
          const key = mapTileKey(tile, zoomNow);
          return !tileCache.current.has(key) && !pendingTiles.has(key);
        });
        if (tileCache.current.size > 0) publishTiles(visible, zoomNow);
        if (missing.length === 0) return;
        const id = request;
        const keys = missing.map((tile) => mapTileKey(tile, zoomNow));
        for (const key of keys) pendingTiles.add(key);
        const active = () => !cancelled && id === request;
        await runMapTileBatch({
          active,
          retryDelayMs: mapBatchRetryDelayMs,
          sleep: (ms) => waitForMapRetry(ms, readLifetime.signal),
          load: () => withMapReadDeadline(
            (signal) => mapPinTiles({ data: { zoom: zoomNow, tiles: missing }, signal }),
            readLifetime.signal,
          ),
        })
          .then((raw) => {
            if (!active() || !raw) return;
            const byKey = new Map(missing.map((tile) => [mapTileKey(tile, zoomNow), tile]));
            for (const tile of raw.tiles) {
              const box = byKey.get(tile.key);
              if (!box) continue;
              tileCache.current.set(tile.key, { box, pins: decodeMapPinsWire(tile.pins) });
            }
            while (tileCache.current.size > 64) {
              const oldest = tileCache.current.keys().next().value;
              if (typeof oldest !== "string") break;
              tileCache.current.delete(oldest);
            }
            publishTiles(visible, zoomNow);
          })
          .catch(() => {
            /* Retries already ran. The next camera settle asks again. */
          })
          .finally(() => {
            for (const key of keys) pendingTiles.delete(key);
          });
        return;
      }
      const loaded = loadedView.current;
      if (
        !viewportNeedsFetch({
          visible,
          zoom: zoomNow,
          loaded: loaded ? { bbox: loaded.bbox, zoom: loaded.zoom, mode: loaded.mode } : null,
        })
      ) {
        return;
      }
      const key = mapViewCacheKey(visible, zoomNow);
      const cached = readMapViewCache(key);
      if (cached && bboxCovers(cached.bbox, visible)) {
        if (appliedViewKey.current !== key) {
          appliedViewKey.current = key;
          loadedView.current = cached;
          setViewData(cached);
        }
        return;
      }
      if (inflightKey === key) return;
      inflightKey = key;
      const id = request;
      const snapped = cacheMapBbox(visible, zoomNow);
      await withMapReadDeadline(
        (signal) => mapPinsInView({ data: { ...snapped, zoom: zoomNow }, signal }),
        readLifetime.signal,
      )
        .then((raw) => {
          if (inflightKey === key) inflightKey = "";
          if (cancelled || id !== request || !raw || raw.truncated) return;
          const data = coerceMapViewPins(raw);
          writeMapViewCache(key, data);
          appliedViewKey.current = key;
          loadedView.current = data;
          setViewData(data);
        })
        .catch(() => {
          if (inflightKey === key) inflightKey = "";
        });
    });
    const schedule = () => {
      const bounds = map.getBounds?.();
      const ne = bounds?.getNorthEast?.();
      const sw = bounds?.getSouthWest?.();
      const camera = [map.getZoom?.(), ne?.lat(), ne?.lng(), sw?.lat(), sw?.lng()].join(":");
      // A basemap idle event at the same camera must not discard a valid read.
      if (camera !== scheduledCamera) {
        scheduledCamera = camera;
        request += 1;
      }
      window.clearTimeout(timer);
      const wait = loadedView.current || tileCache.current.size > 0 ? MAP_FETCH_DEBOUNCE_MS : 0;
      timer = window.setTimeout(() => reads.run(), wait);
    };
    const listener = maps.event.addListener(map, "idle", schedule);
    schedule();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      readLifetime.abort();
      reads.dispose();
      maps.event.removeListener(listener);
    };
  }, [ready, mapEpoch, itemsOnly, searchScoped]);

  useEffect(() => {
    if (itemsOnly || loadedView.current) return;
    if (searchScoped) return;
    const zoomNow = mapZoomForRadius(radiusKm);
    if (mapLoadMode(zoomNow) !== "pins") return;
    const pins = searchCardsToMapPins(items);
    if (!pins.length) return;
    const box = bboxFromRadius(origin, radiusKm);
    const latPad = (box.maxLat - box.minLat) * 1;
    const lngPad = (box.maxLng - box.minLng) * 1;
    const seeded = projectMapRows(pins, zoomNow, {
      minLat: box.minLat - latPad,
      maxLat: box.maxLat + latPad,
      minLng: box.minLng - lngPad,
      maxLng: box.maxLng + lngPad,
    });
    if (seeded.mode !== "pins" || seeded.pins.length === 0) return;
    const signature = seeded.pins.map((pin) => pin.id).join(",");
    setViewData((current) => {
      if (current?.mode === "pins" && current.pins.map((pin) => pin.id).join(",") === signature) return current;
      return seeded;
    });
  }, [items, origin, radiusKm, itemsOnly, searchScoped]);

  useLayoutEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    const createOverlay = overlayFactoryRef.current;
    if (!map || !maps || !createOverlay || !ready) return;

    const paint = () => {
      for (const pin of pinsRef.current) pin.setMap(null);
      pinsRef.current = [];
      markersBySlug.current.clear();

      const bounds = map.getBounds?.();
      const ne = bounds?.getNorthEast?.();
      const sw = bounds?.getSouthWest?.();
      const frame =
        ne && sw
          ? sanitizeMapBbox({
              minLat: sw.lat(),
              maxLat: ne.lat(),
              minLng: sw.lng(),
              maxLng: ne.lng(),
            })
          : null;
      const scoped = searchScoped && searchPins !== undefined && frame
        ? projectMapRows(searchPins, zoom, frame)
        : null;
      const seeded =
        !searchScoped && frame && (itemsOnly || !viewData || !bboxCovers(viewData.bbox, frame))
          ? listPinsForCamera(searchCardsToMapPins(items), zoom, frame, { itemsOnly })
          : null;
      const view = itemsOnly ? seeded : searchScoped ? scoped : seeded && frame && bboxCovers(seeded.bbox, frame) ? seeded : viewData;
      const drawn = markersForMapView({
        items,
        view,
        zoom,
        bounds: frame,
        atLat: originRef.current.lat,
      });
      const nextPins: AnyPin[] = [];
      const dotPins: DotItem[] = [];
      for (const node of drawn.markers) {
        if (node.kind === "group") {
          const content = clusterEl(node.count, locale === "fr" ? "fr" : "en");
          const overlay = createOverlay({
            map,
            position: { lat: node.lat, lng: node.lng },
            content,
            centered: true,
            zIndex: 40 + Math.min(node.count, 80),
            collision: "REQUIRED",
            onClick: () => {
              userMovedRef.current = true;
              if (clusterStepZoom(node)) {
                map.setZoom(Math.min((map.getZoom() ?? zoom) + 2, 17));
                map.panTo({ lat: node.lat, lng: node.lng });
                return;
              }
              const box = new maps.LatLngBounds(
                { lat: node.minLat, lng: node.minLng },
                { lat: node.maxLat, lng: node.maxLng },
              );
              if (!box.isEmpty()) map.fitBounds(box, MAP_CLUSTER_PAD);
            },
          });
          nextPins.push(overlay);
          continue;
        }
        dotPins.push(node.item);
      }
      const selectedItem = dotPins.find((item) => item.slug === picked);
      const field = mountPinCanvas({
        maps,
        map,
        zoom,
        pins: dotPins.filter((item) => item.id !== picked && item.slug !== picked),
        label: itemsOnly && itemsSource === "saved" ? t("mapSavedCount").replace("{n}", String(markerCount(drawn.markers))) : undefined,
        locale: locale === "fr" ? "fr" : "en",
        onPick: (item) => openPinRef.current(item),
      });
      pinHitRef.current = (event) => field.hitTest?.(event) ?? null;
      nextPins.push(field);
      if (selectedItem && Number.isFinite(selectedItem.lat) && Number.isFinite(selectedItem.lng)) {
        const content = logoPinEl("ke-logo-pin is-active");
        content.tabIndex = 0;
        content.setAttribute("aria-label", pinLabel(selectedItem, locale === "fr" ? "fr" : "en"));
        content.setAttribute("aria-expanded", "true");
        content.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openPinRef.current(selectedItem);
        });
        const overlay = createOverlay({
          map,
          position: { lat: selectedItem.lat, lng: selectedItem.lng },
          content,
          zIndex: 500,
          collision: "REQUIRED",
          onClick: () => openPinRef.current(selectedItem),
        });
        nextPins.push(overlay);
        markersBySlug.current.set(selectedItem.slug, wrapOverlayPin(overlay));
      }
      pinsRef.current = nextPins;
    };

    // Clear previous directory markers before painting either supplied-data mode.
    if (itemsOnly || searchScoped) paint();
    const timer = itemsOnly || searchScoped ? 0 : window.setTimeout(paint, 50);
    const idle = itemsOnly || searchScoped
      ? maps.event.addListener(map, "idle", paint)
      : maps.event.addListenerOnce(map, "idle", paint);

    return () => {
      window.clearTimeout(timer);
      maps.event.removeListener(idle);
      pinHitRef.current = () => null;
    };
  }, [items, itemsOnly, itemsSource, locale, picked, ready, zoom, viewData, mapEpoch, t, searchPins, searchScoped]);

  useEffect(() => {
    const maps = mapsApiRef.current;
    if (!maps) return;
    for (const [id, pin] of markersBySlug.current) {
      pin.setActive(id === picked);
    }
  }, [picked, zoom, items]);

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    const el = host.current;
    if (!map || !maps || !el || !ready) return;
    let down: { x: number; y: number; lat: number; lng: number; zoom: number } | null = null;
    let movedPx = 0;
    const onDown = (event: PointerEvent) => {
      const center = map.getCenter?.();
      down = {
        x: event.clientX,
        y: event.clientY,
        lat: center?.lat?.() ?? Number.NaN,
        lng: center?.lng?.() ?? Number.NaN,
        zoom: map.getZoom?.() ?? Number.NaN,
      };
      movedPx = 0;
    };
    const onMove = (event: PointerEvent) => {
      if (!down) return;
      movedPx = Math.max(movedPx, Math.hypot(event.clientX - down.x, event.clientY - down.y));
    };
    const onClick = (event: MouseEvent) => {
      if (event.detail === 0) return;
      const center = map.getCenter?.();
      const cameraMoved = mapCameraMoved(down, {
        lat: center?.lat?.() ?? Number.NaN,
        lng: center?.lng?.() ?? Number.NaN,
        zoom: map.getZoom?.() ?? Number.NaN,
      });
      if (!mapPointerIsTap({ movedPx, cameraMoved })) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const hit = pinHitRef.current(event);
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      openPinRef.current(hit);
    };
    const listener = maps.event.addListener(map, "click", () => {
      if (Date.now() - pinClickAt.current < 400) return;
      dismissRef.current();
    });
    el.addEventListener("pointerdown", onDown, true);
    el.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointermove", onMove, true);
    el.addEventListener("click", onClick, true);
    return () => {
      maps.event.removeListener(listener);
      el.removeEventListener("pointerdown", onDown, true);
      el.removeEventListener("pointermove", onMove, true);
      window.removeEventListener("pointermove", onMove, true);
      el.removeEventListener("click", onClick, true);
    };
  }, [ready]);

  const popupSlug = selected?.slug ?? null;
  if (popupSlugRef.current !== popupSlug) {
    popupSlugRef.current = popupSlug;
    popupBoxRef.current = null;
    popupPointRef.current = null;
  }

  useEffect(() => {
    const map = mapRef.current;
    const maps = mapsApiRef.current;
    const slug = selected?.slug;
    const lat = selected?.lat;
    const lng = selected?.lng;
    if (!map || !maps || !slug || !Number.isFinite(lat) || !Number.isFinite(lng) || !ready) return;

    let overlay: KidEaseOverlay | null = null;
    const place = () => {
      const el = popupRef.current;
      const hostEl = host.current;
      const current = selectedRef.current;
      const projection = overlay?.getProjection();
      if (!el || !hostEl || !current || !projection) return;
      const point = projection.fromLatLngToContainerPixel(new maps.LatLng(current.lat, current.lng));
      if (!point) return;
      popupPointRef.current = {
        x: point.x,
        y: point.y,
        mapWidth: hostEl.clientWidth,
        mapHeight: hostEl.clientHeight,
      };
      const box = measurePinPopup(el, popupPointRef.current);
      if (!box) return;
      popupBoxRef.current = box;
      applyPinPopupBox(el, box);
    };

    overlay = new maps.OverlayView();
    overlay.onAdd = () => {};
    overlay.draw = () => place();
    overlay.onRemove = () => {};
    overlay.setMap(map);
    const idle = maps.event?.addListener?.(map, "idle", place);
    const raf = window.requestAnimationFrame(place);
    return () => {
      window.cancelAnimationFrame(raf);
      if (idle) maps.event?.removeListener?.(idle);
      overlay?.setMap(null);
    };
  }, [ready, selected?.slug, selected?.lat, selected?.lng]);

  useLayoutEffect(() => {
    const el = popupRef.current;
    const point = popupPointRef.current;
    if (!el || !point) {
      el?.classList.remove("is-placed");
      return;
    }
    const box = measurePinPopup(el, point);
    if (!box) return;
    popupBoxRef.current = box;
    applyPinPopupBox(el, box);
  });

  async function locateMe() {
    userMovedRef.current = true;
    if (onLocate) {
      onLocate();
      return;
    }
    setLocating(true);
    const pos = await getDeviceLocation({ precise: true });
    setLocating(false);
    if (!pos) return;
    mapRef.current?.panTo({ lat: pos.lat, lng: pos.lng });
    mapRef.current?.setZoom(13);
    void hapticLight();
    onRelocate?.(pos);
  }

  function bumpZoom(delta: number) {
    userMovedRef.current = true;
    const map = mapRef.current;
    if (!map) return;
    const next = Math.min(18, Math.max(4, (map.getZoom() ?? zoom) + delta));
    map.setZoom(next);
  }

  return (
    <div className="relative size-full min-h-[280px] overflow-hidden rounded-lg bg-map">
      <div
        ref={host}
        className={loadError ? "hidden" : "ke-map-host !absolute inset-0 !h-full !w-full"}
        style={loadError ? undefined : mapHostStyle}
      />

      {loadError ? (
        <div className="absolute inset-0 z-[500] flex flex-col bg-map">
          <MapUnavailable address={placeLabel} lat={origin.lat} lng={origin.lng} />
          <div className="flex flex-wrap items-center justify-center gap-2 px-4 pb-4">
            <button
              type="button"
              className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-semibold text-fg ring-1 ring-border touch-manipulation"
              onClick={() => {
                setLoadError(null);
                setBasemapReady(false);
                setReady(false);
                setLoadGen((n) => n + 1);
              }}
            >
              {t("mapRetry")}
            </button>
            {onFallback ? (
              <button
                type="button"
                className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-semibold text-fg ring-1 ring-border touch-manipulation"
                onClick={onFallback}
              >
                {t("mapShowList")}
              </button>
            ) : null}
          </div>
        </div>
      ) : !basemapReady ? (
        <div
          className="ke-map-skel pointer-events-none absolute inset-0 z-[1] grid place-items-center px-6 text-center"
          role="status"
          aria-live="polite"
        >
          <p className="text-sm font-medium text-muted">{t("mapLoading")}</p>
        </div>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-[400] h-16 bg-gradient-to-b from-bg/55 to-transparent lg:h-8" />

      <div className="pointer-events-none absolute left-3 top-[4.6rem] z-[400] lg:top-3">
        <span className="inline-flex items-center rounded-full bg-surface px-3 py-1.5 text-xs font-semibold text-fg shadow-card ring-1 ring-border">
          {itemsOnly && itemsSource === "saved"
            ? t("mapSavedOnly")
            : t("mapSearchRadius")
                .replace("{n}", displayDistanceFor(radiusKm, "km", locale))
                .replace("{u}", t("km"))}
        </span>
      </div>

      <div className="ke-map-controls absolute right-3 top-[4.6rem] z-[400] flex flex-col items-end gap-2 lg:top-3">
        <div className="overflow-hidden rounded-full bg-surface text-xs font-medium shadow-card ring-1 ring-border">
          <button
            type="button"
            className={cn("inline-flex min-h-11 min-w-11 items-center justify-center px-3 py-1.5 touch-manipulation", base === "roadmap" ? "bg-primary text-primary-fg" : "text-muted")}
            onClick={() => setBase("roadmap")}
          >
            {t("mapRoad")}
          </button>
          <button
            type="button"
            className={cn("inline-flex min-h-11 min-w-11 items-center justify-center px-3 py-1.5 touch-manipulation", base === "satellite" ? "bg-primary text-primary-fg" : "text-muted")}
            onClick={() => setBase("satellite")}
          >
            {t("mapSat")}
          </button>
        </div>
        <button
          type="button"
          onClick={() => void locateMe()}
          disabled={locating}
          className="grid size-11 place-items-center rounded-full bg-surface text-primary shadow-card ring-1 ring-border"
          aria-label={t("useLocation")}
        >
          <LocateFixed className={cn("size-5", locating && "animate-pulse")} />
        </button>
        <div className="overflow-hidden rounded-full bg-surface shadow-card ring-1 ring-border">
          <button
            type="button"
            onClick={() => bumpZoom(1)}
            className="grid size-11 place-items-center text-fg hover:bg-surface-2"
            aria-label="Zoom in"
          >
            <Plus className="size-4" strokeWidth={2.2} />
          </button>
          <span className="mx-auto block h-px w-6 bg-border" aria-hidden />
          <button
            type="button"
            onClick={() => bumpZoom(-1)}
            className="grid size-11 place-items-center text-fg hover:bg-surface-2"
            aria-label="Zoom out"
          >
            <Minus className="size-4" strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {selected ? (
        <MapPinPopup
          popupRef={popupRef}
          item={selected}
          locale={locale}
          onClose={() => dismissRef.current()}
          t={t}
        />
      ) : null}
    </div>
  );
}

function measurePinPopup(
  el: HTMLElement,
  point: { x: number; y: number; mapWidth: number; mapHeight: number },
) {
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  if (width < 8 || height < 8) return null;
  return placePinPopup({
    pointX: point.x,
    pointY: point.y,
    width,
    height,
    mapWidth: point.mapWidth,
    mapHeight: point.mapHeight,
    padTop: 52,
    padRight: 64,
  });
}

function applyPinPopupBox(el: HTMLElement, box: PinPopupBox) {
  el.style.left = `${box.left}px`;
  el.style.top = `${box.top}px`;
  el.style.setProperty("--ke-caret-x", `${box.caretX}px`);
  el.dataset.placement = box.placement;
  el.classList.add("is-placed");
}

function MapPinPopup({
  item,
  popupRef,
  locale,
  onClose,
  t,
}: {
  item: DaycareCard;
  popupRef: RefObject<HTMLDivElement | null>;
  locale: Locale;
  onClose: () => void;
  t: (key: CopyKey) => string;
}) {
  const origin = useAppStore((s) => s.origin);
  const originSource = useAppStore((s) => s.originSource);
  const name = displayCentreName(locale === "fr" ? item.nameFr || item.name : item.name);
  const away = parentDistanceLabel({
    km: item.distanceKm,
    away: t("km"),
    locale,
    approximate: Boolean(item.addressProtected) || ("radiusM" in item && Number(item.radiusM) >= 500),
    about: t("homeAddressAbout"),
    show:
      isDoorPin(item.lat, item.lng) &&
      item.distanceKm < UNMEASURED_DISTANCE_KM &&
      originIsParentLocation(originSource) &&
      plausibleListingKm(item.distanceKm, item.city, origin.label),
  });
  const areaPostal = "postalCode" in item ? String(item.postalCode || "").replace(/\s+/g, "").slice(0, 3) : "";
  const place = mapPinPlaceLine({
    address: item.addressProtected || ("radiusM" in item && Number(item.radiusM) >= 500) ? "" : displayListingText(item.address),
    city: item.addressPlace || [item.city, areaPostal].filter(Boolean).join(" · "),
    away,
  });
  const ages = standardAgeLabelsForListing(item, locale === "fr" ? "fr" : "en").join(" · ");
  const vacancy = honestVacancy(item);
  const facts = [
    ages,
    vacancy.kind === "open" && vacancy.spots > 0 ? `${vacancy.spots} ${t("spots")}` : "",
    item.live && item.fromPrice > 0 && publicMonthlyFee(item.fromPrice, item) != null
      ? `${money(item.fromPrice, locale)}${t("month")}`
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const approved = publicApprovalEligible(item);
  const verifiedCheck = showVerifiedCheck(item);
  const thumb = mapPinThumb(item.photos);
  const role = useRoleChrome().role;
  const showLivePill = showCardLivePill(Boolean(item.live), approved);
  const subsidy = listingSubsidy(item);
  const offerClaim = publicBrowseClaim({
    role,
    listingActive: item.listingActive,
    claimed: item.claimed,
    live: item.live,
    claimStatus: item.claimStatus,
    claimedAt: item.claimedAt,
  });

  return (
    <div
      ref={popupRef}
      data-ke="map-selected-card"
      data-placement="above"
      role="dialog"
      aria-label={name}
      className="ke-pin-popup rounded-[14px] bg-surface text-fg shadow-card ring-1 ring-border"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        data-ke="map-pin-popup-close"
        className="absolute right-0 top-0 z-[1] grid size-11 place-items-center text-muted"
        aria-label={t("close")}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <X className="size-4" strokeWidth={2.4} />
      </button>
      {isSafeSitemapSlug(item.slug) ? (
        <Link
          to="/daycare/$slug"
          params={{ slug: item.slug }}
          className="flex items-start gap-2 px-2 pb-1.5 pt-2 text-inherit no-underline"
        >
          <PinPopupSummary thumb={thumb} name={name} place={place} facts={facts} approved={approved} approvedLabel={t("kideaseApprovedMarker")} verifiedCheck={verifiedCheck} sponsored={FEATURE_SPONSORED_LISTINGS && item.featuredCity ? t("sponsored") : ""} />
        </Link>
      ) : (
        <div className="flex items-start gap-2 px-2 pb-1.5 pt-2">
          <PinPopupSummary thumb={thumb} name={name} place={place} facts={facts} approved={approved} approvedLabel={t("kideaseApprovedMarker")} verifiedCheck={verifiedCheck} sponsored={FEATURE_SPONSORED_LISTINGS && item.featuredCity ? t("sponsored") : ""} />
        </div>
      )}
      <div className="px-2 pb-2">
        {showLivePill || subsidy || offerClaim ? (
          <div className="mb-2 flex flex-wrap items-center gap-1" data-ke="map-card-pills">
            {showLivePill ? (
              <span data-ke="card-live-pill" className="inline-flex items-center rounded-full bg-[#22C55E] px-2 py-0.5 text-[10px] font-bold leading-none text-[#052e16]">
                {t("live")}
              </span>
            ) : null}
            <SubsidyPill item={item} />
            {offerClaim ? <ClaimListingCta daycareId={item.id} name={name} source="card" /> : null}
          </div>
        ) : null}
        <button
          type="button"
          data-ke="map-pin-directions"
          className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-[12px] bg-surface-2 text-sm font-semibold ring-1 ring-border"
          onClick={(event) => {
            event.stopPropagation();
            void openDirections(item.lat, item.lng, name, {
              address: displayListingText(item.address),
              city: item.city,
              province: item.province,
              postalCode: item.postalCode,
            });
          }}
        >
          <Navigation className="size-4" />
          {t("getDirections")}
        </button>
      </div>
      <span className="ke-pin-caret" aria-hidden />
    </div>
  );
}

function PinPopupSummary({
  thumb,
  name,
  place,
  facts,
  approved,
  approvedLabel,
  verifiedCheck,
  sponsored,
}: {
  thumb: string | null;
  name: string;
  place: string;
  facts: string;
  approved: boolean;
  approvedLabel: string;
  verifiedCheck: boolean;
  sponsored?: string;
}) {
  return (
    <>
      {thumb ? (
        <span data-ke="map-pin-photo" className="mt-0.5 shrink-0">
          <BuildingPhoto
            src={thumb}
            className="aspect-[4/3] w-16 rounded-md object-cover"
            sizes="64px"
            width={128}
            height={96}
          />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 pr-9">
        <p className="line-clamp-2 text-[15px] font-semibold leading-5 tracking-[-0.02em]">{name}</p>
        {sponsored ? (
          <p className="mt-1">
            <span data-ke="sponsored" className="inline-flex items-center rounded-full bg-[#1c2438] px-2 py-0.5 text-[11px] font-semibold leading-none text-white">
              {sponsored}
            </span>
          </p>
        ) : null}
        {place ? <p className="mt-0.5 truncate text-[13px] leading-5 text-muted">{place}</p> : null}
        {facts ? <p className="mt-0.5 truncate text-[13px] leading-5 text-muted">{facts}</p> : null}
        {approved || verifiedCheck ? (
          <p className="mt-0.5 flex flex-wrap items-center gap-1 text-[12px] font-medium leading-4 text-primary" data-ke={approved ? "kidease-approved-marker" : undefined}>
            {approved ? approvedLabel : null}
            {verifiedCheck ? <VerifiedCheck /> : null}
          </p>
        ) : null}
      </span>
    </>
  );
}

function pinAreaRadiusM(item: DotItem): number | null {
  const radius = "mapRadiusM" in item ? item.mapRadiusM : "radiusM" in item ? item.radiusM : null;
  const n = Number(radius);
  return Number.isFinite(n) && n >= 500 ? n : null;
}

function pinLabel(item: { name: string; nameFr?: string }, locale: "en" | "fr") {
  return displayCentreName(locale === "fr" ? item.nameFr || item.name : item.name);
}

function mountPinCanvas(input: {
  maps: KidEaseMaps;
  map: KidEaseMap;
  zoom: number;
  pins: DotItem[];
  label?: string;
  locale: "en" | "fr";
  onPick: (item: DotItem) => void;
}): AnyPin {
  const { maps, map, zoom, pins, label, locale, onPick } = input;
  const drawPx = mapLogoPinPx(zoom);
  const tapPx = mapPinTapPx(zoom);
  const hitPx = Math.max(MAP_DOT_HIT_PX, tapPx / 2);
  const placed: DotItem[] = [];
  const centers: { x: number; y: number }[] = [];
  let focusIndex = -1;
  let canvas: HTMLCanvasElement | null = null;
  const sprite = logoPinImage();
  const field = new maps.OverlayView();
  const hitTest = (event: MouseEvent) => {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return pickNearestMapDot(
      placed,
      centers,
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      hitPx,
    );
  };
  const focusPin = (index: number) => {
    focusIndex = index;
    const item = placed[index];
    if (!canvas) return;
    canvas.setAttribute("aria-label", item ? pinLabel(item, locale) : canvas.dataset.keMapLabel || "Map");
  };
  const moveFocus = (dx: number, dy: number) => {
    if (centers.length === 0) return;
    const origin = focusIndex >= 0 ? centers[focusIndex] : centers[0];
    if (!origin) return;
    let best = -1;
    let bestScore = Infinity;
    for (let i = 0; i < centers.length; i += 1) {
      if (i === focusIndex) continue;
      const point = centers[i];
      if (!point) continue;
      const ox = point.x - origin.x;
      const oy = point.y - origin.y;
      if (dx !== 0 && Math.sign(ox) !== dx) continue;
      if (dy !== 0 && Math.sign(oy) !== dy) continue;
      if (dx !== 0 && Math.abs(ox) < 4) continue;
      if (dy !== 0 && Math.abs(oy) < 4) continue;
      const score = ox * ox + oy * oy;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) focusPin(best);
  };
  field.onAdd = () => {
    const layer = document.createElement("canvas");
    layer.className = "ke-map-pin-canvas";
    layer.style.pointerEvents = "none";
    layer.dataset.keMapLabel = label || `${pins.length} daycares`;
    layer.tabIndex = 0;
    layer.setAttribute("role", "application");
    layer.setAttribute("aria-label", layer.dataset.keMapLabel);
    layer.addEventListener("click", (event) => {
      if (event.detail === 0) {
        const item = placed[focusIndex];
        if (item) onPick(item);
        return;
      }
      const hit = hitTest(event);
      if (!hit) return;
      event.preventDefault();
      event.stopPropagation();
      onPick(hit);
    });
    layer.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const item = placed[focusIndex >= 0 ? focusIndex : 0];
        if (item) onPick(item);
        return;
      }
      const step =
        event.key === "ArrowLeft"
          ? [-1, 0]
          : event.key === "ArrowRight"
            ? [1, 0]
            : event.key === "ArrowUp"
              ? [0, -1]
              : event.key === "ArrowDown"
                ? [0, 1]
                : null;
      if (!step) return;
      event.preventDefault();
      moveFocus(step[0] || 0, step[1] || 0);
    });
    canvas = layer;
    field.getPanes()?.overlayMouseTarget.appendChild(layer);
  };
  field.draw = () => {
    const projection = field.getProjection();
    const surface = canvas;
    if (!projection || !surface) return;
    const mapDiv = map.getDiv?.();
    const width = mapDiv?.clientWidth || surface.parentElement?.clientWidth || 0;
    const height = mapDiv?.clientHeight || surface.parentElement?.clientHeight || 0;
    if (width < 2 || height < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const pixelW = Math.round(width * dpr);
    const pixelH = Math.round(height * dpr);
    if (surface.width !== pixelW || surface.height !== pixelH) {
      surface.width = pixelW;
      surface.height = pixelH;
    }
    surface.style.width = `${width}px`;
    surface.style.height = `${height}px`;
    const bounds = map.getBounds?.();
    const ne = bounds?.getNorthEast?.();
    const sw = bounds?.getSouthWest?.();
    const northWest =
      ne && sw ? projection.fromLatLngToDivPixel(new maps.LatLng(ne.lat(), sw.lng())) : null;
    const frame = mapCanvasFrame({
      width,
      height,
      northWest: northWest ? { x: northWest.x, y: northWest.y } : null,
    });
    surface.style.left = `${frame.originX}px`;
    surface.style.top = `${frame.originY}px`;
    const ctx = surface.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    placed.length = 0;
    centers.length = 0;
    const image = sprite;
    const spriteReady = image.complete && image.naturalWidth > 0;
    for (const item of pins) {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
      const point = projection.fromLatLngToDivPixel(new maps.LatLng(item.lat, item.lng));
      if (!point) continue;
      const local = mapPinCanvasPoint(point, frame);
      if (
        local.x < -MAP_DRAW_MARGIN_PX ||
        local.y < -MAP_DRAW_MARGIN_PX ||
        local.x > width + MAP_DRAW_MARGIN_PX ||
        local.y > height + MAP_DRAW_MARGIN_PX
      ) {
        continue;
      }
      const areaRadius = pinAreaRadiusM(item);
      if (areaRadius) {
        const edge = projection.fromLatLngToDivPixel(new maps.LatLng(item.lat + areaRadius / 111320, item.lng));
        const edgeLocal = edge ? mapPinCanvasPoint(edge, frame) : null;
        const rPx = edgeLocal ? Math.max(10, Math.hypot(edgeLocal.x - local.x, edgeLocal.y - local.y)) : 18;
        ctx.beginPath();
        ctx.arc(local.x, local.y, rPx, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(26, 55, 144, 0.18)";
        ctx.strokeStyle = "#1A3790";
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
        placed.push(item);
        centers.push({ x: local.x, y: local.y });
        continue;
      }
      if (!spriteReady) continue;
      ctx.drawImage(image, local.x - drawPx / 2, local.y - drawPx, drawPx, drawPx);
      placed.push(item);
      centers.push({ x: local.x, y: local.y - drawPx / 2 });
    }
    if (focusIndex >= placed.length) focusIndex = placed.length - 1;
  };
  field.onRemove = () => {
    canvas?.remove();
    canvas = null;
  };
  field.setMap(map);
  if (!sprite.complete) sprite.addEventListener("load", () => field.draw(), { once: true });
  return {
    setMap(next: KidEaseMap | null) {
      field.setMap(next);
    },
    hitTest,
  };
}

let logoPinSprite: HTMLImageElement | null = null;

function logoPinImage() {
  if (!logoPinSprite) {
    logoPinSprite = new Image();
    logoPinSprite.src = LOGO_PIN_URL;
  }
  return logoPinSprite;
}

function logoPinEl(className: string) {
  const content = document.createElement("div");
  content.className = className;
  content.innerHTML = PIN_SVG;
  content.setAttribute("role", "button");
  content.setAttribute("aria-expanded", "false");
  return content;
}

function clusterEl(count: number, locale: "en" | "fr") {
  const content = document.createElement("button");
  content.type = "button";
  content.className = "ke-logo-cluster ke-cluster-bubble";
  const size = clusterBubblePx(count);
  content.style.setProperty("--ke-cluster-size", `${size}px`);
  content.style.width = `${size}px`;
  content.style.height = `${size}px`;
  content.style.fontSize = `${clusterBubbleFontPx(count)}px`;
  content.textContent = clusterCountLabel(count);
  content.setAttribute("aria-label", clusterAriaLabel(count, locale));
  return content;
}

function wrapOverlayPin(overlay: ListingOverlay): SlugPin {
  return {
    setMap(map) {
      overlay.setMap(map);
    },
    setActive(on) {
      const el = overlay.getElement();
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-expanded", on ? "true" : "false");
      overlay.setZIndex(on ? 500 : 10);
    },
  };
}

