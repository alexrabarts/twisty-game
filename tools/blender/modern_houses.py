# The buildings of the last forty years that stand among a valley town's old ones. Each stands in for one of the houses
# of village/houses.glb on the mapped buildings of a town or of its working land (js/world/scenery.js, Scenery.MODERN),
# so it has that house's walls and front door to the centimetre: the ways, the steps and the footings fit it.
#   village/modern.glb   house_flats   for house_inn: four storeys of flats, white with grey, a flat roof with a set-back
#                                      top flat, deep balconies with panel rails
#                        house_larch   for house_chalet: a new timber house, larch boards on end over a concrete ground
#                                      floor, its street gable all glass, a low roof of standing-seam metal
#                        house_duplex  for house_farm: two homes under one flat roof, white with a box of boards
#                        house_works   for house_barn: a workshop hall in ribbed metal, a roller door and a band of windows
# No sign, name or number on any of them.
#
#   blender --background --factory-startup --python tools/blender/modern_houses.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import common
import village_houses as vh
from village_kit import Frame, Shape, finish, hexc, scale

SEED = 8117
BUDGET = 6000

CONCRETE, CONCRETE_DARK = hexc(0x9A9994), hexc(0x77766F)
FRAME = hexc(0x34373A)
ALU = hexc(0xA9ADAF)
GRAVEL = hexc(0x8B8982)
LARCH, LARCH_DARK = hexc(0x9A7650), hexc(0x6E523A)
ZINC = hexc(0x625F5A)
PANEL = hexc(0xA3A59C)
RIB = hexc(0xB0ADA5)
RIB_DARK = hexc(0x5C5952)
WHITE, GREY = (1.08, 1.08, 1.06), (0.62, 0.63, 0.64)


def render(sh, tone):
    """The kit's lime render in a tone of its own."""
    plain = vh.plaster(sh)

    def colour(*at):
        c = plain(*at)
        return tuple(min(1.0, c[k] * tone[k]) for k in range(3))
    return colour


def walls(name, seed, w, plinth, depth=vh.DEPTH):
    """The frames of the four walls and the concrete the house stands on, seated as the village's houses are (vh.shell)."""
    sh = Shape(name, seed)
    frames = {
        "front": Frame((-w / 2, 0, 0), (1, 0, 0), (0, 0, -1)), "back": Frame((-w / 2, 0, depth), (1, 0, 0), (0, 0, 1)),
        "left": Frame((-w / 2, 0, 0), (0, 0, 1), (-1, 0, 0)), "right": Frame((w / 2, 0, 0), (0, 0, 1), (1, 0, 0)),
    }
    lengths = {"front": w, "back": w, "left": depth, "right": depth}
    sh.box((-w / 2 - 0.05, -0.6, -0.05), (w / 2 + 0.05, plinth, depth + 0.05), CONCRETE_DARK, skip=("-y",))
    sh.anchor("left", (-w / 2, 0, 0))
    sh.anchor("right", (w / 2, 0, 0))
    sh.anchor("walls_min", (-w / 2, -0.6, 0))
    sh.anchor("walls_max", (w / 2, plinth, depth))
    return sh, frames, lengths


def flat_roof(sh, w, depth, y, up=0.38, over=0.0, edge=ALU):
    """A roof of gravel at `y` inside a parapet with a metal cap."""
    x0, x1, z0, z1, t = -w / 2 - over, w / 2 + over, -over, depth + over, 0.32
    sh.face([(x0 + t, y, z0 + t), (x1 - t, y, z0 + t), (x1 - t, y, z1 - t), (x0 + t, y, z1 - t)], GRAVEL, (0, 1, 0))
    for lo, hi, inner in (((x0, z0), (x1, z0 + t), "+z"), ((x0, z1 - t), (x1, z1), "-z"), ((x0, z0 + t), (x0 + t, z1 - t), "+x"), ((x1 - t, z0 + t), (x1, z1 - t), "-x")):
        ends = ("-z", "+z") if inner in ("+x", "-x") else ()
        sh.box((lo[0], y, lo[1]), (hi[0], y + up, hi[1]), CONCRETE, skip=("-y", "+y") + ends)
        out = 0.06
        sh.box((lo[0] - (out if inner != "-x" else 0), y + up, lo[1] - (out if inner == "+z" else 0)), (hi[0] + (out if inner != "+x" else 0), y + up + 0.07, hi[1] + (out if inner == "-z" else 0)), edge, skip=ends)


