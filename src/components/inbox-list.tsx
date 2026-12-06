import { useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { dedupedQuery, retryReadOnce } from "@/lib/fn-query";
import { useRoleChrome } from "@/components/role-chrome";
import { Shell } from "@/components/shell";
import { DeskShell } from "@/components/desk-shell";
import { EmptyState } from "@/components/empty-state";
import { FirstRunExample } from "@/components/first-run";
import { DeskSkeleton } from "@/components/page-skeleton";
import { InboxMessageRow } from "@/components/inbox-row";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { PipelineBadge } from "@/components/pipeline-badge";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { useSessionDesks } from "@/components/session-desks";
import { parentDeskPath, parentNavSearch, providerNavSearch } from "@/lib/desk-nav";
import { resolveInboxView, type InboxView } from "@/lib/inbox-view";
import { searchInboxList } from "@/lib/server/engagement";
import { listInbox } from "@/lib/server/inbox";
import { filterInboxList, MESSAGE_FILTERS, messageFilterCopyKey, parseMessageFilter, type MessageFilter } from "@/lib/inbox-thread-ui";
import { SupportDeskBar, SupportDeskChat } from "@/components/support-desk-panel";
import { useCopy } from "@/lib/use-copy";
import type { CentreInboxThread } from "@/lib/inbox-stages";
import { cn } from "@/lib/utils";
import { cachedRead } from "@/lib/offline-client";
import { OfflineCopyNote } from "@/components/offline-banner";

/** The early read is reused if it lands before the session does. Try again is always fresh. */
const INBOX_EARLY_SHARE_MS = 5_000;

export function InboxList({ bare = false }: { bare?: boolean }) {
  const { user, isPending } = useCurrentUserState();
  const { t } = useCopy();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const search = useSearch({ strict: false }) as { view?: unknown };
  const { sticky } = useSessionDesks();
  const view: InboxView = resolveInboxView({ search: search.view, sticky });
  const [items, setItems] = useState<CentreInboxThread[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [filter, setFilter] = useState<MessageFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [bodyMatchIds, setBodyMatchIds] = useState<string[]>([]);
  const [supportOpen, setSupportOpen] = useState(false);
  // FEATURE_OFFLINE_QUEUE: when offline, the last saved list and its time.
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const chrome = useRoleChrome();
  // Dec 5 E2E (parent Messages > 4 s): the list waited for the browser's session
  // check before it asked for threads. A parent's role comes with the server page,
  // so ask at once; the read below joins this request when the session arrives.
  const readInbox = (forView: InboxView, fresh = false) =>
    dedupedQuery(`inbox-list:${forView}`, INBOX_EARLY_SHARE_MS, () => retryReadOnce(() => listInbox({ data: { view: forView } })), { fresh });
  const earlyInbox = chrome.role === "parent" && view === "family" && !user?.id;
  useEffect(() => {
    if (earlyInbox) void readInbox("family").catch(() => undefined);
  }, [earlyInbox]);

  useEffect(() => {
    if (!user?.id) return;
    let live = true;
    setItems(null);
    setLoadFailed(false);
    void cachedRead(`inbox-${view}`, user.id, () => readInbox(view, reload > 0))
      .then(({ data: rows, savedAt: copyAt }) => {
        if (!live) return;
        setSavedAt(copyAt);
        setItems(rows as CentreInboxThread[]);
      })
      .catch(() => { if (live) setLoadFailed(true); });
    return () => { live = false; };
  }, [user?.id, view, reload]);

  const visible = useMemo(
    () => (items ? filterInboxList(items, { filter, query, bodyMatchIds: new Set(bodyMatchIds) }) : []),
    [items, filter, query, bodyMatchIds],
  );

  useEffect(() => {
    const needle = query.trim();
    if (!user?.id || needle.length < 2) {
      setBodyMatchIds([]);
      return;
    }
    let live = true;
    const timer = window.setTimeout(() => {
      void searchInboxList({ data: { query: needle } })
        .then((res) => {
          if (live) setBodyMatchIds(res.ok ? res.ids : []);
        })
        .catch(() => {
          if (live) setBodyMatchIds([]);
        });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [query, user?.id]);

  if (isPending) {
    if (bare) return <DeskSkeleton />;
    return (
      <Shell>
        <DeskSkeleton />
      </Shell>
    );
  }
  if (!user) return <RedirectToSignIn />;

  const list = (
    <div data-tour="desk-messages">
      <div className="ke-inbox-list-heading">
        <h2 data-tour="inbox-heading">{t("messages")}</h2>
        <button type="button" className="ke-inbox-search-button" aria-label={t("inboxSearchThreads")}
          aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); if (searchOpen) setQuery(""); }}>
          <Search className="size-5" aria-hidden />
        </button>
      </div>
      {searchOpen ? (
        <label className="mx-3 mb-2 block">
          <span className="sr-only">{t("inboxSearchThreads")}</span>
          <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
            placeholder={view === "centre" ? t("inboxSearchPh") : t("inboxSearchThreads")}
            data-tour="inbox-search" className="min-h-11 w-full rounded-full border border-border bg-surface px-3 text-base" />
        </label>
      ) : null}
      <p className="sr-only">{t(view === "centre" ? "inboxCentreTitle" : "inboxHasThreads")}</p>
      <OfflineCopyNote savedAt={savedAt} />
      <div className="flex flex-nowrap gap-1.5 overflow-x-auto px-1 py-1" data-ke="inbox-stage-filters" role="group" aria-label={t("messages")}>
        {MESSAGE_FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={!supportOpen && filter === id}
            onClick={() => {
              setSupportOpen(false);
              setFilter(parseMessageFilter(id));
            }}
            className={cn(
              "min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
              !supportOpen && filter === id ? "bg-fg text-bg" : "bg-surface text-fg ring-1 ring-border",
            )}
          >
            {t(messageFilterCopyKey(id, view === "centre" ? "centre" : "family"))}
          </button>
        ))}
        <SupportDeskBar open={supportOpen} onOpen={setSupportOpen} supportChipOnly />
      </div>
      {supportOpen ? <div className="mt-3"><SupportDeskChat /></div> : (
      <>
      <PullToRefresh
        onRefresh={() =>
          listInbox({ data: { view } })
            .then((rows) => setItems(rows as CentreInboxThread[]))
            .catch(() => undefined)
        }
      >
      <ul className="mt-2">
        {loadFailed ? (
          <li className="p-4" role="alert">
            <p className="text-sm">{t("threadLoadFailed")}</p>
            <Button variant="secondary" className="mt-2" onClick={() => setReload((n) => n + 1)}>
              {t("threadTryAgain")}
            </Button>
          </li>
        ) : items === null ? (
          <li className="space-y-3 p-4" aria-hidden="true">
            <div className="ke-skel h-16 w-full rounded-xl" />
            <div className="ke-skel h-16 w-full rounded-xl" />
            <div className="ke-skel h-16 w-full rounded-xl" />
          </li>
        ) : visible.length === 0 ? (
          <li className="p-2">
            {items.length === 0 ? (
              view === "centre" ? (
                <EmptyState
                  title={t("noInboxCentre")}
                  body={t("noInboxCentreLead")}
                  action={t("emptyProviderInboxCta")}
                  actionTo="/inbox?view=centre"
                  extra={<FirstRunExample id="provider-messages" />}
                />
              ) : (
                <EmptyState title={t("noInbox")} body={t("noInboxLead")} action={t("emptyFindCare")} actionTo="/search" extra={<FirstRunExample id="parent-messages" />} />
              )
            ) : (
              <EmptyState
                title={t("inboxNothingInFilter").replace("{filter}", t(messageFilterCopyKey(filter, view === "centre" ? "centre" : "family")))}
                body={t("inboxClearFilters")}
                action={t("inboxClearFilters")}
                onAction={() => setFilter("all")}
              />
            )}
          </li>
        ) : (
          visible.map((row) => (
            <li key={row.id}>
              <InboxMessageRow row={row} view={view} selected={pathname === `/inbox/${row.id}` || pathname === `/fr/inbox/${row.id}`} onChanged={() => void listInbox({ data: { view } }).then((rows) => setItems(rows as CentreInboxThread[])).catch(() => undefined)} />
              <PipelineBadge className="sr-only" tourStatus={row.tourStatus} bookingStatus={row.status} />
            </li>
          ))
        )}
      </ul>
      </PullToRefresh>
      </>
      )}
    </div>
  );

  if (bare) return list;

  if (view === "centre") {
    return (
      <DeskShell
        desk="daycare"
        active="messages"
        onSelect={(id) => {
          if (id === "messages") return;
          void navigate({ to: "/provider", search: providerNavSearch(id) });
        }}
      >
        {list}
      </DeskShell>
    );
  }

  return (
    <DeskShell
      desk="parent"
      active="messages"
      onSelect={(id) => {
        if (id === "messages") return;
        void navigate({ to: parentDeskPath(pathname), search: parentNavSearch(id) });
      }}
    >
      {list}
    </DeskShell>
  );
}
