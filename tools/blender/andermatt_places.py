# The buildings of Andermatt that stand where the owner's photos were taken, each one node of assets/places/andermatt.glb,
# from the photos and the map's outlines as numbers and neutral words only (js/world/sights.js places them):
#   lodge       the white house with blue shutters: three storeys along the yard, a wing of two behind its south end,
#               and in the corner between them the garden's concrete landing, its steps and black rail
#   pavilion    the white flat-roofed building past the garden: three plain blocks, a band of blinds, a slate pier
#   church      the village church, white under a grey roof;  tower   its tower, four clocks;  belfry   the bells and
#               the red dome over them
#   pingpong    the steel table on the lawn;  fondue   a garden table laid with a pot of cheese and bread
#   rose        the shrub by the steps
#
# Every node stands on its own origin, its front toward -z, the ground at y = 0. No name and no maker's mark.
#
#   blender --background --factory-startup --python tools/blender/andermatt_places.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

import common
import leg_ends as ends
import village_houses as vh
from village_kit import Frame, Shape, finish, hexc, scale

SEED = 1441
vh.BATTEN = 0.03
BUDGET = 16000

BLUE = hexc(0x2A5B74)
ROOF = hexc(0x4A4744)
WHITE = hexc(0xE9E9E6)
CONCRETE = hexc(0xA5A199)
RAIL = hexc(0x23262A)
SLATE = hexc(0x6E716C)
BLIND = hexc(0x8F9698)
TRIM = hexc(0x3E4246)
TABLE = hexc(0x7F93A3)
CHURCH_ROOF = hexc(0x6A6C6E)
DOME = hexc(0xA8402C)
GOLD = hexc(0xC9A24A)
CLOCK = hexc(0x2B2622)
FOLIAGE = [hexc(0x4C6B2E), hexc(0x5B7B38), hexc(0x3F5B28)]
POT = hexc(0xB4432C)
BREAD = hexc(0xC08A4A)
FONDUE = hexc(0xE8C766)


def railing(sh, a, b, height=0.95, gap=0.125):
    """An iron rail from foot a to foot b: two flats and upright bars, along a level run or a flight."""
    a, b = Vector(a), Vector(b)
    up = Vector((0, 1, 0))
    for y, size in ((height, (0.045, 0.03)), (0.1, (0.03, 0.02))):
        sh.beam(a + up * y, b + up * y, size, RAIL, ends=False)
    count = max(2, round((b - a).length / gap))
    for n in range(count + 1):
        p = a.lerp(b, n / count)
        thick = 0.035 if n in (0, count) else 0.016
        sh.beam(p + up * (0.0 if n in (0, count) else 0.1), p + up * (height + (0.02 if n in (0, count) else -0.01)), (thick, thick), RAIL, ends=n in (0, count))


def flight(sh, x0, x1, z0, sign, count, rise, tread):
    """Concrete steps down from height count * rise at z0, going `sign` along z, between x0 and x1."""
    for n in range(count):
        top = rise * (count - n)
        a, b = z0 + sign * tread * n, z0 + sign * tread * (n + 1)
        sh.box((x0, -0.9, min(a, b)), (x1, top - rise + 0.001 * n, max(a, b)), sh.jitter(CONCRETE, 0.08), skip=("-y", "-z" if sign > 0 else "+z"))


def glass_door(sh, f, s, y, w, h):
    """A pair of glazed leaves down to the landing, a blue shutter each side."""
    index = sh.windows
    sh.windows += 1
    a, b, t = s - w / 2, s + w / 2, 0.09
    corners = [(a, y), (b, y), (b, y + h), (a, y + h)]
    sh.face([f.p(u, v, vh.PANE) for u, v in corners], [(index / 255, 0.8, 0.0)] * 4, f.out, "glass")
    for p0, p1 in ((a - t, a), (b, b + t), (s - 0.05, s + 0.05)):
        sh.fbox(f, (p0, p1), (y, y + h), (0.0, 0.18), WHITE, skip=("back", "bottom"))
    sh.fbox(f, (a - t, b + t), (y + h, y + h + t), (0.0, 0.18), WHITE, skip=("back",))
    panel = w / 2
    for p0, p1, inner in ((a - t - panel, a - t, "right"), (b + t, b + t + panel, "left")):
        sh.fbox(f, (p0, p1), (y - 0.02, y + h + 0.04), (0.0, 0.1), sh.jitter(BLUE, 0.05), tag="shutter", skip=("back", inner))


