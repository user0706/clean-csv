type Row = Record<string, string>;

function normalizeEmail(v: string): string {
  const s = v.trim().toLowerCase();
  const at = s.lastIndexOf("@");
  if (at === -1) return s;
  const local = s.slice(0, at).replace(/\.+/g, ".");
  const domain = s.slice(at + 1);
  return `${local}@${domain}`;
}

function normalizePhone(v: string): string {
  return v.replace(/[\s\-().+]/g, "");
}

function normalizeName(v: string): string {
  return v
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ");
}

function normalizeUrl(v: string): string {
  try {
    const u = new URL(v.trim());
    u.hash = "";
    for (const p of ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "ref"]) {
      u.searchParams.delete(p);
    }
    return u.toString().replace(/\/+$/, "").toLowerCase();
  } catch {
    return v.trim().toLowerCase();
  }
}

function normalizeGeneric(v: string): string {
  return v.trim().toLowerCase();
}

export type FieldType = "email" | "phone" | "name" | "url" | "generic";

const NORMALIZERS: Record<FieldType, (v: string) => string> = {
  email: normalizeEmail,
  phone: normalizePhone,
  name: normalizeName,
  url: normalizeUrl,
  generic: normalizeGeneric,
};

export function detectFieldType(columnName: string, sampleValues: string[]): FieldType {
  const col = columnName.toLowerCase();
  if (/e[-_]?mail/.test(col)) return "email";
  if (/phone|tel|mobile|fax|cell/.test(col)) return "phone";
  if (/url|link|website|href|homepage/.test(col)) return "url";
  if (/name|first|last|full/.test(col)) return "name";

  const nonEmpty = sampleValues.filter((v) => v?.trim());
  if (nonEmpty.length === 0) return "generic";

  const emailCount = nonEmpty.filter((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())).length;
  if (emailCount / nonEmpty.length > 0.5) return "email";

  const phoneCount = nonEmpty.filter((v) => /^[\d\s\-+().]{7,}$/.test(v.trim())).length;
  if (phoneCount / nonEmpty.length > 0.5) return "phone";

  const urlCount = nonEmpty.filter((v) => /^https?:\/\//i.test(v.trim())).length;
  if (urlCount / nonEmpty.length > 0.5) return "url";

  return "generic";
}

export function normalizeValue(value: string, fieldType: FieldType): string {
  if (!value || value.trim() === "") return "";
  return NORMALIZERS[fieldType](value);
}

export function normalizeRow(row: Row, keys: string[], fieldTypes: Record<string, FieldType>): Row {
  const out: Row = { ...row };
  for (const k of keys) {
    if (out[k] !== undefined) {
      out[k] = normalizeValue(out[k], fieldTypes[k] ?? "generic");
    }
  }
  return out;
}

export function buildFieldTypeMap(columns: string[], rows: Row[]): Record<string, FieldType> {
  const map: Record<string, FieldType> = {};
  const sampleSize = Math.min(rows.length, 100);
  for (const col of columns) {
    const samples = rows.slice(0, sampleSize).map((r) => r[col] ?? "");
    map[col] = detectFieldType(col, samples);
  }
  return map;
}
