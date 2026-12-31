# Simulates the game's flags as cloth in the wind, and keeps the movement as a loop.
#
# Three ways a flag hangs, each a square grid of points over time (js/world/flags.js plays them, with the design of each
# flag as its texture):
#
#   mast     1.5 m square, its hoist on an upright mast, blown out to +x
#   pole     1.2 m wide and 1.35 m long, hung by its top edge from a pole slanting out of a wall and up
#   wire     1.3 m square, hung by its top edge from a wire over a street
#
# The cloth is Blender's own simulation (cotton, collision of the cloth with itself) in a wind that swings from side to
# side and comes in gusts: the waves run down the flag from there. (Turbulence strong enough to move it crumpled it.)
# WARM frames to settle, then LOOP + BLEND frames: the last BLEND run over into the frames before the first, so the loop has no jump.
# The points are written in the game's axes (y up) as whole tenths of a millimetre from the flag's corner:
# assets/places/flags.bin, with its sizes in assets/places/flags.json.
#
#   blender --background --factory-startup --python tools/blender/flags.py
import json
import math
import os
import struct
import sys

import bpy
from mathutils import Vector

FPS, STEP, WARM, LOOP, BLEND = 30, 2, 120, 120, 30
CELLS, FINE = 16, 2
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "places")

# The pole of old_town.py's flags: from its foot on the wall to its tip
TIP = Vector((0, 1.05, -2.1))
WAY = TIP.normalized()


def mast(a, b):
    return Vector((0.05 + 1.5 * a, 8.38 - 1.5 * b, 0))


def pole(a, b):
    return TIP - WAY * (0.05 + 1.2 * (1 - a)) + Vector((0, -1.35 * b, 0))


def wire(a, b):
    return Vector((-0.65 + 1.3 * a, -0.06 - 1.3 * b, 0))


# at: the still flag. held: the points that are (every point of a hoist; a ring at every eighth of a top edge). wind: its
# way (game axes) and strength. swing: how far it turns, rad, and how often a second. gusts: whether it dies and turns
# back between them. bend: the cloth's stiffness. gather: the depth of the folds it is sewn with
KINDS = {
    "mast": dict(at=mast, held=lambda i, k: i == 0, wind=(Vector((1, 0.02, 0)), 1000.0), rough=0, swing=(0.7, 0.75), gusts=False, bend=2.5, gather=0, seed=3),
    "pole": dict(at=pole, held=lambda i, k: k == 0 and i % 4 == 0, wind=(Vector((1, 0.0, -0.25)), 260.0), rough=90, swing=(0.5, 0.7), gusts=True, bend=0.8, gather=0.055, seed=5),
    "wire": dict(at=wire, held=lambda i, k: k == 0 and i % 4 == 0, wind=(Vector((0.15, 0.0, 1)), 260.0), rough=90, swing=(0.5, 0.7), gusts=True, bend=0.8, gather=0.045, seed=9),
}


def to_blender(v):
    return Vector((v.x, -v.z, v.y))


def to_game(v):
    return (v.x, v.z, -v.y)


