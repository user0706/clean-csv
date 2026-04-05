type Row = Record<string, string>;

function toSnakeCase(str: string): string {
  return str
    .trim()
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[\s\-\.]+/g, "_")
    .replace(/[^a-zA-Z0-9_]/g, "")
    .toLowerCase()
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

export function normalizeColumns(headers: string[]): {
  normalized: string[];
  renamedMap: Record<string, string>;
} {
  const renamedMap: Record<string, string> = {};
  const seen = new Map<string, number>();
  const normalized: string[] = [];

  for (const original of headers) {
    let name = toSnakeCase(original) || "column";
    const count = seen.get(name) ?? 0;
    if (count > 0) {
      name = `${name}_${count}`;
    }
    seen.set(name.replace(/_\d+$/, ""), count + 1);
    if (name !== original) {
      renamedMap[original] = name;
    }
    normalized.push(name);
  }

  return { normalized, renamedMap };
}

export function removeEmptyColumns(
  headers: string[],
  rows: Row[],
): { headers: string[]; rows: Row[] } {
  const nonEmpty = headers.filter((h) =>
    rows.some((r) => {
      const v = r[h];
      return v !== undefined && v !== null && v.trim() !== "";
    }),
  );
  if (nonEmpty.length === headers.length) return { headers, rows };

  const filtered = rows.map((r) => {
    const out: Row = {};
    for (const h of nonEmpty) out[h] = r[h];
    return out;
  });

  return { headers: nonEmpty, rows: filtered };
}