def glazing(sh, f, s0, s1, y0, y1, count, frame=FRAME, deep=0.14, top=None, off=0.0):
    """Panes from s0 to s1 in one thin metal frame. `top(s)`: a sloping head instead of y1. `off`: how far the cladding
    behind stands out from the wall, which the glass stands clear of."""
    t = 0.055
    deep += off
    head = top or (lambda s: y1)
    for n in range(count):
        a, b = s0 + (s1 - s0) * n / count, s0 + (s1 - s0) * (n + 1) / count
        index = sh.windows
        sh.windows += 1
        points = [(a, y0), (b, y0), (b, head(b)), (a, head(a))]
        sh.face([f.p(s, y, vh.PANE + off) for s, y in points], [(index / 255, 0.85 - 0.2 * k, 0.0) for k in (0, 0, 1, 1)], f.out, "glass")
    for n in range(count + 1):
        s = s0 + (s1 - s0) * n / count
        lo, hi = (s - t, s) if n == 0 else (s, s + t) if n == count else (s - t / 2, s + t / 2)
        sh.fbox(f, (lo, hi), (y0, head(s)), (0.0, deep), frame, skip=("back", "top", "bottom"))
    sh.fbox(f, (s0 - t, s1 + t), (y0 - t, y0), (0.0, deep + 0.02), frame, skip=("back",))
    if top is None:
        sh.fbox(f, (s0 - t, s1 + t), (y1, y1 + t), (0.0, deep + 0.02), frame, skip=("back",))


def balcony(sh, f, s0, s1, y, depth=1.5, rail=1.05, panel=PANEL):
    """A concrete slab with a rail of panels under a metal bar."""
    sh.fbox(f, (s0, s1), (y - 0.2, y), (0.0, depth), CONCRETE, skip=("back",))
    front, left, right = Frame(f.p(s0, 0, depth), f.along, f.out), Frame(f.p(s0, 0, 0), f.out, -f.along), Frame(f.p(s1, 0, 0), f.out, f.along)
    for g, a, b in ((front, 0.0, s1 - s0), (left, 0.0, depth), (right, 0.0, depth)):
        count = max(1, round((b - a) / 1.5))
        for n in range(count):
            q0, q1 = a + (b - a) * n / count + 0.03, a + (b - a) * (n + 1) / count - 0.03
            sh.fbox(g, (q0, q1), (y + 0.1, y + rail - 0.06), (-0.12, -0.05), sh.jitter(panel, 0.05), skip=("bottom", "top"))
        # (the front's bar runs to both corners, the sides' end against it)
        sh.fbox(g, (a, b if g is front else b - 0.13), (y + rail - 0.05, y + rail), (-0.13, -0.03), ALU, skip=("left", "right") if g is not front else ())


def entrance(sh, f, s, w, h, y, leaf, roof=1.3, off=0.0):
    """A glazed door beside its leaf under a thin canopy."""
    a, b = s - w / 2, s + w / 2
    side = 0.38 if w > 1.4 else 0.0
    sh.fbox(f, (a, b - side), (y, y + h), (0.0, vh.PANE + 0.02 + off), leaf, skip=("back", "bottom"))
    if side:
        glazing(sh, f, b - side + 0.05, b, y + 0.05, y + h, 1)
    sh.fbox(f, (b - side - 0.2, b - side - 0.15), (y + 0.75, y + 1.55), (vh.PANE + 0.02 + off, vh.PANE + 0.09 + off), ALU, skip=("back",))
    sh.fbox(f, (a - 0.5, b + 0.5), (y + h + 0.22, y + h + 0.36), (0.0, roof), FRAME, skip=("back",))
    sh.fbox(f, (a - 0.1, b + 0.1), (y - 0.12, y), (0.0, 0.5), CONCRETE, skip=("back",))


def boards(sh, f, s0, s1, y0, y1, d=0.05, top=None, pitch=0.42, colour=LARCH):
    """Boards on end, each a little out from the next, so the wall has the joints of one that is not painted."""
    head = top or (lambda s: y1)
    count = max(1, round((s1 - s0) / pitch))
    for n in range(count):
        a, b = s0 + (s1 - s0) * n / count, s0 + (s1 - s0) * (n + 1) / count
        cuts = [a, b] if top is None or not a < (s0 + s1) / 2 < b else [a, (s0 + s1) / 2, b]
        shade = sh.jitter(colour, 0.13, 0.04)
        sh.face([f.p(a, y0, d), f.p(b, y0, d)] + [f.p(s, head(s), d) for s in reversed(cuts)], shade, f.out, "timber")


