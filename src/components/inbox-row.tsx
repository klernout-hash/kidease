import { useCallback, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Archive, Inbox, Mail, MessageSquare, Star } from "lucide-react";
import { toast } from "sonner";
import { ActionSheet, type SheetAction } from "@/components/action-sheet";
import { nativeFeelCopy } from "@/lib/native-feel-copy";
import { setConversationUserState } from "@/lib/server/conversation-state";
import { useLongPress } from "@/lib/use-long-press";
import { isOrphanInboxId } from "@/lib/desk-features";
import { chatBodyWithoutSmsFooter } from "@/lib/sms-copy";
import { maskInboxPreview } from "@/lib/inbox-secrets";
import { nextInboxAction } from "@/lib/engagement";
import {
  inboxStatusLine,
  inboxTimeLabel,
  lastMessageFromViewer,
  participantInitials,
  rowTitle,
  withYouPrefix,
  type InboxListRow,
} from "@/lib/inbox-thread-ui";
import { inboxThreadTo } from "@/lib/desk-nav";
import { inboxSearch, type InboxView } from "@/lib/inbox-view";
import { useCopy } from "@/lib/use-copy";
import { useViewerTimeZone } from "@/lib/time-zone-sync";
import { cn } from "@/lib/utils";
import type { CentreInboxThread } from "@/lib/inbox-stages";

export function InboxMessageRow({
  row,
  view,
  selected = false,
  now = new Date(),
  onChanged,
}: {
  row: CentreInboxThread | InboxListRow;
  view: InboxView;
  selected?: boolean;
  now?: Date;
  /** Called after a long-press action (unread, star, archive) so the list can reload. */
  onChanged?: () => void;
}) {
  const { t, locale } = useCopy();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const feel = nativeFeelCopy(locale);
  const [menuOpen, setMenuOpen] = useState(false);
  const openMenu = useCallback(() => setMenuOpen(true), []);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const press = useLongPress(openMenu, !isOrphanInboxId(row.id));
  const viewerIsParent = view !== "centre";
  const viewerZone = useViewerTimeZone();
  const centre = ("centreName" in row && row.centreName) || (viewerIsParent ? row.daycareName : "");
  const title = rowTitle({
    viewerIsParent,
    memberNames: "memberNames" in row ? row.memberNames : null,
    centreName: centre,
    parentName: row.parentName,
  }) || centre || row.daycareName;
  const fromYou = lastMessageFromViewer(viewerIsParent, "lastSender" in row ? row.lastSender : null);
  const preview = withYouPrefix(
    fromYou,
    maskInboxPreview(chatBodyWithoutSmsFooter(("preview" in row && row.preview) || ("lastBody" in row ? row.lastBody : "") || "")),
    t("inboxYouPrefix"),
  );
  const status = inboxStatusLine({ status: row.status, tourStatus: "tourStatus" in row ? row.tourStatus : null });
  const next = nextInboxAction({
    unread: row.unread,
    viewerIsParent,
    providerReplied: "providerReplied" in row ? Boolean(row.providerReplied) : !row.unread && !viewerIsParent,
    tourStatus: "tourStatus" in row ? row.tourStatus : null,
    bookingStatus: row.status,
  });
  const nextKey =
    next === "reply"
      ? "inboxNextReply"
      : next === "tour"
        ? viewerIsParent
          ? "inboxNextTourParent"
          : "inboxNextTour"
        : next === "follow_up"
          ? "inboxNextFollow"
          : next === "waitlist"
            ? "inboxNextWaitlist"
            : null;
  // Parents see their own clock; the daycare side keeps the centre's zone.
  const when = inboxTimeLabel("lastAt" in row ? row.lastAt : "", now, locale, (viewerIsParent && viewerZone) || undefined);
  const avatarName = viewerIsParent ? title : "parentName" in row ? row.parentName : title;
  const starred = "starred" in row && Boolean(row.starred);
  const archived = Boolean(row.archived);

  async function act(action: "unread" | "star" | "archive") {
    try {
      const res = await setConversationUserState({ data: { conversationId: row.id, action } });
      if (!res.ok) {
        toast.error(t("threadLoadFailed"));
        return;
      }
      if (action === "unread") toast.success(t("inboxMarkedUnread"));
      if (action === "star") toast.success(res.starred ? t("inboxStarred") : t("inboxUnstarred"));
      if (action === "archive") toast.success(res.archived ? t("inboxArchived") : t("inboxUnarchived"));
      onChanged?.();
    } catch {
      toast.error(t("threadLoadFailed"));
    }
  }

  const actions: SheetAction[] = [
    {
      id: "open",
      label: feel.rowOpen,
      icon: <MessageSquare className="size-5" />,
      onSelect: () => void navigate({ to: inboxThreadTo(pathname), params: { id: row.id }, search: inboxSearch(view) }),
    },
    ...(row.unread ? [] : [{ id: "unread", label: feel.rowMarkUnread, icon: <Mail className="size-5" />, onSelect: () => void act("unread") }]),
    { id: "star", label: starred ? feel.rowUnstar : feel.rowStar, icon: <Star className="size-5" />, onSelect: () => void act("star") },
    {
      id: "archive",
      label: archived ? feel.rowUnarchive : feel.rowArchive,
      icon: archived ? <Inbox className="size-5" /> : <Archive className="size-5" />,
      onSelect: () => void act("archive"),
    },
  ];

  return (
    <>
    <Link
      to={inboxThreadTo(pathname)}
      params={{ id: row.id }}
      search={inboxSearch(view)}
      data-ke="inbox-row"
      aria-current={selected ? "page" : undefined}
      {...press}
      className={cn(
        "flex min-h-11 items-start gap-3 px-3 py-3 hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
        selected && "bg-bg",
      )}
    >
      <span className="ke-avatar grid size-12 shrink-0 place-items-center rounded-full bg-surface-2 text-sm font-semibold text-fg" aria-hidden>
        {participantInitials(avatarName || title)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={cn("truncate text-[15px]", row.unread ? "font-semibold text-fg" : "font-medium text-fg")}>{title}</span>
          {row.unread ? <span className="size-2 shrink-0 rounded-full bg-primary" aria-label={t("inboxFilterUnread")} /> : null}
          {"starred" in row && row.starred ? <span className="text-xs text-primary" aria-label={t("inboxStar")}>★</span> : null}
          <span className="ms-auto shrink-0 text-xs text-subtle">{when}</span>
        </span>
        <span className={cn("mt-0.5 block truncate text-sm", row.unread ? "text-fg" : "text-muted")}>
          {preview || t("inboxNoMessagesYet")}
        </span>
        {nextKey ? <span className="mt-1 block text-sm font-medium text-primary" data-ke="inbox-next">{t(nextKey)}</span> : null}
        {status ? (
          <span className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-muted">
            <span className={cn("size-2 shrink-0 rounded-full", status.dot === "ok" ? "bg-ok" : "bg-warn")} aria-hidden />
            <span className="truncate">
              {t(status.key)}
              {centre ? ` · ${centre}` : ""}
            </span>
          </span>
        ) : centre && !viewerIsParent ? (
          <span className="mt-1 block truncate text-sm text-muted">{centre}</span>
        ) : null}
      </span>
    </Link>
    <ActionSheet open={menuOpen} title={title} actions={actions} cancelLabel={t("cancel")} onClose={closeMenu} />
    </>
  );
}
