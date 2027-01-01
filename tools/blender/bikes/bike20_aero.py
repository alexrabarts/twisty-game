# bike-20: Steve's aero road bicycle, by the owner's word and his reference picture, from the road cyclists' own bicycle
# (tools/blender/cyclist.py): the same wheels, cranks, saddle and hoods, so a cyclist's body sits on it as on theirs.
# Matt black: a deep down tube, a top tube that runs into the stem, a seat tube cut round the back wheel, a tall thin
# seat post, low seat stays, a bar and stem in one piece, deep black rims with a thin white outline, tan tyre walls,
# two bottle cages. The white shapes where the real one has words are plain blocks: no wordmark, no badge.
#
# The wheels stand 0.99 m apart on 0.336 m radii; the saddle is 0.95 m up, the hoods 0.915 m.
#   blender --background --factory-startup --python tools/blender/bikes/bike20_aero.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit_E as E  # noqa: E402
from mathutils import Vector as V  # noqa: E402

NAME = "bike20_aero"
OUT = os.path.join(E.OUT_DIR, NAME + ".glb")
# As the road cyclists' (cyclist.py and Cyclists.BIKE)
FRONT, REAR, CRANK = V((0, 0.336, 0.495)), V((0, 0.336, -0.495)), V((0, 0.27, -0.085))
WHEEL, ARM, PEDAL_X = 0.336, 0.1725, 0.125
HOOD = (0.2, 0.915, 0.475)
# The saddle as the cyclist's body sits on it: BikeModels puts a hip 0.12 m over this mark
SEAT = (0, 0.92, -0.275)
HEAD, LOW, CLUSTER = V((0, 0.822, 0.305)), V((0, 0.668, 0.35)), V((0, 0.742, -0.228))

COLOURS = {"paint": 0x121315, "rubber": 0x17171A, "seat": 0x121214, "steel": 0x8E9196, "trim": 0x141416}
EXTRA = {
    "gum": (0xB98A4E, 0.85, 0.0),
    "deep": (0x0E0F11, 0.34, 0.25),
    "mark": (0xECECEA, 0.5, 0.0),
    "wrap": (0x1B1B1E, 0.9, 0.0),
    "black": (0x0C0D0E, 0.4, 0.5),
}


def blade(k, points, wide, deep, mat, ring=14, square=0.8, steps=3, sharp=50):
    """A tube of an aerofoil's cut along `points`: half `wide` across the bicycle and half `deep` in its plane at each."""
    points = [V(p) for p in points]
    if k.low:
        ring, steps = 8, 1
    rows = []
    for i in range(len(points) - 1):
        a, b, c, d = points[max(0, i - 1)], points[i], points[i + 1], points[min(len(points) - 1, i + 2)]
        for s in range(steps):
            t = s / steps
            at = 0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
            rows.append((at, wide[i] + (wide[i + 1] - wide[i]) * t, deep[i] + (deep[i + 1] - deep[i]) * t))
    rows.append((points[-1], wide[-1], deep[-1]))
    verts, faces = [], []
    bend = lambda v: math.copysign(abs(v) ** square, v)
    for i, (at, w, d) in enumerate(rows):
        way = (rows[min(i + 1, len(rows) - 1)][0] - rows[max(i - 1, 0)][0]).normalized()
        # (the bar tops run across the bicycle: there `wide` is along it)
        flat = V((0, 0, 1)) if abs(way.x) > 0.8 else V((1, 0, 0))
        side = (flat - way * way.dot(flat)).normalized()
        up = way.cross(side)
        for j in range(ring):
            a = 2 * math.pi * j / ring
            verts.append(at + side * bend(math.cos(a)) * w + up * bend(math.sin(a)) * d)
    for i in range(len(rows) - 1):
        for j in range(ring):
            n = (j + 1) % ring
            faces.append((i * ring + j, i * ring + n, (i + 1) * ring + n, (i + 1) * ring + j))
    faces += [tuple(range(ring))[::-1], tuple((len(rows) - 1) * ring + j for j in range(ring))]
    return k.emit(verts, faces, mat, sharp=sharp)


