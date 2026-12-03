# The traffic sports car: a two-door coupe of no real maker, 4.37 m long,
# 1.9 m wide and 1.25 m high. A long bonnet, the cabin set back over the rear
# axle, a fastback roof onto a short tail with a lip; hips over the rear
# wheels, an intake ahead of each, slim lamps, a diffuser and two exhausts.
# The glass is see-through (the file marks it blended) over a simple cabin:
# two bucket seats, the dashboard and the wheel, door cards, a headliner.
# The wheels are large alloys (0.32 m tyres on 0.245 m rims) on the hubs
# Car.createCarModel has (js/traffic.js), set 4 cm further out on the axle
# for the wider track; the brake discs turn with them, the callipers are on
# the body. `body_far` and `wheel_far` are the far level (js/carmodels.js).
#   blender --background --factory-startup --python tools/blender/car_sports.py
# TWISTY_CAR_OUT=<file> writes a candidate build elsewhere.
import json
import math
import os
import struct
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import bike_kit  # noqa: E402
from car_kit import HUB, Body, CarKit, preview  # noqa: E402
from common import ASSETS  # noqa: E402

OUT = os.environ.get("TWISTY_CAR_OUT") or os.path.join(ASSETS, "cars", "sports.glb")
AXLE, TRACK = 1.35, 0.76
# The tyre's middle on the axle, out from the hub the game spins it on
OUTSET = 0.04
RIM = 0.245
NOSE, TAIL = 2.17, -2.17

bike_kit.MATERIALS.update({
    # Gunmetal wheels, the lip a little brighter than the face
    "rim": (0x55595F, 0.32, 0.75),
    "chrome": (0x8A8E94, 0.2, 0.9),
    "interior": (0x303236, 0.85, 0.0),
    "dash": (0x1D1F23, 0.6, 0.1),
    # A plate in the light of the scene, not a white lamp
    "plate": (0x9C9E9A, 0.65, 0.05),
    "steel": (0x8C9096, 0.3, 0.95),
    # A cast-iron disc, darker than the polished spokes in front of it
    "disc": (0x6E7176, 0.45, 0.85),
    # Seats in a dark tan leather, apart from the grey lining
    "seat": (0x5A3E2C, 0.6, 0.0),
    "glass": (0x1C2833, 0.05, 0.0),
    # The far level's glass: dark and solid, as there is no cabin behind it
    "glass_far": (0x141C24, 0.08, 0.3),
})
# How much of the light behind the glass it stops (glTF alpha, blended)
GLASS_ALPHA = 0.5

# The lines, all with knots at the same stations so the shell has few
Z = [TAIL, -2.15, -2.12, -2.0, -1.55, -1.25, -0.95, -0.65, -0.4, -0.1, 0.1, 0.5, 0.9, 1.8, 2.0, 2.1, 2.15, NOSE]
TOP = list(zip(Z, [0.9, 0.975, 0.995, 1.0, 1.02, 1.1, 1.18, 1.235, 1.25, 1.24, 1.205, 0.965, 0.925, 0.79, 0.7, 0.6, 0.5, 0.4]))
BELT = [(-2.2, 0.9), (-1.55, 0.92), (-0.95, 0.9), (0.5, 0.855), (1.8, 0.77), (2.2, 0.66)]
LO = list(zip(Z, [0.34, 0.25, 0.19, 0.15, 0.13, 0.115, 0.11, 0.11, 0.11, 0.11, 0.11, 0.11, 0.11, 0.11, 0.115, 0.13, 0.17, 0.22]))
WIDTH = list(zip(Z, [0.64, 0.83, 0.9, 0.945, 0.955, 0.94, 0.925, 0.915, 0.912, 0.912, 0.915, 0.93, 0.942, 0.925, 0.875, 0.8, 0.7, 0.54]))
ROOF, ROOF_HALF = 1.25, 0.56
ARCH = 0.355
# Side glass from the quarter to the A-pillar, with the frameless door's rear edge
GLASS = (-1.25, 0.5)
QUARTER = (-0.71, -0.65)
SCREEN = (0.1, 0.5)
REAR_SCREEN = (-1.55, -0.65)
DOOR = (0.5, -0.8)


