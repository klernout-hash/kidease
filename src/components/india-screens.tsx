/**
 * The India screens: the Bengaluru list, one centre with the adult tour
 * request form, and tour requests for a parent and for a centre.
 *
 * Words come from src/lib/india/copy.ts only (Indian English and Kannada).
 * These screens do not use the Canadian shell, menus, search or copy, and
 * carry no link into a Canadian page except "Go to KidEase Canada" for an
 * account that belongs there.
 */
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { INDIA_LANGUAGE_NAMES, indiaCopy, type IndiaCopy, type IndiaCopyKey } from "@/lib/india/copy";
import {
  centreTypeLabel,
  cityLabel,
  fieldErrorText,
  formatIndiaDate,
  formatIndiaPhone,
  slotLabel,
  statusLabel,
} from "@/lib/india/format";
import { indiaCentreHref, indiaHref, type IndiaGateState } from "@/lib/india/surface";
import { TOUR_SLOTS, type TourSlot } from "@/lib/india/tour-rules";
import {
  cancelIndiaTour,
  replyIndiaTour,
  requestIndiaTour,
  type IndiaCentreData,
  type IndiaFormError,
  type IndiaHomeData,
  type IndiaTourItem,
  type IndiaToursData,
} from "@/lib/server/india";
import type { PublicCentre } from "@/lib/server/india-store";

type Lang = "kn" | null;

const CARD = "rounded-2xl bg-surface p-5 shadow-1 ring-1 ring-border";

function IndiaShell({ lang, path, testData, children }: { lang: Lang; path: string; testData?: boolean; children: ReactNode }) {
  const copy = indiaCopy(lang);
  return (
    <div
      lang={copy.tag}
      dir={copy.dir}
      data-market="IN"
      data-ke="india-shell"
      className="ke-in flex min-h-dvh w-full min-w-0 flex-col bg-bg text-fg"
    >
      <header className="border-b border-border pt-[env(safe-area-inset-top)]">
        <div className="ke-gutter mx-auto flex max-w-3xl items-center justify-between gap-3 py-3">
          <a href={indiaHref("/", lang)} className="inline-flex min-h-11 items-center" aria-label="KidEase">
            <BrandMark size="sm" align="start" />
          </a>
          <nav aria-label={copy.t("languageLabel")} className="flex items-center gap-1 text-sm">
            <a
              href={indiaHref(path, null)}
              lang="en-IN"
              aria-current={lang === null ? "true" : undefined}
              data-ke="india-lang-en"
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 ${lang === null ? "font-semibold text-primary" : "text-muted"}`}
            >
              {INDIA_LANGUAGE_NAMES["en-IN"]}
            </a>
            <a
              href={indiaHref(path, "kn")}
              lang="kn-IN"
              aria-current={lang === "kn" ? "true" : undefined}
              data-ke="india-lang-kn"
              className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 ${lang === "kn" ? "font-semibold text-primary" : "text-muted"}`}
            >
              {INDIA_LANGUAGE_NAMES["kn-IN"]}
            </a>
          </nav>
        </div>
      </header>
      {testData ? (
        <p data-ke="india-test-data" className="bg-surface-2 px-4 py-2 text-center text-sm font-medium">
          {copy.t("testDataBanner")}
        </p>
      ) : null}
      <main className="ke-gutter mx-auto w-full max-w-3xl flex-1 py-8 pb-[calc(2rem+env(safe-area-inset-bottom))]">
        {children}
      </main>
    </div>
  );
}

function VerifiedBadge({ copy }: { copy: IndiaCopy }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-primary" title={copy.t("verifiedHelp")}>
      <BadgeCheck aria-hidden="true" className="size-4" />
      {copy.t("verifiedBadge")}
    </span>
  );
}

function CentreFacts({ centre, copy }: { centre: PublicCentre; copy: IndiaCopy }) {
  return (
    <p className="mt-1 text-sm text-muted">
      {centreTypeLabel(centre.centreType, copy.tag)} · {centre.locality} · {copy.t("pinLabel")} {centre.pinCode}
    </p>
  );
}

