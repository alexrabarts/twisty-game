# The traffic coach: a modern European touring coach, 12.4 m long, 2.55 m
# wide and 3.73 m high, on a front axle, a drive axle and a tag axle. Its
# side windows and windscreen are see-through tinted glass with a plain
# inside behind them (seat rows, the driver's seat and wheel, the luggage
# racks); the luggage bays have their seams and handles, the mirrors hang on
# arms in front of the windscreen, and the livery is the game's paint with an
# abstract stripe. No maker's name, badge, logo or text anywhere.
#
# Two files: coach.glb (the nodes of every car, with the coach's own wheel,
# drawn six times) and coach_far.glb (one node `far`, the whole coach in a few
# hundred triangles, drawn past CarModels.LAYOUT.coach.farM).
#   blender --background --factory-startup --python tools/blender/car_coach.py
# TWISTY_COACH_DIR=<dir> writes both files there instead (a variant build).
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import bike_kit  # noqa: E402
from car_kit import CarKit, clamp, interp  # noqa: E402
from common import ASSETS  # noqa: E402

DIR = os.environ.get("TWISTY_COACH_DIR") or os.path.join(ASSETS, "cars")
OUT = os.path.join(DIR, "coach.glb")
OUT_FAR = os.path.join(DIR, "coach_far.glb")

bike_kit.MATERIALS.update({
    "stripe": (0x24466E, 0.3, 0.45),
    "stripe_accent": (0x9DB8CE, 0.25, 0.6),
    "upholstery": (0x252C3A, 0.95, 0.0),
    "headrest": (0x9C988F, 0.9, 0.0),
    "liner": (0x45484D, 0.9, 0.05),
    "curtain": (0x8C4457, 0.95, 0.0),
    "wheel_rim": (0xA3A8AF, 0.4, 0.45),
    "reflector": (0x8A0C0C, 0.3, 0.0),
    "rack": (0x50555C, 0.6, 0.2),
    "glass_far": (0x1C2833, 0.1, 0.35),
    # The lamp: a pale lens over a bright reflector, the bulbs the game's glowing `headlight`
    "lamp_lens": (0xD5DEE4, 0.04, 0.1),
    "lamp_reflector": (0xF2F5F8, 0.22, 0.95),
})
# The inside is lit through tinted glass, so its floor, walls and seats are light enough to read behind it
bike_kit.MATERIALS["cabin"] = (0x8995A3, 0.75, 0.0)
bike_kit.MATERIALS["upholstery"] = (0x4E5A70, 0.9, 0.0)
bike_kit.EMISSIVE["lamp_reflector"] = (0xDDE6EE, 0.3)
# The tint of the windows and how much of what is behind them it lets through
GLASS = (0x16212A, 0.06, 0.35)
GLASS_ALPHA = 0.66

# Half-width, ground clearance, tyre radius (the hubs' height), arch radius,
# the three axles (front, drive, tag) and the wheels' centre across
W = 1.275
SILL = 0.42
HUB = 0.52
ARCH = 0.62
AXLES = (3.5, -2.2, -3.55)
TRACK = 1.07
# Where the straight body meets the rounded front and rear ends
ZF, ZR = 5.05, -5.75
# The front and rear faces in side view: (height, z) at the middle of the face.
# The windscreen leans back about 11 degrees and the roof rounds into it
FRONT = [(0.42, 6.14), (0.62, 6.2), (1.32, 6.2), (1.7, 6.16), (1.95, 6.1), (3.32, 5.62), (3.52, 5.48), (3.64, 5.33), (3.7, 5.19), (3.73, 5.1)]
REAR = [(0.42, -6.13), (0.62, -6.2), (1.95, -6.2), (3.32, -6.14), (3.52, -6.07), (3.64, -5.98), (3.7, -5.88), (3.73, -5.82)]
# Plan view of an end: a straight run from the join, a quarter round of this
# radius, the face across; the face bows forward a little
ROUND = {1: 0.55, -1: 0.42}
BOW = 0.035
# An end's parameter t (0 at the join, 1 at the middle of the face) is the
# run up to T1, the round up to T2, the face after
T1, T2 = 0.2, 0.6
CAP_TS = (0.1, 0.2, 0.33, 0.47, 0.6, 0.73, 0.87, 1.0)
# The side windows run from here to the front; the doors are on the right (-x)
WINDOWS = (-5.55, ZF)
DOORS = ((4.2, 4.98), (-1.35, -0.35))


