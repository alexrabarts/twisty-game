# The bronze flute player of Andermatt on the river's wall: a lean faun with curled hair and two small horns, seated with
# one knee up, one foot across the other on a pale stone, both hands up at a flute held level out to his right.
#
#   BLENDER_USER_RESOURCES=<profile with the MPFB add-on> blender --background --python tools/blender/piper.py
#
# The figure is MakeHuman's base body (CC0) posed, its hair and horns grown together with it in one skin, and cut down. The
# file keeps its normals, since the bronze is round: finds.py, whose wall he sits on, writes flat faces alone. His front is
# toward -z and the ground at y = 0, as there. Set TWISTY_PREVIEW=<directory> for renders.
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise

import common
import figure as fig
import finds
import village_kit as kit
from bike_kit import pack_colours, render
from figure import B, G
from village_kit import Shape, hexc, scale

SEED = 2027
SIZE = 0.8
TRIANGLES = 15000
V = Vector
# The hips over the slab he sits on (its top at y 1.0), in the figure's own axes: x to his left, z ahead
HIPS = V((0.0, 1.075, -0.27))


def figure():
    human, rig = fig.body(gender=1.0, age=0.5, muscle=0.72, weight=0.22, height=0.5, proportions=0.6)
    # (posed at a man's size about his hips, and made smaller at the end: the skeleton does not take a scale)
    big = lambda q: HIPS + (q - HIPS) / SIZE
    small = lambda b: B(HIPS) + (b - B(HIPS)) * SIZE
    p = fig.Pose(rig)
    middle = (p.head("thigh_l") + p.head("thigh_r")) / 2
    p.move("pelvis", B(HIPS) - middle)
    for name, a in (("pelvis", -14), ("spine_01", 10), ("spine_02", 10), ("spine_03", 8), ("neck_01", 4), ("head", -6)):
        p.turn(name, V((1, 0, 0)), math.radians(a))
    # The head a little over to the flute's side
    p.turn("head", V((0, 1, 0)), math.radians(-6))
    head, crown = p.head("head"), p.tail("head")
    up = (crown - head).normalized()
    ahead = V((0, -1, 0))
    ahead = (ahead - up * ahead.dot(up)).normalized()
    lips = G(small(head - up * 0.014 + ahead * 0.118))
    flute = (lips + V((0.055, 0.004, 0.012)), lips + V((-0.47, 0.012, 0.03)))
    along = (flute[1] - flute[0]).normalized()
    # Each hand stands up before the flute, its fingers over it
    for q, far, drop, pole in (("r", 0.37, 0.125, B((-1, -0.9, -0.2))), ("l", 0.15, 0.13, B((0.9, -0.8, 0.7)))):
        wrist = flute[0] + along * far + V((0.0 if q == "r" else 0.03, -drop, 0.035))
        p.reach(f"upperarm_{q}", f"lowerarm_{q}", f"hand_{q}", B(big(wrist)), pole)
        p.aim(f"hand_{q}", B(big(wrist) + V((-0.01, 0.1, 0.012))), f"middle_01_{q}")
        ahead = (p.head(f"middle_01_{q}") - p.head(f"hand_{q}")).normalized()
        across = p.head(f"pinky_01_{q}") - p.head(f"index_01_{q}")
        # (the row of knuckles lies along the flute, the first finger nearer his mouth)
        want = B(along)
        across, want = across - ahead * across.dot(ahead), want - ahead * want.dot(ahead)
        p.turn(f"hand_{q}", ahead, math.atan2(across.cross(want).dot(ahead), across.dot(want)))
        across = (p.head(f"pinky_01_{q}") - p.head(f"index_01_{q}")).normalized()
        palm = V((0, 1, 0))
        for k, finger in enumerate(("index", "middle", "ring", "pinky")):
            for joint, a in (("01", (14, 22, 10, 30)[k]), ("02", (34, 40, 26, 34)[k]), ("03", 18)):
                # (toward him: the side of the turn that takes a fingertip toward his face)
                name = f"{finger}_{joint}_{q}"
                tip = p.tail(name) - p.head(name)
                sign = 1 if across.cross(tip).dot(palm) > 0 else -1
                p.turn(name, across, math.radians(a) * sign)
    # His right leg lies out and down with its foot across, his left stands up behind it
    for q, ankle, pole, toe in (("r", V((-0.005, 0.93, 0.2)), B((-1.0, 0.35, 0.6)), V((0.15, -0.055, 0.1))),
                                ("l", V((0.125, 0.905, 0.1)), B((0.3, 1.0, 0.4)), V((-0.05, -0.06, 0.13)))):
        p.reach(f"thigh_{q}", f"calf_{q}", f"foot_{q}", B(big(ankle)), pole)
        p.aim(f"foot_{q}", B(big(ankle) + toe), f"ball_{q}")
    at = {name: G(small(p.head(name))) for name in ("head", "neck_01", "thigh_l", "calf_l", "calf_r", "foot_l", "foot_r")}
    bpy.context.view_layer.update()
    done = human.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = bpy.data.meshes.new_from_object(done)
    obj = bpy.data.objects.new("bronze", mesh)
    bpy.context.scene.collection.objects.link(obj)
    top = max(small(human.matrix_world @ v.co).z for v in mesh.vertices)
    print("figure", {k: tuple(round(c, 3) for c in v) for k, v in at.items()}, "top", round(top, 3), "lips", tuple(round(c, 3) for c in lips))
    for v in mesh.vertices:
        v.co = small(human.matrix_world @ v.co)
    head = small(head)
    for gone in (human, rig):
        bpy.data.objects.remove(gone)
    return obj, at, flute, (head, up, ahead_of(obj, head, up))


