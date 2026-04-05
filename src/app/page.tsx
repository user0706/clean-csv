import { UploadDemo } from "@/components/upload-demo";

function IconEncoding() {
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2Z" />
      <path d="M9 7h6M9 11h6M9 15h4" />
    </svg>
  );
}

function IconColumns() {
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="18" rx="1" />
      <rect x="14" y="3" width="7" height="18" rx="1" />
    </svg>
  );
}

function IconDedup() {
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
      <path d="M8 11h6" />
    </svg>
  );
}

function IconNull() {
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function IconTypes() {
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v18h18" />
      <path d="m7 16 4-8 4 5 5-9" />
    </svg>
  );
}

function IconSuggest() {
  return (
    <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
    </svg>
  );
}

const FEATURES: { icon: React.ReactNode; title: string; desc: string }[] = [
  { icon: <IconEncoding />, title: "Fix Encoding", desc: "Detect and repair mojibake, double encoding, BOM, control chars. Custom mapping support." },
  { icon: <IconColumns />, title: "Normalize Columns", desc: "Auto snake_case headers, dedup suffixes, remove empty columns." },
  { icon: <IconDedup />, title: "Smart Dedup", desc: "Exact, key-based, composite key, and fuzzy dedup with configurable keep strategies." },
  { icon: <IconNull />, title: "Null Handling", desc: "Detect null-like values, fill/impute strategies, per-column config, type-aware casting." },
  { icon: <IconTypes />, title: "Type Inference", desc: "Auto-detect int, float, boolean, string. Native typed JSON output." },
  { icon: <IconSuggest />, title: "Suggest Rules", desc: "Auto-analyze your data and suggest optimal dedup rules, null profiling, and warnings." },
];

export default function Home() {
  return (
    <main>
      {/* Hero */}
      <section className="max-w-6xl mx-auto px-4 pt-20 pb-16 text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-sm mb-6">
          <svg viewBox="0 0 16 16" className="w-4 h-4" fill="currentColor">
            <polygon points="8,1 9.2,5.8 14,5.8 10.2,8.8 11.2,13.5 8,10.8 4.8,13.5 5.8,8.8 2,5.8 6.8,5.8"/>
          </svg>
          Open API — No auth required
        </div>
        <h1 className="text-4xl sm:text-6xl font-bold tracking-tight mb-4">
          Messy CSVs?{" "}
          <span className="text-emerald-600 dark:text-emerald-400">Cleaned.</span>
        </h1>
        <p className="text-lg text-gray-500 dark:text-gray-400 max-w-2xl mx-auto mb-10">
          Upload a CSV, get clean data back. Fix encoding issues, normalize columns,
          remove duplicates, handle nulls — all in one API call.
        </p>
        <div className="flex justify-center gap-4">
          <a href="#demo" className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition-colors">
            Try the demo
          </a>
          <a href="/docs" className="px-6 py-3 rounded-lg border border-gray-300 dark:border-gray-700 hover:border-gray-400 dark:hover:border-gray-600 text-gray-700 dark:text-gray-300 font-medium transition-colors">
            Read the docs
          </a>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-6xl mx-auto px-4 pb-20">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-xl p-6 hover:border-gray-300 dark:hover:border-gray-700 transition-colors">
              <div className="mb-3 text-emerald-600 dark:text-emerald-400">{f.icon}</div>
              <h3 className="font-semibold text-gray-900 dark:text-white mb-1">{f.title}</h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Demo */}
      <section id="demo" className="max-w-6xl mx-auto px-4 pb-20">
        <h2 className="text-2xl font-bold text-center mb-8">Try it now</h2>
        <UploadDemo />
      </section>

      {/* Footer */}
      <footer className="border-t border-gray-200 dark:border-gray-800 py-8 text-center text-sm text-gray-400 dark:text-gray-500">
        <p>CleanCSV — Built for developers who hate messy data.</p>
      </footer>
    </main>
  );
}
