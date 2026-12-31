#!/usr/bin/env python3
"""Builds the trial font "Cinemint Mono" from Courier Prime VN (SIL OFL 1.1).

  python3 build_font.py <folder with courier-prime-vn-*.ttf and OFL.txt> <output folder>

The source files are only read. Needs fonttools, skia-pathops; ttfautohint-py is optional.
Units are font units (2048 per em)."""
import math, shutil, sys, unicodedata
from pathlib import Path
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
import pathops

FAMILY = "Cinemint Mono"
WIDTH = 1228                      # 0.6 em, the width of every other letter
TOP = 1637                        # highest point of any accent: 1.00 em above the lowest descender
CAP, XH = 1187, 946
STYLES = {"regular": "Regular", "bold": "Bold", "italic": "Italic", "bold-italic": "Bold Italic"}
RIGHT = {"regular": 1240, "bold": 1255, "italic": 1330, "bold-italic": 1345}   # right edge of the horn
LEFT = {"regular": 25, "bold": 5, "italic": 60, "bold-italic": 40}             # smallest left edge
TONES = {"\u0300": "grave", "\u0301": "acute", "\u0309": "hook", "\u0303": "tilde"}
SHAPES = {"\u0302": "circumflex", "\u0306": "breve"}
HORN, DOT = "\u031b", "\u0323"

FONTLOG = """Cinemint Mono, trial 1, 2026-12-30

Modified version of Courier Prime VN, under the SIL Open Font License 1.1 (see OFL.txt).
Original design: Courier Prime, Alan Dague-Greene, Quote-Unquote Apps.
Vietnamese letters: Vietnamese Font Editor, https://vietfont.vn

Changes, made by build_font.py:
- Every letter is 0.6 em wide. The horn of U and O now ends inside the letter's own cell.
- Vietnamese accents end at most 0.80 em above the baseline. On capitals with two accents,
  the second one stands beside the circumflex or inside the breve.
- Line metrics are those of the original Courier Prime. Hinting was made again with ttfautohint.
- The family was renamed.
"""

def letters():
    out = {u for b in "aăâeêioôơuưy" for t in ("", *TONES, DOT) for u in [unicodedata.normalize("NFC", b + t)]}
    out |= {"đ"}
    return sorted(out | {c.upper() for c in out})

def contours(gs, name):
    pen = DecomposingRecordingPen(gs); gs[name].draw(pen)
    out, cur = [], []
    for op, args in pen.value:
        cur.append((op, args))
        if op in ("closePath", "endPath"): out.append(cur); cur = []
    return out

def box(cs):
    pts = [p for c in cs for _, a in c for p in a if p]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)

def move(cs, f): return [[(op, tuple(f(*p) if p else p for p in a)) for op, a in c] for c in cs]

def fit(cs, x0, y0, w, h, slant=0):
    """Scale contours into a box; the slant of italics is kept while the height changes."""
    a, b, c, d = box(cs); up = move(cs, lambda x, y: (x - (y - b) * slant, y)); a, b, c, d = box(up)
    sx, sy = w / (c - a), h / (d - b)
    return move(up, lambda x, y: (x0 + (x - a) * sx + (y - b) * sy * slant, y0 + (y - b) * sy))

def draw(cs, pen):
    for c in cs:
        for op, a in c: getattr(pen, op)(*a)

def as_path(cs):
    path = pathops.Path(); draw(cs, path.getPen()); return path

def subtract(cs, holes):
    path = as_path(cs); path.simplify(); hole = as_path(holes); hole.simplify()
    return from_path(pathops.op(path, hole, pathops.PathOp.DIFFERENCE))

def union(a, b):
    a, b = as_path(a), as_path(b); a.simplify(); b.simplify()
    path = pathops.op(a, b, pathops.PathOp.UNION); path.simplify(fix_winding=True, clockwise=True); return from_path(path)

def from_path(path):
    pen = DecomposingRecordingPen(None); path.draw(pen)
    out, cur = [], []
    for op, args in pen.value:
        cur.append((op, args))
        if op in ("closePath", "endPath"): out.append(cur); cur = []
    return out

