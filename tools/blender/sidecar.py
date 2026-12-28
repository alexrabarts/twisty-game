# The sports tourer with a sidecar that stands in the car park at the lookout over Airolo, from the owner's two
# photographs of one there: a fully faired tourer in red, white and dark blue on car tyres, and on its right an open
# one-seat chair of glass fibre in the same bands, with a roll hoop, a boot lid and a bubble windscreen in a black frame.
# No maker's name, sticker or number: the plates are blank.
#
# Two nodes: `near` (every part) and `far` (the shells, the wheels and little else). The game's axes: +x the rider's
# left, +z ahead, the ground at 0, the origin under the middle of the bicycle's wheelbase.
#   blender --background --factory-startup --python tools/blender/sidecar.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bike_parts as parts  # noqa: E402
from bike_kit import Kit, render, spline  # noqa: E402
from common import ASSETS  # noqa: E402

OUT = os.path.join(ASSETS, "lookout", "sidecar.glb")
FRONT, REAR = (0, 0.3, 0.755), (0, 0.3, -0.755)
# The chair: the middle of its body across, and its wheel (from the photographs' solved cameras, scaled by the tourer's own
# height of 1.215 m)
CX = -0.79
CHAIR = (-1.335, 0.277, -0.325)
COLOURS = {
    "paint": (0xB0141A, 0.16, 0.1), "white": (0xCDD0D1, 0.16, 0.05), "paint_dark": (0x1B2056, 0.2, 0.1), "gold": (0x9C8660, 0.4, 0.3),
    "fleece": (0x6F7278, 1.0, 0.0), "screen": (0x2B3640, 0.05, 0.1), "lens_red": (0x9C1015, 0.15, 0.1), "lens_clear": (0xC9CDD0, 0.12, 0.2),
    "polished": (0xB4B7BA, 0.24, 0.45), "amber": (0xE58212, 0.15, 0.05), "helmet": (0x1D2C8C, 0.14, 0.2), "helmet_accent": (0xF0F2F4, 0.16, 0.1),
}


def lerp(a, b, t):
    return a + (b - a) * t


# The chair's shell, skinned over rows that lie on its bands, so a band's edge is an edge of the mesh and stays sharp.
# Every station is measured where the photographs' two rays to one point meet:
# (z, half width, deck height, crown over the deck, foot of the red band, top of it, top of the blue, foot of it, foot)
STATIONS = [
    (-1.055, 0.3, 0.625, 0, 0.48, 0.6, 0.335, 0.233, 0.205), (-1.035, 0.335, 0.645, 0, 0.48, 0.6, 0.335, 0.233, 0.205), (-0.9, 0.375, 0.65, 0, 0.475, 0.595, 0.33, 0.228, 0.2),
    (-0.62, 0.388, 0.64, 0, 0.46, 0.585, 0.325, 0.228, 0.2), (-0.3, 0.392, 0.6, 0, 0.43, 0.555, 0.315, 0.228, 0.2), (0, 0.392, 0.575, 0.03, 0.4, 0.525, 0.305, 0.228, 0.2),
    (0.25, 0.39, 0.565, 0.075, 0.385, 0.497, 0.305, 0.228, 0.2), (0.36, 0.389, 0.555, 0.085, 0.382, 0.49, 0.312, 0.228, 0.2), (0.52, 0.385, 0.525, 0.066, 0.38, 0.482, 0.318, 0.233, 0.205),
    (0.7, 0.378, 0.485, 0.062, 0.372, 0.455, 0.312, 0.228, 0.2), (0.85, 0.355, 0.435, 0.05, 0.362, 0.415, 0.285, 0.218, 0.19), (0.95, 0.305, 0.405, 0.045, 0.355, 0.39, 0.25, 0.208, 0.18),
    (1.005, 0.235, 0.388, 0.03, 0.345, 0.372, 0.24, 0.208, 0.18), (1.032, 0.15, 0.374, 0.02, 0.335, 0.36, 0.238, 0.213, 0.185), (1.045, 0.06, 0.357, 0.01, 0.325, 0.345, 0.24, 0.228, 0.2),
]
OPEN = (-0.50, 0.30)
# Where the red band ends, on a slant with its foot first
RED_END = 0.785


