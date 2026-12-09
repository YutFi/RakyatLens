#!/usr/bin/env python3
"""Write the RakyatLens SVG logo files into public/brand/.

Run make_wordmark.py first and pass its JSON on stdin:
  python3 tools/brand/make_wordmark.py Inter-SemiBold.otf | python3 tools/brand/build_logos.py
The mark is plain geometry. The wordmark is outlined Inter SemiBold (SIL OFL 1.1).
"""
import json, os, sys

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "brand")
wm = json.load(sys.stdin)

SUN, CORAL, INDIGO = "#ffc93c", "#ff5a64", "#2336c9"
INK, CORAL_TEXT, CREAM = "#0e1260", "#d92b33", "#fbf9f6"

# Tile: blue-to-indigo gradient, a warm coral glow bottom-right, a soft highlight top-left, a thin light rim.
# "p" is the soft white-to-lavender fill of the person; "t" clips the person to the rounded tile.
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
    """A friendly person (head and shoulders) holding up a magnifying glass, drawn on a 512 grid.
    The body runs far below the grid so the tile (or the maskable canvas) crops it, like an avatar.
    small=True: heavier lens and handle, no hand, for 16 to 32 px favicons."""
    lens_w, handle_w = (40, 50) if small else (30, 38)
    hand = "" if small else f'<circle cx="298" cy="402" r="30" fill="#fff" stroke="{INDIGO}" stroke-width="10"/>'
    return (
        '<path d="M-10 900V500C-10 360 70 292 190 292C310 292 390 360 390 500V900Z" fill="url(#p)"/>'
        '<circle cx="190" cy="174" r="80" fill="url(#p)"/>'
        f'<path d="M334 334L298 404" stroke="#0a0e4a" stroke-opacity=".25" stroke-width="{handle_w + 2}" stroke-linecap="round" transform="translate(0 8)"/>'
        f'<path d="M334 334L298 404" stroke="{CORAL}" stroke-width="{handle_w}" stroke-linecap="round"/>'
        '<circle cx="364" cy="264" r="76" fill="#fff" fill-opacity=".22"/>'
        f'<circle cx="364" cy="264" r="76" fill="none" stroke="{SUN}" stroke-width="{lens_w}"/>'
        '<path d="M322 242A50 50 0 0 1 358 214" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round" stroke-opacity=".9"/>'
        + hand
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

# Maskable: full-bleed blue; the person is scaled into the central safe zone and runs off the bottom edge.
mask = (DEFS + '<rect width="512" height="512" fill="url(#g)"/><rect width="512" height="512" fill="url(#c)"/>'
        '<rect width="512" height="512" fill="url(#s)"/>'
        f'<g transform="translate(256 300) scale(0.76) translate(-256 -300)">{mark_body()}</g>')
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
