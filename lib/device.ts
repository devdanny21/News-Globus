/** Handy oder kleines Tablet: Touch als Haupteingabe und ein kleiner Bildschirm. Bekommt die leichte Fassung des Globus. */
export const isHandheld = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900;

/** Nächste Pixeldichte, wenn die Bildrate nicht reicht; sonst bleibt sie, wie sie ist. */
export function adaptRatio(ratio: number, fps: number, target = 45): number {
  return fps >= target ? ratio : Math.max(1, Math.round((ratio - (fps < 25 ? 0.5 : 0.25)) * 100) / 100);
}
