type Row = Record<string, string>;
type NullableRow = Record<string, string | null>;

export type FillStrategy =
  | "leave"
  | "drop_row"
  | "drop_column"
  | "forward_fill"
  | "fill_mean"
  | "fill_median"
  | "fill_mode"
  | `fill_default:${string}`;

export type CastType = "string" | "int" | "float" | "boolean" | "auto";

export interface NullColumnConfig {
  treat_empty_as_null?: boolean;
  null_values?: string[];
  fill?: FillStrategy;
  cast?: CastType;
}

export interface NullConfig {
  null_values?: string[];
  treat_empty_as_null?: boolean;
  per_column?: Record<string, NullColumnConfig>;
  fill?: FillStrategy;
  type_inference?: boolean;
}

export interface NullProfile {
  column: string;
  null_count: number;
  null_percentage: number;
  top_null_values: { value: string; count: number }[];
  inferred_type: string;
}

export interface NullWarning {
  column: string;
  message: string;
  severity: "info" | "warning";
}

export interface DetectNullsResult {
  rows: NullableRow[];
  profiles: NullProfile[];
  warnings: NullWarning[];
}

export interface FillNullsResult {
  rows: NullableRow[];
  headers: string[];
  rows_dropped: number;
  columns_dropped: string[];
  warnings: NullWarning[];
}

export const DEFAULT_NULL_VALUES = [
  "", "NULL", "null", "None", "N/A", "n/a", "NA",
  "-", "undefined", "nil", "#N/A", "#VALUE!", "#REF!",
  "NaN", "nan", ".", "?",
];

function inferBasicType(values: (string | null)[]): string {
  const nonNull = values.filter((v): v is string => v !== null && v.trim() !== "");
  if (nonNull.length === 0) return "string";
  const sample = nonNull.slice(0, 200);
  let intCount = 0, floatCount = 0, boolCount = 0;
  const BOOL_VALUES = new Set(["true", "false", "yes", "no", "1", "0", "on", "off", "t", "f", "y", "n"]);
  for (const v of sample) {
    const t = v.trim();
    if (/^-?\d+$/.test(t)) intCount++;
    else if (/^-?\d+\.?\d*$/.test(t) || /^-?\.\d+$/.test(t)) floatCount++;
    if (BOOL_VALUES.has(t.toLowerCase())) boolCount++;
  }
  const n = sample.length;
  if (intCount / n > 0.8) return "int";
  if ((intCount + floatCount) / n > 0.8) return "float";
  if (boolCount / n > 0.8) return "boolean";
  return "string";
}

function computeMedian(nums: number[]): number {
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function computeMode(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = "", bestCount = 0;
  for (const [v, c] of counts) { if (c > bestCount) { best = v; bestCount = c; } }
  return best;
}

export function detectNulls(rows: Row[], headers: string[], config: NullConfig = {}): DetectNullsResult {
  const globalNullValues = new Set(config.null_values ?? DEFAULT_NULL_VALUES);
  const treatEmptyAsNull = config.treat_empty_as_null ?? true;
  const perColumn = config.per_column ?? {};
  const warnings: NullWarning[] = [];

  const columnNullSets = new Map<string, Set<string>>();
  const columnTreatEmpty = new Map<string, boolean>();
  for (const col of headers) {
    const colConfig = perColumn[col];
    columnNullSets.set(col, new Set(colConfig?.null_values ?? globalNullValues));
    columnTreatEmpty.set(col, colConfig?.treat_empty_as_null ?? treatEmptyAsNull);
  }

  const nullValueCounts = new Map<string, Map<string, number>>();
  for (const col of headers) nullValueCounts.set(col, new Map());

  const result: NullableRow[] = rows.map((row) => {
    const out: NullableRow = {};
    for (const col of headers) {
      const raw = row[col] ?? "";
      const nullSet = columnNullSets.get(col)!;
      const emptyAsNull = columnTreatEmpty.get(col)!;
      const trimmed = raw.trim();
      let isNull = false;
      if (trimmed === "" && emptyAsNull) isNull = true;
      else if (nullSet.has(trimmed)) isNull = true;
      else if (nullSet.has(raw)) isNull = true;

      if (isNull) {
        out[col] = null;
        const counts = nullValueCounts.get(col)!;
        const key = raw === "" ? '""' : trimmed;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      } else {
        out[col] = raw;
      }
    }
    return out;
  });

  const profiles: NullProfile[] = [];
  for (const col of headers) {
    const counts = nullValueCounts.get(col)!;
    let totalNulls = 0;
    for (const c of counts.values()) totalNulls += c;
    const nullPct = rows.length > 0 ? totalNulls / rows.length : 0;
    const colValues = result.map((r) => r[col]);
    const inferred = inferBasicType(colValues);
    const topNullValues = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1]).slice(0, 5)
      .map(([value, count]) => ({ value, count }));

    profiles.push({
      column: col, null_count: totalNulls,
      null_percentage: Math.round(nullPct * 1000) / 1000,
      top_null_values: topNullValues, inferred_type: inferred,
    });

    if (nullPct > 0.5) {
      warnings.push({ column: col, message: `Column "${col}" has ${(nullPct * 100).toFixed(0)}% null values`, severity: "warning" });
    }
    if ((inferred === "int" || inferred === "float") && colValues.filter((v): v is string => v !== null).some((v) => v.trim() !== "" && isNaN(Number(v)))) {
      warnings.push({ column: col, message: `Column "${col}" appears numeric but has non-numeric values that may cause cast failures`, severity: "warning" });
    }
    if (totalNulls > 0 && totalNulls < rows.length) {
      const placeholders = Array.from(counts.entries()).filter(([v]) => v !== '""').map(([v]) => v);
      if (placeholders.length > 0) {
        warnings.push({ column: col, message: `Column "${col}" has null-like placeholders: ${placeholders.slice(0, 3).join(", ")}`, severity: "info" });
      }
    }
  }

  return { rows: result, profiles, warnings };
}

