import { geoDistance } from "d3-geo";
import type { City } from "./types.ts";

/** Takt der Bogenketten. Alle Flugzeiten sind Vielfache davon, damit React höchstens zweimal pro Sekunde rendert. */
export const TICK_MS = 500;
export type Arc = { id: number; from: City; to: City; born: number; ticks: number };
export type Ring = { id: number; city: City; born: number };
type Chain = { at: City; next: number };

/** Kurze und lange Sprünge gemischt: meist eine nahe, manchmal eine beliebige Stadt. */
export function nextCity(cities: City[], from: City, random: () => number): City {
  const pick = () => cities[Math.floor(random() * cities.length)] ?? from;
  const pool = Array.from({ length: random() < 0.6 ? 24 : 1 }, pick).filter((c) => c !== from);
  const distance = (c: City) => geoDistance([from.lng, from.lat], [c.lng, c.lat]);
  return pool.toSorted((a, b) => distance(a) - distance(b))[0] ?? cities.find((c) => c !== from) ?? from;
}

/**
 * Reine Dekoration, keine echten Datenströme. Jede Kette startet dort, wo ihr letzter Bogen gelandet ist.
 * Pro Kette sind höchstens zwei Bögen sichtbar: der fliegende und der ausklingende.
 */
export function createArcs(cities: City[], maxArcs: number, random: () => number = Math.random) {
  let tick = 0;
  let id = 0;
  let arcs: Arc[] = [];
  let rings: Ring[] = [];
  const count = Math.floor(maxArcs / 2);
  const chains: Chain[] = Array.from({ length: count }, (_, i) => ({ at: cities[Math.floor(random() * cities.length)]!, next: i % 6 }));
  return function step(): { arcs: Arc[]; rings: Ring[] } {
    const landed = arcs.filter((a) => tick === a.born + a.ticks);
    rings = [...rings.filter((r) => tick - r.born < 3), ...landed.map((a) => ({ id: a.id, city: a.to, born: tick }))];
    arcs = arcs.filter((a) => tick < a.born + a.ticks * 2);
    for (const chain of chains) {
      if (tick < chain.next) continue;
      const to = nextCity(cities, chain.at, random);
      const far = geoDistance([chain.at.lng, chain.at.lat], [to.lng, to.lat]);
      const ticks = far < 0.3 ? 2 : far < 1 ? 3 : 4;
      arcs = [...arcs, { id: id++, from: chain.at, to, born: tick, ticks }];
      chain.at = to;
      chain.next = tick + ticks;
    }
    // Ein kurzer Bogen nach einem langen könnte die Obergrenze reißen: älteste zuerst weg.
    if (arcs.length > maxArcs) arcs = arcs.slice(-maxArcs);
    tick++;
    return { arcs, rings };
  };
}
