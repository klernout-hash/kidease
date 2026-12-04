import { LicenceDocumentStatus } from "@/components/licence-document-status";
import { Fragment, useEffect, useRef, useState } from "react";
import { fieldHints, type FieldKind } from "@/lib/field-hints";
import { Camera, ChevronLeft, ChevronRight, Megaphone, Trash2 } from "lucide-react";
import { RequiredMark, fieldErrorClass } from "@/components/required-field";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { ListingHealthPanel } from "@/components/listing-health";
import { ListingReadinessCoach } from "@/components/listing-readiness-coach";
import { VacancyFreshness } from "@/components/vacancy-freshness";
import {
  makeListingCover,
  managedListingPhotos,
  MAX_INTERIOR_PHOTOS,
  MAX_INLINE_LISTING_PHOTOS,
  MAX_LISTING_PHOTOS,
  moveListingPhoto,
  removeListingPhoto,
} from "@/lib/listing-photo";
import {
  downgradeListingPhotoFile,
  LISTING_PHOTO_ACCEPT,
  LISTING_PHOTO_CHECK_TARGET_BYTES,
  LISTING_PHOTO_STORED_TARGET_BYTES,
  listingPhotoByteBudget,
  ListingPhotoPrepareError,
} from "@/lib/listing-photo-downgrade";
import { listingCompleteness, vacancyFreshness, vacancyTimestamp } from "@/lib/listing-readiness";
import { refreshVacancy, updateListing } from "@/lib/server/claims";
import { setHomePublicAddress } from "@/lib/server/home-address-privacy";
import { isHomeDaycare, verifiedOwnerClaim } from "@/lib/home-address-privacy";
import { ListingCultureFields } from "@/components/listing-culture-fields";
import { listingWriterEventProps } from "@/lib/ai/listing-writer";
import { AI_FLAGS } from "@/lib/ai/flags";
import { photoCheckEventProps, sha256Hex, type PhotoWarning } from "@/lib/ai/photo-check";
import { measurePhotoDataUrl } from "@/lib/ai/photo-measure";
import { useAiFeatureFlag } from "@/lib/ai/use-ai-flag";
import { capturePostHogEvent } from "@/lib/posthog";
import { checkListingPhoto } from "@/lib/server/photo-check";
import { storeListingPhoto, type StoreListingPhotoResult } from "@/lib/server/listing-photo-store";
import { ProviderParentFields, parentDeskFromDaycare } from "@/components/provider-parent-fields";
import { parentPartFor, type FamilyGuide, type HostSection } from "@/lib/host-listing";
import { hostCopy } from "@/lib/host-listing-copy";
import { ListingSpacesEditor } from "@/components/listing-spaces-editor";
import { mealOfferingsFromStored } from "@/lib/meal-offerings";
import { WaitlistPulseButton } from "@/components/waitlist-pulse-button";
import { useCopy } from "@/lib/use-copy";
import { standardAgeLabelsForListing } from "@/lib/standard-age-groups";
import type { CopyKey } from "@/lib/copy";
import { isReauthRequiredMessage } from "@/lib/reauth";
import { presentAuthCopy } from "@/lib/auth/present-auth-copy";
import { publicErrorMessage } from "@/lib/public-error";
import { publicPayMessage } from "@/lib/stripe-public-error";
import { useReauthPrompt } from "@/components/reauth-dialog";
import { useInNativeShell } from "@/lib/use-native-shell";
import { formatPlanCad } from "@/lib/upgrade-plans";
import { planPriceHint, PROVIDER_ADDONS, PROVIDER_PLANS, type ProviderAddonId } from "@/lib/provider-plans";
import { startProviderAddonCheckout, startProviderCheckout } from "@/lib/server/provider-subscriptions";
import { openStripeCheckout } from "@/lib/wallets";
import { isPriorityActive } from "@/lib/promos";
import type { Daycare } from "@/lib/types";
import { UploadLimitHint } from "@/components/upload-limit-hint";
import {
  isListingPhotoTooBig,
  isPrivateDocTooBig,
  LISTING_PHOTO_MAX_BYTES,
} from "@/lib/upload-limits";
import {
  licenseDocHref,
  openPrivateDocHref,
  postPrivateDocForm,
} from "@/lib/private-docs";