def ahead_of(obj, head, up):
    """Which way the face looks: ahead, square to the head's own up."""
    way = V((0, -1, 0))
    return (way - up * way.dot(up)).normalized()


def lump(at, r, squash=(1, 1, 1), turn=None):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=at)
    obj = bpy.context.object
    obj.scale = [r * s for s in squash]
    if turn is not None:
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = turn
    return obj


def rod(points, radii, sides=10):
    """A tapered rod as its own mesh (Blender's axes)."""
    part = fig.tube([G(p) for p in points], radii, sides)
    mesh = bpy.data.meshes.new("rod")
    mesh.from_pydata([B(v) for v in part.verts], [], part.tris)
    obj = bpy.data.objects.new("rod", mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def crown(obj, head, up, ahead):
    """Tight curls over the skull, and the horns out of them."""
    rng = random.Random(SEED)
    side = ahead.cross(up).normalized()
    points = [obj.matrix_world @ v.co for v in obj.data.vertices]
    normals = [(obj.matrix_world.to_3x3() @ v.normal).normalized() for v in obj.data.vertices]
    scalp, k = [], SIZE
    skull = head + up * 0.072 * k + ahead * 0.03 * k
    for p, n in zip(points, normals):
        d = p - skull
        h, f, s = d.dot(up) / k, d.dot(ahead) / k, abs(d.dot(side)) / k
        if d.length < 0.17 * k and n.dot(d) > 0 and h > -0.075 and (f < 0.01 and h > -0.07 or h > 0.055 or f < 0.03 and h > 0.0) and not (s > 0.066 and -0.06 < h < 0.01 and f > -0.035):
            scalp.append((p, n))
    parts, kept = [], []
    rng.shuffle(scalp)
    for p, n in scalp:
        if all((p - q).length > 0.0165 * k for q in kept):
            kept.append(p)
            parts.append(lump(p + n * rng.uniform(0.001, 0.007) * k, rng.uniform(0.0125, 0.0175) * k, (1, 1, 0.8), n.to_track_quat("Z", "Y")))
            if len(kept) >= 260:
                break
    for s in (-1, 1):
        root = skull + up * 0.072 * k + ahead * 0.056 * k + side * s * 0.046 * k
        tip = up * 0.9 + side * s * 0.3 + ahead * 0.25
        parts.append(rod([root, root + tip * 0.022 * k, root + tip * 0.044 * k + side * s * 0.004, root + tip * 0.062 * k - ahead * 0.004], [0.015 * k, 0.012 * k, 0.008 * k, 0.003 * k]))
        # A pointed ear
        ear = skull + side * s * 0.078 * k - up * 0.012 * k - ahead * 0.008 * k
        parts.append(rod([ear, ear + (up * 0.7 + side * s * 0.55 - ahead * 0.35) * 0.03 * k, ear + (up * 0.95 + side * s * 0.55 - ahead * 0.4) * 0.052 * k], [0.013 * k, 0.01 * k, 0.002 * k], 7))
    return parts


def skin(obj, parts):
    """One skin over the body and what grows on it, cut down to what the game draws."""
    common.select_only([obj, *parts])
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    obj.data.materials.clear()
    remesh = obj.modifiers.new("skin", "REMESH")
    remesh.mode, remesh.voxel_size = "VOXEL", 0.0042
    bpy.ops.object.modifier_apply(modifier="skin")
    smooth = obj.modifiers.new("soft", "SMOOTH")
    smooth.factor, smooth.iterations = 0.5, 2
    bpy.ops.object.modifier_apply(modifier="soft")
    # The maker's hand in the wax: long shallow strokes and a fine grain
    mesh = obj.data
    mesh.update()
    moved = [v.co + v.normal * (0.0011 * noise.noise(v.co * 45) + 0.0006 * noise.noise(v.co * 130)) for v in mesh.vertices]
    for v, at in zip(mesh.vertices, moved):
        v.co = at
    thin = obj.modifiers.new("thin", "DECIMATE")
    thin.ratio = TRIANGLES / sum(len(f.vertices) - 2 for f in mesh.polygons)
    bpy.ops.object.modifier_apply(modifier="thin")
    obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
    obj.data.update()
    return obj


def patina(obj, reach=0.3):
    """Dark in the hollows with green in them, rubbed bright on knees, hands and brow: the bronze's colours by its shape."""
    scene, mesh = bpy.context.scene, obj.data
    world = bpy.data.worlds.new("bronze-bake")
    world.light_settings.distance = reach
    scene.world = world
    scene.render.bake.target = "VERTEX_COLORS"
    layer = mesh.color_attributes.new("colour", "FLOAT_COLOR", "POINT")
    mesh.color_attributes.active_color = layer
    mesh.color_attributes.render_color_index = 0
    common.select_only([obj])
    bpy.ops.object.bake(type="AO")
    n = len(mesh.vertices)
    light = np.zeros(n * 4, dtype=np.float32)
    layer.data.foreach_get("color", light)
    light = np.clip(light[::4] * 1.15, 0, 1)
    # (how far a vertex stands out of its neighbours)
    co, no = np.zeros(n * 3), np.zeros(n * 3)
    mesh.vertices.foreach_get("co", co)
    mesh.vertices.foreach_get("normal", no)
    co, no = co.reshape(-1, 3), no.reshape(-1, 3)
    edges = np.zeros(len(mesh.edges) * 2, dtype=np.int64)
    mesh.edges.foreach_get("vertices", edges)
    a, b = edges.reshape(-1, 2).T
    far = np.linalg.norm(co[b] - co[a], axis=1) + 1e-9
    out, count = np.zeros(n), np.zeros(n)
    for i, j in ((a, b), (b, a)):
        np.add.at(out, i, np.einsum("ij,ij->i", co[i] - co[j], no[i]) / far)
        np.add.at(count, i, 1)
    out /= np.maximum(count, 1)
    for _ in range(2):
        more, c = out.copy(), np.ones(n)
        for i, j in ((a, b), (b, a)):
            np.add.at(more, i, out[j])
            np.add.at(c, i, 1)
        out = more / c
    worn = np.clip((out - 0.05) / 0.22, 0, 1)
    deep = np.clip((0.02 - out) / 0.16, 0, 1)
    grain = np.array([noise.noise(V(c) * 16) * 0.5 + noise.noise(V(c) * 60) * 0.35 for c in co])
    dark, green, bright = (np.array(hexc(h)) for h in (0x2B2E2B, 0x3C5248, 0x7D7662))
    g = np.clip(0.3 + 0.55 * grain + 0.5 * deep + 0.25 * np.clip(no[:, 2], 0, 1), 0, 1)[:, None]
    colour = dark * (1 - g) + green * g
    colour = colour * (1 - 0.75 * worn[:, None]) + bright * 0.75 * worn[:, None]
    colour *= (0.34 + 0.66 * light ** 1.1)[:, None] * (1 - 0.3 * deep)[:, None] * (1 + 0.14 * grain)[:, None]
    layer.data.foreach_set("color", np.concatenate([colour, np.ones((n, 1))], axis=1).astype(np.float32).ravel())


def material(name, rough):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    shader.inputs["Roughness"].default_value, shader.inputs["Metallic"].default_value = rough, 0.0
    return mat


def granite(sh, a, b, tone, cell=0.05, skip=()):
    """A slab whose top and front are broken into small patches of its own grains: a flat tone reads as plastic up close."""
    sh.box(a, b, tone, vary=0.03, skip=("+y", "-z", *skip))
    nx, ny, nz = (max(1, round((q - p) / cell)) for p, q in zip(a, b))
    grid = lambda p, q, n, i: p + (q - p) * i / n
    for i in range(nx):
        x0, x1 = grid(a[0], b[0], nx, i), grid(a[0], b[0], nx, i + 1)
        for k in range(nz):
            z0, z1 = grid(a[2], b[2], nz, k), grid(a[2], b[2], nz, k + 1)
            sh.face([(x0, b[1], z0), (x1, b[1], z0), (x1, b[1], z1), (x0, b[1], z1)], sh.jitter(tone, 0.07, 0.03), (0, 1, 0))
        for k in range(ny):
            y0, y1 = grid(a[1], b[1], ny, k), grid(a[1], b[1], ny, k + 1)
            sh.face([(x0, y0, a[2]), (x1, y0, a[2]), (x1, y1, a[2]), (x0, y1, a[2])], sh.jitter(tone, 0.07, 0.03), (0, 0, -1))


def seat():
    """The wall under him, the stone under his feet and the trough of flowers beside him (to his left, -x)."""
    sh, tone = Shape("faun", SEED), hexc(0x9A9389)
    edges = [-2.3, -1.32, -0.42, 0.94]
    for x0, x1 in zip(edges, edges[1:]):
        granite(sh, (x0 + 0.004, 0.9, 0.05), (x1 - 0.004, 1.0, 0.45), tone)
    edges = [-2.3, -0.95, 0.2, 0.94]
    for x0, x1 in zip(edges, edges[1:]):
        granite(sh, (x0 + 0.004, 0.64, -0.34), (x1 - 0.004, 0.8, 0.12), scale(tone, 1.04))
    for row, (y0, y1) in enumerate(((0.08, 0.36), (0.36, 0.64))):
        x = -2.3
        while x < 0.93:
            e = min(0.94, x + sh.rng.uniform(0.28, 0.55))
            if 0.94 - e < 0.16:
                e = 0.94
            sh.box((x + 0.008, y0 + 0.006, -0.3 - 0.012 * sh.rng.random()), (e - 0.008, y1 - 0.004, 0.12), sh.jitter(scale(tone, 0.86), 0.14, 0.03), skip=("-y", "+y"))
            x = e
    # The trough: upright boards of orange timber
    wood = hexc(0xB3622B)
    for n in range(7):
        x = -1.76 + n * 0.103
        for z0, z1 in ((0.064, 0.094), (0.406, 0.436)):
            sh.box((x, 1.0, z0), (x + 0.096, 1.47 - 0.006 * (n % 2), z1), sh.jitter(wood, 0.12, 0.03), skip=("-y",))
    for n in range(3):
        for x in (-1.775, -1.045):
            sh.box((x, 1.0, 0.1 + n * 0.102), (x + 0.03, 1.462, 0.195 + n * 0.102), sh.jitter(wood, 0.12, 0.03), skip=("-y",))
    sh.box((-1.735, 1.42, 0.1), (-1.055, 1.43, 0.4), hexc(0x33261C), skip=("-y", "-x", "+x", "-z", "+z"))
    plant(sh)
    return sh


def plant(sh):
    """Marigolds high, asters low over the front edge: stalks, leaves that bend, and heads of narrow petals in two rings."""
    rng = random.Random(SEED + 3)
    leaf, gold, violet = hexc(0x4F7034), hexc(0xF0AC1C), hexc(0x9A74C4)
    both = lambda pts, colour: [sh.face([q + n * 0.0006 * k for q in pts], colour, n * k) for n in [(pts[1] - pts[0]).cross(pts[2] - pts[0]).normalized()] for k in (1, -1)]
    for n in range(210):
        x, z = rng.uniform(-1.8, -1.0), rng.uniform(0.0, 0.5)
        y, a = 1.42 + rng.random() ** 1.4 * 0.34, rng.uniform(0, 6.283)
        d, s = V((math.cos(a), rng.uniform(0.1, 0.7), math.sin(a))).normalized(), V((-math.sin(a), 0, math.cos(a)))
        size, at, tone = rng.uniform(0.06, 0.115), V((x, y, z)), sh.jitter(leaf, 0.22, 0.05)
        both([at, at + d * size * 0.55 + s * size * 0.26, at + d * size - V((0, size * 0.3, 0)), at + d * size * 0.55 - s * size * 0.26], tone)
    def bloom(at, r, colour, heart, petals):
        face = V((rng.uniform(-0.5, 0.5), rng.uniform(0.35, 1.0), rng.uniform(-1.0, 0.1))).normalized()
        u = face.cross(V((0.3, 0.2, 1))).normalized()
        w = face.cross(u)
        for ring, (long, rise, k) in enumerate(((1.0, 0.1, petals), (0.68, 0.34, petals - 2))):
            for n in range(k):
                a = (n + 0.5 * ring + rng.uniform(-0.1, 0.1)) / k * 2 * math.pi
                d, s = u * math.cos(a) + w * math.sin(a), w * math.cos(a) - u * math.sin(a)
                wide = 2.1 * long / k
                both([at, at + (d * long * 0.62 + face * rise * 0.7 + s * wide * 0.8) * r, at + (d * long + face * rise) * r, at + (d * long * 0.62 + face * rise * 0.7 - s * wide * 0.8) * r], sh.jitter(colour, 0.13, 0.03))
        finds.ball(sh, at + face * r * 0.22, r * 0.24, heart, rows=3, sides=6)
    for n in range(30):
        at = V((rng.uniform(-1.76, -1.04), rng.uniform(1.66, 1.92), rng.uniform(0.06, 0.44)))
        sh.tube(V((at.x * 0.9 - 0.14, 1.43, 0.25)), at, 0.004, 0.003, leaf, sides=3)
        bloom(at, rng.uniform(0.034, 0.05), gold, hexc(0xB96A12), 9)
    # (clear of the boards behind them: a petal in a board's own plane fought with it)
    for n in range(34):
        at = V((rng.uniform(-1.82, -0.98), rng.uniform(1.36, 1.58), rng.uniform(-0.06, 0.025)))
        bloom(at, rng.uniform(0.02, 0.03), violet, hexc(0xE0B43A), 9)


def main():
    common.reset(SEED)
    bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
    obj, at, flute, (head, up, ahead) = figure()
    skin(obj, crown(obj, head, up, ahead))
    pipe = rod([B(p) for p in flute], [0.0085, 0.0085], 10)
    rng = random.Random(SEED)
    stone = lump(B((0.06, 0.85, 0.2)), 1.0, (0.16, 0.115, 0.075))
    for v in stone.data.vertices:
        v.co = v.co * (1 + 0.16 * noise.noise(v.co * 1.7))
    bronze, pale = material("bronze", 0.42), material("body", 0.92)
    for thing in (pipe, stone):
        common.select_only([thing])
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        thing.data.polygons.foreach_set("use_smooth", [True] * len(thing.data.polygons))
    patina(obj)
    for thing, tone in ((pipe, hexc(0x4A4A40)), (stone, hexc(0xB9B2A3))):
        layer = thing.data.color_attributes.new("colour", "FLOAT_COLOR", "POINT")
        thing.data.color_attributes.active_color = layer
        for d in layer.data:
            f = 1 + rng.uniform(-0.1, 0.1)
            d.color = (tone[0] * f, tone[1] * f, tone[2] * f, 1)
    for thing, mat in ((obj, bronze), (pipe, bronze), (stone, pale)):
        thing.data.materials.clear()
        thing.data.materials.append(mat)
    common.select_only([obj, pipe])
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    # His front is the file's -z
    turn = Matrix.Rotation(math.pi, 4, "Z")
    for thing in (obj, stone):
        thing.data.transform(turn)
    obj.name = "statue"
    shapes = [seat(), finds.faun_wall()]
    base = [kit.build(s, bpy.context.scene, lambda tag: pale) for s in shapes]
    kit.occlude(bpy.context.scene, shapes, base, 1.2, True)
    for thing in base:
        thing.data.materials.clear()
        thing.data.materials.append(pale)
    common.select_only([base[0], stone])
    bpy.context.view_layer.objects.active = base[0]
    bpy.ops.object.join()
    out = os.environ.get("TWISTY_OUT") or os.path.join(common.ASSETS, "places", "faun.glb")
    things = [obj, *base]
    count = {t.name: sum(len(f.vertices) - 2 for f in t.data.polygons) for t in things}
    common.export_glb(out, things, colours=True, texcoords=False, normals=True)
    print(count, pack_colours(out, unit=0.0005, srgb=True), "bytes")
    folder = os.environ.get("TWISTY_PREVIEW")
    if folder:
        os.makedirs(folder, exist_ok=True)
        for mat in (bronze, pale):
            node = mat.node_tree.nodes.new("ShaderNodeVertexColor")
            node.layer_name = "colour"
            mat.node_tree.links.new(node.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        base[1].location = B((1.336, 1.02 - 1.0, -4.153))
        for name, eye, to in (("front", (0.5, 1.55, -2.0), (0, 1.25, 0)), ("side", (1.9, 1.6, -0.9), (0, 1.3, 0)), ("face", (0.25, 1.75, -0.95), (0.05, 1.6, 0.1)), ("left", (-1.7, 1.7, -1.1), (-0.2, 1.3, 0.1))):
            render(bpy.context.scene, os.path.join(folder, f"{name}.png"), eye, to, lens=40)


if __name__ == "__main__":
    main()
