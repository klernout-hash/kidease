import { useState, type ReactNode, type RefObject } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUp, Phone, PhoneMissed, Plus, Video, X } from "lucide-react";
import { localePath } from "@/lib/locale-path";
import { HistoryBack } from "@/components/history-back";
import { historyHref } from "@/lib/screen-history";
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
import { fill, nativeFeelCopy } from "@/lib/native-feel-copy";
import { documentUiPlatform, platformConventions, type UiPlatform } from "@/lib/ui-platform";
import { SwipeReply } from "@/components/swipe-reply";
import type { Message } from "@/lib/types";
import { visibleThreadMessages } from "@/lib/thread-history";
import { parseCallNote } from "@/lib/call-notes";
import { useCopy } from "@/lib/use-copy";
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
  else if (readers.length > 1) text = fill(copy.msgReadBy, { names: joinNames(readers, t("inboxAnd")) });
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
function keepLatestInView() {
  window.setTimeout(() => {
    const last = document.querySelector('[data-ke="thread-transcript"] > li:last-child');
    last?.scrollIntoView({ block: "end", behavior: "smooth" });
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
  onReply?: (quote: { name: string; text: string }) => void;
}) {
  const { t, locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  const [platform] = useState<UiPlatform>(() => documentUiPlatform());
  // Tap a bubble to see when it was sent (the day header carries the first time only).
  const [timeFor, setTimeFor] = useState<string | null>(null);
  const swipe = platformConventions(platform).swipeToReply && Boolean(onReply);
  const mineSender: Message["sender"] = viewerRole === "centre" ? "provider" : "parent";
  const visible = messages
    .filter(showChatBubble)
    .map((m) => ({ ...m, body: chatBodyWithoutSmsFooter(m.body) }))
    .filter((m) => m.body);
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
      ...pending.map((p) => ({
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
    <ul className="ph-no-capture flex flex-col" aria-live="polite" data-ke="thread-transcript">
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
        return (
          <li key={m.id} className={cn("flex flex-col", m.groupStart ? "mt-3 first:mt-0" : "mt-0.5")}>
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
            {m.kind === "video_call" ? (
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
              <div className={cn("flex max-w-[85%] items-end gap-2", mine ? "self-end flex-row-reverse" : "self-start")}>
                {mine ? null : m.groupEnd ? (
                  <PersonFace name={name} image={peer?.image} />
                ) : (
                  <span className="w-8 shrink-0" aria-hidden />
                )}
                <div className={cn("flex min-w-0 flex-col", mine ? "items-end" : "items-start")}>
                  {!mine && m.groupStart ? (
                    <p className="mb-1 px-1 text-xs font-medium text-muted">{senderName}</p>
                  ) : null}
                  <SwipeReply
                    enabled={swipe && !m.pendingState}
                    onReply={() => onReply?.({ name: mine ? t("inboxRoleYou") : name, text: quoteForReply(rest) })}
                  >
                    <div data-group-start={m.groupStart ? "true" : "false"} data-group-end={m.groupEnd ? "true" : "false"}>
                      <p
                        className={cn(
                          "whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-snug",
                          mine ? "rounded-ee-md bg-[#1E40AF] text-white" : "rounded-es-md bg-[#EEF1F7] text-[#0D1433]",
                          m.pendingState === "sending" && "opacity-70",
                        )}
                        data-ke={mine ? "bubble-mine" : "bubble-theirs"}
                        title={clock || undefined}
                        onClick={() => setTimeFor((current) => (current === m.id ? null : m.id))}
                      >
                        {quote ? (
                          <span className="mb-1.5 block border-s-2 border-current/40 ps-2 text-xs opacity-80" data-ke="bubble-quote">
                            {quote}
                          </span>
                        ) : null}
                        {rest}
                        {clock ? <span className="sr-only"> · {clock}</span> : null}
                      </p>
                    </div>
                  </SwipeReply>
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
                  {index === lastMine ? (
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
  detailsDocked = "lg",
  actions,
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
  /** Width from which the details panel sits beside the thread, so the button is not needed. */
  detailsDocked?: "lg" | "900";
  /** Call / Video / Report / Block. Same slot on the parent and daycare desks. */
  actions?: ReactNode;
}) {
  const { t, locale } = useCopy();
  const face = avatars.find((item) => item.image) || avatars[0];
  return (
    <header className={cn("flex min-w-0 items-center gap-1 px-1 py-1", bare ? "" : "border-b border-border")} data-ke="thread-header">
      <HistoryBack
        fallbackHref={historyHref(localePath(backTo, locale), backSearch)}
        fallbackLabel={t("inbox")}
        fallbackAria={backLabel}
        marker="thread-back"
        className="shrink-0"
      />
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {face ? <PersonFace name={face.name} image={face.image} large /> : null}
        <div className="min-w-0">
          <p className="line-clamp-2 break-words text-[15px] font-semibold leading-5">{title}</p>
          {subtitle ? <p className="truncate text-xs text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {actions}
      {showDetails && onDetails ? (
        <button
          type="button"
          onClick={onDetails}
          data-ke="inbox-detail-open"
          className={cn(
            "min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
            detailsDocked === "900" ? "min-[900px]:hidden" : "lg:hidden",
          )}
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
  /** Focus from outside (a notification's Reply button, swipe to reply). */
  inputRef?: RefObject<HTMLInputElement | null>;
  /** The bubble being replied to, shown above the box. */
  replyTo?: { name: string; text: string } | null;
  onCancelReply?: () => void;
}) {
  const locked = Boolean(lockedNote);
  const { locale } = useCopy();
  const copy = nativeFeelCopy(locale);
  return (
    <form onSubmit={(event) => { if (locked) { event.preventDefault(); return; } onSubmit(event); }} data-ke="thread-composer" data-locked={locked ? "true" : undefined} className="sticky bottom-0 z-20 border-t border-border/60 bg-bg/95 backdrop-blur px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
      {error ? (
        <p className="mb-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {locked ? (
        <p className="mb-2 text-sm text-muted" role="status" data-ke="composer-blocked">
          {lockedNote}
        </p>
      ) : null}
      {plusOpen && !locked ? menu : null}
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
      <div className="flex items-center gap-1 rounded-full bg-surface px-1.5 py-1 ring-1 ring-border">
        <button
          type="button"
          onClick={onPlus}
          disabled={locked}
          aria-expanded={plusOpen}
          aria-label={plusLabel}
          className="grid size-11 shrink-0 place-items-center rounded-full text-fg hover:bg-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <Plus className="size-5" aria-hidden />
        </button>
        <label htmlFor={inputId} className="sr-only">
          {placeholder}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={() => keepLatestInView()}
          placeholder={placeholder}
          autoComplete="off"
          autoCapitalize="sentences"
          autoCorrect="on"
          spellCheck
          inputMode="text"
          enterKeyHint="send"
          disabled={locked}
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none disabled:cursor-not-allowed"
        />
        <button
          type="submit"
          aria-label={sendLabel}
          disabled={locked || !value.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[#1E40AF] text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-40"
        >
          <ArrowUp className="size-5" aria-hidden />
        </button>
      </div>
    </form>
  );
}
