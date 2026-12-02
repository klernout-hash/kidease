import { useEffect, useRef, useState } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import { Link } from "@tanstack/react-router";
import { useSuccessConfirm } from "@/components/use-success-confirm";
import { CustodyCheckoutAlert } from "@/components/phase6-desk";
import { FirstRunExample } from "@/components/first-run";
import { Button } from "@/components/ui/button";
import { attendanceCopy, initialsFor, type AttendanceStatus } from "@/lib/attendance-handoff";
import { groupCheckHistory } from "@/lib/check-history";
import { featureCopy } from "@/lib/flagged-feature-copy";
import { localePath } from "@/lib/locale-path";
import { centreClockLabel } from "@/lib/parent-arrival";
import {
  cancelMyChildAbsence,
  correctChildCheck,
  listDoorRoster,
  listMyCheckHistory,
  listMyChildAttendance,
  reportMyChildAbsence,
  recordChildCheck,
} from "@/lib/server/child-checkin";
import type { Locale } from "@/lib/types";
import { useCentreWrite } from "@/lib/use-centre-write";
import { useCopy } from "@/lib/use-copy";
import { sendOrQueue } from "@/lib/offline-client";
import { hapticLight } from "@/lib/native";

/** Short labels for the parent absence report on both desks. */
function absenceWords(locale: Locale) {
  const fr = locale === "fr";
  return {
    title: fr ? "Absences signalées par les parents aujourd’hui" : "Parent absence reports today",
    badge: (status: string) =>
      fr
        ? `Avis du parent : ${status === "sick" ? "malade" : status === "vacation" ? "en vacances" : "absent(e)"}`
        : `Parent report: ${status === "sick" ? "sick" : status === "vacation" ? "on vacation" : "away"}`,
    undo: fr ? "Annuler l’absence" : "Cancel absence",
    undone: fr ? "Absence annulée. Le centre est avisé." : "Absence cancelled. The centre has been told.",
  };
}

function when(iso: string, locale: Locale, timeZone?: string | null) {
  return centreClockLabel(iso, locale === "fr" ? "fr" : "en", timeZone || "America/Winnipeg");
}

function statusWord(status: AttendanceStatus, copy: ReturnType<typeof attendanceCopy>) {
  if (status === "here") return copy.here;
  if (status === "picked_up") return copy.pickedUp;
  return copy.expected;
}

