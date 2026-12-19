"use client";

import { useEffect, useRef } from "react";
import type { Excerpt } from "@/lib/evidence";

export function Drawer({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key !== "Tab" || !ref.current) return;
      // keep focus inside the drawer
      const f = ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus(); };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 print:hidden" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/25 backdrop-blur-[1px]" onClick={onClose} />
      <div ref={ref} tabIndex={-1}
        className="absolute right-0 top-0 h-full w-full max-w-xl bg-paper border-l border-line shadow-2xl overflow-y-auto outline-none"
        style={{ animation: "rise 0.25s ease-out both" }}>
        <div className="sticky top-0 bg-paper/95 backdrop-blur border-b border-line px-5 py-3 flex items-center gap-3">
          <h2 className="font-serif text-lg font-semibold flex-1 truncate">{title}</h2>
          <button type="button" onClick={onClose} className="text-muted hover:text-ink px-2 py-1" aria-label="Close">✕</button>
        </div>
        <div className="px-5 py-4 space-y-5">{children}</div>
      </div>
    </div>
  );
}

function highlight(text: string, quote: string): React.ReactNode {
  // highlight each "..."-separated fragment, case-insensitively, ignoring spacing differences
  const frags = quote.split(/\.{3}|…/).map((f) => f.trim()).filter((f) => f.length > 3);
  for (const f of frags) {
    const re = new RegExp(f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+"), "i");
    const m = text.match(re);
    if (m && m.index !== undefined) {
      return <>{text.slice(0, m.index)}<mark className="quote">{m[0]}</mark>{highlight(text.slice(m.index + m[0].length), frags.slice(frags.indexOf(f) + 1).join("..."))}</>;
    }
  }
  return text;
}

export function ExcerptView({ ex }: { ex: Excerpt }) {
  return (
    <figure className="rounded-xl border border-line bg-card overflow-hidden">
      <figcaption className="flex items-center gap-2 px-3 py-2 border-b border-line text-xs">
        <span className="rounded px-1.5 py-0.5 font-medium" style={{ background: "var(--v-correct-bg)", color: "var(--v-correct)" }}>✓ quote verified</span>
        <span className="text-muted truncate flex-1" title={ex.label}>{ex.label}</span>
        <a href={ex.url} target="_blank" rel="noreferrer" className="text-accent whitespace-nowrap">Open in PMC ↗</a>
      </figcaption>
      {ex.kind === "table" && ex.rows?.length ? (
        <div className="overflow-x-auto">
          <table className="text-xs w-full">
            {ex.header && <thead><tr className="text-muted">{ex.header.map((h, i) => <th key={i} className="text-left font-medium px-3 py-1.5 border-b border-line">{h}</th>)}</tr></thead>}
            <tbody>
              {ex.rows.map((r, i) => (
                <tr key={i} style={ex.matchRows?.includes(i) ? { background: "color-mix(in srgb, var(--v-added) 14%, transparent)" } : undefined}>
                  {r.map((c, j) => <td key={j} className="px-3 py-1.5 border-b border-line align-top">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <blockquote className="px-4 py-3 text-sm font-serif leading-relaxed">{highlight(ex.text ?? ex.quote, ex.quote)}</blockquote>
      )}
    </figure>
  );
}
