import { useId, useSyncExternalStore } from "react";
import { Vibrate } from "lucide-react";
import { readDevicePref, subscribeDevicePrefs, writeDevicePref } from "@/lib/device-prefs";
import { hapticSelection, hapticsSupported } from "@/lib/native";
import { deviceSettingsCopy } from "@/lib/time-zone-copy";
import { useCopy } from "@/lib/use-copy";
import { useMounted } from "@/lib/use-mounted";
import { cn } from "@/lib/utils";

const readHaptics = () => readDevicePref("haptics");

/**
 * "Haptics  On" switch. Only in the iOS / Android apps where Capacitor
 * Haptics is built in; hidden on the website, where it would do nothing.
 */
export function HapticsSetting({ variant = "menu" }: { variant?: "menu" | "card" }) {
  const { locale } = useCopy();
  const c = deviceSettingsCopy(locale);
  const mounted = useMounted();
  const on = useSyncExternalStore(subscribeDevicePrefs, readHaptics, () => true);
  const id = useId();
  if (!mounted || !hapticsSupported()) return null;

  const control = (
    <div
      className={cn(
        "flex min-h-14 items-center justify-between gap-3 border-b border-border text-[15px] text-fg",
        variant === "menu" ? "px-1" : "py-1 last:border-b-0",
      )}
      data-ke="haptics-row"
    >
      <span className="flex min-w-0 items-center gap-3">
        {variant === "menu" ? <Vibrate className="size-5 shrink-0 text-fg" strokeWidth={2.25} aria-hidden /> : null}
        <span className="min-w-0">
          <label htmlFor={id} className="block leading-5">
            {c.hapticsLabel}
          </label>
          {variant === "card" ? <span className="mt-0.5 block text-sm leading-5 text-muted">{c.hapticsHint}</span> : null}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span className="text-right text-xs font-semibold text-muted" aria-hidden>
          {on ? c.on : c.off}
        </span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          className="ke-switch"
          checked={on}
          aria-checked={on}
          data-ke="haptics-toggle"
          onChange={(event) => {
            writeDevicePref("haptics", event.target.checked);
            // Buzz once to confirm On; nothing when turning it Off.
            if (event.target.checked) void hapticSelection();
          }}
        />
      </span>
    </div>
  );

  if (variant === "menu") return control;
  return (
    <section className="mt-6 rounded-xl bg-surface p-5 shadow-card ring-1 ring-border" data-ke="haptics-setting">
      {control}
    </section>
  );
}
