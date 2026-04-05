import type { NullConfig, NullProfile, NullWarning } from "./nulls";
import { profileNulls } from "./nulls";
import { columnLooksLikeEmail } from "./email-filter";

type Row = Record<string, string>;

export interface SuggestedRule {
  dedupBy: string[];
  fuzzy: boolean;
  threshold?: number;
  normalize: boolean;
  reason: string;
}

export interface SuggestResult {
  row_count: number;
  column_count: number;
  columns: string[];
  suggested_rules: SuggestedRule[];
  null_profiles?: NullProfile[];
  warnings?: NullWarning[];
}

function isIdLike(col: string, values: string[]): boolean {
  if (/id|_id$|^id_/i.test(col)) return true;
  const nonEmpty = values.filter((v) => v?.trim());
  const unique = new Set(nonEmpty);
  return nonEmpty.length > 10 && unique.size / nonEmpty.length > 0.95;
}

function isPhoneLike(col: string, values: string[]): boolean {
  if (/phone|tel|mobile|cell|fax/i.test(col)) return true;
  const phonePattern = values.filter((v) => /^[\d\s\-+().]{7,}$/.test((v ?? "").trim())).length;
  return phonePattern / Math.max(1, values.length) > 0.5;
}

function isUrlLike(col: string, values: string[]): boolean {
  if (/url|link|website|href/i.test(col)) return true;
  const urlCount = values.filter((v) => /^https?:\/\//i.test((v ?? "").trim())).length;
  return urlCount / Math.max(1, values.length) > 0.3;
}

function isNameLike(col: string): boolean {
  return /name|first|last|full/i.test(col);
}

export function suggest(rows: Row[], headers: string[], nullConfig?: NullConfig): SuggestResult {
  const rules: SuggestedRule[] = [];
  const sampleSize = Math.min(rows.length, 200);
  const sample = rows.slice(0, sampleSize);
  const warnings: NullWarning[] = [];

  const idCols: string[] = [];
  const emailCols: string[] = [];
  const phoneCols: string[] = [];
  const urlCols: string[] = [];
  const nameCols: string[] = [];

  for (const col of headers) {
    const values = sample.map((r) => r[col] ?? "");
    if (isIdLike(col, values)) idCols.push(col);
    if (columnLooksLikeEmail(col, values)) emailCols.push(col);
    if (isPhoneLike(col, values)) phoneCols.push(col);
    if (isUrlLike(col, values)) urlCols.push(col);
    if (isNameLike(col)) nameCols.push(col);
  }

  // ID column — exact dedup
  for (const id of idCols) {
    rules.push({ dedupBy: [id], fuzzy: false, normalize: false, reason: `"${id}" looks like a unique identifier` });
  }

  // Email — normalized exact
  for (const email of emailCols) {
    if (idCols.includes(email)) continue;
    rules.push({ dedupBy: [email], fuzzy: false, normalize: true, reason: `"${email}" contains email addresses — normalizing for dedup` });
  }

  // Phone — normalized exact
  for (const phone of phoneCols) {
    rules.push({ dedupBy: [phone], fuzzy: false, normalize: true, reason: `"${phone}" contains phone numbers — normalizing for dedup` });
  }

  // URL — normalized
  for (const url of urlCols) {
    rules.push({ dedupBy: [url], fuzzy: false, normalize: true, reason: `"${url}" contains URLs — normalizing for dedup` });
  }

  // Name — fuzzy
  for (const name of nameCols) {
    if (idCols.includes(name) || emailCols.includes(name)) continue;
    rules.push({ dedupBy: [name], fuzzy: true, threshold: 0.85, normalize: true, reason: `"${name}" looks like a name field — fuzzy match recommended` });
  }

  // Composite key suggestions (email + name, etc.)
  if (emailCols.length > 0 && nameCols.length > 0) {
    const composite = [...new Set([...emailCols.slice(0, 1), ...nameCols.slice(0, 1)])];
    if (composite.length > 1) {
      rules.push({ dedupBy: composite, fuzzy: true, threshold: 0.8, normalize: true, reason: `Composite key: ${composite.join(" + ")} for fuzzy dedup` });
    }
  }

  // If no rules found, suggest full-row exact match
  if (rules.length === 0) {
    rules.push({ dedupBy: headers, fuzzy: false, normalize: false, reason: "No clear key columns found — using full row match" });
  }

  // Null profiling
  let profiles: NullProfile[] | undefined;
  try {
    const np = profileNulls(rows, headers, nullConfig);
    profiles = np.profiles;
    warnings.push(...np.warnings);
  } catch {
    // swallow
  }

  return { row_count: rows.length, column_count: headers.length, columns: headers, suggested_rules: rules, null_profiles: profiles, warnings: warnings.length > 0 ? warnings : undefined };
}
