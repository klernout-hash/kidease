/**
 * Admin > Demo workspace server calls. Kyle only (requireAdmin: kyle@kidease.ca,
 * two-factor, trusted device, idle check). The page sits under /admin, which
 * Cloudflare Access also guards. Storage rules live in demo-workspace-store.ts.
 */

import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { requireAdmin } from "@/lib/server/roles";
import type { DemoWorkspaceState, LoadResult, MarkResult } from "@/lib/server/demo-workspace-store";

export type DemoWorkspacePage = ({ ok: true } & DemoWorkspaceState) | { ok: false; error: "migration" };

async function store() {
  return import("@/lib/server/demo-workspace-store");
}

async function refreshRecipients() {
  const { clearDemoRecipientCache } = await import("@/lib/server/demo-recipients");
  clearDemoRecipientCache();
}

export const loadDemoWorkspacePage = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<DemoWorkspacePage> => {
    await requireAdmin(context.userId);
    try {
      const { readDemoWorkspace } = await store();
      return { ok: true, ...(await readDemoWorkspace(await getSql())) };
    } catch {
      // Before migration 0238 is applied the is_demo columns are missing.
      return { ok: false, error: "migration" };
    }
  });

export const markDemoWorkspaceAccount = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { email: string; on: boolean }) => ({
    email: String(input?.email || "").slice(0, 200),
    on: input?.on === true,
  }))
  .handler(async ({ context, data }): Promise<MarkResult> => {
    await requireAdmin(context.userId);
    const { markDemoAccount } = await store();
    const result = await markDemoAccount(await getSql(), data);
    await refreshRecipients();
    return result;
  });

export const rebuildDemoWorkspaceData = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { action: "load" | "reset" }) => ({ action: input?.action === "reset" ? "reset" : "load" }))
  .handler(async ({ context }): Promise<LoadResult | { ok: false; code: "failed" }> => {
    await requireAdmin(context.userId);
    const { rebuildDemoWorkspace } = await store();
    try {
      // Load and Reset are one idempotent rebuild with times from now.
      const result = await rebuildDemoWorkspace(await getSql(), { now: new Date() });
      await refreshRecipients();
      return result;
    } catch (err) {
      const { reportError } = await import("@/lib/observe");
      reportError(err, { route: "admin-demo-workspace" });
      return { ok: false, code: "failed" };
    }
  });
