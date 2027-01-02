# People and things at a halt beside the road, the nodes of assets/places/rest.glb (js/world/sights.js places them). From
# the owner's photos of the group's own halts, as postures only: plain figures, nobody's likeness.
#   looker    in black, a thumb in the pocket, looks out over the valley;  pale  in a white shirt, hands on hips
#   phone     in a dark red shirt, looks down at a phone;  talker  in a dark shirt, one hand up while they talk
#   percher   sits on a low wall (its top 0.44 m up, its middle at z = 0), turned to who stands before it
#   kit_dark, kit_pale  a helmet, a jacket thrown down and a pair of gloves, on the ground
#
# The people are one body each (MakeHuman's, as the cyclists': figure.py), dressed by cutting it at the hems and letting
# the cloth stand off it. Every node stands on its own origin, its front toward -z, the ground at y = 0.
#
#   BLENDER_USER_RESOURCES=<profile with MPFB> blender --background --factory-startup --python tools/blender/rest.py
#
# Set TWISTY_PREVIEW=<directory> for a render of each.
#
# Beside the file goes rest-rig.json, what a crash needs to throw them as it does a rider (js/world/bystander.js): each
# person's joints as they stand, and for each place of their skin the two joints it hangs on.
import base64
import json
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh
import bpy
from mathutils import Vector
from mathutils.kdtree import KDTree

import common
import figure as fig
from figure import B, G
from finds import ball, limb, previews
from village_kit import Shape, finish, hexc, scale

SEED = 2023
BUDGET = 2900
# (half of it to each triangle budget of a person's parts)
SHARE = {"shirt": 760, "trousers": 620, "skin": 720, "hair": 160, "shoes": 240}
BLACK, DENIM, WHITE, RED, NAVY, SAND = (hexc(c) for c in (0x1E1F22, 0x2A3442, 0xC9C8C2, 0x8E3634, 0x232C3C, 0x8C8069))
FINGERS = ("index", "middle", "ring", "pinky")
MAN = dict(gender=1.0, age=0.56, muscle=0.58, weight=0.6, height=0.55, proportions=0.6)
WOMAN = dict(gender=0.0, age=0.5, muscle=0.5, weight=0.45, height=0.6, proportions=0.6)

# The joints a fall moves, and whose each bone of the body is
JOINTS = ("seat", "neck", "shoulder_l", "elbow_l", "shoulder_r", "elbow_r", "hip_l", "knee_l", "ankle_l", "hip_r", "knee_r", "ankle_r")
OWNER = {"upperarm": "shoulder", "lowerarm": "elbow", "hand": "elbow", "thumb": "elbow", **{f: "elbow" for f in FINGERS}, "thigh": "hip", "calf": "knee", "foot": "ankle", "ball": "ankle"}
RIGS = {}


def owner(bone):
    """The joint of JOINTS that carries a bone of the body."""
    part = bone.split("_")[0]
    if part in ("neck", "head"):
        return JOINTS.index("neck")
    return JOINTS.index(f"{OWNER[part]}_{bone[-1]}" if part in OWNER else "seat")


def shod(part, joint):
    """A shoe round each foot in place of its toes: the hull of the foot near the ground, and one round the ankle."""
    layer = part.verts.layers.deform.active
    feet = {}
    for v in part.verts:
        feet.setdefault(v.co.x > 0, []).append((v.co.copy(), dict(v[layer].items())))
    bmesh.ops.delete(part, geom=part.verts[:], context="VERTS")
    for left, points in feet.items():
        ankle = joint("foot_l" if left else "foot_r")
        for ring in ([p for p in points if p[0].z < 0.062], [p for p in points if p[0].y > ankle.y - 0.055]):
            verts = []
            for co, weights in ring:
                v = part.verts.new((co.x, co.y, 0.0 if co.z < 0.022 else co.z + 0.006))
                for g, w in weights.items():
                    v[layer][g] = w
                verts.append(v)
            hull = bmesh.ops.convex_hull(part, input=verts)
            bmesh.ops.delete(part, geom=[v for v in {*hull["geom_interior"], *hull["geom_unused"]} if isinstance(v, bmesh.types.BMVert)], context="VERTS")
    bmesh.ops.recalc_face_normals(part, faces=part.faces[:])


