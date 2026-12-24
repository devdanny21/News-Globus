import { needsEnglish } from "../worker/firefox.ts";
import assert from "node:assert/strict";
import { parseKev, selectStories } from "../worker/top.ts";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { z } from "zod";
import { Feed, News, REGIONS, localTitle, type Article, type Country, type Raw } from "../lib/types.ts";
import { berlin, briefDue, buildBrief, rank } from "../worker/brief.ts";
import { COVERED } from "../lib/covered.ts";
import type { Shape } from "../lib/geo.ts";
import { nearestCountry, parseGdacs, parseUsgs } from "../worker/alerts.ts";
import { classify } from "../worker/classify.ts";
import { discordPayload, postBrief } from "../worker/discord.ts";
import { decode, fetchFeed, fetchRotating, poolByKey } from "../worker/fetch.ts";
import { translate } from "../worker/ollama.ts";
import { cleanTitle, cleanUrl, dedupe, parseFeed } from "../worker/parse.ts";
import { select, verdict } from "../worker/select.ts";

const countries: Country[] = JSON.parse(readFileSync("data/countries.json", "utf8"));
const shapes: Shape[] = JSON.parse(readFileSync("public/geo/shapes.json", "utf8"));
const now = new Date("2026-12-24T09:00:00Z");
const feed: Feed = { country: "DE", source: "Test", url: "https://example.com/feed", lang: "de" };
const article = (over: Partial<Article>): Article => ({
  id: over.title ?? "x", title: "Titel", lang: "en", url: `https://example.com/${encodeURIComponent(over.title ?? "x")}`,
  source: "Test", publishedAt: "2026-12-24T08:00:00.000Z", category: "politics", sources: 1, ...over,
});

let base = "";
let reply: (body: string) => [number, string] = () => [200, ""];
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c)).on("end", () => {
    const [status, text] = reply(body);
    res.writeHead(status).end(text);
  });
});
before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`;
const item = (title: string, date: string, link = "https://example.com/a?utm_source=rss#top") =>
  `<item><title>${title}</title><link>${link}</link><pubDate>${date}</pubDate></item>`;

test("RSS: nur die letzten 24 Stunden, keine Zukunft, keine Artikel ohne Datum", () => {
  const { total, articles } = parseFeed(
    rss(
      item("Neu &amp;amp; gut", "Thu, 24 Dec 2026 08:00:00 GMT") + item("Alt", "Tue, 22 Dec 2026 08:00:00 GMT") +
        item("Zukunft", "Fri, 25 Dec 2026 08:00:00 GMT") + item("Ohne Datum", ""),
    ),
    feed, now,
  );
  assert.equal(total, 4);
  assert.deepEqual(articles.map((a) => [a.title, a.url]), [["Neu & gut", "https://example.com/a"]]);
});

test("Atom und RSS 1.0 werden gelesen", () => {
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title type="html">A</title><link rel="self" href="https://example.com/self"/><link href="https://example.com/atom"/><updated>2026-12-24T07:00:00Z</updated></entry></feed>`;
  const rdf = `<rdf:RDF xmlns:rdf="x"><channel/><item><title>B</title><link>https://example.com/rdf</link><dc:date>2026-12-24T07:00:00Z</dc:date></item></rdf:RDF>`;
  assert.equal(parseFeed(atom, feed, now).articles[0]?.url, "https://example.com/atom");
  assert.equal(parseFeed(rdf, feed, now).articles[0]?.url, "https://example.com/rdf");
});

test("HTML-Seite ist kein Feed", () => assert.throws(() => parseFeed("<html><body>Hi</body></html>", feed, now)));

test("Gefährliche Links und Markup werden verworfen", () => {
  assert.equal(cleanUrl("javascript:alert(1)", "https://example.com"), null);
  assert.equal(cleanUrl("https://user:pw@example.com/", "https://example.com"), null);
  assert.equal(cleanUrl("/a?fbclid=1&id=2", "https://example.com"), "https://example.com/a?id=2");
  assert.equal(cleanTitle("<b>Fett</b> &#39;x&#x27; \u202e 3 < 5"), "Fett 'x' 3 < 5");
});

