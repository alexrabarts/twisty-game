# What the halt at Innertkirchen is about, for a lens close to it: the nodes of assets/places/lunch.glb (js/world/sights.js
# places them) and of served.glb (js/world/stopfilm.js does). From the owner's photos, as things and postures only, nobody's likeness.
#   cat      ginger and white, on its feet, its tail up; its face toward -z
#   hand     a right hand round the handle of a mug: the handle's bar stands 0.3 m over the origin, the mug to its -x, the eye at +z
#   kneeler  a rider who crouches at a fallen bike and reaches for it, helmet on
#   glove    a glove that was put down, its back up, its fingers toward -z
#   helmet   a full-face helmet on its rim;  diner, diner_red  guests on a chair, their arms on the table before them
#   jacket   a riding jacket thrown over a tank: made by letting it fall onto one; the bike's front toward +z
#
#   BLENDER_USER_RESOURCES=<profile with MPFB> blender --background --factory-startup --python tools/blender/lunch.py
#
# TWISTY_PREVIEW=<directory> for a render of each, ONLY=<node,...> to make some of them (with the preview, and no file),
# UNDER=1 with the bike under the jacket.
# Beside the file goes lunch-rig.json, as rest.py's.
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
from mathutils import Matrix, Vector

import common
import figure as fig
import rest
from figure import B, G
from finds import ball, previews
from village_kit import Shape, finish, hexc, mix, scale, weld

SEED = 2022
BUDGET = 9000
GINGER, CREAM, WHITE, PINK = (hexc(c) for c in (0xC08A55, 0xDDBE97, 0xEDE8DF, 0xC98F86))
SKIN = hexc(0xC08F74)


def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def melted(parts, fine, target):
    """The skin over balls that melt together, `parts` [(x, y, z, rx, ry, rz)], in the file's own frame."""
    data = bpy.data.metaballs.new("melt")
    data.resolution = data.render_resolution = fine
    data.threshold = 0.12
    for x, y, z, rx, ry, rz in parts:
        e = data.elements.new(type="ELLIPSOID")
        most = max(rx, ry, rz) * 1.28
        e.co, e.radius, e.stiffness = (x, y, z), most, 6.0
        e.size_x, e.size_y, e.size_z = rx * 1.28 / most, ry * 1.28 / most, rz * 1.28 / most
    o = bpy.data.objects.new("melt", data)
    bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    body = bpy.data.objects.new("melt_skin", mesh)
    bpy.context.scene.collection.objects.link(body)
    mesh.calc_loop_triangles()
    even = body.modifiers.new("even", "SMOOTH")
    even.factor, even.iterations = 0.5, 3
    cut = body.modifiers.new("cut", "DECIMATE")
    cut.ratio = min(1.0, target / max(1, len(mesh.loop_triangles)))
    bpy.context.view_layer.update()
    done = body.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    done.calc_loop_triangles()
    out = [([Vector(done.vertices[v].co) for v in t.vertices], Vector(t.normal)) for t in done.loop_triangles]
    bpy.data.objects.remove(body)
    return out


def chain(points, n=6):
    """Balls along (x, y, z, r) points."""
    out = []
    for a, b in zip(points, points[1:]):
        for k in range(n):
            t = k / n
            out.append(tuple(a[i] + (b[i] - a[i]) * t for i in range(3)) + (a[3] + (b[3] - a[3]) * t,) * 3)
    return out + [points[-1][:3] + (points[-1][3],) * 3]


