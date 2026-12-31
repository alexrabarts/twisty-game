"""A figure with one body over a skeleton, for the game: posing the base body, cutting it into skin and clothes, and a small
glTF writer whose joints are plain points (js/sceneassets.js reads no turned node).

The base body is MakeHuman's (its shapes are CC0), made in Blender with the MPFB add-on by `body(...)`. Points are written in
the game's axes: x to the figure's left, y up, z forward, metres; `B` turns them into Blender's.
"""

import json
import math
import struct

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

UNIT = 0.0001


def B(p):
    return Vector((p[0], -p[2], p[1]))


def G(p):
    return Vector((p[0], p[2], -p[1]))


def body(**shape):
    """MakeHuman's body with the shape's sliders and its skeleton. Needs the MPFB add-on in the running profile."""
    from bl_ext.user_default.mpfb.services.humanservice import HumanService
    from bl_ext.user_default.mpfb.services.targetservice import TargetService
    macro = TargetService.get_default_macro_info_dict()
    macro.update(shape)
    macro["race"] = dict(asian=0.0, caucasian=1.0, african=0.0)
    # (the skeleton is fitted to the helper points: without them it stands at default places, out of the body)
    human = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
    rig = HumanService.add_builtin_rig(human, "game_engine")
    bpy.ops.object.select_all(action="DESELECT")
    bpy.context.view_layer.objects.active = human
    human.select_set(True)
    if human.data.shape_keys:
        bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for modifier in list(human.modifiers):
        if modifier.type == "MASK":
            bpy.ops.object.modifier_apply(modifier=modifier.name)
    return human, rig


class Pose:
    """The skeleton posed by where its bones point."""

    def __init__(self, rig):
        self.rig, self.bones = rig, rig.pose.bones
        for bone in self.bones:
            bone.rotation_mode = "QUATERNION"

    def head(self, name):
        bpy.context.view_layer.update()
        return self.bones[name].head.copy()

    def tail(self, name):
        bpy.context.view_layer.update()
        return self.bones[name].tail.copy()

    def spin(self, name, q):
        bpy.context.view_layer.update()
        bone = self.bones[name]
        m, at = bone.matrix.copy(), Matrix.Translation(bone.head.copy())
        bone.matrix = at @ q.to_matrix().to_4x4() @ at.inverted() @ m
        bpy.context.view_layer.update()

    def turn(self, name, axis, angle):
        self.spin(name, Quaternion(axis, angle))

    def move(self, name, by):
        bpy.context.view_layer.update()
        bone = self.bones[name]
        bone.matrix = Matrix.Translation(by) @ bone.matrix
        bpy.context.view_layer.update()

    def aim(self, name, to, child=None):
        """Turn a bone so that its child's joint (else its own tail) lies toward `to`."""
        head = self.head(name)
        end = self.head(child) if child else self.tail(name)
        self.spin(name, (end - head).rotation_difference(to - head))

    def reach(self, upper, lower, end, target, pole):
        """Two bones to a target, the joint between them toward `pole`."""
        a, b, c = self.head(upper), self.head(lower), self.head(end)
        knee = bend(a, target, (b - a).length, (c - b).length, pole)
        self.aim(upper, knee, lower)
        self.aim(lower, target, end)


def bend(a, c, one, two, pole):
    """Where the joint of a two-part limb from a to c is."""
    line = c - a
    d = min(line.length, (one + two) * 0.999)
    along = line.normalized()
    share = (one * one - two * two + d * d) / (2 * d)
    out = (pole - along * pole.dot(along)).normalized()
    return a + along * share + out * math.sqrt(max(0.0, one * one - share * share))


class Part:
    """Corners, normals and faces of one material; `skin`: per corner {joint: share}."""

    def __init__(self, verts, faces, normals=None, skin=None):
        self.verts = [Vector(v) for v in verts]
        tris = []
        for face in faces:
            for k in range(1, len(face) - 1):
                tris.append((face[0], face[k], face[k + 1]))
        self.tris = [t for t in tris if (self.verts[t[1]] - self.verts[t[0]]).cross(self.verts[t[2]] - self.verts[t[0]]).length > 1e-10]
        if normals is None:
            normals = [Vector() for _ in self.verts]
            for a, b, c in self.tris:
                n = (self.verts[b] - self.verts[a]).cross(self.verts[c] - self.verts[a])
                for i in (a, b, c):
                    normals[i] += n
        self.normals = [Vector(n).normalized() if Vector(n).length > 1e-9 else Vector((0, 1, 0)) for n in normals]
        self.skin = skin

    def rigid(self, joint):
        self.skin = [{joint: 1.0}] * len(self.verts)
        return self


