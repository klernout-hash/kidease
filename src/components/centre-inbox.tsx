import { useEffect, useMemo, useRef, useState } from "react";
import { ThreadCallActions, ThreadCallLockedNote, useCallMediaBlocked } from "@/components/thread-call-actions";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Inbox, MessageCircle, Search } from "lucide-react";
import { toast } from "sonner";
import { DeskShell } from "@/components/desk-shell";
import { InboxDetailRail } from "@/components/inbox-detail-rail";
import { InboxMessageRow } from "@/components/inbox-row";
import { PullToRefresh } from "@/components/pull-to-refresh";
import { PipelineBadge } from "@/components/pipeline-badge";
import { BlockMessagesButton, SafetyReportButton, useThreadBlocked } from "@/components/safety-actions";
import { SupportDeskBar, SupportDeskChat } from "@/components/support-desk-panel";
import { ThreadComposer, ThreadDetails, ThreadHeader, ThreadStatusLine, ThreadTranscript } from "@/components/thread-chrome";
import { Button } from "@/components/ui/button";
import { RedirectToSignIn } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { providerNavSearch } from "@/lib/desk-nav";
import { inboxSearch } from "@/lib/inbox-view";
import { localeFromSearch } from "@/lib/locale-geo";
import { isOrphanInboxId, mergeUnifiedInbox } from "@/lib/desk-features";
import { featureCopy } from "@/lib/flagged-feature-copy";
import type { CentreInboxThread } from "@/lib/inbox-stages";
import { fillQuickReply, opsQuickReplies } from "@/lib/inbox-quick-replies";
import type { OwnerReplyTemplate } from "@/lib/owner-reply-templates";
import { listOwnerReplyTemplates, saveOwnerReplyTemplate } from "@/lib/server/owner-reply-templates";
import {
  MESSAGE_FILTERS,
  filterInboxList,
  formatStayDate,
  messageFilterCopyKey,
  parseMessageFilter,
  rowTitle,
  threadStatusSummary,
  type ConversationDetails,
  type MessageFilter,
} from "@/lib/inbox-thread-ui";
import { retryReadOnce } from "@/lib/fn-query";
import { loadDeskFeatureFlags } from "@/lib/server/desk-features";
import { nextInboxAction } from "@/lib/engagement";
import { assignInboxThread, searchInboxList, searchInboxText } from "@/lib/server/engagement";
import { listInbox, sendConnectedMessage } from "@/lib/server/inbox";
import { useViewAs } from "@/components/view-as-banner";
import { refreshSessionDesks } from "@/components/session-desks";
import { chatBodyWithoutSmsFooter } from "@/lib/sms-copy";
import { getConversationDetails, setConversationUserState } from "@/lib/server/conversation-state";
import { getThread } from "@/lib/server/family";
import { listLeadRequests } from "@/lib/server/lead-requests";
import { listTourRequests } from "@/lib/server/tours";
import { blockDialogText, safetyText } from "@/lib/safety";
import { useCopy } from "@/lib/use-copy";
import { AI_FLAGS } from "@/lib/ai/flags";
import { useAiFeatureFlag } from "@/lib/ai/use-ai-flag";
import { replyDraftQuiet } from "@/lib/ai/reply-drafts";
import { draftInboxReply } from "@/lib/server/reply-drafts";
import { interpretSendResult } from "@/lib/message-send-result";
import { useThreadSend } from "@/lib/use-thread-send";
import { cn } from "@/lib/utils";
import type { LeadRequest } from "@/lib/lead-requests";
import type { Message, TourRequest } from "@/lib/types";

