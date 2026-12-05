import { createFileRoute, Link, Outlet, useLoaderData, useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { beforeLoadPrivate } from "@/lib/server/role-route";
import { privateReturnPath } from "@/lib/role-access";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { isAdminOnlyListing } from "@/lib/listing-visibility";
import { centreCanAccessPrivileged, centreCanWriteLeads } from "@/lib/centre-roles";
import { canUseOperatorTools } from "@/lib/operator-tools";
import { toast } from "sonner";
import { confirmSuccess } from "@/lib/success-confirm";
import { FirstRunExample } from "@/components/first-run";
import { Shell } from "@/components/shell";
import { DeskSkeleton } from "@/components/page-skeleton";
import { DeskShell } from "@/components/desk-shell";
import { RoomyAvatar, RoomyColumn, RoomyHeading, RoomyTitle, roomyCard } from "@/components/desk-roomy";
import { RowMoreMenu } from "@/components/row-more-menu";
import { AuditDeskLink } from "@/components/audit-desk-link";
import { Phase5Desk } from "@/components/phase5-desk";
import { Button } from "@/components/ui/button";
import { BlockFamilyButton } from "@/components/block-user";
import { StatusBadge } from "@/components/status-badge";
import { PriorityPill } from "@/components/priority-pill";
import { TwoFactorGate } from "@/lib/auth/gates";
import { HealthBannerSeedProvider, HealthSecondFactorBanner } from "@/components/email-code-setting";
import { LoginFunnelDeskLand } from "@/lib/auth/login-funnel";
import { useLocallySignedOut, useSettledUser } from "@/lib/auth/use-current-user";
import { createListing, getProvider } from "@/lib/server/family";
import { getProviderFirstPaint } from "@/lib/server/provider-first-paint";
import { PROVIDER_FIRST_PAINT_MS, withTimeout } from "@/lib/timeout";
import { setOrgCentre } from "@/lib/server/org-occupancy";
import { setDeskWork } from "@/lib/desk-work";
import { DeskHeader } from "@/components/desk-kit";
import { DeviceDate } from "@/components/device-date";
import { dismissUpgradeCard } from "@/lib/server/upgrade-card";
import {
  DUPLICATE_LISTING_MESSAGE,
  duplicateListingUserMessage,
  isDaycareAlreadyListedMessage,
  listingCreateErrorMessage,
} from "@/lib/listing-identity";
import { CentreDocumentChecklist } from "@/components/centre-document-checklist";
import { CentreRequestGuard } from "@/components/centre-request-guard";
import { custodyCopy } from "@/lib/custody-copy";
import { portfolioCopy } from "@/lib/child-portfolio-copy";
import { decideParentRequest, listDaycareIncoming } from "@/lib/server/enrol-queue";
import { listTourRequests } from "@/lib/server/tours";
import { listLeadRequests } from "@/lib/server/lead-requests";
import { DaycareLeadInbox } from "@/components/daycare-lead-inbox";
const CentreFamilyDocs = lazy(() =>
  import("@/components/family-vault").then((m) => ({ default: m.CentreFamilyDocs })),
);
import { FamilyEmailPreview, FormSharePreview, TourFollowupPreview } from "@/components/phase0-mail-preview";
import { EmptyState } from "@/components/empty-state";
import { TodayUrgencyHome } from "@/components/today-urgency-home";
import { TodayMore } from "@/components/today-more";
import { providerDeskAlias, providerDeskFromQuery, providerDeskPath, type DaycareDesk } from "@/lib/desk-nav";
import { capturePostHogEvent } from "@/lib/posthog";
import type { LeadRequest } from "@/lib/lead-requests";
import { listCentrePipeline } from "@/lib/server/crm-pipeline";
const CentrePipeline = lazy(() =>
  import("@/components/centre-pipeline").then((m) => ({ default: m.CentrePipeline })),
);
import type { PipelineCard } from "@/lib/crm-pipeline";
import { TourCard } from "@/components/tour-card";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";
import { englishFallbackProps } from "@/lib/fallback-lang";
import { useInNativeShell } from "@/lib/use-native-shell";
import type { CopyKey } from "@/lib/copy";
import { storedCentreName } from "@/lib/utils";
import { FOUNDING_PAGE, foundingLocale } from "@/lib/founding-period";
import { formatAgeLabel, formatStart, scheduleLabel } from "@/lib/templates";
import type { Child, Daycare, SpotRequest, TourRequest } from "@/lib/types";
import { useCentreAgreementChips } from "@/components/use-centre-agreement-chips";
import { ListingCultureFields } from "@/components/listing-culture-fields";
import { CapacityForm, Field } from "@/components/provider-listing-forms";
import { MyListingHealth } from "@/components/my-listing-health";
import { RequiredMark } from "@/components/required-field";
import { PROVINCES, provinceFromPostalCode } from "@/lib/geo";
import { UploadLimitHint } from "@/components/upload-limit-hint";
import {
  downgradeListingPhotoFile,
  LISTING_PHOTO_ACCEPT,
  listingPhotoByteBudget,
  ListingPhotoPrepareError,
} from "@/lib/listing-photo-downgrade";
import { listingPublishMissing, mergeListingDraft } from "@/lib/listing-publish";
import { ListingStatusBadge } from "@/components/listing-status-badge";
import { TrustSignals } from "@/components/trust-badge";
import { ProviderTrustChecklist } from "@/components/provider-trust";
import { listingStatusFromClaim } from "@/lib/listing-status";
import { publicApprovalEligible } from "@/lib/approve-live";
import { KidEaseApprovalStrip } from "@/components/kidease-approval";
import { officialLicenceNumber } from "@/lib/licensing";
import { SupportPreviewBanner } from "@/components/support-preview-banner";
import { VacancyConfirmLoop } from "@/components/vacancy-confirm";
import { DirectorNudgeQueue } from "@/components/director-nudges";
import { FreePageExplainer } from "@/components/free-listing-share";
import { CompletenessChecklist } from "@/components/listing-completeness";
import { ClaimProgressMeter } from "@/components/claim-progress-meter";
import { ListingReadinessCoach } from "@/components/listing-readiness-coach";
import { COACH_FOCUS_ANCHOR, type ListingCoachFocus } from "@/lib/listing-verified";
import { DemandCues } from "@/components/rank-cues";
import type { DemandSnapshot } from "@/lib/demand-heat";
import type { ProviderEntitlements } from "@/lib/provider-entitlements";
import { StoriesDeskLink } from "@/components/learning-stories-desk-link";
const LearningStoriesDesk = lazy(() =>
  import("@/components/learning-stories-desk").then((m) => ({ default: m.LearningStoriesDesk })),
);
import { CurriculumDeskLink } from "@/components/curriculum-pack-link";
const CurriculumPackDesk = lazy(() =>
  import("@/components/curriculum-pack").then((m) => ({ default: m.CurriculumPackDesk })),
);
import { OrgDeskLink } from "@/components/org-occupancy-desk-link";
const OrgOccupancyDesk = lazy(() =>
  import("@/components/org-occupancy-desk").then((m) => ({ default: m.OrgOccupancyDesk })),
);
const EceJobDesk = lazy(() =>
  import("@/components/ece-job-desk").then((m) => ({ default: m.EceJobDesk })),
);
import { ChildCheckinDesk } from "@/components/child-checkin-desk";
const SafeArrivalPanel = lazy(() =>
  import("@/components/safe-arrival-panel").then((m) => ({ default: m.SafeArrivalPanel })),
);
const ChildHealthLog = lazy(() =>
  import("@/components/child-health-log").then((m) => ({ default: m.ChildHealthLog })),
);
const CentreEceCerts = lazy(() =>
  import("@/components/staff-certs").then((m) => ({ default: m.CentreEceCerts })),
);
const MyEceCerts = lazy(() => import("@/components/staff-certs").then((m) => ({ default: m.MyEceCerts })));
const CertExpiryPanel = lazy(() =>
  import("@/components/cert-expiry-panel").then((m) => ({ default: m.CertExpiryPanel })),
);
const FamilyInviteGap = lazy(() =>
  import("@/components/family-invite-gap").then((m) => ({ default: m.FamilyInviteGap })),
);
import { orgDeskStatus } from "@/lib/server/org-occupancy";
import { gapCopy, moneyCentreChoice, pickCareCentre, pickCentre } from "@/lib/gap-features";
import { useSessionDesks } from "@/components/desk-switcher";
import { refreshSessionDesks } from "@/components/session-desks";
import { providerDocumentsEntry } from "@/lib/provider-documents-entry";
import { providerListingsEntry } from "@/lib/provider-listings-entry";
import { useRoleChrome } from "@/components/role-chrome";
import { DaycareDeskHome } from "@/components/daycare-desk-home";
import { HostTodayHome } from "@/components/host-today-home";
import { HostStyleTodayRooms } from "@/components/host-style-today";
import { LicenceComplianceNotice } from "@/components/licence-compliance-notice";
import { hostTodayFlag } from "@/lib/server/host-today";
import { hostSectionFromFocus } from "@/lib/host-action";
import { isHostSection } from "@/lib/host-listing";
import { syncHostActionNotices } from "@/lib/server/host-action";
import { HostListingsDesk, ListingCardGrid, ListingDeskHeader } from "@/components/host-listing-desk";
const AgeOpenSpotsDesk = lazy(() =>
  import("@/components/age-open-spots-desk").then((m) => ({ default: m.AgeOpenSpotsDesk })),
);
const CentreWithdrawalNotices = lazy(() =>
  import("@/components/withdrawal-notices").then((m) => ({ default: m.CentreWithdrawalNotices })),
);
const SpotOfferDesk = lazy(() =>
  import("@/components/spot-offer-desk").then((m) => ({ default: m.SpotOfferDesk })),
);
import { QUERY_STALE_MS, dedupedQuery } from "@/lib/fn-query";
import { loadProviderDeskBatch } from "@/lib/provider-desk-read";
import { OwnerOnlyNotice } from "@/components/owner-only-notice";

// Desk editors and reports load when their selected desk renders. Today keeps
// its existing content while the navigation stays mounted during other loads.
const ProviderContractsPanel = lazy(() =>
  import("@/components/provider-contracts").then((m) => ({ default: m.ProviderContractsPanel })),
);
const TourAvailabilityDesk = lazy(() =>
  import("@/components/tour-availability-desk").then((m) => ({ default: m.TourAvailabilityDesk })),
);
const ProviderMoneyPanel = lazy(() =>
  import("@/components/provider-money").then((m) => ({ default: m.ProviderMoneyPanel })),
);
const QboPanel = lazy(() =>
  import("@/components/qbo-panel").then((m) => ({ default: m.QboPanel })),
);
const CwelccPanel = lazy(() =>
  import("@/components/cwelcc-panel").then((m) => ({ default: m.CwelccPanel })),
);
const TaxReceiptStudio = lazy(() =>
  import("@/components/tax-receipt-studio").then((m) => ({ default: m.TaxReceiptStudio })),
);
const TourCalendarPage = lazy(() =>
  import("@/components/tour-calendar-page").then((m) => ({ default: m.TourCalendarPage })),
);
const CentreEmployeesPanel = lazy(() =>
  import("@/components/centre-employees").then((m) => ({ default: m.CentreEmployeesPanel })),
);
const StaffSchedulingDesk = lazy(() =>
  import("@/components/staff-scheduling-desk").then((m) => ({ default: m.StaffSchedulingDesk })),
);
const StaffTimesheetDesk = lazy(() =>
  import("@/components/staff-timesheet-desk").then((m) => ({ default: m.StaffTimesheetDesk })),
);
const PayrollAttendanceReview = lazy(() =>
  import("@/components/payroll-attendance-review").then((m) => ({ default: m.PayrollAttendanceReview })),
);
const PayDay = lazy(() =>
  import("@/components/payroll-payday").then((m) => ({ default: m.PayDay })),
);
const MyTaxForms = lazy(() =>
  import("@/components/payroll-staff-forms").then((m) => ({ default: m.MyTaxForms })),
);
const MyPayHours = lazy(() =>
  import("@/components/payroll-payday").then((m) => ({ default: m.MyPayHours })),
);
const PayrollDesk = lazy(() =>
  import("@/components/payroll-desk").then((m) => ({ default: m.PayrollDesk })),
);
const PayrollPreview = lazy(() =>
  import("@/components/payroll-desk").then((m) => ({ default: m.PayrollPreview })),
);
const CentreToolsDesk = lazy(() =>
  import("@/components/centre-tools-desk").then((m) => ({ default: m.CentreToolsDesk })),
);
const ProviderCareDesk = lazy(() =>
  import("@/components/provider-care-desk").then((m) => ({ default: m.ProviderCareDesk })),
);
const ProviderScreeningPanel = lazy(() =>
  import("@/components/provider-screening").then((m) => ({ default: m.ProviderScreeningPanel })),
);
const BackgroundCheckDesk = lazy(() =>
  import("@/components/background-check-records").then((m) => ({ default: m.BackgroundCheckDesk })),
);
const HostCalendarDesk = lazy(() =>
  import("@/components/host-calendar-desk").then((m) => ({ default: m.HostCalendarDesk })),
);
const ProviderInsightsDesk = lazy(() =>
  import("@/components/provider-insights-desk").then((m) => ({ default: m.ProviderInsightsDesk })),
);
const BadgesDesk = lazy(() =>
  import("@/components/badges-desk").then((m) => ({ default: m.BadgesDesk })),
);
const AgreementRequestAction = lazy(() =>
  import("@/components/parent-agreement-panel").then((m) => ({ default: m.AgreementRequestAction })),
);
const CentreAgreementEditor = lazy(() =>
  import("@/components/parent-agreement-panel").then((m) => ({ default: m.CentreAgreementEditor })),
);

const DESKS: DaycareDesk[] = ["today", "requests", "money", "listings", "insights", "top-rated", "tours", "calendar", "licence", "documents", "contract", "contracts", "promote", "employees", "screening", "staff", "stories", "sites", "learning", "hours", "tools", "care", "pay", "books", "shift"];
const DEFAULT_DESK: DaycareDesk = "today";
const COACH_FOCUS = new Set<ListingCoachFocus>([
  "license",
  "province",
  "hours",
  "ages",
  "capacity",
  "fees",
  "photo",
  "screening",
  "subsidy",
  "policies",
  "vacancy",
]);

export function providerBeforeLoad({
  context,
  location,
}: {
  context: { roleChrome?: Parameters<typeof beforeLoadPrivate>[1] };
  location: Parameters<typeof privateReturnPath>[0];
}) {
  return beforeLoadPrivate(privateReturnPath(location), context.roleChrome);
}

export function providerHead({ matches }: { matches?: Array<{ pathname: string }> } = {}) {
  const french = (matches ?? []).some((item) => item.pathname.startsWith("/fr"));
  return {
    meta: [
      { title: french ? "Espace garderie · KidEase" : "Daycare desk · KidEase" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  };
}

export function providerValidateSearch(s: Record<string, unknown>) {
    const out: {
      desk?: DaycareDesk;
      preview?: "support";
      claimed?: boolean;
      focus?: ListingCoachFocus;
      centre?: string;
      section?: string;
      qboCode?: string;
      qboState?: string;
      realmId?: string;
    } = {};
    const deskRaw = typeof s.desk === "string" ? s.desk : "";
    const desk = providerDeskAlias(deskRaw);
    if (DESKS.includes(desk as DaycareDesk)) out.desk = desk as DaycareDesk;
    if (s.preview === "support") out.preview = "support";
    if (s.claimed === true || s.claimed === "1" || s.claimed === "true") out.claimed = true;
    const focus = typeof s.focus === "string" ? s.focus : "";
    if (COACH_FOCUS.has(focus as ListingCoachFocus)) out.focus = focus as ListingCoachFocus;
    if (typeof s.centre === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(s.centre)) out.centre = s.centre;
    if (typeof s.section === "string" && isHostSection(s.section)) out.section = s.section;
    if (typeof s.code === "string" && s.code.length > 0 && s.code.length <= 512) out.qboCode = s.code;
    if (typeof s.state === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(s.state)) out.qboState = s.state;
    if (typeof s.realmId === "string" && /^[0-9]{1,32}$/.test(s.realmId)) out.realmId = s.realmId;
    if (out.qboCode && out.qboState && out.realmId) out.desk = "money";
  return out;
}

type ProviderFirstPaint = Awaited<ReturnType<typeof getProviderFirstPaint>>;
type ProviderLoaded = { viewerId: string | null; first: ProviderFirstPaint | null };

/**
 * Server render only: the signed-in visitor's own first screen (desk read,
 * Today's feeds, health banner) through auth-checked server functions, so
 * Today paints with the centre instead of a skeleton. beforeLoad has already
 * sent guests to sign-in. The desk uses it only when viewerId is the
 * signed-in account. In the browser the desk loads as before (no extra trip).
 */
export async function providerLoader({
  location,
}: { location?: { pathname?: string } } = {}): Promise<ProviderLoaded> {
  if (typeof window !== "undefined") return { viewerId: null, first: null };
  // Nested pages (subscription, leads, families) render their own screens.
  if (/\/provider\/(subscription|leads|families)(\/|$)/.test(location?.pathname || "")) return { viewerId: null, first: null };
  try {
    const first = await withTimeout(getProviderFirstPaint(), PROVIDER_FIRST_PAINT_MS, "provider-ssr-first-paint");
    if (!first?.viewerId || !first.desk || !Array.isArray(first.desk.listings) || first.desk.viewerId !== first.viewerId) {
      return { viewerId: null, first: null };
    }
    return { viewerId: first.viewerId, first };
  } catch {
    return { viewerId: null, first: null };
  }
}

export const Route = createFileRoute("/provider")({
  beforeLoad: providerBeforeLoad,
  loader: providerLoader,
  head: providerHead,
  pendingComponent: ProviderPending,
  validateSearch: providerValidateSearch,
  component: ProviderPage,
});

function ProviderPending() {
  const { t } = useCopy();
  return (
    <Shell pageClassName="ke-provider-page">
      <div role="status" aria-live="polite" aria-label={t("loading")}>
        <DeskSkeleton />
      </div>
    </Shell>
  );
}

export function ProviderPage() {
  const { user, isPending } = useSettledUser();
  const locallyOut = useLocallySignedOut();
  const chrome = useRoleChrome();
  const { t, locale } = useCopy();
  const nativeShell = useInNativeShell();
  const { session, ready: sessionReady } = useSessionDesks();
  const centreOwner = session?.centreOwner === true;
  // Until getMyDesks answers, we do not know the role. Showing "This tab is
  // for the centre owner" then told real owners they were staff (Nov 25,
  // Contract desk). Show a neutral loading line instead.
  const ownerPending = !session && !sessionReady;
  const ownerUnknown = !session;
  const centreRole = session?.centreRole;
  const canBills = centreOwner || (session?.centreGrants != null && session.centreGrants.bills !== "none");
  const canEditBills = centreOwner || session?.centreGrants?.bills === "edit";
  const canInviteStaff = centreOwner || session?.centreCanInvite === true;
  const staffDesk = centreRole === "staff" || centreRole === "read_only";
  useEffect(() => {
    if (!staffDesk) return;
    document.title = locale === "fr" ? "Bureau du personnel · KidEase" : "Staff desk · KidEase";
  }, [staffDesk, locale]);
  const [hostToday, setHostToday] = useState(true);
  useEffect(() => {
    void hostTodayFlag()
      .then((on) => setHostToday(Boolean(on)))
      .catch(() => setHostToday(true));
  }, []);
  const canWrite = centreRole ? centreCanWriteLeads(centreRole) : centreOwner;
  const canContracts = centreRole ? centreCanAccessPrivileged(centreRole) : centreOwner;
  const documentsLevel = session?.centreGrants?.documents;
  const canViewDocuments =
    centreOwner ||
    documentsLevel === "view" ||
    documentsLevel === "edit" ||
    centreRole === "owner" ||
    centreRole === "manager";
  const hostListingKnown = session != null && typeof session.hostListing === "boolean";
  const hostListing = session?.hostListing === true;
  const [listingEditorScope, setListingEditorScope] = useState<string | null>(null);
  const [createListingOpen, setCreateListingOpen] = useState(false);
  useEffect(() => {
    if (!hostListing || !user?.id) return;
    void syncHostActionNotices().catch(() => undefined);
  }, [hostListing, user?.id]);
  const search = useSearch({ strict: false }) as ReturnType<typeof providerValidateSearch>;
  const listingScope = search.centre ?? "";
  const listingEditorOpen = listingEditorScope === listingScope;
  const noteListingEditorOpen = useCallback((open: boolean) => {
    setListingEditorScope(open ? listingScope : null);
  }, [listingScope]);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const deskPath = providerDeskPath(pathname);
  const urlDesk = providerDeskFromQuery(search.desk, searchStr) || DEFAULT_DESK;
  // Pages nested under this one (provider.<name>.tsx). Each must show its own
  // screen through the outlet, not the Today desk.
  const childRoute = ["/provider/subscription", "/provider/leads", "/provider/families"].some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  const [desk, setDesk] = useState<DaycareDesk>(urlDesk);
  // Server render: this viewer's own desk read, so Today paints with the centre.
  // Not Route.useLoaderData(): /fr/provider renders this same page from its own route.
  const ssr = useLoaderData({ strict: false }) as ProviderLoaded | undefined;
  // Seed only a complete first screen. A feed that failed or timed out on the
  // server is null: then the browser loads the desk as before, instead of
  // painting an empty list that fills in later.
  const ssrComplete = Boolean(
    ssr?.first?.desk && ssr.first.requests && ssr.first.tours && ssr.first.pipeline && ssr.first.leads,
  );
  const ssrFirst = ssr?.first && ssrComplete && ssr.viewerId && ssr.viewerId === user?.id && !childRoute ? ssr.first : null;
  const ssrDesk = ssrFirst?.desk ?? null;
  const [listings, setListings] = useState<Daycare[]>(() => (ssrDesk ? ssrDesk.listings : []));
  const [showTestListings, setShowTestListings] = useState(false);
  const [stats, setStats] = useState<
    Array<{
      daycareId: string;
      views: number;
      inquiries: number;
      requests: number;
      weekViews?: number;
      weekRequests?: number;
      demand?: DemandSnapshot;
    }>
  >(() => (ssrDesk && Array.isArray(ssrDesk.stats) ? ssrDesk.stats : []));
  const [requests, setRequests] = useState<SpotRequest[]>(() => ssrFirst?.requests ?? []);
  const [tours, setTours] = useState<TourRequest[]>(() => ssrFirst?.tours ?? []);
  const [leads, setLeads] = useState<LeadRequest[]>(() => ssrFirst?.leads ?? []);
  const [pipeline, setPipeline] = useState<PipelineCard[]>(() => ssrFirst?.pipeline ?? []);
  const [upgradeDismissed, setUpgradeDismissed] = useState(() => Boolean(ssrDesk?.upgradeCardDismissed));
  const [deskSettled, setDeskSettled] = useState(() => Boolean(ssrDesk));
  const [deskLoadFailed, setDeskLoadFailed] = useState(false);
  const [orgOn, setOrgOn] = useState(false);
  const [subscription, setSubscription] = useState<{
    selectedPlan: ProviderEntitlements["selectedPlan"];
    entitledPlan: ProviderEntitlements["entitledPlan"];
    stripeLive: boolean;
    paid: boolean;
    analyticsDays: number;
    orgDashboard: boolean;
    unlimitedInquiries: boolean;
    featuredCity: boolean;
    inquiryCap: number | null;
    inquiryUsed: number;
    siteCount: number;
  } | null>(() => ssrDesk?.subscription ?? null);
  const [form, setForm] = useState({
    name: "",
    address: "",
    city: "",
    province: "",
    postalCode: "",
    licenseNumber: "",
    infantMonthly: 0,
    toddlerMonthly: 0,
    preschoolMonthly: 0,
    storefront: "",
    staffLanguages: [] as string[],
    culturalPrograms: [] as string[],
    culturalTeamNote: "",
  });
  const [storefrontError, setStorefrontError] = useState<string | null>(null);
  const [storefrontProgress, setStorefrontProgress] = useState<number | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishMessage, setPublishMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const provinceLocked = useRef(false);

  // Cache the read, not any component's state update. Feed requests use
  // independent keys so a slow inbox, tour or pipeline cannot block Today.
  const deskReadEpoch = useRef(0);

  async function fetchProviderDesk() {
    const res = await getProvider();
    if (!res || !Array.isArray(res.listings)) throw new Error("provider-listings-unavailable");
    return res;
  }

  function applyProviderDesk(res: Awaited<ReturnType<typeof fetchProviderDesk>>) {
    setListings(res.listings);
    setStats(Array.isArray(res.stats) ? res.stats : []);
    setSubscription(res.subscription ?? null);
    setUpgradeDismissed(Boolean(res.upgradeCardDismissed));
    setDeskLoadFailed(false);
  }

  function noteDeskLoadFailed(err: unknown) {
    setDeskLoadFailed(true);
    capturePostHogEvent("provider_desk_load_failed", {
      desk,
      reason: err instanceof Error ? err.message.slice(0, 120) : "unknown",
    });
  }

  async function load(fresh = true) {
    if (!user?.id || childRoute) return;
    const readEpoch = ++deskReadEpoch.current;
    const current = () => readEpoch === deskReadEpoch.current;
    const key = `provider-desk:${user.id}`;
    const feed = <T,>(name: string, read: () => Promise<T[]>, apply: (rows: T[]) => void) =>
      async () => {
        const rows = await dedupedQuery(`${key}:${name}`, QUERY_STALE_MS, read, { fresh });
        if (current() && Array.isArray(rows)) apply(rows);
      };
    await loadProviderDeskBatch({
      core: () => dedupedQuery(key, QUERY_STALE_MS, fetchProviderDesk, { fresh }),
      feeds: [
        feed("requests", listDaycareIncoming, setRequests),
        feed("tours", () => listTourRequests({ data: { desk: "centre" } }), setTours),
        feed("pipeline", listCentrePipeline, setPipeline),
        feed("leads", () => listLeadRequests({ data: { desk: "centre" } }), setLeads),
      ],
      current,
      applyCore: applyProviderDesk,
      onCoreFailed: noteDeskLoadFailed,
      onCoreSettled: () => setDeskSettled(true),
    });
  }

  useEffect(() => {
    if (!user?.id) return;
    void orgDeskStatus().then((row) => setOrgOn(row.enabled)).catch(() => setOrgOn(false));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || childRoute) return;
    void load(false);
    return () => {
      // An older response cannot overwrite a retry or data from a later mount.
      deskReadEpoch.current += 1;
    };
  }, [user?.id, childRoute]);

  useEffect(() => {
    if (childRoute) return;
    const next = providerDeskFromQuery(search.desk, searchStr);
    setDesk(nativeShell && next === "promote" ? DEFAULT_DESK : next);
  }, [search.desk, searchStr, childRoute, nativeShell]);

  useEffect(() => {
    const focus = search.focus;
    if (!focus) return;
    const id = COACH_FOCUS_ANCHOR[focus];
    const timer = window.setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const focusable = el.matches("input, textarea, button, select")
        ? el
        : el.querySelector<HTMLElement>("input, textarea, button, select");
      focusable?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [desk, search.focus, listings.length]);

  useEffect(() => {
    if (desk === "requests") capturePostHogEvent("provider_request_opened");
  }, [desk]);

  useEffect(() => {
    if (desk !== "listings" || window.location.hash !== "#list-new") return;
    setCreateListingOpen(true);
    const timer = window.setTimeout(() => {
      const node = document.getElementById("list-new");
      if (node instanceof HTMLDetailsElement) node.open = true;
      node?.scrollIntoView({ block: "start" });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [desk, listings.length]);

  useEffect(() => {
    // The switcher names the centre on screen (?centre= picks it), not always the first one.
    const focused = search.centre ? listings.find((row) => row.id === search.centre) : undefined;
    const name = (focused || listings[0])?.name || "";
    const fr = locale === "fr";
    setDeskWork({
      label: name || (staffDesk ? (fr ? "Aujourd’hui" : "Today") : fr ? "Bureau du centre" : "Daycare desk"),
      options: listings.slice(0, 8).map((row) => ({
        id: row.id,
        label: row.name,
        href: `/provider?desk=${desk}&centre=${encodeURIComponent(row.id)}`,
      })),
    });
    return () => setDeskWork({ label: "", options: [] });
  }, [listings, locale, staffDesk, desk, search.centre]);

  if (childRoute) return <Outlet />;

  if (locallyOut) {
    return (
      <Shell pageClassName="ke-provider-page">
        <DeskSkeleton />
      </Shell>
    );
  }
  if (isPending) {
    return (
      <Shell pageClassName="ke-provider-page">
        <DeskSkeleton />
      </Shell>
    );
  }
  if (!user && (chrome.pending || chrome.signedIn)) {
    return (
      <Shell pageClassName="ke-provider-page">
        <DeskSkeleton />
      </Shell>
    );
  }
  if (!user) {
    return (
      <Shell pageClassName="ke-provider-page">
        <main className="ke-gutter mx-auto max-w-lg py-16">
          <h1 className="font-display text-3xl">{t("providerGuestTitle")}</h1>
          <p className="mt-3 text-muted">{t("providerGuestLead")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild>
              <Link
                to="/login"
                search={{
                  role: "provider",
                  desk: "director",
                  intent: "in",
                  next: search.desk ? `/provider?desk=${search.desk}` : "/provider",
                }}
              >
                {t("providerGuestSignIn")}
              </Link>
            </Button>
            <Button asChild variant="secondary">
              <Link to="/claim">{t("providerGuestClaim")}</Link>
            </Button>
          </div>
        </main>
      </Shell>
    );
  }

  const waiting = requests.filter((r) => r.status === "requested" || r.status === "under_review");
  const later = requests.filter((r) => r.status !== "requested" && r.status !== "under_review");
  const operatorTools = canUseOperatorTools(session?.email);
  const testListingCount = listings.filter((d) => isAdminOnlyListing(d)).length;
  // getProvider already returns only centres this account owns or belongs to.
  // Their own demo stays on Today, listings, tours (calendar), and fees.
  // Public search and the sitemap still use isPublicListing.
  const focusedId = orgOn ? pickCentre(listings.map((row) => row.id), search.centre) : null;
  const moneyChoice = moneyCentreChoice(listings.map((row) => row.id), search.centre);
  const moneyListing = listings.find((row) => row.id === moneyChoice.id) ?? null;
  const deskListings = focusedId ? listings.filter((row) => row.id === focusedId) : listings;
  const listingState = desk === "listings" ? providerListingsEntry({
    deskSettled,
    deskLoadFailed,
    sessionReady,
    layoutKnown: hostListingKnown,
    listingIds: listings.map((row) => row.id),
    requestedCentre: search.centre,
  }) : null;
  const listingRows = search.centre ? listings.filter((row) => row.id === search.centre) : listings;
  const gap = gapCopy(locale === "fr" ? "fr" : "en");
  const documents = desk === "documents" ? providerDocumentsEntry({
    deskSettled,
    deskLoadFailed,
    sessionReady,
    hasSession: session != null,
    canViewDocuments,
    listingIds: listings.map((row) => row.id),
    requestedCentre: search.centre,
  }) : null;
  const fr = locale === "fr";

  return (
    <HealthBannerSeedProvider seed={ssrFirst?.healthBanner ?? null}>
    <TwoFactorGate next={search.desk ? `/provider?desk=${search.desk}` : "/provider"}>
    <LoginFunnelDeskLand desk="provider" />
    {search.preview === "support" && operatorTools ? <SupportPreviewBanner /> : null}
    <DeskShell
      desk="daycare"
      roomy={desk === "requests" || desk === "money"}
      pageClassName="ke-provider-page"
      headingMode={listingState === "ready" && hostListing && !listingEditorOpen ? "aside" : "page"}
      active={desk}
      onSelect={(id) => {
        if (id === "add") {
          if (!centreOwner) return;
          setDesk("listings");
          setCreateListingOpen(true);
          queueMicrotask(() => {
            const el = document.getElementById("list-new");
            if (el instanceof HTMLDetailsElement) el.open = true;
            el?.scrollIntoView({ behavior: "smooth", block: "start" });
          });
          return;
        }
        const nextDesk = id as DaycareDesk;
        if (nextDesk !== "listings") noteListingEditorOpen(false);
        setDesk(nextDesk);
        void navigate({ to: deskPath, search: { ...search, desk: nextDesk }, replace: true });
      }}
    >
      {/* P3-5: inline in the content column, never under the rail or system bars. */}
      <Suspense fallback={
        <div role="status" aria-live="polite" aria-label={t("loading")}>
          <DeskSkeleton />
        </div>
      }>
      {centreRole === "read_only" ? (
        <p className="mb-4 rounded-xl bg-surface px-4 py-3 text-sm ring-1 ring-border" role="status" data-ke="read-only-banner">
          {locale === "fr" ? "Vous pouvez regarder ce centre. Vous ne pouvez pas le modifier." : "You can look at this centre. You cannot change it."}
        </p>
      ) : null}
      {/* Expired, suspended or soon-due licence: shown on every desk page until it is fixed. Staff logins do not see it. */}
      {!staffDesk && deskSettled && deskListings.length > 0 ? (
        <LicenceComplianceNotice listings={deskListings} canFix={centreOwner} />
      ) : null}
      {desk === "contracts" ? (
        canContracts ? (
          <>
            <ProviderContractsPanel />
            <CentreAgreementEditor />
          </>
        ) : (
          <p className="rounded-xl bg-surface px-5 py-8 text-sm text-muted ring-1 ring-border" data-ke="desk-no-access">
            {locale === "fr" ? "Vous n’avez pas accès aux contrats." : "You do not have access to contracts."}
          </p>
        )
      ) : null}
      {/* B05: staff logins do not see owner numbers. The server refuses them too. */}
      {staffDesk && (desk === "insights" || desk === "top-rated" || desk === "employees") ? (
        <OwnerOnlyNotice />
      ) : null}
      {desk === "insights" && !staffDesk ? <ProviderInsightsDesk /> : null}
      {/* The desk id stays "top-rated": Gold Star Elite replaces Top Rated (badge program, stage 1). */}
      {desk === "top-rated" && !staffDesk ? <BadgesDesk centreId={focusedId ?? search.centre ?? null} /> : null}
      {desk === "today" && !deskSettled ? (
        <div role="status" aria-live="polite" aria-label={t("loading")} data-ke="provider-today-loading">
          <DeskSkeleton />
        </div>
      ) : null}
      {listingState == null && desk !== "documents" && desk !== "calendar" && deskSettled && deskLoadFailed && deskListings.length === 0 ? (
        <section className="mb-6 rounded-xl bg-surface p-5 ring-1 ring-border" role="alert" data-ke="provider-desk-load-failed">
          <h2 className="font-display text-xl">
            {locale === "fr" ? "Votre bureau n’a pas pu se charger." : "Your desk did not load."}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {locale === "fr" ? "Vérifiez votre connexion, puis réessayez." : "Check your connection, then try again."}
          </p>
          <Button className="mt-4" onClick={() => void load()} data-ke="provider-desk-retry">
            {locale === "fr" ? "Réessayer" : "Try again"}
          </Button>
        </section>
      ) : null}
      {/* Session desks can still be loading or have failed (session null): do not leave Today empty. */}
      {listingState == null && deskSettled && !deskLoadFailed && desk !== "insights" && desk !== "documents" && desk !== "calendar" && ((deskListings.length === 0 && centreOwner) || (deskListings.length === 0 && session == null)) ? (
        <ProviderOnboarding />
      ) : null}
      {desk !== "today" && search.claimed && listings[0] ? (
        <section className="mb-6 rounded-xl bg-primary/8 p-5 ring-1 ring-primary/20">
          <h2 className="font-display text-2xl">{t("claimSuccessTitle")}</h2>
          <p className="mt-2 text-sm text-muted">{t("claimSuccessLead")}</p>
        </section>
      ) : null}
      {desk === "today" && deskListings.length > 0 && !(hostToday && !staffDesk) ? (
        <Phase5Desk locale={locale === "fr" ? "fr" : "en"} role={staffDesk ? "staff" : "owner"} slug={deskListings[0]?.slug} actionsOnly />
      ) : null}
      {focusedId && (listingState == null || listingState === "ready") ? (
        <p className="mb-4 text-sm">
          {gap.orgShowing} {deskListings[0]?.name}.{" "}
          <Link to="/provider" search={{ desk }} className="inline-flex min-h-11 items-center font-medium text-primary">
            {gap.orgAll}
          </Link>
        </p>
      ) : null}
      {desk === "today" && hostToday && deskListings.length > 0 && !staffDesk ? (
        <HostStyleTodayRooms
          locale={locale === "fr" ? "fr" : "en"}
          leads={leads}
          tours={tours}
          listings={deskListings}
          daycareId={deskListings[0]?.id}
          owner={centreOwner}
          settled={deskSettled}
          attention={<HealthSecondFactorBanner />}
          greetingName={staffFirstName(user?.displayName)}
          headerAction={<Phase5Desk locale={locale === "fr" ? "fr" : "en"} role="owner" slug={deskListings[0]?.slug} actionsOnly />}
        >
          {!hostListing ? (
            <>
              <DaycareDeskHome
                listings={deskListings}
                leads={leads}
                tours={tours}
                planName={
                  subscription?.paid
                    ? subscription.selectedPlan === "network"
                      ? "Network"
                      : "Pro"
                    : FOUNDING_PAGE[foundingLocale(locale)].daycarePill
                }
                paid={Boolean(subscription?.paid)}
                renewsOn={chrome.renewsOn}
                inquiryUsed={subscription?.inquiryUsed ?? 0}
                inquiryCap={subscription?.inquiryCap ?? null}
                dismissed={upgradeDismissed}
                settled={deskSettled}
                onDismiss={() => {
                  void dismissUpgradeCard()
                    .then(() => setUpgradeDismissed(true))
                    .catch(() => setUpgradeDismissed(false));
                }}
                hideListingGaps={hostToday}
              />
              <TodayUrgencyHome
                listings={listings}
                tours={tours}
                leads={leads}
                onChanged={() => void load()}
                onOpenDesk={(next) => setDesk(next)}
                quietSetup={hostToday}
                owner={centreOwner && !staffDesk}
              />
            </>
          ) : null}
        </HostStyleTodayRooms>
      ) : null}
      {desk === "today" && hostToday && deskListings.length > 0 && !staffDesk ? (
        <div id="provider-check-in">
          <ChildCheckinDesk />
        </div>
      ) : null}
      {desk === "today" && deskListings.length > 0 && !staffDesk ? (
        <div data-ke="provider-setup-reserve" className="mb-3" />
      ) : null}
      {desk === "today" && deskListings.length > 0 && staffDesk ? (
        <div data-ke="staff-today" className="w-full min-w-0 space-y-3 pb-4">
          {/* A staff account always says so: welcome by first name and a Staff badge. */}
          <DeskHeader
            as="h2"
            className="flex-wrap"
            eyebrow={<DeviceDate locale={intlLocale(locale)} options={{ weekday: "long", month: "short", day: "numeric" }} />}
            title={
              <span data-ke="staff-welcome">
                {staffFirstName(user?.displayName)
                  ? t("staffWelcomeName").replace("{name}", staffFirstName(user?.displayName))
                  : t("staffWelcome")}
              </span>
            }
            action={
            <p className="inline-flex min-h-7 max-w-full min-w-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#DDF4F2] px-3 text-[13px] font-bold text-[#0B6B66] dark:bg-[rgba(45,190,180,0.2)] dark:text-[#7fe3da]" data-ke="staff-badge">
              <span className="shrink-0">{t("staffBadge")}</span>
              {deskListings[0]?.name ? <span data-ke="staff-centre" className="min-w-0 truncate"> · {deskListings[0].name}</span> : null}
            </p>
            }
          />
          <ChildCheckinDesk />
          <div data-ke="staff-today-grid" className="grid w-full min-w-0 items-stretch gap-3 min-[700px]:grid-cols-2">
          <article className="min-w-0 rounded-[1.6rem] bg-surface px-4 py-3 ring-1 ring-border" data-ke="staff-hours-card" {...englishFallbackProps(locale)}>
            <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-lg font-extrabold">{locale === "fr" ? "Vos heures" : "Your hours"}</h3>
            <Link
              to="/provider"
              search={{ desk: "hours" }}
              data-ke="staff-hours-link"
              className="inline-flex min-h-11 items-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-fg touch-manipulation"
            >
              {locale === "fr" ? "Vos heures" : "Your hours"}
            </Link>
            </div>
            <p className="mt-1 text-sm text-muted">{locale === "fr" ? "Aucune heure enregistrée pour cette semaine." : "No hours saved for this week."}</p>
          </article>
            <Suspense fallback={null}>
              <MyEceCerts />
            </Suspense>
          </div>
        </div>
      ) : null}
      {desk === "today" && hostListing && deskListings.length > 0 && !staffDesk ? (
        <HostTodayHome
          listings={deskListings}
          stats={stats}
          onChanged={() => void load()}
          centreFromUrl={search.centre}
          onCentre={(id) => {
            // Same as "Work in this centre": remember it and put it in the URL.
            void setOrgCentre({ data: { daycareId: id } }).catch(() => undefined);
            void navigate({ to: deskPath, search: { ...search, desk, centre: id } });
          }}
        />
      ) : null}
      {desk === "today" && !hostToday && !hostListing && deskListings.length > 0 && !staffDesk ? (
        <>
        <DaycareDeskHome
          listings={deskListings}
          leads={leads}
          tours={tours}
          planName={
            subscription?.paid
              ? subscription.selectedPlan === "network"
                ? "Network"
                : "Pro"
              : FOUNDING_PAGE[foundingLocale(locale)].daycarePill
          }
          paid={Boolean(subscription?.paid)}
          renewsOn={chrome.renewsOn}
          inquiryUsed={subscription?.inquiryUsed ?? 0}
          inquiryCap={subscription?.inquiryCap ?? null}
          dismissed={upgradeDismissed}
          settled={deskSettled}
          onDismiss={() => {
            void dismissUpgradeCard()
              .then(() => setUpgradeDismissed(true))
              .catch(() => setUpgradeDismissed(false));
          }}
          hideListingGaps={hostToday}
        />
        <TodayUrgencyHome
          listings={listings}
          tours={tours}
          leads={leads}
          onChanged={() => void load()}
          onOpenDesk={(next) => setDesk(next)}
          quietSetup={hostToday}
          owner={centreOwner && !staffDesk}
        />
        <FamilyEmailPreview centreName={listings[0]?.name || ""} />
        </>
      ) : null}
      {/* What needs doing first, then check-in, then records and settings folded under one heading. */}
      {desk === "today" && !hostToday && !staffDesk && deskListings.length > 0 ? <ChildCheckinDesk /> : null}
      {desk === "today" && !hostToday && !staffDesk && deskListings.length > 0 ? (
        <TodayMore locale={locale === "fr" ? "fr" : "en"}>
          <AuditDeskLink locale={locale === "fr" ? "fr" : "en"} />
          <StoriesDeskLink />
          <CurriculumDeskLink />
          <OrgDeskLink />
          <Suspense fallback={<div className="min-h-44" aria-hidden="true" />}>
            {centreOwner ? <SafeArrivalPanel /> : null}
            {centreOwner ? <CertExpiryPanel /> : null}
            {centreOwner ? <CentreEceCerts /> : null}
            {centreOwner ? <ChildHealthLog /> : null}
            {centreOwner ? <FamilyInviteGap /> : null}
          </Suspense>
          <EceJobDesk mode={centreOwner ? "daycare" : "staff"} />
        </TodayMore>
      ) : null}
      {desk === "requests" ? (
        <RoomyColumn className="space-y-8" data-tour="provider-requests">
          <div className="space-y-3">
            <button
              type="button"
              className="inline-flex min-h-11 items-center gap-1 rounded-full pr-3 text-[15px] font-semibold text-primary lg:hidden"
              data-ke="requests-back"
              onClick={() => {
                setDesk("today");
                void navigate({
                  to: deskPath,
                  search: { ...search, desk: "today" },
                  replace: true,
                });
              }}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
              {t("todayHome")}
            </button>
            <RoomyTitle
              dataKe="provider-requests-title"
              title={t("navRequests")}
              lead={
                locale === "fr"
                  ? "Demandes de visite, de liste d’attente et de place des familles. Répondez, confirmez ou refusez, avec une courte note si vous voulez."
                  : "Tour, waitlist and spot requests from families. Reply, confirm or decline, and add a short note if you like."
              }
            />
          </div>
          {leads.length === 0 && tours.length === 0 && pipeline.length === 0 && waiting.length === 0 && later.length === 0 ? (
            <EmptyState
              title={t("enquiriesEmptyTitle")}
              body={t("enquiriesEmptyLead")}
              extra={<FirstRunExample id="provider-requests" />}
            />
          ) : (
            <div className="space-y-8">
              {leads.length ? <DaycareLeadInbox items={leads} onChanged={() => void load()} canWrite={canWrite} part="open" /> : null}
              {pipeline.length ? <CentrePipeline cards={pipeline} /> : null}
              {tours.length ? (
                <section className="space-y-4">
                  <RoomyHeading
                    title={t("pendingTours")}
                    count={
                      locale === "fr"
                        ? `${tours.length} en attente`
                        : `${tours.length} waiting`
                    }
                    hint={t("pendingToursLead")}
                  />
                  <ul className="space-y-4">
                    {tours.map((tour) => (
                      <li key={tour.id}>
                        <TourCard
                          tour={tour}
                          canRespond
                          roomy
                          onChanged={() => void load()}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {waiting.length ? (
                <section className="space-y-4">
                  <RoomyHeading
                    title={t("directorNudgeTitle")}
                    count={
                      locale === "fr"
                        ? `${waiting.length} en attente`
                        : `${waiting.length} waiting`
                    }
                    hint={t("requestsWaitingLead")}
                  />
                  <RequestList
                    items={waiting}
                    empty={t("providerRequestsEmpty")}
                    canWrite={canWrite}
                    canContracts={canContracts}
                    onDecide={async (id, decision) => {
                      await decideParentRequest({ data: { bookingId: id, decision } });
                      confirmSuccess({
                        variant: "toast",
                        title:
                          decision === "approve"
                            ? t("requestApprovedToast")
                            : decision === "decline"
                              ? t("requestDeclinedToast")
                              : t("requestWaitingToast"),
                      });
                      await load();
                    }}
                    onChanged={() => void load()}
                    locale={locale}
                  />
                </section>
              ) : null}
              {later.length ? (
                <section className="space-y-4">
                  <RoomyHeading
                    title={t("requestsDecidedTitle")}
                    count={
                      locale === "fr" ? `${later.length} avant` : `${later.length} earlier`
                    }
                    hint={t("requestsDecidedLead")}
                  />
                  <RequestList
                    items={later}
                    empty={t("requestsDecidedEmpty")}
                    canWrite={canWrite}
                    canContracts={canContracts}
                    onDecide={async (id, decision) => {
                      await decideParentRequest({ data: { bookingId: id, decision } });
                      confirmSuccess({ variant: "toast", title: t("requestUpdatedToast") });
                      await load();
                    }}
                    onChanged={() => void load()}
                    locale={locale}
                  />
                </section>
              ) : null}
              {/* Updated (answered or closed enquiries) goes last. */}
              {leads.length ? <DaycareLeadInbox items={leads} onChanged={() => void load()} canWrite={canWrite} part="later" /> : null}
            </div>
          )}
          {/* Family documents come after the enquiries. The block hides itself when there are none. */}
          {/* The lead inbox is the work, so it comes first. Sharing a form sits below it. */}
          {canWrite ? <FormSharePreview /> : null}
          {canWrite ? <CentreFamilyDocs hideWhenEmpty /> : null}
          {canWrite ? <CentreWithdrawalNotices hideWhenEmpty /> : null}
        </RoomyColumn>
      ) : null}

      {desk === "tours" ? (
        <div className="space-y-8">
          <TourCalendarPage audience="provider" />
          <TourFollowupPreview centreName={listings[0]?.name || ""} />
          <TourAvailabilityDesk listings={listings} onSaved={() => void load()} />
        </div>
      ) : null}

      {desk === "calendar" && hostListing && deskSettled && !deskLoadFailed ? (
        listings.length === 0 && centreOwner && !search.centre ? <ProviderOnboarding /> : (
          <HostCalendarDesk
            listings={listings}
            centreFromUrl={search.centre}
            onCentre={(id) => {
              void navigate({ to: deskPath, search: { ...search, desk: "calendar", centre: id }, replace: true });
            }}
            onSaved={() => void load()}
          />
        )
      ) : null}
      {desk === "calendar" && ((!hostListingKnown && sessionReady) || (hostListing && deskLoadFailed)) ? (
        <section className="mx-auto max-w-2xl px-4 py-6" role="alert" data-ke="host-calendar-desk-load-failed">
          <h1 className="font-display text-2xl">{t("navCalendar")}</h1>
          <p className="mt-2 text-sm text-muted">
            {locale === "fr" ? "Le calendrier n’a pas pu se charger." : "Your calendar did not load."}
          </p>
          <Button className="mt-4" onClick={() => {
            refreshSessionDesks();
            void load();
          }}>
            {locale === "fr" ? "Réessayer" : "Try again"}
          </Button>
        </section>
      ) : null}
      {desk === "calendar" && ((!hostListingKnown && !sessionReady) || (hostListing && !deskSettled)) ? (
        <section className="mx-auto max-w-2xl px-4 py-6" data-ke="host-calendar" role="status" aria-live="polite" aria-busy="true">
          <h1 className="font-display text-2xl">{t("navCalendar")}</h1>
          <p className="mt-2 text-sm text-muted">{t("loading")}</p>
        </section>
      ) : null}
      {desk === "calendar" && hostListingKnown && !hostListing ? (
        <section className="w-full" data-ke="host-calendar">
          <h1 className="font-display text-[clamp(1.6rem,3vw,2rem)] font-extrabold tracking-[-0.03em]">{t("navCalendar")}</h1>
          <div className="mt-3 w-full rounded-[1.5rem] bg-surface p-4 ring-1 ring-border min-[1100px]:p-6">
            <MonthFrame locale={locale} />
            <p className="mt-3 text-sm text-muted">
              {locale === "fr" ? "Aucune visite sur ce calendrier." : "No tours on this calendar."}
            </p>
          </div>
        </section>
      ) : null}
      {listingState === "pending" ? (
        <div role="status" aria-live="polite" aria-label={t("loading")} data-ke="provider-listings-loading">
          <DeskSkeleton />
        </div>
      ) : null}
      {listingState === "retry" ? (
        <section className="mb-6 rounded-xl bg-surface p-5 ring-1 ring-border" role="alert" data-ke="provider-listings-failed">
          <h2 className="font-display text-xl">
            {locale === "fr" ? "Impossible de charger vos fiches." : "Your listings could not load."}
          </h2>
          <Button className="mt-4" onClick={() => {
            refreshSessionDesks();
            void load();
          }}>
            {locale === "fr" ? "Réessayer" : "Try again"}
          </Button>
        </section>
      ) : null}
      {listingState === "unavailable" ? (
        <div data-ke="provider-listings-unavailable">
          <EmptyState
            title={t("deskNavListings")}
            body={locale === "fr" ? "Ce centre n’est pas disponible dans votre bureau." : "This centre isn’t available in your desk."}
            extra={
              <Button asChild>
                <Link to={deskPath} search={{ desk: "listings" }} onClick={() => noteListingEditorOpen(false)}>
                  {locale === "fr" ? "Voir mes fiches" : "View my listings"}
                </Link>
              </Button>
            }
          />
        </div>
      ) : null}
      {listingState === "empty" ? (
        centreOwner ? <ProviderOnboarding /> : (
          <EmptyState
            title={t("deskNavListings")}
            body={locale === "fr" ? "Aucune fiche n’est associée à ce bureau." : "No listings are linked to this desk."}
          />
        )
      ) : null}
      {listingState === "ready" && !staffDesk && listingRows.length && !listingEditorOpen && !hostListing ? (
        <div data-ke="provider-listings-stack" className="grid items-start gap-3 min-[1100px]:grid-cols-[minmax(0,1.2fr)_minmax(18rem,24rem)]">
          <div className="min-[1100px]:col-span-2">
            <ListingDeskHeader listings={listingRows} onAdd={() => setCreateListingOpen(true)} />
          </div>
          <ListingCardGrid listings={listingRows} />
          <MyListingHealth listings={listingRows.map((row) => ({ id: row.id, name: row.name }))} locale={locale === "fr" ? "fr" : "en"} />
        </div>
      ) : listingState === "ready" && !staffDesk && listingRows.length && !listingEditorOpen ? (
        <MyListingHealth listings={listingRows.map((row) => ({ id: row.id, name: row.name }))} locale={locale === "fr" ? "fr" : "en"} />
      ) : null}
      {listingState === "ready" && hostListing ? (
        <HostListingsDesk
          key={listingScope}
          listings={listingRows}
          onSaved={() => void load()}
          onOpenChange={noteListingEditorOpen}
          onCreateListing={() => {
            setCreateListingOpen(true);
            queueMicrotask(() => {
              const el = document.getElementById("list-new");
              if (el instanceof HTMLDetailsElement) el.open = true;
              el?.scrollIntoView({ block: "start" });
              el?.querySelector<HTMLElement>("input, textarea, select")?.focus();
            });
          }}
          initialSection={search.section && isHostSection(search.section) ? search.section : hostSectionFromFocus(search.focus)}
          initialCentre={search.centre}
        />
      ) : null}
      {listingState === "ready" && !hostListing ? <AgeOpenSpotsDesk listings={listingRows.map((row) => ({ id: row.id, name: row.name }))} /> : null}
      {listingState === "ready" && !hostListing ? (
        <>
          {operatorTools ? (
          <label className="mb-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm ring-1 ring-border" data-ke="test-listing-toggle">
            <input type="checkbox" checked={showTestListings} onChange={(e) => setShowTestListings(e.target.checked)} />
            {t("showTestListings")}{testListingCount ? ` · ${testListingCount}` : ""}
          </label>
          ) : null}
          <DirectorNudgeQueue listings={listingRows} stats={stats} onConfirmed={() => void load()} skipConfirmSpots />
          <VacancyConfirmLoop listings={listingRows} onConfirmed={() => void load()} />
          <SpotOfferDesk includeTest={operatorTools && showTestListings} centreId={search.centre} />
          {listingRows.length ? (
            <FreePageExplainer
              listings={listingRows.map((d) => ({
                slug: d.slug,
                name: d.name,
                nameFr: d.nameFr,
                lat: d.lat,
                lng: d.lng,
                address: d.address,
                city: d.city,
                province: d.province,
                postalCode: d.postalCode,
              }))}
            />
          ) : null}
          {listingRows.map((d) => {
            const st = stats.find((s) => s.daycareId === d.id);
            const declined = listingStatusFromClaim(d.claimStatus, { live: d.live }) === "declined";
            return (
              <section key={d.id} className="mb-6 rounded-xl bg-surface p-5 ring-1 ring-border">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to="/daycare/$slug" params={{ slug: d.slug }} className="font-display text-2xl hover:underline">
                        {storedCentreName(d.name, d.nameFr)}
                      </Link>
                      <ListingStatusBadge claimStatus={d.claimStatus} live={d.live} />
                    </div>
                    <p className="text-sm text-muted">
                      {d.address}, {d.city} · {officialLicenceNumber(d.licenseNumber, d.id) ?? t("trustLicenseUnverified")}
                    </p>
                    <TrustSignals item={d} surface="provider" compact className="mt-2" />
                    <KidEaseApprovalStrip eligible={publicApprovalEligible(d)} audience="daycare" />
                  </div>
                  {d.priority ? <PriorityPill /> : null}
                </div>
                <p className="mt-3 text-xs text-subtle">
                  {subscription?.analyticsDays === 90 ? t("analytics90") : t("analytics")}
                </p>
                <dl className="mt-2 grid grid-cols-3 gap-3 text-center text-sm">
                  <div className="rounded-md bg-bg p-3">
                    <dt className="text-muted">{t("views")}</dt>
                    <dd className="font-display text-2xl tabular-nums">{st?.views ?? 0}</dd>
                  </div>
                  <div className="rounded-md bg-bg p-3">
                    <dt className="text-muted">{t("inquiries")}</dt>
                    <dd className="font-display text-2xl tabular-nums">{st?.inquiries ?? 0}</dd>
                  </div>
                  <div className="rounded-md bg-bg p-3">
                    <dt className="text-muted">{t("conversion")}</dt>
                    <dd className="font-display text-2xl tabular-nums">{st?.requests ?? 0}</dd>
                  </div>
                </dl>
                <DemandCues snapshot={st?.demand} />
                <ClaimProgressMeter item={d} />
                <CompletenessChecklist item={d} />
                {declined ? (
                  <p className="mt-4 rounded-lg bg-danger/10 p-3 text-sm text-danger">
                    {t("listingDeclinedNote")}
                  </p>
                ) : null}
                <CapacityForm daycare={d} onSaved={() => load()} mode="listing" />
              </section>
            );
          })}
          {subscription?.orgDashboard && subscription.siteCount >= 3 ? (
            <section className="mb-6 rounded-xl bg-surface p-5 ring-1 ring-border">
              <h2 className="font-display text-2xl">{t("planOrgLive")}</h2>
              <dl className="mt-4 grid grid-cols-3 gap-3 text-center text-sm">
                <div className="rounded-md bg-bg p-3">
                  <dt className="text-muted">{t("views")}</dt>
                  <dd className="font-display text-2xl tabular-nums">
                    {stats.reduce((sum, s) => sum + s.views, 0)}
                  </dd>
                </div>
                <div className="rounded-md bg-bg p-3">
                  <dt className="text-muted">{t("inquiries")}</dt>
                  <dd className="font-display text-2xl tabular-nums">
                    {stats.reduce((sum, s) => sum + s.inquiries, 0)}
                  </dd>
                </div>
                <div className="rounded-md bg-bg p-3">
                  <dt className="text-muted">{t("conversion")}</dt>
                  <dd className="font-display text-2xl tabular-nums">
                    {stats.reduce((sum, s) => sum + s.requests, 0)}
                  </dd>
                </div>
              </dl>
            </section>
          ) : null}
        </>
      ) : null}
      {documents?.kind === "pending" ? (
        <div role="status" aria-live="polite" aria-label={t("loading")} data-ke="provider-documents-loading">
          <DeskSkeleton />
        </div>
      ) : null}
      {documents?.kind === "retry" ? (
        <section className="mb-6 rounded-xl bg-surface p-5 ring-1 ring-border" role="alert" data-ke="provider-documents-load-failed">
          <h2 className="font-display text-xl">{fr ? "Impossible de charger vos documents." : "Your documents could not load."}</h2>
          <Button className="mt-4" onClick={() => {
            refreshSessionDesks();
            void load();
          }}>
            {fr ? "Réessayer" : "Try again"}
          </Button>
        </section>
      ) : null}
      {documents?.kind === "forbidden" ? (
        <p className="rounded-xl bg-surface px-5 py-8 text-sm text-muted ring-1 ring-border" data-ke="desk-no-access">
          {fr ? "Vous n’avez pas accès à ces documents." : "You do not have access to these documents."}
        </p>
      ) : null}
      {documents?.kind === "centre-unavailable" ? (
        <EmptyState
          title={t("deskNavDocuments")}
          body={fr ? "Ce centre n’est pas disponible dans votre bureau." : "This centre isn’t available in your desk."}
          extra={
            <Button asChild>
              <Link to={deskPath} search={{ ...search, desk: "documents", centre: undefined }}>
                {fr ? "Voir mes documents" : "View my documents"}
              </Link>
            </Button>
          }
        />
      ) : null}
      {documents?.kind === "empty" ? (
        <EmptyState
          title={t("deskNavDocuments")}
          body={centreOwner ? t("providerOnboardingLead") : fr ? "Aucun centre n’est associé à ce bureau." : "No centre is linked to this desk."}
          extra={centreOwner ? (
            <Button asChild>
              <Link to="/claim">{t("providerOnboardingClaim")}</Link>
            </Button>
          ) : undefined}
        />
      ) : null}
      {documents?.kind === "ready" ? (
        <CentreDocumentChecklist key={documents.centreId} daycareId={documents.centreId} />
      ) : null}
      {(listingState === "ready" || listingState === "empty") && centreOwner && !(hostListing && listingEditorOpen) ? (
          <details
            id="list-new"
            className="group rounded-xl bg-surface ring-1 ring-border"
            data-ke="list-missing-centre"
            hidden={hostListing && listingState !== "empty" && !createListingOpen ? true : undefined}
          >
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 marker:content-none [&::-webkit-details-marker]:hidden">
              <span className="font-display text-lg">{t("providerOnboardingListNew")}</span>
              <ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="px-5 pb-5">
            <p className="text-sm text-muted">{t("publishListingMissing")}</p>
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              data-ke="publish-listing-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (publishing) return;
                const next = mergeListingDraft(form, new FormData(e.currentTarget));
                setForm(next);
                const missing = listingPublishMissing(next);
                setMissingFields(missing);
                if (missing.length) {
                  const message = t("publishListingMissing");
                  setPublishMessage({ tone: "err", text: message });
                  toast.error(message);
                  return;
                }
                setPublishing(true);
                setPublishMessage(null);
                void createListing({ data: next })
                  .then((res) => {
                    if (res && res.ok === false) {
                      const message =
                        locale === "fr" ? t("daycareAlreadyListed") : res.message || DUPLICATE_LISTING_MESSAGE;
                      setPublishMessage({ tone: "err", text: message });
                      toast.error(message);
                      return;
                    }
                    const message = t("publishListingDone");
                    setPublishMessage({ tone: "ok", text: message });
                    confirmSuccess({
                      variant: "modal",
                      title: t("createListing"),
                      body: message,
                    });
                    setForm((s) => ({ ...s, storefront: "" }));
                    return load();
                  })
                  .catch((err) => {
                    const message = listingCreateErrorMessage(err);
                    const text = isDaycareAlreadyListedMessage(message)
                      ? duplicateListingUserMessage(locale)
                      : message || t("actionFailed");
                    setPublishMessage({ tone: "err", text });
                    toast.error(text);
                  })
                  .finally(() => setPublishing(false));
              }}
            >
              <Field name="name" required french={locale === "fr"} invalid={missingFields.includes("name")} label={t("centreName")} value={form.name} onChange={(v) => setForm({ ...form, name: v })} />
              <Field name="licenseNumber" required french={locale === "fr"} invalid={missingFields.includes("licenseNumber")} label={t("licenceNo")} value={form.licenseNumber} onChange={(v) => setForm({ ...form, licenseNumber: v })} />
              <Field name="address" required french={locale === "fr"} invalid={missingFields.includes("address")} label={t("addressLabel")} value={form.address} onChange={(v) => setForm({ ...form, address: v })} />
              <Field name="city" required french={locale === "fr"} invalid={missingFields.includes("city")} label={t("cityLabel")} value={form.city} onChange={(v) => setForm({ ...form, city: v })} />
              <Field
                name="postalCode"
                kind="postal"
                required
                french={locale === "fr"}
                invalid={missingFields.includes("postalCode")}
                label={t("postalLabel")}
                value={form.postalCode}
                onChange={(v) => {
                  const guessed = provinceFromPostalCode(v);
                  setForm((current) => ({
                    ...current,
                    postalCode: v,
                    province: provinceLocked.current ? current.province : guessed || current.province,
                  }));
                }}
              />
              <label className="text-sm font-medium text-fg">
                <span>
                  {t("provinceLabel")}
                  <RequiredMark french={locale === "fr"} />
                </span>
                <select
                  name="province"
                  required
                  aria-invalid={missingFields.includes("province") || undefined}
                  aria-required="true"
                  className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3 text-fg"
                  value={form.province}
                  onChange={(e) => {
                    provinceLocked.current = true;
                    setForm((current) => ({ ...current, province: e.target.value }));
                  }}
                >
                  <option value="">{locale === "fr" ? "Choisir une province" : "Choose a province"}</option>
                  {PROVINCES.map((row) => (
                    <option key={row.code} value={row.code}>
                      {locale === "fr" ? row.nameFr : row.name}
                    </option>
                  ))}
                </select>
              </label>
              <Field name="infantMonthly" label={`${t("infantFee")} CAD`} value={form.infantMonthly ? String(form.infantMonthly) : ""} onChange={(v) => setForm({ ...form, infantMonthly: Number(v) || 0 })} />
              <Field name="toddlerMonthly" label={`${t("toddlerFee")} CAD`} value={form.toddlerMonthly ? String(form.toddlerMonthly) : ""} onChange={(v) => setForm({ ...form, toddlerMonthly: Number(v) || 0 })} />
              <Field name="preschoolMonthly" label={`${t("preschoolFee")} CAD`} value={form.preschoolMonthly ? String(form.preschoolMonthly) : ""} onChange={(v) => setForm({ ...form, preschoolMonthly: Number(v) || 0 })} />
              <div className="sm:col-span-2">
                <p className="text-sm font-medium">{t("storefrontPhoto")}</p>
                <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-start">
                  {form.storefront ? (
                    <img src={form.storefront} alt="" className="h-36 w-full max-w-xs rounded-xl object-cover ring-1 ring-border sm:h-28 sm:w-40" />
                  ) : (
                    <div className="grid h-36 w-full max-w-xs place-items-center rounded-xl bg-bg text-sm text-muted ring-1 ring-dashed ring-border sm:h-28 sm:w-40">
                      {t("storefrontPhoto")}
                    </div>
                  )}
                  <label className="flex min-h-28 flex-1 cursor-pointer flex-col items-start justify-center gap-2 rounded-xl border border-dashed border-border bg-bg px-4 py-3 text-sm">
                    <span className="font-medium text-primary">{t("storefrontCta")}</span>
                    <input
                      type="file"
                      accept={LISTING_PHOTO_ACCEPT}
                      className="sr-only"
                      data-ke="create-listing-photo"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        setStorefrontError(null);
                        setStorefrontProgress(8);
                        void downgradeListingPhotoFile(file, {
                          targetBytes: listingPhotoByteBudget(1),
                          onProgress: setStorefrontProgress,
                        })
                          .then((value) => setForm((s) => ({ ...s, storefront: value })))
                          .catch((err) => {
                            const unreadable = err instanceof ListingPhotoPrepareError && err.code === "unreadable";
                            const message = t(unreadable ? "photoUnreadable" : "photoTooBig");
                            setStorefrontError(message);
                            toast.error(message);
                          })
                          .finally(() => setStorefrontProgress(null));
                      }}
                    />
                    {storefrontProgress !== null ? (
                      <div
                        data-ke="listing-photo-progress"
                        className="h-1.5 w-full overflow-hidden rounded-full bg-border"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={storefrontProgress}
                      >
                        <div className="h-full bg-primary" style={{ width: `${storefrontProgress}%` }} />
                      </div>
                    ) : null}
                    <UploadLimitHint hint={t("uploadPhotoHint")} error={storefrontError} />
                  </label>
                </div>
              </div>
              <div className="sm:col-span-2">
                <ListingCultureFields
                  value={{
                    staffLanguages: form.staffLanguages,
                    culturalPrograms: form.culturalPrograms,
                    culturalTeamNote: form.culturalTeamNote,
                  }}
                  onChange={(culture) => setForm({ ...form, ...culture })}
                />
              </div>
              <div className="sm:col-span-2 flex flex-col items-start gap-2">
                <Button type="submit" data-ke="publish-listing" disabled={publishing} aria-busy={publishing}>
                  {publishing ? t("publishListingWorking") : t("createListing")}
                </Button>
                {publishMessage ? (
                  <p
                    data-ke="publish-listing-status"
                    role={publishMessage.tone === "err" ? "alert" : "status"}
                    className={publishMessage.tone === "err" ? "text-sm text-danger" : "text-sm text-ok"}
                  >
                    {publishMessage.text}
                  </p>
                ) : null}
              </div>
            </form>
            </div>
          </details>
      ) : null}

      {/* Employees is the staff list and invites. Background check records live on desk=screening. */}
      {desk === "employees" && !staffDesk ? (
        <CentreEmployeesPanel canInvite={canInviteStaff} canEditPermissions={centreOwner} />
      ) : null}
      {desk === "employees" && !staffDesk ? <EceJobDesk mode="staff" /> : null}
      {desk === "staff" ? <StaffSchedulingDesk /> : null}
      {desk === "hours" ? <StaffTimesheetDesk /> : null}
      {desk === "pay" && session?.providerPayroll && centreOwner ? (
        <PayrollAttendanceReview key={user?.id} locale={locale === "fr" ? "fr" : "en"} />
      ) : null}
      {desk === "pay" && session?.providerPayroll && listings[0]?.id ? (
        <PayDay key={listings[0].id} locale={locale === "fr" ? "fr" : "en"} daycareId={listings[0].id} />
      ) : null}
      {desk === "pay" && session && !session.providerPayroll ? (
        <p className="rounded-xl bg-surface px-5 py-8 text-sm text-muted ring-1 ring-border" data-ke="payroll-off">
          {locale === "fr" ? "Le jour de paie est fermé." : "Pay day is turned off."}
        </p>
      ) : null}
      {desk === "books" && session?.providerBooks && centreOwner ? <PayrollPreview locale={locale === "fr" ? "fr" : "en"} screen="books" /> : null}
      {desk === "books" && session?.providerBooks && !centreOwner ? <PayrollDesk locale={locale === "fr" ? "fr" : "en"} owner={false} /> : null}
      {desk === "shift" && session?.providerPayroll ? <PayrollPreview locale={locale === "fr" ? "fr" : "en"} screen="staff" /> : null}
      {desk === "shift" && session?.providerPayroll && listings[0]?.id ? (
        <MyPayHours key={listings[0].id} locale={locale === "fr" ? "fr" : "en"} daycareId={listings[0].id} />
      ) : null}
      {desk === "shift" && session?.providerPayroll && listings[0]?.id ? (
        <MyTaxForms key={`forms-${listings[0].id}`} locale={locale === "fr" ? "fr" : "en"} daycareId={listings[0].id} />
      ) : null}
      {desk === "tools" ? <CentreToolsDesk /> : null}
      {desk === "care" ? <ProviderCareDesk daycareId={pickCareCentre(listings.map((row) => row.id), search.centre, requests)} owner={centreOwner} /> : null}
      {desk === "staff" ? <EceJobDesk mode="staff" /> : null}
      {desk === "stories" ? <LearningStoriesDesk /> : null}
      {desk === "learning" ? <CurriculumPackDesk /> : null}
      {desk === "sites" ? <OrgOccupancyDesk /> : null}

      {desk === "screening" ? (
        centreOwner ? (
          <>
            <BackgroundCheckDesk />
            <ProviderScreeningPanel />
          </>
        ) : !sessionReady ? (
          <div role="status" aria-label={t("loading")}><DeskSkeleton /></div>
        ) : (
          <OwnerOnlyNotice />
        )
      ) : null}

      {desk === "licence" && !centreOwner ? <OwnerAccessNotice pending={ownerPending} unknown={ownerUnknown} /> : null}

      {desk === "licence" && centreOwner ? (
        !deskSettled ? null : deskListings.length === 0 ? (
          <p className="rounded-xl bg-surface px-5 py-8 text-center text-muted ring-1 ring-border">
            {t("providerOnboardingLead")}
          </p>
        ) : (
          deskListings.map((d) => (
            <section key={d.id} className="mb-6 rounded-xl bg-surface p-5 ring-1 ring-border">
              <h2 className="font-display text-2xl">{storedCentreName(d.name, d.nameFr)}</h2>
              <p className="mt-1 text-sm text-muted">{t("trustChecklistTitle")}</p>
              <ListingReadinessCoach item={d} variant="card" />
              <div className="mt-4">
                <ProviderTrustChecklist daycare={d} onSaved={() => void load()} />
              </div>
              <div className="mt-6 border-t border-border pt-5">
                <h3 className="font-display text-xl">{t("licenceRecord")}</h3>
                <CapacityForm daycare={d} onSaved={() => load()} mode="licence" />
              </div>
            </section>
          ))
        )
      ) : null}

      {desk === "money" ? (
        canBills && !staffDesk ? (
          <RoomyColumn className="space-y-8">
            <ProviderMoneyPanel showPayouts={centreOwner} canEdit={canEditBills} />
            {centreOwner && moneyChoice.needsPick ? (
              <section className="rounded-xl bg-surface p-5 ring-1 ring-border" data-ke="money-centre-pick">
                <h2 className="font-display text-xl">{locale === "fr" ? "Choisissez un centre" : "Pick a centre"}</h2>
                <p className="mt-2 text-sm text-muted">
                  {locale === "fr"
                    ? "QuickBooks est enregistré pour un centre à la fois."
                    : "QuickBooks is saved for one centre at a time."}
                </p>
                <ul className="mt-3 space-y-1">
                  {listings.map((row) => (
                    <li key={row.id}>
                      <Link
                        to="/provider"
                        search={{ ...search, desk: "money", centre: row.id }}
                        className="inline-flex min-h-11 items-center font-medium text-primary"
                      >
                        {storedCentreName(row.name, row.nameFr)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : centreOwner && moneyListing ? (
              <div data-ke="money-centre-name">
                <p className="text-sm text-muted">{storedCentreName(moneyListing.name, moneyListing.nameFr)}</p>
                <QboPanel daycareId={moneyListing.id} />
              </div>
            ) : null}
            {centreOwner ? <CwelccPanel /> : null}
            {centreOwner ? <TaxReceiptStudio desk="centre" /> : null}
          </RoomyColumn>
        ) : (
          <OwnerAccessNotice pending={ownerPending} unknown={ownerUnknown} />
        )
      ) : null}

      {desk === "contract" ? (
        centreOwner ? (
          <>
            <ProviderContractsPanel />
            <CentreAgreementEditor />
          </>
        ) : (
          <OwnerAccessNotice pending={ownerPending} unknown={ownerUnknown} />
        )
      ) : null}

      {desk === "promote" && !nativeShell ? (
        <p className="rounded-xl bg-surface px-5 py-8 text-sm text-muted ring-1 ring-border">{t("plansNotOffered")}</p>
      ) : null}
      </Suspense>
    </DeskShell>
    </TwoFactorGate>
    </HealthBannerSeedProvider>
  );
}

/**
 * Owner-only desks. While the role is still loading, show a neutral line; if
 * the role lookup failed, offer a reload instead of telling an owner the tab
 * is not for them.
 */
function OwnerAccessNotice({ pending, unknown }: { pending: boolean; unknown: boolean }) {
  const { locale } = useCopy();
  const fr = locale === "fr";
  if (pending) {
    return (
      <p className="rounded-xl bg-surface px-5 py-8 text-sm text-muted ring-1 ring-border" data-ke="owner-check-pending" aria-busy="true">
        {fr ? "Vérification de votre accès…" : "Checking your access…"}
      </p>
    );
  }
  if (unknown) {
    return (
      <div className="rounded-xl bg-surface px-5 py-8 text-sm text-muted ring-1 ring-border" data-ke="owner-check-failed" role="alert">
        <p>{fr ? "Nous n’avons pas pu confirmer votre accès. Réessayez." : "We couldn't confirm your access. Try again."}</p>
        <button
          type="button"
          className="mt-3 inline-flex min-h-11 items-center font-medium text-primary"
          onClick={() => window.location.reload()}
        >
          {fr ? "Réessayer" : "Try again"}
        </button>
      </div>
    );
  }
  return <OwnerOnlyNotice />;
}

function ProviderOnboarding() {
  const { t } = useCopy();
  const nativeShell = useInNativeShell();
  return (
    <section className="mb-6 rounded-xl bg-primary/8 p-5 ring-1 ring-primary/20" data-ke="provider-claim-only">
      <h2 className="font-display text-2xl">{t("providerOnboardingTitle")}</h2>
      <p className="mt-2 text-sm text-muted">{t("providerOnboardingLead")}</p>
      {nativeShell ? null : <p className="mt-2 text-sm font-medium">{t("listingStayFree")}</p>}
      <div className="mt-5">
        <Button asChild>
          <Link to="/claim">{t("providerOnboardingClaim")}</Link>
        </Button>
      </div>
    </section>
  );
}

function RequestList({
  items,
  empty,
  onDecide,
  onChanged,
  locale,
  canWrite,
  canContracts,
}: {
  items: SpotRequest[];
  empty: string;
  onDecide: (id: string, decision: "approve" | "decline" | "waiting") => Promise<void>;
  onChanged?: () => void;
  locale: "en" | "fr" | string;
  canWrite: boolean;
  canContracts: boolean;
}) {
  const { t } = useCopy();
  const agreements = useCentreAgreementChips();
  if (!items.length) {
    return (
      <p className="rounded-[22px] bg-surface px-5 py-8 text-center text-muted ring-1 ring-border">
        {empty}
      </p>
    );
  }
  return (
    <ul className="space-y-4">
      {items.map((r) => (
        <li key={r.id} className={roomyCard} data-ke="request-card">
          <div className="flex items-start gap-3.5">
            <RoomyAvatar name={r.parentName} />
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold leading-[22px]">
                {r.parentName ?? t("parentLabel")} · {r.childName ?? t("child")}
              </p>
              <p className="mt-0.5 text-sm leading-[21px] text-muted">
                {r.daycareName} ·{" "}
                {r.birthdate ? formatAgeLabel(r.birthdate, locale as "en") : t(r.ageGroup)} ·{" "}
                {formatStart(r.startDate ?? r.startMonth, locale as "en")} ·{" "}
                {scheduleLabel(r.schedule, r.days, locale as "en")}
              </p>
              <div className="mt-2">
                <StatusBadge status={r.status} />
              </div>
            </div>
            {r.conversationId ? (
              <Button size="md" variant="secondary" asChild className="shrink-0">
                <Link to="/inbox/$id" params={{ id: r.conversationId }} search={{ view: "centre" }}>
                  {t("viewRespond")}
                </Link>
              </Button>
            ) : null}
          </div>
          <ChildPacket
            child={r.child}
            allergies={r.allergies}
            epiPen={r.epiPen}
            note={r.parentNote}
          />
          {canWrite ? (
            <div className="mt-4 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
              {["accepted", "declined", "active", "cancelled"].includes(r.status) ? (
                <p className="text-xs text-muted">
                  {t("requestAlready").replace("{status}", requestStatusLabel(r.status, t))}
                </p>
              ) : (
                <>
                  <Button
                    type="button"
                    size="md"
                    className="max-md:w-full"
                    variant={r.status === "accepted" ? "primary" : "secondary"}
                    onClick={() =>
                      void onDecide(r.id, "approve").catch((err) => {
                        const message = err instanceof Error ? err.message : "";
                        toast.error(
                          message === "portfolio:incomplete"
                            ? portfolioCopy(locale).approveBlocked
                            : message === "safety_blocked"
                              ? custodyCopy(locale).blockedFamily
                              : message || t("requestUpdateFailed"),
                        );
                      })
                    }
                  >
                    {t("approveRequest")}
                  </Button>
                  <Button
                    size="md"
                    variant={
                      r.status === "under_review" || r.status === "requested"
                        ? "primary"
                        : "secondary"
                    }
                    onClick={() =>
                      void onDecide(r.id, "waiting").catch((err) =>
                        toast.error(err instanceof Error ? err.message : t("requestUpdateFailed")),
                      )
                    }
                  >
                    {t("waitingRequest")}
                  </Button>
                  <Button
                    size="md"
                    variant={r.status === "declined" ? "primary" : "outline"}
                    onClick={() =>
                      void onDecide(r.id, "decline").catch((err) =>
                        toast.error(err instanceof Error ? err.message : t("requestUpdateFailed")),
                      )
                    }
                  >
                    {t("declineRequest")}
                  </Button>
                </>
              )}
              {r.parentUserId ? (
                <RowMoreMenu label={locale === "fr" ? "Plus d’options" : "More options"}>
                  <BlockFamilyButton
                    parentUserId={r.parentUserId}
                    daycareId={r.daycareId}
                    appearance="menu"
                  />
                </RowMoreMenu>
              ) : null}
            </div>
          ) : null}
          {canWrite ? (
            <CentreRequestGuard request={r} onChanged={onChanged ?? (() => undefined)} />
          ) : null}
          {canContracts ? (
            <AgreementRequestAction
              bookingId={r.id}
              bookingStatus={r.status}
              chip={agreements.chipFor(r.id)}
              enabled={agreements.enabled}
              onSent={agreements.refresh}
            />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

const REQUEST_STATUS_KEY: Record<string, CopyKey> = {
  requested: "statusRequested",
  under_review: "statusUnderReview",
  waitlist: "statusWaitlist",
  accepted: "statusAccepted",
  declined: "statusDeclined",
  active: "statusActive",
  cancelled: "statusCancelled",
};

function requestStatusLabel(status: string, t: (key: CopyKey) => string) {
  const key = REQUEST_STATUS_KEY[status];
  return key ? t(key) : status;
}

function ChildPacket({
  child,
  allergies,
  epiPen,
  note,
}: {
  child?: Child | null;
  allergies?: string;
  epiPen?: boolean;
  note?: string | null;
}) {
  const { t } = useCopy();
  const bits = [
    (allergies || child?.allergies) && `${t("allergies")}: ${allergies || child?.allergies}`,
    (epiPen || child?.epiPen) && t("epiPenBadge"),
    child?.medicalNotes && `${t("packetMedical")}: ${child.medicalNotes}`,
    child?.medications && `${t("packetMeds")}: ${child.medications}`,
    child?.diet && `${t("diet")}: ${child.diet}`,
    child?.foodsAvoid && `${t("packetAvoid")}: ${child.foodsAvoid}`,
    child?.napRoutine && `${t("packetNaps")}: ${child.napRoutine}`,
    child?.toilet && `${t("toilet")}: ${child.toilet}`,
    child?.homeLanguage && `${t("homeLanguage")}: ${child.homeLanguage}`,
    child?.emergencyName && `${t("packetEmergency")}: ${child.emergencyName} ${child.emergencyPhone || ""}`.trim(),
    child?.pickupPeople && `${t("packetPickup")}: ${child.pickupPeople}`,
    note && `${t("packetNote")}: ${note}`,
  ].filter(Boolean) as string[];
  if (!bits.length) {
    return <p className="mt-3 text-sm text-subtle">{t("packetLimited")}</p>;
  }
  return (
    <ul className="ph-no-capture mt-3 flex flex-wrap gap-1.5">
      {bits.map((b) => (
        <li key={b} className="rounded-full bg-bg px-2.5 py-1 text-xs text-muted ring-1 ring-border">
          {b}
        </li>
      ))}
    </ul>
  );
}

/** The real month, with no bookings drawn in. Tours stay the line under the grid. */
function MonthFrame({ locale }: { locale: string }) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const first = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  const label = now.toLocaleDateString(intlLocale(locale), { month: "long", year: "numeric" });
  const days = locale === "fr" ? ["D", "L", "M", "M", "J", "V", "S"] : ["S", "M", "T", "W", "T", "F", "S"];
  const cells: Array<number | null> = [...Array.from({ length: first }, () => null), ...Array.from({ length: count }, (_, i) => i + 1)];
  return (
    <div data-ke="month-frame">
      <p className="text-sm font-semibold text-fg">{label}</p>
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs font-semibold text-muted" aria-hidden="true">
        {days.map((day, index) => (
          <span key={`${day}-${index}`}>{day}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 text-center text-sm">
        {cells.map((day, index) => (
          <span
            key={index}
            className={day === today ? "grid min-h-11 place-items-center rounded-full bg-[#1A3790] font-semibold text-white" : "grid min-h-11 place-items-center text-fg"}
          >
            {day ?? ""}
          </span>
        ))}
      </div>
    </div>
  );
}

/** First name only, from the account. Empty when there is no usable name. */
function staffFirstName(value: string | null | undefined): string {
  const word = (value || "").trim().split(/\s+/)[0] || "";
  if (!word || word.includes("@")) return "";
  return word;
}
