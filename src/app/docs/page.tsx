import type { Metadata } from "next";
import { CodeBlock } from "@/components/code-block";

export const metadata: Metadata = {
  title: "API Docs — CleanCSV",
  description: "Full API documentation for CleanCSV: endpoints, configuration, response format.",
};

const CONFIG_EXAMPLE = `{
  "format": "json",
  "dedup": {
    "columns": ["email"],
    "strategy": "most_complete",
    "fuzzy": false,
    "threshold": 0.85,
    "normalize": true,
    "preview": false,
    "nulls_equal": true
  },
  "encoding": {
    "encoding": "auto",
    "fallback": ["windows-1252", "iso-8859-1"],
    "fix_mojibake": true,
    "normalize_unicode": "NFC",
    "strip_control_chars": true,
    "strip_invisible": true,
    "custom_mojibake_mappings": [
      { "from": "Ã©", "to": "é" }
    ]
  },
  "null_handling": {
    "null_values": ["", "NULL", "N/A", "-"],
    "treat_empty_as_null": true,
    "type_inference": true,
    "fill": "leave",
    "per_column": {
      "age": { "cast": "int", "fill": "fill_median" },
      "status": { "fill": "fill_default:unknown" }
    }
  },
  "null_representation": ""
}`;

const RESPONSE_EXAMPLE = `{
  "meta": {
    "rows": 142,
    "columns": 5,
    "removed": 8,
    "encoding_detected": "utf-8",
    "encoding_confidence": 0.99,
    "encoding_issues": ["mojibake_repaired: known_mojibake_replaced"],
    "null_profiles": [
      {
        "column": "email",
        "null_count": 3,
        "null_percentage": 0.021,
        "top_null_values": [{ "value": "N/A", "count": 2 }],
        "inferred_type": "string"
      }
    ],
    "null_warnings": [
      { "column": "age", "message": "Column \\"age\\" appears numeric but has non-numeric values", "severity": "warning" }
    ],
    "type_map": { "id": "int", "email": "string", "age": "int", "active": "boolean", "name": "string" }
  },
  "data": [
    { "id": 1, "email": "alice@example.com", "age": 30, "active": true, "name": "Alice" },
    { "id": 2, "email": "bob@example.com", "age": null, "active": false, "name": "Bob" }
  ],
  "duplicate_groups": [
    {
      "reason": "exact match on email",
      "confidence": 1.0,
      "rows": [
        { "id": 1, "email": "alice@example.com", "age": 30, "active": true, "name": "Alice" },
        { "id": 3, "email": "alice@example.com", "age": 30, "active": true, "name": "alice" }
      ],
      "kept": { "id": 1, "email": "alice@example.com", "age": 30, "active": true, "name": "Alice" },
      "kept_row_index": 0,
      "droppedIndices": [2]
    }
  ]
}`;

const SUGGEST_RESPONSE = `{
  "row_count": 150,
  "column_count": 5,
  "columns": ["id", "email", "name", "age", "active"],
  "suggested_rules": [
    {
      "dedupBy": ["id"],
      "fuzzy": false,
      "normalize": false,
      "reason": "\\"id\\" looks like a unique identifier"
    },
    {
      "dedupBy": ["email"],
      "fuzzy": false,
      "normalize": true,
      "reason": "\\"email\\" contains email addresses — normalizing for dedup"
    }
  ],
  "null_profiles": [
    { "column": "age", "null_count": 12, "null_percentage": 0.08, "top_null_values": [{ "value": "N/A", "count": 8 }], "inferred_type": "int" }
  ],
  "warnings": [
    { "column": "age", "message": "Column \\"age\\" has null-like placeholders: N/A", "severity": "info" }
  ]
}`;

const CURL_EXAMPLE = `curl -X POST https://your-domain.vercel.app/api/v1/clean \\
  -F "file=@data.csv" \\
  -F 'config={"format":"json","dedup":{"columns":["email"],"strategy":"most_complete"}}'`;

