# bike-21: Steve's trail bicycle, by the owner's word and his reference picture. A full-suspension mountain bicycle:
# a turquoise frame whose top tube falls low to the seat tube, a long-travel fork, a coil shock in front of the seat
# tube, wide riser bars, knobbly 29 inch tyres, disc brakes and a post that drops. The dark shapes on the down tube
# stand where the real one has words: plain blocks, no wordmark, no badge.
# It carries one part of its rider's kit: the full-face helmet with its goggles (`rider_helmet`), written about the
# joint of the cyclist's head (js/pedals.js puts it there).
#
# The wheels stand 1.24 m apart on 0.372 m radii; the saddle is 0.98 m up, the grips 1.05 m.
#   blender --background --factory-startup --python tools/blender/bikes/bike21_trail.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _kit_E as E  # noqa: E402
import bike20_aero as road  # noqa: E402
from mathutils import Vector as V  # noqa: E402

NAME = "bike21_trail"
OUT = os.path.join(E.OUT_DIR, NAME + ".glb")
# CRANK, ARM and PEDAL_X are Pedals.KINDS.trail
FRONT, REAR, CRANK = V((0, 0.372, 0.62)), V((0, 0.372, -0.62)), V((0, 0.34, -0.185))
WHEEL, ARM, PEDAL_X = 0.372, 0.17, 0.145
LOW, HEAD = V((0, 0.867, 0.335)), V((0, 0.966, 0.288))
GRIP, SEAT = (0.335, 1.05, 0.262), (0, 0.95, -0.36)
TOP = V((0, 0.755, -0.285))
PIVOT = V((0, 0.455, -0.215))

COLOURS = {"paint": 0x12A9B4, "rubber": 0x1A1A1B, "seat": 0x131315, "steel": 0x8E9196, "trim": 0x141416}
EXTRA = {
    "black": (0x0D0E10, 0.42, 0.45),
    "slider": (0x17181A, 0.5, 0.2),
    "stanchion": (0x26221D, 0.14, 0.85),
    "mark": (0x0B4A52, 0.5, 0.0),
    "coil": (0x101113, 0.4, 0.5),
    "bottle": (0xD9581C, 0.45, 0.0),
    "lid": (0xC8202A, 0.28, 0.1),
    "lid_dark": (0x121316, 0.45, 0.1),
    "goggle": (0x15161A, 0.6, 0.0),
    "lens": (0xB07A1E, 0.08, 0.75),
}
blade = road.blade


