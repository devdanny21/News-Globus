"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import GlobeGl, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { altitudeFor, countryAt, type Shape } from "@/lib/geo";
import type { Country } from "@/lib/types";

const GEO = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/geo`;
const FOCUS_DELAY = 600;
const FLIGHT_MS = 1100;
/** Punkte schrumpfen beim Heranzoomen, sonst verdecken sie kleine Länder. */
const dotSize = (altitude: number) => Math.min(1.2, altitude ** 0.6);
const START = { lat: 32, lng: 12 };

type Arc = { startLat: number; startLng: number; endLat: number; endLng: number; count: number };
export type Target = { iso: string; key: number };
type Props = {
  countries: Map<string, Country>;
  withNews: Set<string>;
  focus: string | null;
  mentions: Map<string, number>;
  target: Target | null;
  panelOpen: boolean;
  onFocus: (iso: string) => void;
  onSelect: (iso: string) => void;
};

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function dotTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

export default function Globe({ countries, withNews, focus, mentions, target, panelOpen, onFocus, onSelect }: Props) {
  const globe = useRef<GlobeMethods | undefined>(undefined);
  const [size, setSize] = useState({ width: innerWidth, height: innerHeight });
  const [geo, setGeo] = useState<{ shapes: Shape[]; dots: Record<string, number[]> } | null>(null);
  const [ready, setReady] = useState(false);
  const pending = useRef<{ iso: string; timer: ReturnType<typeof setTimeout> } | null>(null);
  const flightEnds = useRef(0);
  const dotMaterial = useRef<THREE.PointsMaterial | null>(null);
  // Nur grobe Stufen, damit Zoomen nicht jedes Bild neu rendert.
  const [zoomStep, setZoomStep] = useState(2);
  const [still] = useState(reducedMotion);
  const [material] = useState(() => new THREE.MeshBasicMaterial({ color: "#14274d" }));

  useEffect(() => {
    const resize = () => setSize({ width: innerWidth, height: innerHeight });
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const load = (name: string) => fetch(`${GEO}/${name}`, { signal: abort.signal }).then((r) => r.json());
    Promise.all([load("shapes.json"), load("dots.json")])
      .then(([shapes, dots]) => setGeo({ shapes, dots }))
      .catch((e: unknown) => { if (!abort.signal.aborted) console.error("Geodaten fehlen", e); });
    return () => abort.abort();
  }, []);

  // Weiße Punkte: hell, wo es Nachrichten gibt, sonst gedämpft.
  useEffect(() => {
    const g = globe.current;
    if (!g || !ready || !geo) return;
    const positions: number[] = [];
    const colors: number[] = [];
    const bright = new THREE.Color("#ffffff");
    const dim = new THREE.Color("#5b719e");
    for (const [iso, list] of Object.entries(geo.dots)) {
      const color = withNews.has(iso) ? bright : dim;
      for (let i = 0; i < list.length; i += 2) {
        const { x, y, z } = g.getCoords((list[i] ?? 0) / 100, (list[i + 1] ?? 0) / 100, 0.004);
        positions.push(x, y, z);
        colors.push(color.r, color.g, color.b);
      }
    }
    const geometry = new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    const map = dotTexture();
    const points3d = new THREE.PointsMaterial({ size: dotSize(g.pointOfView().altitude), map, vertexColors: true, alphaTest: 0.4, transparent: true });
    const points = new THREE.Points(geometry, points3d);
    dotMaterial.current = points3d;
    const scene = g.scene();
    scene.add(points);
    return () => { scene.remove(points); geometry.dispose(); points3d.dispose(); map.dispose(); };
  }, [geo, ready, withNews]);

  // Einmaliger Auftakt: Anflug, danach langsame Drehung bis zur ersten Berührung.
  useEffect(() => {
    const g = globe.current;
    if (!g || !ready) return;
    const controls = g.controls();
    controls.minDistance = 104;
    controls.maxDistance = 480;
    const altitude = innerWidth < innerHeight ? 3.1 : 2;
    g.pointOfView({ ...START, altitude: still ? altitude : 3.8 });
    if (still) return;
    g.pointOfView({ ...START, altitude }, 1800);
    controls.autoRotateSpeed = 0.35;
    controls.autoRotate = true;
    const stop = () => { controls.autoRotate = false; };
    controls.addEventListener("start", stop);
    return () => controls.removeEventListener("start", stop);
  }, [ready, still]);

  useEffect(() => {
    const g = globe.current;
    const country = target && countries.get(target.iso);
    if (!g || !ready || !country) return;
    g.controls().autoRotate = false;
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    const duration = still ? 0 : FLIGHT_MS;
    flightEnds.current = performance.now() + duration + 200;
    g.pointOfView({ lat: country.lat, lng: country.lng, altitude: altitudeFor(country.span) }, duration);
  }, [target, ready, countries, still]);

  useEffect(() => () => { if (pending.current) clearTimeout(pending.current.timer); }, []);

  /** Übernimmt das Land in der Bildmitte nach kurzer Ruhe; über dem Ozean bleibt das letzte aktiv. */
  function handleMove({ lat, lng, altitude }: { lat: number; lng: number; altitude: number }) {
    if (dotMaterial.current) dotMaterial.current.size = dotSize(altitude);
    setZoomStep(2 ** Math.round(Math.log2(altitude)));
    if (!geo || performance.now() < flightEnds.current) return;
    const iso = countryAt(geo.shapes, lat, lng);
    if (pending.current?.iso === iso) return;
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = null;
    if (!iso || iso === focus) return;
    pending.current = { iso, timer: setTimeout(() => { pending.current = null; onFocus(iso); }, FOCUS_DELAY) };
  }

  const active = useMemo(() => geo?.shapes.filter((s) => s.iso === focus) ?? [], [geo, focus]);
  const arcs = useMemo(() => {
    const from = focus && countries.get(focus);
    if (!from) return [];
    return [...mentions].flatMap(([iso, count]): Arc[] => {
      const to = countries.get(iso);
      return to ? [{ startLat: from.lat, startLng: from.lng, endLat: to.lat, endLng: to.lng, count }] : [];
    });
  }, [countries, focus, mentions]);

  const wide = size.width >= 768;
  return (
    <GlobeGl
      ref={globe}
      width={size.width}
      height={size.height}
      globeOffset={panelOpen ? (wide ? [-210, 0] : [0, -size.height * 0.26]) : [0, 0]}
      backgroundColor="rgba(0,0,0,0)"
      globeMaterial={material}
      atmosphereColor="#7ea6ff"
      atmosphereAltitude={0.16}
      animateIn={false}
      onGlobeReady={() => setReady(true)}
      onZoom={handleMove}
      onGlobeClick={({ lat, lng }) => { const iso = geo && countryAt(geo.shapes, lat, lng); if (iso) onSelect(iso); }}
      onPolygonClick={(shape) => onSelect((shape as Shape).iso)}
      polygonsData={active}
      polygonGeoJsonGeometry="geometry"
      polygonAltitude={0.002}
      polygonCapColor={() => "rgba(255,138,31,0.9)"}
      polygonSideColor={() => "rgba(0,0,0,0)"}
      polygonStrokeColor={() => "#ffc48a"}
      polygonsTransitionDuration={0}
      arcsData={arcs}
      arcColor={() => ["rgba(255,138,31,0.95)", "rgba(255,214,170,0.95)"]}
      arcStroke={(d) => (0.2 + Math.min((d as Arc).count, 4) * 0.08) * Math.min(1, zoomStep)}
      arcAltitudeAutoScale={0.38}
      arcDashLength={still ? 1 : 0.45}
      arcDashGap={still ? 0 : 0.18}
      arcDashAnimateTime={still ? 0 : 2600}
      arcsTransitionDuration={0}
    />
  );
}
