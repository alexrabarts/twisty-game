# The houses of two of the ride's valleys, as the owner's photos show them, in numbers and neutral words only. Each
# stands in for one of the five houses of village/houses.glb (js/world/scenery.js, Scenery.REGIONS) on the mapped
# buildings of its valley, so it has that house's walls, eaves and front door to the centimetre: the ways, the steps
# and the footings made for the one fit the other.
#   village/oberland.glb   house_oberland  for house_chalet: a beige ground floor, red-brown boards over it, shutters of
#                                          pale straw that nearly touch, a closed veranda in white at the corner
#                          house_haslital  for house_farm: its eaves to the street, brown boards over cream plaster, a
#                                          balcony along the upper floor
#   village/uri.glb        house_shingle   for house_farm: brown shingles over a pale base, orange window frames
#                          house_plank     for house_cottage: nearly black planks, natural frames, boxes of flowers
#
#   blender --background --factory-startup --python tools/blender/regional_houses.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common
import old_town as ot
import village_houses as vh
from village_kit import Frame, finish, hexc, scale

SEED = 6203
BUDGET = 6000
# (old_town sets its own depths of batten and board for its bigger houses)
vh.BATTEN, vh.BARGE = 0.02, 0.075

BROWN, BROWN_DARK = hexc(0x604538), hexc(0x40302A)
FARM, FARM_DARK = hexc(0x6B4630), hexc(0x41291D)
RED = hexc(0x61352E)
STRAW = hexc(0xAF9A74)
WHITE = hexc(0xD9D7D0)
ROOF_BROWN = hexc(0x75614E)
BEIGE, IVORY = (0.98, 0.86, 0.68), (1.0, 0.94, 0.82)


class Walls(ot.Woods):
    """The kit's timbers and its plaster in this house's colours for as long as it is built."""

    def __init__(self, wood, dark, tone, flowers=None):
        super().__init__(wood, dark, flowers)
        plain = vh.plaster

        def toned(sh):
            shade = plain(sh)

            def colour(*at):
                c = shade(*at)
                return tuple(c[k] * tone[k] for k in range(3))
            return colour
        self.new["plaster"] = toned


def veranda(sh, f, s0, s1, y0, y1, depth):
    """A closed bay on the wall: boards below, a band of white casements, boards over them, a lead roof."""
    lo, hi = y0 + 0.75, y0 + 1.95
    sh.fbox(f, (s0, s1), (y0 + 0.1, lo), (0.0, depth), RED, tag="timber", skip=("back",), vary=0.05)
    sh.fbox(f, (s0, s1), (hi, y1), (0.0, depth), RED, tag="timber", skip=("back",), vary=0.05)
    left = Frame(f.p(s0, 0, 0), f.out, -f.along)
    right = Frame(f.p(s1, 0, 0), f.out, f.along)
    front = Frame(f.p(0, 0, depth), f.along, f.out)
    for g, a, b, n in ((front, s0, s1, 4), (left, 0.0, depth, 1), (right, 0.0, depth, 1)):
        for k in range(n):
            q0, q1 = a + (b - a) * k / n, a + (b - a) * (k + 1) / n
            index = sh.windows
            sh.windows += 1
            sh.face([g.p(q0, lo, -0.06), g.p(q1, lo, -0.06), g.p(q1, hi, -0.06), g.p(q0, hi, -0.06)], [(index / 255, 0.75, 0.0)] * 4, g.out, "glass")
        for k in range(n + 1):
            c = a + (b - a) * k / n
            e0, e1 = max(a, c - 0.07), min(b, c + 0.07)
            sh.fbox(g, (e0, e1), (lo, hi), (-0.06, 0.03), WHITE, skip=("back", "top", "bottom") + (("left",) if g is not front and k == 0 else ()))
        for y in (lo, hi - 0.12):
            sh.fbox(g, (a, b), (y, y + 0.12), (-0.06, 0.045), WHITE, skip=("back",) if g is front else ("back", "left"))
    sh.fbox(f, (s0 - 0.08, s1 + 0.08), (y1, y1 + 0.07), (0.0, depth + 0.1), hexc(0x55585C), skip=("back",))