def lodge(far=False):
    """The house: its yard wall on z = 0, ridge along x, 11.8 m deep; the wing from z = 3.35 to 16.25 at its +x end."""
    window = (lambda sh, f, s, y, w=1.0, h=1.35, shutters=True, **_: vh.plain_window(sh, f, s, y, w=w, h=h, shutters=shutters)) if far else vh.window
    w, deep, plinth = 15.9, 11.8, 0.8
    sh, frames, levels, top = vh.shell("lodge_far" if far else "lodge", SEED, w, plinth, [(2.75, "plaster"), (2.7, "plaster"), (2.0, "plaster")], 27, "x", ROOF, eaves=0.95, verge=0.8, gable="plaster", depth=deep, tile=(0.6, 0.5), fine=("front", "back", "left", "right"))
    sh.paint = BLUE
    f, back = frames["front"], frames["back"]
    door = 6.6
    for s in (1.5, 4.0, 9.2, 11.8, 14.3):
        window(sh, f, s, levels[0] + 0.85, w=1.05, h=1.35)
    for s in (1.5, 4.0, door, 9.2, 11.8, 14.3):
        window(sh, f, s, levels[1] + 0.8, w=1.05, h=1.4)
    for s in (3.0, door, 10.5, 13.0):
        window(sh, f, s, levels[2] + 0.55, w=1.0, h=1.0)
    vh.door(sh, f, door, w=1.2, h=2.15, y=plinth, surround=scale(vh.STONE_LIGHT, 1.05), leaf=hexc(0x5A4636), step=False)
    for s in (2.2, 6.0, 9.4):
        for k in (0, 1):
            window(sh, frames["left"], s, levels[k] + 0.85, w=1.1, h=1.35)
    window(sh, frames["left"], deep / 2, levels[3] + 0.3, w=1.0, h=1.1)
    # (the wing covers the south wall past 3.35 m)
    for k in (0, 1):
        window(sh, frames["right"], 1.7, levels[k] + 0.85, w=1.0, h=1.35)
    window(sh, frames["right"], deep / 2, levels[3] + 0.3, w=1.0, h=1.1)
    for s in (2.0, 4.6, 7.2):
        window(sh, back, s, levels[0] + 0.85, w=1.1, h=1.35)
    for s in (2.0, 4.6, 7.2, 10.4, 12.8):
        window(sh, back, s, levels[1] + 0.8, w=1.1, h=1.4)
    for s in (3.2, 8.2, 12.6):
        window(sh, back, s, levels[2] + 0.55, w=1.0, h=1.0)
    vh.chimney(sh, -3.4, 7.4, levels[3] + 0.9, top + 0.9)
    vh.chimney(sh, 4.2, 4.6, levels[3] + 0.9, top + 0.8, w=0.6)
    # The way up to the yard door: a landing, its steps and a rail each side
    x = -w / 2 + door
    sh.box((x - 1.0, -0.9, -1.25), (x + 1.0, plinth + 0.012, -0.06), CONCRETE, skip=("-y", "+z"))
    flight(sh, x - 1.0, x + 1.0, -1.25, -1, 5, plinth / 5, 0.3)
    if not far:
        for side in (-0.95, 0.95):
            railing(sh, (x + side, plinth, -0.08), (x + side, plinth, -1.22))
            railing(sh, (x + side, plinth, -1.25), (x + side, 0.16, -2.45))
    # The wing: its eaves along the garden, so its ridge runs back from the yard
    ww, wd = 8.7, 12.9
    wing, wf, wl, wt = vh.shell("wing", SEED + 1, ww, plinth, [(2.75, "plaster"), (2.55, "plaster")], 25, "z", ROOF, eaves=0.8, verge=0.6, gable="plaster", depth=wd, tile=(0.6, 0.5), fine=("front", "back", "left", "right"))
    wing.paint = BLUE
    for s in (2.4, 6.2):
        for k in (0, 1):
            window(wing, wf["front"], s, wl[k] + 0.85, w=1.2, h=1.35)
            window(wing, wf["back"], s, wl[k] + 0.85, w=1.2, h=1.35)
    for s in (2.2, 6.4, 10.6):
        for k in (0, 1):
            window(wing, wf["right"], s, wl[k] + 0.85, w=1.15, h=1.35)
    # The garden side (the wing's -x wall past the house's back): the glazed door, a window over it, a round lamp
    g = wf["left"]
    glass_door(wing, g, 10.0, plinth + 0.03, 1.5, 2.15)
    window(wing, g, 10.0, wl[1] + 0.75, w=1.35, h=1.35)
    wing.fbox(g, (11.75, 11.95), (plinth + 1.75, plinth + 1.95), (0.05, 0.25), vh.LAMP, tag="lamp", skip=("back",))
    ends.merge(sh, wing, 11.5, 3.35)
    # The garden's landing in the corner, its flight down to the lawn and the black rails
    a, b, z0 = 2.6, 7.09, deep
    sh.box((a, -0.9, z0 + 0.06), (b, plinth + 0.012, z0 + 2.7), CONCRETE, skip=("-y", "-z", "+x"))
    flight(sh, a + 1.1, b - 0.55, z0 + 2.7, 1, 5, plinth / 5, 0.32)
    if not far:
        railing(sh, (a + 0.05, plinth, z0 + 0.1), (a + 0.05, plinth, z0 + 2.65))
        railing(sh, (a + 0.05, plinth, z0 + 2.65), (a + 1.1, plinth, z0 + 2.65))
        railing(sh, (a + 1.12, plinth, z0 + 2.7), (a + 1.12, 0.16, z0 + 4.0))
        railing(sh, (b - 0.6, plinth, z0 + 2.7), (b - 0.6, 0.16, z0 + 4.0))
    return sh


