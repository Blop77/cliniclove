import type { Metadata } from "next";
import { Source_Serif_4, Inter, JetBrains_Mono } from "next/font/google";
import Link from "next/link";
import { ThemeToggle } from "@/components/ThemeToggle";
import "./globals.css";

const serif = Source_Serif_4({ variable: "--font-serif", subsets: ["latin"], weight: ["400", "600", "700"] });
const sans = Inter({ variable: "--font-sans", subsets: ["latin"] });
const mono = JetBrains_Mono({ variable: "--font-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ClinicLove: did the trial report what it promised?",
  description:
    "A team of AI agents checks whether a clinical trial's published report matches the outcomes it pre-specified, with every finding tied to a verified quote.",
};

// Sets the theme before paint so there is no flash.
const themeScript = `try{var t=localStorage.getItem("theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 bg-card px-3 py-2 rounded">Skip to content</a>
        <header className="border-b border-line">
          <nav className="mx-auto max-w-6xl px-5 h-14 flex items-center gap-4 sm:gap-6 text-sm" aria-label="Main">
            <Link href="/" className="font-serif text-lg font-semibold tracking-tight flex items-center gap-2">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <circle cx="6" cy="10" r="4" fill="none" stroke="var(--v-correct)" strokeWidth="2" />
                <circle cx="14" cy="10" r="4" fill="none" stroke="var(--accent)" strokeWidth="2" />
              </svg>
              ClinicLove
            </Link>
            <div className="flex-1" />
            <Link href="/#examples" className="hidden sm:inline text-muted hover:text-ink">Examples</Link>
            <Link href="/evaluation" className="text-muted hover:text-ink">Evaluation</Link>
            <Link href="/how-it-works" className="text-muted hover:text-ink whitespace-nowrap">How it works</Link>
            <ThemeToggle />
          </nav>
        </header>
        <main id="main" className="flex-1">{children}</main>
        <footer className="border-t border-line mt-20">
          <div className="mx-auto max-w-6xl px-5 py-8 text-sm text-muted flex flex-wrap gap-x-6 gap-y-2">
            <span>ClinicLove is a research prototype. Findings are machine-generated and must be checked by a person.</span>
            <span>
              Answer key:{" "}
              <a className="underline" href="https://compare-trials.org" target="_blank" rel="noreferrer">COMPare</a>{" "}
              (CEBM / Bennett Institute, Oxford).
            </span>
            <a className="underline" href="https://github.com/Blop77/cliniclove" target="_blank" rel="noreferrer">Source code</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