def station(z):
    for a, b in zip(STATIONS, STATIONS[1:]):
        if a[0] <= z <= b[0]:
            t = (z - a[0]) / (b[0] - a[0])
            return [lerp(p, q, t) for p, q in zip(a, b)]
    return STATIONS[0 if z < STATIONS[0][0] else -1]


def shell(k, steps):
    rows = []
    for z, w, deck, crown, lo, hi, blue, strip, foot in spline(STATIONS, steps):
        half = [(0.0, foot), (0.90 * w, foot), (0.975 * w, strip), (1.0 * w, blue), (1.0 * w, lo), (0.99 * w, lerp(lo, hi, 0.5)), (0.97 * w, hi),
                (0.945 * w, lerp(hi, deck, 0.7)), (0.88 * w, deck), (0.6 * w, deck + crown * 0.62), (0.0, deck + crown)]
        rows.append((z, half))
    names = {0: "vent", 1: "white", 2: "paint_dark", 3: "white", 4: "paint", 5: "paint", 6: "white", 7: "white", 8: "white", 9: "white"}
    n = len(rows[0][1])
    verts, faces, mats = [], [], []
    for z, half in rows:
        for side in (1, -1):
            slant = 0.05 * max(0.0, 1 - abs(z - RED_END) / 0.2)
            verts += [(CX + side * x, y, z + slant * {4: -1, 5: 0, 6: 1}.get(j, 0)) for j, (x, y) in enumerate(half)]
    for i in range(len(rows) - 1):
        z = (rows[i][0] + rows[i + 1][0]) / 2
        for s in (0, 1):
            for j in range(n - 1):
                if j >= 8 and OPEN[0] < z < OPEN[1]:
                    continue
                a = i * 2 * n + s * n + j
                faces.append((a, a + 1, a + 1 + 2 * n, a + 2 * n))
                mats.append("white" if names[j] == "paint" and z > RED_END else names[j])
    # The ends, closed band by band
    for i in (0, len(rows) - 1):
        for j in range(n - 1):
            a, b = i * 2 * n + j, i * 2 * n + n + j
            faces.append((a, a + 1, b + 1, b))
            mats.append(names[j] if i == 0 or j == 2 else "white")
    k.emit(verts, faces, mats, sharp=38, solid=0.012)


# The wing over the wheel is one shell with the chair's side: it swells out of it at the seat, runs over the wheel in the
# same bands and ends in a flat face behind. (z, how far out, top at the side, top at its outer edge)
WING = [(-0.62, 1.40, 0.535, 0.49), (-0.585, 1.435, 0.57, 0.515), (-0.49, 1.475, 0.592, 0.54), (-0.34, 1.488, 0.592, 0.54), (-0.19, 1.465, 0.572, 0.515), (-0.07, 1.39, 0.548, 0.485),
        (0.06, 1.305, 0.522, 0.465), (0.22, 1.24, 0.499, 0.452), (0.38, 1.196, 0.485, 0.448), (0.52, 1.171, 0.472, 0.445)]


def wing(k, steps):
    rows = []
    for z, out, top, edge in spline(WING, steps):
        _, w, _, _, lo, _, blue, strip, foot = station(z)
        inner = -CX + w - 0.03
        lo, blue = min(lo, 0.435), blue - 0.005
        # (the flap behind the wheel ends with its blue)
        foot = strip - 0.002 if z < -0.5 else foot
        # (the arch: the lip stands just over the rim)
        a = (z - CHAIR[2] + 0.02) / 0.262
        arch = 0.245 + 0.178 * math.sqrt(1 - a * a) if abs(a) < 1 else 0
        side = [(inner, top - 0.002), (lerp(inner, out, 0.45), top), (lerp(inner, out, 0.82), lerp(top, edge, 0.35)), (out - 0.012, edge), (out, lerp(edge, lo, 0.5)), (out, lo), (out, blue), (out - 0.004, strip), (out - 0.02, foot)]
        rows.append((z, [(x, max(y, arch) if q > 3 else y) for q, (x, y) in enumerate(side)]))
    names = ["paint", "paint", "paint", "paint", "paint", "white", "paint_dark", "white"]
    n = len(names) + 1
    verts = [(-x, y, z) for z, side in rows for x, y in side]
    faces, mats = [], []
    for i in range(len(rows) - 1):
        for j in range(n - 1):
            a = i * n + j
            if all(rows[i + d][1][j][1] - rows[i + d][1][j + 1][1] < 1e-4 for d in (0, 1)) and j > 3:
                continue
            faces.append((a, a + 1, a + 1 + n, a + n))
            mats.append(names[j])
    # The face behind the wheel, in the same bands down to the flap's foot
    z, side = rows[0]
    inner, q = side[0][0], len(verts)
    verts += [(-inner, side[j][1], z) for j in (5, 6, 7)]
    faces += [(0, 1, 2, 3, 4, 5, q), (5, 6, q + 1, q), (6, 7, q + 2, q + 1)]
    mats += ["paint", "white", "paint_dark"]
    k.emit(verts, faces, mats, sharp=36, solid=0.012)


