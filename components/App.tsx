"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import countryList from "@/data/countries.json";
import { COVERED } from "@/lib/covered";
import { useData } from "@/lib/data";
import { altitudeFor } from "@/lib/geo";
import { overview } from "@/lib/markets";
import { regionNames, ui } from "@/lib/i18n";
import { setLang, useLang } from "@/lib/lang";
import { localTitle, type Article, type Category, type Country, type Region } from "@/lib/types";
import { BriefView } from "./BriefView";
import { CountryNews, ago } from "./CountryNews";
import type { Target } from "./Globe";
import { Panel } from "./Panel";
import { Search } from "./Search";
import { TopView } from "./TopView";
import { TradingView } from "./TradingView";

const Globe = dynamic(() => import("./Globe"), { ssr: false });
const COUNTRIES = countryList as Country[];
const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]));
const NONE: Article[] = [];
const VIEWS: Partial<Record<Region, Omit<Target, "key">>> = {
  eu: { lat: 50, lng: 12, altitude: 0.75 },
  northamerica: { lat: 42, lng: -98, altitude: 1.3 },
  southamerica: { lat: -20, lng: -60, altitude: 1.4 },
  asia: { lat: 28, lng: 103, altitude: 1.4 },
  mideast: { lat: 28, lng: 46, altitude: 0.75 },
  africa: { lat: 3, lng: 20, altitude: 1.4 },
  oceania: { lat: -28, lng: 147, altitude: 1.2 },
};

let webgl: boolean | undefined;
const hasWebgl = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const PAGES = ["brief", "markets", "topic"] as const;
type Page = (typeof PAGES)[number];
const never = () => () => {};
const flagOf = (iso: string) => String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0)));

