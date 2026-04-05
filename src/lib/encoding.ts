import * as jschardet from "jschardet";
import * as iconv from "iconv-lite";
import {
  hasMojibakeSignature,
  mojibakeScore,
  repairText,
  type CustomMojibakeMapping,
} from "./text-repair";

export type UnicodeNormForm = "NFC" | "NFD" | "NFKC" | "NFKD";
export type LineEndings = "unix" | "windows" | "auto";

export interface EncodingConfig {
  encoding?: "auto" | string;
  fallback?: string[];
  fix_mojibake?: boolean;
  custom_mojibake_mappings?: CustomMojibakeMapping[];
  normalize_unicode?: boolean | UnicodeNormForm;
  strip_control_chars?: boolean;
  strip_invisible?: boolean;
  fix_bom?: boolean;
  line_endings?: LineEndings;
}

export type EncodingIssueType =
  | "mojibake_detected"
  | "mojibake_repaired"
  | "double_encoding_repaired"
  | "custom_mappings_applied"
  | "bom_removed"
  | "control_chars_removed"
  | "invisible_chars_removed"
  | "unicode_normalized"
  | "line_endings_normalized"
  | "encoding_fallback_used";

export interface EncodingIssue {
  type: EncodingIssueType;
  detail?: string;
  count?: number;
}

export interface ColumnEncodingReport {
  column: string;
  mojibake_score: number;
  has_mojibake: boolean;
  repaired: boolean;
  samples?: { before: string; after: string }[];
}

export interface FixEncodingResult {
  text: string;
  detectedEncoding: string;
  confidence: number;
  issues: EncodingIssue[];
}

function detectEncoding(buffer: Buffer): { encoding: string; confidence: number } {
  const result = jschardet.detect(buffer);
  return {
    encoding: result.encoding || "utf-8",
    confidence: result.confidence || 0,
  };
}

function decodeBuffer(buffer: Buffer, encoding: string): string {
  const normalizedEnc = encoding.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (normalizedEnc === "utf8" || normalizedEnc === "ascii") {
    return buffer.toString("utf-8");
  }
  if (iconv.encodingExists(encoding)) {
    return iconv.decode(buffer, encoding);
  }
  return buffer.toString("utf-8");
}

function stripBom(text: string): { text: string; removed: boolean } {
  if (text.charCodeAt(0) === 0xfeff) {
    return { text: text.slice(1), removed: true };
  }
  // UTF-8 BOM as bytes: EF BB BF → ï»¿
  if (text.startsWith("\u00ef\u00bb\u00bf")) {
    return { text: text.slice(3), removed: true };
  }
  return { text, removed: false };
}

function stripControlChars(text: string): { text: string; count: number } {
  let count = 0;
  const cleaned = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, () => {
    count++;
    return "";
  });
  return { text: cleaned, count };
}

function stripInvisible(text: string): { text: string; count: number } {
  let count = 0;
  const cleaned = text.replace(
    /[\u200b\u200c\u200d\u200e\u200f\u202a-\u202e\u2060\u2061\u2062\u2063\u2064\u2066-\u2069\ufeff\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u3164\uffa0]/g,
    () => { count++; return ""; },
  );
  return { text: cleaned, count };
}

function normalizeLineEndings(text: string, target: LineEndings): { text: string; changed: boolean } {
  if (target === "auto") return { text, changed: false };
  const replacement = target === "windows" ? "\r\n" : "\n";
  const normalized = text.replace(/\r\n|\r|\n/g, replacement);
  return { text: normalized, changed: normalized !== text };
}

