import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { formatPickupContacts, parsePickupContacts, type PickupContact } from "@/lib/desk-features";
import { loadDeskFeatureFlags } from "@/lib/server/desk-features";
import { toast } from "sonner";
import { confirmAction } from "@/lib/success-confirm";
import { Button } from "@/components/ui/button";
import { emptyChild } from "@/lib/child-profile";
import { childProfileHasChanges, type ChildDraft } from "@/lib/child-profile-unsaved";
import { childBirthdateMessage, childBirthdateProblem } from "@/lib/child-birthdate";
import { fieldErrorClass, RequiredMark } from "@/components/required-field";
import { focusFirstInvalid } from "@/lib/profile-form";
import { addChild, updateChild } from "@/lib/server/family";
import { useReauthPrompt, withReauth } from "@/components/reauth-dialog";
import { DeleteChildControl } from "@/components/delete-child-control";
import { useCopy } from "@/lib/use-copy";
import type { Child } from "@/lib/types";

type Draft = ChildDraft;

export function ChildProfileForm({
  initial,
  onSaved,
  onCancel,
  onDirtyChange,
  focus,
}: {
  initial?: Child | null;
  onSaved: (childId?: string) => void;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  focus?: string | null;
}) {
  const { t, locale } = useCopy();
  const reauth = useReauthPrompt();
  const initialSnapshot = useRef({
    draft: initial ?? emptyChild(),
    contacts: parsePickupContacts(initial?.pickupPeople || ""),
  });
  const [draft, setDraft] = useState<Draft>(initialSnapshot.current.draft);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [birthError, setBirthError] = useState("");
  const [nameInvalid, setNameInvalid] = useState(false);
  const [gapTick, setGapTick] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const french = locale === "fr";
  const [pickupOn, setPickupOn] = useState(false);
  const [portfolioOn, setPortfolioOn] = useState(false);
  const [contacts, setContacts] = useState<PickupContact[]>(initialSnapshot.current.contacts);
  const dirty = !saved && childProfileHasChanges(initialSnapshot.current, { draft, contacts });

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    void loadDeskFeatureFlags().then(
      (flags) => {
        setPickupOn(flags.pickupContacts);
        setPortfolioOn(flags.portfolioGate === true);
      },
      () => {
        setPickupOn(false);
        setPortfolioOn(false);
      },
    );
  }, []);

  useEffect(() => {
    if (!gapTick) return;
    focusFirstInvalid(formRef.current);
  }, [gapTick]);

  useEffect(() => {
    if (!focus) return;
    const node = document.getElementById(`portfolio-${focus}`);
    node?.scrollIntoView({ block: "center" });
  }, [focus, portfolioOn]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setSaved(false);
    setDraft((d) => ({ ...d, [key]: value }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const nameOk = draft.name.trim().length > 0;
    const birthProblem = childBirthdateProblem(draft.birthdate);
    if (!nameOk || birthProblem) {
      setNameInvalid(!nameOk);
      setBirthError(birthProblem ? childBirthdateMessage(birthProblem, french) : "");
      setGapTick((n) => n + 1);
      return;
    }
    setNameInvalid(false);
    setBirthError("");
    setBusy(true);
    try {
      const added = !draft.id;
      const payload = pickupOn ? { ...draft, pickupPeople: formatPickupContacts(contacts) } : draft;
      const child = await withReauth(async () => {
        if (draft.id) return updateChild({ data: { ...(payload as Child), id: draft.id } });
        return addChild({ data: payload });
      }, reauth.prompt);
      confirmAction(t, added ? "childAdded" : "childSaved");
      setSaved(true);
      onDirtyChange?.(false);
      onSaved(child.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("profileSaved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} className="space-y-6 ph-no-capture">
      {reauth.dialog}
      <p className="text-sm text-muted" data-ke="child-share-note">
        {french
          ? "Un centre voit ces détails seulement après une inscription ou un partage que vous confirmez. Vous pouvez effacer ce profil."
          : "A centre sees these details only after you enrol or confirm a share. You can delete this profile."}
      </p>
      {dirty ? (
        <p role="status" data-ke="child-unsaved" className="text-sm font-medium text-fg">
          {french
            ? "Enregistrez ce profil avant de quitter. Les changements non enregistrés seront perdus."
            : "Save this profile before leaving. Unsaved changes will be lost."}
        </p>
      ) : null}
      {nameInvalid || birthError ? (
        <p role="alert" data-ke="profile-required-note" className="text-sm text-danger">
          {t("profileRequiredNote")}
        </p>
      ) : null}
      <Section title={t("childIdentity")}>
        <Field label={t("childFullName")} required french={french}>
          <input
            id="portfolio-name"
            data-ke="child-name"
            value={draft.name}
            aria-required="true"
            aria-invalid={nameInvalid || undefined}
            onChange={(e) => {
              if (e.target.value.trim()) setNameInvalid(false);
              set("name", e.target.value);
            }}
            className={`h-11 w-full rounded-md border border-border bg-bg px-3 ${fieldErrorClass(nameInvalid)}`}
            autoComplete="name"
          />
        </Field>
        <Field label={t("preferredName")}>
          <input
            value={draft.preferredName}
            onChange={(e) => set("preferredName", e.target.value)}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          />
        </Field>
        <Field label={t("birthdate")} required french={french}>
          <input
            type="date"
            id="portfolio-birthdate"
            data-ke="child-birthdate"
            aria-required="true"
            aria-invalid={birthError ? true : undefined}
            value={draft.birthdate}
            onChange={(e) => {
              setBirthError("");
              set("birthdate", e.target.value);
            }}
            className={`h-11 w-full rounded-md border border-border bg-bg px-3 ${fieldErrorClass(Boolean(birthError))}`}
          />
          {birthError ? (
            <span role="alert" className="mt-1 block text-sm text-danger">
              {birthError}
            </span>
          ) : null}
        </Field>
        <Field label={t("homeLanguage")}>
          <input
            value={draft.homeLanguage}
            onChange={(e) => set("homeLanguage", e.target.value)}
            placeholder={t("homeLanguagePh")}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          />
        </Field>
      </Section>

      <Section title={t("childHealth")} warn>
        <Field label={t("allergies")}>
          <textarea
            id="portfolio-health"
            value={draft.allergies}
            onChange={(e) => set("allergies", e.target.value)}
            placeholder={t("allergiesPh")}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={draft.epiPen}
            onChange={(e) => set("epiPen", e.target.checked)}
            className="size-5 accent-primary"
          />
          {t("epiPen")}
        </label>
        <Field label={t("medicalNotes")}>
          <textarea
            value={draft.medicalNotes}
            onChange={(e) => set("medicalNotes", e.target.value)}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <Field label={t("medications")}>
          <textarea
            value={draft.medications}
            onChange={(e) => set("medications", e.target.value)}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("doctorName")}>
            <input
              id="portfolio-doctor"
              value={draft.doctorName}
              onChange={(e) => set("doctorName", e.target.value)}
              className="h-11 w-full rounded-md border border-border bg-bg px-3"
            />
          </Field>
          <Field label={t("doctorPhone")}>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={draft.doctorPhone}
              onChange={(e) => set("doctorPhone", e.target.value)}
              className="h-11 w-full rounded-md border border-border bg-bg px-3"
            />
          </Field>
        </div>
      </Section>

      <Section title={t("childFood")}>
        <Field label={t("foodsLike")}>
          <textarea
            value={draft.foodsLike}
            onChange={(e) => set("foodsLike", e.target.value)}
            placeholder={t("foodsLikePh")}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <Field label={t("foodsAvoid")}>
          <textarea
            value={draft.foodsAvoid}
            onChange={(e) => set("foodsAvoid", e.target.value)}
            placeholder={t("foodsAvoidPh")}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <Field label={t("diet")}>
          <input
            value={draft.diet}
            onChange={(e) => set("diet", e.target.value)}
            placeholder={t("dietPh")}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          />
        </Field>
      </Section>

      <Section title={t("childComfort")}>
        <Field label={t("likes")}>
          <textarea
            value={draft.likes}
            onChange={(e) => set("likes", e.target.value)}
            placeholder={t("likesPh")}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <Field label={t("comfortItem")}>
          <input
            value={draft.comfortItem}
            onChange={(e) => set("comfortItem", e.target.value)}
            placeholder={t("comfortItemPh")}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          />
        </Field>
        <Field label={t("napRoutine")}>
          <textarea
            value={draft.napRoutine}
            onChange={(e) => set("napRoutine", e.target.value)}
            placeholder={t("napRoutinePh")}
            rows={2}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
        <Field label={t("toilet")}>
          <select
            value={draft.toilet}
            onChange={(e) => set("toilet", e.target.value as Draft["toilet"])}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          >
            <option value="">{t("toiletUnknown")}</option>
            <option value="diapers">{t("toiletDiapers")}</option>
            <option value="training">{t("toiletTraining")}</option>
            <option value="independent">{t("toiletIndependent")}</option>
          </select>
        </Field>
        <Field label={t("soothes")}>
          <input
            value={draft.soothes}
            onChange={(e) => set("soothes", e.target.value)}
            placeholder={t("soothesPh")}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          />
        </Field>
        <Field label={t("fears")}>
          <input
            value={draft.fears}
            onChange={(e) => set("fears", e.target.value)}
            placeholder={t("fearsPh")}
            className="h-11 w-full rounded-md border border-border bg-bg px-3"
          />
        </Field>
      </Section>

      <Section title={t("childPickup")}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("emergencyName")}>
            <input
              id="portfolio-emergency"
              value={draft.emergencyName}
              onChange={(e) => set("emergencyName", e.target.value)}
              className="h-11 w-full rounded-md border border-border bg-bg px-3"
            />
          </Field>
          <Field label={t("emergencyPhone")}>
            <input
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={draft.emergencyPhone}
              onChange={(e) => set("emergencyPhone", e.target.value)}
              className="h-11 w-full rounded-md border border-border bg-bg px-3"
            />
          </Field>
        </div>
        <div id="portfolio-pickup">
        {pickupOn ? (
          <div className="space-y-3" data-ke="pickup-contacts">
            <p className="text-sm text-muted">
              {french
                ? "Nom, téléphone et lien. Le centre demande une pièce d’identité."
                : "Name, phone, and how they know the child. The centre asks for ID."}
            </p>
            {contacts.map((person, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-3">
                <label className="block text-sm">
                  {french ? "Nom" : "Name"}
                  <input className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3" value={person.name} autoComplete="name" onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} />
                </label>
                <label className="block text-sm">
                  {french ? "Téléphone" : "Phone"}
                  <input type="tel" className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3" value={person.phone} autoComplete="tel" onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, phone: event.target.value } : row))} onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })} />
                </label>
                <label className="block text-sm">
                  {french ? "Lien" : "Relationship"}
                  <input className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3" value={person.relationship} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, relationship: event.target.value } : row))} />
                </label>
                <label className="block text-sm sm:col-span-2">
                  {french ? "Restriction ou note" : "Restriction or note"}
                  <input className="ke-input mt-1 w-full" value={person.note} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, note: event.target.value } : row))} onFocus={(event) => event.currentTarget.scrollIntoView({ block: "center" })} />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={person.restricted} onChange={(event) => setContacts((rows) => rows.map((row, i) => i === index ? { ...row, restricted: event.target.checked } : row))} />
                  {french ? "Non autorisé" : "Not authorized"}
                </label>
              </div>
            ))}
            {contacts.length < 4 ? (
              <Button type="button" variant="secondary" onClick={() => setContacts((rows) => [...rows, { name: "", phone: "", relationship: "", note: "", restricted: false }])}>
                {french ? "Ajouter une personne" : "Add a person"}
              </Button>
            ) : null}
          </div>
        ) : portfolioOn ? (
          <Field label={french ? "Personnes autorisées" : "People who can pick up"}>
            <textarea
              value={draft.pickupPeople}
              onChange={(event) => set("pickupPeople", event.target.value)}
              rows={2}
              placeholder={french ? "Un nom par ligne. Écrivez Aucun seulement s’il n’y en a pas." : "One name on each line."}
              className="w-full rounded-md border border-border bg-bg px-3 py-2"
            />
          </Field>
        ) : null}
        </div>
        {portfolioOn ? (
          <div className="space-y-3" id="portfolio-immunization">
            <label className="block text-sm">
              {french ? "Vaccins" : "Immunization"}
              <select
                className="mt-1 h-11 w-full rounded-md border border-border bg-bg px-3"
                value={draft.immunizationStatus || ""}
                onChange={(event) => set("immunizationStatus", event.target.value)}
              >
                <option value="">{french ? "Choisir" : "Choose"}</option>
                <option value="record">{french ? "Le dossier est au centre" : "Record is on file"}</option>
                <option value="exempt">{french ? "Exemption" : "Exemption"}</option>
                <option value="note">{french ? "Une note à la place" : "A note instead"}</option>
              </select>
            </label>
            <Field label={french ? "Note sur les vaccins" : "Immunization note"}>
              <textarea
                value={draft.immunizationNote || ""}
                onChange={(event) => set("immunizationNote", event.target.value)}
                rows={2}
                className="w-full rounded-md border border-border bg-bg px-3 py-2"
              />
            </Field>
            <Field label={french ? "Adresse à la maison" : "Home address"}>
              <input
                id="portfolio-address"
                value={draft.homeAddress || ""}
                onChange={(event) => set("homeAddress", event.target.value)}
                className="h-11 w-full rounded-md border border-border bg-bg px-3"
                autoComplete="street-address"
              />
            </Field>
          </div>
        ) : null}
      </Section>

      <Section title={t("childPerms")}>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={draft.photoOk}
            onChange={(e) => set("photoOk", e.target.checked)}
            className="size-5 accent-primary"
          />
          {t("photoOk")}
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={draft.sunscreenOk}
            onChange={(e) => set("sunscreenOk", e.target.checked)}
            className="size-5 accent-primary"
          />
          {t("sunscreenOk")}
        </label>
        <Field label={t("extraNotes")}>
          <textarea
            value={draft.notes}
            onChange={(e) => set("notes", e.target.value)}
            rows={3}
            className="w-full rounded-md border border-border bg-bg px-3 py-2"
          />
        </Field>
      </Section>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          {t("saveProfile")}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" data-ke="profile-cancel" onClick={onCancel}>
            {t("cancel")}
          </Button>
        ) : null}
        {draft.id ? (
          <DeleteChildControl
            child={{ id: draft.id, name: draft.name }}
            onDeleted={onSaved}
          />
        ) : null}
      </div>
      {saved ? (
        <p role="status" data-ke="child-saved" className="text-sm font-medium text-ok">
          {t("profileSaved")}
        </p>
      ) : null}
    </form>
  );
}

function Section({ title, children, warn }: { title: string; children: ReactNode; warn?: boolean }) {
  return (
    <fieldset className={`space-y-3 rounded-xl p-4 ring-1 ${warn ? "bg-danger/5 ring-danger/20" : "bg-surface ring-border"}`}>
      <legend className="px-1 font-display text-lg">{title}</legend>
      {children}
    </fieldset>
  );
}

function Field({
  label,
  required = false,
  french = false,
  children,
}: {
  label: string;
  required?: boolean;
  french?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block text-sm">
      <span className="text-muted">
        {label}
        {required ? <RequiredMark french={french} /> : null}
      </span>
      <div className="mt-1">{children}</div>
    </label>
  );
}
