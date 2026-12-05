import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { confirmSuccess } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { LedgerHonesty } from "@/components/listing-status-badge";
import { BillStatusBadge, PaymentStateBadge, RefundNote } from "@/components/bill-status";
import { EmptyState } from "@/components/empty-state";
import { FirstRunExample } from "@/components/first-run";
import { useCopy } from "@/lib/use-copy";
import { money } from "@/lib/utils";
import type { Locale } from "@/lib/types";
import { currentPeriod, periodLabel, platformFeePercentLabel } from "@/lib/stripe-methods";
import { type Bill, type BillParty, billDollars, earningsSummary, receiveCents } from "@/lib/bill";
import {
  createBill,
  listBillParties,
  listProviderBills,
  sendBill,
  sendBillReminder,
  voidBill,
} from "@/lib/server/billing";
import { StripeInvoiceList } from "@/components/stripe-invoice-list";
import { PayoutStatusCard } from "@/components/payout-status-card";
import { loadEarningsDesk } from "@/lib/server/earnings-desk";
import {
  RoomyField,
  RoomyHeading,
  RoomyTitle,
  roomyCard,
  roomyInput,
} from "@/components/desk-roomy";

export function ProviderMoneyPanel({
  showPayouts = true,
  canEdit = true,
}: {
  showPayouts?: boolean;
  canEdit?: boolean;
}) {
  const { t, locale } = useCopy();
  const [bills, setBills] = useState<Bill[]>([]);
  const [parties, setParties] = useState<BillParty[]>([]);
  const [stripeLive, setStripeLive] = useState(false);
  const [remindersOn, setRemindersOn] = useState(false);
  const [feeBps, setFeeBps] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [payouts, setPayouts] = useState<"on" | "off" | "unknown" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({
    partyKey: "",
    childId: "",
    bookingId: "",
    amountCad: "",
    period: currentPeriod(),
    dueAt: "",
    memo: "",
  });

  async function load() {
    const [list, people] = await Promise.all([listProviderBills(), listBillParties()]);
    setBills(list.bills);
    setStripeLive(list.stripeLive);
    setRemindersOn(list.remindersOn === true);
    setFeeBps(typeof list.platformFeeBps === "number" ? list.platformFeeBps : null);
    setParties(people);
    setReady(true);
    if (!form.partyKey && people[0]) {
      const first = people[0];
      setForm((cur) => ({
        ...cur,
        partyKey: `${first.userId}:${first.daycareId}`,
        childId: first.children[0]?.id ?? "",
        bookingId: first.bookings[0]?.id ?? "",
        amountCad: first.bookings[0]?.monthlyAmount
          ? String(first.bookings[0].monthlyAmount)
          : cur.amountCad,
      }));
    }
  }

  useEffect(() => {
    void load().catch(() => undefined);
    if (showPayouts) {
      void loadEarningsDesk()
        .then((desk) => {
          if (desk.ok) setPayouts(desk.payouts);
        })
        .catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- first paint only
  }, [showPayouts]);

  const party = parties.find((p) => `${p.userId}:${p.daycareId}` === form.partyKey) ?? null;
  const amountCad = Number(form.amountCad) || 0;

  const open = useMemo(
    () => bills.filter((b) => b.status === "draft" || b.status === "sent"),
    [bills],
  );
  const done = useMemo(
    () => bills.filter((b) => b.status !== "draft" && b.status !== "sent"),
    [bills],
  );
  const summary = useMemo(() => earningsSummary(bills), [bills]);
  const fr = locale === "fr";

  return (
    <section className="space-y-8" data-tour="provider-money">
      <div className="space-y-4">
        <RoomyTitle
          title={t("deskNavMoney")}
          dataKe="provider-money-title"
          dataTour="provider-money-title"
          lead={canEdit ? t("moneyDeskLead") : t("moneyDeskViewLead")}
        />
        {canEdit && ready && stripeLive ? (
          <p className="text-sm text-muted">{t("newBillLiveHint")}</p>
        ) : canEdit ? (
          <LedgerHonesty stripeLive={stripeLive} ready={ready} />
        ) : null}
        {showPayouts && payouts ? <PayoutStatusCard status={payouts} /> : null}
        {canEdit && ready ? (
          <dl className="grid grid-cols-1 gap-3.5 sm:grid-cols-3" data-ke="earnings-summary">
            <div className={`${roomyCard} !p-[18px]`}>
              <dt className="text-[13px] font-medium text-muted">
                {fr ? "À recevoir" : "Owed to you"}
              </dt>
              <dd className="mt-1.5 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] tabular-nums">
                {money(summary.owedCents / 100, locale)}
              </dd>
              <dd className="mt-0.5 text-xs text-muted">
                {fr
                  ? `${summary.owedCount} facture(s) envoyée(s)`
                  : `${summary.owedCount} sent ${summary.owedCount === 1 ? "bill" : "bills"}`}
              </dd>
            </div>
            <div className={`${roomyCard} !p-[18px]`}>
              <dt className="text-[13px] font-medium text-muted">
                {fr ? "Payé ce mois-ci" : "Paid this month"}
              </dt>
              <dd className="mt-1.5 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] tabular-nums">
                {money(summary.paidThisMonthCents / 100, locale)}
              </dd>
              <dd className="mt-0.5 text-xs text-muted">
                {fr ? "Après les frais KidEase" : "After the KidEase fee"}
              </dd>
            </div>
            <div className={`${roomyCard} !p-[18px]`}>
              <dt className="text-[13px] font-medium text-muted">{fr ? "Brouillons" : "Drafts"}</dt>
              <dd className="mt-1.5 font-display text-[28px] font-extrabold leading-9 tracking-[-0.02em] tabular-nums">
                {summary.draftCount}
              </dd>
              <dd>
                <a
                  href="#new-bill"
                  className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
                >
                  {fr ? "Nouvelle facture" : "New bill"}
                </a>
              </dd>
            </div>
          </dl>
        ) : null}
      </div>

      {canEdit ? (
        <form
          id="new-bill"
          className={`${roomyCard} scroll-mt-24`}
          onSubmit={(e) => {
            e.preventDefault();
            if (!party) {
              toast.error(t("billNeedApprovedFamily"));
              return;
            }
            setBusy("create");
            void createBill({
              data: {
                daycareId: party.daycareId,
                parentUserId: party.userId,
                childId: form.childId || null,
                bookingId: form.bookingId || null,
                amountCad,
                period: form.period,
                dueAt: form.dueAt || null,
                memo: form.memo || null,
              },
            })
              .then(() => {
                confirmSuccess({
                  variant: "toast",
                  title: t("billDraftSavedTitle"),
                  body: t("billDraftSavedBody"),
                });
                setForm((cur) => ({ ...cur, memo: "" }));
                return load();
              })
              .catch((err) => toast.error(err instanceof Error ? err.message : t("billSaveFailed")))
              .finally(() => setBusy(null));
          }}
        >
          <h2 className="font-display text-[20px] font-bold leading-[26px] tracking-[-0.01em]">
            {t("newBill")}
          </h2>
          {parties.length === 0 ? (
            <p className="mt-3 text-sm text-muted">{t("billIncomingFamilies")}</p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <RoomyField label={t("billFamilyLabel")}>
                <select
                  className={roomyInput}
                  value={form.partyKey}
                  onChange={(e) => {
                    const next = parties.find(
                      (p) => `${p.userId}:${p.daycareId}` === e.target.value,
                    );
                    setForm((cur) => ({
                      ...cur,
                      partyKey: e.target.value,
                      childId: next?.children[0]?.id ?? "",
                      bookingId: next?.bookings[0]?.id ?? "",
                      amountCad: next?.bookings[0]?.monthlyAmount
                        ? String(next.bookings[0].monthlyAmount)
                        : cur.amountCad,
                    }));
                  }}
                >
                  {parties.map((p) => (
                    <option key={`${p.userId}:${p.daycareId}`} value={`${p.userId}:${p.daycareId}`}>
                      {p.name || p.email || "Parent"} · {p.daycareName}
                    </option>
                  ))}
                </select>
              </RoomyField>
              <RoomyField label={t("child")}>
                <select
                  className={roomyInput}
                  value={form.childId}
                  onChange={(e) => setForm({ ...form, childId: e.target.value })}
                >
                  <option value="">—</option>
                  {party?.children.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </RoomyField>
              <RoomyField label={t("amount")}>
                <span className="relative block">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 start-4 grid place-items-center text-[15px] font-semibold text-muted"
                  >
                    CA$
                  </span>
                  <input
                    inputMode="decimal"
                    className={`${roomyInput} !ps-[3.25rem]`}
                    value={form.amountCad}
                    onChange={(e) => setForm({ ...form, amountCad: e.target.value })}
                  />
                </span>
              </RoomyField>
              <RoomyField label={t("billPeriod")}>
                <input
                  className={roomyInput}
                  value={form.period}
                  onChange={(e) => setForm({ ...form, period: e.target.value })}
                />
              </RoomyField>
              <RoomyField label={t("billDue")}>
                <input
                  type="date"
                  className={roomyInput}
                  value={form.dueAt}
                  onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
                />
              </RoomyField>
              <RoomyField label={t("billNote")}>
                <input
                  className={roomyInput}
                  value={form.memo}
                  onChange={(e) => setForm({ ...form, memo: e.target.value })}
                />
              </RoomyField>
            </div>
          )}
          {amountCad > 0 ? (
            <p
              className="mt-4 rounded-2xl bg-soft px-4 py-3 text-sm leading-[22px] text-muted"
              data-ke="bill-receive-line"
            >
              {stripeLive ? (
                <>
                  {t("youReceive")}{" "}
                  <span className="font-medium text-fg">
                    {money(
                      receiveCents(Math.round(amountCad * 100), undefined, feeBps ?? undefined) /
                        100,
                      locale,
                    )}
                  </span>{" "}
                  {t("afterKidEaseFee")}
                  {platformFeePercentLabel(feeBps) ? ` (${platformFeePercentLabel(feeBps)})` : ""}
                </>
              ) : (
                <>
                  {t("connectFeePreviewOff")}
                  {platformFeePercentLabel(feeBps) ? ` ${platformFeePercentLabel(feeBps)}` : ""}
                </>
              )}
            </p>
          ) : null}
          <div className="mt-4">
            <Button
              type="submit"
              className="max-md:w-full"
              disabled={!ready || !party || amountCad < 1 || busy === "create"}
            >
              {t("newBill")}
            </Button>
            {ready && !party ? (
              <p className="mt-2 text-sm text-muted">{t("newBillNeedFamily")}</p>
            ) : null}
            {ready && party && amountCad < 1 ? (
              <p className="mt-2 text-sm text-muted">{t("newBillNeedAmount")}</p>
            ) : null}
          </div>
          {/* Deposit CTA from an offered spot can deep-link here later (/provider?desk=money). */}
        </form>
      ) : null}

      <BillList
        title={t("openBills")}
        countLabel={
          open.length ? (fr ? `${open.length} ouverte(s)` : `${open.length} open`) : undefined
        }
        empty={t("noBillsLead")}
        items={open}
        stripeLive={stripeLive}
        locale={locale}
        busy={busy}
        onSend={
          canEdit
            ? (id) => {
                setBusy(id);
                void sendBill({ data: id })
                  .then(() => {
                    confirmSuccess({ variant: "toast", title: t("billSentToast") });
                    return load();
                  })
                  .catch((err) => toast.error(err instanceof Error ? err.message : t("sendFailed")))
                  .finally(() => setBusy(null));
              }
            : undefined
        }
        onRemind={
          canEdit && remindersOn
            ? (id) => {
                setBusy(id);
                void sendBillReminder({ data: id })
                  .then((res) => {
                    if (!res.ok) {
                      toast.error(
                        fr ? "Le rappel n’a pas été envoyé." : "The reminder was not sent.",
                      );
                      return;
                    }
                    if (res.result === "sent")
                      toast.success(
                        fr ? "Rappel envoyé au parent." : "Reminder sent to the parent.",
                      );
                    else if (res.result === "duplicate")
                      toast.message(
                        fr
                          ? "Un rappel a déjà été envoyé aujourd’hui."
                          : "A reminder already went out today.",
                      );
                    else if (res.result === "dry_run")
                      toast.message(
                        fr
                          ? "Rappel enregistré en mode test. Aucun courriel envoyé."
                          : "Reminder logged in test mode. No email went out.",
                      );
                    else
                      toast.message(
                        fr
                          ? "Rappel retenu (règles d’envoi)."
                          : "Reminder held by the sending rules.",
                      );
                  })
                  .catch((err) => toast.error(err instanceof Error ? err.message : t("sendFailed")))
                  .finally(() => setBusy(null));
              }
            : undefined
        }
        onVoid={
          canEdit
            ? (id) => {
                setBusy(id);
                void voidBill({ data: id })
                  .then(() => {
                    toast.success(t("billVoided"));
                    return load();
                  })
                  .catch((err) =>
                    toast.error(err instanceof Error ? err.message : t("billVoidFailed")),
                  )
                  .finally(() => setBusy(null));
              }
            : undefined
        }
      />

      <BillList
        title={t("paidBills")}
        countLabel={
          done.length ? (fr ? `${done.length} au total` : `${done.length} in total`) : undefined
        }
        empty={t("paidBillsEmpty")}
        items={done}
        stripeLive={stripeLive}
        locale={locale}
        busy={busy}
      />

      {canEdit ? <StripeInvoiceList audience="daycare" /> : null}
    </section>
  );
}

function BillList({
  title,
  countLabel,
  empty,
  items,
  stripeLive,
  locale,
  busy,
  onSend,
  onVoid,
  onRemind,
}: {
  title: string;
  countLabel?: string;
  empty: string;
  items: Bill[];
  stripeLive: boolean;
  locale: Locale;
  busy: string | null;
  onSend?: (id: string) => void;
  onVoid?: (id: string) => void;
  onRemind?: (id: string) => void;
}) {
  const { t, locale: copyLocale } = useCopy();
  const fr = copyLocale === "fr";
  if (!items.length) {
    return (
      <div>
        <RoomyHeading title={title} count={countLabel} />
        <div className="mt-3">
          <EmptyState
            title={t("noPayments")}
            body={empty}
            extra={<FirstRunExample id="provider-money" />}
          />
        </div>
      </div>
    );
  }
  return (
    <div>
      <RoomyHeading title={title} count={countLabel} />
      <ul className="mt-4 space-y-4">
        {items.map((b) => (
          <li
            key={b.id}
            className={roomyCard}
            data-ke="provider-bill"
            data-bill-id={b.id}
            data-status={b.status}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-base font-bold leading-[22px]">{b.parentName || "Parent"}</p>
                  <BillStatusBadge status={b.status} />
                  <PaymentStateBadge state={b.paymentState} />
                </div>
                <p className="mt-1 text-sm text-muted">
                  {b.daycareName}
                  {b.childName ? ` · ${b.childName}` : ""}
                  {` · ${periodLabel(b.period, locale)}`}
                  {b.dueAt ? ` · ${t("billDue")} ${b.dueAt}` : ""}
                </p>
                {b.memo ? <p className="mt-1 text-sm text-subtle">{b.memo}</p> : null}
                {b.status !== "void" && b.platformFeeCents > 0 ? (
                  <p className="mt-1 text-sm text-muted" data-ke="bill-centre-fee">
                    {t("earningsServiceFee")}: {money(b.platformFeeCents / 100, locale)} ·{" "}
                    {t("youReceive")}{" "}
                    {money(receiveCents(b.amountCents, b.platformFeeCents) / 100, locale)}{" "}
                    {t("afterKidEaseFee")}
                  </p>
                ) : null}
                <RefundNote bill={b} className="mt-1" />
              </div>
              <p className="font-display text-[24px] font-extrabold tracking-[-0.02em] tabular-nums">
                {money(billDollars(b), locale)}
              </p>
            </div>
            {b.status === "draft" || b.status === "sent" ? (
              <div className="mt-4 flex flex-wrap gap-2.5 border-t border-border pt-4 max-md:[&>button]:flex-1">
                {b.status === "draft" && onSend ? (
                  <Button size="md" disabled={busy !== null} onClick={() => onSend(b.id)}>
                    {t("sendBill")}
                  </Button>
                ) : null}
                {b.status === "sent" && !b.paidAt && onRemind ? (
                  <Button
                    size="md"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => onRemind(b.id)}
                    data-ke="bill-send-reminder"
                  >
                    {fr ? "Envoyer un rappel" : "Send reminder"}
                  </Button>
                ) : null}
                {onVoid ? (
                  <Button
                    size="md"
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => onVoid(b.id)}
                  >
                    {t("voidBill")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