export function fixEncoding(buffer: Buffer, config?: EncodingConfig): FixEncodingResult {
  const {
    encoding: requestedEncoding = "auto",
    fallback,
    fix_mojibake: fixMojibake = true,
    custom_mojibake_mappings: customMappings,
    normalize_unicode: normalizeUnicode = true,
    strip_control_chars: doStripControl = true,
    strip_invisible: doStripInvisible = true,
    fix_bom: doFixBom = true,
    line_endings: lineEndings = "unix",
  } = config ?? {};

  const issues: EncodingIssue[] = [];

  // Detect encoding
  const detected = detectEncoding(buffer);
  let encoding = requestedEncoding === "auto" ? detected.encoding : requestedEncoding;
  let confidence = requestedEncoding === "auto" ? detected.confidence : 1;

  // Decode
  let text = decodeBuffer(buffer, encoding);

  // Try fallbacks if mojibake detected
  if (fallback && fallback.length > 0 && fixMojibake) {
    const score = mojibakeScore(text, customMappings);
    if (score > 0.05) {
      for (const fb of fallback) {
        const fbText = decodeBuffer(buffer, fb);
        const fbScore = mojibakeScore(fbText, customMappings);
        if (fbScore < score) {
          text = fbText;
          encoding = fb;
          confidence = detected.confidence * 0.8;
          issues.push({ type: "encoding_fallback_used", detail: fb });
          break;
        }
      }
    }
  }

  // BOM
  if (doFixBom) {
    const bom = stripBom(text);
    if (bom.removed) {
      text = bom.text;
      issues.push({ type: "bom_removed" });
    }
  }

  // Mojibake repair
  if (fixMojibake || (customMappings && customMappings.length > 0)) {
    if (hasMojibakeSignature(text, customMappings)) {
      const repair = repairText(text, customMappings);
      if (repair.repaired) {
        text = repair.text;
        if (repair.method === "double_encoding_reversed") {
          issues.push({ type: "double_encoding_repaired", detail: repair.method });
        } else {
          issues.push({ type: "mojibake_repaired", detail: repair.method ?? undefined });
        }
      } else {
        issues.push({ type: "mojibake_detected" });
      }
      if (repair.customMappingsApplied && repair.customMappingsApplied > 0) {
        issues.push({ type: "custom_mappings_applied", count: repair.customMappingsApplied });
      }
    } else if (customMappings && customMappings.length > 0) {
      const repair = repairText(text, customMappings);
      if (repair.customMappingsApplied && repair.customMappingsApplied > 0) {
        text = repair.text;
        issues.push({ type: "custom_mappings_applied", count: repair.customMappingsApplied });
      }
    }
  }

  // Control characters
  if (doStripControl) {
    const ctrl = stripControlChars(text);
    if (ctrl.count > 0) {
      text = ctrl.text;
      issues.push({ type: "control_chars_removed", count: ctrl.count });
    }
  }

  // Invisible characters
  if (doStripInvisible) {
    const inv = stripInvisible(text);
    if (inv.count > 0) {
      text = inv.text;
      issues.push({ type: "invisible_chars_removed", count: inv.count });
    }
  }

  // Unicode normalization
  if (normalizeUnicode) {
    const form: "NFC" | "NFD" | "NFKC" | "NFKD" =
      typeof normalizeUnicode === "string" ? normalizeUnicode : "NFC";
    const normalized = text.normalize(form);
    if (normalized !== text) {
      text = normalized;
      issues.push({ type: "unicode_normalized", detail: form });
    }
  }

  // Line endings
  if (lineEndings !== "auto") {
    const le = normalizeLineEndings(text, lineEndings);
    if (le.changed) {
      text = le.text;
      issues.push({ type: "line_endings_normalized", detail: lineEndings });
    }
  }

  return {
    text,
    detectedEncoding: encoding,
    confidence,
    issues,
  };
}

export function analyzeColumnEncoding(
  colName: string,
  rawValues: string[],
  fixedValues: string[],
): ColumnEncodingReport {
  const samples: { before: string; after: string }[] = [];
  let hasMojibake = false;
  let repaired = false;
  let totalScore = 0;

  const sampleSize = Math.min(rawValues.length, 200);
  for (let i = 0; i < sampleSize; i++) {
    const raw = rawValues[i] ?? "";
    const fixed = fixedValues[i] ?? "";
    const score = mojibakeScore(raw);
    totalScore += score;
    if (raw !== fixed && score > 0) {
      hasMojibake = true;
      repaired = true;
      if (samples.length < 5) {
        samples.push({ before: raw.slice(0, 100), after: fixed.slice(0, 100) });
      }
    } else if (score > 0) {
      hasMojibake = true;
    }
  }

  return {
    column: colName,
    mojibake_score: sampleSize > 0 ? Math.round((totalScore / sampleSize) * 100) / 100 : 0,
    has_mojibake: hasMojibake,
    repaired,
    samples: samples.length > 0 ? samples : undefined,
  };
}
