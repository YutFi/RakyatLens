#!/usr/bin/env python3
"""Write the RakyatLens SVG logo files into public/brand/.

Run make_wordmark.py first and pass its JSON on stdin:
  python3 tools/brand/make_wordmark.py Inter-SemiBold.otf | python3 tools/brand/build_logos.py
The mark is plain geometry. The wordmark is outlined Inter SemiBold (SIL OFL 1.1).
"""
import json, os, sys

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "public", "brand")
wm = json.load(sys.stdin)

SUN, WHITE = "#ffc93c", "#ffffff"
INK, CORAL_TEXT, CREAM = "#0e1260", "#d92b33", "#fbf9f6"

# Tile: blue-to-indigo gradient, a warm coral glow bottom-right, a soft highlight top-left, a thin light rim.
DEFS = (
    '<defs><linearGradient id="g" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#5b72ff"/>'
    '<stop offset=".55" stop-color="#2336c9"/><stop offset="1" stop-color="#0e1260"/></linearGradient>'
    '<radialGradient id="c" cx="0.95" cy="1" r="0.75"><stop offset="0" stop-color="#ff5a64" stop-opacity=".7"/>'
    '<stop offset="1" stop-color="#ff5a64" stop-opacity="0"/></radialGradient>'
    '<radialGradient id="s" cx="0.22" cy="0" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity=".42"/>'
    '<stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>'
)


def mark_body(w=48, dot=22):
    """The monogram: an R whose bowl is a lens (ring with a yellow 'pupil') and whose leg is the lens handle.
    White strokes with a soft shadow copy underneath, drawn on a 512 grid and centred."""
    parts = (f'<path d="M172 120V392"/><circle cx="242" cy="190" r="70"/><path d="M290 248L376 392"/>')
    return (
        '<g transform="translate(-14 0)" fill="none" stroke-linecap="round" stroke-linejoin="round">'
        f'<g stroke="#0a0e4a" stroke-opacity=".3" transform="translate(0 12)" stroke-width="{w}">{parts}</g>'
        f'<g stroke="{WHITE}" stroke-width="{w}">{parts}</g>'
        f'<circle cx="242" cy="190" r="{dot}" fill="{SUN}" stroke="none"/></g>'
    )


def svg(vb, body, title, extra=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-labelledby="t"{extra}>'
            f'<title id="t">{title}</title>{body}</svg>\n')


def write(name, text):
    with open(os.path.join(OUT, name), "w") as f:
        f.write(text)


tile = ('<rect width="512" height="512" rx="120" fill="url(#g)"/><rect width="512" height="512" rx="120" fill="url(#c)"/>'
        '<rect width="512" height="512" rx="120" fill="url(#s)"/>'
        '<rect x="1.5" y="1.5" width="509" height="509" rx="118.5" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3"/>')
write("logo-mark.svg", svg("0 0 512 512", DEFS + tile + mark_body(), "RakyatLens"))
write("favicon.svg", svg("0 0 512 512", DEFS + tile + mark_body(w=58, dot=26), "RakyatLens"))

# Maskable: full-bleed blue, artwork inside the central 80% safe zone.
mask = (DEFS + '<rect width="512" height="512" fill="url(#g)"/><rect width="512" height="512" fill="url(#c)"/>'
        '<rect width="512" height="512" fill="url(#s)"/>'
        f'<g transform="translate(256 256) scale(0.74) translate(-256 -256)">{mark_body()}</g>')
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


write("logo-horizontal.svg", lockup(INK, CORAL_TEXT, False))
write("logo-horizontal-dark.svg", lockup(CREAM, SUN, False))
print("wrote", sorted(os.listdir(OUT)))
