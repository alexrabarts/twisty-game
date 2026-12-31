"""Road cyclists for the mountain legs (js/world/cyclists.js): a racing bicycle and a rider on it, a man and a woman.

assets/places/cyclist.glb: `bicycle`, `wheel` (one, for both ends), `crank`, `pedal`, and for each rider `man` / `woman`, one
body over the joints `hip_l` `knee_l` `ankle_l` ..., whose legs the game bends to the pedals, and `neck` `shoulder_l` `elbow_l`
..., which only a fall moves; the trunk is of the frame.
Each has a `_far` twin. x to the rider's left, y up, z forward, the wheels' middle at z = 0, the ground at y = 0.

Run (the MPFB add-on in the profile): BLENDER_USER_RESOURCES=<profile> blender -b --python tools/blender/cyclist.py
`TWISTY_PREVIEW=<folder>` draws it from three sides; `TWISTY_OUT` writes the file elsewhere.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import figure as fig  # noqa: E402
from figure import B, G, Part, flip, lathe, tube  # noqa: E402

V = Vector
OUT = os.environ.get("TWISTY_OUT") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "places", "cyclist.glb")
FRONT, REAR, CRANK = V((0, 0.336, 0.495)), V((0, 0.336, -0.495)), V((0, 0.27, -0.085))
WHEEL, ARM, PEDAL_X = 0.336, 0.1725, 0.125
HOOD = V((0.2, 0.915, 0.475))
MATERIALS = {
    # The game gives these their colours, a set for each cyclist (Cyclists.KITS)
    "frame": (0x9E2A22, 0.3, 0.1), "jersey": (0x1F6E86, 0.75, 0.0), "jersey_accent": (0xE8E6DE, 0.75, 0.0), "shorts": (0x17181B, 0.6, 0.0),
    "socks": (0xEDEDE8, 0.85, 0.0), "helmet": (0xE8E8E4, 0.35, 0.0), "shoe": (0xE4E4DF, 0.4, 0.0), "skin": (0xB57F5E, 0.6, 0.0), "hair": (0x2B1D14, 0.85, 0.0),
    "glove": (0x1B1C1F, 0.8, 0.0), "tyre": (0x141415, 0.9, 0.0), "rim": (0x1C1D20, 0.35, 0.2), "steel": (0x9A9DA2, 0.3, 0.9), "tape": (0x17181A, 0.8, 0.0),
    "glasses": (0x14181C, 0.08, 0.4), "lamp": (0xB01818, 0.4, 0.0),
}


def add(groups, mat, part):
    groups.setdefault(mat, []).append(part)


def bicycle(far=False):
    g = {}
    s = (lambda n: max(3, n // 2)) if far else (lambda n: n)
    seat, head, low = V((0, 0.8, -0.24)), V((0, 0.815, 0.305)), V((0, 0.665, 0.35))
    top = seat + (CRANK - seat) * 0.06
    # The frame: a deep tapered down tube, a flat top tube, thin stays, a fork that bends forward to the hub
    add(g, "frame", tube([CRANK, CRANK.lerp(low, 0.5), low + V((0, 0.02, 0))], [0.03, 0.029, 0.024], s(10)))
    add(g, "frame", tube([CRANK, seat], [0.02, 0.0165], s(8)))
    add(g, "frame", tube([top, top.lerp(head, 0.5) + V((0, -0.004, 0)), head - V((0, 0.03, -0.01))], [0.015, 0.0165, 0.019], s(8), 0.8))
    add(g, "frame", tube([head, low], [0.021, 0.025], s(10)))
    add(g, "frame", tube([CRANK - V((0.036, 0, 0)), CRANK + V((0.036, 0, 0))], 0.024, s(10)))
    for e in (-1, 1):
        x = V((e, 0, 0))
        add(g, "frame", tube([low + x * 0.02 - V((0, 0.005, 0)), low.lerp(FRONT, 0.45) + x * 0.044 + V((0, 0, -0.008)), FRONT + x * 0.05], [0.015, 0.013, 0.008], s(8)))
        add(g, "frame", tube([CRANK + x * 0.03, CRANK.lerp(REAR, 0.5) + x * 0.036, REAR + x * 0.062], [0.012, 0.0095, 0.008], s(6)))
        add(g, "frame", tube([seat + (CRANK - seat) * 0.14 + x * 0.012, REAR.lerp(seat, 0.55) + x * 0.036, REAR + x * 0.062], [0.0085, 0.0075, 0.007], s(6)))
    if not far:
        add(g, "frame", tube([low + V((-0.02, -0.004, 0)), low + V((0.02, -0.004, 0))], 0.017, 8))
    # Saddle and its post
    post = seat + (seat - CRANK).normalized() * 0.135
    add(g, "steel" if far else "tape", tube([seat, post], 0.0136, s(8)))
    y = 0.95
    add(g, "tape", tube([V((0, y - 0.014, -0.15)), V((0, y - 0.006, -0.2)), V((0, y - 0.006, -0.3)), V((0, y, -0.37)), V((0, y + 0.006, -0.425))], [0.012, 0.024, 0.036, 0.068, 0.052], s(12), 0.32))
    # Stem, bars and brake hoods
    clamp = V((0, 0.852, 0.4))
    crown = head + (head - low).normalized() * 0.032
    add(g, "tape", tube([head, crown], 0.017, s(8)))
    add(g, "tape", tube([crown, clamp], [0.0165, 0.015], s(8)))
    for e in (-1, 1):
        x = V((e, 0, 0))
        way = [clamp, clamp + x * 0.13, clamp + x * 0.18 + V((0, 0, 0.012)), clamp + x * 0.2 + V((0, -0.002, 0.06)), clamp + x * 0.204 + V((0, -0.03, 0.098)), clamp + x * 0.208 + V((0, -0.075, 0.1)), clamp + x * 0.212 + V((0, -0.118, 0.055)), clamp + x * 0.215 + V((0, -0.128, -0.03))]
        add(g, "tape", tube(way if not far else way[:2] + way[3:4] + way[5:], 0.0155, s(8)))
        base = clamp + x * 0.2 + V((0, 0.0, 0.07))
        add(g, "tape", tube([base + V((0, 0, -0.02)), base + V((0, 0.016, 0.03)), base + V((0, 0.035, 0.062)), base + V((0, 0.068, 0.072))], [0.018, 0.0185, 0.018, 0.013], s(8)))
        if not far:
            add(g, "steel", tube([base + V((0, 0.022, 0.07)), base + V((0, -0.035, 0.092)), base + V((0, -0.09, 0.075))], [0.007, 0.006, 0.0045], 6))
    # The drive: the chain's two runs, the sprockets, the changer (on the right)
    r = V((-0.043, 0, 0))
    if not far:
        add(g, "steel", lathe([(0.0, -0.028), (0.052, -0.03), (0.046, -0.05), (0.024, -0.054), (0.0, -0.054)], 14, REAR))
        add(g, "tape", tube([CRANK + r + V((0, 0.094, 0)), REAR + r + V((0, 0.045, 0))], 0.0045, 4))
        add(g, "tape", tube([CRANK + r + V((0, -0.094, 0)), REAR + r + V((0, -0.13, 0.03))], 0.0045, 4))
        add(g, "tape", tube([REAR + r + V((-0.012, -0.02, 0)), REAR + r + V((-0.006, -0.07, 0.035)), REAR + r + V((-0.004, -0.135, 0.03))], [0.012, 0.013, 0.011], 6))
        add(g, "steel", tube([FRONT + V((-0.058, 0, 0)), FRONT + V((0.058, 0, 0))], 0.007, 6))
        add(g, "steel", tube([REAR + V((-0.07, 0, 0)), REAR + V((0.07, 0, 0))], 0.007, 6))
        for at, up in ((CRANK.lerp(low, 0.48), 0.052), (CRANK.lerp(seat, 0.42), 0.05)):
            way = (low - CRANK).normalized() if up > 0.051 else (seat - CRANK).normalized()
            off = V((0, way.z, -way.y)) * (1 if up > 0.051 else -1)
            mid = at + (off if off.y > 0 or up < 0.051 else -off) * up
            add(g, "jersey_accent", tube([mid - way * 0.075, mid + way * 0.045, mid + way * 0.062, mid + way * 0.078], [0.036, 0.036, 0.022, 0.018], 10))
    add(g, "lamp", tube([post + V((0, -0.045, -0.018)), post + V((0, -0.02, -0.032))], 0.013, s(6)))
    return (0, 0, 0), g


def wheel(far=False):
    g, n = {}, 14 if far else 32
    at = V((0, 0, 0))
    add(g, "tyre", lathe([(WHEEL - 0.02, -0.0115), (WHEEL - 0.006, -0.0115), (WHEEL, 0.0), (WHEEL - 0.006, 0.0115), (WHEEL - 0.02, 0.0115)][:: 1 if not far else 2], n, at))
    for e in (-1, 1):
        rim = lathe([(WHEEL - 0.05, e * 0.004), (WHEEL - 0.034, e * 0.0115), (WHEEL - 0.018, e * 0.011)], n, at)
        add(g, "rim", rim if e > 0 else flip(rim))
    inner = lathe([(WHEEL - 0.05, -0.004), (WHEEL - 0.05, 0.004)], n, at)
    add(g, "rim", flip(inner))
    if not far:
        add(g, "steel", lathe([(0.0, -0.036), (0.018, -0.036), (0.013, -0.02), (0.013, 0.02), (0.018, 0.036), (0.0, 0.036)], 8, at))
        for k in range(20):
            a = 2 * math.pi * k / 20
            hub = V(((-1) ** k * 0.03, 0.017 * math.cos(a + 0.5 * (-1) ** (k // 2)), 0.017 * math.sin(a + 0.5 * (-1) ** (k // 2))))
            add(g, "steel", tube([hub, V((0, math.cos(a), math.sin(a))) * (WHEEL - 0.045)], 0.0013, 3, caps=False))
    for parts in g.values():
        for part in parts:
            # (each surface faces away from the wheel's middle plane or its axle)
            pass
    return (0, 0, 0), g


# Both arms and the chainring, about its axle; the left pedal ahead at (0, 0, ARM)
def crank(far=False):
    g = {}
    for e in (-1, 1):
        x = 0.062 * e
        add(g, "rim", tube([V((x * 0.75, 0, 0)), V((x, 0, e * ARM * 0.5)), V((x, 0, e * ARM))], [0.017, 0.012, 0.0115], 4 if far else 6))
        if not far:
            add(g, "steel", tube([V((x, 0, e * ARM)), V((PEDAL_X * e + 0.03 * e, 0, e * ARM))], 0.006, 6))
    ring = lathe([(0.066, -0.043), (0.1, -0.044), (0.1, -0.04), (0.066, -0.039)], 12 if far else 26)
    add(g, "steel", ring)
    if not far:
        for k in range(4):
            a = math.pi / 4 + math.pi / 2 * k
            add(g, "rim", tube([V((-0.041, 0, 0)), V((-0.041, 0.075 * math.cos(a), 0.075 * math.sin(a)))], [0.018, 0.009], 6))
    return (0, 0, 0), g


def pedal():
    g = {}
    add(g, "tape", tube([V((0, 0, -0.035)), V((0, 0, 0.0)), V((0, 0, 0.035))], [0.022, 0.03, 0.022], 6, 0.3))
    return (0, 0, 0), g


# --- the rider

SHAPES = {
    "man": dict(gender=1.0, age=0.55, muscle=0.62, weight=0.42, height=0.55, proportions=0.7),
    "woman": dict(gender=0.0, age=0.5, muscle=0.6, weight=0.42, height=0.62, proportions=0.6),
}
FINGERS = ("index", "middle", "ring", "pinky")


def share(co, a, b):
    d = b - a
    return (co - a).dot(d) / d.length_squared


def rider(which):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
    human, rig = fig.body(**SHAPES[which])
    rest = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in rig.data.bones}
    groups = {g.index: g.name for g in human.vertex_groups}
    names = {b.name for b in rig.data.bones}
    joint = lambda n: rest[n][0]
    limbs = {}
    for q in "lr":
        limbs[f"upperarm_{q}"] = (joint(f"upperarm_{q}"), joint(f"lowerarm_{q}"))
        limbs[f"lowerarm_{q}"] = (joint(f"lowerarm_{q}"), joint(f"hand_{q}"))
        limbs[f"thigh_{q}"] = (joint(f"thigh_{q}"), joint(f"calf_{q}"))
        limbs[f"calf_{q}"] = (joint(f"calf_{q}"), joint(f"foot_{q}"))
    # The hems, cut straight across: how far down each limb
    hems = {"upperarm": (0.66, 0.6), "thigh": (0.7, 0.64), "calf": (0.6, 0.9), "lowerarm": (0.96,)}
    bm = bmesh.new()
    bm.from_mesh(human.data)
    deform = bm.verts.layers.deform.active
    main = lambda v: max(((w, groups[g]) for g, w in v[deform].items() if groups[g] in names), default=(0, "pelvis"))[1]
    for limb, (a, b) in limbs.items():
        for t in hems[limb[:-2]]:
            part = [f for f in bm.faces if any(main(v) == limb or main(v)[:4] in ("hand", "lowe") and limb[:4] in ("lowe",) for v in f.verts)]
            geom = list({x for f in part for x in (f, *f.edges, *f.verts)})
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=a.lerp(b, t), plane_no=(b - a).normalized())
    WAIST, NECK = joint("spine_01").z - 0.015, joint("neck_01") + V((0, 0, 0.012))
    around = V((0, -0.35, 1)).normalized()
    geom = [x for x in (*bm.faces, *bm.edges, *bm.verts) if (x.co.z if hasattr(x, "co") else x.calc_center_median().z if hasattr(x, "calc_center_median") else (x.verts[0].co.z + x.verts[1].co.z) / 2) > NECK.z - 0.1]
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=NECK, plane_no=around)
    # The jersey's hem and its stripe, cut level round the trunk only (the arms hang beside it)
    accent = joint("spine_03").z + 0.05
    trunk = lambda v: main(v).startswith(("spine", "pelvis", "clavicle", "thigh"))
    for level in (WAIST, accent, accent + 0.07):
        faces = [f for f in bm.faces if all(trunk(v) for v in f.verts)]
        bmesh.ops.bisect_plane(bm, geom=list({x for f in faces for x in (f, *f.edges, *f.verts)}), plane_co=V((0, 0, level)), plane_no=V((0, 0, 1)))
    bm.verts.ensure_lookup_table()
    scalp = human.vertex_groups["scalp"].index if "scalp" in human.vertex_groups else -1

    def region(f):
        c = f.calc_center_median()
        who = {}
        for v in f.verts:
            n = main(v)
            who[n] = who.get(n, 0) + 1
        name = max(who, key=who.get)
        limb, q = (name[:-2], name[-1]) if name[-2:] in ("_l", "_r") else (name, "")
        t = share(c, *limbs[name]) if name in limbs else 0
        if (limb.startswith("spine") or limb == "pelvis") and c.z < WAIST:
            return "shorts", t
        if limb in ("upperarm", "clavicle") or limb.startswith("spine") or limb in ("pelvis", "neck_01", "head") and (c - NECK).dot(around) < 0 and c.z > WAIST:
            if limb == "upperarm" and t > hems["upperarm"][0]:
                return "skin", t
            if (c - NECK).dot(around) > 0:
                return "skin", 0
            return "jersey", t
        if limb == "pelvis" or limb == "thigh" and t < hems["thigh"][0]:
            return "shorts", t
        if limb in ("neck_01", "head"):
            return ("hair" if all(scalp in v[deform] for v in f.verts) else "skin"), 0
        if limb == "calf" and t > hems["calf"][0]:
            return "socks", t
        if limb in ("foot", "ball"):
            return "socks", 1
        if limb == "hand" or limb[-3:] == "_01" and limb.split("_")[0] in (*FINGERS, "thumb"):
            return "glove", 0
        return "skin", t

    regions = {}
    for f in bm.faces:
        mat, t = region(f)
        c = f.calc_center_median()
        limb = main(f.verts[0])
        if mat == "jersey" and (limb.startswith("spine") or limb.startswith("clav")) and accent < c.z < accent + 0.07 and abs(c.x) < 0.2:
            mat = "jersey_accent"
        regions[f.index] = mat
    # Skin goes on a little way under each hem
    keep = {}
    for f in bm.faces:
        mat = regions[f.index]
        keep.setdefault(mat, []).append(f)
    layers = {}
    ends = joint("foot_l").z - 0.012
    for mat, faces in keep.items():
        faces = [f for f in faces if not (mat == "socks" and f.calc_center_median().z < ends)]
        index, verts, polys = {}, [], []
        for f in faces:
            row = []
            for v in f.verts:
                if v.index not in index:
                    index[v.index] = len(verts)
                    verts.append(v)
                row.append(index[v.index])
            polys.append(row)
        layers[mat] = (verts, polys)
    shell = {"jersey": 0.006, "jersey_accent": 0.0065, "shorts": 0.004, "socks": 0.0025, "glove": 0.0015, "hair": 0.004, "skin": 0.0}
    made = {}
    for mat, (verts, polys) in layers.items():
        mesh = bpy.data.meshes.new(mat)
        mesh.from_pydata([v.co + v.normal * shell[mat] for v in verts], [], polys)
        obj = bpy.data.objects.new(mat, mesh)
        bpy.context.scene.collection.objects.link(obj)
        for g in sorted(names):
            obj.vertex_groups.new(name=g)
        for i, v in enumerate(verts):
            for gi, w in v[deform].items():
                if groups[gi] in names:
                    obj.vertex_groups[groups[gi]].add([i], w, "REPLACE")
        # The hem turned in under itself, so that no edge stands open
        if mat not in ("skin", "hair"):
            b2 = bmesh.new()
            b2.from_mesh(mesh)
            rim = [e for e in b2.edges if e.is_boundary]
            new = bmesh.ops.extrude_edge_only(b2, edges=rim)["geom"]
            b2.normal_update()
            for v in new:
                if isinstance(v, bmesh.types.BMVert):
                    n = sum((f.normal for f in v.link_faces), V()).normalized()
                    old = [e.other_vert(v) for e in v.link_edges if e.other_vert(v) not in new]
                    away = old[0].normal if old else n
                    v.co -= away * (shell[mat] + 0.004)
            b2.to_mesh(mesh)
            b2.free()
        made[mat] = obj
    bm.free()

    # --- the pose
    p = fig.Pose(rig)
    q35 = math.radians
    p.turn("pelvis", V((1, 0, 0)), q35(38))
    for name, a in (("spine_01", 9), ("spine_02", 8), ("spine_03", 7), ("neck_01", -26), ("head", -22)):
        p.turn(name, V((1, 0, 0)), q35(a))
    hips = (p.head("thigh_l") + p.head("thigh_r")) / 2
    p.move("pelvis", B((0, 1.04, -0.275)) - hips)
    for q, e in (("l", 1), ("r", -1)):
        palm = B((HOOD.x * e, HOOD.y - 0.004, HOOD.z))
        shoulder = p.head(f"upperarm_{q}")
        p.turn(f"clavicle_{q}", V((0, 0, 1)), q35(-14) * e)
        wrist = palm + B((0.006 * e, 0.016, -0.085))
        p.reach(f"upperarm_{q}", f"lowerarm_{q}", f"hand_{q}", wrist, B((0.55 * e, -1, -0.15)))
        # The hand lies forward along the hood with its palm in, thumb up
        p.aim(f"hand_{q}", palm + B((0, 0.006, 0.1)), f"middle_01_{q}")
        ahead = (p.head(f"middle_01_{q}") - p.head(f"hand_{q}")).normalized()
        for _ in range(2):
            across = p.head(f"pinky_01_{q}") - p.head(f"index_01_{q}")
            across = (across - ahead * across.dot(ahead)).normalized()
            down = B((0.93 * e, -0.37, 0))
            down = (down - ahead * down.dot(ahead)).normalized()
            p.turn(f"hand_{q}", ahead, math.atan2(across.cross(down).dot(ahead), across.dot(down)))
        across = (p.head(f"pinky_01_{q}") - p.head(f"index_01_{q}")).normalized()
        for finger, first in zip(FINGERS, (18, 30, 36, 42)):
            for k, a in ((1, first), (2, first + 18), (3, 24)):
                p.turn(f"{finger}_0{k}_{q}", across, q35(a) * e)
        ankle = B((0.115 * e, 0.40, -0.165))
        p.reach(f"thigh_{q}", f"calf_{q}", f"foot_{q}", ankle, B((0.0, 0.25, 1)))
        p.aim(f"foot_{q}", ankle + B((0.02 * e, -0.055, 0.12)), f"ball_{q}")
    joints = {}
    for q in "lr":
        joints.update({f"hip_{q}": G(p.head(f"thigh_{q}")), f"knee_{q}": G(p.head(f"calf_{q}")), f"ankle_{q}": G(p.head(f"foot_{q}"))})
        joints.update({f"shoulder_{q}": G(p.head(f"upperarm_{q}")), f"elbow_{q}": G(p.head(f"lowerarm_{q}")), f"wrist_{q}": G(p.head(f"hand_{q}"))})
    joints = {"seat": V((0, 1.04, -0.275)), **joints, "neck": G(p.head("neck_01")), "head": G((p.head("head") + p.tail("head")) / 2)}
    owner = {"neck_01": "neck", "head": "neck", "upperarm_l": "shoulder_l", "lowerarm_l": "elbow_l", "upperarm_r": "shoulder_r", "lowerarm_r": "elbow_r", "thigh_l": "hip_l", "calf_l": "knee_l", "foot_l": "ankle_l", "ball_l": "ankle_l", "thigh_r": "hip_r", "calf_r": "knee_r", "foot_r": "ankle_r", "ball_r": "ankle_r"}
    # (a hand goes with its forearm: the wrist and the head's middle are places for the fall, and hold nothing)
    for q in "lr":
        owner[f"hand_{q}"] = f"elbow_{q}"
        for finger in (*FINGERS, "thumb"):
            for k in (1, 2, 3):
                owner[f"{finger}_0{k}_{q}"] = f"elbow_{q}"
    skull = [p.bones["head"].matrix.copy(), rig.data.bones["head"].matrix_local.copy()]
    turn = skull[0] @ skull[1].inverted()
    face = [turn @ v.co for v in human.data.vertices if max(((g.weight, groups[g.group]) for g in v.groups if groups[g.group] in names), default=(0, ""))[1] == "head"]

    def bake(obj, wanted):
        m = obj.modifiers.new("pose", "ARMATURE")
        m.object = rig
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier="pose")
        have = sum(len(poly.vertices) - 2 for poly in obj.data.polygons)
        if have > wanted:
            m = obj.modifiers.new("cut", "DECIMATE")
            m.ratio = wanted / have
            m.use_symmetry = False
            bpy.ops.object.modifier_apply(modifier="cut")
        obj.data.update()
        verts = [G(v.co) for v in obj.data.vertices]
        normals = [G(v.normal) for v in obj.data.vertices]
        local = {g.index: g.name for g in obj.vertex_groups}
        skin = []
        for v in obj.data.vertices:
            row = {}
            for g in v.groups:
                n = owner.get(local[g.group], "seat")
                row[n] = row.get(n, 0) + g.weight
            skin.append(row if sum(row.values()) > 0 else {"seat": 1.0})
        return Part(verts, [tuple(poly.vertices) for poly in obj.data.polygons], normals, skin)

    # Head gear in the head's own axes: up, ahead, and the middle of the skull
    up, ahead = G(turn.to_3x3() @ V((0, 0, 1))), G(turn.to_3x3() @ V((0, -1, 0)))
    pts = [G(v) for v in face]
    crown = max(v.dot(up) for v in pts)
    tops = [v for v in pts if v.dot(up) > crown - 0.12]
    mid = V((0, sum((max(v[1] for v in tops), min(v[1] for v in tops))) / 2, 0))
    fronts, backs = max(v.dot(ahead) for v in tops), min(v.dot(ahead) for v in tops)
    centre = up * (crown - 0.105) + ahead * (fronts + backs) / 2
    half = V((max(abs(v.x) for v in tops), 0.105, (fronts - backs) / 2))
    eyes = G(turn @ (rig.data.bones["head"].head_local + V((0, 0, 0)))).dot(up)
    place = lambda x, y, z: centre + V((1, 0, 0)) * x + up * y + ahead * z

    def helmet(far):
        g, nu, nv = {}, (14 if far else 36), (4 if far else 9)
        rows = []
        for j in range(nv + 1):
            row = []
            t = j / nv
            for i in range(nu):
                a = 2 * math.pi * i / nu
                front = math.cos(a)
                # (the brim: high over the brow, down behind the ears and at the nape)
                low = 0.16 - 0.24 * (1 - front) / 2 + 0.05 * math.sin(a) ** 2
                pitch = math.pi / 2 + (low - math.pi / 2) * t
                r = math.cos(pitch)
                long = 0.034 + 0.018 * max(0, -front) + 0.008 * max(0, front)
                vent = not far and 1 < j < nv - 1 and i % 4 in (1, 2) and abs(front) > 0.25
                skin_ = -0.016 if vent else 0.0
                row.append((place(math.sin(a) * r * (half.x + 0.024 + skin_), math.sin(pitch) * (half.y + 0.036 + skin_), front * r * (half.z + long + skin_)), vent))
            rows.append(row)
        verts = [v for row in rows for v, _ in row]
        faces = {"helmet": [], "tape": []}
        for j in range(nv):
            for i in range(nu):
                k = (i + 1) % nu
                quad = (j * nu + i, j * nu + k, (j + 1) * nu + k, (j + 1) * nu + i)
                deep = sum(rows[q // nu][q % nu][1] for q in quad)
                faces["tape" if deep >= 3 else "helmet"].append(quad)
        base = len(verts)
        verts += [centre + (v - centre) * 0.88 for v, _ in rows[-1]]
        faces["tape"] += [(base - nu + i, base - nu + (i + 1) % nu, base + (i + 1) % nu, base + i) for i in range(nu)]
        whole = fig.outward(verts, faces["helmet"] + faces["tape"], [centre])
        for mat, want in faces.items():
            part = Part(verts, want, whole.normals)
            bad = [t for t in part.tris if (verts[t[1]] - verts[t[0]]).cross(verts[t[2]] - verts[t[0]]).dot((verts[t[0]] + verts[t[1]] + verts[t[2]]) / 3 - centre) < 0]
            part.tris = [(a, c, b) if (a, b, c) in set(bad) else (a, b, c) for a, b, c in part.tris]
            add(g, mat, part.rigid("neck"))
        # Glasses round the brow
        n, verts, polys = (4 if far else 10), [], []
        for i in range(n + 1):
            a = math.radians(-68 + 136 * i / n)
            for y in (0.018, -0.02 + 0.008 * math.cos(a * 3) * 0):
                verts.append(place(math.sin(a) * (half.x + 0.006), y - 0.022, math.cos(a) * (half.z + 0.004) - 0.004))
        polys = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]
        lens = fig.outward(verts, polys, [centre])
        add(g, "glasses", lens.rigid("neck"))
        return g

    def shoes(far):
        g = {}
        for q, e in (("l", 1), ("r", -1)):
            a = joints[f"ankle_{q}"]
            ball = G(p.head(f"ball_{q}"))
            way = (ball - a)
            way = V((way.x, way.y, way.z)).normalized()
            down = V((0, -1, 0)) - way * V((0, -1, 0)).dot(way)
            down.normalize()
            # From the heel to the toe: how far along, how far down its middle is, half its width and half its height
            rows = [(-0.062, 0.05, 0.018, 0.02), (-0.05, 0.036, 0.032, 0.046), (-0.01, 0.026, 0.036, 0.058), (0.045, 0.04, 0.038, 0.046), (0.1, 0.055, 0.045, 0.034), (0.15, 0.064, 0.044, 0.026), (0.185, 0.069, 0.032, 0.02), (0.2, 0.072, 0.014, 0.012)]
            sides, verts, faces = (6 if far else 12), [], []
            foot = (ball - a).normalized()
            # (the foot's own slope is the ankle's to the ball's; the shoe's sole is nearer level)
            level = V((foot.x, foot.y + 0.3, foot.z)).normalized()
            down = (V((0, -1, 0)) - level * -level.y).normalized()
            side = level.cross(down)
            for t, d, w, h in rows:
                for k in range(sides):
                    b = 2 * math.pi * k / sides
                    c, s = math.cos(b), math.sin(b)
                    verts.append(a + level * t + down * (d + s * h * (0.8 if s > 0 else 1)) + side * c * w)
            for i in range(len(rows) - 1):
                for k in range(sides):
                    faces.append((i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k))
            faces += [tuple(range(sides)), tuple((len(rows) - 1) * sides + k for k in range(sides))]
            add(g, "shoe", fig.outward(verts, faces, [a + level * t + down * d for t, d, _, _ in rows]).rigid(f"ankle_{q}"))
        return g

    near = {"jersey": 1500, "jersey_accent": 320, "shorts": 1000, "skin": 2600, "socks": 260, "glove": 700, "hair": 200}
    levels = []
    for far in (False, True):
        g = {}
        for mat, obj in made.items():
            copy = obj.copy()
            copy.data = obj.data.copy()
            bpy.context.scene.collection.objects.link(copy)
            add(g, mat, bake(copy, near[mat] * (0.19 if far else 1)))
        for extra in (helmet(far), shoes(far)):
            for mat, parts in extra.items():
                for part in parts:
                    add(g, mat, part)
        levels.append(((0, 0, 0), g))
    return levels, joints


def preview(nodes, joints, folder):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    looks = {}
    for name, (value, rough, metal) in MATERIALS.items():
        m = looks[name] = bpy.data.materials.new(name)
        m.diffuse_color = [(((value >> s) & 255) / 255) ** 2.2 for s in (16, 8, 0)] + [1]
        m.roughness, m.metallic = rough, metal

    def show(node, at=V((0, 0, 0)), spin=0.0, level=False):
        for mat, parts in nodes[node][1].items():
            for part in parts:
                c, s = math.cos(spin), math.sin(spin)
                verts = [B(V((v.x, v.y * c - v.z * s, v.y * s + v.z * c)) + at) for v in part.verts]
                mesh = bpy.data.meshes.new(node)
                mesh.from_pydata(verts, [], part.tris)
                mesh.materials.append(looks[mat])
                mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
                mesh.normals_split_custom_set_from_vertices([B(V((n.x, n.y * c - n.z * s, n.y * s + n.z * c))) for n in part.normals])
                obj = bpy.data.objects.new(node, mesh)
                obj["set"] = node
                scene.collection.objects.link(obj)
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_backface_culling = True
    scene.display.shading.show_cavity = True
    scene.render.resolution_x, scene.render.resolution_y = 900, 900
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 60
    for who in ("man", "woman", "man_far"):
        for o in list(scene.objects):
            if o.type == "MESH":
                bpy.data.objects.remove(o)
        tail = "_far" if who.endswith("_far") else ""
        show("bicycle" + tail)
        show("wheel" + tail, FRONT)
        show("wheel" + tail, REAR)
        show("crank" + tail, CRANK)
        show(who)
        for view, eye, to in (("side", (-3.6, 1.0, 0), (0, 0.8, 0)), ("front", (1.7, 1.4, 2.6), (0, 0.85, 0)), ("back", (1.5, 1.5, -2.8), (0, 0.85, 0)), ("face", (0.75, 1.55, 1.75), (0, 1.25, 0.2))):
            cam.location = B(eye)
            cam.rotation_euler = (B(to) - B(eye)).to_track_quat("-Z", "Y").to_euler()
            scene.render.filepath = os.path.join(folder, f"{who}_{view}.png")
            bpy.ops.render.render(write_still=True)


def main():
    nodes, joints = {}, {}
    for far in (False, True):
        tail = "_far" if far else ""
        nodes["bicycle" + tail] = bicycle(far)
        nodes["wheel" + tail] = wheel(far)
        nodes["crank" + tail] = crank(far)
    nodes["pedal"] = pedal()
    for which in SHAPES:
        levels, own = rider(which)
        # (each its own joints: the woman's leg is not the man's)
        for tail, (pivot, g) in zip(("", "_far"), levels):
            for parts in g.values():
                for part in parts:
                    part.skin = [{f"{which}_{n}": w for n, w in row.items()} for row in part.skin]
            nodes[which + tail] = (pivot, g)
        joints.update({f"{which}_{n}": at for n, at in own.items()})
    counts = fig.write(OUT, nodes, MATERIALS, joints)
    print("CYCLIST", counts, os.path.getsize(OUT), "bytes")
    print("JOINTS", {n: [round(c, 3) for c in at] for n, at in joints.items()})
    if os.environ.get("TWISTY_PREVIEW"):
        preview(nodes, joints, os.environ["TWISTY_PREVIEW"])


main()
