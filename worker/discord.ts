import { regionNames } from "../lib/i18n.ts";
import type { Brief, Country, Lang } from "../lib/types.ts";

const escape = (s: string) => s.replace(/([\\*_~`|>[\]()#])/g, "\\$1");
const linkable = (url: string) => url.replace(/\(/g, "%28").replace(/\)/g, "%29");

export function discordPayload(brief: Brief, countries: Country[], lang: Lang) {
  const names = new Map(countries.map((c) => [c.iso, c[lang]]));
  const fields = brief.sections.map(({ region, items }) => {
    let value = "";
    for (const item of items) {
      const title = item[lang].length > 180 ? `${item[lang].slice(0, 179)}…` : item[lang];
      const line = `**${escape(names.get(item.iso) ?? item.iso)}:** ${escape(title)} [${escape(item.source)}](${linkable(item.url)})\n`;
      if (value.length + line.length <= 1024) value += line; // Discord-Grenze pro Feld
    }
    return { name: regionNames[lang][region], value: value || "–" };
  });
  // Ein Embed darf 6000 Zeichen haben. Lieber hinten eine Region weglassen als gar nichts senden.
  let size = 200;
  const kept = fields.filter((f) => (size += f.name.length + f.value.length) <= 6000);
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${brief.date}T12:00:00Z`));
  return {
    username: "News-Globus",
    allowed_mentions: { parse: [] },
    embeds: [{ title: lang === "de" ? `Tagesüberblick, ${day}` : `Daily brief, ${day}`, color: 0xff8a1f, fields: kept }],
  };
}

export async function postBrief(webhook: string, payload: ReturnType<typeof discordPayload>): Promise<void> {
  // Die Webhook-URL ist ein Geheimnis und darf in keiner Fehlermeldung stehen.
  if (!/^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(webhook)) throw new Error("DISCORD_WEBHOOK_URL ist keine Discord-Webhook-URL");
  const res = await fetch(webhook, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000),
  }).catch(() => { throw new Error("Discord nicht erreichbar"); });
  if (!res.ok) throw new Error(`Discord HTTP ${res.status}`);
}
