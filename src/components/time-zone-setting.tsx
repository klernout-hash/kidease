import { useId } from "react";
import { ChevronDown, Clock, Globe } from "lucide-react";
import { toast } from "sonner";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { hapticError, hapticSelection, hapticSuccess } from "@/lib/native";
import { CANADA_TIME_ZONES, canadaZoneOption, timeZoneShortLabel } from "@/lib/time-zone";
import { deviceSettingsCopy } from "@/lib/time-zone-copy";
import { chooseTimeZone, setTimeZoneAuto, useTimeZoneSetting } from "@/lib/time-zone-sync";
import { useCopy } from "@/lib/use-copy";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

const glyph = "size-5 shrink-0 text-fg";

/**
 * "Set time zone automatically" switch with a "Time zone" row under it,
 * like a phone's own settings. Signed-in accounts only (the zone is saved
 * on the account). `menu` = rows inside the Menu list; `card` = Account page.
 */
export function TimeZoneSetting({ variant = "menu" }: { variant?: "menu" | "card" }) {
  const { locale } = useCopy();
  const lang = locale === "fr" ? "fr" : "en";
  const c = deviceSettingsCopy(lang);
  const { user } = useCurrentUserState();
  const mounted = useMounted();
  const setting = useTimeZoneSetting();
  const switchId = useId();
  const selectId = useId();
  if (!user) return null;

  // SSR has no device zone; show the switch state only after mount.
  const auto = mounted ? setting.auto : true;
  const zone = mounted ? setting.zone : null;
  const label = zone ? timeZoneShortLabel(zone, lang) : c.zoneUnknown;
  const pickValue = canadaZoneOption(zone)?.zone ?? "";
  const row = cn(
    "flex min-h-14 items-center justify-between gap-3 border-b border-border text-[15px] text-fg",
    variant === "menu" ? "px-1" : "py-1 last:border-b-0",
  );

  const onAuto = (next: boolean) => {
    void hapticSelection();
    void setTimeZoneAuto(user.id, next);
  };

  const onPick = (next: string) => {
    if (!next) return;
    void hapticSelection();
    void chooseTimeZone(user.id, next).then((ok) => {
      if (ok) {
        void hapticSuccess();
        toast.success(c.saved);
      } else {
        void hapticError();
        toast.error(c.saveFailed);
      }
    });
  };

  const rows = (
    <>
      <div className={row} data-ke="tz-auto-row">
        <span className="flex min-w-0 items-center gap-3">
          {variant === "menu" ? <Clock className={glyph} strokeWidth={2.25} aria-hidden /> : null}
          <span className="min-w-0">
            <label htmlFor={switchId} className="block leading-5">
              {c.autoLabel}
            </label>
            {variant === "card" ? <span className="mt-0.5 block text-sm leading-5 text-muted">{c.autoHint}</span> : null}
          </span>
        </span>
        <input
          id={switchId}
          type="checkbox"
          role="switch"
          className="ke-switch"
          checked={auto}
          aria-checked={auto}
          disabled={!mounted}
          data-ke="tz-auto"
          onChange={(event) => onAuto(event.target.checked)}
        />
      </div>
      <div className={row} data-ke="tz-zone-row" data-auto={auto ? "on" : "off"}>
        <span className="flex min-w-0 items-center gap-3">
          {variant === "menu" ? <Globe className={glyph} strokeWidth={2.25} aria-hidden /> : null}
          <label htmlFor={auto ? undefined : selectId} className="leading-5">
            {c.zoneLabel}
          </label>
        </span>
        {auto ? (
          <span className="min-w-0 text-right text-[15px] text-muted" data-ke="tz-zone-value" aria-live="polite">
            {label}
          </span>
        ) : (
          <span className="relative inline-flex min-h-11 min-w-0 max-w-[60%] items-center">
            <select
              id={selectId}
              value={pickValue}
              data-ke="tz-zone-select"
              onChange={(event) => onPick(event.target.value)}
              className="ke-lang-select h-11 min-h-11 w-full min-w-0 cursor-pointer touch-manipulation truncate rounded-full border-0 bg-transparent pl-3 pr-7 text-right text-[15px] font-medium text-fg"
            >
              {pickValue ? null : (
                <option value="" disabled>
                  {c.zonePick}
                </option>
              )}
              {CANADA_TIME_ZONES.map((option) => (
                <option key={option.zone} value={option.zone}>
                  {lang === "fr" ? option.fr : option.en}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-1.5 size-4 text-muted" aria-hidden />
          </span>
        )}
      </div>
    </>
  );

  if (variant === "menu") return <div data-ke="tz-setting">{rows}</div>;
  return (
    <section className="mt-6 rounded-xl bg-surface p-5 shadow-card ring-1 ring-border" data-ke="tz-setting" aria-labelledby={`${switchId}-h`}>
      <h2 id={`${switchId}-h`} className="text-sm font-medium text-fg">
        {c.section}
      </h2>
      <div className="mt-2">{rows}</div>
    </section>
  );
}
