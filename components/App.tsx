"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import countryList from "@/data/countries.json";
import { useData } from "@/lib/data";
import { ui } from "@/lib/i18n";
import { setLang, useLang } from "@/lib/lang";
import { localTitle, type Article, type Country } from "@/lib/types";
import { BriefView } from "./BriefView";
import { CountryNews, formatTime } from "./CountryNews";
import type { Target } from "./Globe";
import { Panel } from "./Panel";
import { Search } from "./Search";

const Globe = dynamic(() => import("./Globe"), { ssr: false });
const COUNTRIES = countryList as Country[];
const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]));
const NONE: Article[] = [];
const MAX_ARCS = 12;

let webgl: boolean | undefined;
const hasWebgl = () => (webgl ??= !!document.createElement("canvas").getContext("webgl2"));
const never = () => () => {};

export function App() {
  const lang = useLang();
  const t = ui[lang];
  const { status, news, brief, reload } = useData();
  const [focus, setFocus] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState<"country" | "brief" | null>(null);
  const gl = useSyncExternalStore(never, hasWebgl, () => true);

  const articles = (focus && news?.countries[focus]) || NONE;
  const withNews = useMemo(() => new Set(Object.keys(news?.countries ?? {})), [news]);
  const mentions = useMemo(() => {
    const count = new Map<string, number>();
    for (const a of articles) for (const iso of a.mentions) count.set(iso, (count.get(iso) ?? 0) + 1);
    return new Map([...count].sort((a, b) => b[1] - a[1]).slice(0, MAX_ARCS));
  }, [articles]);

  const select = useCallback((iso: string) => {
    setFocus(iso);
    setTarget((old) => ({ iso, key: (old?.key ?? 0) + 1 }));
    setOpen("country");
  }, []);
  const close = useCallback(() => setOpen(null), []);

  const country = focus ? BY_ISO.get(focus) : undefined;
  const latest = articles[0] && localTitle(articles[0], lang);
  const mentioned = [...mentions.keys()].flatMap((iso) => BY_ISO.get(iso)?.[lang] ?? []);

  return (
    <main className="fixed inset-0">
      <h1 className="sr-only">News-Globus</h1>
      {gl ? (
        <Globe countries={BY_ISO} withNews={withNews} focus={focus} mentions={mentions} target={target} panelOpen={open !== null} onFocus={setFocus} onSelect={select} />
      ) : (
        <p className="grid h-full place-items-center px-8 text-center text-lg text-haze">{t.noGl}</p>
      )}

      <div className={`pointer-events-none fixed inset-x-4 top-4 z-10 flex items-start justify-between gap-3 *:pointer-events-auto ${open ? "md:right-114" : ""}`}>
        <Search countries={COUNTRIES} lang={lang} onSelect={select} />
        <div className="flex gap-2">
          <button onClick={() => setOpen(open === "brief" ? null : "brief")} aria-pressed={open === "brief"} className="glass h-11 rounded-full px-3.5 font-semibold whitespace-nowrap hover:bg-ocean md:px-5">{t.brief}</button>
          <button onClick={() => setLang(lang === "de" ? "en" : "de")} aria-label={lang === "de" ? "Switch to English" : "Auf Deutsch umschalten"} className="glass h-11 rounded-full px-3.5 font-semibold hover:bg-ocean">
            {lang === "de" ? "EN" : "DE"}
          </button>
        </div>
      </div>

      {!open && country && <div className="scrim pointer-events-none fixed inset-0" />}
      <div className={`pointer-events-none fixed bottom-6 left-4 z-10 max-w-2xl pr-4 md:bottom-8 md:left-8 ${open ? "hidden" : ""}`}>
        {country ? (
          <>
            <p className="text-5xl leading-none font-extrabold tracking-tighter text-balance md:text-7xl">{country[lang]}</p>
            {latest && <p lang={latest.lang} dir="auto" className="mt-3 line-clamp-2 max-w-xl text-lg leading-snug">{latest.text}</p>}
            {mentioned.length > 0 && <p className="mt-2 max-w-xl text-haze">{t.arcs} {new Intl.ListFormat(lang).format(mentioned.slice(0, 5))}</p>}
            <button onClick={() => select(country.iso)} className="pointer-events-auto mt-4 h-11 rounded-full bg-arc px-5 font-bold text-night">{t.show}</button>
          </>
        ) : (
          <p className="text-lg text-haze">{t.hint}</p>
        )}
        {status === "missing" && <p className="mt-3 text-haze">{t.notYet}</p>}
        {status === "error" && (
          <p role="alert" className="mt-3">
            {t.loadError} <button onClick={reload} className="pointer-events-auto font-semibold underline">{t.retry}</button>
          </p>
        )}
        {news && <p className="mt-3 text-sm text-haze">{t.updated}: {formatTime(news.generatedAt, lang)}</p>}
      </div>

      {open === "country" && country && (
        <Panel title={country[lang]} lang={lang} onClose={close}>
          {status === "loading" ? (
            <div aria-busy className="space-y-5 px-6 pt-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-white/10 motion-reduce:animate-none" />)}</div>
          ) : articles.length > 0 ? (
            <CountryNews key={country.iso} articles={articles} lang={lang} />
          ) : (
            <p className="px-6 text-haze">{status === "error" ? t.loadError : status === "missing" ? t.notYet : t.empty}</p>
          )}
        </Panel>
      )}
      {open === "brief" && (
        <Panel title={t.brief} lang={lang} onClose={close}>
          <BriefView brief={brief} countries={BY_ISO} lang={lang} onSelect={select} />
        </Panel>
      )}
    </main>
  );
}
