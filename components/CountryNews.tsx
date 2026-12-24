"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { categoryNames, ui } from "@/lib/i18n";
import { CATEGORIES, localTitle, type Article, type Category, type Lang } from "@/lib/types";

const UNITS = [["hour", 3_600_000], ["minute", 60_000]] as const;
export function ago(iso: string, now: number, lang: Lang): string {
  const ms = Math.max(0, now - Date.parse(iso));
  const [unit, size] = UNITS.find(([, s]) => ms >= s) ?? UNITS[1];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" }).format(-Math.floor(ms / size), unit);
}
const languageName = (code: string, lang: Lang) => new Intl.DisplayNames(lang, { type: "language" }).of(code) ?? code;

type Props = { iso: string; articles: Article[]; down: boolean; loading: boolean; message: React.ReactNode; tab: Category; onTab: (c: Category) => void; lang: Lang; now: number };

export function CountryNews({ iso, articles, down, loading, message, tab, onTab, lang, now }: Props) {
  const still = useReducedMotion();
  const tabs = useRef<HTMLDivElement>(null);
  const shown = articles.filter((a) => a.category === tab);

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = (CATEGORIES.indexOf(tab) + step + CATEGORIES.length) % CATEGORIES.length;
    onTab(CATEGORIES[next]!);
    tabs.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  return (
    <>
      <div ref={tabs} role="tablist" onKeyDown={onKeyDown} className="mx-5 grid shrink-0 grid-cols-4 gap-1 rounded-full bg-white/8 p-1 md:mx-6">
        {CATEGORIES.map((c) => {
          const alarm = c === "alerts" && articles.some((a) => a.category === "alerts");
          return (
            <button key={c} role="tab" id={`tab-${c}`} aria-selected={tab === c} aria-controls="news" tabIndex={tab === c ? 0 : -1} onClick={() => onTab(c)}
              className={`h-10 rounded-full text-sm font-semibold aria-selected:text-ink ${alarm ? "text-alarm aria-selected:bg-alarm" : "text-ash hover:text-paper aria-selected:bg-paper"}`}>
              {categoryNames[lang][c]}
            </button>
          );
        })}
      </div>
      <div id="news" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 pt-2 pb-6 md:px-6">
        {loading ? (
          <div aria-busy className="space-y-5 pt-4">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-14 animate-pulse rounded-lg bg-white/8 motion-reduce:animate-none" />)}</div>
        ) : (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={`${iso}-${tab}`} exit={still ? undefined : { opacity: 0, x: -20 }} transition={{ duration: 0.14 }}>
              {message ?? (shown.length === 0 ? <p className="pt-4 text-ash">{down ? ui[lang].down : ui[lang].empty}</p> : (
                <ul>
                  {shown.map((a, i) => {
                    const title = localTitle(a, lang);
                    return (
                      <motion.li key={a.id} initial={still ? false : { opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05, duration: 0.25, ease: "easeOut" }}
                        className={`border-b border-white/10 py-4 last:border-0 ${tab === "alerts" ? "border-l-2 border-l-alarm pl-3" : ""}`}>
                        <a href={a.url} target="_blank" rel="noopener noreferrer" lang={title.lang} dir="auto" className="block text-[1.0625rem] leading-snug font-semibold text-pretty hover:underline">{title.text}</a>
                        {title.translated && <p lang={a.lang} dir="auto" className="mt-1 text-sm leading-snug text-ash">{a.title}</p>}
                        <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-ash">
                          <span className="text-paper">{a.source}</span>
                          <span>{languageName(a.lang, lang)}</span>
                          <time dateTime={a.publishedAt}>{ago(a.publishedAt, now, lang)}</time>
                          {a.state && <span className="text-arc">{ui[lang].state}</span>}
                        </p>
                      </motion.li>
                    );
                  })}
                </ul>
              ))}
            </motion.div>
          </AnimatePresence>
        )}
      </div>
    </>
  );
}
