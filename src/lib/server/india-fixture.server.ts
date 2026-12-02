/**
 * Fake India data for the loopback browser proof (scripts/india-two-market.browser.mjs).
 * Reached only through /api/e2e-seed, which answers 404 unless the fixture env
 * is set, the process is not a deployment and the connection came in on a
 * loopback socket. It also does nothing while the India switch is closed.
 *
 * Everything written here is marked fake (is_synthetic) and can never be
 * listed in production. No real centre, person or contact detail is used.
 */
import type { Sql } from "@/lib/db";
import { marketPauseKey } from "@/lib/jurisdictions";
import type { SyntheticCentreInput } from "@/lib/server/india-store";

export const INDIA_FIXTURE_CENTRES: readonly SyntheticCentreInput[] = [
  {
    id: "syn-blr-a",
    cityId: "bengaluru",
    name: "Sample Centre One (test)",
    centreType: "daycare",
    locality: "Test Layout",
    pinCode: "560001",
  },
  {
    id: "syn-blr-b",
    cityId: "bengaluru",
    name: "Sample Centre Two (test)",
    centreType: "preschool",
    locality: "Test Nagar",
    pinCode: "560002",
  },
];

/** Which fake account to make: a parent, or the owner of one fake centre. */
export type IndiaFixtureKind = "parent" | "owner-a" | "owner-b";

export function indiaFixtureKind(value: unknown): IndiaFixtureKind | null {
  return value === "parent" || value === "owner-a" || value === "owner-b" ? value : null;
}

/**
 * Make `userId` a fake India pilot account: put the India market on file (as
 * an invited account), make sure the two fake centres exist, and for an owner
 * add the membership. `tours` opens or pauses new tour requests. Returns false
 * (and writes nothing) when India is off or the kind is unknown.
 */
export async function seedIndiaFixtureAccount(
  sql: Sql,
  input: { userId: string; kind: unknown; tours?: unknown },
): Promise<boolean> {
  const kind = indiaFixtureKind(input.kind);
  if (!kind) return false;
  const { marketsOn } = await import("@/lib/server/market-guard.server");
  if (!marketsOn().includes("IN")) return false;
  const store = await import("@/lib/server/india-store");
  for (const centre of INDIA_FIXTURE_CENTRES) await store.upsertSyntheticCentre(sql, centre);
  await store.writeAccountMarket(sql, {
    userId: input.userId,
    account: { market: "IN", cityId: "bengaluru", confirmedBy: "admin" },
  });
  if (kind !== "parent") {
    await store.addSyntheticCentreMember(sql, {
      centreId: kind === "owner-a" ? "syn-blr-a" : "syn-blr-b",
      userId: input.userId,
    });
  }
  if (input.tours === "open" || input.tours === "paused") {
    await store.setMarketControl(sql, {
      key: marketPauseKey("IN", "tourRequests"),
      value: input.tours,
      updatedBy: "loopback-fixture",
    });
  }
  return true;
}
