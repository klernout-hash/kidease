/**
 * Spreadsheet formula guard for CSV downloads. Text that starts like a
 * formula gets a leading single quote so spreadsheets keep it as text.
 * Plain numbers (including negatives) are left alone.
 */

const FORMULA_START = /^[=+\-@\t\r\n]/;
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

export function csvFormulaSafe(text: string): string {
  if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) return `'${text}`;
  return text;
}