# A bar of rounded box section swept along points in a plane across: (x, y, z, half thick, half deep)
def bar(k, path, name, ring, steps):
    path = spline([(i, *p) for i, p in enumerate(path)], steps)
    verts, faces = [], []
    for i, (_, x, y, z, thick, deep) in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        dx, dy = b[1] - a[1], b[2] - a[2]
        size = math.hypot(dx, dy) or 1
        nx, ny = -dy / size, dx / size
        for q in range(ring):
            c = 2 * math.pi * (q + 0.5) / ring
            cu, su = (math.copysign(abs(f(c)) ** 0.55, f(c)) for f in (math.cos, math.sin))
            verts.append((x + nx * thick * cu, y + ny * thick * cu, z + deep * su))
    for i in range(len(path) - 1):
        for q in range(ring):
            a, b = i * ring + q, i * ring + (q + 1) % ring
            faces.append((a, b, b + ring, a + ring))
    faces += [tuple(range(ring)), tuple(range(len(verts) - ring, len(verts)))]
    k.emit(verts, faces, [name] * len(faces), sharp=50)


def chair(k, near):
    shell(k, 3 if near else 1)
    wing(k, 3 if near else 1)
    # Inside: a dark blue tub, the seat's back in grey fleece from the floor up between the hoop's feet
    k.box((0.68, 0.02, 0.84), (CX, 0.235, -0.08), "trim", bevel=0)
    for side in (-1, 1):
        k.box((0.012, 0.32, 0.82), (CX + side * 0.338, 0.40, -0.09), "paint_dark", bevel=0)
    k.box((0.68, 0.32, 0.02), (CX, 0.40, 0.32), "trim", bevel=0)
    k.box((0.68, 0.40, 0.02), (CX, 0.42, -0.50), "trim", bevel=0)

    def back(u, v):
        a = (v - 0.5) * 2
        y = lerp(0.27, 0.90, u) - 0.05 * a ** 4 * u ** 3
        w = 0.335 if y < 0.58 else lerp(0.362, 0.262, ((y - 0.58) / 0.32) ** 2)
        return (CX + w * a, y, lerp(-0.15, -0.55, u ** 0.9) + 0.05 * (1 - a * a) * math.sin(math.pi * min(1, u * 1.1)) + 0.05 * a * a * (1 - u))
    k.sheet(back, "fleece", nu=10 if near else 3, nv=10 if near else 3, thick=0.06, sharp=80)
    if near:
        k.tube([(x, y, z - 0.012) for x, y, z in [back(i / 6, 0) for i in range(3, 6)] + [back(1, i / 10) for i in range(11)] + [back(i / 6, 1) for i in range(5, 2, -1)]], 0.013, "rubber", seg=6, smooth=1)
    k.box((0.60, 0.12, 0.36), (CX, 0.31, -0.02), "fleece", bevel=0.045, segments=2 if near else 1)

    # Boot: the lid with its rounded rim, raised over the deck and wider ahead than behind
    k.loft([(-1.072, 0.655, 0.69, 0.255, 4, 4, 0.5, 1, 1, CX), (-1.058, 0.648, 0.706, 0.295, 5, 5, 0.5, 1, 1, CX), (-1.01, 0.646, 0.716, 0.322, 6, 6, 0.5, 1, 1, CX), (-0.85, 0.646, 0.724, 0.342, 6, 6, 0.5, 1, 1, CX), (-0.70, 0.646, 0.724, 0.35, 6, 6, 0.5, 1, 1, CX), (-0.665, 0.65, 0.712, 0.345, 5, 5, 0.5, 1, 1, CX)],
           "white", ring=20 if near else 8, steps=2 if near else 1, sharp=50)

    # The moulded headrest that rises from the lid to the seat's back: a flat front with sloping sides
    def rest(u, v):
        a = (v - 0.5) * 2
        up = min(1, u / 0.8)
        w = lerp(0.318, 0.235, up)
        rim = max(0, abs(a) - 0.8) / 0.2
        return (CX + w * a, lerp(0.70, 0.905, math.sin(up * math.pi / 2) ** 0.9) - 0.035 * rim * rim * up, lerp(-0.70, -0.625, up) + (0.10 * (u - 0.8) / 0.2 if u > 0.8 else 0) + 0.055 * rim * rim)
    k.sheet(rest, "white", nu=10 if near else 4, nv=14 if near else 6, thick=0.012, sharp=60)

    # The roll hoop: a flat bar, broad at its feet on the shoulders, a clear pane in it
    arch = [(-0.352, 0.655, -0.585, 0.042, 0.082), (-0.353, 0.75, -0.605, 0.037, 0.066), (-0.352, 0.88, -0.632, 0.029, 0.050), (-0.343, 0.955, -0.645, 0.025, 0.045), (-0.308, 0.992, -0.648, 0.022, 0.043), (-0.22, 1.001, -0.648, 0.019, 0.042), (0, 1.003, -0.648, 0.018, 0.042)]
    arch += [(-x, y, z, a, b) for x, y, z, a, b in reversed(arch[:-1])]
    bar(k, [(CX + x, y, z, a, b) for x, y, z, a, b in arch], "white", 12 if near else 6, 3 if near else 1)
    k.sheet(lambda u, v: (CX + lerp(-0.305, 0.305, v), lerp(0.76, 0.99, u), -0.635), "glass", nu=1, nv=2, thick=0.005)

    # The windscreen: from a black frame that leans forward over the seat down to the deck, its foot square across the bonnet
    def rim(v):
        a = (v - 0.5) * 2
        rise = (1 - abs(a) ** 2.7) ** 0.6
        return (CX + 0.385 * a * (1 - 0.10 * rise), 0.585 + 0.31 * rise, -0.178 + 0.225 * rise)

    def foot(v):
        a = (v - 0.5) * 2
        s, side = abs(a), math.copysign(1, a)
        if s > 0.62:
            q = (s - 0.62) / 0.38
            x, z = lerp(0.345, 0.385, q), lerp(0.315, -0.178, q)
        else:
            q = s / 0.62
            x, z = 0.345 * q, 0.375 - 0.03 * q ** 2 - 0.03 * q ** 8
        deck = station(z)[2]
        return (CX + side * x, 0.577 + 0.085 * (1 - q ** 2.4) if s <= 0.62 else deck + 0.018, z)

    def pane(u, v):
        p, q = rim(v), foot(v)
        lift = 0.035 * math.sin(math.pi * u) * (1 - abs((v - 0.5) * 2) ** 4)
        return (lerp(p[0], q[0], u), lerp(p[1], q[1], u) + lift, lerp(p[2], q[2], u))
    k.sheet(pane, "screen", nu=7 if near else 2, nv=20 if near else 8, thick=0.004, sharp=80)
    count = 24 if near else 8
    k.tube([tuple(rim(i / count)) for i in range(count + 1)], 0.0155, "rubber", seg=6 if near else 4, smooth=1)
    k.tube([tuple(foot(i / count)) for i in range(count + 1)], 0.0145, "rubber", seg=6 if near else 4, smooth=1)

    # The lamps: a car's cluster set across the right of the tail, the indicator wrapped round the nose
    k.box((0.50, 0.15, 0.03), (CX - 0.09, 0.412, -1.056), "lens_red", rot=(0, 0, 0), bevel=0.01)
    k.box((0.385, 0.062, 0.034), (CX - 0.1515, 0.373, -1.058), "lens_clear", rot=(0, 0, 0), bevel=0.008)
    verts, faces = [], []
    lamp = [(0.745, 0.312, 0.306), (0.79, 0.35, 0.292), (0.87, 0.352, 0.268), (0.94, 0.35, 0.248), (0.985, 0.354, 0.240), (1.012, 0.37, 0.240), (1.034, 0.352, 0.242)]
    for z, high, low in lamp:
        w = station(z)[1]
        verts += [(CX - w - 0.007, high, z + 0.006), (CX - w - 0.009, low, z + 0.006)]
    for i in range(len(lamp) - 1):
        faces.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    k.emit(verts, faces, ["amber", "amber", "amber", "amber", "lens_clear", "lens_clear"], solid=0.014)

    if not near:
        return
    # Catches, wing nuts and studs in chrome, the step's black fin, the seam between body and bonnet
    k.box((0.014, 0.05, 0.026), (CX - 0.392, 0.545, 0.055), "chrome", bevel=0.004)
    k.box((0.012, 0.05, 0.016), (CX - 0.396, 0.495, 0.055), "chrome", bevel=0.004)
    for z in (-0.468, -0.396, -0.26):
        k.cylinder(0.010, 0.022, (CX - 0.372, 0.60 if z < -0.3 else 0.59, z), "chrome", seg=8)
    k.cylinder(0.012, 0.024, (CX - 0.388, 0.625, -0.60), "chrome", axis="x", seg=8)
    for x in (-0.23, -0.115, 0.0, 0.115, 0.23):
        k.cylinder(0.011, 0.012, (CX + x, 0.735, -0.694), "chrome", axis="z", seg=8)
    k.box((0.26, 0.032, 0.012), (CX, 0.862, -0.652), "lens_clear", bevel=0.004)
    for x in (-0.10, 0.10):
        k.cylinder(0.014, 0.014, (CX + x, 0.862, -0.662), "chrome", axis="z", seg=8)
    for x in (-0.26, 0.19):
        k.box((0.055, 0.008, 0.018), (CX + x, 0.612, 0.525), "chrome", rot=(0, 0.5, 0), bevel=0.003)
        k.cylinder(0.009, 0.016, (CX + x, 0.61, 0.525), "chrome", seg=8)
    # (the seam: along the side under the screen, down round the corner and across the bonnet at the wing nuts)
    seam = [(-0.03, 0.535), (0.20, 0.532), (0.40, 0.524), (0.47, 0.527)]
    k.tube([(CX - station(z)[1] * 0.955 - 0.004, y, z) for z, y in seam], 0.0035, "trim", seg=4, smooth=2)

    def bonnet(x, z):
        _, w, deck, crown, *_ = station(z)
        s = abs(x) / w
        return deck + crown * (lerp(1, 0.62, s / 0.6) if s < 0.6 else lerp(0.62, 0, min(1, (s - 0.6) / 0.28)))
    k.tube([(CX + x, bonnet(x, 0.52) + 0.002, 0.525) for x in (-0.345, -0.28, -0.2, -0.1, 0, 0.1, 0.2, 0.28, 0.345)], 0.0035, "trim", seg=4, smooth=1)
    k.panel([(0.09, 0.345), (0.15, 0.335), (0.135, 0.27), (0.075, 0.255)], CX - 0.485, 0.05, "vent")
    k.box((0.10, 0.018, 0.006), (CX + 0.10, 0.683, -1.073), "chrome", bevel=0)