def block(sh, x0, x1, z0, z1, y0, y1, sides=("front", "back", "left", "right")):
    """A plain white block under a dark flat roof with a thin edge, its walls plastered."""
    w, d = x1 - x0, z1 - z0
    frames = {"front": (Frame((x0, 0, z0), (1, 0, 0), (0, 0, -1)), w), "back": (Frame((x0, 0, z1), (1, 0, 0), (0, 0, 1)), w),
              "left": (Frame((x0, 0, z0), (0, 0, 1), (-1, 0, 0)), d), "right": (Frame((x1, 0, z0), (0, 0, 1), (1, 0, 0)), d)}
    for side in sides:
        f, length = frames[side]
        sh.region(f, 0, length, y0, lambda s: y1, vh.plaster(sh), tag="wall", cell=2.5, bottom=lambda s: y0)
    sh.box((x0 - 0.1, y1, z0 - 0.1), (x1 + 0.1, y1 + 0.16, z1 + 0.1), TRIM)
    return {side: f for side, (f, _) in frames.items()}


def band(sh, f, s0, s1, y0, y1, blinds=True):
    """A long low window: glass in a dark frame, half of it behind grey slatted blinds."""
    index = sh.windows
    sh.windows += 1
    sh.fbox(f, (s0 - 0.08, s1 + 0.08), (y0 - 0.08, y1 + 0.08), (0.0, 0.06), TRIM, skip=("back",))
    sh.face([f.p(u, v, 0.15) for u, v in ((s0, y0), (s1, y0), (s1, y1), (s0, y1))], [(index / 255, 0.6, 0.0)] * 4, f.out, "glass")
    if blinds:
        end, rows = s0 + (s1 - s0) * 0.72, max(3, round((y1 - y0) / 0.13))
        for n in range(rows):
            y = y0 + (y1 - y0) * n / rows
            sh.fbox(f, (s0, end), (y + 0.02, y + (y1 - y0) / rows - 0.015), (0.0, 0.25), sh.jitter(BLIND, 0.05), skip=("back", "left"))


