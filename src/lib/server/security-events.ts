import { randomBytes } from "node:crypto";
import { getSql } from "@/lib/db";

export type SecurityKind =
  | "login"
  | "2fa_ok"
  | "2fa_fail"
  | "2fa_required"
  | "role_change"
  | "session_revoke"
  | "listing_claim"
  | "contract"
  | "payout"
  | "webhook_accept"
  | "webhook_reject"
  | "digest_denied"
  | "digest_run"
  | "search_alerts_denied"
  | "search_alerts_run"
  | "tour_holds_denied"
  | "tour_holds_run"
  | "ranking_market_denied"
  | "ranking_market_run"
  | "provincial_vacancy_denied"
  | "provincial_vacancy_run"
  | "spot_offer_expiry_denied"
  | "spot_offer_expiry_run"
  | "seed_catalog_denied"
  | "seed_catalog_run"
  | "auto_bills_denied"
  | "auto_bills_run"
  | "employee_invite"
  | "employee_accept"
  | "employee_revoke"
  | "employee_permissions"
  | "open_spots_checkin_denied"
  | "open_spots_checkin_run"
  | "automation_denied"
  | "automation_run"
  | "view_as_start"
  | "view_as_exit"
  | "view_as_expired"
  | "view_as_denied"
  | "view_as_blocked"
  | "ghl_lead_reconcile_denied"
  | "ghl_lead_reconcile_run"
  | "stripe_notice";

/** Insert-only audit row. Never pass secrets, card data, or medical notes. */
export async function logSecurityEvent(input: {
  kind: SecurityKind;
  actorUserId?: string | null;
  targetUserId?: string | null;
  daycareId?: string | null;
  ip?: string | null;
  detail?: string | null;
}) {
  const sql = await getSql();
  const id = randomBytes(16).toString("hex");
  const detail = (input.detail || "").slice(0, 240);
  await sql`
    insert into security_events (id, kind, actor_user_id, target_user_id, daycare_id, ip, detail)
    values (
      ${id},
      ${input.kind},
      ${input.actorUserId ?? null},
      ${input.targetUserId ?? null},
      ${input.daycareId ?? null},
      ${input.ip ?? null},
      ${detail || null}
    )
  `.catch((err: { code?: string }) => {
    console.error("[security-events] insert failed", input.kind, err?.code ?? "");
  });
}

export function requestIp(request: Request): string | null {
  const fwd = request.headers.get("x-forwarded-for") || "";
  const first = fwd.split(",")[0]?.trim();
  return first || request.headers.get("x-real-ip") || null;
}
