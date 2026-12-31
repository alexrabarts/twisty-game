# The builder behind car_shapes.py: a car's body from lines measured off drawings of its side, its plan, its nose and its
# tail. A shell is skinned over cross-sections, and everything drawn on it (windows, lamps, grilles, wheel arches) is cut
# into that shell as a polygon in the view it was measured in, so an edge runs where the drawing has it and not where the
# sections happen to be. Seams, strips and frames are thin bands laid on the body along lines of the same views.
#
# Views: "side" is (z, y), "front" and "rear" are (x, y), "top" is (x, z); z = 0 is midway between the axles.
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

import bike_kit
from bike_kit import B, render
from car_kit import Body, CarKit, blend, clamp, interp
from common import ASSETS

OUT = os.environ.get("TWISTY_CAR_OUT") or os.path.join(ASSETS, "cars")
BUDGET = 16000
FINE_BUDGET = 20000

bike_kit.MATERIALS.update({
    "rim": (0x9A9DA2, 0.3, 0.8),
    "chrome": (0xB4B8BE, 0.15, 0.95),
    "plate": (0x9C9E9A, 0.65, 0.05),
    "steel": (0x8C9096, 0.3, 0.95),
    "disc": (0x6E7176, 0.45, 0.85),
    "glass": (0x1C2833, 0.05, 0.0),
    "glass_far": (0x141C24, 0.08, 0.3),
    "leather": (0x6B3F28, 0.6, 0.0),
    "leather_dark": (0x1D1E21, 0.6, 0.0),
    "hood": (0x17181B, 0.95, 0.0),
    "roof_pale": (0xE9E6DA, 0.45, 0.0),
    "lens": (0x767D85, 0.12, 0.55),
})
AXES = {"side": (2, 1), "front": (0, 1), "rear": (0, 1), "top": (0, 2)}
LIT = {"headlight": "headlights", "taillight": "taillights"}


def rounded(points, r, steps=1):
    """The polygon with each corner cut by a curve that starts `r` from it."""
    out, n = [], len(points)
    for i, p in enumerate(points):
        p, a, b = Vector(p), Vector(points[i - 1]), Vector(points[(i + 1) % n])
        ra, rb = min(r, (a - p).length * 0.45), min(r, (b - p).length * 0.45)
        s, e = p + (a - p).normalized() * ra, p + (b - p).normalized() * rb
        for k in range(steps + 1):
            t = k / steps
            out.append(tuple(s * (1 - t) ** 2 + p * (2 * t * (1 - t)) + e * t * t) if 0 < k < steps else tuple(s if k == 0 else e))
    return out


# A measured outline or line as the curve it was read off: each corner of a gentle turn goes round between the middles of its
# edges, a sharp one keeps a small radius `r`
def eased(points, r=0.022, closed=True, steps=2):
    out, n = [], len(points)
    for i, p in enumerate(points):
        if not closed and i in (0, n - 1):
            out.append(tuple(p))
            continue
        p, a, b = Vector(p), Vector(points[i - 1]), Vector(points[(i + 1) % n])
        u, v = a - p, b - p
        if u.length < 1e-6 or v.length < 1e-6:
            continue
        gentle = math.pi - u.angle(v) < 1.0
        near = min(u.length, v.length)
        ra, rb = (min(u.length * 0.49, near * 1.4), min(v.length * 0.49, near * 1.4)) if gentle else (min(r, near * 0.45),) * 2
        s, e = p + u.normalized() * ra, p + v.normalized() * rb
        k = steps if math.pi - u.angle(v) > 0.12 else 1
        for m in range(k + 1):
            t = m / k
            out.append(tuple(s * (1 - t) ** 2 + p * (2 * t * (1 - t)) + e * t * t))
    return out


def inset(points, d):
    """The polygon drawn in by `d` on every edge."""
    n = len(points)
    area = sum(points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1] for i in range(n))
    turn = 1 if area > 0 else -1
    lines = []
    for i in range(n):
        p, q = Vector(points[i]), Vector(points[(i + 1) % n])
        along = (q - p).normalized()
        inward = Vector((-along.y, along.x)) * turn
        lines.append((p + inward * d, along))
    out = []
    for i in range(n):
        (p, u), (q, v) = lines[i - 1], lines[i]
        cross = u.x * v.y - u.y * v.x
        if abs(cross) < 0.02:
            out.append(tuple(q))
            continue
        t = ((q.x - p.x) * v.y - (q.y - p.y) * v.x) / cross
        out.append(tuple(p + u * t))
    return out


def inside(points, p):
    hit, n = False, len(points)
    for i in range(n):
        (x0, y0), (x1, y1) = points[i], points[(i + 1) % n]
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


# The body of a car. `bow` (z, metres) is how far a section's sides stand back from its middle, towards the middle of the
# car: a nose, a tail and a screen are curved in plan. `belt` is the line under the windows and, before and behind them,
# the edge of the bonnet and of the boot; `round` how far that edge lies under the middle.
# A curve through (t, value) knots that never swings past them, and is level where they turn round
class Curve:
    def __init__(self, knots):
        self.t, self.v = [a for a, _ in knots], [b for _, b in knots]
        n = len(knots)
        h = [max(1e-9, self.t[i + 1] - self.t[i]) for i in range(n - 1)]
        d = [(self.v[i + 1] - self.v[i]) / h[i] for i in range(n - 1)]
        self.m = [d[0] if n > 1 else 0.0] + [0.0] * (n - 2) + [d[-1] if n > 1 else 0.0]
        for i in range(1, n - 1):
            if d[i - 1] * d[i] > 0:
                a, b = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                self.m[i] = (a + b) / (a / d[i - 1] + b / d[i])

    def __call__(self, t):
        ts = self.t
        if t <= ts[0]:
            return self.v[0]
        if t >= ts[-1]:
            return self.v[-1]
        i = next(k for k in range(len(ts) - 1) if t <= ts[k + 1])
        h = ts[i + 1] - ts[i]
        u = (t - ts[i]) / h
        return ((1 + 2 * u) * (1 - u) ** 2 * self.v[i] + u * (1 - u) ** 2 * h * self.m[i]
                + u * u * (3 - 2 * u) * self.v[i + 1] + u * u * (u - 1) * h * self.m[i + 1])