# The car kit's body with the side sculpted: a crisp shoulder, and the lower
# door drawn in under it so the light breaks along the side
class SportsBody(Body):
    def ring(self, z):
        ring = super().ring(z)
        sill, belt = ring[2][1], ring[6][1]
        if belt - sill > 0.3:
            ring[3] = (ring[3][0] * 0.96, ring[3][1])
            ring[4] = (ring[4][0] * 0.985, ring[4][1] + 0.05)
            ring[5] = (ring[5][0] * 1.015, ring[5][1])
        return ring


def finish(z, row):
    if row < 2:
        return "vent"
    if row == 2:
        return "trim"
    if row < 6:
        return "paint"
    if row == 6:
        if QUARTER[0] < z < QUARTER[1]:
            return "trim"
        return "glass" if GLASS[0] < z < GLASS[1] else "paint"
    if row > 7 and (SCREEN[0] < z < SCREEN[1] or REAR_SCREEN[0] < z < REAR_SCREEN[1]):
        return "glass"
    return "paint"


def far_finish(z, row):
    name = finish(z, row)
    return "glass_far" if name == "glass" else name


def wheel(k, centre):
    cx, cy, cz = centre
    seg = 18
    half = 0.125
    tyre = [(RIM + 0.004, -half * 0.86), (0.3, -half), (0.319, -half * 0.55), (0.319, half * 0.55), (0.3, half), (RIM + 0.004, half * 0.86)]
    k.lathe(tyre, centre, "rubber", axis="x", seg=seg, sharp=50)
    # The polished lip, then the dark barrel closed at the back
    k.lathe([(RIM + 0.006, half * 0.86), (RIM - 0.02, half * 0.92)], centre, "chrome", axis="x", seg=seg, sharp=40)
    k.lathe([(RIM - 0.02, half * 0.92), (RIM - 0.02, -half * 0.8), (0.0, -half * 0.8)], centre, "dark_metal", axis="x", seg=12, sharp=40)
    # The disc, behind the spokes
    k.lathe([(0.175, half * 0.05), (0.0, half * 0.05)], centre, "disc", axis="x", seg=12, sharp=40)
    # Five broad spokes, flaring out to the lip and dished in toward the hub
    for i in range(5):
        a = 2 * math.pi * i / 5
        radial = Vector((0, math.cos(a), math.sin(a)))
        across = Vector((0, -math.sin(a), math.cos(a)))
        verts = []
        for r, w, x in ((0.045, 0.022, half * 0.82), (RIM - 0.006, 0.05, half * 0.72)):
            for depth in (0.0, -0.03):
                for side in (-1, 1):
                    verts.append(Vector((cx + x + depth, cy, cz)) + radial * r + across * (side * w))
        faces = [(0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5), (0, 2, 3, 1), (4, 5, 7, 6)]
        k.emit(verts, faces, "rim", sharp=30)
    k.cylinder(0.062, 0.035, (cx + half * 0.82, cy, cz), "rim", axis="x", seg=10)


def far_wheel(k, centre):
    half = 0.125
    k.lathe([(RIM, -half * 0.8), (0.32, -half * 0.7), (0.32, half * 0.7), (RIM, half * 0.8)], centre, "rubber", axis="x", seg=10, sharp=50)
    k.lathe([(RIM, half * 0.8), (0.0, half * 0.6)], centre, "rim", axis="x", seg=10, sharp=40)


def seat(k, x):
    # A bucket: the cushion with its bolsters, and the back with the head
    # restraint shaped in, leaning back
    k.box((0.48, 0.12, 0.5), (x, 0.33, -0.38), "seat", bevel=0)
    k.loft([(0.36, -0.78, -0.6, 0.25, 2.4, 2.4, 0.5, 1, 1, x), (0.6, -0.84, -0.68, 0.27, 2.4, 2.4, 0.5, 1, 1, x), (0.86, -0.9, -0.76, 0.22, 2.4, 2.4, 0.5, 1, 1, x),
            (0.93, -0.92, -0.79, 0.14, 2.6, 2.6, 0.5, 1, 1, x), (1.1, -0.96, -0.84, 0.15, 2.8, 2.8, 0.5, 1, 1, x)], "seat", axis="y", ring=6, steps=1, sharp=60)


