"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { ui } from "@/lib/i18n";
import type { Lang } from "@/lib/types";

/** Glasfläche für Länder und Tagesüberblick: rechts am Rand, auf dem Handy von unten. */
export function Panel({ title, lang, onClose, children }: { title: string; lang: Lang; onClose: () => void; children: React.ReactNode }) {
  const close = useRef<HTMLButtonElement>(null);
  const still = useReducedMotion();
  useEffect(() => {
    const before = document.activeElement;
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    };
  }, [onClose]);
  return (
    <motion.section
      aria-label={title}
      initial={still ? false : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className="glass fixed inset-x-0 bottom-0 z-20 flex h-[56dvh] flex-col rounded-t-3xl md:inset-x-auto md:top-4 md:right-4 md:bottom-4 md:h-auto md:w-105 md:rounded-3xl"
    >
      <header className="flex items-start justify-between gap-4 px-6 pt-5 pb-3">
        <h2 className="text-3xl leading-tight font-bold tracking-tight text-balance">{title}</h2>
        <button ref={close} onClick={onClose} aria-label={ui[lang].close} className="-mr-2 grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
          <svg viewBox="0 0 20 20" className="size-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M4 4l12 12M16 4L4 16" /></svg>
        </button>
      </header>
      {children}
    </motion.section>
  );
}