# How many strips the near level's surface has between the eleven points of a section, and its longest panel: a car the player
# drives has the finer one (`fine` on the car). The number of strips is even: the ends are closed from both sides
STRIPS = {False: (3, 2, 1, 1, 1, 2, 3, 3, 2, 2), True: (3, 2, 2, 2, 2, 3, 4, 4, 3, 3)}
LONGEST = {False: 0.2, True: 0.115}


class Traced(Body):
    def __init__(self, kit, car, far=False):
        self.car, self.far, self.kit = car, far, kit
        body = car.body
        fit = getattr(car, "tall", (1.0, 0.0))
        lift = lambda line: [(z, y * fit[0] + fit[1]) for z, y in line]
        along = lambda line: [(placed(car, z), y) for z, y in line]
        self.top, self.belt, self.lo, self.width = along(lift(body["top"])), along(lift(body["belt"])), along(lift(body["lo"])), along(body["width"])
        self.roof = max(y for _, y in self.top)
        self.roof_half, self.bow = body["roof_half"], along(body["bow"])
        self.round, self.power, self.waist = body.get("round", 0.045), body.get("power", 2.4), body.get("waist", 0.985)
        self.lean = body.get("lean", 0.955)
        self.hips = Curve(sorted(along(body["hips"]))) if "hips" in body else None
        # (where the sides stop standing back towards the front: a screen that starts behind the middle of the car needs its own,
        # or the sections there lie over each other)
        self.turn = body.get("turn", 0.0)
        self.lines = {name: Curve(sorted(dict(getattr(self, name)).items())) for name in ("top", "belt", "lo", "width", "bow")}
        self.rows = [float(i) for i in range(self.ROWS)] if far else [i + k / n for i, n in enumerate(STRIPS[bool(getattr(car, "fine", False))]) for k in range(n)] + [10.0]
        self.inner = car.track - car.width / 2 - 0.035
        zs = {round(z, 3) for z, _ in self.top}
        first, last = self.top[0][0], self.top[-1][0]
        # (no panel longer than this, or its side is too flat between two sections)
        longest = 0.6 if far else LONGEST[bool(getattr(car, "fine", False))]
        zs = sorted(zs)
        if far:
            keep = [zs[0]]
            for z in zs[1:-1]:
                a = next(q for q in zs if q > z)
                straight = abs(interp(self.top, z) - (interp(self.top, keep[-1]) + (interp(self.top, a) - interp(self.top, keep[-1])) * (z - keep[-1]) / (a - keep[-1])))
                if straight > 0.018 or z - keep[-1] > 0.45:
                    keep.append(z)
            zs = keep + [zs[-1]]
        full = [zs[0]]
        for z in zs[1:]:
            parts = max(1, math.ceil((z - full[-1]) / longest - 1e-6))
            start = full[-1]
            full += [start + (z - start) * n / parts for n in range(1, parts + 1)]
        # (a corner measured with points a hair apart needs one section, not three)
        self.stations = [z for i, z in enumerate(full) if far or i in (0, len(full) - 1) or z - full[i - 1] > 0.006]
        assert first == full[0] and last == full[-1]

    # How far back the side of the section at z stands from its middle, and half its width
    def plan(self, z):
        bow = self.lines["bow"](z) * (-1 if z > self.turn else 1)
        return bow, self.lines["width"](z + bow)

    # The eleven points up one side of the section whose middle is at z, each (x, y, z)
    def section(self, z):
        line_at = (lambda name, q: interp(getattr(self, name), q)) if self.far else (lambda name, q: self.lines[name](q))
        bow = line_at("bow", z)
        back = -1 if z > self.turn else 1
        side = z + back * bow
        w, sill, top = line_at("width", side), line_at("lo", side), line_at("top", z)
        low = line_at("lo", z)
        line = line_at("belt", side)
        belt = min(line, top - self.round)
        sill = min(sill, belt - 0.1)
        g = clamp((top - belt - self.round) / max(0.05, self.roof - line - self.round))
        h = belt - sill
        mix = lambda a, b: a + (b - a) * g
        r = self.round
        w7, y7 = mix(w * 0.905, self.roof_half + 0.04), top - mix(r * 0.62, 0.075)
        w8, y8 = mix(w * 0.76, self.roof_half - 0.035), top - mix(r * 0.24, 0.024)
        pts = [
            (0.0, min(low, belt - 0.05)),
            (min(self.inner, w * 0.8), sill),
            (w * 0.955, sill + 0.012),
            (w * (0.5 + self.waist / 2), sill + 0.2 * h),
            (w, sill + 0.52 * h),
            (w * 0.992, sill + 0.8 * h),
            (w * mix(0.975, self.lean), belt),
            (w7, max(y7, belt + 0.004)),
            (w8, max(y8, belt + 0.008)),
            (w8 * 0.52, top - mix(r * 0.05, 0.006)),
            (0.0, top),
        ]
        # Hips (z, 0 to 1): the cabin stands in from the wings, a shelf runs out from under the glass to their crest, and the
        # wing falls from there past the wheel. Without it the side goes from sill to roof in one curve
        hip = self.hips(side) if self.hips else 0.0
        if hip > 0:
            to = lambda i, x, y: (pts[i][0] + (x - pts[i][0]) * hip, pts[i][1] + (y - pts[i][1]) * hip)
            pts[4], pts[5], pts[6] = to(4, w, sill + 0.6 * h), to(5, w * 0.957, sill + 0.8 * h), to(6, w * 0.775, belt - 0.07)
            pts[7], pts[8] = to(7, min(w7, w * 0.645), pts[7][1]), to(8, min(w8, w * 0.545), pts[8][1])
        # The bonnet (and the deck) between the crests of the wings: the silhouette is the wings', the middle lies lower
        for z0, z1, reach, dip in self.car.body.get("dips", ()):
            if z0 < z < z1:
                k = min(1.0, (z - z0) / 0.22, (z1 - z) / 0.22)
                k = k * k * (3 - 2 * k) * dip
                pts = [(x, y - k * (1 - (x / reach) ** 2) ** 2 if i > 6 and x < reach else y) for i, (x, y) in enumerate(pts)]
        return [(x, y, z + back * bow * min(1.0, abs(x) / w) ** self.power) for x, y in pts]

    # The section of the near level: a curve through its points, all the finer
    def ribs(self, z):
        ring = self.section(z)
        if self.far:
            return ring
        # (the floor and the sill keep their edges; the curve is over the top, and goes on to the other side)
        run = [Vector(p) for p in ring[2:]]
        run += [Vector((-run[-2].x, run[-2].y, run[-2].z))]
        t = [0.0]
        for a, b in zip(run, run[1:]):
            t.append(t[-1] + max(1e-4, (b - a).length))
        curves = [Curve([(q, p[n]) for q, p in zip(t, run)]) for n in range(3)]
        out = []
        for row in self.rows:
            i = min(int(row), 9)
            if row <= 2:
                # (round in plan like the rest: straight from the middle to the wheel, the nose had a corner there)
                x, y, _ = Vector(ring[i]).lerp(Vector(ring[i + 1]), row - i)
                bow, w = self.plan(z)
                out.append((x, y, z + bow * min(1.0, x / w) ** self.power))
            else:
                j = min(i - 2, len(t) - 2)
                q = t[j] + (t[j + 1] - t[j]) * (row - 2 - j)
                x, y, w = (c(q) for c in curves)
                out.append((0.0 if row == 10 else x, y, w))
        return out

    def point(self, z, s, side=1, lift=0.0):
        ring = self.ribs(z)
        i = max(0, min(len(self.rows) - 2, sum(s >= row for row in self.rows) - 1))
        a, b = Vector(ring[i]), Vector(ring[i + 1])
        at = a.lerp(b, (s - self.rows[i]) / (self.rows[i + 1] - self.rows[i]))
        at.x *= side
        return at + self.normal(z, s, side) * lift if lift else at

    def skin(self):
        last = len(self.rows) - 1
        count, floor = 2 * last, sum(row < 1 for row in self.rows)
        bm = self.bm = bmesh.new()
        self.names = ["paint"]
        self.slot = bm.faces.layers.int.new("slot")
        rings = []
        for z in self.stations:
            ring = self.ribs(z)
            rings.append([bm.verts.new(p) for p in ring] + [bm.verts.new((-x, y, q)) for x, y, q in ring[-2:0:-1]])
        for a, b in zip(rings, rings[1:]):
            for k in range(count):
                n = (k + 1) % count
                face = bm.faces.new((a[k], a[n], b[n], b[k]))
                if min(k, count - 1 - k) < floor and abs(a[0].co.z) < abs(self.stations[0 if a[0].co.z < 0 else -1]) - 0.3:
                    face[self.slot] = self.name("vent")
        # The ends, closed from the floor up to the top, so they are as round in plan as the sections
        for ring in (rings[0], rings[-1]):
            for sign in (1, -1):
                at = lambda i: ring[i] if sign > 0 or i in (0, last) else ring[count - i]
                half = last // 2
                for i in range(half - 1):
                    quad = [at(i), at(i + 1), at(last - 1 - i), at(last - i)]
                    bm.faces.new(quad)
                bm.faces.new([at(half - 1), at(half), at(half + 1)])
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.normal_update()
        # What the shading was before anything was cut: a cut must not show in the paint
        self.shade = bm.loops.layers.float_vector.new("shade")
        mesh = bpy.data.meshes.new("shade")
        bm.to_mesh(mesh)
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
        mesh.set_sharp_from_angle(angle=math.radians(self.car.body.get("sharp", 34)))
        normals = [tuple(n.vector) for n in mesh.corner_normals]
        at = 0
        for face in bm.faces:
            for loop in face.loops:
                loop[self.shade] = normals[at]
                at += 1
        bpy.data.meshes.remove(mesh)

    def name(self, mat):
        if mat not in self.names:
            self.names.append(mat)
        return self.names.index(mat)

    def faces(self, view, side=0, reach=None):
        nose, tail = self.stations[-1], self.stations[0]
        reach = reach or 0.75
        test = {
            "side": lambda n, c: abs(n.x) > 0.3 and abs(c.x) > 0.35,
            "front": lambda n, c: n.z > 0.12 and c.z > nose - reach,
            "rear": lambda n, c: n.z < -0.12 and c.z < tail + reach,
            "top": lambda n, c: n.y > 0.12,
        }[view]
        out = []
        for face in self.bm.faces:
            c = face.calc_center_median()
            if (not side or c.x * side > -1e-4) and test(face.normal, c):
                out.append(face)
        return out

    # Cuts one polygon into the faces that look the view's way, and gives what is inside it the finish `mat` (None: the
    # faces go). `pick` narrows the faces further
    def cut(self, view, points, mat, side=0, reach=None, pick=None):
        u, v = AXES[view]
        chosen = lambda: [f for f in self.faces(view, side, reach) if not pick or pick(f)] if view != "arch" else None
        n = len(points)
        for i in range(n):
            p, q = Vector(points[i]), Vector(points[(i + 1) % n])
            along = q - p
            length = along.length
            if length < 1e-5:
                continue
            along /= length
            across = Vector((-along.y, along.x))
            hit = []
            for face in chosen():
                far = [(Vector((w.co[u], w.co[v])) - p) for w in face.verts]
                off, on = [f.dot(across) for f in far], [f.dot(along) for f in far]
                if max(off) < 1e-5 or min(off) > -1e-5:
                    continue
                ts = []
                for k in range(len(off)):
                    a, b = off[k - 1], off[k]
                    if (a > 0) != (b > 0):
                        ts.append(on[k - 1] + (on[k] - on[k - 1]) * a / (a - b))
                if ts and min(ts) < length - 1e-5 and max(ts) > 1e-5:
                    hit.append(face)
            if not hit:
                continue
            geom = set(hit)
            for face in hit:
                geom.update(face.edges)
                geom.update(face.verts)
            co, no = Vector((0, 0, 0)), Vector((0, 0, 0))
            co[u], co[v], no[u], no[v] = p.x, p.y, across.x, across.y
            bmesh.ops.bisect_plane(self.bm, geom=list(geom), dist=1e-5, plane_co=co, plane_no=no)
        found = []
        for face in chosen():
            c = face.calc_center_median()
            if inside(points, (c[u], c[v])):
                found.append(face)
        if mat is None:
            bmesh.ops.delete(self.bm, geom=found, context="FACES")
            return found
        for face in found:
            face[self.slot] = self.name(mat)
        return found

    # A shape on both sides of the car, or one across its middle (`half`: the points of its left half, from the middle
    # round to the middle)
    def both(self, view, points, mat, half=False, **kw):
        if view == "side":
            self.cut(view, points, mat, **kw)
        elif half:
            self.cut(view, points + [(-x, y) for x, y in reversed(points) if x > 1e-4], mat, **kw)
        else:
            self.cut(view, points, mat, side=1, **kw)
            self.cut(view, [(-x, y) for x, y in points], mat, side=-1, **kw)

    # The wheel's opening, with a dark well behind it
    def arches(self):
        for z in self.car.axles:
            r, n = self.car.arch, 9 if self.far else 36
            hub = self.car.tyre + getattr(self.car, "drop", 0.0)
            ring = [(z + r * math.cos(2 * math.pi * k / n), hub + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
            pick = lambda f: abs(f.calc_center_median().x) > self.inner - 1e-3
            faces = self.faces
            self.faces = lambda *a: list(self.bm.faces)
            before = {e for e in self.bm.edges if e.is_boundary}
            self.cut("side", ring, None, pick=pick)
            self.faces = faces
            rim = [e for e in self.bm.edges if e.is_boundary and e not in before]
            dark = self.name("vent")
            for e in rim:
                a, b = e.verts
                if max(abs(a.co.x), abs(b.co.x)) < self.inner + 2e-3:
                    continue
                sign = 1 if a.co.x + b.co.x > 0 else -1
                quad = [a, b, self.bm.verts.new((sign * self.inner, b.co.y, b.co.z)), self.bm.verts.new((sign * self.inner, a.co.y, a.co.z))]
                self.well(quad, dark, Vector((0, hub, z)) - (a.co + b.co) / 2)
            for sign in (1, -1):
                disc = [self.bm.verts.new((sign * self.inner, max(y, 0.12), q)) for q, y in ring]
                self.well(disc, dark, Vector((sign, 0, 0)))

    # The rolled edge of a wheel's opening: a narrow rim proud of the wing, which gives the arch a line of light
    def lips(self, wide=0.026, proud=0.007):
        hub, r = self.car.tyre + getattr(self.car, "drop", 0.0), self.car.arch
        for z in self.car.axles:
            for side in (1, -1):
                strip = []
                for k in range(37):
                    a = math.pi * (k / 36 * 1.24 - 0.12)
                    way = Vector((math.cos(a), math.sin(a)))
                    row = []
                    for out, lift in ((0.002, -0.012), (0.0022, proud), (wide * 0.55, proud), (wide, 0.0004)):
                        at, normal = self.on("side", Vector((z, hub)) + way * (r + out), side)
                        if at is None or abs(at.x) < self.inner + 0.03:
                            break
                        row.append(at + normal * lift)
                    if len(row) == 4:
                        strip.append(row)
                    elif len(strip) > 3:
                        break
                    else:
                        strip = []
                verts = [v for row in strip for v in row]
                faces = [(4 * i + j, 4 * i + j + 1, 4 * i + j + 5, 4 * i + j + 4) for i in range(len(strip) - 1) for j in range(3)]
                if faces:
                    made = self.kit.emit(verts, faces, "paint", sharp=50, weld=False)
                    if sum((f.normal * f.area for f in made.data.polygons), Vector()).dot(B(Vector((side, 0, 0)))) < 0:
                        made.data.flip_normals()
                    self.kit.lay(made)

    def well(self, verts, slot, towards):
        try:
            face = self.bm.faces.new(verts)
        except ValueError:
            return
        face.normal_update()
        towards = Vector((0, towards.y, towards.z)) if abs(towards.x) != 1 else towards
        if face.normal.dot(towards) < 0:
            face.normal_flip()
        face[self.slot] = slot
        for loop in face.loops:
            loop[self.shade] = face.normal

    # An open car's cockpit: its outline from above cut out of the deck, walls down from it and a floor
    def tub(self, points, floor):
        outline = points + [(-x, z) for x, z in reversed(points) if x > 1e-4]
        before = {e for e in self.bm.edges if e.is_boundary}
        self.cut("top", outline, None, pick=lambda f: f.calc_center_median().y > 0.55)
        rim = [e for e in self.bm.edges if e.is_boundary and e not in before]
        slot, c = self.name("lining"), Vector((0, 0, sum(z for _, z in points) / len(points)))
        for e in rim:
            a, b = e.verts
            quad = [a, b, self.bm.verts.new((b.co.x * 0.97, floor, b.co.z)), self.bm.verts.new((a.co.x * 0.97, floor, a.co.z))]
            mid = (a.co + b.co) / 2
            self.well(quad, slot, Vector((0.0, 0, c.z - mid.z)) if abs(mid.x) < 0.3 else Vector((-1 if mid.x > 0 else 1, 0, 0)))
        ring = [self.bm.verts.new((x * 0.97, floor, z)) for x, z in outline]
        face = self.bm.faces.new(ring)
        face.normal_update()
        if face.normal.y < 0:
            face.normal_flip()
        face[self.slot] = slot
        for loop in face.loops:
            loop[self.shade] = face.normal

    # The faces as meshes of the kit: the lamps into the nodes the game lights, the rest into `node`
    def emit(self, node):
        groups = {}
        for face in self.bm.faces:
            # (a cut through a corner leaves a sliver that nobody sees and that lies in its neighbour's plane)
            area, longest = face.calc_area(), max(edge.calc_length() for edge in face.edges)
            if area < 2e-6 or (area < 1e-4 and area < longest * 0.001):
                continue
            mat = self.names[face[self.slot]]
            c = face.calc_center_median()
            where = LIT.get(mat, node)
            if mat == "indicator":
                where = "indicator_" + ("f" if c.z > 0 else "r") + ("l" if c.x > 0 else "r")
            groups.setdefault(where, []).append((mat, face))
        for where, faces in groups.items():
            if self.far and where != node:
                continue
            verts, index, polys, mats, normals = [], {}, [], [], []
            for mat, face in faces:
                poly = []
                for loop in face.loops:
                    key = loop.vert.index if loop.vert.index >= 0 else id(loop.vert)
                    key = loop.vert
                    if key not in index:
                        index[key] = len(verts)
                        verts.append(B(loop.vert.co))
                    poly.append(index[key])
                    n = Vector(loop[self.shade])
                    normals.append(B(n.normalized() if n.length > 0.1 else face.normal))
                polys.append(poly)
                mats.append(mat)
            if where != node:
                mid = sum((Vector(v) for v in verts), Vector()) / len(verts)
                self.kit.begin(where, (mid.x, mid.z, -mid.y) if where.startswith("indicator") else (0, 0, 0))
            else:
                self.kit.begin(node)
            mesh = bpy.data.meshes.new(where)
            mesh.from_pydata([tuple(v) for v in verts], [], polys)
            used = sorted(set(mats))
            for mat in used:
                mesh.materials.append(self.kit.material(mat))
            mesh.polygons.foreach_set("material_index", [used.index(m) for m in mats])
            mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
            mesh.update()
            mesh.normals_split_custom_set([tuple(n) for n in normals])
            obj = bpy.data.objects.new(where, mesh)
            self.kit.scene.collection.objects.link(obj)
            self.kit.nodes[where].append(obj)
        self.kit.begin(node)
        self.bm.normal_update()
        self.bm.faces.ensure_lookup_table()
        self.tree = BVHTree.FromBMesh(self.bm)

    # The body's surface behind a point of a view, and the way it faces
    def on(self, view, p, side=1):
        u, v = AXES[view]
        eye, way = Vector((0, 0, 0)), Vector((0, 0, 0))
        eye[u], eye[v] = p
        depth = 3 - u - v
        sign = {"side": side, "front": 1, "rear": -1, "top": 1}[view]
        eye[depth], way[depth] = sign * 5, -sign
        at, normal, _, _ = self.tree.ray_cast(eye, way)
        return (at, normal) if at else (None, None)

    # A band `width` across along a line of a view. `sides`: which sides of the car
    def line(self, view, points, width, mat, lift=0.003, sides=(1, -1), closed=False, step=0.1):
        # (a frame lies a hair over the bars it crosses: at one height they lay in one plane)
        lift += 0.002 if closed else 0.0
        points = [Vector(p) for p in points]
        if closed:
            points.append(points[0])
        path = []
        for a, b in zip(points, points[1:]):
            n = max(1, math.ceil((b - a).length / step))
            path += [a.lerp(b, k / n) for k in range(n)]
        path.append(points[-1])
        for side in sides if view == "side" or min(p.x for p in points) > 1e-4 else (1,):
            strip, runs = [], []
            path = self.finer(view, path, side, lift)
            for i, p in enumerate(path):
                before, after = path[i - 1] if i else (path[-2] if closed else p), path[i + 1] if i + 1 < len(path) else (path[1] if closed else p)
                along = (after - before).normalized()
                across = Vector((-along.y, along.x)) * width / 2
                pair = []
                for q in (p + across, p - across):
                    q = q if view == "side" or side > 0 else Vector((-q.x, q.y))
                    at, normal = self.on(view, q, side)
                    if at is None:
                        break
                    pair.append((at + normal * lift, normal))
                if len(pair) == 2 and (pair[0][0] - pair[1][0]).length < width * 4 + 0.03:
                    strip.append(pair)
                else:
                    runs.append(strip)
                    strip = []
            runs.append(strip)
            for run in runs:
                if len(run) < 2:
                    continue
                verts = [q[0] for pair in run for q in pair]
                faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(run) - 1)]
                self.leaf(verts, faces, mat, sum((q[1] for pair in run for q in pair), Vector()))

    # A line with more points where the body curves away from it: a band across a corner went in under the paint
    def finer(self, view, path, side, lift):
        def spot(p):
            return self.on(view, p if view == "side" or side > 0 else Vector((-p.x, p.y)), side)[0]

        def between(p, q, a, b, depth):
            mid = (p + q) / 2
            c = spot(mid)
            if depth == 0 or a is None or b is None or c is None or ((a + b) / 2 - c).length < lift * 0.6:
                return []
            return between(p, mid, a, c, depth - 1) + [mid] + between(mid, q, c, b, depth - 1)

        out = [path[0]]
        for p, q in zip(path, path[1:]):
            out += between(p, q, spot(p), spot(q), 3) + [q]
        return out

    def leaf(self, verts, faces, mat, out):
        made = self.kit.emit(verts, faces, mat, sharp=60, weld=False)
        if sum((f.normal * f.area for f in made.data.polygons), Vector()).dot(B(out)) < 0:
            made.data.flip_normals()
        return self.kit.lay(made)

    # A round lamp or a disc on the body: at a point of a view, facing the way of the view (or `to`), `deep` in from the
    # surface there
    def round_lamp(self, view, p, r, mat, node=None, deep=0.0, to=None, sides=(1, -1), ring=None, seg=18, dome=0.02):
        for side in sides:
            q = (p[0] * side, p[1]) if view != "side" else p
            at, _ = self.on(view, q, side)
            if at is None:
                continue
            way = Vector(to or {"front": (0, 0, 1), "rear": (0, 0, -1), "side": (side, 0, 0), "top": (0, 1, 0)}[view])
            if to:
                way.x *= side
            way.normalize()
            at = at - way * deep
            if node:
                self.kit.begin(node, tuple(at) if node.startswith("indicator") else (0, 0, 0))
            # (its edge runs into the frame: at the frame's own radius the two lay in one plane)
            edge = r + 0.002 if ring else r
            self.kit.lathe([(edge, -0.03), (edge, 0.004), (r * 0.72, 0.004 + dome * 0.6), (0.0, 0.004 + dome)], at, mat, to=at + way, seg=seg, sharp=50)
            self.kit.begin("body_far" if self.far else "body")
            if ring:
                self.kit.lathe([(r + ring[0], -0.03), (r + ring[0], 0.006), (r, 0.01), (r, -0.02)], at, ring[1], to=at + way, seg=seg, sharp=50)

    # A flat plate on the nose or the tail
    def plate(self, view, centre, size, mat="plate", out=0.012):
        at, _ = self.on(view, centre)
        if at is not None:
            sign = 1 if view == "front" else -1
            self.kit.lay(self.kit.box((size[0], size[1], 0.012), (centre[0], centre[1], at.z + sign * out), mat, bevel=0))


