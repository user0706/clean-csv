import { createHash } from "crypto";
import { distance } from "fastest-levenshtein";
import { normalizeValue, buildFieldTypeMap, type FieldType } from "./normalize";
import type { CellValue, TypedRow } from "./type-cast";

export type KeepStrategy = "first" | "last" | "most_complete" | "merge";

export interface DedupConfig {
  dedupBy?: string[];
  strategy?: KeepStrategy;
  fuzzy?: boolean;
  threshold?: number;
  normalize?: boolean;
  preview?: boolean;
  nulls_equal?: boolean;
}

export interface DuplicateGroup {
  reason: string;
  confidence: number;
  rows: TypedRow[];
  kept: TypedRow;
  /** Index into `rows` for the winning duplicate; null when `kept` is a merged row (strategy merge). */
  kept_row_index: number | null;
  droppedIndices: number[];
}

export interface DedupResult {
  rows: TypedRow[];
  removedCount: number;
  groups: DuplicateGroup[];
  /** Same length as input `rows`; true if that input row object is kept in the output (false for merge buckets: output is synthetic). */
  inputRowKept: boolean[];
}

function cellToString(v: CellValue): string {
  if (v === null) return "\0NULL\0";
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

function hashRow(row: TypedRow, keys: string[] | undefined, nullsEqual: boolean): string {
  const values = keys ? keys.map((k) => row[k] ?? null) : Object.values(row);
  if (!nullsEqual && values.some((v) => v === null)) {
    return createHash("md5").update(`\0UNIQUE_NULL_${Math.random()}\0`).digest("hex");
  }
  return createHash("md5").update(JSON.stringify(values.map(cellToString))).digest("hex");
}

function similarity(a: CellValue, b: CellValue, nullsEqual: boolean): number {
  if (a === null && b === null) return nullsEqual ? 1 : 0;
  if (a === null || b === null) return 0;
  const strA = String(a), strB = String(b);
  if (strA === strB) return 1;
  const maxLen = Math.max(strA.length, strB.length);
  if (maxLen === 0) return 1;
  return 1 - distance(strA, strB) / maxLen;
}

function countFilled(row: TypedRow): number {
  return Object.values(row).filter((v) => {
    if (v === null || v === undefined) return false;
    if (typeof v === "string" && v.trim() === "") return false;
    return true;
  }).length;
}

function pickByStrategyWithIndex(group: TypedRow[], strategy: KeepStrategy): { kept: TypedRow; indexInGroup: number | null } {
  switch (strategy) {
    case "first":
      return { kept: group[0], indexInGroup: 0 };
    case "last":
      return { kept: group[group.length - 1], indexInGroup: group.length - 1 };
    case "most_complete": {
      let bestI = 0;
      for (let i = 1; i < group.length; i++) {
        if (countFilled(group[i]) > countFilled(group[bestI])) bestI = i;
      }
      return { kept: group[bestI], indexInGroup: bestI };
    }
    case "merge": {
      const merged: TypedRow = {};
      const allKeys = new Set(group.flatMap((r) => Object.keys(r)));
      for (const k of allKeys) {
        for (const row of group) {
          const v = row[k];
          if (v !== null && v !== undefined && (typeof v !== "string" || v.trim() !== "")) { merged[k] = v; break; }
        }
        if (merged[k] === undefined) merged[k] = null;
      }
      return { kept: merged, indexInGroup: null };
    }
  }
}

function exactDedup(rows: TypedRow[], keys: string[] | undefined, nullsEqual: boolean) {
  const buckets = new Map<string, { indices: number[]; rows: TypedRow[] }>();
  for (let i = 0; i < rows.length; i++) {
    const h = hashRow(rows[i], keys, nullsEqual);
    const bucket = buckets.get(h);
    if (bucket) { bucket.indices.push(i); bucket.rows.push(rows[i]); }
    else buckets.set(h, { indices: [i], rows: [rows[i]] });
  }
  return { buckets };
}

function fuzzyDedup(
  rows: TypedRow[], keys: string[], threshold: number,
  fieldTypes: Record<string, FieldType>, shouldNormalize: boolean, nullsEqual: boolean,
) {
  const buckets = new Map<number, { indices: number[]; rows: TypedRow[]; confidence: number }>();
  const assigned = new Set<number>();

  for (let i = 0; i < rows.length; i++) {
    if (assigned.has(i)) continue;
    const group = { indices: [i], rows: [rows[i]], confidence: 1.0 };
    assigned.add(i);

    for (let j = i + 1; j < rows.length; j++) {
      if (assigned.has(j)) continue;
      if (!nullsEqual && keys.some((k) => rows[i][k] === null || rows[j][k] === null)) continue;

      let totalSim = 0;
      for (const k of keys) {
        let a = rows[i][k], b = rows[j][k];
        if (shouldNormalize && typeof a === "string" && typeof b === "string") {
          const ft = fieldTypes[k] ?? "generic";
          a = normalizeValue(a, ft);
          b = normalizeValue(b, ft);
        }
        totalSim += similarity(a, b, nullsEqual);
      }
      const avgSim = totalSim / keys.length;
      if (avgSim >= threshold) {
        group.indices.push(j); group.rows.push(rows[j]);
        group.confidence = Math.min(group.confidence, avgSim);
        assigned.add(j);
      }
    }
    buckets.set(i, group);
  }
  return { buckets };
}

export function dedup(rows: TypedRow[], config: DedupConfig = {}): DedupResult {
  const {
    dedupBy, strategy = "first", fuzzy = false, threshold = 0.85,
    normalize: shouldNormalize = false, preview = false, nulls_equal: nullsEqual = true,
  } = config;

  if (rows.length === 0) return { rows: [], removedCount: 0, groups: [], inputRowKept: [] };

  const headers = Object.keys(rows[0]);
  const stringRows = rows.map((r) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(r)) out[k] = v === null ? "" : String(v);
    return out;
  });
  const fieldTypes = shouldNormalize ? buildFieldTypeMap(headers, stringRows) : {};
  const groups: DuplicateGroup[] = [];
  const resultRows: TypedRow[] = [];
  const inputRowKept = new Array(rows.length).fill(false);

  if (fuzzy && dedupBy && dedupBy.length > 0) {
    const { buckets } = fuzzyDedup(rows, dedupBy, threshold, fieldTypes, shouldNormalize, nullsEqual);
    for (const [, bucket] of buckets) {
      const { kept, indexInGroup } = pickByStrategyWithIndex(bucket.rows, strategy);
      resultRows.push(kept);
      if (indexInGroup !== null) {
        const origIdx = bucket.indices[indexInGroup];
        if (origIdx !== undefined) inputRowKept[origIdx] = true;
      }
      if (bucket.rows.length > 1) {
        const droppedIndices =
          indexInGroup === null ? [...bucket.indices] : bucket.indices.filter((_, i) => i !== indexInGroup);
        groups.push({
          reason: `fuzzy match on ${dedupBy.join(", ")} (${(bucket.confidence * 100).toFixed(0)}% similar)`,
          confidence: bucket.confidence,
          rows: bucket.rows,
          kept,
          kept_row_index: indexInGroup,
          droppedIndices,
        });
      }
    }
  } else {
    let compareRows = rows;
    if (shouldNormalize && dedupBy && dedupBy.length > 0) {
      compareRows = rows.map((row) => {
        const out: TypedRow = { ...row };
        for (const k of dedupBy) { const v = out[k]; if (v !== null && v !== undefined) out[k] = normalizeValue(String(v), fieldTypes[k] ?? "generic"); }
        return out;
      });
    }
    const { buckets } = exactDedup(compareRows, dedupBy, nullsEqual);
    for (const bucket of buckets.values()) {
      const originalRows = bucket.indices.map((i) => rows[i]);
      const { kept, indexInGroup } = pickByStrategyWithIndex(originalRows, strategy);
      resultRows.push(kept);
      if (indexInGroup !== null) {
        const origIdx = bucket.indices[indexInGroup];
        if (origIdx !== undefined) inputRowKept[origIdx] = true;
      }
      if (originalRows.length > 1) {
        const droppedIndices =
          indexInGroup === null ? [...bucket.indices] : bucket.indices.filter((_, i) => i !== indexInGroup);
        groups.push({
          reason: dedupBy ? `exact match on ${dedupBy.join(", ")}` : "exact row match",
          confidence: 1.0,
          rows: originalRows,
          kept,
          kept_row_index: indexInGroup,
          droppedIndices,
        });
      }
    }
  }

  return {
    rows: preview ? rows : resultRows,
    removedCount: rows.length - resultRows.length,
    groups,
    // Preview mode keeps every row in the returned array; don’t mark duplicates as “removed”.
    inputRowKept: preview ? new Array(rows.length).fill(true) : inputRowKept,
  };
}
