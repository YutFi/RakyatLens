#!/usr/bin/env python3
"""Write the RakyatLens SVG logo files into public/brand/.

Run make_wordmark.py first and pass its JSON on stdin:
  python3 tools/brand/make_wordmark.py Inter-SemiBold.otf | python3 tools/brand/build_logos.py
The mark is plain geometry. The wordmark is outlined Inter SemiBold (SIL OFL 1.1).
"""
import json, math, os, sys

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "brand")
wm = json.load(sys.stdin)

SUN, CORAL, INDIGO = "#ffc93c", "#ff5a64", "#2336c9"
INK, CORAL_TEXT, CREAM = "#0e1260", "#d92b33", "#fbf9f6"

# Tile: blue-to-indigo gradient, a warm coral glow bottom-right, a soft highlight top-left, a thin light rim.
# "p" is the soft white-to-lavender fill of the figure; "t" clips the person to the rounded tile.
DEFS = (
    '<defs><linearGradient id="g" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#5b72ff"/>'
    '<stop offset=".55" stop-color="#2336c9"/><stop offset="1" stop-color="#0e1260"/></linearGradient>'
    '<radialGradient id="c" cx="0.95" cy="1" r="0.75"><stop offset="0" stop-color="#ff5a64" stop-opacity=".7"/>'
    '<stop offset="1" stop-color="#ff5a64" stop-opacity="0"/></radialGradient>'
    '<radialGradient id="s" cx="0.22" cy="0" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity=".42"/>'
    '<stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>'
    '<linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/>'
    '<stop offset="1" stop-color="#d5ddff"/></linearGradient>'
    '<clipPath id="t"><rect width="512" height="512" rx="120"/></clipPath></defs>'
)


def mark_body(small=False):
    """A person whose head is a camera-style aperture lens, on a 512 grid: concentric lens ring, six iris blades
    cut as negative space, and a sunny-yellow four-point star (the focus point) in the opening.
    The shoulders run far below the grid so the tile (or the maskable canvas) crops them, like an avatar.
    The figure has no face, hair, gender or skin colour. small=True: thicker rim and gaps for 16 to 32 px favicons."""
    cx, cy = 256, 186
    disc, ring_r, ring_w = 90, 112, (22 if small else 18)
    r0, gap = (36, 12) if small else (31, 7)       # opening radius (apothem) and blade gap width
    lines = []
    for i in range(6):                              # each blade edge is tangent to the opening
        th = math.radians(60 * i)
        px, py = cx + r0 * math.cos(th), cy + r0 * math.sin(th)
        t = math.sqrt(disc ** 2 - r0 ** 2)
        ex, ey = px - t * math.sin(th), py + t * math.cos(th)
        lines.append(f'<path d="M{px:.1f} {py:.1f}L{ex:.1f} {ey:.1f}" stroke="#000" stroke-width="{gap}"/>')
    rv = r0 / math.cos(math.radians(30))
    hexa = " ".join(f"{cx + rv * math.cos(math.radians(30 + 60 * i)):.1f},{cy + rv * math.sin(math.radians(30 + 60 * i)):.1f}" for i in range(6))
    k = r0 * 0.92                                   # star reach
    star = (f"M{cx} {cy - k:.1f}Q{cx} {cy} {cx + k:.1f} {cy}Q{cx} {cy} {cx} {cy + k:.1f}"
            f"Q{cx} {cy} {cx - k:.1f} {cy}Q{cx} {cy} {cx} {cy - k:.1f}Z")
    mask = (f'<mask id="m"><circle cx="{cx}" cy="{cy}" r="{disc}" fill="#fff"/>{"".join(lines)}'
            f'<polygon points="{hexa}" fill="#000"/></mask>')
    return (
        f'<defs>{mask}</defs>'
        '<path d="M70 700V470C70 382 150 336 256 336C362 336 442 382 442 470V700Z" fill="url(#p)"/>'
        f'<circle cx="{cx}" cy="{cy}" r="{ring_r}" fill="none" stroke="#fff" stroke-width="{ring_w}"/>'
        f'<circle cx="{cx}" cy="{cy}" r="{disc}" fill="url(#p)" mask="url(#m)"/>'
        f'<path d="{star}" fill="{SUN}"/>'
    )


def svg(vb, body, title, extra=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-labelledby="t"{extra}>'
            f'<title id="t">{title}</title>{body}</svg>\n')


def write(name, text):
    with open(os.path.join(OUT, name), "w") as f:
        f.write(text)


bg = ('<rect width="512" height="512" rx="120" fill="url(#g)"/><rect width="512" height="512" rx="120" fill="url(#c)"/>'
      '<rect width="512" height="512" rx="120" fill="url(#s)"/>')
rim = '<rect x="1.5" y="1.5" width="509" height="509" rx="118.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>'


def tile(small=False):
    return bg + f'<g clip-path="url(#t)">{mark_body(small)}</g>' + rim


write("logo-mark.svg", svg("0 0 512 512", DEFS + tile(), "RakyatLens"))
write("favicon.svg", svg("0 0 512 512", DEFS + tile(small=True), "RakyatLens"))

# Maskable: full-bleed blue; the figure is scaled into the central safe zone and its shoulders run off the bottom edge.
mask = (DEFS + '<rect width="512" height="512" fill="url(#g)"/><rect width="512" height="512" fill="url(#c)"/>'
        '<rect width="512" height="512" fill="url(#s)"/>'
        f'<g transform="translate(256 310) scale(0.74) translate(-256 -310)">{mark_body()}</g>')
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


write("logo-horizontal.svg", lockup(INK, CORAL_TEXT, False))
write("logo-horizontal-dark.svg", lockup(CREAM, SUN, False))
print("wrote", sorted(os.listdir(OUT)))
