"use client";

import { useState, useCallback, useRef, useEffect, useLayoutEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

type CellValue = string | number | boolean | null;
type TypedRow = Record<string, CellValue>;

interface ColumnEncodingReport { column: string; mojibake_score: number; has_mojibake: boolean; repaired: boolean; samples?: { before: string; after: string }[] }
interface NullProfile { column: string; null_count: number; null_percentage: number; top_null_values: { value: string; count: number }[]; inferred_type: string }
interface NullWarning { column: string; message: string; severity: "info" | "warning" }
interface CleanMeta {
  rows: number; columns: number; removed: number;
  encoding_detected: string; encoding_confidence: number; encoding_issues: string[];
  column_encoding_reports?: ColumnEncodingReport[]; renamed_columns?: Record<string, string>;
  null_profiles?: NullProfile[]; null_warnings?: NullWarning[];
  type_map?: Record<string, string>;
  rows_dropped_by_fill?: number; columns_dropped_by_fill?: string[];
  email_filter_applied?: boolean;
  email_filter_columns?: string[];
  rows_dropped_invalid_email?: number;
}
interface DuplicateGroup {
  reason: string;
  confidence: number;
  rows: TypedRow[];
  kept: TypedRow;
  /** Present in API responses; index into `rows` for KEEP, or null for merge strategy */
  kept_row_index?: number | null;
  droppedIndices: number[];
}
interface SuggestedRule { dedupBy: string[]; fuzzy: boolean; threshold?: number; normalize: boolean; reason: string }
interface SuggestResponse { row_count: number; column_count: number; columns: string[]; suggested_rules: SuggestedRule[]; null_profiles?: NullProfile[]; warnings?: NullWarning[] }

function displayCellValue(v: CellValue): React.ReactNode {
  if (v === null) return <span className="text-violet-600 dark:text-violet-400 italic text-xs">null</span>;
  if (typeof v === "boolean") return <span className="text-blue-600 dark:text-blue-400 font-mono text-xs">{v ? "true" : "false"}</span>;
  if (typeof v === "number") return <span className="text-amber-600 dark:text-amber-400 font-mono text-xs">{v}</span>;
  return <span className="text-xs">{String(v).slice(0, 80)}</span>;
}

function cellPlainString(v: CellValue | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  return String(v);
}

function previewCellsDiffer(before: string, after: CellValue | undefined): boolean {
  return before.trim() !== cellPlainString(after).trim();
}

/** True when the cleaned cell is null/undefined but the source string had real content (or only whitespace). */
function cellBecameNull(before: string, after: CellValue | undefined): boolean {
  if (after !== null && after !== undefined) return false;
  const trimmed = before.trim();
  if (trimmed !== "") return true;
  return before.length > 0;
}

function previewRowModificationKinds(
  beforeRow: Record<string, string>,
  afterRow: TypedRow,
  headers: string[],
): { typing: boolean; nullify: boolean } {
  let typing = false;
  let nullify = false;
  for (const h of headers) {
    const b = beforeRow[h] ?? "";
    const a = afterRow[h];
    if (cellBecameNull(b, a)) nullify = true;
    else if (previewCellsDiffer(b, a)) typing = true;
  }
  return { typing, nullify };
}

function previewRowHasCellChanges(
  beforeRow: Record<string, string>,
  afterRow: TypedRow,
  headers: string[],
): boolean {
  const { typing, nullify } = previewRowModificationKinds(beforeRow, afterRow, headers);
  return typing || nullify;
}

/** GitHub-style row backgrounds: removed = red tint, modified (still exported) = yellow. */
function previewDataRowTone(removed: boolean, modified: boolean): string {
  if (removed) {
    return "bg-[#ffeef0] dark:bg-[#2c1518]/95 border-l-[3px] border-l-[#cf222e] dark:border-l-[#f85149]";
  }
  if (modified) {
    return "bg-[#fff8c5] dark:bg-[#3d3208]/75 border-l-[3px] border-l-[#bf8700] dark:border-l-[#d4a72c]";
  }
  return "border-l-[3px] border-l-transparent";
}

/** JSON responses clone objects, so row === kept fails; compare payloads when `kept_row_index` is absent (older API). */
function typedRowContentEqual(a: TypedRow, b: TypedRow): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (a[k] !== b[k]) return false;
  }
  return true;
}

function duplicateRowStatus(g: DuplicateGroup, rowIndex: number, row: TypedRow): "keep" | "drop" {
  if (g.kept_row_index !== undefined && g.kept_row_index !== null) {
    return rowIndex === g.kept_row_index ? "keep" : "drop";
  }
  if (g.kept_row_index === null) return "drop";
  return typedRowContentEqual(row, g.kept) ? "keep" : "drop";
}