def cat():
    sh = Shape("cat", SEED)
    sh.rounded = True
    parts = [
        # (the chest, the barrel, the haunch)
        (0, 0.198, -0.105, 0.05, 0.062, 0.06), (0, 0.205, -0.03, 0.053, 0.058, 0.07), (0, 0.205, 0.05, 0.055, 0.06, 0.07), (0, 0.21, 0.125, 0.052, 0.058, 0.055),
        # (the neck; the skull, broad over the eyes, the cheeks, the short muzzle and the chin)
        (0, 0.238, -0.145, 0.04, 0.044, 0.04), (0, 0.262, -0.172, 0.036, 0.038, 0.036), (0, 0.292, -0.2, 0.043, 0.036, 0.042),
        (0.017, 0.276, -0.222, 0.024, 0.02, 0.02), (-0.017, 0.276, -0.222, 0.024, 0.02, 0.02),
        (0.0085, 0.2685, -0.2405, 0.0125, 0.0105, 0.012), (-0.0085, 0.2685, -0.2405, 0.0125, 0.0105, 0.012), (0, 0.283, -0.236, 0.0085, 0.013, 0.012), (0, 0.258, -0.233, 0.0115, 0.0085, 0.011),
    ]
    for s in (1, -1):
        step = 0.028 if s > 0 else -0.01
        parts += [(0.033 * s, 0.185, -0.105, 0.024, 0.045, 0.034), (0.034 * s, 0.185, 0.12, 0.03, 0.05, 0.046)]
        parts += chain([(0.033 * s, 0.155, -0.108, 0.0225), (0.032 * s, 0.085, -0.108 - step * 0.6, 0.0155), (0.031 * s, 0.03, -0.112 - step, 0.0145)])
        parts += [(0.031 * s, 0.014, -0.126 - step, 0.0185, 0.0135, 0.024)]
        parts += chain([(0.037 * s, 0.15, 0.115, 0.031), (0.037 * s, 0.1, 0.095, 0.022), (0.036 * s, 0.068, 0.145, 0.0145), (0.035 * s, 0.028, 0.132, 0.0135)])
        parts += [(0.035 * s, 0.014, 0.118, 0.018, 0.0135, 0.025)]
    tail = [(0, 0.235, 0.165, 0.019), (0, 0.275, 0.205, 0.0175), (0.006, 0.335, 0.222, 0.0165), (0.02, 0.395, 0.215, 0.0155), (0.045, 0.437, 0.192, 0.014), (0.07, 0.45, 0.165, 0.011)]

    def coat(p):
        rough = math.sin(p.x * 61 + p.y * 47) * math.sin(p.z * 53 - p.y * 31) * 0.012
        x, y, z = abs(p.x), p.y + rough, p.z
        if z < -0.158 and p.y > 0.245:
            # (white up between the eyes and round the mouth, the ginger over each eye and the crown)
            blaze = 0.0055 + 0.03 * smooth(0.306, 0.272, p.y) + 0.006 * smooth(0.3, 0.33, p.y)
            cap = smooth(blaze, blaze + 0.006, x + rough * 0.3) * smooth(0.268, 0.28, p.y)
            line = smooth(0.4, 0.9, math.sin(x * 420 + 1)) * smooth(0.302, 0.315, p.y) * 0.35
            return mix(WHITE, mix(mix(CREAM, GINGER, 0.65), GINGER, line), cap)
        patch = max(smooth(0.205, 0.235, y) * smooth(-0.15, -0.11, z) , smooth(0.155, 0.19, y) * smooth(0.055, 0.085, z))
        band = 0.5 + 0.5 * math.sin(z * 190 + math.sin(y * 60) * 1.2)
        return mix(WHITE, mix(mix(CREAM, GINGER, 0.6), GINGER, band * 0.7), patch)

    body = melted(parts, 0.0052, 6200)
    for tri, n in body:
        sh.face(tri, [coat(p) for p in tri], n)

    def face_at(x, y):
        """The face's own surface there: the eyes and the nose lie in it, wherever the balls melted to."""
        return min(p.z for tri, _ in body for p in tri if math.hypot(p.x - x, p.y - y) < 0.006)
    for tri, n in melted(chain(tail, 9), 0.006, 620):
        sh.face(tri, [mix(mix(CREAM, GINGER, 0.6), GINGER, 0.5 + 0.5 * math.sin(p.y * 130 + p.z * 60)) for p in tri], n)
    for s in (1, -1):
        # (an ear: a leaf bent to a cup that opens to the front, 1.6 mm thick, pink inside and its rim in the coat)
        base, tip = Vector((0.0275 * s, 0.309, -0.19)), Vector((0.0395 * s, 0.3555, -0.193))
        side, back = Vector((0.0188, -0.008 * s, -0.003)), Vector((-0.1 * s, 0.0, 1.0)).normalized()
        n, rows = 12, 9

        def leaf(u, t, off):
            wide = (1 - t ** 1.7) ** 0.8 if t < 1 else 0.0
            return base.lerp(tip, t) + side * (u * wide) + back * (0.0135 * (1 - u * u) * (1 - 0.75 * t) * wide + off)

        for off, inner in ((0.0, True), (0.0016, False)):
            for a in range(rows):
                for k in range(n):
                    spots = [(2 * k / n - 1, a / rows), (2 * k / n + 2 / n - 1, a / rows), (2 * k / n + 2 / n - 1, (a + 1) / rows), (2 * k / n - 1, (a + 1) / rows)]
                    quad, tone = [leaf(u, t, off) for u, t in spots], [mix(mix(PINK, WHITE, 0.2), mix(CREAM, GINGER, 0.6), smooth(0.55, 0.9, max(abs(u), t))) if inner else mix(CREAM, GINGER, 0.6) for u, t in spots]
                    keep = [q for q in range(4) if (quad[q] - quad[q - 1]).length > 1e-6]
                    if len(keep) > 2:
                        sh.face([quad[q] for q in keep], [tone[q] for q in keep], back * (-1 if inner else 1))
        for u in (-1, 1):
            for a in range(rows):
                sh.face([leaf(u, a / rows, 0), leaf(u, (a + 1) / rows, 0), leaf(u, (a + 1) / rows, 0.0016), leaf(u, a / rows, 0.0016)], mix(CREAM, GINGER, 0.6), side * u)
        # (the eye lies in the skull: the amber ball, its dark slit and lid)
        eye = Vector((0.0185 * s, 0.293, face_at(0.0185 * s, 0.293) + 0.0056))
        ball(sh, eye, 0.0088, hexc(0xA9A04C), rows=10, sides=16, squash=(1, 0.95, 0.8), vary=0)
        ball(sh, eye + Vector((0.0012 * s, 0, -0.0056)), 0.0052, hexc(0x0B0A08), rows=8, sides=12, squash=(0.55, 1.1, 0.5), vary=0)
        ball(sh, eye + Vector((0.0028 * s, 0.0032, -0.0074)), 0.0011, hexc(0xFFFFFF), rows=4, sides=8, vary=0)
    tip = face_at(0, 0.2775)
    ball(sh, (0, 0.2775, tip + 0.0018), 0.0062, PINK, rows=8, sides=12, squash=(1, 0.66, 0.6), vary=0)
    sh.tube((0, 0.2745, tip - 0.0004), (0, 0.2695, face_at(0, 0.2695) - 0.0002), 0.0006, 0.0006, hexc(0x8A5F58), sides=5)
    return sh