def cabin(k):
    # Lining: the floor, the door cards, the bulkhead with the shelf over it, the headliner
    k.box((1.5, 0.03, 1.7), (0, 0.2, -0.2), "interior", bevel=0)
    for side in (-1, 1):
        k.box((0.04, 0.6, 1.5), (side * 0.8, 0.57, -0.2), "interior", bevel=0)
    k.box((1.56, 0.74, 0.04), (0, 0.56, -1.0), "interior", bevel=0)
    k.box((1.5, 0.03, 0.5), (0, 0.92, -1.25), "interior", bevel=0)
    k.box((0.98, 0.015, 0.78), (0, 1.195, -0.24), "interior", bevel=0)
    # The tunnel between the seats and the dashboard with the driver's binnacle (left-hand drive, +x)
    k.box((0.24, 0.22, 1.1), (0, 0.32, -0.05), "interior", bevel=0)
    k.box((1.56, 0.16, 0.3), (0, 0.8, 0.56), "dash", bevel=0.025)
    k.box((0.34, 0.06, 0.12), (0.38, 0.9, 0.44), "dash", bevel=0.015)
    for x in (-0.38, 0.38):
        seat(k, x)
    # The steering wheel on its column, facing the driver
    hub = Vector((0.38, 0.8, 0.28))
    axis = Vector((0, 0.42, -1)).normalized()
    k.lathe([(0.145, 0.0), (0.175, 0.02), (0.175, -0.02), (0.145, 0.0)], hub, "seat", to=hub + axis, seg=12, sharp=60)
    k.rod(hub, hub - axis * 0.32, 0.03, "dash", seg=6)
    k.beam(hub + Vector((-0.15, 0, 0)), hub + Vector((0.15, 0, 0)), (0.02, 0.03), "dash", bevel=0)