def oberland():
    w = 13.0
    with Walls(BROWN, BROWN_DARK, BEIGE):
        sh, frames, levels, top = vh.shell("house_oberland", SEED + 6, w, 0.45, [(2.9, "plaster"), (2.6, "boards"), (2.6, "boards")], 27, "z", ROOF_BROWN, eaves=1.3, verge=1.25, gable="boards", tile=(0.8, 0.58))
        sh.paint = STRAW
        f = frames["front"]
        vh.door(sh, f, 2.6, y=0.16, leaf=hexc(0x46301F))
        for s in (6.0, 10.4):
            ot.panes(sh, f, s, levels[0] + 0.85, 1.5, 1.25, 2, WHITE)
        veranda(sh, f, 0.12, 3.9, levels[1], levels[2] + 0.1, 0.95)
        for s in (5.9, 8.4, 10.9):
            vh.window(sh, f, s, levels[1] + 0.95, w=1.05, h=1.3, frame=WHITE)
        for s in (3.4, 5.9, 8.4, 10.9):
            vh.window(sh, f, s, levels[2] + 0.95, w=1.05, h=1.25, frame=WHITE)
        vh.window(sh, f, w / 2, levels[3] + 0.6, w=1.0, h=1.25, frame=WHITE)
        for s in (w / 2 - 2.1, w / 2 + 2.1):
            vh.window(sh, f, s, levels[3] + 0.45, w=0.7, h=0.7, shutters=False, frame=WHITE)
        for side in ("left", "right"):
            for k in (1, 2):
                # (the kit gives a tall house's first floor a window of its own on each flank: lived_in)
                for s in (6.7,) if k == 1 else (2.2, 5.6):
                    vh.plain_window(sh, frames[side], s, levels[k] + 0.95, w=1.0, h=1.25, shutters=True)
        ot.struts(sh, w, levels[3], 1.25, math.tan(math.radians(27)), BROWN_DARK)
        vh.lived_in(sh, frames, levels, w)
        vh.chimney(sh, 2.6, 5.8, levels[3], top + 0.55)
    return sh


def haslital():
    w = 14.5
    with Walls(FARM, FARM_DARK, IVORY):
        sh, frames, levels, top = vh.shell("house_haslital", SEED + 2, w, 0.6, [(2.9, "plaster"), (2.8, "boards")], 34, "x", vh.SHINGLE_OLD, eaves=0.85, verge=0.7, gable="boards")
        sh.paint = hexc(0x49603F)
        f = frames["front"]
        vh.door(sh, f, w / 2, w=1.25, h=2.2, y=0.16)
        for s in (1.8, 4.6, 9.9, 12.7):
            vh.window(sh, f, s, levels[0] + 0.95, w=1.05, frame=WHITE)
        vh.balcony(sh, f, 0.6, w - 0.6, levels[1] + 0.24, (0.8, 3.2, 5.6, 8.9, 11.3, 13.7), depth=0.65, boxes=False)
        # (the balusters' inner faces look at the wall: nobody sees them, and at a distance they fight with the outer)
        ot.drop(sh, lambda c, tag: tag == "body" and abs(c.z + 0.56) < 0.005 and levels[1] + 0.3 < c.y < levels[1] + 1.2)
        for s in (3.1, 7.25, 11.4):
            ot.blooms(sh, Frame(f.p(0, 0, 0.68), f.along, f.out), s - 0.8, s + 0.8, levels[1] + 0.86, ot.REDS, deep=0.1, full=0.6)
        for s in (1.8, 4.5, 7.25, 10.0, 12.7):
            vh.window(sh, f, s, levels[1] + 1.05, w=0.95, h=1.2, frame=WHITE)
        for side in ("left", "right"):
            for s in (2.4, 6.6):
                vh.plain_window(sh, frames[side], s, levels[1] + 0.95, shutters=True)
            vh.window(sh, frames[side], vh.DEPTH / 2, levels[2] + 0.7, w=0.9, h=1.1, frame=WHITE)
        vh.lived_in(sh, frames, levels, w)
        vh.chimney(sh, 3.6, vh.DEPTH / 2 + 0.9, levels[2] + 1.6, top + 0.7)
    return sh