const FILL_STRATEGY_OPTIONS: { value: string; label: string; hint: string }[] = [
  { value: "leave", label: "Leave empty", hint: "Keep missing values as null" },
  { value: "drop_row", label: "Remove entire row", hint: "Delete rows that still have nulls" },
  { value: "drop_column", label: "Remove column", hint: "Drop columns with too many nulls" },
  { value: "forward_fill", label: "Forward fill", hint: "Use previous row’s value" },
  { value: "fill_mean", label: "Fill with average", hint: "Numeric columns only" },
  { value: "fill_median", label: "Fill with median", hint: "Numeric columns only" },
  { value: "fill_mode", label: "Fill with most common", hint: "Use the mode per column" },
];

const KEEP_STRATEGY_OPTIONS: { value: string; label: string; hint: string }[] = [
  { value: "first", label: "First row", hint: "Keep the first duplicate" },
  { value: "last", label: "Last row", hint: "Keep the most recent duplicate" },
  { value: "most_complete", label: "Most complete row", hint: "Fewest empty cells" },
  { value: "merge", label: "Merge values", hint: "Combine non-empty fields" },
];

const selectClass =
  "w-full min-w-[12rem] max-w-md bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 dark:focus:border-emerald-500";

const textInputClass =
  "w-full bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm text-gray-900 dark:text-white shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/40 focus:border-emerald-500 placeholder:text-gray-400 dark:placeholder:text-gray-500";