def pavilion():
    """In the lodge's own frame's axes, its origin on the corner toward the garden: x to 17.2, z to 22."""
    sh = Shape("pavilion", SEED + 2)
    base, top = 0.35, 3.45
    # The foot stands back under the walls and is dark, so the white blocks float over the grass
    for x0, x1, z0, z1 in ((0.5, 16.7, 0.5, 6.0), (0.5, 7.5, 6.0, 15.6), (-6.3, 24.4, 15.8, 21.4)):
        sh.box((x0, -0.9, z0), (x1, base + 0.05, z1), scale(TRIM, 0.7), skip=("-y", "+y"))
    a = block(sh, 0, 17.2, 0, 6.45, base, top)
    band(sh, a["front"], 5.0, 11.5, 1.6, 2.75)
    for s in (1.2, 2.6):
        band(sh, a["left"], s, s + 0.7, 2.3, 2.85, blinds=False)
    band(sh, a["left"], 4.5, 5.3, 1.6, 2.85, blinds=False)
    band(sh, a["right"], 1.5, 5.0, 1.4, 2.75)
    link = block(sh, 0.6, 8.0, 6.45, 15.4, base, top - 0.35, sides=("left", "right"))
    band(sh, link["left"], 2.0, 7.0, 1.2, 2.6, blinds=False)
    b = block(sh, -6.8, 24.9, 15.4, 21.9, base, 5.6)
    for y0, y1 in ((1.3, 2.5), (3.7, 4.9)):
        band(sh, b["front"], 0.8, 5.6, y0, y1)
        band(sh, b["front"], 17.0, 29.5, y0, y1)
        band(sh, b["back"], 2.0, 14.0, y0, y1)
        band(sh, b["back"], 17.0, 29.0, y0, y1)
        band(sh, b["left"], 1.5, 5.0, y0, y1)
        band(sh, b["right"], 1.5, 5.0, y0, y1)
    # The pier of laid slate that stands out of the corner and over the roof
    for f, length in ((Frame((-0.45, 0, 6.0), (1, 0, 0), (0, 0, -1)), 0.85), (Frame((-0.45, 0, 6.9), (1, 0, 0), (0, 0, 1)), 0.85), (Frame((-0.45, 0, 6.0), (0, 0, 1), (-1, 0, 0)), 0.9), (Frame((0.4, 0, 6.0), (0, 0, 1), (1, 0, 0)), 0.9)):
        sh.courses(f, 0, length, -0.9, 4.05, SLATE, course=0.2, stone=(0.25, 0.6), vary=0.2, tag="stone")
    sh.box((-0.5, 4.05, 5.95), (0.45, 4.15, 6.95), scale(SLATE, 0.8))
    return sh


def tall_window(sh, f, s, y, w, h, bars=3):
    """A church window: leaded glass under a round head in a pale stone band."""
    index = sh.windows
    sh.windows += 1
    r, a, b = w / 2, s - w / 2, s + w / 2
    head = [(s - r * math.cos(math.pi * n / 8), y + h + r * math.sin(math.pi * n / 8)) for n in range(9)]
    sh.face([f.p(a, y, 0.12), f.p(b, y, 0.12)] + [f.p(u, v, 0.12) for u, v in reversed(head)], [(index / 255, 0.35, 0.0)] * 11, f.out, "glass")
    stone = hexc(0xBDB6A8)
    for (u0, v0), (u1, v1) in zip(head, head[1:]):
        g = lambda u, v, k: f.p(s + (u - s) * k, y + h + (v - y - h) * k, 0.2)
        sh.face([g(u0, v0, 1), g(u1, v1, 1), g(u1, v1, 1 + 0.36 / w), g(u0, v0, 1 + 0.36 / w)], stone, f.out)
    for p, q in ((a - 0.18, a), (b, b + 0.18)):
        sh.fbox(f, (p, q), (y, y + h), (0.0, 0.2), stone, skip=("back",))
    sh.fbox(f, (a - 0.25, b + 0.25), (y - 0.18, y), (0.0, 0.3), stone, skip=("back",))
    for n in range(1, bars + 1):
        sh.fbox(f, (a, b), (y + h * n / bars - 0.03, y + h * n / bars + 0.03), (0.0, 0.18), TRIM, skip=("back",))