/** A screen for every answer that is not "ok" and not the plain 404. */
export function IndiaUnavailable({ state, lang, path, cityId }: { state: Exclude<IndiaGateState, "ok" | "not-found">; lang: Lang; path: string; cityId?: string }) {
  const copy = indiaCopy(lang);
  const city = cityLabel(cityId ?? "bengaluru", copy.tag);
  const block: { title: IndiaCopyKey; body: IndiaCopyKey; next: IndiaCopyKey; href: string } =
    state === "wrong-market"
      ? { title: "wrongMarketTitle", body: "wrongMarketBody", next: "goHome", href: "/" }
      : state === "paused"
        ? { title: "pausedTitle", body: "pausedBody", next: "browseCentres", href: indiaHref("/", lang) }
        : state === "sign-in"
          ? { title: "signInToAsk", body: "listLead", next: "signIn", href: `/login?next=${encodeURIComponent(indiaHref(path, lang))}` }
          : { title: "cityNotServedTitle", body: "cityNotServedBody", next: "goToCity", href: indiaHref("/", lang) };
  return (
    <IndiaShell lang={lang} path={path}>
      <section data-ke={`india-${state}`}>
        <h1 className="text-3xl">{copy.t(block.title, { city })}</h1>
        <p className="mt-3 text-muted">{copy.t(block.body, { city })}</p>
        <Button asChild className="mt-6">
          <a href={block.href}>{copy.t(block.next, { city })}</a>
        </Button>
      </section>
    </IndiaShell>
  );
}