def simulate(name, spec):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    last = WARM + LOOP + BLEND
    scene.frame_start, scene.frame_end = 1, last
    n, seed = CELLS * FINE, spec["seed"]
    points = [to_blender(spec["at"](i / n, k / n)) for k in range(n + 1) for i in range(n + 1)]
    # (a flag that starts quite flat has no way to choose its folds)
    across = (points[n] - points[0]).cross(points[n * (n + 1)] - points[0]).normalized()
    held = [spec["held"](i, k) for k in range(n + 1) for i in range(n + 1)]
    # The cloth of a top edge is gathered: wider than its rings are apart, so it hangs in folds, no two as deep
    points = [p + across * (0 if held[o] else spec["gather"] * (0.7 + 0.5 * math.sin(o % (n + 1) / n * 7.3 + seed)) * math.sin(o % (n + 1) / n * 8 * math.pi) + 0.012 * math.sin(o * 0.37) * math.sin(o * 0.011)) for o, p in enumerate(points)]
    faces = [(k * (n + 1) + i, k * (n + 1) + i + 1, (k + 1) * (n + 1) + i + 1, (k + 1) * (n + 1) + i) for k in range(n) for i in range(n)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in points], [], faces)
    flag = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(flag)
    group = flag.vertex_groups.new(name="held")
    group.add([o for o, h in enumerate(held) if h], 1.0, "REPLACE")
    cloth = flag.modifiers.new("cloth", "CLOTH")
    s = cloth.settings
    s.quality = 10
    # Cotton, hardly stretching
    s.mass = 0.05
    s.air_damping = 0.5
    s.tension_stiffness = s.compression_stiffness = 25
    s.shear_stiffness = 12
    s.bending_stiffness = spec["bend"]
    s.tension_damping = s.compression_damping = s.shear_damping = 1
    s.bending_damping = 0.08
    s.vertex_group_mass = "held"
    cloth.collision_settings.use_self_collision = True
    cloth.collision_settings.self_distance_min = 0.008
    cloth.point_cache.frame_start, cloth.point_cache.frame_end = 1, last

    (way, strength), (swing, hz) = spec["wind"], spec["swing"]
    way = to_blender(way).normalized()
    side = Vector((0, 0, 1)).cross(way).normalized()
    bpy.ops.object.effector_add(type="WIND", location=tuple(points[0] - way * 3))
    wind = bpy.context.object
    wind.field.flow, wind.field.noise, wind.field.seed = 1.0, 0.4, seed
    for f in range(1, last + 1, 3):
        t = f / FPS * 2 * math.pi * hz
        turn = swing * (0.62 * math.sin(t + seed) + 0.38 * math.sin(1.63 * t + 2.1 * seed))
        blow = (way + side * math.tan(turn) + Vector((0, 0, 0.12 * math.sin(0.57 * t + seed)))).normalized()
        wind.rotation_euler = Vector((0, 0, 1)).rotation_difference(blow).to_euler()
        wind.keyframe_insert("rotation_euler", frame=f)
        gust = 0.25 + 0.75 * math.sin(0.41 * t + seed) + 0.4 * math.sin(0.93 * t + 1.3 * seed) if spec["gusts"] else 1 + 0.25 * math.sin(0.31 * t + seed)
        wind.field.strength = strength * gust
        wind.field.keyframe_insert("strength", frame=f)
    if spec["rough"]:
        bpy.ops.object.effector_add(type="TURBULENCE", location=tuple(points[0]))
        air = bpy.context.object
        air.field.strength, air.field.size, air.field.flow, air.field.seed = spec["rough"], 0.5, 0.0, seed + 20
        air.field.use_global_coords = True
        for f, m in ((1, 0), (last, last / FPS * 1.6)):
            air.location = tuple(points[0] + way * m)
            air.keyframe_insert("location", frame=f)

    frames = []
    for f in range(1, last + 1):
        scene.frame_set(f)
        if f <= WARM or (f - WARM - 1) % STEP:
            continue
        got = flag.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices
        frames.append([to_game(got[k * FINE * (n + 1) + i * FINE].co) for k in range(CELLS + 1) for i in range(CELLS + 1)])
    keep, over = LOOP // STEP, BLEND // STEP
    # The frames past the loop's end are where its first ones would come from: the loop's start is taken over from them
    loop = [list(p) for p in frames[:keep]]
    for j in range(over):
        t = (j + 0.5) / over
        t = t * t * (3 - 2 * t)
        loop[j] = [tuple(a + (b - a) * t for a, b in zip(p, q)) for p, q in zip(frames[keep + j], frames[j])]
    return loop


def main():
    data, table = bytearray(), {}
    for name, spec in KINDS.items():
        loop = simulate(name, spec)
        corner = [min(p[c] for f in loop for p in f) for c in range(3)]
        reach = [max(p[c] for f in loop for p in f) for c in range(3)]
        table[name] = {"at": len(data) // 2, "corner": [round(c, 4) for c in corner]}
        for f in loop:
            for p in f:
                data += struct.pack("<3H", *(round((p[c] - table[name]["corner"][c]) * 10000 + 0.5) if p[c] > table[name]["corner"][c] else 0 for c in range(3)))
        speed = [math.dist(loop[j][-1], loop[(j + 1) % len(loop)][-1]) * FPS / STEP for j in range(len(loop))]
        print(f"FLAG {name}: from {[round(c, 2) for c in corner]} to {[round(c, 2) for c in reach]}, its free corner at most {max(speed):.2f} m/s, mean {sum(speed) / len(speed):.2f}, over the loop's seam {speed[-1]:.2f}")
    out = {"cells": CELLS, "frames": LOOP // STEP, "fps": FPS / STEP, "unit": 0.0001, "kinds": table}
    with open(os.path.join(OUT, "flags.bin"), "wb") as f:
        f.write(data)
    with open(os.path.join(OUT, "flags.json"), "w") as f:
        json.dump(out, f)
        f.write("\n")
    print("FLAGS", len(data), "bytes")


main()
