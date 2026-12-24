import * as THREE from "three";

const BASE = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/earth`;
const ROAD_STEP = 0.015; // wie in scripts/build-earth.py
const PHONE_ROADS = 251_130; // Hauptstraßen stehen in roads.bin zuerst
const PHONE_LIGHTS = 22_000;

const SURFACE = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

// Graue Erde: am Tag etwas heller, nachts fast schwarz, am Rand blaue Luft.
const GROUND = /* glsl */ `
uniform sampler2D ground;
uniform vec3 sun;
uniform float ready;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vec3 normal = normalize(vWorld);
  vec3 view = normalize(cameraPosition - vWorld);
  float height = dot(normal, sun);
  float light = smoothstep(-0.15, 0.35, height);
  float grey = texture2D(ground, vUv).r;
  vec3 color = vec3(0.94, 0.97, 1.0) * grey * mix(0.2, 0.62, light);
  float rim = 1.0 - max(dot(normal, view), 0.0);
  float day = smoothstep(-0.3, 0.4, height);
  color += vec3(0.05, 0.3, 0.85) * pow(rim, 4.0) * (0.12 + 0.9 * day);
  color += vec3(0.55, 0.8, 1.0) * pow(rim, 12.0) * 0.7 * day;
  gl_FragColor = vec4(color * ready, 1.0);
  #include <colorspace_fragment>
}`;

const LIGHT_VERTEX = /* glsl */ `
attribute float glow;
uniform vec3 sun;
uniform float size;
uniform float strength;
varying float vGlow;
void main() {
  float night = 1.0 - smoothstep(-0.12, 0.06, dot(normalize(position), sun));
  // Am Rand der Kugel lägen sonst alle Punkte übereinander.
  float facing = smoothstep(0.05, 0.4, dot(normalize(position), normalize(cameraPosition - position)));
  vGlow = night * facing * strength * (0.3 + 0.7 * sqrt(glow));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = night > 0.0 ? size * (0.8 + 0.9 * glow) : 0.0;
}`;
const LIGHT_FRAGMENT = /* glsl */ `
varying float vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(mix(vec3(1.0, 0.34, 0.03), vec3(1.0, 0.5, 0.09), vGlow), vGlow * smoothstep(1.0, 0.35, d));
  #include <colorspace_fragment>
}`;

type Place = (lat: number, lng: number, altitude: number) => { x: number; y: number; z: number };

export function createEarth() {
  const sun = { value: new THREE.Vector3(1, 0, 0) };
  const ground: { value: THREE.Texture | null } = { value: null };
  const ready = { value: 0 };
  const size = { value: 1 };
  const strength = { value: 1 };
  return {
    sun, ground, ready, size, strength,
    surface: new THREE.ShaderMaterial({ uniforms: { sun, ground, ready }, vertexShader: `varying vec2 vUv;${SURFACE}`, fragmentShader: GROUND }),
    lights: new THREE.ShaderMaterial({ uniforms: { sun, size, strength }, vertexShader: LIGHT_VERTEX, fragmentShader: LIGHT_FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    roads: new THREE.LineBasicMaterial({ color: "#a9adb3", transparent: true, opacity: 0, depthWrite: false }),
  };
}
export type Earth = ReturnType<typeof createEarth>;

/** Von weitem bleiben die Straßen eine feine Struktur, beim Heranzoomen treten sie hervor. Lichter wachsen kaum mit. */
export function zoomEarth(earth: Earth, altitude: number, ratio: number): void {
  const near = Math.min(1, Math.max(0, (2.2 - altitude) / 1.9));
  earth.roads.opacity = 0.08 + 0.2 * near;
  earth.size.value = (1.05 + 0.75 * near) * ratio;
  earth.strength.value = 0.5 + 0.5 * near;
}

/** Straßen als Linienstücke. Format siehe scripts/build-earth.py. */
export function readRoads(buffer: ArrayBuffer, limit: number, place: Place): Float32Array {
  const view = new DataView(buffer);
  const end = Math.min(limit, buffer.byteLength);
  const out: number[] = [];
  for (let at = 0; at < end; ) {
    let lng = view.getInt16(at, true);
    let lat = view.getInt16(at + 2, true);
    const steps = view.getUint16(at + 4, true);
    at += 6;
    let from = place(lat * ROAD_STEP, lng * ROAD_STEP, 0.001);
    for (let i = 0; i < steps; i++, at += 2) {
      lng += view.getInt8(at);
      lat += view.getInt8(at + 1);
      const to = place(lat * ROAD_STEP, lng * ROAD_STEP, 0.001);
      out.push(from.x, from.y, from.z, to.x, to.y, to.z);
      from = to;
    }
  }
  return new Float32Array(out);
}

export function readLights(buffer: ArrayBuffer, limit: number, place: Place): { position: Float32Array; glow: Float32Array } {
  const raw = new Int16Array(buffer);
  const count = Math.min(limit, raw.length / 3);
  const position = new Float32Array(count * 3);
  const glow = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const { x, y, z } = place((raw[i * 3 + 1]! / 32767) * 180, (raw[i * 3]! / 32767) * 180, 0.002);
    position.set([x, y, z], i * 3);
    glow[i] = raw[i * 3 + 2]! / 32767;
  }
  return { position, glow };
}

async function get(name: string, signal: AbortSignal): Promise<Response> {
  const res = await fetch(`${BASE}/${name}`, { signal });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  return res;
}

/** Lädt Boden, Lichter und Straßen. Erst ein kleines Bodenbild für den schnellen Start, danach das scharfe. */
export function loadEarth(earth: Earth, scene: THREE.Scene, place: Place, lite: boolean, maxSize: number): () => void {
  const abort = new AbortController();
  const { signal } = abort;
  const added: (THREE.Points | THREE.LineSegments)[] = [];
  const free = (t: THREE.Texture | null) => { t?.dispose(); (t?.image as ImageBitmap | undefined)?.close(); };
  const add = (object: THREE.Points | THREE.LineSegments) => { added.push(object); scene.add(object); };

  const ground = async (width: number) => {
    // Entpackt abseits des Haupt-Threads, sonst stockt das Bild.
    const image = await createImageBitmap(await (await get(`ground-${width}.webp`, signal)).blob(), { imageOrientation: "flipY", colorSpaceConversion: "none" });
    if (signal.aborted) return image.close();
    const texture = new THREE.Texture(image);
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = lite ? 4 : 8;
    texture.needsUpdate = true;
    const old = earth.ground.value;
    earth.ground.value = texture;
    earth.ready.value = 1;
    free(old);
  };
  const lights = async () => {
    const { position, glow } = readLights(await (await get("lights.bin", signal)).arrayBuffer(), lite ? PHONE_LIGHTS : Infinity, place);
    if (signal.aborted) return;
    const geometry = new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(position, 3)).setAttribute("glow", new THREE.BufferAttribute(glow, 1));
    add(new THREE.Points(geometry, earth.lights));
  };
  const roads = async () => {
    const lines = readRoads(await (await get("roads.bin", signal)).arrayBuffer(), lite ? PHONE_ROADS : Infinity, place);
    if (signal.aborted) return;
    add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(lines, 3)), earth.roads));
  };
  void (async () => {
    await Promise.all([ground(2048), lights()]);
    await new Promise((r) => setTimeout(r, 2400)); // nicht mitten im Auftakt
    if (signal.aborted) return;
    await roads();
    await ground(lite || maxSize < 8192 ? 4096 : 8192);
  })().catch((e: unknown) => { if (!signal.aborted) console.error("Erddaten fehlen", e); });

  return () => {
    abort.abort();
    for (const object of added) { scene.remove(object); object.geometry.dispose(); }
    free(earth.ground.value);
    earth.ground.value = null;
    earth.ready.value = 0;
  };
}
