import type { Metadata } from "next";
import { Inter } from "next/font/google";
import Link from "next/link";
import { ThemeProvider } from "@/components/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "CleanCSV — Auto-clean & normalize your data",
  description: "Upload messy CSVs, get clean data. Fix encoding, remove duplicates, handle nulls, normalize columns. Free API for developers.",
  openGraph: {
    title: "CleanCSV",
    description: "Auto-clean & normalize CSV data. Fix encoding, deduplicate, handle nulls.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem("cleancsv-theme");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme:dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`,
          }}
        />
      </head>
      <body className={`${inter.className} bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 antialiased transition-colors`}>
        <ThemeProvider>
          <nav className="border-b border-gray-200 dark:border-gray-800 bg-white/80 dark:bg-gray-950/80 backdrop-blur-sm sticky top-0 z-50">
            <div className="max-w-6xl mx-auto px-4 h-14 flex items-center justify-between">
              <Link href="/" className="flex items-center gap-1.5 font-bold text-lg">
                <svg viewBox="0 0 32 32" className="w-7 h-7" aria-hidden="true">
                  <rect width="32" height="32" rx="6" fill="#059669"/>
                  <text x="16" y="21" textAnchor="middle" fontFamily="system-ui,sans-serif" fontWeight="700" fontSize="12" fill="white">CSV</text>
                  <polygon points="26,4 26.8,6.4 29,6.4 27.1,7.9 27.8,10.3 26,8.9 24.2,10.3 24.9,7.9 23,6.4 25.2,6.4" fill="#fcd34d"/>
                  <polygon points="6,3 6.5,4.5 8,4.5 6.8,5.5 7.2,7 6,6 4.8,7 5.2,5.5 4,4.5 5.5,4.5" fill="#fcd34d"/>
                </svg>
                <span>clean</span><span className="text-emerald-600 dark:text-emerald-500">csv</span>
              </Link>
              <div className="flex items-center gap-4 text-sm">
                <Link href="/docs" className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors">Docs</Link>
                <Link href="/#demo" className="text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors">Demo</Link>
                <ThemeToggle />
              </div>
            </div>
          </nav>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
