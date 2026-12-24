import type { Category, Lang, Region } from "./types.ts";

export const regionNames: Record<Lang, Record<Region, string>> = {
  de: { eu: "Europäische Union", europe: "Übriges Europa", americas: "Amerika", mideast: "Naher Osten", asia: "Asien", africa: "Afrika", oceania: "Ozeanien" },
  en: { eu: "European Union", europe: "Rest of Europe", americas: "Americas", mideast: "Middle East", asia: "Asia", africa: "Africa", oceania: "Oceania" },
};
export const categoryNames: Record<Lang, Record<Category, string>> = {
  de: { politics: "Politik", economy: "Wirtschaft", tech: "Technik", sport: "Sport", culture: "Kultur", general: "Weiteres" },
  en: { politics: "Politics", economy: "Economy", tech: "Tech", sport: "Sport", culture: "Culture", general: "Other" },
};
export const ui = {
  de: {
    search: "Land suchen", noMatch: "Kein Land gefunden", brief: "Tagesüberblick", close: "Schließen", all: "Alle",
    state: "Staatsmedium", empty: "Keine Meldungen aus den letzten 24 Stunden, oder es fehlt noch eine Quelle für dieses Land.",
    loadError: "Die Nachrichten konnten nicht geladen werden.", retry: "Neu laden", notYet: "Es wurden noch keine Nachrichten veröffentlicht.",
    briefEmpty: "Der erste Überblick erscheint um 10 Uhr, sobald Nachrichten vorliegen.",
    briefModel: "Von einem Sprachmodell aus Schlagzeilen zusammengefasst. Prüf Wichtiges in der Quelle.", briefPlain: "Meistberichtete Schlagzeilen, nicht zusammengefasst.",
    updated: "Stand", hint: "Ziehen zum Drehen, Land auswählen zum Lesen", show: "Schlagzeilen lesen", arcs: "Schlagzeilen erwähnen", noGl: "Dein Browser zeigt den 3D-Globus nicht an. Über die Suche kommst du trotzdem zu jedem Land.",
  },
  en: {
    search: "Find a country", noMatch: "No country found", brief: "Daily brief", close: "Close", all: "All",
    state: "State media", empty: "No stories from the last 24 hours, or there is no source for this country yet.",
    loadError: "The news could not be loaded.", retry: "Reload", notYet: "No news has been published yet.",
    briefEmpty: "The first brief appears at 10:00 Berlin time, once there is news.",
    briefModel: "Summarised from headlines by a language model. Check anything important at the source.", briefPlain: "Most reported headlines, not summarised.",
    updated: "Updated", hint: "Drag to turn, pick a country to read", show: "Read headlines", arcs: "Headlines mention", noGl: "Your browser cannot show the 3D globe. You can still reach every country through search.",
  },
} satisfies Record<Lang, Record<string, string>>;