def skin_of(bones, pose, grow=0.0, rounds=0, detail=0):
    """The body's own skin where its main bone is one of `bones`, posed: [(corners, normal, {bone: share}, at rest)]."""
    human, rig = fig.body(**rest.MAN)
    groups, names = {g.index: g.name for g in human.vertex_groups}, {b.name for b in rig.data.bones}
    bm = bmesh.new()
    bm.from_mesh(human.data)
    deform = bm.verts.layers.deform.active
    main = lambda v: max(((w, groups[g]) for g, w in v[deform].items() if groups[g] in names), default=(0, "pelvis"))[1]
    drop = [f for f in bm.faces if not all(main(v) in bones for v in f.verts)]
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    for _ in range(rounds):
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.normal_update()
    for v, n in [(v, v.normal.copy()) for v in bm.verts]:
        v.co += n * grow
    mesh = bpy.data.meshes.new("part")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("part", mesh)
    bpy.context.scene.collection.objects.link(obj)
    for g in human.vertex_groups:
        obj.vertex_groups.new(name=g.name)
    bend = obj.modifiers.new("pose", "ARMATURE")
    bend.object = rig
    if detail:
        more = obj.modifiers.new("more", "SUBSURF")
        more.levels = more.render_levels = detail
        fewer = obj.modifiers.new("fewer", "DECIMATE")
        fewer.ratio = 0.5
    p = fig.Pose(rig)
    origin = pose(p)
    bpy.context.view_layer.update()
    got = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    got.calc_loop_triangles()
    at = [origin(obj.matrix_world @ v.co) for v in got.vertices]
    weight = [max(((g.weight, obj.vertex_groups[g.group].name) for g in v.groups if obj.vertex_groups[g.group].name in names), default=(0, ""))[1] for v in got.vertices]
    out = []
    for t in got.loop_triangles:
        tri = [at[i] for i in t.vertices]
        n = (tri[1] - tri[0]).cross(tri[2] - tri[0])
        if n.length > 1e-10:
            out.append((tri, n, [weight[i] for i in t.vertices]))
    spots = {b: (origin(p.head(b)), origin(p.tail(b))) for b in names}
    for o in (obj, human, rig):
        bpy.data.objects.remove(o, do_unlink=True)
    return out, spots


HAND = lambda q: {f"hand_{q}", *(f"{f}_0{k}_{q}" for f in (*rest.FINGERS, "thumb") for k in (1, 2, 3))}