export function IndiaHome({ data, lang }: { data: Extract<IndiaHomeData, { state: "ok" }>; lang: Lang }) {
  const copy = indiaCopy(lang);
  const city = cityLabel(data.cityId, copy.tag);
  return (
    <IndiaShell lang={lang} path="/" testData={data.testData}>
      <p className="text-sm font-semibold text-primary">{copy.t("brandLine")}</p>
      <h1 className="mt-2 text-3xl md:text-4xl">{copy.t("listTitle", { city })}</h1>
      <p className="mt-3 text-lg text-muted">{copy.t("listLead")}</p>
      <p className="mt-2 text-sm text-muted">{copy.t("pilotNote", { city })}</p>
      {data.signedIn ? (
        <p className="mt-4">
          <a className="font-medium text-primary underline" href={indiaHref("/tours", lang)} data-ke="india-my-tours">
            {copy.t("myToursTitle")}
          </a>
        </p>
      ) : null}
      {data.centres.length === 0 ? (
        <p className={`${CARD} mt-8`} data-ke="india-empty">
          {copy.t("emptyList")}
        </p>
      ) : (
        <ul className="mt-8 space-y-4" data-ke="india-centres">
          {data.centres.map((centre) => (
            <li key={centre.id} className={CARD} data-ke="india-centre-card">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h2 className="text-xl">{centre.name}</h2>
                <VerifiedBadge copy={copy} />
              </div>
              <CentreFacts centre={centre} copy={copy} />
              <Button asChild className="mt-4 w-full sm:w-auto">
                <a href={indiaCentreHref(centre.id, lang)}>{copy.t("askTour")}</a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </IndiaShell>
  );
}

/** The words for one refusal of the form, in the person's language. */
function formErrorText(error: IndiaFormError, copy: IndiaCopy): string {
  if (error === "adult") return copy.t("errAdult");
  if (error === "already-open") return copy.t("errAlreadyOpen");
  if (error === "centre-not-listed") return copy.t("errCentreNotListed");
  return fieldErrorText(error, copy.tag);
}

function ErrorList({ errors, copy }: { errors: IndiaFormError[]; copy: IndiaCopy }) {
  const lines = [...new Set(errors.map((error) => formErrorText(error, copy)))];
  if (lines.length === 0) return null;
  return (
    <ul role="alert" data-ke="india-form-errors" className="space-y-1 text-sm font-medium text-danger">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

function SlotChoice({ name, value, onChange, copy }: { name: string; value: TourSlot; onChange: (slot: TourSlot) => void; copy: IndiaCopy }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">{copy.t("fieldSlot")}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {TOUR_SLOTS.map((slot) => (
          <label key={slot} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 ring-1 ring-border">
            <input type="radio" name={name} value={slot} checked={value === slot} onChange={() => onChange(slot)} />
            {slotLabel(slot, copy.tag)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TourRequestForm({ data, lang }: { data: Extract<IndiaCentreData, { state: "ok" }>; lang: Lang }) {
  const copy = indiaCopy(lang);
  const [adultName, setAdultName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredSlot, setPreferredSlot] = useState<TourSlot>("morning");
  const [adult, setAdult] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<IndiaFormError[]>([]);
  const [sent, setSent] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrors([]);
    try {
      const result = await requestIndiaTour({
        data: {
          adult,
          form: { centreId: data.centre.id, adultName, contactPhone, contactEmail, preferredDate, preferredSlot },
        },
      });
      if (result.ok) setSent(true);
      else if (result.state === "ok") setErrors(result.errors);
      else window.location.reload();
    } catch {
      setErrors(["not-an-object"]);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <section className={`${CARD} mt-6`} data-ke="india-request-sent" role="status">
        <h2 className="text-xl">{copy.t("sentTitle")}</h2>
        <p className="mt-2 text-muted">{copy.t("sentBody", { centre: data.centre.name })}</p>
        <Button asChild className="mt-4">
          <a href={indiaHref("/tours", lang)}>{copy.t("myToursTitle")}</a>
        </Button>
      </section>
    );
  }
  return (
    <form className={`${CARD} mt-6 space-y-4`} onSubmit={send} data-ke="india-tour-form" noValidate>
      <h2 className="text-xl">{copy.t("formTitle", { centre: data.centre.name })}</h2>
      <p className="text-sm text-muted">{copy.t("formAdultOnly")}</p>
      <label className="block text-sm font-medium">
        {copy.t("fieldName")}
        <input className="ke-input mt-1 min-h-11 w-full" name="adultName" autoComplete="name" maxLength={80} value={adultName} onChange={(e) => setAdultName(e.target.value)} />
      </label>
      <label className="block text-sm font-medium">
        {copy.t("fieldPhone")}
        <input className="ke-input mt-1 min-h-11 w-full" name="contactPhone" type="tel" inputMode="tel" autoComplete="tel-national" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} />
        <span className="mt-1 block text-xs font-normal text-muted">{copy.t("fieldPhoneHelp")}</span>
      </label>
      <label className="block text-sm font-medium">
        {copy.t("fieldEmail")}
        <input className="ke-input mt-1 min-h-11 w-full" name="contactEmail" type="email" autoComplete="email" maxLength={254} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
        <span className="mt-1 block text-xs font-normal text-muted">{copy.t("fieldContactHelp")}</span>
      </label>
      <label className="block text-sm font-medium">
        {copy.t("fieldDate")}
        <input className="ke-input mt-1 min-h-11 w-full" name="preferredDate" type="date" min={data.minDate} max={data.maxDate} value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} />
      </label>
      <SlotChoice name="preferredSlot" value={preferredSlot} onChange={setPreferredSlot} copy={copy} />
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input type="checkbox" name="adult" className="mt-1 size-5" checked={adult} onChange={(e) => setAdult(e.target.checked)} />
        <span>{copy.t("confirmAdult", { city: cityLabel(data.cityId, copy.tag) })}</span>
      </label>
      <ErrorList errors={errors} copy={copy} />
      <Button type="submit" disabled={busy} className="w-full sm:w-auto">
        {copy.t("submitRequest")}
      </Button>
      <p className="text-xs text-muted">{copy.t("noPayment")}</p>
    </form>
  );
}

export function IndiaCentre({ data, lang }: { data: Extract<IndiaCentreData, { state: "ok" }>; lang: Lang }) {
  const copy = indiaCopy(lang);
  const path = `/centres/${data.centre.id}`;
  return (
    <IndiaShell lang={lang} path={path} testData={data.testData}>
      <p>
        <a className="text-sm font-medium text-primary underline" href={indiaHref("/", lang)}>
          {copy.t("browseCentres")}
        </a>
      </p>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
        <h1 className="text-3xl">{data.centre.name}</h1>
        <VerifiedBadge copy={copy} />
      </div>
      <CentreFacts centre={data.centre} copy={copy} />
      {data.centre.addressLine ? <p className="mt-1 text-sm text-muted">{data.centre.addressLine}</p> : null}
      <p className="mt-3 text-sm text-muted">{copy.t("verifiedHelp")}</p>
      {data.ask === "ok" ? (
        <TourRequestForm data={data} lang={lang} />
      ) : data.ask === "paused" ? (
        <section className={`${CARD} mt-6`} data-ke="india-paused">
          <h2 className="text-xl">{copy.t("pausedTitle")}</h2>
          <p className="mt-2 text-muted">{copy.t("pausedBody")}</p>
        </section>
      ) : (
        <section className={`${CARD} mt-6`} data-ke="india-sign-in">
          <p className="font-medium">{copy.t("signInToAsk")}</p>
          <Button asChild className="mt-4">
            <a href={`/login?next=${encodeURIComponent(indiaHref(path, lang))}`}>{copy.t("signIn")}</a>
          </Button>
        </section>
      )}
    </IndiaShell>
  );
}

function when(item: { preferredDate: string; preferredSlot: TourSlot }, copy: IndiaCopy) {
  return { date: formatIndiaDate(item.preferredDate, copy.tag), slot: slotLabel(item.preferredSlot, copy.tag) };
}

function ProposedTime({ item, copy }: { item: IndiaTourItem; copy: IndiaCopy }) {
  const last = [...item.replies].reverse().find((reply) => reply.kind === "propose_time");
  if (item.status !== "new_time_proposed" || !last?.proposedDate || !last.proposedSlot) return null;
  return (
    <p className="mt-1 text-sm" data-ke="india-proposed">
      {copy.t("replyProposed", {
        date: formatIndiaDate(last.proposedDate, copy.tag),
        slot: slotLabel(last.proposedSlot, copy.tag),
      })}
    </p>
  );
}

function DeskReply({ item, data, copy, onDone }: { item: IndiaTourItem; data: Extract<IndiaToursData, { state: "ok" }>; copy: IndiaCopy; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [offer, setOffer] = useState(false);
  const [proposedDate, setProposedDate] = useState("");
  const [proposedSlot, setProposedSlot] = useState<TourSlot>("morning");
  const [errors, setErrors] = useState<IndiaFormError[]>([]);

  async function reply(body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setErrors([]);
    try {
      const result = await replyIndiaTour({ data: { requestId: item.id, reply: body } });
      if (result.ok) onDone();
      else if (result.state === "ok") setErrors(result.errors);
      else window.location.reload();
    } catch {
      setErrors(["not-an-object"]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} data-ke="india-reply-confirm" onClick={() => reply({ kind: "confirm" })}>
          {copy.t("replyConfirm")}
        </Button>
        <Button size="sm" variant="outline" disabled={busy} data-ke="india-reply-propose" onClick={() => setOffer((open) => !open)}>
          {copy.t("replyPropose")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} data-ke="india-reply-decline" onClick={() => reply({ kind: "decline" })}>
          {copy.t("replyDecline")}
        </Button>
      </div>
      {offer ? (
        <div className="space-y-3">
          <label className="block text-sm font-medium">
            {copy.t("fieldDate")}
            <input className="ke-input mt-1 min-h-11 w-full" type="date" min={data.minDate} max={data.maxDate} value={proposedDate} onChange={(e) => setProposedDate(e.target.value)} />
          </label>
          <SlotChoice name={`slot-${item.id}`} value={proposedSlot} onChange={setProposedSlot} copy={copy} />
          <Button size="sm" disabled={busy} data-ke="india-reply-send" onClick={() => reply({ kind: "propose_time", proposedDate, proposedSlot })}>
            {copy.t("replyPropose")}
          </Button>
        </div>
      ) : null}
      {errors.includes("kind") ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {copy.t("replyNotAllowed")}
        </p>
      ) : (
        <ErrorList errors={errors} copy={copy} />
      )}
    </div>
  );
}

export function IndiaTours({ data, lang }: { data: Extract<IndiaToursData, { state: "ok" }>; lang: Lang }) {
  const copy = indiaCopy(lang);
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const refresh = () => void router.invalidate();

  async function cancel(id: string) {
    if (busyId) return;
    setBusyId(id);
    try {
      await cancelIndiaTour({ data: { requestId: id } });
    } finally {
      setBusyId(null);
      refresh();
    }
  }

  return (
    <IndiaShell lang={lang} path="/tours" testData={data.testData}>
      <section data-ke="india-my-requests">
        <h1 className="text-3xl">{copy.t("myToursTitle")}</h1>
        {data.mine.length === 0 ? (
          <div className={`${CARD} mt-6`}>
            <p>{copy.t("myToursEmpty")}</p>
            <Button asChild className="mt-4">
              <a href={indiaHref("/", lang)}>{copy.t("browseCentres")}</a>
            </Button>
          </div>
        ) : (
          <ul className="mt-6 space-y-4">
            {data.mine.map((item) => (
              <li key={item.id} className={CARD} data-ke="india-my-request" data-status={item.status}>
                <h2 className="text-xl">{item.centreName}</h2>
                <p className="mt-1 text-sm text-muted">{copy.t("youAsked", when(item, copy))}</p>
                <p className="mt-2 font-medium" data-ke="india-status">
                  {statusLabel(item.status, copy.tag)}
                </p>
                <ProposedTime item={item} copy={copy} />
                {item.open ? (
                  <Button size="sm" variant="outline" className="mt-3" disabled={busyId === item.id} data-ke="india-cancel" onClick={() => cancel(item.id)}>
                    {copy.t("cancelRequest")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.answersForCentre ? (
        <section className="mt-12" data-ke="india-desk">
          <h2 className="text-2xl">{copy.t("deskTitle")}</h2>
          <p className="mt-2 text-sm text-muted">{copy.t("deskNoChildData")}</p>
          {data.desk.length === 0 ? (
            <p className={`${CARD} mt-6`}>{copy.t("deskEmpty")}</p>
          ) : (
            <ul className="mt-6 space-y-4">
              {data.desk.map((item) => (
                <li key={item.id} className={CARD} data-ke="india-desk-request" data-status={item.status}>
                  <h3 className="text-lg">{item.centreName}</h3>
                  <p className="mt-1">{copy.t("deskAsked", { name: item.adultName, ...when(item, copy) })}</p>
                  <p className="mt-1 text-sm text-muted">
                    {copy.t("deskContact")}: {[formatIndiaPhone(item.contactPhone), item.contactEmail].filter(Boolean).join(" · ")}
                  </p>
                  <p className="mt-2 font-medium" data-ke="india-status">
                    {item.status === "requested"
                      ? copy.t("deskWaiting")
                      : item.status === "cancelled"
                        ? copy.t("deskCancelled")
                        : statusLabel(item.status, copy.tag)}
                  </p>
                  <ProposedTime item={item} copy={copy} />
                  {item.open ? <DeskReply item={item} data={data} copy={copy} onDone={refresh} /> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </IndiaShell>
  );
}