test("Dedupe nach URL und Titel, neuester bleibt", () => {
  const list = dedupe([
    article({ id: "1", title: "Hallo Welt" }), article({ id: "2", title: "Hallo, Welt!", publishedAt: "2026-12-24T08:30:00.000Z" }),
    article({ id: "3", title: "日本" }), article({ id: "4", title: "中国" }),
  ]);
  assert.deepEqual(list.map((a) => a.id), ["2", "3", "4"]);
  // Derselbe Artikel im allgemeinen und im Ressort-Feed behält das Thema.
  const both = dedupe<Raw>([article({ id: "1" }), { ...article({ id: "1" }), hint: "finance" }]);
  assert.deepEqual(both.map((a) => a.hint), ["finance"]);
});

test("Kategorien in sechs Sprachen, Unklares bleibt unklar", () => {
  const cases: [string, string][] = [
    ["Bundestag stimmt über Haushalt ab", "politics"], ["Le président reçoit les ministres", "politics"], ["El Gobierno convoca elecciones", "politics"],
    ["Starkes Erdbeben erschüttert Region", "alerts"], ["Inundaciones dejan cientos de evacuados", "alerts"], ["Incêndio atinge fábrica", "alerts"], ["Alluvione in Toscana", "alerts"],
    ["Inflation rises again", "finance"], ["EZB senkt Leitzins", "finance"], ["Banca centrale alza i tassi", "finance"],
    ["OpenAI releases new model", "tech"], ["Hackerangriff auf Klinik", "tech"],
    ["Bundesliga: Remis im Topspiel", "drop"], ["Neuer Film im Kino", "drop"],
    ["Award for warm weather", "unclear"], ["Man said he was fine", "unclear"], ["Software", "tech"], ["Korean firms bet on AI", "tech"], ["Ici, j’ai trouvé un cadre", "unclear"], ["Robbery suspect arrested inside bank", "unclear"], ["Ordenan clausura temporal", "unclear"],
  ];
  for (const [title, expected] of cases) assert.equal(classify(title), expected, title);
});

test("Einordnung: Feed-Kategorie zuerst, fremde Sprachen erst nach Übersetzung", () => {
  assert.equal(verdict({ ...article({ title: "Neuer Film", lang: "de" }), hint: "tech" }), "tech");
  assert.equal(verdict(article({ title: "地震", lang: "ja" })), "unclear");
  assert.equal(verdict(article({ title: "地震", lang: "ja", en: "Earthquake hits Tokyo" })), "alerts");
});

test("Auswahl: Quellen zählen, dann Aktualität, höchstens fünf je Thema", () => {
  const raw = [
    ...Array.from({ length: 7 }, (_, i) => article({ id: `p${i}`, title: `Government topic${i}aa plan${i}bb`, publishedAt: `2026-12-24T0${i}:00:00.000Z` })),
    article({ id: "x", title: "Parliament passes climate budget today", source: "A", publishedAt: "2026-12-23T12:00:00.000Z" }),
    article({ id: "y", title: "Climate budget: parliament passes law", source: "B", publishedAt: "2026-12-23T11:00:00.000Z" }),
    article({ id: "z", title: "Nothing in particular" }),
  ];
  const chosen = select(raw);
  assert.deepEqual(chosen.map((a) => [a.id, a.sources]), [["x", 2], ["p6", 1], ["p5", 1], ["p4", 1], ["p3", 1]]);
});

test("USGS und GDACS landen im richtigen Land, auch vor der Küste", () => {
  assert.equal(nearestCountry(shapes, 35.7, 139.7), "JP");
  assert.equal(nearestCountry(shapes, 38, 142.3), "JP");
  assert.equal(nearestCountry(shapes, 0, -30), null);
  const quake = (coordinates: number[], time = now.getTime() - 1000) => ({ properties: { title: "M 5.1 - Test", time, url: "https://earthquake.usgs.gov/x" }, geometry: { coordinates } });
  const found = parseUsgs({ features: [quake([142.3, 38, 10]), quake([-30, 0, 10]), quake([142.3, 38, 10], now.getTime() - 9e7)] }, shapes, now);
  assert.deepEqual(found.map((a) => [a.iso, a.raw.hint]), [["JP", "alerts"]]);
  const event = (level: string) => `<item><title>Flood</title><link>https://www.gdacs.org/r?id=1</link><pubDate>Thu, 24 Dec 2026 08:00:00 GMT</pubDate><gdacs:alertlevel>${level}</gdacs:alertlevel><georss:point>-15.8 -47.9</georss:point></item>`;
  assert.deepEqual(parseGdacs(rss(event("Green") + event("Orange")), shapes, now).map((a) => a.iso), ["BR"]);
});

