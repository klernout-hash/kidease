import { AccountHeaderTiles } from "@/components/account-header-tiles";
import { useMounted } from "@/lib/use-mounted";
import { MenuRow } from "@/components/menu-row";
import { HistoryBack } from "@/components/history-back";
import { menuHighlight } from "@/lib/app-menu";
import { useRoleChrome } from "@/components/role-chrome";
import { useSessionDesks } from "@/components/session-desks";
import { SignedInDevices } from "@/components/signed-in-devices";
import { accountDeskPath, menuDeskPath, parentDeskPath, providerDeskPath } from "@/lib/desk-nav";
import type { MenuIconId } from "@/lib/menu-icons";
import { safetyText } from "@/lib/safety";
import { STORE } from "@/lib/store-listing";
import { Link, useRouterState } from "@tanstack/react-router";
import { ChevronRight, Globe, Search, X } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { AccountSecurity } from "@/components/account-security";
import { DeleteAccountPanel } from "@/components/delete-account-panel";
import { NotificationBell } from "@/components/notification-bell";
import { AppearanceControl } from "@/components/appearance-control";
import { CareCategoryIcon } from "@/components/care-category-icon";
import { signOut } from "@/lib/auth/client";
import { signOutTarget } from "@/lib/sign-out-target";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import {
  ageRangeLabel,
  AIRBNB_ACCOUNT_ROWS,
  airbnbPublicPlace,
  freshnessLine,
  maskEmail,
  maskPhone,
  readKnownLanguages,
  writeKnownLanguages,
  type AirbnbAccountRowId,
} from "@/lib/airbnb-ui";
import { airbnbCopy, type AirbnbCopy } from "@/lib/airbnb-ui-copy";
import { applyDocumentLocale, languageMeta, shippedLanguages } from "@/lib/languages";
import { localePath, localeSwitchHref } from "@/lib/locale-path";
import { queueLocaleSync, writeLocaleChoiceCookie } from "@/lib/locale-geo";
import { listingSubsidy, subsidyLabel } from "@/lib/fee-program";
import { photoUrl } from "@/lib/photo";
import { safeListingImageSrc } from "@/lib/listing-photo";
import { saveMyLocale } from "@/lib/server/account-prefs";
import { getMyContact, saveMyContact, type ContactProfile } from "@/lib/server/profile-contact";
import { useAppStore } from "@/lib/store";
import { useCopy } from "@/lib/use-copy";
import { NotificationPreferences } from "@/components/notification-preferences";
import { cn } from "@/lib/utils";
import type { DaycareCard, Locale } from "@/lib/types";

function useFr() {
  const { locale, t } = useCopy();
  return { locale, copy: airbnbCopy(locale), fr: locale === "fr", t };
}

/** Every licensed childcare class, plus the open-spots filter. Short labels already in the product dictionary. */
const CARE_CATEGORIES: { id: string; label: keyof AirbnbCopy; search?: Record<string, string> }[] = [
  { id: "all", label: "careAll" },
  { id: "child_care_centre", label: "careCentres", search: { fac: "child_care_centre" } },
  { id: "family_home", label: "careHomes", search: { fac: "family_home" } },
  { id: "group_home", label: "careGroup", search: { fac: "group_home" } },
  { id: "nursery_preschool", label: "careNursery", search: { fac: "nursery_preschool" } },
  { id: "school_age", label: "careSchool", search: { fac: "school_age" } },
  { id: "before_after", label: "careBefore", search: { cat: "before-after" } },
  { id: "open", label: "careOpen", search: { openings: "1" } },
];

function careCategoryOn(
  cat: (typeof CARE_CATEGORIES)[number],
  search: { fac?: unknown; cat?: unknown; openings?: unknown },
) {
  if (cat.id === "open") return search.openings === "1" || search.openings === 1;
  if (cat.id === "before_after") return search.cat === "before-after";
  if (cat.search?.fac) return search.fac === cat.search.fac;
  return !search.fac && search.cat !== "before-after" && search.openings !== "1" && search.openings !== 1;
}