class Builder:
    def __init__(self, font, style):
        self.f, self.style, self.gs, self.cmap = font, style, font.getGlyphSet(), font.getBestCmap()
        self.slant = math.tan(math.radians(-font["post"].italicAngle)); self.bold = "bold" in style
        self.mark = {k: contours(self.gs, self.cmap[ord(k)]) for k in (*TONES, *SHAPES, HORN, DOT)}
        self.new = {}

    def horn(self, ch):
        """Letter with a horn that ends inside its own cell."""
        name = self.cmap[ord(ch)]; plain = {"ư": "u", "Ư": "U", "ơ": "o", "Ơ": "O"}[ch]
        base = contours(self.gs, self.cmap[ord(plain)]); horn = self.mark[HORN]
        old, h = box(contours(self.gs, name)), box(horn)
        horn = move(horn, lambda x, y: (x + old[2] - h[2], y + old[3] - h[3]))
        left, anchor = box(base)[0], box(horn)[0]
        over = old[2] - RIGHT[self.style]
        shift = max(0, min(over, left - LEFT[self.style])); over -= shift
        k = 1.0
        if over > 0:
            k = max(0.92, 1 - over / (anchor - left)); over -= (1 - k) * (anchor - left)
        hk = 1 - max(0, over) / (box(horn)[2] - anchor)
        nb = lambda x, y: (left - shift + (x - left) * k, y)
        a2 = nb(anchor, 0)[0]
        base = move(base, nb); horn = move(horn, lambda x, y: (a2 + (x - anchor) * hk, y))
        if plain in "oO":                                  # keep the horn out of the inside of the O
            outer = max(base, key=lambda c: box([c])[2] - box([c])[0])
            horn = subtract(horn, [c for c in base if c is not outer])
        return union(base, horn), nb

    def build(self, ch):
        parts = unicodedata.normalize("NFD", ch); letter, marks = parts[0], parts[1:]
        upper = ch.isupper(); name = self.cmap[ord(ch)]
        if ch in "đĐ": return None
        shape = next((m for m in marks if m in SHAPES), None); tone = next((m for m in marks if m in TONES), None)
        dot = DOT in marks; nb = lambda x, y: (x, y)
        src = contours(self.gs, name)
        if HORN in marks:
            root = {"u": "ư", "U": "Ư", "o": "ơ", "O": "Ơ"}[letter]; base, nb = self.horn(root)
        else:
            base = contours(self.gs, self.cmap[ord(letter)])
            if letter == "i" and tone: base = [c for c in base if box([c])[1] < XH]
        if dot: base = base + move([c for c in src if box([c])[3] < -30], nb)
        if not shape and not tone: return base
        # Optical centre of the accents in the source, brought down to the baseline for italics.
        tops = [c for c in src if box([c])[1] > (CAP + 60 if upper else XH + 20)]
        if letter == "i": tops = [c for c in src if box([c])[1] > XH + 20]
        first = box(tops[:1]); cy = (first[1] + first[3]) / 2
        cx = nb((first[0] + first[2]) / 2 - cy * self.slant, 0)[0]
        S = self.slant; out = list(base)
        def put(mark, dx0, y0, w, h): 
            out.extend(fit(self.mark[mark], cx + dx0 + y0 * S, y0, w, h, S))
        def width(mark):
            m = move(self.mark[mark], lambda x, y: (x - y * S, y)); b = box(m); return b[2] - b[0]
        def height(mark): b = box(self.mark[mark]); return b[3] - b[1]
        if not shape or not tone:
            m = shape or tone; y0 = (1258 if upper else 1022); h = min(height(m), TOP - y0); w = width(m)
            if tone == "\u0303" and upper: y0 = 1300; h = min(h, 250)
            put(m, -w / 2, y0, w, h); return out
        kind = TONES[tone]; w, tw = width(shape), width(tone)
        if upper:
            y0 = 1243
            if kind == "tilde":
                h = 185 if shape == "\u0302" else 175; put(shape, -w * .45, y0, w * .9, h)
                put(tone, -tw * .42, y0 + h + 32, tw * .84, TOP - y0 - h - 32)
            elif shape == "\u0302":
                sign = -1 if kind == "grave" else 1; cw = w * .74; h = 212
                left = -cw / 2 - sign * 95; put(shape, left, y0, cw, h)
                t = tw * (.62 if kind != "hook" else .68); th = 285 if kind != "hook" else 325
                edge = left + (cw if sign > 0 else 0)
                x = edge - 45 if sign > 0 else edge + 45 - t
                if kind == "hook": x += 10
                put(tone, x, TOP - th, t, th)
            else:
                h = 165; put(shape, -w * .47, y0, w * .94, h)
                t = tw * (.56 if kind != "hook" else .60); th = 235 if not self.bold else 225
                # The low end of the tone sits over the middle of the breve, where there is most room.
                put(tone, {"acute": -t * .28, "grave": -t * .72, "hook": -t * .5}[kind], TOP - th, t, th)
        else:
            y0 = 1012
            if kind == "tilde":
                h = 250; put(shape, -w * .47, y0, w * .94, h); put(tone, -tw * .45, y0 + h + 55, tw * .9, min(height(tone), 235))
            elif shape == "\u0302":
                h = 262; put(shape, -w / 2, y0, w, h); t = tw * .82
                put(tone, -t / 2 + (30 if kind == "acute" else -30 if kind == "grave" else 0), y0 + h + 48, t, TOP - y0 - h - 48)
            else:
                h = 235; put(shape, -w / 2, y0, w, h); t = tw * .74; put(tone, -t / 2, TOP - 330, t, 330)
        return out

