import { spreadsheetSafe } from "../csv-safe.ts";

/**
 * One CSV cell. Text that starts like a spreadsheet formula gets a leading
 * quote so it opens as text. Numbers are left alone so negative counts stay numbers.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  let text = String(value);
  if (typeof value === "string") text = spreadsheetSafe(text);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}