def wheel(k, centre, tyre, rim, width, spokes, broad, face="rim", pairs=False, seg=22):
    cx, cy, cz = centre
    half = width / 2
    k.lathe([(tyre - 0.022, -half), (tyre - 0.001, -half * 0.62), (tyre - 0.001, half * 0.62), (tyre - 0.008, half * 0.86), (tyre - 0.03, half), (rim + 0.012, half * 0.97), (rim + 0.004, half * 0.84)],
            centre, "rubber", axis="x", seg=seg, sharp=50)
    k.lathe([(rim + 0.006, half * 0.84), (rim + 0.004, half * 0.93), (rim - 0.012, half * 0.93), (rim - 0.02, half * 0.8)], centre, face, axis="x", seg=seg, sharp=40)
    k.lathe([(rim - 0.02, half * 0.8), (rim - 0.026, -half * 0.8), (0.0, -half * 0.8)], centre, "dark_metal", axis="x", seg=14, sharp=40)
    k.lathe([(rim * 0.76, -half * 0.1), (rim * 0.76, half * 0.04), (rim * 0.42, half * 0.04), (rim * 0.4, half * 0.2), (0.0, half * 0.2)], centre, "disc", axis="x", seg=20, sharp=40)
    if not spokes:
        # (a pressed steel wheel: a dish with a cap)
        k.lathe([(rim - 0.018, half * 0.6), (rim * 0.62, half * 0.42), (rim * 0.5, half * 0.66), (0.0, half * 0.66)], centre, face, axis="x", seg=16, sharp=40)
        k.lathe([(rim * 0.36, half * 0.66), (rim * 0.3, half * 0.9), (0.0, half * 0.92)], centre, "chrome", axis="x", seg=12, sharp=40)
        return
    # (the brake's caliper would turn with the wheel, so it is left out)
    for i in range(spokes * (2 if pairs else 1)):
        turn = 2 * math.pi * (i // 2) / spokes if pairs else 2 * math.pi * i / spokes
        lean = (i % 2 - 0.5) * 2 if pairs else 0.0
        # A spoke from the hub to the rim, crowned along its middle and dished in towards the hub
        rows = []
        for t, w, x in ((0.0, broad * 0.85, 0.66), (0.35, broad * 0.8, 0.72), (0.75, broad * 0.85, 0.82), (1.0, broad * 1.15, 0.84)):
            r = rim * 0.2 + (rim * 0.93 - rim * 0.2) * t
            a = turn + lean * (0.17 - 0.03 * t) if pairs else turn
            radial, across = Vector((0, math.cos(a), math.sin(a))), Vector((0, -math.sin(a), math.cos(a)))
            at = Vector((cx + half * x, cy, cz)) + radial * r
            back = Vector((-0.032, 0, 0))
            rows.append([at - across * w + back, at - across * w, at - across * w * 0.35 + Vector((0.004, 0, 0)), at + across * w * 0.35 + Vector((0.004, 0, 0)), at + across * w, at + across * w + back])
        verts = [v for row in rows for v in row]
        k.emit(verts, [(6 * m + j, 6 * m + j + 1, 6 * m + j + 7, 6 * m + j + 6) for m in range(len(rows) - 1) for j in range(5)], face, sharp=28)
    k.lathe([(rim * 0.3, half * 0.5), (rim * 0.29, half * 0.72), (rim * 0.2, half * 0.8), (rim * 0.15, half * 0.8), (rim * 0.14, half * 0.88), (0.0, half * 0.9)], centre, face, axis="x", seg=16, sharp=40)
    for i in range(5):
        a = 2 * math.pi * (i + 0.5) / 5
        at = (cx + half * 0.79, cy + math.cos(a) * rim * 0.235, cz + math.sin(a) * rim * 0.235)
        k.lathe([(0.011, -0.01), (0.011, 0.006), (0.0, 0.006)], at, "steel", axis="x", seg=6, sharp=40)


def far_wheel(k, centre, tyre, rim, width):
    half = width / 2
    k.lathe([(rim, -half * 0.8), (tyre, -half * 0.7), (tyre, half * 0.7), (rim, half * 0.8)], centre, "rubber", axis="x", seg=10, sharp=50)
    k.lathe([(rim, half * 0.8), (0.0, half * 0.6)], centre, "rim", axis="x", seg=10, sharp=40)


# A door mirror on its foot: `at` the middle of its shell (z, y), `out` how far its outer end stands from the middle
def mirrors(k, body, at, out, size=(0.17, 0.12), mat="paint", foot="trim"):
    z, y = at
    for side in (-1, 1):
        x = out - size[0] / 2
        hold, _ = body.on("side", (z, y - size[1] * 0.45), side)
        if hold is not None:
            k.beam((hold.x - side * 0.02, y - size[1] * 0.45, z), (side * x, y - size[1] * 0.3, z), (0.022, 0.05), foot, bevel=0)
        k.loft([(z - 0.05, y - size[1] / 2, y + size[1] / 2, size[0] / 2, 3.4, 3.4, 0.5, 1, 1, side * x),
                (z + 0.01, y - size[1] * 0.46, y + size[1] * 0.46, size[0] * 0.48, 3.2, 3.2, 0.5, 1, 1, side * x),
                (z + 0.07, y - size[1] * 0.22, y + size[1] * 0.25, size[0] * 0.24, 2.4, 2.4, 0.5, 1, 1, side * (x - 0.02))], mat, ring=14, steps=3)


def exhausts(k, places, tail, r):
    for x, y in places:
        k.lathe([(r, 0.1), (r, -0.03), (r * 0.76, -0.03), (r * 0.76, 0.02), (0.0, 0.02)], (x, y, tail), "steel", axis="z", seg=16, sharp=50)


# What an open car shows inside: two seats, the dashboard with its wheel, the folded hood, the screen in its frame.
# `screen`: the foot and the head of its corner (x, y, z), and how far its middle stands before them
def cockpit(k, car, far=False):
    c = car.cockpit
    (fx, fy, fz), (hx, hy, hz), (foot, head) = c["screen"]
    if far:
        k.emit([(-fx, fy, fz), (0, fy, fz + foot), (fx, fy, fz), (hx, hy, hz), (0, hy, hz + head), (-hx, hy, hz)], [(0, 1, 4, 5), (1, 2, 3, 4)], "glass_far", solid=0.02)
        for x in (-c["seat"][0], c["seat"][0]):
            k.box((0.42, 0.62, 0.13), (x, 0.62, c["seat"][1] - 0.3), c["trim"], rot=(-0.18, 0, 0), bevel=0)
        return
    n, pane = 6, []
    for i in range(n + 1):
        t = 2 * i / n - 1
        back = abs(t) ** 2.2
        pane.append((Vector((t * fx, fy + 0.03 * (1 - back), fz + foot * (1 - back))), Vector((t * hx, hy + 0.03 * (1 - back), hz + head * (1 - back)))))
    k.emit([v for pair in pane for v in pair], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)], "glass", sharp=60)
    frame = car.cockpit.get("frame", "trim")
    k.tube([pane[0][0]] + [p[1] for p in pane] + [pane[-1][0]], 0.021, frame, seg=5, smooth=0)
    k.tube([p[0] for p in pane], 0.012, "trim", seg=4, smooth=0)
    x, z, y = c["seat"]
    dash = c["dash"]
    k.panel([(dash - 0.02, y + 0.16), (dash - 0.05, y + 0.4), (dash + 0.03, y + 0.46), (fz + 0.1, y + 0.44), (fz + 0.1, y + 0.1)], 0.0, 2 * fx - 0.14, "dashboard", bevel=0)
    hub, axis = Vector((x, y + 0.34, dash - 0.15)), Vector((0, 0.42, -1)).normalized()
    k.lathe([(0.15, 0.0), (0.168, 0.014), (0.182, 0.0)], hub, "dashboard", to=hub + axis, seg=12, sharp=80)
    k.rod(hub, hub - axis * 0.18, 0.045, "dashboard", seg=6)
    for s in (-1, 1):
        at, trim = s * x, c["trim"]
        k.box((0.46, 0.14, 0.5), (at, y - 0.07, z + 0.02), trim, rot=(-0.1, 0, 0), bevel=0)
        k.loft([(y - 0.03, z - 0.31, z - 0.19, 0.21, 2.6, 2.6, 0.5, 1, 1, at), (y + 0.26, z - 0.38, z - 0.25, 0.235, 2.6, 2.6, 0.5, 1, 1, at), (y + 0.47, z - 0.44, z - 0.33, 0.18, 2.6, 2.6, 0.5, 1, 1, at),
                (y + 0.52, z - 0.455, z - 0.36, 0.115, 2.8, 2.8, 0.5, 1, 1, at), (y + 0.66, z - 0.48, z - 0.4, 0.11, 3, 3, 0.5, 1, 1, at)], trim, axis="y", ring=8, steps=1, sharp=60)
    # The hood folded down behind them
    a, b, low, high, w = c["hood"]
    k.loft([(a, low, high - 0.05, w * 0.86, 5, 5, 0.5), (a + 0.07, low, high, w * 0.95, 5, 5, 0.5), (b - 0.07, low, high, w, 5, 5, 0.5), (b, low, high - 0.05, w * 0.97, 5, 5, 0.5)], "hood", ring=12, steps=1)


