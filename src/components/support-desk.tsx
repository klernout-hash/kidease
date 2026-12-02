import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { confirmSuccess } from "@/lib/success-confirm";
import { DeskShell } from "@/components/desk-shell";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { useSessionDesks } from "@/components/desk-switcher";
import { canUseOperatorTools } from "@/lib/operator-tools";
import {
  createSupportCase,
  listSupportCases,
  searchSupportCentres,
  searchSupportPeople,
} from "@/lib/server/support";
import { lookupThreadReference } from "@/lib/server/thread-reference";
import { useCopy } from "@/lib/use-copy";
import {
  SUPPORT_CASE_STATUSES,
  SUPPORT_CASE_TYPES,
  SUPPORT_INBOX_EMAIL,
  SUPPORT_PRIORITIES,
  supportStatusLabel,
  supportTypeLabel,
  type SupportCase,
  type SupportCaseStatus,
  type SupportCaseType,
  type SupportPriority,
} from "@/lib/support";

type Tab = "inbox" | "new";
type Scope = "all" | "mine" | "unassigned";

export function SupportDesk({ initialTab = "inbox" }: { initialTab?: Tab }) {
  const { t } = useCopy();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [status, setStatus] = useState<SupportCaseStatus | "all">("all");
  const [type, setType] = useState<SupportCaseType | "all">("all");
  const [scope, setScope] = useState<Scope>("all");
  const [cases, setCases] = useState<SupportCase[]>([]);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setBusy(true);
    try {
      const data = await listSupportCases({ data: { status, type, scope } });
      setCases(data.cases);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load cases");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (tab !== "inbox") return;
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filter-driven
  }, [tab, status, type, scope]);

  return (
    <DeskShell desk="support" active={tab} onSelect={(id) => setTab(id === "new" ? "new" : "inbox")}>
      <div data-ke="support-inbox">
      <p className="text-sm text-muted">{t("supportDeskLead").replace("{email}", SUPPORT_INBOX_EMAIL)}</p>
      <ThreadReferenceLookup />
      {tab === "new" ? (
        <NewCaseForm
          onCreated={() => {
            setTab("inbox");
            void refresh();
          }}
        />
      ) : (
        <Inbox
          cases={cases}
          busy={busy}
          status={status}
          type={type}
          scope={scope}
          onStatus={setStatus}
          onType={setType}
          onScope={setScope}
          onNew={() => setTab("new")}
        />
      )}
      </div>
    </DeskShell>
  );
}