export function PromotePanel({ daycare }: { daycare: Daycare; onSaved: () => void }) {
  const nativeShell = useInNativeShell();
  const { t, locale } = useCopy();
  const loc = locale === "fr" ? "fr" : "en";
  const [busy, setBusy] = useState<string | null>(null);
  const active = isPriorityActive(daycare.priorityUntil);
  const until = daycare.priorityUntil
    ? new Date(daycare.priorityUntil).toLocaleDateString(loc === "fr" ? "fr-CA" : "en-CA", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";

  async function checkoutPlan(plan: "pro" | "network") {
    setBusy(plan);
    try {
      const result = await startProviderCheckout({
        data: { plan, interval: "month", addons: [], locale: loc },
      });
      if (result.url) {
        await openStripeCheckout(result.url);
        return;
      }
      toast.error(t("stripeCheckoutFailed"));
    } catch (err) {
      toast.error(publicPayMessage(err, t("actionFailed")));
    } finally {
      setBusy(null);
    }
  }

  async function checkoutAddon(addon: ProviderAddonId) {
    setBusy(addon);
    try {
      const result = await startProviderAddonCheckout({
        data: { addon, centreId: daycare.id, locale: loc },
      });
      if (result.url) {
        await openStripeCheckout(result.url);
        return;
      }
      toast.error(t("stripeCheckoutFailed"));
    } catch (err) {
      toast.error(publicPayMessage(err, t("actionFailed")));
    } finally {
      setBusy(null);
    }
  }

  if (nativeShell) return null;

  return (
    <div className="ke-digital-plan mt-4 rounded-xl bg-surface p-4 ring-1 ring-border" data-ke="digital-plan">
      <h3 className="inline-flex items-center gap-2 font-display text-xl">
        <Megaphone className="size-5 text-primary" />
        {t("promoteTitle")}
      </h3>
      <p className="mt-1 max-w-xl text-sm text-muted">{t("promoteLead")}</p>
      {active ? (
        <p className="mt-3 rounded-lg bg-primary/10 px-3 py-2 text-sm text-primary">
          {t("promoteActive")} {until}
        </p>
      ) : null}
      <div className="mt-4 grid gap-2 sm:grid-cols-3">
        {PROVIDER_PLANS.map((plan) => {
          const paid = plan.id === "pro" || plan.id === "network";
          return (
            <div key={plan.id} className="rounded-xl bg-bg px-3 py-3 ring-1 ring-border">
              <p className="text-sm font-medium">{plan.name[loc]}</p>
              <p className="mt-1 font-display text-2xl tabular-nums">{planPriceHint(plan, "month", loc)}</p>
              <p className="mt-1 text-xs text-muted">{plan.tagline[loc]}</p>
              {paid ? (
                <Button className="mt-3" disabled={busy != null} onClick={() => void checkoutPlan(plan.id as "pro" | "network")}>
                  {t("promotePay")}
                </Button>
              ) : (
                <p className="mt-3 text-xs text-muted">{loc === "fr" ? "Inclus. Pas de caisse." : "Included. No checkout."}</p>
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {PROVIDER_ADDONS.map((addon) => (
          <div key={addon.id} className="rounded-xl bg-bg px-3 py-3 ring-1 ring-border">
            <p className="text-sm font-medium">{addon.name[loc]}</p>
            <p className="mt-1 font-display text-2xl tabular-nums">
              {formatPlanCad(addon.amount, loc)}
              {addon.cadence === "month" ? (loc === "fr" ? "/mois" : "/mo") : loc === "fr" ? " une fois" : " once"}
            </p>
            <p className="mt-1 text-xs text-muted">{addon.blurb[loc]}</p>
            <Button className="mt-3" disabled={busy != null} onClick={() => void checkoutAddon(addon.id)}>
              {t("promotePay")}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Field({
  label,
  value,
  onChange,
  name,
  required = false,
  invalid = false,
  french = false,
  kind,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  name?: string;
  required?: boolean;
  invalid?: boolean;
  french?: boolean;
  /** Phone keyboard and autofill (lib/field-hints). */
  kind?: FieldKind;
}) {
  const hints = kind ? fieldHints(kind) : null;
  return (
    <label className="text-sm font-medium text-fg">
      <span>
        {label}
        {required ? <RequiredMark french={french} /> : null}
      </span>
      <input
        name={name}
        {...(hints ?? {})}
        aria-invalid={invalid || undefined}
        aria-required={required || undefined}
        className={cn(
          "mt-1 h-11 w-full rounded-md border border-border bg-bg px-3 text-fg",
          fieldErrorClass(invalid),
        )}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export { LISTING_PHOTO_MAX_BYTES };

/** Journal photos still reject over the byte cap. Listing photos are downgraded before upload. */
export function readListingImage(file: File | undefined, onReady: (dataUrl: string) => void, onTooBig: () => void) {
  if (!file) return;
  if (isListingPhotoTooBig(file.size)) {
    onTooBig();
    return;
  }
  const reader = new FileReader();
  reader.onload = () => onReady(String(reader.result ?? ""));
  reader.readAsDataURL(file);
}

function listingFormState(daycare: Daycare) {
  return {
    name: daycare.name,
    address: daycare.address,
    city: daycare.city,
    province: daycare.province,
    postalCode: daycare.postalCode,
    phone: daycare.phone ?? "",
    email: daycare.contactEmail ?? "",
    spotsInfant: daycare.spotsInfant,
    spotsToddler: daycare.spotsToddler,
    spotsPreschool: daycare.spotsPreschool,
    infantMonthly: daycare.infantMonthly ?? 0,
    toddlerMonthly: daycare.toddlerMonthly ?? 0,
    preschoolMonthly: daycare.preschoolMonthly ?? 0,
    ageMinMonths: daycare.agesKnown ? daycare.ageMinMonths : 12,
    ageMaxMonths: daycare.agesKnown ? daycare.ageMaxMonths : 60,
    hours: daycare.hours,
    licenseNumber: daycare.licenseNumber ?? "",
    licensePhoto: "",
    staffLanguages: daycare.staffLanguages ?? [],
    culturalPrograms: daycare.culturalPrograms ?? [],
    culturalTeamNote: daycare.culturalTeamNote ?? "",
    ...parentDeskFromDaycare(daycare),
  };
}

function listingDeskRevision(daycare: Daycare) {
  return JSON.stringify({
    id: daycare.id,
    name: daycare.name,
    address: daycare.address,
    city: daycare.city,
    province: daycare.province,
    postalCode: daycare.postalCode,
    phone: daycare.phone ?? "",
    email: daycare.contactEmail ?? "",
    spotsInfant: daycare.spotsInfant,
    spotsToddler: daycare.spotsToddler,
    spotsPreschool: daycare.spotsPreschool,
    infantMonthly: daycare.infantMonthly ?? 0,
    toddlerMonthly: daycare.toddlerMonthly ?? 0,
    preschoolMonthly: daycare.preschoolMonthly ?? 0,
    ageMinMonths: daycare.agesKnown ? daycare.ageMinMonths : 12,
    ageMaxMonths: daycare.agesKnown ? daycare.ageMaxMonths : 60,
    hours: daycare.hours,
    licenseNumber: daycare.licenseNumber ?? "",
    licensePhotoOnFile: Boolean(daycare.licensePhotoOnFile),
    staffLanguages: daycare.staffLanguages ?? [],
    culturalPrograms: daycare.culturalPrograms ?? [],
    culturalTeamNote: daycare.culturalTeamNote ?? "",
    parent: parentDeskFromDaycare(daycare),
  });
}

function photoWarningKey(warning: PhotoWarning): CopyKey {
  if (warning === "blurry") return "photoCheckBlurry";
  if (warning === "dark") return "photoCheckDark";
  return "photoCheckDuplicate";
}

function HomeAddressSetting({ daycare }: { daycare: Daycare }) {
  const { t } = useCopy();
  const home = isHomeDaycare(daycare);
  const verified = verifiedOwnerClaim(daycare.claimStatus, daycare.claimedAt);
  const [show, setShow] = useState(daycare.showPublicAddress === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!home) return null;
  return (
    <div className="sm:col-span-2 rounded-xl bg-surface px-3 py-3 ring-1 ring-border" data-ke="home-address-setting">
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="ke-switch"
          checked={show}
          disabled={!verified || busy}
          onChange={(event) => {
            const next = event.target.checked;
            setShow(next);
            setBusy(true);
            setError(null);
            void setHomePublicAddress({ data: { daycareId: daycare.id, show: next } })
              .then(() => {
                toast.success(t("homeAddressSettingSaved"));
              })
              .catch((err: unknown) => {
                setShow(!next);
                setError(err instanceof Error ? err.message : t("homeAddressSettingLocked"));
              })
              .finally(() => setBusy(false));
          }}
        />
        <span>
          <span className="font-medium">{t("homeAddressSetting")}</span>
          <span className="mt-1 block text-muted">
            {verified ? t("homeAddressSettingHelp") : t("homeAddressSettingLocked")}
          </span>
        </span>
      </label>
      {error ? (
        <p className="mt-2 text-sm" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CapacityForm({
  daycare,
  onSaved,
  mode,
  focus,
  guide,
  onGuide,
  onDirtyChange,
}: {
  daycare: Daycare;
  onSaved: () => void;
  mode: "listing" | "licence";
  /** One editor page. Omit to keep the full listing form. */
  focus?: HostSection;
  guide?: FamilyGuide | null;
  onGuide?: (next: FamilyGuide) => Promise<void>;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t, locale } = useCopy();
  const reauth = useReauthPrompt();
  const serverRev = listingDeskRevision(daycare);
  const [appliedRev, setAppliedRev] = useState(serverRev);
  const [state, setState] = useState(() => listingFormState(daycare));
  const [gallery, setGallery] = useState<string[] | null>(null);
  const [photoPick, setPhotoPick] = useState(0);
  const [photoJobs, setPhotoJobs] = useState<{ id: string; name: string; progress: number }[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoNotices, setPhotoNotices] = useState<CopyKey[]>([]);
  const photoCheckOn = useAiFeatureFlag(AI_FLAGS.photoCheck);
  const [licenseError, setLicenseError] = useState<string | null>(null);
  const [pendingLicense, setPendingLicense] = useState<File | null>(null);
  const [licenseNeedsConfirm, setLicenseNeedsConfirm] = useState(false);
  const [licenseBusy, setLicenseBusy] = useState(false);
  const licencePrompting = useRef(false);
  const writerApplied = useRef(false);
  const [guideNotes, setGuideNotes] = useState<FamilyGuide>(guide ?? { dropoff: "", bring: "", handbook: "" });
  const guideKey = `${guide?.dropoff ?? ""}\n${guide?.bring ?? ""}\n${guide?.handbook ?? ""}`;
  const [guideKeyApplied, setGuideKeyApplied] = useState(guideKey);
  if (guideKey !== guideKeyApplied) {
    setGuideKeyApplied(guideKey);
    setGuideNotes(guide ?? { dropoff: "", bring: "", handbook: "" });
  }
  const see = (id: HostSection) => !focus || focus === id;
  const guideDirty =
    (focus === "dropoff" && guideNotes.dropoff !== (guide?.dropoff ?? "")) ||
    (focus === "bring" && guideNotes.bring !== (guide?.bring ?? "")) ||
    (focus === "handbook" && guideNotes.handbook !== (guide?.handbook ?? ""));
  if (appliedRev !== serverRev) {
    setAppliedRev(serverRev);
    setState(listingFormState(daycare));
    setGallery(null);
    setPhotoJobs([]);
    setPendingLicense(null);
    setLicenseNeedsConfirm(false);
    setLicenseError(null);
  }
  const savedParent = parentDeskFromDaycare(daycare);
  const serverPhotos = managedListingPhotos(daycare.photos);
  const galleryDirty =
    gallery !== null && (gallery.length !== serverPhotos.length || gallery.some((src, index) => src !== serverPhotos[index]));
  const feeHint = locale === "fr" ? "Laissez vide si inconnu. Zéro n’est pas gratuit." : "Leave blank if unknown. Zero is not free.";
  const dirty =
    state.name !== daycare.name ||
    state.address !== daycare.address ||
    state.city !== daycare.city ||
    state.province !== daycare.province ||
    state.postalCode !== daycare.postalCode ||
    state.phone !== (daycare.phone ?? "") ||
    state.email !== (daycare.contactEmail ?? "") ||
    state.spotsInfant !== daycare.spotsInfant ||
    state.spotsToddler !== daycare.spotsToddler ||
    state.spotsPreschool !== daycare.spotsPreschool ||
    state.infantMonthly !== (daycare.infantMonthly ?? 0) ||
    state.toddlerMonthly !== (daycare.toddlerMonthly ?? 0) ||
    state.preschoolMonthly !== (daycare.preschoolMonthly ?? 0) ||
    state.ageMinMonths !== (daycare.agesKnown ? daycare.ageMinMonths : 12) ||
    state.ageMaxMonths !== (daycare.agesKnown ? daycare.ageMaxMonths : 60) ||
    state.hours !== daycare.hours ||
    state.licenseNumber !== (daycare.licenseNumber ?? "") ||
    galleryDirty ||
    Boolean(state.licensePhoto) ||
    JSON.stringify(state.staffLanguages) !== JSON.stringify(daycare.staffLanguages ?? []) ||
    JSON.stringify(state.culturalPrograms) !== JSON.stringify(daycare.culturalPrograms ?? []) ||
    state.culturalTeamNote !== (daycare.culturalTeamNote ?? "") ||
    state.tagline !== (daycare.tagline ?? "") ||
    state.description !== (daycare.description ?? "") ||
    state.descriptionFr !== (daycare.descriptionFr ?? "") ||
    state.partTimeMonthly !== (daycare.partTimeMonthly ?? 0) ||
    state.promoText !== (daycare.promoText ?? "") ||
    state.valuesNote !== (daycare.valuesNote ?? "") ||
    state.facilityType !== savedParent.facilityType ||
    state.openingWindow !== savedParent.openingWindow ||
    JSON.stringify(state.scheduleOptions) !== JSON.stringify(savedParent.scheduleOptions) ||
    JSON.stringify(state.programs) !== JSON.stringify(savedParent.programs) ||
    JSON.stringify(state.financial) !== JSON.stringify(savedParent.financial) ||
    JSON.stringify(state.curriculumTags) !== JSON.stringify(savedParent.curriculumTags) ||
    JSON.stringify(state.safetyFeatures) !== JSON.stringify(savedParent.safetyFeatures) ||
    JSON.stringify(state.amenityKeys) !== JSON.stringify(savedParent.amenityKeys) ||
    JSON.stringify(state.mealOfferings) !== JSON.stringify(savedParent.mealOfferings) ||
    guideDirty;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);
  const draft = {
    ...daycare,
    hours: state.hours,
    province: state.province,
    licenseNumber: state.licenseNumber,
    financial: state.financial,
    safetyFeatures: state.safetyFeatures,
    spotsInfant: state.spotsInfant,
    spotsToddler: state.spotsToddler,
    spotsPreschool: state.spotsPreschool,
    infantMonthly: state.infantMonthly,
    toddlerMonthly: state.toddlerMonthly,
    preschoolMonthly: state.preschoolMonthly,
    ageMinMonths: state.ageMinMonths,
    ageMaxMonths: state.ageMaxMonths,
    photos: gallery ?? daycare.photos,
    agesKnown: true,
  };
  const complete = listingCompleteness(draft);
  const vacancy = vacancyFreshness(vacancyTimestamp(daycare));
  const shown = gallery ?? serverPhotos;
  const reserved = shown.length + photoJobs.length;
  const interiorCount = Math.max(0, reserved - (reserved > 0 ? 1 : 0));
  const canAddPhoto = reserved === 0 || (reserved < MAX_LISTING_PHOTOS && interiorCount < MAX_INTERIOR_PHOTOS);

  async function sendLicence(file: File): Promise<"saved" | "confirm" | "error"> {
    setLicenseBusy(true);
    setLicenseError(null);
    try {
      await postPrivateDocForm(licenseDocHref(daycare.id), {}, file);
      setPendingLicense(null);
      setLicenseNeedsConfirm(false);
      confirmAction(t, "licenceUploaded");
      onSaved();
      return "saved";
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      if (isReauthRequiredMessage(raw)) {
        setPendingLicense(file);
        setLicenseNeedsConfirm(true);
        setLicenseError(t("reauthRequired"));
        return "confirm";
      }
      setPendingLicense(null);
      setLicenseNeedsConfirm(false);
      const message = presentAuthCopy(locale, publicErrorMessage(raw, t("actionFailed")));
      setLicenseError(message);
      toast.error(message);
      return "error";
    } finally {
      setLicenseBusy(false);
    }
  }

  async function promptForLicence(): Promise<boolean> {
    if (licencePrompting.current) return false;
    licencePrompting.current = true;
    try {
      return await reauth.prompt();
    } finally {
      licencePrompting.current = false;
    }
  }

  async function confirmLicence() {
    const file = pendingLicense;
    if (!file || licenseBusy) return;
    const ok = await promptForLicence();
    if (!ok) return;
    await sendLicence(file);
  }

  async function addListingPhotos(files: File[]) {
    if (!files.length) return;
    const room = MAX_LISTING_PHOTOS - (shown.length + photoJobs.length);
    if (room <= 0) {
      const message = t("photoAtCap");
      setPhotoError(message);
      toast.error(message);
      return;
    }
    const take = files.slice(0, room);
    if (files.length > room) {
      const message = t("photoOverflow");
      setPhotoError(message);
      toast.error(message);
    } else {
      setPhotoError(null);
    }
    const inlineBytes = listingPhotoByteBudget(MAX_INLINE_LISTING_PHOTOS);
    let local = gallery ?? managedListingPhotos(daycare.photos);
    const setProgress = (id: string, n: number) =>
      setPhotoJobs((jobs) => jobs.map((job) => (job.id === id ? { ...job, progress: n } : job)));
    for (const file of take) {
      const id = `${Date.now()}-${file.name}-${Math.random().toString(36).slice(2, 8)}`;
      setPhotoJobs((jobs) => [...jobs, { id, name: file.name || t("storefrontPhoto"), progress: 8 }]);
      try {
        // Full-quality copy to store on its own; shrinking is 0–60% of the bar.
        const dataUrl = await downgradeListingPhotoFile(file, {
          targetBytes: LISTING_PHOTO_STORED_TARGET_BYTES,
          onProgress: (n) => setProgress(id, Math.round(n * 0.6)),
        });
        let blocked = false;
        if (photoCheckOn) {
          try {
            // The check looks at a small copy, before anything is stored, so a photo it
            // holds back is never made public.
            const checkCopy =
              dataUrl.length <= 440_000
                ? dataUrl
                : await downgradeListingPhotoFile(file, { targetBytes: LISTING_PHOTO_CHECK_TARGET_BYTES });
            setProgress(id, 66);
            const measure = await measurePhotoDataUrl(checkCopy).catch(() => ({ meanLuma: 255, edgeScore: 99 }));
            const existingHashes: string[] = [];
            for (const src of local) existingHashes.push(await sha256Hex(src));
            const result = await checkListingPhoto({
              data: {
                daycareId: daycare.id,
                dataUrl: checkCopy,
                meanLuma: measure.meanLuma,
                edgeScore: measure.edgeScore,
                existingHashes,
              },
            });
            if (result.hold) {
              blocked = true;
              setPhotoNotices((list) => [...list, "photoCheckHeld" satisfies CopyKey].slice(-8) as CopyKey[]);
              capturePostHogEvent("photo_check_held", photoCheckEventProps({ daycare_id: daycare.id }));
            } else if (result.warnings.length) {
              const keys = result.warnings.map(photoWarningKey);
              setPhotoNotices((list) => [...list, ...keys].slice(-8) as CopyKey[]);
              capturePostHogEvent("photo_check_warned", photoCheckEventProps({ daycare_id: daycare.id }));
            }
          } catch {
            blocked = false;
          }
        }
        if (blocked || local.length >= MAX_LISTING_PHOTOS) continue;
        setProgress(id, 75);
        // One photo per request; one retry if the connection drops.
        let stored: StoreListingPhotoResult = { ok: false, reason: "unavailable" };
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            stored = await storeListingPhoto({ data: { daycareId: daycare.id, dataUrl } });
            if (stored.ok || stored.reason !== "unavailable") break;
          } catch {
            stored = { ok: false, reason: "unavailable" };
          }
        }
        setProgress(id, 96);
        if (stored.ok) {
          local = [...local, stored.src];
          setGallery(local);
          continue;
        }
        if (stored.reason === "unavailable" && local.filter((src) => src.startsWith("data:")).length < MAX_INLINE_LISTING_PHOTOS) {
          // Storage is not reachable: keep a smaller copy inside the listing, as before.
          const inline =
            dataUrl.length <= inlineBytes * 1.4 ? dataUrl : await downgradeListingPhotoFile(file, { targetBytes: inlineBytes });
          local = [...local, inline];
          setGallery(local);
          continue;
        }
        const message = t(stored.reason === "unavailable" ? "photoStoreFailed" : "photoTooBig");
        setPhotoError(message);
        toast.error(message);
      } catch (err) {
        const unreadable = err instanceof ListingPhotoPrepareError && err.code === "unreadable";
        const message = t(unreadable ? "photoUnreadable" : "photoTooBig");
        setPhotoError(message);
        toast.error(message);
      } finally {
        setPhotoJobs((jobs) => jobs.filter((job) => job.id !== id));
      }
    }
  }

  return (
    <>
    <form
      className="mt-4 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (saving) return;
        const guideOnly = focus === "bring" || focus === "handbook";
        if (guideOnly) {
          if (!onGuide) return;
          setSaving(true);
          void onGuide(guideNotes)
            .then(() => {
              confirmAction(t, "listingEdits");
              onSaved();
            })
            .catch((err) => toast.error(err instanceof Error ? err.message : t("actionFailed")))
            .finally(() => setSaving(false));
          return;
        }
        setSaving(true);
        void updateListing({
          data: {
            daycareId: daycare.id,
            name: state.name,
            address: state.address,
            city: state.city,
            province: state.province,
            postalCode: state.postalCode,
            phone: state.phone,
            email: state.email,
            storefront: undefined,
            interiors: [],
            managedPhotos: galleryDirty ? (gallery ?? []) : undefined,
            licensePhoto: undefined,
            spotsInfant: state.spotsInfant,
            spotsToddler: state.spotsToddler,
            spotsPreschool: state.spotsPreschool,
            infantMonthly: state.infantMonthly,
            toddlerMonthly: state.toddlerMonthly,
            preschoolMonthly: state.preschoolMonthly,
            ageMinMonths: state.ageMinMonths,
            ageMaxMonths: state.ageMaxMonths,
            hours: state.hours,
            // Licence mode no longer has its own number field; keep the saved value from the details form.
            licenseNumber: mode === "licence" ? (daycare.licenseNumber ?? "") : state.licenseNumber,
            touchVacancy: mode === "listing",
            staffLanguages: state.staffLanguages,
            culturalPrograms: state.culturalPrograms,
            culturalTeamNote: state.culturalTeamNote,
            tagline: state.tagline,
            description: state.description,
            descriptionFr: state.descriptionFr,
            partTimeMonthly: state.partTimeMonthly,
            amenities: state.amenityKeys.join(","),
            facilityType: state.facilityType,
            scheduleOptions: state.scheduleOptions,
            openingWindow: state.openingWindow,
            programs: state.programs,
            financial: state.financial,
            curriculumTags: state.curriculumTags,
            valuesNote: state.valuesNote,
            safetyFeatures: state.safetyFeatures,
            promoText: state.promoText,
            mealOfferings: state.mealOfferings,
          },
        })
          .then(() => onSaved())
          .then(async () => {
            if (focus === "dropoff" && onGuide) await onGuide(guideNotes);
            const photo = galleryDirty;
            const spots =
              state.spotsInfant !== daycare.spotsInfant ||
              state.spotsToddler !== daycare.spotsToddler ||
              state.spotsPreschool !== daycare.spotsPreschool;
            const fees =
              state.infantMonthly !== (daycare.infantMonthly ?? 0) ||
              state.toddlerMonthly !== (daycare.toddlerMonthly ?? 0) ||
              state.preschoolMonthly !== (daycare.preschoolMonthly ?? 0);
            const id =
              photo && !spots && !fees
                ? "photoUploaded"
                : spots && !fees && !photo
                  ? "openingsUpdated"
                  : fees && !spots && !photo
                    ? "feesUpdated"
                    : "listingEdits";
            confirmAction(t, id);
            setGallery(null);
            if (writerApplied.current) {
              capturePostHogEvent("listing_writer_published", listingWriterEventProps({ daycare_id: daycare.id }));
              writerApplied.current = false;
            }
          })
          .catch((err) => toast.error(err instanceof Error ? err.message : t("actionFailed")))
          .finally(() => setSaving(false));
      }}
    >
      {mode === "licence" ? (
        <>
          <p className="text-sm text-muted">{t("licenceUploadLead")}</p>
          {/* The licence number is edited once, in the licence details above. Repeating the field here
              gave two inputs with the same label that could disagree. */}
          {state.licenseNumber ? (
            <p className="text-sm" data-ke="licence-number-readonly">
              <span className="text-muted">{t("licenceNo")}: </span>
              <span className="font-medium">{state.licenseNumber}</span>
            </p>
          ) : null}
          <label className="block text-sm font-medium">
            {t("licensePhoto")}
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="mt-2 block w-full text-sm"
              data-ke="licence-file"
              disabled={licenseBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file || licenseBusy) return;
                if (isPrivateDocTooBig(file.size)) {
                  const message = t("uploadDocTooBig");
                  setLicenseNeedsConfirm(false);
                  setPendingLicense(null);
                  setLicenseError(message);
                  toast.error(message);
                  return;
                }
                void (async () => {
                  const result = await sendLicence(file);
                  if (result !== "confirm") return;
                  const ok = await promptForLicence();
                  if (!ok) return;
                  await sendLicence(file);
                })();
              }}
            />
            <UploadLimitHint hint={t("uploadDocHint")} error={licenseError} />
          </label>
          {licenseNeedsConfirm && pendingLicense ? (
            <div className="space-y-2" data-ke="licence-reauth">
              <p className="text-sm text-fg">{t("reauthKeptFile").replace("{name}", pendingLicense.name)}</p>
              <Button type="button" disabled={licenseBusy} onClick={() => void confirmLicence()}>
                {licenseBusy ? t("reauthChecking") : t("reauthTitle")}
              </Button>
            </div>
          ) : null}
          {daycare.licensePhotoOnFile ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-ok">{t("licenceOnFile")}</p>
              <Button type="button" size="sm" variant="secondary" onClick={() => openPrivateDocHref(licenseDocHref(daycare.id))}>
                {t("licenceViewFile")}
              </Button>
            </div>
          ) : null}
          {/* What KidEase read from the uploaded file, greyed out, and where the review stands. */}
          <LicenceDocumentStatus daycare={daycare} />
        </>
      ) : (
        <>
          {!focus || focus === "health" ? (
            <>
          <ListingReadinessCoach item={draft} variant="editor" />
          <ListingHealthPanel item={{ ...draft, detailsReady: complete.ready, completenessMissing: complete.missing }} />
            </>
          ) : null}
          {see("photos") && mode === "listing" ? (
            <ListingSpacesEditor daycare={daycare} onChanged={onSaved} />
          ) : null}
          {see("photos") && mode !== "listing" ? (
          <>
          {shown.length ? (
            <div data-ke="photo-tour-preview" className="space-y-2">
              <img
                src={shown[Math.min(photoPick, shown.length - 1)]}
                alt={locale === "fr" ? `Photo ${Math.min(photoPick, shown.length - 1) + 1} de ${shown.length}` : `Photo ${Math.min(photoPick, shown.length - 1) + 1} of ${shown.length}`}
                className="aspect-[4/3] w-full rounded-[16px] object-cover"
                width={960}
                height={720}
              />
              <p className="text-sm text-muted">
                {Math.min(photoPick, shown.length - 1) + 1} / {shown.length}
                {Math.min(photoPick, shown.length - 1) === 0
                  ? locale === "fr"
                    ? " · Photo de couverture"
                    : " · Cover photo"
                  : ""}
              </p>
              <p className="text-sm text-muted">
                {locale === "fr"
                  ? "Photos du centre seulement. N’ajoutez pas de photo d’enfant."
                  : "Centre photos only. Do not add a photo of a child."}
              </p>
            </div>
          ) : null}
          <h2 className="text-[24px] font-semibold leading-[30px]">{locale === "fr" ? "Couverture et intérieur" : "Cover and inside"}</h2>
          <p className="text-sm text-muted">
            {locale === "fr"
              ? "La première photo est la couverture. Les suivantes sont à l’intérieur du centre."
              : "The first photo is the cover. The photos after it are inside the centre."}
          </p>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="listing-health-photo" className="font-display text-xl">{t("storefrontPhoto")}</h3>
            <p data-ke="listing-photo-count" className="text-sm tabular-nums text-muted">
              {t("photoCount").replace("{n}", String(shown.length)).replace("{max}", String(MAX_LISTING_PHOTOS))}
            </p>
          </div>
          <h3 className="font-display text-xl">{t("interiors")}</h3>
          <p className="text-sm text-muted">{t("interiorPhotoNote")}</p>
          <UploadLimitHint hint={t("uploadPhotoHint")} error={photoError} />
          {shown.length >= MAX_LISTING_PHOTOS ? <p className="text-sm text-muted">{t("photoAtCap")}</p> : null}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-ke="photo-groups">
            {shown.map((src, i) => (
              <Fragment key={`${i}-${src.slice(-24)}`}>
              {i === 0 ? (
                <h3 className="col-span-full text-sm font-semibold">{locale === "fr" ? "Couverture" : "Cover"}</h3>
              ) : null}
              {i === 1 ? (
                <h3 className="col-span-full text-sm font-semibold">{locale === "fr" ? "À l’intérieur du centre" : "Inside the centre"}</h3>
              ) : null}
              <div data-ke="listing-photo-card" data-photo-group={i === 0 ? "cover" : "inside"} className={cn("rounded-lg bg-bg p-2 ring-1", i === Math.min(photoPick, shown.length - 1) ? "ring-primary" : "ring-border")}>
                <button type="button" className="block w-full touch-manipulation" onClick={() => setPhotoPick(i)} aria-label={locale === "fr" ? `Voir la photo ${i + 1}` : `Show photo ${i + 1}`}>
                <div className="relative">
                  <img src={src} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                  {i === 0 ? (
                    <span className="absolute left-2 top-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-fg">{t("photoCover")}</span>
                  ) : null}
                </div>
                </button>
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-ke="listing-photo-earlier"
                    aria-label={t("photoMoveEarlier")}
                    disabled={i === 0}
                    onClick={() =>
                      setGallery((current) => {
                        const list = current ?? serverPhotos;
                        const index = list.indexOf(src);
                        return index < 0 ? list : moveListingPhoto(list, index, -1);
                      })
                    }
                  >
                    <ChevronLeft className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-ke="listing-photo-later"
                    aria-label={t("photoMoveLater")}
                    disabled={i === shown.length - 1}
                    onClick={() =>
                      setGallery((current) => {
                        const list = current ?? serverPhotos;
                        const index = list.indexOf(src);
                        return index < 0 ? list : moveListingPhoto(list, index, 1);
                      })
                    }
                  >
                    <ChevronRight className="size-4" />
                  </Button>
                  {i > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      data-ke="listing-photo-cover"
                      onClick={() =>
                        setGallery((current) => {
                          const list = current ?? serverPhotos;
                          const index = list.indexOf(src);
                          return index < 0 ? list : makeListingCover(list, index);
                        })
                      }
                    >
                      {t("photoMakeCover")}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    data-ke="listing-photo-delete"
                    aria-label={t("photoDelete")}
                    onClick={() =>
                      setGallery((current) => {
                        const list = current ?? serverPhotos;
                        const index = list.indexOf(src);
                        return index < 0 ? list : removeListingPhoto(list, index);
                      })
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
              </Fragment>
            ))}
            {shown.length === 1 ? (
              <>
                <h3 className="col-span-full text-sm font-semibold">{locale === "fr" ? "À l’intérieur du centre" : "Inside the centre"}</h3>
                <p className="col-span-full text-sm text-muted" data-ke="photo-inside-empty">
                  {locale === "fr"
                    ? "Pas encore de photo de l’intérieur. N’ajoutez pas de photo d’enfant."
                    : "No inside photos yet. Do not add a photo of a child."}
                </p>
              </>
            ) : null}
            {photoJobs.map((job) => (
              <div key={job.id} data-ke="listing-photo-progress" className="flex aspect-[4/3] flex-col justify-end rounded-lg bg-bg p-3 ring-1 ring-border">
                <p className="text-sm text-muted">{t("photoPreparing").replace("{name}", job.name).replace("{n}", String(job.progress))}</p>
                <div
                  className="mt-2 h-1.5 overflow-hidden rounded-full bg-border"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={job.progress}
                  aria-label={job.name}
                >
                  <div className="h-full bg-primary" style={{ width: `${job.progress}%` }} />
                </div>
              </div>
            ))}
            {canAddPhoto ? (
              <label data-ke="listing-photo-add" className="flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-bg px-3 text-center text-sm">
                <span className="inline-flex items-center gap-2 font-medium text-primary">
                  <Camera className="size-4" />
                  {shown.length === 0 ? t("storefrontCta") : t("interiorCta")}
                </span>
                <input
                  type="file"
                  accept={LISTING_PHOTO_ACCEPT}
                  multiple
                  className="sr-only"
                  data-ke="listing-photo-input"
                  onChange={(e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = "";
                    void addListingPhotos(files);
                  }}
                />
              </label>
            ) : null}
          </div>
          {photoNotices.length ? (
            <div className="space-y-1" data-ke="photo-check-notices">
              {photoNotices.map((key, index) => (
                <p key={`${key}-${index}`} className="text-sm" role="alert" data-ke={key === "photoCheckHeld" ? "photo-check-held" : "photo-check-warning"}>
                  {t(key)}
                </p>
              ))}
            </div>
          ) : null}
          </>
          ) : null}
          {!focus ? (
          <>
          <h3 className="font-display text-xl">{t("businessDetails")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("centreName")} value={state.name} onChange={(v) => setState({ ...state, name: v })} />
            <Field label={t("addressLabel")} kind="street" value={state.address} onChange={(v) => setState({ ...state, address: v })} />
            {mode === "listing" ? <HomeAddressSetting daycare={daycare} /> : null}
            <Field label={t("cityLabel")} kind="city" value={state.city} onChange={(v) => setState({ ...state, city: v })} />
            <div id="listing-health-province">
              <Field label={t("provinceLabel")} value={state.province} onChange={(v) => setState({ ...state, province: v })} />
            </div>
            <Field label={t("postalLabel")} kind="postal" value={state.postalCode} onChange={(v) => setState({ ...state, postalCode: v })} />
            <Field label={t("phoneLabel")} kind="work-tel" value={state.phone} onChange={(v) => setState({ ...state, phone: v })} />
            <Field label={t("contactEmail")} kind="work-email" value={state.email} onChange={(v) => setState({ ...state, email: v })} />
            <div id="listing-health-hours">
              <Field label={t("hours")} value={state.hours} onChange={(v) => setState({ ...state, hours: v })} />
            </div>
          </div>
          <div id="listing-health-fees" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Num label={t("spotsInfant")} value={state.spotsInfant} onChange={(n) => setState({ ...state, spotsInfant: n })} />
            <Num label={t("spotsToddler")} value={state.spotsToddler} onChange={(n) => setState({ ...state, spotsToddler: n })} />
            <Num label={t("spotsPreschool")} value={state.spotsPreschool} onChange={(n) => setState({ ...state, spotsPreschool: n })} />
            <Num label={t("infantFee")} value={state.infantMonthly} onChange={(n) => setState({ ...state, infantMonthly: n })} />
            <Num label={t("toddlerFee")} value={state.toddlerMonthly} onChange={(n) => setState({ ...state, toddlerMonthly: n })} />
            <Num label={t("preschoolFee")} value={state.preschoolMonthly} onChange={(n) => setState({ ...state, preschoolMonthly: n })} />
          </div>
          <div id="listing-health-ages" className="grid gap-3 sm:grid-cols-2">
            <Num label={t("ageMin")} value={state.ageMinMonths} onChange={(n) => setState({ ...state, ageMinMonths: n })} />
            <Num label={t("ageMax")} value={state.ageMaxMonths} onChange={(n) => setState({ ...state, ageMaxMonths: n })} />
            {(() => {
              const guessed = !daycare.agesKnown && state.ageMinMonths === 12 && state.ageMaxMonths === 60;
              if (guessed) return null;
              const labels = standardAgeLabelsForListing(
                { agesKnown: true, ageMinMonths: state.ageMinMonths, ageMaxMonths: state.ageMaxMonths },
                locale === "fr" ? "fr" : "en",
              );
              if (!labels.length) return null;
              return (
                <p className="text-sm text-muted sm:col-span-2">
                  {t("agesAccepted")}: {labels.join(" · ")}
                </p>
              );
            })()}
          </div>
          <ListingCultureFields
            value={{
              staffLanguages: state.staffLanguages,
              culturalPrograms: state.culturalPrograms,
              culturalTeamNote: state.culturalTeamNote,
            }}
            onChange={(culture) => setState({ ...state, ...culture })}
          />
          <div id="listing-health-subsidy">
            <div id="listing-health-policies">
              <ProviderParentFields
                daycareId={daycare.id}
                website={daycare.website}
                onWriterApplied={() => {
                  writerApplied.current = true;
                }}
                savedAmenityKeys={parentDeskFromDaycare(daycare).amenityKeys}
              savedMealOfferings={mealOfferingsFromStored(daycare.mealOfferings, daycare.amenities || "")}
                value={parentDeskFromDaycare({ ...daycare, ...state, amenities: state.amenityKeys.join(",") })}
                onChange={(parent) => setState({ ...state, ...parent })}
              />
            </div>
          </div>
          <div id="listing-health-vacancy" className="rounded-lg bg-bg p-4 ring-1 ring-border">
            <VacancyFreshness item={daycare} className="text-sm" />
            {vacancy.kind === "unknown" ? <p className="text-sm text-muted">{t("vacancyUnknownProvider")}</p> : null}
            {vacancy.kind === "stale" ? <p className="text-sm text-muted">{t("vacancyStaleProvider")}</p> : null}
            <p className="mt-2 text-sm text-muted">{t("vacancyRefreshLead")}</p>
            <Button
              type="button"
              variant="secondary"
              className="mt-3"
              disabled={refreshing}
              onClick={() => {
                setRefreshing(true);
                void refreshVacancy({ data: { daycareId: daycare.id } })
                  .then(() => {
                    confirmAction(t, "openingsUpdated");
                    onSaved();
                  })
                  .catch((err) => toast.error(err instanceof Error ? err.message : t("actionFailed")))
                  .finally(() => setRefreshing(false));
              }}
            >
              {t("vacancyRefresh")}
            </Button>
            <WaitlistPulseButton daycareId={daycare.id} onPulsed={onSaved} />
          </div>
          </>
          ) : (
          <>
          {see("name") ? <Field label={t("centreName")} value={state.name} onChange={(v) => setState({ ...state, name: v })} /> : null}
          {see("location") || see("dropoff") ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {see("location") ? (
                <p className="text-sm leading-5 text-muted sm:col-span-2">
                  {locale === "fr"
                    ? "Adresse et heures que les familles peuvent utiliser. Une adresse à domicile reste protégée si ce réglage est activé."
                    : "Address and hours families can use. A home address stays protected when that setting is on."}
                </p>
              ) : null}
              {see("location") ? <Field label={t("addressLabel")} kind="street" value={state.address} onChange={(v) => setState({ ...state, address: v })} /> : null}
              {see("location") ? <HomeAddressSetting daycare={daycare} /> : null}
              {see("location") ? <Field label={t("cityLabel")} kind="city" value={state.city} onChange={(v) => setState({ ...state, city: v })} /> : null}
              {see("location") ? (
                <div id="listing-health-province">
                  <Field label={t("provinceLabel")} value={state.province} onChange={(v) => setState({ ...state, province: v })} />
                </div>
              ) : null}
              {see("location") ? <Field label={t("postalLabel")} kind="postal" value={state.postalCode} onChange={(v) => setState({ ...state, postalCode: v })} /> : null}
              <div id="listing-health-hours">
                <Field label={t("hours")} value={state.hours} onChange={(v) => setState({ ...state, hours: v })} />
              </div>
            </div>
          ) : null}
          {see("contact") ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("phoneLabel")} kind="work-tel" value={state.phone} onChange={(v) => setState({ ...state, phone: v })} />
              <Field label={t("contactEmail")} kind="work-email" value={state.email} onChange={(v) => setState({ ...state, email: v })} />
              {daycare.website ? <p className="text-sm text-muted sm:col-span-2">{daycare.website}</p> : null}
            </div>
          ) : null}
          {see("ages") ? (
            <div id="listing-health-ages" className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-ke="listing-spots">
              <Num label={t("spotsInfant")} value={state.spotsInfant} onChange={(n) => setState({ ...state, spotsInfant: n })} />
              <Num label={t("spotsToddler")} value={state.spotsToddler} onChange={(n) => setState({ ...state, spotsToddler: n })} />
              <Num label={t("spotsPreschool")} value={state.spotsPreschool} onChange={(n) => setState({ ...state, spotsPreschool: n })} />
              <Num label={t("ageMin")} value={state.ageMinMonths} onChange={(n) => setState({ ...state, ageMinMonths: n })} />
              <Num label={t("ageMax")} value={state.ageMaxMonths} onChange={(n) => setState({ ...state, ageMaxMonths: n })} />
            </div>
          ) : null}
          {see("fees") ? (
            <div id="listing-health-fees" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Num label={t("infantFee")} value={state.infantMonthly} blankWhenZero hint={feeHint} onChange={(n) => setState({ ...state, infantMonthly: n })} />
              <Num label={t("toddlerFee")} value={state.toddlerMonthly} blankWhenZero hint={feeHint} onChange={(n) => setState({ ...state, toddlerMonthly: n })} />
              <Num label={t("preschoolFee")} value={state.preschoolMonthly} blankWhenZero hint={feeHint} onChange={(n) => setState({ ...state, preschoolMonthly: n })} />
            </div>
          ) : null}
          {see("languages") ? (
            <ListingCultureFields
              value={{
                staffLanguages: state.staffLanguages,
                culturalPrograms: state.culturalPrograms,
                culturalTeamNote: state.culturalTeamNote,
              }}
              onChange={(culture) => setState({ ...state, ...culture })}
            />
          ) : null}
          {see("safety") ? (
            <>
              <Field label={t("licenceNo")} value={state.licenseNumber} onChange={(v) => setState({ ...state, licenseNumber: v })} />
              <label className="block text-sm font-medium">
                {t("licensePhoto")}
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="mt-2 block w-full text-sm"
                  data-ke="licence-file"
                  disabled={licenseBusy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file || licenseBusy) return;
                    void (async () => {
                      const result = await sendLicence(file);
                      if (result !== "confirm") return;
                      const ok = await promptForLicence();
                      if (!ok) return;
                      await sendLicence(file);
                    })();
                  }}
                />
              </label>
            </>
          ) : null}
          {focus === "dropoff" || focus === "bring" || focus === "handbook" ? (
            <label className="block text-sm">
              {hostCopy(locale).guideDropoff && focus === "dropoff"
                ? hostCopy(locale).guideDropoff
                : focus === "bring"
                  ? hostCopy(locale).guideBring
                  : hostCopy(locale).guideHandbook}
              <textarea
                className="mt-1 min-h-28 w-full rounded-md border border-border bg-bg px-3 py-2"
                value={focus === "dropoff" ? guideNotes.dropoff : focus === "bring" ? guideNotes.bring : guideNotes.handbook}
                maxLength={2000}
                onChange={(event) => {
                  const value = event.target.value;
                  setGuideNotes((current) =>
                    focus === "dropoff"
                      ? { ...current, dropoff: value }
                      : focus === "bring"
                        ? { ...current, bring: value }
                        : { ...current, handbook: value },
                  );
                }}
                onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest" })}
              />
            </label>
          ) : null}
          {focus && parentPartFor(focus) !== "skip" ? (
            <ProviderParentFields
              part={parentPartFor(focus)}
              daycareId={daycare.id}
              website={daycare.website}
              onWriterApplied={() => {
                writerApplied.current = true;
              }}
              savedAmenityKeys={parentDeskFromDaycare(daycare).amenityKeys}
              savedMealOfferings={mealOfferingsFromStored(daycare.mealOfferings, daycare.amenities || "")}
              value={parentDeskFromDaycare({ ...daycare, ...state, amenities: state.amenityKeys.join(",") })}
              onChange={(parent) => setState({ ...state, ...parent })}
            />
          ) : null}
          </>
          )}
        </>
      )}
      <Button type="submit" variant={focus ? "primary" : "secondary"} disabled={!dirty || saving}>
        {t("saveChanges")}
      </Button>
    </form>
    {reauth.dialog}
    </>
  );
}

function Num({
  label,
  value,
  onChange,
  blankWhenZero = false,
  hint,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  blankWhenZero?: boolean;
  hint?: string;
}) {
  return (
    <label className="text-sm">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={blankWhenZero ? 0 : undefined}
        placeholder={blankWhenZero ? "Unknown" : undefined}
        className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3 tabular-nums"
        value={blankWhenZero && value <= 0 ? "" : value}
        onChange={(e) => {
          const raw = e.target.value.trim();
          if (blankWhenZero && raw === "") {
            onChange(0);
            return;
          }
          const next = Number(raw);
          onChange(blankWhenZero && (!Number.isFinite(next) || next <= 0) ? 0 : next);
        }}
      />
      {hint ? <span className="mt-1 block text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  );
}