export function App() {
  const lang = useLang();
  const t = ui[lang];
  const { status, news, brief, top, reload } = useData();
  const [focus, setFocus] = useState("DE");
  const [pinned, setPinned] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const [page, setPage] = useState<Page | null>(null);
  const [tab, setTab] = useState<Category>("politics");
  const [now, setNow] = useState(() => Date.now());
  const gl = useSyncExternalStore(never, hasWebgl, () => true);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setPage(null); setPinned(false); } };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const fly = useCallback((view: Omit<Target, "key">) => setTarget((old) => ({ ...view, key: (old?.key ?? 0) + 1 })), []);
  const select = useCallback((iso: string) => {
    const c = BY_ISO.get(iso);
    if (!c) return;
    setFocus(iso);
    setPinned(true);
    setPage(null);
    fly({ lat: c.lat, lng: c.lng, altitude: altitudeFor(c.span, innerWidth < 768) });
  }, [fly]);

  const country = BY_ISO.get(focus);
  const data = news?.countries[focus];
  const lead = data?.articles.find((a) => a.category === tab) ?? data?.articles[0];
  const peek = lead ? localTitle(lead, lang) : undefined;
  const message =
    !COVERED.has(focus) ? <><p className="pt-4 text-lg font-semibold">{t.notCovered}</p><p className="mt-1 text-ash">{t.notCoveredText}</p></>
    : status === "missing" ? <p className="pt-4 text-ash">{t.notYet}</p>
    : status === "error" ? <p role="alert" className="pt-4">{t.loadError} <button onClick={reload} className="font-semibold text-arc underline">{t.retry}</button></p>
    : null;

  return (
    <main className="fixed inset-0">
      <h1 className="sr-only">News-Globus</h1>
      {gl ? (
        <Globe countries={BY_ISO} lang={lang} focus={focus} pinned={pinned} target={target} onFocus={setFocus} onSelect={select} />
      ) : (
        <div className="h-full overflow-y-auto px-5 pt-32 pb-32 md:pr-114">
          <p className="text-ash">{t.noGl}</p>
          <ul className="mt-4 columns-2 gap-4 lg:columns-3">
            {COUNTRIES.filter((c) => COVERED.has(c.iso)).toSorted((a, b) => a[lang].localeCompare(b[lang], lang)).map((c) => (
              <li key={c.iso}><button aria-pressed={c.iso === focus} onClick={() => select(c.iso)} className="min-h-10 text-left hover:underline aria-pressed:text-arc">{c[lang]}</button></li>
            ))}
          </ul>
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-4 top-4 z-10 md:right-114">
        <div className="flex flex-wrap items-start justify-between gap-2 *:pointer-events-auto">
          <Search countries={COUNTRIES} lang={lang} onSelect={select} />
          <div className="contents xl:flex xl:gap-2">
            <nav aria-label={t.views} className="glass order-last flex h-12 w-full rounded-full p-0.5 xl:h-11 xl:order-none xl:w-auto">
              {PAGES.map((p) => (
                <button key={p} onClick={() => setPage(page === p ? null : p)} aria-pressed={page === p} className="flex-1 rounded-full px-3 font-semibold whitespace-nowrap hover:bg-white/10 aria-pressed:bg-paper aria-pressed:text-ink xl:px-4">{p === "brief" ? t.briefShort : t[p]}</button>
              ))}
            </nav>
            <button onClick={() => setLang(lang === "de" ? "en" : "de")} aria-label={lang === "de" ? "Switch to English" : "Auf Deutsch umschalten"} className="glass h-11 rounded-full px-3.5 font-semibold hover:border-white/40">{lang === "de" ? "EN" : "DE"}</button>
          </div>
        </div>
        {gl && (
          <nav aria-label={t.regions} className={`${pinned || page ? "max-md:hidden" : ""} fade-edge pointer-events-auto mt-2 -mr-4 flex max-w-[100vw] gap-1 overflow-x-auto pr-8 [scrollbar-width:none] md:fixed md:bottom-5 md:left-5 md:mt-0 md:mr-0 md:max-w-[calc(100vw-30rem)] md:pr-0 md:[text-shadow:0_0_6px_#000,0_0_2px_#000]`}>
            {(Object.keys(VIEWS) as Region[]).map((r) => (
              <button key={r} onClick={() => { setPinned(false); fly(VIEWS[r]!); }} className="h-10 shrink-0 rounded-full px-3 text-sm font-medium text-ash text-shadow-[0_0_6px_#000] hover:bg-white/10 hover:text-paper">{r === "eu" ? "EU" : regionNames[lang][r]}</button>
            ))}
          </nav>
        )}
      </div>

      {gl && <p className="pointer-events-none fixed bottom-17 left-8 z-10 hidden text-sm text-ash text-shadow-[0_0_6px_#000] md:block">{t.daylight}</p>}

      {page ? (
        <Panel key={page} title={t[page]} lang={lang} sheetKey={page} actions={<button onClick={() => setPage(null)} className="h-11 shrink-0 rounded-full bg-white/10 px-4 text-sm font-semibold hover:bg-white/20">{t.back}</button>}>
          {page === "brief" && <BriefView brief={brief} countries={BY_ISO} lang={lang} onSelect={select} />}
          {page === "topic" && <TopView top={top} countries={BY_ISO} lang={lang} now={now} onSelect={select} />}
          {page === "markets" && (
            <div className="flex min-h-0 flex-1 flex-col px-5 pb-4 md:px-6">
              <TradingView widget="market-overview" config={overview(lang)} lang={lang} className="min-h-0 flex-1" />
              <p className="pt-2 text-sm text-ash">{t.quotesNote}</p>
            </div>
          )}
        </Panel>
      ) : country && (
        <Panel
          key={pinned ? "pinned" : "free"}
          title={country[lang]}
          peek={peek && <span lang={peek.lang} dir="auto">{peek.text}</span>}
          flag={flagOf(focus)}
          note={news && COVERED.has(focus) ? `${t.updated} ${ago(news.generatedAt, now, lang)}` : undefined}
          lang={lang}
          sheetKey={pinned ? focus : ""}
          actions={pinned && gl && <button onClick={() => setPinned(false)} aria-label={t.release} className="h-11 shrink-0 rounded-full bg-arc px-4 text-sm font-bold text-ink">{t.releaseShort}</button>}
        >
          <CountryNews iso={focus} articles={data?.articles ?? NONE} down={data?.down ?? false} loading={status === "loading" && COVERED.has(focus)} message={message} tab={tab} onTab={setTab} lang={lang} now={now} />
        </Panel>
      )}
    </main>
  );
}