def marks(k, a, b, x, count, high, slant=0.012, skip=()):
    """Plain white blocks on both sides between two points of the bicycle's plane, where a real one has words."""
    a, b = V(a), V(b)
    way = (b - a).normalized()
    up = V((0, way.z, -way.y))
    if up.y < 0:
        up = -up
    pitch = (b - a).length / count
    for i in range(count):
        if i in skip:
            continue
        at = a + way * pitch * (i + 0.5)
        half = pitch * 0.36
        for e in (-1, 1):
            verts = []
            for thick in (-0.003, 0.0006):
                for u, v in ((-half, -1), (half, -1), (half, 1), (-half, 1)):
                    p = at + way * (u + slant * v) + up * (v * high / 2)
                    verts.append(V((e * (x + thick), p.y, p.z)))
            k.emit(verts, [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], "mark", flat=True)


def wheel(k, name, at, drive=False):
    at = tuple(at)
    k.begin(name, at)
    seg = 52 if k.low else 72
    W = WHEEL
    # The black tread, then the tan walls down to the rim
    k.lathe([(W - 0.007, -0.0105), (W - 0.003, -0.0075), (W, 0), (W - 0.003, 0.0075), (W - 0.007, 0.0105)], at, "rubber", axis="x", seg=seg, sharp=60)
    for e in (-1, 1):
        k.lathe([(W - 0.0225, e * 0.0112), (W - 0.015, e * 0.0128), (W - 0.0068, e * 0.0106)], at, "gum", axis="x", seg=seg, sharp=60)
    # A rim 55 mm deep
    k.lathe([(W - 0.021, -0.0112), (W - 0.034, -0.0128), (W - 0.055, -0.0115), (W - 0.073, -0.006), (W - 0.0765, 0), (W - 0.073, 0.006), (W - 0.055, 0.0115),
             (W - 0.034, 0.0128), (W - 0.021, 0.0112)], at, "deep", axis="x", seg=seg, sharp=60)
    if not k.low:
        # The thin white outline: open boxes round each side of the rim
        for e in (-1, 1):
            for half in range(2):
                for n in range(7):
                    a0 = half * math.pi + 0.36 + n * 0.33
                    a1 = a0 + 0.25
                    for r0, r1, s0, s1 in ((0.0315, 0.0332, a0, a1), (0.0585, 0.0602, a0 + 0.03, a1 + 0.03)):
                        ring = []
                        for i in range(5):
                            a = s0 + (s1 - s0) * i / 4
                            for r in (r0, r1):
                                x = 0.0134 if r < 0.04 else 0.0112
                                ring.append(V((e * x, at[1] + math.cos(a) * (W - r), at[2] + math.sin(a) * (W - r))))
                        k.emit(ring, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(4)], "mark", solid=0.0006)
                    for a in (a0, a1):
                        ring = []
                        for r, x, lean in ((0.0315, 0.0134, 0), (0.0602, 0.0112, 0.03)):
                            for w in (-0.0028, 0.0028):
                                ring.append(V((e * x, at[1] + math.cos(a + lean + w) * (W - r), at[2] + math.sin(a + lean + w) * (W - r))))
                        k.emit(ring, [(0, 1, 3, 2)], "mark", solid=0.0006)
    k.lathe([(0, -0.04), (0.014, -0.04), (0.02, -0.033), (0.02, -0.027), (0.011, -0.02), (0.011, 0.02), (0.02, 0.027), (0.02, 0.033), (0.014, 0.04), (0, 0.04)],
            at, "black", axis="x", seg=8 if k.low else 16)
    count = 12 if k.low else (24 if drive else 18)
    for i in range(count):
        side = 1 if i % 2 else -1
        a = 2 * math.pi * i / count
        b = a + (0.5 if (i // 2) % 2 else -0.5) * (1 if drive else 0.35)
        k.tube([(side * 0.03, at[1] + math.cos(b) * 0.018, at[2] + math.sin(b) * 0.018), (0, at[1] + math.cos(a) * (W - 0.074), at[2] + math.sin(a) * (W - 0.074))],
               0.0016 if k.low else 0.0011, "black", seg=3, cap=False)
    if not k.low:
        # The valve
        k.tube([(0, at[1] + W - 0.12, at[2]), (0, at[1] + W - 0.07, at[2])], 0.0026, "steel", seg=6)


def wheels(k):
    wheel(k, "wheel_front", FRONT)
    wheel(k, "wheel_rear", REAR, drive=True)
    # What turns with each wheel beside it: a rim brake has no disc, so the front's end cap and the sprockets
    k.keep = True
    k.begin("disc_front", tuple(FRONT))
    for e in (-1, 1):
        k.lathe([(0, e * 0.045), (0.011, e * 0.045), (0.013, e * 0.04), (0.013, e * 0.036)], tuple(FRONT), "steel", axis="x", seg=12)
    k.begin("disc_rear", tuple(REAR))
    for i in range(3 if k.low else 9):
        r = 0.054 - i * (0.0165 if k.low else 0.0042)
        x = 0.03 + i * (0.01 if k.low else 0.0028)
        k.lathe([(0.012, x), (r, x), (r, x + 0.0016), (0.012, x + 0.0016)], tuple(REAR), "steel", axis="x", seg=14 if k.low else 30,
                ripple=None if k.low else (lambda row, j: -0.003 if j in (1, 2) and row % 2 else 0.0))
    k.keep = False


def front(k):
    k.keep = True
    for name, e in (("fork_left", -1), ("fork_right", 1)):
        x = V((e, 0, 0))
        k.begin(name, tuple(FRONT + x * 0.05))
        crown = LOW + V((0, 0.006, -0.002))
        blade(k, [crown + x * 0.004, LOW + x * 0.026 + V((0, -0.022, 0.006)), LOW.lerp(FRONT, 0.42) + x * 0.043 + V((0, 0, -0.006)), FRONT + x * 0.05 + V((0, 0.012, -0.004)),
                  FRONT + x * 0.05 + V((0, -0.012, 0.003))], [0.02, 0.014, 0.009, 0.007, 0.006], [0.034, 0.032, 0.025, 0.016, 0.011], "paint")
        # The brake tucked in behind the crown, and the small white shape on the blade
        if not k.low:
            k.box((0.02, 0.04, 0.022), tuple(LOW + x * 0.033 + V((0, -0.022, -0.034))), "black", rot=(-0.3, 0, 0), bevel=0.005)
            a = LOW + V((0, -0.03, 0.016))
            for dy, dz in ((0.0, 0.0), (-0.014, 0.007)):
                k.box((0.0012, 0.012, 0.016), (e * 0.0405, a.y + dy - 0.012, a.z + dz), "mark", rot=(0.5, 0, 0), bevel=0)
    k.keep = False
    k.begin("handlebar", (0, HEAD.y, HEAD.z))
    top = HEAD + V((0, 0.03, -0.009))
    clamp = V((0, 0.866, 0.402))
    # The stem grows out of the head tube's line into the flat tops
    blade(k, [HEAD + V((0, 0.006, -0.012)), top + V((0, 0.006, 0.006)), top.lerp(clamp, 0.5) + V((0, 0.007, 0)), clamp], [0.021, 0.023, 0.02, 0.03], [0.03, 0.024, 0.016, 0.011], "paint")
    for e in (-1, 1):
        x = V((e, 0, 0))
        blade(k, [clamp - x * 0.01, clamp + x * 0.07 + V((0, 0.001, 0)), clamp + x * 0.145 + V((0, 0, 0.002))], [0.026, 0.021, 0.016], [0.0105, 0.0095, 0.012], "paint", square=0.9)
        way = [clamp + x * 0.14 + V((0, 0, 0.002)), clamp + x * 0.182 + V((0, -0.002, 0.014)), clamp + x * 0.2 + V((0, -0.006, 0.06)), clamp + x * 0.204 + V((0, -0.034, 0.098)),
               clamp + x * 0.208 + V((0, -0.078, 0.1)), clamp + x * 0.212 + V((0, -0.115, 0.066)), clamp + x * 0.215 + V((0, -0.13, 0.018)), clamp + x * 0.216 + V((0, -0.132, -0.012))]
        k.tube([tuple(p) for p in way], 0.0155, "wrap", seg=12, smooth=3)
        k.cylinder(0.0135, 0.004, tuple(way[-1] + V((0, 0, -0.001))), "trim", axis="z", seg=10)
        base = clamp + x * 0.2 + V((0, -0.004, 0.07))
        # The hood, its horn and the lever with the shifter behind it
        blade(k, [base + V((0, -0.002, -0.022)), base + V((0, 0.014, 0.03)), base + V((0, 0.032, 0.062)), base + V((0, 0.062, 0.073)), base + V((0, 0.07, 0.07))],
              [0.016, 0.0165, 0.0155, 0.0125, 0.006], [0.019, 0.02, 0.019, 0.0145, 0.006], "rubber", square=0.95)
        blade(k, [base + V((0, 0.032, 0.076)), base + V((0, -0.02, 0.094)), base + V((0, -0.065, 0.09)), base + V((0, -0.098, 0.071))], [0.008, 0.0075, 0.007, 0.005],
              [0.0065, 0.005, 0.0045, 0.004], "black")
        if not k.low:
            k.box((0.006, 0.04, 0.014), tuple(base + V((0, -0.02, 0.079)) - x * 0.004), "black", rot=(-0.2, 0, 0), bevel=0.002)
    if not k.low:
        k.box((0.04, 0.004, 0.012), (0, clamp.y + 0.0125, clamp.z), "trim", bevel=0.001)


def frame(k):
    k.begin("body")
    low = LOW + V((0, 0.012, -0.004))
    # The head tube, and the two tubes that leave it: each fairs into the next
    blade(k, [LOW + V((0, -0.003, 0.002)), LOW.lerp(HEAD, 0.5) + V((0, 0, -0.006)), HEAD + V((0, 0.008, -0.002))], [0.0235, 0.021, 0.0215], [0.037, 0.034, 0.032], "paint")
    blade(k, [low + V((0, 0.016, -0.004)), low.lerp(CRANK, 0.14), low.lerp(CRANK, 0.5), CRANK + V((0, 0.012, 0.016))], [0.02, 0.0215, 0.0225, 0.028], [0.046, 0.039, 0.036, 0.036], "paint", ring=18)
    blade(k, [HEAD + V((0, -0.022, 0.004)), HEAD + V((0, -0.026, -0.06)), HEAD.lerp(CLUSTER, 0.55) + V((0, -0.008, 0)), CLUSTER + V((0, 0.0, 0.01))], [0.02, 0.018, 0.0155, 0.014],
          [0.036, 0.024, 0.017, 0.0165], "paint")
    # The seat tube: a deep fin whose back edge follows the wheel
    mid = CRANK.lerp(CLUSTER, 0.5)
    blade(k, [CRANK + V((0, 0.005, -0.006)), CRANK.lerp(CLUSTER, 0.25) + V((0, 0, 0.012)), mid + V((0, 0, 0.006)), CRANK.lerp(CLUSTER, 0.76), CLUSTER + V((0, 0.012, -0.002))],
          [0.024, 0.016, 0.0135, 0.0125, 0.013], [0.036, 0.029, 0.03, 0.033, 0.031], "paint", ring=16)
    k.lathe([(0, -0.043), (0.021, -0.043), (0.025, -0.036), (0.025, 0.036), (0.021, 0.043), (0, 0.043)], tuple(CRANK), "paint", axis="x", seg=18)
    stay = CRANK.lerp(CLUSTER, 0.74) + V((0, 0, -0.022))
    for e in (-1, 1):
        x = V((e, 0, 0))
        end = REAR + x * 0.056
        blade(k, [CRANK + x * 0.022 + V((0, -0.002, -0.01)), CRANK.lerp(REAR, 0.3) + x * 0.03, CRANK.lerp(REAR, 0.7) + x * 0.046, end], [0.01, 0.0085, 0.0075, 0.006], [0.021, 0.018, 0.0155, 0.013],
              "paint", ring=10)
        blade(k, [stay + x * 0.006, stay + x * 0.03 + V((0, -0.026, -0.022)), stay.lerp(REAR, 0.55) + x * 0.042, end], [0.009, 0.0075, 0.006, 0.0055], [0.016, 0.014, 0.0115, 0.0105], "paint", ring=10)
        if not k.low:
            k.cylinder(0.007, 0.01, tuple(REAR + x * 0.066), "black", axis="x", seg=10)
    if not k.low:
        # The back brake, behind the foot of the seat tube
        k.box((0.05, 0.036, 0.02), tuple(CRANK.lerp(CLUSTER, 0.47) + V((0, 0, -0.042))), "black", rot=(-0.3, 0, 0), bevel=0.006)
        k.rod(tuple(CLUSTER + V((0, 0.014, -0.02))), tuple(CLUSTER + V((0, 0.014, 0.022))), 0.0045, "trim", seg=6)
    # Words on the real one: plain blocks here, on the down tube and the chain stay
    a, b = low.lerp(CRANK, 0.16), low.lerp(CRANK, 0.74)
    marks(k, a, b, 0.0236, 7, 0.026)
    if not k.low:
        for e in (-1, 1):
            a, b = CRANK.lerp(REAR, 0.3), CRANK.lerp(REAR, 0.68)
            for i in range(8):
                p = a.lerp(b, (i + 0.5) / 8)
                k.box((0.0014, 0.011, 0.013), (e * (0.039 + 0.0155 * i / 7), p.y, p.z), "mark", rot=(0, e * -0.11, 0), bevel=0)
        for e in (-1, 1):
            k.box((0.0012, 0.024, 0.014), (e * 0.0226, HEAD.y - 0.012, HEAD.z + 0.024), "mark", rot=(0.3, 0, 0), bevel=0)
    # A tall thin post and the saddle
    way = (CLUSTER - CRANK).normalized()
    post = CLUSTER + way * ((0.918 - CLUSTER.y) / way.y)
    blade(k, [CLUSTER - way * 0.02, CLUSTER.lerp(post, 0.5), post], [0.0105, 0.0105, 0.0105], [0.0235, 0.0235, 0.0225], "paint", steps=1)
    k.keep = True
    k.box((0.036, 0.018, 0.045), tuple(post + V((0, 0.006, 0))), "black", bevel=0.005)
    saddle(k)
    k.keep = False
    # The drive: the chain's two runs and the changer, on the right
    r = V((0.043, 0, 0))
    k.tube([tuple(CRANK + r + V((0, 0.095, 0))), tuple(REAR + r + V((0, 0.045, 0)))], 0.0042, "steel", seg=4)
    k.tube([tuple(CRANK + r + V((0, -0.095, 0))), tuple(REAR + r + V((0, -0.136, 0.034)))], 0.0042, "steel", seg=4)
    k.tube([tuple(REAR + r + V((0.014, -0.022, 0))), tuple(REAR + r + V((0.008, -0.07, 0.03))), tuple(REAR + r + V((0.002, -0.135, 0.03)))], 0.011, "black", seg=8, smooth=3)
    if not k.low:
        for at in (V((0, -0.075, 0.014)), V((0, -0.136, 0.03))):
            k.cylinder(0.014, 0.006, tuple(REAR + r + at), "black", axis="x", seg=12)
        cage(k, low.lerp(CRANK, 0.56), (low - CRANK).normalized())
        cage(k, CRANK.lerp(CLUSTER, 0.36), (CLUSTER - CRANK).normalized(), -1)


def cage(k, at, way, turn=1):
    """A bottle cage: two wings round where a bottle stands, with no bottle in it as in the picture."""
    out = V((0, way.z, -way.y)) * turn
    if (out.z if turn < 0 else out.y) < 0:
        out = -out
    base = at + out * 0.036
    k.box((0.016, 0.07, 0.005), tuple(base), "black", rot=(math.atan2(way.z, way.y), 0, 0), bevel=0.001)
    for e in (-1, 1):
        x = V((e, 0, 0))
        k.tube([tuple(base - way * 0.035), tuple(base - way * 0.045 + x * 0.026 + out * 0.02), tuple(base - way * 0.01 + x * 0.037 + out * 0.045),
                tuple(base + way * 0.045 + x * 0.03 + out * 0.066), tuple(base + way * 0.06 + x * 0.008 + out * 0.073)], 0.0042, "black", seg=6, smooth=4)


def saddle(k):
    y = 0.95
    rows = [(-0.13, 0.010, 0.010, -0.010), (-0.15, 0.018, 0.014, -0.004), (-0.2, 0.021, 0.016, 0.0), (-0.255, 0.027, 0.017, 0.0), (-0.305, 0.045, 0.018, 0.001), (-0.35, 0.066, 0.017, 0.004),
            (-0.385, 0.068, 0.015, 0.007), (-0.405, 0.052, 0.01, 0.008), (-0.41, 0.03, 0.005, 0.008)]
    ring = 10 if k.low else 20
    verts, faces = [], []
    for z, w, h, up in rows:
        for j in range(ring):
            a = 2 * math.pi * j / ring
            c, s = math.cos(a), math.sin(a)
            # Flat on top with a shallow channel down the middle; the sides turn down
            top = h * 0.45 * max(0, s) ** 0.6 - (0.004 * max(0, 1 - abs(c) * 4) if s > 0 else 0)
            verts.append(V((math.copysign(abs(c) ** 0.8, c) * w, y - 0.008 + up + (top if s >= 0 else h * s), z)))
    for i in range(len(rows) - 1):
        for j in range(ring):
            n = (j + 1) % ring
            faces.append((i * ring + j, (i + 1) * ring + j, (i + 1) * ring + n, i * ring + n))
    faces += [tuple(range(ring)), tuple((len(rows) - 1) * ring + j for j in range(ring))[::-1]]
    k.emit(verts, faces, "seat", sharp=50)
    for e in (-1, 1):
        if not k.low:
            k.tube([(e * 0.008, y - 0.014, -0.16), (e * 0.022, y - 0.03, -0.22), (e * 0.022, y - 0.03, -0.29), (e * 0.03, y - 0.012, -0.37)], 0.0036, "steel", seg=6, smooth=3)
            k.box((0.014, 0.0012, 0.03), (e * 0.046, y + 0.0045, -0.382), "mark", rot=(0.04, 0, 0), bevel=0)


def cranks(k):
    """Both arms and the rings about their axle, the rider's left pedal ahead; each pedal is a part of its own."""
    k.keep = True
    k.begin("crank", tuple(CRANK))
    for e in (-1, 1):
        # (the rider's left is -x as written)
        ahead = V((0, 0, -e * ARM))
        x = V((e * 0.062, 0, 0))
        blade(k, [CRANK + x * 0.86 - ahead * 0.08, CRANK + x * 0.94 + ahead * 0.2, CRANK + x * 1.02 + ahead * 0.7, CRANK + x * 1.03 + ahead * 1.06], [0.009, 0.009, 0.007, 0.0065],
              [0.019, 0.017, 0.0135, 0.0125], "black")
        k.cylinder(0.013, 0.004, tuple(CRANK + x * 1.0), "steel", axis="x", seg=14)
        if not k.low:
            k.box((0.0012, 0.01, 0.045), tuple(CRANK + x * 1.1 + ahead * 0.52 + V((e * 0.0012, 0, 0))), "mark", bevel=0)
        k.rod(tuple(CRANK + x + ahead), tuple(CRANK + V((e * (PEDAL_X + 0.028), 0, 0)) + ahead), 0.005, "steel", seg=8)
    for r, x in ((0.1, 0.043), (0.076, 0.036)):
        k.lathe([(r - 0.016, x), (r, x), (r, x + 0.0025), (r - 0.016, x + 0.0025), (r - 0.016, x)], tuple(CRANK), "black", axis="x", seg=16 if k.low else 52,
                ripple=None if k.low else (lambda row, j: -0.0035 if j in (1, 2) and row % 2 else 0.0))
    for i in range(4):
        a = math.pi / 4 + math.pi / 2 * i + 0.3
        k.tube([tuple(CRANK + V((0.05, 0, 0))), tuple(CRANK + V((0.045, 0.088 * math.cos(a), 0.088 * math.sin(a))))], 0.008, "black", seg=6)
    for name, e in (("pedal_left", -1), ("pedal_right", 1)):
        at = CRANK + V((e * PEDAL_X, 0, -e * ARM))
        k.begin(name, tuple(at))
        blade(k, [at + V((0, 0, -0.036)), at, at + V((0, 0, 0.034))], [0.018, 0.029, 0.022], [0.006, 0.0085, 0.006], "black")
    k.keep = False


def lamp(k):
    # A small red lamp on the post: what the brakes light
    k.keep = True
    k.begin("brake_light", (0, 0.852, -0.29))
    k.box((0.02, 0.034, 0.014), (0, 0.852, -0.29), "brake", rot=(-0.28, 0, 0), bevel=0.004)
    k.keep = False


def build():
    k = E.EKit(seed=120, colours=COLOURS, extra=EXTRA, cull=0.06)
    for lod in E.LODS:
        k.level(lod)
        wheels(k)
        front(k)
        frame(k)
        cranks(k)
        lamp(k)
    k.finish_lods(OUT, {"grip": HOOD, "peg": (PEDAL_X, CRANK.y, CRANK.z), "seat": SEAT})
    E.previews(k, NAME, height=0.5, reach=0.72)


if __name__ == "__main__":
    build()
