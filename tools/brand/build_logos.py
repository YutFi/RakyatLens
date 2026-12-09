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
# "p" is the soft white-to-lavender fill of the body, "f" the warm yellow of the face; "t" clips the person to the rounded tile.
DEFS = (
    '<defs><linearGradient id="g" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#5b72ff"/>'
    '<stop offset=".55" stop-color="#2336c9"/><stop offset="1" stop-color="#0e1260"/></linearGradient>'
    '<radialGradient id="c" cx="0.95" cy="1" r="0.75"><stop offset="0" stop-color="#ff5a64" stop-opacity=".7"/>'
    '<stop offset="1" stop-color="#ff5a64" stop-opacity="0"/></radialGradient>'
    '<radialGradient id="s" cx="0.22" cy="0" r="0.9"><stop offset="0" stop-color="#fff" stop-opacity=".42"/>'
    '<stop offset=".6" stop-color="#fff" stop-opacity="0"/></radialGradient>'
    '<linearGradient id="p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/>'
    '<stop offset="1" stop-color="#d5ddff"/></linearGradient>'
    '<radialGradient id="f" cx="0.35" cy="0.25" r="0.85"><stop offset="0" stop-color="#ffe98f"/>'
    '<stop offset=".6" stop-color="#ffd24a"/><stop offset="1" stop-color="#ffb52e"/></radialGradient>'
    '<clipPath id="t"><rect width="512" height="512" rx="120"/></clipPath></defs>'
)


def mark_body(small=False):
    """A cute round-faced character holding a magnifying glass up to one eye, on a 512 grid.
    The face is warm yellow (not a skin tone, so anyone can see themselves in it); the lens magnifies one eye.
    The body runs far below the grid so the tile (or the maskable canvas) crops it, like an avatar.
    small=True: heavier lens and handle, bigger eyes, no arm, cheek, or sparkle, for 16 to 32 px favicons."""
    ring, handle = (34, 44) if small else (26, 34)
    extras = "" if small else (
        # arm and hand
        '<path d="M334 446L372 366" stroke="url(#p)" stroke-width="46" stroke-linecap="round"/>'
        # sparkle
        '<path d="M404 118Q404 140 426 140Q404 140 404 162Q404 140 382 140Q404 140 404 118Z" fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round"/>'
    )
    hand = "" if small else '<circle cx="376" cy="346" r="28" fill="url(#f)"/>'
    cheek = "" if small else '<circle cx="148" cy="270" r="21" fill="#ff5a64" fill-opacity=".5"/>'
    eye = (16, 22) if small else (14, 19)
    return (
        '<path d="M60 700V500C60 410 130 356 220 356C310 356 380 410 380 500V700Z" fill="url(#p)"/>'
        + extras +
        '<circle cx="220" cy="226" r="122" fill="url(#f)"/>'
        '<ellipse cx="170" cy="150" rx="46" ry="26" fill="#fff" fill-opacity=".38" transform="rotate(-28 170 150)"/>'
        + cheek +
        f'<ellipse cx="174" cy="232" rx="{eye[0]}" ry="{eye[1]}" fill="{INK}"/><circle cx="179" cy="224" r="5" fill="#fff"/>'
        f'<path d="M190 278Q220 308 250 278" fill="none" stroke="{INK}" stroke-width="{12 if small else 10}" stroke-linecap="round"/>'
        f'<path d="M322 268L372 336" stroke="#0a0e4a" stroke-opacity=".25" stroke-width="{handle + 2}" stroke-linecap="round" transform="translate(0 7)"/>'
        f'<path d="M322 268L372 336" stroke="{CORAL}" stroke-width="{handle}" stroke-linecap="round"/>'
        + hand +
        '<circle cx="276" cy="226" r="74" fill="#cfe0ff" fill-opacity=".35"/>'
        f'<ellipse cx="270" cy="230" rx="24" ry="32" fill="{INK}"/><circle cx="278" cy="218" r="9" fill="#fff"/>'
        '<circle cx="262" cy="242" r="4" fill="#fff" fill-opacity=".8"/>'
        f'<circle cx="276" cy="226" r="74" fill="none" stroke="#fff" stroke-width="{ring}"/>'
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

# Maskable: full-bleed blue; the character is scaled into the central safe zone and its body runs off the bottom edge.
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
