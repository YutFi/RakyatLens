"""Centre point for each official district, for the "nearest district" fallback.

Called from tools/collect_geo.py, which adds "lat", "lon", "src" (and "seat" when it came from a town) to each
district row of geo.json. The Geography workflow (.github/workflows/collect_geo.yml) runs it on GitHub, so nothing
is installed on anyone's device and nothing is committed by hand.

Source order, per district:
  1. Boundary centroid. geoBoundaries ADM2 for Malaysia (CC BY 4.0, fetched from GitHub at run time). The centre is the
     area-weighted centroid of the district polygon(s). Names are matched to the DOSM names in geo.json; ALIASES covers
     known spelling differences, and any name still unmatched is logged.
  2. Seat town. For districts with no boundary match, the seat named in tools/district_seats.json is looked up in a
     free city list (Wikidata cities, CC0, one pinned npm release). Only towns that the list contains get a centre.
  3. Otherwise the district has no centre and the app leaves it out of the nearest-district search.

Stdlib only. Any network failure is logged and skipped, so a failed fetch never stops the Geography update.
"""
import io
import json
import os
import sys
import tarfile
import unicodedata
import urllib.request

BOUNDARY_URL = ("https://github.com/wmgeolab/geoBoundaries/raw/main/releaseData/gbOpen/MYS/ADM2/"
                "geoBoundaries-MYS-ADM2.geojson")
CITY_PKG_URL = "https://registry.npmjs.org/@geomelon/malaysia/-/malaysia-1.0.0.tgz"
HERE = os.path.dirname(os.path.abspath(__file__))
SEATS = os.path.join(HERE, "district_seats.json")

# Boundary name -> DOSM name, for spellings that differ. Extend when the log shows an unmatched name.
ALIASES = {
    "Cameron Highland": "Cameron Highlands",
    # Found in the first GitHub run (log: "boundary names with no district match")
    "Kuala Lumpur": "W.P. Kuala Lumpur",
    "Labuan": "W.P. Labuan",
    "Kulaijaya": "Kulai",
    "Nabawan / Persiangan": "Nabawan",
}


def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    s = s.lower().replace("w.p.", "wp ").replace("w.p ", "wp ").replace(".", " ").replace(",", " ")
    return " ".join(s.split())


# ---------- 1. boundary centroids ----------

def _ring_centroid(ring):
    a = cx = cy = 0.0
    for i in range(len(ring) - 1):
        x0, y0 = ring[i]
        x1, y1 = ring[i + 1]
        cross = x0 * y1 - x1 * y0
        a += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(a) < 1e-12:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return sum(xs) / len(xs), sum(ys) / len(ys), 0.0
    return cx / (3 * a), cy / (3 * a), a / 2


def geometry_centre(geom):
    """(lon, lat) of the area-weighted centre of a Polygon or MultiPolygon. Holes count against the area."""
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    total = sx = sy = 0.0
    for poly in polys:
        for k, ring in enumerate(poly):
            cx, cy, area = _ring_centroid(ring)
            w = abs(area) if k == 0 else -abs(area)
            sx += cx * w
            sy += cy * w
            total += w
    if total == 0:
        raise ValueError("zero-area geometry")
    return sx / total, sy / total


def boundary_centres(districts, geojson):
    """Pure. districts: [{s, n}]. geojson: parsed geoBoundaries FeatureCollection.
    Returns ({(s, n): (lat, lon)}, [unmatched boundary names])."""
    by_norm = {}
    for d in districts:
        by_norm.setdefault(norm(d["n"]), []).append((d["s"], d["n"]))
    out, unmatched = {}, []
    for f in geojson.get("features", []):
        props = f.get("properties") or {}
        name = props.get("shapeName") or props.get("NAME_2") or ""
        cands = by_norm.get(norm(ALIASES.get(name, name)), [])
        if len(cands) != 1:
            unmatched.append(name)
            continue
        lon, lat = geometry_centre(f["geometry"])
        out[cands[0]] = (round(lat, 3), round(lon, 3))
    return out, unmatched


# ---------- 2. seat towns ----------

def load_cities(url=CITY_PKG_URL):
    with urllib.request.urlopen(url, timeout=120) as r:
        blob = r.read()
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tf:
        data = json.load(tf.extractfile("package/data.json"))
    return [{"name": c["name"], "lat": c["latitude"], "lon": c["longitude"], "pop": c.get("population") or 0}
            for c in data["cities"] if c.get("latitude") is not None and c.get("longitude") is not None]


def seat_centres(districts, seats, cities, skip=()):
    """Pure. seats: {"State|District": [town names]}. Returns {(s, n): [(lat, lon, town), ...]}: every listed town that
    the city list has, so a big district can have more than one point (Petaling: Petaling Jaya and Shah Alam)."""
    idx = {}
    for c in cities:
        k = norm(c["name"])
        if k not in idx or c["pop"] > idx[k]["pop"]:
            idx[k] = c
    out = {}
    for d in districts:
        key = (d["s"], d["n"])
        if key in skip:
            continue
        for town in seats.get(f'{d["s"]}|{d["n"]}', []):
            c = idx.get(norm(town))
            if c:
                out.setdefault(key, []).append((round(c["lat"], 3), round(c["lon"], 3), town))
    return out


# ---------- glue ----------

def _log(msg):
    sys.stderr.write(f"district centres: {msg}\n")


def add_centres(rows):
    """Adds lat, lon, src (and seat for town centres) to each district row, in place.
    Returns the number of districts with a centre. Never raises on a network failure."""
    try:
        with urllib.request.urlopen(BOUNDARY_URL, timeout=120) as r:
            gj = json.loads(r.read())
        bc, unmatched = boundary_centres([{"s": x["s"], "n": x["n"]} for x in rows], gj)
    except Exception as e:  # network, LFS pointer instead of JSON, or bad file
        _log(f"boundary file not used ({e.__class__.__name__}: {e})")
        bc, unmatched = {}, []
    for r in rows:
        c = bc.get((r["s"], r["n"]))
        if c:
            r.update(lat=c[0], lon=c[1], src="boundary")
    if unmatched:
        _log(f"boundary names with no district match (add to ALIASES): {', '.join(sorted(unmatched))}")

    left = [{"s": r["s"], "n": r["n"]} for r in rows if "lat" not in r]
    if left:
        try:
            with open(SEATS, encoding="utf-8") as fh:
                seats = json.load(fh)
            seats.pop("_note", None)
            sc = seat_centres(left, seats, load_cities(), skip=set())
            for r in rows:
                pts = sc.get((r["s"], r["n"]))
                if pts and "lat" not in r:
                    r.update(lat=pts[0][0], lon=pts[0][1], seat=pts[0][2], src="seat")
                    if len(pts) > 1:
                        r["more"] = [[p[0], p[1]] for p in pts[1:]]
        except Exception as e:
            _log(f"seat towns not used ({e.__class__.__name__}: {e})")

    have = sum(1 for r in rows if "lat" in r)
    _log(f"{have} of {len(rows)} districts have a centre")
    return have
