import { useEffect, useState } from "react";

/**
 * Today's date for a desk header, safe to hydrate.
 *
 * The server formats the date in UTC with its own locale data. The device can
 * be on another calendar day (evening in Canada is already tomorrow in UTC) and
 * can spell the same day differently (Android 12's WebView 91 writes "Dec." where
 * the server writes "Dec"). Text that differs from the server's is a hydration
 * mismatch: React logs error #418 and re-renders that part of the page.
 *
 * So the server's text is kept through hydration, and once mounted the label is
 * drawn again from this device's clock. The key change makes React replace the
 * node; without it React would see "same text as my last render" and leave the
 * server's text on screen.
 */
export function DeviceDate({
  locale,
  options,
  now,
}: {
  locale: string;
  options: Intl.DateTimeFormatOptions;
  /** A fixed clock for tests and previews. */
  now?: Date;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <span key={mounted ? "device" : "server"} suppressHydrationWarning data-ke="device-date">
      {(now ?? new Date()).toLocaleDateString(locale, options)}
    </span>
  );
}