def flesh(tri, bones, spots, q):
    """Skin, redder at the knuckles and the fingers' ends."""
    out = []
    for p, b in zip(tri, bones):
        red = 0.0
        for f in (*rest.FINGERS, "thumb"):
            for k in (2, 3):
                red = max(red, 0.5 * math.exp(-((p - spots[f"{f}_0{k}_{q}"][0]).length / 0.009) ** 2))
            red = max(red, 0.75 * math.exp(-((p - spots[f"{f}_03_{q}"][1]).length / 0.014) ** 2))
        out.append(mix(SKIN, hexc(0xC6705C), red * 0.75))
    return out


def hand():
    """Round the bar of a handle 0.1 m high: the fingers go round its far side and come back, the thumb lies on top."""
    sh = Shape("hand", SEED + 1)
    sh.rounded = True
    grip = Vector((-0.14, 1.3, 0.42))

    def pose(p):
        # (the figure looks along +z, its right hand to its -x: the file's frame is that turned round)
        wrist = grip + Vector((-0.052, -0.05, -0.082))
        p.reach("upperarm_r", "lowerarm_r", "hand_r", B(wrist), B((-0.5, -1, -0.3)))
        p.aim("hand_r", B(grip + Vector((-0.032, 0.008, 0.012))), "middle_01_r")
        along = (p.head("middle_01_r") - p.head("hand_r")).normalized()
        across = p.head("pinky_01_r") - p.head("index_01_r")
        across = (across - along * across.dot(along)).normalized()
        want = B((0.0, -1, 0.1))
        want = (want - along * want.dot(along)).normalized()
        p.turn("hand_r", along, math.atan2(across.cross(want).dot(along), across.dot(want)))
        # Each finger bent round the bar: along (forward), in (to the mug) and back
        for i, f in enumerate(rest.FINGERS):
            axis = (p.head("pinky_01_r") - p.head("index_01_r")).normalized()
            for k, a in ((1, 52 + 4 * i), (2, 82), (3, 44)):
                p.turn(f"{f}_0{k}_r", axis, math.radians(-a))
        for k, to in ((1, (-0.02, 0.05, -0.022)), (2, (-0.002, 0.063, 0.004)), (3, (0.02, 0.062, 0.026))):
            b = f"thumb_0{k}_r"
            p.aim(b, B(grip + Vector(to)), f"thumb_0{k + 1}_r" if k < 3 else None)
        return lambda v: (lambda g: Vector((-(g.x - grip.x), g.y - grip.y + 0.3, -(g.z - grip.z))))(G(v))

    out, spots = skin_of(HAND("r") | {"lowerarm_r"}, pose, detail=1)
    wrist, elbow = spots["hand_r"][0], spots["lowerarm_r"][0]
    down = (elbow - wrist).normalized()
    for tri, n, bones in out:
        if min((p - wrist).dot(down) for p in tri) > 0.09:
            continue
        sh.face(tri, flesh(tri, bones, spots, "r"), n)
    # The cuff of a riding jacket: cloth in two soft folds, its mouth turned in
    side = down.cross(Vector((0, 1, 0))).normalized()
    up = side.cross(down)
    rings, tone = [], hexc(0x1D1E21)
    for t, r in ((0.062, 0.031), (0.058, 0.04), (0.066, 0.044), (0.09, 0.045), (0.12, 0.05), (0.15, 0.052), (0.2, 0.057), (0.27, 0.06)):
        rings.append([wrist + down * t + (side * math.cos(a) * 1.12 + up * math.sin(a)) * r * (1 + 0.05 * math.sin(3 * a + t * 60)) for a in (2 * math.pi * k / 26 for k in range(26))])
    for a, b in zip(rings, rings[1:]):
        for k in range(26):
            quad = [a[k], a[(k + 1) % 26], b[(k + 1) % 26], b[k]]
            mid = sum(quad, Vector()) / 4
            sh.face(quad, sh.jitter(tone, 0.06), mid - (wrist + down * (mid - wrist).dot(down)))
    return sh


