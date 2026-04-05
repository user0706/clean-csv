export interface CustomMojibakeMapping {
  from: string;
  to: string;
}

export interface RepairResult {
  text: string;
  repaired: boolean;
  method: string | null;
  customMappingsApplied?: number;
}

// 2-byte UTF-8 misread as ISO-8859-1 / Windows-1252
export const MOJIBAKE_PATTERNS: RegExp[] = [
  /\u00c3[\u0080-\u00bf]/g, // À-ÿ (Latin accented)
  /\u00c4[\u0080-\u00bf]/g, // Ā-ſ (Latin Extended)
  /\u00c5[\u0080-\u00bf]/g, // Ŋ-ſ
  /\u00c6[\u0080-\u00bf]/g,
  /\u00c7[\u0080-\u00bf]/g,
  /\u00c8[\u0080-\u00bf]/g,
  /\u00c9[\u0080-\u00bf]/g,
  /\u00ca[\u0080-\u00bf]/g,
  /\u00cb[\u0080-\u00bf]/g,
  // 3-byte UTF-8 misread (CJK, Cyrillic, Arabic, etc.)
  /\u00e2\u0080[\u0080-\u00bf]/g, // General punctuation (smart quotes, dashes, etc.)
  /\u00e2\u0081[\u0080-\u00bf]/g,
  /\u00e2\u0082[\u0080-\u00bf]/g, // Currency symbols
  /\u00e2\u0084[\u0080-\u00bf]/g, // Letterlike symbols
  /\u00e2\u0086[\u0080-\u00bf]/g, // Arrows
  /\u00e2\u0088[\u0080-\u00bf]/g, // Math operators
  /\u00e2\u0089[\u0080-\u00bf]/g,
  /\u00e2\u009c[\u0080-\u00bf]/g, // Dingbats
  /\u00e2\u009d[\u0080-\u00bf]/g,
  /\u00e2\u0094[\u0080-\u00bf]/g, // Box drawing
  /\u00e2\u0096[\u0080-\u00bf]/g, // Block elements
  /\u00d0[\u0080-\u00bf]/g, // Cyrillic (U+0400-U+04FF)
  /\u00d1[\u0080-\u00bf]/g,
  /\u00d2[\u0080-\u00bf]/g,
  /\u00d3[\u0080-\u00bf]/g,
  /\u00d8[\u0080-\u00bf]/g, // Arabic
  /\u00d9[\u0080-\u00bf]/g,
  /\u00da[\u0080-\u00bf]/g,
  /\u00db[\u0080-\u00bf]/g,
  /\u00dc[\u0080-\u00bf]/g,
  /\u00ce[\u0080-\u00bf]/g, // Greek
  /\u00cf[\u0080-\u00bf]/g,
  /\u00e0\u00b8[\u0080-\u00bf]/g, // Thai
  /\u00e0\u00b9[\u0080-\u00bf]/g,
  /\u00e0\u00a4[\u0080-\u00bf]/g, // Devanagari
  /\u00e0\u00a5[\u0080-\u00bf]/g,
  /\u00e1[\u0080-\u00bf][\u0080-\u00bf]/g, // Extended Latin, Georgian, etc.
  // 4-byte UTF-8 misread (Emoji, CJK Ext B)
  /\u00f0\u009f[\u0080-\u00bf][\u0080-\u00bf]/g, // Emoji
  /\u00f0\u00a0[\u0080-\u00bf][\u0080-\u00bf]/g, // CJK Unified Ext B
];

// Double/triple UTF-8 encoding artifacts
export const DOUBLE_ENCODE_PATTERNS: RegExp[] = [
  /\u00c3\u0083\u00c2[\u0080-\u00bf]/g, // Triple encode
  /\u00c3\u0082\u00c2[\u0080-\u00bf]/g,
  /\u00c3\u0083\u00c2\u00a9/g,           // Triple encoded é
  /\u00c3\u0083\u00c2\u00b1/g,           // Triple encoded ñ
  /\u00c3\u0083\u00c2\u00bc/g,           // Triple encoded ü
  /\u00c3\u0083\u00c2\u00a4/g,           // Triple encoded ä
  /\u00c3\u0083\u00c2\u00b6/g,           // Triple encoded ö
  /\u00c3\u00a2\u00c2\u0080\u00c2[\u0080-\u00bf]/g, // Triple encoded general punct
  // Double encode: Ã + c2/c3 byte pairs
  /\u00c3[\u0080-\u00bf]\u00c2[\u0080-\u00bf]/g,
];