test("Zeichensatz aus Header und XML-Kopf", () => {
  assert.equal(decode(Buffer.from([0xfc]), "text/xml; charset=iso-8859-1"), "ü");
  assert.ok(decode(Buffer.from('<?xml version="1.0" encoding="windows-1252"?>\xfc', "latin1"), null).endsWith("ü"));
});

test("Feed-Ausfall: gemerkte Artikel bleiben, Beginn des Ausfalls auch", async () => {
  reply = () => [500, ""];
  const fresh = article({ id: "f" }), old = article({ id: "o", publishedAt: "2026-12-22T08:00:00.000Z" });
  const downSince = "2026-12-23T00:00:00.000Z";
  const r = await fetchFeed({ ...feed, url: base }, now, { downSince, articles: [fresh, old] });
  assert.equal(r.error, "HTTP 500");
  assert.deepEqual(r.entry.articles.map((a) => a.id), ["f"]);
  assert.equal(r.entry.downSince, downSince);
  assert.ok((await fetchFeed({ ...feed, url: "http://127.0.0.1:1/" }, now)).entry.downSince);
});

test("304 behält Artikel und beendet den Ausfall", async () => {
  reply = () => [304, ""];
  const r = await fetchFeed({ ...feed, url: base, category: "tech" }, now, { etag: '"a"', downSince: now.toISOString(), articles: [article({ id: "f" })] });
  assert.deepEqual([r.error, r.entry.etag, r.entry.downSince, r.entry.articles[0]?.hint], [undefined, '"a"', undefined, "tech"]);
});

test("Höchstens acht zugleich und nie zwei auf derselben Domain", async () => {
  const active = new Map<string, number>();
  let running = 0, peak = 0;
  const items = Array.from({ length: 40 }, (_, i) => `${i % 12}:${i}`);
  const out = await poolByKey(items, 8, (s) => s.split(":")[0]!, async (s) => {
    const key = s.split(":")[0]!;
    active.set(key, (active.get(key) ?? 0) + 1);
    assert.equal(active.get(key), 1);
    peak = Math.max(peak, ++running);
    await new Promise((r) => setTimeout(r, 1));
    active.set(key, 0);
    running--;
    return s;
  });
  assert.deepEqual(out, items);
  assert.equal(peak, 8);
});

test("Übersetzung: fehlende Sprache wird ergänzt, Unsinn ignoriert", async () => {
  const list = [article({ title: "Bonjour", lang: "fr" }), article({ title: "Hello", lang: "en" }), article({ title: "Fertig", lang: "de", en: "Done" })];
  let calls = 0;
  reply = () => {
    calls++;
    return [200, JSON.stringify({ message: { content: JSON.stringify({ items: [{ n: 1, en: "Good day", de: "Guten Tag" }, { n: 2, en: "Hello!", de: "Hallo" }, { n: 9, en: "x", de: "x" }] }) } })];
  };
  assert.equal(await translate(list, { url: base, model: "m" }, Date.now() + 5000), 2);
  assert.equal(calls, 1);
  assert.deepEqual([list[0]?.en, list[0]?.de, list[1]?.en, list[1]?.de], ["Good day", "Guten Tag", undefined, "Hallo"]);
  assert.deepEqual(localTitle(list[1]!, "de"), { text: "Hallo", lang: "de", translated: true });
  assert.deepEqual(localTitle(list[1]!, "en"), { text: "Hello", lang: "en", translated: false });
});

