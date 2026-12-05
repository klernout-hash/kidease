import type { ReactNode } from "react";
import { StandaloneSiteHeader } from "@/components/desk-header";
import { GovHelp } from "@/components/gov/gov-help";
import { GovSectionStrip } from "@/components/gov/gov-section-strip";
import type { PackMode } from "@/lib/compliance/mode";

export function ComplianceFrame({
  locale,
  title,
  copy,
  mode,
  gov,
  children,
}: {
  locale: "en" | "fr";
  title: string;
  copy: { what: string; why: string; help: string; home: string; off: string; practice: string };
  mode: PackMode;
  gov?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="w-full min-h-dvh overflow-x-hidden bg-bg text-fg pb-[env(safe-area-inset-bottom)] pl-[var(--ke-safe-left,env(safe-area-inset-left))] pr-[var(--ke-safe-right,env(safe-area-inset-right))]">
      <StandaloneSiteHeader locale={locale} />
      {/* Home is the header's logo. Help stays one tap away, under the shared header. */}
      <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-end gap-2 px-4 pt-4">
        {gov ? <GovHelp locale={locale} /> : null}
        <a
          href="/help"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-border bg-surface px-4 text-sm font-medium touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {copy.help}
        </a>
      </div>
      <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-4">
        <p className="text-sm font-medium text-muted">{copy.what}</p>
        <h1 className="mt-1 font-display text-3xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-base">{copy.why}</p>
        {gov ? <GovSectionStrip locale={locale} /> : null}
        {mode === "off" ? <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm ring-1 ring-border">{copy.off}</p> : null}
        {mode === "dry_run" ? (
          <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm ring-1 ring-border" role="status">
            {copy.practice}
          </p>
        ) : null}
        <div className="mt-6">{children}</div>
      </main>
    </div>
  );
}