def details(k, body, tail):
    # Shut lines: the doors, the bonnet's rear edge and its sides
    for z in DOOR:
        body.patch(z - 0.005, z + 0.005, 2.3, 6.0, "vent", lift=-0.004)
    body.patch(0.58, 0.592, 7.4, 10.0, "vent", lift=-0.004)
    # Flush door handles
    for side in (-1, 1):
        k.box((0.016, 0.022, 0.16), body.point(-0.6, 5.35, side, 0.004), "trim", bevel=0)
    # The intake ahead of each rear wheel, and a vent behind each front one
    body.patch(-0.96, -0.74, 3.4, 4.9, "vent", lift=-0.006)
    # Its leading edge stands out as a lip, so it reads as a scoop
    for side in (-1, 1):
        a, b = body.point(-0.74, 3.4, side, 0.012), body.point(-0.74, 4.9, side, 0.012)
        k.beam(a, b, (0.03, 0.035), "paint", bevel=0)
    # Mirrors on the doors
    for side in (-1, 1):
        root = body.point(0.4, 6.0, side)
        k.beam(root - Vector((side * 0.02, 0, 0)), root + Vector((side * 0.1, 0.03, -0.03)), (0.025, 0.05), "trim", bevel=0)
        x = root.x + side * 0.12
        k.loft([(0.3, 0.925, 0.975, 0.035, 3, 3, 0.5, 1, 1, x), (0.34, 0.91, 1.0, 0.07, 4, 4, 0.5, 1, 1, x),
                (0.42, 0.91, 1.0, 0.07, 4, 4, 0.5, 1, 1, x), (0.45, 0.93, 0.98, 0.04, 3, 3, 0.5, 1, 1, x)], "paint", ring=6, steps=1)
    # The nose: a wide intake under the lamps with a splitter, and no plate badge or text
    # The main intake a trapezoid, wider at the foot, with two slim bars across it
    z = body.stations[-1] + 0.008
    k.emit([(-0.5, 0.215, z), (0.5, 0.215, z), (0.4, 0.37, z), (-0.4, 0.37, z)], [(0, 1, 2, 3)], "vent", solid=0.012, sharp=60)
    for y in (0.27, 0.32):
        body.plate(1, (0, y), (0.86, 0.012), "trim", out=0.014)
    body.patch(2.12, NOSE, 0.0, 2.4, "vent", lift=0.002)
    # An intake at each corner of the nose, set in
    body.patch(2.0, 2.14, 2.6, 3.7, "vent", lift=-0.005)
    k.box((1.3, 0.02, 0.16), (0, 0.13, 2.08), "trim", bevel=0.006)
    # The tail: a blank plate, the dark panel under the lamps, the diffuser and its fins, the exhausts
    body.plate(-1, (0, 0.6), (0.5, 0.14), "vent")
    body.plate(-1, (0, 0.6), (0.46, 0.11), "plate", out=0.012)
    # The bumper's shut line across the tail, and the boot lid's on the deck
    body.plate(-1, (0, 0.47), (1.24, 0.01), "vent")
    body.plate(-1, (0, 0.33), (1.24, 0.17), "vent")
    # A carbon lip along the top of the tail
    k.box((1.3, 0.024, 0.09), (0, 1.005, tail + 0.07), "paint", bevel=0.008)
    for x in (-0.24, -0.08, 0.08, 0.24):
        k.box((0.016, 0.1, 0.24), (x, 0.29, tail + 0.1), "steel_dark", bevel=0)
    for side in (-1, 1):
        at = Vector((side * 0.45, 0.3, tail + 0.01))
        k.lathe([(0.055, 0.08), (0.055, -0.03), (0.038, -0.03)], at, "steel", axis="z", seg=12, sharp=60)
        k.lathe([(0.038, -0.03), (0.038, 0.0), (0.0, 0.0)], at, "vent", axis="z", seg=12, sharp=40)
    # Dark pockets the lamps sit in
    body.patch(1.83, 2.165, 5.75, 6.55, "vent", lift=0.001, thick=0.006)
    body.patch(-2.16, -1.96, 4.9, 6.45, "vent", lift=0.001, thick=0.006)
    body.plate(-1, (0, 0.8), (0.92, 0.07), "vent")
    # The callipers grip the discs at the back of each wheel; they do not turn
    for z in (AXLE, -AXLE):
        for side in (-1, 1):
            c = Vector((side * (TRACK + OUTSET), HUB, z))
            k.lathe([(0.15, -0.035), (0.215, -0.035), (0.215, 0.035), (0.15, 0.035)], c, "caliper", axis="x",
                    rot=(0.0, 0.0, 0.0), arc=(math.radians(150), math.radians(215)), seg=3, sharp=40)


