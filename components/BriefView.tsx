import { regionNames, ui } from "@/lib/i18n";
import type { Brief, Country, Lang } from "@/lib/types";

export function BriefView({ brief, countries, lang, onSelect }: { brief: Brief | null; countries: Map<string, Country>; lang: Lang; onSelect: (iso: string) => void }) {
  if (!brief || brief.sections.length === 0) return <p className="px-5 md:px-6 text-ash">{ui[lang].briefEmpty}</p>;
  const day = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${brief.date}T12:00:00Z`));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 md:px-6 pb-6">
      <p className="text-ash">{day}</p>
      {brief.sections.map(({ region, items }) => (
        <section key={region} className="mt-6">
          <h3 className="text-xl font-bold">{regionNames[lang][region]}</h3>
          <ul>
            {items.map((item) => (
              <li key={item.url} className="border-b border-white/10 py-3 last:border-0">
                <p dir="auto" className="leading-snug text-pretty">{item[lang]}</p>
                <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm">
                  <button onClick={() => onSelect(item.iso)} className="font-semibold text-arc hover:underline">{countries.get(item.iso)?.[lang] ?? item.iso}</button>
                  <a href={item.url} target="_blank" rel="noopener noreferrer" className="text-ash hover:underline">{item.source}</a>
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="mt-6 text-sm text-ash">{brief.summarized ? ui[lang].briefModel : ui[lang].briefPlain}</p>
    </div>
  );
}
