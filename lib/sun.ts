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
