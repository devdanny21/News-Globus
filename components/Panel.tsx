"use client";

import { useState } from "react";
import { ui } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

type Props = { title: string; flag?: string; note?: React.ReactNode; actions?: React.ReactNode; lang: Lang; sheetKey: string; children: React.ReactNode };

/** Glasfläche rechts, auf dem Handy ein Bottom Sheet, das sich über den Kopf auf- und zuklappen lässt. */
export function Panel({ title, flag, note, actions, lang, sheetKey, children }: Props) {
  // Eine neue Auswahl klappt das Sheet auf, blättern durch den Globus nicht.
  const [closedFor, setClosedFor] = useState<string | null>("");
  const open = closedFor !== sheetKey;
  return (
    <section aria-label={title} className={`glass fixed inset-x-0 bottom-0 z-20 flex flex-col rounded-t-3xl transition-[height] duration-300 motion-reduce:transition-none md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:h-auto md:w-104 md:rounded-3xl ${open ? "h-[62dvh]" : "h-26"}`}>
      <header className="flex items-start gap-3 px-5 pt-4 pb-3 md:px-6 md:pt-6">
        {flag && <span aria-hidden className="text-3xl leading-none">{flag}</span>}
        <div className="min-w-0 flex-1">
          <h2 aria-live="polite" className="text-2xl leading-tight font-bold tracking-tight text-balance md:text-3xl">{title}</h2>
          {note && <p className="mt-1 text-sm text-ash">{note}</p>}
        </div>
        {actions}
        <button onClick={() => setClosedFor(open ? sheetKey : null)} aria-expanded={open} aria-label={open ? ui[lang].collapse : ui[lang].expand} className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 md:hidden">
          <svg viewBox="0 0 20 20" className={`size-5 ${open ? "" : "rotate-180"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 7l6 6 6-6" /></svg>
        </button>
      </header>
      <div className={`min-h-0 flex-1 flex-col md:flex ${open ? "flex" : "hidden"}`}>{children}</div>
    </section>
  );
}