export function CentreInboxDesk({
  selectedId,
  openDetail = false,
}: {
  selectedId?: string;
  openDetail?: boolean;
}) {
  const { user, isPending } = useCurrentUserState();
  const { t, locale } = useCopy();
  const feature = featureCopy(locale);
  const viewing = useViewAs();
  const navigate = useNavigate();
  const [items, setItems] = useState<CentreInboxThread[] | null>(null);
  const [filter, setFilter] = useState<MessageFilter>("all");
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [olderHits, setOlderHits] = useState<number | null>(null);
  const [bodyMatchIds, setBodyMatchIds] = useState<string[]>([]);
  const listGen = useRef(0);
  const [supportOpen, setSupportOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [tours, setTours] = useState<TourRequest[]>([]);
  const [canWrite, setCanWrite] = useState(true);
  const [centreName, setCentreName] = useState("");
  const [leads, setLeads] = useState<LeadRequest[]>([]);
  const [body, setBody] = useState("");
  const replyDraftsOn = useAiFeatureFlag(AI_FLAGS.replyDrafts);
  const [drafting, setDrafting] = useState(false);
  const draftedThread = useRef<string | null>(null);
  const currentThread = useRef(selectedId);
  currentThread.current = selectedId;
  const [sendError, setSendError] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(openDetail);
  const [listFailed, setListFailed] = useState(false);
  const [threadFailure, setThreadFailure] = useState<string | null>(null);
  const threadGen = useRef(0);
  const [threadReady, setThreadReady] = useState(false);
  const [details, setDetails] = useState<ConversationDetails | null>(null);
  const [stateBusy, setStateBusy] = useState(false);
  const [videoSurface, setVideoSurface] = useState(false);
  const [voiceReady, setVoiceReady] = useState(false);
  const [callsMatched, setCallsMatched] = useState(false);
  const callMediaBlocked = useCallMediaBlocked();
  const [timeZone, setTimeZone] = useState("");
  const [daycareCity, setDaycareCity] = useState("");
  const langQuery = useRouterState({ select: (s) => localeFromSearch(s.location.searchStr) });
  const [blockedByMe] = useThreadBlocked(selectedId && !isOrphanInboxId(selectedId) ? selectedId : "", { load: true });
  const composerRef = useRef<HTMLInputElement>(null);
  const threadSend = useThreadSend({
    threadKey: selectedId || "",
    send: async (text) => {
      if (!selectedId) return { ok: false, error: t("threadSendEmpty") };
      const sent = await sendConnectedMessage({ data: { conversationId: selectedId, body: text } });
      const result = interpretSendResult(sent);
      if (result.status === "failed") {
        return { ok: false, error: "blocked" in sent && sent.blocked ? safetyText(locale).blockedSend : t("threadSendEmpty") };
      }
      return result;
    },
    afterSend: () => {
      void loadList().catch(() => undefined);
      return selectedId ? loadThread(selectedId) : undefined;
    },
    setBody,
    setError: setSendError,
    failedText: "Could not send",
  });

  const visible = useMemo(
    () => (items ? filterInboxList(items, { filter, query, bodyMatchIds: new Set(bodyMatchIds) }) : []),
    [items, filter, query, bodyMatchIds],
  );
  const selected = visible.find((row) => row.id === selectedId) ?? items?.find((row) => row.id === selectedId) ?? null;
  const tour = tours[0] ?? null;
  const [ownerTemplates, setOwnerTemplates] = useState<OwnerReplyTemplate[] | null>(null);
  const [editId, setEditId] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editBody, setEditBody] = useState("");
  const daycareId = selected?.daycareId || "";
  useEffect(() => {
    if (!daycareId) return;
    let live = true;
    void listOwnerReplyTemplates({ data: { daycareId, locale } })
      .then((res) => {
        if (!live) return;
        setOwnerTemplates(res.enabled && res.templates.length ? res.templates : null);
      })
      .catch(() => {
        if (live) setOwnerTemplates(null);
      });
    return () => {
      live = false;
    };
  }, [daycareId, locale]);
  const templates = ownerTemplates
    ? ownerTemplates.map((row) => ({ ...row, meta: row.body }))
    : opsQuickReplies();

  async function loadList() {
    const gen = ++listGen.current;
    setListFailed(false);
    const rows = (await retryReadOnce(() => listInbox({ data: { view: "centre" } })).catch(() => null)) as CentreInboxThread[] | null;
    if (!rows) {
      if (gen === listGen.current) setListFailed(true);
      return;
    }
    if (gen !== listGen.current) return;
    const flags = await loadDeskFeatureFlags().catch(() => null);
    if (gen !== listGen.current) return;
    if (!flags?.unifiedInbox) {
      setItems(rows);
      return;
    }
    const [leadRows, tourRows] = await Promise.all([
      listLeadRequests({ data: { desk: "centre" } }).catch(() => []),
      listTourRequests({ data: { desk: "centre" } }).catch(() => []),
    ]);
    if (gen === listGen.current) setItems(mergeUnifiedInbox(rows, leadRows, tourRows));
  }

  async function loadThread(id: string) {
    const gen = ++threadGen.current;
    setThreadReady(false);
    setThreadFailure(null);
    const res = await retryReadOnce(() => getThread({ data: { conversationId: id, markRead: true } })).catch(() => undefined);
    if (gen !== threadGen.current) return;
    if (res === undefined) {
      setThreadFailure(id);
      return;
    }
    if (!res) {
      setMessages([]);
      setTours([]);
      setThreadReady(true);
      return;
    }
    // Opening marked it read: the unread badge updates now, not on reload.
    if (!items || items.some((row) => row.id === id && row.unread)) refreshSessionDesks();
    setCentreName(res.daycareName);
    setMessages(res.messages);
    setTours(res.tours ?? []);
    setCanWrite(res.canWrite !== false);
    setVideoSurface(Boolean(res.videoSurfaceEnabled));
    setVoiceReady(Boolean(res.voiceReady));
    setCallsMatched(Boolean(res.callsMatched));
    setTimeZone(res.timeZone || "");
    setDaycareCity(res.daycareCity || "");
    setThreadReady(true);
    const meta = await getConversationDetails({ data: { conversationId: id } }).catch(() => null);
    if (gen !== threadGen.current) return;
    setDetails(meta);
    void loadList().catch(() => undefined);
  }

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

  useEffect(() => {
    const needle = query.trim();
    if (!user?.id || !selectedId || needle.length < 2) {
      setOlderHits(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void searchInboxText({ data: { conversationId: selectedId, query: needle } })
        .then((res) => setOlderHits(res.ok ? res.hits.length : 0))
        .catch(() => setOlderHits(0));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [query, selectedId, user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    void loadList();
    void listLeadRequests({ data: { desk: "centre" } })
      .then(setLeads)
      .catch(() => setLeads([]));
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || !selectedId || isOrphanInboxId(selectedId)) {
      threadGen.current += 1;
      setThreadFailure(null);
      setMessages([]);
      setTours([]);
      setDetails(null);
      setCanWrite(false);
      setThreadReady(Boolean(selectedId && isOrphanInboxId(selectedId)));
      return;
    }
    void loadThread(selectedId);
  }, [user?.id, selectedId]);

  useEffect(() => {
    setDetailOpen(openDetail);
  }, [openDetail, selectedId]);

  useEffect(() => {
    if (selectedId) setSupportOpen(false);
  }, [selectedId]);

  function refresh() {
    void loadList().catch(() => undefined);
    if (selectedId) void loadThread(selectedId);
  }

  async function draftReply() {
    if (!selectedId || drafting || !canWrite || blockedByMe || viewing) return;
    setQuickOpen(false);
    setDrafting(true);
    setSendError("");
    try {
      const result = await draftInboxReply({ data: { conversationId: selectedId } });
      if (selectedId !== currentThread.current) return;
      if (!result.ok || !result.body) {
        setSendError(!result.ok && result.error === "empty" ? t("replyDraftEmpty") : t("replyDraftFailed"));
        return;
      }
      draftedThread.current = selectedId;
      threadSend.clearBlocked();
      setBody(result.body);
      composerRef.current?.focus();
    } catch {
      if (selectedId === currentThread.current) setSendError(t("replyDraftFailed"));
    } finally {
      setDrafting(false);
    }
  }

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    if (viewing) {
      setSendError(t("viewAsReadOnly"));
      return;
    }
    if (!selectedId || !body.trim()) return;
    if (draftedThread.current === selectedId && replyDraftQuiet()) {
      setSendError(t("replyDraftQuiet"));
      return;
    }
    draftedThread.current = null;
    // The bubble shows at once as "Sending…" (lib/use-thread-send). Same server call as before.
    threadSend.submit(body);
  }

  async function onState(action: "unread" | "star" | "archive") {
    if (!selectedId) return;
    setStateBusy(true);
    try {
      const res = await setConversationUserState({ data: { conversationId: selectedId, action } });
      if (!res.ok) {
        toast.error(t("threadLoadFailed"));
        return;
      }
      setDetails((current) => (current ? { ...current, starred: res.starred, archived: res.archived, markedUnread: res.markedUnread } : current));
      if (action === "unread") toast.success(t("inboxMarkedUnread"));
      if (action === "star") toast.success(res.starred ? t("inboxStarred") : t("inboxUnstarred"));
      if (action === "archive") toast.success(res.archived ? t("inboxArchived") : t("inboxUnarchived"));
      void loadList().catch(() => undefined);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("threadLoadFailed"));
    } finally {
      setStateBusy(false);
    }
  }

  function insertQuick(id: string) {
    const template = templates.find((row) => row.id === id);
    if (!template || !selected) return;
    setBody(
      fillQuickReply(template.body, {
        parent_name: selected.parentName,
        child_age: selected.childAgeLabel,
        tour_datetime: selected.tourDatetime,
        centre_name: centreName || selected.daycareName,
      }),
    );
    setQuickOpen(false);
  }

  if (isPending) {
    return (
      <DeskShell desk="daycare" active="messages" onSelect={(id) => void navigate({ to: "/provider", search: providerNavSearch(id) })}>
        <div className="space-y-3" aria-hidden>
          <div className="ke-skel h-12 w-full rounded-xl" />
          <div className="ke-skel h-24 w-full rounded-xl" />
        </div>
      </DeskShell>
    );
  }
  if (!user) return <RedirectToSignIn />;
  const viewer = user;

  const emptyAll = items !== null && items.length === 0;
  const emptyFilter = items !== null && items.length > 0 && visible.length === 0;

  const listPane = (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto border-border lg:border-r">
      <div className="shrink-0">
        <div className="ke-inbox-list-heading">
          <h2 data-tour="inbox-heading">{t("messages")}</h2>
          <button type="button" className="ke-inbox-search-button" aria-label={t("inboxSearchPh")}
            aria-expanded={searchOpen} onClick={() => { setSearchOpen(!searchOpen); if (searchOpen) setQuery(""); }}>
            <Search className="size-5" aria-hidden />
          </button>
        </div>
        {searchOpen ? (
          <label className="mx-3 mb-2 block">
            <span className="sr-only">{t("inboxSearchPh")}</span>
            <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder={t("inboxSearchPh")} data-tour="inbox-search"
              className="min-h-11 w-full rounded-full border border-border bg-surface px-3 text-base" />
          </label>
        ) : null}
        {olderHits != null ? (
          <p className="text-sm text-muted" data-ke="inbox-older-search">
            {t("inboxOlderSearch").replace("{count}", String(olderHits))}
          </p>
        ) : null}
        {/* One chip row: the message filters, then Support. No "Daycares" chip on a centre. */}
        <div className="flex flex-wrap gap-1.5 py-0.5" data-ke="inbox-stage-filters" role="group" aria-label={t("messages")}>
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
              {t(messageFilterCopyKey(id, "centre"))}
            </button>
          ))}
          <SupportDeskBar open={supportOpen} onOpen={setSupportOpen} supportChipOnly />
        </div>
      </div>
      <PullToRefresh className="shrink-0" onRefresh={() => loadList().catch(() => undefined)}>
      <ul>
        {items === null && listFailed ? (
          <li className="p-4" role="alert">
            <p className="text-sm">{t("threadLoadFailed")}</p>
            <Button variant="secondary" className="mt-2" onClick={() => void loadList()}>
              {t("threadTryAgain")}
            </Button>
          </li>
        ) : items === null ? (
          <li className="space-y-2 p-3" aria-hidden>
            <div className="ke-skel h-16 rounded-xl" />
            <div className="ke-skel h-16 rounded-xl" />
          </li>
        ) : emptyAll ? (
          <li className="p-4">
            <div className="flex items-start gap-3 rounded-xl bg-surface p-4 ring-1 ring-border">
              <span className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
                <Inbox className="size-5" strokeWidth={1.8} />
              </span>
              <div>
                <p className="font-medium">{t("inboxEmptyNeedYou")}</p>
                <p className="mt-1 text-sm text-muted">{t("inboxEmptyNeedYouLead")}</p>
                <Button size="sm" className="mt-3" asChild>
                  <Link to="/inbox" search={inboxSearch("centre", langQuery)} data-ke="inbox-empty-cta">
                    {t("inboxEmptyNeedYouCta")}
                  </Link>
                </Button>
              </div>
            </div>
          </li>
        ) : emptyFilter ? (
          <li className="p-4">
            <p className="font-medium">
              {t("inboxNothingInFilter").replace("{filter}", t(messageFilterCopyKey(filter, "centre")))}
            </p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => { setFilter("all"); setQuery(""); }}>
              {t("inboxClearFilters")}
            </Button>
          </li>
        ) : (
          visible.map((row) => (
            <li key={row.id}>
              <InboxMessageRow row={row} view="centre" selected={selectedId === row.id} onChanged={refresh} />
              <PipelineBadge className="sr-only" tourStatus={row.tourStatus} bookingStatus={row.status} />
            </li>
          ))
        )}
      </ul>
      </PullToRefresh>
    </div>
  );

  const threadTitle = rowTitle({
    viewerIsParent: false,
    parentName: selected?.parentName,
    centreName: centreName || selected?.centreName,
  });
  const threadDates = formatStayDate(selected?.startDate, locale) || selected?.tourDatetime || "";
  const summary = threadStatusSummary({ status: selected?.status, tourStatus: tour?.status ?? selected?.tourStatus });
  const threadSub = [summary ? t(summary.key) : threadDates, daycareCity || centreName].filter(Boolean).join(" · ");
  const cleaned = messages.map((m) => ({ ...m, body: chatBodyWithoutSmsFooter(m.body) }));
  const threadNext = selected
    ? nextInboxAction({
        unread: selected.unread,
        viewerIsParent: false,
        providerReplied: selected.lastSender === "provider",
        tourStatus: selected.tourStatus,
        bookingStatus: selected.status,
      })
    : "none";
  const threadNextKey =
    threadNext === "reply"
      ? "inboxNextReply"
      : threadNext === "tour"
        ? "inboxNextTour"
        : threadNext === "follow_up"
          ? "inboxNextFollow"
          : threadNext === "waitlist"
            ? "inboxNextWaitlist"
            : null;

  const supportPane = (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4" data-ke="centre-support-pane">
      <button
        type="button"
        className="mt-2 inline-flex min-h-11 items-center self-start rounded-full px-3 text-sm font-semibold touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 md:hidden"
        onClick={() => setSupportOpen(false)}
      >
        {t("inboxBackCentre")}
      </button>
      <SupportDeskChat />
    </div>
  );

  // Support wins while open, even over an open thread. Picking a thread closes it (effect above).
  const threadPane = supportOpen ? supportPane : (
    <div className="ke-inbox-thread flex h-full min-h-0 flex-1 flex-col">
      {selected ? (
        <>
          <ThreadHeader
            backTo="/inbox"
            backSearch={inboxSearch("centre", langQuery)}
            backLabel={t("inboxBackCentre")}
            title={threadTitle || selected.parentName}
            subtitle={threadSub}
            avatars={(details?.participants.filter((person) => person.role === "parent") || [{ id: "parent", name: selected.parentName, image: null, role: "parent" as const }]).map((person) => ({
              name: person.name,
              image: person.image,
            }))}
            onDetails={() => setDetailOpen(true)}
          />
          <div className="ke-thread-scroll min-h-0 flex-1 overflow-y-auto px-3 py-4">
            {threadFailure === selected.id ? (
              <div role="alert">
                <p className="text-sm">{t("threadLoadFailed")}</p>
                <Button variant="secondary" className="mt-2" onClick={() => void loadThread(selected.id)}>
                  {t("threadTryAgain")}
                </Button>
              </div>
            ) : !threadReady ? (
              <div className="ke-skel h-20 rounded-xl" aria-hidden />
            ) : cleaned.filter((m) => m.body || m.hidden || m.deleted).length === 0 && threadSend.pending.length === 0 ? (
              <p className="text-sm text-muted">{t("inboxNoMessagesYet")}</p>
            ) : (
              <ThreadTranscript
                messages={cleaned}
                viewerRole="centre"
                viewerId={viewer.id}
                parentName={selected.parentName}
                centreName={centreName || selected.centreName || selected.daycareName}
                reads={details?.reads || []}
                peers={details?.participants || []}
                timeZone={timeZone || undefined}
                conversationId={selected.id}
                videoJoinable={callsMatched && Boolean(videoSurface) && !callMediaBlocked}
                pending={threadSend.pending}
                onRetry={threadSend.retry}
                blocked={!canWrite || blockedByMe}
                onChanged={canWrite ? refresh : undefined}
                onReply={
                  canWrite && !blockedByMe && !viewing
                    ? (quote) => {
                        threadSend.setReplyTo(quote);
                        composerRef.current?.focus();
                      }
                    : undefined
                }
              />
            )}
          </div>
          {viewing ? (
            <p className="border-t border-border px-3 py-3 text-sm text-muted" role="status" data-ke="view-as-lock">
              {t("viewAsReadOnly")}
            </p>
          ) : isOrphanInboxId(selected.id) ? (
            <div className="border-t border-border px-3 py-4">
              <p className="text-sm text-muted">{feature.inboxNoThread}</p>
              <Button className="mt-3" asChild>
                <Link to="/provider" search={{ desk: "requests" }}>
                  {feature.inboxSeeRequests}
                </Link>
              </Button>
            </div>
          ) : threadReady && canWrite ? (
            <>
            <ThreadComposer
              inputId="centre-thread-reply"
              inputRef={composerRef}
              replyTo={threadSend.replyTo}
              onCancelReply={() => threadSend.setReplyTo(null)}
              lockedNote={blockedByMe ? blockDialogText(locale, "family").composer : undefined}
              value={body}
              onChange={(text) => { threadSend.clearBlocked(); setBody(text); }}
              refusal={threadSend.refusal}
              onSubmit={onSend}
              error={sendError}
              placeholder={t("writeMessage")}
              plusLabel={t("inboxQuickReplies")}
              sendLabel={t("send")}
              plusOpen={quickOpen}
              onPlus={() => setQuickOpen((v) => !v)}
              menu={
                <div className="mb-2 rounded-xl bg-surface p-2 ring-1 ring-border">
                  {replyDraftsOn ? (
                    <Button type="button" variant="secondary" className="min-h-11" data-ke="reply-draft"
                      disabled={drafting} onClick={() => void draftReply()}>
                      {drafting ? t("replyDraftWorking") : t("replyDraft")}
                    </Button>
                  ) : null}
                  <ul className="max-h-56 space-y-1 overflow-y-auto">
                    {templates.map((row) => (
                      <li key={row.id}>
                        <button
                          type="button"
                          onClick={() => insertQuick(row.id)}
                          className="min-h-11 w-full rounded-lg px-3 py-2 text-start hover:bg-bg"
                        >
                          <p className="text-sm font-medium">{row.title}</p>
                          <p className="text-[11px] text-subtle">{row.meta}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {ownerTemplates && daycareId ? (
                    <form
                      className="mt-2 space-y-2 border-t border-border px-1 pt-2"
                      data-ke="owner-reply-edit"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const current = ownerTemplates.find((row) => row.id === (editId || ownerTemplates[0]?.id));
                        if (!current) return;
                        void saveOwnerReplyTemplate({
                          data: { daycareId, locale, id: current.id, title: editTitle || current.title, body: editBody || current.body },
                        })
                          .then((res) => {
                            if (!res.ok) {
                              toast.error(locale === "fr" ? "Seul le propriétaire peut modifier ces réponses." : "Only the owner can change these replies.");
                              return;
                            }
                            setOwnerTemplates((rows) =>
                              (rows ?? []).map((row) => (row.id === res.template.id ? res.template : row)),
                            );
                            toast.success(locale === "fr" ? "Réponse enregistrée." : "Reply saved.");
                          })
                          .catch(() => toast.error(t("actionFailed")));
                      }}
                    >
                      <p className="text-sm font-medium">{locale === "fr" ? "Modifier une réponse" : "Edit a reply"}</p>
                      <label className="block text-sm">
                        {locale === "fr" ? "Réponse" : "Reply"}
                        <select
                          className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                          value={editId || ownerTemplates[0]?.id || ""}
                          onChange={(event) => {
                            const next = ownerTemplates.find((row) => row.id === event.target.value);
                            setEditId(event.target.value);
                            setEditTitle(next?.title || "");
                            setEditBody(next?.body || "");
                          }}
                        >
                          {ownerTemplates.map((row) => (
                            <option key={row.id} value={row.id}>{row.title}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block text-sm">
                        {locale === "fr" ? "Titre" : "Title"}
                        <input
                          className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                          value={editTitle}
                          onChange={(event) => setEditTitle(event.target.value)}
                          placeholder={ownerTemplates[0]?.title}
                        />
                      </label>
                      <label className="block text-sm">
                        {locale === "fr" ? "Message" : "Message"}
                        <textarea
                          className="mt-1 w-full rounded-md border border-border bg-bg px-3 py-2"
                          rows={3}
                          value={editBody}
                          onChange={(event) => setEditBody(event.target.value)}
                          placeholder={ownerTemplates[0]?.body}
                        />
                      </label>
                      <button type="submit" className="inline-flex min-h-11 items-center text-sm font-medium text-primary">
                        {locale === "fr" ? "Enregistrer" : "Save"}
                      </button>
                    </form>
                  ) : null}
                </div>
              }
            />
            </>
          ) : (
            <p className="px-4 py-3 text-sm text-muted">{t("threadReadOnly")}</p>
          )}
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center" data-ke="inbox-pick-empty">
          <MessageCircle className="size-9 text-muted" aria-hidden />
          <p className="mt-3 text-lg font-bold">{t("inboxPickThread")}</p>
          <p className="mt-1 text-sm text-muted">{t("inboxPickThreadLead")}</p>
        </div>
      )}
    </div>
  );

  function detailPane() {
    if (!selected) {
      return <div className="hidden p-4 text-sm text-muted lg:block">{t("inboxSelectThreadLead")}</div>;
    }
    return (
      <>
        <ThreadStatusLine
          status={selected.status}
          tourStatus={tour?.status ?? selected.tourStatus}
          preferredTimes={tour?.preferredTimes}
          tourLink={
            <Link
              to="/provider"
              search={{ desk: "tours" }}
              className="inline-flex min-h-11 items-center font-semibold text-fg underline underline-offset-4 touch-manipulation"
              data-ke="thread-status-open"
            >
              {t("inboxShowTour")}
            </Link>
          }
        />
        <div className="flex justify-end px-3 pt-2">
          <button
            type="button"
            className="min-h-11 rounded-full px-3 text-sm font-semibold"
            data-ke="inbox-assign"
            onClick={() => {
              if (!selected || !user?.id) return;
              void assignInboxThread({ data: { conversationId: selected.id, assigneeId: user.id } })
                .then((res) => {
                  if (!res.ok) toast.error(t("inboxAssignLead"));
                  else {
                    toast.success(t("inboxAssignedYou"));
                    setDetails((current) => (current ? { ...current, assignedUserId: user.id } : current));
                  }
                })
                .catch(() => toast.error(t("inboxAssignLead")));
            }}
          >
            {t("inboxAssignMe")}
          </button>
        </div>
        {threadNextKey ? (
          <p className="px-4 pt-3 text-sm font-medium text-primary" data-ke="inbox-thread-next">
            {t(threadNextKey)}
          </p>
        ) : null}
        <label className="mx-3 mt-2 block">
          <span className="sr-only">{t("inboxSearchPh")}</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("inboxSearchPh")}
            data-ke="inbox-thread-search"
            className="h-11 w-full rounded-md border border-border bg-surface px-3 text-sm"
          />
        </label>
        {olderHits != null ? (
          <p className="px-4 pt-2 text-sm text-muted" data-ke="inbox-thread-older">
            {t("inboxOlderSearch").replace("{count}", String(olderHits))}
          </p>
        ) : null}
        <ThreadCallLockedNote show={threadReady && !callsMatched && (voiceReady || Boolean(videoSurface))} viewer="centre" />
        <InboxDetailRail
          thread={selected}
          tour={tour}
          leads={leads}
          centreName={centreName || selected.centreName || selected.daycareName}
          canWrite={canWrite}
          onChanged={refresh}
          details={details}
          viewerId={viewer.id}
          stateBusy={stateBusy}
          onMarkUnread={() => void onState("unread")}
          onToggleStar={() => void onState("star")}
          onToggleArchive={() => void onState("archive")}
        />
        <div className="space-y-3 border-t border-border px-4 py-4" data-ke="inbox-safety">
          <ThreadCallActions conversationId={selected.id} voiceReady={voiceReady} videoReady={Boolean(videoSurface)} matched={callsMatched} />
          <SafetyReportButton target="thread" conversationId={selected.id} />
          <BlockMessagesButton conversationId={selected.id} side="family" />
        </div>
      </>
    );
  }

  return (
    <DeskShell
      desk="daycare"
      active="messages"
      wide
      fitViewport
      onSelect={(id) => {
        if (id === "messages") return;
        void navigate({ to: "/provider", search: providerNavSearch(id) });
      }}
    >
      <div
        data-ke="centre-inbox"
        className="ke-inbox-panes"
        data-selected={selectedId || supportOpen ? "true" : "false"}
      >
        <div className="ke-inbox-list-pane">{listPane}</div>
        <div className="ke-inbox-thread-grid flex min-h-0 min-w-0" data-ke="inbox-detail">
          {threadPane}
          {selected && !supportOpen ? <ThreadDetails open={detailOpen} setOpen={setDetailOpen}>{detailPane()}</ThreadDetails> : null}
        </div>
      </div>
    </DeskShell>
  );
}
