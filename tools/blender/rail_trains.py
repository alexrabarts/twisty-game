# The trains of the world's railways (js/world/railtrains.js): general types, no maker's or operator's name, logo or
# livery. Five nodes in one file, each one car on its two bogies, its origin on the rail's top under the car's middle,
# z forward (a cab car's cab at +z):
#   std_cab, std_coach        a standard gauge passenger train's driving car and coach, 26.4 m over the buffers
#   narrow_cab, narrow_coach  a narrow gauge (metre) mountain train's driving car and coach, 17.6 m
#   funicular_car             a funicular's car, 11 m
# Each node is one shell skinned over cross-sections (car_kit.Body), its windows, doors and roof as the shell's own
# panels, with bogies, wheels, an underframe, gangways and (on a cab car) a pantograph. The game merges each node's
# parts into one geometry (RailTrains.merge), so a kind is one draw call.
#   blender --background --factory-startup --python tools/blender/rail_trains.py
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bike_kit  # noqa: E402
from car_kit import Body, CarKit, interp  # noqa: E402
from common import ASSETS  # noqa: E402
from bike_kit import render  # noqa: E402

OUT = os.path.join(ASSETS, "rail", "trains.glb")
GAP_M = 0.3

# The finishes (colour, roughness, metalness): a pale grey body, a slate skirt and window band, a grey roof
bike_kit.MATERIALS.update({
    "body": (0xC9CDD0, 0.45, 0.15),
    "skirt": (0x3A444B, 0.6, 0.1),
    "roof": (0x7C8186, 0.7, 0.2),
    "window": (0x141B22, 0.05, 0.3),
    "door": (0x2E3A42, 0.5, 0.15),
    "bogie": (0x1D1F22, 0.75, 0.4),
    "wheel": (0x4A4B4D, 0.5, 0.8),
    "bellows": (0x121314, 0.9, 0.0),
    "lamp": (0xF2F0E6, 0.2, 0.1),
    "pantograph": (0x5A5E63, 0.4, 0.7),
})

# Each kind: length, half width, roof height, floor (sill) height, window bay (its pitch, its glass, the first bay's
# middle from the car's middle), the bogies' distance from the middle, the wheel's radius and the track's gauge
KINDS = {
    "std": dict(length=26.4, half=1.45, roof=4.05, sill=1.0, belt=2.05, glass=2.95, bay=2.55, pane=1.75, bogie=9.5, wheel=0.46, gauge=1.435, doors=(-10.6, 10.6), door=1.3),
    "narrow": dict(length=17.6, half=1.32, roof=3.62, sill=0.86, belt=1.85, glass=2.7, bay=2.1, pane=1.45, bogie=6.2, wheel=0.38, gauge=1.0, doors=(-6.7, 6.7), door=1.1),
    "funicular": dict(length=11.0, half=1.2, roof=3.25, sill=0.8, belt=1.65, glass=2.5, bay=1.9, pane=1.4, bogie=3.5, wheel=0.33, gauge=1.0, doors=(-3.4, 0.0, 3.4), door=1.0),
}


# A car's cross-section: Body's eleven points, laid for a rail car (an upright side, the windows' band between the belt
# and `glass`, a curved cant rail into a low roof), each point held under the side line `top` so a cab's sloped nose
# closes over its windscreen
class CarBody(Body):
    def __init__(self, kit, top, belt, lo, width, roof, glass, **kw):
        super().__init__(kit, top, belt, lo, width, roof=roof, roof_half=0.0, arches=[], **kw)
        self.glass = glass

    def ring(self, z):
        w, sill, top, belt = interp(self.width, z), interp(self.lo, z), interp(self.top, z), interp(self.belt, z)
        glass = self.glass
        pts = [(0.0, sill), (w * 0.9, sill), (w * 0.98, sill + 0.08), (w, sill + 0.35), (w, belt - 0.45), (w, belt - 0.05), (w * 0.997, belt),
               (w * 0.985, glass), (w * 0.93, glass + 0.75), (w * 0.55, glass + 1.0), (0.0, glass + 1.06)]
        out, last = [], -1.0
        for k, (x, y) in enumerate(pts):
            # the roof's own heights, scaled to the side line's top; everything held under it
            if k >= 8:
                y = top - (0.14 if k == 8 else 0.02 if k == 9 else -self.crown)
            y = min(y, top - 0.02 * (10 - k))
            y = max(y, last + 0.01)
            out.append((x, y))
            last = y
        return out