export function UploadDemo() {
  const [step, setStep] = useState<"upload" | "configure" | "results">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestResponse | null>(null);

  const [selectedRule, setSelectedRule] = useState(0);
  const [strategy, setStrategy] = useState<string>("first");
  const [preview, setPreview] = useState(false);
  const [fixMojibake, setFixMojibake] = useState(true);
  const [normalizeUnicode, setNormalizeUnicode] = useState(true);
  const [stripInvisible, setStripInvisible] = useState(true);
  const [treatEmptyAsNull, setTreatEmptyAsNull] = useState(true);
  const [typeInference, setTypeInference] = useState(true);
  const [globalFill, setGlobalFill] = useState("leave");
  const [nullValues, setNullValues] = useState<string[]>([]);
  const [nullValueInput, setNullValueInput] = useState("");
  const [nullsEqual, setNullsEqual] = useState(true);
  const [filterInvalidEmails, setFilterInvalidEmails] = useState(false);

  const [result, setResult] = useState<{
    meta: CleanMeta;
    data: TypedRow[];
    duplicate_groups?: DuplicateGroup[];
    preview_source?: Record<string, string>[];
    preview_cleaned?: TypedRow[];
    preview_row_in_output?: boolean[];
    preview_row_removal_reason?: (string | null)[];
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setStep("upload"); setFile(null); setError(null); setSuggestions(null);
    setResult(null); setSelectedRule(0); setStrategy("first"); setPreview(false);
    setFixMojibake(true); setNormalizeUnicode(true); setStripInvisible(true);
    setTreatEmptyAsNull(true); setTypeInference(true); setGlobalFill("leave");
    setNullValues([]); setNullValueInput(""); setNullsEqual(true); setFilterInvalidEmails(false);
  };

  const handleFile = useCallback(async (f: File) => {
    setFile(f);
    setError(null);
    setLoading(true);
    try {
      const form = new FormData();
      form.append("file", f);
      const res = await fetch("/api/demo/suggest", { method: "POST", body: form });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? "Failed to analyze file"); }
      const data = await res.json();
      setSuggestions(data);
      setStep("configure");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error analyzing file");
    } finally {
      setLoading(false);
    }
  }, []);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files[0];
    if (f && (f.name.endsWith(".csv") || f.type === "text/csv")) handleFile(f);
    else setError("Please drop a .csv file");
  }, [handleFile]);

  const runClean = useCallback(async () => {
    if (!file || !suggestions) return;
    setLoading(true);
    setError(null);
    try {
      const rule = suggestions.suggested_rules[selectedRule];
      const form = new FormData();
      form.append("file", file);
      form.append("config", JSON.stringify({
        format: "json",
        dedup: {
          columns: rule?.dedupBy,
          strategy,
          fuzzy: rule?.fuzzy ?? false,
          threshold: rule?.threshold ?? 0.85,
          normalize: rule?.normalize ?? false,
          preview,
          nulls_equal: nullsEqual,
        },
        encoding: {
          fix_mojibake: fixMojibake,
          normalize_unicode: normalizeUnicode,
          strip_invisible: stripInvisible,
        },
        null_handling: {
          null_values: nullValues.length > 0 ? nullValues : undefined,
          treat_empty_as_null: treatEmptyAsNull,
          type_inference: typeInference,
          fill: globalFill,
        },
        filter_invalid_emails: filterInvalidEmails,
      }));
      const res = await fetch("/api/demo/clean", { method: "POST", body: form });
      if (!res.ok) { const e = await res.json(); throw new Error(e.error ?? "Clean failed"); }
      const data = await res.json();
      setResult(data);
      setStep("results");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cleaning file");
    } finally {
      setLoading(false);
    }
  }, [file, suggestions, selectedRule, strategy, preview, fixMojibake, normalizeUnicode, stripInvisible, treatEmptyAsNull, typeInference, globalFill, nullValues, nullsEqual, filterInvalidEmails]);

  return (
    <div className="w-full max-w-5xl mx-auto">
      {/* Progress bar */}
      <div className="flex items-center gap-2 mb-8">
        {(["upload", "configure", "results"] as const).map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-colors ${step === s ? "bg-emerald-600 text-white" : i < ["upload", "configure", "results"].indexOf(step) ? "bg-emerald-100 dark:bg-emerald-600/30 text-emerald-700 dark:text-emerald-300" : "bg-gray-200 dark:bg-gray-800 text-gray-400 dark:text-gray-500"}`}>
              {i + 1}
            </div>
            <span className={`text-sm hidden sm:inline ${step === s ? "text-gray-900 dark:text-white font-medium" : "text-gray-400 dark:text-gray-500"}`}>
              {s === "upload" ? "Upload" : s === "configure" ? "Configure" : "Results"}
            </span>
            {i < 2 && <div className="w-8 h-px bg-gray-300 dark:bg-gray-700" />}
          </div>
        ))}
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Upload */}
      {step === "upload" && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-gray-300 dark:border-gray-700 hover:border-emerald-400 dark:hover:border-emerald-500/50 rounded-xl p-16 text-center cursor-pointer transition-colors"
        >
          <div className="mb-4 text-gray-400 dark:text-gray-500">
            <svg className="w-10 h-10 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
              <path d="M14 2v6h6" />
              <path d="M12 18v-6" />
              <path d="m9 15 3-3 3 3" />
            </svg>
          </div>
          <p className="text-gray-700 dark:text-gray-300 font-medium mb-2">Drop your CSV here or click to browse</p>
          <p className="text-gray-400 dark:text-gray-500 text-sm">Max 1 MB for demo</p>
          <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
        </div>
      )}

      {/* Configure */}
      {step === "configure" && suggestions && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <Card>
              <div className="text-gray-500 dark:text-gray-400">Rows</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white">{suggestions.row_count.toLocaleString()}</div>
            </Card>
            <Card>
              <div className="text-gray-500 dark:text-gray-400">Columns</div>
              <div className="text-2xl font-bold text-gray-900 dark:text-white">{suggestions.column_count}</div>
            </Card>
            <Card>
              <div className="text-gray-500 dark:text-gray-400">Rules found</div>
              <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">{suggestions.suggested_rules.length}</div>
            </Card>
          </div>

          {/* Null profiling sample */}
          {suggestions.null_profiles && suggestions.null_profiles.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Null profiling (sample)</h3>
              <div className="space-y-2">
                {suggestions.null_profiles.slice(0, 8).map((p) => (
                  <div key={p.column} className="flex items-center gap-2 text-xs">
                    <span className="w-28 truncate text-gray-500 dark:text-gray-400" title={p.column}>{p.column}</span>
                    <div className="flex-1 bg-gray-200 dark:bg-gray-900 rounded-full h-3 overflow-hidden">
                      <div className="h-full bg-violet-400 dark:bg-violet-500/60 rounded-full" style={{ width: `${Math.min(100, p.null_percentage * 100)}%` }} />
                    </div>
                    <span className="w-12 text-right text-gray-400 dark:text-gray-500">{(p.null_percentage * 100).toFixed(0)}%</span>
                    <span className="w-14 text-right text-gray-400 dark:text-gray-600">{p.inferred_type}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Warnings */}
          {suggestions.warnings && suggestions.warnings.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Data quality warnings</h3>
              <div className="space-y-1">
                {suggestions.warnings.slice(0, 10).map((w, i) => (
                  <div key={i} className="text-xs flex items-start gap-2">
                    <span className={`shrink-0 px-1.5 py-0.5 rounded text-xs font-medium ${w.severity === "warning" ? "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400" : "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400"}`}>{w.severity}</span>
                    <span className="text-gray-500 dark:text-gray-400">{w.message}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div className="space-y-5">
            {/* Dedup: rules + options */}
            <Card className="p-5">
              <ParameterSectionTitle title="Duplicates" description="Choose which columns define a duplicate and how to resolve them." />
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-2">Match using</p>
              <div className="space-y-2 mb-6">
                {suggestions.suggested_rules.map((rule, i) => (
                  <label key={i} className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${selectedRule === i ? "border-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/10 ring-1 ring-emerald-500/30" : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900/40 hover:border-gray-300 dark:hover:border-gray-600"}`}>
                    <input type="radio" name="rule" checked={selectedRule === i} onChange={() => setSelectedRule(i)} className="mt-1 accent-emerald-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-gray-900 dark:text-white font-medium">Columns: {rule.dedupBy.join(", ")}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">{rule.reason}{rule.fuzzy ? ` · Fuzzy match (≥${(rule.threshold ?? 0.85) * 100}% similar)` : ""}</div>
                    </div>
                  </label>
                ))}
              </div>
              <div className="h-px bg-gray-200 dark:bg-gray-700 mb-5" aria-hidden />
              <p className="text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">When duplicates are found</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <FieldLabel htmlFor="keep-strategy">Keep which row?</FieldLabel>
                  <select id="keep-strategy" value={strategy} onChange={(e) => setStrategy(e.target.value)} className={selectClass}>
                    {KEEP_STRATEGY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{KEEP_STRATEGY_OPTIONS.find((o) => o.value === strategy)?.hint}</p>
                </div>
                <div className="flex flex-col justify-end gap-3 pt-1 sm:pt-6">
                  <Toggle label="Preview only (don’t write yet)" checked={preview} onChange={setPreview} />
                  <Toggle label="Treat null as same value when matching" checked={nullsEqual} onChange={setNullsEqual} />
                </div>
              </div>
            </Card>

            {/* Encoding */}
            <Card className="p-5">
              <ParameterSectionTitle title="Text & encoding" description="Repair garbled text and normalize characters before cleaning." />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <ToggleRow title="Fix mojibake" description="Try to recover UTF-8 mistaken for Latin-1" checked={fixMojibake} onChange={setFixMojibake} />
                <ToggleRow title="Normalize Unicode" description="Same character, one consistent form" checked={normalizeUnicode} onChange={setNormalizeUnicode} />
                <ToggleRow title="Strip invisible" description="Remove zero-width and control characters" checked={stripInvisible} onChange={setStripInvisible} />
              </div>
            </Card>

            {/* Null handling */}
            <Card className="p-5">
              <ParameterSectionTitle title="Missing values" description="Decide what counts as empty and how to fill gaps after deduplication." />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                <Toggle label="Treat blank cells as null" checked={treatEmptyAsNull} onChange={setTreatEmptyAsNull} />
                <Toggle label="Guess column types (numbers, dates, …)" checked={typeInference} onChange={setTypeInference} />
              </div>
              <div className="mb-5">
                <ToggleRow
                  title="Remove rows with invalid emails"
                  description='Targets columns whose header looks like "email" or whose values mostly contain @. Non-empty cells must be valid addresses; blanks are allowed.'
                  checked={filterInvalidEmails}
                  onChange={setFilterInvalidEmails}
                />
              </div>
              <div className="mb-5">
                <FieldLabel htmlFor="fill-strategy">After cleaning, fill remaining gaps</FieldLabel>
                <select id="fill-strategy" value={globalFill} onChange={(e) => setGlobalFill(e.target.value)} className={selectClass}>
                  {FILL_STRATEGY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
                <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{FILL_STRATEGY_OPTIONS.find((o) => o.value === globalFill)?.hint}</p>
              </div>
              <div>
                <FieldLabel>Also treat these as empty (optional)</FieldLabel>
                <p className="text-xs text-gray-500 dark:text-gray-400 mb-2">e.g. N/A, —, or your spreadsheet’s “empty” token</p>
                <div className="flex flex-wrap gap-2 min-h-[2rem] mb-2">
                  {nullValues.length === 0 && <span className="text-xs text-gray-400 dark:text-gray-500 italic py-1">None added</span>}
                  {nullValues.map((v, i) => (
                    <span key={i} className="inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg bg-gray-200/80 dark:bg-gray-700 text-xs text-gray-800 dark:text-gray-200 border border-gray-300/60 dark:border-gray-600">
                      {v === "" ? "“” (empty string)" : v}
                      <button type="button" aria-label={`Remove ${v === "" ? "empty string" : v}`} onClick={() => setNullValues(nullValues.filter((_, j) => j !== i))} className="p-0.5 rounded-md text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-300/80 dark:hover:bg-gray-600 cursor-pointer">&times;</button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input value={nullValueInput} onChange={(e) => setNullValueInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && nullValueInput) { setNullValues([...nullValues, nullValueInput]); setNullValueInput(""); } }} placeholder="Type a value, press Enter" className={`${textInputClass} flex-1 min-w-0`} />
                </div>
              </div>
            </Card>
          </div>

          <div className="flex gap-3 pt-2">
            <button onClick={reset} className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors text-sm cursor-pointer">
              Start over
            </button>
            <button onClick={runClean} disabled={loading} className="px-6 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition-colors text-sm disabled:opacity-50 cursor-pointer">
              {loading ? "Cleaning..." : "Clean CSV"}
            </button>
          </div>
        </div>
      )}

      {/* Results */}
      {step === "results" && result && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="Rows" value={result.meta.rows.toLocaleString()} />
            <Stat label="Columns" value={result.meta.columns} />
            <Stat label="Duplicates removed" value={result.meta.removed} accent />
            <Stat label="Encoding" value={result.meta.encoding_detected} />
          </div>

          {/* Fill stats */}
          {(result.meta.rows_dropped_by_fill || (result.meta.columns_dropped_by_fill && result.meta.columns_dropped_by_fill.length > 0)) && (
            <Card className="text-sm">
              <h3 className="font-semibold text-gray-700 dark:text-gray-300 mb-2">Fill stats</h3>
              {result.meta.rows_dropped_by_fill && <p className="text-gray-500 dark:text-gray-400">Rows dropped: <span className="text-amber-600 dark:text-amber-400">{result.meta.rows_dropped_by_fill}</span></p>}
              {result.meta.columns_dropped_by_fill && result.meta.columns_dropped_by_fill.length > 0 && (
                <p className="text-gray-500 dark:text-gray-400">Columns dropped: <span className="text-amber-600 dark:text-amber-400">{result.meta.columns_dropped_by_fill.join(", ")}</span></p>
              )}
            </Card>
          )}

          {result.meta.email_filter_applied && (
            <Card className="text-sm">
              <h3 className="font-semibold text-gray-700 dark:text-gray-300 mb-2">Email filter</h3>
              {result.meta.email_filter_columns && result.meta.email_filter_columns.length > 0 ? (
                <p className="text-gray-500 dark:text-gray-400 mb-1">Checked columns: <span className="text-gray-700 dark:text-gray-200">{result.meta.email_filter_columns.join(", ")}</span></p>
              ) : (
                <p className="text-gray-500 dark:text-gray-400 mb-1">No email-like columns detected; no addresses were validated.</p>
              )}
              <p className="text-gray-500 dark:text-gray-400">
                Rows removed for invalid email:{" "}
                <span className="text-amber-600 dark:text-amber-400">{(result.meta.rows_dropped_invalid_email ?? 0).toLocaleString()}</span>
              </p>
            </Card>
          )}

          {/* Null warnings */}
          {result.meta.null_warnings && result.meta.null_warnings.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Null handling warnings</h3>
              <div className="space-y-1">
                {result.meta.null_warnings.map((w, i) => (
                  <div key={i} className="text-xs flex items-start gap-2">
                    <span className={`shrink-0 px-1.5 py-0.5 rounded font-medium ${w.severity === "warning" ? "bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400" : "bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400"}`}>{w.severity}</span>
                    <span className="text-gray-500 dark:text-gray-400">{w.message}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Null profiling */}
          {result.meta.null_profiles && result.meta.null_profiles.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">Null profiling</h3>
              <div className="space-y-2">
                {result.meta.null_profiles.map((p) => (
                  <div key={p.column}>
                    <div className="flex items-center gap-2 text-xs">
                      <span className="w-28 truncate text-gray-500 dark:text-gray-400" title={p.column}>{p.column}</span>
                      <div className="flex-1 bg-gray-200 dark:bg-gray-900 rounded-full h-3 overflow-hidden">
                        <div className="h-full bg-violet-400 dark:bg-violet-500/60 rounded-full" style={{ width: `${Math.min(100, p.null_percentage * 100)}%` }} />
                      </div>
                      <span className="w-12 text-right text-gray-400 dark:text-gray-500">{(p.null_percentage * 100).toFixed(0)}%</span>
                      <span className="w-14 text-right text-gray-400 dark:text-gray-600">{p.inferred_type}</span>
                    </div>
                    {p.top_null_values.length > 0 && (
                      <div className="ml-30 mt-0.5 text-xs text-gray-400 dark:text-gray-600">
                        Top: {p.top_null_values.map((v) => `${v.value} (${v.count})`).join(", ")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Type map */}
          {result.meta.type_map && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Inferred types</h3>
              <div className="flex flex-wrap gap-2">
                {Object.entries(result.meta.type_map).map(([col, type]) => (
                  <span key={col} className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-gray-100 dark:bg-gray-900 text-xs">
                    <span className="text-gray-500 dark:text-gray-400">{col}</span>
                    <span className={`font-mono ${type === "int" || type === "float" ? "text-amber-600 dark:text-amber-400" : type === "boolean" ? "text-blue-600 dark:text-blue-400" : "text-gray-400 dark:text-gray-500"}`}>{type}</span>
                  </span>
                ))}
              </div>
            </Card>
          )}

          {/* Encoding issues */}
          {result.meta.encoding_issues.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Encoding issues fixed</h3>
              <ul className="space-y-1">
                {result.meta.encoding_issues.map((issue, i) => (
                  <li key={i} className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400">✓</span> {issue}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {/* Column repairs */}
          {result.meta.column_encoding_reports && result.meta.column_encoding_reports.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Column encoding repairs</h3>
              <div className="space-y-2">
                {result.meta.column_encoding_reports.map((r) => (
                  <div key={r.column}>
                    <div className="text-xs text-gray-500 dark:text-gray-400 font-medium">{r.column} <span className="text-gray-400 dark:text-gray-600">(score: {r.mojibake_score})</span></div>
                    {r.samples?.map((s, i) => (
                      <div key={i} className="flex gap-2 text-xs ml-4 mt-0.5">
                        <span className="text-red-500 dark:text-red-400 line-through">{s.before}</span>
                        <span className="text-gray-400 dark:text-gray-600">→</span>
                        <span className="text-emerald-600 dark:text-emerald-400">{s.after}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Renamed columns */}
          {result.meta.renamed_columns && Object.keys(result.meta.renamed_columns).length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Renamed columns</h3>
              <div className="space-y-1">
                {Object.entries(result.meta.renamed_columns).map(([from, to]) => (
                  <div key={from} className="text-xs flex items-center gap-2">
                    <span className="text-gray-400 dark:text-gray-500">{from}</span>
                    <span className="text-gray-300 dark:text-gray-600">→</span>
                    <span className="text-emerald-600 dark:text-emerald-400">{to}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* Duplicate groups (values match cleaned pipeline: encoding, nulls, types) */}
          {result.duplicate_groups && result.duplicate_groups.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Duplicate groups ({result.duplicate_groups.length})</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 mb-3 leading-relaxed">
                Same cleaned values as in your export: inferred types, null handling, and column fixes applied before deduplication.
              </p>
              <div className="space-y-4 max-h-96 overflow-y-auto">
                {result.duplicate_groups.slice(0, 20).map((g, gi) => {
                  const headers = Object.keys(g.rows[0] ?? {});
                  const showMergedKept = g.kept_row_index === null;
                  return (
                    <div key={gi}>
                      <div className="text-xs text-gray-400 dark:text-gray-500 mb-1">{g.reason} ({(g.confidence * 100).toFixed(0)}%)</div>
                      <div className="overflow-x-auto">
                        <table className="text-xs w-full">
                          <thead>
                            <tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-700">
                              <th className="py-1 pr-2 w-[4.5rem]">Status</th>
                              {headers.map((h) => <th key={h} className="py-1 pr-2">{h}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {g.rows.map((row, ri) => {
                              const status = duplicateRowStatus(g, ri, row);
                              const isKept = status === "keep";
                              return (
                                <tr key={ri} className={isKept ? "text-emerald-600 dark:text-emerald-400" : "text-gray-400 dark:text-gray-500"}>
                                  <td className="py-0.5 pr-2 font-medium align-top">{isKept ? "KEEP" : "DROP"}</td>
                                  {headers.map((h) => <td key={h} className="py-0.5 pr-2 align-top">{displayCellValue(row[h])}</td>)}
                                </tr>
                              );
                            })}
                            {showMergedKept && (
                              <tr className="text-emerald-600 dark:text-emerald-400 border-t border-emerald-500/30">
                                <td className="py-0.5 pr-2 font-medium align-top">KEEP</td>
                                {headers.map((h) => <td key={h} className="py-0.5 pr-2 align-top font-medium">{displayCellValue(g.kept[h])}</td>)}
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                      {showMergedKept && (
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1.5">Merged row: first non-empty value per column from the rows above.</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </Card>
          )}

          {/* Data preview */}
          {result.data.length > 0 && (
            <Card>
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Data preview (first 50 rows)</h3>
              <p className="text-xs text-gray-500 dark:text-gray-400 mb-3 leading-relaxed">
                {result.preview_row_in_output && result.preview_cleaned
                  ? "First 50 rows from your file: red = not in export, yellow = in export with cell changes. Hover or focus an icon in the first column to see why."
                  : "First 50 rows of your cleaned export (after deduplication)."}
              </p>
              <DataPreviewBody result={result} />
            </Card>
          )}

          <div className="flex gap-3 pt-2">
            <button onClick={reset} className="px-4 py-2 rounded-lg border border-gray-300 dark:border-gray-700 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors text-sm cursor-pointer">
              Clean another file
            </button>
          </div>
        </div>
      )}

      {loading && step !== "results" && (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-500" />
        </div>
      )}
    </div>
  );
}

function ParameterSectionTitle({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-4">
      <h3 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h3>
      <p className="text-sm text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">{description}</p>
    </div>
  );
}

function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  const className = "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5";
  if (htmlFor) {
    return (
      <label htmlFor={htmlFor} className={className}>
        {children}
      </label>
    );
  }
  return <div className={className}>{children}</div>;
}

function ToggleRow({ title, description, checked, onChange }: { title: string; description: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white/60 dark:bg-gray-900/40 p-3.5">
      <Toggle label={title} checked={checked} onChange={onChange} />
      <p className="text-xs text-gray-500 dark:text-gray-400 mt-2 ml-11 leading-relaxed">{description}</p>
    </div>
  );
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-gray-50 dark:bg-gray-800/50 rounded-lg p-4 border border-gray-200 dark:border-gray-700 ${className}`}>
      {children}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center gap-2 cursor-pointer text-sm">
      <div
        className={`w-9 h-5 rounded-full transition-colors relative ${checked ? "bg-emerald-600" : "bg-gray-300 dark:bg-gray-700"}`}
        onClick={() => onChange(!checked)}
      >
        <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${checked ? "translate-x-4" : ""}`} />
      </div>
      <span className="text-gray-500 dark:text-gray-400">{label}</span>
    </label>
  );
}

/** Tooltip anchored to body so it is not clipped by the preview table’s horizontal scroll. */
function StatusReasonTooltip({ text, className, children }: { text: string; className?: string; children: ReactNode }) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0 });

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setCoords({ top: r.bottom + 8, left: r.left + r.width / 2 });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, updatePosition]);

  const tip =
    mounted &&
    open &&
    createPortal(
      <div
        role="tooltip"
        className="pointer-events-none fixed z-[9999] max-w-[min(18rem,calc(100vw-1.5rem))] -translate-x-1/2 rounded-md border border-gray-700/80 bg-gray-900 px-2.5 py-1.5 text-left text-[11px] leading-snug text-white shadow-lg dark:border-gray-300/30 dark:bg-gray-100 dark:text-gray-900"
        style={{ top: coords.top, left: coords.left }}
      >
        {text}
      </div>,
      document.body,
    );

  return (
    <>
      <span
        ref={wrapRef}
        className={`inline-flex shrink-0 cursor-help rounded outline-offset-2 focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${className ?? ""}`}
        tabIndex={0}
        aria-label={text}
        onMouseEnter={() => { updatePosition(); setOpen(true); }}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => { updatePosition(); setOpen(true); }}
        onBlur={() => setOpen(false)}
      >
        {children}
      </span>
      {tip}
    </>
  );
}

function IconMailX({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
      <path strokeLinecap="round" d="M4.5 4.5l15 15" />
    </svg>
  );
}

function IconDuplicate({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 0 1 3 3m3 0a6 6 0 0 1-7.029 5.912c-.563-.097-1.159.028-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1 1 21.75 8.25Z" />
    </svg>
  );
}

function IconMerge({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21 3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
    </svg>
  );
}

function IconNullify({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path strokeLinecap="round" d="M8.25 12h7.5" />
    </svg>
  );
}

function IconType({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 7.5h15M6 12h12m-9 4.5h6" />
    </svg>
  );
}

function PreviewRowStatusIndicators({
  removed,
  removalCode,
  modified,
  modTyping,
  modNullify,
}: {
  removed: boolean;
  removalCode: string | null | undefined;
  modified: boolean;
  modTyping: boolean;
  modNullify: boolean;
}) {
  if (!removed && !modified) {
    return <span className="inline-flex w-7 shrink-0" aria-hidden />;
  }

  const nodes: ReactNode[] = [];

  if (removed) {
    if (removalCode === "email_filter") {
      const t = "Removed: invalid email in an email column";
      nodes.push(
        <StatusReasonTooltip key="em" text={t} className="text-red-600 dark:text-red-400">
          <IconMailX className="w-4 h-4" />
        </StatusReasonTooltip>,
      );
    } else if (removalCode === "merge_drop") {
      const t = "Removed: duplicate group merged — one combined row is in the export";
      nodes.push(
        <StatusReasonTooltip key="mg" text={t} className="text-red-600 dark:text-red-400">
          <IconMerge className="w-4 h-4" />
        </StatusReasonTooltip>,
      );
    } else {
      const t =
        removalCode === "duplicate_drop"
          ? "Removed: duplicate — another row was kept"
          : "Removed: not in final export";
      nodes.push(
        <StatusReasonTooltip key="dp" text={t} className="text-red-600 dark:text-red-400">
          <IconDuplicate className="w-4 h-4" />
        </StatusReasonTooltip>,
      );
    }
  }

  if (modified && !removed) {
    if (modNullify) {
      const t = "Changed: value became null";
      nodes.push(
        <StatusReasonTooltip key="nl" text={t} className="text-amber-800 dark:text-amber-400">
          <IconNullify className="w-4 h-4" />
        </StatusReasonTooltip>,
      );
    }
    if (modTyping) {
      const t = "Changed: type inference or value formatting";
      nodes.push(
        <StatusReasonTooltip key="tp" text={t} className="text-amber-800 dark:text-amber-400">
          <IconType className="w-4 h-4" />
        </StatusReasonTooltip>,
      );
    }
  }

  return <div className="inline-flex items-center gap-0.5 justify-end shrink-0">{nodes}</div>;
}

type PreviewResultShape = {
  data: TypedRow[];
  preview_source?: Record<string, string>[];
  preview_cleaned?: TypedRow[];
  preview_row_in_output?: boolean[];
  preview_row_removal_reason?: (string | null)[];
};

function DataPreviewBody({ result }: { result: PreviewResultShape }) {
  const cln = result.preview_cleaned;
  const pin = result.preview_row_in_output;
  const removalCodes = result.preview_row_removal_reason;
  const useStatusTable =
    pin && cln && pin.length === cln.length && cln.length > 0;
  if (useStatusTable) {
    const headers = Object.keys(cln[0] ?? {});
    const srcRows = result.preview_source;
    return (
      <div className="overflow-x-auto">
        <table className="text-xs w-full">
          <thead>
            <tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-700">
              <th scope="col" className="py-1 pr-2 w-0 whitespace-nowrap align-bottom">
                <span className="sr-only">Row status</span>
              </th>
              {headers.map((h) => <th key={h} className="py-1 pr-3">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {cln.map((row, ri) => {
              const inOutput = pin![ri] !== false;
              const removed = !inOutput;
              const before = srcRows?.[ri];
              const modified =
                inOutput && before ? previewRowHasCellChanges(before, row, headers) : false;
              const modKinds = before ? previewRowModificationKinds(before, row, headers) : { typing: false, nullify: false };
              const rowTone = previewDataRowTone(removed, modified);
              const removalCode =
                removalCodes && removalCodes.length === cln.length ? removalCodes[ri] : null;
              return (
                <tr key={ri} className={`border-b border-gray-100 dark:border-gray-800/50 ${rowTone}`}>
                  <td className="py-0.5 pr-2 align-middle w-0">
                    <PreviewRowStatusIndicators
                      removed={removed}
                      removalCode={removalCode}
                      modified={modified}
                      modTyping={modKinds.typing}
                      modNullify={modKinds.nullify}
                    />
                  </td>
                  {headers.map((h) => <td key={h} className="py-0.5 pr-3">{displayCellValue(row[h])}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const row0 = result.data[0];
  if (!row0) return null;
  const headers = Object.keys(row0);
  return (
    <div className="overflow-x-auto">
      <table className="text-xs w-full">
        <thead>
          <tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-700">
            {headers.map((h) => <th key={h} className="py-1 pr-3">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {result.data.slice(0, 50).map((row, ri) => (
            <tr key={ri} className="border-b border-gray-100 dark:border-gray-800/50">
              {headers.map((h) => <td key={h} className="py-0.5 pr-3">{displayCellValue(row[h])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string | number; accent?: boolean }) {
  return (
    <div className="bg-gray-50 dark:bg-gray-800/50 rounded-lg p-3 border border-gray-200 dark:border-gray-700">
      <div className="text-gray-400 dark:text-gray-500 text-xs">{label}</div>
      <div className={`text-lg font-bold ${accent ? "text-emerald-600 dark:text-emerald-400" : "text-gray-900 dark:text-white"}`}>{value}</div>
    </div>
  );
}
