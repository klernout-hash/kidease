import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { confirmAction, confirmSuccess } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { pipelineCopy } from "@/lib/pipeline-copy";
import { tourVisitPast } from "@/lib/pipeline-features";
import { cancelTourRequest, proposeTourTime, respondTourRequest, advanceTourRequest, tourPipelineFlag } from "@/lib/server/tours";
import { localePath } from "@/lib/locale-path";
import { listCentreTourWindows } from "@/lib/server/tour-calendar";
import { formatPreferredTimes } from "@/lib/threads";
import { PipelineBadge } from "@/components/pipeline-badge";
import { BlockFamilyButton } from "@/components/block-user";
import { RowMoreMenu } from "@/components/row-more-menu";
import { RoomyAvatar, roomyCard, roomyTextarea } from "@/components/desk-roomy";
import { useCopy } from "@/lib/use-copy";
import { apiErrorMessage } from "@/lib/api-error-copy";
import { RuntimePaused } from "@/components/runtime-paused";
import { useRuntimeSwitches } from "@/lib/use-runtime-switches";
import { canCancelTour, canProposeTourTime, declineReasonValid } from "@/lib/tour-hold";
import { formatTourSlotRange, type PublicTourSlot } from "@/lib/tour-calendar";
import type { TourRequest, TourStatus } from "@/lib/types";
import { admissionJourney } from "@/lib/admission-journey";
import { TourAddToCalendar } from "@/components/tour-add-to-calendar";

export function TourStatusPill({ status }: { status: TourStatus }) {
  return <PipelineBadge tourStatus={status} />;
}

