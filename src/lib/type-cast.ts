import type { NullColumnConfig, NullWarning } from "./nulls";

export type CellValue = string | number | boolean | null;
export type TypedRow = Record<string, CellValue>;
export type ColumnType = "string" | "int" | "float" | "boolean" | "auto";

export interface ColumnTypeInfo {
  name: string;
  inferred_type: ColumnType;
  cast_failures: number;
  sample_failures?: string[];
}

export interface InferTypesResult {
  typeMap: Record<string, ColumnType>;
  typeInfo: ColumnTypeInfo[];
  warnings: NullWarning[];
}

const BOOL_TRUE = new Set(["true", "yes", "1", "on", "t", "y"]);
const BOOL_FALSE = new Set(["false", "no", "0", "off", "f", "n"]);
const BOOL_ALL = new Set([...BOOL_TRUE, ...BOOL_FALSE]);

export function inferColumnType(values: (string | null)[]): ColumnType {
  const nonNull = values.filter((v): v is string => v !== null && v.trim() !== "");
  if (nonNull.length === 0) return "string";
  const sample = nonNull.slice(0, 500);
  let intCount = 0, floatCount = 0, boolCount = 0;
  for (const v of sample) {
    const t = v.trim();
    if (/^-?\d+$/.test(t)) { intCount++; floatCount++; }
    else if (/^-?\d+\.\d*$/.test(t) || /^-?\.\d+$/.test(t)) floatCount++;
    if (BOOL_ALL.has(t.toLowerCase())) boolCount++;
  }
  const n = sample.length;
  if (intCount / n > 0.8) return "int";
  if (floatCount / n > 0.8) return "float";
  if (boolCount / n > 0.8 && boolCount > intCount) return "boolean";
  return "string";
}

export function inferTypes(
  headers: string[],
  rows: Record<string, string | null>[],
  perColumn?: Record<string, NullColumnConfig>,
): InferTypesResult {
  const typeMap: Record<string, ColumnType> = {};
  const typeInfo: ColumnTypeInfo[] = [];
  const warnings: NullWarning[] = [];

  for (const col of headers) {
    const explicit = perColumn?.[col]?.cast;
    const colValues = rows.map((r) => r[col]);

    if (explicit && explicit !== "auto") {
      typeMap[col] = explicit;
      let failures = 0;
      const sampleFailures: string[] = [];
      for (const v of colValues) {
        if (v === null) continue;
        if (castValue(v, explicit) === null && v.trim() !== "") {
          failures++;
          if (sampleFailures.length < 5) sampleFailures.push(v);
        }
      }
      typeInfo.push({ name: col, inferred_type: explicit, cast_failures: failures, sample_failures: sampleFailures.length > 0 ? sampleFailures : undefined });
      if (failures > 0) warnings.push({ column: col, message: `${failures} values in "${col}" cannot be cast to ${explicit}`, severity: "warning" });
      continue;
    }

    const inferred = inferColumnType(colValues);
    typeMap[col] = inferred;
    let failures = 0;
    const sampleFailures: string[] = [];
    if (inferred !== "string") {
      for (const v of colValues) {
        if (v === null) continue;
        if (castValue(v, inferred) === null && v.trim() !== "") {
          failures++;
          if (sampleFailures.length < 5) sampleFailures.push(v);
        }
      }
    }
    typeInfo.push({ name: col, inferred_type: inferred, cast_failures: failures, sample_failures: sampleFailures.length > 0 ? sampleFailures : undefined });
    if (failures > 0) warnings.push({ column: col, message: `${failures} values in "${col}" cannot be cast to inferred type ${inferred}`, severity: "warning" });
  }

  return { typeMap, typeInfo, warnings };
}

export function castValue(value: string | null, type: ColumnType): CellValue {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed === "") return null;

  switch (type) {
    case "int": {
      if (/^-?\d+$/.test(trimmed)) return parseInt(trimmed, 10);
      const f = parseFloat(trimmed);
      if (!isNaN(f) && Number.isInteger(f)) return f;
      return null;
    }
    case "float": {
      const n = parseFloat(trimmed);
      return isNaN(n) ? null : n;
    }
    case "boolean": {
      const lower = trimmed.toLowerCase();
      if (BOOL_TRUE.has(lower)) return true;
      if (BOOL_FALSE.has(lower)) return false;
      return null;
    }
    case "string":
    case "auto":
    default:
      return value;
  }
}

export function castRows(rows: Record<string, string | null>[], typeMap: Record<string, ColumnType>): { rows: TypedRow[]; warnings: NullWarning[] } {
  const typedRows: TypedRow[] = rows.map((row) => {
    const out: TypedRow = {};
    for (const [col, val] of Object.entries(row)) {
      const colType = typeMap[col] ?? "string";
      out[col] = colType === "string" ? val : castValue(val, colType);
    }
    return out;
  });
  return { rows: typedRows, warnings: [] };
}