def look(k, car, joined):
    out = os.environ.get("TWISTY_PREVIEW")
    if not out:
        return
    for name in ("body_far", "wheel_far"):
        joined[name].hide_render = True
    rolling = joined["wheel"]
    for z in car.axles:
        for side in (1, -1):
            if z == car.axles[0] and side > 0:
                continue
            copy = rolling.copy()
            copy.location = B((side * (getattr(car, "rear_track", car.track) if z < 0 else car.track), car.tyre, z))
            copy.rotation_euler = (0, 0, 0 if side > 0 else math.pi)
            k.scene.collection.objects.link(copy)
    bpy.context.view_layer.update()
    for view, eye in {"side": (9.5, 1.3, 0.0), "front": (4.4, 2.0, 6.6), "rear": (4.4, 2.2, -6.6)}.items():
        render(k.scene, os.path.join(out, f"{car.name}-{view}.png"), eye, (0, 0.62, 0), lens=70)
    if os.environ.get("TWISTY_FAR"):
        for name, obj in joined.items():
            obj.hide_render = name in ("body", "wheel")
        render(k.scene, os.path.join(out, f"{car.name}-far.png"), (4.4, 2.0, 6.6), (0, 0.62, 0), lens=70)


# A point of a drawing in the car's own metres. `tall` (scale, shift) and `long` (pairs of a place on the sheet and its
# place on the car) correct a sheet whose wheels are not where the real car's are
def placed(car, z):
    line = getattr(car, "long", None)
    if not line:
        return z
    a = max(0, min(len(line) - 2, sum(z > p for p, _ in line) - 1))
    (p, u), (q, v) = line[a], line[a + 1]
    return round(u + (v - u) * (z - p) / (q - p), 3)