def flats():
    w, plinth, depth = 13.5, 0.7, vh.DEPTH
    sh, frames, lengths = walls("house_flats", SEED + 1, w, plinth)
    levels = [plinth + 2.85 * k for k in range(5)]
    top = levels[4]
    for side, f in frames.items():
        L = lengths[side]
        # (the ground floor darker, as most of them have it)
        sh.region(f, 0, L, plinth, lambda s: levels[1], render(sh, GREY), tag="wall", cell=3.0)
        sh.region(f, 0, L, levels[1], lambda s: top, render(sh, WHITE), tag="wall", cell=3.0)
        sh.fbox(f, (-0.02, L + 0.02), (levels[1] - 0.06, levels[1] + 0.02), (0.0, 0.05), ALU, skip=("back",))
    flat_roof(sh, w, depth, top)
    f = frames["front"]
    entrance(sh, f, w / 2, 1.7, 2.4, 0.16, hexc(0x4A5257))
    for s0, s1 in ((1.0, 4.6), (w - 4.6, w - 1.0)):
        glazing(sh, f, s0, s1, levels[0] + 0.55, levels[0] + 2.35, 3)
    for k in (1, 2, 3):
        for s0, s1 in ((0.45, 5.35), (w - 5.35, w - 0.45)):
            balcony(sh, f, s0, s1, levels[k] + 0.06)
            glazing(sh, f, s0 + 0.35, s0 + 3.45, levels[k] + 0.12, levels[k] + 2.4, 3)
            glazing(sh, f, s0 + 3.85, s1 - 0.2, levels[k] + 1.0, levels[k] + 2.4, 1)
        # (the stair's light over the door)
        glazing(sh, f, w / 2 - 0.55, w / 2 + 0.55, levels[k] + 0.5, levels[k] + 2.4, 1)
    for side in ("left", "right"):
        for k in range(4):
            for s, wide in ((2.0, 0.95), (5.9, 1.5)):
                glazing(sh, frames[side], s - wide / 2, s + wide / 2, levels[k] + 1.0, levels[k] + 2.35, 1 if wide < 1 else 2)
    for k in range(4):
        for s in (1.9, 4.9, 8.6, 11.6):
            glazing(sh, frames["back"], s - 0.65, s + 0.65, levels[k] + 1.0, levels[k] + 2.35, 1)
    # The top flat, set back behind its terrace, and the lift's head on it
    x0, x1, z0, z1, hy = -3.9, 4.6, 2.5, 7.9, top + 2.6
    for g, L in ((Frame((x0, 0, z0), (1, 0, 0), (0, 0, -1)), x1 - x0), (Frame((x0, 0, z1), (1, 0, 0), (0, 0, 1)), x1 - x0), (Frame((x0, 0, z0), (0, 0, 1), (-1, 0, 0)), z1 - z0), (Frame((x1, 0, z0), (0, 0, 1), (1, 0, 0)), z1 - z0)):
        sh.region(g, 0, L, top, lambda s: hy, render(sh, GREY), tag="wall", cell=3.0)
        glazing(sh, g, 0.6, L - 0.6 if L > 6 else L - 1.6, top + 0.2, top + 2.2, max(2, round(L / 1.7)))
    sh.box((x0 - 0.7, hy, z0 - 0.9), (x1 + 0.7, hy + 0.24, z1 + 0.4), ALU)
    sh.box((-1.2, hy + 0.24, 5.2), (0.9, hy + 1.1, 7.0), CONCRETE, skip=("-y",))
    return sh