def ring(sh, y0, r0, y1, r1, colour, sides=8, tag="body"):
    """An eight-sided band of the dome about the tower's middle, its flats square to the walls."""
    at = lambda n, r, y: (r * math.cos(math.pi * (2 * n + 1) / sides), y, r * math.sin(math.pi * (2 * n + 1) / sides))
    for n in range(sides):
        a = math.pi * (2 * n + 2) / sides
        lean = (r0 - r1) / max(1e-6, abs(y1 - y0))
        pts = [at(n, r0, y0), at(n + 1, r0, y0), at(n + 1, r1, y1), at(n, r1, y1)]
        if r1 < 0.03:
            pts = pts[:2] + [(0, y1, 0)]
        sh.face(pts, sh.jitter(colour, 0.05), (math.cos(a), lean if y1 > y0 else (1 if r1 > r0 else -1), math.sin(a)), tag)


STONE_BAND = hexc(0xBDB6A8)
HALF = 2.55
# The tower's lower part ends here; the belfry stands on it as a node of its own, for a file holds no point past 32.7 m
BELLS = 25.4


def tower_sides():
    h = HALF
    return [Frame((-h, 0, -h), (1, 0, 0), (0, 0, -1)), Frame((-h, 0, h), (1, 0, 0), (0, 0, 1)), Frame((-h, 0, -h), (0, 0, 1), (-1, 0, 0)), Frame((h, 0, -h), (0, 0, 1), (1, 0, 0))]


def corner_strips(k):
    """The two strips of side k: those of the +-x sides turn the corner, the others stop at it."""
    turn = 0.07 if k > 1 else 0.0
    return (-turn, 0.5), (2 * HALF - 0.5, 2 * HALF + turn)


def tower():
    """The shaft up to the bells' floor, a clock on each side."""
    sh = Shape("tower", SEED + 4)
    for k, f in enumerate(tower_sides()):
        sh.region(f, 0, 2 * HALF, -0.9, lambda s: BELLS, vh.plaster(sh), tag="wall", cell=2.55, bottom=lambda s: -0.9)
        for s0, s1 in corner_strips(k):
            sh.fbox(f, (s0, s1), (-0.9, BELLS), (0.0, 0.07), STONE_BAND, skip=("back", "bottom", "top"))
        sh.fbox(f, (-0.18, 2 * HALF + 0.18), (20.3, 20.65), (0.0, 0.2), STONE_BAND, skip=("back",))
        # The clock: a dark face, a gold ring, twelve marks and two hands
        s, c, r = HALF, 23.0, 1.25
        dot = lambda a, k, d: f.p(s + math.sin(a) * r * k, c + math.cos(a) * r * k, d)
        sh.face([dot(2 * math.pi * n / 16, 1.0, 0.1) for n in range(16)], CLOCK, f.out)
        for n in range(16):
            a, b = 2 * math.pi * n / 16, 2 * math.pi * (n + 1) / 16
            sh.face([dot(a, 0.93, 0.24), dot(b, 0.93, 0.24), dot(b, 1.06, 0.24), dot(a, 1.06, 0.24)], GOLD, f.out)
        for n in range(12):
            a = 2 * math.pi * n / 12
            sh.face([dot(a - 0.04, 0.72, 0.24), dot(a + 0.04, 0.72, 0.24), dot(a + 0.03, 0.88, 0.24), dot(a - 0.03, 0.88, 0.24)], GOLD, f.out)
        for a, k, d in ((math.radians(312), 0.5, 0.24), (math.radians(144), 0.7, 0.38)):
            sh.face([dot(a - math.pi / 2, 0.05, d), dot(a + math.pi / 2, 0.05, d), dot(a, k, d)], GOLD, f.out)
        for y in (6.0, 13.5):
            tall_window(sh, f, HALF, y, 0.55, 1.3, bars=1)
    return sh


