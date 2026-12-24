// Lokale Statusübersicht: welche Feeds sind seit wann ausgefallen? Liest den veröffentlichten Stand.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { z } from "zod";
import { Cache, Feed } from "../lib/types.ts";

execFileSync("git", ["fetch", "--quiet", "--depth", "1", "origin", "data"]);
const cache = Cache.parse(JSON.parse(execFileSync("git", ["show", "FETCH_HEAD:cache.json"], { encoding: "utf8", maxBuffer: 100_000_000 })));
const feeds = z.array(Feed).parse(JSON.parse(readFileSync("data/feeds.json", "utf8")));
const rows = feeds.flatMap((f) => {
  const since = cache.feeds[f.url]?.downSince;
  return since ? [{ Land: f.country, Quelle: f.source, Stunden: Math.round((Date.now() - Date.parse(since)) / 3_600_000), URL: f.url }] : [];
});
console.table(rows.sort((a, b) => b.Stunden - a.Stunden));
console.log(`${rows.length} von ${feeds.length} Feeds ausgefallen, ${rows.filter((r) => r.Stunden >= 24).length} davon seit mindestens 24 Stunden`);
