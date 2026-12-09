#!/usr/bin/env python3
"""Write the RakyatLens SVG logo files into public/brand/.

Run make_wordmark.py first and pass its JSON on stdin:
  python3 tools/brand/make_wordmark.py Inter-SemiBold.otf | python3 tools/brand/build_logos.py
The mark is plain geometry. The wordmark is outlined Inter SemiBold (SIL OFL 1.1).
"""
import json, os, sys

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "brand")
wm = json.load(sys.stdin)

BLUE_TOP, BLUE_BOTTOM = "#1a2fa8", "#010066"   # tile gradient: flag blue
YELLOW, RED, CREAM = "#ffcc00", "#ff3b3f", "#fbf6ec"
INK, RED_TEXT = "#010066", "#c8161d"

DEFS = (f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{BLUE_TOP}"/>'
        f'<stop offset="1" stop-color="{BLUE_BOTTOM}"/></linearGradient>'
        '<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/>'
        '<stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>')


def mark_body(ring=36, handle=40, bar=28):
    """Lens ring (yellow) + handle (red) + three rising white bars, drawn on a 512 grid."""
    return (
        f'<circle cx="232" cy="232" r="118" fill="none" stroke="{YELLOW}" stroke-width="{ring}"/>'
        f'<path d="M318 318 L390 390" stroke="{RED}" stroke-width="{handle}" stroke-linecap="round"/>'
        f'<g stroke="{CREAM}" stroke-width="{bar}" stroke-linecap="round">'
        '<path d="M196 276 V250"/><path d="M232 276 V218"/><path d="M268 276 V186"/></g>'
    )


def svg(vb, body, title, extra=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-labelledby="t"{extra}>'
            f'<title id="t">{title}</title>{body}</svg>\n')


def write(name, text):
    with open(os.path.join(OUT, name), "w") as f:
        f.write(text)


tile = ('<rect width="512" height="512" rx="112" fill="url(#g)"/>'
        '<path d="M0 112A112 112 0 0 1 112 0H400A112 112 0 0 1 512 112V250Q256 330 0 250Z" fill="url(#s)"/>')
write("logo-mark.svg", svg("0 0 512 512", DEFS + tile + mark_body(), "RakyatLens"))
write("favicon.svg", svg("0 0 512 512", DEFS + tile + mark_body(ring=48, handle=52, bar=36), "RakyatLens"))

# Maskable: full-bleed blue, artwork inside the central 80% safe zone.
mask = (DEFS + '<rect width="512" height="512" fill="url(#g)"/><rect width="512" height="256" fill="url(#s)"/>'
        f'<g transform="translate(256 256) scale(0.74) translate(-253 -253)">{mark_body()}</g>')
write("icon-maskable.svg", svg("0 0 512 512", mask, "RakyatLens"))

# Horizontal lockup: tile + outlined wordmark.
s = 0.064  # font size 64 in a 96-high lockup
tw = wm["width"] * s
W = 96 + 24 + tw


def lockup(ink, accent, stroke):
    tile_s = (f'<g transform="scale({96/512:.5f})">{tile}{mark_body()}</g>')
    if stroke:
        tile_s += f'<rect x=".75" y=".75" width="94.5" height="94.5" rx="21" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="1.5"/>'
    # Rakyat in ink, Lens in accent. Inter cap height is 0.727 em: baseline at 48 + 0.5*cap.
    base = 48 + 0.5 * 727 * s
    text = (f'<g transform="translate(120 {base:.2f}) scale({s})">'
            f'<path d="{wm["rakyat"]}" fill="{ink}"/><path d="{wm["lens"]}" fill="{accent}"/></g>')
    return svg(f"0 0 {W:.1f} 96", DEFS + tile_s + text, "RakyatLens")


write("logo-horizontal.svg", lockup(INK, RED_TEXT, False))
write("logo-horizontal-dark.svg", lockup(CREAM, YELLOW, True))
print("wrote", sorted(os.listdir(OUT)))
