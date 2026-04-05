import Papa from "papaparse";
import { fixEncoding, analyzeColumnEncoding, type EncodingConfig, type EncodingIssue, type ColumnEncodingReport } from "./encoding";
import { normalizeColumns, removeEmptyColumns } from "./columns";
import { detectNulls, fillNulls, type NullConfig, type NullWarning } from "./nulls";
import { inferTypes, castRows, type TypedRow } from "./type-cast";
import { dedup, type DedupConfig } from "./dedup";
import { formatJson, formatCsv, type CleanMeta, type PreviewRemovalReason } from "./output";
import { suggest, type SuggestResult } from "./suggest";
import { resolveEmailColumns, filterRowsWithInvalidEmails } from "./email-filter";

export interface CleanOptions {
  format?: "json" | "csv";
  dedupBy?: string[];
  strategy?: "first" | "last" | "most_complete" | "merge";
  fuzzy?: boolean;
  threshold?: number;
  normalize?: boolean;
  preview?: boolean;
  removeEmpty?: boolean;
  encoding?: EncodingConfig;
  nullHandling?: NullConfig;
  nullsEqual?: boolean;
  nullRepresentation?: string;
  /** When true, drop rows with non-empty invalid values in detected or explicit email columns. */
  filterInvalidEmails?: boolean;
  /** If set, only these columns are validated as email; otherwise columns are inferred. */
  emailColumns?: string[];
}

interface ParseResult {
  headers: string[];
  rows: Record<string, string>[];
  renamedColumns: Record<string, string>;
  encodingDetected: string;
  encodingConfidence: number;
  encodingIssues: EncodingIssue[];
  columnReports: ColumnEncodingReport[];
}

function parseAndNormalizeColumns(buffer: Buffer, encodingConfig?: EncodingConfig): ParseResult {
  const fixed = fixEncoding(buffer, encodingConfig);
  const parsed = Papa.parse<Record<string, string>>(fixed.text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h: string) => h.trim(),
  });

  const rawHeaders = parsed.meta.fields ?? [];
  const { normalized, renamedMap } = normalizeColumns(rawHeaders);

  const rows = parsed.data.map((row) => {
    const out: Record<string, string> = {};
    for (let i = 0; i < rawHeaders.length; i++) {
      out[normalized[i]] = row[rawHeaders[i]] ?? "";
    }
    return out;
  });

  const columnReports: ColumnEncodingReport[] = [];
  for (let i = 0; i < rawHeaders.length; i++) {
    const rawKey = rawHeaders[i];
    const normKey = normalized[i];
    const rawValues = parsed.data.map((r) => r[rawKey] ?? "");
    const fixedValues = rows.map((r) => r[normKey] ?? "");
    const report = analyzeColumnEncoding(normKey, rawValues, fixedValues);
    if (report.has_mojibake || report.repaired) columnReports.push(report);
  }

  return {
    headers: normalized,
    rows,
    renamedColumns: renamedMap,
    encodingDetected: fixed.detectedEncoding,
    encodingConfidence: fixed.confidence,
    encodingIssues: fixed.issues,
    columnReports,
  };
}

