import { geoCircle, geoDistance, geoEquirectangular, geoPath } from "d3-geo";
import type { Shape } from "./geo.ts";

const RAD = Math.PI / 180;

/** Punkt, über dem die Sonne gerade senkrecht steht (Näherung, auf etwa ein halbes Grad genau). */
export function subsolarPoint(now: Date): { lat: number; lng: number } {
  const days = now.getTime() / 86_400_000 - 10957.5; // seit J2000
  const g = (357.529 + 0.98560028 * days) * RAD;
  const q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = 23.439 * RAD;
  const ascension = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
  const sidereal = 280.46062 + 360.98564737 * days;
  return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / RAD, lng: ((((ascension - sidereal + 180) % 360) + 360) % 360) - 180 };
}

/** 1 am Tag, 0 in der Nacht, dazwischen Dämmerung. */
export function daylight(sun: { lat: number; lng: number }, lat: number, lng: number): number {
  const angle = geoDistance([sun.lng, sun.lat], [lng, lat]) / RAD;
  return Math.min(1, Math.max(0, (98 - angle) / 14));
}

/** Malt Länder und Nachtseite auf ein Bild. So braucht der Globus dafür nur eine einzige Textur. */
export function paintEarth(canvas: HTMLCanvasElement, shapes: Shape[], covered: ReadonlySet<string>, sun: { lat: number; lng: number }): void {
  const { width, height } = canvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const path = geoPath(geoEquirectangular().translate([width / 2, height / 2]).scale(width / (2 * Math.PI)), ctx);
  ctx.fillStyle = "#0a0a0b";
  ctx.fillRect(0, 0, width, height);
  for (const [color, wanted] of [["#232322", false], ["#3b3a38", true]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (const s of shapes) if (covered.has(s.iso) === wanted) path(s.geometry);
    ctx.fill();
  }
  // Viele feine Kreise um den Gegenpunkt der Sonne ergeben eine weiche Dämmerung.
  const night = geoCircle().center([sun.lng + 180, -sun.lat]).precision(3);
  ctx.fillStyle = "rgba(0,0,0,0.046)";
  for (let radius = 96; radius >= 82; radius -= 0.5) {
    ctx.beginPath();
    path(night.radius(radius)());
    ctx.fill();
  }
}