def arch(z):
    for axle in AXLES:
        if abs(z - axle) <= ARCH + 1e-6:
            return HUB + math.sqrt(max(0.0, ARCH * ARCH - (z - axle) ** 2))
    return 0.0


# The livery's stripe is in the skin, so it never lies over the paint: a broad
# band that sweeps up from behind the front wheel to the tail, a thin line over
# it. Before STRIPE_START its rows ease up to the heights the front needs (the
# foot of the windscreen's frame, the screen's foot, the floor line).
STRIPE_START = 2.75
FRONT_ROWS = (1.2, 1.32, 1.34, 1.7)


def stripe_rows(z):
    mid = 0.95 + (STRIPE_START - min(max(z, ZR), STRIPE_START)) * 0.075
    rows = (mid - 0.13, mid + 0.13, mid + 0.17, mid + 0.215)
    t = clamp((z - STRIPE_START) / 0.55)
    return [a + (b - a) * t for a, b in zip(rows, FRONT_ROWS)]


# A cross-section, the points up one side from the middle of the floor to the
# middle of the roof: the underside (0, 1), the lower edge (2), the skirt (3),
# the stripe's foot and top (4, 5), the line's (6, 7), the belt under the
# windows (8), the top of the windows (9), the roof's edge (10, 11, 12), the
# middle of the roof (13). Over a wheel the lower points rise round the arch.
def ring_full(z):
    lo = max(SILL, arch(z))
    skirt = max(0.62, lo + 0.03)
    rows, low = [], skirt
    for y in stripe_rows(z):
        low = max(y, low + 0.01)
        rows.append((W, low))
    return [(0.0, 0.46), (W - 0.42, lo), (W - 0.015, lo), (W, skirt), *rows, (W, 1.95), (W - 0.03, 2.78),
            (W - 0.045, 3.32), (W - 0.085, 3.52), (W - 0.2, 3.64), (W - 0.45, 3.7), (0.0, 3.73)]


# The far coach's section: no arches, the windows one band, the stripe
def ring_far(z):
    lo, hi = stripe_rows(z)[:2]
    return [(0.0, 0.46), (W - 0.015, SILL), (W, 0.62), (W, lo), (W, hi), (W, 1.95), (W - 0.045, 3.32), (W - 0.2, 3.64), (0.0, 3.73)]


def lerp_ring(ring, r):
    i = min(int(r), len(ring) - 2)
    t = r - i
    return ring[i][0] + (ring[i + 1][0] - ring[i][0]) * t, ring[i][1] + (ring[i + 1][1] - ring[i][1]) * t


