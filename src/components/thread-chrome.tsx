import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowUp, Ban, ChevronLeft, Phone, PhoneMissed, Plus, Video, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { Drawer } from "vaul";
import { ThreadMessageMenu } from "@/components/thread-message-menu";
import { SafetyReportButton } from "@/components/safety-actions";
import type { MessageSendResult } from "@/lib/message-send-result";
import { chatBodyWithoutSmsFooter } from "@/lib/sms-copy";
import {
  joinNames,
  messageClock,
  messageDayLabel,
  participantInitials,
  readByNames,
  systemNoteText,
  threadSlotLabel,
  threadStatusSummary,
  type InboxRead,
} from "@/lib/inbox-thread-ui";
import {
  deliveryState,
  groupMessages,
  inlinePhotoUrls,
  lastMineIndex,
  quoteForReply,
  splitReplyQuote,
  type DeliveryState,
  type PendingMessage,
} from "@/lib/message-groups";
import { fill, messagingCopy, nativeFeelCopy } from "@/lib/native-feel-copy";
import { documentUiPlatform, platformConventions, type UiPlatform } from "@/lib/ui-platform";
import { SwipeReply } from "@/components/swipe-reply";
import type { Message } from "@/lib/types";
import { visibleThreadMessages } from "@/lib/thread-history";
import { parseCallNote } from "@/lib/call-notes";
import { intlLocale, useCopy } from "@/lib/use-copy";
import { cn } from "@/lib/utils";

function showChatBubble(m: Message) {
  return visibleThreadMessages([m]).length === 1;
}

function peerFor(sender: Message["sender"], peers: Array<{ name: string; image?: string | null; role?: string }>) {
  const role = sender === "parent" ? "parent" : "owner";
  return peers.find((person) => person.role === role) || peers.find((person) => person.role !== "parent");
}

function PersonFace({ name, image, large = false }: { name: string; image?: string | null; large?: boolean }) {
  const box = large ? "size-10 text-xs" : "size-8 text-[11px]";
  const px = large ? 40 : 32;
  if (image) {
    return <img src={image} alt="" width={px} height={px} className={cn(box, "ke-avatar shrink-0 rounded-full object-cover")} />;
  }
  return (
    <span className={cn("ke-avatar grid shrink-0 place-items-center rounded-full bg-surface-2 font-semibold text-fg", box)} aria-hidden>
      {participantInitials(name)}
    </span>
  );
}

/** One call in the thread: "Missed voice call", or "Voice call · 4 min". Both sides see it. */
function CallNoteLine({ body }: { body: string }) {
  const { t } = useCopy();
  const note = parseCallNote(body);
  if (!note) return null;
  const missed = note.outcome === "missed";
  const Icon = missed ? PhoneMissed : note.media === "video" ? Video : Phone;
  const text = missed
    ? t(note.media === "video" ? "callNoteMissedVideo" : "callNoteMissedVoice")
    : t(note.media === "video" ? "callNoteVideoEnded" : "callNoteVoiceEnded").replace("{minutes}", String(note.minutes));
  return (
    <p
      className={cn(
        "mx-auto inline-flex max-w-md items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-center text-xs",
        missed ? "font-medium text-fg" : "text-muted",
      )}
      data-ke="call-note"
      data-ke-call-outcome={note.outcome}
    >
      <Icon className={cn("size-3.5", missed ? "text-danger" : "")} aria-hidden />
      <span>{text}</span>
    </p>
  );
}

