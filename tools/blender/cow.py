# The brown cattle of the mountain pastures, one animal about 2.2 m long and 1.35 m high at the shoulder, each pose a
# node of its own (js/world/herds.js places them):
#   cow_stand   head up, a plain grey brown coat
#   cow_graze   head down in the grass, the same coat
#   cow_pied    head down, brown with large white patches
#   cow_lie     lying with its legs folded, head up, brown and white: the one of the owner's photo
# and each again as `<node>_far`, a body, a head and four legs. A leather collar with a bell, a yellow tag in each ear.
#
# Shapes are written in the game's axes (x across, y up, z forward, metres), standing on y = 0, facing +z.
#   blender --background --factory-startup --python tools/blender/cow.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector, noise

import common
from village_kit import Shape, finish, hexc, scale

SEED = 224
BUDGET = 1100

FAWN, FAWN_DARK, GREY = hexc(0x6E5642), hexc(0x4C3C30), hexc(0x665E54)
WHITE, MUZZLE, PALE = hexc(0xA8A196), hexc(0x3A3231), hexc(0x968D80)
HOOF, HORN, LEATHER, BELL, TAG = hexc(0x2C2622), hexc(0xB3A78C), hexc(0x241E1A), hexc(0x6A5A3C), hexc(0xD9A92E)


def blend(a, b, t):
    return tuple(p + (q - p) * t for p, q in zip(a, b))


def coat(pied, seed):
    """The colour of the coat at a place of the body: darker on the back and the legs, pale under the belly."""
    def of(p):
        if pied and noise.noise(Vector((p.x * 0.9 + seed, p.y * 1.3, p.z * 1.25 + seed * 2.7))) > 0.04:
            return WHITE
        base = FAWN if pied else blend(FAWN, GREY, 0.55)
        return blend(base, FAWN_DARK, 0.35 * max(0, min(1, 0.5 + 0.8 * noise.noise(p * 0.8 + Vector((seed, 0, 0))))))
    return of


def loft(sh, rings, colour, sides, cap=(True, True)):
    """A body through rings (middle, across, up, half width, half height), closed at its ends."""
    pts = []
    for at, across, up, rx, ry in rings:
        at, across, up = Vector(at), Vector(across), Vector(up)
        pts.append([at + across * math.cos(t) * rx + up * math.sin(t) * ry for t in (2 * math.pi * (k + 0.5) / sides for k in range(sides))])
    for n, (a, b) in enumerate(zip(pts, pts[1:])):
        mid = (Vector(rings[n][0]) + Vector(rings[n + 1][0])) / 2
        for k in range(sides):
            j = (k + 1) % sides
            quad = [a[k], a[j], b[j], b[k]]
            c = sum(quad, Vector()) / 4
            sh.face(quad, sh.jitter(colour(c), 0.035), c - mid)
    for ring, end, other in ((pts[0], 0, 1), (pts[-1], -1, -2)):
        if cap[end]:
            c = sum(ring, Vector()) / sides
            sh.face(ring if end else ring[::-1], colour(c), Vector(rings[end][0]) - Vector(rings[other][0]))