def cycle(k, near):
    ring = 22 if near else 10
    steps = 3 if near else 1

    # The full fairing: red over white, a line of dark blue beside the lamp, a mouth in the flank
    def fairing(u, up, side):
        if near and 0.50 < u < 0.60 and -0.45 < up < -0.08 and abs(side) > 0.7:
            return "vent"
        return "paint" if up > 0.14 else "white" if up > -0.72 else "paint_dark"
    k.loft([(0.825, 0.70, 0.80, 0.10, 4, 4), (0.80, 0.66, 0.885, 0.17, 4, 4), (0.735, 0.60, 0.94, 0.215, 3.6, 4), (0.64, 0.535, 0.965, 0.25, 3.4, 4, 0.45, 0.85), (0.50, 0.44, 0.95, 0.272, 3.4, 3.6, 0.5, 0.82),
            (0.34, 0.27, 0.90, 0.28, 3.2, 3.4, 0.52, 0.8), (0.14, 0.215, 0.83, 0.275, 3, 3.4, 0.55, 0.8), (-0.08, 0.225, 0.75, 0.255, 3, 3.2, 0.55, 0.85), (-0.24, 0.29, 0.66, 0.225, 3, 3, 0.55, 0.9)], fairing, ring=ring, steps=steps, sharp=28)
    k.box((0.25, 0.125, 0.03), (0, 0.79, 0.817), "headlight", rot=(-0.24, 0, 0), bevel=0.02, segments=2 if near else 1)

    def screen(u, v):
        a = (v - 0.5) * 2
        return (a * lerp(0.215, 0.155, u), lerp(0.935, 1.215, u ** 0.85) - 0.05 * a * a, lerp(0.765, 0.44, u) - 0.12 * a * a)
    k.sheet(screen, "glass", nu=6 if near else 2, nv=8 if near else 3, thick=0.006, sharp=80)
    if near:
        k.tube([(-0.205, 0.905, 0.66), (-0.12, 0.945, 0.745), (0, 0.957, 0.775), (0.12, 0.945, 0.745), (0.205, 0.905, 0.66)], 0.012, "rubber", seg=6, smooth=2)
        # (behind the lamp each side: a black vent under the screen's foot, and a line of dark blue ahead of it)
        for side in (-1, 1):
            def flank(z, y):
                w = 0.17 if z > 0.82 else lerp(0.25, 0.17, (z - 0.64) / 0.18) if z > 0.64 else lerp(0.272, 0.25, (z - 0.50) / 0.14)
                return side * (w * (1 - 0.35 * max(0, (y - 0.80) / 0.16) ** 2.2) + 0.006)

            def patch(a, b, c, d):
                def at(u, v):
                    z = lerp(lerp(a[0], b[0], v), lerp(d[0], c[0], v), u)
                    y = lerp(lerp(a[1], b[1], v), lerp(d[1], c[1], v), u)
                    return (flank(z, y), y, z)
                return at
            k.sheet(patch((0.60, 0.925), (0.665, 0.90), (0.79, 0.735), (0.755, 0.735)), "paint_dark", nu=8, nv=2, thick=0.004)
            k.sheet(patch((0.555, 0.90), (0.595, 0.915), (0.74, 0.745), (0.60, 0.80)), "vent", nu=8, nv=3, thick=0.006)

    # Tank and side panels: red with the white wedge under it
    k.loft([(0.40, 0.74, 0.89, 0.12), (0.30, 0.70, 0.96, 0.19, 2.5, 3), (0.14, 0.66, 0.985, 0.225, 2.5, 3), (-0.04, 0.64, 0.97, 0.22, 2.5, 3), (-0.18, 0.62, 0.88, 0.18, 2.5, 3), (-0.27, 0.64, 0.80, 0.12)],
           lambda u, up, side: "white" if -0.55 < up < -0.05 else "paint", ring=ring, steps=steps)
    # The seat, wide and stepped, and the tail in white with a blue flash
    k.loft([(-0.16, 0.68, 0.80, 0.13), (-0.26, 0.68, 0.785, 0.17, 3, 3), (-0.42, 0.69, 0.79, 0.185, 3, 3), (-0.51, 0.70, 0.835, 0.18, 3, 3), (-0.68, 0.72, 0.85, 0.17, 3, 3), (-0.86, 0.75, 0.845, 0.135, 3, 3)], "seat", ring=14 if near else 8, steps=steps)
    k.loft([(-0.14, 0.55, 0.71, 0.17, 3, 3), (-0.38, 0.58, 0.73, 0.18, 3, 3), (-0.62, 0.635, 0.77, 0.18, 3, 3), (-0.86, 0.695, 0.835, 0.17, 3, 3), (-1.03, 0.735, 0.85, 0.15, 3, 3), (-1.085, 0.76, 0.835, 0.12, 3, 3)],
           lambda u, up, side: "paint_dark" if (0.34 < u < 0.78 and -0.35 < up < 0.35 and abs(side) > 0.6) else "white", ring=18 if near else 8, steps=steps)
    k.box((0.25, 0.075, 0.05), (0, 0.79, -1.072), "lens_red", rot=(0.35, 0, 0), bevel=0.014)
    k.beam((0, 0.75, -0.98), (0, 0.42, -1.135), (0.15, 0.02), "trim", bevel=0.004)
    k.box((0.18, 0.14, 0.008), (0, 0.545, -1.118), "plate", rot=(0.40, 0, 0), bevel=0)
    # The helmet on the seat
    helmet = lambda u, up, side: "visor" if u > 0.66 and -0.2 < up < 0.62 else "helmet_accent" if (0.25 < u < 0.66 and -0.55 < up < -0.05) else "paint" if up > 0.93 else "helmet"
    k.loft([(-0.80, 0.945, 1.03, 0.05), (-0.775, 0.90, 1.08, 0.095), (-0.72, 0.862, 1.12, 0.124), (-0.65, 0.852, 1.128, 0.128), (-0.58, 0.858, 1.10, 0.116), (-0.53, 0.875, 1.05, 0.09), (-0.505, 0.90, 1.01, 0.045)], helmet, ring=18 if near else 8, steps=2 if near else 1)

    # Handlebar, forks, engine and exhaust under the skins
    if near:
        for side in (-1, 1):
            k.tube([(side * 0.05, 0.955, 0.36), (side * 0.15, 0.965, 0.25), (side * 0.35, 0.925, 0.09)], 0.012, "steel", seg=7, smooth=2)
            k.rod((side * 0.235, 0.948, 0.185), (side * 0.37, 0.92, 0.07), 0.019, "rubber", seg=9)
            k.box((0.05, 0.045, 0.05), (side * 0.215, 0.955, 0.20), "trim", bevel=0.01)
            k.cylinder(0.021, 0.035, (side * 0.17, 1.0, 0.235), "trim", seg=8)
            k.tube([(side * 0.21, 0.945, 0.225), (side * 0.36, 0.91, 0.14)], 0.005, "steel", seg=5)
            k.cylinder(0.026, 0.05, (side * 0.10, 0.955, 0.33), "steel", seg=10)
        k.box((0.24, 0.03, 0.14), (0, 0.965, 0.47), "trim", rot=(-0.6, 0, 0), bevel=0.008)
        # The grab rail round the tail
        k.tube([(-0.165, 0.76, -0.52), (-0.178, 0.80, -0.74), (-0.135, 0.895, -0.93), (0, 0.915, -0.965), (0.135, 0.895, -0.93), (0.178, 0.80, -0.74), (0.165, 0.76, -0.52)], 0.019, "white", seg=8, smooth=3)
        k.guard((0.3, 0.755), 0.335, 0.215, math.radians(52), math.radians(146), "white", crown=0.035, nu=10)
    # Mirrors on the fairing, big and red
    for side in (-1, 1):
        k.loft([(0.375, 1.075, 1.155, 0.055, 2.6, 2.6, 0.5, 1, 1, side * 0.35), (0.395, 1.055, 1.17, 0.085, 2.8, 2.8, 0.5, 1, 1, side * 0.35), (0.47, 1.055, 1.165, 0.082, 2.8, 2.8, 0.5, 1, 1, side * 0.345), (0.53, 1.06, 1.135, 0.06, 2.6, 2.6, 0.5, 1, 1, side * 0.33), (0.565, 1.07, 1.11, 0.03, 2.4, 2.4, 0.5, 1, 1, side * 0.32)],
               "paint", ring=12 if near else 6, steps=2 if near else 1)
        k.beam((side * 0.185, 0.93, 0.635), (side * 0.32, 1.08, 0.525), (0.075, 0.05), "paint", bevel=0.015)
    # (a hub-steered front swingarm carries the wide front wheel, as chairs have it)
    for side in (-1, 1):
        k.beam((side * 0.135, 0.30, 0.755), (side * 0.12, 0.62, 0.58), (0.03, 0.05), "steel_dark")
        k.beam((side * 0.13, 0.30, -0.755), (side * 0.12, 0.42, -0.2), (0.035, 0.07), "steel_dark")
        k.rod((side * 0.215, 0.26, -0.25), (side * 0.235, 0.33, -0.92), 0.05, "steel_dark", seg=12 if near else 6)
    k.box((0.24, 0.3, 0.6), (0, 0.45, 0.1), "dark_metal", bevel=0.01)
    # The struts to the chair
    for z in (0.38, -0.32):
        k.rod((-0.2, 0.30, z), (CX + 0.34, 0.28, z), 0.022, "steel_dark", seg=8 if near else 5)
    k.rod((-0.18, 0.62, -0.18), (CX + 0.34, 0.38, -0.1), 0.018, "steel_dark", seg=8 if near else 5)