export function fillNulls(rows: NullableRow[], headers: string[], config: NullConfig = {}): FillNullsResult {
  const globalFill = config.fill ?? "leave";
  const perColumn = config.per_column ?? {};
  const warnings: NullWarning[] = [];
  let currentHeaders = [...headers];
  let currentRows = rows.map((r) => ({ ...r }));

  // Drop columns
  const columnsToDrop: string[] = [];
  for (const col of currentHeaders) {
    const colFill = perColumn[col]?.fill ?? globalFill;
    if (colFill === "drop_column") {
      const nullCount = currentRows.filter((r) => r[col] === null).length;
      if (currentRows.length > 0 && nullCount / currentRows.length > 0.5) columnsToDrop.push(col);
    }
  }
  if (columnsToDrop.length > 0) {
    currentHeaders = currentHeaders.filter((h) => !columnsToDrop.includes(h));
    currentRows = currentRows.map((r) => {
      const out: NullableRow = {};
      for (const h of currentHeaders) out[h] = r[h];
      return out;
    });
  }

  // Drop rows
  const dropRowColumns = new Set<string>();
  for (const col of currentHeaders) {
    if ((perColumn[col]?.fill ?? globalFill) === "drop_row") dropRowColumns.add(col);
  }
  const beforeDropCount = currentRows.length;
  if (dropRowColumns.size > 0) {
    currentRows = currentRows.filter((r) => {
      for (const col of dropRowColumns) { if (r[col] === null) return false; }
      return true;
    });
  }

  // Apply fill strategies
  for (const col of currentHeaders) {
    const colFill = perColumn[col]?.fill ?? globalFill;
    if (colFill === "leave" || colFill === "drop_row" || colFill === "drop_column") continue;

    if (colFill === "forward_fill") {
      let last: string | null = null;
      for (const row of currentRows) {
        if (row[col] !== null) last = row[col] as string;
        else if (last !== null) row[col] = last;
      }
    } else if (colFill === "fill_mean" || colFill === "fill_median") {
      const nums: number[] = [];
      for (const row of currentRows) { if (row[col] !== null) { const n = Number(row[col]); if (!isNaN(n)) nums.push(n); } }
      if (nums.length === 0) { warnings.push({ column: col, message: `Cannot compute ${colFill.replace("fill_", "")} for "${col}" — no numeric values`, severity: "warning" }); continue; }
      const fillValue = colFill === "fill_mean"
        ? String(Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100)
        : String(computeMedian(nums));
      for (const row of currentRows) { if (row[col] === null) row[col] = fillValue; }
    } else if (colFill === "fill_mode") {
      const nonNull = currentRows.map((r) => r[col]).filter((v): v is string => v !== null);
      if (nonNull.length === 0) continue;
      const mode = computeMode(nonNull);
      for (const row of currentRows) { if (row[col] === null) row[col] = mode; }
    } else if (colFill.startsWith("fill_default:")) {
      const defaultValue = colFill.slice("fill_default:".length);
      for (const row of currentRows) { if (row[col] === null) row[col] = defaultValue; }
    }
  }

  return { rows: currentRows, headers: currentHeaders, rows_dropped: beforeDropCount - currentRows.length, columns_dropped: columnsToDrop, warnings };
}

export function profileNulls(rows: Row[], headers: string[], config: NullConfig = {}): { profiles: NullProfile[]; warnings: NullWarning[] } {
  const { profiles, warnings } = detectNulls(rows, headers, config);
  return { profiles, warnings };
}
