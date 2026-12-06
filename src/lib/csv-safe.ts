/**
 * Spreadsheet formula guard for CSV downloads.
 * A cell that starts with = + - @ (or a full-width form), tab, or carriage return,
 * even after leading spaces or line breaks, opens as a formula in Excel, Sheets,
 * LibreOffice, and Gnumeric. One leading apostrophe keeps the text as typed.
 */
const FORMULA_START = /^(?:[\t\r]|\s*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20])/;

export function spreadsheetSafe(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}
