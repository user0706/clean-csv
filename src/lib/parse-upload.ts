import type { EncodingConfig, UnicodeNormForm, LineEndings } from "./encoding";
import type { CustomMojibakeMapping } from "./text-repair";
import type { NullConfig, NullColumnConfig, FillStrategy, CastType } from "./nulls";

interface DedupOptions {
  dedupBy?: string[];
  strategy?: "first" | "last" | "most_complete" | "merge";
  fuzzy?: boolean;
  threshold?: number;
  normalize?: boolean;
  preview?: boolean;
  nullsEqual?: boolean;
}

export interface ParsedUpload {
  buffer: Buffer;
  format: "json" | "csv";
  dedup: DedupOptions;
  encoding: EncodingConfig;
  nullHandling: NullConfig;
  nullRepresentation?: string;
  filterInvalidEmails?: boolean;
  emailColumns?: string[];
}

const VALID_STRATEGIES = new Set(["first", "last", "most_complete", "merge"]);
const VALID_UNICODE = new Set(["NFC", "NFD", "NFKC", "NFKD"]);
const VALID_LINE_ENDINGS = new Set(["unix", "windows", "auto"]);
const VALID_CAST_TYPES = new Set(["string", "int", "float", "boolean", "auto"]);

function isValidFill(f: string): f is FillStrategy {
  if (["leave", "drop_row", "drop_column", "forward_fill", "fill_mean", "fill_median", "fill_mode"].includes(f)) return true;
  if (f.startsWith("fill_default:")) return true;
  return false;
}

