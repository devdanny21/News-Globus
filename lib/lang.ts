import { useSyncExternalStore } from "react";
import type { Lang } from "./types.ts";

const KEY = "lang";
const listeners = new Set<() => void>();
let chosen: Lang | null = null;

function current(): Lang {
  if (chosen) return chosen;
  let stored: string | null = null;
  try { stored = localStorage.getItem(KEY); } catch { /* Speicher gesperrt */ }
  chosen = stored === "de" || stored === "en" ? stored : navigator.language.startsWith("de") ? "de" : "en";
  document.documentElement.lang = chosen;
  return chosen;
}

export function setLang(lang: Lang): void {
  chosen = lang;
  document.documentElement.lang = lang;
  try { localStorage.setItem(KEY, lang); } catch { /* gilt dann nur für diesen Besuch */ }
  listeners.forEach((l) => l());
}

export const useLang = (): Lang =>
  useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, current, () => "de");