// High-confidence known mojibake → correct mappings
export const KNOWN_MOJIBAKE: [string, string][] = [
  // Smart quotes and punctuation
  ["\u00e2\u0080\u0099", "\u2019"], // '
  ["\u00e2\u0080\u0098", "\u2018"], // '
  ["\u00e2\u0080\u009c", "\u201c"], // "
  ["\u00e2\u0080\u009d", "\u201d"], // "
  ["\u00e2\u0080\u0093", "\u2013"], // –
  ["\u00e2\u0080\u0094", "\u2014"], // —
  ["\u00e2\u0080\u00a6", "\u2026"], // …
  ["\u00e2\u0080\u00a2", "\u2022"], // •
  ["\u00e2\u0080\u00b0", "\u2030"], // ‰
  ["\u00e2\u0080\u00b2", "\u2032"], // ′
  ["\u00e2\u0080\u00b3", "\u2033"], // ″
  ["\u00e2\u0084\u00a2", "\u2122"], // ™
  ["\u00c2\u00a9", "\u00a9"],       // ©
  ["\u00c2\u00ae", "\u00ae"],       // ®
  ["\u00c2\u00b0", "\u00b0"],       // °
  ["\u00c2\u00b7", "\u00b7"],       // ·
  ["\u00c2\u00ab", "\u00ab"],       // «
  ["\u00c2\u00bb", "\u00bb"],       // »
  ["\u00c2\u00a0", "\u00a0"],       // NBSP
  ["\u00c2\u00a3", "\u00a3"],       // £
  ["\u00c2\u00a5", "\u00a5"],       // ¥
  ["\u00c2\u00a7", "\u00a7"],       // §
  ["\u00c2\u00b1", "\u00b1"],       // ±
  ["\u00c2\u00b2", "\u00b2"],       // ²
  ["\u00c2\u00b3", "\u00b3"],       // ³
  ["\u00c2\u00b5", "\u00b5"],       // µ
  ["\u00c2\u00bc", "\u00bc"],       // ¼
  ["\u00c2\u00bd", "\u00bd"],       // ½
  ["\u00c2\u00be", "\u00be"],       // ¾
  // Common Latin accented characters
  ["\u00c3\u00a9", "\u00e9"],       // é
  ["\u00c3\u00a8", "\u00e8"],       // è
  ["\u00c3\u00aa", "\u00ea"],       // ê
  ["\u00c3\u00ab", "\u00eb"],       // ë
  ["\u00c3\u00a0", "\u00e0"],       // à
  ["\u00c3\u00a1", "\u00e1"],       // á
  ["\u00c3\u00a2", "\u00e2"],       // â
  ["\u00c3\u00a3", "\u00e3"],       // ã
  ["\u00c3\u00a4", "\u00e4"],       // ä
  ["\u00c3\u00a5", "\u00e5"],       // å
  ["\u00c3\u00a6", "\u00e6"],       // æ
  ["\u00c3\u00a7", "\u00e7"],       // ç
  ["\u00c3\u00ac", "\u00ec"],       // ì
  ["\u00c3\u00ad", "\u00ed"],       // í
  ["\u00c3\u00ae", "\u00ee"],       // î
  ["\u00c3\u00af", "\u00ef"],       // ï
  ["\u00c3\u00b0", "\u00f0"],       // ð
  ["\u00c3\u00b1", "\u00f1"],       // ñ
  ["\u00c3\u00b2", "\u00f2"],       // ò
  ["\u00c3\u00b3", "\u00f3"],       // ó
  ["\u00c3\u00b4", "\u00f4"],       // ô
  ["\u00c3\u00b5", "\u00f5"],       // õ
  ["\u00c3\u00b6", "\u00f6"],       // ö
  ["\u00c3\u00b8", "\u00f8"],       // ø
  ["\u00c3\u00b9", "\u00f9"],       // ù
  ["\u00c3\u00ba", "\u00fa"],       // ú
  ["\u00c3\u00bb", "\u00fb"],       // û
  ["\u00c3\u00bc", "\u00fc"],       // ü
  ["\u00c3\u00bd", "\u00fd"],       // ý
  ["\u00c3\u00be", "\u00fe"],       // þ
  ["\u00c3\u00bf", "\u00ff"],       // ÿ
  // Uppercase Latin
  ["\u00c3\u0080", "\u00c0"],       // À
  ["\u00c3\u0081", "\u00c1"],       // Á
  ["\u00c3\u0082", "\u00c2"],       // Â
  ["\u00c3\u0083", "\u00c3"],       // Ã
  ["\u00c3\u0084", "\u00c4"],       // Ä
  ["\u00c3\u0085", "\u00c5"],       // Å
  ["\u00c3\u0086", "\u00c6"],       // Æ
  ["\u00c3\u0087", "\u00c7"],       // Ç
  ["\u00c3\u0088", "\u00c8"],       // È
  ["\u00c3\u0089", "\u00c9"],       // É
  ["\u00c3\u008a", "\u00ca"],       // Ê
  ["\u00c3\u008b", "\u00cb"],       // Ë
  ["\u00c3\u008c", "\u00cc"],       // Ì
  ["\u00c3\u008d", "\u00cd"],       // Í
  ["\u00c3\u008e", "\u00ce"],       // Î
  ["\u00c3\u008f", "\u00cf"],       // Ï
  ["\u00c3\u0090", "\u00d0"],       // Ð
  ["\u00c3\u0091", "\u00d1"],       // Ñ
  ["\u00c3\u0092", "\u00d2"],       // Ò
  ["\u00c3\u0093", "\u00d3"],       // Ó
  ["\u00c3\u0094", "\u00d4"],       // Ô
  ["\u00c3\u0095", "\u00d5"],       // Õ
  ["\u00c3\u0096", "\u00d6"],       // Ö
  ["\u00c3\u0098", "\u00d8"],       // Ø
  ["\u00c3\u0099", "\u00d9"],       // Ù
  ["\u00c3\u009a", "\u00da"],       // Ú
  ["\u00c3\u009b", "\u00db"],       // Û
  ["\u00c3\u009c", "\u00dc"],       // Ü
  ["\u00c3\u009d", "\u00dd"],       // Ý
  ["\u00c3\u009e", "\u00de"],       // Þ
  ["\u00c3\u009f", "\u00df"],       // ß
  // Central/Eastern European (Latin Extended)
  ["\u00c4\u008c", "\u010c"],       // Č
  ["\u00c4\u008d", "\u010d"],       // č
  ["\u00c4\u0086", "\u0106"],       // Ć
  ["\u00c4\u0087", "\u0107"],       // ć
  ["\u00c5\u00a0", "\u0160"],       // Š
  ["\u00c5\u00a1", "\u0161"],       // š
  ["\u00c5\u00bd", "\u017d"],       // Ž
  ["\u00c5\u00be", "\u017e"],       // ž
  ["\u00c4\u0090", "\u0110"],       // Đ
  ["\u00c4\u0091", "\u0111"],       // đ
  ["\u00c5\u0082", "\u0142"],       // ł
  ["\u00c5\u0081", "\u0141"],       // Ł
  ["\u00c5\u0084", "\u0144"],       // ń
  ["\u00c5\u0083", "\u0143"],       // Ń
  ["\u00c5\u009b", "\u015b"],       // ś
  ["\u00c5\u009a", "\u015a"],       // Ś
  ["\u00c5\u00ba", "\u017a"],       // ź
  ["\u00c5\u00b9", "\u0179"],       // Ź
  ["\u00c5\u00bc", "\u017c"],       // ż
  ["\u00c5\u00bb", "\u017b"],       // Ż
  ["\u00c4\u0099", "\u0119"],       // ę
  ["\u00c4\u0098", "\u0118"],       // Ę
  ["\u00c4\u0085", "\u0105"],       // ą
  ["\u00c4\u0084", "\u0104"],       // Ą
  ["\u00c5\u0099", "\u0159"],       // ř
  ["\u00c5\u0098", "\u0158"],       // Ř
  ["\u00c5\u00af", "\u016f"],       // ů
  ["\u00c5\u00ae", "\u016e"],       // Ů
  ["\u00c4\u009b", "\u011b"],       // ě
  ["\u00c4\u009a", "\u011a"],       // Ě
  ["\u00c5\u00a5", "\u0165"],       // ť
  ["\u00c5\u00a4", "\u0164"],       // Ť
  ["\u00c4\u008f", "\u010f"],       // ď
  ["\u00c4\u008e", "\u010e"],       // Ď
  ["\u00c5\u0088", "\u0148"],       // ň
  ["\u00c5\u0087", "\u0147"],       // Ň
  // Turkish
  ["\u00c4\u00b0", "\u0130"],       // İ
  ["\u00c4\u00b1", "\u0131"],       // ı
  ["\u00c4\u009e", "\u011e"],       // Ğ
  ["\u00c4\u009f", "\u011f"],       // ğ
  ["\u00c5\u009e", "\u015e"],       // Ş
  ["\u00c5\u009f", "\u015f"],       // ş
  // Currency & math
  ["\u00e2\u0082\u00ac", "\u20ac"], // €
  ["\u00e2\u0089\u00a0", "\u2260"], // ≠
  ["\u00e2\u0089\u00a4", "\u2264"], // ≤
  ["\u00e2\u0089\u00a5", "\u2265"], // ≥
  ["\u00e2\u0088\u009e", "\u221e"], // ∞
  ["\u00c3\u0097", "\u00d7"],       // ×
  ["\u00c3\u00b7", "\u00f7"],       // ÷
];