# The coach's skin as one surface over (q, r): r the point up the section,
# q along the coach. Between ZR and ZF, q is z; past ZF, q - ZF is the front
# end's t, and before ZR, ZR - q is the rear end's.
class Shell:
    def __init__(self, kit, ring, stations, cap_ts=CAP_TS):
        self.kit, self.ring = kit, ring
        self.rows = len(ring(0.0))
        self.columns = [ZR - t for t in reversed(cap_ts)] + sorted(stations) + [ZF + t for t in cap_ts]

    def at(self, q, r, side=1):
        r = clamp(r, 0, self.rows - 1)
        if ZR <= q <= ZF:
            x, y = lerp_ring(self.ring(q), r)
            return Vector((side * x, y, q))
        end = 1 if q > ZF else -1
        t = clamp(q - ZF if end > 0 else ZR - q)
        join = ZF if end > 0 else ZR
        a, y = lerp_ring(self.ring(join), r)
        b = abs(interp(FRONT if end > 0 else REAR, y) - join)
        rc = max(0.0, min(ROUND[end], a * 0.999, b * 0.999))
        if t <= T1:
            px, off = a, (b - rc) * t / T1
        elif t <= T2:
            phi = (t - T1) / (T2 - T1) * math.pi / 2
            px, off = a - rc + rc * math.cos(phi), b - rc + rc * math.sin(phi)
        else:
            px, off = (a - rc) * (1 - (t - T2) / (1 - T2)), b
        off += BOW * (1 - min(1.0, px / W) ** 2) * min(1.0, t / T1)
        return Vector((side * px, y, join + end * off))

    def normal(self, q, r, side=1):
        dq, dr = 0.004, 0.02
        r = clamp(r, dr, self.rows - 1 - dr)
        n = (self.at(q + dq, r, side) - self.at(q - dq, r, side)).cross(self.at(q, r + dr, side) - self.at(q, r - dr, side))
        if n.length < 1e-9:
            return Vector((0, 1, 0))
        n.normalize()
        p = self.at(q, r, side)
        return n if n.dot(p - Vector((0, 2.0, clamp(p.z, -4.8, 4.8)))) >= 0 else -n

    def region(self, q):
        if q > ZF:
            return "front", q - ZF
        if q < ZR:
            return "rear", ZR - q
        return "main", 0.0

    # The whole skin; `mat(q, k, side)` names the finish of the panel between
    # points k and k + 1 about q
    def skin(self, mat, sharp=40):
        rows = self.rows
        count = 2 * rows - 2
        verts, faces, names = [], [], []
        for q in self.columns:
            verts += [tuple(self.at(q, r, 1)) for r in range(rows)] + [tuple(self.at(q, r, -1)) for r in range(rows - 2, 0, -1)]
        for i in range(len(self.columns) - 1):
            mid = (self.columns[i] + self.columns[i + 1]) / 2
            for k in range(count):
                a, b = i * count + k, i * count + (k + 1) % count
                faces.append((a, b, b + count, a + count))
                side = 1 if k < rows - 1 else -1
                names.append(mat(mid, k if side > 0 else count - 1 - k, side))
        return self.kit.emit(verts, faces, names, sharp=sharp)

    # The columns a laid shape must follow between q0 and q1: every one on the
    # ends and over the arches, but none on the flat side above the arches,
    # where the skin is the same section all along. `also` adds breaks.
    def between(self, q0, q1, step=None, low=True, also=()):
        bends = [q for q in self.columns if q0 + 1e-4 < q < q1 - 1e-4 and (low or not ZR < q < ZF)]
        qs = sorted({q0, q1, *bends, *(q for q in also if q0 < q < q1)})
        if step:
            fine = []
            for a, b in zip(qs, qs[1:]):
                n = max(1, int(math.ceil((b - a) / step)))
                fine += [a + (b - a) * i / n for i in range(n)]
            qs = fine + [q1]
        return qs

    # A thin patch on the skin from q0 to q1 and r0 to r1, following its
    # panels, on one side or both
    def patch(self, q0, q1, r0, r1, mat, sides=(-1, 1), lift=0.004, thick=0.0, lay=True):
        qs = self.between(q0, q1, low=self.at(q0, r0).y < 1.3)
        rs = [r0] + [float(n) for n in range(int(math.ceil(r0 + 1e-4)), int(math.ceil(r1 - 1e-4)))] + [r1]
        made = []
        for side in sides:
            verts = [self.at(q, r, side) + self.normal(q, r, side) * (lift + thick / 2) for q in qs for r in rs]
            faces = []
            for i in range(len(qs) - 1):
                for j in range(len(rs) - 1):
                    a = i * len(rs) + j
                    faces.append((a, a + 1, a + len(rs) + 1, a + len(rs)))
            obj = self.outward(self.kit.emit(verts, faces, mat, solid=thick, sharp=60), self.normal((q0 + q1) / 2, (r0 + r1) / 2, side))
            made.append(self.kit.lay(obj) if lay else obj)
        return made

    # A sheet with no thickness faces out of the coach (bmesh may turn an open
    # sheet either way)
    @staticmethod
    def outward(obj, normal):
        if obj is not None and len(obj.data.polygons) and not obj.modifiers:
            face = obj.data.polygons[0].normal
            if face.dot(Vector((normal.x, -normal.z, normal.y))) < 0:
                obj.data.flip_normals()
        return obj

    # The point r at height y on the section about q (the side, rows 2 to 7)
    def r_at(self, q, y):
        ring = self.ring(clamp(q, ZR, ZF))
        for i in range(2, len(ring) - 1):
            y0, y1 = ring[i][1], ring[i + 1][1]
            if y0 <= y <= y1 and y1 > y0:
                return i + (y - y0) / (y1 - y0)
        return 2.0 if y < ring[2][1] else 7.0

    # A band on the side between heights lo(q) and hi(q), from q0 to q1
    def band(self, q0, q1, lo, hi, mat, sides=(-1, 1), lift=0.004, thick=0.01, also=()):
        qs = self.between(q0, q1, low=False, also=also)
        made = []
        for side in sides:
            verts = []
            for q in qs:
                for y in (lo(q), hi(q)):
                    r = self.r_at(q, y)
                    verts.append(self.at(q, r, side) + self.normal(q, r, side) * (lift + thick / 2))
            faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(qs) - 1)]
            obj = self.kit.emit(verts, faces, mat, solid=thick, sharp=60)
            made.append(self.kit.lay(self.outward(obj, self.normal((q0 + q1) / 2, self.r_at((q0 + q1) / 2, lo((q0 + q1) / 2)), side))))
        return made


