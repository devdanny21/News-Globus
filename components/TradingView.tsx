"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { ui } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

const KEY = "tradingview";
const listeners = new Set<() => void>();
let allowed = false;
const read = () => {
  try { return allowed || localStorage.getItem(KEY) === "ja"; } catch { return allowed; }
};
function allow() {
  allowed = true;
  try { localStorage.setItem(KEY, "ja"); } catch { /* Ohne Speicher gilt die Zusage bis zum Neuladen. */ }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

type Props = { widget: "market-overview" | "mini-symbol-overview"; config: object; lang: Lang; className: string };

/** Offizielles TradingView-Widget. Lädt erst nach einem Klick, weil dabei Daten an TradingView gehen. */
export function TradingView({ widget, config, lang, className }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const ok = useSyncExternalStore(subscribe, read, () => false);
  const settings = JSON.stringify(config);

  useEffect(() => {
    const el = box.current;
    if (!ok || !el) return;
    const inner = document.createElement("div");
    inner.className = "tradingview-widget-container__widget";
    const script = document.createElement("script");
    script.src = `https://s3.tradingview.com/external-embedding/embed-widget-${widget}.js`;
    script.async = true;
    script.text = settings;
    // Kurz warten: Wer schnell durch Länder blättert, soll nicht jedes Widget laden.
    const timer = setTimeout(() => el.replaceChildren(inner, script), 250);
    return () => { clearTimeout(timer); el.replaceChildren(); };
  }, [ok, widget, settings]);

  if (!ok)
    return (
      <div className="py-4">
        <button onClick={allow} className="h-11 rounded-full bg-paper px-5 font-semibold text-ink hover:bg-white">{ui[lang].loadQuotes}</button>
        <p className="mt-2.5 text-sm text-pretty text-ash">{ui[lang].quotesPrivacy}</p>
      </div>
    );
  return <div ref={box} className={`tradingview-widget-container ${className}`} />;
}