def fitted(car, view, points):
    tall = getattr(car, "tall", (1.0, 0.0))
    if view == "side":
        return [(placed(car, z), y * tall[0] + tall[1]) for z, y in points]
    if view == "top":
        return [(x, placed(car, z)) for x, z in points]
    return points


def shape(k, car, far):
    body = Traced(k, car, far)
    body.skin()
    body.arches()
    if getattr(car, "open_at", None):
        body.tub(car.open_at[0], car.open_at[1])
    for view, points, mat, *more in car.cuts:
        kw = dict(more[0]) if more else {}
        points = fitted(car, view, points)
        frame, r = kw.pop("frame", None), kw.pop("round", 0 if far else 0.018)
        kw.pop("near", None)
        if kw.get("half"):
            half = kw.pop("half")
            points = points + [(-x, y) for x, y in reversed(points) if x > 1e-4]
            whole = lambda pts, m: body.cut(view, pts, m, **kw)
        else:
            whole = lambda pts, m: body.both(view, pts, m, **kw)
        if r:
            points = rounded(points, r) if far else eased(points, r, steps=3 if getattr(car, "fine", False) else 2)
        if far:
            mat = "glass_far" if mat == "glass" else None if mat in LIT or mat == "indicator" else mat
            whole(points, mat)
        elif frame:
            whole(points, frame[1])
            whole(inset(points, frame[0]), mat)
        else:
            whole(points, mat)
    body.emit("body_far" if far else "body")
    if not far:
        body.lips()
    return body