def stations_full():
    zs = {ZR, ZF, WINDOWS[0], 4.2}
    for door in DOORS:
        zs |= set(door)
    for axle in AXLES:
        for n in range(9):
            zs.add(round(axle + ARCH * math.cos(math.pi * n / 8), 4))
        zs |= {round(axle - ARCH - 0.012, 4), round(axle + ARCH + 0.012, 4)}
    return {z for z in zs if ZR <= z <= ZF}


def finish_full(q, k, side):
    front, rear = q > ZF, q < ZR
    t = q - ZF if front else ZR - q if rear else 0.0
    if k <= 1:
        return "trim" if front or rear else "liner"
    if k == 2:
        return "trim"
    if front:
        if t > T1 and 5 <= k <= 9:
            return "glass"
        if t > T1 and k in (4, 10):
            return "trim"
        return "glass" if k in (8, 9) else "paint"
    if rear and t > 0.25:
        # the engine sits behind a painted tail; a short screen high up
        return "glass" if k == 9 and t > T2 + 0.05 else "paint"
    if rear:
        return "paint"
    if k == 4 and q < STRIPE_START:
        return "stripe"
    if k == 6 and q < 2.3:
        return "stripe_accent"
    if k in (8, 9):
        return "glass" if WINDOWS[0] < q < WINDOWS[1] else "trim"
    return "paint"


def finish_far(q, k, side):
    front, rear = q > ZF, q < ZR
    t = q - ZF if front else ZR - q if rear else 0.0
    if k <= 1:
        return "trim" if front or rear or k == 1 else "vent"
    if k == 3 and q < STRIPE_START and not (rear and t > 0.25):
        return "stripe"
    if k == 5:
        if rear:
            return "trim"
        return "glass_far" if q > WINDOWS[0] else "trim"
    if k == 6 and front and t > T1:
        return "trim"
    return "paint"


