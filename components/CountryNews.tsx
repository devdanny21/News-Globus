"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { COUNTRY_ETF, miniChart } from "@/lib/markets";
import { categoryNames, ui } from "@/lib/i18n";
import { TradingView } from "./TradingView";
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

  const etf = tab === "finance" ? COUNTRY_ETF[iso] : undefined;

  function onKeyDown(e: React.KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = (CATEGORIES.indexOf(tab) + step + CATEGORIES.length) % CATEGORIES.length;
    onTab(CATEGORIES[next]!);
    tabs.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }

  return (
    <>
      <div ref={tabs} role="tablist" onKeyDown={onKeyDown} className="mx-5 flex shrink-0 justify-between border-b border-white/12 md:mx-6">
        {CATEGORIES.map((c) => {
          const count = articles.filter((a) => a.category === c).length;
          const alarm = c === "alerts" && count > 0;
          return (
            <button key={c} role="tab" id={`tab-${c}`} aria-selected={tab === c} aria-controls="news" tabIndex={tab === c ? 0 : -1} onClick={() => onTab(c)}
              className={`-mb-px flex h-11 items-center gap-1.5 border-b-2 border-transparent px-1 font-semibold aria-selected:border-current ${alarm ? "text-alarm" : "text-ash hover:text-paper aria-selected:text-paper"}`}>
              {categoryNames[lang][c]}
              {count > 0 && <span className="text-xs font-medium tabular-nums opacity-75">{count}</span>}
            </button>
          );
        })}
      </div>
      <div id="news" role="tabpanel" aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1 overscroll-contain overflow-x-hidden overflow-y-auto px-5 pt-2 pb-6 md:px-6">
        {etf && (
          <section className="border-b border-white/10 pt-3 pb-4">
            <h3 className="text-sm text-ash">{ui[lang].etf}</h3>
            <TradingView widget="mini-symbol-overview" config={miniChart(etf, lang)} lang={lang} className="mt-2 h-44" />
          </section>
        )}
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
                        className="border-b border-white/10 py-4 last:border-0">
                        <a href={a.url} target="_blank" rel="noopener noreferrer" lang={title.lang} dir="auto" className={`block text-pretty decoration-1 underline-offset-3 hover:underline ${i === 0 ? "text-[1.4rem] leading-[1.2] font-bold tracking-tight" : "leading-snug font-semibold"}`}>{title.text}</a>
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
