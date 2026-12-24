"""Erzeugt public/earth/ aus freien Quellen. Nur nötig, wenn sich das Aussehen ändern soll (braucht Pillow und numpy).

python3 scripts/build-earth.py TAG.jpg NACHT.jpg STRASSEN.geojson
TAG     NASA Blue Marble Dezember, world.topo.bathy.200412.3x21600x10800.jpg
NACHT   NASA Black Marble 2016, BlackMarble_2016_3km.jpg
STRASSEN  Natural Earth, ne_10m_roads.geojson
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "earth")
STEP = 0.015  # Grad pro Schritt in roads.bin


def ground(path):
    day = Image.open(path).convert("RGB").resize((8192, 4096), Image.LANCZOS)
    rgb = np.asarray(day, np.float32) / 255
    lum = rgb @ np.array([0.3, 0.59, 0.11], np.float32)
    water = np.clip((rgb[..., 2] - rgb[..., 0] - 0.02) / 0.08, 0, 1) * np.clip((0.5 - rgb[..., 0]) / 0.2, 0, 1)
    blur = np.asarray(Image.fromarray((lum * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(24)), np.float32) / 255
    # Helligkeit angleichen (Wüste und Schnee sonst weiß), Struktur verstärken.
    land = 0.27 + 0.16 * blur + 1.1 * np.clip(lum - blur, -0.2, 0.16)
    sea = 0.06 + 0.1 * lum
    grey = np.clip(land * (1 - water) + sea * water, 0, 1)
    image = Image.fromarray((grey * 255).astype(np.uint8))
    for width in (8192, 4096, 2048):
        image.resize((width, width // 2), Image.LANCZOS).save(f"{OUT}/ground-{width}.webp", quality=72, method=4)


def lights(path):
    """Helle Stellen der Nachtaufnahme als Punkte: lng, lat (int16) und Helligkeit (uint16), die hellsten zuerst."""
    night = np.asarray(Image.open(path).convert("RGB"), np.float32)
    # Städte sind gelblich, Eis und Mondlicht bläulich.
    glow = np.clip(night[..., 0] - 0.55 * night[..., 2] - 12, 0, None)
    glow[: int(glow.shape[0] * 0.09)] = 0  # Polarlicht und Eis
    glow[int(glow.shape[0] * 0.82):] = 0
    h, w = glow.shape
    cell = 3
    blocks = glow[: h // cell * cell, : w // cell * cell].reshape(h // cell, cell, w // cell, cell).transpose(0, 2, 1, 3).reshape(h // cell, w // cell, -1)
    peak, where = blocks.max(-1), blocks.argmax(-1)
    ys, xs = np.nonzero(peak > 14)
    value = peak[ys, xs]
    weight = value * np.cos(np.radians(90 - (ys * cell) / h * 180)) ** 0.5
    order = np.argsort(-weight)[:45000]
    ys, xs, value = ys[order], xs[order], value[order]
    spot = where[ys, xs]
    lat = 90 - (ys * cell + spot // cell + 0.5) / h * 180
    lng = (xs * cell + spot % cell + 0.5) / w * 360 - 180
    data = np.stack([lng / 180 * 32767, lat / 180 * 32767, value / value.max() * 32767], 1).astype("<i2")
    data.tofile(f"{OUT}/lights.bin")
    data[:22000].tofile(f"{OUT}/lights-lite.bin")  # fürs Handy
    print(len(data), "Lichter")


def simplify(p, tolerance):
    keep = np.zeros(len(p), bool)
    keep[[0, -1]] = True
    stack = [(0, len(p) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]
        q = p[a + 1 : b] - p[a]
        n = np.hypot(*d)
        dist = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / n if n > 0 else np.hypot(q[:, 0], q[:, 1])
        i = int(dist.argmax())
        if dist[i] > tolerance:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return p[keep]


def roads(path):
    """Je Straße: Startpunkt (2 × int16), Anzahl (uint16), dann Schritte (2 × int8). Hauptstraßen zuerst."""
    lines = []
    for f in json.load(open(path))["features"]:
        p = f["properties"]
        if not f["geometry"] or "ferry" in (p.get("featurecla") or "").lower() or "ferry" in (p.get("type") or "").lower():
            continue
        g = f["geometry"]
        for c in g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]:
            lines.append((p.get("scalerank") or 9, np.array(c, float)[:, :2]))
    lines.sort(key=lambda x: x[0])
    out = bytearray()
    points = main = 0
    for rank, line in lines:
        q = np.round(simplify(line, 0.03) / STEP).astype(int)
        steps = []
        for d in np.diff(q, axis=0):
            n = int(np.ceil(np.abs(d).max() / 127))
            if n:
                cuts = np.round(np.outer(np.arange(n + 1) / n, d)).astype(int)
                steps += np.diff(cuts, axis=0).tolist()
        if not steps:
            continue
        out += q[0].astype("<i2").tobytes() + np.uint16(len(steps)).tobytes() + np.array(steps, np.int8).tobytes()
        points += len(steps)
        if rank <= 6:
            main = len(out)
    open(f"{OUT}/roads.bin", "wb").write(out)
    open(f"{OUT}/roads-lite.bin", "wb").write(out[:main])  # fürs Handy nur Hauptstraßen
    print(len(lines), "Straßen,", points, "Schritte, Hauptstraßen bis Byte", main)


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    ground(sys.argv[1])
    lights(sys.argv[2])
    roads(sys.argv[3])
