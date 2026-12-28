# The light models a car park draws past its nearest few cars (js/world/carpark.js): the hatchback, the estate and the van as built
# (assets/cars/<kind>.glb), their body, lamps and four wheels joined into one node `far` and thinned to about BUDGET
# triangles. The sports car, the camper and the coach have far levels of their own.
#
# blender -b --factory-startup -P tools/blender/car_parked.py [-- estate]
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common  # noqa: E402

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
BUDGET = 1000
# The wheels: half the track, the hubs' height and the axles (js/carmodels.js LAYOUT)
TRACK, HUB, AXLES = 0.76, 0.32, (1.35, -1.35)


def triangles(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


# Collapses edges until the object has about `most` triangles
def thin(obj, most):
    ratio = most / triangles(obj)
    if ratio >= 1:
        return
    bpy.context.view_layer.objects.active = obj
    # (the file splits its vertices at every hard edge: joined again, or the collapse opens a gap along each)
    weld = obj.modifiers.new("weld", "WELD")
    weld.merge_threshold = 0.0005
    bpy.ops.object.modifier_apply(modifier="weld")
    mod = obj.modifiers.new("thin", "DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.modifier_apply(modifier="thin")


def build(kind):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "assets", "cars", f"{kind}.glb"))
    objects = {o.name: o for o in bpy.context.scene.objects if o.type == "MESH"}
    wheel = objects.pop("wheel")
    thin(wheel, 60)
    thin(objects["body"], BUDGET - 4 * 60 - 120)
    parts = list(objects.values())
    # Blender's z is up and the car faces -y as the reader's +z
    for z in AXLES:
        for side in (1, -1):
            hub = wheel.copy()
            hub.data = wheel.data.copy()
            hub.location = (side * TRACK, -z, HUB)
            hub.rotation_mode = "XYZ"
            hub.rotation_euler = (0, 0, 0 if side > 0 else 3.141592653589793)
            bpy.context.collection.objects.link(hub)
            parts.append(hub)
    bpy.data.objects.remove(wheel)
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = objects["body"]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    far = bpy.context.view_layer.objects.active
    far.name = far.data.name = "far"
    # (a collapse can leave two faces on one edge pair, which the exporter warns of)
    far.data.validate()
    path = os.path.join(ROOT, "assets", "cars", f"{kind}_far.glb")
    common.export_glb(path, [far], colours=True, texcoords=False)
    size = far.dimensions
    print(f"{kind}_far: {triangles(far)} triangles, {size.x:.2f} x {size.y:.2f} x {size.z:.2f} m, {os.path.getsize(path)} bytes")


for name in sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ("hatchback", "estate", "van"):
    build(name)