export function applyCustomMappings(
  text: string,
  mappings: CustomMojibakeMapping[],
): { text: string; appliedCount: number } {
  let current = text;
  let appliedCount = 0;
  for (const { from, to } of mappings) {
    if (from && current.includes(from)) {
      current = current.split(from).join(to);
      appliedCount++;
    }
  }
  return { text: current, appliedCount };
}

export function hasMojibakeSignature(
  text: string,
  customMappings?: CustomMojibakeMapping[],
): boolean {
  if (customMappings) {
    for (const { from } of customMappings) {
      if (from && text.includes(from)) return true;
    }
  }
  for (const [broken] of KNOWN_MOJIBAKE) {
    if (text.includes(broken)) return true;
  }
  for (const pat of MOJIBAKE_PATTERNS) {
    pat.lastIndex = 0;
    if (pat.test(text)) return true;
  }
  return false;
}

export function mojibakeScore(
  text: string,
  customMappings?: CustomMojibakeMapping[],
): number {
  if (!text) return 0;
  let hits = 0;
  const len = text.length;

  if (customMappings) {
    for (const { from } of customMappings) {
      if (from && text.includes(from)) hits += 3;
    }
  }

  for (const [broken] of KNOWN_MOJIBAKE) {
    if (text.includes(broken)) hits += 2;
  }

  for (const pat of MOJIBAKE_PATTERNS) {
    pat.lastIndex = 0;
    const matches = text.match(pat);
    if (matches) hits += matches.length;
  }

  return Math.min(1, hits / Math.max(1, len / 10));
}