def glove():
    """The hand's own shape in thick leather, flat on the ground, its fingers a little bent, a wide cuff."""
    sh = Shape("glove", SEED + 2)
    sh.rounded = True
    at = Vector((-0.2, 1.1, 0.4))

    def pose(p):
        p.reach("upperarm_r", "lowerarm_r", "hand_r", B(at), B((-1, -1, -0.4)))
        p.aim("lowerarm_r", B(at), "hand_r")
        p.aim("hand_r", B(at + Vector((0, 0, 0.1))), "middle_01_r")
        along, across = B((0, 0, 1)), p.head("index_01_r") - p.head("pinky_01_r")
        across = (across - along * across.dot(along)).normalized()
        p.turn("hand_r", along, math.atan2(across.cross(B((1, 0, 0))).dot(along), across.dot(B((1, 0, 0)))))
        axis = (p.head("pinky_01_r") - p.head("index_01_r")).normalized()
        for i, f in enumerate(rest.FINGERS):
            for k, a in ((1, 3 + 2 * i), (2, 13 + 3 * i), (3, 9)):
                p.turn(f"{f}_0{k}_r", axis, math.radians(-a))
        return lambda v: (lambda g: Vector((-(g.x - at.x), g.y - at.y, -(g.z - at.z))))(G(v))

    out, spots = skin_of(HAND("r"), pose, grow=0.0042, rounds=1)
    low = min(p.y for tri, _, _ in out for p in tri)
    lift = Vector((0, -low + 0.001, 0))
    leather = hexc(0x1B1C1E)
    knuckles = [(spots[f"{f}_01_r"][0] + lift) for f in rest.FINGERS]
    for tri, n, bones in out:
        tri = [p + lift for p in tri]
        mid = sum(tri, Vector()) / 3
        hard = min((mid - k).length for k in knuckles) < 0.014 and mid.y > knuckles[0].y
        sh.face(tri, hexc(0x2A2C2F) if hard else sh.jitter(leather, 0.08), n)
    wrist = spots["hand_r"][0] + lift
    rings = []
    for t, w, h in ((-0.02, 0.036, 0.026), (0.02, 0.04, 0.027), (0.05, 0.05, 0.029), (0.11, 0.058, 0.03), (0.113, 0.053, 0.025), (0.06, 0.045, 0.022)):
        rings.append([Vector((wrist.x + math.cos(a) * w, max(0.001, h * 0.98 + math.sin(a) * h), wrist.z + t)) for a in (2 * math.pi * k / 20 for k in range(20))])
    for i, (a, b) in enumerate(zip(rings, rings[1:])):
        for k in range(20):
            quad = [a[k], a[(k + 1) % 20], b[(k + 1) % 20], b[k]]
            mid = sum(quad, Vector()) / 4
            out_ = mid - Vector((wrist.x, 0.028, mid.z))
            sh.face(quad, scale(leather, 0.5 if i > 3 else 1.25 if i == 1 else 1.0), -out_ if i > 3 else out_)
    return sh


def helm(sh, at, facing, lift, shell, trim, glass):
    """A full-face helmet of 0.27 m: an egg with a chin bar, a dark eye port, a rubber rim, a vent on the brow. `facing` the
    way it looks, `lift` its up."""
    f, u = Vector(facing).normalized(), Vector(lift)
    u = (u - f * u.dot(f)).normalized()
    s = u.cross(f)
    at, rows, sides = Vector(at), 26, 40

    def p(i, k, off=0.0):
        a, b = math.pi * i / rows, 2 * math.pi * k / sides
        x, y, z = math.sin(a) * math.sin(b), math.cos(a), math.sin(a) * math.cos(b)
        front, low = max(0.0, z), max(0.0, -y)
        r = 0.134 * (1 + 0.1 * abs(z) + 0.16 * front ** 3 * smooth(0.05, 0.5, low) - 0.02 * abs(x))
        y_ = max(y, -0.78) * (1.0 if y > -0.78 else 1.0)
        return at + (s * x * 0.94 + u * y_ * 1.02 + f * z) * (r + off)

    def part(i, k):
        a, b = math.pi * (i + 0.5) / rows, 2 * math.pi * (k + 0.5) / sides
        y, turn = math.cos(a), abs((b + math.pi) % (2 * math.pi) - math.pi)
        if -0.36 < y < 0.34 and turn < 1.28 - 0.35 * max(0, -y):
            return "glass"
        if -0.44 < y < 0.42 and turn < 1.36 - 0.35 * max(0, -y):
            return "rim"
        if y < -0.7:
            return "rim"
        if 0.62 < y < 0.74 and turn < 0.35:
            return "rim"
        return "trim" if (turn > 1.5 and -0.3 < y < 0.15) or (y < -0.44 and turn < 0.7) else "shell"

    tone = {"glass": glass, "rim": hexc(0x0D0E10), "trim": trim, "shell": shell}
    for i in range(rows):
        for k in range(sides):
            which = part(i, k)
            off = {"glass": -0.003, "rim": -0.0015}.get(which, 0.0)
            quad = [p(i, k, off), p(i, k + 1, off), p(i + 1, k + 1, off), p(i + 1, k, off)]
            if i == 0:
                quad = quad[1:]
            elif i == rows - 1:
                quad = quad[:3]
            quad = [q for n, q in enumerate(quad) if (q - quad[n - 1]).length > 1e-6]
            if len(quad) > 2:
                mid = sum(quad, Vector()) / len(quad)
                sh.face(quad, tone[which], mid - at)


