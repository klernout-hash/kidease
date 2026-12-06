import { AppStoreCard } from "@/components/app-store-status";
import { storeGapCopy } from "@/lib/copy-store-gaps";
import { useCopy } from "@/lib/use-copy";

export function MicrosoftStoreLink({ href }: { href: string | null }) {
  const { t, locale } = useCopy();
  if (!href) return null;
  return (
    <AppStoreCard
      id="microsoft"
      name={t("storeMicrosoftName")}
      href={href}
      subtitle={storeGapCopy(locale).microsoftSubtitle}
      download={t("appStoresDownload")}
      openInNewTab
    />
  );
}
