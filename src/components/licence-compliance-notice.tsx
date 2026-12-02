import { Fragment, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AlertTriangle, ShieldAlert } from "lucide-react";
import { intlLocale } from "@/lib/languages";
import { fillLicenceNotice, licenceCompliance, licenceNotice, type LicenceNotice } from "@/lib/licence-compliance";
import { useCopy } from "@/lib/use-copy";
import type { Daycare } from "@/lib/types";

/** Same amber and red as the listing action list: above 4.5:1 on their pale fills. */
const TONE = {
  warning: { box: "border-[#9a3412] bg-[#fffbeb] text-[#7c2d12]", icon: "text-[#9a3412]" },
  danger: { box: "border-[#b42318] bg-[#fff5f5] text-[#7f1d1d]", icon: "text-[#b42318]" },
} as const;

type Item = { id: string; name: string; notice: LicenceNotice };

function longDate(iso: string | null, locale: string): string {
  if (!iso) return "";
  const at = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return iso;
  return at.toLocaleDateString(intlLocale(locale), { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}

/**
 * Tells the centre when the licence on its listing is expired, suspended, revoked
 * or due within 60 days. The centre sees it on every desk page until it is fixed.
 * Parents never see this.
 *
 * "Today" and the date format come from the device, so this renders after mount only.
 * The server never prints it, which keeps hydration exact on every WebView.
 */
export function LicenceComplianceNotice({ listings, canFix }: { listings: Daycare[]; canFix: boolean }) {
  const { locale, t } = useCopy();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  if (!now) return null;

  const items: Item[] = [];
  for (const listing of listings) {
    const notice = licenceNotice(licenceCompliance({ licenseStatus: listing.licenseStatus, licenseExpiry: listing.licenseExpiry }, now));
    if (notice) items.push({ id: listing.id, name: (listing.name || "").trim() || listing.id, notice });
  }
  if (!items.length) return null;
  // Red first.
  items.sort((a, b) => Number(b.notice.tone === "danger") - Number(a.notice.tone === "danger"));

  return (
    <section className="mb-4" data-ke="licence-compliance-notice" aria-labelledby="licence-compliance-title">
      <h2 id="licence-compliance-title" className="sr-only">
        {t("licenceNoticeTitle")}
      </h2>
      <ul className="space-y-2">
        {items.map(({ id, name, notice }) => {
          const tone = TONE[notice.tone];
          const Icon = notice.tone === "danger" ? ShieldAlert : AlertTriangle;
          return (
            <li
              key={id}
              className={`rounded-xl border px-3 py-3 ${tone.box}`}
              data-ke="licence-compliance-item"
              data-tone={notice.tone}
              data-state={notice.sentenceKey}
            >
              <div className="flex items-start gap-3">
                <Icon className={`mt-0.5 size-5 shrink-0 ${tone.icon}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold uppercase tracking-wide">{t(notice.labelKey)}</p>
                  <p className="mt-1 text-sm hyphens-none">
                    {/* The centre name is its own direction island, so an English name does not flip an Arabic sentence. */}
                    {t(notice.sentenceKey)
                      .split("{name}")
                      .map((part, index) => (
                        <Fragment key={index}>
                          {index > 0 ? <bdi>{name}</bdi> : null}
                          {fillLicenceNotice(part, {
                            name: "",
                            date: longDate(notice.expiry, locale),
                            deadline: longDate(notice.deadline, locale),
                          })}
                        </Fragment>
                      ))}
                  </p>
                  {canFix ? (
                    <Link
                      to="/provider"
                      search={{ desk: "licence", focus: "license", centre: id }}
                      className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4"
                      data-ke="licence-compliance-fix"
                    >
                      {t("licenceNoticeFix")}
                    </Link>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