def build():
    k = CarKit(seed=43, colours={"paint": 0xB3121C})

    k.begin("wheel", (TRACK, HUB, AXLE))
    wheel(k, (TRACK + OUTSET, HUB, AXLE))
    k.begin("wheel_far", (TRACK, HUB, AXLE))
    far_wheel(k, (TRACK + OUTSET, HUB, AXLE))

    arches = [(-AXLE, ARCH), (AXLE, ARCH)]
    also = (QUARTER[0],)
    body = SportsBody(k, TOP, BELT, LO, WIDTH, roof=ROOF, roof_half=ROOF_HALF, arches=arches, crown=0.025, also=also)
    tail = body.stations[0]
    print("stations", len(body.stations))

    k.begin("body")
    body.shell(finish)
    details(k, body, tail)
    cabin(k)

    # The far level: the same lines at fewer stations, the glass dark, the
    # nose and tail as plates
    k.begin("body_far")
    far = SportsBody(k, TOP, BELT, LO, WIDTH, roof=ROOF, roof_half=ROOF_HALF, arches=arches, crown=0.025)
    keep = {round(a + ARCH * math.cos(math.pi * n / 6), 4) for a, _ in arches for n in (0, 2, 4, 6)}
    far.stations = [z for z in far.stations if z in keep or z in (TAIL, -2.12, -2.0, -1.25, -0.95, -0.65, -0.4, 0.1, 0.5, 0.9, 2.0, 2.1, NOSE)]
    far.shell(far_finish)
    far.plate(1, (0, 0.33), (1.0, 0.13), "vent")
    far.plate(-1, (0, 0.33), (1.16, 0.15), "vent")
    far.plate(-1, (0, 0.6), (0.46, 0.11), "plate")

    # Slim lamps along the top of each wing, wrapping the corners
    k.begin("headlights")
    body.patch(1.86, 2.15, 5.85, 6.45, "headlight")
    k.begin("taillights")
    body.patch(-2.15, -1.99, 5.0, 6.35, "taillight")
    body.plate(-1, (0, 0.8), (0.86, 0.04), "taillight", out=0.012)
    for name, side in (("indicator_fl", 1), ("indicator_fr", -1)):
        k.begin(name, tuple(body.point(2.05, 5.3, side)))
        body.patch(1.98, 2.14, 5.3, 5.75, "indicator", sides=(side,))
    # The rear pair are the brake lamps too: on the tail, where they face back
    for name, side in (("indicator_rl", 1), ("indicator_rr", -1)):
        k.begin(name, (side * 0.53, 0.8, tail))
        body.plate(-1, (side * 0.53, 0.8), (0.2, 0.06), "brake", out=0.014)

    joined = k.finish(OUT, alone=("wheel", "wheel_far"), far=("body_far", "wheel_far"), unit=0.001)
    counts = {name: k.triangles([obj]) for name, obj in joined.items()}
    lamps = sum(n for name, n in counts.items() if name not in ("body", "wheel", "body_far", "wheel_far"))
    near = counts["body"] + 4 * counts["wheel"] + lamps
    far_drawn = counts["body_far"] + 4 * counts["wheel_far"] + lamps
    print(f"sports: {near} triangles as drawn near, {far_drawn} far")
    if near > 5000:
        raise SystemExit(f"{OUT}: {near} triangles as drawn is over the budget of 5000")
    blend(OUT, {"glass": GLASS_ALPHA})
    if os.environ.get("TWISTY_PREVIEW"):
        for name in ("body_far", "wheel_far"):
            joined[name].hide_render = True
        preview(k, "sports", height=0.6)


# Marks the named materials as blended in the file, each with its alpha, and
# one sided: a pane faces out of the cabin. Then puts the nodes in two groups,
# `lod0` (the car, with the lamps both levels share) and `lod1` (the far
# level): the levels stand at one origin and are never drawn together, so a
# check of the file judges each alone (tests/unit/model-coplanar.test.js). The
# reader still finds every node by name.
def blend(path, alphas, far=("body_far", "wheel_far")):
    data = open(path, "rb").read()
    length = struct.unpack_from("<I", data, 12)[0]
    doc = json.loads(data[20:20 + length])
    rest = data[20 + length:]
    for material in doc.get("materials", []):
        if material.get("name") in alphas:
            pbr = material.setdefault("pbrMetallicRoughness", {})
            colour = pbr.get("baseColorFactor", [1, 1, 1, 1])
            pbr["baseColorFactor"] = colour[:3] + [alphas[material["name"]]]
            material["alphaMode"] = "BLEND"
            material.pop("doubleSided", None)
    nodes = doc["nodes"]
    lod0 = [i for i, n in enumerate(nodes) if n.get("name") not in far]
    lod1 = [i for i, n in enumerate(nodes) if n.get("name") in far]
    nodes += [{"name": "lod0", "children": lod0}, {"name": "lod1", "children": lod1}]
    doc["scenes"][doc.get("scene", 0)]["nodes"] = [len(nodes) - 2, len(nodes) - 1]
    text = json.dumps(doc, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(text) + len(rest)) + struct.pack("<II", len(text), 0x4E4F534A) + text + rest
    open(path, "wb").write(out)


build()
