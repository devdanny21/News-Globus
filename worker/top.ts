// „KI & Cyber“: Themen-Feeds, aktiv ausgenutzte Lücken (CISA) und die weltweit größten Meldungen.
import { z } from "zod";
import { Story, type Cve, type Raw } from "../lib/types.ts";
import { USER_AGENT, decode, readLimited } from "./fetch.ts";
import { cleanTitle, dedupe } from "./parse.ts";
import { similar, tokens } from "./select.ts";

// Offizieller Spiegel der CISA, cisa.gov selbst sperrt manche Rechenzentren.
const KEV = "https://raw.githubusercontent.com/cisagov/kev-data/develop/known_exploited_vulnerabilities.json";
const CVES = 8;
const STORIES = 10;
const PER_SOURCE = 3;
const AD = /^(anzeige|sponsored|advertorial|webinar|heise-angebot)\b/i;
/** Was sofort jemanden betreffen kann, zählt wie eine zusätzliche Quelle. */
const URGENT = /\b(critical|unpatched|zero-?day|0-?day|actively exploited|attackers exploit|exploited|emergency|kritische?r?n?|ausgenutzt|notfall)\b|CVSS (9|10)/i;

const Catalog = z.object({
  vulnerabilities: z.array(z.object({
    cveID: z.string().regex(/^CVE-\d{4}-\d{4,}$/),
    vendorProject: z.string(),
    product: z.string(),
    vulnerabilityName: z.string(),
    dateAdded: z.iso.date(),
    knownRansomwareCampaignUse: z.string(),
  })),
});

export const parseKev = (json: unknown): Cve[] =>
  Catalog.parse(json).vulnerabilities
    .toSorted((a, b) => b.dateAdded.localeCompare(a.dateAdded))
    .slice(0, CVES)
    .map((v) => ({
      id: v.cveID,
      product: cleanTitle(v.product.startsWith(v.vendorProject) ? v.product : `${v.vendorProject} ${v.product}`),
      name: cleanTitle(v.vulnerabilityName),
      added: v.dateAdded,
      ransomware: v.knownRansomwareCampaignUse === "Known",
    }));

/** Zuletzt als ausgenutzt gemeldete Lücken; bei einem Ausfall `null`. */
export async function fetchCves(): Promise<Cve[] | null> {
  try {
    const res = await fetch(KEV, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseKev(JSON.parse(decode(await readLimited(res), null)));
  } catch (error) {
    console.error(`CISA: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

const weight = (s: Story) => s.sources + (URGENT.test(s.title) ? 1 : 0);

/** Fasst Gleiches zusammen: zuerst, worüber mehrere Quellen berichten, dann das Neueste. Keine Quelle füllt die Liste allein. */
export function selectStories(raw: Raw[]): Story[] {
  const groups: { words: Set<string>; sources: Set<string>; article: Raw }[] = [];
  for (const a of dedupe(raw).filter((a) => !AD.test(a.title))) {
    const words = tokens(a.en ?? a.title);
    const group = groups.find((g) => similar(g.words, words));
    if (group) group.sources.add(a.source);
    else groups.push({ words, sources: new Set([a.source]), article: a });
  }
  const used = new Map<string, number>();
  return groups
    .map(({ article, sources }) => ({ ...Story.parse({ ...article, sources: sources.size }) }))
    .toSorted((a, b) => weight(b) - weight(a) || b.publishedAt.localeCompare(a.publishedAt))
    .filter((a) => {
      const n = (used.get(a.source) ?? 0) + 1;
      used.set(a.source, n);
      return n <= PER_SOURCE;
    })
    .slice(0, STORIES);
}