def belfry():
    """The bells' storey and the dome, its foot at y = 0 (js/world/sights.js stands it BELLS up)."""
    sh = Shape("belfry", SEED + 12)
    top = 31.0 - BELLS
    for k, f in enumerate(tower_sides()):
        sh.region(f, 0, 2 * HALF, 0, lambda s: top, vh.plaster(sh), tag="wall", cell=2.55, bottom=lambda s: 0)
        for s0, s1 in corner_strips(k):
            sh.fbox(f, (s0, s1), (0.35, top - 0.3), (0.0, 0.07), STONE_BAND, skip=("back", "bottom", "top"))
        sh.fbox(f, (-0.18, 2 * HALF + 0.18), (0.0, 0.35), (0.0, 0.2), STONE_BAND, skip=("back",))
        # The bells' arch: dark louvres under a round head
        s, w, y, h = HALF, 1.5, 1.0, 2.4
        head = [(s - w / 2 * math.cos(math.pi * n / 8), y + h + w / 2 * math.sin(math.pi * n / 8)) for n in range(9)]
        sh.face([f.p(s - w / 2, y, 0.1), f.p(s + w / 2, y, 0.1)] + [f.p(u, v, 0.1) for u, v in reversed(head)], hexc(0x1D1A18), f.out)
        for n in range(8):
            sh.fbox(f, (s - w / 2 + 0.06, s + w / 2 - 0.06), (y + 0.08 + 0.29 * n, y + 0.2 + 0.29 * n), (0.0, 0.26), hexc(0x4C4038), skip=("back",))
    over = HALF + 0.35
    sh.box((-over, top - 0.3, -over), (over, top + 0.1, over), STONE_BAND)
    # The dome: a skirt over the cornice, the red onion, the open lantern and its own small onion, ball and cross
    big = [(5.7, 3.15), (6.3, 2.55), (7.2, 2.3), (8.0, 2.35), (8.9, 2.15), (9.8, 1.55), (10.4, 1.05)]
    small = [(12.0, 1.2), (12.3, 0.95), (12.8, 1.0), (13.4, 0.6), (13.9, 0.2), (14.8, 0.02)]
    for profile in (big, small):
        for (y0, r0), (y1, r1) in zip(profile, profile[1:]):
            ring(sh, y0, r0, y1, r1, DOME)
    ring(sh, 10.4, 1.05, 10.55, 1.2, scale(DOME, 0.8))
    ring(sh, 10.55, 0.6, 12.0, 0.6, hexc(0x2A2320))
    for n in range(8):
        a = math.pi * (2 * n + 1) / 8
        sh.beam((0.9 * math.cos(a), 10.5, 0.9 * math.sin(a)), (0.9 * math.cos(a), 12.05, 0.9 * math.sin(a)), (0.2, 0.2), DOME, ends=False)
    sh.box((-0.16, 14.6, -0.16), (0.16, 14.92, 0.16), GOLD)
    sh.box((-0.035, 14.92, -0.035), (0.035, 16.3, 0.035), GOLD, skip=("-y",))
    for x0, x1 in ((-0.38, -0.035), (0.035, 0.38)):
        sh.box((x0, 15.65, -0.035), (x1, 15.72, 0.035), GOLD)
    return sh


def church():
    """Its middle the nave's, the nave along x, the choir at +x."""
    sh, frames, levels, top = vh.shell("church", SEED + 5, 27.0, 0.5, [(8.6, "plaster")], 44, "x", CHURCH_ROOF, eaves=0.55, verge=0.35, gable="plaster", depth=14.6, tile=(0.7, 0.6), works=False)
    for side in ("front", "back"):
        for n in range(5):
            tall_window(sh, frames[side], 3.0 + 5.1 * n, 3.0, 1.5, 3.4)
    # The west front (-x): a door under a round window's place, and a niche of stone over it
    west = frames["left"]
    vh.door(sh, west, 7.3, w=2.2, h=3.2, y=0.3, surround=hexc(0xBDB6A8), leaf=hexc(0x4A3424), lit=False)
    tall_window(sh, west, 7.3, 5.6, 1.7, 2.0, bars=2)
    choir, cf, cl, ct = vh.shell("choir", SEED + 6, 9.0, 0.5, [(8.0, "plaster")], 46, "x", CHURCH_ROOF, eaves=0.5, verge=0.3, gable="plaster", depth=10.0, tile=(0.7, 0.6), works=False)
    for s in (2.4, 6.4):
        tall_window(choir, cf["back"], s, 3.0, 1.4, 3.2)
    tall_window(choir, cf["right"], 5.0, 3.2, 1.5, 3.0)
    low, lf, ll, lt = vh.shell("sacristy", SEED + 7, 6.4, 0.5, [(3.9, "plaster")], 32, "x", CHURCH_ROOF, eaves=0.4, verge=0.3, gable="plaster", depth=5.0, tile=(0.7, 0.6), works=False)
    for s in (1.8, 4.6):
        tall_window(low, lf["front"], s, 1.7, 0.8, 1.2, bars=1)
    whole = Shape("church", SEED + 8)
    ends.merge(whole, sh, -3.2, -7.3)
    ends.merge(whole, choir, 14.7, -4.6)
    ends.merge(whole, low, 16.6, -9.3)
    whole.windows = sh.windows
    return whole