def lamps(k, s):
    # Headlamps: a slim unit in a black housing at each front corner, low
    k.begin("headlights")
    # A lens in a rim, a bright ribbed reflector in it and two bulbs (dipped and main beam) on the reflector
    s.patch(ZF + 0.4, ZF + 0.82, s.r_at(ZF, 0.885), s.r_at(ZF, 1.005), "lamp_lens", lift=0.006, thick=0.008)
    s.patch(ZF + 0.43, ZF + 0.79, s.r_at(ZF, 0.9), s.r_at(ZF, 0.99), "lamp_reflector", lift=0.012)
    for q0, q1 in ((ZF + 0.46, ZF + 0.55), (ZF + 0.67, ZF + 0.76)):
        s.patch(q0, q1, s.r_at(ZF, 0.925), s.r_at(ZF, 0.965), "headlight", lift=0.017)
    s.patch(ZF + 0.595, ZF + 0.625, s.r_at(ZF, 0.9), s.r_at(ZF, 0.99), "trim", lift=0.017)
    for name, side in (("indicator_fl", 1), ("indicator_fr", -1)):
        k.begin(name, tuple(s.at(ZF + 0.37, s.r_at(ZF, 0.94), side)))
        s.patch(ZF + 0.33, ZF + 0.41, s.r_at(ZF, 0.9), s.r_at(ZF, 0.99), "indicator", sides=(side,), lift=0.008, thick=0.012)
        # The repeater on the side, behind the front wheel
        s.patch(2.62, 2.74, s.r_at(2.7, 1.48), s.r_at(2.7, 1.54), "indicator", sides=(side,), lift=0.006)
    # Clusters at the rear corners: reverse and indicator lenses under the
    # tail lamp, the brake lamp over it, all in a black housing
    k.begin("taillights")
    s.patch(ZR - 0.55, ZR - 0.3, s.r_at(ZR, 1.08), s.r_at(ZR, 1.42), "taillight", lift=0.008, thick=0.012)
    for name, side in (("indicator_rl", 1), ("indicator_rr", -1)):
        k.begin(name, tuple(s.at(ZR - 0.42, s.r_at(ZR, 1.62), side)))
        s.patch(ZR - 0.55, ZR - 0.3, s.r_at(ZR, 1.46), s.r_at(ZR, 1.6), "brake", sides=(side,), lift=0.008, thick=0.012)