def larch():
    w, plinth, depth = 13.0, 0.5, vh.DEPTH
    sh, frames, lengths = walls("house_larch", SEED + 2, w, plinth)
    y1, y2 = plinth + 2.8, plinth + 5.7
    tan, eaves, verge = math.tan(math.radians(17)), 0.9, 1.5
    peak = y2 + w / 2 * tan
    gable = lambda s: y2 + (w / 2 - abs(s - w / 2)) * tan
    for side, f in frames.items():
        L = lengths[side]
        sh.region(f, 0, L, plinth, lambda s: y1, render(sh, (0.8, 0.8, 0.79)), tag="wall", cell=3.0)
        if side in ("left", "right"):
            boards(sh, f, 0, L, y1, y2, d=0.0)
        else:
            boards(sh, f, 0, L, y1, None, top=gable, d=0.0)
            for s0, s1 in ((-0.075, 0.09), (L - 0.09, L + 0.075)):
                sh.fbox(f, (s0, s1), (y1 + 0.03, y2 - 0.02), (-0.09, 0.075), LARCH_DARK, skip=("top", "bottom"))
        lap = 0.11 if side in ("front", "back") else 0.0
        sh.fbox(f, (-lap, L + lap), (y1 - 0.12, y1 + 0.03), (0.0, 0.11), LARCH_DARK, skip=("back",) + (() if lap else ("left", "right")))
    f = frames["front"]
    entrance(sh, f, 2.6, 1.15, 2.2, 0.16, hexc(0x3E4A44), roof=0.9)
    glazing(sh, f, 5.2, 11.9, plinth + 0.25, plinth + 2.35, 4)
    # The living floor's glass, up into the gable
    head = lambda s: gable(s) - 0.75
    glazing(sh, f, 3.0, w / 2, y1 + 0.2, None, 2, top=head, deep=0.17)
    glazing(sh, f, w / 2 + 0.06, 10.0, y1 + 0.2, None, 2, top=head, deep=0.17)
    for a, b in ((3.0, w / 2), (w / 2, 10.0)):
        sh.beam(f.p(a, head(a) + 0.03, 0.1), f.p(b, head(b) + 0.03, 0.1), (0.2, 0.08), FRAME, ends=False)
        sh.fbox(f, (a if a == 3.0 else a + 0.06, b), (y1 + 2.35, y1 + 2.43), (vh.PANE + 0.03, 0.18), FRAME, skip=("back", "left", "right"))
    balcony(sh, f, 1.4, w - 0.6, y1 + 0.06, depth=1.35, panel=hexc(0x7C5E42))
    for side in ("left", "right"):
        g = frames[side]
        glazing(sh, g, 1.0, 3.4, y1 + 0.95, y1 + 2.35, 2)
        glazing(sh, g, 5.2, 6.6, y1 + 0.95, y1 + 2.35, 1)
        glazing(sh, g, 3.2, 5.8, plinth + 1.2, plinth + 2.3, 2)
    for s in (2.2, 6.5, 10.8):
        glazing(sh, frames["back"], s - 0.7, s + 0.7, y1 + 0.95, y1 + 2.35, 1)
        glazing(sh, frames["back"], s - 0.6, s + 0.6, plinth + 1.0, plinth + 2.3, 1)
    # Standing-seam metal: a plain slab each side and its seams
    cos, sin = math.cos(math.radians(17)), math.sin(math.radians(17))
    run, z0, z1, thick = (w / 2 + eaves) / cos, -verge, depth + 0.6, 0.22
    for sign in (-1, 1):
        low, high = (sign * (w / 2 + eaves), y2 - eaves * tan), (0.0, peak)
        at = lambda t, z, up=0.0: (low[0] + (high[0] - low[0]) * t + sign * sin * up, low[1] + (high[1] - low[1]) * t + cos * up, z)
        sh.face([at(0, z0, thick), at(1, z0, thick), at(1, z1, thick), at(0, z1, thick)], ZINC, (0, 1, 0))
        sh.face([at(0, z0), at(1, z0), at(1, z1), at(0, z1)], LARCH, (0, -1, 0), "timber")
        sh.face([at(0, z0), at(0, z1), at(0, z1, thick), at(0, z0, thick)], scale(ZINC, 0.8), (sign, 0, 0))
        for z, out in ((z0, -1), (z1, 1)):
            sh.face([at(0, z), at(1, z), at(1, z, thick), at(0, z, thick)], LARCH_DARK, (0, 0, out))
        count = round((z1 - z0) / 0.62)
        for n in range(count + 1):
            z = z0 + 0.05 + (z1 - z0 - 0.1) * n / count
            sh.beam(at(0.005, z, thick + 0.02), at(0.995, z, thick + 0.02), (0.035, 0.07), scale(ZINC, 1.12), ends=False)
        # (panels that make power on the side that looks along the valley)
        if sign > 0:
            for i in range(5):
                for j in range(2):
                    a, b, q0, q1 = 0.2 + 0.36 * j, 0.54 + 0.36 * j, 1.0 + 1.35 * i, 2.27 + 1.35 * i
                    up = thick + 0.16
                    sh.face([at(a, q0, up), at(b, q0, up), at(b, q1, up), at(a, q1, up)], hexc(0x141B2A), (0, 1, 0))
                    for p, q in (((a, q0), (b, q0)), ((a, q1), (b, q1)), ((a, q0), (a, q1)), ((b, q0), (b, q1))):
                        sh.beam(at(p[0], p[1], up + 0.045), at(q[0], q[1], up + 0.045), (0.05, 0.08), ALU, ends=False)
    sh.box((-0.13, peak + thick * cos - 0.02, z0 - 0.07), (0.13, peak + thick * cos + 0.1, z1 + 0.07), scale(ZINC, 0.85), skip=("-y",))
    sh.tube((3.6, peak - 1.2, 6.2), (3.6, peak + 0.75, 6.2), 0.14, 0.14, ALU, sides=8)
    return sh


