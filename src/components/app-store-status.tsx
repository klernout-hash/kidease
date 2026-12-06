import { useState, type ReactNode } from "react";
import { appShareUrl, liveAppStores, type AppStoreTile } from "@/lib/app-stores";
import { useNativeHidesAdmin as useCapacitorShell } from "@/lib/use-native-shell";
import { useCopy } from "@/lib/use-copy";

function storeName(store: AppStoreTile, locale: string) {
  return locale === "fr" ? store.nameFr : store.nameEn;
}

export function AppStoreCard({
  id,
  name,
  href,
  subtitle,
  download,
  openInNewTab,
}: {
  id: AppStoreTile["id"];
  name: string;
  href: string | undefined;
  subtitle: string;
  download: string;
  openInNewTab?: boolean;
}) {
  return (
    <li
      className="min-w-0 rounded-xl bg-surface p-4 ring-1 ring-border"
      data-ke={`app-store-${id}`}
      data-live="1"
    >
      <p className="text-base font-semibold text-fg">{name}</p>
      <a
        href={href}
        target={openInNewTab ? "_blank" : undefined}
        rel="noopener noreferrer"
        className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-fg touch-manipulation"
        data-ke={`app-store-link-${id}`}
        aria-label={`${download} · ${name}`}
      >
        {download}
      </a>
      <p className="mt-2 text-sm text-muted">{subtitle}</p>
    </li>
  );
}

export function AppStoreStatus({
  compact = false,
  children,
}: {
  compact?: boolean;
  children?: ReactNode;
}) {
  const { t, locale } = useCopy();
  const [copied, setCopied] = useState(false);
  const native = useCapacitorShell();
  const stores = liveAppStores().filter(
    (store) => children === undefined || store.id !== "microsoft",
  );
  const shareUrl = appShareUrl("https://kidease.ca");

  async function share() {
    const payload = { title: "KidEase", text: t("appStoresShareText"), url: shareUrl };
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share(payload);
        return;
      } catch {
        /* The visitor dismissed the sheet. Offer the copy fallback. */
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  if (native)
    return children ? (
      <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</ul>
    ) : null;
  if (!stores.length && !children) return null;

  return (
    <section className={compact ? "mt-6" : "mt-8"} data-ke="app-store-status" aria-labelledby="app-store-status-title">
      <h2 id="app-store-status-title" className="font-display text-2xl text-fg">
        {t("appStoresTitle")}
      </h2>
      <p className="mt-2 max-w-2xl text-base leading-6 text-muted">{t("appStoresLead")}</p>
      <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((store) => (
          <AppStoreCard
            key={store.id}
            id={store.id}
            name={storeName(store, locale)}
            href={store.url ?? undefined}
            subtitle={t("storeAvailableNow")}
            download={t("appStoresDownload")}
            openInNewTab={store.id === "huawei"}
          />
        ))}
        {children}
      </ul>
      <button
        type="button"
        onClick={() => void share()}
        className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-surface-2 px-4 text-sm font-semibold text-fg ring-1 ring-border touch-manipulation"
        data-ke="app-store-share"
      >
        {copied ? t("appStoresCopied") : t("appStoresShare")}
      </button>
    </section>
  );
}
