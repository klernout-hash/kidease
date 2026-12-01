import { Link, getRouteApi } from "@tanstack/react-router";
import { BadgeCheck, FileOutput, Flag, LifeBuoy, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { StatTile, StatusChip } from "@/components/desk-kit";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { ChildHealthLog } from "@/components/child-health-log";
import { AdminLicenceReads } from "@/components/admin-licence-reads";
import { useCleanLook } from "@/lib/use-clean-look";
import { CatalogueHealthStrip } from "@/components/catalogue-health-strip";
import { DeskShell } from "@/components/desk-shell";
import { LedgerHonesty } from "@/components/listing-status-badge";
import { TwoFactorGate } from "@/lib/auth/gates";
import { PageNotFound } from "@/components/page-not-found";
import { LoginFunnelDeskLand } from "@/lib/auth/login-funnel";
import { useCurrentUserState, useLocallySignedOut } from "@/lib/auth/use-current-user";
import { AdminSignedOut } from "@/components/admin-signed-out";
import { useSessionDesks } from "@/components/desk-switcher";
import { canVisitDesk } from "@/lib/desks";
import { setDeskWork } from "@/lib/desk-work";
import { formatStamp } from "@/lib/family-time";
import { canUseOperatorTools } from "@/lib/operator-tools";
import { listCsv } from "@/lib/phase0-desk";
import { loadDeskFeatureFlags } from "@/lib/server/desk-features";
import { checkOperatorLocation } from "@/lib/server/location-check";
import { QUERY_STALE_MS, dedupedQuery } from "@/lib/fn-query";
import {
  ACTIVITY_KIND_CHIPS,
  activityKindChipLabel,
  ADMIN_PEOPLE_DAYS,
  adminDeskHref,
  isQaPersonAccount,
  activityAccountHeadline,
  activityEmailFailed,
  activityEmailStatusLabel,
  activityPeopleSearch,
  activityRoleBadge,
  activitySignupMeta,
  activityWhoLine,
  isAccountEventKind,
  isSignupActivityKind,
  parseAccountEventDetail,
  isAdminDeskTab,
  parseAdminActivityKind,
  resolveAdminTab,
  type AccountNotifyRole,
  type AdminDeskTab,
} from "@/lib/account-notify";
import { listPlatformEvents } from "@/lib/server/notify";
import { listAdminPeople, searchAdminUsers, type AdminPersonRow } from "@/lib/server/admin-people";
import { AdminPayoutsPanel } from "@/components/admin-payouts";
import { AdminViewAsPicker } from "@/components/admin-view-as-picker";
import { ViewAsButton } from "@/components/view-as-button";
import {
  ADMIN_IDLE_TIMEOUT_MESSAGE,
  adminCentresLoadMessage,
  isAdminIdleTimeoutMessage,
  settleAdminCentresLoad,
} from "@/lib/admin-centres-load";
import { ADMIN_LOGIN_SEARCH } from "@/lib/admin-desk-gate";
import { decideCentre, listAdminCentres, listIncompleteAdminCentres, mergeHiddenReview, restoreHiddenReview, unmergeCentre, type AdminCentreRow, type Decision } from "@/lib/server/admin-centres";
import { reprocessListingPhotos } from "@/lib/server/reprocess-listing-photos";
import { listJurisdictions, listLicenceCoverage, listListingReports, reviewLicense, type AdminReportRow, type LicenceCoverageRow, type LicenseReviewAction } from "@/lib/server/trust";
import { listAdminScreeningQueue, type AdminScreeningQueueRow } from "@/lib/server/provider-screening";
import { AdminTrustPanel } from "@/components/admin-trust";
import { AdminCentreStatList, AdminReviewCard, AdminReviewLoading, AdminReviewNotice, ApprovalHealthNotice } from "@/components/admin-review-card";
import type { ApprovalHealth } from "@/lib/approve-live";
import { AdminScreeningQueue } from "@/components/admin-screening";
import { AdminIncompleteQueue } from "@/components/admin-incomplete";
import { AdminWinnipegGaps } from "@/components/admin-winnipeg-gaps";
import { JURISDICTIONS } from "@/lib/province-registry";
import { listAdminMoney, type AdminMoneyLedger, type AdminMoneyRow } from "@/lib/server/admin-money";
import { listAdminContracts, type AdminContractRow } from "@/lib/server/contracts";
import { AdminContractsPanel } from "@/components/admin-contracts";
import type { DocusignConfigIssue } from "@/lib/docusign-config";
import type { DocusignConnectIssue } from "@/lib/docusign-errors";
import type { DocusignTemplateOption } from "@/lib/docusign-packs";
import { AdminMailPanel } from "@/components/admin-mail";
import { AdminSentryTest } from "@/components/admin-sentry-test";
import { AdminStripeCatalog } from "@/components/admin-stripe-catalog";
import { PROVINCES } from "@/lib/geo";
import { money } from "@/lib/utils";
import { useCopy } from "@/lib/use-copy";
import { approvalHealthSummary, approvalClickFeedback } from "@/lib/approve-live";
import { confirmAction, approvalSuccessReady } from "@/lib/success-confirm";
import { isQueueableClaimStatus } from "@/lib/listing-status";
import { needsLicenseReview, needsPhotoReview, needsVerification } from "@/lib/admin-verify";
import { AdminSavedFilters } from "@/components/admin-saved-filters";
import { centreMatchesSavedView } from "@/lib/admin-saved-filters";
import {
  ADMIN_CENTRE_STAT_COPY,
  ADMIN_LEAD_STAT_META,
  adminLeadStatHonesty,
  adminStatSearchValue,
  filterAdminCentresByStat,
  isAdminCentreListStat,
  isAdminLeadStat,
  resolveAdminStat,
  selectAdminStat,
  tallyAdminCentreStats,
  type AdminStatFilter,
} from "@/lib/admin-stat-filter";
import { AdminCentreDocuments } from "@/components/admin-centre-documents";
import { AdminReviewsPanel } from "@/components/admin-reviews";
import { compareTimeDesc } from "@/lib/sort-time";
import { isGhostClaimLabRow, readQaFixtureToggle, withGhostClaimLab, writeQaFixtureToggle } from "@/lib/admin-ghost-fixture";
import { looksLikeTestFixture, staffQueueRows } from "@/lib/listing-visibility";
import { getCatalogHealth } from "@/lib/server/catalog-health";
import { listAdminLeadCounts } from "@/lib/server/lead-requests";
import { DAYCARE_INBOX_HREF, emptyLeadCounts, type LeadCounts } from "@/lib/lead-requests";
import type { CatalogRuntime } from "@/lib/catalog-source";
import { paymentSourceLabel } from "@/lib/payment-source";
import { useReauthPrompt, withReauth } from "@/components/reauth-dialog";
import { AdminQueueBootstrapFallback } from "@/components/admin-queue-bootstrap";
import type { AdminQueueBootstrap } from "@/lib/server/admin-queue-bootstrap";
import { ADMIN_QUEUE_PAGE, usePagedList } from "@/lib/use-paged-list";

const PROV_ORDER = PROVINCES.map((p) => p.code);
const PROV_NAME = Object.fromEntries(PROVINCES.map((p) => [p.code, p.name]));

function isQueued(status: string) {
  return isQueueableClaimStatus(status);
}

function provCode(raw: string | null | undefined) {
  const v = (raw || "").trim().toUpperCase();
  if (PROV_NAME[v]) return v;
  const hit = PROVINCES.find((p) => p.name.toUpperCase() === v || p.nameFr.toUpperCase() === v);
  return hit?.code || (v || "—");
}

function downloadAdminListCsv(rows: Array<{ name: string; city: string; province: string; claimStatus: string; live: boolean }>) {
  const planned = listCsv({
    flagOn: true,
    list: "admin-daycares",
    canViewHealth: false,
    columns: ["name", "city", "province", "claimStatus", "live"],
    rows: rows.map((row) => ({
      name: row.name,
      city: row.city,
      province: row.province,
      claimStatus: row.claimStatus,
      live: row.live ? "yes" : "no",
    })),
    timeZone: "America/Winnipeg",
    dateColumns: [],
  });
  if (!planned.ok) return;
  const blob = new Blob([planned.body], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "kidease-daycares.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function AdminPage({ initialBootstrap = null }: { initialBootstrap?: AdminQueueBootstrap } = {}) {
  const { t } = useCopy();
  const { user, isPending } = useCurrentUserState();
  const locallySignedOut = useLocallySignedOut();
  const { session, ready } = useSessionDesks();
  const reauth = useReauthPrompt();
  const route = getRouteApi("/admin");
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const tab = resolveAdminTab(search);
  const stat = resolveAdminStat(tab, search.stat);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listPlatformEvents>>>([]);
  const [people, setPeople] = useState<AdminPersonRow[]>([]);
  const [peopleReady, setPeopleReady] = useState(false);
  const [centres, setCentres] = useState<AdminCentreRow[]>([]);
  const [centresError, setCentresError] = useState<string | null>(null);
  const [centresReady, setCentresReady] = useState(false);
  const [contracts, setContracts] = useState<AdminContractRow[]>([]);
  const [contractMode, setContractMode] = useState<"live" | "demo">("demo");
  const [contractTemplates, setContractTemplates] = useState<DocusignTemplateOption[]>([]);
  const [contractDefaults, setContractDefaults] = useState<{
    provider_agreement: string | null;
    enrolment_pack: string | null;
  }>({ provider_agreement: null, enrolment_pack: null });
  const [contractError, setContractError] = useState<DocusignConnectIssue | null>(null);
  const [contractEnvIssues, setContractEnvIssues] = useState<DocusignConfigIssue[]>([]);
  const [contractLoadFailed, setContractLoadFailed] = useState(false);
  const [contractBusy, setContractBusy] = useState<string | null>(null);
  const [ledger, setLedger] = useState<AdminMoneyLedger>({ rows: [], inPaid: 0, inPending: 0, outPaid: 0, outPending: 0, fees: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const [approvalHealth, setApprovalHealth] = useState<ApprovalHealth | null>(null);
  const [note, setNote] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    setDeskWork({
      label: "Admin desk",
      options: [
        { id: "overview", label: "Overview", href: "/admin?tab=queue" },
        { id: "queue", label: "Queue", href: "/admin?tab=queue&stat=waiting" },
        { id: "centres", label: "Centres", href: "/admin?tab=daycares" },
        { id: "users", label: "Users", href: "/admin?tab=people" },
      ],
    });
    function onDeskSearch(event: Event) {
      const value = String((event as CustomEvent<string>).detail || "");
      setQ(value);
    }
    window.addEventListener("kidease-desk-search", onDeskSearch);
    return () => {
      window.removeEventListener("kidease-desk-search", onDeskSearch);
      setDeskWork({ label: "", options: [] });
    };
  }, []);
  const [moneyQ, setMoneyQ] = useState("");
  const [moneyDir, setMoneyDir] = useState<"all" | "in" | "out">("all");
  const [activityQ, setActivityQ] = useState("");
  const [peopleQ, setPeopleQ] = useState(search.q || "");
  useEffect(() => {
    function onDeskSearch(event: Event) {
      setPeopleQ(String((event as CustomEvent<string>).detail || ""));
    }
    window.addEventListener("kidease-desk-search", onDeskSearch);
    return () => window.removeEventListener("kidease-desk-search", onDeskSearch);
  }, []);
  const [showQaFixtures, setShowQaFixtures] = useState(false);
  const [listCsvOn, setListCsvOn] = useState(false);
  function setQaFixtures(on: boolean) {
    setShowQaFixtures(on);
    writeQaFixtureToggle(on);
  }
  useEffect(() => {
    if (readQaFixtureToggle()) setShowQaFixtures(true);
  }, []);
  useEffect(() => {
    void loadDeskFeatureFlags()
      .then((flags) => setListCsvOn(flags.listCsv))
      .catch(() => setListCsvOn(false));
  }, []);
  const [showQaPeople, setShowQaPeople] = useState(false);
  const [openProv, setOpenProv] = useState<Record<string, boolean>>({});
  const cleanLook = useCleanLook();
  const [jurisdictions, setJurisdictions] = useState<Awaited<ReturnType<typeof listJurisdictions>>>([]);
  const [reports, setReports] = useState<AdminReportRow[]>([]);
  const [coverage, setCoverage] = useState<LicenceCoverageRow[]>([]);
  const [screeningQueue, setScreeningQueue] = useState<AdminScreeningQueueRow[]>([]);
  const [catalogHealth, setCatalogHealth] = useState<CatalogRuntime | null>(null);
  const [leadCounts, setLeadCounts] = useState<LeadCounts>(emptyLeadCounts());

  function setTab(next: AdminDeskTab) {
    void navigate({
      to: "/admin",
      search: (prev) => ({
        tab: next,
        kind: next === "activity" ? prev.kind : undefined,
        role: next === "people" ? prev.role : undefined,
        q: next === "people" ? prev.q : undefined,
        stat: undefined,
      }),
      replace: true,
    });
  }

  function onSelectStat(next: AdminStatFilter) {
    const resolved = selectAdminStat(tab, next);
    void navigate({
      to: "/admin",
      search: {
        tab: resolved.tab,
        stat: adminStatSearchValue(resolved.tab, resolved.stat),
      },
      replace: true,
    });
  }

  function openWaitingQueue() {
    void navigate({
      to: "/admin",
      search: { tab: "queue", stat: "waiting" },
    });
  }

  async function refresh() {
    // Centre rows paint as soon as they return. Money, contracts, and the
    // second batch must not keep Daycares or Needs complete on the skeleton.
    const centresPromise = settleAdminCentresLoad(() => listAdminCentres());
    const applyCentres = centresPromise.then((centresLoad) => {
      if (centresLoad.ok) {
        setCentres(centresLoad.list);
        setCentresError(null);
        setCentresReady(true);
      } else {
        setCentresError(adminCentresLoadMessage(centresLoad.error));
      }
    });
    const [events, accounts, , cash, envelopes] = await Promise.all([
      listPlatformEvents().catch(() => []),
      listAdminPeople().catch(() => []),
      centresPromise,
      listAdminMoney().catch(() => ({ rows: [], inPaid: 0, inPending: 0, outPaid: 0, outPending: 0, fees: 0 })),
      listAdminContracts().catch(() => ({
        mode: "demo" as const,
        rows: [],
        templates: [],
        defaultTemplateIds: { provider_agreement: null, enrolment_pack: null },
        templateRole: "Provider",
        docusignError: null,
        docusignEnvIssues: [],
        docusignLoadFailed: true,
      })),
    ]);
    await applyCentres;
    const [regs, flags, licenceCoverage, health, leads, screening] = await Promise.all([
      listJurisdictions().catch(() => []),
      listListingReports().catch(() => []),
      listLicenceCoverage().catch(() => []),
      getCatalogHealth().catch(() => null),
      listAdminLeadCounts().catch(() => emptyLeadCounts()),
      listAdminScreeningQueue().catch(() => []),
    ]);
    setRows(events);
    setPeople(accounts);
    setPeopleReady(true);
    setLedger(cash);
    setContracts(envelopes.rows);
    setContractMode(envelopes.mode);
    setContractTemplates(envelopes.templates || []);
    setContractDefaults(envelopes.defaultTemplateIds || { provider_agreement: null, enrolment_pack: null });
    setContractError(envelopes.docusignError || null);
    setContractEnvIssues(envelopes.docusignEnvIssues || []);
    setContractLoadFailed(Boolean(envelopes.docusignLoadFailed));
    setJurisdictions(regs);
    setReports(flags);
    setCoverage(licenceCoverage);
    setCatalogHealth(health);
    setLeadCounts(leads);
    setScreeningQueue(screening);
  }

  const admin = Boolean(ready && session && canVisitDesk(session.desks, "admin", session.role, session.email));

  useEffect(() => {
    if (!user?.id || !admin) return;
    void dedupedQuery(`admin-desk:${user.id}`, QUERY_STALE_MS, () => refresh());
  }, [user?.id, admin]);

  useEffect(() => {
    setPeopleQ(search.q || "");
  }, [search.q]);

  const centresForQueue = useMemo(() => withGhostClaimLab(centres), [centres]);
  const staffCentres = useMemo(() => staffQueueRows(centresForQueue, showQaFixtures), [centresForQueue, showQaFixtures]);
  const qaCount = useMemo(
    () => centresForQueue.filter((c) => c.isTest || looksLikeTestFixture(c)).length,
    [centresForQueue],
  );
  const queueUnavailable = Boolean(centresError) && !centresReady;
  const queuePending = !centresReady && !centresError;
  const queueLoading = queuePending;
  const queueStat = (value: number) => (queueUnavailable || queuePending ? "—" : value);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const searched = !needle
      ? staffCentres
      : staffCentres.filter((c) =>
          [c.name, c.slug, c.city, c.province, c.address, c.providerName, c.providerEmail, c.contactEmail]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(needle),
        );
    return searched.filter((c) =>
      centreMatchesSavedView(
        { province: provCode(c.province) === "—" ? "" : provCode(c.province) },
        { province: search.prov, docs: search.docs === 1 },
        needsLicenseReview(c) || needsPhotoReview(c),
      ),
    );
  }, [staffCentres, q, search.prov, search.docs]);

  const waitingOnYou = useMemo(
    () => filtered.filter((c) => isQueued(c.claimStatus)).sort((a, b) => compareTimeDesc(a.submittedAt, b.submittedAt)),
    [filtered],
  );

  const verifyQueue = useMemo(
    () =>
      filtered
        .filter((c) => needsVerification(c))
        .sort((a, b) => compareTimeDesc(a.submittedAt, b.submittedAt) || a.name.localeCompare(b.name)),
    [filtered],
  );

  const incompleteQueue = useMemo(() => listIncompleteAdminCentres(filtered), [filtered]);
  const listed = useMemo(() => {
    const base =
      stat === "license"
        ? filtered.filter((c) => needsLicenseReview(c))
        : stat === "photo"
          ? filtered.filter((c) => needsPhotoReview(c))
          : filterAdminCentresByStat(filtered, stat);
    const rows =
      stat === "waiting" || stat === "live" || stat === "declined" || stat === "license" || stat === "photo"
        ? [...base].sort((a, b) => compareTimeDesc(a.submittedAt, b.submittedAt) || a.name.localeCompare(b.name))
        : base;
    const needle = q.trim().toLowerCase();
    if (!showQaFixtures || !needle) return rows;
    const extras = staffCentres.filter((row) => {
      if (!isGhostClaimLabRow(row) && !looksLikeTestFixture(row)) return false;
      if (rows.some((kept) => kept.daycareId === row.daycareId)) return false;
      return [row.name, row.slug, row.city].join(" ").toLowerCase().includes(needle);
    });
    return extras.length ? [...rows, ...extras] : rows;
  }, [filtered, stat, showQaFixtures, q, staffCentres]);
  const verifyListed = stat === "license" || stat === "photo" ? listed : verifyQueue;
  const verifyPage = usePagedList(verifyListed, ADMIN_QUEUE_PAGE, stat);
  const provinceRows = isAdminCentreListStat(stat) ? listed : filtered;

  const byProvince = useMemo(() => {
    const map = new Map<string, AdminCentreRow[]>();
    for (const c of provinceRows) {
      const code = provCode(c.province);
      const list = map.get(code) ?? [];
      list.push(c);
      map.set(code, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
    }
    const keys = [...new Set([...PROV_ORDER, ...map.keys()])].sort((a, b) => {
      const ia = PROV_ORDER.indexOf(a);
      const ib = PROV_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
    return keys.map((code) => ({
      code,
      name: PROV_NAME[code] || JURISDICTIONS.find((j) => j.code === code)?.nameEn || code,
      rows: map.get(code) || [],
    }));
  }, [provinceRows]);

  const qaFixtureRows = useMemo(
    () => centresForQueue.filter((row) => row.isTest || looksLikeTestFixture(row)),
    [centresForQueue],
  );
  const queueRows = useMemo(() => {
    if (!showQaFixtures) return listed;
    const seen = new Set(listed.map((row) => row.daycareId));
    return [...listed, ...qaFixtureRows.filter((row) => !seen.has(row.daycareId))];
  }, [listed, qaFixtureRows, showQaFixtures]);
  const counts = useMemo(() => tallyAdminCentreStats(staffCentres), [staffCentres]);
  const showQueueTools = search.stat === "waiting";

  const activityKind = parseAdminActivityKind(search.kind);
  const peopleRole = search.role === "parent" || search.role === "provider" ? search.role : "all";

  const activityRows = useMemo(() => {
    const needle = activityQ.trim().toLowerCase();
    return rows.filter((r) => {
      if (activityKind !== "all" && r.kind !== activityKind) return false;
      if (!needle) return true;
      return [r.kind, r.daycare_name, r.address, r.city, r.province, r.provider_name, r.provider_email, r.detail]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [rows, activityKind, activityQ]);
  const activityKinds = useMemo(() => {
    const extra = [...new Set(rows.map((r) => r.kind).filter((k) => k && !ACTIVITY_KIND_CHIPS.some((c) => c.id === k)))].sort();
    return [...ACTIVITY_KIND_CHIPS, ...extra.map((id) => ({ id, label: activityKindChipLabel(id) }))];
  }, [rows]);

  const peopleQaCount = useMemo(() => people.filter((p) => isQaPersonAccount(p)).length, [people]);
  const peopleRows = useMemo(() => {
    const needle = peopleQ.trim().toLowerCase();
    return people.filter((p) => {
      if (!showQaPeople && isQaPersonAccount(p)) return false;
      if (peopleRole !== "all" && p.role !== peopleRole) return false;
      if (!needle) return true;
      return [p.name, p.email, p.phone, p.city, p.role].filter(Boolean).join(" ").toLowerCase().includes(needle);
    });
  }, [people, peopleQ, peopleRole, showQaPeople]);
  const peopleLive = useMemo(
    () => (showQaPeople ? people : people.filter((p) => !isQaPersonAccount(p))),
    [people, showQaPeople],
  );

  const moneyRows = useMemo(() => {
    const needle = moneyQ.trim().toLowerCase();
    return ledger.rows.filter((r) => {
      if (moneyDir !== "all" && r.direction !== moneyDir) return false;
      if (!needle) return true;
      return [r.daycareName, r.city, r.partyName, r.partyEmail, r.kind, r.status, r.method, r.reference]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [ledger.rows, moneyQ, moneyDir]);

  async function onStraighten(daycareId: string) {
    setBusy(`${daycareId}:straighten`);
    try {
      const result = await withReauth(
        () => reprocessListingPhotos({ data: { daycareId } }),
        reauth.prompt,
      );
      await refresh();
      return result;
    } finally {
      setBusy(null);
    }
  }

  async function onDecide(daycareId: string, decision: Decision) {
    setBusy(`${daycareId}:${decision}`);
    try {
      const result = await withReauth(
        () => decideCentre({ data: { daycareId, decision, note } }),
        reauth.prompt,
      );
      setNote("");
      if (decision === "approve") {
        const feedback = approvalClickFeedback(result);
        setApprovalHealth(result.health ?? null);
        if (approvalSuccessReady(result) && result.health) {
          toast.success(feedback.body);
          confirmAction(t, "daycareApproved", {
            body: approvalHealthSummary(result.health).body,
          });
        } else {
          toast.error(feedback.body);
        }
      } else if (decision === "decline") {
        toast.success("Saved. This listing is not live.");
        confirmAction(t, "unlive");
      } else if (decision === "needs_docs") {
        toast.success("Saved. This listing needs a document.");
        confirmAction(t, "waiting");
      } else {
        toast.success("Saved. This listing is waiting.");
        confirmAction(t, "waiting");
      }
      await refresh();
    } catch (err) {
      setApprovalHealth(null);
      alert(err instanceof Error ? err.message : "Could not save that decision");
    } finally {
      setBusy(null);
    }
  }

  async function onUnmerge(daycareId: string) {
    setBusy(`${daycareId}:unmerge`);
    try {
      await withReauth(() => unmergeCentre({ data: { daycareId } }), reauth.prompt);
      alert("Un-merged. This listing is separate again.");
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not un-merge that listing");
    } finally {
      setBusy(null);
    }
  }

  async function onRestoreHiddenReview(daycareId: string) {
    setBusy(`${daycareId}:restore-hidden`);
    try {
      await withReauth(() => restoreHiddenReview({ data: { daycareId } }), reauth.prompt);
      alert("Restored. This listing is public again.");
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not restore that listing");
    } finally {
      setBusy(null);
    }
  }

  async function onMergeHiddenReview(daycareId: string) {
    setBusy(`${daycareId}:merge-hidden`);
    try {
      await withReauth(() => mergeHiddenReview({ data: { daycareId } }), reauth.prompt);
      alert("Merged. The old address now redirects to the listing that stayed live.");
      await refresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not merge that listing");
    } finally {
      setBusy(null);
    }
  }

  async function onLicense(daycareId: string, action: LicenseReviewAction) {
    setBusy(`${daycareId}:${action}`);
    try {
      await withReauth(
        () => reviewLicense({ data: { daycareId, action, note } }),
        reauth.prompt,
      );
      setNote("");
      toast.success(
        action === "matched"
          ? "Saved. This licence is marked registry-matched."
          : action === "mismatch"
            ? "Saved. This licence is marked as a mismatch."
            : action === "expired"
              ? "Saved. This licence is marked expired."
              : action === "suspended"
                ? "Saved. This licence is marked suspended."
                : "Saved. This licence is unverified.",
      );
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save that licence review";
      toast.error(message);
      alert(message);
    } finally {
      setBusy(null);
    }
  }

  // Not found unless profiles.role = admin. Signed-out visitors get the same page.
  if (locallySignedOut) return <AdminSignedOut />;
  if (isPending) {
    if (initialBootstrap) return <AdminQueueBootstrapFallback initial={initialBootstrap} />;
    return (
      <Shell>
        <div className="p-8" data-ke="admin-session-pending">
          <p className="text-sm text-muted">Loading…</p>
          <Link to="/login" search={ADMIN_LOGIN_SEARCH} className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary">
            Sign in
          </Link>
        </div>
      </Shell>
    );
  }
  if (!user) return <AdminSignedOut />;
  if (!ready) {
    if (initialBootstrap) return <AdminQueueBootstrapFallback initial={initialBootstrap} />;
    return (
      <Shell>
        <p className="p-8 text-muted">Loading…</p>
      </Shell>
    );
  }
  if (!admin) return <PageNotFound />;

  return (
    <TwoFactorGate next={adminDeskHref(search)} pending={initialBootstrap ? <AdminQueueBootstrapFallback initial={initialBootstrap} /> : undefined}>
    <LoginFunnelDeskLand desk="admin" />
    <DeskShell desk="admin" active={tab === "payouts" ? "connect" : tab} onSelect={(id) => setTab(id as AdminDeskTab)}>
      {showQueueTools ? (
      <details className="mb-3 rounded-[1.4rem] bg-surface px-4 py-2 ring-1 ring-border">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Saved filters</summary>
      <AdminSavedFilters
        tab={tab}
        stat={stat}
        province={search.prov}
        docs={search.docs === 1}
        onApply={(filter) => {
          if (filter.id === "draft") {
            void navigate({
              to: "/admin",
              search: {
                tab,
                stat: adminStatSearchValue(tab, stat),
                prov: filter.province,
                docs: filter.docs ? 1 : undefined,
              },
              replace: true,
            });
            return;
          }
          const nextTab = isAdminDeskTab(filter.tab) ? filter.tab : tab;
          void navigate({
            to: "/admin",
            search: {
              tab: nextTab,
              stat: filter.stat ? adminStatSearchValue(nextTab, filter.stat) : undefined,
              prov: filter.province,
              docs: filter.docs ? 1 : undefined,
            },
          });
        }}
      />
      </details>
      ) : null}
      {centresError ? (
        <AdminCentresLoadBanner
          message={centresError}
          onRetry={() => void refresh()}
        />
      ) : null}
      {tab === "winnipeg" ? (
        <AdminWinnipegGaps />
      ) : tab === "incomplete" ? (
        <>
          <div role="group" aria-label="Filter this list" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Needs complete" value={queueStat(incompleteQueue.length)} accent={stat === "incomplete"} filterId="incomplete" onSelect={() => onSelectStat("incomplete")} />
            <Stat label="Waiting claims" value={queueStat(waitingOnYou.length)} accent={stat === "waiting"} filterId="waiting" onSelect={() => onSelectStat("waiting")} />
            <Stat label="Licence review" value={queueStat(filtered.filter((c) => needsLicenseReview(c)).length)} accent={stat === "license"} filterId="license" onSelect={() => onSelectStat("license")} />
            <Stat label="Live" value={queueStat(counts.approved)} accent={stat === "live"} filterId="live" onSelect={() => onSelectStat("live")} />
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("adminSearchQueue")} className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note on next decision" className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm ring-1 ring-border">
              <input type="checkbox" checked={showQaFixtures} onChange={(e) => setQaFixtures(e.target.checked)} />
              Show QA fixtures{qaCount ? ` · ${qaCount}` : ""}
            </label>
          </div>
          <p className="mt-3 text-sm text-muted">
            Needs complete counts listings that are missing a photo, fee, hours, ages, licence photo, or screening. It is not the pending-claims count.
          </p>
          {approvalHealth ? (
            <div className="mt-4">
              <ApprovalHealthNotice health={approvalHealth} />
            </div>
          ) : null}
          <div className="mt-8">
            <AdminIncompleteQueue
              rows={incompleteQueue}
              contracts={contracts}
              busy={busy}
              onDecide={onDecide}
              error={queueUnavailable ? centresError : null}
              pending={queuePending}
            />
          </div>
        </>
      ) : tab === "verify" ? (
        <>
          <div role="group" aria-label="Filter this list" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Needs a look" value={queueStat(verifyQueue.length)} accent={stat === "verify"} filterId="verify" onSelect={() => onSelectStat("verify")} />
            <Stat label="Licence review" value={queueStat(filtered.filter((c) => needsLicenseReview(c)).length)} accent={stat === "license"} filterId="license" onSelect={() => onSelectStat("license")} />
            <Stat label="Photo review" value={queueStat(filtered.filter((c) => needsPhotoReview(c)).length)} accent={stat === "photo"} filterId="photo" onSelect={() => onSelectStat("photo")} />
            <Stat label="Waiting claims" value={queueStat(waitingOnYou.length)} accent={stat === "waiting"} filterId="waiting" onSelect={() => onSelectStat("waiting")} />
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("adminSearchQueue")} className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note on next decision" className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm ring-1 ring-border">
              <input type="checkbox" checked={showQaFixtures} onChange={(e) => setQaFixtures(e.target.checked)} />
              Show QA fixtures{qaCount ? ` · ${qaCount}` : ""}
            </label>
          </div>
          {!showQaFixtures && qaCount > 0 ? (
            <p className="mt-3 text-xs text-muted">
              {qaCount} QA / Claim Lab fixture{qaCount === 1 ? "" : "s"} hidden from this production queue. Toggle Show QA fixtures to review the ghost listing separately.
            </p>
          ) : null}
          {approvalHealth ? (
            <div className="mt-4">
              <ApprovalHealthNotice health={approvalHealth} />
            </div>
          ) : null}
          <section className="mt-10" data-ke="admin-stat-list" data-ke-stat-list={stat}>
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="max-w-2xl">
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-subtle">Licence & photos</p>
                <h2 className="mt-2 font-display text-3xl tracking-tight">
                  {stat === "license" ? "Licence review" : stat === "photo" ? "Photo review" : "Licence and photo review"}
                </h2>
                <p className="mt-3 text-sm leading-6 text-muted">
                  Open the uploaded licence and storefront. Mark the registry match. This is not an inspection score.
                </p>
                <AdminLicenceReads />
              </div>
              <p className="text-sm tabular-nums text-muted">
                {queueLoading || queueUnavailable ? "—" : verifyListed.length === 0 ? "Caught up" : `${verifyListed.length} to review`}
              </p>
            </div>
            <div className="mt-6">
              {queueLoading ? (
                <>
                  <p className="sr-only">Loading the admin queue…</p>
                  <AdminReviewLoading />
                </>
              ) : queueUnavailable ? (
                <AdminReviewNotice title="Queue unavailable" body={centresError || "This list could not be loaded."} tone="danger" marker="error" />
              ) : verifyListed.length === 0 ? (
                <AdminReviewNotice title="Caught up" body="No claims or licence photos are waiting." marker="empty" />
              ) : (
                <>
                <ul className="space-y-4">
                  {verifyPage.shown.map((c) => (
                    <li key={c.daycareId}>
                      <AdminReviewCard
                        centre={c}
                        packs={contracts.find((row) => row.daycareId === c.daycareId)?.packs}
                        busy={busy}
                        onDecide={onDecide}
                        onLicense={onLicense}
                        onLicenceUploaded={() => {
                          void refresh();
                        }}
                        onStraighten={onStraighten}
                        onUnmerge={onUnmerge}
                        onRestoreHiddenReview={onRestoreHiddenReview}
                        onMergeHiddenReview={onMergeHiddenReview}
                        mode="verify"
                      />
                    </li>
                  ))}
                </ul>
                {verifyPage.more > 0 ? (
                  <button
                    type="button"
                    onClick={verifyPage.showMore}
                    className="mt-3 inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium ring-1 ring-border hover:ring-fg/40"
                    data-ke="admin-queue-more"
                  >
                    Show {Math.min(ADMIN_QUEUE_PAGE, verifyPage.more)} more ({verifyPage.more} left)
                  </button>
                ) : null}
                </>
              )}
            </div>
          </section>
        </>
      ) : tab === "queue" && !showQueueTools ? (
        <AdminOverview
          loading={queueLoading || queueUnavailable}
          waiting={counts.waiting}
          incomplete={incompleteQueue.length}
          live={counts.approved}
          declined={counts.declined}
          rows={queueRows.slice(0, 14)}
          catalogueCount={catalogHealth && catalogHealth.publicCount > 0 ? catalogHealth.publicCount : null}
          userCount={peopleReady ? people.length : null}
          onOpenQueue={openWaitingQueue}
        />
      ) : tab === "queue" ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("adminSearchQueue")} className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note on next decision" className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm ring-1 ring-border">
              <input type="checkbox" checked={showQaFixtures} onChange={(e) => setQaFixtures(e.target.checked)} />
              Show QA fixtures{qaCount ? ` · ${qaCount}` : ""}
            </label>
          </div>
          <div role="group" aria-label="Filter this list" className="mt-3 flex flex-wrap gap-1 rounded-full bg-surface p-1 ring-1 ring-border" data-ke="admin-queue-filters">
            <Stat compact label={t("adminStatWaiting")} value={queueStat(counts.waiting)} accent={stat === "waiting"} filterId="waiting" onSelect={() => onSelectStat("waiting")} />
            <Stat compact label={t("adminStatIncomplete")} value={queueStat(incompleteQueue.length)} accent={stat === "incomplete"} filterId="incomplete" onSelect={() => onSelectStat("incomplete")} />
            <Stat compact label={t("adminStatLive")} value={queueStat(counts.approved)} accent={stat === "live"} filterId="live" onSelect={() => onSelectStat("live")} />
            <Stat compact label={t("adminStatDeclined")} value={queueStat(counts.declined)} accent={stat === "declined"} filterId="declined" onSelect={() => onSelectStat("declined")} />
          </div>
          <details className="mt-3 rounded-2xl bg-surface px-4 py-3 ring-1 ring-border" data-ke="admin-queue-aside">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm text-muted marker:content-none [&::-webkit-details-marker]:hidden">
              <span>{t("adminOtherCounts")}</span>
              <span className="text-xs text-subtle">Leads and the full list</span>
            </summary>
            <div className="mt-2 flex flex-wrap gap-2 pb-1">
              <Stat compact label="In this list" value={queueStat(counts.all)} accent={stat === "all"} filterId="all" onSelect={() => onSelectStat("all")} />
              <Stat compact label="Open leads" value={leadCounts.open} accent={stat === "leads-open"} filterId="leads-open" onSelect={() => onSelectStat("leads-open")} />
              <Stat compact label="Leads confirmed" value={leadCounts.confirmed} accent={stat === "leads-confirmed"} filterId="leads-confirmed" onSelect={() => onSelectStat("leads-confirmed")} />
              <Stat compact label="Leads answered" value={leadCounts.answered} accent={stat === "leads-answered"} filterId="leads-answered" onSelect={() => onSelectStat("leads-answered")} />
              <Stat compact label="Leads declined" value={leadCounts.declined} accent={stat === "leads-declined"} filterId="leads-declined" onSelect={() => onSelectStat("leads-declined")} />
            </div>
          </details>
          <details className="mt-3 rounded-[1.4rem] bg-surface px-4 py-2 ring-1 ring-border">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Catalogue notes</summary>
            <CatalogueHealthStrip rows={staffCentres} publicCatalogue={catalogHealth?.publicCount} />
          </details>
          {!showQaFixtures && qaCount > 0 ? (
            <p className="mt-3 text-sm text-muted">
              {qaCount} QA fixture{qaCount === 1 ? " stays" : "s stay"} off the waiting count and off the public site. Turn on Show QA fixtures to review them in this list.
            </p>
          ) : showQaFixtures ? (
            <p className="mt-3 text-sm text-muted">QA fixtures are in this list for an admin. They are not published.</p>
          ) : null}
          {approvalHealth ? (
            <div className="mt-4">
              <ApprovalHealthNotice health={approvalHealth} />
            </div>
          ) : null}
          <details id="admin-full-review" className="mt-3 rounded-[1.4rem] bg-surface px-4 py-2 ring-1 ring-border">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Full review</summary>
          <div>
          {isAdminLeadStat(stat) ? (
            <LeadStatPanel stat={stat} count={leadCounts[ADMIN_LEAD_STAT_META[stat].countKey]} />
          ) : (
            <AdminCentreStatList
              stat={isAdminCentreListStat(stat) ? stat : "waiting"}
              rows={queueRows}
              unavailable={queueUnavailable}
              loading={queueLoading}
              error={centresError}
              contracts={contracts}
              busy={busy}
              onDecide={onDecide}
              onLicense={onLicense}
              onLicenceUploaded={() => {
                void refresh();
              }}
              onStraighten={onStraighten}
              onUnmerge={onUnmerge}
              onRestoreHiddenReview={onRestoreHiddenReview}
              onMergeHiddenReview={onMergeHiddenReview}
            />
          )}
          </div>
          </details>
        </>
      ) : tab === "daycares" ? (
        <>
          <div role="group" aria-label="Filter this list" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label={t("adminStatWaiting")} value={queueStat(counts.waiting)} accent={stat === "waiting"} filterId="waiting" onSelect={() => onSelectStat("waiting")} />
            <Stat label={t("adminStatIncomplete")} value={queueStat(incompleteQueue.length)} accent={stat === "incomplete"} filterId="incomplete" onSelect={() => onSelectStat("incomplete")} />
            <Stat label={t("adminStatLive")} value={queueStat(counts.approved)} accent={stat === "live"} filterId="live" onSelect={() => onSelectStat("live")} />
            <Stat label={t("adminStatDeclined")} value={queueStat(counts.declined)} accent={stat === "declined"} filterId="declined" onSelect={() => onSelectStat("declined")} />
            <Stat label="In this list" value={queueStat(counts.all)} accent={stat === "all"} filterId="all" onSelect={() => onSelectStat("all")} />
            <Stat label="Open leads" value={leadCounts.open} accent={stat === "leads-open"} filterId="leads-open" onSelect={() => onSelectStat("leads-open")} />
            <Stat label="Leads confirmed" value={leadCounts.confirmed} accent={stat === "leads-confirmed"} filterId="leads-confirmed" onSelect={() => onSelectStat("leads-confirmed")} />
            <Stat label="Leads answered" value={leadCounts.answered} accent={stat === "leads-answered"} filterId="leads-answered" onSelect={() => onSelectStat("leads-answered")} />
            <Stat label="Leads declined" value={leadCounts.declined} accent={stat === "leads-declined"} filterId="leads-declined" onSelect={() => onSelectStat("leads-declined")} />
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("adminSearchQueue")} className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note on next decision" className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
            <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm ring-1 ring-border">
              <input type="checkbox" checked={showQaFixtures} onChange={(e) => setQaFixtures(e.target.checked)} />
              Show QA fixtures{qaCount ? ` · ${qaCount}` : ""}
            </label>
          </div>
          {!showQaFixtures && qaCount > 0 ? (
            <p className="mt-3 text-xs text-muted">
              {qaCount} QA / Claim Lab fixture{qaCount === 1 ? "" : "s"} hidden from Live and Waiting counts. Toggle to review TEST Ghost Claim Lab separately.
            </p>
          ) : null}
          {isAdminLeadStat(stat) ? (
            <LeadStatPanel stat={stat} count={leadCounts[ADMIN_LEAD_STAT_META[stat].countKey]} />
          ) : (
            <section className="mt-8">
              {canUseOperatorTools(session?.email) ? (
                <h2 className="mb-3 font-display text-xl" id="admin-site-tools" data-ke="admin-site-tools">
                  Site tools
                </h2>
              ) : null}
              {canUseOperatorTools(session?.email) ? <LocationChecker /> : null}
              {catalogHealth && canUseOperatorTools(session?.email) ? (
                <p
                  className="mb-5 rounded-xl bg-surface px-4 py-3 text-sm text-muted ring-1 ring-border"
                  data-ke="site-health"
                  data-catalog-runtime={catalogHealth.runtime}
                >
                  <span className="font-medium text-fg">
                    Catalogue SoT · {catalogHealth.runtime === "neon" ? "Neon" : "JSON fallback"}
                  </span>
                  <span className="mt-1 block">{catalogHealth.reason}</span>
                  <span className="mt-2 block" data-facility-type-taxonomy>
                    Facility types: child care centre (fallback), family child care (`home`), group child care home (`group-home`), nursery school (`nursery`), school-age (`in-school`). Name tokens are an admin gap only: never assigned at random. US-style aliases map and stay off empty filters.
                  </span>
                </p>
              ) : null}
              {approvalHealth ? (
                <div className="mb-5">
                  <ApprovalHealthNotice health={approvalHealth} />
                </div>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-2xl">By province</h2>
                {listCsvOn ? (
                  <Button type="button" data-ke="admin-list-csv" onClick={() => downloadAdminListCsv(listed)}>
                    Download CSV
                  </Button>
                ) : null}
              </div>
              {isAdminCentreListStat(stat) && stat !== "all" ? (
                <p className="mt-2 text-sm text-muted" data-ke="admin-stat-list" data-ke-stat-list={stat}>
                  {ADMIN_CENTRE_STAT_COPY[stat].title}
                  {queueUnavailable ? "" : ` · ${listed.length} centre${listed.length === 1 ? "" : "s"}`}
                </p>
              ) : null}
              <div className="mt-5 space-y-3">
                {queueLoading ? (
                  <AdminReviewLoading />
                ) : queueUnavailable ? (
                  <AdminReviewNotice title="Queue unavailable" body={centresError || "This list could not be loaded."} tone="danger" marker="error" />
                ) : listed.length === 0 ? (
                  <AdminReviewNotice
                    title="No matches"
                    body={isAdminCentreListStat(stat) ? ADMIN_CENTRE_STAT_COPY[stat].empty : "No daycares match that search yet."}
                    marker="empty"
                  />
                ) : (
                  byProvince.filter((group) => stat === "all" || group.rows.length > 0).map((group) => {
                    // Clean look: provinces start folded, so 288 centres read as a short list of places.
                    const open = openProv[group.code] ?? !cleanLook;
                    const queued = group.rows.filter((c) => isQueued(c.claimStatus)).length;
                    return (
                      <div key={group.code} className="overflow-hidden rounded-xl bg-surface ring-1 ring-border">
                        <button type="button" aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-3 px-5 py-3.5 text-start" onClick={() => setOpenProv((s) => ({ ...s, [group.code]: !open }))}>
                          <span className="font-display text-lg">
                            {group.name}
                            <span className="ml-2 text-sm font-sans font-normal text-muted">{group.code}</span>
                          </span>
                          <span className="text-xs text-muted">
                            {queued ? `${queued} waiting · ` : ""}
                            {group.rows.length} centre{group.rows.length === 1 ? "" : "s"}
                          </span>
                        </button>
                        {open ? (
                          <ul className="space-y-3 border-t border-border bg-bg p-3 sm:p-4">
                            {group.rows.length === 0 ? (
                              <li className="px-2 py-2 text-sm text-muted">No claims in this jurisdiction yet. Registry review stays manual.</li>
                            ) : (
                              group.rows.map((c) => (
                                <li key={c.daycareId}>
                                  <AdminReviewCard
                                    centre={c}
                                    packs={contracts.find((row) => row.daycareId === c.daycareId)?.packs}
                                    busy={busy}
                                    onDecide={onDecide}
                                    onLicense={onLicense}
                                    onLicenceUploaded={() => {
                                      void refresh();
                                    }}
                                    onStraighten={onStraighten}
                                    onUnmerge={onUnmerge}
                                    onRestoreHiddenReview={onRestoreHiddenReview}
                                    onMergeHiddenReview={onMergeHiddenReview}
                                  />
                                </li>
                              ))
                            )}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          )}
        </>
      ) : tab === "trust" ? (
        <AdminTrustPanel jurisdictions={jurisdictions} reports={reports} coverage={coverage} />
      ) : tab === "screening" ? (
        <AdminScreeningQueue rows={screeningQueue} onChanged={() => void refresh()} />
      ) : tab === "mail" ? (
        <AdminMailPanel />
      ) : tab === "payouts" ? (
        <AdminPayoutsPanel />
      ) : tab === "contracts" ? (
        <AdminContractsPanel
          rows={contracts}
          mode={contractMode}
          templates={contractTemplates}
          defaultTemplateIds={contractDefaults}
          docusignError={contractError}
          docusignEnvIssues={contractEnvIssues}
          docusignLoadFailed={contractLoadFailed}
          busy={contractBusy}
          setBusy={setContractBusy}
          onRefresh={refresh}
        />
      ) : tab === "money" ? (
        <MoneyPanel ledger={ledger} rows={moneyRows} q={moneyQ} setQ={setMoneyQ} dir={moneyDir} setDir={setMoneyDir} stripeLive={Boolean(session?.stripeLive)} ready={ready} />
      ) : tab === "documents" ? (
        <AdminCentreDocuments />
      ) : tab === "reviews" ? (
        <AdminReviewsPanel />
      ) : tab === "people" ? (
        <PeoplePanel
          rows={peopleRows}
          all={peopleLive}
          qaCount={peopleQaCount}
          showQa={showQaPeople}
          onShowQa={setShowQaPeople}
          q={peopleQ}
          setQ={(v) => {
            setPeopleQ(v);
            void navigate({
              to: "/admin",
              search: {
                tab: "people",
                role: peopleRole === "all" ? undefined : peopleRole,
                q: v.trim() || undefined,
              },
              replace: true,
            });
          }}
          role={peopleRole}
          onRole={(next) => {
            void navigate({
              to: "/admin",
              search: { tab: "people", role: next === "all" ? undefined : next },
              replace: true,
            });
          }}
        />
      ) : (
        <>
        <AdminSentryTest />
        <div className="mb-4">
          <h2 className="font-display text-2xl">Activity</h2>
          <p className="mt-1 text-sm text-muted">
            Platform log only. New parents and daycare providers always show name · email · role. Filter, then open People or the listing.
          </p>
        </div>
        <div className="mb-4 flex flex-col gap-3 sm:flex-row">
          <input
            value={activityQ}
            onChange={(e) => setActivityQ(e.target.value)}
            placeholder="Search activity…"
            className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border"
          />
          <div className="flex flex-wrap gap-2">
            {activityKinds.map((kind) => (
              <button
                key={kind.id}
                type="button"
                onClick={() => {
                  void navigate({
                    to: "/admin",
                    search: { tab: "activity", kind: kind.id === "all" ? undefined : kind.id },
                    replace: true,
                  });
                }}
                className={activityKind === kind.id ? "rounded-full bg-primary px-3 py-2 text-sm text-primary-fg" : "rounded-full bg-surface px-3 py-2 text-sm ring-1 ring-border"}
              >
                {kind.label}
              </button>
            ))}
          </div>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-card ring-1 ring-border">
          {activityRows.length === 0 ? (
            <li className="p-8 text-center">
              {rows.length === 0 ? (
                <>
                  <p className="font-medium">No platform events yet.</p>
                  <p className="mt-2 text-sm text-muted">
                    Claims, approvals, chat, and new accounts appear here. Start on Waiting on you or Licence & photos when a centre submits.
                  </p>
                </>
              ) : (
                <>
                  <p className="font-medium">No activity matches that filter.</p>
                  <p className="mt-2 text-sm text-muted">Clear the search or switch the kind chip to All.</p>
                </>
              )}
            </li>
          ) : (
            activityRows.map((r) => {
              const badge = activityRoleBadge(r.kind, r.detail, r.profile_role);
              const extra = parseAccountEventDetail(r.detail);
              const who = activityWhoLine(r);
              const meta = activitySignupMeta(r);
              const mailFailed = activityEmailFailed(r.email_status);
              const peopleSearch = activityPeopleSearch(r);
              return (
              <li key={r.id} className={mailFailed ? "bg-danger/5 p-4" : "p-4"}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-medium text-subtle">{activityKindChipLabel(r.kind)}</p>
                      {badge ? <RoleBadge label={badge} /> : null}
                      {mailFailed ? (
                        <span className="rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-danger">
                          {activityEmailStatusLabel(r.email_status)}
                        </span>
                      ) : null}
                    </div>
                    <p className="font-medium">{activityAccountHeadline(r)}</p>
                    <p className="text-sm text-muted">
                      {isAccountEventKind(r.kind) || r.kind === "listing"
                        ? [r.city, r.province].filter(Boolean).join(", ") || "—"
                        : [r.address, r.city, r.province].filter(Boolean).join(", ") || "—"}
                    </p>
                    <p className="mt-1 text-sm">{who}</p>
                    {isSignupActivityKind(r.kind) ? (
                      <p className="mt-0.5 text-xs text-subtle">
                        {[meta.who, meta.role, meta.city, meta.time].join(" · ")}
                      </p>
                    ) : null}
                    {isAccountEventKind(r.kind) && (extra.phone || extra.authMethod) ? (
                      <p className="mt-0.5 text-xs text-subtle">
                        {[extra.phone, extra.authMethod].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right text-xs text-muted">
                    <p>{formatStamp(new Date(r.created_at))}</p>
                    {mailFailed ? null : <p className="mt-1">{activityEmailStatusLabel(r.email_status)}</p>}
                    {r.slug ? (
                      <Link to="/daycare/$slug" params={{ slug: r.slug }} className="text-primary underline-offset-4 hover:underline">
                        View listing
                      </Link>
                    ) : null}
                    {isSignupActivityKind(r.kind) || isAccountEventKind(r.kind) ? (
                      <Link
                        to="/admin"
                        search={peopleSearch}
                        className="mt-1 block text-primary underline-offset-4 hover:underline"
                      >
                        Open People
                      </Link>
                    ) : null}
                  </div>
                </div>
              </li>
              );
            })
          )}
        </ul>
        </>
      )}
    </DeskShell>
      {reauth.dialog}
    </TwoFactorGate>
  );
}

function RoleBadge({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted">
      {label}
    </span>
  );
}

function LocationChecker() {
  const [label, setLabel] = useState("Canada");
  useEffect(() => {
    void checkOperatorLocation()
      .then((row) => setLabel(row.label || "Canada"))
      .catch(() => setLabel("Canada"));
  }, []);
  return (
    <p className="mb-5 rounded-xl bg-surface px-4 py-3 text-sm text-muted ring-1 ring-border" data-ke="location-checker">
      Location checker · {label}
    </p>
  );
}

function PeoplePanel({
  rows,
  all,
  qaCount,
  showQa,
  onShowQa,
  q,
  setQ,
  role,
  onRole,
}: {
  rows: AdminPersonRow[];
  all: AdminPersonRow[];
  qaCount: number;
  showQa: boolean;
  onShowQa: (on: boolean) => void;
  q: string;
  setQ: (v: string) => void;
  role: "all" | AccountNotifyRole;
  onRole: (v: "all" | AccountNotifyRole) => void;
}) {
  const [looked, setLooked] = useState<AdminPersonRow[] | null>(null);
  const [looking, setLooking] = useState(false);
  const [viewerZone, setViewerZone] = useState<string | null>(null);
  useEffect(() => {
    setViewerZone(Intl.DateTimeFormat().resolvedOptions().timeZone || null);
  }, []);
  useEffect(() => {
    const needle = q.trim();
    if (needle.length < 2) {
      setLooked(null);
      setLooking(false);
      return;
    }
    let live = true;
    setLooking(true);
    const timer = window.setTimeout(() => {
      void searchAdminUsers({ data: { q: needle } })
        .then((next) => {
          if (live) setLooked(next);
        })
        .catch(() => {
          if (live) setLooked([]);
        })
        .finally(() => {
          if (live) setLooking(false);
        });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [q]);
  const shown = (looked ?? rows).filter((person) => {
    if (!showQa && isQaPersonAccount(person)) return false;
    if (looked && role !== "all" && person.role !== role) return false;
    return true;
  });
  return (
    <>
      <AdminViewAsPicker />
      <ChildHealthLog admin />
      <div className="mb-4">
        <h2 className="font-display text-2xl">Users</h2>
        <p className="mt-1 max-w-prose text-sm leading-6 text-muted">
          Recent parent and daycare accounts from the last {ADMIN_PEOPLE_DAYS} days. Search a name or email to look up any account. Each row shows the role, the date it was created, and a linked daycare when one is saved.
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="In this window" value={all.length} accent />
        <Stat label="Parents" value={all.filter((p) => p.role === "parent").length} />
        <Stat label="Daycare providers" value={all.filter((p) => p.role === "provider").length} />
      </dl>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name or email…"
          data-ke="people-search"
          className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border"
        />
        <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm ring-1 ring-border">
          <input type="checkbox" checked={showQa} onChange={(e) => onShowQa(e.target.checked)} />
          Show QA accounts{qaCount ? ` · ${qaCount}` : ""}
        </label>
        <div className="flex flex-wrap gap-2">
          {([
            ["all", "All"],
            ["parent", "Parents"],
            ["provider", "Daycare providers"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onRole(key)}
              className={role === key ? "rounded-full bg-primary px-3 py-2 text-sm text-primary-fg" : "rounded-full bg-surface px-3 py-2 text-sm ring-1 ring-border"}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul className="mt-6 divide-y divide-border overflow-hidden rounded-[1.5rem] bg-surface pb-16 shadow-card ring-1 ring-border" data-ke="admin-users">
        {looking ? (
          <li className="p-8 text-center text-sm text-muted">Looking up accounts…</li>
        ) : shown.length === 0 ? (
          <li className="p-8 text-center">
            {looked ? (
              <>
                <p className="font-medium">No account matches that search.</p>
                <p className="mt-2 text-sm text-muted">Try another name or email.</p>
              </>
            ) : all.length === 0 ? (
              <>
                <p className="font-medium">No new parents or daycare providers in the last {ADMIN_PEOPLE_DAYS} days.</p>
                <p className="mt-2 text-sm text-muted">Search a name or email to look up an older account.</p>
              </>
            ) : (
              <>
                <p className="font-medium">No people match that filter.</p>
                <p className="mt-2 text-sm text-muted">Clear the search or switch the role chip to All.</p>
              </>
            )}
          </li>
        ) : (
          shown.map((p) => (
            <li key={p.userId} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-medium">{p.name?.trim() || "—"}</p>
                    <RoleBadge label={p.role === "provider" ? "Daycare" : p.role === "parent" ? "Parent" : p.role} />
                  </div>
                  <p className="mt-1 text-sm">{p.email || "no email"}</p>
                  <p className="text-sm text-muted">
                    {[p.city, p.phone].filter(Boolean).join(" · ") || "—"}
                  </p>
                  <p className="text-sm text-muted">Linked daycare: {p.daycareName || "—"}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <p className="text-right text-xs text-muted">
                    {new Date(p.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", ...(viewerZone ? { timeZone: viewerZone } : {}) })}
                  </p>
                  <ViewAsButton userId={p.userId} />
                </div>
              </div>
            </li>
          ))
        )}
      </ul>
    </>
  );
}

function MoneyPanel({
  ledger,
  rows,
  q,
  setQ,
  dir,
  setDir,
  stripeLive,
  ready = true,
}: {
  ledger: AdminMoneyLedger;
  rows: AdminMoneyRow[];
  q: string;
  setQ: (v: string) => void;
  dir: "all" | "in" | "out";
  setDir: (v: "all" | "in" | "out") => void;
  stripeLive: boolean;
  ready?: boolean;
}) {
  const cleanLook = useCleanLook();
  const { t } = useCopy();
  return (
    <>
      <div className="mb-4">
        <h2 className="font-display text-2xl">Money</h2>
        <LedgerHonesty stripeLive={stripeLive} className="mt-1" ready={ready} />
        {ready && !stripeLive ? (
          <p className="mt-2 text-sm text-muted">Pending totals are not settled. There is no payout, refund, or parent Pay CTA while Stripe is off.</p>
        ) : null}
        {ready && stripeLive ? (
          <p className="mt-2 text-sm text-muted">
            {t("connectFeeAdminLive")} {paymentSourceLabel(true)} for paid / refunded / disputed bills.
            The internal row is a projection of signed webhooks: do not mark paid by hand.
          </p>
        ) : null}
        {cleanLook ? (
          // Clean look: plans and prices fold away so the money totals come first.
          <details className="mt-4 rounded-xl ring-1 ring-border" data-ke="admin-stripe-catalog-fold">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">Stripe catalogue: plans and prices</summary>
            <div className="px-2 pb-3">
              <AdminStripeCatalog />
            </div>
          </details>
        ) : (
          <AdminStripeCatalog />
        )}
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <CashStat label="In (paid)" value={ledger.inPaid} />
        <CashStat label="In (pending)" value={ledger.inPending} />
        <CashStat label="Out to daycares" value={ledger.outPaid + ledger.outPending} />
        <CashStat label="Platform fees" value={ledger.fees} />
      </dl>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search parent, centre, reference…" className="h-11 min-h-11 flex-1 rounded-full bg-surface px-4 text-sm ring-1 ring-border" />
        <div className="flex gap-2">
          {([["all", "All"], ["in", "Money in"], ["out", "Money out"]] as const).map(([key, label]) => (
            <button key={key} type="button" onClick={() => setDir(key)} className={dir === key ? "rounded-full bg-primary px-3 py-2 text-sm text-primary-fg" : "rounded-full bg-surface px-3 py-2 text-sm ring-1 ring-border"}>
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-card ring-1 ring-border">
        {rows.length === 0 ? (
          <li className="p-8 text-center text-muted">No payments yet.</li>
        ) : (
          rows.map((r) => (
            <li key={`${r.kind}-${r.id}`} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={r.direction === "in" ? "rounded-full bg-ok/15 px-2 py-0.5 text-[11px] uppercase tracking-wide text-ok" : "rounded-full bg-danger/10 px-2 py-0.5 text-[11px] uppercase tracking-wide text-danger"}>
                      {r.direction === "in" ? "In" : "Out"}
                    </span>
                    <span className="text-xs uppercase tracking-wide text-subtle">{r.kind}</span>
                    <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] uppercase text-muted">{r.status}</span>
                  </div>
                  <p className="mt-1 font-medium">{r.daycareName || "KidEase"}</p>
                  <p className="text-sm text-muted">
                    {r.partyName || r.partyEmail || "—"}
                    {r.city ? ` · ${r.city}` : ""}
                    {r.method ? ` · ${r.method}` : ""}
                  </p>
                  <p className="mt-0.5 text-xs text-subtle">{new Date(r.createdAt).toLocaleString()}</p>
                </div>
                <p className="font-display text-2xl tabular-nums">
                  {r.direction === "out" ? "−" : "+"}
                  {money(r.direction === "out" ? r.net || r.amount : r.amount)}
                </p>
              </div>
            </li>
          ))
        )}
      </ul>
    </>
  );
}

function CashStat({ label, value }: { label: string; value: number }) {
  return <StatTile label={label} value={money(value)} />;
}

function AdminCentresLoadBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const idle = isAdminIdleTimeoutMessage(message);
  return (
    <div
      className="mb-6 rounded-2xl bg-surface px-5 py-4 ring-1 ring-border"
      data-ke="admin-centres-error"
      role="alert"
    >
      <p className="font-display text-lg tracking-tight text-danger">{idle ? ADMIN_IDLE_TIMEOUT_MESSAGE : message}</p>
      <p className="mt-1 text-sm leading-6 text-muted">
        Waiting and Incomplete counts are unavailable until this load succeeds.
      </p>
      <div className="mt-3 flex flex-wrap gap-3 text-sm">
        <button type="button" className="font-medium text-primary underline-offset-4 hover:underline" onClick={onRetry}>
          Try again
        </button>
        {idle ? (
          <Link to="/login" search={ADMIN_LOGIN_SEARCH} className="font-medium underline-offset-4 hover:underline">
            Sign in again
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function waitedLabel(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const hours = Math.floor((Date.now() - ms) / 3_600_000);
  if (hours < 1) return null;
  if (hours < 48) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} days ago`;
}

type QueueKind = "claim" | "support" | "flag" | "data" | "escalation";

function queueKind(note: string): QueueKind {
  const kind = note.split("|")[0];
  if (kind === "support" || kind === "flag" || kind === "data" || kind === "escalation" || kind === "claim") return kind;
  return "claim";
}

const QUEUE_TAG: Record<QueueKind, { label: string; chip: string; icon: string }> = {
  claim: { label: "Claim", chip: "bg-[#EBF0FF] text-[#2B4FD8]", icon: "bg-[#EBF0FF] text-[#2B4FD8]" },
  support: { label: "Support", chip: "bg-[#E1F3FC] text-[#0A6699]", icon: "bg-[#E1F3FC] text-[#0A6699]" },
  flag: { label: "Flag", chip: "bg-[#FFEBE5] text-[#B33A22]", icon: "bg-[#FFEBE5] text-[#B33A22]" },
  data: { label: "Data request", chip: "bg-[#EFEAFF] text-[#5A3BD6]", icon: "bg-[#EFEAFF] text-[#5A3BD6]" },
  escalation: { label: "Escalation", chip: "bg-[#FFF3D6] text-[#8A5A00]", icon: "bg-[#FFF3D6] text-[#8A5A00]" },
};

function QueueGlyph({ kind }: { kind: QueueKind }) {
  const className = "size-[18px]";
  if (kind === "support") return <LifeBuoy className={className} aria-hidden="true" />;
  if (kind === "flag") return <Flag className={className} aria-hidden="true" />;
  if (kind === "data") return <FileOutput className={className} aria-hidden="true" />;
  if (kind === "escalation") return <TriangleAlert className={className} aria-hidden="true" />;
  return <BadgeCheck className={className} aria-hidden="true" />;
}

type HealthRead = { checks?: { app?: string; database?: string }; revision?: string; catalogCount?: number };

/** Real signals from /api/health: app, database, revision, catalogue size. Missing values are left out. */
function AdminHealthRows({ catalogueCount }: { catalogueCount: number | null }) {
  const [health, setHealth] = useState<HealthRead | null>(null);
  useEffect(() => {
    let live = true;
    void fetch("/api/health", { headers: { accept: "application/json" } })
      .then((res) => res.json() as Promise<HealthRead>)
      .then((body) => {
        if (live) setHealth(body);
      })
      .catch(() => {
        if (live) setHealth({});
      });
    return () => {
      live = false;
    };
  }, []);
  const rows: Array<{ label: string; value: string; good: boolean }> = [];
  const state = (value: string | undefined) => (value === "ok" ? "OK" : value === "error" ? "Error" : "");
  if (state(health?.checks?.app)) rows.push({ label: "App", value: state(health?.checks?.app), good: health?.checks?.app === "ok" });
  if (state(health?.checks?.database)) rows.push({ label: "Database", value: state(health?.checks?.database), good: health?.checks?.database === "ok" });
  if (health?.revision) rows.push({ label: "Revision", value: health.revision, good: true });
  const count = health?.catalogCount ?? catalogueCount;
  if (count != null && count > 0) rows.push({ label: "Catalogue listings", value: count.toLocaleString("en-CA"), good: true });
  if (!health) return <p className="mt-2 text-sm text-muted" role="status">Checking…</p>;
  if (!rows.length) return <p className="mt-2 text-sm text-muted">Not reported right now.</p>;
  return (
    <ul data-ke="admin-health-rows">
      {rows.map((row) => (
        <li key={row.label} className="flex items-center gap-2.5 border-t border-[#E7EBF4] py-2.5 first:border-t-0">
          <span className="min-w-0 flex-1 text-sm font-bold">{row.label}</span>
          <StatusChip tone={row.good ? "good" : "act"}>{row.value}</StatusChip>
        </li>
      ))}
    </ul>
  );
}

function queueAgeDays(submittedAt: string | null | undefined, now = Date.now()): number | null {
  const at = submittedAt ? Date.parse(submittedAt) : Number.NaN;
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((now - at) / 86_400_000));
}

function AdminOverview({
  loading,
  waiting,
  incomplete,
  live,
  declined,
  rows,
  catalogueCount,
  userCount,
  onOpenQueue,
}: {
  loading: boolean;
  waiting: number;
  incomplete: number;
  live: number;
  declined: number;
  rows: AdminCentreRow[];
  catalogueCount: number | null;
  userCount: number | null;
  onOpenQueue: () => void;
}) {
  void incomplete;
  void declined;
  const [filter, setFilter] = useState<"all" | "claim" | "support" | "flag">("all");
  const rank = ["Little Maple", "reset password", "photo reported", "Prairie Sun", "Export my data", "Fee dispute"];
  const tagged = rows.map((row) => {
    const note = row.reviewNote?.trim() || "";
    const kind = queueKind(note);
    const detail = note.includes("|") ? note.slice(note.indexOf("|") + 1) : note;
    return { row, kind, detail };
  }).sort((a, b) => {
    const ai = rank.findIndex((name) => a.row.name.includes(name));
    const bi = rank.findIndex((name) => b.row.name.includes(name));
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  const claims = tagged.filter((item) => item.kind === "claim").length;
  const support = tagged.filter((item) => item.kind === "support" || item.kind === "data").length;
  const flags = tagged.filter((item) => item.kind === "flag" || item.kind === "escalation").length;
  const escalations = tagged.filter((item) => item.kind === "escalation").length;
  const dataDue = tagged.filter((item) => item.kind === "data").length;
  const fixture = tagged.some((item) => (item.row.reviewNote || "").includes("|"));
  const oldest = rows.reduce<number | null>((best, row) => {
    const ms = Date.parse(row.submittedAt || "");
    if (!Number.isFinite(ms)) return best;
    return best == null || ms < best ? ms : best;
  }, null);
  const oldestText = oldest == null ? null : waitedLabel(new Date(oldest).toISOString());
  const shown = tagged.filter((item) => {
    if (filter === "all") return true;
    if (filter === "support") return item.kind === "support" || item.kind === "data";
    if (filter === "flag") return item.kind === "flag" || item.kind === "escalation";
    return item.kind === "claim";
  }).slice(0, 6);
  const inQueue = fixture ? tagged.length : waiting;
  const tiles = [
    // One vocabulary (see PR): "Catalogue listings" is the public catalogue, never "live".
    { label: "Catalogue listings", value: catalogueCount, tone: "#E2F7EE", ink: "#0E9F6E" },
    { label: "Users", value: userCount, tone: "#E1F3FC", ink: "#0F86C9" },
    { label: "Escalations", value: escalations, tone: "#FFF3D6", ink: "#D98A00" },
    { label: "Data request due", value: dataDue, tone: "#EFEAFF", ink: "#6E4FF0" },
  ];
  return (
    <div data-ke="admin-overview" className="grid w-full min-w-0 items-start gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-3" data-ke="admin-overview-head">
        <div>
          <p className="text-[13px] font-semibold text-[#4B5675]">{new Date().toLocaleDateString("en-CA", { weekday: "long", month: "short", day: "numeric" })}</p>
          <h2 className="ke-desk-title">Overview</h2>
        </div>
        {fixture ? <span className="inline-flex h-6 items-center rounded-full bg-[#FFF3D6] px-2 text-[11.5px] font-semibold text-[#8A5A00]">Sample data · not real figures</span> : null}
      </div>
      <div data-ke="admin-overview-grid">
        <article className="ke-lock-hero" data-ke="admin-hero">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold text-white/80">Needs a person</p>
              <p className="text-[34px] font-extrabold leading-[1.1] tracking-[-0.8px]">
                {loading ? "—" : fixture ? `${inQueue} in queue` : `${waiting} claims waiting`}
              </p>
            </div>
            {oldestText ? (
              <p className="text-right text-[13px] font-semibold text-white/85">
                Oldest<br /><b className="text-base">{oldestText.replace(" ago", "")}</b>
              </p>
            ) : null}
          </div>
          {!loading ? (
            <div className="mt-3.5 flex gap-2" data-ke="admin-queue-composition">
              {[
                { n: fixture ? claims : waiting, color: "#7CF0C4", label: fixture ? "Claims" : "Claims waiting" },
                { n: fixture ? support : incomplete, color: "#9DB4FF", label: fixture ? "Support" : "Needs info" },
                { n: fixture ? flags : live, color: "#FFB4A3", label: fixture ? "Flags" : "Claimed & live" },
              ].filter((part) => part.n > 0).map((part) => (
                <div key={part.label} style={{ flex: part.n }}>
                  <div className="h-2 rounded" style={{ background: part.color }} />
                  <p className="mt-1.5 whitespace-nowrap text-[11.5px] font-bold text-white/90">{part.label} {part.n}</p>
                </div>
              ))}
            </div>
          ) : null}
          <button type="button" className="mt-4 inline-flex h-[50px] min-h-11 w-full items-center justify-center gap-2 rounded-full bg-white px-4 text-[15px] font-bold text-[#1A3790] touch-manipulation" onClick={onOpenQueue}>
            {fixture ? (claims > 0 ? `Review ${claims} claims` : "Open the queue") : waiting > 0 ? `Review ${waiting} claims waiting` : "Open the queue"}
          </button>
        </article>
        <div className="grid grid-cols-2 gap-2.5" data-ke="admin-overview-stats">
          {tiles.map((tile) => (
            <article key={tile.label} className="rounded-[20px] px-3.5 py-[13px]" style={{ background: tile.tone }} data-ke="admin-overview-tile">
              <p className="text-[23px] font-extrabold leading-none tracking-[-0.4px]" style={{ color: tile.ink }}>{loading || tile.value == null ? "—" : tile.value.toLocaleString("en-CA")}</p>
              <p className="mt-0.5 whitespace-nowrap text-[11.5px] font-bold text-[#4B5675]">{tile.label}</p>
            </article>
          ))}
        </div>
        <section className="rounded-[22px] bg-white px-[18px] py-3 shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)]" data-ke="admin-system-health">
          <h3 className="font-display text-base font-extrabold">System health</h3>
          {fixture ? (
            <ul>
              {[
                ["Email delivery", "Healthy", "text-[#0B6E4D]"],
                ["Payments and payouts", "Healthy", "text-[#0B6E4D]"],
                ["Inspection sync", "1 centre failed", "text-[#8A5A00]"],
              ].map(([label, status, tone]) => (
                <li key={label} className="flex items-center gap-2.5 border-t border-[#E7EBF4] py-2.5 first:border-t-0">
                  <span className="min-w-0 flex-1 text-sm font-bold">{label}</span>
                  <span className={`inline-flex h-6 items-center rounded-full bg-[#E2F7EE] px-2 text-[11.5px] font-semibold ${tone === "text-[#8A5A00]" ? "bg-[#FFF3D6] text-[#8A5A00]" : "text-[#0B6E4D]"}`}>{status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <AdminHealthRows catalogueCount={catalogueCount} />
          )}
        </section>
        <section className="rounded-[22px] bg-white px-[18px] pb-1 pt-4 shadow-[0_1px_2px_rgba(13,20,51,.05),0_4px_14px_rgba(13,20,51,.06)]" data-ke="admin-overview-queue-card">
          <div className="flex items-center justify-between gap-3">
            <h3 className="font-display text-base font-extrabold">Queue</h3>
            <button type="button" className="inline-flex min-h-11 items-center text-sm font-bold text-[#2B4FD8]" onClick={onOpenQueue}>Open queue</button>
          </div>
          <div className="my-3 flex flex-wrap gap-2" data-ke="admin-overview-chips">
            {[
              { id: "all" as const, label: `All ${inQueue}` },
              { id: "claim" as const, label: `Claims ${claims}` },
              { id: "support" as const, label: `Support ${support}` },
              { id: "flag" as const, label: `Flags ${flags}` },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`inline-flex h-[30px] min-h-11 items-center rounded-full px-3 text-[13px] font-semibold touch-manipulation ${filter === chip.id ? "bg-[#0D1433] text-white" : "bg-[#EEF1F7] text-[#4B5675]"}`}
                aria-pressed={filter === chip.id}
                onClick={() => setFilter(chip.id)}
              >
                {chip.label}
              </button>
            ))}
          </div>
          <ul data-ke="admin-overview-queue">
            {shown.length === 0 ? (
              <li className="py-3 text-sm text-muted">{loading ? "—" : "Nothing is waiting."}</li>
            ) : shown.map((item, index) => {
              const tag = QUEUE_TAG[item.kind];
              const waited = waitedLabel(item.row.submittedAt);
              // Every row opens the review. Approve only lives inside the review screen.
              const action = item.kind === "support" ? "Reply" : item.kind === "data" || item.kind === "escalation" ? "Open" : "Review";
              const primary = false;
              void index;
              // Age colour: grey under 3 days, amber 3 to 7, orange after a week.
              const days = queueAgeDays(item.row.submittedAt);
              const ageStatus = days == null ? null : days > 7 ? "act" : days >= 3 ? "wait" : "closed";
              const ageClass = ageStatus === "act" ? "text-[#B33A22]" : ageStatus === "wait" ? "text-[#B26F00]" : "text-[#636C86]";
              return (
                <li key={item.row.daycareId} className="flex items-center gap-3 border-t border-[#E7EBF4] py-[11px]">
                  <span className={`grid size-[38px] shrink-0 place-items-center rounded-xl ${tag.icon}`} aria-hidden="true">
                    <QueueGlyph kind={item.kind} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-bold">{item.row.name}</p>
                    <p className="mt-1 flex items-center gap-1.5">
                      <span className={`inline-flex h-6 items-center rounded-full px-2 text-[11.5px] font-semibold ${tag.chip}`}>{tag.label}</span>
                      <span className={`truncate text-[11.5px] font-semibold ${item.detail ? "text-[#636C86]" : ageClass}`} data-ke="admin-queue-age" data-status={item.detail ? undefined : ageStatus ?? undefined}>{item.detail || waited}</span>
                    </p>
                  </div>
                  <button type="button" className={`inline-flex h-9 min-h-11 shrink-0 items-center rounded-full px-3.5 text-[13.5px] font-bold touch-manipulation ${primary ? "bg-[#1A3790] text-white" : "bg-[#EBF0FF] text-[#2B4FD8]"}`} onClick={onOpenQueue}>
                    {action}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
  onSelect,
  filterId,
  compact,
}: {
  label: string;
  value: number | string;
  accent?: boolean;
  onSelect?: () => void;
  filterId?: string;
  compact?: boolean;
}) {
  if (compact) {
    const boxClass = accent
      ? "inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-3.5 text-sm text-primary-fg"
      : "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-3.5 text-sm text-muted hover:text-fg";
    return (
      <button
        type="button"
        className={`${boxClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40`}
        aria-pressed={Boolean(accent)}
        data-ke="admin-stat"
        data-ke-stat={filterId}
        onClick={onSelect}
      >
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </button>
    );
  }
  const labelClass = `block text-[11px] uppercase tracking-[0.14em] ${accent ? "text-primary-fg/70" : "text-subtle"}`;
  const valueClass = "mt-1 block font-display text-2xl tabular-nums";
  const boxClass = accent
    ? "rounded-xl bg-primary px-4 py-3 text-start text-primary-fg"
    : "rounded-xl bg-surface px-4 py-3 text-start ring-1 ring-border";
  if (!onSelect) {
    return (
      <div className={boxClass}>
        <dt className={labelClass}>{label}</dt>
        <dd className={valueClass}>{value}</dd>
      </div>
    );
  }
  return (
    <button
      type="button"
      className={`${boxClass} w-full transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40`}
      aria-pressed={Boolean(accent)}
      data-ke="admin-stat"
      data-ke-stat={filterId}
      onClick={onSelect}
    >
      <span className={labelClass}>{label}</span>
      <span className={valueClass}>{value}</span>
    </button>
  );
}

function LeadStatPanel({ stat, count }: { stat: Parameters<typeof adminLeadStatHonesty>[0]; count: number }) {
  const copy = adminLeadStatHonesty(stat, count);
  return (
    <section className="mt-8 overflow-hidden rounded-2xl bg-surface shadow-card ring-1 ring-border" data-ke="admin-lead-stat" data-ke-stat-list={stat}>
      <div className="px-5 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-subtle">Lead requests</p>
        <h2 className="mt-1 font-display text-2xl">{copy.title}</h2>
      </div>
      <div className="border-t border-border px-5 py-8 text-sm text-muted">
        <p>{copy.body}</p>
        <p className="mt-3">
          <a href={DAYCARE_INBOX_HREF} className="font-medium text-primary underline-offset-4 hover:underline">
            Open centre lead inbox
          </a>
        </p>
      </div>
    </section>
  );
}

