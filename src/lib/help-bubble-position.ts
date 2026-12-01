export const HELP_POSITION_KEY = "ke-help-pos";

export type HelpPosition = { side: "left" | "right"; y: number };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function snapSide(center: number, midpoint: number): HelpPosition["side"] {
  return center < midpoint ? "left" : "right";
}

export function isHelpDrag(dx: number, dy: number): boolean {
  return Math.hypot(dx, dy) > 6;
}

export function parseHelpPosition(raw: string | null): HelpPosition | null {
  try {
    const value = JSON.parse(raw ?? "null");
    if (
      (value?.side === "left" || value?.side === "right") &&
      typeof value.y === "number" && Number.isFinite(value.y) &&
      value.y >= 0 && value.y <= 1
    ) {
      return { side: value.side, y: value.y };
    }
  } catch {
    // An older or damaged value is treated as an unset preference.
  }
  return null;
}

export function serializeHelpPosition(position: HelpPosition): string {
  return JSON.stringify(position);
}
