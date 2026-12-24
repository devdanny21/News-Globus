import type { Category, Lang, Region } from "./types.ts";

export const regionNames: Record<Lang, Record<Region, string>> = {
  de: { eu: "Europäische Union", europe: "Übriges Europa", northamerica: "Nordamerika", southamerica: "Südamerika", mideast: "Naher Osten", asia: "Asien", africa: "Afrika", oceania: "Ozeanien" },
  en: { eu: "European Union", europe: "Rest of Europe", northamerica: "North America", southamerica: "South America", mideast: "Middle East", asia: "Asia", africa: "Africa", oceania: "Oceania" },
};
export const categoryNames: Record<Lang, Record<Category, string>> = {
  de: { politics: "Politik", alerts: "Alerts", tech: "Tech", finance: "Finanzen" },
  en: { politics: "Politics", alerts: "Alerts", tech: "Tech", finance: "Finance" },
};
export const ui = {
  de: {
    search: "Land suchen", noMatch: "Kein Land gefunden", brief: "Tagesüberblick", back: "Zurück", state: "Staatsmedium",
    updated: "Aktualisiert", release: "Lösen: Globus wieder drehen", releaseShort: "Lösen", regions: "Region wählen", expand: "Meldungen anzeigen", collapse: "Meldungen einklappen",
    empty: "Keine Meldungen zu diesem Thema in den letzten 24 Stunden.", notCovered: "Noch nicht abgedeckt", notCoveredText: "Für dieses Land gibt es hier noch keine Quellen.",
    down: "Quelle nicht erreichbar. Neue Meldungen kommen, sobald sie wieder antwortet.", loadError: "Die Nachrichten konnten nicht geladen werden.", retry: "Neu laden",
    notYet: "Es wurden noch keine Nachrichten veröffentlicht.", briefEmpty: "Der nächste Überblick erscheint um 10 Uhr.",
    briefModel: "Von einem Sprachmodell aus Schlagzeilen zusammengefasst. Prüf Wichtiges in der Quelle.", briefPlain: "Meistberichtete Schlagzeilen, nicht zusammengefasst. Fremdsprachige sind maschinell ins Englische übersetzt.",
    briefShort: "Überblick", markets: "Märkte", topic: "KI & Cyber", views: "Ansicht wählen",
    ai: "Künstliche Intelligenz", cyber: "IT-Sicherheit", world: "Weltweit groß", sources: "Quellen", countries: "Länder", since: "gemeldet am",
    cves: "Aktiv ausgenutzte Lücken", cvesText: "Laut US-Behörde CISA greifen Kriminelle diese Lücken schon an. Nutzt du das Produkt, installier das Update.",
    loadQuotes: "Kurse laden", quotesPrivacy: "Die Kurse kommen von TradingView. Beim Laden gehen deine IP-Adresse und Browserdaten dorthin. Deine Wahl wird auf diesem Gerät gespeichert.",
    quotesNote: "Kurse teils 15 Minuten verzögert. Keine Anlageberatung.", etf: "Aktienmarkt als ETF in US-Dollar",
    daylight: "Tag und Nacht in Echtzeit",
    noGl: "Dein Browser zeigt den 3D-Globus nicht an. Wähl ein Land aus der Liste.",
  },
  en: {
    search: "Find a country", noMatch: "No country found", brief: "Daily brief", back: "Back", state: "State media",
    updated: "Updated", release: "Release: let the globe turn again", releaseShort: "Release", regions: "Choose a region", expand: "Show stories", collapse: "Hide stories",
    empty: "No stories on this topic in the last 24 hours.", notCovered: "Not covered yet", notCoveredText: "There are no sources for this country here yet.",
    down: "Source unreachable. New stories appear once it answers again.", loadError: "The news could not be loaded.", retry: "Reload",
    notYet: "No news has been published yet.", briefEmpty: "The next brief appears at 10:00 Berlin time.",
    briefModel: "Summarised from headlines by a language model. Check anything important at the source.", briefPlain: "Most reported headlines, not summarised. Foreign ones are machine-translated into English.",
    briefShort: "Brief", markets: "Markets", topic: "AI & cyber", views: "Choose a view",
    ai: "Artificial intelligence", cyber: "IT security", world: "Big worldwide", sources: "sources", countries: "countries", since: "reported",
    cves: "Actively exploited flaws", cvesText: "The US agency CISA says attackers already use these. If you run the product, install the update.",
    loadQuotes: "Load prices", quotesPrivacy: "Prices come from TradingView. Loading them sends your IP address and browser details there. Your choice is saved on this device.",
    quotesNote: "Some prices are delayed by 15 minutes. Not investment advice.", etf: "Stock market as an ETF in US dollars",
    daylight: "Day and night in real time",
    noGl: "Your browser cannot show the 3D globe. Pick a country from the list.",
  },
} satisfies Record<Lang, Record<string, string>>;