def wheel(k, name, at, disc, rear=False):
    at = tuple(at)
    W = WHEEL
    k.begin(name, at)
    seg = 40 if k.low else 72
    k.lathe([(W - 0.052, -0.021), (W - 0.03, -0.0285), (W - 0.013, -0.0245), (W - 0.004, -0.012), (W - 0.003, 0), (W - 0.004, 0.012), (W - 0.013, 0.0245), (W - 0.03, 0.0285), (W - 0.052, 0.021)],
            at, "rubber", axis="x", seg=seg, sharp=70)
    if not k.low:
        # Knobs: pairs down the middle and one on each shoulder between them
        for i in range(60):
            a = 2 * math.pi * i / 60
            for x, r, w, l in ((0.0075, W - 0.001, 0.0105, 0.02), (-0.0075, W - 0.001, 0.0105, 0.02)) if i % 2 else ((0.0215, W - 0.0085, 0.01, 0.022), (-0.0215, W - 0.0085, 0.01, 0.022)):
                k.box((w, 0.0085, l), (x, at[1] + math.cos(a) * r, at[2] + math.sin(a) * r), "rubber", rot=(a, 0, 0), bevel=0)
    k.lathe([(W - 0.048, -0.0165), (W - 0.056, -0.0175), (W - 0.07, -0.013), (W - 0.073, 0), (W - 0.07, 0.013), (W - 0.056, 0.0175), (W - 0.048, 0.0165)], at, "black", axis="x", seg=seg, sharp=60)
    k.lathe([(0, -0.055), (0.012, -0.055), (0.024, -0.036), (0.024, -0.03), (0.016, -0.022), (0.016, 0.022), (0.024, 0.03), (0.024, 0.036), (0.012, 0.055), (0, 0.055)], at, "black", axis="x", seg=10 if k.low else 18)
    count = 14 if k.low else 32
    for i in range(count):
        side = 1 if i % 2 else -1
        a = 2 * math.pi * i / count
        b = a + (0.95 if (i // 2) % 2 else -0.95)
        k.tube([(side * 0.032, at[1] + math.cos(b) * 0.022, at[2] + math.sin(b) * 0.022), (0, at[1] + math.cos(a) * (W - 0.072), at[2] + math.sin(a) * (W - 0.072))], 0.0018 if k.low else 0.0012, "steel", seg=3, cap=False)
    k.keep = True
    # The sprockets, on the back wheel
    if rear:
        for i in range(3 if k.low else 10):
            n = 9 if not k.low else 2
            r, x = 0.1 - 0.078 * (i / n) ** 0.8, 0.026 + 0.034 * i / n
            k.lathe([(0.012, x), (r, x), (r, x + 0.0017), (0.012, x + 0.0017)], at, "steel", axis="x", seg=16 if k.low else 34, ripple=None if k.low else (lambda row, j: -0.0035 if j in (1, 2) and row % 2 else 0.0))
    k.begin(disc, at)
    # The disc on the rider's left (-x as written), its arms cut out
    k.lathe([(0.074, -0.0398), (0.1, -0.0398), (0.1, -0.0380), (0.074, -0.0380), (0.074, -0.0398)], at, "steel", axis="x", seg=20 if k.low else 48)
    for i in range(6):
        a = 2 * math.pi * i / 6
        k.tube([(-0.0389, at[1] + math.cos(a) * 0.02, at[2] + math.sin(a) * 0.02), (-0.0389, at[1] + math.cos(a + 0.5) * 0.078, at[2] + math.sin(a + 0.5) * 0.078)], 0.0022, "black", seg=4)
    k.keep = False


def caliper(k, at, angle):
    p = at + V((0, math.cos(angle) * 0.088, math.sin(angle) * 0.088))
    k.box((0.034, 0.03, 0.052), (-0.041, p.y, p.z), "caliper", rot=(angle, 0, 0), bevel=0.006)


def front(k):
    up = (HEAD - LOW).normalized()
    k.keep = True
    for name, e in (("fork_left", -1), ("fork_right", 1)):
        x = V((e, 0, 0))
        foot, head = FRONT + x * 0.066, LOW + x * 0.066 + V((0, -0.012, 0.012))
        k.begin(name, tuple(foot))
        split = foot.lerp(head, 0.6)
        k.tube([tuple(split - up * 0.05), tuple(head + up * 0.012)], 0.018, "stanchion", seg=8 if k.low else 16)
        k.tube([tuple(foot + V((0, 0.0, -0.008))), tuple(foot.lerp(head, 0.12) + V((0, 0, -0.008))), tuple(split - up * 0.012), tuple(split)], 0.0235, "slider", seg=8 if k.low else 16, smooth=2)
        k.cylinder(0.0255, 0.012, tuple(split), "slider", axis="y", seg=12)
        k.cylinder(0.02, 0.03, tuple(foot - x * 0.008), "slider", axis="x", seg=12)
        k.box((0.05, 0.046, 0.056), tuple(LOW + x * 0.05 + V((0, -0.01, 0.01))), "slider", rot=(-0.44, 0, 0), bevel=0.012)
        if e < 0:
            caliper(k, FRONT, -2.4)
        elif not k.low:
            # The brace over the tyre, and a small guard on it
            arch = [split + V((-0.132, -0.01, -0.03)), split + V((-0.11, 0.085, -0.045)), split + V((-0.066, 0.1, -0.05)), split + V((-0.022, 0.085, -0.045)), split + V((0, -0.01, -0.03))]
            k.tube([tuple(p) for p in arch], 0.011, "slider", seg=8, smooth=3)
    k.keep = False
    k.begin("handlebar", (0, HEAD.y, HEAD.z))
    top = HEAD + up * 0.03
    k.tube([tuple(HEAD), tuple(HEAD + up * 0.045)], 0.021, "black", seg=12)
    clamp = top + V((0, 0.018, 0.044))
    k.box((0.046, 0.036, 0.062), tuple(top.lerp(clamp, 0.55) + V((0, 0.004, 0))), "black", rot=(-0.3, 0, 0), bevel=0.009)
    k.cylinder(0.023, 0.05, tuple(clamp), "black", axis="x", seg=14)
    for e in (-1, 1):
        way = [clamp, clamp + V((e * 0.05, 0.001, 0)), clamp + V((e * 0.15, 0.022, -0.012)), clamp + V((e * 0.27, 0.03, -0.034)), clamp + V((e * 0.385, 0.033, -0.06))]
        k.tube([tuple(p) for p in way], 0.0125, "black", seg=12, smooth=3)
        a, b = way[3], way[4]
        k.tube([tuple(a), tuple(b)], 0.0165, "rubber", seg=8 if k.low else 14)
        for p in (a, b):
            k.cylinder(0.0185, 0.008, tuple(p), "trim", axis="x", seg=12)
        # The brake's lever and its reservoir, the thumb levers under the bar
        lever = a + V((-e * 0.03, -0.008, 0.02))
        k.box((0.05, 0.018, 0.026), tuple(lever), "black", bevel=0.006)
        k.tube([tuple(lever + V((e * 0.005, -0.004, 0.016))), tuple(lever + V((e * 0.04, -0.01, 0.04))), tuple(lever + V((e * 0.1, -0.014, 0.034)))], 0.005, "black", seg=6, smooth=3)
        if not k.low:
            k.box((0.03, 0.014, 0.03), tuple(a + V((-e * 0.022, -0.022, -0.006))), "black", bevel=0.004)
            k.tube([tuple(lever + V((-e * 0.025, 0, 0.005))), tuple(clamp + V((e * 0.06, 0.02, 0.1))), tuple(LOW + V((-e * 0.02, 0.05, 0.085))), tuple(LOW + V((e * 0.02, -0.05, 0.03)))], 0.0026, "black", seg=5, smooth=5)


def frame(k):
    k.begin("body")
    up = (HEAD - LOW).normalized()
    blade(k, [LOW - up * 0.008, LOW.lerp(HEAD, 0.5), HEAD + up * 0.008], [0.029, 0.026, 0.028], [0.034, 0.032, 0.033], "paint")
    # Down tube: deep behind the fork, straight to the crank; top tube: falls in a curve to a low seat cluster
    blade(k, [LOW + V((0, 0.02, -0.006)), LOW.lerp(CRANK, 0.16) + V((0, 0.008, 0)), LOW.lerp(CRANK, 0.6) + V((0, -0.006, 0)), CRANK + V((0, 0.012, 0.02))], [0.025, 0.027, 0.029, 0.034], [0.05, 0.042, 0.038, 0.036], "paint", ring=16)
    blade(k, [HEAD + V((0, -0.022, -0.006)), HEAD + V((0, -0.056, -0.1)), V((0, 0.795, -0.05)), V((0, 0.7, -0.19)), TOP + V((0, -0.03, 0.012))], [0.025, 0.022, 0.02, 0.018, 0.018], [0.036, 0.026, 0.021, 0.019, 0.02], "paint", ring=16)
    blade(k, [CRANK + V((0, 0, -0.012)), CRANK.lerp(TOP, 0.35) + V((0, 0, -0.008)), CRANK.lerp(TOP, 0.75), TOP + V((0, 0.02, -0.004))], [0.032, 0.022, 0.02, 0.0205], [0.04, 0.028, 0.023, 0.022], "paint", ring=16)
    k.lathe([(0, -0.045), (0.024, -0.045), (0.029, -0.036), (0.029, 0.036), (0.024, 0.045), (0, 0.045)], tuple(CRANK), "paint", axis="x", seg=18)
    # The back end: stays and links about the axle, and the coil shock down the front of the seat tube
    rock = V((0, 0.585, -0.255))
    for e in (-1, 1):
        x = V((e, 0, 0))
        end = REAR + x * 0.072
        blade(k, [CRANK + x * 0.034 + V((0, 0.05, -0.05)), CRANK.lerp(REAR, 0.35) + x * 0.046 + V((0, 0.035, 0)), CRANK.lerp(REAR, 0.75) + x * 0.066 + V((0, 0.012, 0)), end], [0.011, 0.011, 0.01, 0.009], [0.026, 0.022, 0.019, 0.018], "paint", ring=10)
        blade(k, [rock + x * 0.036 + V((0, 0.0, -0.035)), rock.lerp(REAR, 0.45) + x * 0.055 + V((0, 0.03, 0)), rock.lerp(REAR, 0.85) + x * 0.07 + V((0, 0.006, 0)), end], [0.01, 0.0095, 0.009, 0.009], [0.021, 0.018, 0.016, 0.017], "paint", ring=10)
        blade(k, [rock + x * 0.036 + V((0, 0.012, -0.05)), rock + x * 0.036 + V((0, 0.016, 0.02)), rock + x * 0.026 + V((0, 0.02, 0.085))], [0.007, 0.008, 0.007], [0.016, 0.022, 0.015], "black", ring=8)
        if not k.low:
            for p in (rock + V((0, 0.014, -0.004)), rock + V((0, 0.002, -0.042)), CRANK + V((0, 0.055, -0.045))):
                k.cylinder(0.0115, 0.008, tuple(p + x * 0.046), "trim", axis="x", seg=12)
    k.box((0.07, 0.03, 0.03), tuple(CRANK.lerp(REAR, 0.16) + V((0, 0.045, 0))), "paint", bevel=0.008)
    a, b = CRANK + V((0, 0.085, 0.06)), rock + V((0, 0.02, 0.085))
    way = (b - a).normalized()
    k.tube([tuple(a), tuple(b)], 0.0125, "stanchion", seg=10)
    k.tube([tuple(a + way * 0.01), tuple(a + way * 0.075)], 0.021, "black", seg=12)
    k.tube([tuple(a + way * 0.06 + V((0, 0.006, 0.03))), tuple(a + way * 0.13 + V((0, 0.006, 0.034)))], 0.012, "black", seg=10)
    turns, each = (4, 6) if k.low else (7, 12)
    across = V((0, way.z, -way.y))
    k.tube([tuple(a + way * (0.05 + 0.13 * i / (turns * each)) + V((math.cos(2 * math.pi * i / each), 0, 0)) * 0.027 + across * math.sin(2 * math.pi * i / each) * 0.027) for i in range(turns * each + 1)], 0.0052, "coil", seg=4 if k.low else 6)
    if not k.low:
        # A small bottle in front of the shock, as in the picture
        c = LOW.lerp(CRANK, 0.66) + V((0, 0.085, -0.03))
        d = (LOW - CRANK).normalized()
        k.tube([tuple(c - d * 0.08), tuple(c + d * 0.05)], 0.032, "bottle", seg=14)
        k.tube([tuple(c + d * 0.05), tuple(c + d * 0.07)], 0.02, "black", seg=12)
    marks(k, LOW.lerp(CRANK, 0.24), LOW.lerp(CRANK, 0.6), 0.0285, 5, 0.04)
    # The post that drops, and the saddle
    way = (TOP - CRANK).normalized()
    post = TOP + way * ((0.948 - TOP.y) / way.y)
    k.tube([tuple(TOP), tuple(TOP.lerp(post, 0.42))], 0.0165, "black", seg=12)
    k.tube([tuple(TOP.lerp(post, 0.42)), tuple(post)], 0.0135, "stanchion", seg=12)
    k.cylinder(0.0205, 0.014, tuple(TOP.lerp(post, 0.42)), "black", axis="y", seg=14)
    k.keep = True
    k.box((0.036, 0.02, 0.045), tuple(post + V((0, 0.008, 0))), "black", bevel=0.005)
    saddle(k)
    k.keep = False
    caliper(k, REAR, 0.9)
    r = V((0.046, 0, 0))
    k.tube([tuple(CRANK + r + V((0, 0.068, 0))), tuple(REAR + r + V((0, 0.05, 0)))], 0.0042, "steel", seg=4)
    k.tube([tuple(CRANK + r + V((0, -0.068, 0))), tuple(REAR + r + V((0, -0.16, 0.05)))], 0.0042, "steel", seg=4)
    k.tube([tuple(REAR + r + V((0.018, -0.03, -0.006))), tuple(REAR + r + V((0.012, -0.085, 0.012))), tuple(REAR + r + V((0.002, -0.16, 0.045)))], 0.012, "black", seg=8, smooth=3)


def marks(k, a, b, x, count, high):
    a, b = V(a), V(b)
    way = (b - a).normalized()
    pitch = (b - a).length / count
    for i in range(count):
        at = a + way * pitch * (i + 0.5)
        for e in (-1, 1):
            k.box((0.0016, high, pitch * 0.66), (e * x, at.y, at.z), "mark", rot=(math.atan2(-way.y, way.z), 0, 0), bevel=0)


def saddle(k):
    # (the road one's shape on this one's post)
    base = k.emit
    lift, back = 0.03, -0.085
    k.emit = lambda verts, faces, mat, **kw: base([V((v[0], v[1] + lift, v[2] + back)) for v in verts], faces, mat, **kw)
    try:
        was, k.low = k.low, True
        road.saddle(k)
    finally:
        k.emit, k.low = base, was


def cranks(k):
    k.keep = True
    k.begin("crank", tuple(CRANK))
    for e in (-1, 1):
        ahead, x = V((0, 0, -e * ARM)), V((e * 0.072, 0, 0))
        blade(k, [CRANK + x * 0.86 - ahead * 0.08, CRANK + x * 0.94 + ahead * 0.2, CRANK + x * 1.03 + ahead * 0.7, CRANK + x * 1.05 + ahead * 1.07], [0.011, 0.011, 0.0085, 0.0085], [0.02, 0.018, 0.015, 0.014], "black")
        k.rod(tuple(CRANK + x + ahead), tuple(CRANK + V((e * (PEDAL_X + 0.045), 0, 0)) + ahead), 0.006, "steel", seg=8)
    k.lathe([(0.05, 0.045), (0.069, 0.045), (0.069, 0.048), (0.05, 0.048), (0.05, 0.045)], tuple(CRANK), "black", axis="x", seg=16 if k.low else 64, ripple=None if k.low else (lambda row, j: -0.004 if j in (1, 2) and row % 2 else 0.0))
    for i in range(4):
        a = math.pi / 2 * i + 0.4
        k.tube([tuple(CRANK + V((0.05, 0, 0))), tuple(CRANK + V((0.046, 0.055 * math.cos(a), 0.055 * math.sin(a))))], 0.008, "black", seg=6)
    for name, e in (("pedal_left", -1), ("pedal_right", 1)):
        at = CRANK + V((e * PEDAL_X, 0, -e * ARM))
        k.begin(name, tuple(at))
        # A flat pedal: an open plate with pins
        for dz in (-0.045, 0.045):
            k.box((0.096, 0.013, 0.014), tuple(at + V((0, 0, dz))), "black", bevel=0.003)
        for dx in (-0.041, 0, 0.041):
            k.box((0.014, 0.014, 0.086), tuple(at + V((dx, 0, 0))), "black", bevel=0.003)
        if not k.low:
            for dx in (-0.038, 0, 0.038):
                for dz in (-0.046, 0.046):
                    k.cylinder(0.0024, 0.021, tuple(at + V((dx, 0, dz))), "steel", axis="y", seg=5)
    k.keep = False


def lamp(k):
    k.keep = True
    k.begin("brake_light", (0, 0.895, -0.338))
    k.box((0.02, 0.03, 0.014), (0, 0.895, -0.338), "brake", rot=(-0.25, 0, 0), bevel=0.004)
    k.keep = False


def helmet(k):
    """A full-face helmet with a visor peak and goggles, about the joint of the head at the origin: the skull's middle,
    a little under it. Written far under the ground line so that no shade is baked between it and the bicycle."""
    k.keep = True
    at = V((0, -3, 0))
    k.begin("rider_helmet", tuple(at))
    mid = at + V((0, -0.012, 0.016))
    nu, nv = (16, 8) if k.low else (44, 18)

    def shell(a, t, out=0.0):
        # `a` round from the front, `t` from the crown (0) to the neck (1)
        f, s = math.cos(a), math.sin(a)
        pitch = math.pi / 2 - t * 2.35
        r = math.cos(pitch) if t < 0.67 else 1.0 - 0.9 * (t - 0.67) ** 2
        long = 0.142 + 0.03 * max(0, f) * max(0, t - 0.55) * 4 + 0.008 * max(0, -f)
        y = math.sin(pitch) * 0.158 if t < 0.67 else -0.0 - (t - 0.67) * 0.46
        return mid + V((s * r * (0.119 + out), y, f * r * (long + out)))

    def hole(a, t):
        return math.cos(a) > 0.42 and 0.53 < t < 0.765

    grid = [[shell(2 * math.pi * i / nu, j / nv) for i in range(nu)] for j in range(nv + 1)]
    verts = [p for row in grid for p in row]
    parts = {"lid": [], "lid_dark": []}
    for j in range(nv):
        for i in range(nu):
            a, t = 2 * math.pi * (i + 0.5) / nu, (j + 0.5) / nv
            if hole(a, t):
                continue
            f = math.cos(a)
            vent = (not k.low) and ((0.22 < t < 0.45 and abs(math.sin(a * 3)) > 0.86) or (t > 0.84 and f > 0.55 and abs(math.sin(a)) > 0.16))
            stripe = t < 0.5 and abs(math.sin(a)) > 0.93 or t > 0.93
            n = (i + 1) % nu
            parts["lid_dark" if vent or stripe else "lid"].append((j * nu + i, (j + 1) * nu + i, (j + 1) * nu + n, j * nu + n))
    for mat, faces in parts.items():
        used = sorted({i for f in faces for i in f})
        place = {i: n for n, i in enumerate(used)}
        k.emit([verts[i] for i in used], [tuple(place[i] for i in f) for f in faces], mat, solid=0.008, sharp=50)
    # The peak, tipped up over the brow
    def peak(u, v):
        x = (u - 0.5) * (0.2 - 0.05 * v)
        return mid + V((x, 0.085 + 0.05 * v - 3.2 * x * x, 0.1 + 0.11 * v - 2.2 * x * x))
    k.sheet(peak, "lid_dark", nu=6 if k.low else 14, nv=3 if k.low else 6, thick=0.005)
    # Goggles: a frame, one gold lens and the strap round the shell
    def lens(u, v, out=0.0, big=1.0):
        a = (u - 0.5) * 1.75 * big
        y = -0.018 + (v - 0.5) * 0.072 * big - (0.014 * math.exp(-(a * 7) ** 2) if v < 0.3 else 0)
        return mid + V((math.sin(a) * (0.1 + out), y, math.cos(a) * (0.117 + out)))
    k.sheet(lambda u, v: lens(u, v, -0.003, 1.2), "goggle", nu=8 if k.low else 20, nv=2 if k.low else 5, thick=0.008)
    k.sheet(lambda u, v: lens(u, v, 0.007, 1.0), "lens", nu=8 if k.low else 20, nv=2 if k.low else 5, thick=0.002)
    strap = [mid + V((math.sin(a) * 0.124, 0.0, math.cos(a) * (0.147 if math.cos(a) > 0 else 0.153))) for a in [1.15 + (2 * math.pi - 2.3) * i / 20 for i in range(21)]]
    verts = [p + V((0, dy, 0)) for p in strap for dy in (-0.017, 0.017)]
    k.emit(verts, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(20)], "goggle", solid=0.003)
    k.keep = False


def build():
    k = E.EKit(seed=121, colours=COLOURS, extra=EXTRA, cull=0.06)
    for lod in E.LODS:
        k.level(lod)
        wheel(k, "wheel_front", FRONT, "disc_front")
        wheel(k, "wheel_rear", REAR, "disc_rear", rear=True)
        front(k)
        frame(k)
        cranks(k)
        lamp(k)
        helmet(k)
    k.finish_lods(OUT, {"grip": GRIP, "peg": (PEDAL_X, CRANK.y, CRANK.z), "seat": SEAT})
    E.previews(k, NAME, height=0.55, reach=0.85)


if __name__ == "__main__":
    build()