def kneeler():
    GREY, DARK, LEG = hexc(0xA9ACB0), hexc(0x2C2527), hexc(0x202225)
    spot = {}

    def jacket(co):
        # (at rest: the arms out to the sides; light over the chest and the upper back, dark along the arms and the waist)
        x = abs(co.x)
        if x > 0.235:
            return DARK
        return GREY if co.z > 1.17 else DARK if co.z > 1.1 else scale(GREY, 0.92)

    def pose(p):
        rest.legs(p, (0.2, 0.085, 0.1), (-0.17, 0.085, -0.1), (0.0, 0.43, -0.2), lean=38)
        rest.nod(p, 26, -6, 6)
        rest.arm(p, "l", (0.25, 0.4, 0.5), (1, 0.3, -0.5), (-0.1, -0.5, 1), curl=34)
        rest.arm(p, "r", (-0.17, 0.43, 0.52), (-1, 0.3, -0.5), (0.1, -0.5, 1), curl=34)
        head, top = p.head("head"), p.tail("head")
        spot["up"] = G(top - head)
        spot["at"] = G((head + top) / 2)

    sh = rest.dressed("kneeler", SEED + 3, rest.MAN, dict(shirt=jacket, trousers=LEG, skin=SKIN, hair=LEG, shoes=hexc(0x141517)), 1.93, pose, dict(rest.SHARE, shirt=1500, trousers=1000, skin=900, shoes=420))
    turned = lambda v: Vector((-v.x, v.y, -v.z))
    up = turned(spot["up"]).normalized()
    front = Vector((0, 0, -1))
    at = turned(spot["at"]) + up * 0.025
    before = len(sh.verts)
    helm(sh, at, front - up * front.dot(up), up, hexc(0x26313B), hexc(0x8EA0AA), hexc(0x0A0C0F))
    # (a fall moves the helmet with the head)
    neck = rest.JOINTS.index("neck")
    rest.RIGS["kneeler"]["skin"] = [row for row in rest.RIGS["kneeler"]["skin"] if (row[0] - at).length > 0.15 or row[1][0][1] != neck] + [(v.copy(), [(1, neck)]) for v in sh.verts[before:]]
    return sh


def helmet():
    """On its rim, looking along -z: silver over black."""
    sh = Shape("helmet", SEED + 5)
    sh.rounded = True
    helm(sh, (0, 0.118, 0), (0, 0, -1), (0, 1, 0), hexc(0xB9BCBE), hexc(0x1B1C1F), hexc(0x0A0C0F))
    return sh


def diner(name, seed, build, shirt, hair, turn):
    """Somebody at a table, the chair's middle on the origin, the table before them (toward -z), both forearms on it."""
    def pose(p):
        rest.legs(p, (0.13, 0.085, 0.34), (-0.12, 0.085, 0.28), (0, 0.51, -0.05), lean=4)
        rest.nod(p, 12, 10, turn)
        rest.arm(p, "l", (0.13, 0.8, 0.44), (1, -0.5, -0.5), (-0.6, -0.05, 0.6), curl=26)
        rest.arm(p, "r", (-0.17, 0.8, 0.42), (-1, -0.5, -0.5), (0.5, -0.05, 0.7), curl=30)
    return rest.dressed(name, seed, build, dict(shirt=hexc(shirt), trousers=hexc(0x22252B), skin=SKIN, hair=hexc(hair), shoes=hexc(0x17181A)), 0.72, pose)