export function ChildCheckinDesk() {
  const { locale, t } = useCopy();
  const canCheck = useCentreWrite("check_in");
  const { celebrate } = useSuccessConfirm();
  const legacy = featureCopy(locale);
  const copy = attendanceCopy(locale);
  const [desk, setDesk] = useState<Awaited<ReturnType<typeof listDoorRoster>> | null>(null);
  const [pickup, setPickup] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");

  function load() {
    return listDoorRoster()
      .then(setDesk)
      .catch(() => setDesk({ enabled: false, children: [], events: [], headcount: 0, canCorrect: false, absences: [] }));
  }

  useEffect(() => {
    void load();
  }, []);
  const absenceCopy = absenceWords(locale);
  if (desk && !desk.enabled && "absences" in desk && desk.absences.length) {
    return (
      <section className="mt-8 w-full max-w-3xl" data-ke="centre-parent-absences">
        <h2 className="font-display text-2xl">{absenceCopy.title}</h2>
        <ul className="mt-3 space-y-2">
          {desk.absences.map((row) => (
            <li key={row.bookingId} className="rounded-xl bg-surface p-3 ring-1 ring-border text-sm">
              <span className="font-semibold">{row.childName}</span> · {row.daycareName} · {absenceCopy.badge(row.status)}
            </li>
          ))}
        </ul>
      </section>
    );
  }
  if (!desk?.enabled) return null;

  return (
    <section className="mt-8 w-full max-w-3xl" data-ke="child-checkin" data-tour="provider-attendance-roster">
      <h2 className="font-display text-[clamp(1.6rem,4vw,2rem)]">{legacy.checkTitle}</h2>
      <p className="mt-2 max-w-prose text-base leading-7 text-muted">{copy.lead}</p>
      <p className="mt-3 text-lg font-semibold tabular-nums" data-ke="attendance-headcount">
        {copy.headcount.replace("{count}", String(desk.headcount))}
      </p>
      <p className="mt-1 text-sm text-muted">{copy.noPhoto}</p>
      <p className="mt-2 max-w-prose text-sm text-muted" data-ke="attendance-code-later">
        {copy.codeLater}
      </p>
      {desk.children.length === 0 ? <FirstRunExample id="provider-attendance" /> : null}
      {desk.children.length ? (
        <ul className="mt-4 space-y-4">
          {desk.children.map((child) => (
            <li key={child.bookingId} className="rounded-2xl bg-surface p-4 ring-1 ring-border" data-ke="attendance-child">
              <div className="flex items-center gap-4">
                <span
                  className="grid size-20 shrink-0 place-items-center rounded-2xl bg-surface-2 text-2xl font-semibold text-fg"
                  aria-hidden
                >
                  {initialsFor(child.childName)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xl font-semibold leading-7">{child.childName}</p>
                  {child.demo ? <p className="text-sm text-muted">{copy.demo}</p> : null}
                  <p className="text-base leading-6 text-muted">{child.daycareName}</p>
                  <p className="mt-1 text-base font-medium" data-ke="attendance-status">
                    {statusWord(child.status, copy)}
                  </p>
                  {"parentReport" in child && child.parentReport ? (
                    <p className="mt-1 inline-flex rounded-full bg-surface-2 px-3 py-1 text-sm font-medium ring-1 ring-border" data-ke="centre-parent-absence">
                      {absenceCopy.badge(child.parentReport)}
                    </p>
                  ) : null}
                </div>
              </div>
              {child.next === "check_out" && child.pickups.length ? (
                <label className="mt-4 block text-sm">
                  {copy.pickup}
                  <select
                    className="mt-1 block w-full min-h-11 rounded-lg bg-surface px-3 ring-1 ring-border"
                    value={pickup[child.bookingId] || ""}
                    onChange={(event) => setPickup((cur) => ({ ...cur, [child.bookingId]: event.target.value }))}
                  >
                    <option value="">{copy.pickup}</option>
                    {child.pickups.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                  <CustodyCheckoutAlert locale={locale === "fr" ? "fr" : "en"} />
                  {(() => {
                    const chosen = (child.pickupDetails || []).find((person) => person.name === pickup[child.bookingId]);
                    if (!chosen || (!chosen.note && !chosen.restricted)) return null;
                    return (
                      <p className="mt-2 text-sm text-danger" data-ke="pickup-restriction">
                        {chosen.restricted ? (locale === "fr" ? "Non autorisé. " : "Not authorized. ") : ""}
                        {chosen.note}
                      </p>
                    );
                  })()}
                </label>
              ) : null}
              {canCheck ? <Button
                type="button"
                className="mt-4 min-h-11 w-full touch-manipulation sm:w-auto"
                disabled={busy === child.bookingId}
                onClick={() => {
                  setBusy(child.bookingId);
                  void sendOrQueue(
                    "check",
                    { bookingId: child.bookingId, action: child.next, pickupName: pickup[child.bookingId] || "" },
                    (data) => recordChildCheck({ data: data as never }),
                  )
                    .then((sent) => {
                      // FEATURE_OFFLINE_QUEUE: offline taps wait on the device and keep their time.
                      if (sent.queued) {
                        setMessage(t("offlineQueued"));
                        return;
                      }
                      const result = sent.result;
                      if (!result.ok) {
                        setMessage("error" in result ? result.error : legacy.checkEmpty);
                        return;
                      }
                      void hapticLight();
                      setMessage(
                        result.duplicate
                          ? copy.already
                          : result.notice === "held"
                            ? `${copy.saved} ${copy.held}`
                            : result.notice === "waiting"
                              ? copy.queued
                              : copy.saved,
                      );
                      celebrate();
                      return load();
                    })
                    .catch(() => setMessage(legacy.checkEmpty))
                    .finally(() => setBusy(""));
                }}
              >
                {child.next === "check_in" ? copy.checkIn : copy.checkOut}
              </Button> : null}
              {canCheck && desk.canCorrect ? (
                <form
                  className="mt-3"
                  data-ke="attendance-correct"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const next = child.status === "here" ? "check_out" : "check_in";
                    setBusy(child.bookingId);
                    void correctChildCheck({
                      data: { bookingId: child.bookingId, action: next, reason: reason[child.bookingId] || "" },
                    })
                      .then((result) => {
                        setMessage(result.ok ? copy.saved : "error" in result ? result.error : legacy.checkEmpty);
                        if (result.ok) return load();
                      })
                      .catch(() => setMessage(legacy.checkEmpty))
                      .finally(() => setBusy(""));
                  }}
                >
                  <label className="block text-sm">
                    {copy.reason}
                    <input
                      value={reason[child.bookingId] || ""}
                      onChange={(event) => setReason((cur) => ({ ...cur, [child.bookingId]: event.target.value }))}
                      className="mt-1 block w-full min-h-11 rounded-lg bg-surface px-3 ring-1 ring-border"
                    />
                  </label>
                  <Button type="submit" variant="outline" className="mt-2 min-h-11 touch-manipulation">
                    {copy.correct}
                  </Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">{legacy.checkEmpty}</p>
      )}
      {message ? (
        <p className="mt-3 text-sm" role="status" data-ke="attendance-notice">
          {message}
        </p>
      ) : null}
      <Link to={localePath("/help", locale)} className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary">
        {legacy.help}
      </Link>
    </section>
  );
}

export function AttendanceSamples({ locale }: { locale: "en" | "fr" }) {
  const copy = attendanceCopy(locale);
  const samples = [
    { name: "DEMO Avery", centre: "DEMO QA Centre", status: "here" as const },
    { name: "DEMO Blair", centre: "DEMO QA Centre", status: "expected" as const },
    { name: "DEMO Casey", centre: "DEMO QA Centre", status: "picked_up" as const },
  ];
  return (
    <div data-ke="attendance-samples">
      <p className="text-sm font-medium text-muted">{copy.demo}</p>
      <section className="mt-4" data-ke="attendance-sample-staff">
        <h2 className="font-display text-[clamp(1.6rem,4vw,2rem)]">{copy.title}</h2>
        <p className="mt-2 max-w-prose text-base leading-7 text-muted">{copy.lead}</p>
        <p className="mt-3 text-lg font-semibold tabular-nums" data-ke="attendance-headcount">
          {copy.headcount.replace("{count}", "1")}
        </p>
        <p className="mt-1 text-sm text-muted">{copy.noPhoto}</p>
        <p className="mt-2 max-w-prose text-sm text-muted" data-ke="attendance-code-later">{copy.codeLater}</p>
        <ul className="mt-4 space-y-4">
          {samples.map((child) => (
            <li key={child.name} className="rounded-2xl bg-surface p-4 ring-1 ring-border" data-ke="attendance-child">
              <div className="flex items-center gap-4">
                <span className="grid size-20 shrink-0 place-items-center rounded-2xl bg-surface-2 text-2xl font-semibold" aria-hidden>
                  {initialsFor(child.name)}
                </span>
                <div>
                  <p className="text-xl font-semibold leading-7">{child.name}</p>
                  <p className="text-base text-muted">{child.centre}</p>
                  <p className="mt-1 text-base font-medium">{statusWord(child.status, copy)}</p>
                </div>
              </div>
              <button type="button" className="mt-4 inline-flex min-h-11 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-fg" disabled>
                {child.status === "here" ? copy.checkOut : copy.checkIn}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm" data-ke="attendance-notice">{copy.held}</p>
      </section>
      <section className="mt-8" data-ke="attendance-sample-parent">
        <h2 className="font-display text-2xl">{copy.parentTitle}</h2>
        <p className="mt-2 max-w-prose text-sm text-muted">{copy.parentLead}</p>
        <ul className="mt-4 space-y-4">
          {samples.map((child) => (
            <li key={child.name} className="rounded-2xl bg-surface p-4 ring-1 ring-border" data-ke="parent-attendance-child">
              <div className="flex items-center gap-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-surface-2 text-xl font-semibold" aria-hidden>
                  {initialsFor(child.name)}
                </span>
                <div>
                  <p className="text-lg font-semibold">{child.name}</p>
                  <p className="text-sm text-muted">{child.centre}</p>
                  <p className="mt-1 text-base font-medium">{statusWord(child.status, copy)}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function ChildCheckHistory() {
  const { locale, t } = useCopy();
  const legacy = featureCopy(locale);
  const copy = attendanceCopy(locale);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listMyChildAttendance>> | null>(null);
  const [past, setPast] = useState<Awaited<ReturnType<typeof listMyCheckHistory>> | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [draft, setDraft] = useState<{
    bookingId: string; childName: string; localDay: string; status: "absent" | "sick" | "vacation";
  } | null>(null);
  const absenceTrigger = useRef<HTMLButtonElement | null>(null);
  const submittingAbsence = useRef(false);
  const fr = locale === "fr";

  async function sendAbsence() {
    if (!draft || submittingAbsence.current) return;
    submittingAbsence.current = true;
    setBusy(draft.bookingId);
    setMessage("");
    setDraft(null);
    try {
      const result = await reportMyChildAbsence({ data: {
        bookingId: draft.bookingId, status: draft.status, localDay: draft.localDay, locale,
      } });
      if (result.ok) {
        setMessage(t("careParentReportSaved"));
        await listMyChildAttendance().then(setRows).catch(() => undefined);
      } else if ("code" in result && result.code === "date-changed") {
        setMessage(fr ? "La date du centre a changé. Vérifiez la nouvelle date et réessayez." : "The centre’s date changed. Check the new date and try again.");
        await listMyChildAttendance().then(setRows).catch(() => undefined);
      } else {
        setMessage(t("tourRespondFailed"));
      }
    } catch {
      setMessage(t("tourRespondFailed"));
    } finally {
      setBusy("");
      submittingAbsence.current = false;
    }
  }
  useEffect(() => {
    void listMyChildAttendance()
      .then(setRows)
      .catch(() => setRows({ enabled: false, children: [] }));
    void listMyCheckHistory()
      .then(setPast)
      .catch(() => setPast({ enabled: false, events: [] }));
  }, []);
  const pastDays = groupCheckHistory(past?.events ?? []);
  if (!rows || (!rows.enabled && !rows.children.length)) return null;
  return (
    <section className="mt-8 w-full" data-ke="child-check-history">
      <h2 className="font-display text-2xl">{rows.enabled ? copy.parentTitle : t("careParentNoticeTitle")}</h2>
      {rows.enabled ? <p className="mt-2 max-w-prose text-sm text-muted">{copy.parentLead}</p> : null}
      <p className="mt-1 text-sm text-muted">{copy.noPhoto}</p>
      {rows.children.length ? (
        <ul className="mt-4 space-y-4">
          {rows.children.map((child) => (
            <li key={child.bookingId} className="rounded-2xl bg-surface p-4 ring-1 ring-border" data-ke="parent-attendance-child">
              <div className="flex items-center gap-4">
                <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-surface-2 text-xl font-semibold" aria-hidden>
                  {initialsFor(child.childName)}
                </span>
                <div className="min-w-0 break-words">
                  <p className="text-lg font-semibold">{child.childName}</p>
                  {child.demo ? <p className="text-sm text-muted">{copy.demo}</p> : null}
                  <p className="text-sm text-muted">{child.daycareName}</p>
                  <p className="mt-1 text-sm text-muted" data-ke="attendance-date">
                    {t("careCentreDate")}: <time dateTime={child.localDay}>{child.localDay}</time> · {child.timeZone}
                  </p>
                  {rows.enabled ? <p className="mt-1 text-base font-medium" data-ke="parent-attendance-status">
                    {child.events.length ? statusWord(child.status, copy) : t("careNoArrivalConfirmed")}
                  </p> : null}
                  {child.lastUpdated ? (
                    <p className="mt-1 text-sm text-muted" data-ke="attendance-updater">
                      {t("careAttendanceUpdated")
                        .replace("{name}", child.lastUpdated.name || t("careCentreStaff"))
                        .replace("{time}", when(child.lastUpdated.at, locale, child.timeZone))}
                    </p>
                  ) : null}
                </div>
              </div>
              {rows.enabled && child.events.length ? (
                <details className="mt-3">
                  <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium text-primary">
                    {t("careAttendanceHistory")}
                  </summary>
                  <ul className="divide-y divide-border text-sm">
                    {child.events.map((event) => (
                      <li key={event.id} className="py-2">
                        {event.correction ? `${t("careAttendanceCorrection")}: ` : ""}
                        {event.action === "check_in" ? legacy.arrived : legacy.left} · {when(event.at, locale, event.timeZone || child.timeZone)}
                        {event.pickupName ? ` · ${event.pickupName}` : ""}
                        {event.reason ? ` · ${event.reason}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : rows.enabled ? (
                <p className="mt-3 text-sm text-muted">{legacy.checkNone}</p>
              ) : null}
              <div className="mt-3 border-t border-border pt-3" data-ke="parent-absence-notice">
                <h3 className="text-sm font-semibold">{t("careParentNoticeDay").replace("{date}", child.localDay)}</h3>
                <p className="mt-1 text-sm text-muted">{t("careParentNoticeLead")}</p>
                {/* Once the centre checks the child in, the parent's absence report is stale (B-org #44). */}
                {child.parentReport && !child.events.some((event) => event.action === "check_in") ? (
                  <p className="mt-2 text-sm" data-ke="parent-reported-absence">
                    {t("careParentReported").replace("{status}", t(child.parentReport === "sick" ? "careSick" : child.parentReport === "vacation" ? "careVacation" : "careAbsent"))}
                  </p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-2">
                  {(["absent", "sick", "vacation"] as const).map((status) => (
                    <Button
                      key={status}
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={Boolean(busy) || child.parentReport === status}
                      onClick={(event) => {
                        absenceTrigger.current = event.currentTarget;
                        setDraft({ bookingId: child.bookingId, childName: child.childName, localDay: child.localDay, status });
                      }}
                    >
                      {t(status === "sick" ? "careReportSick" : status === "vacation" ? "careReportVacation" : "careReportAbsent")}
                    </Button>
                  ))}
                  {child.parentReport ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      data-ke="parent-absence-undo"
                      disabled={Boolean(busy)}
                      onClick={() => {
                        setBusy(child.bookingId);
                        setMessage("");
                        void cancelMyChildAbsence({ data: { bookingId: child.bookingId, locale } })
                          .then(async (result) => {
                            setMessage(result.ok ? absenceWords(locale).undone : t("tourRespondFailed"));
                            if (result.ok) setRows(await listMyChildAttendance());
                          })
                          .catch(() => setMessage(t("tourRespondFailed")))
                          .finally(() => setBusy(""));
                      }}
                    >
                      {absenceWords(locale).undo}
                    </Button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-muted">{legacy.checkNone}</p>
      )}
      <AlertDialog.Root open={Boolean(draft)} onOpenChange={(open) => { if (!open) setDraft(null); }}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-fg/40" />
          <AlertDialog.Content
            className="ke-safe-x fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-2xl bg-surface [--ke-pad-x:1.25rem] pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-fg shadow-card sm:inset-x-auto sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:w-[min(30rem,calc(100%-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
            data-ke="parent-absence-confirm"
            onCloseAutoFocus={(event) => {
              if (absenceTrigger.current && !absenceTrigger.current.disabled) {
                event.preventDefault();
                absenceTrigger.current.focus();
              }
            }}
          >
            <AlertDialog.Title className="font-display text-xl">
              {fr ? "Confirmer l’avis d’absence" : "Confirm absence report"}
            </AlertDialog.Title>
            <AlertDialog.Description asChild>
              <div className="mt-2 space-y-2 text-sm text-muted">
                {draft ? (
                  <p>
                    <strong>{draft.childName}</strong> · <time dateTime={draft.localDay}>{draft.localDay}</time> ·{" "}
                    {t(draft.status === "sick" ? "careSick" : draft.status === "vacation" ? "careVacation" : "careAbsent")}
                  </p>
                ) : null}
                <p>{fr ? "Le centre sera avisé seulement après votre confirmation." : "The centre will be notified only after you confirm."}</p>
              </div>
            </AlertDialog.Description>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <AlertDialog.Cancel asChild><Button type="button" variant="secondary">{t("cancel")}</Button></AlertDialog.Cancel>
              <Button type="button" disabled={Boolean(busy)} onClick={() => void sendAbsence()}>
                {fr ? "Envoyer l’avis" : "Send report"}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <section className="mt-6" data-ke="care-past-days">
        <h3 className="text-lg font-semibold">{t("carePastDays")}</h3>
        <p className="mt-1 max-w-prose text-sm text-muted">{t("carePastDaysLead")}</p>
        {pastDays.length ? (
          <ul className="mt-3 space-y-4">
            {pastDays.map((group) => (
              <li key={group.day} className="rounded-xl bg-surface p-4 ring-1 ring-border">
                <p className="font-medium">
                  <time dateTime={group.day}>{group.day}</time>
                </p>
                <ul className="mt-2 divide-y divide-border text-sm">
                  {group.events.map((event) => (
                    <li key={event.id} className="py-2">
                      <span className="font-medium">{event.childName}</span>
                      {" · "}
                      {event.daycareName}
                      {" · "}
                      {event.action === "check_in" ? legacy.arrived : legacy.left}
                      {" · "}
                      {when(event.at, locale, event.timeZone)}
                      {event.pickupName ? ` · ${event.pickupName}` : ""}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">{t("carePastEmpty")}</p>
        )}
      </section>
      {message ? <p className="mt-3 text-sm" role="status">{message}</p> : null}
    </section>
  );
}