def cow(name, seed, pose, pied, far=False):
    sh = Shape(name, SEED + seed)
    X, tint = Vector((1, 0, 0)), coat(pied, seed * 3.1)
    n = 6 if far else 14
    lie = pose == "lie"
    down = 0.63 if lie else 0
    # (z, the middle's height, half width, half height): rump, hips, the sagging belly, the deep chest, the shoulder
    trunk = [(-0.93, 1.06, 0.15, 0.17), (-0.86, 1.04, 0.27, 0.29), (-0.62, 0.98, 0.33, 0.38), (-0.25, 0.89, 0.39, 0.45), (0.1, 0.86, 0.4, 0.47), (0.42, 0.9, 0.33, 0.45), (0.64, 0.96, 0.25, 0.38), (0.78, 1.02, 0.15, 0.24)]
    if far:
        trunk = [trunk[k] for k in (0, 2, 4, 6, 7)]
    else:
        # (twice the rings: the edge of a white patch runs along the faces, and on large ones it was a chequer)
        trunk = [r for a, b in zip(trunk[1:-1], trunk[2:-1]) for r in (a, tuple((p + q) / 2 for p, q in zip(a, b)))] + [trunk[-2]]
        trunk = [(-0.93, 1.06, 0.15, 0.17)] + trunk + [(0.78, 1.02, 0.15, 0.24)]
    loft(sh, [((0, y - down, z), X, (0, 1, 0), rx * (1.12 if lie else 1), ry) for z, y, rx, ry in trunk], tint, n)
    # The neck and the head
    if pose == "graze":
        neck, poll, nose = Vector((0, 1.03, 0.62)), Vector((0, 0.55, 1.18)), Vector((0, 0.11, 1.33))
    else:
        neck, poll, nose = Vector((0, 1.08 - down, 0.58)), Vector((0, 1.4 - down, 1.0)), Vector((0, 1.13 - down, 1.3))
    way = (poll - neck).normalized()
    side = way.cross(X).normalized()
    loft(sh, [(neck, X, side, 0.2, 0.34), (neck.lerp(poll, 0.55), X, side, 0.13, 0.23), (poll, X, side, 0.1, 0.14)], tint, 6 if far else 9, cap=(False, True))
    way = (nose - poll).normalized()
    side = way.cross(X).normalized()
    side = side if side.y > 0 or (pose == "graze" and side.z > 0) else -side
    blaze = (lambda p: WHITE if abs(p.x) < 0.045 else FAWN) if pied else (lambda p: blend(FAWN, GREY, 0.35))
    face = [(-0.07, 0.1, 0.09, None), (0.03, 0.135, 0.125, None), (0.15, 0.118, 0.12, None), (0.28, 0.085, 0.09, None), (0.32, 0.095, 0.092, PALE), (0.39, 0.092, 0.08, MUZZLE), (0.42, 0.06, 0.05, MUZZLE)]
    if far:
        face = [face[k] for k in (1, 3, 6)]
    rings = [(poll + way * t - side * 0.02, X, side, rx, ry) for t, rx, ry, _ in face]
    for (a, b), (_, _, _, own) in zip(zip(rings, rings[1:]), face[1:]):
        loft(sh, [a, b], (lambda p, own=own: own) if own else blaze, 6 if far else 8, cap=(a is rings[0], b is rings[-1]))
    for s in (-1, 1):
        root = poll + way * 0.0 + side * 0.05 + X * s * 0.09
        tip = root + X * s * 0.23 - side * 0.03
        wide = way * 0.055
        ear = [root - wide * 0.6, root.lerp(tip, 0.55) - wide, tip, root.lerp(tip, 0.55) + wide, root + wide * 0.6]
        for k in (1, -1):
            sh.face([p + side * 0.006 * k for p in ear], sh.jitter(FAWN if k > 0 else PALE, 0.05), side * k)
        if far:
            continue
        at = root.lerp(tip, 0.6) + side * 0.02
        sh.face([at + X * a + way * b for a, b in ((-0.025, -0.025), (0.025, -0.025), (0.025, 0.03), (-0.025, 0.03))], TAG, side)
        horn = poll + side * 0.1 + X * s * 0.06 - way * 0.02
        sh.tube(horn, horn + X * s * 0.09 + side * 0.03, 0.022, 0.018, HORN, sides=5)
        sh.tube(horn + X * s * 0.09 + side * 0.03, horn + X * s * 0.12 + side * 0.13, 0.018, 0.006, HORN, sides=5)
        eye = poll + way * 0.09 + side * 0.05 + X * s * 0.127
        sh.tube(eye - X * s * 0.02, eye + X * s * 0.012, 0.022, 0.014, hexc(0x120E0D), sides=6)
    # The collar and its bell
    if not far:
        at = neck.lerp(poll, 0.5)
        way = (poll - neck).normalized()
        side = way.cross(X).normalized()
        loft(sh, [(at - way * 0.03, X, side, 0.155, 0.262), (at + way * 0.03, X, side, 0.149, 0.252)], lambda p: LEATHER, 9, cap=(False, False))
        low = at + (Vector((0, -1, 0)) - way * Vector((0, -1, 0)).dot(way)).normalized() * 0.25
        sh.tube(low, low + Vector((0, -0.15, 0)), 0.045, 0.075, BELL, sides=7)
    if lie:
        # Forelegs folded under the chest, the hind ones out to one side
        for s in (-1, 1):
            sh.tube((s * 0.17, 0.2, 0.5), (s * 0.2, 0.1, 0.92), 0.1, 0.06, tint(Vector((s, 0.2, 0.7))), sides=4 if far else 7)
            if not far:
                sh.tube((s * 0.2, 0.09, 0.92), (s * 0.13, 0.06, 0.6), 0.055, 0.045, WHITE, sides=6)
        sh.tube((0.24, 0.27, -0.45), (0.47, 0.13, -0.12), 0.18, 0.08, tint(Vector((0.4, 0.2, -0.4))), sides=4 if far else 8)
        if not far:
            sh.tube((0.47, 0.11, -0.12), (0.5, 0.05, -0.5), 0.06, 0.045, WHITE, sides=6)
            sh.tube((0.5, 0.05, -0.5), (0.5, 0.045, -0.6), 0.05, 0.045, HOOF, sides=6)
    else:
        for s in (-1, 1):
            for z, step, bend in ((0.47, 0.05 * s, 0.03), (-0.62, -0.07 * s, -0.09)):
                top, knee, foot = Vector((s * 0.17, 0.78, z)), Vector((s * 0.17, 0.42, z + bend + step * 0.5)), Vector((s * 0.17, 0.09, z + step))
                shade = blend(tint(top), FAWN_DARK, 0.3)
                if far:
                    sh.tube(top, (foot.x, 0, foot.z), 0.1, 0.05, shade, sides=4)
                    continue
                sh.tube(top, knee, 0.125 if z < 0 else 0.1, 0.058, shade, sides=7)
                sh.tube(knee, foot, 0.055, 0.042, shade, sides=6)
                sh.tube(foot, (foot.x, 0.0, foot.z + 0.015), 0.05, 0.062, HOOF, sides=6)
        if not far:
            sh.tube((0, 0.6, -0.42), (0, 0.48, -0.42), 0.13, 0.09, hexc(0xA98C80), sides=7)
    # The tail down the back of the legs, its tuft dark
    root = Vector((0, 1.2 - down, -0.86))
    end = Vector((0.06, 0.5, -0.94)) if not lie else Vector((0.3, 0.05, -1.05))
    if not far:
        sh.tube(root, end, 0.03, 0.018, FAWN, sides=5)
        sh.tube(end, end + (Vector((0, -0.2, 0)) if not lie else Vector((0.2, 0, 0.05))), 0.035, 0.02, FAWN_DARK, sides=5)
    return sh


if __name__ == "__main__":
    common.reset(SEED)
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    poses = [("cow_stand", 1, "stand", False), ("cow_graze", 2, "graze", False), ("cow_pied", 3, "graze", True), ("cow_lie", 5, "lie", True)]
    finish(os.path.join(common.ASSETS, "animals", "cow.glb"), [cow(*p) for p in poses] + [cow(f"{p[0]}_far", *p[1:], far=True) for p in poses], SEED, BUDGET, reach=0.5)
    if preview:
        from bike_kit import render
        os.makedirs(preview, exist_ok=True)
        for mat in bpy.data.materials:
            if mat.use_nodes:
                colour = mat.node_tree.nodes.new("ShaderNodeVertexColor")
                colour.layer_name = "colour"
                mat.node_tree.links.new(colour.outputs["Color"], mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        objects = [o for o in bpy.context.scene.objects if o.type == "MESH"]
        for obj in objects:
            for other in objects:
                other.hide_render = other is not obj
            render(bpy.context.scene, os.path.join(preview, f"{obj.name}.png"), (3.6, 1.7, 3.4), (0, 0.65, 0.1), lens=50)
