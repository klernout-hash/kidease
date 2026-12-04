import { useEffect, useState } from "react";
import { LocateFixed, X } from "lucide-react";
import { isInCanada } from "@/lib/canada-origin";
import { reverseGeocode } from "@/lib/geo";
import {
  locateResult,
  openPlaceSearch,
  promptCity,
  readPromptSnooze,
  shouldShowLocationPrompt,
  snoozeLocationPrompt,
  type PlaceSource,
} from "@/lib/location-prompt";
import { getDeviceLocation } from "@/lib/native";
import { useAppStore } from "@/lib/store";
import { useCopy } from "@/lib/use-copy";

/**
 * One small card for a place that is only a guess (Kyle, 3 Dec 2026): "Showing daycares
 * near {city}." with Use my location, Choose a city, and a quiet close.
 *
 * - The browser is asked for location only after the tap, never on load.
 * - The server renders the card when its own place is a guess, and public/look-boot.js
 *   hides it before first paint on a device that already picked a place or said "not now",
 *   so the rows under it never move.
 * - `locate` lets a page do its own follow-up with the fix (the search page also updates
 *   its query). Without it the fix becomes the origin, remembered as a GPS pick.
 */
export function LocationPrompt({
  bootSource,
  bootLabel,
  role,
  accountPending = false,
  locate,
  inline = false,
}: {
  /** The place the server worked out for this request, before the device has spoken. */
  bootSource: PlaceSource | null | undefined;
  bootLabel: string | null | undefined;
  role: "guest" | "parent" | "other";
  accountPending?: boolean;
  inline?: boolean;
  locate?: (fix: { lat: number; lng: number; accuracyM?: number }) => void;
}) {
  const { t } = useCopy();
  const origin = useAppStore((s) => s.origin);
  const storeSource = useAppStore((s) => s.originSource);
  const chosen = useAppStore((s) => s.originChosen);
  const setOrigin = useAppStore((s) => s.setOrigin);
  const setLocationConsent = useAppStore((s) => s.setLocationConsent);
  // Until the device has spoken the server's place stands, so the first HTML and the
  // first client render agree.
  const source = storeSource ?? bootSource ?? null;
  const city = promptCity(storeSource ? origin.label : bootLabel);
  const [snoozedUntil, setSnoozedUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSnoozedUntil(readPromptSnooze());
    setNow(Date.now());
  }, []);

  const promptInput = { source, chosen: storeSource ? chosen : false, snoozedUntil, now, role, accountPending, city };
  // A signed-in parent's account is still being checked for a place they chose before.
  // Hold the card's space, invisible, so the rows under it do not move when it appears
  // (audit, 3 Dec 2026). It collapses only if the account turns out to have a place.
  const holdSpace = accountPending && shouldShowLocationPrompt({ ...promptInput, accountPending: false });

  async function locateMe() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const fix = await getDeviceLocation({ precise: true });
    const result = locateResult(fix, isInCanada);
    setLocationConsent(fix ? "granted" : "denied");
    setBusy(false);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    if (locate) {
      locate({ lat: result.lat, lng: result.lng, accuracyM: fix?.accuracyM });
      return;
    }
    const label = reverseGeocode(result.lat, result.lng) || t("nearMe");
    // A GPS read is a real pick: it is remembered, and the card is gone for good.
    setOrigin({ lat: result.lat, lng: result.lng, label, explicit: true }, "gps");
  }

  function notNow() {
    setSnoozedUntil(snoozeLocationPrompt());
    setNow(Date.now());
  }

  if (inline) {
    return (
      <>
        <button
          type="button"
          className={accountPending ? "ke-home-place-link invisible" : "ke-home-place-link"}
          disabled={busy || accountPending}
          aria-hidden={accountPending || undefined}
          aria-busy={busy}
          onClick={() => void locateMe()}
        >
          {busy ? t("locating") : t("useLocation")}
        </button>
        <span role="status" className={failed ? "order-last basis-full" : "sr-only"}>{failed ? t("placePromptFail") : ""}</span>
      </>
    );
  }

  if (!holdSpace && !shouldShowLocationPrompt(promptInput)) {
    return null;
  }

  return (
    <section
      className="ke-place-prompt"
      data-ke="place-prompt"
      data-pending={holdSpace ? "1" : undefined}
      aria-label={holdSpace ? undefined : t("placePromptLabel")}
      aria-hidden={holdSpace ? true : undefined}
      inert={holdSpace ? true : undefined}
    >
      <div className="ke-place-prompt-card">
        <p className="ke-place-prompt-text" data-ke="place-prompt-text">
          {t("placePromptNear").replace("{city}", city)}
        </p>
        <div className="ke-place-prompt-actions">
          <button
            type="button"
            className="ke-place-prompt-use"
            data-ke="place-prompt-use"
            aria-busy={busy}
            disabled={busy}
            onClick={() => void locateMe()}
          >
            <LocateFixed className="size-[18px] shrink-0" strokeWidth={2.2} aria-hidden="true" />
            {busy ? t("locating") : t("useLocation")}
          </button>
          <button type="button" className="ke-place-prompt-choose" data-ke="place-prompt-choose" onClick={() => openPlaceSearch()}>
            {t("canadaSearchChoose")}
          </button>
        </div>
        <p className="ke-place-prompt-status" data-ke="place-prompt-status" role="status" aria-live="polite">
          {failed ? t("placePromptFail") : ""}
        </p>
        <button
          type="button"
          className="ke-place-prompt-close"
          data-ke="place-prompt-close"
          aria-label={t("locationConsentLater")}
          title={t("locationConsentLater")}
          onClick={notNow}
        >
          <X className="size-[18px]" strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}

/** "Change" beside the city in the headline line: opens the page's own place search. */
export function ChangePlaceLink({ inline = false }: { inline?: boolean }) {
  const { t } = useCopy();
  return (
    <button type="button" className={inline ? "ke-home-place-link" : "ke-place-change"} data-ke="place-change" onClick={(event) => {
      openPlaceSearch(inline ? event.currentTarget.closest('[data-ke="home-search-hero"]') : undefined);
    }}>
      {t("placeChange")}
    </button>
  );
}