def shingle():
    w = 14.5
    with Walls(ot.SHINGLE, ot.BEAM, (1.0, 0.98, 0.95)):
        sh, frames, levels, top = vh.shell("house_shingle", SEED + 3, w, 0.6, [(2.5, "plaster"), (2.6, "boards"), (2.4, "boards")], 33, "x", ot.SLATE, eaves=0.85, verge=0.7, gable="boards")
        sh.paint = hexc(0x7A4030)
        f = frames["front"]
        ot.drop(sh, lambda c, tag: tag == "timber" and abs(c.z + 0.03) < 0.02 and levels[1] < c.y < levels[3])
        sh.region(f, 0, w, levels[1], lambda s: levels[3], lambda i, r, c: sh.jitter(ot.SHINGLE, 0.2, 0.05), tag="timber", d=0.03, cell=0.6, rows=10, bottom=lambda s: levels[1])
        vh.door(sh, f, w / 2, w=1.25, h=2.1, y=0.16, surround=vh.STONE_LIGHT, leaf=hexc(0x5A3A26))
        for s in (2.0, 4.6, 9.9, 12.5):
            ot.panes(sh, f, s, levels[0] + 0.8, 1.0, 1.1, 1, ot.CREAM)
        for s in (2.3, 5.6, 8.9, 12.2):
            ot.panes(sh, f, s, levels[1] + 0.8, 1.6, 1.2, 2, ot.ORANGE)
            ot.blooms(sh, f, s - 0.85, s + 0.85, levels[1] + 0.42, ot.REDS, full=0.6)
            vh.window(sh, f, s, levels[2] + 0.7, w=1.1, h=1.2, frame=ot.ORANGE)
        for side in ("left", "right"):
            for k in (1, 2):
                for s in (2.4, 6.6):
                    ot.panes(sh, frames[side], s, levels[k] + 0.75, 1.0, 1.1, 1, ot.ORANGE)
            ot.panes(sh, frames[side], vh.DEPTH / 2, levels[3] + 0.6, 1.0, 1.0, 1, ot.ORANGE)
        vh.lived_in(sh, frames, levels[:3], w)
        vh.chimney(sh, -3.6, 5.6, levels[3] + 1.4, top + 0.7)
    return sh


def plank():
    w = 11.0
    with Walls(ot.PLANK, ot.BEAM, (1.0, 0.98, 0.95), ot.PINKS):
        sh, frames, levels, top = vh.shell("house_plank", SEED + 4, w, 0.45, [(2.5, "plaster"), (2.4, "boards"), (2.4, "boards")], 29, "z", ot.SLATE_BROWN, eaves=0.8, verge=1.0, gable="boards", tile=(0.55, 0.46))
        sh.paint = hexc(0x6E4A30)
        f = frames["front"]
        vh.door(sh, f, 8.3, y=0.15, surround=ot.NATURAL, leaf=hexc(0x8A5528))
        ot.panes(sh, f, 3.4, levels[0] + 0.8, 2.2, 1.0, 3, hexc(0x3A4A3A))
        for k in (1, 2):
            for s, wide, count in ((3.1, 2.5 - 0.5 * (k - 1), 3), (7.9, 2.2 - 0.5 * (k - 1), 3 - (k - 1))):
                ot.panes(sh, f, s, levels[k] + 0.8, wide, 1.05, count, ot.NATURAL)
                ot.blooms(sh, f, s - wide / 2, s + wide / 2, levels[k] + 0.42, ot.PINKS, full=0.6)
        vh.window(sh, f, w / 2, levels[3] + 0.6, w=1.0, h=1.0, frame=ot.NATURAL)
        for x in (0.09, w / 2 - 0.4, w / 2 + 0.4, w - 0.09):
            sh.fbox(f, (x - 0.09, x + 0.09), (levels[1] + 0.2, levels[2] + 1.6), (0.03, 0.15), scale(ot.BEAM, 0.85), skip=("back",))
        ot.struts(sh, w, levels[3], 1.0, math.tan(math.radians(29)), scale(ot.NATURAL, 0.75))
        for side in ("left", "right"):
            for k in (1, 2):
                for s in (2.2, 6.2):
                    ot.panes(sh, frames[side], s, levels[k] + 0.75, 1.1, 1.05, 2, ot.NATURAL)
        vh.lived_in(sh, frames, levels[:3], w)
        vh.chimney(sh, 2.4, 5.0, levels[3] + 0.8, top + 0.5)
    return sh


VIEWS = {name: ((x, 2.4, -20), (0, 5.0, 2)) for name, x in (("house_oberland", -10), ("house_haslital", 10), ("house_shingle", 10), ("house_plank", -10))}
FILES = {"oberland": (oberland, haslital), "uri": (shingle, plank)}


def main():
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    for name, makers in FILES.items():
        common.reset(SEED)
        finish(os.path.join(common.ASSETS, "village", f"{name}.glb"), [make() for make in makers], SEED, BUDGET)
        if preview:
            from finds import previews
            previews(preview, VIEWS)


if __name__ == "__main__":
    main()
