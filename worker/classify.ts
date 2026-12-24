import type { Category, Country } from "../lib/types.ts";

// Wortanfänge in EN, DE, FR, ES, PT, IT. Andere Sprachen landen vor der Übersetzung in „general“.
const RULES: [Category, RegExp][] = [
  ["sport", word("sport|football|soccer|fußball|fussball|bundesliga|champions league|premier league|olymp|tennis|cricket|basketball|nba|nfl|formel 1|formula 1|fútbol|futebol|calcio|deport|esporte|world cup|goalkeeper|striker|rugby|cycling")],
  ["tech", word("technolog|tech|software|smartphone|cyber|artificial intelligence|künstliche intelligenz|intelligence artificielle|inteligencia artificial|inteligência artificial|openai|google|apple|microsoft|chip|startup|robot")],
  ["economy", word("econom|business|wirtschaft|inflation|börse|bourse|stocks?|stock market|aktien|bank|central bank|zins|interest rate|tariff|zölle|aranceles|gdp|bip|trade|budget|haushalt|unternehmen|finan|markets?|märkte|négocios|negocios")],
  ["politics", word("politi|government|regierung|gouvernement|gobierno|governo|parliament|parlament|bundestag|president|präsident|présid|minister|ministre|election|wahl|elecci|eleiç|elezion|senat|congress|kanzler|chancellor|sanction|sanktion|nato|treaty|summit|gipfel|ceasefire|waffenruhe|war|krieg|guerra|guerre")],
  ["culture", word("cultur|kultur|film|movie|cinema|kino|music|musik|música|musique|museum|theat|book|literatur|art|kunst|festival|celebrit|tv")],
];

function word(alternatives: string): RegExp {
  // Kurze Wörter müssen ganz passen, lange dürfen Endungen haben.
  const parts = alternatives.split("|").map((w) => (w.replace(/\W/g, "").length <= 4 ? `${w}(?!\\p{L})` : w));
  return new RegExp(`(?<!\\p{L})(?:${parts.join("|")})`, "iu");
}

export function classify(text: string): Category {
  return RULES.find(([, rule]) => rule.test(text))?.[0] ?? "general";
}

const ALIASES: Record<string, string[]> = {
  US: ["USA", "U.S.", "US", "United States", "Vereinigte Staaten", "White House", "Weißes Haus", "Washington"],
  GB: ["UK", "Britain", "Großbritannien", "Grossbritannien"],
  CN: ["China", "Beijing", "Peking"],
  RU: ["Russia", "Russland", "Kremlin", "Kreml", "Moscow", "Moskau"],
  CZ: ["Czechia", "Czech Republic", "Tschechien"],
  AE: ["UAE", "Emirates", "Emirate"],
  NL: ["Netherlands", "Niederlande"],
  TR: ["Turkey", "Türkiye", "Türkei"],
  PS: ["Gaza", "West Bank", "Westjordanland", "Palestine", "Palästina"],
  IE: ["Ireland", "Irland"],
  MK: ["North Macedonia", "Nordmazedonien"],
};
// Als Namen in Schlagzeilen zu mehrdeutig (US-Bundesstaat, Vorname, Vogel …).
const AMBIGUOUS = new Set(["GE", "JE", "TD", "GG", "NU"]);

export type Matcher = { iso: string; rule: RegExp }[];
export function mentionMatcher(countries: Country[]): Matcher {
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return countries
    .filter((c) => !AMBIGUOUS.has(c.iso))
    .map((c) => {
      const names = [...new Set([c.en, c.de, ...(ALIASES[c.iso] ?? [])])].map(escape).join("|");
      // Genitiv-s erlauben, Groß-/Kleinschreibung beachten („US“ ist nicht „us“).
      return { iso: c.iso, rule: new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})(?:'s|’s|s)?(?![\\p{L}\\p{N}])`, "u") };
    });
}

export function findMentions(texts: (string | undefined)[], own: string, matcher: Matcher): string[] {
  const text = texts.filter(Boolean).join(" \n ");
  return matcher.filter((m) => m.iso !== own && m.rule.test(text)).map((m) => m.iso);
}