export function clean(buffer: Buffer, opts: CleanOptions = {}): { body: string; contentType: string } {
  const {
    format = "json", dedupBy, strategy = "first", fuzzy = false,
    threshold = 0.85, normalize = false, preview = false,
    removeEmpty = true, encoding: encodingConfig, nullHandling,
    nullsEqual = true, nullRepresentation = "",
    filterInvalidEmails = false, emailColumns,
  } = opts;

  const parsed = parseAndNormalizeColumns(buffer, encodingConfig);
  let headers = parsed.headers;
  let rows = parsed.rows;

  if (removeEmpty) {
    const cleaned = removeEmptyColumns(headers, rows);
    headers = cleaned.headers;
    rows = cleaned.rows;
  }

  // Null detection
  const { rows: nullableRows, profiles: nullProfiles, warnings: nullDetectWarnings } = detectNulls(rows, headers, nullHandling);

  // Fill
  const { rows: filledRows, headers: filledHeaders, rows_dropped: rowsDropped, columns_dropped: columnsDrop, warnings: fillWarnings } = fillNulls(nullableRows, headers, nullHandling);

  headers = filledHeaders;
  const allNullWarnings: NullWarning[] = [...nullDetectWarnings, ...fillWarnings];

  // Type inference & casting
  let typedRows: TypedRow[];
  let typeMap: Record<string, string> | undefined;

  if (nullHandling?.type_inference !== false) {
    const inferred = inferTypes(headers, filledRows, nullHandling?.per_column);
    const { rows: castResult, warnings: castWarnings } = castRows(filledRows, inferred.typeMap);
    typedRows = castResult;
    allNullWarnings.push(...inferred.warnings, ...castWarnings);
    typeMap = {};
    for (const [k, v] of Object.entries(inferred.typeMap)) typeMap[k] = v;
  } else {
    typedRows = filledRows.map((r) => {
      const out: TypedRow = {};
      for (const [k, v] of Object.entries(r)) out[k] = v;
      return out;
    });
  }

  let rowsForDedup = typedRows;
  let emailFilterColumns: string[] | undefined;
  let rowsDroppedInvalidEmail = 0;
  if (filterInvalidEmails) {
    const cols = resolveEmailColumns(headers, typedRows, emailColumns);
    emailFilterColumns = cols.length > 0 ? cols : undefined;
    const filtered = filterRowsWithInvalidEmails(typedRows, cols);
    rowsForDedup = filtered.rows;
    rowsDroppedInvalidEmail = filtered.dropped;
  }

  // Dedup
  const dedupConfig: DedupConfig = { dedupBy, strategy, fuzzy, threshold, normalize, preview, nulls_equal: nullsEqual };
  const dedupResult = dedup(rowsForDedup, dedupConfig);

  const PREVIEW_ROWS = 50;
  const previewLen = Math.min(PREVIEW_ROWS, filledRows.length);
  const previewSource =
    previewLen > 0
      ? filledRows.slice(0, previewLen).map((r) => {
          const out: Record<string, string> = {};
          for (const [k, v] of Object.entries(r)) out[k] = v ?? "";
          return out;
        })
      : undefined;
  const previewCleaned =
    previewLen > 0 ? typedRows.slice(0, previewLen).map((r) => ({ ...r })) : undefined;

  const dedupIdxByRow = new Map<TypedRow, number>();
  for (let j = 0; j < rowsForDedup.length; j++) dedupIdxByRow.set(rowsForDedup[j]!, j);
  const ik = dedupResult.inputRowKept;
  const previewRowInOutput =
    previewLen > 0
      ? typedRows.slice(0, previewLen).map((row) => {
          const dj = dedupIdxByRow.get(row);
          return dj !== undefined && ik[dj] === true;
        })
      : undefined;

  const previewRowRemovalReason: (PreviewRemovalReason | null)[] | undefined =
    previewLen > 0
      ? typedRows.slice(0, previewLen).map((row) => {
          const dj = dedupIdxByRow.get(row);
          if (dj === undefined) return "email_filter";
          if (ik[dj]) return null;
          return strategy === "merge" ? "merge_drop" : "duplicate_drop";
        })
      : undefined;

  const meta: CleanMeta = {
    rows: dedupResult.rows.length,
    columns: headers.length,
    removed: dedupResult.removedCount,
    encoding_detected: parsed.encodingDetected,
    encoding_confidence: parsed.encodingConfidence,
    encoding_issues: parsed.encodingIssues.map((i) => i.detail ? `${i.type}: ${i.detail}` : i.type),
    column_encoding_reports: parsed.columnReports.length > 0 ? parsed.columnReports : undefined,
    renamed_columns: Object.keys(parsed.renamedColumns).length > 0 ? parsed.renamedColumns : undefined,
    null_profiles: nullProfiles.length > 0 ? nullProfiles : undefined,
    null_warnings: allNullWarnings.length > 0 ? allNullWarnings : undefined,
    type_map: typeMap,
    rows_dropped_by_fill: rowsDropped > 0 ? rowsDropped : undefined,
    columns_dropped_by_fill: columnsDrop.length > 0 ? columnsDrop : undefined,
    email_filter_applied: filterInvalidEmails ? true : undefined,
    email_filter_columns: filterInvalidEmails ? (emailFilterColumns ?? []) : undefined,
    rows_dropped_invalid_email: filterInvalidEmails ? rowsDroppedInvalidEmail : undefined,
  };

  if (format === "csv") {
    return formatCsv(headers, dedupResult.rows, nullRepresentation);
  }
  return formatJson(
    meta,
    dedupResult.rows,
    dedupResult.groups.length > 0 ? dedupResult.groups : undefined,
    previewSource,
    previewCleaned,
    previewRowInOutput,
    previewRowRemovalReason,
  );
}

export function suggestRules(buffer: Buffer, encodingConfig?: EncodingConfig, nullConfig?: NullConfig): SuggestResult {
  const parsed = parseAndNormalizeColumns(buffer, encodingConfig);
  return suggest(parsed.rows, parsed.headers, nullConfig);
}