def pingpong():
    sh = Shape("pingpong", SEED + 9)
    sh.box((-1.37, 0.735, -0.76), (1.37, 0.76, 0.76), TABLE)
    # The white lines, and the steel net on its posts
    line = hexc(0xE4E8EA)
    for x0, x1, z0, z1 in ((-1.37, 1.37, -0.76, -0.735), (-1.37, 1.37, 0.735, 0.76), (-1.37, -1.345, -0.73, 0.73), (1.345, 1.37, -0.73, 0.73), (-1.34, 1.34, -0.006, 0.006)):
        sh.face([(x0, 0.775, z0), (x1, 0.775, z0), (x1, 0.775, z1), (x0, 0.775, z1)], line, (0, 1, 0))
    sh.box((-0.01, 0.79, -0.85), (0.01, 0.91, 0.85), hexc(0x3A4046))
    for x in (-0.95, 0.95):
        for z in (-0.5, 0.5):
            sh.beam((x, 0, z), (x, 0.735, z), (0.05, 0.05), TRIM, ends=False)
        sh.beam((x, 0.12, -0.5), (x, 0.12, 0.5), (0.035, 0.035), TRIM, ends=False)
    # Two bats and a ball left on it
    for x, z, tint in ((-0.7, 0.3, hexc(0xB3302A)), (0.55, -0.35, hexc(0x25282C))):
        ends.disc(sh, x, 0.79, z, 0.08, tint, 10)
        sh.box((x + 0.07, 0.778, z - 0.014), (x + 0.17, 0.798, z + 0.014), BREAD, skip=("-y",))
    sh.tube((-0.4, 0.762, 0.12), (-0.4, 0.8, 0.12), 0.018, 0.012, hexc(0xF2F0E8), sides=6)
    return sh