def jacket():
    """A jacket let fall onto a bike's tank and seat (cut flat, in its real size)."""
    sh = Shape("jacket", SEED + 4)
    sh.rounded = True
    path = os.path.join(common.ASSETS, "bikes", "detail", "bike10_tiger900.glb")
    bpy.ops.import_scene.gltf(filepath=path)
    parts = [o for o in bpy.context.selected_objects if o.type == "MESH" and o.name.split(".")[0] in ("body", "seat") and o.name.endswith(("body", "seat"))]
    bpy.ops.object.select_all(action="DESELECT")
    print("bike parts", [(o.name, len(o.data.polygons)) for o in parts])
    solid = []
    for o in parts:
        low = o.copy()
        low.data = o.data.copy()
        low.parent = None
        # (in metres: a grid laid over the file's own small units would fill the memory)
        low.data.transform(o.matrix_world)
        low.matrix_world = Matrix()
        bpy.context.scene.collection.objects.link(low)
        solid.append(low)
    bpy.context.view_layer.objects.active = solid[0]
    for o in solid:
        o.select_set(True)
    bpy.ops.object.join()
    tank = solid[0]
    size = max(tank.dimensions)
    print("bike parts span", round(size, 2))
    if not 0.8 < size < 3:
        raise SystemExit(f"the bike's body spans {size} m")
    shell = tank.modifiers.new("shell", "REMESH")
    shell.mode, shell.voxel_size = "VOXEL", 0.018
    tank.modifiers.new("hit", "COLLISION")
    tank.collision.thickness_outer = 0.006
    tank.collision.cloth_friction = 80
    # Its cut, flat: the body 0.64 m wide with sloped shoulders, a stand-up collar, a sleeve down each side
    STEP, half, hem, top = 0.0145, 0.32, -0.36, 0.33
    arm = Vector((math.cos(math.radians(-52)), math.sin(math.radians(-52))))

    def within(x, y):
        x = abs(x)
        if x < 0.095 and top - 0.02 <= y < top + 0.055:
            return "collar"
        if hem < y < top - max(0, x - 0.08) * 0.34 and x < half - 0.03 * smooth(0.0, -0.3, y):
            return "body"
        q = Vector((x - 0.245, y - 0.17))
        along, off = q.dot(arm), q.x * -arm.y + q.y * arm.x
        return "sleeve" if 0 < along < 0.58 and abs(off) < 0.105 - 0.035 * along / 0.58 else None

    n = int(0.8 / STEP)
    spot = -0.1
    grid, points, faces, kinds = {}, [], [], []
    for i in range(-n, n + 1):
        for k in range(-n, n + 1):
            x, y = i * STEP, k * STEP
            if within(x, y):
                grid[i, k] = len(points)
                points.append((x, y))
                kinds.append(within(x, y))
    for (i, k), v in grid.items():
        quad = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
        if all(q in grid for q in quad):
            faces.append([grid[q] for q in quad])
    # (the outline's stairs, drawn even along the rim)
    count, rim = {}, {}
    for f in faces:
        for a, b in zip(f, f[1:] + f[:1]):
            count[min(a, b), max(a, b)] = count.get((min(a, b), max(a, b)), 0) + 1
    for (a, b), c in count.items():
        if c == 1:
            rim.setdefault(a, []).append(b)
            rim.setdefault(b, []).append(a)
    for _ in range(5):
        points = [tuple((points[v][c] + sum(points[o][c] for o in rim[v]) / len(rim[v])) / 2 for c in (0, 1)) if v in rim else points[v] for v in range(len(points))]
    turn = math.radians(-60)
    laid = [Vector((x * math.cos(turn) - y * math.sin(turn), spot + x * math.sin(turn) + y * math.cos(turn), 0)) for x, y in points]
    bpy.context.view_layer.update()
    high = max(v.co.z for v in tank.data.vertices if abs(v.co.x) < 0.3 and abs(v.co.y - spot) < 0.2)
    mesh = bpy.data.meshes.new("cloth")
    mesh.from_pydata([(p.x, p.y, high + 0.03 + 0.004 * math.sin(p.x * 23) * math.sin(p.y * 19)) for p in laid], [], faces)
    tone = mesh.color_attributes.new("tone", "FLOAT_COLOR", "POINT")
    RED, BLACK, GREY = hexc(0xA81D20), hexc(0x191A1C), hexc(0x5A5D60)
    for i, ((x, y), kind) in enumerate(zip(points, kinds)):
        along = Vector((abs(x) - 0.245, y - 0.17)).dot(arm)
        # (how far over the seam, soft over a cell, so that no stairs show)
        past = y - 0.02 if kind != "sleeve" else 0.2 - along
        line = 0.8 * max(0.0, 1 - abs(past + 0.014) / 0.014) if kind != "sleeve" else 0
        tone.data[i].color = (*mix(mix(BLACK, RED, smooth(-0.008, 0.008, past) if kind != "collar" else 0), GREY, line), 1)
    edit = bmesh.new()
    edit.from_mesh(mesh)
    bmesh.ops.delete(edit, geom=[v for v in edit.verts if not v.link_faces], context="VERTS")
    edit.to_mesh(mesh)
    edit.free()
    cloth = bpy.data.objects.new("cloth", mesh)
    bpy.context.scene.collection.objects.link(cloth)
    sim = cloth.modifiers.new("cloth", "CLOTH")
    st = sim.settings
    # (riding textile is stiff: a few broad folds, no creases)
    st.quality, st.mass, st.air_damping = 10, 0.3, 2
    st.tension_stiffness = st.compression_stiffness = 60
    st.shear_stiffness, st.bending_stiffness = 30, 4
    st.bending_damping = 5
    sim.collision_settings.use_self_collision = True
    sim.collision_settings.self_distance_min = 0.005
    sim.collision_settings.distance_min = 0.004
    sim.collision_settings.collision_quality = 3
    scene = bpy.context.scene
    scene.frame_end = 70
    sim.point_cache.frame_end = 70
    for k in range(1, 71):
        scene.frame_set(k)
    thick = cloth.modifiers.new("thick", "SOLIDIFY")
    thick.thickness, thick.offset, thick.use_rim, thick.use_rim_only = 0.016, -1, True, True
    even = cloth.modifiers.new("even", "SMOOTH")
    even.factor, even.iterations = 0.5, 4
    got = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get())
    done = got.to_mesh()
    done.calc_loop_triangles()
    paint = done.color_attributes["tone"]
    shade = lambda t: [tuple(paint.data[i].color[:3]) for i in t.vertices]
    at = [G(v.co) for v in done.vertices]
    for t in done.loop_triangles:
        tri = [at[i] for i in t.vertices]
        n = (tri[1] - tri[0]).cross(tri[2] - tri[0])
        if n.length > 1e-9:
            sh.face(tri, shade(t), n)
    got.to_mesh_clear()
    box = [(min(p[i] for p in at), max(p[i] for p in at)) for i in range(3)]
    if os.environ.get("UNDER"):
        # (for the picture only)
        tank.data.calc_loop_triangles()
        for t in tank.data.loop_triangles:
            tri = [G(tank.data.vertices[i].co) for i in t.vertices]
            n = (tri[1] - tri[0]).cross(tri[2] - tri[0])
            if n.length > 1e-10:
                sh.face(tri, hexc(0x9AA0A6), n)
    print("jacket lies within", [[round(v, 2) for v in b] for b in box])
    return sh


