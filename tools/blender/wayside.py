"""Things beside the road from the reference photos, in a file of their own (assets/places/wayside.glb): a cyclist who rests
at the rail on the Susten, a tower crane with its fence as over Andermatt, and the large dark timber house under it.

Run: blender --background --factory-startup --python tools/blender/wayside.py
"""

import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402
from finds import CONCRETE, ball, person, rock  # noqa: E402
import village_houses as vh  # noqa: E402
from village_kit import Shape, finish, hexc, scale  # noqa: E402

SEED = 5600


def ring(sh, centre, r, thick, colour, parts=18):
    """A wheel's rim and tyre, in the plane x = 0."""
    pts = [Vector(centre) + Vector((0, math.cos(2 * math.pi * k / parts) * r, math.sin(2 * math.pi * k / parts) * r)) for k in range(parts)]
    for a, b in zip(pts, pts[1:] + pts[:1]):
        sh.tube(a, b, thick, thick, colour, sides=5)


def cyclist():
    """A road cyclist who stands over the bicycle, one foot on the ground, a hand on the bars, and looks at the view."""
    sh = Shape("cyclist", SEED)
    TYRE, FRAME, STEEL = hexc(0x1B1B1D), hexc(0x9E2A22), hexc(0x8D9094)
    lean = Vector((0.05, 0, 0))
    front, back, crank = Vector((0, 0.34, -0.52)), Vector((0, 0.34, 0.48)), Vector((0, 0.28, 0.06))
    seat, head = Vector((0, 0.93, 0.22)), Vector((0, 0.86, -0.36))
    for hub in (front, back):
        ring(sh, hub, 0.325, 0.014, TYRE)
        for k in range(7):
            a = math.pi * k / 7
            d = Vector((0, math.cos(a), math.sin(a))) * 0.32
            sh.tube(hub - d, hub + d, 0.0025, 0.0025, STEEL, sides=3)
        sh.tube(hub - lean, hub + lean, 0.018, 0.018, STEEL, sides=6)
    for a, b, r in ((crank, seat, 0.016), (crank, head - Vector((0, 0.13, -0.03)), 0.02), (seat - Vector((0, 0.13, 0.02)), head, 0.016), (crank, back, 0.009), (seat - Vector((0, 0.13, 0.02)), back, 0.008), (head, front, 0.014)):
        sh.tube(a, b, r, r, FRAME, sides=6)
    ring(sh, crank + Vector((0.03, 0, 0)), 0.085, 0.006, STEEL, parts=11)
    sh.beam(seat + Vector((0, 0.03, 0.12)), seat + Vector((0, 0.045, -0.13)), (0.083, 0.03), TYRE)
    bar = head + Vector((0, 0.09, -0.07))
    sh.tube(head, bar, 0.013, 0.013, STEEL, sides=6)
    sh.tube(bar - Vector((0.2, 0, 0)), bar + Vector((0.2, 0, 0)), 0.013, 0.013, TYRE, sides=6)
    for e in (-1, 1):
        a = bar + Vector((0.2 * e, 0, 0))
        for p, q in ((a, a + Vector((0, 0.01, -0.09))), (a + Vector((0, 0.01, -0.09)), a + Vector((0, -0.09, -0.1))), (a + Vector((0, -0.09, -0.1)), a + Vector((0, -0.13, 0)))):
            sh.tube(p, q, 0.014, 0.014, TYRE, sides=6)
    # The rider stands in front of the saddle, the left foot down, the right on its pedal
    JERSEY, SHORTS = hexc(0x1F6E86), hexc(0x202226)
    person(sh, (0.03, 1.62, -0.2), (0.03, 1.33, -0.12), (0.03, 0.97, 0.02),
           [((-0.19, 1.37, -0.12), (-0.27, 1.15, -0.26), (-0.21, 0.98, -0.42)), ((0.23, 1.37, -0.12), (0.34, 1.13, -0.04), (0.24, 0.98, -0.06))],
           [((-0.08, 0.93, 0.02), (-0.13, 0.62, -0.2), (-0.11, 0.24, -0.06)), ((0.13, 0.93, 0.02), (0.24, 0.52, -0.02), (0.3, 0.07, 0.04))],
           JERSEY, SHORTS, [(-0.05, -0.1, -1), (0.2, -0.05, -1)], face=(0.75, 0, -0.6))
    ball(sh, (0.03, 1.69, -0.19), 0.125, hexc(0x9C9D9A), rows=6, sides=10, squash=(0.92, 0.72, 1.25), vary=0.03)
    return sh


