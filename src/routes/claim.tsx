import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useShowPayCtas } from "@/components/pay-chrome";
import { useEffect, useRef, useState } from "react";
import { CalendarCheck, CheckCircle2, Globe, Mail, MapPin, Megaphone, MessageCircle, Plus, Smartphone, TrendingUp, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { confirmAction, confirmSuccess } from "@/lib/success-confirm";
import { officialLicenceNumber } from "@/lib/licensing";
import { LISTING_PLACEHOLDER, isFailedPhotoUrl, isOwnerUploadedPhoto, kidEaseListingPhoto, rememberFailedPhoto } from "@/lib/listing-photo";
import { isRealListingPhoto } from "@/lib/listing-readiness";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { PROVIDER_TERMS_VERSION } from "@/lib/legal-copy-v2";
import { previewClaimTarget, searchClaimable, saveClaimFees, startClaim, submitEnrollLicense, verifyClaim, type ClaimHit } from "@/lib/server/claims";
import { ClaimVerifyWizard, type ClaimDeliveryView } from "@/components/claim-wizard";
import { isClaimProduction } from "@/lib/claim-contact";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useCopy } from "@/lib/use-copy";
import { RuntimePaused } from "@/components/runtime-paused";
import { useRuntimeSwitches } from "@/lib/use-runtime-switches";
import { useInNativeShell } from "@/lib/use-native-shell";
import { TurnstileField, useTurnstileToken } from "@/components/turnstile-field";
import { SUPPORT_INBOX_EMAIL } from "@/lib/support";
import { localePath } from "@/lib/locale-path";
import { MARKETING_PAGE_SEO, pageSeoHead } from "@/lib/page-seo";
import { captureMarketplaceFunnel } from "@/lib/marketplace-funnel";
import { capturePostHogEvent } from "@/lib/posthog";
import { trackProductEvent } from "@/lib/track-product-event";
import { SIGNUP_FUNNEL_EVENT, signupFunnelPayload } from "@/lib/signup-funnel";
import { UploadLimitHint } from "@/components/upload-limit-hint";
import { isListingPhotoTooBig } from "@/lib/upload-limits";
import { startClaimLookup, type ClaimLookupState } from "@/lib/claim-lookup";

function claimPhotoSrc(photo: string) {
  if (!photo || !isRealListingPhoto(photo) || isFailedPhotoUrl(photo)) return LISTING_PLACEHOLDER;
  return photo;
}

/** A result card shows the centre's own photo, else a KidEase photo, as listing cards do. */
function claimCardPhotoSrc(photo: string, id: string) {
  if (photo && isOwnerUploadedPhoto(photo) && !isFailedPhotoUrl(photo)) return photo;
  return kidEaseListingPhoto(id);
}

function ClaimHitPhoto({ photo, name, id, compact = false }: { photo: string; name: string; id?: string; compact?: boolean }) {
  const size = compact ? 40 : 76;
  const [src, setSrc] = useState(() => (!compact && id ? claimCardPhotoSrc(photo, id) : claimPhotoSrc(photo)));
  return (
    <img
      src={src}
      alt={compact ? name : ""}
      width={size}
      height={size}
      className={compact ? "mt-0.5 size-10 shrink-0 rounded-md object-cover" : "ke-claim-hit-photo"}
      onError={() => {
        if (src === LISTING_PLACEHOLDER) return;
        rememberFailedPhoto(src);
        setSrc(LISTING_PLACEHOLDER);
      }}
    />
  );
}

export function claimValidateSearch(s: Record<string, unknown>) {
  const q = typeof s.q === "string" ? s.q : "";
  const id = typeof s.id === "string" ? s.id : "";
  const rawPreview = s.preview;
  const preview = typeof rawPreview === "string" ? rawPreview : typeof rawPreview === "number" ? String(rawPreview) : "";
  return {
    ...(q ? { q } : {}),
    ...(id ? { id } : {}),
    ...(preview && !isClaimProduction() ? { preview } : {}),
  };
}

export const Route = createFileRoute("/claim")({
  head: () => pageSeoHead(MARKETING_PAGE_SEO.claim),
  validateSearch: claimValidateSearch,
  component: ClaimRoute,
});

function ClaimRoute() {
  return <ClaimPage search={Route.useSearch()} />;
}

