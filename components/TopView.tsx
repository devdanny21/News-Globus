import { ui } from "@/lib/i18n";
import { localTitle, type Country, type Lang, type Story, type Top } from "@/lib/types";
import { ago } from "./CountryNews";

type Props = { top: Top | null; countries: Map<string, Country>; lang: Lang; now: number; onSelect: (iso: string) => void };

function Stories({ title, items, lang, now, extra }: { title: string; items: Story[]; lang: Lang; now: number; extra?: (i: number) => React.ReactNode }) {
  if (items.length === 0) return null;
  return (
    <section className="mt-7 first:mt-0">
      <h3 className="text-xl font-bold">{title}</h3>
      <ul>
        {items.map((a, i) => {
          const t = localTitle(a, lang);
          return (
            <li key={a.id} className="border-b border-white/10 py-3.5 last:border-0">
              <a href={a.url} target="_blank" rel="noopener noreferrer" lang={t.lang} dir="auto" className="block leading-snug font-semibold text-pretty decoration-1 underline-offset-3 hover:underline">{t.text}</a>
              <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-ash">
                {extra?.(i)}
                <span className="text-paper">{a.source}</span>
                {!extra && a.sources > 1 && <span>{a.sources} {ui[lang].sources}</span>}
                <time dateTime={a.publishedAt}>{ago(a.publishedAt, now, lang)}</time>
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function TopView({ top, countries, lang, now, onSelect }: Props) {
  const t = ui[lang];
  if (!top) return <p className="px-5 text-ash md:px-6">{t.notYet}</p>;
  const day = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6 md:px-6">
      <Stories title={t.ai} items={top.ai} lang={lang} now={now} />
      {top.cves.length > 0 && (
        <section className="mt-7 first:mt-0">
          <h3 className="text-xl font-bold">{t.cves}</h3>
          <p className="mt-1 text-sm text-pretty text-ash">{t.cvesText}</p>
          <ul>
            {top.cves.map((c) => (
              <li key={c.id} className="border-b border-white/10 py-3.5 last:border-0">
                <a href={`https://nvd.nist.gov/vuln/detail/${c.id}`} target="_blank" rel="noopener noreferrer" className="block leading-snug decoration-1 underline-offset-3 hover:underline">
                  <span className="font-semibold">{c.product}</span>
                  <span lang="en" className="mt-0.5 line-clamp-2 text-sm text-ash">{c.name}</span>
                </a>
                <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm text-ash">
                  <span className="text-paper tabular-nums">{c.id}</span>
                  <time dateTime={c.added}>{t.since} {day.format(new Date(c.added))}</time>
                  {c.ransomware && <span className="font-semibold text-alarm">Ransomware</span>}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Stories title={t.cyber} items={top.cyber} lang={lang} now={now} />
      <Stories title={t.world} items={top.world} lang={lang} now={now} extra={(i) => {
        const s = top.world[i]!;
        return <><button onClick={() => onSelect(s.iso)} className="font-semibold text-arc hover:underline">{countries.get(s.iso)?.[lang] ?? s.iso}</button><span>{s.countries} {t.countries}</span></>;
      }} />
    </div>
  );
}
