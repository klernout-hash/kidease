import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { CopyKey } from "@/lib/copy";
import type { DemoWorkspacePage } from "@/lib/server/demo-workspace";
import type { LoadResult, MarkResult } from "@/lib/server/demo-workspace-store";

type Props = {
  page: DemoWorkspacePage;
  t: (key: CopyKey) => string;
  onMark: (email: string, on: boolean) => Promise<MarkResult>;
  onRebuild: (action: "load" | "reset") => Promise<LoadResult | { ok: false; code: "failed" }>;
};

const MARK_ERRORS: Record<Exclude<MarkResult, { ok: true }>["code"], CopyKey> = {
  email: "adminDemoErrEmail",
  domain: "adminDemoErrDomain",
  operator: "adminDemoErrOperator",
  missing: "adminDemoErrMissing",
  staff: "adminDemoErrStaff",
};

/** Admin > Demo workspace. Mark the three demo accounts, then load or reset the data. */
export function AdminDemoWorkspacePage({ page, t, onMark, onRebuild }: Props) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  if (!page.ok) {
    return (
      <p role="alert" className="rounded-2xl bg-surface p-4 text-sm ring-1 ring-border">
        {t("adminDemoErrMigration")}
      </p>
    );
  }

  const allFlagged = page.accounts.every((a) => a.flagged);

  async function mark(target: string, on: boolean) {
    setBusy(`mark:${target}:${on}`);
    setStatus(null);
    try {
      const r = await onMark(target, on);
      if (r.ok) {
        setStatus({ tone: "ok", text: t("adminDemoMarked") });
        setEmail("");
      } else setStatus({ tone: "bad", text: t(MARK_ERRORS[r.code]) });
    } catch {
      setStatus({ tone: "bad", text: t("adminDemoErrFailed") });
    } finally {
      setBusy(null);
    }
  }

  async function rebuild(action: "load" | "reset") {
    setBusy(action);
    setStatus(null);
    try {
      const r = await onRebuild(action);
      if (r.ok) setStatus({ tone: "ok", text: t("adminDemoDone") });
      else if (r.code === "accounts") setStatus({ tone: "bad", text: `${t("adminDemoErrAccounts")} ${r.missing.join(", ")}` });
      else setStatus({ tone: "bad", text: t("adminDemoErrFailed") });
    } catch {
      setStatus({ tone: "bad", text: t("adminDemoErrFailed") });
    } finally {
      setBusy(null);
    }
  }

  const stateLabel = (a: (typeof page.accounts)[number]) =>
    !a.signedUp ? t("adminDemoStatusMissing") : a.flagged ? t("adminDemoStatusReady") : t("adminDemoStatusNotFlagged");

  return (
    <div className="space-y-10">
      <div aria-live="polite" className="min-h-6">
        {status ? (
          <p className={status.tone === "ok" ? "text-sm font-medium text-fg" : "text-sm font-medium text-danger"} role={status.tone === "bad" ? "alert" : undefined}>
            {status.text}
          </p>
        ) : null}
      </div>

      <section aria-labelledby="demo-accounts">
        <h2 id="demo-accounts" className="font-display text-xl">{t("adminDemoAccountsTitle")}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{t("adminDemoAccountsLead")}</p>
        <ul className="mt-4 divide-y divide-border rounded-2xl bg-surface ring-1 ring-border">
          {page.accounts.map((a) => (
            <li key={a.email} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{a.name}</p>
                <p className="break-all text-sm text-muted">{a.email}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className={a.flagged ? "text-sm font-medium" : "text-sm text-muted"}>{stateLabel(a)}</span>
                {a.signedUp ? (
                  <Button
                    variant="secondary"
                    disabled={busy !== null}
                    onClick={() => void mark(a.email, !a.flagged)}
                  >
                    {a.flagged ? t("adminDemoUnmark") : t("adminDemoMark")}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {page.otherFlagged.length ? (
          <p className="mt-3 max-w-prose break-words text-sm text-muted">
            {t("adminDemoOther")} {page.otherFlagged.join(", ")}
          </p>
        ) : null}
      </section>

      <section aria-labelledby="demo-mark">
        <h2 id="demo-mark" className="font-display text-xl">{t("adminDemoMarkTitle")}</h2>
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void mark(email, true);
          }}
        >
          <label htmlFor="demo-email" className="flex min-w-0 flex-1 basis-64 flex-col gap-1 text-sm font-medium">
            {t("adminDemoEmailLabel")}
            <input
              id="demo-email"
              type="email"
              inputMode="email"
              autoComplete="off"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11 w-full rounded-lg bg-bg px-3 text-sm ring-1 ring-border"
            />
          </label>
          <Button type="submit" variant="secondary" disabled={busy !== null || !email.trim()}>
            {t("adminDemoMark")}
          </Button>
          <Button type="button" variant="ghost" disabled={busy !== null || !email.trim()} onClick={() => void mark(email, false)}>
            {t("adminDemoUnmark")}
          </Button>
        </form>
      </section>

      <section aria-labelledby="demo-data">
        <h2 id="demo-data" className="font-display text-xl">{t("adminDemoDataTitle")}</h2>
        <p className="mt-1 max-w-prose text-sm text-muted">{t("adminDemoDataLead")}</p>
        <p className="mt-3 text-sm font-medium">{page.loaded ? t("adminDemoLoaded") : t("adminDemoNotLoaded")}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button
            variant={page.loaded ? "secondary" : "primary"}
            disabled={busy !== null || !allFlagged}
            onClick={() => void rebuild("load")}
          >
            {t("adminDemoLoad")}
          </Button>
          <Button
            variant={page.loaded ? "primary" : "secondary"}
            disabled={busy !== null || !allFlagged}
            onClick={() => void rebuild("reset")}
          >
            {t("adminDemoReset")}
          </Button>
        </div>
        {page.centreSlug ? (
          <p className="mt-4 text-sm">
            <a
              className="font-medium underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              href={`/daycare/${page.centreSlug}`}
              target="_blank"
              rel="noopener noreferrer nofollow"
            >
              {t("adminDemoOpenListing")}
            </a>
          </p>
        ) : null}
      </section>
    </div>
  );
}
