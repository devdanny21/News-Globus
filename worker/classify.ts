import type { Category } from "../lib/types.ts";

/** Für diese Sprachen gibt es Stichwörter. In anderen zählt nur die Feed-Kategorie oder die Übersetzung. */
export const KEYWORD_LANGS: ReadonlySet<string> = new Set(["de", "en", "fr", "es", "pt", "it"]);

/** `*` am Ende erlaubt Endungen, `*` am Anfang zusammengesetzte Wörter. Sonst muss das ganze Wort passen. */
function words(list: string): RegExp {
  const parts = list.trim().split(/\s*[|\n]\s*/).map((w) => {
    const body = w.replaceAll("*", "").replace(/\s+/g, "\\s+");
    return `${w.startsWith("*") ? "" : "(?<![\\p{L}\\p{N}])"}${body}${w.endsWith("*") ? "" : "(?![\\p{L}\\p{N}])"}`;
  });
  return new RegExp(parts.join("|"), "iu");
}

// Sport, Kultur und Buntes gehören in keinen der vier Reiter.
const OFF_TOPIC = words(`
  football | soccer | *fußball* | *fussball* | bundesliga | champions league | premier league | europa league | la liga | serie a | ligue 1 | olymp* | tennis | cricket
  basketball | nba | nfl | mlb | nhl | rugby | golf | formel 1 | formula 1 | fórmula 1 | formule 1 | fútbol | futebol | calcio | foot | world cup | copa | striker | goalkeeper | coach | trainer
  quarterback | touchdown | grand prix | ufc | boxing | film | films | movie* | cinema | kino | cinéma | netflix | album | singer | sänger* | chanteu* | cantante | cantor | actor | actress
  schauspieler* | acteur | actrice | celebrity | promi* | horoscope | horoskop | horóscopo | oroscopo | recipe* | rezept* | recette* | receta* | ricetta | ricette | quiz | podcast | lottery | lotto | loto`);

const RULES: [Category, RegExp][] = [
  ["alerts", words(`
    earthquake* | *erdbeben* | séisme* | terremoto* | sismo* | tsunami* | flood* | *hochwasser* | überschwemmung* | inondation* | inundacion* | inundaç* | inundación | alluvion*
    wildfire* | bushfire* | waldbrand* | waldbrände* | feux de forêt | incendio* | incêndio* | incendie* | hurricane* | hurrikan* | ouragan* | huracán* | furacão* | uragano | typhoon* | taifun*
    cyclone* | zyklon* | ciclone | ciclón | tornado* | storm warning | severe weather | *unwetter* | *sturmwarnung* | tempête* | maltempo | tempestade* | landslide* | erdrutsch*
    glissement de terrain | deslizamiento* | deslizamento* | frana | frane | eruption | vulkanausbruch | éruption | erupción | erupção | eruzione | avalanche* | *lawine*
    terror attack* | terrorist attack* | *terroranschlag* | anschlag | anschläge | attentat* | atentado* | attentato | attentati | mass shooting | school shooting | car bomb | suicide bomb* | explosion* | explosión | explosão | esplosione
    plane crash* | train crash* | bus crash* | helicopter crash* | ferry sinks | shipwreck | derail* | flugzeugabsturz | *zugunglück* | *busunglück* | schwerer unfall | grubenunglück | accident mortel | crash d'avion | naufrage | déraillement
    accidente aéreo | accidente mortal | naufragio | acidente aéreo | acidente grave | incidente mortale | evacuat* | evakuier* | évacu* | evacuad* | state of emergency | notstand | état d'urgence | estado de emergencia | outbreak | *katastrophenalarm*`)],
  ["finance", words(`
    econom* | *wirtschaft* | économi* | inflation* | inflación | inflação | inflazione | recession | rezession | récession | recesión | stocks | stock market* | stock exchange | wall street | *börse* | dax | bourse | la bolsa | ibovespa | bovespa | piazza affari
    *aktie* | shares | shareholder* | central bank* | *zentralbank* | *notenbank* | banque centrale | banco central | banca centrale | ecb | ezb | bce | federal reserve | interest rate* | leitzins* | *zinsen* | taux d'intérêt | tasas de interés | juros | tassi
    tariff* | zölle | *strafzölle* | droits de douane | aranceles | tarifas | dazi | gdp | bip | pib | pil | banks | banken | banque* | bancos | banche | budget deficit | *haushaltsdefizit* | investor* | *investition* | investissement*
    inversion* | investimento* | investimenti | revenue* | earnings | *umsatz* | *insolvenz* | bankrupt* | faillite | quiebra | falência | exports | *exporte* | exportaciones | exportações | esportazioni | bitcoin | krypto* | crypto* | ipo | börsengang
    oil price* | *ölpreis* | *strompreis* | gas price* | unemployment | *arbeitslos* | chômage | desempleo | desemprego | disoccupazione | financ* | finanz* | dollar | peso | euro zone | eurozone`)],
  ["tech", words(`
    artificial intelligence | künstliche intelligenz | *ki-modell* | intelligence artificielle | inteligencia artificial | inteligência artificial | intelligenza artificiale | openai | chatgpt | anthropic | nvidia | google | microsoft | iphone | android | tiktok
    software | *smartphone* | cyber* | hacker* | *hackerangriff* | ransomware | data breach | *datenleck* | semiconductor* | *halbleiter* | semi-conducteur* | semiconductor | chipmaker* | startup* | start-up* | robot* | *roboter* | quantum computing
    quantencomputer | technolog* | *technologie* | tecnolog* | tech | spacex | satellite* | satellit* | satélite* | 5g`)],
  ["politics", words(`
    politic* | *politik* | politique* | polític* | government* | *regierung* | gouvernement* | gobierno* | governo | governor | parliament* | *parlament* | parlement* | parlamento | bundestag | bundesrat | bundeskanzler* | kanzler* | chancellor
    president* | *präsident* | président* | presiden* | prime minister | minister* | *minister* | ministre* | ministro* | ministra* | premier | election* | *wahlen | *wahlkampf | bundestagswahl* | landtagswahl* | élection* | eleccion* | eleiç* | elezion* | voters | ballot
    referendum* | senat | senate | senator* | sénat | senado | congress | congreso | congresso | assemblée nationale | white house | weißes haus | kremlin | kreml | sanction* | *sanktion* | sanciones | sanções | sanzioni | nato | otan | un security council | european commission
    eu-kommission | commission européenne | treaty | summit | *gipfel | cumbre | cúpula | ceasefire | *waffenruhe* | cessez-le-feu | alto el fuego | cessar-fogo | cessate il fuoco | war | *krieg | guerre | guerra | troops | *truppen | military | *militär* | airstrike* | *luftangriff*
    diplomat* | *botschafter* | ambassador* | opposition* | lawmaker* | legislat* | supreme court | verfassungsgericht* | tribunal supremo | coup | putsch | protest* | proteste | manifestation* | asyl* | asylum | migration* | labour party | tory | tories | republicans | democrats | afd | cdu | spd | fdp`)],
];

export type Verdict = Category | "unclear" | "drop";

// Nur groß und nicht nach Apostroph, sonst trifft es das französische „j'ai“.
const AI = /(?<![\p{L}\p{N}'’.])(?:AI|KI|IA)(?![\p{L}\p{N}])/u;

/** Stichwortregeln. Im Zweifel „unclear“: lieber weglassen als falsch einsortieren. */
export function classify(text: string): Verdict {
  if (OFF_TOPIC.test(text)) return "drop";
  return RULES.find(([category, rule]) => rule.test(text) || (category === "tech" && AI.test(text)))?.[0] ?? "unclear";
}