def fondue():
    """A slatted garden table with a red pot of cheese over its burner, bread in a basket, forks and two glasses."""
    sh = Shape("fondue", SEED + 10)
    wood = hexc(0x8A6B48)
    for n in range(6):
        z = -0.42 + 0.145 * n
        sh.box((-0.75, 0.7, z), (0.75, 0.735, z + 0.12), sh.jitter(wood, 0.12, 0.03))
    for x in (-0.6, 0.6):
        for z in (-0.36, 0.36):
            sh.beam((x, 0, z), (x, 0.7, z), (0.06, 0.06), scale(wood, 0.8), ends=False)
    y = 0.737
    sh.tube((0, y, 0), (0, y + 0.02, 0), 0.13, 0.13, TRIM, sides=12)
    ends.disc(sh, 0, y + 0.02, 0, 0.13, TRIM, 12)
    for n in range(3):
        a = n * 2.094
        sh.beam((0.11 * math.cos(a), y + 0.02, 0.11 * math.sin(a)), (0.09 * math.cos(a), y + 0.12, 0.09 * math.sin(a)), (0.012, 0.012), TRIM, ends=False)
    sh.tube((0, y + 0.03, 0), (0, y + 0.07, 0), 0.035, 0.03, vh.LAMP, sides=8, tag="lamp")
    sh.tube((0, y + 0.12, 0), (0, y + 0.22, 0), 0.105, 0.135, POT, sides=14)
    ends.disc(sh, 0, y + 0.205, 0, 0.128, FONDUE, 14)
    sh.beam((0.13, y + 0.19, 0), (0.3, y + 0.21, 0), (0.03, 0.022), POT)
    for a in (0.8, 2.3, 4.4):
        c, s = math.cos(a), math.sin(a)
        sh.beam((0.03 * c, y + 0.21, 0.03 * s), (0.27 * c, y + 0.36, 0.27 * s), (0.007, 0.007), hexc(0xBFC3C6), ends=False)
        sh.beam((0.2 * c, y + 0.316, 0.2 * s), (0.28 * c, y + 0.366, 0.28 * s), (0.018, 0.018), hexc(0x2B2B2D))
    sh.tube((-0.46, y, 0.1), (-0.46, y + 0.08, 0.1), 0.1, 0.14, hexc(0x9B7A4E), sides=10)
    for n in range(9):
        a, r = n * 2.4, 0.03 + 0.09 * (n % 3) / 2
        x, z = -0.46 + r * math.cos(a), 0.1 + r * math.sin(a)
        sh.box((x - 0.025, y + 0.05, z - 0.025), (x + 0.025, y + 0.1 + 0.008 * (n % 4), z + 0.025), sh.jitter(BREAD, 0.2), skip=("-y",))
    for x, z in ((0.42, -0.2), (-0.2, -0.3)):
        sh.tube((x, y, z), (x, y + 0.01, z), 0.032, 0.03, hexc(0xC9D3D4), sides=8)
        sh.tube((x, y + 0.01, z), (x, y + 0.09, z), 0.006, 0.006, hexc(0xC9D3D4), sides=5)
        sh.tube((x, y + 0.09, z), (x, y + 0.18, z), 0.02, 0.036, hexc(0xD9D3A0), sides=8)
    for x, z, turn in ((-0.35, -0.85, 0.1), (0.4, -0.9, -0.1), (-0.3, 0.88, math.pi), (0.42, 0.85, math.pi + 0.15)):
        ends.chair(sh, x, z, turn)
    return sh


def rose():
    sh = Shape("rose", SEED + 11)
    for n in range(9):
        a, r = n * 2.4, sh.rng.uniform(0.25, 0.7)
        sh.beam((0.06 * math.cos(a), 0, 0.06 * math.sin(a)), (r * math.cos(a), sh.rng.uniform(0.7, 1.3), r * math.sin(a)), (0.014, 0.014), hexc(0x5C5236), ends=False)
    ends.leaves(sh, (0.0, 0.7, 0.0), (0.75, 0.6, 0.75), 260, FOLIAGE, 0.075, 0.035)
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    os.makedirs(out, exist_ok=True)
    shapes = [lodge(), lodge(far=True), pavilion(), church(), tower(), belfry(), pingpong(), fondue(), rose()]
    finish(os.path.join(out, "andermatt.glb"), shapes, SEED, BUDGET, reach=0.7)
    preview = os.environ.get("TWISTY_PREVIEW")
    if preview:
        from bike_kit import render
        views = {"lodge": ((-1.0, 3.0, 24.5), (6.0, 3.4, 13.0)), "lodge_far": ((-9.0, 2.5, -20.0), (2.0, 4.5, 0)), "pavilion": ((-9.0, 2.4, -12.0), (3.0, 2.0, 5.0)), "church": ((-30.0, 3.0, -30.0), (2.0, 7.0, 0)), "tower": ((-9.0, 14.0, -22.0), (0, 14.0, 0)), "belfry": ((-6.0, 3.0, -20.0), (0, 8.0, 0)),
                 "pingpong": ((1.8, 1.7, -2.4), (0, 0.6, 0)), "fondue": ((0.8, 1.5, -1.4), (0, 0.8, 0)), "rose": ((1.2, 1.4, -2.4), (0, 0.7, 0))}
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for obj in objects:
            if obj.name not in views:
                continue
            for other in objects:
                other.hide_render = other is not obj
            eye, target = views[obj.name]
            render(bpy.context.scene, os.path.join(preview, f"{obj.name}.png"), eye, target, lens=24 if obj.name in ("lodge", "lodge_far", "pavilion", "church", "tower", "belfry") else 35)
