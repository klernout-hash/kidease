import type { DaycareCard } from "@/lib/types";
import { sameCentreKeys, uniqueCentres } from "@/lib/same-centre";

const KEY = "kidease-recent";
const MAX = 12;

export function readRecent(): DaycareCard[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const rows = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(rows)) return [];
    // One card per centre, even if an older visit stored it under another record.
    return uniqueCentres(rows.filter((r) => r && typeof r === "object" && typeof (r as DaycareCard).slug === "string") as DaycareCard[]);
  } catch {
    return [];
  }
}

export function rememberViewed(item: DaycareCard) {
  if (typeof window === "undefined") return;
  const keys = new Set(sameCentreKeys(item));
  const next = [item, ...readRecent().filter((r) => !sameCentreKeys(r).some((key) => keys.has(key)))].slice(0, MAX);
  window.localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("kidease-recent"));
}