def duplex():
    w, plinth, depth = 14.5, 0.6, vh.DEPTH
    sh, frames, lengths = walls("house_duplex", SEED + 3, w, plinth)
    y1, top = plinth + 2.8, plinth + 5.75
    for side, f in frames.items():
        sh.region(f, 0, lengths[side], plinth, lambda s: top, render(sh, WHITE), tag="wall", cell=3.0)
    flat_roof(sh, w, depth, top, up=0.3)
    f = frames["front"]
    entrance(sh, f, w / 2, 1.25, 2.2, 0.16, hexc(0x5B4634), roof=1.1)
    # The upper floor's box of boards, out over the ground floor on one side, and the other home's balcony
    box = Frame(f.p(8.6, 0, 0.75), f.along, f.out)
    boards(sh, box, 0, 5.4, y1 + 0.05, top - 0.25, d=0.0)
    for g in (Frame(f.p(8.6, 0, 0), f.out, -f.along), Frame(f.p(14.0, 0, 0), f.out, f.along)):
        boards(sh, g, 0, 0.75, y1 + 0.05, top - 0.25, d=0.0)
    sh.fbox(f, (8.5, 14.1), (top - 0.25, top - 0.12), (0.0, 0.85), ALU, skip=("back",))
    sh.fbox(f, (8.5, 14.1), (y1 - 0.08, y1 + 0.05), (0.0, 0.85), FRAME, skip=("back",))
    glazing(sh, box, 0.8, 4.6, y1 + 0.75, y1 + 2.35, 3)
    balcony(sh, f, 0.5, 7.0, y1 + 0.06, depth=1.4)
    glazing(sh, f, 0.9, 5.2, y1 + 0.12, y1 + 2.4, 4)
    glazing(sh, f, 5.7, 6.7, y1 + 1.0, y1 + 2.4, 1)
    for s0, s1 in ((0.9, 5.2), (9.3, 13.6)):
        glazing(sh, f, s0, s1, plinth + 0.2, plinth + 2.35, 4)
    for side in ("left", "right"):
        g = frames[side]
        boards(sh, g, 5.2, 8.0, plinth, top - 0.1, d=0.075)
        for s in (5.2, 8.0):
            sh.fbox(g, (s - 0.05, s + 0.05), (plinth, top - 0.1), (0.0, 0.15), FRAME, skip=("back", "bottom"))
        for y in (plinth, y1):
            glazing(sh, g, 1.4, 3.2, y + 1.0, y + 2.35, 2)
            glazing(sh, g, 5.9, 7.3, y + 1.0, y + 2.35, 1, off=0.075)
    for s in (1.8, 5.2, 9.3, 12.7):
        for y in (plinth, y1):
            glazing(sh, frames["back"], s - 0.75, s + 0.75, y + 0.95, y + 2.35, 1)
    sh.tube((-4.6, top, 6.4), (-4.6, top + 1.1, 6.4), 0.13, 0.13, ALU, sides=8)
    sh.box((2.4, top + 0.02, 5.4), (4.0, top + 0.75, 6.7), RIB, skip=("-y",))
    return sh


