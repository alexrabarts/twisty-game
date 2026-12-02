# Shared parts of the roadworks' modelled props that are built with the car kit (roadworks_van.py,
# roadworks_welfare.py): the finishes and the few materials that draw them, the occlusion bake, the colours in the
# vertex colours, and the file of three levels (`lod0`, `lod1`, `lod2`, each one mesh node `<name>_lodN`).
#
# Colours are in the vertex colours (each finish's colour times the baked occlusion), so the finishes that share a
# surface (matte plastic, metal, lamp lens) are one material and one draw call. Every material is one sided.
import math
import os

import bpy
from mathutils import Matrix, Vector

import bike_kit
import common
from bike_kit import pack_colours, render

# Finishes: (sRGB colour, the material that draws it). The colour goes into the vertex colours; a material's own
# colour is white, but for the paint, which keeps its colour and takes the occlusion alone
FINISHES = {
    "paint": (0xFFFFFF, "paint"),
    "trim": (0x1F2124, "plastic"),
    "vent": (0x0E0F11, "plastic"),
    "rubber": (0x1A1A1B, "plastic"),
    "interior": (0x6A6F75, "plastic"),
    "bulkhead": (0x80858B, "plastic"),
    "seat": (0x4A4E55, "plastic"),
    "dash": (0x34373C, "plastic"),
    "plate": (0xF0F0EA, "plastic"),
    "chev_red": (0xC4161C, "plastic"),
    "chev_yellow": (0xF2C400, "plastic"),
    "rim": (0x8F9398, "metal"),
    "alu": (0xB9BDC1, "metal"),
    "ladder": (0x6C7278, "metal"),
    "gap": (0x3C4045, "plastic"),
    "lamp": (0xD7DDE2, "lens"),
    "tail": (0xA8121A, "lens"),
    "amber": (0xFF9200, "lens"),
    "glass": (0xFFFFFF, "glass"),
    # The welfare corner (roadworks_welfare.py): the toilet's moulded blue and its pale roof, the cabin's painted
    # sheet, its door, its dark frame and the dark glass of its windows (no inside: the cabin's blinds are down)
    "blue": (0x2A5D9C, "plastic"),
    "blue_dark": (0x234F88, "plastic"),
    "roof": (0xEEECE4, "plastic"),
    "panel": (0xC9CECC, "plastic"),
    "door": (0x8E9497, "plastic"),
    "frame": (0x3A3D41, "plastic"),
    "smoke": (0x1A2127, "lens"),
    "blind": (0xD8D3C2, "plastic"),
}
# The materials: (sRGB colour, roughness, metalness)
MATERIALS = {
    "paint": (0xC2C5C4, 0.32, 0.0),
    "plastic": (0xFFFFFF, 0.72, 0.0),
    "metal": (0xFFFFFF, 0.38, 0.7),
    "lens": (0xFFFFFF, 0.14, 0.0),
    "glass": (0x2C3338, 0.05, 0.0),
}
# The further a level is seen, the fewer materials: each is a draw call and a mesh in the window's count
MERGE = ({}, {"metal": "plastic"}, {"metal": "plastic", "lens": "plastic"})

for _name, (_colour, _) in FINISHES.items():
    bike_kit.MATERIALS.setdefault("rw_" + _name, (_colour, 0.5, 0.0))



def blender(p):
    return Vector((p[0], -p[2], p[1]))


def game(v):
    return Vector((v.x, v.z, -v.y))


