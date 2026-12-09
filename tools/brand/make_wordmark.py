#!/usr/bin/env python3
"""Outline the RakyatLens wordmark so the SVG logos do not depend on an installed font.

Needs: pip install fonttools uharfbuzz, and Inter (SIL OFL 1.1) as a local .otf.
Usage: python3 tools/brand/make_wordmark.py /path/to/Inter-SemiBold.otf
Prints JSON: {"rakyat": "<path d>", "lens": "<path d>", "width": N, "ascent": N, "descent": N}
Coordinates are in a y-down space with the baseline at y = 0, font size 1000 units/em.
"""
import json, sys
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

path = sys.argv[1]
font_tt = TTFont(path)
gs = font_tt.getGlyphSet()
order = font_tt.getGlyphOrder()
upem = font_tt["head"].unitsPerEm
blob = hb.Blob.from_file_path(path)
face = hb.Face(blob)
font = hb.Font(face)


def outline(text, x0):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(font, buf, {"kern": True, "liga": False})
    pen = SVGPathPen(gs, ntos=lambda v: ("%.1f" % v).rstrip("0").rstrip("."))
    x = x0
    scale = 1000 / upem
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        name = order[info.codepoint]
        # flip y, scale to 1000 units per em
        tp = TransformPen(pen, (scale, 0, 0, -scale, x + pos.x_offset * scale, -pos.y_offset * scale))
        gs[name].draw(tp)
        x += pos.x_advance * scale
    return pen.getCommands(), x


rakyat, x = outline("Rakyat", 0)
lens, width = outline("Lens", x)
print(json.dumps({"rakyat": rakyat, "lens": lens, "width": round(width, 1),
                  "ascent": 730, "descent": 0}))
