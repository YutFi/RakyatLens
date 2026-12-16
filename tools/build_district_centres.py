#!/usr/bin/env python3
"""Build public/rl/district-centres.json: one centre point per official district.

Run this on a machine with internet access, once per boundary refresh:

    python3 tools/build_district_centres.py path/to/geoBoundaries-MYS-ADM2.geojson

Inputs
  * The district boundary file: geoBoundaries ADM2 for Malaysia (CC BY 4.0,
    https://www.geoboundaries.org/). Download the GeoJSON, not the LFS pointer.
  * public/geo.json: the official district list (DOSM population_district, 166
    rows), written by tools/collect_geo.py.

Output: public/rl/district-centres.json
  { "source": ..., "districts": [ { "s": state, "n": district, "lat": .., "lon": .. } ] }
  The centre is the area-weighted centroid of the district polygon(s), in a
  flat approximation (fine for a few hundred km), rounded to 3 decimals (~100 m).

Names do not always match between DOSM and geoBoundaries. ALIASES maps the
boundary name to the DOSM name. Anything still unmatched is printed, and the
script exits 1 so a missing district cannot slip through silently.

Stdlib only, so it runs anywhere without installing packages.
"""
import json
import math
import sys
import unicodedata

GEO = "public/geo.json"
OUT = "public/rl/district-centres.json"

# geoBoundaries name -> DOSM name. Fill in from the first run's "unmatched" list.
ALIASES = {
    "Cameron Highland": "Cameron Highlands",
}


def norm(s):
    s = unicodedata.normalize("NFKD", str(s)).encode("ascii", "ignore").decode()
    s = s.lower().replace("w.p.", "wp ").replace("w.p ", "wp ").replace(".", " ").replace(",", " ")
    return " ".join(s.split())


def ring_centroid(ring):
    """Area-weighted centroid of one linear ring in (lon, lat), and its signed area."""
    a = cx = cy = 0.0
    n = len(ring)
    for i in range(n - 1):
        x0, y0 = ring[i]
        x1, y1 = ring[i + 1]
        cross = x0 * y1 - x1 * y0
        a += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(a) < 1e-12:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return (sum(xs) / n, sum(ys) / n), 0.0
    return (cx / (3 * a), cy / (3 * a)), a / 2


def geometry_centre(geom):
    """Area-weighted centre of a Polygon or MultiPolygon. Holes are subtracted by their sign."""
    polys = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
    total = 0.0
    sx = sy = 0.0
    for poly in polys:
        for k, ring in enumerate(poly):
            (cx, cy), area = ring_centroid(ring)
            w = abs(area) if k == 0 else -abs(area)
            sx += cx * w
            sy += cy * w
            total += w
    if total == 0:
        raise ValueError("zero-area geometry")
    return sx / total, sy / total


def main(path):
    geo = json.load(open(GEO))
    official = [(r["s"], r["n"]) for r in geo["district"]["list"]]
    by_norm = {}
    for s, n in official:
        by_norm.setdefault(norm(n), []).append((s, n))

    shapes = json.load(open(path))
    found = {}
    for f in shapes["features"]:
        props = f.get("properties") or {}
        name = props.get("shapeName") or props.get("NAME_2") or ""
        name = ALIASES.get(name, name)
        cands = by_norm.get(norm(name), [])
        if len(cands) != 1:
            continue
        lon, lat = geometry_centre(f["geometry"])
        found[cands[0]] = (round(lat, 3), round(lon, 3))

    missing = [k for k in official if k not in found]
    rows = [{"s": s, "n": n, "lat": found[(s, n)][0], "lon": found[(s, n)][1]}
            for s, n in official if (s, n) in found]
    out = {
        "source": "geoBoundaries ADM2 Malaysia (CC BY 4.0); names matched to DOSM population_district",
        "districts": rows,
    }
    with open(OUT, "w") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {OUT}: {len(rows)} of {len(official)} districts")
    if missing:
        print("unmatched (add to ALIASES):")
        for s, n in missing:
            print(f"  {s} | {n}")
        return 1
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