test("Übersetzung gibt nach drei Fehlern auf", async () => {
  let calls = 0;
  reply = () => (calls++, [500, "kaputt"]);
  const list = Array.from({ length: 60 }, (_, i) => article({ title: `t${i}`, lang: "fr" }));
  assert.equal(await translate(list, { url: base, model: "m" }, Date.now() + 5000), 0);
  assert.equal(calls, 3);
});

test("Brief ist ab 10 Uhr Berliner Zeit fällig, einmal am Tag, Sommer wie Winter", async () => {
  assert.deepEqual(berlin(now), { date: "2026-12-24", hour: 10 });
  assert.equal(briefDue(null, new Date("2026-12-24T08:59:00Z")), false);
  assert.equal(briefDue(null, now), true);
  assert.equal(briefDue(null, new Date("2026-07-01T08:00:00Z")), true);
  const brief = await buildBrief({ generatedAt: now.toISOString(), countries: {} }, countries, null, now);
  assert.equal(briefDue(brief, now), false);
  assert.equal(briefDue(brief, now, true), true);
  assert.equal(briefDue({ ...brief, posted: true }, now, true), false);
});

const news: News = {
  generatedAt: now.toISOString(),
  countries: {
    DE: { down: false, articles: [article({ id: "a", title: "Parliament passes climate budget", source: "A" }), article({ id: "s", title: "New phone released", source: "A", category: "tech" })] },
    FR: { down: false, articles: [article({ id: "b", title: "German parliament passes climate budget", source: "B" })] },
    US: { down: false, articles: [article({ id: "c", title: "Senate votes tonight", source: "C" })] },
  },
};

test("Rangfolge: mehrere Quellen zählen, gleiche Geschichte nur einmal", () => {
  const eu = rank(news, countries, 8).get("eu") ?? [];
  assert.equal(eu.filter((c) => c.article.title.includes("climate")).length, 1);
  assert.equal(eu[0]?.article.title.includes("climate"), true);
});

test("Brief: Links kommen nie vom Modell, Ausfall fällt auf Schlagzeilen zurück", async () => {
  reply = () => [200, JSON.stringify({ message: { content: JSON.stringify({ items: [{ n: 1, en: "Sum", de: "Kurz" }, { n: 1, en: "dup", de: "dup" }, { n: 99, en: "x", de: "x" }] }) } })];
  const good = await buildBrief(news, countries, { url: base, model: "m" }, now);
  assert.equal(good.summarized, true);
  assert.deepEqual(good.sections[0]?.items.map((i) => i.de), ["Kurz"]);
  assert.ok(good.sections[0]?.items[0]?.url.startsWith("https://example.com/"));
  reply = () => [500, ""];
  const bad = await buildBrief(news, countries, { url: base, model: "m" }, now);
  assert.equal(bad.summarized, false);
  assert.ok((bad.sections[0]?.items.length ?? 0) > 0);
});

test("Discord: keine Pings, Markdown entschärft, Grenzen eingehalten, Webhook geheim", async () => {
  const items = Array.from({ length: 3 }, () => ({ iso: "DE", en: "x", de: `[@everyone](https://evil.test) ${"lang ".repeat(60)}`, url: "https://example.com/a_(b)", source: "Q" }));
  
  const p = discordPayload({ date: "2026-12-24", generatedAt: now.toISOString(), summarized: true, posted: false, sections: REGIONS.map((region) => ({ region, items })) }, countries, "de");
  assert.deepEqual(p.allowed_mentions, { parse: [] });
  assert.ok(p.embeds[0]!.fields.every((f) => f.value.length <= 1024 && !f.value.includes("[@everyone](")));
  assert.ok(JSON.stringify(p.embeds[0]!.fields.map((f) => f.name + f.value).join("")).length <= 6100);
  await assert.rejects(postBrief("https://evil.test/geheim", p), (e: Error) => !e.message.includes("geheim"));
});

test("feeds.json: gültig, keine doppelten URLs, genau die 78 Länder", () => {
  const feeds = z.array(Feed).parse(JSON.parse(readFileSync("data/feeds.json", "utf8")));
  assert.equal(new Set(feeds.map((f) => f.url)).size, feeds.length);
  assert.equal(COVERED.size, 78);
  assert.deepEqual([...new Set(feeds.map((f) => f.country))].sort(), [...COVERED].sort());
});

