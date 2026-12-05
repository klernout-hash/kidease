import { useState } from "react";
import { Inbox } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { confirmSuccess } from "@/lib/success-confirm";
import { EmptyState } from "@/components/empty-state";
import { LeadKindChip, LeadStatusChip } from "@/components/lead-status-chip";
import { Button } from "@/components/ui/button";
import { BlockFamilyButton } from "@/components/block-user";
import { RowMoreMenu } from "@/components/row-more-menu";
import {
  RoomyAvatar,
  RoomyHeading,
  roomyCard,
  roomyLabel,
  roomyTextarea,
} from "@/components/desk-roomy";
import { updateLeadRequest } from "@/lib/server/lead-requests";
import type { LeadAction, LeadRequest } from "@/lib/lead-requests";
import { isOpenLeadStatus, nextLeadStatus } from "@/lib/lead-requests";
import { useCopy } from "@/lib/use-copy";
import { intlLocale } from "@/lib/languages";

export function DaycareLeadInbox({
  items,
  onChanged,
  canWrite = true,
  part = "all",
}: {
  items: LeadRequest[];
  onChanged: () => void;
  canWrite?: boolean;
  /** "open" is the inbox, "later" is the Updated list (the desk puts it at the bottom), "all" is both. */
  part?: "all" | "open" | "later";
}) {
  const { t, locale } = useCopy();
  const waiting = items.filter((row) => isOpenLeadStatus(row.status));
  const later = items.filter((row) => !isOpenLeadStatus(row.status));

  const fr = locale === "fr";
  const laterBlock = later.length ? (
    <section className="space-y-4" data-ke="lead-inbox-later">
      <RoomyHeading
        title={t("leadInboxLater")}
        count={fr ? `${later.length} avant` : `${later.length} earlier`}
      />
      <LeadInboxList items={later} empty="" onChanged={onChanged} locale={locale} canAct={canWrite} />
    </section>
  ) : null;
  if (part === "later") return laterBlock;
  return (
    <>
      <section className="space-y-4" data-ke="lead-inbox">
        <RoomyHeading
          title={t("leadInbox")}
          count={
            waiting.length
              ? fr
                ? `${waiting.length} en attente`
                : `${waiting.length} waiting`
              : undefined
          }
          hint={t("leadInboxLead")}
        />
        <LeadInboxList
          items={waiting}
          empty={items.length === 0 ? t("providerRequestsEmpty") : ""}
          onChanged={onChanged}
          locale={locale}
          canAct={canWrite}
        />
      </section>
      {part === "all" ? laterBlock : null}
    </>
  );
}

function LeadInboxList({
  items,
  empty,
  onChanged,
  locale,
  canAct,
}: {
  items: LeadRequest[];
  empty: string;
  onChanged: () => void;
  locale: string;
  canAct: boolean;
}) {
  const { t } = useCopy();
  if (!items.length) {
    return empty ? (
      <EmptyState
        icon={Inbox}
        title={empty}
        body={t("providerRequestsEmptyLead")}
      />
    ) : null;
  }
  return (
    <ul className="space-y-4">
      {items.map((lead) => (
        <li key={lead.id} className={roomyCard} data-ke="lead-card">
          <div className="flex items-start gap-3.5">
            <RoomyAvatar name={lead.parentName} />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-base font-bold leading-[22px]">
                    {lead.parentName || t("parentLabel")}
                  </p>
                  <Link
                    to="/daycare/$slug"
                    params={{ slug: lead.daycareSlug }}
                    className="block text-sm leading-[21px] text-muted hover:underline"
                  >
                    {lead.daycareName}
                  </Link>
                </div>
                {lead.conversationId ? (
                  <Button size="sm" variant="secondary" asChild className="shrink-0">
                    <Link to="/inbox/$id" params={{ id: lead.conversationId }}>
                      {t("openChat")}
                    </Link>
                  </Button>
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <LeadKindChip kind={lead.kind} />
                <LeadStatusChip status={lead.status} />
              </div>
            </div>
          </div>
          {lead.message ? (
            <div className="mt-3.5 rounded-2xl bg-bg px-4 py-3 text-sm leading-[22px]">
              <span className="block text-xs font-semibold text-subtle">{t("leadParentNote")}</span>
              {lead.message}
            </div>
          ) : null}
          {lead.replyNote ? (
            <div className="mt-3 rounded-2xl bg-soft px-4 py-3 text-sm leading-[22px]">
              <span className="block text-xs font-semibold text-subtle">
                {t("leadCentreReply")}
              </span>
              {lead.replyNote}
            </div>
          ) : null}
          <p className="mt-2.5 text-xs text-subtle">
            {new Date(lead.createdAt).toLocaleString(intlLocale(locale), {
              dateStyle: "medium",
            })}
            {lead.parentPhone ? ` · ${lead.parentPhone}` : ""}
          </p>
          {canAct ? <LeadActions lead={lead} onChanged={onChanged} /> : null}
        </li>
      ))}
    </ul>
  );
}

function LeadActions({ lead, onChanged }: { lead: LeadRequest; onChanged: () => void }) {
  const { t, locale } = useCopy();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<LeadAction | null>(null);
  const actions = (["confirm", "decline", "answered"] as const).filter((action) =>
    nextLeadStatus(lead.status, action),
  );

  async function decide(action: LeadAction) {
    setBusy(action);
    try {
      const saved = await updateLeadRequest({ data: { leadId: lead.id, action, note: note.trim() || undefined } });
      confirmSuccess({ variant: "toast", title: saved?.emailed ? t("leadUpdated") : t("requestUpdatedToast") });
      setNote("");
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("tourRespondFailed"));
    } finally {
      setBusy(null);
    }
  }

  if (!actions.length) {
    return lead.userId ? (
      <div className="mt-3 flex justify-end">
        <RowMoreMenu label={locale === "fr" ? "Plus d’options" : "More options"}>
          <BlockFamilyButton
            parentUserId={lead.userId}
            daycareId={lead.daycareId}
            appearance="menu"
          />
        </RowMoreMenu>
      </div>
    ) : null;
  }
  return (
    <div className="mt-4 border-t border-border pt-4">
      <label className={roomyLabel}>
        {t("leadReplyNote")}
        <textarea
          rows={2}
          className={`${roomyTextarea} mt-1.5 font-normal`}
          placeholder={t("leadReplyNotePh")}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="mt-3.5 flex flex-wrap items-center gap-2.5 max-md:grid max-md:grid-cols-[1fr_1fr_auto]">
        {actions.includes("confirm") ? (
          <Button
            size="md"
            className="max-md:col-span-3"
            disabled={busy !== null}
            onClick={() => void decide("confirm")}
          >
            {busy === "confirm" ? t("loading") : t("leadConfirm")}
          </Button>
        ) : null}
        {actions.includes("answered") ? (
          <Button
            size="md"
            variant="secondary"
            disabled={busy !== null}
            onClick={() => void decide("answered")}
          >
            {busy === "answered" ? t("loading") : t("leadAnswered")}
          </Button>
        ) : null}
        {actions.includes("decline") ? (
          <Button
            size="md"
            variant="outline"
            disabled={busy !== null}
            onClick={() => void decide("decline")}
          >
            {busy === "decline" ? t("loading") : t("leadDecline")}
          </Button>
        ) : null}
        {lead.userId ? (
          <RowMoreMenu label={locale === "fr" ? "Plus d’options" : "More options"}>
            <BlockFamilyButton
              parentUserId={lead.userId}
              daycareId={lead.daycareId}
              appearance="menu"
            />
          </RowMoreMenu>
        ) : null}
      </div>
    </div>
  );
}