export default function DocsPage() {
  return (
    <main className="max-w-4xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-2">CleanCSV API Documentation</h1>
      <p className="text-gray-500 dark:text-gray-400 mb-10">Upload a CSV, get clean data. No API key required.</p>

      {/* Endpoints */}
      <Section title="Endpoints">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-800">
                <th className="py-2 pr-4">Method</th>
                <th className="py-2 pr-4">Path</th>
                <th className="py-2 pr-4">Description</th>
                <th className="py-2">Limits</th>
              </tr>
            </thead>
            <tbody className="text-gray-700 dark:text-gray-300">
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono text-emerald-600 dark:text-emerald-400">POST</td><td className="py-2 pr-4 font-mono">/api/demo/clean</td><td className="py-2 pr-4">Clean CSV (rate-limited demo)</td><td className="py-2">1 MB, 10 req/min</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono text-emerald-600 dark:text-emerald-400">POST</td><td className="py-2 pr-4 font-mono">/api/demo/suggest</td><td className="py-2 pr-4">Suggest dedup rules (rate-limited demo)</td><td className="py-2">1 MB, 10 req/min</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono text-emerald-600 dark:text-emerald-400">POST</td><td className="py-2 pr-4 font-mono">/api/v1/clean</td><td className="py-2 pr-4">Clean CSV (open, no auth)</td><td className="py-2">4.5 MB</td></tr>
              <tr><td className="py-2 pr-4 font-mono text-emerald-600 dark:text-emerald-400">POST</td><td className="py-2 pr-4 font-mono">/api/v1/suggest</td><td className="py-2 pr-4">Suggest dedup rules (open, no auth)</td><td className="py-2">4.5 MB</td></tr>
            </tbody>
          </table>
        </div>
      </Section>

      {/* Quick start */}
      <Section title="Quick Start">
        <p className="text-gray-500 dark:text-gray-400 text-sm mb-4">Send a CSV as multipart form data with an optional JSON config:</p>
        <CodeBlock code={CURL_EXAMPLE} language="bash" />
      </Section>

      {/* Config */}
      <Section title="Configuration">
        <p className="text-gray-500 dark:text-gray-400 text-sm mb-4">Pass as a <code className="text-emerald-600 dark:text-emerald-400">config</code> field in multipart form data, or as JSON body:</p>
        <CodeBlock code={CONFIG_EXAMPLE} language="json" />

        <h3 className="text-lg font-semibold mt-8 mb-3">Parameters</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-800"><th className="py-2 pr-4">Field</th><th className="py-2 pr-4">Type</th><th className="py-2 pr-4">Default</th><th className="py-2">Description</th></tr></thead>
            <tbody className="text-gray-700 dark:text-gray-300">
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">format</td><td className="py-2 pr-4">json | csv</td><td className="py-2 pr-4">json</td><td className="py-2">Output format</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.columns</td><td className="py-2 pr-4">string[]</td><td className="py-2 pr-4">all</td><td className="py-2">Columns to deduplicate by</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.strategy</td><td className="py-2 pr-4">string</td><td className="py-2 pr-4">first</td><td className="py-2">first | last | most_complete | merge</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.fuzzy</td><td className="py-2 pr-4">boolean</td><td className="py-2 pr-4">false</td><td className="py-2">Enable fuzzy matching</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.threshold</td><td className="py-2 pr-4">number</td><td className="py-2 pr-4">0.85</td><td className="py-2">Fuzzy similarity threshold (0-1)</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.normalize</td><td className="py-2 pr-4">boolean</td><td className="py-2 pr-4">false</td><td className="py-2">Normalize values before comparing</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.preview</td><td className="py-2 pr-4">boolean</td><td className="py-2 pr-4">false</td><td className="py-2">Return all rows + duplicate_groups</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">dedup.nulls_equal</td><td className="py-2 pr-4">boolean</td><td className="py-2 pr-4">true</td><td className="py-2">Treat two null values as equal in dedup</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">null_handling</td><td className="py-2 pr-4">object</td><td className="py-2 pr-4">{"{}"}</td><td className="py-2">Null detection and fill config (see below)</td></tr>
              <tr><td className="py-2 pr-4 font-mono">null_representation</td><td className="py-2 pr-4">string</td><td className="py-2 pr-4">{`""`}</td><td className="py-2">How nulls appear in CSV output</td></tr>
            </tbody>
          </table>
        </div>
      </Section>

      {/* Null handling */}
      <Section title="Null Handling">
        <h3 className="text-lg font-semibold mb-3">null_handling Configuration</h3>
        <div className="overflow-x-auto mb-6">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-800"><th className="py-2 pr-4">Field</th><th className="py-2 pr-4">Type</th><th className="py-2 pr-4">Default</th><th className="py-2">Description</th></tr></thead>
            <tbody className="text-gray-700 dark:text-gray-300">
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">null_values</td><td className="py-2 pr-4">string[]</td><td className="py-2 pr-4">17 defaults</td><td className="py-2">Strings treated as null</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">treat_empty_as_null</td><td className="py-2 pr-4">boolean</td><td className="py-2 pr-4">true</td><td className="py-2">Convert empty strings to null</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">type_inference</td><td className="py-2 pr-4">boolean</td><td className="py-2 pr-4">true</td><td className="py-2">Auto-detect and cast column types</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">fill</td><td className="py-2 pr-4">string</td><td className="py-2 pr-4">leave</td><td className="py-2">Global fill strategy</td></tr>
              <tr><td className="py-2 pr-4 font-mono">per_column</td><td className="py-2 pr-4">object</td><td className="py-2 pr-4">{"{}"}</td><td className="py-2">Per-column overrides (fill, cast, null_values)</td></tr>
            </tbody>
          </table>
        </div>

        <h3 className="text-lg font-semibold mb-3">Fill Strategies</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {[
            { name: "leave", desc: "Keep null as-is" },
            { name: "drop_row", desc: "Drop entire row if any configured column is null" },
            { name: "drop_column", desc: "Drop column if >50% values are null" },
            { name: "forward_fill", desc: "Fill null with previous non-null value" },
            { name: "fill_mean", desc: "Fill with column mean (numeric columns)" },
            { name: "fill_median", desc: "Fill with column median (numeric columns)" },
            { name: "fill_mode", desc: "Fill with most common value" },
            { name: "fill_default:VALUE", desc: "Fill with a custom default value" },
          ].map((f) => (
            <div key={f.name} className="bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-lg p-3">
              <code className="text-emerald-600 dark:text-emerald-400 text-sm">{f.name}</code>
              <p className="text-gray-500 dark:text-gray-400 text-xs mt-1">{f.desc}</p>
            </div>
          ))}
        </div>

        <h3 className="text-lg font-semibold mb-3">Type Inference</h3>
        <p className="text-gray-500 dark:text-gray-400 text-sm mb-2">When enabled, columns are auto-detected as <code className="text-emerald-600 dark:text-emerald-400">int</code>, <code className="text-emerald-600 dark:text-emerald-400">float</code>, <code className="text-emerald-600 dark:text-emerald-400">boolean</code>, or <code className="text-emerald-600 dark:text-emerald-400">string</code> using an 80% threshold.</p>
        <p className="text-gray-500 dark:text-gray-400 text-sm mb-4">Boolean values recognized: <code className="text-gray-700 dark:text-gray-300">true/false, yes/no, 1/0, on/off, t/f, y/n</code></p>

        <h3 className="text-lg font-semibold mb-3">Important Notes</h3>
        <ul className="list-disc list-inside text-gray-500 dark:text-gray-400 text-sm space-y-1">
          <li><code className="text-gray-700 dark:text-gray-300">0</code> and <code className="text-gray-700 dark:text-gray-300">false</code> are NEVER treated as null unless explicitly listed in null_values</li>
          <li>Pipeline order: <code className="text-gray-700 dark:text-gray-300">fix encoding → normalize text → detect nulls → fill → cast types → dedup → output</code></li>
          <li>JSON output uses native null/number/boolean values; CSV uses configurable null_representation</li>
          <li>Per-column config overrides global settings</li>
        </ul>
      </Section>

      {/* Keep strategies */}
      <Section title="Keep Strategies">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {[
            { name: "first", desc: "Keep the first occurrence in original order" },
            { name: "last", desc: "Keep the last occurrence" },
            { name: "most_complete", desc: "Keep the row with the most non-null/non-empty values" },
            { name: "merge", desc: "Merge all rows in group — take the first non-null value per column" },
          ].map((s) => (
            <div key={s.name} className="bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-lg p-3">
              <code className="text-emerald-600 dark:text-emerald-400 text-sm">{s.name}</code>
              <p className="text-gray-500 dark:text-gray-400 text-xs mt-1">{s.desc}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Encoding */}
      <Section title="Encoding Issue Types">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-800"><th className="py-2 pr-4">Type</th><th className="py-2">Description</th></tr></thead>
            <tbody className="text-gray-700 dark:text-gray-300">
              {[
                ["mojibake_detected", "Mojibake patterns found but not fully repaired"],
                ["mojibake_repaired", "Mojibake successfully repaired"],
                ["double_encoding_repaired", "Double/triple UTF-8 encoding reversed"],
                ["custom_mappings_applied", "User-defined mappings applied"],
                ["bom_removed", "Byte order mark stripped"],
                ["control_chars_removed", "Control characters removed"],
                ["invisible_chars_removed", "Zero-width/invisible characters removed"],
                ["unicode_normalized", "Unicode normalization applied (NFC/NFD/NFKC/NFKD)"],
                ["line_endings_normalized", "Line endings normalized"],
                ["encoding_fallback_used", "Fallback encoding used for better results"],
              ].map(([type, desc]) => (
                <tr key={type} className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono text-amber-600 dark:text-amber-400">{type}</td><td className="py-2">{desc}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      {/* Response examples */}
      <Section title="Response Examples">
        <h3 className="text-lg font-semibold mb-3">Clean Response (JSON)</h3>
        <CodeBlock code={RESPONSE_EXAMPLE} language="json" />
        <h3 className="text-lg font-semibold mt-8 mb-3">Suggest Response</h3>
        <CodeBlock code={SUGGEST_RESPONSE} language="json" />
      </Section>

      {/* Errors */}
      <Section title="Error Codes">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-gray-400 dark:text-gray-500 border-b border-gray-200 dark:border-gray-800"><th className="py-2 pr-4">Status</th><th className="py-2 pr-4">Meaning</th><th className="py-2">Example</th></tr></thead>
            <tbody className="text-gray-700 dark:text-gray-300">
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">400</td><td className="py-2 pr-4">Bad request</td><td className="py-2">Invalid config, missing file, bad strategy</td></tr>
              <tr className="border-b border-gray-100 dark:border-gray-800/50"><td className="py-2 pr-4 font-mono">413</td><td className="py-2 pr-4">File too large</td><td className="py-2">Exceeds 1 MB (demo) or 4.5 MB (v1)</td></tr>
              <tr><td className="py-2 pr-4 font-mono">429</td><td className="py-2 pr-4">Rate limited</td><td className="py-2">Demo endpoints: 10 requests/minute</td></tr>
            </tbody>
          </table>
        </div>
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-12">
      <h2 className="text-xl font-bold mb-4 pb-2 border-b border-gray-200 dark:border-gray-800">{title}</h2>
      {children}
    </section>
  );
}
