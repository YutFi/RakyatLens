#!/usr/bin/env python3
"""Write the RakyatLens SVG logo files into public/brand/.

Run make_wordmark.py first and pass its JSON on stdin:
  python3 tools/brand/make_wordmark.py Inter-SemiBold.otf | python3 tools/brand/build_logos.py
The mark is plain geometry. The wordmark is outlined Inter SemiBold (SIL OFL 1.1).
"""
import json, math, os, sys

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "brand")
wm = json.load(sys.stdin)

INK, GREY_TEXT = "#0a0a0a", "#6b6b6b"          # wordmark on light: black "Rakyat", grey "Lens" (5.3:1 on white)
PAPER, GREY_TEXT_DARK = "#ffffff", "#a6a6a6"    # wordmark on dark

# Tile: glossy black (soft grey top-left to pure black), a soft white highlight, a thin light rim.
# "p" is the white-to-silver fill of the people; "t" clips the artwork to the rounded tile.
DEFS = (
    '<defs><linearGradient id="g" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#4a4a4a"/>'
    '<stop offset=".5" stop-color="#171717"/><stop offset="1" stop-color="#000"/></linearGradient>'
    '<radialGradient id="s" cx="0.22" cy="0" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity=".30"/>'
    '<stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>'
    '<linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/>'
    '<stop offset="1" stop-color="#c9c9c9"/></linearGradient>'
    '<clipPath id="t"><rect width="512" height="512" rx="120"/></clipPath></defs>'
)


def mark_body(small=False):
    """A ring of people around an open lens, on a 512 grid. Each person is a round head above a domed pair of
    shoulders (a simple bust). The flat bases of the busts face the centre, so together they cut an eight-sided
    iris opening, and a four-point star (the focus point) sits in it. Original geometry, eight evenly spaced
    figures (six in the small favicon). No faces, gender or skin colour."""
    cx = cy = 256
    n = 6 if small else 8
    base, half, dome = (74, 40, 56) if small else (84, 27, 40)   # inner radius, half width, dome height
    head_r, head_d = (34, 176) if small else (22, 158)           # head radius, head centre distance
    sw = 8 if small else 6                                        # round-corner stroke
    h = half - sw / 2
    # one bust pointing up (outwards) with its base on y = -base, in a local frame
    bust = (f'<g fill="#fff" stroke="#fff" stroke-width="{sw}" stroke-linejoin="round">'
            f'<path d="M{-h} {-base + sw / 2}C{-h} {-base - dome * .8} {-h * .5} {-base - dome} 0 {-base - dome}'
            f'C{h * .5} {-base - dome} {h} {-base - dome * .8} {h} {-base + sw / 2}Z"/>'
            f'<circle cx="0" cy="{-head_d}" r="{head_r - sw / 2}"/></g>')
    out = "".join(f'<g transform="translate({cx} {cy}) rotate({360 * i / n:.2f})">{bust}</g>' for i in range(n))
    k = 30 if small else 34                                        # star reach
    star = (f"M{cx} {cy - k}Q{cx} {cy} {cx + k} {cy}Q{cx} {cy} {cx} {cy + k}"
            f"Q{cx} {cy} {cx - k} {cy}Q{cx} {cy} {cx} {cy - k}Z")
    return out + f'<path d="{star}" fill="#fff"/>'


def svg(vb, body, title, extra=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-labelledby="t"{extra}>'
            f'<title id="t">{title}</title>{body}</svg>\n')


def write(name, text):
    with open(os.path.join(OUT, name), "w") as f:
        f.write(text)


bg = ('<rect width="512" height="512" rx="120" fill="url(#g)"/>'
      '<rect width="512" height="512" rx="120" fill="url(#s)"/>')
rim = '<rect x="1.5" y="1.5" width="509" height="509" rx="118.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>'


def tile(small=False):
    return bg + f'<g clip-path="url(#t)">{mark_body(small)}</g>' + rim


write("logo-mark.svg", svg("0 0 512 512", DEFS + tile(), "RakyatLens"))
write("favicon.svg", svg("0 0 512 512", DEFS + tile(small=True), "RakyatLens"))

# Maskable: full-bleed black; the ring is scaled into the central safe zone (artwork radius 182 -> about 0.8 of the half-width).
mask = (DEFS + '<rect width="512" height="512" fill="url(#g)"/>'
        '<rect width="512" height="512" fill="url(#s)"/>'
        f'<g transform="translate(256 256) scale(0.86) translate(-256 -256)">{mark_body()}</g>')
write("icon-maskable.svg", svg("0 0 512 512", mask, "RakyatLens"))

# Horizontal lockup: tile + outlined wordmark.
s = 0.064  # font size 64 in a 96-high lockup
tw = wm["width"] * s
W = 96 + 24 + tw


def lockup(ink, accent, stroke):
    tile_s = f'<g transform="scale({96/512:.5f})">{tile()}</g>'
    if stroke:
        pass
    # Rakyat in ink, Lens in accent. Inter cap height is 0.727 em: baseline at 48 + 0.5*cap.
    base = 48 + 0.5 * 727 * s
    text = (f'<g transform="translate(120 {base:.2f}) scale({s})">'
            f'<path d="{wm["rakyat"]}" fill="{ink}"/><path d="{wm["lens"]}" fill="{accent}"/></g>')
    return svg(f"0 0 {W:.1f} 96", DEFS + tile_s + text, "RakyatLens")


write("logo-horizontal.svg", lockup(INK, GREY_TEXT, False))
write("logo-horizontal-dark.svg", lockup(PAPER, GREY_TEXT_DARK, False))
print("wrote", sorted(os.listdir(OUT)))