function Inbox({
  cases,
  busy,
  status,
  type,
  scope,
  onStatus,
  onType,
  onScope,
  onNew,
}: {
  cases: SupportCase[];
  busy: boolean;
  status: SupportCaseStatus | "all";
  type: SupportCaseType | "all";
  scope: Scope;
  onStatus: (v: SupportCaseStatus | "all") => void;
  onType: (v: SupportCaseType | "all") => void;
  onScope: (v: Scope) => void;
  onNew: () => void;
}) {
  const { locale, t } = useCopy();
  const lang = locale === "fr" ? "fr" : "en";
  const openish = useMemo(
    () => cases.filter((c) => c.status !== "resolved" && c.status !== "closed").length,
    [cases],
  );

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-wrap gap-2">
        <select
          className="h-10 rounded-full bg-surface px-3 text-sm ring-1 ring-border"
          value={status}
          onChange={(e) => onStatus(e.target.value as SupportCaseStatus | "all")}
        >
          <option value="all">{lang === "fr" ? "Tous les statuts" : "All statuses"}</option>
          {SUPPORT_CASE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {supportStatusLabel(s, lang)}
            </option>
          ))}
        </select>
        <select
          className="h-10 rounded-full bg-surface px-3 text-sm ring-1 ring-border"
          value={type}
          onChange={(e) => onType(e.target.value as SupportCaseType | "all")}
        >
          <option value="all">{lang === "fr" ? "Tous les types" : "All types"}</option>
          {SUPPORT_CASE_TYPES.map((s) => (
            <option key={s} value={s}>
              {supportTypeLabel(s, lang)}
            </option>
          ))}
        </select>
        {(
          [
            ["all", "All"],
            ["mine", "Mine"],
            ["unassigned", "Unassigned"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => onScope(id)}
            className={`h-10 rounded-full px-3 text-sm ${
              scope === id ? "bg-primary text-primary-fg" : "bg-surface ring-1 ring-border"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs text-subtle">
        {busy
          ? t("loading")
          : lang === "fr"
            ? `${cases.length} dans ce filtre · ${openish} encore ouverts`
            : `${cases.length} in this filter · ${openish} still open`}
      </p>
      {cases.length === 0 && !busy ? (
        <div className="overflow-hidden rounded-2xl bg-surface ring-1 ring-border">
          <EmptyState
            title={lang === "fr" ? "Aucun dossier" : "No cases"}
            body={
              lang === "fr"
                ? "Ouvrez un dossier quand un parent ou une garderie a besoin d'aide."
                : "Open a case when a parent or centre needs help."
            }
            action={lang === "fr" ? "Nouveau dossier" : "New case"}
            onAction={onNew}
          />
        </div>
      ) : (
        <ul className="overflow-hidden rounded-2xl bg-surface ring-1 ring-border">
          {cases.map((c) => (
            <li key={c.id} className="border-b border-border last:border-0">
              <Link
                to={locale === "fr" ? "/fr/support/$caseId" : "/support/$caseId"}
                params={{ caseId: c.id }}
                className="block min-h-11 px-4 py-3 hover:bg-surface-2"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-medium">{c.subject}</p>
                  <p className="text-xs text-subtle">{supportStatusLabel(c.status, lang)}</p>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {supportTypeLabel(c.type, lang)}
                  {c.parentName || c.parentEmail ? ` · ${c.parentName || c.parentEmail}` : ""}
                  {c.centreName ? ` · ${c.centreName}` : ""}
                  {c.assigneeName ? ` · ${c.assigneeName}` : " · Unassigned"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function NewCaseForm({ onCreated }: { onCreated: () => void }) {
  const { locale } = useCopy();
  const lang = locale === "fr" ? "fr" : "en";
  const [subject, setSubject] = useState("");
  const [type, setType] = useState<SupportCaseType>("other");
  const [priority, setPriority] = useState<SupportPriority>("normal");
  const [parentQ, setParentQ] = useState("");
  const [parentId, setParentId] = useState("");
  const [centreQ, setCentreQ] = useState("");
  const [centreId, setCentreId] = useState("");
  const { session } = useSessionDesks();
  const operator = canUseOperatorTools(session?.email);
  const [people, setPeople] = useState<Array<{ userId: string; name: string | null; email: string | null }>>([]);
  const [centres, setCentres] = useState<Array<{ id: string; name: string; city: string | null }>>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!operator || parentQ.trim().length < 2) {
      setPeople([]);
      return;
    }
    const t = window.setTimeout(() => {
      void searchSupportPeople({ data: parentQ }).then(setPeople).catch(() => setPeople([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [operator, parentQ]);

  useEffect(() => {
    if (centreQ.trim().length < 2) {
      setCentres([]);
      return;
    }
    const t = window.setTimeout(() => {
      void searchSupportCentres({ data: centreQ }).then(setCentres).catch(() => setCentres([]));
    }, 250);
    return () => window.clearTimeout(t);
  }, [centreQ]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const created = await createSupportCase({
        data: {
          subject,
          type,
          priority,
          parentUserId: parentId || null,
          centreId: centreId || null,
        },
      });
      confirmSuccess({ variant: "modal", title: "Case opened", body: "The case is open on this desk." });
      onCreated();
      window.location.assign(`/support/${created.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open case");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="mt-6 max-w-xl space-y-3" onSubmit={onSubmit}>
      <label className="block text-sm font-medium">
        Subject
        <input
          required
          minLength={3}
          className="ke-input mt-1"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Type
          <select
            className="ke-input mt-1"
            value={type}
            onChange={(e) => setType(e.target.value as SupportCaseType)}
          >
            {SUPPORT_CASE_TYPES.map((s) => (
              <option key={s} value={s}>
                {supportTypeLabel(s, lang)}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Priority
          <select
            className="ke-input mt-1"
            value={priority}
            onChange={(e) => setPriority(e.target.value as SupportPriority)}
          >
            {SUPPORT_PRIORITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      {operator ? (
      <label className="block text-sm font-medium" data-ke="people-search">
        Parent (optional)
        <input
          className="ke-input mt-1"
          placeholder="Search name or email"
          value={parentQ}
          onChange={(e) => {
            setParentQ(e.target.value);
            setParentId("");
          }}
        />
      </label>
      ) : null}
      {people.length ? (
        <ul className="rounded-md ring-1 ring-border">
          {people.map((p) => (
            <li key={p.userId}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start text-sm hover:bg-surface-2"
                onClick={() => {
                  setParentId(p.userId);
                  setParentQ(p.email || p.name || p.userId);
                  setPeople([]);
                }}
              >
                {p.name || "Unnamed"} · {p.email || p.userId}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="block text-sm font-medium">
        Centre (optional)
        <input
          className="ke-input mt-1"
          placeholder="Search centre name or city"
          value={centreQ}
          onChange={(e) => {
            setCentreQ(e.target.value);
            setCentreId("");
          }}
        />
      </label>
      {centres.length ? (
        <ul className="rounded-md ring-1 ring-border">
          {centres.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-start text-sm hover:bg-surface-2"
                onClick={() => {
                  setCentreId(c.id);
                  setCentreQ(c.city ? `${c.name} · ${c.city}` : c.name);
                  setCentres([]);
                }}
              >
                {c.name}
                {c.city ? ` · ${c.city}` : ""}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Button type="submit" disabled={busy}>
        Open case
      </Button>
    </form>
  );
}

function ThreadReferenceLookup() {
  const { t } = useCopy();
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [card, setCard] = useState<Awaited<ReturnType<typeof lookupThreadReference>> | null>(null);

  return (
    <form
      className="mt-4 max-w-lg rounded-2xl bg-surface p-4 shadow-card ring-1 ring-border"
      data-ke="support-reference-lookup"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setNote("");
        setCard(null);
        void lookupThreadReference({ data: { reference: number } })
          .then((result) => {
            setCard(result);
            if (!result.found) setNote(result.retry ? t("supportReferenceRetry") : t("supportReferenceNone"));
          })
          .catch(() => setNote(t("supportReferenceNone")))
          .finally(() => setBusy(false));
      }}
    >
      <h2 className="text-base font-semibold">{t("supportReferenceTitle")}</h2>
      <label className="mt-3 block text-sm font-medium">
        {t("inboxReference")}
        <input
          value={number}
          onChange={(event) => setNumber(event.target.value)}
          placeholder={t("supportReferencePh")}
          autoComplete="off"
          className="mt-1 h-11 w-full rounded-xl border border-border bg-bg px-3 font-mono text-base"
        />
      </label>
      <Button type="submit" className="mt-3" disabled={busy || number.trim().length < 8}>
        {t("supportReferenceFind")}
      </Button>
      {note ? <p className="mt-3 text-sm text-muted" role="status">{note}</p> : null}
      {card && card.found ? (
        <div className="mt-4 rounded-2xl bg-bg p-4 shadow-card ring-1 ring-border" data-ke="support-reference-card">
          <p className="font-mono text-lg tracking-wide">{card.card.reference}</p>
          <p className="mt-1 text-sm text-muted">{t(card.card.relationship)}</p>
          <p className="mt-3 font-semibold">{card.card.parentName || t("inboxRoleParent")}</p>
          <p className="text-sm text-muted">{t("inboxRoleParent")}</p>
          <p className="mt-3 font-semibold">{card.card.daycareName}</p>
          <p className="text-sm text-muted">
            {[card.card.ownerName, card.card.city].filter(Boolean).join(" · ")}
          </p>
          {card.card.when ? <p className="mt-2 text-sm">{card.card.when}</p> : null}
        </div>
      ) : null}
    </form>
  );
}