def build_car(k, name, kind, cab):
    p = KINDS[kind]
    # (the body stops GAP_M short of the buffers at each end: a gap between two cars, bridged by the bellows)
    L, H = p["length"] / 2 - GAP_M, p["half"]
    # The side line from the tail to the nose: the roof's ends rounded; a cab's nose sloped back over its windscreen
    if cab:
        top = [(-L, p["roof"] - 0.32), (-L + 0.25, p["roof"] - 0.08), (-L + 0.8, p["roof"]), (L - 2.4, p["roof"]), (L - 1.3, p["roof"] - 0.12),
               (L - 0.55, p["glass"] + 0.1), (L - 0.2, p["belt"] + 0.2), (L, p["belt"] - 0.2)]
        width = [(-L, H - 0.06), (-L + 0.5, H), (L - 2.0, H), (L - 0.6, H - 0.08), (L, H - 0.28)]
    else:
        top = [(-L, p["roof"] - 0.32), (-L + 0.25, p["roof"] - 0.08), (-L + 0.8, p["roof"]), (L - 0.8, p["roof"]), (L - 0.25, p["roof"] - 0.08), (L, p["roof"] - 0.32)]
        width = [(-L, H - 0.06), (-L + 0.5, H), (L - 0.5, H), (L, H - 0.06)]
    belt = [(-L, p["belt"]), (L, p["belt"])]
    lo = [(-L, p["sill"]), (L, p["sill"])]
    # the panes' edges, along the side, and the doors' edges
    panes = []
    z = -L + 1.9
    while z + p["pane"] < L - (2.6 if cab else 1.9):
        if not any(abs(z + p["pane"] / 2 - d) < p["door"] + 0.2 for d in p["doors"]):
            panes.append((z, z + p["pane"]))
        z += p["bay"]
    doors = [(d - p["door"] / 2, d + p["door"] / 2) for d in p["doors"]]
    also = [v for pane in panes for v in pane] + [v for d in doors for v in d]
    body = CarBody(k, top, belt, lo, width, roof=p["roof"], glass=p["glass"], crown=0.06, also=also)

    def finish(zm, row):
        inside = lambda spans: any(a <= zm <= b for a, b in spans)
        if row <= 2:
            return "skirt"
        if cab and zm > L - 1.3 and 6 <= row <= 8:
            return "window"
        if inside(doors) and 3 <= row <= 6:
            # a door: its own darker panel with a pane in its upper half
            return "window" if row == 6 and any(a + 0.25 <= zm <= b - 0.25 for a, b in doors) else "door"
        if row == 6:
            return "window" if inside(panes) else "body"
        if row >= 8:
            return "roof"
        return "body"

    k.begin(name)
    body.shell(finish, ends="body")
    # the bogies: a frame, four wheels on the gauge, under the body at each end
    for zb in (-p["bogie"], p["bogie"]):
        k.box((p["gauge"] + 0.5, 0.42, 2.9), (0, p["wheel"] + 0.18, zb), "bogie", bevel=0.03)
        for dz in (-1.2, 1.2):
            for side in (-1, 1):
                k.cylinder(p["wheel"], 0.12, (side * (p["gauge"] / 2 + 0.04), p["wheel"], zb + dz), "wheel", axis="x", seg=10)
    # the underframe's boxes between the bogies
    k.box((H * 1.5, 0.55, p["bogie"] * 1.1), (0, p["sill"] - 0.3, 0), "bogie", bevel=0.02)
    # a gangway's bellows at each end that meets another car
    for end in ((-1,) if cab else (-1, 1)):
        k.box((1.15, 2.1, GAP_M * 2 + 0.04), (0, p["sill"] + 1.15, end * (L + GAP_M)), "bellows", bevel=0.02)
    if cab:
        # the head lamps, low on the nose, and a pantograph on the roof over the cab
        for side in (-1, 1):
            k.box((0.28, 0.16, 0.06), (side * (H - 0.45), p["belt"] - 0.45, L - 0.02), "lamp", bevel=0.01)
        if kind != "funicular":
            y = p["roof"] + 0.12
            k.box((1.0, 0.14, 1.4), (0, y, L - 3.6), "pantograph", bevel=0.01)
            k.beam((0, y + 0.1, L - 4.0), (0, y + 1.0, L - 3.1), (0.06, 0.06), "pantograph", bevel=0)
            k.beam((0, y + 1.0, L - 3.1), (0, y + 1.7, L - 3.9), (0.05, 0.05), "pantograph", bevel=0)
            k.box((1.6, 0.05, 0.12), (0, y + 1.72, L - 3.9), "pantograph", bevel=0)


def build():
    k = CarKit(seed=53)
    build_car(k, "std_cab", "std", True)
    build_car(k, "std_coach", "std", False)
    build_car(k, "narrow_cab", "narrow", True)
    build_car(k, "narrow_coach", "narrow", False)
    build_car(k, "funicular_car", "funicular", True)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    joined = k.finish(OUT, budget=9000)
    out = os.environ.get("TWISTY_PREVIEW")
    if out:
        for name, obj in joined.items():
            for other in joined.values():
                other.hide_render = other is not obj
            L = KINDS[name.split("_")[0]]["length"]
            for view, (eye, target) in {"side": ((L * 0.9, 2.2, 0.0), (0, 1.9, 0.0)), "front": ((7.0, 3.2, L * 0.5 + 9.0), (0, 1.8, L * 0.3)), "rear": ((-7.0, 3.2, -L * 0.5 - 9.0), (0, 1.8, -L * 0.3))}.items():
                render(k.scene, os.path.join(out, f"{name}-{view}.png"), eye, target, lens=40)


build()