def works():
    w, plinth, depth = 15.0, 0.4, vh.DEPTH
    sh, frames, lengths = walls("house_works", SEED + 4, w, plinth)
    top = plinth + 6.3
    band = (top - 2.0, top - 0.9)
    for side, f in frames.items():
        L = lengths[side]
        # Ribbed sheet: flat pans, and a rib on each joint
        lap = 0.05 if side in ("front", "back") else 0.0
        sh.fbox(f, (-lap, L + lap), (plinth, plinth + 0.9), (0.0, 0.05), CONCRETE, skip=("back", "bottom") + (() if lap else ("left", "right")))
        count = round(L / 0.5)
        for n in range(count):
            a, b = L * n / count, L * (n + 1) / count
            sh.face([f.p(a, plinth + 0.88, 0.0), f.p(b, plinth + 0.88, 0.0), f.p(b, top, 0.0), f.p(a, top, 0.0)], sh.jitter(RIB, 0.03), f.out)
            if n:
                sh.fbox(f, (a - 0.05, a + 0.05), (plinth + 0.9, top - 0.45), (0.0, 0.055), scale(RIB, 1.05), skip=("back", "bottom", "top"))
        sh.fbox(f, (-0.08, L + 0.08), (top - 0.45, top + 0.05), (0.0, 0.12), RIB_DARK, skip=("back",))
        for s in (0.0, L):
            lo, hi = (s - 0.07, s + 0.12) if s == 0 else (s - 0.12, s + 0.07)
            sh.fbox(f, (lo, hi), (plinth + 0.9, top - 0.45), (0.0, 0.08), RIB_DARK, skip=("back", "top", "bottom"))
    flat_roof(sh, w, depth, top, up=0.12, edge=RIB_DARK)
    f = frames["front"]
    # The roller door: slats in a dark frame, the lowest its rubber lip
    c, half, y0, y1 = 4.0, 1.4, 0.05, 3.55
    slats = 14
    for n in range(slats):
        a, b = y0 + (y1 - y0) * n / slats, y0 + (y1 - y0) * (n + 1) / slats
        lit = n in (8, 9)
        sh.face([f.p(c - half, a, vh.PANE + 0.1), f.p(c + half, a, vh.PANE + 0.1), f.p(c + half, b, vh.PANE + 0.06), f.p(c - half, b, vh.PANE + 0.06)], FRAME if n == 0 else hexc(0x51636B) if lit else sh.jitter(hexc(0xC9CCCB), 0.03), f.out)
    for s0, s1 in ((c - half - 0.18, c - half), (c + half, c + half + 0.18)):
        sh.fbox(f, (s0, s1), (y0, y1 + 0.35), (0.0, 0.26), RIB_DARK, skip=("back",))
    sh.fbox(f, (c - half, c + half), (y1, y1 + 0.35), (0.0, 0.34), RIB_DARK, skip=("back", "left", "right"))
    entrance(sh, f, 10.6, 1.05, 2.1, 0.14, hexc(0x3F4A50), roof=0.8, off=0.06)
    glazing(sh, f, 7.0, 9.4, plinth + 1.0, plinth + 2.3, 2, off=0.06)
    glazing(sh, f, 11.9, 14.3, plinth + 1.0, plinth + 2.3, 2, off=0.06)
    glazing(sh, f, 0.8, w - 0.8, band[0], band[1], 9, off=0.06)
    for side in ("left", "right"):
        glazing(sh, frames[side], 0.9, vh.DEPTH - 0.9, band[0], band[1], 5, off=0.06)
    glazing(sh, frames["back"], 0.8, w - 0.8, band[0], band[1], 6, off=0.06)
    # What stands on such a roof: two skylights and an air plant
    for x in (-4.5, 0.2):
        sh.box((x, top + 0.02, 3.6), (x + 2.2, top + 0.42, 5.4), hexc(0xC6D0D2), skip=("-y",))
    sh.box((4.2, top + 0.02, 3.4), (6.0, top + 1.05, 5.2), RIB, skip=("-y",))
    sh.tube((5.1, top + 1.05, 4.3), (5.1, top + 1.35, 4.3), 0.55, 0.55, RIB_DARK, sides=10)
    return sh


VIEWS = {name: ((x, 4.5, -20), (0, 5.0, 2)) for name, x in (("house_flats", -13), ("house_larch", 13), ("house_duplex", 13), ("house_works", -13))}


def main():
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    common.reset(SEED)
    finish(os.path.join(common.ASSETS, "village", "modern.glb"), [flats(), larch(), duplex(), works()], SEED, BUDGET)
    if preview:
        from finds import previews
        previews(preview, VIEWS)


if __name__ == "__main__":
    main()
