import type { Lang } from "./types.ts";

// Jedes Kürzel wurde am 24.12.2026 bei TradingView abgefragt. Dollar-Index und US-Zinsen sind in Widgets gesperrt.
const TABS: { title: Record<Lang, string>; symbols: [symbol: string, de?: string, en?: string][] }[] = [
  {
    title: { de: "Indizes", en: "Indices" },
    symbols: [["FOREXCOM:SPXUSD", "S&P 500"], ["FOREXCOM:NSXUSD", "Nasdaq 100"], ["INDEX:DEU40", "DAX"], ["INDEX:SX5E", "Euro Stoxx 50"], ["INDEX:NKY", "Nikkei 225"], ["INDEX:HSI", "Hang Seng"]],
  },
  {
    title: { de: "KI-Aktien", en: "AI stocks" },
    symbols: [["NASDAQ:NVDA"], ["NASDAQ:MSFT"], ["NASDAQ:GOOGL"], ["NASDAQ:META"], ["NASDAQ:AMZN"], ["NASDAQ:AMD"], ["NASDAQ:AVGO"], ["NASDAQ:PLTR"], ["NYSE:TSM"], ["NASDAQ:ASML"]],
  },
  { title: { de: "Krypto", en: "Crypto" }, symbols: [["BITSTAMP:BTCUSD"], ["BITSTAMP:ETHUSD"], ["COINBASE:SOLUSD"], ["BITSTAMP:XRPUSD"]] },
  {
    title: { de: "Gold & FX", en: "Gold & FX" },
    symbols: [["TVC:GOLD", "Gold"], ["TVC:SILVER", "Silber", "Silver"], ["TVC:UKOIL", "Öl (Brent)", "Oil (Brent)"], ["FX:EURUSD"], ["FX:GBPUSD"], ["FX:USDJPY"], ["FX:USDCHF"]],
  },
];

/** Börsen-ETF des Landes, gehandelt in den USA in Dollar. Nationale Indizes sperrt TradingView in Widgets oft. */
export const COUNTRY_ETF: Readonly<Record<string, string>> = {
  US: "AMEX:SPY", CA: "AMEX:EWC", MX: "AMEX:EWW", BR: "AMEX:EWZ", CL: "CBOE:ECH", PE: "AMEX:EPU", CO: "AMEX:COLO", AR: "AMEX:ARGT",
  GB: "AMEX:EWU", DE: "AMEX:EWG", FR: "AMEX:EWQ", IT: "AMEX:EWI", ES: "AMEX:EWP", NL: "AMEX:EWN", BE: "AMEX:EWK", CH: "AMEX:EWL", AT: "AMEX:EWO",
  SE: "AMEX:EWD", DK: "CBOE:EDEN", NO: "CBOE:ENOR", FI: "CBOE:EFNL", IE: "AMEX:EIRL", PL: "AMEX:EPOL", GR: "AMEX:GREK", TR: "NASDAQ:TUR",
  IL: "AMEX:EIS", SA: "AMEX:KSA", AE: "NASDAQ:UAE", QA: "NASDAQ:QAT", KW: "CBOE:KWT", ZA: "AMEX:EZA", JP: "AMEX:EWJ", KR: "AMEX:EWY",
  CN: "NASDAQ:MCHI", TW: "AMEX:EWT", HK: "AMEX:EWH", SG: "AMEX:EWS", MY: "AMEX:EWM", TH: "AMEX:THD", ID: "AMEX:EIDO", PH: "AMEX:EPHE",
  VN: "CBOE:VNM", IN: "CBOE:INDA", AU: "AMEX:EWA", NZ: "NASDAQ:ENZL",
};

const base = (lang: Lang) => ({ colorTheme: "dark", isTransparent: true, width: "100%", height: "100%", locale: lang === "de" ? "de_DE" : "en" });
const LINE = { plotLineColorGrowing: "#ff6a00", plotLineColorFalling: "#ff6a00", belowLineFillColorGrowing: "rgba(255,106,0,0.14)", belowLineFillColorFalling: "rgba(255,106,0,0.14)" };

export const overview = (lang: Lang) => ({
  ...base(lang), ...LINE, dateRange: "1D", showChart: true, symbolActiveColor: "rgba(255,106,0,0.16)",
  tabs: TABS.map(({ title, symbols }) => ({ title: title[lang], symbols: symbols.map(([s, de, en]) => ({ s, ...(de && { d: lang === "en" && en ? en : de }) })) })),
});
export const miniChart = (symbol: string, lang: Lang) => ({ ...base(lang), symbol, dateRange: "1M" });
