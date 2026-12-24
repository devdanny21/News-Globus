"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import GlobeGl, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import cityList from "@/data/cities.json";
import { TICK_MS, createArcs, type Arc, type Ring } from "@/lib/arcs";
import { COVERED } from "@/lib/covered";
import { countryAt, countryNear, type Shape } from "@/lib/geo";
import type { City, Country, Lang } from "@/lib/types";

const SHAPES = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/geo/shapes.json`;
const CITIES: City[] = cityList;
const FOCUS_CHECK_MS = 200;
const FOCUS_DELAY = 600;
const RESUME_MS = 5000;
const FLIGHT_MS = 1100;
const INTRO_MS = 2200;
// Auf dieser Breite ziehen Südeuropa, Türkei, China, Japan und die USA vorbei.
const START = { lat: 42, lng: 12 };
const PANEL = 432;

export type Target = { lat: number; lng: number; altitude: number; key: number };
type Props = {
  countries: Map<string, Country>;
  lang: Lang;
  focus: string | null;
  pinned: boolean;
  target: Target | null;
  onFocus: (iso: string) => void;
  onSelect: (iso: string) => void;
};
type View = { lat: number; lng: number; altitude: number };

// Feste Funktionen außerhalb der Komponente, damit der Globus nicht bei jedem Bogen alles neu berechnet.
const arcStartLat = (d: object) => (d as Arc).from.lat;
const arcStartLng = (d: object) => (d as Arc).from.lng;
const arcEndLat = (d: object) => (d as Arc).to.lat;
const arcEndLng = (d: object) => (d as Arc).to.lng;
const arcTime = (d: object) => (d as Arc).ticks * TICK_MS;
const arcColor = () => ["rgba(255,106,0,0.35)", "#ff6a00", "#fff0e0"];
const ringLat = (d: object) => (d as Ring).city.lat;
const ringLng = (d: object) => (d as Ring).city.lng;
const ringColor = () => (t: number) => `rgba(255,140,50,${(1 - t) ** 1.5})`;
const cityLat = (d: object) => (d as City).lat;
const cityLng = (d: object) => (d as City).lng;
const clearSide = () => "rgba(0,0,0,0)";

function cityLights(g: GlobeMethods): { points: THREE.Points; flash: (city: City, on: boolean) => void; dispose: () => void } {
  const base = new THREE.Color("#c96a2a");
  const lit = new THREE.Color("#ffffff");
  const positions = CITIES.flatMap((c) => { const { x, y, z } = g.getCoords(c.lat, c.lng, 0.008); return [x, y, z]; });
  const colors = new THREE.Float32BufferAttribute(CITIES.flatMap(() => [base.r, base.g, base.b]), 3);
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3)).setAttribute("color", colors);
  // Feste Größe in Pixeln: kleine Lichter, auch beim Heranzoomen.
  const material = new THREE.PointsMaterial({ size: 2.2 * Math.min(devicePixelRatio, 2), sizeAttenuation: false, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  return {
    points: new THREE.Points(geometry, material),
    flash(city, on) {
      const c = on ? lit : base;
      colors.setXYZ(CITIES.indexOf(city), c.r, c.g, c.b);
      colors.needsUpdate = true;
    },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

function starField(): THREE.Points {
  const positions = Array.from({ length: 900 }, () => {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(1500 + Math.random() * 1500);
    return [v.x, v.y, v.z];
  }).flat();
  const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Points(geometry, new THREE.PointsMaterial({ color: "#8a8a8a", size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.55 }));
}

/** Größte Städte zuerst, nur die Vorderseite, ohne Überlappung. */
function visibleLabels(g: GlobeMethods, view: View, lang: Lang, width: number, height: number): City[] {
  if (view.altitude > 1.1) return [];
  const radius = Math.min(60, 12 + view.altitude * 55);
  const rad = Math.PI / 180;
  const boxes: [number, number, number, number][] = [];
  const shown: City[] = [];
  for (const c of CITIES) {
    const cos = Math.sin(view.lat * rad) * Math.sin(c.lat * rad) + Math.cos(view.lat * rad) * Math.cos(c.lat * rad) * Math.cos((c.lng - view.lng) * rad);
    if (cos < Math.cos(radius * rad)) continue;
    const { x, y } = g.getScreenCoords(c.lat, c.lng, 0.008);
    const w = c[lang].length * 8.5 + 24;
    const box: [number, number, number, number] = [x - w / 2, y - 26, x + w / 2, y + 4];
    if (box[0] < 0 || box[2] > width || box[1] < 70 || box[3] > height) continue;
    if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    boxes.push(box);
    shown.push(c);
    if (shown.length >= 18) break;
  }
  return shown;
}

export default function Globe({ countries, lang, focus, pinned, target, onFocus, onSelect }: Props) {
  const globe = useRef<GlobeMethods | undefined>(undefined);
  const lights = useRef<ReturnType<typeof cityLights> | null>(null);
  const pending = useRef<{ iso: string; since: number } | null>(null);
  const flightEnds = useRef(0);
  const [size, setSize] = useState({ width: innerWidth, height: innerHeight });
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [ready, setReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [labels, setLabels] = useState<City[]>([]);
  const [show, setShow] = useState<{ arcs: Arc[]; rings: Ring[] }>({ arcs: [], rings: [] });
  const [still] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [material] = useState(() => new THREE.MeshBasicMaterial({ color: "#050505" }));
  const wide = size.width >= 768;

  useEffect(() => {
    const resize = () => setSize({ width: innerWidth, height: innerHeight });
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    fetch(SHAPES, { signal: abort.signal })
      .then((r) => r.json())
      .then(setShapes)
      .catch((e: unknown) => { if (!abort.signal.aborted) console.error("Geodaten fehlen", e); });
    return () => abort.abort();
  }, []);

  // Szene: Sterne, Städte, Pixeldichte, Zoomgrenzen. Bei verstecktem Tab steht alles still.
  useEffect(() => {
    const g = globe.current;
    if (!g || !ready) return;
    g.renderer().setPixelRatio(Math.min(devicePixelRatio, 2));
    const controls = g.controls();
    controls.minDistance = 112;
    controls.maxDistance = 420;
    controls.autoRotateSpeed = 0.4;
    const cities = cityLights(g);
    const stars = starField();
    lights.current = cities;
    g.scene().add(cities.points, stars);
    const visibility = () => (document.hidden ? g.pauseAnimation() : g.resumeAnimation());
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      g.scene().remove(cities.points, stars);
      cities.dispose();
      stars.geometry.dispose();
      (stars.material as THREE.Material).dispose();
      lights.current = null;
    };
  }, [ready]);

  // Auftakt: heranzoomen, danach starten die Bögen. Jede Eingabe überspringt ihn.
  useEffect(() => {
    const g = globe.current;
    if (!g || !ready || introDone) return;
    const altitude = innerWidth < 768 ? 2.9 : 1.9;
    const finish = () => {
      g.pointOfView({ ...START, altitude }, 0);
      setIntroDone(true);
    };
    if (still) {
      const t = setTimeout(finish, 0);
      return () => clearTimeout(t);
    }
    g.pointOfView({ ...START, lng: START.lng - 50, altitude: 4 }, 0);
    g.pointOfView({ ...START, altitude }, INTRO_MS);
    const timer = setTimeout(() => setIntroDone(true), INTRO_MS);
    addEventListener("pointerdown", finish, { once: true });
    addEventListener("keydown", finish, { once: true });
    return () => {
      clearTimeout(timer);
      removeEventListener("pointerdown", finish);
      removeEventListener("keydown", finish);
    };
  }, [ready, introDone, still]);

  // Drehung: Pause bei Eingabe und fixiertem Land, nach fünf ruhigen Sekunden geht es weiter.
  useEffect(() => {
    const g = globe.current;
    if (!g || !introDone || still) return;
    const controls = g.controls();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = () => { clearTimeout(timer); controls.autoRotate = false; };
    const resumeLater = () => { clearTimeout(timer); if (!pinned) timer = setTimeout(() => { controls.autoRotate = true; }, RESUME_MS); };
    const wheel = () => { stop(); resumeLater(); };
    if (pinned) controls.autoRotate = false;
    else if (target) wheel();
    else controls.autoRotate = true;
    const canvas = g.renderer().domElement;
    controls.addEventListener("start", stop);
    controls.addEventListener("end", resumeLater);
    canvas.addEventListener("wheel", wheel, { passive: true });
    return () => {
      clearTimeout(timer);
      controls.removeEventListener("start", stop);
      controls.removeEventListener("end", resumeLater);
      canvas.removeEventListener("wheel", wheel);
    };
  }, [introDone, still, pinned, target]);

  useEffect(() => {
    const g = globe.current;
    if (!g || !ready || !target) return;
    const duration = still ? 0 : FLIGHT_MS;
    flightEnds.current = performance.now() + duration;
    g.controls().autoRotate = false;
    const { lat, lng, altitude } = target;
    g.pointOfView({ lat, lng, altitude }, duration);
  }, [target, ready, still]);

  // Fünfmal pro Sekunde: Welches Land liegt in der Mitte, welche Städtenamen passen?
  useEffect(() => {
    if (!introDone || shapes.length === 0) return;
    let last = "";
    const timer = setInterval(() => {
      const g = globe.current;
      if (!g || document.hidden) return;
      const view = g.pointOfView();
      const key = `${view.lat.toFixed(2)},${view.lng.toFixed(2)},${view.altitude.toFixed(3)},${lang},${size.width}`;
      const moved = key !== last;
      last = key;
      if (moved) {
        const next = visibleLabels(g, view, lang, size.width - (wide ? PANEL : 0), size.height);
        setLabels((old) => (old.length === next.length && old.every((c, i) => c === next[i]) ? old : next));
      }
      if (pinned || performance.now() < flightEnds.current) { pending.current = null; return; }
      if (!moved && !pending.current) return;
      const iso = countryAt(shapes, view.lat, view.lng);
      // Über dem Ozean bleibt das letzte Land aktiv.
      if (!iso || iso === focus) { pending.current = null; return; }
      if (pending.current?.iso !== iso) pending.current = { iso, since: performance.now() };
      else if (performance.now() - pending.current.since >= FOCUS_DELAY) { pending.current = null; onFocus(iso); }
    }, FOCUS_CHECK_MS);
    return () => clearInterval(timer);
  }, [introDone, shapes, focus, pinned, lang, size, wide, onFocus]);

  useEffect(() => {
    if (!introDone || still) return;
    const step = createArcs(CITIES.slice(0, 260), wide ? 24 : 10);
    const timer = setInterval(() => {
      if (document.hidden) return;
      const next = step();
      for (const ring of next.rings) lights.current?.flash(ring.city, true);
      setShow((old) => {
        for (const ring of old.rings) if (!next.rings.some((r) => r.city === ring.city)) lights.current?.flash(ring.city, false);
        return next;
      });
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [introDone, still, wide]);

  const altitude = useCallback((d: object) => ((d as Shape).iso === focus ? 0.014 : 0.004), [focus]);
  const cap = useCallback((d: object) => {
    const { iso } = d as Shape;
    return iso === focus ? "rgba(74,32,4,0.96)" : COVERED.has(iso) ? "#171717" : "#0c0c0c";
  }, [focus]);
  const stroke = useCallback((d: object) => ((d as Shape).iso === focus ? "#ff6a00" : "#444444"), [focus]);
  const label = useCallback((d: object) => {
    const el = document.createElement("div");
    el.className = "city-label";
    el.textContent = (d as City)[lang];
    return el;
  }, [lang]);
  const offset = useMemo<[number, number]>(() => (wide ? [-PANEL / 2, 0] : [0, -size.height * (pinned ? 0.24 : 0.09)]), [wide, size.height, pinned]);

  function click({ lat, lng }: { lat: number; lng: number }) {
    const reach = Math.min(1.6, (globe.current?.pointOfView().altitude ?? 1) * 0.9);
    const iso = countryNear(shapes, countries.values(), lat, lng, reach);
    if (iso) onSelect(iso);
  }

  return (
    <GlobeGl
      ref={globe}
      width={size.width}
      height={size.height}
      globeOffset={offset}
      backgroundColor="#000000"
      globeMaterial={material}
      atmosphereColor="#ff6a00"
      atmosphereAltitude={0.11}
      animateIn={false}
      onGlobeReady={() => setReady(true)}
      onGlobeClick={click}
      onPolygonClick={(_, __, coords) => click(coords)}
      polygonsData={shapes}
      polygonGeoJsonGeometry="geometry"
      polygonAltitude={altitude}
      polygonCapColor={cap}
      polygonSideColor={clearSide}
      polygonStrokeColor={stroke}
      polygonsTransitionDuration={still ? 0 : 350}
      arcsData={show.arcs}
      arcStartLat={arcStartLat}
      arcStartLng={arcStartLng}
      arcEndLat={arcEndLat}
      arcEndLng={arcEndLng}
      arcColor={arcColor}
      arcStroke={0.32}
      arcAltitudeAutoScale={0.42}
      arcDashLength={0.5}
      arcDashGap={2}
      arcDashInitialGap={1}
      arcDashAnimateTime={arcTime}
      arcsTransitionDuration={0}
      ringsData={show.rings}
      ringLat={ringLat}
      ringLng={ringLng}
      ringColor={ringColor}
      ringMaxRadius={2.2}
      ringPropagationSpeed={2}
      ringRepeatPeriod={0}
      htmlElementsData={labels}
      htmlLat={cityLat}
      htmlLng={cityLng}
      htmlAltitude={0.008}
      htmlElement={label}
      htmlTransitionDuration={0}
    />
  );
}