def build(car):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = CarKit(seed=47, colours={"paint": car.paint})
    spin = (car.track, car.tyre, car.axles[0])
    k.begin("wheel", spin)
    wheel(k, spin, car.tyre, car.rim, car.width, car.spokes, car.broad, getattr(car, "face", "rim"), getattr(car, "pairs", False), 28 if getattr(car, "fine", False) else 22)
    k.begin("wheel_far", spin)
    far_wheel(k, spin, car.tyre, car.rim, car.width)

    for far in (False, True):
        k.begin("body_far" if far else "body")
        body = shape(k, car, far)
        if not far and getattr(car, "seats", None):
            body.cabin(**car.seats)
        if getattr(car, "cockpit", None):
            cockpit(k, car, far)
        for view, points, width, mat, *more in car.lines:
            kw = dict(more[0]) if more else {}
            if far and not kw.pop("far", False):
                continue
            kw.pop("far", None)
            points = fitted(car, view, points)
            if not far and len(points) > 2:
                points = eased(points, 0.03, closed=False)
            body.line(view, points, width, mat, step=0.3 if far else 0.13, **kw)
        car.details(k, body, far)

    body.glaze()
    path = os.path.join(OUT, f"{car.name}.glb")
    joined = k.finish(path, alone=("wheel", "wheel_far"), far=("body_far", "wheel_far"), unit=0.001, thin=getattr(car, "thin", 0.0019))
    blend(path, {})
    counts = {name: k.triangles([obj]) for name, obj in joined.items()}
    lit = sum(n for name, n in counts.items() if name not in ("body", "wheel", "body_far", "wheel_far"))
    near = counts["body"] + 4 * counts["wheel"] + lit
    box = [max(v[i] for m in ("body",) for v in joined[m].bound_box) - min(v[i] for m in ("body",) for v in joined[m].bound_box) for i in range(3)]
    print(f"CAR {car.name}: {near} near, {counts['body_far'] + 4 * counts['wheel_far'] + lit} far, {os.path.getsize(path)} bytes, length {box[1]:.3f} width with mirrors {box[0]:.3f} height {box[2]:.3f}")
    look(k, car, joined)
    budget = FINE_BUDGET if getattr(car, "fine", False) else BUDGET
    if near > budget:
        print(f"{path}: {near} triangles as drawn is over the budget of {budget}")
        return False
    return True