export function ClaimPage({ search }: { search: ReturnType<typeof claimValidateSearch> }) {
  const q0 = search.q ?? "";
  const id0 = search.id ?? "";
  const [selected, setSelected] = useState<{ id: string; name: string; city: string; province: string } | null>(null);
  const [selectedMiss, setSelectedMiss] = useState(false);
  const { t, locale } = useCopy();
  const claimOn = useRuntimeSwitches().claimListing;
  const nativeShell = useInNativeShell();
  const showPayCtas = useShowPayCtas();
  const { user, isPending } = useCurrentUserState();
  const navigate = useNavigate();
  const [q, setQ] = useState(q0);
  const [lookup, setLookup] = useState<ClaimLookupState<ClaimHit>>({ query: "", status: "idle", hits: [] });
  const [lookupRetry, setLookupRetry] = useState(0);
  const hits = lookup.status === "ready" && lookup.query === q.trim() ? lookup.hits : [];
  const lookupBusy = q.trim().length >= 2 && (lookup.query !== q.trim() || lookup.status === "loading");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ daycareId: string; name: string; delivery: ClaimDeliveryView } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [feesNote, setFeesNote] = useState<string | null>(null);
  const [enroll, setEnroll] = useState({ name: "", email: "", centre: "", city: "", phone: "", body: "", daycareId: "" });
  const [enrollLicense, setEnrollLicense] = useState("");
  const [enrollLicenseError, setEnrollLicenseError] = useState<string | null>(null);
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollHits, setEnrollHits] = useState<ClaimHit[]>([]);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [enrollManual, setEnrollManual] = useState(false);
  const enrollBox = useRef<HTMLDivElement>(null);
  const enrollFileRef = useRef<HTMLInputElement>(null);
  const claimChallenge = useTurnstileToken();
  const enrollChallenge = useTurnstileToken();

  useEffect(() => {
    setOpen(q.trim().length >= 2);
    return startClaimLookup(q, (term, signal) => searchClaimable({ data: term, signal }), setLookup);
  }, [q, lookupRetry]);

  useEffect(() => {
    if (!id0 || !user) return;
    void begin(id0);
  }, [id0, user]);

  useEffect(() => {
    if (!id0 || user) {
      setSelected(null);
      setSelectedMiss(false);
      return;
    }
    let live = true;
    void previewClaimTarget({ data: id0 })
      .then((row) => {
        if (!live) return;
        setSelected(row);
        setSelectedMiss(!row);
      })
      .catch(() => {
        if (live) setSelectedMiss(true);
      });
    return () => {
      live = false;
    };
  }, [id0, user]);

  useEffect(() => {
    if (!user || user.isDevFallback) return;
    setEnroll((s) => ({
      ...s,
      name: s.name || user.displayName || "",
      email: s.email || user.primaryEmail || "",
    }));
  }, [user]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#enroll") return;
    const el = document.getElementById("enroll");
    if (!el) return;
    if (el instanceof HTMLDetailsElement) el.open = true;
    const tmr = window.setTimeout(() => {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    return () => window.clearTimeout(tmr);
  }, []);

  useEffect(() => {
    const term = enroll.centre.trim();
    if (enrollManual || term.length < 2) {
      if (term.length < 2) setEnrollHits([]);
      return;
    }
    let live = true;
    const tmr = window.setTimeout(() => {
      void searchClaimable({ data: term }).then((rows) => {
        if (!live) return;
        setEnrollHits(rows);
        setEnrollOpen(true);
      });
    }, 180);
    return () => {
      live = false;
      window.clearTimeout(tmr);
    };
  }, [enroll.centre, enrollManual]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!enrollBox.current?.contains(e.target as Node)) setEnrollOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  async function begin(daycareId: string, name?: string) {
    if (name) setQ(name);
    setOpen(false);
    if (!user) {
      trackProductEvent("claim_started", { source: "claim", surface: "login" });
      capturePostHogEvent(SIGNUP_FUNNEL_EVENT, signupFunnelPayload("claim_started", { source: "claim" }));
      void navigate({
        to: locale === "fr" ? "/fr/login" : "/login",
        search: {
          next: `${localePath("/claim", locale)}?id=${daycareId}`,
          intent: "up",
          role: "provider",
          desk: "provider",
        },
      });
      return;
    }
    setBusy(true);
    try {
      const res = await startClaim({ data: daycareId });
      captureMarketplaceFunnel({ step: "claim", source: "claim", dest_path: "/claim" });
      trackProductEvent("claim_started", { source: "claim", surface: "desk" });
      capturePostHogEvent(SIGNUP_FUNNEL_EVENT, signupFunnelPayload("claim_started", { source: "claim" }));
      if (res.alreadyOwned) {
        confirmSuccess({ variant: "toast", title: t("claimOwned") });
        void navigate({ to: "/provider" });
        return;
      }
      const delivery: ClaimDeliveryView =
        res.delivery === "sent" && res.mask
          ? { kind: "sent", channel: "email", mask: res.mask }
          : { kind: "manual", reason: res.reason || "no_verified_contact" };
      setSubmitted(false);
      setClaimError(null);
      setPending({ daycareId: res.daycareId, name: res.centreName ?? t("provider"), delivery });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("claimFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function verify(input: { code: string; license: string; acceptTerms: boolean }) {
    if (!pending || busy) return;
    if (!input.license.startsWith("data:image") && !input.license.startsWith("data:application/pdf")) {
      setClaimError(t("licensePhoto"));
      return;
    }
    if (!input.acceptTerms) {
      setClaimError(locale === "fr" ? "Acceptez les Conditions des fournisseurs." : "Accept the Provider Terms to continue.");
      return;
    }
    setBusy(true);
    setClaimError(null);
    try {
      await verifyClaim({
        data: {
          acceptTermsVersion: PROVIDER_TERMS_VERSION,
          locale,
          daycareId: pending.daycareId,
          code: input.code,
          licensePhoto: input.license,
          turnstileToken: claimChallenge.token,
        },
      });
      setSubmitted(true);
      confirmAction(t, "claimSubmitted");
    } catch (err) {
      const message = err instanceof Error ? err.message : t("claimFailed");
      setClaimError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function saveFees(fees: { infantMonthly: string; toddlerMonthly: string; preschoolMonthly: string }) {
    if (!pending || busy) return;
    setBusy(true);
    try {
      await saveClaimFees({
        data: {
          daycareId: pending.daycareId,
          infantMonthly: fees.infantMonthly,
          toddlerMonthly: fees.toddlerMonthly,
          preschoolMonthly: fees.preschoolMonthly,
        },
      });
      setFeesNote(t("claimFeesSaved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("claimFailed"));
    } finally {
      setBusy(false);
    }
  }

  function rejectLicense(input?: HTMLInputElement | null) {
    const message = t("uploadClaimDocTooBig");
    setEnrollLicenseError(message);
    setEnrollLicense("");
    if (input) input.value = "";
    toast.error(message);
  }

  function readLicense(file: File | undefined, input?: HTMLInputElement | null) {
    if (!file) return;
    if (isListingPhotoTooBig(file.size)) {
      rejectLicense(input);
      return;
    }
    setEnrollLicenseError(null);
    const reader = new FileReader();
    reader.onload = () => setEnrollLicense(String(reader.result ?? ""));
    reader.readAsDataURL(file);
  }

  async function sendEnroll(e: React.FormEvent) {
    e.preventDefault();
    const picked = enrollFileRef.current?.files?.[0];
    if (picked && isListingPhotoTooBig(picked.size)) {
      rejectLicense(enrollFileRef.current);
      return;
    }
    if (!enrollLicense.startsWith("data:image") && !enrollLicense.startsWith("data:application/pdf")) {
      toast.error(t("licensePhoto"));
      return;
    }
    setEnrollBusy(true);
    try {
      await submitEnrollLicense({
        data: {
          name: enroll.name,
          email: enroll.email,
          centre: enroll.centre,
          city: enroll.city,
          phone: enroll.phone,
          body: enroll.body,
          licensePhoto: enrollLicense,
          daycareId: enroll.daycareId || undefined,
          turnstileToken: enrollChallenge.token,
        },
      });
      confirmAction(t, "applicationSubmitted");
      setEnroll({ name: "", email: "", centre: "", city: "", phone: "", body: "", daycareId: "" });
      setEnrollLicense("");
    } catch {
      toast.error(t("contactSendFailed").replace("{email}", SUPPORT_INBOX_EMAIL));
    } finally {
      setEnrollBusy(false);
    }
  }

  const previewWizard = ((): "pending" | "fees" | 1 | 2 | 3 | null => {
    if (isClaimProduction()) return null;
    const raw = search.preview;
    if (raw === "pending" || raw === "fees") return raw;
    if (raw === "1" || raw === "code") return 1;
    if (raw === "2" || raw === "licence") return 2;
    if (raw === "3" || raw === "terms") return 3;
    return null;
  })();

  const partnerPerks = (
    [
      [Users, "perkParents"],
      [Megaphone, "perkBrand"],
      [Globe, "perkPage"],
      [CalendarCheck, "perkSpots"],
      [MessageCircle, "perkChat"],
      [MapPin, "perkNear"],
      [Smartphone, "perkMobile"],
      [Wallet, "perkPayLive"],
      [TrendingUp, "perkGrow"],
    ] as const
  )
    // In-app payments perk only when SHOW_PAY_CTAS is on (off today) and never in native shells.
    .filter((entry) => !((nativeShell || !showPayCtas) && entry[1] === "perkPayLive"))
    .filter((entry) => !(nativeShell && entry[1] === "perkMobile"));

  if (!claimOn) {
    return (
      <Shell>
        <main className="ke-gutter mx-auto w-full max-w-3xl py-12" data-ke="claim-paused">
          <RuntimePaused id="claimListing" />
        </main>
      </Shell>
    );
  }

  // The six reasons Kyle approved for this page (3 Dec 2026), in the approved order.
  const pagePerks = (["perkPage", "perkNear", "perkSpots", "perkChat", "perkMobile", "perkGrow"] as const).filter((key) =>
    partnerPerks.some((entry) => entry[1] === key),
  );
  const wizardOpen = Boolean(pending || previewWizard);
  const resultsOpen = open && q.trim().length >= 2;

  return (
    <Shell>
      <main className="ke-gutter mx-auto w-full max-w-none" data-ke="claim-page" data-commerce={nativeShell ? "hidden" : "web"}>
        <div className="ke-nl-wrap">
        {wizardOpen ? (
          <>
            <h1 className="ke-nl-h1">{t("claimFindTitle")}</h1>
            <ClaimVerifyWizard
              centreName={pending?.name || (locale === "fr" ? "Centre exemple" : "Example centre")}
              delivery={pending?.delivery || { kind: "manual", reason: "no_verified_contact" }}
              busy={busy}
              error={claimError}
              submitted={submitted}
              feesNote={feesNote}
              startStep={previewWizard || undefined}
              challenge={<TurnstileField onToken={claimChallenge.onToken} />}
              onResend={() => {
                if (pending) void begin(pending.daycareId, pending.name);
              }}
              onSubmit={(input) => void verify(input)}
              onSaveFees={(fees) => void saveFees(fees)}
            />
          </>
        ) : (
          <>
            <div className="ke-claim-top">
              <h1 className="ke-nl-h1">{t("claimFindTitle")}</h1>
              <p className="ke-nl-sub">{t("claimSub")}</p>
              <label htmlFor="claim-find" className="sr-only">
                {t("claimSearchPh")}
              </label>
              <input
                id="claim-find"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onFocus={() => q.trim().length >= 2 && setOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setOpen(false);
                }}
                placeholder={t("claimSearchPh")}
                autoComplete="off"
                data-ke="claim-find"
                aria-describedby={open && !lookupBusy && lookup.status === "error" ? "claim-lookup-error" : "claim-find-hint"}
                className="ke-claim-find"
              />
              <p id="claim-find-hint" className="ke-nl-hint">
                {t("claimFindLead")}
              </p>
              <img className="ke-claim-hero-pic" src="/photos/demo/daycare-03.webp" alt="" width={520} height={400} loading="lazy" decoding="async" />
              {resultsOpen ? (
                <h2 className="ke-nl-h2 ke-claim-results-title" data-ke="claim-results-title">
                  {t("claimResultsFor").replace("{q}", q.trim())}
                </h2>
              ) : null}
              {resultsOpen ? (
                <ul aria-busy={lookupBusy} className="ke-claim-hits" data-ke="claim-hits">
                  {lookupBusy ? (
                    <li className="ke-nl-card ke-claim-note" role="status">{t("loading")}</li>
                  ) : lookup.status === "error" ? (
                    <li className="ke-nl-card ke-claim-note">
                      <p id="claim-lookup-error" role="alert" data-ke="claim-lookup-error">
                        {locale === "fr"
                          ? "La recherche n’a pas abouti. Réessayez pour trouver votre centre."
                          : "We couldn’t search for your centre. Try again."}
                      </p>
                      <Button type="button" variant="secondary" onClick={() => setLookupRetry((attempt) => attempt + 1)}>
                        {t("tryAgain")}
                      </Button>
                    </li>
                  ) : lookup.status === "ready" && hits.length === 0 ? (
                    <li className="ke-nl-card ke-claim-note" role="status">{t("claimNoMatch")}</li>
                  ) : (
                    hits.map((h) => (
                      <li key={h.id} className="ke-nl-card ke-claim-hit" data-claimed={h.claimed ? "true" : undefined}>
                        <ClaimHitPhoto photo={h.photo} name={h.name} id={h.id} />
                        <span className="ke-claim-hit-text">
                          <b>{h.name}</b>
                          <span>
                            {h.address}, {h.city} {h.province} {h.postalCode}
                          </span>
                          {officialLicenceNumber(h.licenseNumber, h.id) ? (
                            <span>
                              {t("licenceNo")} {officialLicenceNumber(h.licenseNumber, h.id)}
                            </span>
                          ) : null}
                        </span>
                        <span className="ke-claim-hit-act">
                          {h.claimed ? (
                            <span className="ke-nl-tag">{t("alreadyClaimed")}</span>
                          ) : (
                            <button
                              type="button"
                              className="ke-nl-btn ke-nl-btn-sm"
                              disabled={busy || lookupBusy || isPending}
                              aria-label={`${t("claimThis")}: ${h.name}`}
                              onClick={() => void begin(h.id, h.name)}
                            >
                              {t("claimHitCta")}
                            </button>
                          )}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              ) : null}
            </div>
            {selected && !user ? (
              <section className="ke-nl-card ke-nl-pad ke-claim-selected" data-ke="claim-selected">
                <h2 className="ke-nl-h3">{selected.name}</h2>
                <p className="ke-nl-hint">{[selected.city, selected.province].filter(Boolean).join(", ")}</p>
                <button type="button" className="ke-nl-btn" onClick={() => void begin(selected.id, selected.name)}>
                  {t("claimThis")}
                </button>
              </section>
            ) : null}
            {selectedMiss && !user ? (
              <p className="ke-nl-hint" role="status" data-ke="claim-selected-miss">
                {t("claimNoMatch")}
              </p>
            ) : null}
            <div className="ke-nl-card ke-nl-wide ke-claim-missing" data-ke="claim-missing">
              <span className="ke-nl-icon ke-nl-icon-lg" aria-hidden="true">
                <Plus />
              </span>
              <span className="ke-nl-wide-text">
                <b>{t("claimMissing")}</b>
                <span>{t("claimMissingSub")}</span>
              </span>
              <Link to="/provider" search={{ desk: "listings" }} hash="list-new" className="ke-nl-btn ke-nl-btn-soft ke-nl-btn-sm">
                {t("listCentre")}
              </Link>
            </div>

            <section aria-labelledby="claim-how-title" data-ke="claim-why-steps">
              <h2 id="claim-how-title" className="ke-nl-h2">
                {t("claimHowTitle")}
              </h2>
              <ol className="ke-claim-steps">
                {(
                  [
                    ["claimStep1", "claimStep1Body"],
                    ["claimStep2", "claimStep2Body"],
                    ["claimStep3", "claimStep3Body"],
                  ] as const
                ).map(([title, body], i) => (
                  <li key={title} className="ke-nl-card ke-claim-step">
                    <span className="ke-claim-step-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>
                      <b>{t(title)}</b>
                      <span>{t(body)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}

        <section aria-labelledby="claim-perks-title" data-ke="claim-perks">
          <h2 id="claim-perks-title" className="ke-nl-h2">
            {t("partnerPerksTitle")}
          </h2>
          <ul className="ke-nl-card ke-claim-perks">
            {pagePerks.map((key) => (
              <li key={key}>
                <CheckCircle2 aria-hidden="true" />
                <span>{t(key)}</span>
              </li>
            ))}
          </ul>
        </section>

        <h2 className="ke-nl-h2">{t("claimHandTitle")}</h2>
        <details id="enroll" className="ke-nl-card ke-nl-pad ke-claim-hand scroll-mt-24">
          <summary>
            <span className="ke-claim-hand-lead">{t("claimHandBody")}</span>
            <span className="ke-nl-btn">
              <Mail aria-hidden="true" />
              {t("claimHandCta")}
            </span>
          </summary>
        <form onSubmit={sendEnroll} className="ke-nl-form space-y-3">
          <h3 className="ke-nl-h3">{t("enrollFormTitle")}</h3>
          <p className="text-sm text-muted">{t("enrollFormLead")}</p>
          <p className="text-sm font-semibold">{t("daycareEnrollLead")}</p>
          <label className="block text-sm font-medium">
            {t("name")}
            <input required className="ke-input mt-1" value={enroll.name} onChange={(e) => setEnroll((s) => ({ ...s, name: e.target.value }))} autoComplete="name" />
          </label>
          <label className="block text-sm font-medium">
            {t("email")}
            <input required type="email" className="ke-input mt-1" value={enroll.email} onChange={(e) => setEnroll((s) => ({ ...s, email: e.target.value }))} autoComplete="email" />
          </label>
          <label className="block text-sm font-medium">
            {t("enrollCentre")}
            <div ref={enrollBox} className="relative mt-1">
              <input
                required
                className="ke-input"
                value={enroll.centre}
                autoComplete="off"
                placeholder={t("enrollPickHint")}
                onFocus={() => setEnrollOpen(true)}
                onChange={(e) => {
                  setEnrollManual(false);
                  setEnroll((s) => ({ ...s, centre: e.target.value, daycareId: "" }));
                }}
              />
              {enrollOpen ? (
                <ul className="z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-xl bg-surface py-1 shadow-card ring-1 ring-border">
                  <li>
                    <button
                      type="button"
                      className="flex w-full items-start gap-3 px-3 py-2.5 text-start hover:bg-bg"
                      onClick={() => {
                        setEnrollManual(true);
                        setEnrollOpen(false);
                      }}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{t("enrollManual")}</span>
                        <span className="mt-0.5 block text-sm text-muted">{t("enrollManualHint")}</span>
                      </span>
                    </button>
                  </li>
                  {enrollHits.map((h) => (
                    <li key={h.id}>
                      <button
                        type="button"
                        className="flex w-full items-start gap-3 px-3 py-2.5 text-start hover:bg-bg"
                        onClick={() => {
                          setEnroll((s) => ({
                            ...s,
                            centre: h.name,
                            city: [h.city, h.province].filter(Boolean).join(", "),
                            phone: h.phone || s.phone,
                            daycareId: h.id,
                          }));
                          setEnrollManual(false);
                          setEnrollOpen(false);
                        }}
                      >
                        <ClaimHitPhoto photo={h.photo} name={h.name} compact />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{h.name}</span>
                          <span className="mt-0.5 block truncate text-sm text-muted">
                            {h.address}, {h.city} {h.province}
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </label>
          <label className="block text-sm font-medium">
            {t("enrollCity")}
            <input required className="ke-input mt-1" value={enroll.city} onChange={(e) => setEnroll((s) => ({ ...s, city: e.target.value }))} />
          </label>
          <label className="block text-sm font-medium">
            {t("enrollPhone")}
            <input className="ke-input mt-1" value={enroll.phone} onChange={(e) => setEnroll((s) => ({ ...s, phone: e.target.value }))} type="tel" inputMode="tel" autoComplete="tel" />
          </label>
          <label className="block text-sm font-medium">
            {t("licensePhoto")}
            <span className="mt-1 block text-xs font-normal text-muted">{t("licenceUploadLead")}</span>
            <input
              ref={enrollFileRef}
              required
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="mt-2 block min-h-11 w-full rounded-xl bg-bg px-3 py-2 text-sm text-fg ring-1 ring-border file:mr-3 file:min-h-11 file:rounded-full file:border-0 file:bg-primary file:px-4 file:text-sm file:font-medium file:text-primary-fg"
              data-ke="enroll-license-file"
              onChange={(e) => readLicense(e.target.files?.[0], e.currentTarget)}
            />
            <UploadLimitHint hint={t("uploadClaimDocHint")} error={enrollLicenseError} />
          </label>
          {enrollLicense.startsWith("data:image") ? (
            <img src={enrollLicense} alt={t("claimLicenseAlt")} className="max-h-40 rounded-md object-contain ring-1 ring-border" />
          ) : enrollLicense ? (
            <p className="text-sm text-muted">{t("claimPdfSelected")}</p>
          ) : null}
          <label className="block text-sm font-medium">
            {t("enrollMessage")}
            <textarea
              required
              rows={5}
              className="ke-textarea mt-1"
              placeholder={t("enrollMessagePh")}
              value={enroll.body}
              onChange={(e) => setEnroll((s) => ({ ...s, body: e.target.value }))}
            />
          </label>
          <TurnstileField onToken={enrollChallenge.onToken} />
          <Button type="submit" size="lg" className="w-full" disabled={enrollBusy}>
            {t("sendClaimRequest")}
          </Button>
        </form>
        </details>
        </div>
      </main>
    </Shell>
  );
}
