"use client";

import { useRef, useState } from "react";
import { ui } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

type Props = { title: string; flag?: string; note?: React.ReactNode; peek?: React.ReactNode; actions?: React.ReactNode; lang: Lang; sheetKey: string; children: React.ReactNode };
const SWIPE = 28;

/** Rechts eine Glasfläche. Auf dem Handy ein Bottom Sheet: tippen oder wischen öffnet, zugeklappt zeigt es die Top-Meldung. */
export function Panel({ title, flag, note, peek, actions, lang, sheetKey, children }: Props) {
  // Eine neue Auswahl klappt das Sheet auf, blättern durch den Globus nicht.
  const [closedFor, setClosedFor] = useState<string | null>("");
  const start = useRef<number | null>(null);
  const open = closedFor !== sheetKey;
  const toggle = (next: boolean) => setClosedFor(next ? null : sheetKey);
  return (
    <section
      aria-label={title}
      className={`glass fixed inset-x-0 bottom-0 z-20 flex h-[64dvh] flex-col rounded-t-3xl transition-transform duration-300 ease-out motion-reduce:transition-none md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:h-auto md:w-104 md:translate-y-0 md:rounded-3xl ${open ? "" : "translate-y-[calc(100%-9.5rem)]"}`}
    >
      <header
        className="touch-none px-5 pt-2.5 pb-3 md:touch-auto md:px-6 md:pt-6"
        onPointerDown={(e) => { start.current = e.clientY; }}
        onPointerUp={(e) => {
          const moved = e.clientY - (start.current ?? e.clientY);
          start.current = null;
          if (Math.abs(moved) > SWIPE) toggle(moved < 0);
        }}
        onPointerCancel={() => { start.current = null; }}
      >
        <div aria-hidden className="mx-auto mb-2.5 h-1 w-10 rounded-full bg-white/25 md:hidden" />
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 aria-live="polite" className={`leading-[1.05] font-extrabold tracking-tight text-balance hyphens-auto ${title.length > 11 ? "text-2xl md:text-3xl" : "text-3xl md:text-[2.75rem]"}`}>
              {title}{flag && <span aria-hidden className="ml-2.5 text-[0.7em] tracking-normal">{flag}</span>}
            </h2>
            {note && <p className="mt-1.5 text-sm text-ash">{note}</p>}
          </div>
          {actions}
          <button onClick={() => toggle(!open)} aria-expanded={open} aria-label={open ? ui[lang].collapse : ui[lang].expand} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 md:hidden">
            <svg viewBox="0 0 20 20" className={`size-5 ${open ? "" : "rotate-180"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7l6 6 6-6" /></svg>
          </button>
        </div>
        {!open && peek && <button onClick={() => toggle(true)} className="mt-2.5 line-clamp-2 w-full text-left leading-snug font-medium md:hidden">{peek}</button>}
      </header>
      <div className={`min-h-0 flex-1 flex-col md:flex ${open ? "flex" : "hidden"}`}>{children}</div>
    </section>
  );
}