def dressed(name, seed, build, colours, sleeve, pose, shares=SHARE):
    """A person as a Shape: `colours` {shirt, trousers, skin, hair, shoes}, `sleeve` how far down the arm the shirt goes (0
    to 1 to the elbow, 2 the wrist), a colour may be a function of (the place at rest, as Blender has it), `pose(p)` bends the skeleton (the figure looks along +z, its left +x)."""
    human, rig = fig.body(**build)
    rest = {b.name: (b.head_local.copy(), b.tail_local.copy()) for b in rig.data.bones}
    joint = lambda n: rest[n][0]
    groups, names = {g.index: g.name for g in human.vertex_groups}, {b.name for b in rig.data.bones}
    scalp = human.vertex_groups["scalp"].index if "scalp" in human.vertex_groups else -1
    bm = bmesh.new()
    bm.from_mesh(human.data)
    deform = bm.verts.layers.deform.active
    main = lambda v: max(((w, groups[g]) for g, w in v[deform].items() if groups[g] in names), default=(0, "pelvis"))[1]

    def cut(which, at, along):
        faces = [f for f in bm.faces if any(which(main(v)) for v in f.verts)]
        bmesh.ops.bisect_plane(bm, geom=list({x for f in faces for x in (f, *f.edges, *f.verts)}), plane_co=at, plane_no=along)

    collar, round_ = joint("neck_01") + Vector((0, 0, 0.008)), Vector((0, -0.4, 1)).normalized()
    cut(lambda n: n.startswith(("neck", "spine_03", "clav", "head")), collar, round_)
    # (the shirt hangs over the belt)
    hem, ankle = joint("pelvis").z + 0.0, joint("foot_l").z + 0.035
    cut(lambda n: n.startswith(("pelvis", "spine", "thigh")), Vector((0, 0, hem)), Vector((0, 0, 1)))
    ends = {}
    for q in "lr":
        a, b = ("upperarm", "lowerarm") if sleeve <= 1 else ("lowerarm", "hand")
        a, b, t = joint(f"{a}_{q}"), joint(f"{b}_{q}"), sleeve if sleeve <= 1 else sleeve - 1
        ends[q] = (a.lerp(b, t), (b - a).normalized())
        cut(lambda n, q=q: n in (f"upperarm_{q}", f"lowerarm_{q}", f"hand_{q}"), *ends[q])
        cut(lambda n, q=q: n in (f"calf_{q}", f"foot_{q}"), Vector((0, 0, ankle)), Vector((0, 0, 1)))

    def region(f):
        c, votes = f.calc_center_median(), [main(v) for v in f.verts]
        n = max(set(votes), key=votes.count)
        q = n[-1] if n[-2:] in ("_l", "_r") else ""
        if n in ("head", "neck_01") or (c - collar).dot(round_) > 0 and n.startswith(("spine", "clav")):
            return ("hair" if all(scalp in v[deform] for v in f.verts) else "skin") if (c - collar).dot(round_) > 0 else "shirt"
        if n.startswith(("upperarm", "lowerarm", "hand")) or n.split("_")[0] in (*FINGERS, "thumb"):
            return "shirt" if (c - ends[q][0]).dot(ends[q][1]) < 0 else "skin"
        if n.startswith(("foot", "ball", "calf")) and c.z < ankle:
            return "shoes"
        return "shirt" if c.z > hem and not n.startswith("calf") else "trousers"

    where = {f.index: region(f) for f in bm.faces}
    stand = {"shirt": 0.016, "trousers": 0.011, "shoes": 0.012, "hair": 0.011, "skin": 0.0}
    ease = {"shirt": 26, "trousers": 16, "shoes": 5, "hair": 3, "skin": 0}
    made = {}
    for mat in stand:
        # (the skin goes on a little way in under a hem, and so do the trousers under the shirt)
        part = bm.copy()
        part.faces.ensure_lookup_table()
        want = {i for i, m in where.items() if m == mat}
        if mat in ("skin", "trousers"):
            for _ in range(2):
                want |= {g.index for i in want for v in part.faces[i].verts for g in v.link_faces if where[g.index] in ("shirt", "hair", "trousers", "shoes")}
        bmesh.ops.delete(part, geom=[f for f in part.faces if f.index not in want], context="FACES")
        rim = [v for v in part.verts if v.is_boundary]
        inner = [v for v in part.verts if not v.is_boundary]
        for _ in range(ease[mat]):
            bmesh.ops.smooth_vert(part, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        part.normal_update()
        for v, n in [(v, v.normal.copy()) for v in part.verts]:
            v.co += n * (stand[mat] + (0.006 if mat == "shirt" and v.co.z < hem + 0.12 and abs(v.co.x) < 0.25 else 0))
        if mat == "trousers":
            # (cut straight from the knee down, not to the calf)
            knee = joint("calf_l").z + 0.05
            for v in part.verts:
                down = min(1.0, max(0.0, (knee - v.co.z) / (knee - ankle)))
                v.co += Vector((v.normal.x, v.normal.y, 0)) * 0.026 * down
        if mat == "shoes":
            shod(part, joint)
        if stand[mat] and mat != "shoes":
            new = bmesh.ops.extrude_edge_only(part, edges=[e for e in part.edges if e.is_boundary])["geom"]
            for v in (x for x in new if isinstance(x, bmesh.types.BMVert)):
                old = next((e.other_vert(v) for e in v.link_edges if e.other_vert(v) in rim), None)
                v.co -= (old.normal if old else v.normal) * (stand[mat] + 0.006)
        mesh = bpy.data.meshes.new(mat)
        part.to_mesh(mesh)
        part.free()
        obj = bpy.data.objects.new(mat, mesh)
        bpy.context.scene.collection.objects.link(obj)
        for g in human.vertex_groups:
            obj.vertex_groups.new(name=g.name)
        bend = obj.modifiers.new("pose", "ARMATURE")
        bend.object = rig
        made[mat] = obj
    bm.free()
    p = fig.Pose(rig)
    pose(p)
    sh = Shape(name, seed)
    turned = lambda v: [-G(v).x, G(v).y, -G(v).z]
    places = {"seat": p.head("pelvis"), "neck": p.head("neck_01"), "head": (p.head("head") + p.tail("head")) / 2}
    for q in "lr":
        for joint_, bone in (("shoulder", "upperarm"), ("elbow", "lowerarm"), ("wrist", "hand"), ("hip", "thigh"), ("knee", "calf"), ("ankle", "foot")):
            places[f"{joint_}_{q}"] = p.head(f"{bone}_{q}")
    rig_ = RIGS[name] = {"joints": {k: [round(c, 4) for c in turned(v)] for k, v in places.items()}, "skin": []}
    bones = {b.name for b in rig.data.bones}
    for mat, obj in made.items():
        if not obj.data.polygons:
            continue
        still = KDTree(len(obj.data.vertices))
        bent = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        for i, v in enumerate(bent.vertices):
            still.insert(v.co, i)
        still.balance()
        count = sum(len(f.vertices) - 2 for f in obj.data.polygons)
        thin = obj.modifiers.new("thin", "DECIMATE")
        thin.ratio = min(1.0, shares[mat] / max(1, count))
        bpy.context.view_layer.update()
        got = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = got.to_mesh()
        mesh.calc_loop_triangles()
        at = [Vector((-g.x, g.y, -g.z)) for g in (G(obj.matrix_world @ v.co) for v in mesh.vertices)]
        for v, co in zip(mesh.vertices, at):
            held = {}
            for g in v.groups:
                bone = obj.vertex_groups[g.group].name
                if bone in bones:
                    held[owner(bone)] = held.get(owner(bone), 0) + g.weight
            rig_["skin"].append((co, sorted(((w, k) for k, w in held.items()), reverse=True)[:2] or [(1, 0)]))
        for tri in mesh.loop_triangles:
            a, b, c = (at[i] for i in tri.vertices)
            n = (b - a).cross(c - a)
            if n.length < 1e-8:
                continue
            tone = colours[mat]
            if callable(tone):
                mid = sum((mesh.vertices[i].co for i in tri.vertices), Vector()) / 3
                tone = tone(obj.data.vertices[still.find(mid)[1]].co)
            sole = mat == "shoes" and (a.y + b.y + c.y) / 3 < 0.03
            sh.face([a, b, c], scale(tone, 0.5 if sole else 1.0), n)
        got.to_mesh_clear()
    for obj in (*made.values(), human, rig):
        bpy.data.objects.remove(obj, do_unlink=True)
    sh.rounded = True
    return sh


def legs(p, left, right, hips, lean=0.0):
    """The hips' middle at `hips`, the feet flat at (x, z) with their toes out a little."""
    r = math.radians
    p.turn("pelvis", Vector((1, 0, 0)), r(lean))
    if hips[1] is None:
        # (as high as the straighter leg allows: a person at rest does not stand with bent knees)
        leg = (p.head("calf_l") - p.head("thigh_l")).length + (p.head("foot_l") - p.head("calf_l")).length
        side = abs(p.head("thigh_l").x)
        hips = (hips[0], min(y + math.sqrt((leg * 0.994) ** 2 - (x - hips[0] - e * side) ** 2 - (z - hips[2]) ** 2) for (x, y, z), e in ((left, 1), (right, -1))), hips[2])
    p.move("pelvis", B(hips) - (p.head("thigh_l") + p.head("thigh_r")) / 2)
    for q, e, (x, y, z), out in (("l", 1, left, 0.25), ("r", -1, right, 0.25)):
        foot = B((x, y, z))
        p.reach(f"thigh_{q}", f"calf_{q}", f"foot_{q}", foot, B((0.12 * e, 0.1, 1)))
        p.aim(f"foot_{q}", foot + B((out * e, -0.45, 1)) * 0.1, f"ball_{q}")


def arm(p, q, wrist, pole, points, palm=None, curl=22):
    e = 1 if q == "l" else -1
    p.reach(f"upperarm_{q}", f"lowerarm_{q}", f"hand_{q}", B(wrist), B(pole))
    p.aim(f"hand_{q}", B(wrist) + B(points).normalized() * 0.1, f"middle_01_{q}")
    across = (p.head(f"pinky_01_{q}") - p.head(f"index_01_{q}")).normalized()
    for finger, more in zip(FINGERS, (0, 4, 8, 12)):
        for k in (1, 2, 3):
            p.turn(f"{finger}_0{k}_{q}", across, math.radians(curl + more) * e)


def nod(p, trunk, neck, turn=0.0):
    for name, a in (("spine_01", trunk * 0.3), ("spine_02", trunk * 0.35), ("spine_03", trunk * 0.35), ("neck_01", neck * 0.5), ("head", neck * 0.5)):
        p.turn(name, Vector((1, 0, 0)), math.radians(a))
    for name in ("neck_01", "head"):
        p.turn(name, Vector((0, 0, 1)), math.radians(turn / 2))


def looker():
    def pose(p):
        legs(p, (0.15, 0.085, 0.09), (-0.12, 0.085, -0.02), (-0.045, None, 0))
        nod(p, 1, 5, 12)
        arm(p, "l", (0.27, 0.87, 0.05), (0.5, 0, -1), (-0.1, -1, 0.15), curl=18)
        arm(p, "r", (-0.235, 0.985, 0.03), (-1, 0, -0.7), (0.3, -0.85, 0.35), curl=26)
    return dressed("looker", SEED, MAN, dict(shirt=BLACK, trousers=scale(BLACK, 0.85), skin=hexc(0xA9785C), hair=hexc(0x3A2A20), shoes=hexc(0x17181A)), 0.72, pose)


def pale():
    def pose(p):
        legs(p, (0.2, 0.085, -0.02), (-0.17, 0.085, 0.05), (0.03, None, 0.01))
        nod(p, -2, 2, -10)
        for q, e in (("l", 1), ("r", -1)):
            arm(p, q, (0.22 * e, 1.02, 0.03), (1 * e, 0, -0.5), (-0.5 * e, -0.5, 0.7), curl=14)
    return dressed("pale", SEED + 1, MAN, dict(shirt=WHITE, trousers=DENIM, skin=hexc(0x8A5B41), hair=hexc(0x1D1815), shoes=hexc(0x3A2C22)), 1.95, pose)


def phone():
    def pose(p):
        legs(p, (0.13, 0.085, 0.02), (-0.14, 0.085, 0), (0, None, 0))
        nod(p, 4, 24)
        arm(p, "l", (0.1, 1.17, 0.27), (0.7, -1, 0), (-0.45, 0.5, 0.5), curl=30)
        arm(p, "r", (-0.1, 1.14, 0.25), (-0.7, -1, 0), (0.45, 0.5, 0.5), curl=30)
    sh = dressed("phone", SEED + 2, WOMAN, dict(shirt=RED, trousers=SAND, skin=hexc(0xB58265), hair=hexc(0x2A211C), shoes=hexc(0xB9B6AE)), 1.95, pose)
    sh.box((-0.036, 1.2, -0.365), (0.036, 1.34, -0.353), hexc(0x121315), vary=0.02)
    return sh


def talker():
    def pose(p):
        legs(p, (0.16, 0.085, 0.06), (-0.16, 0.085, -0.03), (-0.02, None, 0.01))
        nod(p, 1, 0, 18)
        arm(p, "l", (0.28, 1.2, 0.29), (0.6, -1, -0.2), (-0.1, 0.8, 0.5), curl=12)
        arm(p, "r", (-0.27, 0.88, 0.06), (-0.5, -0.2, -1), (0.05, -1, 0.2))
    return dressed("talker", SEED + 3, MAN, dict(shirt=NAVY, trousers=BLACK, skin=hexc(0xB07F63), hair=hexc(0x5A422B), shoes=hexc(0x17181A)), 0.72, pose)


def percher():
    def pose(p):
        legs(p, (0.17, 0.085, 0.5), (-0.14, 0.085, 0.58), (0, 0.55, 0.0), lean=8)
        nod(p, 16, 4, -12)
        arm(p, "l", (0.13, 0.66, 0.38), (1, -0.3, -0.4), (-0.5, -0.1, 0.7))
        arm(p, "r", (-0.12, 0.66, 0.4), (-1, -0.3, -0.4), (0.5, -0.1, 0.7))
    return dressed("percher", SEED + 4, MAN, dict(shirt=BLACK, trousers=scale(BLACK, 0.9), skin=hexc(0xAF7D60), hair=hexc(0x241C18), shoes=hexc(0x17181A)), 0.72, pose)


def kit(name, seed, shell, jacket):
    sh = Shape(name, seed)
    # The helmet on its rim, its dark visor to the front, and a jacket dropped in folds with its sleeves out
    ball(sh, (-0.42, 0.14, -0.12), 0.15, shell, rows=12, sides=20, squash=(0.9, 0.96, 1.1), vary=0)
    ball(sh, (-0.42, 0.155, -0.2), 0.115, hexc(0x0E0F11), rows=10, sides=20, squash=(1.03, 0.45, 0.82), vary=0)
    for x, z, r, tall, wide in ((0.1, 0.05, 0.24, 0.42, 1.3), (0.3, -0.12, 0.17, 0.5, 1.2), (-0.02, 0.2, 0.15, 0.55, 1.4), (0.22, 0.2, 0.14, 0.7, 1.0)):
        ball(sh, (x, r * tall * 0.6, z), r, jacket, rows=6, sides=9, squash=(wide, tall, 1.0), vary=0.16)
    limb(sh, [((0.38, 0.08, 0.05), 0.075), ((0.62, 0.06, -0.1), 0.065), ((0.72, 0.045, -0.32), 0.045)], jacket, sides=7)
    limb(sh, [((-0.1, 0.08, 0.22), 0.07), ((-0.3, 0.055, 0.42), 0.055)], jacket, sides=7)
    for s in (0, 1):
        ball(sh, (-0.16 + 0.11 * s, 0.025, -0.32 - 0.07 * s), 0.055, hexc(0x17181A), rows=4, sides=7, squash=(0.8, 0.45, 1.5), vary=0.1)
    sh.rounded = True
    return sh


def rigged(path):
    """Writes RIGS beside the finished file: `skin` has three bytes (joint, joint, the first one's share) for each place a
    node has a corner at, the places in the order of their whole millimetres (x, then y, then z)."""
    with open(path, "rb") as f:
        raw = f.read()
    size = struct.unpack("<I", raw[12:16])[0]
    doc, data = json.loads(raw[20:20 + size]), raw[28 + size:]
    out = {}
    for node in doc["nodes"]:
        rig = RIGS.get(node["name"])
        if not rig:
            continue
        tree = KDTree(len(rig["skin"]))
        for i, (co, _) in enumerate(rig["skin"]):
            tree.insert(co, i)
        tree.balance()
        spots = set()
        for part in doc["meshes"][node["mesh"]]["primitives"]:
            a = doc["accessors"][part["attributes"]["POSITION"]]
            view = doc["bufferViews"][a["bufferView"]]
            for i in range(a["count"]):
                spots.add(struct.unpack_from("<3h", data, view.get("byteOffset", 0) + a.get("byteOffset", 0) + i * view.get("byteStride", 8)))
        code = bytearray()
        for spot in sorted(spots):
            held = rig["skin"][tree.find([c / 1000 for c in spot])[1]][1]
            (w, one), (u, two) = held[0], held[1] if len(held) > 1 else (0, held[0][1])
            code += bytes((one, two, round(255 * w / (w + u)) if w + u else 255))
        out[node["name"]] = {"joints": rig["joints"], "skin": base64.b64encode(bytes(code)).decode()}
    with open(os.path.splitext(path)[0] + "-rig.json", "w") as f:
        json.dump({"order": JOINTS, "people": out}, f, separators=(",", ":"))
        f.write("\n")


if __name__ == "__main__":
    bpy.ops.preferences.addon_enable(module="bl_ext.user_default.mpfb")
    people = [looker(), pale(), phone(), talker(), percher()]
    common.reset(SEED)
    preview = os.environ.pop("TWISTY_PREVIEW", None)
    finish(os.path.join(common.ASSETS, "places", "rest.glb"), [*people, kit("kit_dark", SEED + 5, hexc(0x1B1C1F), BLACK), kit("kit_pale", SEED + 6, hexc(0xB9BBB8), scale(BLACK, 1.3))], SEED, BUDGET, reach=0.7, normals=True)
    rigged(os.path.join(common.ASSETS, "places", "rest.glb"))
    if preview:
        eye = ((-1.4, 1.5, -3.2), (0, 0.85, 0))
        previews(preview, {**{name: eye for name in ("looker", "pale", "phone", "talker")}, "percher": ((-1.4, 1.2, -2.4), (0, 0.6, 0)), "kit_dark": ((-0.6, 1.1, -1.7), (0.1, 0.05, 0)), "kit_pale": ((-0.6, 1.1, -1.7), (0.1, 0.05, 0))})