def build():
    k = CarKit(seed=53, colours={"paint": 0xF4F4F2, "rim": 0x8F949B})
    k.colours["glass"] = GLASS

    k.begin("wheel", (TRACK, HUB, AXLES[0]))
    k.road_wheel((TRACK, HUB, AXLES[0]), radius=HUB, width=0.3, rim=0.29, spokes=10, seg=18, gap=0.04, face="wheel_rim")

    s = Shell(k, ring_full, stations_full())
    k.begin("body")
    s.skin(finish_full)

    # Black housings round the lamps
    s.patch(ZF + 0.3, ZF + 0.84, s.r_at(ZF, 0.86), s.r_at(ZF, 1.03), "trim")
    s.patch(ZR - 0.58, ZR - 0.27, s.r_at(ZR, 0.84), s.r_at(ZR, 1.64), "trim")
    s.patch(ZR - 0.55, ZR - 0.3, s.r_at(ZR, 0.88), s.r_at(ZR, 0.96), "plastic", lift=0.008, thick=0.012)
    s.patch(ZR - 0.55, ZR - 0.3, s.r_at(ZR, 0.98), s.r_at(ZR, 1.06), "signal", lift=0.008, thick=0.012)
    # The bumpers: a black bar across each end that wraps round the corners
    for end, z in ((1, ZF), (-1, ZR)):
        for side in (-1, 1):
            pts = [s.at(z + end * t, s.r_at(z, 0.56), side) + s.normal(z + end * t, s.r_at(z, 0.56), side) * -0.02 for t in (0.08, 0.3, 0.42, 0.5, 0.6, 1.0)]
            k.tube(pts, 0.075, "trim", seg=6, smooth=1)
    for side in (-1, 1):
        k.box((0.18, 0.06, 0.025), (side * 0.85, 0.72, -6.24), "reflector", bevel=0)
    # The plates, blank
    s.patch(ZF + 0.86, ZF + 1.0, s.r_at(ZF, 0.47), s.r_at(ZF, 0.6), "plate", lift=0.012)
    s.patch(ZR - 1.0, ZR - 0.86, s.r_at(ZR, 0.66), s.r_at(ZR, 0.79), "plate")

    # A black edge down each corner pillar of the windscreen
    s.patch(ZF + T1 + 0.01, ZF + T1 + 0.05, s.r_at(ZF, 1.32), s.r_at(ZF, 3.32), "trim", lift=0.006)
    # The doors: shut lines and the bar across each at the belt
    for d0, d1 in DOORS:
        for z in (d0, (d0 + d1) / 2, d1):
            s.patch(z - 0.006, z + 0.006, 2.4, s.r_at(z, 3.3), "vent", sides=(-1,), lift=0.012)
    # The luggage bays: their seams and a handle low on each door
    bays = {1: ((1.22, 2.62), (-0.2, 1.16), (-1.45, -0.26)), -1: ((1.22, 2.62), (-0.2, 1.16))}
    for side, doors in bays.items():
        for z0, z1 in doors:
            for z in (z0, z1):
                s.patch(z - 0.016, z + 0.016, 3.15, s.r_at(z, 1.3), "vent", sides=(side,), lift=0.012)
            s.band(z0, z1, lambda q: 1.27, lambda q: 1.3, "vent", sides=(side,), lift=0.012, thick=0.0)
            k.box((0.03, 0.035, 0.24), s.at((z0 + z1) / 2, s.r_at(z0, 0.72), side) + Vector((side * 0.012, 0, 0)), "trim", bevel=0)
    # The engine lid's grille across the tail
    for i in range(7):
        y = 0.98 + i * 0.075
        k.box((1.25, 0.04, 0.03), (0, y, -6.245), "vent", bevel=0)
    # Side markers along the skirt
    for side in (-1, 1):
        for z in (4.6, 1.2, -1.3, -4.9):
            k.box((0.02, 0.04, 0.1), s.at(z, 2.6, side) + Vector((side * 0.008, 0, 0)), "signal", bevel=0)
    # Mirrors on arms from the roof's front corners, hanging before the screen
    for side in (-1, 1):
        root = s.at(ZF + 0.32, 11.4, side)
        tip = Vector((side * (W + 0.13), 2.98, 6.58))
        k.tube([root, root + Vector((side * 0.16, 0.06, 0.38)), Vector((side * (W + 0.1), 3.3, 6.5)), tip], 0.022, "trim", seg=6, smooth=2)
        head = Vector((side * (W + 0.13), 2.74, 6.6))
        k.box((0.22, 0.46, 0.08), head, "trim", bevel=0.02)
        k.box((0.18, 0.4, 0.01), head - Vector((0, 0, 0.045)), "chrome", bevel=0)
    # Wipers at the foot of the windscreen
    # (parked, nearly level, along the screen's foot)
    for x0, x1 in ((0.1, 0.62), (-0.7, -0.18)):
        tq = lambda x: ZF + T2 + (1 - T2) * (1 - abs(x) / (W - ROUND[1]))
        a = s.at(tq(x0), s.r_at(ZF, 1.4), 1 if x0 > 0 else -1)
        b = s.at(tq(x1), s.r_at(ZF, 1.5), 1 if x1 > 0 else -1)
        n = s.normal(ZF + 0.9, s.r_at(ZF, 1.45))
        k.lay(k.beam(a + n * 0.025, b + n * 0.025, (0.025, 0.015), "trim", bevel=0))
    # Roof: the air-conditioning housing and two hatches
    k.box((1.7, 0.2, 2.8), (0, 3.81, -1.6), "paint", bevel=0.06, segments=2)
    for z in (2.4, 0.2):
        k.box((0.6, 0.06, 0.6), (0, 3.75, z), "trim", bevel=0.02)

    # The inside: floor, ceiling, the low walls and the back wall, the racks
    # over the seats, the seat rows, the driver's place. The far side shows
    # through the windows; the walls stop under them.
    k.box((2 * W - 0.12, 0.03, 11.45), (0, 1.44, 0.03), "cabin", bevel=0)
    k.box((2 * W - 0.2, 0.03, 11.2), (0, 3.4, -0.1), "cabin", bevel=0)
    for side in (-1, 1):
        k.box((0.03, 0.55, 11.0), (side * (W - 0.07), 1.72, -0.2), "cabin", bevel=0)
        k.box((0.42, 0.1, 10.6), (side * (W - 0.3), 3.12, -0.35), "rack", bevel=0.015)
        # The wall above the windows, lined: the shell's painted inside is a lit white band from across the aisle
        k.box((0.03, 0.24, 11.0), (side * (W - 0.14), 3.44, -0.2), "cabin", bevel=0)
    # The back wall up to the short rear screen
    k.box((2 * W - 0.14, 1.3, 0.03), (0, 2.1, -5.68), "cabin", bevel=0)
    # The window posts, just inside the flush glass
    posts = {1: (4.2, 2.6, 1.0, -0.6, -2.2, -3.85), -1: (4.98, 4.2, 2.6, 1.0, -0.35, -1.35, -3.1, -4.35)}
    # Steps up from each door
    for d0, d1 in DOORS:
        for i, y in enumerate((0.75, 1.1)):
            k.box((0.5, 0.04, d1 - d0 - 0.1), (-(W - 0.3 - 0.12 * i), y, (d0 + d1) / 2), "rack", bevel=0)
    for side, zs in posts.items():
        for z in zs:
            k.box((0.04, 1.32, 0.06), (side * (W - 0.1), 2.64, z), "cabin", bevel=0)
    # Curtains over the upper part of each window bay, between the posts (not at the doors' glass or the driver's)
    for side, zs in posts.items():
        edges = sorted([-5.45, *[z for z in zs if z < 4.1], 4.1])
        for z0, z1 in zip(edges, edges[1:]):
            if side < 0 and any(d0 - 0.1 < (z0 + z1) / 2 < d1 + 0.1 for d0, d1 in DOORS):
                continue
            k.curtain(side, z0 + 0.06, z1 - 0.06, 2.55, 3.3, W - 0.14, folds=1, depth=0.05)
    # The door cards on the low wall: a panel on each door and a grab rail at the entrances, the driver's with its armrest,
    # and a trim rail along the top of the wall
    for side in (-1, 1):
        k.emit([(side * (W - 0.09), 1.94, -5.4), (side * (W - 0.09), 1.94, 5.1), (side * (W - 0.09), 1.99, 5.1), (side * (W - 0.09), 1.99, -5.4)], [(0, 1, 2, 3)], "liner", flat=True)
    for d0, d1 in DOORS:
        k.emit([(-(W - 0.09), 1.5, d0 + 0.05), (-(W - 0.09), 1.5, d1 - 0.05), (-(W - 0.09), 1.9, d1 - 0.05), (-(W - 0.09), 1.9, d0 + 0.05)], [(0, 1, 2, 3)], "liner", flat=True)
        k.emit([(-(W - 0.16), 1.95, d1 - 0.14), (-(W - 0.16), 1.95, d1 - 0.1), (-(W - 0.16), 3.2, d1 - 0.1), (-(W - 0.16), 3.2, d1 - 0.14)], [(0, 1, 2, 3)], "liner", flat=True)
    k.emit([(W - 0.09, 1.5, 4.3), (W - 0.09, 1.5, 5.0), (W - 0.09, 1.9, 5.0), (W - 0.09, 1.9, 4.3)], [(0, 1, 2, 3)], "liner", flat=True)
    k.emit([(W - 0.12, 1.8, 4.4), (W - 0.12, 1.8, 4.9), (W - 0.12, 1.86, 4.9), (W - 0.12, 1.86, 4.4)], [(0, 1, 2, 3)], "trim", flat=True)
    rows = [4.05 - 0.82 * n for n in range(12)]
    for side in (-1, 1):
        for z in rows:
            if side < 0 and DOORS[1][0] - 0.3 < z < DOORS[1][1] + 0.2:
                continue
            x = side * 0.68
            k.box((0.9, 0.72, 0.15), (x, 2.24, z), "upholstery", rot=(-0.1, 0, 0), bevel=0)
            k.box((0.9, 0.13, 0.46), (x, 1.9, z + 0.28), "upholstery", bevel=0)
            for dx in (-0.23, 0.23):
                k.box((0.32, 0.22, 0.13), (x + dx, 2.7, z - 0.04), "headrest", rot=(-0.1, 0, 0), bevel=0)
    # The driver on the left (+x): seat, wheel, the dash under the screen
    k.box((0.5, 0.8, 0.1), (0.62, 2.0, 4.75), "upholstery", rot=(-0.2, 0, 0), bevel=0)
    k.box((0.3, 0.2, 0.1), (0.62, 2.48, 4.66), "headrest", rot=(-0.2, 0, 0), bevel=0)
    k.box((0.5, 0.1, 0.5), (0.62, 1.62, 5.0), "upholstery", bevel=0)
    k.lathe([(0.21, -0.018), (0.24, 0.0), (0.21, 0.018), (0.18, 0.0)], (0.62, 2.02, 5.42), "trim", rot=(0.95, 0, 0), seg=14)
    k.box((1.9, 0.3, 0.4), (0, 1.55, 5.72), "trim", bevel=0.02)

    lamps(k, s)

    for name in ("curtain", "liner"):
        k.material(name).use_backface_culling = False
    glass = k.material("glass")
    shader = glass.node_tree.nodes["Principled BSDF"]
    shader.inputs["Alpha"].default_value = GLASS_ALPHA
    glass.surface_render_method = "BLENDED"
    # One sided: each pane faces out, so at most one lies before any pixel
    glass.use_backface_culling = True
    k.finish(OUT, budget=7000, alone=("wheel",), unit=0.00025)
    report(k, OUT)

    # The far coach
    f = CarKit(seed=54, colours={"paint": 0xF4F4F2})
    far = Shell(f, ring_far, {ZR, WINDOWS[0], ZF}, cap_ts=(0.2, 0.4, 0.6, 1.0))
    f.begin("far")
    far.skin(finish_far)
    for axle in AXLES:
        for side in (-1, 1):
            f.cylinder(HUB, 0.3, (side * TRACK, HUB, axle), "rubber", axis="x", seg=8)
    far.patch(ZF + 0.5, ZF + 0.76, far.r_at(ZF, 0.84), far.r_at(ZF, 1.04), "headlight")
    far.patch(ZR - 0.55, ZR - 0.3, far.r_at(ZR, 0.72), far.r_at(ZR, 1.72), "taillight")
    # The mirrors, each a head and one beam for its arm: they stand clear of the body and break the coach's outline
    for side in (-1, 1):
        head = Vector((side * (W + 0.13), 2.74, 6.6))
        f.box((0.22, 0.46, 0.08), head, "trim", bevel=0)
        root = Vector((side * (W - 0.25), 3.7, 6.2))
        f.lay(f.beam(root, Vector((side * (W + 0.1), 3.3, 6.5)), (0.05, 0.05), "trim", bevel=0))
    f.finish(OUT_FAR, budget=700, unit=0.00025)
    report(f, OUT_FAR)


def report(k, path):
    counts = {name: k.triangles([obj]) for name, obj in k.joined.items()}
    drawn = sum(counts.values()) + 5 * counts.get("wheel", 0)
    print(f"{os.path.basename(path)}: {drawn} triangles as drawn, {os.path.getsize(path)} bytes")


build()