# A pane the game blends (SceneAssets reads alphaMode BLEND)
def clear(k, name, alpha):
    glass = k.material(name)
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = alpha
    glass.surface_render_method = "BLENDED"


def build(k, node, near):
    k.begin(node)
    seg = 32 if near else 14
    for at in (FRONT, REAR):
        k.wheel(at, 0.30, 0.175, 0.205, style="cast", spokes=5, seg=seg, tread="road" if near else "slick")
    # The chair's polished rim with its deep dish, four holes and the hub's black cap
    def ringed(points):
        return [(r * 0.955, x) for r, x in points]
    k.lathe(ringed([(0.176, -0.085), (0.2, -0.0925), (0.245, -0.093), (0.281, -0.072), (0.29, -0.03), (0.29, 0.03), (0.281, 0.072), (0.245, 0.093), (0.2, 0.0925), (0.176, 0.085)]), CHAIR, "rubber", axis="x", seg=seg, sharp=50)
    k.lathe(ringed([(0.0, 0.03), (0.18, 0.03), (0.176, -0.02), (0.186, -0.075), (0.2, -0.09), (0.193, -0.094), (0.176, -0.078), (0.166, -0.012), (0.157, -0.006), (0.085, -0.02), (0.05, -0.026), (0.0, -0.026)]), CHAIR, "polished", axis="x", seg=28 if near else 12, sharp=35)
    k.cylinder(0.026, 0.045, (CHAIR[0] - 0.034, CHAIR[1], CHAIR[2]), "trim", axis="x", seg=12 if near else 6)
    if near:
        for i in range(4):
            # (four windows between broad spokes, a nut on each spoke)
            verts, faces, mid = [], [], math.pi / 2 * i + 0.4
            for q in range(6):
                for r, wide in ((0.092, 0.42), (0.146, 0.56)):
                    c = mid + wide * (q / 2.5 - 1)
                    verts.append((CHAIR[0] - 0.0235 + (0.0055 if r > 0.1 else 0), CHAIR[1] + r * math.sin(c), CHAIR[2] + r * math.cos(c)))
            for q in range(5):
                faces.append((2 * q, 2 * q + 1, 2 * q + 3, 2 * q + 2))
            k.emit(verts, faces, ["vent"] * 5, solid=0.002)
            c = mid + math.pi / 4
            k.cylinder(0.0125, 0.03, (CHAIR[0] - 0.028, CHAIR[1] + 0.066 * math.sin(c), CHAIR[2] + 0.066 * math.cos(c)), "chrome", axis="x", seg=8)
        for i in range(16):
            a = i * math.pi / 8
            k.cylinder(0.005, 0.01, (CHAIR[0] - 0.022, CHAIR[1] + 0.158 * math.sin(a), CHAIR[2] + 0.158 * math.cos(a)), "chrome", axis="x", seg=5)
    chair(k, near)
    cycle(k, near)


k = Kit(seed=20)
k.colours.update(COLOURS)
clear(k, "screen", 0.32)
clear(k, "glass", 0.35)
build(k, "near", True)
build(k, "far", False)
# (each level is shaded by its own parts alone)
k.finish(OUT, budget=40000, alone=("near", "far"))
look = os.environ.get("TWISTY_PREVIEW")
if look:
    for node in ("near", "far"):
        for name, obj in k.joined.items():
            obj.hide_render = name != node
        for view, eye, target in (("rear", (-1.55, 1.35, -3.6), (-0.62, 0.55, -0.35)), ("front", (-3.7, 1.55, 1.9), (-0.6, 0.55, 0.15)), ("left", (4.2, 1.2, 0.6), (-0.3, 0.6, 0))):
            render(k.scene, os.path.join(look, f"sidecar-{node}-{view}.png"), eye, target, lens=42 if view != "left" else 55)