def tube(points, radius, sides=8, flat=1.0, caps=True):
    """A tube through points; `radius` one or one a point; `flat` squashes it along the up side of its ring."""
    points = [Vector(p) for p in points]
    radii = radius if isinstance(radius, (list, tuple)) else [radius] * len(points)
    verts, faces, side = [], [], None
    for i, p in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        if side is None:
            side = along.cross(Vector((0, 1, 0)) if abs(along.y) < 0.9 else Vector((0, 0, 1))).normalized()
        side = (side - along * side.dot(along)).normalized()
        up = side.cross(along)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(p + side * math.cos(a) * radii[i] + up * math.sin(a) * radii[i] * flat)
    for i in range(len(points) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    if caps:
        faces.append(tuple(range(sides))[::-1])
        faces.append(tuple((len(points) - 1) * sides + k for k in range(sides)))
    return outward(verts, faces, points)


def outward(verts, faces, spine):
    """A closed part whose faces look away from its spine."""
    out = []
    for face in faces:
        a, b, c = (verts[i] for i in face[:3])
        mid = sum((verts[i] for i in face), Vector()) / len(face)
        near = min(spine, key=lambda p: (p - mid).length)
        n = (b - a).cross(c - a)
        out.append(face if n.dot(mid - near) >= 0 or len(face) > 4 else face[::-1])
    return Part(verts, out)


def lathe(profile, sides, at=(0, 0, 0)):
    """A profile of (radius, x) turned round the x axis through `at`."""
    at = Vector(at)
    verts, faces, n = [], [], len(profile)
    for k in range(sides):
        a = 2 * math.pi * k / sides
        for r, x in profile:
            verts.append(at + Vector((x, r * math.cos(a), r * math.sin(a))))
    for k in range(sides):
        for i in range(n - 1):
            a, b = k * n + i, ((k + 1) % sides) * n + i
            faces.append((a, b, b + 1, a + 1))
    return Part(verts, faces)


def flip(part):
    part.tris = [(a, c, b) for a, b, c in part.tris]
    part.normals = [-n for n in part.normals]
    return part


def join(parts):
    verts, tris, normals, skin = [], [], [], []
    for p in parts:
        base = len(verts)
        verts += p.verts
        normals += p.normals
        tris += [tuple(i + base for i in t) for t in p.tris]
        skin += p.skin or []
    out = Part([], [])
    out.verts, out.tris, out.normals, out.skin = verts, tris, normals, skin or None
    return out


def write(path, nodes, materials, joints):
    """nodes {name: (pivot, {material: [parts]})}, materials {name: (0xRRGGBB, roughness, metalness)}, joints {name: point}.
    A skinned node's joints stand unturned at their points when it is as modelled."""
    names, order = list(materials), list(joints)
    doc = {"asset": {"version": "2.0"}, "scene": 0, "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"], "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "materials": []}
    chunks, size = [], 0

    def add(array, kind, stride=None, **more):
        nonlocal size
        blob = array.tobytes()
        blob += b"\0" * (-len(blob) % 4)
        view = {"buffer": 0, "byteOffset": size, "byteLength": len(blob)}
        if stride:
            view["byteStride"] = stride
        doc["bufferViews"].append(view)
        size += len(blob)
        chunks.append(blob)
        codes = {"int8": 5120, "uint8": 5121, "int16": 5122, "uint16": 5123}
        doc["accessors"].append({"bufferView": len(doc["bufferViews"]) - 1, "componentType": codes[array.dtype.name], "count": len(array), "type": kind, **more})
        return len(doc["accessors"]) - 1

    lin = lambda v: v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    for name in names:
        value, rough, metal = materials[name]
        rgb = [round(lin(((value >> s) & 255) / 255), 4) for s in (16, 8, 0)]
        doc["materials"].append({"name": name, "pbrMetallicRoughness": {"baseColorFactor": rgb + [1], "roughnessFactor": rough, "metallicFactor": metal}})
    counts = {}
    for name, (pivot, groups) in nodes.items():
        primitives = []
        for mat, parts in groups.items():
            part = join(parts)
            counts[name] = counts.get(name, 0) + len(part.tris)
            place = np.zeros((len(part.verts), 4), np.int16)
            place[:, :3] = np.round((np.array([tuple(v) for v in part.verts]) - np.array(pivot)) / UNIT)
            turn = np.zeros((len(part.verts), 4), np.int8)
            turn[:, :3] = np.round(np.array([tuple(n) for n in part.normals]) * 127)
            low, high = place[:, :3].min(0), place[:, :3].max(0)
            at = {"POSITION": add(place, "VEC3", 8, min=[int(v) for v in low], max=[int(v) for v in high]), "NORMAL": add(turn, "VEC3", 4, normalized=True)}
            if part.skin:
                bones, shares = np.zeros((len(part.verts), 4), np.uint8), np.zeros((len(part.verts), 4), np.uint8)
                for i, row in enumerate(part.skin):
                    top = sorted(row.items(), key=lambda item: -item[1])[:4]
                    whole = sum(w for _, w in top)
                    left = 255
                    for k, (joint, w) in enumerate(top):
                        bones[i, k] = order.index(joint)
                        shares[i, k] = min(left, round(255 * w / whole)) if k else 0
                        left -= int(shares[i, k])
                    shares[i, 0] = left
                at["JOINTS_0"] = add(bones, "VEC4")
                at["WEIGHTS_0"] = add(shares, "VEC4", normalized=True)
            primitives.append({"attributes": at, "indices": add(np.array(part.tris, np.uint16).reshape(-1), "SCALAR"), "material": names.index(mat)})
        doc["meshes"].append({"name": name, "primitives": primitives})
        doc["nodes"].append({"name": name, "mesh": len(doc["meshes"]) - 1, "translation": [round(v, 5) for v in pivot], "scale": [UNIT] * 3})
        if any(p.skin for parts in groups.values() for p in parts):
            doc["nodes"][-1]["skin"] = 0
    first = len(doc["nodes"])
    for name, at in joints.items():
        doc["nodes"].append({"name": name, "translation": [round(v, 5) for v in at]})
    if order:
        doc["skins"] = [{"joints": list(range(first, first + len(order)))}]
    doc["scenes"] = [{"nodes": list(range(len(doc["nodes"])))}]
    doc["buffers"] = [{"byteLength": size}]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    blob = b"".join(chunks)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(blob)) + struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(blob), 0x004E4942) + blob)
    return counts
