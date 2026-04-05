import type { ColumnEncodingReport } from "./encoding";
import type { NullProfile, NullWarning } from "./nulls";
import type { TypedRow, CellValue } from "./type-cast";
import type { DuplicateGroup } from "./dedup";

export interface CleanMeta {
  rows: number;
  columns: number;
  removed: number;
  encoding_detected: string;
  encoding_confidence: number;
  encoding_issues: string[];
  column_encoding_reports?: ColumnEncodingReport[];
  renamed_columns?: Record<string, string>;
  null_profiles?: NullProfile[];
  null_warnings?: NullWarning[];
  type_map?: Record<string, string>;
  rows_dropped_by_fill?: number;
  columns_dropped_by_fill?: string[];
  /** Rows were validated against an email pattern before dedup. */
  email_filter_applied?: boolean;
  /** Columns checked; empty if none matched the email-column heuristic. */
  email_filter_columns?: string[];
  rows_dropped_invalid_email?: number;
}

export interface PreviewResult {
  meta: CleanMeta;
  data: TypedRow[];
  duplicate_groups?: DuplicateGroup[];
  /** First N rows as strings (post fill, pre cast), aligned with `preview_cleaned` for UI diff. */
  preview_source?: Record<string, string>[];
  preview_cleaned?: TypedRow[];
  /** Same length as preview rows; false if row was dropped (email filter) or not kept after dedup. */
  preview_row_in_output?: boolean[];
  /** Parallel to preview rows; set when row is not in export — why it was dropped. */
  preview_row_removal_reason?: (PreviewRemovalReason | null)[];
}

/** Codes for `preview_row_removal_reason`; null = row appears in export (not removed). */
export type PreviewRemovalReason = "email_filter" | "duplicate_drop" | "merge_drop";

export function formatJson(
  meta: CleanMeta,
  data: TypedRow[],
  duplicateGroups?: DuplicateGroup[],
  previewSource?: Record<string, string>[],
  previewCleaned?: TypedRow[],
  previewRowInOutput?: boolean[],
  previewRowRemovalReason?: (PreviewRemovalReason | null)[],
): { body: string; contentType: string } {
  const result: PreviewResult = { meta, data };
  if (duplicateGroups && duplicateGroups.length > 0) {
    result.duplicate_groups = duplicateGroups;
  }
  if (previewSource && previewCleaned && previewSource.length > 0) {
    result.preview_source = previewSource;
    result.preview_cleaned = previewCleaned;
    if (previewRowInOutput && previewRowInOutput.length === previewSource.length) {
      result.preview_row_in_output = previewRowInOutput;
    }
    if (previewRowRemovalReason && previewRowRemovalReason.length === previewSource.length) {
      result.preview_row_removal_reason = previewRowRemovalReason;
    }
  }
  return { body: JSON.stringify(result, null, 2), contentType: "application/json" };
}

function cellToCsvString(v: CellValue, nullRepresentation: string): string {
  if (v === null) return nullRepresentation;
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  const s = String(v);
  if (s.includes(",") || s.includes('"') || s.includes("\n") || s.includes("\r")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function formatCsv(
  headers: string[],
  data: TypedRow[],
  nullRepresentation: string = "",
): { body: string; contentType: string } {
  const lines: string[] = [];
  lines.push(headers.map((h) => {
    if (h.includes(",") || h.includes('"')) return `"${h.replace(/"/g, '""')}"`;
    return h;
  }).join(","));

  for (const row of data) {
    lines.push(headers.map((h) => cellToCsvString(row[h], nullRepresentation)).join(","));
  }

  return { body: lines.join("\n"), contentType: "text/csv" };
}