export function TourCard({
  tour,
  canRespond,
  onChanged,
  timeZone,
  roomy = false,
}: {
  tour: TourRequest;
  canRespond?: boolean;
  onChanged?: () => void;
  /** Centre time zone for "Add to calendar". */
  timeZone?: string | null;
  /** The Requests desk: avatar header, roomy card, styled reply box, Block under the ⋯ button. */
  roomy?: boolean;
}) {
  const { t, locale } = useCopy();
  const bs = roomy ? "md" : "sm";
  const tourBooking = useRuntimeSwitches().tourBooking;
  const loc = locale === "fr" ? "fr" : "en";
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [slots, setSlots] = useState<PublicTourSlot[]>([]);
  const [windowId, setWindowId] = useState("");
  const [proposeOpen, setProposeOpen] = useState(false);
  const [noShowOn, setNoShowOn] = useState(false);

  useEffect(() => {
    void tourPipelineFlag()
      .then((on) => setNoShowOn(Boolean(on)))
      .catch(() => setNoShowOn(false));
  }, []);

  const showPropose = Boolean(canRespond && canProposeTourTime(tour.status));

  useEffect(() => {
    if (!showPropose) return;
    let live = true;
    void listCentreTourWindows({ data: { daycareId: tour.daycareId } })
      .then((res) => {
        if (!live) return;
        setSlots(res.slots.filter((slot) => slot.id !== tour.windowId && slot.remaining > 0 && slot.inventory !== "blocked"));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [showPropose, tour.daycareId, tour.windowId]);

  async function respond(status: "accepted" | "declined") {
    if (status === "declined" && !declineReasonValid(note)) {
      toast.error(t("tourDeclineNeedReason"));
      return;
    }
    setBusy(status);
    try {
      await respondTourRequest({ data: { tourId: tour.id, status, note: note.trim() || undefined } });
      confirmAction(t, status === "accepted" ? "tourAccepted" : "tourDeclined");
      onChanged?.();
    } catch (err) {
      toast.error(apiErrorMessage(err, locale, t("tourRespondFailed")));
    } finally {
      setBusy(null);
    }
  }

  async function advance(status: "completed" | "enrolled" | "lost" | "no_show") {
    setBusy(status);
    try {
      await advanceTourRequest({ data: { tourId: tour.id, status, note: note.trim() || undefined } });
      confirmSuccess({
        variant: "toast",
        title:
          status === "completed"
            ? t("pipelineCompleted")
            : status === "enrolled"
              ? t("pipelineEnrolled")
              : status === "no_show"
                ? loc === "fr"
                  ? "Absent à la visite"
                  : "No-show"
                : t("pipelineLost"),
      });
      onChanged?.();
    } catch (err) {
      toast.error(apiErrorMessage(err, locale, t("tourRespondFailed")));
    } finally {
      setBusy(null);
    }
  }

  async function propose() {
    if (!windowId) {
      toast.error(t("tourProposeNeedSlot"));
      return;
    }
    setBusy("propose");
    try {
      await proposeTourTime({ data: { tourId: tour.id, windowId, note: note.trim() || undefined } });
      confirmSuccess({ variant: "toast", title: t("tourProposed") });
      setProposeOpen(false);
      setWindowId("");
      onChanged?.();
    } catch (err) {
      toast.error(apiErrorMessage(err, locale, t("tourRespondFailed")));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setBusy("cancel");
    try {
      await cancelTourRequest({ data: { tourId: tour.id, note: note.trim() || undefined } });
      confirmSuccess({ variant: "toast", title: t("tourCancelled") });
      onChanged?.();
    } catch (err) {
      toast.error(apiErrorMessage(err, locale, t("tourRespondFailed")));
    } finally {
      setBusy(null);
    }
  }

  const admissionLine = admissionJourney({ tourStatus: tour.status }).copyKey;
  return (
    <div
      className={roomy ? roomyCard : "rounded-xl bg-surface p-4 ring-1 ring-border"}
      id={`tour-${tour.id}`}
      data-ke={roomy ? "tour-card" : undefined}
    >
      {roomy ? (
        <div className="flex items-start gap-3.5">
          <RoomyAvatar name={tour.parentName} />
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold leading-[22px]">
              {tour.parentName ? `${tour.parentName}` : t("parentLabel")}
              {tour.childName ? ` · ${tour.childName}` : ""}
            </p>
            <p className="text-sm leading-[21px] text-muted">
              {formatPreferredTimes(tour.preferredTimes, locale)} · {tour.daycareName}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-[#fff3d6] px-2.5 py-0.5 text-[11px] font-semibold text-warn">
                {tour.status === "pending" ? t("tourSoftHold") : t("tourRequest")}
              </span>
              <TourStatusPill status={tour.status} />
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-subtle">
              {tour.status === "pending" ? t("tourSoftHold") : t("tourRequest")}
            </p>
            <p className="mt-1 font-medium">
              {tour.parentName ? `${tour.parentName}` : t("parentLabel")}
              {tour.childName ? ` · ${tour.childName}` : ""}
            </p>
            <p className="mt-1 text-sm text-muted">
              {tour.daycareName} · {formatPreferredTimes(tour.preferredTimes, locale)}
            </p>
          </div>
          <TourStatusPill status={tour.status} />
        </div>
      )}
      {admissionLine ? (
        <p className="mt-2 text-sm" data-ke="admission-step">
          {t(admissionLine)}
        </p>
      ) : null}
      {tour.parentNote ? <p className="mt-2 text-sm text-muted">{tour.parentNote}</p> : null}
      {canRespond && tour.parentUserId && !roomy ? (
        <BlockFamilyButton parentUserId={tour.parentUserId} daycareId={tour.daycareId} />
      ) : null}
      {tour.centreNote ? (
        <p className="mt-2 text-sm text-muted">
          {t("tourCentreNote")}: {tour.centreNote}
        </p>
      ) : null}
      {canRespond && !tourBooking ? <RuntimePaused id="tourBooking" compact /> : null}
      {tourBooking &&
      canRespond &&
      (tour.status === "pending" || tour.status === "accepted" || tour.status === "completed") ? (
        <div className={roomy ? "mt-4 space-y-3 border-t border-border pt-4" : "mt-3 space-y-2"}>
          <textarea
            rows={2}
            placeholder={tour.status === "pending" ? t("tourDeclineReason") : t("tourRespondNote")}
            className={
              roomy
                ? roomyTextarea
                : "w-full rounded-md border border-border bg-bg px-3 py-2 text-sm"
            }
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          {proposeOpen ? (
            <div
              className={
                roomy
                  ? "space-y-2 rounded-2xl bg-bg p-4 ring-1 ring-border"
                  : "space-y-2 rounded-md bg-bg p-3 ring-1 ring-border"
              }
            >
              {slots.length === 0 ? (
                <p className="text-sm text-muted">{t("tourTimesNoneOpen")}</p>
              ) : (
                <label className="block text-sm">
                  {t("todayProposeTime")}
                  <select
                    className={
                      roomy
                        ? "ke-input mt-1.5"
                        : "mt-1 h-11 w-full rounded-md border border-border bg-surface px-3"
                    }
                    value={windowId}
                    onChange={(e) => setWindowId(e.target.value)}
                  >
                    <option value="">{t("tourTimesPickSlot")}</option>
                    {slots.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {formatTourSlotRange(slot, loc)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  size={bs}
                  disabled={busy !== null || !windowId}
                  onClick={() => void propose()}
                >
                  {busy === "propose" ? t("loading") : t("todayProposeTime")}
                </Button>
                <Button
                  size={bs}
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => setProposeOpen(false)}
                >
                  {t("cancel")}
                </Button>
              </div>
            </div>
          ) : null}
          <div className={roomy ? "flex flex-wrap items-center gap-2.5" : "flex flex-wrap gap-2"}>
            {tour.status === "pending" ? (
              <>
                <Button
                  size={bs}
                  className={roomy ? "max-md:w-full" : undefined}
                  disabled={busy !== null}
                  onClick={() => void respond("accepted")}
                >
                  {busy === "accepted" ? t("loading") : t("acceptTour")}
                </Button>
                <Button
                  size={bs}
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => setProposeOpen(true)}
                >
                  {t("todayProposeTime")}
                </Button>
                <Button
                  size={bs}
                  variant={roomy ? "outline" : "secondary"}
                  disabled={busy !== null}
                  onClick={() => void respond("declined")}
                >
                  {busy === "declined" ? t("loading") : t("declineTour")}
                </Button>
              </>
            ) : null}
            {tour.status === "accepted" ? (
              <>
                <Button
                  size={bs}
                  disabled={busy !== null}
                  onClick={() => void advance("completed")}
                >
                  {busy === "completed"
                    ? t("loading")
                    : tourVisitPast(tour.preferredTimes, Date.now())
                      ? pipelineCopy(loc).attended
                      : t("markTourCompleted")}
                </Button>
                <Button
                  size={bs}
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => setProposeOpen(true)}
                >
                  {t("todayProposeTime")}
                </Button>
                <Button
                  size={bs}
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => void cancel()}
                >
                  {busy === "cancel" ? t("loading") : t("cancelTour")}
                </Button>
                <Button
                  size={bs}
                  variant="ghost"
                  disabled={busy !== null}
                  onClick={() => void advance("lost")}
                >
                  {busy === "lost" ? t("loading") : t("markTourLost")}
                </Button>
                {noShowOn || tourVisitPast(tour.preferredTimes, Date.now()) ? (
                  <Button
                    size={bs}
                    variant="ghost"
                    disabled={busy !== null}
                    onClick={() => void advance("no_show")}
                  >
                    {busy === "no_show" ? t("loading") : loc === "fr" ? "Absent" : "No-show"}
                  </Button>
                ) : null}
                <Link
                  to={localePath("/help", locale)}
                  className="inline-flex min-h-11 min-w-11 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {loc === "fr" ? "Aide" : "Help"}
                </Link>
              </>
            ) : null}
            {tour.status === "completed" ? (
              <>
                <Button size={bs} disabled={busy !== null} onClick={() => void advance("enrolled")}>
                  {busy === "enrolled" ? t("loading") : t("markTourEnrolled")}
                </Button>
                <Button
                  size={bs}
                  variant="secondary"
                  disabled={busy !== null}
                  onClick={() => void advance("lost")}
                >
                  {busy === "lost" ? t("loading") : t("markTourLost")}
                </Button>
              </>
            ) : null}
            <Button size={bs} variant="ghost" asChild>
              <Link
                to="/inbox/$id"
                params={{ id: tour.conversationId }}
                search={{ view: "centre", tour: tour.id }}
              >
                {t("openChat")}
              </Link>
            </Button>
            {roomy && tour.parentUserId ? (
              <RowMoreMenu label={loc === "fr" ? "Plus d’options" : "More options"}>
                <BlockFamilyButton
                  parentUserId={tour.parentUserId}
                  daycareId={tour.daycareId}
                  appearance="menu"
                />
              </RowMoreMenu>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {!canRespond && tour.status === "accepted" ? (
            <Button size={bs} disabled={busy !== null} onClick={() => void advance("completed")}>
              {busy === "completed" ? t("loading") : t("markTourCompleted")}
            </Button>
          ) : null}
          {!canRespond && canCancelTour(tour.status) ? (
            <Button
              size={bs}
              variant="secondary"
              disabled={busy !== null}
              onClick={() => void cancel()}
            >
              {busy === "cancel" ? t("loading") : t("cancelTour")}
            </Button>
          ) : null}
          {tour.conversationId ? (
            <Button size={bs} variant="secondary" asChild>
              <Link to="/inbox/$id" params={{ id: tour.conversationId }}>
                {t("openChat")}
              </Link>
            </Button>
          ) : null}
          {tour.status === "accepted" && !canRespond ? (
            <Button size={bs} asChild>
              <Link to="/book/$slug" params={{ slug: tour.daycareSlug }}>
                {t("book")}
              </Link>
            </Button>
          ) : null}
        </div>
      )}
      <TourAddToCalendar tour={tour} timeZone={timeZone} />
    </div>
  );
}