export async function parseUpload(req: Request, maxSize: number): Promise<ParsedUpload> {
  const contentType = req.headers.get("content-type") ?? "";

  let buffer: Buffer;
  let configJson: Record<string, unknown> = {};

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) throw new Error("Missing file in form data");
    const ab = await file.arrayBuffer();
    if (ab.byteLength > maxSize) throw new Error(`File too large. Max: ${(maxSize / 1024 / 1024).toFixed(1)} MB`);
    buffer = Buffer.from(ab);
    const configStr = formData.get("config");
    if (configStr && typeof configStr === "string") {
      try { configJson = JSON.parse(configStr); } catch { throw new Error("Invalid JSON in config field"); }
    }
  } else {
    const body = await req.arrayBuffer();
    if (body.byteLength > maxSize) throw new Error(`Body too large. Max: ${(maxSize / 1024 / 1024).toFixed(1)} MB`);
    buffer = Buffer.from(body);
  }

  // Query param fallbacks
  const url = new URL(req.url);
  const qFormat = url.searchParams.get("format");
  const qDedupBy = url.searchParams.get("dedup_by");
  const qStrategy = url.searchParams.get("strategy");
  const qFuzzy = url.searchParams.get("fuzzy");
  const qThreshold = url.searchParams.get("threshold");
  const qNormalize = url.searchParams.get("normalize");
  const qPreview = url.searchParams.get("preview");
  const qNullRep = url.searchParams.get("null_representation");

  // Format
  const format = ((configJson.format as string) ?? qFormat ?? "json") === "csv" ? "csv" : "json";

  // Dedup
  const dedupConfig = (configJson.dedup as Record<string, unknown>) ?? {};
  const dedupBy = (dedupConfig.columns as string[]) ?? (qDedupBy ? qDedupBy.split(",").map((s) => s.trim()) : undefined);
  const strategy = String(dedupConfig.strategy ?? qStrategy ?? "first");
  if (!VALID_STRATEGIES.has(strategy)) throw new Error(`Invalid strategy: ${strategy}`);
  const fuzzy = dedupConfig.fuzzy === true || qFuzzy === "true";
  const threshold = Number(dedupConfig.threshold ?? qThreshold ?? 0.85);
  if (threshold < 0 || threshold > 1) throw new Error("Threshold must be between 0 and 1");
  const normalize = dedupConfig.normalize === true || qNormalize === "true";
  const preview = dedupConfig.preview === true || qPreview === "true";
  const nullsEqual = dedupConfig.nulls_equal !== false;

  // Encoding
  const encConfig = (configJson.encoding as Record<string, unknown>) ?? {};
  const customMojibakeMappings: CustomMojibakeMapping[] = [];
  const rawMappings = encConfig.custom_mojibake_mappings;
  if (Array.isArray(rawMappings)) {
    if (rawMappings.length > 200) throw new Error("Max 200 custom mojibake mappings");
    for (const m of rawMappings) {
      if (typeof m === "object" && m && typeof (m as Record<string, unknown>).from === "string" && typeof (m as Record<string, unknown>).to === "string") {
        customMojibakeMappings.push({ from: (m as Record<string, string>).from, to: (m as Record<string, string>).to });
      }
    }
  }
  const normalizeUnicode = encConfig.normalize_unicode;
  let unicodeOpt: boolean | UnicodeNormForm = true;
  if (normalizeUnicode === false) unicodeOpt = false;
  else if (typeof normalizeUnicode === "string" && VALID_UNICODE.has(normalizeUnicode)) unicodeOpt = normalizeUnicode as UnicodeNormForm;
  const lineEndingsVal = String(encConfig.line_endings ?? "unix");
  if (!VALID_LINE_ENDINGS.has(lineEndingsVal)) throw new Error(`Invalid line_endings: ${lineEndingsVal}`);
  const encodingOpt: EncodingConfig = {
    encoding: typeof encConfig.encoding === "string" ? encConfig.encoding : "auto",
    fallback: Array.isArray(encConfig.fallback) ? (encConfig.fallback as string[]) : undefined,
    fix_mojibake: encConfig.fix_mojibake !== false,
    custom_mojibake_mappings: customMojibakeMappings.length > 0 ? customMojibakeMappings : undefined,
    normalize_unicode: unicodeOpt,
    strip_control_chars: encConfig.strip_control_chars !== false,
    strip_invisible: encConfig.strip_invisible !== false,
    fix_bom: encConfig.fix_bom !== false,
    line_endings: lineEndingsVal as LineEndings,
  };

  // Null handling
  const nullJson = (configJson.null_handling as Record<string, unknown>) ?? {};
  const nullValues = Array.isArray(nullJson.null_values) ? (nullJson.null_values as string[]) : undefined;
  if (nullValues && nullValues.length > 100) throw new Error("Max 100 null values");
  const treatEmptyAsNull = nullJson.treat_empty_as_null !== false;
  const typeInference = nullJson.type_inference !== false;
  const globalFill = typeof nullJson.fill === "string" ? nullJson.fill : "leave";
  if (!isValidFill(globalFill)) throw new Error(`Invalid fill strategy: ${globalFill}`);

  const perColumn: Record<string, NullColumnConfig> = {};
  const perColRaw = nullJson.per_column;
  if (perColRaw && typeof perColRaw === "object" && !Array.isArray(perColRaw)) {
    const entries = Object.entries(perColRaw as Record<string, unknown>);
    if (entries.length > 100) throw new Error("Max 100 per-column configurations");
    for (const [col, raw] of entries) {
      if (!raw || typeof raw !== "object") continue;
      const colConf = raw as Record<string, unknown>;
      const pc: NullColumnConfig = {};
      if (typeof colConf.treat_empty_as_null === "boolean") pc.treat_empty_as_null = colConf.treat_empty_as_null;
      if (Array.isArray(colConf.null_values)) pc.null_values = colConf.null_values as string[];
      if (typeof colConf.fill === "string") { if (!isValidFill(colConf.fill)) throw new Error(`Invalid fill for column ${col}: ${colConf.fill}`); pc.fill = colConf.fill as FillStrategy; }
      if (typeof colConf.cast === "string") { if (!VALID_CAST_TYPES.has(colConf.cast)) throw new Error(`Invalid cast for column ${col}: ${colConf.cast}`); pc.cast = colConf.cast as CastType; }
      perColumn[col] = pc;
    }
  }

  const nullHandling: NullConfig = {
    null_values: nullValues,
    treat_empty_as_null: treatEmptyAsNull,
    per_column: Object.keys(perColumn).length > 0 ? perColumn : undefined,
    fill: globalFill as FillStrategy,
    type_inference: typeInference,
  };

  const nullRepresentation = typeof configJson.null_representation === "string" ? configJson.null_representation : (qNullRep ?? undefined);

  const filterInvalidEmails = configJson.filter_invalid_emails === true;
  const emailColumnsRaw = configJson.email_columns;
  let emailColumns: string[] | undefined;
  if (Array.isArray(emailColumnsRaw)) {
    emailColumns = (emailColumnsRaw as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 50);
    if (emailColumns.length === 0) emailColumns = undefined;
  }

  return {
    buffer, format,
    dedup: { dedupBy, strategy: strategy as DedupOptions["strategy"], fuzzy, threshold, normalize, preview, nullsEqual },
    encoding: encodingOpt,
    nullHandling,
    nullRepresentation,
    filterInvalidEmails: filterInvalidEmails ? true : undefined,
    emailColumns,
  };
}