YELLOW = hexc(0xB58A1E)


def lattice(sh, a, b, w, bays, colour):
    """A square lattice boom from a to b, w metres across: four rails, a rung and a brace on each side of each bay."""
    a, b = Vector(a), Vector(b)
    along = (b - a).normalized()
    u = Vector((0, 0, 1)) if abs(along.z) < 0.9 else Vector((1, 0, 0))
    v = along.cross(u).normalized()
    corners = [(u * x + v * y) * w / 2 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for c in corners:
        sh.beam(a + c, b + c, (0.13, 0.13), colour)
    for k in range(bays):
        p, q = a.lerp(b, k / bays), a.lerp(b, (k + 1) / bays)
        for i in range(4):
            c, d = corners[i], corners[(i + 1) % 4]
            c, d = (c, d) if k % 2 else (d, c)
            sh.tube(p + c, q + d, 0.04, 0.04, colour, sides=3)


def crane_mast():
    """The crane's foot and tower, 30 m, on a slab of concrete."""
    sh = Shape("crane_mast", SEED + 1)
    sh.box((-2.6, -1.0, -2.6), (2.6, 0.35, 2.6), scale(CONCRETE, 0.75))
    for x in (-1.7, 1.7):
        sh.box((x - 0.5, 0.35, -2.2), (x + 0.5, 1.9, 2.2), scale(CONCRETE, 0.62), vary=0.08)
    lattice(sh, (0, 0.35, 0), (0, 30, 0), 1.5, 15, YELLOW)
    return sh


def crane_top():
    """The part that turns: the cab, the long jib with its trolley and hook, the short one with its weights, the ties."""
    sh = Shape("crane_top", SEED + 2)
    sh.box((-0.95, 0.0, -0.95), (0.95, 0.5, 0.95), scale(YELLOW, 0.8))
    sh.box((0.97, -0.3, -1.9), (2.2, 1.6, -0.4), hexc(0x9A9C9B))
    sh.box((1.02, 0.5, -1.93), (2.15, 1.4, -1.905), hexc(0x27323A))
    lattice(sh, (0, 1.2, -0.9), (0, 1.2, -32), 1.1, 18, YELLOW)
    lattice(sh, (0, 1.2, 0.9), (0, 1.2, 11), 1.1, 6, YELLOW)
    lattice(sh, (0, 0.5, 0), (0, 7.2, 0), 0.9, 4, YELLOW)
    for z in (-13, -26, 9.6):
        sh.tube((0, 7.2, 0), (0, 1.8, z), 0.035, 0.035, hexc(0x4A4B4C), sides=3)
    for k in range(3):
        sh.box((-0.75, -1.5, 8.2 + k * 0.85), (0.75, 1.0, 8.95 + k * 0.85), scale(CONCRETE, 0.6), vary=0.08)
    sh.box((-0.6, 0.25, -20.7), (0.6, 0.55, -19.3), hexc(0x55575A))
    for x in (-0.25, 0.25):
        sh.tube((x, 0.3, -20), (x * 0.4, -13.5, -20), 0.02, 0.02, hexc(0x2B2C2E), sides=3)
    sh.box((-0.2, -14.3, -20.2), (0.2, -13.5, -19.8), scale(YELLOW, 0.8))
    return sh


def site_fence():
    """Three panels of a building site's wire fence, each on its concrete feet, one a little out of line."""
    sh = Shape("site_fence", SEED + 3)
    STEEL = hexc(0x8B9092)
    for n, turn in enumerate((0.05, -0.04, 0.09)):
        mid, d = Vector((-3.55 + n * 3.55, 0, 0)), Vector((math.cos(turn), 0, math.sin(turn)))
        a, b = mid - d * 1.7, mid + d * 1.7
        for p in (a, b):
            sh.tube(p + Vector((0, 0.04, 0)), p + Vector((0, 2.05, 0)), 0.021, 0.021, STEEL, sides=5)
            sh.box((p.x - 0.12, -0.15, p.z - 0.33), (p.x + 0.12, 0.13, p.z + 0.33), scale(CONCRETE, 0.7), vary=0.1)
        for y in (0.2, 1.1, 2.03):
            sh.tube(a + Vector((0, y, 0)), b + Vector((0, y, 0)), 0.018, 0.018, STEEL, sides=4)
        for k in range(1, 17):
            p = a.lerp(b, k / 17)
            sh.tube(p + Vector((0, 0.2, 0)), p + Vector((0, 2.03, 0)), 0.004, 0.004, STEEL, sides=3)
    return sh


def stock_fence():
    """Eleven metres of an old stock fence: wire netting that sags between its posts, pale stones heaped along its foot."""
    sh = Shape("stock_fence", SEED + 6)
    WIRE, POST, WOOD = hexc(0x77787A), hexc(0x6E7072), hexc(0x6A5743)
    posts = []
    for n in range(5):
        x, lean = -5.4 + n * 2.7, sh.rng.uniform(-0.08, 0.08)
        foot, top = Vector((x, -0.4, 0)), Vector((x + lean, 1.22, sh.rng.uniform(-0.06, 0.06)))
        if n == 3:
            sh.beam(foot, top + Vector((0, 0.1, 0)), (0.09, 0.09), WOOD)
        else:
            sh.tube(foot, top, 0.022, 0.022, POST, sides=5)
        posts.append((x, top))
    # (each wire a chain of short pieces: it hangs a little lower mid way, the lower ones less)
    level = lambda n, t, h: Vector((posts[n][0], h, 0)).lerp(Vector((posts[n + 1][0], h, 0)), t) + (posts[n][1] - Vector((posts[n][0], 1.22, 0))).lerp(posts[n + 1][1] - Vector((posts[n + 1][0], 1.22, 0)), t) * (h / 1.22) - Vector((0, 0.16 * h * t * (1 - t) * (1 + n % 2), 0))
    for n in range(4):
        for h in (0.12, 0.4, 0.68, 0.94, 1.16):
            for k in range(4):
                sh.tube(level(n, k / 4, h), level(n, (k + 1) / 4, h), 0.004, 0.004, WIRE, sides=3)
        for k in range(1, 14):
            for h0, h1 in ((0.12, 0.68), (0.68, 1.16)):
                sh.tube(level(n, k / 14, h0), level(n, k / 14, h1), 0.003, 0.003, WIRE, sides=3)
    for n in range(34):
        r = sh.rng.uniform(0.08, 0.25)
        rock(sh, (sh.rng.uniform(-5.6, 5.6), r * 0.15, sh.rng.uniform(0.12, 0.8)), r, scale(hexc(0x7C776B), sh.rng.uniform(0.7, 1.05)))
    return sh


# The large timber house: near black brown under slate. Its walls are of the kit, which reads its timber from the module
DARK, DARKER = hexc(0x4A3025), hexc(0x30211B)


def pane(sh, f, s, y, w, h, far=False):
    """A window of the dark house: glass in a dark frame with no sill (far off, one dark face)."""
    a, b, t = s - w / 2, s + w / 2, 0.09
    if far:
        sh.fbox(f, (a, b), (y, y + h), (0.0, 0.2), hexc(0x20262B), skip=("back", "left", "right", "top", "bottom"))
        return
    index = sh.windows
    sh.windows += 1
    corners = [(a, y), (b, y), (b, y + h), (a, y + h)]
    glow = lambda ss, yy: 1.0 - 0.3 * abs(ss - s) / (w / 2) - 0.14 * (yy - y) / h
    sh.face([f.p(ss, yy, vh.PANE) for ss, yy in corners], [(index / 255, glow(ss, yy), 0.0) for ss, yy in corners], f.out, "glass")
    for q0, q1, y0, y1, skip in ((a - t, a, y - t, y + h + t, ()), (b, b + t, y - t, y + h + t, ()), (a, b, y + h, y + h + t, ("left", "right")), (a, b, y - t, y, ("left", "right"))):
        sh.fbox(f, (q0, q1), (y0, y1), (0.0, vh.REVEAL), DARKER, skip=("back",) + skip)


def dormer(sh, sign, z, x0, y0, far=False, wide=2.5, high=1.75, deep=3.1):
    """A window built out of the roof's slope, its front at x0 (signed out from the ridge) and its foot at y0."""
    a, b = sorted((sign * x0, sign * (x0 - deep)))
    sh.box((a, y0 - 0.5, z - wide / 2), (b, y0 + high, z + wide / 2), DARK, tag="timber", skip=("-y", "-x" if sign > 0 else "+x"))
    f = vh.Frame((sign * x0, 0, z - wide / 2), (0, 0, 1), (sign, 0, 0))
    pane(sh, f, wide / 2, y0 + 0.45, 1.5, 1.0, far)
    out, back = Vector((sign * (x0 + 0.45), y0 + high + 0.06, z)), Vector((sign * (x0 - deep - 0.75), y0 + high + 0.55, z))
    sh.beam(out, back, (wide + 0.7, 0.13), vh.SLATE)


def timber_house(far=False):
    """The dark house over the building site: a wide gable to the front, a floor of banded stone, two of timber and the
    rooms in the roof, its balconies between tall posts."""
    keep = {n: getattr(vh, n) for n in ("TIMBER", "TIMBER_DARK", "RUBBLE", "CREAM", "BARGE")}
    vh.TIMBER, vh.TIMBER_DARK, vh.RUBBLE, vh.CREAM = DARK, DARKER, hexc(0x6A5F56), DARKER
    vh.BARGE = 0.12
    w, deep, pitch = 26.6, 17.6, 31
    sh, frames, levels, top = vh.shell("timber_house_far" if far else "timber_house", SEED + 4, w, 0.5, [(2.9, "stone"), (2.8, "boards"), (2.8, "boards")], pitch, "z", vh.SLATE, eaves=1.5, verge=1.7, gable="boards", depth=deep,
                                       tile=(5.0, 3.2) if far else (1.1, 0.9), fine=() if far else ("front", "left"), works=False)
    f, tan = frames["front"], math.tan(math.radians(pitch))
    bays = [3.4, 8.3, 13.3, 18.3, 23.2]
    for k in (1, 2):
        for s in bays:
            pane(sh, f, s, levels[k] + 0.25, 2.3, 2.05, far)
    for s in (10.8, 15.8):
        pane(sh, f, s, levels[3] + 0.3, 2.2, 1.95, far)
        pane(sh, f, s, levels[3] + 3.2, 1.7, 1.5, far)
    for s in (3.4, 8.3, 18.3, 23.2):
        pane(sh, f, s, levels[0] + 0.9, 1.9, 1.5, far)
    pane(sh, f, 13.3, levels[0] + 0.7, 2.6, 1.6, far)
    # The bands of timber across the stone, and the posts up the gable
    for side in ("front", "left", "right", "back"):
        g, long = frames[side], w if side in ("front", "back") else deep
        for y in (levels[0] + 0.3, levels[1] - 0.45):
            sh.fbox(g, (-0.02, long + 0.02), (y, y + 0.22), (0.0, 0.16), DARK, skip=("back",))
    for s in (0.35, 5.85, 10.8 - 1.65, 13.3, 15.8 + 1.65, 20.75, w - 0.35):
        high = levels[3] + (w / 2 - abs(s - w / 2)) * tan - 0.35
        sh.fbox(f, (s - 0.13, s + 0.13), (levels[1] + 0.1, high), (1.09, 1.33), DARKER, skip=("bottom",))
    if not far:
        for s0, s1, y in ((6.0, 20.6, levels[1] + 0.1), (6.0, 20.6, levels[2] + 0.1), (6.0, 20.6, levels[3] + 0.1), (9.3, 17.3, levels[3] + 3.0)):
            vh.balcony(sh, f, s0, s1, y, (), depth=1.0, boxes=False)
        # (glass in the outer bays: a pale pane between the post and the wall)
        for k in (1, 2):
            for s0, s1 in ((0.55, 5.65), (20.95, w - 0.55)):
                sh.fbox(f, (s0, s1), (levels[k], levels[k] + 0.1), (0.0, 1.0), DARK, skip=("back",))
                sh.fbox(f, (s0 + 0.1, s1 - 0.1), (levels[k] + 0.2, levels[k] + 1.0), (0.86, 0.9), hexc(0x8FA0A6))
    else:
        for y in (levels[1], levels[2], levels[3]):
            sh.fbox(f, (6.0, 20.6), (y, y + 1.05), (0.0, 1.0), DARK, skip=("back",))
    for side in ("left", "right"):
        g = frames[side]
        for s in (2.6, 6.7, 10.9, 15.0):
            pane(sh, g, s, levels[0] + 0.9, 1.3, 1.4, far)
            for k in (1, 2):
                pane(sh, g, s, levels[k] + 0.3, 1.5, 2.0, far)
                sh.fbox(g, (s - 1.15, s + 1.15), (levels[k] + 0.02, levels[k] + 0.14), (0.0, 0.95), DARKER, skip=("back",))
                sh.fbox(g, (s - 1.15, s + 1.15), (levels[k] + 0.2, levels[k] + 1.0), (0.85, 0.93), DARK if s in (2.6, 10.9) else hexc(0x8FA0A6))
    for s in (4.4, 13.3, 22.2):
        for k in (0, 1, 2):
            pane(sh, frames["back"], s, levels[k] + 0.85, 1.4, 1.35, far)
    for sign in (-1, 1):
        for z in (6.2, 12.0):
            x0 = w / 2 - 1.5
            dormer(sh, sign, z, x0, levels[3] + 1.5 * tan, far)
    # The chimney: square, dark and tall, with its cap on four short feet
    sh.box((2.2, top - 2.6, 9.0), (3.7, top + 1.5, 10.5), hexc(0x35302E), skip=("-y",))
    sh.box((2.05, top + 1.72, 8.85), (3.85, top + 1.86, 10.65), hexc(0x2A2727))
    for x in (2.3, 3.45):
        for z in (9.1, 10.25):
            sh.box((x, top + 1.5, z), (x + 0.15, top + 1.72, z + 0.15), hexc(0x2A2727), skip=("-y", "+y"))
    for n, v in keep.items():
        setattr(vh, n, v)
    return sh


VIEWS = {"stock_fence": ((3.5, 1.6, -7), (0, 0.6, 0)), "timber_house": ((14, 1.7, -36), (1, 7.5, 0)), "timber_house_far": ((14, 1.7, -36), (1, 7.5, 0)), "cyclist": ((-2.6, 1.5, -2.6), (0, 0.85, 0)), "crane_mast": ((22, 12, -45), (0, 14, 0)), "crane_top": ((40, 6, -30), (0, 0, -8)), "site_fence": ((2.5, 2.0, -9), (0, 1, 0))}

if __name__ == "__main__":
    common.reset(SEED)
    out = os.path.join(common.ASSETS, "places")
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(out, "wayside.glb"), [cyclist(), crane_mast(), crane_top(), site_fence(), stock_fence(), timber_house(), timber_house(far=True)], SEED, vh.BUDGET, reach=0.7)
    if preview:
        from finds import previews
        previews(preview, VIEWS)