function tryReverseDoubleEncode(text: string): string | null {
  let current = text;
  let changed = false;

  for (const pat of DOUBLE_ENCODE_PATTERNS) {
    pat.lastIndex = 0;
    if (pat.test(current)) {
      try {
        const bytes = Buffer.from(current, "latin1");
        const decoded = bytes.toString("utf-8");
        if (decoded !== current && !decoded.includes("\ufffd")) {
          current = decoded;
          changed = true;
        }
      } catch {
        // ignore
      }
    }
  }

  return changed ? current : null;
}

function tryReverseIso88591ToUtf8(text: string): string | null {
  try {
    const bytes = Buffer.from(text, "latin1");
    const decoded = bytes.toString("utf-8");
    if (decoded !== text && !decoded.includes("\ufffd")) {
      return decoded;
    }
  } catch {
    // ignore
  }
  return null;
}

export function repairText(
  text: string,
  customMappings?: CustomMojibakeMapping[],
): RepairResult {
  let current = text;
  let customMappingsApplied = 0;

  // Custom mappings first — user-defined replacements take priority
  if (customMappings && customMappings.length > 0) {
    const { text: mapped, appliedCount } = applyCustomMappings(current, customMappings);
    if (appliedCount > 0) {
      current = mapped;
      customMappingsApplied = appliedCount;
    }
  }

  // Try triple/double encoding reversal (multiple passes)
  for (let pass = 0; pass < 3; pass++) {
    const reversed = tryReverseDoubleEncode(current);
    if (reversed) {
      current = reversed;
      if (!hasMojibakeSignature(current)) {
        return {
          text: current,
          repaired: true,
          method: "double_encoding_reversed",
          customMappingsApplied: customMappingsApplied || undefined,
        };
      }
    } else {
      break;
    }
  }

  // Single-pass known mojibake replacement
  let knownFixed = false;
  for (const [broken, correct] of KNOWN_MOJIBAKE) {
    if (current.includes(broken)) {
      current = current.split(broken).join(correct);
      knownFixed = true;
    }
  }

  if (knownFixed) {
    return {
      text: current,
      repaired: true,
      method: "known_mojibake_replaced",
      customMappingsApplied: customMappingsApplied || undefined,
    };
  }

  // Try Latin-1 reversal as last resort
  const reversed = tryReverseIso88591ToUtf8(current);
  if (reversed) {
    return {
      text: reversed,
      repaired: true,
      method: "latin1_to_utf8_reversed",
      customMappingsApplied: customMappingsApplied || undefined,
    };
  }

  if (customMappingsApplied > 0) {
    return {
      text: current,
      repaired: true,
      method: "custom_mappings",
      customMappingsApplied,
    };
  }

  return { text: current, repaired: false, method: null };
}