# (what every ride sees there, and what only the film holds before its lens)
FILES = {"lunch.glb": ("cat", "glove", "kneeler"), "served.glb": ("hand", "jacket", "helmet", "diner", "diner_red")}
MAKERS = {"cat": cat, "hand": hand, "glove": glove, "kneeler": kneeler, "jacket": jacket, "helmet": helmet,
          "diner": lambda: diner("diner", SEED + 6, rest.MAN, 0x17191D, 0x2A211B, 14), "diner_red": lambda: diner("diner_red", SEED + 7, rest.WOMAN, 0x9C2A26, 0x5B4630, -16)}
VIEWS = {"helmet": ((-0.35, 0.3, -0.6), (0, 0.13, 0)), "diner": ((-1.3, 1.3, -1.5), (0, 0.6, -0.1)), "diner_red": ((1.2, 1.3, 1.4), (0, 0.6, -0.1)), "cat": ((0.1, 0.5, -0.62), (0, 0.25, -0.15)), "hand": ((0.1, 0.42, 0.42), (0.02, 0.3, 0)), "glove": ((-0.25, 0.3, -0.3), (0, 0.02, 0)), "kneeler": ((-1.5, 1.1, -1.8), (0, 0.5, -0.1)), "jacket": ((-1.0, 1.75, -0.7), (0, 1.0, 0.12))}

if __name__ == "__main__":
    bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
    only = [n for n in os.environ.get("ONLY", "").split(",") if n]
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    for name, nodes in FILES.items():
        shapes = [MAKERS[n]() for n in nodes if not only or n in only]
        if not shapes:
            continue
        common.reset(SEED)
        path = os.path.join(preview if only else os.path.join(common.ASSETS, "places"), name)
        finish(path, shapes, SEED, BUDGET * (9 if os.environ.get("UNDER") else 1), reach=0.25, normals=True, unit=0.001 if name == "lunch.glb" else 0.0002)
        weld(path)
        if not only and name == "lunch.glb":
            rest.rigged(path)
        if preview:
            previews(preview, VIEWS)