def save_glyph(font, name, cs):
    pen = TTGlyphPen(None); draw(cs, pen); g = pen.glyph(); g.recalcBounds(font["glyf"])
    font["glyf"][name] = g; font["hmtx"][name] = (WIDTH, g.xMin)

def rename(font, style_name):
    ps = FAMILY.replace(" ", "") + "-" + style_name.replace(" ", ""); n = font["name"]
    copyright_ = n.getDebugName(0)
    values = {0: copyright_ + " Vietnamese letters added by Vietnamese Font Editor (https://vietfont.vn). Vietnamese letters modified 2026 by the Cinemint project.",
              1: FAMILY, 2: style_name, 3: ps + ";trial 1", 4: f"{FAMILY} {style_name}", 6: ps, 16: FAMILY,
              5: n.getDebugName(5) + "; Cinemint trial 1",
              10: "Modified version of Courier Prime VN: every letter has the same width, and Vietnamese accents are lower."}
    for rec in list(n.names):
        if rec.nameID in values: rec.string = values[rec.nameID]

def main(src, dst):
    src, dst = Path(src), Path(dst); dst.mkdir(parents=True, exist_ok=True)
    for style, style_name in STYLES.items():
        font = TTFont(src / f"courier-prime-vn-{style}.ttf", recalcTimestamp=False); b = Builder(font, style)
        result = {ch: b.build(ch) for ch in letters() if ord(ch) > 127}
        dong = contours(b.gs, b.cmap[0x20AB]); x0, _, x1, _ = box(dong)
        for ch, cs in result.items():
            if cs: save_glyph(font, b.cmap[ord(ch)], cs)
        save_glyph(font, b.cmap[0x20AB], move(dong, lambda x, y: (x + (WIDTH - x0 - x1) / 2, y)))
        for n, (w, lsb) in list(font["hmtx"].metrics.items()):
            assert w in (0, WIDTH), (style, n, w)
        h, o = font["hhea"], font["OS/2"]              # line metrics of the original Courier Prime
        h.ascent, h.descent, h.lineGap = 1600, -700, 0
        o.sTypoAscender, o.sTypoDescender, o.sTypoLineGap, o.usWinAscent, o.usWinDescent = 1600, -700, 0, 1900, 800
        h.advanceWidthMax = WIDTH; o.xAvgCharWidth = WIDTH
        if "GPOS" in font: del font["GPOS"]            # only held kerning pairs of zero
        for t in ("fpgm", "prep", "cvt "):
            if t in font: del font[t]
        for n in font.getGlyphOrder(): font["glyf"][n].removeHinting()
        rename(font, style_name); out = dst / f"CinemintMono-{style_name.replace(' ', '')}.ttf"; font.save(out)
        try:
            from ttfautohint import ttfautohint
            ttfautohint(in_file=str(out), out_file=str(out) + ".h", no_info=True, epoch=font["head"].modified - 2082844800); Path(str(out) + ".h").replace(out)
        except ImportError: print("ttfautohint-py not installed: font is unhinted")
        print(out.name)
    shutil.copy(src / "OFL.txt", dst / "OFL.txt")
    (dst / "FONTLOG.txt").write_text(FONTLOG, encoding="utf-8")

if __name__ == "__main__": main(*sys.argv[1:3])