test("CISA-Katalog: neueste zuerst, saubere Namen, falsche CVE-Nummern fallen auf", () => {
  const v = (cveID: string, dateAdded: string, extra = {}) => ({ cveID, dateAdded, vendorProject: "Acme", product: "Router", vulnerabilityName: "Acme <b>Router</b> Flaw", knownRansomwareCampaignUse: "Unknown", ...extra });
  const list = parseKev({ vulnerabilities: [v("CVE-2026-1000", "2026-12-01"), v("CVE-2026-2000", "2026-12-23", { knownRansomwareCampaignUse: "Known", product: "Acme Router" })] });
  assert.deepEqual(list[0], { id: "CVE-2026-2000", product: "Acme Router", name: "Acme Router Flaw", added: "2026-12-23", ransomware: true });
  assert.equal(list[1]?.product, "Acme Router");
  assert.throws(() => parseKev({ vulnerabilities: [v("javascript:1", "2026-12-01")] }));
});

test("Themen: Anzeigen fallen weg, Dringendes steht oben", () => {
  const stories = selectStories([
    article({ id: "1", title: "Anzeige: Microsoft 365 konfigurieren" }),
    article({ id: "2", title: "MoneyGram agrees settlement" }),
    article({ id: "3", title: "Attackers exploit Trellix flaws, CVSS 10.0", source: "B" }),
  ]);
  assert.deepEqual(stories.map((s) => s.id), ["3", "2"]);
});

test("Themen: mehrere Quellen zuerst, höchstens drei je Quelle", () => {
  const many = ["alpha bravo", "charlie delta", "echoes foxtrot", "golfing hotels", "indigo juliett"].map((title, i) => article({ id: `x${i}`, title, source: "A" }));
  const stories = selectStories([...many, article({ id: "y", title: "charlie delta today", source: "B" })]);
  assert.equal(stories[0]?.sources, 2);
  assert.ok(stories.filter((s) => s.source === "A").length <= 3);
});

test("Fremdsprachiges erscheint auf Englisch, Deutsch und Englisch bleiben im Original", () => {
  const fr = article({ id: "f", title: "Bonjour", lang: "fr", en: "Hello" });
  assert.deepEqual(localTitle(fr, "de"), { text: "Hello", lang: "en", translated: true });
  assert.equal(localTitle({ ...fr, de: "Hallo" }, "de").text, "Hallo");
  assert.equal(localTitle(article({ id: "g", title: "Hallo", lang: "de" }), "en").text, "Hallo");
  assert.equal(needsEnglish(fr), false);
  assert.equal(needsEnglish({ ...fr, en: undefined }), true);
  assert.equal(needsEnglish(article({ id: "g", title: "Hallo", lang: "de" })), false);
});

test("Umlauf: je Land die älteste Quelle, bei Ausfall die nächste, der Rest aus dem Cache", async (t) => {
  const hits: string[] = [];
  const server = createServer((req, res) => { hits.push(req.url!); res.statusCode = req.url === "/a1" ? 500 : 304; res.end(); }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const make = (country: string, path: string) => ({ ...feed, country, url: base + path });
  const list = [make("DE", "/a3"), make("DE", "/a2"), make("DE", "/a1"), make("FR", "/b2"), make("FR", "/b1")];
  const entry = (at: string) => ({ at, articles: [] });
  const feeds = { [`${base}/a1`]: entry("1"), [`${base}/a2`]: entry("2"), [`${base}/a3`]: entry("3"), [`${base}/b1`]: entry("1"), [`${base}/b2`]: entry("2") };
  const results = await fetchRotating(list, (f) => f.country, now, { feeds, titles: {} });
  assert.deepEqual(hits.toSorted(), ["/a1", "/a2", "/b1"]);
  assert.equal(results.length, 5);
  assert.deepEqual(results.map((r) => r.entry.at === now.toISOString()), [false, true, true, false, true]);
});