def linear(hex_colour):
    out = []
    for shift in (16, 8, 0):
        c = ((hex_colour >> shift) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return out


def group_material(name):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    colour, rough, metal = MATERIALS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*linear(colour), 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    # One sided, every one: the inside's lining faces in, a hair inside the shell, and drawn from both sides it would
    # fight the shell
    m.use_backface_culling = True
    if name == "glass":
        # See-through and one sided in the file (the game draws it as Roadworks.smokedGlass)
        bsdf.inputs["Alpha"].default_value = 0.5
        m.surface_render_method = "BLENDED"
        m.use_backface_culling = True
    return m


def join(objects, name):
    common.select_only(objects, objects[0])
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    return obj


def occlude(level, solid, laid, others):
    """Ambient occlusion into each corner's colour over a short reach, a laid part never shading the panel under it,
    the other levels out of the way."""
    k = level
    world = bpy.data.worlds.new("bake")
    world.light_settings.distance = 0.3
    k.scene.world = world
    k.scene.render.bake.target = "VERTEX_COLORS"
    for o in others:
        o.hide_render = True
    for obj, hide in ((solid, [laid]), (laid, [])):
        if obj is None:
            continue
        attribute = obj.data.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
        obj.data.color_attributes.active_color = attribute
        obj.data.color_attributes.render_color_index = obj.data.color_attributes.find("ao")
        for h in hide:
            if h is not None:
                h.hide_render = True
        common.select_only([obj])
        bpy.ops.object.bake(type="AO")
        for h in hide:
            if h is not None:
                h.hide_render = False
    for o in others:
        o.hide_render = False


def tint(obj, detail):
    """Each corner's colour as its finish's colour times the occlusion; each face then takes its finish's material."""
    mesh = obj.data
    ao = mesh.color_attributes["ao"]
    values = [0.0] * (len(mesh.vertices) * 4)
    ao.data.foreach_get("color", values)
    shade = [0.35 + 0.65 * min(1.0, values[i * 4] * 1.15) ** 1.3 for i in range(len(mesh.vertices))]
    finishes = [m.name[3:] if m.name.startswith("rw_") else m.name for m in mesh.materials]
    groups = []
    for f in finishes:
        g = FINISHES[f][1]
        groups.append(MERGE[detail].get(g, g))
    order = sorted(set(groups))
    colour = mesh.color_attributes.new("colour", "FLOAT_COLOR", "CORNER")
    out = [0.0] * (len(mesh.loops) * 4)
    for p in mesh.polygons:
        f = finishes[p.material_index]
        rgb = linear(FINISHES[f][0])
        for li in p.loop_indices:
            s = shade[mesh.loops[li].vertex_index]
            out[li * 4:li * 4 + 4] = (rgb[0] * s, rgb[1] * s, rgb[2] * s, 1.0)
    colour.data.foreach_set("color", out)
    remap = [order.index(g) for g in groups]
    indices = [remap[p.material_index] for p in mesh.polygons]
    mesh.materials.clear()
    for g in order:
        mesh.materials.append(group_material(g))
    mesh.polygons.foreach_set("material_index", indices)
    mesh.color_attributes.remove(mesh.color_attributes["ao"])
    mesh.color_attributes.active_color = mesh.color_attributes["colour"]
    mesh.color_attributes.render_color_index = mesh.color_attributes.find("colour")
    return order


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def bounds(obj):
    vs = [game(v.co) for v in obj.data.vertices]
    return {a: (min(getattr(v, a) for v in vs), max(getattr(v, a) for v in vs)) for a in "xyz"}



def finish(k, label, out, box, budget, max_bytes, turn=0.0, preview=(), length=1.0):
    """Bakes, colours and writes the three levels k built under the nodes lod0, lod1, lod2; `turn` (radians about y)
    turns them as the roadworks stand them, `length` scales them along z. Fails over a level's budget, outside the
    box or over the bytes."""
    levels = {}
    joined = {}
    for d in (0, 1, 2):
        name = f"lod{d}"
        parts = k.nodes[name]
        solid = [p for p in parts if p.name not in k.laid]
        laid = [p for p in parts if p.name in k.laid]
        joined[d] = (join(solid, f"{label}_{name}_solid"), join(laid, f"{label}_{name}_laid") if laid else None)
    for d in (0, 1, 2):
        others = [o for e, pair in joined.items() if e != d for o in pair if o is not None]
        occlude(k, joined[d][0], joined[d][1], others)
    for d in (0, 1, 2):
        name = f"lod{d}"
        objs = [o for o in joined[d] if o is not None]
        obj = join(objs, f"{label}_{name}")
        if turn:
            obj.data.transform(Matrix.Rotation(turn, 4, "Z"))
        if length != 1.0:
            obj.data.transform(Matrix.Diagonal((1.0, length, 1.0, 1.0)))
        obj.data.validate()
        tint(obj, d)
        obj.data.shade_smooth()
        obj.data.set_sharp_from_angle(angle=math.radians(38))
        group = bpy.data.objects.new(name, None)
        k.scene.collection.objects.link(group)
        obj.parent = group
        levels[name] = (obj, group)
        tris = triangles(obj)
        extent = bounds(obj)
        print(f"{label} {name}: {tris} triangles, box {extent}")
        if tris > budget[name]:
            raise SystemExit(f"{label} {name}: {tris} triangles is over its budget of {budget[name]}")
        for axis, (lo, hi) in box.items():
            if extent[axis][0] < lo - 1e-3 or extent[axis][1] > hi + 1e-3:
                raise SystemExit(f"{label} {name}: {axis} {extent[axis]} leaves the physics box {box[axis]}")
    objects = [levels[n][0] for n in ("lod0", "lod1", "lod2")]
    groups = [levels[n][1] for n in ("lod0", "lod1", "lod2")]
    common.export_glb(out, objects + groups, colours=True, texcoords=False, normals=True)
    size = pack_colours(out, unit=0.0001)
    print(f"{label}: {out}, {size} bytes")
    where = os.environ.get("TWISTY_PREVIEW")
    if where and preview:
        os.makedirs(where, exist_ok=True)
        for obj, group in levels.values():
            obj.hide_render = obj is not levels["lod0"][0]
        for view, eye, target in preview:
            render(k.scene, os.path.join(where, f"{label}-{view}.png"), eye, target, lens=50)
        for obj, group in levels.values():
            obj.hide_render = True
    if size > max_bytes:
        raise SystemExit(f"{label}: {size} bytes is over {max_bytes}")
    return levels