function DeliveryLine({
  state,
  readers,
  readAt,
  platform,
  timeZone,
  onRetry,
}: {
  state: DeliveryState;
  readers: string[];
  readAt: string;
  platform: UiPlatform;
  timeZone?: string;
  onRetry?: () => void;
}) {
  const { t, locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  const ways = platformConventions(platform);
  if (state === "failed") {
    return (
      <button
        type="button"
        onClick={onRetry}
        className="mt-1 min-h-11 px-1 text-start text-xs font-medium text-danger touch-manipulation"
        data-ke="message-status"
        data-state="failed"
      >
        {copy.msgFailed}
      </button>
    );
  }
  let text: string;
  if (state === "sending") text = copy.msgSending;
  else if (state === "sent") text = ways.sentWord === "delivered" ? copy.msgDelivered : copy.msgSent;
  else if (readers.length > 0) text = fill(copy.msgReadBy, { names: joinNames(readers, t("inboxAnd")) });
  else if (ways.readShowsTime && messageClock(readAt, locale, timeZone)) text = fill(copy.msgReadAt, { time: messageClock(readAt, locale, timeZone) });
  else text = copy.msgRead;
  return (
    <p className="mt-1 px-1 text-xs text-subtle" data-ke="message-status" data-state={state} role={state === "sending" ? "status" : undefined}>
      {text}
    </p>
  );
}

/**
 * Like Messages: when the keyboard comes up, the newest bubble stays just
 * above the reply box instead of the page jumping to centre the field.
 * Waits for the keyboard animation (about 250 ms on iOS and Android).
 */
function keepLatestInView(input: HTMLInputElement) {
  const port = input.closest(".ke-inbox-thread")?.querySelector<HTMLElement>(".ke-thread-scroll");
  if (!port || port.scrollHeight - port.scrollTop - port.clientHeight > 40) return;
  window.setTimeout(() => {
    if (document.activeElement === input) port.scrollTop = port.scrollHeight;
  }, 260);
}

function mineOf(viewerRole: string, sender: Message["sender"]) {
  if (viewerRole === "parent") return sender === "parent";
  if (viewerRole === "centre") return sender === "provider";
  return false;
}

export type { PendingMessage } from "@/lib/message-groups";

function latestReadAt(reads: InboxRead[], viewerId: string): string {
  let best = "";
  for (const read of reads) {
    if (!read.userId || read.userId === viewerId) continue;
    if (!best || new Date(read.lastReadAt).getTime() > new Date(best).getTime()) best = read.lastReadAt;
  }
  return best;
}

export function ThreadTranscript({
  messages,
  viewerRole,
  viewerId,
  parentName,
  centreName,
  reads,
  peers = [],
  now = new Date(),
  timeZone,
  conversationId,
  videoJoinable = false,
  pending = [],
  onRetry,
  onReply,
  onChanged,
  blocked = false,
}: {
  messages: Message[];
  viewerRole: string;
  viewerId: string;
  parentName: string;
  centreName: string;
  reads: InboxRead[];
  peers?: Array<{ id?: string; name: string; image?: string | null; role?: string }>;
  now?: Date;
  timeZone?: string;
  /** Thread id, for the "Video call started - Join" note. */
  conversationId?: string;
  /** Matched pair, video live, and not a held Android store app. */
  videoJoinable?: boolean;
  /** Bubbles you sent that are still on the way, or failed. */
  pending?: PendingMessage[];
  onRetry?: (id: string) => void;
  /** Swipe a bubble to reply. Leave out where the thread is read-only. */
  onChanged?: () => void;
  blocked?: boolean;
  onReply?: (quote: { name: string; text: string }) => void;
}) {
  const { t, locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  const [platform] = useState<UiPlatform>(() => documentUiPlatform());
  const words = messagingCopy(locale);
  const transcript = useRef<HTMLUListElement>(null);
  const lastId = pending.at(-1)?.id ?? messages.at(-1)?.id;
  useEffect(() => {
    const port = transcript.current?.parentElement;
    if (port) port.scrollTop = port.scrollHeight;
  }, [conversationId, lastId]);
  // Tap a bubble to see when it was sent (the day header carries the first time only).
  const [timeFor, setTimeFor] = useState<string | null>(null);
  const swipe = platformConventions(platform).swipeToReply && Boolean(onReply);
  const mineSender: Message["sender"] = viewerRole === "centre" ? "provider" : "parent";
  const visible = messages
    .filter(showChatBubble)
    .map((m) => ({ ...m, body: chatBodyWithoutSmsFooter(m.body) }))
    .filter((m) => m.body || m.hidden || m.deleted);
  const dayOf = (iso: string) => {
    const day = messageDayLabel(iso, now, locale, timeZone);
    return `${day.today}-${day.yesterday}-${day.text}`;
  };
  const rows = groupMessages(
    [
      ...visible.map((m) => ({
        ...m,
        // Status notes, request notes and call notes break a run of bubbles.
        sender: m.kind === "chat" || m.kind === "notify" ? m.sender : `note-${m.id}`,
        realSender: m.sender,
        mine:
          m.kind !== "status" && m.kind !== "system" && m.kind !== "video_call" && m.kind !== "call_note" && mineOf(viewerRole, m.sender),
        pendingState: null as PendingMessage["state"] | null,
      })),
      ...pending.map((p): Message & { realSender: Message["sender"]; mine: boolean; pendingState: PendingMessage["state"] } => ({
        id: p.id,
        sender: mineSender,
        realSender: mineSender,
        body: p.body,
        createdAt: p.createdAt,
        kind: "chat" as const,
        mine: true,
        pendingState: p.state,
      })),
    ],
    { dayKey: dayOf },
  );
  const lastMine = lastMineIndex(rows);
  let lastDay = "";

  return (
    <ul ref={transcript} className="ph-no-capture mt-auto flex flex-col" aria-live="polite" data-ke="thread-transcript">
      {rows.map((m, index) => {
        const day = messageDayLabel(m.createdAt, now, locale, timeZone);
        const dayKey = dayOf(m.createdAt);
        const showDay = dayKey !== lastDay;
        lastDay = dayKey;
        const clock = messageClock(m.createdAt, locale, timeZone);
        const mine = m.mine;
        const senderName = m.realSender === "parent" ? parentName : centreName;
        const peer = peerFor(m.realSender, peers);
        const name = peer?.name || senderName;
        const { quote, rest } = splitReplyQuote(m.body);
        const photos = inlinePhotoUrls(rest);
        const readers = index === lastMine && !m.pendingState ? readByNames(reads, m.createdAt, viewerId) : [];
        const reply = onReply && (() => onReply({ name: mine ? t("inboxRoleYou") : name, text: quoteForReply(rest) }));
        const bubble = (
          <p className={cn("ke-thread-bubble", m.pendingState === "sending" && "opacity-70")}
            data-own={mine} data-ke={mine ? "bubble-mine" : "bubble-theirs"} title={clock || undefined}
            onClick={() => setTimeFor((current) => current === m.id ? null : m.id)}>
            {quote ? <span className="mb-1.5 block border-s-2 border-current/40 ps-2 text-xs" data-ke="bubble-quote">{quote}</span> : null}
            {rest}
            {clock ? <span className="sr-only"> · {clock}</span> : null}
            {m.reactions?.length ? <span className="ke-message-reaction">{m.reactions.map((reaction) => reaction.emoji).join(" ")}</span> : null}
          </p>
        );
        return (
          <li key={m.id} className={cn("flex flex-col", m.groupStart ? "mt-[0.5625rem] first:mt-0" : "mt-0.5")}>
            {showDay && (day.today || day.yesterday || day.text) ? (
              <p className="py-2 text-center text-xs font-medium text-subtle">
                {day.today ? t("inboxDayToday") : day.yesterday ? t("inboxDayYesterday") : day.text}
                {clock ? ` · ${clock}` : ""}
              </p>
            ) : m.stamp && clock ? (
              <p className="py-2 text-center text-xs font-medium text-subtle" data-ke="thread-stamp">
                {clock}
              </p>
            ) : null}
            {m.deleted ? (
              <p className={cn("ke-message-tombstone", mine ? "self-end" : "self-start")}>{words.unsent}</p>
            ) : m.hidden && mine ? (
              <p className="ke-message-tombstone self-end" data-ke="message-not-delivered"><Ban className="me-1 inline size-4" aria-hidden />{words.undelivered}</p>
            ) : m.hidden ? (
              <div className="ke-message-tombstone self-start" data-ke="message-hidden">
                <span><Ban className="me-1 inline size-4" aria-hidden />{words.hidden}</span>
                {conversationId ? <SafetyReportButton compact target="thread" conversationId={conversationId} /> : null}
              </div>
            ) : m.kind === "video_call" ? (
              <p
                className="mx-auto inline-flex max-w-md items-center gap-2 rounded-full bg-surface-2 px-3 py-1 text-center text-xs text-muted"
                data-ke="video-call-note"
              >
                <Video className="size-3.5" aria-hidden />
                <span>{t("videoCallStarted")}</span>
                {videoJoinable && conversationId ? (
                  <Link to="/video/$roomId" params={{ roomId: conversationId }} className="font-semibold text-fg underline">
                    {t("videoCallJoinShort")}
                  </Link>
                ) : null}
              </p>
            ) : m.kind === "call_note" ? (
              <CallNoteLine body={m.body} />
            ) : m.kind === "status" ? (
              <p className="mx-auto max-w-md rounded-full bg-surface-2 px-3 py-1 text-center text-xs text-muted">{m.body}</p>
            ) : m.kind === "system" ? (
              // A request note is the app speaking, not the centre: a quiet centred line, never a bubble.
              <p
                className="mx-auto max-w-md whitespace-pre-line px-3 py-1 text-center text-xs leading-relaxed text-muted"
                data-ke="thread-system-note"
              >
                {systemNoteText(m.body)}
              </p>
            ) : (
              <div className={cn("flex max-w-[min(78%,calc(540/14*1rem))] items-end", mine ? "self-end" : "self-start")}>
                <div className={cn("flex min-w-0 flex-col", mine ? "items-end" : "items-start")}>
                  {!mine && m.groupStart && peers.length > 2 ? (
                    <p className="mb-1 px-1 text-xs font-medium text-muted">{name}</p>
                  ) : null}
                  <SwipeReply enabled={swipe && !m.pendingState} onReply={() => reply?.()}>
                    <div data-group-start={m.groupStart} data-group-end={m.groupEnd}>
                      {conversationId && m.kind === "chat" && !m.pendingState ? (
                        <ThreadMessageMenu message={{ ...m, sender: m.realSender }} mine={mine} conversationId={conversationId} blocked={blocked}
                          onReply={reply} onChanged={onChanged}>{bubble}</ThreadMessageMenu>
                      ) : bubble}
                    </div>
                  </SwipeReply>
                  {m.edited ? <p className="mt-1 text-xs text-muted">{words.edited}</p> : null}
                  {m.undeliveredToRecipient ? <p className="mt-1 text-xs text-muted">{words.undelivered}</p> : null}
                  {timeFor === m.id && clock ? (
                    <p className="mt-0.5 px-1 text-xs text-subtle" data-ke="bubble-time" aria-hidden="true">
                      {clock}
                    </p>
                  ) : null}
                  {photos.map((url) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer" className="mt-1 block" data-ke="bubble-photo">
                      <img
                        src={url}
                        alt={fill(copy.msgPhotoFrom, { name: mine ? t("inboxRoleYou") : name })}
                        loading="lazy"
                        width={240}
                        height={180}
                        className="h-auto max-h-60 w-60 max-w-full rounded-2xl object-cover ring-1 ring-border"
                      />
                    </a>
                  ))}
                  {index === lastMine && !m.undeliveredToRecipient ? (
                    <DeliveryLine
                      state={deliveryState({ pending: m.pendingState, readers })}
                      readers={readers}
                      readAt={latestReadAt(reads, viewerId)}
                      platform={platform}
                      timeZone={timeZone}
                      onRetry={() => onRetry?.(m.id)}
                    />
                  ) : null}
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The quiet line under the header: where the request stands, the visit time when
 * one is on record, and a way to open it. Renders nothing when the record has
 * no state this line can name.
 */
export function ThreadStatusLine({
  status,
  tourStatus,
  preferredTimes,
  onOpen,
  openDocked,
  tourLink,
}: {
  status?: string | null;
  tourStatus?: string | null;
  preferredTimes?: ReadonlyArray<{ date: string; time: string }> | null;
  /** Opens the details sheet. */
  onOpen?: () => void;
  /** Width from which the details are already on screen, so the opener hides. */
  openDocked?: "900" | "xl";
  /** A link to the tour, used instead of the opener for a tour line. */
  tourLink?: ReactNode;
}) {
  const { t, locale } = useCopy();
  const summary = threadStatusSummary({ status, tourStatus, preferredTimes });
  if (!summary) return null;
  const when = summary.slot ? threadSlotLabel(summary.slot, locale) : "";
  const openClass =
    "inline-flex min-h-11 items-center font-semibold text-fg underline underline-offset-4 touch-manipulation";
  // No separator before the opener: when the row wraps on a narrow phone the
  // opener sits alone on the second line, with no stray dot in front of it.
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-2 px-4 pt-1 text-center text-xs text-muted"
      data-ke="thread-status-line"
      data-status={summary.key}
      data-tone={summary.dot}
    >
      <span>
        <span className={cn("font-semibold", summary.dot === "ok" ? "text-ok" : "text-fg")}>{t(summary.key)}</span>
        {when ? <span data-ke="thread-status-when">{` · ${when}`}</span> : null}
      </span>
      {summary.tour && tourLink ? (
        tourLink
      ) : onOpen ? (
        <button
          type="button"
          className={cn(openClass, openDocked === "900" ? "min-[900px]:hidden" : openDocked === "xl" ? "xl:hidden" : "")}
          data-ke="thread-status-open"
          onClick={onOpen}
        >
          {summary.tour ? t("inboxShowTour") : t("inboxDetail")}
        </button>
      ) : null}
    </div>
  );
}

export function ThreadHeader({
  backTo,
  backSearch,
  backLabel,
  title,
  subtitle,
  avatars,
  onDetails,
  showDetails = true,
  bare = false,

}: {
  backTo: "/inbox";
  backSearch?: Record<string, string>;
  backLabel: string;
  title: string;
  subtitle: string;
  avatars: Array<{ name: string; image?: string | null }>;
  onDetails?: () => void;
  showDetails?: boolean;
  bare?: boolean;

}) {
  const { t, locale } = useCopy();
  const face = avatars.find((item) => item.image) || avatars[0];
  return (
    <header className={cn("ke-thread-header flex min-w-0 items-center gap-1 px-2 py-1", bare ? "" : "border-b border-border")} data-ke="thread-header">
      <Link to={(locale === "fr" ? ("/fr/inbox" as const) : backTo)} search={backSearch} aria-label={backLabel}
        data-ke="thread-back" className="ke-thread-back grid size-11 shrink-0 place-items-center rounded-full touch-manipulation">
        <ChevronLeft className="ke-thread-chevron size-6" aria-hidden />
        <ArrowLeft className="ke-thread-arrow size-5" aria-hidden />
      </Link>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {face ? <PersonFace name={face.name} image={face.image} large /> : null}
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-[15px] font-semibold leading-5">{title}</p>
          {subtitle ? <p className="truncate text-xs text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {showDetails && onDetails ? (
        <button
          type="button"
          onClick={onDetails}
          data-ke="inbox-detail-open"
          className="ke-thread-details-trigger min-h-11 shrink-0 rounded-full bg-surface-2 px-4 text-sm font-semibold touch-manipulation"
        >
          {t("inboxDetail")}
        </button>
      ) : null}
    </header>
  );
}

export function ThreadComposer({
  inputId,
  value,
  onChange,
  onSubmit,
  error,
  placeholder,
  plusLabel,
  sendLabel,
  plusOpen,
  onPlus,
  menu,
  lockedNote,
  inputRef,
  replyTo,
  onCancelReply,
  refusal,
}: {
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
  error?: string;
  placeholder: string;
  plusLabel: string;
  sendLabel: string;
  plusOpen: boolean;
  onPlus: () => void;
  menu?: ReactNode;
  /** Set while the viewer blocked this thread: the note shows and nothing can be sent. */
  lockedNote?: string;
  refusal?: MessageSendResult;
  /** Focus from outside (a notification's Reply button, swipe to reply). */
  inputRef?: RefObject<HTMLInputElement | null>;
  /** The bubble being replied to, shown above the box. */
  replyTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
}) {
  const paused = refusal?.status === "paused" ? refusal : null;
  const blocked = refusal?.status === "blocked" ? refusal : null;
  const locked = Boolean(lockedNote || paused);
  const [quick, setQuick] = useState(false);
  const [why, setWhy] = useState(false);
  const [photoUnavailable, setPhotoUnavailable] = useState(false);
  const attachments = useRef<HTMLButtonElement>(null);
  const { locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  const words = messagingCopy(locale);
  const reason = blocked?.reason ?? "";
  // Reason codes from the screening contract (#1395: SendBlockedReason) map onto the copy keys.
  const copyKey = ({ contact_details: "contact", off_platform_payment: "payment", needs_edit: "needs_edit", suspended: "suspended" } as Record<string, string>)[reason] ?? reason;
  const blockedCopy = ["phone", "email", "link", "other_app", "contact_request", "contact", "payment", "profanity", "threat", "child_safety", "needs_edit", "suspended"].includes(copyKey)
    ? words[copyKey as keyof typeof words] : words.blocked;
  const pauseDate = paused?.until && !Number.isNaN(Date.parse(paused.until))
    ? new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "medium" }).format(new Date(paused.until))
    : "";
  return (
    <form onSubmit={(event) => { if (event.target !== event.currentTarget) return; if (locked || blocked) { event.preventDefault(); return; } onSubmit(event); }} data-ke="thread-composer" data-locked={locked ? "true" : undefined} className="ke-thread-composer shrink-0 bg-bg px-3 py-2 pb-[max(0.5rem,var(--ke-safe-bottom,env(safe-area-inset-bottom)))]">
      {error ? (
        <p className="mb-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {replyTo && !locked ? (
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-surface px-3 py-1.5 ring-1 ring-border" data-ke="composer-reply-to">
          <div className="min-w-0 flex-1 border-s-2 border-primary ps-2">
            <p className="text-xs font-semibold text-primary">{fill(copy.msgReplyingTo, { name: replyTo.name })}</p>
            <p className="truncate text-xs text-muted">{replyTo.text}</p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label={copy.msgCancelReply}
            className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
      <div className="flex items-center gap-2">
        <button
          type="button"
          ref={attachments}
          onClick={() => { setQuick(false); setPhotoUnavailable(false); onPlus(); }}
          disabled={locked}
          aria-expanded={plusOpen}
          aria-label={words.attachments}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-surface-2 text-fg hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <Plus className="size-5" aria-hidden />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-1 rounded-full border border-border p-0.5 ps-3 focus-within:ring-2 focus-within:ring-ring">
        <label htmlFor={inputId} className="sr-only">
          {placeholder}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => keepLatestInView(event.currentTarget)}
          placeholder={`${placeholder}…`}
          autoComplete="off"
          autoCapitalize="sentences"
          autoCorrect="on"
          spellCheck
          inputMode="text"
          enterKeyHint="send"
          disabled={locked}
          className="h-11 min-w-0 flex-1 bg-transparent text-[length:var(--ke-message-font-size)] outline-none disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          aria-label={sendLabel}
          disabled={locked || Boolean(blocked) || !value.trim()}
          data-blocked={Boolean(blocked)}
          className="ke-thread-send grid size-11 shrink-0 place-items-center rounded-full bg-[#1E40AF] text-white"
        >
          {blocked ? <Ban className="size-5" aria-hidden /> : <ArrowUp className="size-5" aria-hidden />}
        </button>
        </div>
      </div>
      {locked ? (
        <p className="ps-12 text-xs text-muted" role="status" data-ke="composer-blocked">
          {paused ? <>{[words.paused, pauseDate].filter(Boolean).join(" · ")}{" "}<Link className="inline-flex min-h-11 items-center font-semibold text-primary" to="/help">{words.appeal}</Link></> : lockedNote}
        </p>
      ) : null}
      {blocked ? (
        <p className="ps-12 text-xs text-muted" data-ke="composer-held">
          <span role="status">{blockedCopy}</span>{" "}
          <button type="button" className="min-h-11 min-w-11 font-semibold text-primary" onClick={() => setWhy(true)}>{words.why}</button>
        </p>
      ) : null}
      <Drawer.Root open={plusOpen && !locked} onOpenChange={(open) => { if (!open && plusOpen) onPlus(); }}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[80] bg-fg/40" />
          <Drawer.Content aria-describedby={undefined} className="ke-thread-sheet" onCloseAutoFocus={(event) => {
            event.preventDefault();
            attachments.current?.focus();
          }}>
            <Drawer.Handle className="mb-2" />
            <Drawer.Title className="px-3 py-2 font-semibold">{words.attachments}</Drawer.Title>
            <div className="max-h-[60dvh] overflow-auto">
              {(["photo", "camera"] as const).map((source) => (
                <ComposerPhotoOption key={source} source={source} label={words[source]} unavailable={() => setPhotoUnavailable(true)} />
              ))}
              {photoUnavailable ? <p className="px-3 text-sm text-muted" role="status">{words.soon}</p> : null}
              <button type="button" className="block min-h-11 px-3 text-sm font-medium" onClick={() => setQuick((show) => !show)} aria-expanded={quick}>{plusLabel}</button>
              {quick ? menu : null}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
      <Dialog.Root open={why} onOpenChange={setWhy}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[80] bg-fg/40" />
          <Dialog.Content className="ke-thread-sheet">
            <Dialog.Title className="font-semibold">{words.why}</Dialog.Title>
            <Dialog.Description className="mt-2 text-sm">{words.explanation}</Dialog.Description>
            <Dialog.Close className="mt-2 min-h-11 px-3 text-sm font-semibold">{words.close}</Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </form>
  );
}


async function submitChatPhotoForSafetyReview(_file: File): Promise<"not-available"> {
  // The messaging photo upload and safety checks will be connected together.
  return "not-available";
}

function ComposerPhotoOption({ source, label, unavailable }: {
  source: "photo" | "camera";
  label: string;
  unavailable: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const enabled = import.meta.env.VITE_FEATURE_CHAT_PHOTO_PICKER === "1";
  return (
    <div>
      <button type="button" className="block min-h-11 px-3 text-sm font-medium"
        onClick={() => enabled ? picker.current?.click() : unavailable()}>{label}</button>
      {enabled ? <input ref={picker} type="file" accept="image/*" capture={source === "camera" ? "environment" : undefined}
        hidden onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void submitChatPhotoForSafetyReview(file).then(unavailable);
        }} /> : null}
    </div>
  );
}

export function ThreadDetails({ open, setOpen, children }: {
  open: boolean;
  setOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useCopy();
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const docked = window.matchMedia("(min-width: 1100px)");
    const split = window.matchMedia("(horizontal-viewport-segments: 2)");
    const closeDocked = () => { if (open && docked.matches && !split.matches) setOpen(false); };
    closeDocked();
    docked.addEventListener("change", closeDocked);
    split.addEventListener("change", closeDocked);
    return () => {
      docked.removeEventListener("change", closeDocked);
      split.removeEventListener("change", closeDocked);
    };
  }, [open, setOpen]);
  return (
    <>
      <aside className="ke-thread-details-docked min-h-0 overflow-y-auto border-s border-border" aria-label={t("inboxDetail")}>
        <h2 className="border-b border-border px-4 py-3 font-semibold">{t("inboxDetail")}</h2>
        {!open ? children : null}
      </aside>
      <Drawer.Root open={open} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[80] bg-fg/40" data-ke="thread-details-backdrop" />
          <Drawer.Content className="ke-thread-sheet flex max-h-[85dvh] flex-col" aria-describedby={undefined}
            data-ke="thread-details-wrap" data-open="true"
            onOpenAutoFocus={() => { trigger.current = document.activeElement as HTMLElement; }}
            onCloseAutoFocus={(event) => { event.preventDefault(); trigger.current?.focus(); }}>
            <Drawer.Handle />
            <div className="flex items-center justify-between border-b border-border px-2">
              <Drawer.Title className="font-semibold">{t("inboxDetail")}</Drawer.Title>
              <Drawer.Close className="grid size-11 place-items-center rounded-full" data-ke="inbox-detail-close" aria-label={t("inboxDetailClose")}>
                <X className="size-5" aria-hidden />
              </Drawer.Close>
            </div>
            <div className="min-h-0 overflow-y-auto">{children}</div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </>
  );
}
