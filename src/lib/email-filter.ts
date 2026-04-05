import type { TypedRow, CellValue } from "./type-cast";

/** WHATWG-style ASCII email (requires a dot in the domain). */
const EMAIL_PATTERN =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function isValidEmail(value: string): boolean {
  const s = value.trim();
  if (!s || s.length > 254) return false;
  if (/\s/.test(s)) return false;
  return EMAIL_PATTERN.test(s);
}

/** Same heuristic as dedup suggestions: header contains “email” or most values contain @. */
export function columnLooksLikeEmail(columnName: string, values: string[]): boolean {
  if (/email/i.test(columnName)) return true;
  const atCount = values.filter((v) => v?.includes("@")).length;
  return atCount / Math.max(1, values.length) > 0.5;
}

export function resolveEmailColumns(
  headers: string[],
  rows: TypedRow[],
  explicit?: string[],
): string[] {
  const headerSet = new Set(headers);
  if (explicit && explicit.length > 0) {
    return explicit.filter((c) => headerSet.has(c));
  }
  const sampleSize = Math.min(rows.length, 200);
  const sample = rows.slice(0, sampleSize);
  return headers.filter((h) => {
    const values = sample.map((r) => {
      const v = r[h];
      if (v === null || v === undefined) return "";
      return String(v);
    });
    return columnLooksLikeEmail(h, values);
  });
}

function cellToTrimmedString(v: CellValue): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

export function filterRowsWithInvalidEmails(
  rows: TypedRow[],
  emailColumns: string[],
): { rows: TypedRow[]; dropped: number } {
  if (emailColumns.length === 0) return { rows, dropped: 0 };
  const kept: TypedRow[] = [];
  let dropped = 0;
  for (const row of rows) {
    let invalid = false;
    for (const col of emailColumns) {
      const s = cellToTrimmedString(row[col] ?? null);
      if (s === "") continue;
      if (!isValidEmail(s)) {
        invalid = true;
        break;
      }
    }
    if (invalid) dropped++;
    else kept.push(row);
  }
  return { rows: kept, dropped };
}