export function AirbnbCareCategories() {
  const { locale, copy, t } = useFr();
  const search = useRouterState({
    select: (s) => (s.location.search ?? {}) as { fac?: unknown; cat?: unknown; openings?: unknown },
  });
  return (
    <div className="ke-airbnb-cats" data-ke="airbnb-care-cats" role="navigation" aria-label={t("railByCare")}>
      {CARE_CATEGORIES.map((cat, index) => {
        const on = careCategoryOn(cat, search);
        const label = copy[cat.label];
        return (
          <Link
            key={cat.id}
            to={localePath(cat.search ? "/search" : "/", locale)}
            {...(cat.search ? { search: cat.search as never } : {})}
            data-ke={`airbnb-care-${cat.id}`}
            className={cn("ke-airbnb-cat touch-manipulation rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", on && "is-on")}
            aria-current={on ? "page" : undefined}
          >
            <CareCategoryIcon id={cat.id} index={index} />
            <span className="ke-airbnb-cat-label">{label}</span>
          </Link>
        );
      })}
    </div>
  );
}

export function AirbnbHome({
  listings,
  place,
  search,
}: {
  listings: DaycareCard[];
  place: string;
  search?: ReactNode;
  /** Kept so older callers still type-check. The icon row replaces the text chips. */
  showChips?: boolean;
}) {
  const { locale, copy } = useFr();
  const rows = listings.slice(0, 8);
  return (
    <section className="ke-airbnb-phone-only ke-airbnb-screen" data-ke="airbnb-home">
      <div className="ke-airbnb-sticky">
        {search ?? (
          <Link
            to={localePath("/search", locale)}
            data-ke="airbnb-pill"
            className="ke-airbnb-pill"
          >
            <Search aria-hidden="true" />
            <span>{copy.findNear}</span>
          </Link>
        )}
        <AirbnbCareCategories />
      </div>
      {rows.length ? (
        <p className="ke-airbnb-count" data-ke="airbnb-count">
          {copy.nearby.replace("{n}", String(rows.length))}
          {place ? ` · ${place}` : ""}
        </p>
      ) : (
        <p className="ke-airbnb-count">{copy.emptyHome}</p>
      )}
      <div className="ke-airbnb-rail" data-ke="airbnb-rail">
        {rows.map((row) => {
          const photo = safeListingImageSrc(row.photos?.find((p) => safeListingImageSrc(p)));
          const where = airbnbPublicPlace(row);
          const ages = ageRangeLabel(row.ageMinMonths, row.ageMaxMonths, locale);
          const fresh = freshnessLine(row.spotsUpdatedAt || row.lastVacancyUpdatedAt, locale);
          const subsidy = listingSubsidy(row);
          const fee = subsidy ? ((subsidy.subsidy_type === "ten" || subsidy.subsidy_type === "ten_max") ? (locale === "fr" ? "10\u00a0$\u00a0CA/jour" : "CA$10/day") : subsidyLabel(subsidy, locale)) : "";
          return (
            <Link
              key={row.id}
              to={localePath(`/daycare/${row.slug}`, locale)}
              className="ke-airbnb-card"
              data-ke="airbnb-card"
            >
              <span className="ke-airbnb-photo">
                {photo ? <img src={photoUrl(photo, 800)} alt="" /> : null}
                {subsidy && fee ? (
                  <span
                    data-ke="card-fee-pill"
                    data-subsidy-type={subsidy.subsidy_type}
                    className="ke-airbnb-fee"
                  >
                    {fee}
                  </span>
                ) : null}
              </span>
              <span className="ke-airbnb-card-title">{locale === "fr" && row.nameFr ? row.nameFr : row.name}</span>
              {where ? <span className="ke-airbnb-card-meta">{where}</span> : null}
              {ages ? <span className="ke-airbnb-card-meta">{ages}</span> : null}
              {fresh ? <span className="ke-airbnb-card-meta">{fresh}</span> : null}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function AirbnbMenu({
  onAccount,
}: {
  onAccount: () => void;
}) {
  const { locale, copy } = useFr();
  const { user } = useCurrentUserState();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const name = user?.displayName || user?.primaryEmail || copy.account;
  const lang = languageMeta(locale).native;
  return (
    <section className="ke-airbnb-phone-only ke-airbnb-screen" data-ke="airbnb-menu">
      <header className="ke-airbnb-title-row">
        <h1>{copy.menu}</h1>
        {user ? <NotificationBell /> : null}
      </header>
      {user ? null : (
        <Link
          to={localePath("/login", locale)}
          search={{ intent: "in", next: localePath("/menu", locale) }}
          className="ke-press mt-4 flex min-h-24 items-center rounded-[1.25rem] bg-primary px-5 text-lg font-semibold text-primary-fg touch-manipulation"
          data-ke="menu-sign-in"
        >
          {locale === "fr" ? "Se connecter ou créer un compte" : "Sign in or create account"}
        </Link>
      )}
      {user ? (
        <Link
          to={localePath("/menu", locale)}
          search={{ screen: "account" }}
          className="ke-airbnb-profile"
          data-ke="airbnb-profile"
        >
          <span className="ke-airbnb-avatar" aria-hidden="true">
            {(user.displayName || "K").slice(0, 1).toUpperCase()}
          </span>
          <span>
            <strong>{name}</strong>
            <em>{copy.viewProfile}</em>
          </span>
        </Link>
      ) : null}
      {user ? (
        <button type="button" className="ke-airbnb-row" data-ke="airbnb-row-account" onClick={onAccount}>
          <span>{copy.account}</span>
          <ChevronRight aria-hidden="true" />
        </button>
      ) : null}
      <Link to={localePath("/menu", locale)} search={{ section: "help" }} className="ke-airbnb-row">
        <span>{locale === "fr" ? "Aide" : "Get help"}</span>
        <ChevronRight aria-hidden="true" />
      </Link>
      <Link to={localePath("/menu", locale)} search={{ section: "legal" }} className="ke-airbnb-row">
        <span>{copy.legal}</span>
        <ChevronRight aria-hidden="true" />
      </Link>
      <Link
        to={localePath("/menu", locale)}
        search={{ screen: "language" }}
        className="ke-airbnb-globe"
        data-ke="airbnb-globe"
      >
        <Globe aria-hidden="true" />
        <span>{lang}</span>
      </Link>
      <p className="sr-only">{pathname}</p>
    </section>
  );
}

const ACCOUNT_ICONS: Record<AirbnbAccountRowId, MenuIconId> = {
  personal: "profile",
  security: "security",
  privacy: "privacy",
  notifications: "notifications",
  payments: "wallet",
  language: "language",
  accessibility: "accessibility",
  appearance: "appearance",
};

export function AirbnbAccount({ pane }: { pane?: "personal" | "security" | "privacy" | "payments" }) {
  const { locale, copy, t } = useFr();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { user } = useCurrentUserState();
  const chrome = useRoleChrome();
  const { session, sticky } = useSessionDesks();
  const host = menuHighlight({ role: chrome.role, ownsCentre: Boolean(session?.ownsCentre), currentDesk: sticky }) === "create";
  const menu = menuDeskPath(pathname);
  const provider = providerDeskPath(pathname);
  const parent = parentDeskPath(pathname);
  const accountHref = `${menu}?screen=account`;

  if (pane === "personal") return <AirbnbPersonal fallbackHref={accountHref} />;
  if (pane === "security") {
    return (
      <AirbnbSubpage title={copy.security} fallbackHref={accountHref}>
        {user ? (
          <>
            <AccountSecurity email={user.primaryEmail || ""} />
            <SignedInDevices />
            <MenuRow
              label={copy.signOut}
              icon="logout"
              variant="grouped"
              dataMarker="airbnb-security-sign-out"
              onClick={() => void signOut(signOutTarget({ role: chrome.role, pathname, locale }))}
            />
          </>
        ) : null}
      </AirbnbSubpage>
    );
  }
  if (pane === "privacy") {
    return (
      <AirbnbSubpage title={copy.privacy} fallbackHref={accountHref}>
        <MenuRow to={menu} search={{ screen: "blocked" }} label={safetyText(locale).blockedListTitle} icon="privacy" marker="blocked" />
        <DeleteAccountPanel signedIn={Boolean(user)} />
      </AirbnbSubpage>
    );
  }
  if (pane === "payments" && host) {
    return (
      <AirbnbSubpage title={copy.paymentsAndPayouts} fallbackHref={accountHref}>
        <MenuRow to={menu} search={{ screen: "earnings" }} label={t("earningsPayments")} icon="wallet" marker="account-payments" />
        <MenuRow to={menu} search={{ screen: "earnings", view: "payouts" }} label={copy.payouts} icon="benefits" marker="account-payouts" />
      </AirbnbSubpage>
    );
  }

  const searchForRow = (id: AirbnbAccountRowId): Record<string, string> => {
    if (id === "payments" && !host) return { section: "wallet" };
    if (id === "personal" || id === "security" || id === "privacy" || id === "payments") return { screen: "account", pane: id };
    return { screen: id };
  };

  return (
    <main className="ke-account-column" data-ke="airbnb-account">
      <HistoryBack className="ke-account-back" fallbackHref={menu} fallbackLabel={t("navMenu")} />
      {user && !chrome.guestView ? (
        <AccountHeaderTiles role={host ? "provider" : "parent"} name={user.displayName || copy.account} />
      ) : null}
      <h1>{copy.account}</h1>
      <nav aria-label={copy.account}>
        {AIRBNB_ACCOUNT_ROWS.map((id) => (
          <MenuRow
            key={id}
            to={id === "payments" && !host ? accountDeskPath(pathname) : menu}
            search={searchForRow(id)}
            label={id === "payments" && host ? copy.paymentsAndPayouts : id === "appearance" ? t("appearance") : copy[id]}
            icon={ACCOUNT_ICONS[id]}
            variant="account"
            marker={`airbnb-row-${id}`}
            dataMarker={`airbnb-row-${id}`}
          />
        ))}
      </nav>
      <nav className="ke-account-role" aria-labelledby="account-role-heading">
        <h2 id="account-role-heading">{host ? copy.centreGroup : copy.familyGroup}</h2>
        {host ? (
          <>
            <MenuRow to={provider} search={{ desk: "listings" }} label={copy.centreProfile} icon="daycare" variant="account" marker="centre-profile" />
            <MenuRow to={provider} search={{ desk: "employees" }} label={copy.staff} icon="team" variant="account" marker="staff" />
            <MenuRow to={provider} search={{ desk: "licence" }} label={copy.licenceDocuments} icon="terms" variant="account" marker="licence-documents" />
          </>
        ) : (
          <>
            <MenuRow to={parent} search={{ tab: "children" }} label={t("children")} icon="parent" variant="account" marker="account-children" />
            <MenuRow to={parent} search={{ tab: "family" }} label={copy.coParent} icon="team" variant="account" marker="co-parent" />
          </>
        )}
      </nav>
      <p className="mt-[calc(28rem/14)] text-[length:calc(13rem/14)] text-muted">Version {STORE.version} ({STORE.build})</p>
    </main>
  );
}

export function AirbnbPreferences({ screen }: { screen: "appearance" | "accessibility" }) {
  const { locale, copy, t } = useFr();
  return (
    <AirbnbSubpage title={screen === "appearance" ? t("appearance") : copy.accessibility} fallbackHref={localePath("/menu", locale)}>
      <AppearanceControl />
      {screen === "accessibility" ? <p className="ke-airbnb-help">{copy.motionNote}</p> : null}
    </AirbnbSubpage>
  );
}

function AirbnbSubpage({ title, fallbackHref, children }: { title: string; fallbackHref: string; children: ReactNode }) {
  const { copy } = useFr();
  return (
    <main className="ke-account-column" data-ke="airbnb-subpage">
      <HistoryBack className="ke-account-back" fallbackHref={fallbackHref} fallbackLabel={copy.back} />
      <h1>{title}</h1>
      {children}
    </main>
  );
}

type EditField = "name" | "phone" | "bio";

export function AirbnbPersonal({ fallbackHref }: { fallbackHref: string }) {
  const { copy } = useFr();
  const { user } = useCurrentUserState();
  const [contact, setContact] = useState<ContactProfile | null>(null);
  const [editing, setEditing] = useState<EditField | null>(null);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    let live = true;
    void getMyContact()
      .then((row) => {
        if (live) setContact(row);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [user]);

  if (!user) {
    return (
      <AirbnbSubpage title={copy.personal} fallbackHref={fallbackHref}>
        <Link to="/login" search={{ next: "/menu?screen=account" }} className="ke-airbnb-pill-btn">
          {copy.signIn}
        </Link>
      </AirbnbSubpage>
    );
  }

  const email = contact?.email || user.primaryEmail || "";
  const fields: { id: EditField; label: string; value: string; help: string; masked: string }[] = [
    {
      id: "name",
      label: copy.name,
      value: contact?.name || user.displayName || "",
      help: copy.nameHelp,
      masked: contact?.name || user.displayName || "",
    },
    {
      id: "phone",
      label: copy.phone,
      value: contact?.phone || "",
      help: copy.phoneHelp,
      masked: maskPhone(contact?.phone || ""),
    },
    {
      id: "bio",
      label: copy.about,
      value: contact?.bio || "",
      help: copy.aboutHelp,
      masked: contact?.bio || "",
    },
  ];

  async function save(field: EditField) {
    if (!contact || saving) return;
    setSaving(true);
    setNote("");
    try {
      const next = await saveMyContact({
        data: {
          name: field === "name" ? draft : contact.name,
          phone: field === "phone" ? draft : contact.phone,
          bio: field === "bio" ? draft : contact.bio,
        },
      });
      setContact(next);
      setEditing(null);
      setNote(copy.saved);
    } catch {
      setNote(copy.cancel);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AirbnbSubpage title={copy.personal} fallbackHref={fallbackHref}>
      <div data-ke="airbnb-personal">
        <div className={cn("ke-airbnb-info", editing && "is-dim")}>
          <div>
            <span>{copy.email}</span>
            <strong>{maskEmail(email) || email}</strong>
          </div>
          <p className="ke-airbnb-help">{copy.emailHelp}</p>
        </div>
        {fields.map((field) => {
          const open = editing === field.id;
          const dim = Boolean(editing && !open);
          return (
            <div key={field.id} className={cn("ke-airbnb-info", dim && "is-dim")} data-ke={`airbnb-field-${field.id}`}>
              <div>
                <span>{field.label}</span>
                {open ? null : <strong>{field.id === "phone" ? field.masked || "—" : field.masked || "—"}</strong>}
              </div>
              {open ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void save(field.id);
                  }}
                >
                  <label className="ke-airbnb-field">
                    <span>{field.label}</span>
                    <input value={draft} onChange={(event) => setDraft(event.target.value)} autoFocus />
                  </label>
                  <p className="ke-airbnb-help">{field.help}</p>
                  <div className="ke-airbnb-actions">
                    <button type="submit" className="ke-airbnb-pill-btn" disabled={saving} data-ke="airbnb-save">
                      {copy.save}
                    </button>
                    <button type="button" className="ke-airbnb-text-btn" data-ke="airbnb-cancel" onClick={() => setEditing(null)}>
                      {copy.cancel}
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  className="ke-airbnb-text-btn"
                  data-ke={`airbnb-edit-${field.id}`}
                  disabled={Boolean(editing)}
                  onClick={() => {
                    setEditing(field.id);
                    setDraft(field.value);
                    setNote("");
                  }}
                >
                  {copy.edit}
                </button>
              )}
            </div>
          );
        })}
        {note ? <p role="status">{note}</p> : null}
      </div>
    </AirbnbSubpage>
  );
}

export function AirbnbLanguage() {
  const mounted = useMounted();
  const { locale, copy } = useFr();
  const { t } = useCopy();
  const beta = ` (${t("languageBeta")})`;
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const setLocale = useAppStore((s) => s.setLocale);
  const { user } = useCurrentUserState();
  const [open, setOpen] = useState(false);
  const [known, setKnown] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const titleId = useId();

  useEffect(() => {
    const saved = readKnownLanguages();
    setKnown(saved);
    setPicked(saved);
  }, []);

  function choose(code: Locale) {
    writeLocaleChoiceCookie(code);
    setLocale(code, { lock: true });
    applyDocumentLocale(code);
    const path = typeof window !== "undefined" ? window.location.pathname : pathname;
    const search = typeof window !== "undefined" ? window.location.search : "";
    const dest = localeSwitchHref(path, search, code);
    if (user && dest) queueLocaleSync();
    if (user) void saveMyLocale({ data: { locale: code } }).catch(() => queueLocaleSync());
    if (dest) window.location.assign(dest);
  }

  const current = languageMeta(locale);
  const dirty = picked.slice().sort().join() !== known.slice().sort().join();
  const languages = shippedLanguages().filter((lang) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return lang.native.toLowerCase().includes(q) || lang.nameEn.toLowerCase().includes(q);
  });

  return (
    <section className="ke-account-column" data-ke="airbnb-language">
      <HistoryBack className="ke-account-back" fallbackHref={localePath("/menu", locale)} fallbackLabel={copy.back} />
      <h1>{copy.language}</h1>
      <article className="ke-airbnb-lang-card">
        <p>{copy.appLanguage}</p>
        <strong>{current.native}{current.code === "ar" ? beta : ""}</strong>
        <p className="ke-airbnb-help">{copy.editLanguage}</p>
        <div className="ke-airbnb-lang-list" role="radiogroup" aria-label={copy.appLanguage}>
          {shippedLanguages().map((lang) => (
            <button
              key={lang.code}
              type="button"
              role="radio"
              aria-checked={lang.code === locale}
              data-ke={`airbnb-locale-${lang.code}`}
              className={cn("ke-airbnb-lang", lang.code === locale && "is-on")}
              disabled={!mounted}
              onClick={() => choose(lang.code)}
            >
              <span>{lang.native}{lang.code === "ar" ? beta : ""}</span>
              {lang.code === locale ? <span aria-hidden="true">✓</span> : null}
            </button>
          ))}
        </div>
      </article>
      <div className="ke-airbnb-known">
        <h2>{copy.knownLanguages}</h2>
        <button type="button" className="ke-airbnb-outline" data-ke="airbnb-add-languages" onClick={() => setOpen(true)}>
          {copy.addLanguages}
        </button>
        {known.length ? <p>{known.map((code) => languageMeta(code as Locale).native).join(" · ")}</p> : null}
      </div>
      {open ? (
        <div className="ke-airbnb-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} data-ke="airbnb-lang-sheet">
          <button type="button" className="ke-airbnb-x" aria-label={copy.close} onClick={() => setOpen(false)}>
            <X />
          </button>
          <h2 id={titleId}>{copy.addLanguages}</h2>
          <input
            className="ke-airbnb-field-input"
            value={query}
            placeholder={copy.languageSearch}
            aria-label={copy.languageSearch}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className="ke-airbnb-lang-list">
            {languages.map((lang) => {
              const on = picked.includes(lang.code);
              return (
                <button
                  key={lang.code}
                  type="button"
                  aria-pressed={on}
                  className={cn("ke-airbnb-lang", on && "is-on")}
                  onClick={() =>
                    setPicked((currentCodes) =>
                      currentCodes.includes(lang.code)
                        ? currentCodes.filter((code) => code !== lang.code)
                        : [...currentCodes, lang.code],
                    )
                  }
                >
                  <span>{lang.native}{lang.code === "ar" ? beta : ""}</span>
                  <span aria-hidden="true">{on ? "✓" : ""}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="ke-airbnb-pill-btn"
            disabled={!dirty}
            data-ke="airbnb-lang-save"
            onClick={() => {
              writeKnownLanguages(picked);
              setKnown(picked);
              setOpen(false);
            }}
          >
            {copy.save}
          </button>
        </div>
      ) : null}
    </section>
  );
}

export function AirbnbAlerts() {
  return (
    <section className="ke-airbnb-phone-only ke-airbnb-screen" data-ke="airbnb-alerts">
      <NotificationPreferences />
    </section>
  );
}

export function AirbnbListingPhone({
  name,
  photo,
  place,
  freshness,
  action,
  onAction,
}: {
  name: string;
  photo?: string;
  place: string;
  freshness: string;
  action: "message" | "tour";
  onAction: () => void;
}) {
  const { copy } = useFr();
  const label = action === "message" ? copy.message : copy.tour;
  return (
    <section className="ke-airbnb-phone-only ke-airbnb-screen" data-ke="airbnb-listing">
      <span className="ke-airbnb-photo ke-airbnb-photo-hero">
        {safeListingImageSrc(photo) ? <img src={photoUrl(safeListingImageSrc(photo), 960)} alt="" /> : null}
      </span>
      <h1 data-ke="airbnb-listing-name">{name}</h1>
      {place ? <p className="ke-airbnb-card-meta">{place}</p> : null}
      {freshness ? <p className="ke-airbnb-card-meta" data-ke="airbnb-freshness">{freshness}</p> : null}
      <button type="button" className="ke-airbnb-pill-btn" data-ke="airbnb-listing-action" onClick={onAction}>
        {label}
      </button>
    </section>
  );
}
