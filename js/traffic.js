// The units of the road the current leg's traffic keeps to: the leg, and RUN_M of the road on past both its ends where
// the world has it (a car that turned round 60 m past the line was seen to dissolve from the stop)
// `spread`: the leg as the traffic is first spread over it
function legSegmentRange(environment, spread = false) {
    const route = environment.route, last = route.unitCount - 1;
    const first = Math.max(0, Math.min(last, environment.startSegment || 0));
    const legEnd = environment.endSegment !== undefined ? environment.endSegment : last;
    const run = !spread && route.laneCurve && route.toUnits ? Math.round(route.toUnits(legSegmentRange.RUN_M)) : 0;
    return { start: Math.max(0, first - run), end: Math.max(first, Math.min(last, legEnd + Math.max(16, run))) };
}
legSegmentRange.RUN_M = 300;

// How world traffic takes a bend: the most sideways acceleration it corners at, the braking it plans with, and the
// most it speeds up or brakes (m/s^2); and `turnIn`, the most yaw acceleration a bend's way in may ask of it (rad/s^2:
// v^2 times the change of curvature per metre). A car corners at 2.5 m/s^2 (4.6 m/s on the 8.5 m radius of the
// outside lane of a 6 m hairpin, 3 m/s on the 3.5 m of the inside one), a rider of the crew at 4
const LANE_DRIVE = {
    car: { lateral: 2.5, plan: 2.5, accel: 2, brake: 5, turnIn: 3 },
    bike: { lateral: 4, plan: 3, accel: 3, brake: 6, turnIn: 3 }
};

// The pace of a rider of the crew by a trait of the rider (CHARACTERS `traits`, 1 to 5): a base speed in m/s, the
// random spread on top of it, and `corner`, the most sideways acceleration the rider takes a world's bend at
// (LANE_DRIVE.bike.lateral is the most of them). `skill` names the row. 5 and 1 are the crew's old quickest and slowest
// paces and 4 and 3 its old fast and average ones; the crew cornered at 4 m/s^2 whoever they were. A trait between two
// rows takes a pace between them (Traffic.paceOf).
const CREW_PACES = [
    { trait: 1, skill: 'slow', speed: 30, spread: 5, corner: 2.4 },
    { trait: 2, skill: 'steady', speed: 33, spread: 5, corner: 2.8 },
    { trait: 3, skill: 'average', speed: 36, spread: 5, corner: 3.2 },
    { trait: 4, skill: 'fast', speed: 42, spread: 6, corner: 3.6 },
    { trait: 5, skill: 'expert', speed: 48, spread: 8, corner: 4 }
];

// The kinds of a world's traffic (Traffic.KINDS), as a Swiss pass road has them in summer: mostly cars, some vans and
// camper vans, a few sports cars, a coach now and then. A world car takes its kind from its spawn's seed
// (Traffic.kindOf), so a ride's traffic is the same every time. Per kind:
//   share      the share of spawns of the kind on a pass, `valley` on the legs along a valley floor (VALLEYS): sports cars and
//              open ones are out on the passes. Each column sums to 1
//   length, width, height, wheelbase, track   metres: the collision box (Traffic.boxOf), the room it takes in a queue
//              and at a roadworks light (its half is length / 2 + 0.2, as Roadworks.CAR_HALF_M is the car's), and the
//              wheels of the procedural car
//   speed      [base, spread]: the base speed and up to the spread on top, in the units of the legs' cars, times the
//              place's trafficSpeedScale
//   drive      how it takes a bend, brakes and speeds up (the fields of LANE_DRIVE.car: lateral, plan, accel, brake,
//              turnIn)
//   fast       a sports car: its driver goes by whoever holds it up, and may race the player, with `race` for its drive then
//              (js/world/fastcars.js)
//   model      the model of CarModels it is drawn with until its own file is there: the nearest one, scaled to its size
//   wide       it takes the whole road through a tight bend (Traffic.wideLine): its line keeps its box on the road
//              where the bend's radius allows that, crossing the middle of the road, and traffic the other way waits
//              before such a bend until it is through (Traffic.wideZones; `radiusM`: only bends of the road's middle
//              under this radius; `marginM`: its box this near the middle counts as across it; `blendM`: it eases
//              across and back over this; `waitM`: the gap the waiting traffic keeps to the bend's stretch)
//   colours    the colours it is painted in
// The hatchback keeps the old car's numbers: 4.2 by 1.9, LANE_DRIVE.car, 15 plus up to 10.
const CAR_COLOURS = [0xf5f5f5, 0xc0c0c0, 0x1a1a1a, 0x404040, 0x606060, 0x8b0000, 0x1a3a6b, 0x1b4d1b, 0x2a2a2a, 0x8b4513, 0xd4af6a, 0x4a4a4a];
const VEHICLE_KINDS = {
    hatchback: { share: 0.03, valley: 0.06, length: 4.2, width: 1.9, height: 1.5, wheelbase: 2.7, track: 1.52, speed: [15, 10], drive: { lateral: 2.5, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: CAR_COLOURS },
    van: { share: 0.07, valley: 0.1, length: 4.4, width: 1.95, height: 1.9, wheelbase: 2.7, track: 1.52, speed: [14, 8], drive: { lateral: 2.2, plan: 2.3, accel: 1.6, brake: 4.5, turnIn: 2.6 }, model: 'van', colours: [0xf5f5f5, 0x606060, 0x1a3a6b, 0x1b4d1b] },
    sports: { share: 0.03, valley: 0.01, length: 4.37, width: 1.91, height: 1.25, wheelbase: 2.7, track: 1.52, speed: [56, 16], fast: true, drive: { lateral: 5.6, plan: 4.5, accel: 4.2, brake: 7.5, turnIn: 5 }, race: { lateral: 8.4, plan: 6.3, accel: 6.1, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0xb3121c, 0xe0a810, 0x1c3f94, 0xc8ccd2, 0x111214, 0xf2f2ee] },
    camper: { share: 0.07, valley: 0.05, length: 7.0, width: 2.3, height: 2.9, wheelbase: 4.035, track: 1.81, speed: [12, 6], drive: { lateral: 1.8, plan: 2, accel: 1, brake: 4, turnIn: 2 }, model: 'van', colours: [0xecece8, 0xe8e4da], wide: { radiusM: 22, marginM: 0.3, blendM: 20, waitM: 4 } },
    coach: { share: 0.03, valley: 0.04, length: 12.4, width: 2.55, height: 3.91, wheelbase: 7.05, track: 2.14, speed: [12, 5], drive: { lateral: 1.5, plan: 1.8, accel: 0.7, brake: 3.5, turnIn: 1.5 }, model: 'van', colours: [0xededeb, 0xededeb, 0xf2c200, 0x1a3a6b, 0xc0c0c0], wide: { radiusM: 30, marginM: 0.3, blendM: 30, waitM: 6 } },
    // Cars of known shapes (tools/blender/car_shapes.py): the everyday ones first, then those people take over a pass for fun
    coupe90: { share: 0.04, valley: 0.03, length: 4.45, width: 1.66, height: 1.36, wheelbase: 2.7, track: 1.43, speed: [16, 9], drive: { lateral: 3, plan: 2.8, accel: 2.6, brake: 5.5, turnIn: 3.4 }, model: 'hatchback', colours: [0x7a1420, 0x111214, 0xc8ccd2, 0x26344c, 0x2f4a3a] },
    coupe00: { share: 0.04, valley: 0.03, length: 4.51, width: 1.75, height: 1.4, wheelbase: 2.725, track: 1.49, speed: [16, 9], drive: { lateral: 3, plan: 2.8, accel: 2.6, brake: 5.5, turnIn: 3.4 }, model: 'hatchback', colours: [0x2f3f5c, 0xc8ccd2, 0x111214, 0x9a1219, 0x5a5f66] },
    saloon00: { share: 0.04, valley: 0.06, length: 4.36, width: 1.7, height: 1.43, wheelbase: 2.615, track: 1.49, speed: [15, 10], drive: { lateral: 2.6, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0x2d4c7c, 0xb4b8bc, 0x7a1a1e, 0x24443a, 0x17191d] },
    saloon05: { share: 0.04, valley: 0.07, length: 4.53, width: 1.78, height: 1.42, wheelbase: 2.76, track: 1.51, speed: [15, 10], drive: { lateral: 2.6, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0xc8ccd2, 0x111214, 0x3a4048, 0x26344c, 0x5a5f66] },
    tourer05: { share: 0.05, valley: 0.08, length: 4.54, width: 1.78, height: 1.44, wheelbase: 2.76, track: 1.51, speed: [15, 10], drive: { lateral: 2.6, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0x1e2a38, 0xc8ccd2, 0x111214, 0x5a5f66, 0x2f3f38] },
    saloon12: { share: 0.04, valley: 0.06, length: 4.62, width: 1.8, height: 1.42, wheelbase: 2.81, track: 1.53, speed: [15, 10], drive: { lateral: 2.6, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0xf2f2ee, 0x111214, 0x3a3d42, 0x8e9298, 0x26344c] },
    tourer12: { share: 0.05, valley: 0.08, length: 4.63, width: 1.8, height: 1.43, wheelbase: 2.81, track: 1.53, speed: [15, 10], drive: { lateral: 2.6, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0x3a3d42, 0xf2f2ee, 0x111214, 0x26344c, 0x8e9298] },
    hatch05: { share: 0.07, valley: 0.12, length: 4.23, width: 1.76, height: 1.49, wheelbase: 2.57, track: 1.51, speed: [15, 10], drive: { lateral: 2.6, plan: 2.5, accel: 2, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0xc8ccd2, 0x3d4b57, 0x111214, 0x5b6b7c, 0x26344c, 0x8b1a1a, 0xf2f2ee] },
    popup: { share: 0.05, valley: 0.01, length: 3.99, width: 1.68, height: 1.15, wheelbase: 2.265, track: 1.43, speed: [43, 12], fast: true, drive: { lateral: 4.6, plan: 4.5, accel: 3.4, brake: 7.5, turnIn: 5 }, race: { lateral: 7.2, plan: 6.3, accel: 5.1, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0xb0151b, 0x232f4e, 0x123524, 0x111214, 0xf2f2ee, 0xe0a810] },
    roadster: { share: 0.04, valley: 0.01, length: 3.94, width: 1.74, height: 1.22, wheelbase: 2.29, track: 1.51, speed: [46, 12], fast: true, drive: { lateral: 4.8, plan: 4.5, accel: 3.6, brake: 7.5, turnIn: 5 }, race: { lateral: 7.4, plan: 6.3, accel: 5.3, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0x8e0f17, 0x4a4e54, 0xf2f2ee, 0x111214, 0x26344c] },
    longnose: { share: 0.03, valley: 0.01, length: 4.04, width: 1.76, height: 1.22, wheelbase: 2.54, track: 1.45, speed: [46, 12], fast: true, drive: { lateral: 4.7, plan: 4.5, accel: 3.5, brake: 7.5, turnIn: 5 }, race: { lateral: 7.3, plan: 6.3, accel: 5.2, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0x20303f, 0xc8ccd2, 0x9a1219, 0x111214, 0x2f4a3a] },
    highrev: { share: 0.04, valley: 0.01, length: 4.17, width: 1.74, height: 1.27, wheelbase: 2.4, track: 1.47, speed: [50, 14], fast: true, drive: { lateral: 5.2, plan: 4.5, accel: 3.9, brake: 7.5, turnIn: 5 }, race: { lateral: 7.9, plan: 6.3, accel: 5.6, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0xf2f2ee, 0xc8ccd2, 0xe0a810, 0x9a1219, 0x111214, 0x1c3f94] },
    flatsix: { share: 0.05, valley: 0.01, length: 4.46, width: 1.8, height: 1.3, wheelbase: 2.35, track: 1.49, speed: [54, 16], fast: true, drive: { lateral: 5.5, plan: 4.5, accel: 4.1, brake: 7.5, turnIn: 5 }, race: { lateral: 8.3, plan: 6.3, accel: 6.0, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0xc8ccd2, 0x111214, 0x3a3d42, 0xf2f2ee, 0x9a1219, 0x26344c] },
    flatsix96: { share: 0.04, valley: 0.01, length: 4.46, width: 1.76, height: 1.3, wheelbase: 2.35, track: 1.47, speed: [51, 15], fast: true, drive: { lateral: 5.3, plan: 4.5, accel: 4.0, brake: 7.5, turnIn: 5 }, race: { lateral: 8.0, plan: 6.3, accel: 5.8, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0x2a3a52, 0xc8ccd2, 0x111214, 0x123524, 0xb3121c] },
    flatsix84: { share: 0.015, valley: 0.004, length: 4.29, width: 1.65, height: 1.32, wheelbase: 2.27, track: 1.37, speed: [48, 15], fast: true, drive: { lateral: 4.9, plan: 4.2, accel: 3.6, brake: 7, turnIn: 4.6 }, race: { lateral: 7.2, plan: 5.8, accel: 5, brake: 8, turnIn: 6 }, model: 'hatchback', colours: [0xefede6, 0xefede6, 0x9a1219, 0x2a3a52, 0x111214, 0xc8ccd2] },
    midlight: { share: 0.03, valley: 0.01, length: 3.82, width: 1.72, height: 1.12, wheelbase: 2.3, track: 1.47, speed: [53, 16], fast: true, drive: { lateral: 5.5, plan: 4.5, accel: 4.1, brake: 7.5, turnIn: 5 }, race: { lateral: 8.3, plan: 6.3, accel: 6.0, brake: 8.5, turnIn: 6.5 }, model: 'hatchback', colours: [0xe0a810, 0xd2601a, 0x9ccf2f, 0x111214, 0x1c3f94] },
    tiny: { share: 0.02, valley: 0.01, length: 3.03, width: 1.38, height: 1.34, wheelbase: 1.84, track: 1.14, speed: [12, 6], drive: { lateral: 2.2, plan: 2.3, accel: 1.2, brake: 4.2, turnIn: 2.8 }, model: 'hatchback', colours: [0xd8c48a, 0xa8321e, 0xe8e4d8, 0x6f93a8, 0x8a9a4a] },
    bubble: { share: 0.03, valley: 0.04, length: 3.51, width: 1.63, height: 1.49, wheelbase: 2.27, track: 1.41, speed: [14, 8], drive: { lateral: 2.4, plan: 2.4, accel: 1.7, brake: 5, turnIn: 3 }, model: 'hatchback', colours: [0xb9dcd2, 0xf2f2ee, 0x9a1219, 0xe8dcc0, 0x4a4e54] },
    crossover: { share: 0.04, valley: 0.06, length: 4.68, width: 1.92, height: 1.61, wheelbase: 2.807, track: 1.64, speed: [16, 9], drive: { lateral: 2.8, plan: 2.7, accel: 2.4, brake: 5.2, turnIn: 3 }, model: 'hatchback', colours: [0x3c4247, 0xf2f2ee, 0x111214, 0x24344f, 0xb8bcc0, 0x6b1a1e] },
    offroader: { share: 0.03, valley: 0.03, length: 4.51, width: 1.79, height: 1.94, wheelbase: 2.794, track: 1.49, speed: [13, 7], drive: { lateral: 2, plan: 2.2, accel: 1.4, brake: 4.4, turnIn: 2.5 }, model: 'hatchback', colours: [0x33402e, 0xf2f2ee, 0x20242a, 0x8a8f7a, 0x2d3f55] },
};
// The legs along a valley floor, whose traffic is people going to work and to the shops
const VALLEYS = new Set(['innertkirchen-iseltwald', 'iseltwald-lauterbrunnen', 'lauterbrunnen-grindelwald', 'innertkirchen-guttannen']);
// A motorcycle with its rider (RoadBike) in the same terms: in its own slots (WORLD_CARS `bikes`), and so in no draw of a
// kind of car (Traffic.KINDS)
const ROAD_BIKE = { share: 0, length: 2.1, width: 0.8, height: 1.7, wheelbase: 1.45, track: 0, speed: [17, 5], drive: { lateral: 4.2, plan: 3.6, accel: 3.5, brake: 7, turnIn: 4.5 }, colours: [0x1a1a1a] };
const kindSpec = name => VEHICLE_KINDS[name] || (name === 'bike' ? ROAD_BIKE : undefined);
// The bikes that stand at the restaurant at Innertkirchen (CarPark.LOOKS lays them out)
const YARD_BIKES = [
    { kind: 'bike16_superadv', x: -27525.38, z: -8061.41, heading: 2.856 }, { kind: 'bike06_z750', x: -27526.57, z: -8061.8, heading: 2.786, helmet: 0xc9ccd0 },
    { kind: 'bike13_panigale', x: -27527.75, z: -8062.18, heading: 2.876 }, { kind: 'bike12_tracer9gt', x: -27528.94, z: -8062.57, heading: 2.806 },
    { kind: 'bike02_speed_triple', x: -27530.13, z: -8062.96, heading: 2.826, box: true }, { kind: 'bike10_tiger900', x: -27531.32, z: -8063.35, heading: 2.866, box: true, helmet: 0x15171a },
    { kind: 'road23_softail', x: -27532.5, z: -8063.73, heading: 2.776 }, { kind: 'bike19_hornet600', x: -27533.69, z: -8064.12, heading: 2.846, helmet: 0xe8e8e4 },
    { kind: 'bike08_xsr900', x: -27535.62, z: -8055.38, heading: -2.600 }, { kind: 'bike05_g310gs', x: -27536.71, z: -8054.77, heading: -2.670, box: true },
    { kind: 'road22_bagger', x: -27537.81, z: -8054.17, heading: -2.580 }, { kind: 'bike01_z650', x: -27538.9, z: -8053.56, heading: -2.650, helmet: 0x8c1f1c },
    { kind: 'bike10_tiger900', x: -27550.16, z: -8074.75, heading: 1.810, box: true, helmet: 0x15171a }, { kind: 'bike12_tracer9gt', x: -27549.86, z: -8076.22, heading: 1.740, box: true },
    { kind: 'bike13_panigale', x: -27549.61, z: -8077.45, heading: 1.830 }, { kind: 'bike07_mt09_black', x: -27549.36, z: -8078.67, heading: 1.760, helmet: 0xe8e8e4 },
    { kind: 'road20_cruiser', x: -27549.11, z: -8079.9, heading: 1.780 }, { kind: 'bike06_z750', x: -27548.86, z: -8081.12, heading: 1.820, box: true }
];
// The bikes the riders of the traffic ride (BIKE_MODELS), and what they wear: [jacket, its panels, trousers, helmet, the
// helmet's marks, backpack or null]. Nobody of the crew
const ROAD_BIKES = ['bike12_tracer9gt', 'bike16_superadv', 'bike06_z750', 'bike10_tiger900', 'bike04_scrambler', 'bike08_xsr900', 'bike02_speed_triple', 'bike05_g310gs', 'bike13_panigale', 'bike19_hornet600'];
const ROAD_KITS = [
    [0x23262b, 0x8f949c, 0x1b1d21, 0xe9e9e6, 0x23262b, null], [0x8d9096, 0x2a2d33, 0x2a2d33, 0x15171a, 0x9aa0a8, 0x202226],
    [0x1f3557, 0xd8d8d2, 0x20242c, 0xf0f0ec, 0x24508f, null], [0xa9a184, 0x3a3a36, 0x4a4a42, 0xc9ccd0, 0x26282b, null],
    [0x7c1d1d, 0x17181b, 0x17181b, 0x17181b, 0xb02a24, null], [0x4a3626, 0x2f231a, 0x33405a, 0x3c4a3a, 0xd8d2c0, 0x5a4a34],
    [0x17181b, 0xc8d400, 0x17181b, 0xd8e02a, 0x17181b, 0x17181b]
];
// A ride of cruisers goes together, in black, denim and brown leather (BikeModels.ROAD; the owner, 2026-12-31). `share` of
// the rides of a stage are one
const CRUISERS = {
    share: 0.4, speed: [15, 3], bikes: ['road22_bagger', 'road20_cruiser', 'road23_softail', 'road21_bobber'],
    kits: [
        [0x121214, 0x1c1c1f, 0x1f2a3c, 0x111214, 0x9aa0a8, null], [0x2b1c12, 0x1a120c, 0x1d2738, 0x1a1a1c, 0xc9b48a, null], [0x141416, 0x7a1d14, 0x141416, 0x5a0f12, 0x17181b, null],
        [0x26364d, 0x121214, 0x17181b, 0xe6e2d6, 0x17181b, null], [0x17181b, 0x3a3a3c, 0x2a3850, 0x8d9096, 0x17181b, null]
    ]
};
// Who waves at the player as it passes: `share` of the traffic's motorcycle riders by their spawn's seed, one coming the other way from
// `fromM` until it is level, one going the player's way while the player is within `besideM` of it
const WAVING = { share: 0.5, fromM: 60, besideM: 9 };

// A world ride's cars (Traffic.WORLD_CARS): `cars` on each stage at once coming toward the player, and `ahead` going its
// way, slower than it, for it to overtake (one oncoming car before 2026-12-02, then two, then both ways at the owner's
// "double the vehicles - they should go both directions so we're overtaking as well", and twenty in all, ten each way,
// at "10x the volume of traffic", 2026-12-04; tests/unit/world-traffic-volume.test.js measures the cars met per km both
// ways and alive, and holds the tenfold).
// A car going the player's way starts `firstM` into the stage and `gapM` after the one before it; one the player has
// left `clearM` behind, or that reaches the stage's end, comes back `aheadM` up the road from the player as a new spawn
// (out of sight: past `drawM`), or waits out of sight when the stage ends sooner.
// The cars start spread over the stage from `spreadFrom` of its length to its end. One that leaves the stage behind the
// player comes back at the stage's far end as a new spawn (its next seed: a new kind and colour), once the player is
// `clearM` or more from there, so no car comes into sight near the player. A car more than `drawM` from the player (in
// a straight line) is not drawn: a few pixels at most, it cost the window's mesh cap a car's meshes (world-budget)
// `bikes`: the slots of riders coming toward the player on top of the cars, `ride` to a group, `rideM` apart, at one speed,
// drawn to `bikeM`
const WORLD_CARS = { bikes: 6, ride: 3, rideM: 15, bikeM: 600, cars: 10, ahead: 10, spreadFrom: 0.35, clearM: 400, drawM: 1200, firstM: 500, gapM: 700, aheadM: 1300, seed: 0x7a11c };
// A wide kind has a bend's stretch from this far before it (Traffic.wideHolds); two stretches nearer than WIDE_JOIN_M
// are one
const WIDE_CLAIM_M = 40;
// The more room a vehicle keeps behind a wide kind (holdForRoadworks)
const WIDE_FOLLOW_M = 3;
const WIDE_JOIN_M = 20;
// A kind that is not wide keeps its line no more than this inside the quarter line of the road (the middle of its own
// half, where the lane is: WorldRoute.laneFor): in a tight hairpin the spline cuts inside the drawn lane by up to about
// 0.54 m, and tests/unit/world-traffic.test.js holds every vehicle to 0.6 m inside the quarter line. (It was 0.15 m
// OUT past the quarter line while the lane was out at 0.42 of the width; with the lane on its centre that bound held
// every kind but the hatchback 0.15 m toward the verge)
const OWN_HALF_M = 0.55;
// How far in from the road's edge a kind's box is kept (Traffic.kindLine): a coach's box stood 0.16 m over the drawn
// carriageway at the Tremola's s 7 882 when kept exactly on the road's width
const KIND_EDGE_M = 0.03;

// A spawn's seed: the stage, the car's slot and its spawn count (FNV-1a over the three)
function spawnSeed(stage, slot, spawn) {
    let h = 0x811c9dc5 ^ WORLD_CARS.seed;
    for (const c of `${stage}|${slot}|${spawn}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
    return h >>> 0;
}

// Contact between the bikes and the cars of a world ride (Traffic.contact, Traffic.holdForRoadworks,
// Traffic.clearRiders; .agent/system/world.md, "Contact"). Every size and threshold is here, so a new rider, bike or
// world is held with no code.
const CONTACT = {
    // A vehicle's footprint in the ground plane: its length along its heading and its width across, in metres, about
    // the model's origin (midway between a bike's wheels, between a car's axles). A bike is its 1.4 m wheelbase and
    // two 0.3 m tyres, and its bar; the car is its body. A bike of BIKE_MODELS may carry its own `contact: {length,
    // width}`. A ball about the origin, as before, was a hit 1.25 m beside a car and no hit at a bike's wheels
    boxes: { bike: { length: 2.1, width: 0.8 }, car: { length: 4.2, width: 1.9 } },
    // Two boxes meet only within this height of each other: a bike in the air over a ramp is clear of what is under it
    heightM: 1.2,
    // The player and a rider closing faster than this along the line of the contact is a crash, slower is a bump: a
    // lean on a shoulder or a nudge of a back wheel is ridden out, and 4 m/s is a bicycle's pace into a standing thing.
    // The line of the contact is the one of the rider's two axes along which the boxes are less deep in each other:
    // across the road when they met side by side (the closing speed is then the player's speed across the rider's
    // heading), along it when they met end to end (the player's speed over the rider's)
    hardMs: 4,
    bump: {
        // The share of its speed the player keeps
        keep: 0.94,
        // The roll the bump puts on the bike (rad, away from the rider) and the seconds over which it dies away
        wobble: 0.12, wobbleFadeS: 0.25,
        // One contact is one bump: for this long after one, the boxes are still held apart but nothing more is lost
        cooldownS: 0.8,
        // The rider moves this far off its lane line, away from the player, at this speed; the boxes are set this
        // far apart
        shoveM: 0.35, shoveMs: 1.5, clearM: 0.02
    },
    nudge: {
        // The most a rider is ever off its lane line (and nothing in a roadworks single lane, whose cones are close)
        mostM: 0.5,
        // It comes back at this speed, and only once the player is this far away: never toward a bike beside it
        backMs: 0.4, holdM: 6
    },
    crash: {
        // The rider that was hit keeps this share of its pace for slowS, shaking by `wobble` rad at wobbleHz, then
        // rides on. It does not go down, so it never lies in the road
        slowTo: 0.35, slowS: 2.5, wobble: 0.2, wobbleHz: 3,
        // For this long after a crash or a restart beside it the rider cannot be hit: the player's bike slides through
        // it and is not put down in it
        ghostS: 4,
        // The player's bike slides on at the rider's speed and this share of the closing speed, off the rider
        throw: 0.3
    },
    follow: {
        // The player is ahead of a vehicle in its lane when it is within this of the vehicle's lane line across the
        // road: just over one bar width, so a player passing a metre to the side is not braked for
        bandM: 0.95,
        // The hardest the player is taken to brake (m/s^2): a vehicle behind keeps the room to stop behind a player
        // who does
        playerBrake: 9,
        // It is ahead once its origin is this far up the road from the vehicle's: nearer, the two are side by side,
        // which a vehicle does not brake for (it would drop back from a bike that leans on it)
        aheadM: 1.2,
        // Near a roadworks site a player slower than this is one of the queue at the light (Roadworks.riderEntry)
        queueMs: 2,
        // The further room a real bike of the group keeps behind the player (Traffic.realRiders)
        realExtraM: 1.0
    },
    restart: {
        // A rider from backM behind to aheadM ahead of where the player is put down moves to the first free place from
        // slotM ahead, placeM apart; one up to settleM behind takes the speed its place allows; one within ghostM
        // cannot be hit for crash.ghostS. One of the group that waits up the road after the player's crash is solid at
        // once, but where it stands within onM of the player
        backM: 6, aheadM: 10, slotM: 14, placeM: 8, settleM: 80, ghostM: 25, onM: 3
    }
};

// The group ride of a world's crew (CrewGroup below; .agent/system/group.md). Every distance, time and chance of the
// rules is here; a rider's own numbers are its CHARACTERS `group`, and a character without them rides `rider`. A leg
// has no group: its crew ride by the legs' own rules.
const GROUP = {
    // The group's pace: every rider of a world's group rides this share of the pace its traits give it (CREW_PACES), and
    // takes its bends, gathers speed and plans its braking for them at the square of it (LANE_DRIVE.bike), so the speed
    // it rides every bend at is this share too. Its hard braking (LANE_DRIVE.bike.brake, which the following rule reads
    // for the vehicle ahead) is not raised. Its `least` and `most` are shares of this pace. The square is held at
    // gripMost, about 0.9 g in a bend (LANE_DRIVE.bike lateral 4 m/s^2 times it): a quicker pace is quicker on the
    // straights and holds its bends at that. The pace alone was spent at 1.5 (the riders' mean moving speed 17.68 m/s
    // at 1.5, 18.06 at 1.6, 17.86 at 1.7 with the bends at 0.8 g); the bends at 0.9 g with 1.6 ride quicker
    pace: 1.9,
    gripMost: 2.45,
    // The hardest a rider of the group plans its braking (m/s^2), for a bend and for the vehicle ahead: under its hard
    // braking (LANE_DRIVE.bike.brake, 6), which the following rule reads for the vehicle ahead. A plan harder than the
    // brake asks for room the rider cannot stop in: it arrives too fast at a bend and at the back of the one ahead
    planMost: 7.35,
    // A rider of the group's hard braking (m/s^2; LANE_DRIVE.bike.brake for the rest), which the following rule reads
    // for it as the vehicle ahead. With the bends at 1 g (gripMost 2.45) the group brakes as hard as a quick road rider
    brakeMs: 7.5,
    // The share of the crew's spread of cornering (CREW_PACES corner, from LANE_DRIVE.bike.lateral down) a rider of the
    // group keeps: at 0.3 the slowest corners at 3.52 m/s^2 before the grip, not 2.4, and the quickest at 4 as before.
    // The group waited for its slowest rider in every bend: at 1 the crew without place 1 stood 35 % of the ride. The
    // riders' own spread of pace comes more from their moods (`mood`) than from their cornering
    cornerSpan: 0.3,
    // What helps the group keep up with the player (the owner, 2026-12-31: "make the riders a bit faster so they keep up
    // better"). Their pace is their bikes' own: a bend is at the lean's limit and a straight at the engine's pull, so
    // the pull is what there is to give. `pull`: times its engine, always; `chase`: this much more behind the player, all
    // of it from toM behind and none under fromM, where the slowest also corners as the quickest does
    keepUp: { pull: 1.2, chase: 0.4, fromM: 25, toM: 110 },
    // A rider further than fromM behind a player who rides at leastMs or more is put back on the road toM behind it, or as
    // little further as the traffic there leaves roomM clear: no bike gets by a row of cars or a red light on its
    // pull, and at a steady 28 m/s the group sat 300 to 600 m back for whole legs and came to the stop after the scene
    // (at 15 of 19 stops the player parked alone or with one). Never seen: both places are seenM or more from the
    // player as the crow flies and behind its back, or farM away, and one rider moves each everyS
    bringUp: { fromM: 240, toM: 130, roomM: 13, leastMs: 8, seenM: 90, farM: 220, everyS: 1.5, worksM: 30 },
    // Each rider's mood: a slow random walk in [-1, 1] (a pull back to 0 over tauS, a draw within kick each tick) from
    // its own seeded stream. It moves the rider's pace by up to pace[0] + pace[1] * daring (its daring trait, 1 to 5)
    // of it, its rank in the group (the place it wants: CHARACTERS `place` less places[0] + places[1] * daring) and its
    // time gap (gap of it): a rider in a good mood rides quicker and closer and pushes forward past riders whose place
    // is ahead of its own, one in a bad mood hangs back and lets them by. Its `least` and `most` still bound its pace
    mood: { tauS: 180, kick: 0.09, start: 0.5, pace: [0.05, 0.02], places: [1.2, 0.5], gap: 0.35 },
    // Where a rider rides across its lane: never on the lane line itself. Its drift (+ toward the centre line, metres)
    // follows a target: its own wander (within wanderM of biasM, a new one every wanderS on the mean), or, within
    // followM behind another bike on its lane, a stagger: staggerM to one side of that bike, the side swapped every
    // swapS (a range). The target is held within outM toward the edge and inM toward the centre (hairpinInM in a
    // hairpin), 0 in a single lane, 0 for one that stands behind a stopped player, and toward the edge (yieldM) for one
    // being passed. The drift moves to it within GROUP.move.drift, so its lateral speed has no step. It never moves
    // toward a player within besideM of alongside it, and stops such a move at stopMs2
    road: { outM: 0.3, inM: 0.9, hairpinInM: 0.4, biasM: 0.25, wanderM: 0.35, wanderS: 20, followM: 45, staggerM: 0.8, swapS: [20, 60], yieldM: -0.3, besideM: 3, stopMs2: 2 },
    // A rider's spot in a stopping place varies around its slot (WorldPlaces.stopAt): forward by up to alongM, across
    // within the place's ground, some side by side (abreastM apart across, at the slot of the one beside it, both nearly
    // square), half turned by up to yawMax (radians) toward the kerb or away, nose in, half within squareMax of square. Each spot is drawn up to `tries` times and kept only when
    // it is inside the place (edgeM clear of the carriageway's edge, END_CLEAR_M of its ends, its outer edge), clearM
    // clear of every other rider's spot in the place, and beside or behind each of them; else the plain slot
    spot: { alongM: 0.7, abreastM: 1.2, abreast: 0.5, yawMax: 0.5, squareMax: 0.12, edgeM: 0.3, clearM: 0.35, tries: 8 },
    // The share of its pace a rider takes its bends at: its share (`factor`) to this power. At 2 a rider at 0.85 of its
    // pace took its bends at 0.72 of their grip, and the leader waiting for the back at 0.49
    bendPower: 0.5,
    // The row a character without `group` rides by
    rider: { gapS: 2, gapSpread: 0.4, least: 0.85, most: 1.15, wander: 0.05, spurt: null, passPerS: 0.2, stop: null },
    // The line: a rider keeps its time gap (at its own speed, and no less than gapMinM) to whoever is next ahead of it on
    // the road, a rider or the player (the player only once it is in front: frontM past the rider's front, or ahead on
    // its lane line). Each share its gap is off moves its pace by `gain` of that share, between its least and its most,
    // eased in over easeS; one that would pass the one ahead closes up to gapMinM. With nobody ahead within lookM it
    // leads, at its own pace, and waits for the back: as the last of the line on the road (a rider or the player) drops
    // from backFromM to backToM behind it, it eases to waitShare of its pace, below its least, and on to farShare as the
    // back drops on to farM, so the front does not ride away (and pulls over far less: GROUP.far) and one that stopped
    // catches up. One with a rider ahead further off than lookM rides at its most to close up
    line: { gapMinM: 8, gain: 0.6, easeS: 2.5, lookM: 300, frontM: 4, backFromM: 250, backToM: 600, waitShare: 0.8, farM: 900, farShare: 0.65 },
    // Every everyS a rider draws a new pace share within its `wander`, and a new gap from its `gapSpread` below its gap
    // to twice that above it; each eases in over easeS
    noise: { everyS: 9, easeS: 6 },
    // A rider decides (a spurt, a pass, a stop at a place) once a tickS, so its chances read the same at any frame rate
    tickS: 1,
    // The player stands when it crashed or is slower than stopMs, unless it queues (a vehicle standing within queueM
    // ahead of it, or a roadworks site within worksM ahead); it has stopped once it crashed or stood for stopS; it rides
    // again once faster than goMs
    player: { stopMs: 1, stopS: 3, goMs: 3, queueM: 30, worksM: 150 },
    // Riders up to behindM behind a standing player stand behind it on their lane, gapM apart origin to origin (one
    // already nearer stands where it is). One that cannot stop behind it braking at `brake` rides on
    hold: { behindM: 400, gapM: 7, brake: 5 },
    // The player fell (the owner, 2026-12-29: "if you crash, have the group pull up ahead of you, not behind"): the
    // riders from behindM behind it to aheadM ahead stop at the edge of the road, the nearest firstM past it and gapM
    // apart, edgeM in from the carriageway's edge. One from behind goes by clearM or more to the side of what lies on
    // the road, at byMs over the last nearM, and over onto the other lane only with nobody coming for sightM. One that
    // cannot get by stands behind (hold), and is put in its place ahead while the view is dark for the restart
    // (CrewGroup.gather), as is one still on its way
    help: { behindM: 400, aheadM: 120, firstM: 18, gapM: 6, edgeM: 0.6, clearM: 1.5, pastM: 4, nearM: 45, byMs: 7, sightM: 130, worksM: 90 },
    // Riders ahead of a stopped player, or more than regroupM ahead of the last rider of the line (when the player is not
    // behind it: then `ahead` holds), wait for it (for a rider, at most backMaxS): in the next stopping place on their own side of the road (env.places) past
    // the room they need to stop and leadM, within reachM; a rider takes the place a rider ahead of it waits in when that
    // is within reach. Where there is none, it does not wait: it rides on and looks again. A rider moves off its lane
    // into the place over the last pullM, and has arrived standing within arriveM of its slot (a real bike stands a few
    // tenths short of where it is told, and short of one standing in the slot ahead of it: at 0.6 m three never arrived). In the place a rider follows another with slotGapM more than
    // the two halves between them (the slots are WorldPlaces.SLOT_M apart), not a queue's gap. It moves across inside the
    // place, at most pullM before its spot and pullLeastM at the least, and slows first to the speed that move takes
    // (entryMs at most, entryLeastMs at the least: CrewGroup.entry)
    // A rider pulls over to wait (for the player, or for the last rider of the line) only when it is far ahead of the
    // one it waits for: farS or more ahead of it (the gap over that one's speed, paceMs at the least) and out of its
    // sight (the land, as far.bin draws it, clearM or more over the line between their eyes, eyeM up, looked at every
    // stepM; or sightM or more apart). Nearer, it eases: ahead of a stopped player it rides on, after graceS (a restart in
    // place takes 5 s) slowing at easeMs2 to creepMs,
    // ahead of a riding player no faster than it (GROUP.ahead), ahead of the back as the leader's wait eases it (line)
    far: { farS: 75, paceMs: 15, sightM: 1500, eyeM: 1.3, stepM: 20, clearM: 1, creepMs: 8, graceS: 10, easeMs2: 1 },
    // Every sideways move of a rider is a smooth ease: a pass's swing out and back (pass), the move into a stopping place
    // and out of it (place), and its drift across its lane (drift: GROUP.road). An eased move takes at least the time
    // that keeps its lateral speed under rateMs and its lateral acceleration under accelMs2, so at speed it is longer
    move: { pass: { rateMs: 1.6, accelMs2: 1.5 }, place: { rateMs: 1.2, accelMs2: 1 }, drift: { rateMs: 0.3, accelMs2: 0.15 } },
    wait: { regroupM: 700, reachM: 1500, leadM: 15, pullM: 25, arriveM: 1, backMaxS: 240, slotGapM: 0, entryMs: 8, entryLeastMs: 2.5, pullLeastM: 6 },
    // A rider more than aheadM up the road from the player pulls in at the next stopping place on its own side within
    // reachM (past the room it needs to stop) and waits there until the player is rejoin.joinM past it, or for maxS at
    // most; then it falls in behind the player and passes back toward its place as after any wait. With no place in
    // reach it eases to the player's pace on its lane (never a wait on the carriageway), and looks again each tick.
    // The player's pace is its speed eased over paceS, never under leastMs: held to the player's speed of the moment, a
    // rider 350 m up the road stood in its lane while the player stood at a light, and crawled while the player came
    // up to speed after a restart or slowed for a hairpin (the owner, 2026-11-27: "they should only be stopping in the
    // designated stopping places"). A player who stays stopped is one the rider gets far from, and it pulls in
    ahead: { aheadM: 350, reachM: 600, maxS: 300, paceS: 15, leastMs: 4 },
    // The ride is over at the leg's line: a rider ahead of the player goes pastM past it at most, and never nearer than
    // shortM to the end of the road there is. There the stop's scene still takes it into the stop (EndShot.keep). One
    // that rode on ran off the end of the road: its plan went on by itself, the bike jumped 5 m at a time in sight of
    // the stop, and it vanished
    finish: { pastM: 110, shortM: 12, seenM: 200 },
    // A waiting rider pulls out once the player is joinM past its place (a rider waited for: once it, or any rider
    // whose place is behind its own, is within backM of it, so the line keeps its order; its own wait: once that is
    // over), the riders in front of it in the place have gone, and the road behind it is clear: every vehicle behind
    // further off than clearM and clearS of its speed, nobody within aheadM ahead (another rider pulling out too). It
    // moves back onto its lane over pullM. One that waits on the roadside stands in the line, so what comes up behind it
    // stands queued behind it: a vehicle behind slower than queuedMs does not hold it (it held it, and the queue behind
    // it, for good: riders waiting for the back stood there with the back queued behind them)
    rejoin: { joinM: 12, backM: 300, clearM: 20, clearS: 4, aheadM: 12, pullM: 25, queuedMs: 0.5 },
    // A pass: a rider passes the vehicle next ahead of it (within lookM) only when its own place in the group is ahead of
    // that one's (CHARACTERS `place`; the player's is its character's), it can ride gainMinMs faster than it within its
    // most (it rides up to gainMs faster), the vehicle ahead of that is roomM or more further on, no other pass is
    // within apartM, and the road is safe for the whole pass: every bend gentler than curveMax and no hairpin (kindAt
    // under hairpinMax) every stepM, no roadworks single lane in it or sightM past it, nothing coming the other way
    // within it, the distance that covers at carMs meanwhile and sightM more. Then it passes with its `passPerS` chance
    // a second. It swings swingM toward the centre line over inM (longer at speed: GROUP.move.pass), and closes on the other only once it is acrossM clear of it across, holds there until it is clearM past the other's
    // front, and swings back over inM; the other eases to `yield` of its pace meanwhile, and for letS once it sees one
    // close behind it that would pass it at the start of a straight of letM. A pass that would ride more than byMaxM
    // alongside is not started. One that meets an unsafe road while still behind swings back in; one that runs slackM
    // past its plan drops back to backM behind the other before it swings in. The player is passed only at playerMs or
    // more and on its lane line (within bandM of it). With real bikes (Traffic.realRiders) the swings are planned at the
    // speed the pass rides, not the rules' pace (about 45 m/s on the Tremola, which no bike reaches: 2 x swing alone took
    // 210 to 300 m of straight, so a pass rarely found room): the one passed holds the speed it had when the pass started
    // (holdLeastMs at the least), the passer rides at that plus its gain at the most, and swings back at the speed it has.
    // Every rider asks more than its real bike gives, so `real` sets the rest: a gain of real.gainMs; room ahead of the
    // one passed of roomS of its speed (readyM at the least); the chance drawn once a straight, at its start, for the
    // seconds the straight leaves after the pass (windowM past it read at the most), not once a second while most
    // straights went by; and a rider with a keen one readyM to letBendM behind it takes its bends at bendShare of its
    // grip and gathers speed at accelShare of its pull, unless it chases the one ahead of it itself (else every rider of
    // a keen chain eased and none closed)
    pass: { lookM: 35, gainMs: 6, gainMinMs: 2, roomM: 25, slackM: 60, backM: 3, apartM: 120, curveMax: 0.012, hairpinMax: 0.02, stepM: 5, carMs: 12, sightM: 60, goneM: 30, swingM: 2.2, inM: 16, acrossM: 0.4, clearM: 5, yield: 0.9, inLeastMs: 5, stallMs: 1, stallS: 2, letM: 100, letS: 8, byMaxM: 220, playerMs: 4, bandM: 0.6, holdLeastMs: 8, car: { gainMs: 8, passPerS: 1.6, curveMax: 0.02, roomM: 14, fileM: 9, heldM: 30, heldMs: 2 }, real: { gainMs: 7, roomS: 0.6, readyM: 14, windowM: 300, letBendM: 120, bendShare: 0.85, accelShare: 0.6 } },
    // Behind a car (`car`) the group does not wait as it does behind one of its own: every rider wants by, at passPerS or
    // its own keenness if that is more, up to gainMs faster than the car, on any road that bends no more than curveMax
    // (no hairpin does, and the straight before and after one counts as straight). A player held
    // up by a car within heldM, riding within heldMs of its speed, is passed with it (playerHeld). The riders of a queue go by in file: one behind a rider already out beside the car starts once
    // that one is fileM ahead of it and clear across, and never closes on it while both are out. Cars closer together than a rider needs to come back in
    // between (roomM) are passed as one row. A car further on stops a
    // pass only where the rider would come up to it before it is back in (roomM short of it). Before, one rider in the
    // group passed at a time and only on a straight of the whole pass (about 115 m), and the rest sat behind the one
    // that sat behind the car: 68 to 88% of the ride on legs 1 and 2
    // Moving off (the owner, 2026-11-27: "each rider should have a delay so they don't start moving until some time
    // after the bike in front ... look unnatural like a train"). A rider that has stood (slower than standMs for
    // stoodS) starts only once the bike in front of it in its queue (the nearest rider or player ahead within queueM;
    // in a stopping place, the last rider to leave it) has moved off and has both ridden its gap and had its delay:
    // gapM metres from where it stood and delayS seconds since it moved. The delay is from the rider's daring trait
    // (daring 5, eager, delayS[1]; daring 1, careful, delayS[0]), the gap from its time gap (gapS from gapFor[0] to
    // gapFor[1] takes gapM[0] to gapM[1]); each is moved by up to `spread` of it, stable per rider (its place). A rider
    // also stays standing behind a bike in front that still stands. Nothing waits for a player behind it. The band
    // asked for (0.8 to 2 s, 4 to 8 m) left the riders so spaced out after each light that on two seeds of five the
    // order never changed and nobody passed from place order; at 0.5 to 1.2 s and 3 to 6 m none did that the group
    // did not already do without the move-off
    moveOff: { startM: 0.5, leadM: 2, leadMostS: 12, standMs: 0.3, stoodS: 0.5, queueM: 30, delayS: [1.2, 0.5], gapM: [3, 6], gapFor: [1.4, 4.5], spread: 0.15 },
    // A rider is off the road (in no line and no queue) while it stands in a place, or while its box, as its offset
    // turns it, is clearM or more clear of a bike on its lane line. One waiting on the roadside is on the road
    aside: { clearM: 0.25 }
};

// A seeded stream of draws in [0, 1) (mulberry32): the group draws from its seed, never from Math.random
function groupStream(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// The group ride of a world's crew (GROUP). Traffic steps it each frame after the following rule has set each rider's
// stopM and planM: it orders the line (the riders on the road and the player, front first), sets each rider's share of
// its own pace (`factor`), the least speed of a pass (`floorMs`), whether it stands, its offset across the road (`off`,
// eased by distance so the heading has no step), and holds a rider for a stop (stopM, planM). Each rider has its own
// seeded stream, so the same seed rides the same ride.
class CrewGroup {
    static get RULES() { return GROUP; }

    // A character's group numbers: its own, or GROUP.rider
    static riderOf(character) {
        return (character && character.group) || GROUP.rider;
    }

    // A rider's offset across the road, moved on by the metres it rode: a smootherstep from `from` to `to` over `len`,
    // so the offset, its rate and its change of rate have no step
    static advance(ride, metres) {
        const t = ride.tr;
        if (!t.active) { ride.offRate = 0; return; }
        t.at = Math.min(t.len, t.at + Math.max(0, metres));
        const x = t.len > 0 ? t.at / t.len : 1;
        // (a move begun while another runs keeps the rate it had: rate0, metres across a metre, so its lateral speed
        // has no step; the quintic x - 6x^3 + 8x^4 - 3x^5 carries it, 0 with its rate and its change at both ends)
        const lift = (t.rate0 || 0) * t.len;
        ride.off = t.from + (t.to - t.from) * x * x * x * (10 - 15 * x + 6 * x * x) + lift * x * (1 - 6 * x * x + 8 * x * x * x - 3 * x * x * x * x);
        ride.offRate = t.len > 0 && x < 1 ? ((t.to - t.from) * 30 * x * x * (1 - x) * (1 - x) + lift * (1 - 18 * x * x + 32 * x * x * x - 15 * x * x * x * x)) / t.len : 0;
        if (x >= 1) t.active = false;
    }

    constructor(traffic, seed) {
        this.traffic = traffic;
        this.env = traffic.environment;
        this.seed = seed >>> 0;
        const player = CHARACTERS.find(c => c.name === traffic.playerRiderName);
        // The player's own place in the group, or none: then nobody passes it to take a place
        this.playerPlace = player && Number.isFinite(player.place) ? player.place : null;
        this.boxM = Traffic.sizeOf('bike').length;
        this.riders = [];
        this.entries = [];
        this.sync();
        this.playerEntry = { s: 0, speed: 0, ride: null };
        this.line = [];
        this.byS = (a, b) => b.s - a.s;
        this.stoppedS = 0;
        this.halted = false;
        this.fell = false; // The player fell and is not riding again yet
        this.haltS = 0;
        this.standing = false;
        this.standS = 0;
        this.lead = null;
        this.leadPace = null;
        // The group's clock, the player's move-off and the last rider to leave each place (GROUP.moveOff)
        this.clock = 0;
        this.go = { stood: null, stoodT: 0, goT: null, goS: 0 };
        this.from = this.fromT = null;
        this.lastOut = new Map();
        this.player = null;
        this.held = 0;
        this.kindSample = {};
        this.laneSample = {};
        this.stopSample = {};
        // What the group did, by kind (for the tests and a console)
        this.events = { halts: 0, holds: 0, waits: 0, noPlace: 0, ownStops: 0, rejoins: 0, passes: 0, aborts: 0, spurts: 0, aheads: 0, eases: 0 };
    }

    // The group is the crew Traffic rides: a rider taken away (or added) is out of it (or in it) from the next frame
    sync() {
        const bikes = this.traffic.motorcycles;
        let same = this.riders.length === bikes.length;
        for (let i = 0; same && i < bikes.length; i++) same = this.riders[i].bike === bikes[i];
        if (same) return;
        this.riders = bikes.map((bike, i) => bike.ride && bike.ride.group === this ? bike.ride : this.join(bike, i));
        this.entries = this.riders.map(ride => ({ s: 0, speed: 0, ride }));
    }

    join(bike, i) {
        const own = CrewGroup.riderOf(bike.character);
        const random = groupStream(this.seed + Math.imul(i + 1, 0x9e3779b1));
        const ride = {
            group: this, bike, own, random, index: -1, s: 0,
            place: bike.character && Number.isFinite(bike.character.place) ? bike.character.place : 99,
            state: 'ride', why: null, factor: 1, share: 1,
            noise: 1, noiseTo: 1, gap: own.gapS, gapTo: own.gapS, noiseT: random() * GROUP.noise.everyS, tickT: random() * GROUP.tickS,
            spurtS: 0, decided: null, waitS: 0, letS: 0, holdMs: Infinity, letBend: false, runEnd: -Infinity, waitFor: null, waitedS: 0,
            off: 0, offRate: 0, tr: { from: 0, to: 0, len: 0, at: 0, active: false },
            pass: { target: null, phase: null, startS: 0, gain: 0, planM: 0, clear: false, stallS: 0, inMs: Infinity },
            yielding: false, floorMs: 0, capMs: Infinity, stand: false, aside: false, easing: false,
            at: { s: 0, lateral: 0, y: NaN, off: 0, place: null, slot: 0, yaw: 0 }
        };
        CrewGroup.temper(ride, bike.character, random);
        bike.ride = ride;
        return ride;
    }

    // A rider's mood and its road position, drawn from its own stream (GROUP.mood, GROUP.road)
    static temper(ride, character, random) {
        const M = GROUP.mood, R = GROUP.road;
        const daring = character ? Vehicle.traitOf(character, 'daring') : 3;
        ride.mood = (2 * random() - 1) * M.start;
        ride.moodPace = M.pace[0] + M.pace[1] * daring;
        ride.moodPlaces = M.places[0] + M.places[1] * daring;
        ride.rank = ride.place;
        ride.drift = 0;
        ride.driftRate = 0;
        ride.driftShown = 0;
        ride.bias = (2 * random() - 1) * R.biasM;
        ride.wander = ride.bias;
        ride.wanderT = random() * R.wanderS;
        ride.side = random() < 0.5 ? -1 : 1;
        ride.swapT = R.swapS[0] + (R.swapS[1] - R.swapS[0]) * random();
        ride.driftTo = 0;
        // Its move-off (GROUP.moveOff): no draw, so the streams ride as before
        const O = GROUP.moveOff, own = ride.own;
        const lean = (((ride.place * 0.6180339887) % 1) * 2 - 1) * O.spread;
        const eager = Math.max(0, Math.min(1, (daring - 1) / 4));
        ride.goDelayS = (O.delayS[0] + (O.delayS[1] - O.delayS[0]) * eager) * (1 + lean);
        const far = Math.max(0, Math.min(1, ((own ? own.gapS : 2) - O.gapFor[0]) / (O.gapFor[1] - O.gapFor[0])));
        ride.goGapM = (O.gapM[0] + (O.gapM[1] - O.gapM[0]) * far) * (1 - lean);
        ride.stoodT = 0;
        ride.stood = null;
        ride.goT = null;
        ride.goS = 0;
    }

    // The metres an eased move of `delta` across takes at `speed` within its caps (GROUP.move): a smootherstep over T
    // seconds peaks at 1.875 delta / T across and 5.77 delta / T^2 of acceleration
    static moveM(delta, speed, caps) {
        const d = Math.abs(delta);
        const T = Math.max(1.875 * d / caps.rateMs, Math.sqrt(5.7735 * d / caps.accelMs2));
        return T * Math.max(0, speed);
    }

    static ease(ride, to, len) {
        const t = ride.tr;
        t.rate0 = t.active ? ride.offRate : 0;
        t.from = ride.off;
        t.to = to;
        t.len = Math.max(0.5, len);
        t.at = 0;
        t.active = true;
    }

    // A rider put down somewhere else (a restart beside it): it rides on its lane, in no pass and no wait
    placed(ride) {
        if (ride.pass.target && ride.pass.target !== 'player') ride.pass.target.yielding = false;
        ride.pass.target = null;
        ride.pass.phase = null;
        ride.state = 'ride';
        ride.why = null;
        ride.at.place = null;
        ride.tr.active = false;
        ride.off = 0;
        ride.offRate = 0;
        ride.drift = ride.driftRate = ride.driftShown = 0;
        ride.at.yaw = 0;
        ride.aside = false;
        ride.stand = false;
    }

    // The rider nearest behind a player it has lost is put back behind it, out of its sight (GROUP.bringUp)
    bringUp(dt, player) {
        const B = GROUP.bringUp, lead = this.lead, route = this.env.route, works = this.env.roadworks;
        this.bringS = Math.max(0, (this.bringS || 0) - dt);
        if (this.bringS > 0 || !lead || !player || !player.position || this.standing || this.halted || lead.speed < B.leastMs) return;
        const here = this.bringHere || (this.bringHere = {}), there = this.bringThere || (this.bringThere = {});
        const at = (s, out) => route.laneCurve(route.toUnits(s), 1, 0, 0, out);
        at(lead.s, here);
        const sin = Math.sin(here.heading), cos = Math.cos(here.heading);
        const unseen = (x, z) => { const dx = x - player.position.x, dz = z - player.position.z; const far = Math.hypot(dx, dz); return far >= B.farM || (far >= B.seenM && dx * sin + dz * cos < 0); };
        let ride = null;
        for (const r of this.riders) {
            if (r.state !== 'ride' || r.pass.phase || r.aside || r.bike.wrecked || r.bike.direction !== 1 || !r.bike.bikeGroup.visible) continue;
            if (lead.s - r.s > B.fromM && (!ride || r.s > ride.s)) ride = r;
        }
        if (!ride) return;
        this.bringS = B.everyS;
        const from = ride.bike.bikeGroup.position;
        if (!unseen(from.x, from.z)) return;
        for (let s = lead.s - B.toM; s > ride.s + B.roomM && s > 0; s -= B.roomM / 2) {
            if (this.line.some(e => e.ride !== ride && Math.abs(e.s - s) < B.roomM)) continue;
            if (works && (works.siteAt(s, B.worksM) || works.siteAhead(s, 1, B.worksM))) continue;
            at(s, there);
            if (!unseen(there.x, there.z)) continue;
            const u = route.toUnits(s), bike = ride.bike, drive = bike.drive || LANE_DRIVE.bike;
            this.placed(ride);
            bike.currentSegment = Math.floor(u);
            bike.segmentProgress = u - Math.floor(u);
            ride.s = s;
            // (as fast as the player, but no faster than the bends of its next seconds take)
            let speed = lead.speed;
            for (let d = 0; d < 60; d += 4) { const k = Math.abs(at(Math.min(route.length, s + d), there).curvature); if (k > 1e-6) speed = Math.min(speed, Math.sqrt(drive.lateral / k)); }
            bike.currentSpeed = speed;
            bike.updatePosition();
            this.events.brought = (this.events.brought || 0) + 1;
            this.order();
            return;
        }
    }

    // `player` the player's bike, `lead` the player as traffic reads it (Traffic.playerLead), or null
    step(dt, player, lead) {
        const route = this.env.route;
        this.sync();
        this.haltedS = this.halted ? (this.haltedS || 0) + dt : 0;
        this.frameS = dt;
        this.player = player;
        this.lead = lead && lead.direction === 1 ? lead : null;
        this.anyLead = lead;
        for (const ride of this.riders) {
            ride.s = route.fromUnits(ride.bike.currentSegment + ride.bike.segmentProgress);
            ride.bike.takePace(route);
        }
        this.watchPlayer(dt, player);
        this.clock += dt;
        for (const ride of this.riders) CrewGroup.watchGo(ride, ride.bike.currentSpeed || 0, ride.s, dt, this.clock);
        if (this.lead) CrewGroup.watchGo(this.go, this.lead.speed, this.lead.s, dt, this.clock);
        else { this.go.stood = null; this.go.goT = null; }
        this.watchStart(player);
        // The player's pace for a rider too far ahead of it (GROUP.ahead): its speed eased over paceS
        if (this.lead && !this.halted) this.leadPace = this.leadPace === null ? this.lead.speed : this.leadPace + (this.lead.speed - this.leadPace) * Math.min(1, dt / GROUP.ahead.paceS);
        else if (!this.lead) this.leadPace = null;
        this.order();
        this.bringUp(dt, player);
        this.held = 0;
        // Front first, so riders that wait together take their slots in the order they come to the place
        for (const e of this.line) if (e.ride) this.rideOn(e.ride, dt);
        for (const ride of this.riders) if (ride.index < 0) this.rideOn(ride, dt);
    }

    // The player stands (crashed, or slower than stopMs, and not in a queue): the riders behind it stop with it at
    // once. It has stopped (crashed, or standing for stopS): the riders ahead go to wait for it. Both end once it rides
    // faster than goMs
    watchPlayer(dt, player) {
        const P = GROUP.player, lead = this.lead;
        // A player who fell off the road is still where it fell along the ride; one gone down a side road
        // (Traffic.playerLeftS, set by Game.updateTrack) is where it left the ride: the group waits for it from there
        const away = !!player && Number.isFinite(this.traffic.playerLeftS);
        const s = away ? this.traffic.playerLeftS : lead ? lead.s : player && player.crashed && Number.isFinite(player.routeS) ? player.routeS : null;
        if (s === null || !player) {
            this.stoppedS = 0;
            this.standing = this.halted = this.fell = false;
            return;
        }
        this.away = away;
        if (away) {
            // (gone down a side road: stopped for the group at once)
            if (!this.halted) this.events.halts++;
            this.standing = this.halted = true;
            this.fell = false;
            this.standS = this.haltS = s;
            return;
        }
        const speed = lead ? lead.speed : 0;
        if (!player.crashed && speed >= P.stopMs) {
            this.standing = false;
            if (speed > P.goMs) {
                this.stoppedS = 0;
                this.halted = this.fell = false;
            }
            return;
        }
        if (!this.standing) {
            if (!player.crashed && this.queued(s)) return;
            this.standing = true;
            this.standS = s;
        }
        if (player.crashed) {
            // (where it lies: it slides on after the fall)
            this.fell = true;
            this.standS = s;
            if (this.halted) this.haltS = s;
        }
        this.stoppedS += dt;
        if (this.halted || (!player.crashed && this.stoppedS < P.stopS)) return;
        this.halted = true;
        this.haltS = s;
        this.events.halts++;
    }

    // Whether a player standing at s is in a queue: a vehicle standing on the road just ahead of it, or roadworks ahead
    queued(s) {
        const P = GROUP.player, works = this.env.roadworks, route = this.env.route;
        if (works && works.siteAhead && works.siteAhead(s, 1, P.worksM)) return true;
        for (const ride of this.riders) {
            if (!ride.aside && ride.s > s && ride.s - s < P.queueM && ride.bike.currentSpeed < GROUP.player.goMs) return true;
        }
        for (const car of this.traffic.cars) {
            const cs = route.fromUnits(car.currentSegment + car.segmentProgress);
            if (car.direction === 1 && cs > s && cs - s < P.queueM && car.currentSpeed < GROUP.player.goMs) return true;
        }
        return false;
    }

    order() {
        const line = this.line;
        line.length = 0;
        for (let i = 0; i < this.riders.length; i++) {
            const ride = this.riders[i];
            // (one that waits on the roadside stands on the carriageway's edge: it is in the line, and what comes up
            // behind it follows it and stops)
            ride.aside = (ride.state === 'wait' && !!ride.at.place) || this.offRoad(ride);
            ride.index = -1;
            if (ride.aside || !ride.bike.bikeGroup.visible) continue;
            const e = this.entries[i];
            e.s = ride.s;
            e.speed = ride.bike.currentSpeed || 0;
            line.push(e);
        }
        if (this.lead) {
            this.playerEntry.s = this.lead.s;
            this.playerEntry.speed = this.lead.speed;
            line.push(this.playerEntry);
        }
        // The world's cars going the group's way are in the line too (Traffic.WORLD_CARS `ahead`): the riders follow
        // them and pass them by the pass rule (`car` entries: wants, tryPass, passing)
        const route = this.env.route;
        const cars = this.carEntries || (this.carEntries = new Map());
        for (const car of this.traffic.cars) {
            // (a car out of the player's sight is drawn no more, and holds the riders behind it as any: it is in the line)
            if (car.direction !== 1 || car.waiting) continue;
            let e = cars.get(car);
            if (!e) cars.set(car, (e = { car, bike: car, ride: null, s: 0, speed: 0 }));
            e.s = route.fromUnits(car.currentSegment + car.segmentProgress);
            e.speed = car.currentSpeed || 0;
            line.push(e);
        }
        if (cars.size > this.traffic.cars.length) for (const car of [...cars.keys()]) if (!this.traffic.cars.includes(car)) cars.delete(car);
        line.sort(this.byS);
        for (let i = 0; i < line.length; i++) if (line[i].ride) line[i].ride.index = i;
    }

    // Whether a rider's box, at its offset and turned by its offset's rate, is clear of a bike on its lane line
    offRoad(ride) {
        if (ride.off === 0) return false;
        const size = Traffic.sizeOf('bike', ride.bike.model), r = Math.abs(ride.offRate), k = 1 / Math.sqrt(1 + r * r);
        const reach = size.length / 2 * r * k + size.width / 2 * k;
        return Math.abs(ride.off) - reach >= size.width / 2 + GROUP.aside.clearM;
    }

    // The metres a rider needs to stop where it plans to (LANE_DRIVE.bike.plan), and the lead in to a place
    roomOf(ride) {
        const v = ride.bike.currentSpeed || 0;
        return v * v / (2 * LANE_DRIVE.bike.plan) + GROUP.wait.leadM;
    }

    rideOn(ride, dt) {
        const G = GROUP, own = ride.own;
        ride.floorMs = 0;
        ride.stand = false;
        ride.noiseT -= dt;
        if (ride.noiseT <= 0) {
            ride.noiseT += G.noise.everyS;
            ride.noiseTo = 1 + (2 * ride.random() - 1) * own.wander;
            ride.gapTo = own.gapS * (1 + (3 * ride.random() - 1) * own.gapSpread);
        }
        const ease = Math.min(1, dt / G.noise.easeS);
        ride.noise += (ride.noiseTo - ride.noise) * ease;
        ride.gap += (ride.gapTo - ride.gap) * ease;
        if (ride.spurtS > 0) ride.spurtS = Math.max(0, ride.spurtS - dt);
        ride.tickT -= dt;
        const tick = ride.tickT <= 0;
        if (tick) {
            ride.tickT += G.tickS;
            this.moodOf(ride);
        }

        if (ride.state === 'ride') this.riding(ride, tick);
        else if (ride.state === 'hold') { if (!this.standing) ride.state = 'ride'; else if (tick) this.help(ride); }
        else if (ride.state === 'toWait') this.going(ride);
        else if (ride.state === 'wait') this.waiting(ride, dt);
        else if (ride.state === 'out' && !ride.tr.active) {
            ride.state = 'ride';
            ride.why = null;
        } else if (ride.state === 'out') {
            // (it moves back onto its lane at a crawl, so its move across keeps within GROUP.move.place)
            ride.capMs = GROUP.far.creepMs;
        }
        if (!ride.stand && !ride.aside && (ride.state === 'ride' || ride.state === 'hold') && this.waitsToGo(ride)) ride.stand = true;
        this.paceOf(ride, dt);
        this.holdOf(ride);
        this.roadOf(ride, dt, tick);
    }

    // At a leg's start in a car park: where the player stood (`from`) while riders stand in their places there, and the
    // group's clock when it first moved (`fromT`). Read from the bike itself: in the car park it is not on the ride yet,
    // so traffic has no lead (Traffic.playerLead), and the group set off without it
    watchStart(player) {
        const at = player && player.position;
        if (!at || !this.riders.some(ride => ride.bike.bay)) {
            this.from = this.fromT = null;
            return;
        }
        if (!this.from) this.from = { x: at.x, z: at.z };
        if (this.fromT === null && Math.hypot(at.x - this.from.x, at.z - this.from.z) > GROUP.moveOff.startM) this.fromT = this.clock;
    }

    // Whether one (a rider, or the player's `go`) stands or has moved off, and when and where it moved off
    static watchGo(one, speed, s, dt, clock) {
        const O = GROUP.moveOff;
        if (one.stood === null) {
            one.stood = speed < O.standMs;
            one.stoodT = one.stood ? O.stoodS : 0;
            return;
        }
        if (speed < O.standMs) {
            one.stoodT += dt;
            if (one.stoodT >= O.stoodS && !one.stood) {
                one.stood = true;
                one.goT = null;
            }
            return;
        }
        one.stoodT = 0;
        if (!one.stood) return;
        one.stood = false;
        one.goT = clock;
        one.goS = s;
    }

    // Whether `front` (a rider, or the player's `go`) is still moving off for a rider behind it: it stands, or it moved
    // off less than the rider's delay ago or less than its gap from where it stood (GROUP.moveOff)
    launching(ride, front, s, standing) {
        if (front.stood) return standing;
        return front.goT !== null && (this.clock - front.goT < ride.goDelayS || s - front.goS < ride.goGapM);
    }

    // A rider that stood on the road waits to move off until the bike in front of it in its queue has (GROUP.moveOff)
    waitsToGo(ride) {
        const O = GROUP.moveOff;
        if (!ride.stood) return false;
        // (at a leg's start the player leads: a rider in its place goes once the player has ridden off past it, or has
        // been gone for leadMostS some other way)
        if (ride.bike.bay && this.from && !(this.fromT !== null && ((this.lead && this.lead.s > ride.s + O.leadM) || this.clock - this.fromT > O.leadMostS))) return true;
        let front = null, ahead = Infinity;
        for (const o of this.riders) {
            if (o === ride || o.aside || !o.bike.bikeGroup.visible || (o.state !== 'ride' && o.state !== 'hold')) continue;
            const d = o.s - ride.s;
            if (d > 0 && d <= O.queueM && d < ahead) { ahead = d; front = o; }
        }
        // (the player in front: a player who stands holds it by the following rule and the group's hold, not here)
        if (this.lead && this.lead.s > ride.s && this.lead.s - ride.s <= O.queueM && this.lead.s - ride.s < ahead) return this.launching(ride, this.go, this.lead.s, false);
        return !!front && this.launching(ride, front, front.s, true);
    }

    // The rider's mood walks on (GROUP.mood), and with it the place it wants in the group
    moodOf(ride) {
        const M = GROUP.mood;
        ride.mood += -ride.mood * GROUP.tickS / M.tauS + (2 * ride.random() - 1) * M.kick;
        ride.mood = Math.max(-1, Math.min(1, ride.mood));
        ride.rank = ride.place - ride.moodPlaces * ride.mood;
    }

    // The player's drift on its lane (as a rider's: + toward the centre line), or 0 with no player
    playerDrift(direction) {
        return this.lead ? this.traffic.leadOff(this.lead, direction) * -Route.keepRight(direction) : 0;
    }

    // Where the rider rides across its lane (GROUP.road): its drift follows its wander, or staggers beside the bike
    // ahead of it, held within its lane's room, and moves there as a damped spring
    roadOf(ride, dt, tick) {
        const R = GROUP.road, bike = ride.bike, route = this.env.route, works = this.env.roadworks;
        ride.wanderT -= dt;
        if (ride.wanderT <= 0) {
            ride.wanderT += R.wanderS * (0.5 + ride.random());
            ride.wander = ride.bias + (2 * ride.random() - 1) * R.wanderM;
        }
        ride.swapT -= dt;
        if (ride.swapT <= 0) {
            ride.swapT += R.swapS[0] + (R.swapS[1] - R.swapS[0]) * ride.random();
            ride.side = -ride.side;
        }
        if (tick || ride.roomIn === undefined) {
            // (looked at ahead, so the room is narrow before the hairpin or the single lane, not in it)
            // (far enough ahead for the drift to come in at its rate: GROUP.move.drift)
            const ahead = ride.s + Math.max(40, 5 * (bike.currentSpeed || 0));
            const hairpin = route.kindAt ? Math.max(route.kindAt(ride.s, this.kindSample).hairpin, route.kindAt(ahead, this.kindSample).hairpin) : 0;
            ride.roomIn = R.inM + (R.hairpinInM - R.inM) * Math.min(1, hairpin / 0.3);
            ride.single = !!works && (!!works.siteAt(ride.s, Roadworks.BLEND_M) || !!works.siteAhead(ride.s, bike.direction, ahead - ride.s));
        }
        const inM = ride.roomIn;
        let to = ride.wander;
        const i = ride.index, line = this.line;
        if (i > 0 && line[i - 1].s - ride.s < R.followM) {
            // Staggered: to its side of the bike ahead, or the other side when its own has no room
            const ahead = line[i - 1];
            const d = ahead.ride ? ahead.ride.driftShown : ahead.car ? 0 : this.playerDrift(bike.direction);
            to = d + ride.side * R.staggerM;
            if (to > inM || to < -R.outM) to = d - ride.side * R.staggerM;
        }
        // (never across toward a player alongside it: the player's bump moves it, CONTACT.nudge)
        // (and it stops a move toward it at stopMs2, harder than its own ease)
        let stopping = false;
        if (this.lead && Math.abs(this.lead.s - ride.s) < this.boxM + R.besideM) {
            const toward = Math.sign(this.playerDrift(bike.direction) - ride.drift);
            to = toward > 0 ? Math.min(to, ride.drift) : Math.max(to, ride.drift);
            if (Math.sign(ride.driftRate) === toward) {
                ride.driftRate -= Math.sign(ride.driftRate) * Math.min(Math.abs(ride.driftRate), R.stopMs2 * dt);
                stopping = true;
            }
        }
        const passing = ride.pass.phase === 'out' || ride.pass.phase === 'by' || ride.pass.phase === 'back';
        if (ride.single || bike.inSingleLane || ride.state === 'hold' || passing) to = 0;
        else if (ride.yielding) to = R.yieldM;
        to = Math.max(-R.outM, Math.min(inM, to));
        ride.driftTo = to;
        // Toward the target at no more than rateMs across (less at a crawl: a bike that stands does not move across),
        // gathering and losing that speed at accelMs2 at the most, so it arrives with no step
        const M = GROUP.move.drift, e = to - ride.drift;
        const most = M.rateMs * Math.min(1, (bike.currentSpeed || 0) / 4);
        const want = Math.sign(e) * Math.min(most, Math.sqrt(2 * M.accelMs2 * Math.abs(e)));
        if (!stopping) ride.driftRate += Math.max(-M.accelMs2 * dt, Math.min(M.accelMs2 * dt, want - ride.driftRate));
        ride.drift += ride.driftRate * dt;
        // Into a stopping place and out of it the drift fades as the rider moves across to its spot
        let fade = 1;
        if ((ride.state === 'toWait' || ride.state === 'wait' || ride.state === 'out') && ride.at.off !== 0) fade = 1 - Math.max(0, Math.min(1, ride.off / ride.at.off));
        ride.driftShown = ride.drift * fade;
    }

    riding(ride, tick) {
        const G = GROUP, own = ride.own;
        const passing = ride.pass.phase === 'out' || ride.pass.phase === 'by' || ride.pass.phase === 'back';
        if (!passing) {
            // A stopped player: one far ahead of it waits for it in a place; nearer, it rides on at a crawl (GROUP.far)
            ride.creep = false;
            if (this.fell && this.help(ride)) return;
            if (this.halted && (ride.s > this.haltS || this.away)) {
                if (tick && this.far(ride, this.haltS, 0) && this.toWait(ride, 'player')) return;
                ride.creep = true;
            }
            if (this.standing && !this.away && ride.s < this.standS && this.standS - ride.s < G.hold.behindM) {
                // (one already closer than its gap stands where it is: holdOf)
                const v = ride.bike.currentSpeed || 0;
                if (this.standS - ride.s - 2 * Roadworks.BIKE_HALF_M - Roadworks.QUEUE_GAP_M >= v * v / (2 * G.hold.brake)) {
                    ride.state = 'hold';
                    this.events.holds++;
                    return;
                }
            }
            // Too far ahead of the player: it waits for it in the next place, or rides at its pace (GROUP.ahead)
            if (tick && this.aheadOf(ride)) return;
            // Far ahead of the last rider of the line, with the player not behind it: it waits for that rider when it is
            const tail = this.line.length ? this.line[this.line.length - 1] : null;
            // far ahead of it and out of its sight (GROUP.far); nearer, the leader's wait for the back eases it (rule 1)
            if (!this.halted && tail && tail.ride && ride.index >= 0 && tail.ride !== ride && ride.s - tail.s > G.wait.regroupM) {
                if (tick && this.far(ride, tail.s, tail.speed) && this.toWait(ride, 'back', null, tail.ride)) return;
            }
        }
        if (tick && own.spurt && ride.spurtS === 0) {
            const kind = this.env.route.kindAt ? this.env.route.kindAt(ride.s, this.kindSample) : { country: 1, mountain: 0, hairpin: 0 };
            const weight = kind.country * own.spurt.country + kind.mountain * own.spurt.mountain + kind.hairpin * own.spurt.hairpin;
            const chance = own.spurt.perKm * weight * (ride.bike.currentSpeed || 0) * G.tickS / 1000;
            if (ride.random() < chance) {
                ride.spurtS = own.spurt.seconds;
                this.events.spurts++;
            }
        }
        if (tick && own.stop && !ride.pass.phase && !this.halted && this.env.places) {
            const room = this.roomOf(ride);
            const place = this.env.places.next(ride.s + room, Route.keepRight(ride.bike.direction));
            if (place && place !== ride.decided && place.s - ride.s < room + 40) {
                ride.decided = place;
                if (ride.random() < own.stop.chance) {
                    ride.waitS = own.stop.waitS[0] + (own.stop.waitS[1] - own.stop.waitS[0]) * ride.random();
                    this.events.ownStops++;
                    if (this.toWait(ride, 'own', place)) return;
                }
            }
        }
        if (!ride.pass.phase) this.tryPass(ride, tick);
        if (tick) this.letBy(ride);
        this.passing(ride, tick);
        // (one right behind a rider that is swinging out to pass holds that rider's speed until it is out: it leaves the lane
        // the follower keeps to, and the follower closed on its swinging tail)
        const front = ride.index > 0 ? this.line[ride.index - 1] : null;
        if (front && front.ride && front.ride.pass.phase === 'out' && !ride.pass.phase && front.s - ride.s < 3 * this.boxM) ride.capMs = Math.min(ride.capMs, front.speed);
        if (!ride.yielding) ride.holdMs = Infinity;
        if (ride.holdMs < Infinity) ride.capMs = Math.min(ride.capMs, ride.holdMs);
        // (one too far ahead of the player, not yet far, rides no faster than the player; one ahead of a stopped player
        // crawls on)
        const F = GROUP.far;
        if (ride.easing && this.lead && !ride.pass.phase) ride.capMs = Math.min(ride.capMs, Math.max(GROUP.ahead.leastMs, this.leadPace));
        if (ride.creep && !ride.pass.phase && this.haltedS > F.graceS) ride.capMs = Math.min(ride.capMs, Math.max(F.creepMs, (ride.bike.currentSpeed || 0) - F.easeMs2 * (this.frameS || 0)));
    }

    // A rider more than GROUP.ahead.aheadM ahead of a riding player: off to the next place on its side within reach
    // (true), else it eases to the player's pace (ride.easing) until it is back within aheadM or a place comes in reach
    aheadOf(ride) {
        const A = GROUP.ahead, lead = this.lead;
        if (!lead || this.halted || ride.index < 0 || ride.s - lead.s <= A.aheadM) {
            ride.easing = false;
            return false;
        }
        // (it pulls in only when it is far ahead of the player, out of its sight: GROUP.far)
        if (!ride.pass.phase && this.far(ride, lead.s, lead.speed) && this.book(ride, null, A.reachM)) {
            ride.easing = false;
            this.events.aheads++;
            this.toWait(ride, 'ahead', null, null, true);
            return true;
        }
        if (!ride.easing) this.events.eases++;
        ride.easing = true;
        return false;
    }

    // Whether a rider is far ahead of the one it would wait for, at ride distance s moving at `speed` (GROUP.far): farS
    // or more ahead of it and out of its sight
    far(ride, s, speed) {
        const F = GROUP.far, gap = ride.s - s;
        if (gap <= 0 || gap / Math.max(speed || 0, F.paceMs) < F.farS) return false;
        return gap >= F.sightM || !this.sees(ride, s);
    }

    // Whether the eye of a rider at ride distance s sees the rider (the land of far.bin, the world's 100 m grid, held
    // clearM under the line between their eyes; the land the world draws is near it)
    sees(ride, s) {
        const F = GROUP.far, route = this.env.route, data = this.env.data;
        if (!data || typeof data.farHeight !== 'function') return true;
        const a = route.sample(ride.s, this.seeA || (this.seeA = {}));
        const ax = a.x, ay = a.y + F.eyeM, az = a.z;
        const b = route.sample(s, this.seeB || (this.seeB = {}));
        const bx = b.x, by = b.y + F.eyeM, bz = b.z;
        const length = Math.hypot(bx - ax, bz - az);
        for (let d = F.stepM; d < length - F.stepM; d += F.stepM) {
            const k = d / length;
            const h = data.farHeight(ax + (bx - ax) * k, az + (bz - az) * k);
            if (Number.isFinite(h) && h > ay + (by - ay) * k + F.clearM) return false;
        }
        return true;
    }

    // Off to wait: a slot in a stopping place ahead (`place`, or the next on its side); `booked`: the slot is already
    // aimed at (book). True once it is off. With no free slot in reach it does not wait (false): it rides on (at a crawl
    // ahead of a stopped player) and looks again each tick. A wait on the roadside stood it in its lane on the open road
    // (the owner, 2026-11-27)
    toWait(ride, why, place = null, waitFor = null, booked = false) {
        if (!booked) {
            const was = ride.state;
            ride.at.place = null;
            if (!this.book(ride, place)) {
                ride.state = was;
                this.events.noPlace++;
                return false;
            }
        }
        ride.state = 'toWait';
        ride.why = why;
        ride.waitFor = waitFor;
        ride.waitedS = 0;
        ride.easing = false;
        this.events.waits++;
        return true;
    }

    // Aims a rider at the next free slot of a place on its own side within `reach` (`chosen`, or the place a rider ahead
    // waits in, or the next one): true when it found one
    book(ride, chosen, reach = GROUP.wait.reachM) {
        const places = this.env.places, W = GROUP.wait;
        if (!places || !places.list) return false;
        const side = Route.keepRight(ride.bike.direction);
        const from = ride.s + this.roomOf(ride);
        let place = chosen;
        if (!place) {
            // The place a rider ahead waits in or is going to, when it is in reach
            for (const other of this.riders) {
                const p = other.at.place;
                if (other === ride || !p || (other.state !== 'toWait' && other.state !== 'wait')) continue;
                if (p.s + p.length >= from && p.s - ride.s < reach && (!place || p.s < place.s)) place = p;
            }
        }
        for (let tries = 0; tries < 4; tries++) {
            if (!place) place = places.next(from, side);
            if (!place || place.s - ride.s > reach) return false;
            let slot = 0;
            for (const other of this.riders) if (other !== ride && other.at.place === place && (other.state === 'toWait' || other.state === 'wait')) slot = Math.max(slot, other.at.slot + 1);
            if (slot < place.slots) {
                const at = places.stopAt(place, slot, this.env.ground && this.env.ground.groundY ? this.env.ground : null, this.stopSample);
                at.yaw = 0;
                if (at.s >= from - W.leadM) {
                    this.spot(ride, place, slot, at, from - W.leadM);
                    this.aim(ride, at.s, at.lateral, at.y, place, slot);
                    ride.at.yaw = at.yaw;
                    this.reslot(place, ride);
                    return true;
                }
            }
            place = places.next(place.s + place.length + 0.01, side);
        }
        return false;
    }

    // The riders still going to a place take its free slots in the order they come to it, front first: one that booked
    // after another but is ahead of it on the road took the slot behind it, and each waited for the other to move
    reslot(place, ride) {
        const W = GROUP.wait, places = this.env.places;
        ride.state = 'toWait';
        const going = this.riders.filter(o => o.at.place === place && o.state === 'toWait');
        if (going.length < 2) return;
        const slots = going.map(o => o.at.slot).sort((a, b) => a - b);
        const order = going.slice().sort((a, b) => b.s - a.s);
        if (order.every((o, k) => o.at.slot === slots[k])) return;
        for (const o of going) o.at.place = null;
        const ground = this.env.ground && this.env.ground.groundY ? this.env.ground : null;
        order.forEach((o, k) => {
            const at = places.stopAt(place, slots[k], ground, this.stopSample);
            at.yaw = 0;
            this.spot(o, place, slots[k], at, o.s + this.roomOf(o) - W.leadM);
            this.aim(o, at.s, at.lateral, at.y, place, slots[k]);
            o.at.yaw = at.yaw;
        });
    }

    // Whether two riders going to or waiting in one place have spots side by side across it (GROUP.spot)
    static beside(a, b) {
        if (!a || !b || !a.at.place || a.at.place !== b.at.place) return false;
        return Math.abs(a.at.lateral - b.at.lateral) >= Traffic.sizeOf('bike', a.bike.model).width + GROUP.spot.clearM;
    }

    // A rider's own spot in a place around its slot's (`at`, changed in place: s, lateral, y, yaw; GROUP.spot): moved
    // along, across, beside the rider of the slot ahead, turned; kept only inside the place and clear of the other
    // riders' spots there, else the slot's own
    spot(ride, place, slot, at, least) {
        const S = GROUP.spot, route = this.env.route, size = Traffic.sizeOf('bike', ride.bike.model), random = ride.random;
        const ground = this.env.ground && this.env.ground.groundY ? this.env.ground : null;
        const sample = this.spotSample || (this.spotSample = {});
        const verge = WorldPlaces.verge();
        let mate = null;
        for (const other of this.riders) if (other !== ride && other.at.place === place && (other.state === 'toWait' || other.state === 'wait') && other.at.slot === slot - 1) mate = other;
        for (let k = 0; k < S.tries; k++) {
            // Half stand nearly square to the road, half turned in or out
            let yaw = random() < 0.5 ? (2 * random() - 1) * S.squareMax : (random() < 0.5 ? -1 : 1) * (S.squareMax + random() * (S.yawMax - S.squareMax));
            let s, lateral;
            if (mate && Math.abs(mate.at.yaw || 0) <= S.squareMax && random() < S.abreast) {
                // Beside the rider of the slot ahead when it stands square, square too, on whichever side of it has
                // room (tried in turn)
                yaw = (2 * random() - 1) * S.squareMax;
                s = mate.at.s + (2 * random() - 1) * 0.3;
                lateral = mate.at.lateral + place.side * S.abreastM * (k % 2 ? -1 : 1);
            } else {
                s = at.s + random() * S.alongM;
                lateral = at.lateral + place.side * (2 * random() - 1) * S.abreastM / 2;
            }
            const p = route.sample(s, sample);
            const acrossHalf = size.length / 2 * Math.abs(Math.sin(yaw)) + size.width / 2 * Math.cos(yaw);
            const alongHalf = size.length / 2 * Math.cos(yaw) + size.width / 2 * Math.abs(Math.sin(yaw));
            const out = Math.abs(lateral);
            if (Math.sign(lateral) !== place.side || out - acrossHalf < p.width / 2 + S.edgeM) continue;
            if (out + acrossHalf > p.width / 2 + verge + WorldPlaces.padOf(place, s) - S.edgeM) continue;
            const ends = (place.taper || 0) + WorldPlaces.END_CLEAR_M / 2;
            if (s - alongHalf < place.s + ends || s + alongHalf > place.s + place.length - ends || s < least) continue;
            // Beside every other spot in the place (clear across) or behind it (clear along): a rider never rides
            // through another to its spot, nor queues short of it. And the same to the next slot's own, so the next
            // rider can always take its plain slot
            const apart = size.width + S.clearM, behind = size.length + S.clearM;
            let open = true;
            for (const other of this.riders) {
                if (other === ride || other.at.place !== place || (other.state !== 'toWait' && other.state !== 'wait')) continue;
                if (Math.abs(lateral - other.at.lateral) < apart && s > other.at.s - behind) open = false;
            }
            if (slot + 1 < place.slots) {
                const next = this.env.places.stopAt(place, slot + 1, null, this.spotNext || (this.spotNext = {}));
                if (Math.abs(lateral - next.lateral) < apart && s < next.s + behind) open = false;
            }
            if (!open) continue;
            const x = p.x + lateral * Math.cos(p.heading), z = p.z - lateral * Math.sin(p.heading);
            const mine = Traffic.box(x, z, p.heading + yaw, { length: size.length + S.clearM, width: size.width + S.clearM }, this.spotBox || (this.spotBox = {}));
            let clear = true;
            for (const other of this.riders) {
                if (other === ride || other.at.place !== place || (other.state !== 'toWait' && other.state !== 'wait')) continue;
                const q = route.sample(other.at.s, this.spotOther || (this.spotOther = {}));
                const ox = q.x + other.at.lateral * Math.cos(q.heading), oz = q.z - other.at.lateral * Math.sin(q.heading);
                const theirs = Traffic.box(ox, oz, q.heading + (other.at.yaw || 0), { length: size.length + S.clearM, width: size.width + S.clearM }, this.spotTheirs || (this.spotTheirs = {}));
                if (Traffic.overlap(mine, theirs) > 0) { clear = false; break; }
            }
            if (!clear) continue;
            // (and off the place's props: its kerb, a bench, a picnic table on the verge it may reach: PlaceMesh.at)
            const props = this.env.placeMesh;
            if (props && typeof props.at === 'function' && props.at(x, z, Math.max(alongHalf, acrossHalf) + S.clearM / 2)) continue;
            at.s = s;
            at.lateral = lateral;
            at.yaw = yaw;
            const y = ground ? ground.groundY(x, z) : p.y;
            at.y = Number.isFinite(y) ? y : p.y;
            return true;
        }
        return false;
    }

    aim(ride, s, lateral, y, place, slot) {
        const at = ride.at, route = this.env.route;
        at.s = s;
        at.lateral = lateral;
        at.y = y;
        at.place = place;
        at.slot = slot;
        at.off = lateral - route.laneCurve(route.toUnits(s), ride.bike.direction, 0, 0, this.laneSample).lateral;
    }

    // Whether the road from s over `length` is straight: every bend gentler than GROUP.pass.curveMax, no hairpin
    // The metres of straight road from s, up to `most` (0 off a straight)
    straightRun(s, most) {
        if (!this.straight(s, 0)) return 0;
        let d = 0;
        while (d < most && this.straight(s + d + GROUP.pass.stepM, 0)) d += GROUP.pass.stepM;
        return d;
    }

    // (`hairpins`: whether a hairpin's stretch counts, which the map draws some 60 m past the bend itself on both sides)
    straight(s, length, curveMax = GROUP.pass.curveMax, hairpins = true) {
        const P = GROUP.pass, route = this.env.route;
        for (let d = 0; d <= length; d += P.stepM) {
            const at = Math.max(0, Math.min(route.length, s + d));
            if (Math.abs(route.laneCurve(route.toUnits(at), 1, 0, 0, this.laneSample).curvature) > curveMax) return false;
            if (hairpins && route.kindAt && route.kindAt(at, this.kindSample).hairpin > P.hairpinMax) return false;
        }
        return true;
    }

    // How a rider going to its spot in a place moves across into it: {len, speed}, the metres before the spot it starts
    // its move at and the most speed it moves across at. The move is inside the place (from its start to the spot): a
    // move that started before it crossed the verge where a wall or the grass stands (airolo-lookout: a real bike hit
    // the wall, and at 16 m/s ran onto the grass and fell). The speed is the one that moves across in that room at the
    // move's own lateral limits (GROUP.move.place), entryMs at the most and leastMs at the least
    static entry(ride) {
        const W = GROUP.wait, place = ride.at.place, out = ride.entry || (ride.entry = { len: 0, speed: 0 });
        const delta = ride.at.off - (ride.tr.active ? ride.tr.from : ride.off);
        const room = place ? Math.max(W.pullLeastM, ride.at.s - place.s) : Infinity;
        const metresPerMs = CrewGroup.moveM(delta, 1, GROUP.move.place);
        out.speed = Math.max(W.entryLeastMs, Math.min(W.entryMs, metresPerMs > 0 ? room / metresPerMs : W.entryMs));
        // (never shorter than the move's own limits take at that speed: GROUP.move.place)
        out.len = Math.max(metresPerMs * out.speed, Math.min(room, W.pullM));
        return out;
    }

    // What lies on the road after the player's fall, from the lane line where it lies: {off (+ is Route.LEFT), m (ahead)}
    fallen() {
        const list = this.fallenList || (this.fallenList = []), route = this.env.route, player = this.player;
        list.length = 0;
        const lane = route.laneCurve(route.toUnits(this.standS), 1, 0, 0, this.fallenLane || (this.fallenLane = {})), sin = Math.sin(lane.heading), cos = Math.cos(lane.heading);
        const add = p => { const x = p.x - lane.x, z = p.z - lane.z; list.push({ off: x * cos - z * sin, m: x * sin + z * cos }); };
        add(player.position);
        if (player.riderFall && player.riderFall.on && player.riderFall.p) add(player.riderFall.p);
        for (const other of [...this.traffic.cars, ...this.traffic.motorcycles]) if (other.wrecked) add((other.carGroup || other.bikeGroup).position);
        return list;
    }

    // The metres from its lane line to the edge a rider stops at (GROUP.help)
    edgeOff(s) {
        const route = this.env.route, lane = route.laneCurve(route.toUnits(s), 1, 0, 0, this.edgeLane || (this.edgeLane = {}));
        const half = route.sample(s, this.edgeSample || (this.edgeSample = {})).width / 2;
        return Route.keepRight(1) * Math.max(0, half - GROUP.help.edgeM - Math.abs(lane.lateral));
    }

    // Which way a rider goes by what lies on the road: its offset from the lane line, or null when there is no way
    wayBy() {
        const H = GROUP.help, list = this.fallen().filter(one => Math.abs(one.m) < 25), right = Route.keepRight(1);
        const free = off => list.every(one => Math.abs(one.off - off) >= H.clearM);
        const edge = this.edgeOff(this.standS);
        for (const off of [0, edge / 2, edge]) if (free(off)) return off;
        const over = -right * GROUP.pass.swingM;
        if (!free(over)) return null;
        const route = this.env.route;
        return this.traffic.cars.some(car => {
            const s = route.fromUnits(car.currentSegment + car.segmentProgress);
            return car.direction < 0 && !car.waiting && s > this.standS - 15 && s < this.standS + H.sightM;
        }) ? null : over;
    }

    // Whether a rider is near enough to stop for a fallen player
    helps(ride) {
        const H = GROUP.help;
        if (ride.why === 'crash' && (ride.state === 'toWait' || ride.state === 'wait')) return true;
        return ride.s > this.standS - H.behindM && ride.s < this.standS + H.aheadM && ride.state !== 'wait';
    }

    // The place of the k-th rider from the fallen player, or null where nobody may stand (a site, the end of the ride)
    helpAt(from, k) {
        const H = GROUP.help, works = this.env.roadworks, s = from + H.firstM + H.gapM * k;
        if (works && (works.siteAt(from, H.worksM) || works.siteAhead(from, 1, H.worksM))) return null;
        return s > this.env.route.length - 30 ? null : s;
    }

    // Off to stop ahead of the fallen player: true once it is on its way
    help(ride) {
        if (!this.fell || ride.pass.phase || !this.helps(ride)) return false;
        const k = this.riders.filter(other => other !== ride && this.helps(other) && other.s < ride.s).length, s = this.helpAt(this.standS, k);
        if (s === null || (ride.s < this.standS + GROUP.help.pastM && this.wayBy() === null)) return false;
        const past = ride.s < this.standS + GROUP.help.pastM ? 0 : ride.s + this.roomOf(ride);
        this.stopAhead(ride, Math.max(s, past), k);
        ride.state = 'toWait';
        this.events.helps = (this.events.helps || 0) + 1;
        return true;
    }

    stopAhead(ride, s, k) {
        ride.why = 'crash';
        ride.waitFor = null;
        ride.waitedS = 0;
        ride.easing = ride.creep = false;
        ride.helpK = k;
        // (the furthest one goes first: clearToGo)
        Object.assign(ride.at, { s, off: this.edgeOff(s), place: null, slot: this.riders.length - k, yaw: 0, y: NaN });
    }

    // While the view is dark for the restart of a player who fell (Traffic.clearRiders): every rider near enough stands
    // ahead of where the player is put down at `s`, in the order they are in
    gather(s) {
        if (!this.fell) return;
        const near = this.riders.filter(ride => this.helps(ride) && ride.bike.bikeGroup.visible).sort((a, b) => a.s - b.s), route = this.env.route;
        if (!near.length || this.helpAt(s, near.length) === null) return;
        near.forEach((ride, k) => {
            const at = this.helpAt(s, k), u = route.toUnits(at), bike = ride.bike;
            this.placed(ride);
            this.stopAhead(ride, at, k);
            ride.state = 'wait';
            ride.stand = true;
            ride.off = ride.at.off;
            ride.s = at;
            bike.currentSpeed = 0;
            bike.currentSegment = Math.floor(u);
            bike.segmentProgress = u - Math.floor(u);
            bike.updatePosition();
        });
    }

    // On the way by a fallen player: round what lies on the road, slowly. False once it is by
    goingBy(ride) {
        const H = GROUP.help;
        ride.capMs = Infinity;
        ride.at.s = Math.max(ride.at.s, this.standS + H.firstM + H.gapM * ride.helpK);
        const d = this.standS + H.pastM - ride.s;
        if (d <= 0) return false;
        if (d > H.nearM) return true;
        ride.capMs = H.byMs;
        const way = this.wayBy();
        if (way === null) {
            if (d > 15) { ride.state = 'hold'; CrewGroup.ease(ride, 0, 15); }
        } else if (ride.tr.active ? Math.abs(ride.tr.to - way) > 0.4 : Math.abs(ride.off - way) > 0.4) CrewGroup.ease(ride, way, Math.max(10, d - 12));
        return true;
    }

    going(ride) {
        if (ride.why === 'crash') {
            // (the player rides again before it is there: it rides on)
            if (!this.standing) {
                ride.state = 'out';
                ride.leaveEnd = Infinity;
                CrewGroup.ease(ride, 0, GROUP.rejoin.pullM);
                return;
            }
            if (this.goingBy(ride)) return;
        }
        const W = GROUP.wait, d = ride.at.s - ride.s;
        // (over the room the move takes at the speed it comes in at, inside the place: CrewGroup.entry)
        const len = CrewGroup.entry(ride).len;
        // (and again when its spot moved: CrewGroup.reslot)
        if ((!ride.tr.active || ride.tr.to !== ride.at.off) && ride.off !== ride.at.off && d <= len + 0.3) CrewGroup.ease(ride, ride.at.off, d - 0.3);
        if (d <= W.arriveM && (ride.bike.currentSpeed || 0) < 0.3) {
            ride.state = 'wait';
            ride.tr.active = false;
            ride.off = ride.at.off;
            ride.offRate = 0;
        }
    }

    waiting(ride, dt) {
        const J = GROUP.rejoin;
        ride.stand = true;
        if (ride.why === 'own') {
            ride.waitS -= dt;
            if (this.halted) ride.why = 'player';
        }
        ride.waitedS += dt;
        if ((ride.why === 'back' || ride.why === 'ahead') && this.halted) ride.why = 'player';
        let ready;
        if (ride.why === 'own') ready = ride.waitS <= 0;
        // (a rider waiting for the back pulls out ahead of the first rider whose place is behind its own once that is
        // near, so the line keeps its order)
        else if (ride.why === 'back') ready = !ride.waitFor || ride.waitFor.s > ride.at.s - J.backM || ride.waitedS > GROUP.wait.backMaxS || this.nearBehind(ride);
        // (one that waited for a player who was too far behind it waits maxS at the most: the player may ride away)
        else ready = (!this.halted && !!this.lead && this.lead.s > ride.at.s + J.joinM) || (ride.why === 'ahead' && ride.waitedS > GROUP.ahead.maxS);
        if (!ready || !this.clearToGo(ride)) return;
        // (the last rider to leave the place has moved off and opened its gap: GROUP.moveOff)
        const last = ride.at.place ? this.lastOut.get(ride.at.place) : null;
        if (last && last.ride !== ride && (last.ride.state === 'out' || last.ride.state === 'ride') && Math.abs(last.ride.s - ride.s) < 2 * GROUP.moveOff.queueM && this.launching(ride, last.ride, last.ride.s, last.ride.state === 'out')) return;
        if (ride.at.place) this.lastOut.set(ride.at.place, { ride });
        ride.leaveEnd = ride.at.place ? ride.at.place.s + ride.at.place.length : Infinity;
        ride.state = 'out';
        ride.stand = false;
        ride.at.place = null;
        this.events.rejoins++;
        // (it gathers speed as it moves out, inside the place: CrewGroup.exit)
        CrewGroup.ease(ride, 0, CrewGroup.exit(ride).len);
    }

    // How a rider leaving a place moves back onto its lane: {len, speed}, the metres the move takes and the most speed
    // it moves out at. The move ends inside the place: one that moved out past the place's end crossed the verge (the
    // Tremola, s 5 113: a real bike rode onto a slope too steep to hold). The speed is the one that moves out in that
    // room at the move's own lateral limits, creepMs at the most (the move is long enough for the speed it reaches) and
    // GROUP.wait.entryLeastMs at the least
    static exit(ride) {
        const W = GROUP.wait, out = ride.exitMove || (ride.exitMove = { len: 0, speed: 0 });
        const room = Math.max(W.pullLeastM, (Number.isFinite(ride.leaveEnd) ? ride.leaveEnd : Infinity) - ride.s);
        const metresPerMs = CrewGroup.moveM(ride.tr.active ? ride.tr.from : ride.off, 1, GROUP.move.place);
        out.speed = Math.max(W.entryLeastMs, Math.min(GROUP.far.creepMs, metresPerMs > 0 ? room / metresPerMs : GROUP.far.creepMs));
        out.len = Math.max(metresPerMs * out.speed, Math.min(room, GROUP.rejoin.pullM));
        return out;
    }

    // Whether a rider whose place is behind this one's comes within GROUP.rejoin.backM of where it waits
    nearBehind(ride) {
        for (const e of this.line) if (e.ride && e.ride.place > ride.place && e.s < ride.at.s && e.s > ride.at.s - GROUP.rejoin.backM) return true;
        return false;
    }

    clearToGo(ride) {
        const J = GROUP.rejoin;
        for (const other of this.riders) {
            if (other !== ride && other.state === 'wait' && other.at.place === ride.at.place && Math.abs(other.at.s - ride.at.s) < GROUP.wait.reachM && other.at.slot < ride.at.slot) return false;
        }
        for (const e of this.line) {
            if (e.ride === ride) continue;
            const back = ride.s - e.s;
            if (back < 0 && -back < J.aheadM) return false;
            if (back >= 0 && back < J.clearM + e.speed * J.clearS && (ride.at.place || e.speed >= J.queuedMs)) return false;
        }
        // Nor while another rider off the road moves near it
        for (const other of this.riders) {
            if (other === ride || other.state === 'wait' || other.index >= 0) continue;
            const back = ride.s - other.s;
            if (back < J.aheadM && back > -J.aheadM - J.clearM) return false;
        }
        return true;
    }

    // Whether the player may be passed: moving, upright and on its lane line
    playerPassable() {
        const P = GROUP.pass, lead = this.lead;
        if (!lead || !this.player || this.player.crashed || lead.speed < P.playerMs) return false;
        return Math.abs(this.traffic.leadOff(lead, 1)) < P.bandM;
    }

    // Whether line[j] is the player on its lane, held up by the car next ahead of it (P.car.heldM of road, no more than
    // heldMs faster than it)
    playerHeld(j) {
        const C = GROUP.pass.car, me = this.line[j], next = this.line[j - 1], lead = this.lead;
        if (!lead || me !== this.playerEntry || !next || !next.car || !this.player || this.player.crashed) return false;
        return next.s - me.s < C.heldM + next.car.half && lead.speed < next.speed + C.heldMs && Math.abs(this.traffic.leadOff(lead, 1)) < GROUP.pass.bandM;
    }

    // Whether the player (a line entry ahead of the rider) is in front of it: clearly ahead (frontM past its front), or
    // ahead on its lane line (as the following rule reads it, CONTACT.follow)
    inFront(ride, entry) {
        const ahead = entry.s - ride.s;
        if (ahead > this.boxM + GROUP.line.frontM) return true;
        return ahead > CONTACT.follow.aheadM && !!this.lead && Math.abs(this.traffic.leadOff(this.lead, ride.bike.direction) - AIMotorcycle.sideOf(ride.bike)) < CONTACT.follow.bandM;
    }

    // Whether a rider's place in the group is ahead of the place of `ahead` (a line entry: a rider or the player)
    wants(ride, ahead) {
        if (ahead.ride) return ride.rank < ahead.ride.rank;
        // (a car going its way is passed by every rider: it is not of the group)
        if (ahead.car) return true;
        // (the player is passed by place only: the player keeps its place in the group whatever the riders' moods)
        return this.playerPlace !== null && ride.place < this.playerPlace;
    }

    // A rider with one close behind it that would pass it, on a straight, eases for a while to let it by
    letBy(ride) {
        const P = GROUP.pass, line = this.line, i = ride.index;
        if (ride.letS > 0) ride.letS = Math.max(0, ride.letS - GROUP.tickS);
        ride.letBend = false;
        const behind = i >= 0 ? line[i + 1] : null;
        if (!behind || !behind.ride || ride.pass.phase || !this.wants(behind.ride, line[i])) return;
        const gap = ride.s - behind.s;
        if (Traffic.realRiders && ride.state === 'ride' && behind.ride.state === 'ride' && !behind.ride.pass.phase && gap > P.real.readyM && gap < P.real.letBendM
            && !(i > 0 && this.wants(ride, line[i - 1]) && line[i - 1].s - ride.s < P.real.letBendM)) ride.letBend = true;
        if (gap > P.lookM) return;
        if (this.straight(ride.s, P.letM)) ride.letS = P.letS;
    }

    tryPass(ride, tick) {
        const P = GROUP.pass, line = this.line, i = ride.index, bike = ride.bike, real = Traffic.realRiders;
        if (!tick && !real) return;
        // (one held to the player's pace, too far ahead of it, passes nobody: GROUP.ahead)
        if (i <= 0 || bike.inSingleLane || ride.yielding || ride.easing || bike.shakenS > 0) return;
        // (the riders out beside a car ahead of it are not in its way: it looks past them to the car, and goes by in file)
        let j = i - 1;
        const file = line[j].ride && line[j].ride.pass.phase && line[j].ride.pass.target && line[j].ride.pass.target.car ? line[j].ride : null;
        if (file) {
            while (j > 0 && line[j].ride && line[j].ride.pass.phase) j--;
            const last = this.playerHeld(j) ? line[j - 1].car : line[j].car;
            if (!last || !file.pass.row.includes(last) || file.pass.phase === 'back' || !file.pass.clear || file.s - ride.s < P.car.fileM + this.boxM) return;
        }
        // (nor is a player who follows a car: they go by the two of them. A rider passed the car next ahead of it alone, so
        // while the player sat behind a car the whole group behind it sat there too)
        const held = this.playerHeld(j);
        const rear = line[j], car = !!rear.car || held;
        if (rear.s - ride.s > P.lookM) return;
        if (!held && !this.wants(ride, rear)) return;
        if (held) j--;
        // (cars too close together to come back in between are passed as one, up to the one in front)
        let front = j;
        const row = car ? [line[j].car] : null;
        while (car && front > 0 && line[front - 1].car && line[front - 1].s - line[front].s < P.car.roomM + line[front - 1].car.half + line[front].car.half) row.push(line[--front].car);
        const ahead = line[front], gap = ahead.s - ride.s;
        // (a car that lies there after a crash is not passed but gone round: RoadWrecks.round)
        if ((row || [ahead.ride && ahead.ride.bike]).some(one => one && one.wrecked)) return;
        if (ahead.ride ? ahead.ride.pass.phase || ahead.ride.state !== 'ride' : !ahead.car && !this.playerPassable()) return;
        // It passes up to gainMs faster than the other, within its most, and not at all under gainMinMs
        const gain = Math.min(car ? P.car.gainMs : real ? P.real.gainMs : P.gainMs, bike.baseSpeed * ride.own.most - ahead.speed);
        if (gain < P.gainMinMs) return;
        if (car) {
            // (what is in front of the car: room to come back in, but a rider still going by leaves it)
            let k = front - 1;
            while (k >= 0 && line[k].ride && line[k].ride.pass.phase) k--;
            if (k >= 0 && line[k].s - ahead.s < P.car.roomM + ahead.car.half) return;
        } else if (i > 1 && line[i - 2].s - ahead.s < (real ? Math.max(P.real.roomS * ahead.speed, P.real.readyM) : P.roomM)) return;
        for (const other of this.riders) if (other !== ride && other.pass.phase && Math.abs(other.s - ride.s) < P.apartM && !(car && other.pass.target && row.includes(other.pass.target.car) && other.pass.phase !== 'back' && other.s > ride.s)) return;
        // The metres it rides alongside: the gap and both bikes and clearM, and what it loses while it gathers speed
        const by = (gap + this.boxM + P.clearM + gain * gain / (2 * (real && bike.drive ? Math.max(LANE_DRIVE.bike.accel, bike.drive.accel) : LANE_DRIVE.bike.accel))) * (ahead.speed + gain) / gain;
        if (by > P.byMaxM) return;
        // (behind a car, at the pace it passes at: read at the rider's own pace, 30 m/s, the swing behind a car at 5 m/s
        // was 89 m and no straight of the Tremola held the pass)
        const swing = this.swingM(ride, Math.max(bike.currentSpeed || 0, ahead.speed + gain, Traffic.realRiders || ahead.car ? 0 : bike.baseSpeed * ride.factor));
        const need = 2 * swing + by, v = Math.max(bike.currentSpeed || 0, ahead.speed, 1);
        // The rider's keenness: its chance a second of safe road behind one it would pass
        let chance = (car ? Math.max(P.car.passPerS, ride.own.passPerS) : ride.own.passPerS) * GROUP.tickS;
        if (real && !car) {
            // (once a straight: the straight it is on has room for the pass or has none, decided at its start)
            if (ride.s < ride.runEnd || (!tick && !this.straight(ride.s, 0))) return;
            const have = this.straightRun(ride.s, need + P.real.windowM);
            if (have < need) { ride.runEnd = ride.s + have; return; }
            if (!this.clearRoad(ride.s, need, v, row)) { ride.runEnd = ride.s + P.stepM; return; }
            ride.runEnd = ride.s + have - need;
            chance = 1 - (1 - chance) ** Math.max(1, (have - need) / v / GROUP.tickS);
        } else if (!this.clearRoad(ride.s, need, v, row)) return;
        if (ride.random() >= chance) return;
        ride.pass.target = ahead.ride || (ahead.car ? ahead : 'player');
        ride.pass.row = row;
        ride.pass.rear = car ? rear : null;
        ride.pass.held = held;
        ride.pass.phase = 'out';
        ride.pass.startS = ride.s;
        ride.pass.stallS = 0;
        ride.pass.gain = gain;
        ride.pass.planM = need;
        if (ahead.ride) ahead.ride.yielding = true;
        if (ahead.ride && Traffic.realRiders) ahead.ride.holdMs = Math.max(ahead.speed, P.holdLeastMs);
        CrewGroup.ease(ride, -Route.keepRight(bike.direction) * P.swingM, swing);
        this.events.passes++;
    }

    // The metres a pass's swing out (or back) takes at `speed`: inM at the least, longer at speed (GROUP.move.pass)
    swingM(ride, speed) {
        return Math.max(GROUP.pass.inM, CrewGroup.moveM(GROUP.pass.swingM, speed, GROUP.move.pass));
    }

    // Whether a pass from s over `length` at `speed` is safe (GROUP.pass)
    // `passed`: the cars being passed, which stand in the window and block nothing
    clearRoad(s, length, speed, passed = null) {
        const P = GROUP.pass, route = this.env.route, works = this.env.roadworks;
        if (works && (works.siteAt(s, Roadworks.BLEND_M) || works.siteAhead(s, 1, length + P.sightM))) return false;
        if (!this.straight(s, length, passed ? P.car.curveMax : P.curveMax, !passed)) return false;
        const time = length / Math.max(speed, 1), reach = length + P.carMs * time + P.sightM;
        for (const car of this.traffic.cars) {
            if (passed && passed.includes(car)) continue;
            const cs = route.fromUnits(car.currentSegment + car.segmentProgress);
            if (car.pass && car.direction > 0 && Math.abs(cs - s) < P.sightM) return false;
            // (one that goes the same way as the car being passed rides on meanwhile)
            if (passed && car.direction >= 0) {
                if (cs > s - 10 && cs + (car.currentSpeed || 0) * length / Math.max(speed, 1) < s + length + P.car.roomM) return false;
                continue;
            }
            // (one that has gone by is left goneM behind before a rider swings out; a sports car comes faster than carMs)
            const more = car.spec && car.spec.fast ? Math.max(0, Math.max(car.currentSpeed || 0, car.paceMs || 0) - P.carMs) * time : 0;
            if (car.direction < 0 ? cs > s - P.goneM && cs < s + reach + more : cs > s - 10 && cs < s + length + 10) return false;
        }
        const lead = this.anyLead;
        if (lead && lead.direction < 0 && lead.s > s - 10 && lead.s < s + reach) return false;
        return true;
    }

    passing(ride, tick) {
        const P = GROUP.pass, pass = ride.pass;
        ride.capMs = Infinity;
        if (!pass.phase) return;
        if (pass.phase === 'in') {
            if (!ride.tr.active) { pass.phase = null; pass.target = null; pass.inMs = Infinity; }
            else if (Traffic.realRiders) ride.capMs = pass.inMs;
            return;
        }
        const target = pass.target, lead = this.lead;
        if (target === 'player' && !lead) return this.endPass(ride, false);
        const ts = target === 'player' ? lead.s : target.s;
        const tv = target === 'player' ? lead.speed : target.bike.currentSpeed || 0;
        // Far enough behind the other to swing in and follow it
        // (behind a row of cars: behind its last)
        const rear = pass.rear, behind = ride.s < (rear ? rear.s - (rear.car ? rear.car.half - Roadworks.BIKE_HALF_M : 0) : ts) - (2 * Roadworks.BIKE_HALF_M + Roadworks.QUEUE_GAP_M + P.backM);
        if (pass.phase === 'back') {
            ride.capMs = Math.max(0, tv - P.gainMinMs);
            if (behind) return this.endPass(ride, false);
            // (a car that stands, or crawls, never draws ahead of a rider beside it: the rider goes on by once the road is
            // clear. It stood out there for 485 s)
            if (!tick || !target.car || !this.clearRoad(ride.s, 2 * this.swingM(ride, ride.bike.currentSpeed || 0) + this.boxM + P.clearM, ride.bike.currentSpeed || 1, pass.row)) return;
            pass.phase = 'by';
            pass.startS = ride.s;
        }
        // It closes on the other only once it is out beside it, clear across (its box and clearM): an eased swing at
        // speed is long, and closing before it is out ran it into the other's back
        const across = Math.abs(this.sideOf(ride) - (target === 'player' ? this.traffic.leadOff(lead, ride.bike.direction) : target.car ? 0 : this.sideOf(target)));
        // (a car is passed clear of its own half width, not a bike's)
        pass.clear = across >= (target.car ? (Math.max(...pass.row.map(car => car.spec.width)) + Traffic.sizeOf('bike', ride.bike.model).width) / 2 : Traffic.sizeOf('bike', ride.bike.model).width) + P.acrossM;
        ride.floorMs = pass.clear ? Math.min(ride.bike.baseSpeed * ride.own.most, tv + pass.gain) : 0;
        // (in file beside a car it holds to the pace of the one in front of it)
        if (target.car) for (const other of this.riders) {
            if (other === ride || !other.pass.phase || !other.pass.target || !pass.row.includes(other.pass.target.car) || other.s <= ride.s || other.s - ride.s > P.car.fileM + this.boxM) continue;
            ride.floorMs = Math.min(ride.floorMs, other.bike.currentSpeed || 0);
            ride.capMs = Math.min(ride.capMs, Math.max(0, (other.bike.currentSpeed || 0) - (other.s - ride.s < P.car.fileM ? 1 : 0)));
        }
        // (a real bike closes on the player only once clear: its body is behind the plan's offset, and one that gained while
        // still swinging out ran into the other's back and was put back by the contact, each step, for as long as the
        // swing took)
        if (Traffic.realRiders) ride.capMs = Math.min(ride.capMs, ride.bike.baseSpeed * ride.own.most, pass.clear || target !== 'player' ? tv + pass.gain : Math.max(tv, Math.min(ride.bike.currentSpeed || 0, tv + pass.gain)));
        if (pass.phase === 'out' && !ride.tr.active) pass.phase = 'by';
        // (clear of a car's front: its half is longer than a bike's)
        if (ride.s - ts >= this.boxM + P.clearM + (target.car ? target.car.half - Roadworks.BIKE_HALF_M : 0)) return this.endPass(ride, false);
        if (!tick) return;
        // A pass that runs long (the other did not yield, or something ahead holds the rider) drops back behind; one that
        // meets an unsafe road drops back in while it is still behind, and goes on by once alongside
        // (by a car it goes on for as long as the road is clear)
        // (one beside a rider that gains nothing on it for stallS, both held by what is in front of them, is over: they rode
        // side by side for 15 s and into the bend at the end of the straight, gotthard-north s 444)
        pass.stallS = pass.phase === 'by' && target.bike && (ride.bike.currentSpeed || 0) - tv < P.stallMs ? pass.stallS + GROUP.tickS : 0;
        const long = ride.s - pass.startS > pass.planM + P.slackM || pass.stallS > P.stallS;
        if ((!long || target.car) && this.clearRoad(ride.s, 2 * this.swingM(ride, ride.bike.currentSpeed || 0) + this.boxM + P.clearM, ride.bike.currentSpeed || 1, pass.row)) return;
        this.events.aborts++;
        if (behind) return this.endPass(ride, false);
        if (!long) return;
        pass.phase = 'back';
        ride.floorMs = 0;
        if (target !== 'player') target.yielding = false;
    }

    // Where a rider of the group rides across the road off its lane line (+ is Route.LEFT): its offset and its drift
    // Whether a rider out beside a car goes by this vehicle too: any car of the row it passes, or a rider in its lane behind
    // them, clear across from it. Held by the row's rear car, a rider rode beside it to the end of the straight and on
    // into the bend, and no two cars that drove close together were ever passed
    static goesBy(ride, vehicle) {
        if (ride.pass.row && ride.pass.row.includes(vehicle)) return true;
        const other = vehicle.ride;
        return !!other && !other.pass.phase && Math.abs(ride.off + AIMotorcycle.sideOf(ride.bike) - other.off - AIMotorcycle.sideOf(vehicle)) >= CONTACT.boxes.bike.width + GROUP.pass.acrossM;
    }

    sideOf(ride) {
        return ride.off + AIMotorcycle.sideOf(ride.bike);
    }

    endPass(ride, abort) {
        const P = GROUP.pass, pass = ride.pass;
        pass.clear = false;
        if (pass.target && pass.target !== 'player') pass.target.yielding = false;
        pass.phase = 'in';
        ride.floorMs = 0;
        ride.capMs = Infinity;
        if (abort) this.events.aborts++;
        // (over the room for the speed it may gather on the way back: its pace)
        // (inLeastMs at the least: one that stood as it swung in was held to standing, out of its lane, for good)
        pass.inMs = Traffic.realRiders ? Math.max(P.inLeastMs, ride.bike.currentSpeed || 0) : Infinity;
        CrewGroup.ease(ride, 0, this.swingM(ride, Traffic.realRiders ? pass.inMs : Math.max(ride.bike.currentSpeed || 0, ride.bike.baseSpeed * ride.factor)));
    }

    // The rider's share of its own pace: its gap to the one ahead, the one behind, its noise and a spurt, between its
    // least and its most
    paceOf(ride, dt) {
        const L = GROUP.line, own = ride.own, bike = ride.bike, line = this.line, i = ride.index;
        let share = 1;
        if (i >= 0) {
            let ahead = i > 0 ? line[i - 1] : null;
            // A player beside the rider or coming past is not one it follows: it holds its pace (it neither races nor
            // brakes for a player alongside)
            if (ahead && !ahead.ride && !ahead.car && !this.inFront(ride, ahead)) ahead = i > 1 ? line[i - 2] : null;
            if (ahead && ahead.s - ride.s < L.lookM && !(ride.pass.phase === 'out' || ride.pass.phase === 'by' || ride.pass.phase === 'back')) {
                // A rider that would pass the one ahead closes up to it first
                const keen = ride.state === 'ride' && (this.wants(ride, ahead) || (!ahead.ride && !ahead.car && this.playerHeld(ahead === line[i - 1] ? i - 1 : i - 2)));
                const gap = ride.gap * (1 - GROUP.mood.gap * ride.mood);
                const want = keen ? L.gapMinM : Math.max(L.gapMinM, gap * Math.max(bike.currentSpeed || 0, 0.5 * bike.baseSpeed));
                share = 1 + L.gain * (ahead.s - ride.s - want) / want;
            } else if (ahead && ride.state === 'ride' && !ride.pass.phase) share = own.most;
            // (one further than lookM behind the next rider ahead presses on at its most to close up, as the gap rule
            // does at lookM; at its own pace it fell further behind, and the riders ahead stood to wait for it)
        }
        share *= ride.noise * (1 + ride.moodPace * ride.mood);
        if (ride.spurtS > 0 && own.spurt) share *= own.spurt.gain;
        if (ride.yielding || ride.letS > 0) share = Math.min(share, GROUP.pass.yield);
        share = Math.max(own.least, Math.min(own.most, share));
        // A rider that leads waits for the back of the line: the last on the road behind it, the player too
        let least = own.least;
        if (i >= 0 && i < line.length - 1 && (i === 0 || line[i - 1].s - ride.s >= L.lookM)) {
            const back = ride.s - line[line.length - 1].s;
            if (back > L.backFromM) {
                // (and on to farShare as the back drops on to farM: it eases rather than pulls over, GROUP.far)
                let wait = 1 - (1 - L.waitShare) * Math.min(1, (back - L.backFromM) / (L.backToM - L.backFromM));
                if (back > L.backToM && L.farM > L.backToM) wait -= (L.waitShare - L.farShare) * Math.min(1, (back - L.backToM) / (L.farM - L.backToM));
                least = Math.min(least, wait);
                share = Math.min(share, wait);
            }
        }
        // How far behind a riding player it is, 0 to 1 (GROUP.keepUp)
        const K = GROUP.keepUp, behind = this.lead && !this.standing && !this.halted ? this.lead.s - ride.s : 0, want = Math.max(0, Math.min(1, (behind - K.fromM) / (K.toM - K.fromM)));
        ride.chase = (ride.chase || 0) + (want - (ride.chase || 0)) * Math.min(1, dt / L.easeS);
        ride.share = share;
        ride.factor += (share - ride.factor) * Math.min(1, dt / L.easeS);
        ride.factor = Math.max(least, Math.min(own.most, ride.factor));
    }

    // A stop: behind a stopped player, at a place's slot, or standing in it
    holdOf(ride) {
        const bike = ride.bike;
        let d = null;
        if (ride.state === 'hold') d = this.standS - GROUP.hold.gapM * (++this.held) - ride.s;
        else if (ride.state === 'toWait') d = ride.at.s - ride.s;
        else if (ride.state === 'wait') d = 0;
        else if (ride.state === 'ride' && Number.isFinite(this.env.endS)) {
            const to = Math.min(this.env.endS + GROUP.finish.pastM, this.env.route.length - GROUP.finish.shortM) - ride.s;
            if (to < GROUP.finish.seenM) d = Math.max(0, to);
        }
        const leaving = ride.state === 'out' && ride.tr.active && Number.isFinite(ride.leaveEnd);
        if (d === null && !leaving) return;
        let plan = d === null ? Infinity : d;
        // On its way into a place it comes down to its entry speed by the start of its move across, and holds no more
        // until it stops (CrewGroup.entry)
        if (ride.state === 'toWait' && ride.at.off !== 0) {
            const brake = (bike.drive || LANE_DRIVE.bike).plan, entry = CrewGroup.entry(ride);
            plan = Math.min(d, Math.max(0, d - entry.len - 0.3) + entry.speed * entry.speed / (2 * brake) + 0.3);
        }
        // Leaving one, it moves out no faster than its move out of the place takes, until the move ends (CrewGroup.exit)
        if (leaving) {
            const speed = ride.exitMove ? ride.exitMove.speed : CrewGroup.exit(ride).speed;
            plan = Math.min(plan, speed * speed / (2 * (bike.drive || LANE_DRIVE.bike).plan) + 0.3);
        }
        bike.planM = Math.min(bike.planM === undefined ? Infinity : bike.planM, plan);
        if (d !== null && !(bike.stopM <= Math.max(0, d))) {
            bike.stopM = Math.max(0, d);
            bike.holdS = ride.s + bike.direction * bike.stopM;
        }
    }
}

// Metres between the lane line's samples when traffic looks ahead for a bend
const LANE_LOOK_STEP_M = 1;

// The units of u a world vehicle moves for `metres` along its lane line (WorldRoute.laneCurve): the line's own
// length, so a car keeps its speed where the samples are unevenly spaced and on the outside of a bend
// A vehicle's own line at u: the lane line, moved across by its kind's line where it has one (Traffic.lineFor: a vehicle
// wider than the car keeps its body as far from the edge as the car's, and a coach takes the whole road in a tight bend)
function laneOf(route, vehicle, u, out) {
    const line = vehicle.kindLine;
    if (!line) return route.laneCurve(u, vehicle.direction, 0, 0, out);
    // (the rows' offsets joined by the lane line's own uniform cubic B-spline: no step in the heading or the yaw rate)
    const last = line.length - 1;
    const at = Math.max(0, Math.min(last, u));
    const i = Math.max(0, Math.min(last - 1, Math.floor(at)));
    const t = at - i, t2 = t * t, t3 = t2 * t, m = 1 - t;
    const r0 = line[Math.max(0, i - 1)], r1 = line[i], r2 = line[i + 1], r3 = line[Math.min(last, i + 2)];
    const extra = (m * m * m * r0 + (3 * t3 - 6 * t2 + 4) * r1 + (-3 * t3 + 3 * t2 + 3 * t + 1) * r2 + t3 * r3) / 6;
    const rate = (-m * m * r0 + (3 * t2 - 4 * t) * r1 + (-3 * t2 + 2 * t + 1) * r2 + t2 * r3) / 2;
    return route.laneCurve(u, vehicle.direction, extra, rate, out);
}

function laneStep(route, vehicle, metres) {
    const lane = laneOf(route, vehicle, vehicle.currentSegment + vehicle.segmentProgress, vehicle.stepSample || (vehicle.stepSample = {}));
    return metres / Math.max(lane.metres, 0.05);
}

// A world vehicle's speed this frame: from `speed` toward `want`, but never over the speed from which it can still
// brake at `drive.plan` to sqrt(drive.lateral / curvature), and to sqrt(drive.turnIn / curvature change per metre), at
// every point of its lane line within its braking distance, and changed by at most drive.accel or drive.brake a second, so the speed (and with it the yaw rate a
// bend asks for) has no step
function laneSpeed(route, vehicle, speed, want, drive, dt) {
    const look = vehicle.lookSample || (vehicle.lookSample = {});
    const horizon = speed * speed / (2 * drive.plan) + 10;
    const last = route.points.length - 1;
    let u = vehicle.currentSegment + vehicle.segmentProgress;
    let cap = Infinity, before = null;
    // A real bike (drive.brakeAt, the brake it plans at a lean: LanePilot.limits) brakes for a bend upright on the way
    // and on the brake its lean leaves as it leans in: its speed is built back from the farthest bend, each step braked
    // at the lean the bike has there at that speed. Braked at the bend's own lean all the way, it braked early for
    // every bend and lost speed on every straight
    const lean = drive.brakeAt ? (vehicle.leanLook || (vehicle.leanLook = { k: [], most: [] })) : null;
    let n = 0;
    for (let d = 0; d <= (lean ? Math.max(horizon, speed * speed / (2 * drive.plan) + 10) : horizon) && u >= 0 && u <= last; d += LANE_LOOK_STEP_M) {
        laneOf(route, vehicle, u, look);
        const k = Math.abs(look.curvature);
        let most = Infinity;
        if (k > 1e-6) most = Math.sqrt(drive.lateral / k);
        const change = before === null ? 0 : Math.abs(look.curvature - before) / LANE_LOOK_STEP_M;
        if (change > 1e-6) most = Math.min(most, Math.sqrt(drive.turnIn / change));
        if (lean) { lean.k[n] = k; lean.most[n] = most; n++; }
        else if (most < Infinity) cap = Math.min(cap, Math.sqrt(most * most + 2 * drive.plan * d));
        before = look.curvature;
        u += vehicle.direction * LANE_LOOK_STEP_M / Math.max(look.metres, 0.05);
    }
    if (lean) {
        let v2 = Infinity;
        for (let i = n - 1; i >= 0; i--) {
            if (v2 < Infinity) v2 += 2 * drive.brakeAt(Math.atan(v2 * lean.k[i] / 9.81)) * LANE_LOOK_STEP_M;
            v2 = Math.min(v2, lean.most[i] * lean.most[i]);
        }
        cap = Math.sqrt(v2);
    }
    // A roadworks light or what is ahead in the lane (Traffic.holdForRoadworks): stop within the metres left. planM
    // has the room the vehicle ahead still needs to stop itself, so a vehicle follows one that moves at a gap that
    // grows with its speed; stopM alone is the room to a thing that stands
    const hold = vehicle.planM !== undefined ? vehicle.planM : vehicle.stopM;
    if (hold !== undefined && hold < Infinity) cap = Math.min(cap, Math.sqrt(2 * drive.plan * Math.max(0, hold - 0.3)));
    const target = Math.min(want, cap);
    // A vehicle just placed (spawned, or moved by a restart) starts at a speed its place allows
    if (!vehicle.laneMoving) {
        vehicle.laneMoving = true;
        return Math.min(speed, target);
    }
    const next = Math.max(speed - drive.brake * dt, Math.min(speed + drive.accel * dt, target));
    // (whether it reached the speed it heads for this step: its change is then the last of the way there, not a rate;
    // a rider's real bike reads it, AIMotorcycle.stepBody)
    vehicle.laneReached = next === target;
    return next;
}

// The metres of its lane line a world vehicle moves this frame: its speed's, but never past the place it must stand
// (stopM, in metres of ride), where it stops. A lane is longer or shorter than the ride beside it (a bend, the blend
// into the open lane), so the hold is turned into the lane's own metres first
function laneMetres(route, vehicle, dt) {
    const want = vehicle.currentSpeed * dt;
    const hold = vehicle.stopM;
    if (hold === undefined || hold === Infinity) return want;
    const u = vehicle.currentSegment + vehicle.segmentProgress;
    const i = Math.max(0, Math.min(route.points.length - 2, Math.floor(u)));
    const span = route.points[i + 1].s - route.points[i].s;
    const lane = laneOf(route, vehicle, u, vehicle.holdSample || (vehicle.holdSample = {}));
    const most = Math.max(0, hold) * (span > 0 ? Math.min(1, lane.metres / span) : 1);
    if (!(want > most)) return want;
    vehicle.currentSpeed = dt > 0 ? most / dt : 0;
    return most;
}

class Traffic {
    // The crew's paces by trait, slowest first (CREW_PACES above)
    static get PACES() { return CREW_PACES; }

    // The pace of a trait value: {speed, spread, corner}, between two rows for a value between them
    static paceOf(trait, out = {}) {
        const last = CREW_PACES.length - 1;
        const at = Math.max(0, Math.min(last, (Number.isFinite(trait) ? trait : CREW_PACES[0].trait) - CREW_PACES[0].trait));
        const low = CREW_PACES[Math.min(last - 1, Math.floor(at))], high = CREW_PACES[Math.min(last - 1, Math.floor(at)) + 1];
        const t = at - (low.trait - CREW_PACES[0].trait);
        out.speed = low.speed + (high.speed - low.speed) * t;
        out.spread = low.spread + (high.spread - low.spread) * t;
        out.corner = low.corner + (high.corner - low.corner) * t;
        return out;
    }

    // The name of the row nearest a trait value
    static skillOf(trait) {
        return CREW_PACES.reduce((best, row) => (Math.abs(row.trait - trait) < Math.abs(best.trait - trait) ? row : best)).skill;
    }

    // The trait a rider's pace is read at. On a leg, which has no kinds of road, the mean of its country and mountain
    // traits; in a world, its trait for each kind of road by that kind's share of the road it is on
    // (WorldRoute.kindAt: {hairpin, mountain, country}), so the pace changes over the same distance as the shares do
    static roadTrait(character, kind = null) {
        const country = Vehicle.traitOf(character, 'country'), mountain = Vehicle.traitOf(character, 'mountain');
        if (!kind) return (country + mountain) / 2;
        return kind.hairpin * Vehicle.traitOf(character, 'hairpins') + kind.mountain * mountain + kind.country * country;
    }

    // The sizes and thresholds of contact (CONTACT above)
    static get CONTACT() { return CONTACT; }

    // The kinds of a world's traffic and how many cars a world ride has (VEHICLE_KINDS, WORLD_CARS above)
    static get KINDS() { return VEHICLE_KINDS; }
    static get WORLD_CARS() { return WORLD_CARS; }

    // The kind of a draw in [0, 1): by the kinds' shares, in the table's order
    static kindOf(draw, stage = null) {
        const column = VALLEYS.has(stage) ? 'valley' : 'share';
        let sum = 0;
        const names = Object.keys(VEHICLE_KINDS);
        for (const name of names) {
            sum += VEHICLE_KINDS[name][column];
            if (draw < sum) return name;
        }
        return names[0];
    }

    // A world car's spawn: {kind, color, roofColor, speed, draw}, all from the spawn's seed (spawnSeed: the stage, the
    // slot, the spawn count). `draw` is the rest of the seed's stream, from which three takes its object ids while the
    // car is built, so a spawn draws nothing from Math.random
    static spawnOf(stage, slot, spawn, speedScale = 1) {
        const draw = groupStream(spawnSeed(stage, slot, spawn));
        // (its people, and whether they wave: from a stream of their own, so the rest of the spawn is as it was)
        const own = groupStream(spawnSeed(stage, `${slot}people`, spawn));
        const look = Math.floor(own() * 64), waves = own() < WAVING.share;
        if (slot >= WORLD_CARS.cars + WORLD_CARS.ahead) {
            const group = groupStream(spawnSeed(stage, `ride${Math.floor((slot - WORLD_CARS.cars - WORLD_CARS.ahead) / WORLD_CARS.ride)}`, 0));
            const [least, more] = ROAD_BIKE.speed;
            const pace = group(), cruise = group() < CRUISERS.share;
            if (cruise) return { kind: 'bike', color: ROAD_BIKE.colours[0], speed: (CRUISERS.speed[0] + pace * CRUISERS.speed[1]) * speedScale, draw, look: slot + 7 * look, waves, cruise };
            return { kind: 'bike', color: ROAD_BIKE.colours[0], speed: (least + pace * more) * speedScale, draw, look: slot + 7 * look, waves };
        }
        const kind = Traffic.kindOf(draw(), stage);
        const spec = VEHICLE_KINDS[kind];
        const color = spec.colours[Math.floor(draw() * spec.colours.length)];
        const roofColor = kind === 'hatchback' && draw() < 0.25 ? [0x1a1a1a, 0xf5f5f5, 0xc0c0c0][Math.floor(draw() * 3)] : color;
        const speed = (spec.speed[0] + draw() * spec.speed[1]) * speedScale;
        // (the riders wave, not the drivers)
        return { kind, color, roofColor, speed, draw, look, waves: false };
    }

    // The line of a kind going `direction` (laneOf): per row of the route, metres across from the lane line (+ is
    // Route.LEFT), or null for the hatchback, which keeps the lane line as the car always has. A kind wider than the
    // car moves in toward the road's middle by the difference. Every other kind keeps its box on the road: about a bend
    // of the road's middle of radius Rc on a road of half width h, a box of half length a and half width w whose middle
    // is r from the bend's centre stays on the road while r - w >= Rc - h and (r + w)^2 + a^2 <= (Rc + h)^2; the line
    // moves to the nearest place that keeps both over the rows the box covers, and eases there and back over `blendM`
    // (`wide`, else 20 m). A second pass narrows each row's room by how far the box's ends swing across where its line
    // crosses the road. Only a wide kind (the coach) may cross the middle so: the stretches where its box comes within
    // `marginM` of the middle, within its half length and `blendM` of a bend of the middle under `radiusM`, are its wide zones (Traffic.wideZones), each
    // padded by the half length and joined to one less than WIDE_JOIN_M from it. A roadworks site's lane change keeps
    // the site's lane (the queue at the stop line and the cones). Kept on the route
    static lineFor(route, kind, direction) {
        const entry = Traffic.kindLine(route, kind, direction);
        return entry ? entry.line : null;
    }

    static wideZones(route, kind, direction) {
        const entry = Traffic.kindLine(route, kind, direction);
        return entry ? entry.zones : null;
    }

    static kindLine(route, kind, direction) {
        const spec = kindSpec(kind);
        if (!spec || !route || !route.points || !route.laneCurve || typeof WorldRoute === 'undefined') return null;
        if (kind === 'hatchback') return null;
        const cache = route.kindLines || (route.kindLines = new Map());
        const key = `${kind}|${direction}`;
        if (cache.has(key)) return cache.get(key);
        const pts = route.points, n = pts.length, side = Route.keepRight(direction);
        // (every kind starts on its lane's centre, where its box has room both sides; the bounds below keep it on the road.
        // While the lane was out at 0.42 of the width a wider kind started in by the width it has over a car's)
        const line = new Float32Array(n);
        const weight = route.laneWeight;
        const zones = [];
        if (n > 2) {
            // (every kind but the hatchback keeps its box on the road so; only a wide one crosses the middle for it)
            const w = spec.width / 2, a = spec.length / 2, wide = spec.wide || { blendM: 20 };
            const lo = new Float32Array(n), hi = new Float32Array(n), radius = new Float32Array(n);
            for (let i = 0; i < n; i++) {
                const p = pts[i], h = p.width / 2;
                const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
                const turn = pts[i1].heading - pts[i0].heading;
                const run = pts[i1].s - pts[i0].s;
                const k = run > 0 ? (turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI))) / run : 0;
                // (a little in from the edge: the drawn carriageway's edge is the road's width less what its ribbon's frame takes)
                const inner = h - w - KIND_EDGE_M;
                let outer = -inner;
                radius[i] = Math.abs(k) > 1e-6 ? 1 / Math.abs(k) : Infinity;
                if (radius[i] < Infinity) {
                    const R = radius[i] + h;
                    outer = Math.max(outer, (R > a ? radius[i] + w - Math.sqrt(R * R - a * a) : radius[i] + h) + KIND_EDGE_M);
                }
                // (the inside of a bend is +lateral where the heading grows: Route, "a heading that grows turns left")
                if (k >= 0) { lo[i] = outer; hi[i] = inner; } else { lo[i] = -inner; hi[i] = -outer; }
            }
            // (the lane line where it is at each row, as the spline draws it: inside each corner of the drawn lane, and
            // through a roadworks site blended to the open lane)
            const lanes = new Float32Array(n), probe = {};
            for (let j = 0; j < n; j++) lanes[j] = route.laneCurve(j, direction, 0, 0, probe).lateral;
            const lat = j => lanes[j];
            // Twice: the second time each row's room is narrowed by how far the box's ends swing across where its line
            // crosses the road (its half length times the line's slope there)
            const dev = new Float32Array(n), swing = new Float32Array(n);
            for (let pass = 0; pass < 2; pass++) {
                if (pass) {
                    for (let i = 1; i < n - 1; i++) {
                        const run = pts[i + 1].s - pts[i - 1].s;
                        swing[i] = run > 0 ? a * Math.abs(lat(i + 1) + line[i + 1] - lat(i - 1) - line[i - 1]) / run : 0;
                    }
                }
                for (let i = 0; i < n; i++) {
                    let low = -Infinity, high = Infinity;
                    for (let j = i; j >= 0 && pts[i].s - pts[j].s <= a; j--) { low = Math.max(low, lo[j] + swing[j]); high = Math.min(high, hi[j] - swing[j]); }
                    for (let j = i + 1; j < n && pts[j].s - pts[i].s <= a; j++) { low = Math.max(low, lo[j] + swing[j]); high = Math.min(high, hi[j] - swing[j]); }
                    const own = lat(i) + line[i];
                    // (a kind that is not wide keeps to its own half: no more than OWN_HALF_M inside its quarter line, before the
                    // edges where it cannot have both)
                    const keep = pts[i].width / 4 - OWN_HALF_M;
                    if (!spec.wide && side > 0) low = Math.max(low, keep);
                    if (!spec.wide && side < 0) high = Math.min(high, -keep);
                    const want = low <= high ? Math.max(low, Math.min(high, own)) : spec.wide ? (low + high) / 2 : side > 0 ? low : high;
                    // (not in a roadworks site's lane change: the queue and the cones keep its lane there)
                    dev[i] = weight && weight[i] > 0 ? 0 : want - own;
                }
                // Eased there and back: the most each way of any row within blendM, by its distance
                for (let i = 0; i < n; i++) {
                    let up = 0, down = 0;
                    for (let j = i; j >= 0 && pts[i].s - pts[j].s <= wide.blendM; j--) {
                        const f = 1 - (pts[i].s - pts[j].s) / wide.blendM, e = f * f * (3 - 2 * f);
                        up = Math.max(up, dev[j] * e); down = Math.min(down, dev[j] * e);
                    }
                    for (let j = i + 1; j < n && pts[j].s - pts[i].s <= wide.blendM; j++) {
                        const f = 1 - (pts[j].s - pts[i].s) / wide.blendM, e = f * f * (3 - 2 * f);
                        up = Math.max(up, dev[j] * e); down = Math.min(down, dev[j] * e);
                    }
                    swing[i] = 0;
                    line[i] += (up + down) * (weight ? 1 - weight[i] : 1);
                }
            }
            // (and the easing never takes a kind that is not wide past its own half's bound)
            for (let i = 0; !spec.wide && i < n; i++) {
                const keep = pts[i].width / 4 - OWN_HALF_M, at = lat(i) + line[i];
                if (side * at < keep && !(weight && weight[i] > 0)) line[i] += side * keep - at;
            }
            // The stretches where it is across the middle, in a bend
            let open = null, last = null;
            const pad = a + 2;
            // (read as the road's own polyline has it, which in a tight bend puts the lane line inside where laneCurve does,
            // by up to 0.53 m in a 6 m hairpin on 7 m of road: the camper's 1.65 m lane read 1.12 m at the Tremola's s 7 943,
            // its 1.15 m half box over the middle with no wide zone there)
            const read = {}, probe2 = {}, hint = { index: 0 };
            for (let i = 0; spec.wide && i < n; i++) {
                const at = route.laneCurve(i, direction, line[i], 0, probe2);
                hint.index = Math.min(i, n - 2);
                const reading = side * route.project(at.x, at.z, hint, read).lateral;
                const across = Math.min(side * (lat(i) + line[i]), reading) - w < wide.marginM;
                let tight = false;
                for (let j = i; !tight && j >= 0 && pts[i].s - pts[j].s <= a + wide.blendM; j--) tight = radius[j] < wide.radiusM;
                for (let j = i + 1; !tight && j < n && pts[j].s - pts[i].s <= a + wide.blendM; j++) tight = radius[j] < wide.radiusM;
                if (across && tight) {
                    if (open === null) open = pts[i].s;
                    last = pts[i].s;
                } else if (open !== null) {
                    zones.push({ s0: open - pad, s1: last + pad });
                    open = null;
                }
            }
            if (open !== null) zones.push({ s0: open - pad, s1: last + pad });
            for (let i = zones.length - 1; i > 0; i--) {
                if (zones[i].s0 - zones[i - 1].s1 < WIDE_JOIN_M) {
                    zones[i - 1].s1 = zones[i].s1;
                    zones.splice(i, 1);
                }
            }
        }
        const entry = { line, zones };
        cache.set(key, entry);
        return entry;
    }

    // A wide kind in a bend it takes across the middle (Traffic.wideZones): within WIDE_CLAIM_M of the stretch, or in
    // it, it has the stretch. Traffic the other way that is not in it yet waits `waitM` before its end (as at a
    // roadworks light: the most it may move, {vehicle: metres}); the player is not held, and a coach whose way in has
    // something coming the other way in it (the player too) waits before it until it is clear. Returns a Map
    wideHolds(list, lead) {
        const holds = new Map();
        const route = this.environment.route;
        for (const c of list) {
            const car = c.vehicle;
            if (!car.carGroup || !car.vehicleKind || c.parked || !kindSpec(car.vehicleKind).wide) continue;
            // (one held at a roadworks light claims no bend: it waits there for the lane to clear, and what it held in the
            // bend was in that lane, which a camper going each way stood in for good, a stand-off at the Tremola's s 3900)
            if (car.roadworksHold) continue;
            const zones = Traffic.wideZones(route, car.vehicleKind, car.direction);
            if (!zones || !zones.length) continue;
            const d = c.direction;
            let zone = null, toNear = 0;
            for (let k = 0; k < zones.length; k++) {
                const z = zones[d > 0 ? k : zones.length - 1 - k];
                const near = d > 0 ? z.s0 : z.s1, far = d > 0 ? z.s1 : z.s0;
                if ((far - c.s) * d < -c.half) continue;
                if ((near - c.s) * d - c.half > WIDE_CLAIM_M) break;
                zone = z;
                toNear = (near - c.s) * d;
                break;
            }
            if (!zone) continue;
            const wait = kindSpec(car.vehicleKind).wide.waitM || Roadworks.QUEUE_GAP_M;
            const inside = (s, half) => s + half > zone.s0 && s - half < zone.s1;
            const others = list.filter(o => o !== c && o.direction !== d && !o.parked && !o.aside);
            const playerIn = !!lead && lead.direction !== d && inside(lead.s, Roadworks.BIKE_HALF_M);
            if (toNear - c.half > 0 && (playerIn || others.some(o => inside(o.s, o.half)))) {
                holds.set(car, Math.max(0, toNear - c.half - wait));
                continue;
            }
            for (const o of others) {
                if (inside(o.s, o.half)) continue;
                const end = o.direction > 0 ? zone.s0 : zone.s1;
                // (two wide kinds meeting at a bend: the one nearer its way in has it, or each held the other)
                if (o.vehicle.carGroup && o.vehicle.vehicleKind && kindSpec(o.vehicle.vehicleKind).wide && !o.vehicle.roadworksHold) {
                    const theirs = (end - o.s) * o.direction - o.half;
                    if (theirs < toNear - c.half || (theirs === toNear - c.half && d < 0)) continue;
                }
                const room = (end - o.s) * o.direction - o.half - wait;
                if ((end - o.s) * o.direction < 0) continue;
                holds.set(o.vehicle, Math.min(holds.has(o.vehicle) ? holds.get(o.vehicle) : Infinity, Math.max(0, room)));
            }
        }
        return holds;
    }

    // The rules of a world's group ride (GROUP above, CrewGroup)
    static get GROUP() { return GROUP; }

    // The footprint of a kind of vehicle ('bike', 'car'), or of a bike model that carries its own
    static sizeOf(kind, model = null) {
        const own = model && typeof BIKE_MODELS !== 'undefined' && BIKE_MODELS[model] ? BIKE_MODELS[model].contact : null;
        return own || CONTACT.boxes[kind];
    }

    // A box in the ground plane: {x, z, yaw, halfLength, halfWidth}, its length along (sin yaw, cos yaw)
    static box(x, z, yaw, size, out = {}) {
        out.x = x;
        out.z = z;
        out.yaw = yaw;
        out.halfLength = size.length / 2;
        out.halfWidth = size.width / 2;
        return out;
    }

    // The box of a car or a rider of the crew, where its model stands
    static boxOf(vehicle, out = {}) {
        const group = vehicle.carGroup || vehicle.bikeGroup;
        // (a car of a kind is its kind's size: Traffic.KINDS)
        return Traffic.box(group.position.x, group.position.z, group.rotation.y, vehicle.carGroup && vehicle.size ? vehicle.size : Traffic.sizeOf(vehicle.carGroup ? 'car' : 'bike', vehicle.model), out);
    }

    // The box of the player's bike ({position, yawAngle, model})
    static playerBox(player, out = {}) {
        // (or of the car it is out in: DriveCar)
        return Traffic.box(player.position.x, player.position.z, player.yawAngle, player.drives ? player.drives.car.size : Traffic.sizeOf('bike', player.model), out);
    }

    // How far two boxes reach into each other along the unit axis (ax, az): negative when they are apart along it
    static reachAlong(a, b, ax, az) {
        const reach = o => o.halfLength * Math.abs(Math.sin(o.yaw) * ax + Math.cos(o.yaw) * az) + o.halfWidth * Math.abs(Math.cos(o.yaw) * ax - Math.sin(o.yaw) * az);
        return reach(a) + reach(b) - Math.abs((b.x - a.x) * ax + (b.z - a.z) * az);
    }

    // How deep two boxes are in each other: the least of their reach along the four box axes, and 0 when a line passes
    // between them (two boxes that only touch are 0 deep). The one test for the player against a rider or a car and
    // for the crew and the cars against each other
    static overlap(a, b) {
        let least = Infinity;
        for (const box of [a, b]) {
            const sin = Math.sin(box.yaw), cos = Math.cos(box.yaw);
            least = Math.min(least, Traffic.reachAlong(a, b, sin, cos));
            if (least <= 0) return 0;
            least = Math.min(least, Traffic.reachAlong(a, b, cos, -sin));
            if (least <= 0) return 0;
        }
        return least;
    }

    // The touring crew: every character but the one the player rides as (by name), in the order of CHARACTERS
    static crewOf(playerRiderName) {
        return CHARACTERS.filter(character => character.name !== playerRiderName);
    }

    constructor(scene, environment, playerRiderName = null) {
        this.scene = scene;
        this.environment = environment;
        this.playerRiderName = playerRiderName; // Excluded from the AI crew
        this.cars = [];
        this.motorcycles = [];
        this.maxCars = 1;
        this.maxMotorcycles = 5;  // The Touring Crew: Steve, Alex, Shane, Tim, Guy
        // A world's hairpins hold the crew to what a bend allows; a leg leaves them at full speed
        this.speedScale = environment.trafficSpeedScale || 1;
        this.carSpacing = 250;
        this.motorcycleSpacing = 150;

        // Nobody else is on a mountain bike trail
        if (environment.trail) this.noCrew = this.empty = true;

        this.initializeCars();
        this.initializeMotorcycles();
        this.clearOfRoadworks();
        this.startCyclists();
        this.startWrecks();
    }

    // The traffic's own accidents (js/world/roadwrecks.js)
    startWrecks() {
        if (this.wrecks) this.wrecks.dispose();
        this.wrecks = typeof RoadWrecks !== 'undefined' && !this.empty && RoadWrecks.on(this.environment) ? new RoadWrecks(this) : null;
        this.fast = typeof FastCars !== 'undefined' && !this.empty && FastCars.on(this.environment) ? new FastCars(this) : null;
    }

    // Cyclists on the mountain legs (js/world/cyclists.js); the cars and the group pass them with room
    startCyclists() {
        if (this.cyclists) this.cyclists.dispose();
        this.cyclists = typeof Cyclists !== 'undefined' && !this.empty && Cyclists.on(this.environment) ? new Cyclists(this) : null;
    }

    // The world vehicles as the roadworks read them: {vehicle, s, direction, half}
    worldVehicles() {
        const route = this.environment.route;
        const list = [];
        // (each car its kind's half and brake; one waiting out of sight to come back at the stage's end is behind nobody)
        for (const car of this.cars) list.push({ vehicle: car, s: route.fromUnits(car.currentSegment + car.segmentProgress), direction: car.direction, half: car.half || Roadworks.CAR_HALF_M, brake: (car.drive || LANE_DRIVE.car).brake, speed: car.currentSpeed || 0, parked: !!car.waiting });
        // (a rider that finished the ride is parked out of sight at its end: nothing queues behind it)
        for (const bike of this.motorcycles) list.push({ vehicle: bike, s: route.fromUnits(bike.currentSegment + bike.segmentProgress), direction: bike.direction, half: Roadworks.BIKE_HALF_M, brake: bike.drive ? bike.drive.brake : LANE_DRIVE.bike.brake, speed: bike.currentSpeed || 0, parked: !bike.bikeGroup.visible, aside: !!(bike.ride && bike.ride.aside), verge: !!(bike.ride && bike.ride.aside && (bike.ride.state === 'toWait' || bike.ride.state === 'wait')) });
        return list;
    }

    // The player as the traffic behind it reads it: {s, direction, speed, x, z, crashed}, or null off the route. The
    // direction is the way its bike points along the ride, and the speed its speed that way
    playerLead(player) {
        const route = this.environment.route;
        if (!player || !player.position || !Number.isFinite(player.yawAngle)) return null;
        const p = player.projection && player.projection.index >= 0 ? player.projection : route.project(player.position.x, player.position.z, this.leadHint || null, this.leadSample || (this.leadSample = {}));
        if (!(p.index >= 0) || !Number.isFinite(p.s) || Math.abs(p.lateral) > p.width / 2 + 2) return null;
        this.leadHint = this.leadHint || {};
        this.leadHint.index = p.index;
        const along = Math.cos(player.yawAngle - p.heading);
        const direction = along < 0 ? -1 : 1;
        return { s: p.s, direction, speed: player.crashed ? 0 : Math.max(0, (player.speed || 0) * along * direction), x: player.position.x, z: player.position.z, off: {} };
    }

    // How far the player is off the lane line of traffic going in `direction`, across the road (+ is Route.LEFT)
    leadOff(lead, direction) {
        if (lead.off[direction] !== undefined) return lead.off[direction];
        const route = this.environment.route;
        const lane = route.laneCurve(route.toUnits(lead.s), direction, 0, 0, this.leadLane || (this.leadLane = {}));
        return (lead.off[direction] = (lead.x - lane.x) * Math.cos(lane.heading) - (lead.z - lane.z) * Math.sin(lane.heading));
    }

    // A world's roadworks lights hold traffic at their stop lines, and a vehicle keeps QUEUE_GAP_M behind the one ahead
    // going its way: each vehicle's stopM is the metres it may still move this frame (Infinity when free). The lights
    // learn what is in each single lane. A leg has no roadworks lights and nothing changes.
    // Following: planM is the room a vehicle plans its speed by (laneSpeed). It is stopM and the room the vehicle
    // ahead needs to stop at its own hardest braking, so a vehicle closes up on one that moves and its gap grows with
    // its speed, and it still stops behind one that stops. `player` (the player's bike) is ahead of every vehicle going
    // its way whose lane line it is on (CONTACT.follow): the crew brake for it and do not ride into its back. It
    // holds no vehicle's stopM: a player who cuts in is braked for as hard as the vehicle can, never by a dead stop
    holdForRoadworks(player = null) {
        if (!this.environment.route.laneCurve) return;
        const works = this.environment.roadworks || null;
        const list = this.worldVehicles();
        // The rider near a site is one of the queue and one of the lane's vehicles (Roadworks.riderEntry)
        const rider = works && works.riderEntry ? works.riderEntry() : null;
        const queue = rider ? list.concat(rider) : list;
        if (works) works.occupy(queue);
        const lead = this.playerLead(player);
        this.lastLead = lead;
        // A player who is moving is followed as a player ahead is, below. As one of the queue it held every vehicle
        // behind it along the ride wherever it was across the road, so a rider the player passed on the way into a
        // site stood still at once. A player who stands or crawls there is still one of the queue
        const moving = !!lead && lead.speed > CONTACT.follow.queueMs;
        const wide = this.wideHolds(list, lead);
        for (const v of list) {
            let hold = works ? works.stopDistance(v.vehicle, v.s, v.direction, v.half, v.vehicle.currentSpeed || 0, v.brake * 0.9) : Infinity;
            let plan = hold;
            // (the light's own hold: a real bike that runs past it is not held back to it, AIMotorcycle.stepBody)
            v.vehicle.lightS = hold < Infinity ? v.s + v.direction * hold : null;
            // A coach in a bend it takes across the middle holds the traffic the other way before it (wideHolds)
            if (wide.has(v.vehicle)) {
                hold = Math.min(hold, wide.get(v.vehicle));
                plan = Math.min(plan, hold);
            }
            // A rider of the group passing (CrewGroup) is not held by the one it passes, which is beside it
            const ride = v.vehicle.ride;
            const passing = ride && (ride.pass.phase === 'out' || ride.pass.phase === 'by' || ride.pass.phase === 'back') ? ride.pass.target : null;
            // (one that does not see the one ahead, and then can no longer stop behind it as it should: RoadWrecks)
            const lapse = v.vehicle.lapse && v.vehicle.lapse.kind === 'late' ? v.vehicle.lapse : null;
            const by = v.vehicle.pass && v.vehicle.pass.clear ? v.vehicle.pass.row : null;
            for (const o of queue) {
                // (a sports car that is out beside those it passes, and they beside it: FastCars)
                if (o.vehicle && ((by && by.includes(o.vehicle)) || (o.vehicle.pass && o.vehicle.pass.clear && o.vehicle.pass.row.includes(v.vehicle)))) continue;
                // (what lies there after a crash of the traffic's is gone round, or stood before, by where it lies: RoadWrecks.round)
                if (o.vehicle && (o.vehicle.roadWreck || (lapse && lapse.blind && o.vehicle === lapse.of))) continue;
                if (o === v || o.direction !== v.direction || o.parked || (o.rider && moving)) continue;
                // (once it is out beside it, clear across: CrewGroup.passing; until then it follows it)
                if (passing && ride.pass.clear && o.vehicle && (o.vehicle.ride === passing || (passing.car && CrewGroup.goesBy(ride, o.vehicle)))) continue;
                // A rider of the group going into a stopping place, or in it, follows only those beside the road with it;
                // nothing on the road follows a rider off it (CrewGroup.offRoad)
                if (v.verge ? !o.verge : o.aside) continue;
                // (in a place, one whose spot is beside its own across the place is not in its way: CrewGroup.spot)
                if (v.verge && CrewGroup.beside(v.vehicle.ride, o.vehicle && o.vehicle.ride)) continue;
                const ahead = (o.s - v.s) * v.direction;
                if (ahead <= 0) continue;
                // (in a stopping place the riders stand in its slots, nearer than a queue)
                // (behind a wide kind, WIDE_FOLLOW_M more: the gap is read along the ride, and round a hairpin of 6 m a
                // coach's corner swung into the sports car 11 m behind it, the Tremola's s 6260)
                const long = o.vehicle && kindSpec(o.vehicle.vehicleKind) && kindSpec(o.vehicle.vehicleKind).wide ? WIDE_FOLLOW_M : 0;
                // (and in a bend, with a car one of the two: the gap is read along the ride, the boxes are in a straight line,
                // and two vehicles 5 m apart along a hairpin's lane stood 3.4 m apart with their boxes touching)
                const pa = v.vehicle.carGroup || v.vehicle.bikeGroup, pb = o.vehicle && (o.vehicle.carGroup || o.vehicle.bikeGroup);
                const cut = pb && ahead < 20 && (v.vehicle.carGroup || o.vehicle.carGroup) ? Math.max(0, ahead - Math.hypot(pb.position.x - pa.position.x, pb.position.z - pa.position.z)) : 0;
                const room = ahead - cut - v.half - o.half - long - (v.verge ? GROUP.wait.slotGapM : Roadworks.QUEUE_GAP_M);
                if (!lapse || o.vehicle !== lapse.of) hold = Math.min(hold, room);
                plan = Math.min(plan, room + (o.speed > 0 ? o.speed * o.speed / (2 * o.brake) : 0));
            }
            // (nor by a player behind the car it passes, once it is out clear of it: the player may be on its own way out)
            const beside = passing && ride.pass.clear && (passing === 'player' || (ride.pass.held && !!lead && Math.abs(this.leadOff(lead, v.direction) - ride.off - AIMotorcycle.sideOf(v.vehicle)) > CONTACT.boxes.bike.width + GROUP.pass.acrossM));
            // (nor by a player who fell, on its way round: CrewGroup.goingBy)
            const round = !!ride && ride.why === 'crash' && ride.state === 'toWait';
            if (lead && lead.direction === v.direction && !beside && !round && !v.verge && !(by && by.includes('player'))) {
                const ahead = (lead.s - v.s) * v.direction;
                // (a car is wider than a bike: its band is wider by the difference of the half widths, or a player in the car's
                // own lane a little off its line was run into from behind)
                const band = CONTACT.follow.bandM + (v.vehicle.size ? Math.max(0, v.vehicle.size.width - CONTACT.boxes.bike.width) / 2 : 0);
                if (ahead > CONTACT.follow.aheadM && Math.abs(this.leadOff(lead, v.direction) - AIMotorcycle.sideOf(v.vehicle)) < band) {
                    // (a real bike's body swings out of its lane behind the plan's offset and yawed, so one held at the boxes' own touch
                    // gap met the player's box each step of a pass; it keeps a further metre, and the room to stop that
                    // it plans its own braking for, not the player's 9: its own is harder, which let it ride up to the box)
                    const real = Traffic.realRiders && !!v.vehicle.ride;
                    plan = Math.min(plan, ahead - v.half - Roadworks.BIKE_HALF_M - Roadworks.QUEUE_GAP_M - (real ? CONTACT.follow.realExtraM : 0) + lead.speed * lead.speed / (2 * (real ? (v.vehicle.drive || LANE_DRIVE.bike).plan : CONTACT.follow.playerBrake)));
                }
            }
            v.vehicle.stopM = hold;
            v.vehicle.planM = plan;
            // (where it must stand, in metres of ride: a real bike is never put back behind it, AIMotorcycle.stepBody)
            v.vehicle.holdS = hold < Infinity ? v.s + v.direction * Math.max(0, hold) : null;
            // In a single lane the queue's own gap keeps the vehicles apart: the spacing rule's half speed
            // (temporarySlowdown) made a queue clear a long lane at walking pace, and the far light stayed red for it
            v.vehicle.inSingleLane = !!works && works.closed.some(site => v.s + v.half > site.stopIn && v.s - v.half < site.stopOut);
        }
    }

    // No world vehicle starts inside a single lane: one there moves back before its entry, where its light holds it
    clearOfRoadworks(player = null) {
        const works = this.environment.roadworks;
        if (!works || !this.environment.route.laneCurve) return;
        const route = this.environment.route;
        const list = this.worldVehicles();
        for (const v of list) {
            let s = works.clearOf(v.s, v.direction, v.half);
            if (s === v.s) continue;
            // Several moved out of one lane stand behind each other before its entry, not in each other
            // (nor in the player, put down at `player` and facing along the ride: they queue behind it)
            const onPlayer = at => player !== null && v.direction === 1 && Math.abs(player - at) < Math.max(CONTACT.restart.backM + 0.01, v.half + Roadworks.BIKE_HALF_M + Roadworks.QUEUE_GAP_M);
            const taken = at => onPlayer(at) || list.some(o => o !== v && o.direction === v.direction && !o.parked && Math.abs(o.s - at) < v.half + o.half + Roadworks.QUEUE_GAP_M);
            while (taken(s) && s > 0 && s < route.length) s -= v.direction * (2 * v.half + Roadworks.QUEUE_GAP_M);
            v.s = s;
            const u = route.toUnits(Math.max(0, Math.min(route.length, s)));
            v.vehicle.currentSegment = Math.floor(u);
            v.vehicle.segmentProgress = u - Math.floor(u);
            v.vehicle.laneMoving = false;
            v.vehicle.updatePosition();
        }
    }
    
    initializeCars() {
        if (this.empty) return;
        // A converted leg sends its oncoming cars into the drawn window as the
        // rider goes (followWindow): one each `oncomingEvery` segments
        if (this.environment.sections) {
            const course = this.environment.course();
            this.oncomingEvery = (course.traffic && course.traffic.oncomingEvery) || 100;
            this.nextOncoming = this.oncomingEvery;
            this.oncomingEncounters = 0;
            return;
        }
        // Oncoming traffic lives on the active leg: only that part of the
        // course has geometry
        const range = legSegmentRange(this.environment, true);
        if (this.environment.route.laneCurve) {
            this.initializeWorldCars(range);
            return;
        }

        for (let i = 0; i < 1; i++) {
            const startSegment = range.start + Math.floor((0.5 + Math.random() * 0.5) * (range.end - range.start));
            const car = new Car(this.scene, this.environment, {
                direction: -1,
                speed: (15 + Math.random() * 10) * this.speedScale,
                startSegment: startSegment,
                lane: 'right',
                color: this.getRandomCarColor()
            });
            this.cars.push(car);
        }
    }
    
    // A world ride's cars (WORLD_CARS): `cars` coming toward the player, spread over the stage from `spreadFrom` of it
    // to its end, each of its spawn's kind (Traffic.spawnOf). The first draws from Math.random what the one car drew
    // before (its place, its speed, its colour and its paint), and takes none of it: the crew's draws after it are
    // as they were. The rest draw nothing from Math.random
    initializeWorldCars(range) {
        const route = this.environment.route;
        this.worldStage = (this.environment.config && this.environment.config.id) || 'world';
        this.spawns = [];
        const sFrom = route.fromUnits(range.start), sTo = route.fromUnits(range.end);
        for (let slot = 0; slot < WORLD_CARS.cars; slot++) {
            if (slot === 0) {
                Math.random();
                Math.random();
                this.getRandomCarColor();
            }
            const spawn = Traffic.spawnOf(this.worldStage, slot, 0, this.speedScale);
            const share = WORLD_CARS.spreadFrom + (1 - WORLD_CARS.spreadFrom) * (slot + 0.25 + 0.5 * spawn.draw()) / WORLD_CARS.cars;
            const at = Math.max(range.start, Math.min(range.end, Math.floor(route.toUnits(sFrom + (sTo - sFrom) * share))));
            this.cars.push(this.worldCar(spawn, at, slot === 0 ? null : spawn.draw));
            this.spawns.push(0);
        }
        // and those going the player's way, up the road from the start
        for (let k = 0; k < WORLD_CARS.ahead; k++) {
            const slot = WORLD_CARS.cars + k;
            const spawn = Traffic.spawnOf(this.worldStage, slot, 0, this.speedScale);
            const want = sFrom + WORLD_CARS.firstM + k * WORLD_CARS.gapM + 100 * spawn.draw();
            const s = this.clearPlace(want, 1) ?? want;
            const at = Math.max(range.start, Math.min(range.end, route.toUnits(s)));
            this.cars.push(this.worldCar(spawn, at, spawn.draw, 1));
            this.spawns.push(0);
        }
        // and the riders coming the other way, in groups, each group in the first stretch of its share with room for it
        const groups = Math.ceil(WORLD_CARS.bikes / WORLD_CARS.ride), long = (WORLD_CARS.ride - 1) * WORLD_CARS.rideM;
        for (let g = 0; g < groups; g++) {
            const share = WORLD_CARS.spreadFrom + (1 - WORLD_CARS.spreadFrom) * (g + 0.4) / groups;
            const clear = s => !this.cars.some(car => car.direction < 0 && Math.abs(route.fromUnits(car.currentSegment + car.segmentProgress) - s - long / 2) < long / 2 + 30);
            let s = sFrom + (sTo - sFrom) * share;
            for (let k = 0; k < 20 && !clear(s); k++) s += 20;
            if (this.environment.roadworks) s = this.environment.roadworks.clearOf(s, -1, long + 6.5);
            for (let k = 0; k < WORLD_CARS.ride && g * WORLD_CARS.ride + k < WORLD_CARS.bikes; k++) {
                const spawn = Traffic.spawnOf(this.worldStage, this.cars.length, 0, this.speedScale);
                const at = Math.max(range.start, Math.min(range.end, route.toUnits(s + k * WORLD_CARS.rideM)));
                this.cars.push(this.worldCar(spawn, at, spawn.draw));
                this.spawns.push(0);
            }
        }
    }

    // A place for a car going `direction` at s, out of every roadworks single lane (Roadworks.clearOf) and no nearer than
    // 80 m to a car going its way (but `except`, the one it replaces): it moves on 120 m at a time, and null where ten
    // tries find none. (The place out of a single lane is read for the cars too: moved back to a lane's entry, two cars
    // that came back in one lane stood in each other there, and a car level with another follows neither,
    // holdForRoadworks)
    clearPlace(s, direction, except = null) {
        const route = this.environment.route, works = this.environment.roadworks;
        for (let k = 0; k < 10; k++, s += 120 * direction) {
            const at = works ? works.clearOf(s, direction, 6.5) : s;
            if (!this.cars.some(car => car !== except && car.direction === direction && !car.waiting && Math.abs(route.fromUnits(car.currentSegment + car.segmentProgress) - at) < 80)) return at;
        }
        return null;
    }

    // A world car of `spawn` at `segment`, built with three's object ids from `draw` (null: from Math.random)
    worldCar(spawn, segment, draw, direction = -1) {
        const random = Math.random;
        if (draw) Math.random = draw;
        try {
            const at = Math.floor(segment);
            const car = new (spawn.kind === 'bike' ? RoadBike : Car)(this.scene, this.environment, { look: spawn.look, waves: spawn.waves, cruise: spawn.cruise, direction, speed: spawn.speed, startSegment: at, lane: direction > 0 ? 'left' : 'right', color: spawn.color, roofColor: spawn.roofColor, kind: spawn.kind });
            car.segmentProgress = segment - at;
            car.worldSlot = true;
            car.kindLine = Traffic.lineFor(this.environment.route, car.vehicleKind, car.direction);
            car.updatePosition();
            return car;
        } finally {
            Math.random = random;
        }
    }

    // A world car is drawn whole within its reach and thins out over the last of it, over the last metres to the stage's
    // ends, where it goes and the next one comes, and before one left behind the player is taken away. All of it by where
    // the car is, so a car that is put somewhere is there at once with the share its place has
    static get EDGE() { return Object.freeze({ share: 0.15, endM: 40, behindM: 60 }); }

    showCar(car, playerS, range) {
        if (!this.playerAt) return;
        const E = Traffic.EDGE, route = this.environment.route, reach = car.drawM || WORLD_CARS.drawM, at = route.fromUnits(car.currentSegment + car.segmentProgress);
        let share = (reach - car.carGroup.position.distanceTo(this.playerAt)) / (reach * E.share);
        share = Math.min(share, (route.fromUnits(range.end) - at) / E.endM, (at - route.fromUnits(range.start)) / E.endM);
        if (car.direction > 0 && playerS !== null) share = Math.min(share, (WORLD_CARS.clearM - playerS + at) / E.behindM);
        car.carGroup.visible = !car.waiting && share > 0;
        if (typeof ModelFade === 'undefined') return;
        // (a modelled car is made ready with its model: CarModels, RoadBike)
        if (!car.modelled && !car.plainReady) {
            car.plainReady = true;
            ModelFade.dress(car.carGroup);
        }
        car.carGroup.fadeCut = ModelFade.cut(share);
    }

    // A world car that left the stage behind the player (Car.update: `wrapped`) comes back at the far end as its slot's
    // next spawn, once the player is WORLD_CARS.clearM or more from there; until then it waits out of sight
    respawnWorldCars(playerSegment) {
        if (!this.spawns) return;
        const route = this.environment.route;
        const range = legSegmentRange(this.environment);
        const endS = route.fromUnits(range.end);
        const playerS = playerSegment === null ? null : route.fromUnits(playerSegment);
        for (let slot = 0; slot < this.cars.length; slot++) {
            const car = this.cars[slot];
            // (what lies there after a crash stays until it is cleared away)
            if (car.wrecked) { this.showCar(car, playerS, range); continue; }
            if (car.direction > 0) {
                this.respawnAhead(slot, playerS, range);
                continue;
            }
            if (!car.wrapped) {
                this.showCar(car, playerS, range);
                continue;
            }
            if (playerS !== null && Math.abs(endS - playerS) < WORLD_CARS.clearM) {
                car.waiting = true;
                car.carGroup.visible = false;
                continue;
            }
            // (one at a time: those that waited here together came back in each other)
            if (this.cars.some(other => other !== car && other.direction < 0 && !other.waiting && !other.wrapped && endS - route.fromUnits(other.currentSegment + other.segmentProgress) < WORLD_CARS.rideM)) {
                car.waiting = true;
                car.carGroup.visible = false;
                continue;
            }
            this.spawns[slot]++;
            const spawn = Traffic.spawnOf(this.worldStage, slot, this.spawns[slot], this.speedScale);
            car.remove();
            this.cars[slot] = this.worldCar(spawn, range.end, spawn.draw);
        }
    }

    // A car going the player's way (WORLD_CARS `ahead`): left clearM behind the player, or at the stage's end, it comes
    // back aheadM up the road from the player as its slot's next spawn; with the stage's end nearer, it waits out of
    // sight
    respawnAhead(slot, playerS, range) {
        const route = this.environment.route;
        const car = this.cars[slot];
        const carS = route.fromUnits(car.currentSegment + car.segmentProgress);
        if (playerS === null || !(car.wrapped || car.waiting || playerS - carS > (car.chases ? FastCars.RULE.race.awayM : WORLD_CARS.clearM))) return this.showCar(car, playerS, range);
        const endS = route.fromUnits(range.end);
        if (this.fast && this.fast.due(playerS, this.racer) && this.chase(slot, playerS, range)) return;
        let s = playerS + WORLD_CARS.aheadM;
        if (s > endS - 30) {
            car.waiting = true;
            car.carGroup.visible = false;
            return;
        }
        // (no clear place up the road: it waits out of sight and tries again)
        s = this.clearPlace(s, 1, car);
        if (s === null || s > endS - 30) {
            car.waiting = true;
            car.carGroup.visible = false;
            return;
        }
        this.spawns[slot]++;
        const spawn = Traffic.spawnOf(this.worldStage, slot, this.spawns[slot], this.speedScale);
        car.remove();
        const fresh = this.worldCar(spawn, Math.max(range.start, Math.min(range.end, route.toUnits(s))), spawn.draw, 1);
        this.cars[slot] = fresh;
        this.showCar(fresh, playerS, range);
    }

    // A sports car comes up from behind the player, to race it (FastCars): the slot's next spawn that is one. False where
    // the road behind has no clear place for it
    chase(slot, playerS, range) {
        const route = this.environment.route, car = this.cars[slot], s = this.clearPlace(playerS - WORLD_CARS.clearM - 125, 1, car);
        if (s === null || s > playerS - WORLD_CARS.clearM || s < route.fromUnits(range.start) + 5 || s > route.fromUnits(range.end) - 1500) return false;
        for (let next = this.spawns[slot] + 1; next < this.spawns[slot] + 25; next++) {
            const spawn = Traffic.spawnOf(this.worldStage, slot, next, this.speedScale);
            if (!VEHICLE_KINDS[spawn.kind].fast) continue;
            this.spawns[slot] = next;
            car.remove();
            const fresh = this.cars[slot] = this.worldCar(spawn, route.toUnits(s), spawn.draw, 1);
            fresh.chases = true;
            this.showCar(fresh, playerS, range);
            return true;
        }
        return false;
    }

    // The crew goes, and stays gone after a restart (the page probes ride alone)
    dropCrew() {
        this.noCrew = true;
        this.motorcycles.forEach(motorcycle => motorcycle.remove());
        this.motorcycles = [];
        this.group = null;
    }

    initializeMotorcycles() {
        if (this.noCrew) {
            this.group = null;
            return;
        }
        const range = legSegmentRange(this.environment, true);

        // The touring crew are the characters the player did not pick, each on its own bike (BikeModels.crewBike:
        // its `crewBike`, else its first) in its own first outfit, at its own pace: the pace of its traits (Traffic.PACES). A rider starts
        // at its leg pace; in a world it then takes the pace of the road it is on (AIMotorcycle.takePace). `luck` is
        // the rider's one draw for its pace, its share of the spread for the whole ride.
        const others = Traffic.crewOf(this.playerRiderName);
        const paces = others.map((character) => {
            const trait = Traffic.roadTrait(character);
            const pace = Traffic.paceOf(trait);
            const luck = Math.random();
            return { skill: Traffic.skillOf(trait), baseSpeed: pace.speed + luck * pace.spread, luck };
        });

        // A world grids its group in the order of their places, place 1 the furthest up the road
        const world = !!this.environment.route.laneCurve;
        const rank = others.map((character, i) => i).sort((a, b) => (others[a].place || 99) - (others[b].place || 99) || a - b);
        for (let i = 0; i < others.length; i++) {
            // Grid the crew on the leg, just ahead of the start line. Spacing
            // them over the whole 700-segment course left most legs empty.
            // (slowest rider nearest the start line, so there is someone to
            // catch; the quick ones begin further up the road)
            const slot = world ? others.length - 1 - rank.indexOf(i) : others.length - 1 - i;
            const startSegment = Math.min(range.end, range.start + 8 + slot * 3 + Math.floor(Math.random() * 2));
            const character = others[i];
            const bike = typeof BikeModels !== 'undefined' ? BikeModels.crewBike(character) : Vehicle.crewBikeOf(character);
            const outfit = Vehicle.outfitOf(character);
            const kit = (outfit ? outfit.kit : character.kit) || {};

            const motorcycle = new AIMotorcycle(this.scene, this.environment, {
                direction: 1,
                speed: paces[i].baseSpeed * this.speedScale,
                startSegment: startSegment,
                lane: 'left',
                // The procedural bike that stands until the files are in takes the bike's paint and the kit's colours
                color: BIKE_MODELS[bike] ? BIKE_MODELS[bike].paint : parseInt(character.bikeColor),
                style: 'sport',
                skill: paces[i].skill,
                pace: { luck: paces[i].luck, scale: this.speedScale },
                character,
                model: bike,
                riderName: character.name,
                helmetColor: kit.helmetColor,
                suitColor: kit.suitColor
            });
            this.motorcycles.push(motorcycle);
        }
        // The group ride of a world (CrewGroup). Its seed is the world's `groupSeed`, else one made of the riders' own
        // pace draws: the group adds no draw of its own
        this.group = null;
        if (world && this.motorcycles.length) {
            const seed = Number.isFinite(this.environment.groupSeed) ? this.environment.groupSeed : paces.reduce((sum, pace, i) => (Math.imul(sum, 31) + Math.floor(pace.luck * 4294967296) + i) >>> 0, 17);
            this.group = new CrewGroup(this, seed);
        }
    }

    getRandomBikeColor() {
        const colors = [
            0xff0000,
            0x00ff00,
            0x0000ff,
            0xffff00,
            0xff00ff,
            0x00ffff,
            0xff8800,
            0x8800ff
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    getRandomBikeStyle() {
        const styles = ['sport', 'cruiser', 'naked'];
        return styles[Math.floor(Math.random() * styles.length)];
    }

    getRandomCarColor() {
        const colors = [
            0xf5f5f5, // White
            0xc0c0c0, // Silver
            0x1a1a1a, // Black
            0x404040, // Dark gray
            0x606060, // Medium gray
            0x8b0000, // Dark red
            0x1a3a6b, // Navy blue
            0x1b4d1b, // Forest green
            0x2a2a2a, // Charcoal
            0x8b4513, // Saddle brown
            0xd4af6a, // Champagne gold
            0x4a4a4a  // Slate gray
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }
    
    // A converted leg: a car spawns at the far end of the drawn window each
    // `oncomingEvery` segments the rider covers (at most 2 alive; never in a
    // set piece), and goes when it leaves the window; a rider of the crew
    // outside the drawn sections is hidden (it still rides along the path)
    followWindow(segment) {
        const env = this.environment;
        const k = env.sectionAt(segment);
        const from = Math.max(0, (k - 1) * 25);
        const to = Math.min((k + 3) * 25, env.endSegment + 16);
        if (segment >= this.nextOncoming) {
            this.nextOncoming += this.oncomingEvery;
            let at = to - 1;
            while (at > segment + 10 && env.inSetPiece(at, 2)) at--;
            if (this.cars.length < 2 && at > segment + 10) {
                this.cars.push(new Car(this.scene, env, {
                    direction: -1,
                    speed: 15 + Math.random() * 10,
                    startSegment: at,
                    lane: 'right',
                    color: this.getRandomCarColor()
                }));
                this.oncomingEncounters++;
            }
        }
        this.cars = this.cars.filter(car => {
            if (car.currentSegment >= from && car.currentSegment < to) return true;
            car.remove();
            return false;
        });
        this.motorcycles.forEach(bike => {
            if (bike.currentSegment < from || bike.currentSegment >= to) bike.bikeGroup.visible = false;
        });
    }

    // The game steps traffic at its fixed physics rate and draws at the display's: it draws the player's bike between
    // its last two steps (Vehicle.applyRenderInterpolation), so each vehicle here is drawn the same way. Drawn at its
    // last step, a rider was ahead of the drawn player by a share of a step that changed every frame (a frame of 0, 1
    // or 2 steps): one alongside jerked back and forth by up to its speed over 60 a second. `drawn(alpha)` puts each
    // model between its last two steps; `stepped()` (the start of every step, Traffic.update, and the game before its
    // steps) gives each model back its step's pose, so every rule and contact reads the steps' poses only. A model
    // moved away from the pose it was drawn at (a restart in place, a new model) is drawn where it was put
    static get DRAW_SNAP_M() { return 5; }

    drawList() {
        const list = this.drawing || (this.drawing = []);
        list.length = 0;
        for (const car of this.cars) if (car.carGroup) list.push(car);
        for (const bike of this.motorcycles) if (bike.bikeGroup) list.push(bike);
        if (this.cyclists) for (const rider of this.cyclists.list) if (rider.root.visible) list.push(rider);
        return list;
    }

    stepped() {
        for (const v of this.drawList()) {
            const g = v.carGroup || v.bikeGroup, d = v.draw;
            if (!d || !d.shown || d.group !== g) continue;
            d.shown = false;
            const p = g.position;
            // (moved since it was drawn: that is its pose now)
            if (p.x !== d.at.x || p.y !== d.at.y || p.z !== d.at.z || g.rotation.y !== d.at.yaw) continue;
            p.set(d.sim.x, d.sim.y, d.sim.z);
            g.rotation.y = d.sim.yaw;
        }
    }

    // Each vehicle's pose before this step (Traffic.update), the one it is drawn from, and after it
    beginDraw() {
        for (const v of this.drawList()) {
            const g = v.carGroup || v.bikeGroup;
            const d = v.draw || (v.draw = { group: g, shown: false, live: false, prev: {}, sim: {}, at: {} });
            if (d.group !== g) { d.group = g; d.live = false; }
            const p = g.position;
            d.prev.x = p.x; d.prev.y = p.y; d.prev.z = p.z; d.prev.yaw = g.rotation.y;
        }
    }

    endDraw() {
        for (const v of this.drawList()) {
            const g = v.carGroup || v.bikeGroup, d = v.draw;
            if (!d || d.group !== g) continue;
            const p = g.position;
            d.sim.x = p.x; d.sim.y = p.y; d.sim.z = p.z; d.sim.yaw = g.rotation.y;
            d.live = true;
        }
    }

    drawn(alpha) {
        const t = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 1));
        if (this.wrecks) this.wrecks.drawn();
        for (const v of this.drawList()) {
            const g = v.carGroup || v.bikeGroup, d = v.draw;
            if (!d || !d.live || d.group !== g || v.wrecked) continue;
            const p = g.position;
            if (d.shown) {
                if (p.x === d.at.x && p.y === d.at.y && p.z === d.at.z && g.rotation.y === d.at.yaw) {
                    p.set(d.sim.x, d.sim.y, d.sim.z);
                    g.rotation.y = d.sim.yaw;
                } else d.live = false;
            } else if (p.x !== d.sim.x || p.y !== d.sim.y || p.z !== d.sim.z || g.rotation.y !== d.sim.yaw) d.live = false;
            d.shown = false;
            // (put somewhere since its step, or a teleport: drawn where it is)
            if (!d.live) continue;
            const dx = d.sim.x - d.prev.x, dy = d.sim.y - d.prev.y, dz = d.sim.z - d.prev.z;
            if (dx * dx + dy * dy + dz * dz > Traffic.DRAW_SNAP_M * Traffic.DRAW_SNAP_M) continue;
            let yaw = d.sim.yaw - d.prev.yaw;
            if (yaw > Math.PI) yaw -= 2 * Math.PI;
            else if (yaw < -Math.PI) yaw += 2 * Math.PI;
            p.set(d.prev.x + dx * t, d.prev.y + dy * t, d.prev.z + dz * t);
            g.rotation.y = d.prev.yaw + yaw * t;
            d.at.x = p.x; d.at.y = p.y; d.at.z = p.z; d.at.yaw = g.rotation.y;
            d.shown = true;
        }
    }

    // `player` is the player's bike (Vehicle: position, yawAngle, speed, crashed, worldCrash). With it a world's
    // traffic keeps off the player's back and the crew can be touched (contact); without it, and on a leg, nothing of
    // either
    update(deltaTime, playerPosition, playerSegment = null, player = null) {
        this.stepped();
        this.beginDraw();
        try {
            return this.stepAll(deltaTime, playerPosition, playerSegment, player);
        } finally {
            this.endDraw();
        }
    }

    stepAll(deltaTime, playerPosition, playerSegment = null, player = null) {
        let collisionResult = null;
        const world = !!this.environment.route.laneCurve;
        const mine = world && player ? Traffic.playerBox(player, this.playerSample || (this.playerSample = {})) : null;
        this.clips = []; // Mirrors met in this step, for the game to draw and to sound (Game.clipMirror)
        
        // Cars light their lamps when the rider does: the game sets lightLevel to its headlight strength (on in the dark,
        // and in a world's rain or snow by day), and in a tube
        const lamps = Traffic.headlightsOn(this.lightLevel);
        this.holdForRoadworks(player);
        const playerS = playerSegment === null ? null : this.environment.route.fromUnits(playerSegment);
        if (this.wrecks) this.wrecks.before(deltaTime, player, playerS);
        if (this.cyclists) this.cyclists.step(deltaTime, player, playerSegment);
        // A world's group: each rider's share of its pace, its passes and its stops (CrewGroup), on top of the following rule
        if (this.group) this.group.step(deltaTime, player, this.lastLead || null);

        // Update all cars
        this.cars.forEach(car => {
            // (and in a tunnel or a gallery: Game.updateTubeMovers marks a car in one)
            car.setHeadlights(lamps || !!(car.carGroup && car.carGroup.userData.inTube));
            // (a world car waiting to come back at the stage's end stands out of sight: respawnWorldCars)
            if (car.waiting) return;
            // (one that was hit is the wreck's until the road is clear: Wreck)
            if (car.wrecked) return;
            car.playerAt = playerPosition && playerPosition.isVector3 ? playerPosition : null;
            car.update(deltaTime);
            if (world && player) car.greet(deltaTime, playerPosition);
            
            // (a car the player drives has a rule of its own for what it meets: DriveCar.hitTraffic)
            if (player && player.drives) return;
            if (!collisionResult && car.checkCollision(playerPosition, mine)) {
                collisionResult = { hit: true, car: car };
            } else if (mine && !collisionResult && !player.crashed && typeof Mirrors !== 'undefined') {
                // (past its body, but not past its mirror: Mirrors)
                const clip = Mirrors.clip(car, player, mine);
                if (clip) this.clips.push(clip);
            }
        });
        
        // Update all motorcycles with pack dynamics
        this.motorcycles.forEach(motorcycle => {
            if (motorcycle.wrecked) return;
            motorcycle.update(deltaTime, playerPosition, this.motorcycles, this.cars);
            
        });

        // After the riders moved: their visibility is the window's
        if (this.environment.sections && playerSegment !== null) this.followWindow(playerSegment);
        if (world) {
            this.playerAt = playerPosition && playerPosition.isVector3 ? playerPosition : null;
            this.racer = player;
            this.respawnWorldCars(playerSegment);
            if (this.wrecks) this.wrecks.after(deltaTime, player, playerS);
        }
        
        if (collisionResult) {
            return collisionResult;
        }

        // The player against the crew of a world: a bump or a crash (a leg's riders are not solid: they chase and pass
        // the player by the legs' own rules, which would run them into its back)
        const touched = mine && !player.drives ? this.contact(player, mine, deltaTime) || (this.cyclists ? this.cyclists.contact(player, mine, deltaTime) : null) || (this.wrecks ? this.wrecks.contact(player, mine) : null) : null;
        
        // Check spacing between cars going same direction (a leg's: a world's cars follow by holdForRoadworks)
        for (let i = 0; i < (world ? 0 : this.cars.length); i++) {
            for (let j = i + 1; j < this.cars.length; j++) {
                const car1 = this.cars[i];
                const car2 = this.cars[j];
                
                // Only check cars going same direction
                if (car1.direction === car2.direction) {
                    const distance = car1.getDistanceToOtherCar(car2);
                    if (distance < this.carSpacing && distance > 0) {
                        // Slow down the car behind
                        const car1Progress = car1.currentSegment + car1.segmentProgress;
                        const car2Progress = car2.currentSegment + car2.segmentProgress;
                        
                        if (car1.direction === 1) {
                            // Forward direction
                            if (car1Progress < car2Progress) {
                                car1.temporarySlowdown();
                            } else {
                                car2.temporarySlowdown();
                            }
                        } else {
                            // Reverse direction
                            if (car1Progress > car2Progress) {
                                car1.temporarySlowdown();
                            } else {
                                car2.temporarySlowdown();
                            }
                        }
                    }
                }
            }
        }
        
        return touched ? { hit: false, rider: touched } : { hit: false };
    }

    // The player's bike against each rider of the crew, after both have moved (CONTACT). Where the two boxes are in
    // each other:
    // - the rider ran into the player's back (the following rule failed it): the rider takes the player's speed and
    //   drops back clear. Nothing is lost by the player, and it is never a crash: the player could not see it coming;
    // - closing faster than CONTACT.hardMs along the line of the contact (across the road when side by side, along it
    //   end to end): the player crashes, with the rider's name as the cause. The rider slows hard, shakes and rides on;
    // - slower: a bump. The player is set clear of the rider and loses a little speed, the bike wobbles, and the rider
    //   moves off its line away from the player. One contact is one bump (cooldownS): until then the boxes are only
    //   held apart.
    // Returns {kind: 'crash' | 'bump' | 'rear', bike, name} for the frame's contact, or null.
    contact(player, mine, deltaTime) {
        this.bumpS = Math.max(0, (this.bumpS || 0) - deltaTime);
        if (player.contactWobble) {
            player.contactWobble *= Math.exp(-deltaTime / CONTACT.bump.wobbleFadeS);
            if (Math.abs(player.contactWobble) < 1e-3) player.contactWobble = 0;
        }
        const theirs = this.riderSample || (this.riderSample = {});
        let event = null;
        for (const bike of this.motorcycles) {
            const at = bike.bikeGroup.position;
            const near = Math.hypot(player.position.x - at.x, player.position.z - at.z) < CONTACT.nudge.holdM;
            // A rider off its line comes back only when the player is not there to be turned into
            bike.nudgeFree = !near || !!player.crashed;
            if (!near || player.crashed || !bike.bikeGroup.visible || bike.ghostS > 0) continue;
            if (Math.abs(player.position.y - at.y) > CONTACT.heightM) continue;
            Traffic.boxOf(bike, theirs);
            if (!(Traffic.overlap(mine, theirs) > 0)) continue;
            event = this.touch(player, bike, mine, theirs) || event;
            if (player.crashed) break;
            Traffic.playerBox(player, mine);
        }
        return event;
    }

    touch(player, bike, mine, theirs) {
        const fx = Math.sin(theirs.yaw), fz = Math.cos(theirs.yaw), lx = fz, lz = -fx;
        const dx = mine.x - theirs.x, dz = mine.z - theirs.z;
        const along = dx * fx + dz * fz, side = dx * lx + dz * lz;
        const speed = player.speed || 0;
        const pvx = speed * Math.sin(player.yawAngle), pvz = speed * Math.cos(player.yawAngle);
        const playerAlong = pvx * fx + pvz * fz;
        // The line of the contact (CONTACT.hardMs), from the rider toward the player, and how fast the two close along it
        const deepSide = Traffic.reachAlong(mine, theirs, lx, lz), deepAlong = Traffic.reachAlong(mine, theirs, fx, fz);
        const beside = deepSide <= deepAlong;
        const sign = (beside ? side : along) >= 0 ? 1 : -1;
        const nx = (beside ? lx : fx) * sign, nz = (beside ? lz : fz) * sign;
        const closing = beside ? -(pvx * lx + pvz * lz) * sign : -(playerAlong - bike.currentSpeed) * sign;
        const deep = Math.min(deepSide, deepAlong) + CONTACT.bump.clearM;
        const result = { kind: 'bump', bike, name: bike.riderName, closing };

        if (!beside && along > 0 && playerAlong > 0) {
            bike.currentSpeed = Math.min(bike.currentSpeed, playerAlong);
            bike.dropBack(deep);
            result.kind = 'rear';
            return result;
        }
        // The rider gives way across the road, away from the player (AIMotorcycle.update moves it there)
        bike.nudgeWant = bike.nudgeRoom((bike.nudge || 0) - (side >= 0 ? 1 : -1) * CONTACT.bump.shoveM);
        bike.nudgeFree = false;
        if (closing > CONTACT.hardMs) {
            const kick = closing * CONTACT.crash.throw;
            if (player.velocity && player.velocity.set) player.velocity.set(fx * bike.currentSpeed + nx * kick, 0, fz * bike.currentSpeed + nz * kick);
            player.isJumping = false;
            player.worldCrash(`Rode into ${bike.riderName}`, 'lowside', 'rider');
            // The line of the contact and the other rider's way, for how the player's rider meets it (Vehicle.riderCrash)
            if (player.hitFrom) player.hitFrom(nx, nz, fx * bike.currentSpeed, fz * bike.currentSpeed);
            player.hitVehicle = bike;
            bike.shakenS = CONTACT.crash.slowS;
            bike.shakeT = 0;
            bike.ghostS = CONTACT.crash.ghostS;
            this.bumpS = CONTACT.bump.cooldownS;
            result.kind = 'crash';
            return result;
        }
        player.position.x += nx * deep;
        player.position.z += nz * deep;
        if (this.bumpS > 0) return null;
        this.bumpS = CONTACT.bump.cooldownS;
        // (end to end the player was the faster: it comes down to the rider's speed as well)
        player.speed = Math.max(0, Math.min(speed * CONTACT.bump.keep, beside ? Infinity : speed - Math.max(0, closing)));
        // The bike rolls away from the rider (a lean to the bike's own right is positive)
        const left = Math.cos(player.yawAngle) * nx - Math.sin(player.yawAngle) * nz;
        player.contactWobble = (player.contactWobble || 0) + (left <= 0 ? 1 : -1) * CONTACT.bump.wobble;
        return result;
    }

    // Every pair of boxes that are in each other among the crew in sight, the cars and (when given) the player:
    // [{a, b, deep}], but those a crash has put there. The following rule keeps this empty; the tests and a console read it
    overlaps(player = null) {
        const all = [...this.motorcycles.filter(bike => bike.bikeGroup.visible && !bike.wrecked), ...this.cars.filter(car => car.carGroup.visible && !car.wrecked)];
        const boxes = all.map(vehicle => Traffic.boxOf(vehicle));
        if (player) { all.push(player); boxes.push(Traffic.playerBox(player)); }
        const found = [];
        for (let i = 0; i < all.length; i++) {
            for (let j = i + 1; j < all.length; j++) {
                const deep = Traffic.overlap(boxes[i], boxes[j]);
                if (deep > 0) found.push({ a: all[i], b: all[j], deep });
            }
        }
        return found;
    }

    // Where the player is put down (a restart, a debug skip) no rider of a world's crew is in it or about to be
    // (CONTACT.restart): one beside the place moves to the first free place ahead, by a fixed rule with no random
    // draw; one close behind takes the speed its place allows; one near cannot be hit for a moment
    clearRiders(s) {
        const route = this.environment.route;
        if (!route.laneCurve) return;
        if (this.group) this.group.gather(s);
        if (this.cyclists) this.cyclists.clearAt(s);
        if (this.wrecks) this.wrecks.clearAt(s);
        const rule = CONTACT.restart;
        const range = legSegmentRange(this.environment);
        const sOf = bike => route.fromUnits(bike.currentSegment + bike.segmentProgress);
        // (a rider of the group waiting off the road stays where it waits)
        const riders = this.motorcycles.filter(bike => bike.direction === 1 && bike.bikeGroup.visible && !(bike.ride && bike.ride.aside));
        for (const bike of riders) {
            const ahead = sOf(bike) - s;
            if (ahead < -rule.settleM || ahead > Math.max(rule.aheadM, rule.ghostM)) continue;
            // (a friend who waits up the road after the crash is as solid as any: only one who stands on the very spot
            // the player gets up on lets it ride out)
            const waits = !!bike.ride && bike.ride.why === 'crash' && bike.ride.state === 'wait';
            if (Math.abs(ahead) <= (waits ? rule.onM : rule.ghostM)) bike.ghostS = CONTACT.crash.ghostS;
            bike.nudge = 0;
            bike.nudgeWant = 0;
            bike.laneMoving = false;
            if (ahead < -rule.backM || ahead > rule.aheadM) continue;
            if (bike.ride && this.group) this.group.placed(bike.ride);
            let slot = s + rule.slotM;
            while (riders.some(other => other !== bike && Math.abs(sOf(other) - slot) < rule.placeM)) slot += rule.placeM;
            const u = Math.min(range.end, route.toUnits(Math.min(route.length, slot)));
            bike.currentSegment = Math.floor(u);
            bike.segmentProgress = u - Math.floor(u);
            bike.updatePosition();
        }
    }
    

    // A restart (a leg's checkpoint, a world's restart in place): a car within `radius` segments of the rider moves
    // to the first free slot ahead, by a fixed rule with no random draw, so a
    // restart never puts a car on the rider and never skips traffic further on
    clearAround(segment, radius) {
        if (this.environment.sections) this.nextOncoming = Math.max(this.oncomingEvery, Math.ceil((segment + 1) / this.oncomingEvery) * this.oncomingEvery);
        const range = legSegmentRange(this.environment);
        const taken = (slot, except) => this.cars.some(other => other !== except && Math.abs(other.currentSegment - slot) <= 2);
        this.cars.forEach(car => {
            if (Math.abs(car.currentSegment - segment) > radius) return;
            let slot = segment + radius + 1;
            while (taken(slot, car) && slot < range.end) slot++;
            car.currentSegment = Math.min(slot, range.end);
            car.segmentProgress = 0;
            car.laneMoving = false;
            car.updatePosition();
        });
        this.clearRiders(this.environment.route.fromUnits(segment));
        this.clearOfRoadworks(this.environment.route.fromUnits(segment));
    }

    // The rider's headlight threshold (Game.writeTime switches it on above 0)
    static headlightsOn(level) {
        return (level || 0) > 0;
    }

    // The rider's beam (Traffic.BEAM): whether a car or a rider is in front of a bike at (x, z) heading `yaw`, going
    // either way: within `rangeM` ahead, not nearer than `nearM`, and no further to the side than `sideM` plus `spread`
    // of its distance ahead (the beam's own cone). One behind, or off to the side of the beam, does not count
    inBeam(x, z, yaw) {
        const beam = Traffic.BEAM, sin = Math.sin(yaw), cos = Math.cos(yaw);
        for (const list of [this.cars, this.motorcycles]) {
            for (const other of list) {
                if (other.waiting) continue;
                const at = (other.carGroup || other.bikeGroup).position;
                const dx = at.x - x, dz = at.z - z;
                const ahead = dx * sin + dz * cos;
                if (ahead < beam.nearM || ahead > beam.rangeM) continue;
                if (Math.abs(dx * cos - dz * sin) <= beam.sideM + beam.spread * ahead) return true;
            }
        }
        return false;
    }

    // The dip of the rider's beam, 0 (main beam) to 1 (dipped), moved on by `deltaTime`: it dips over dipS while a
    // vehicle is in the beam, holds for holdS after the last one left (a car behind a bend comes back), then rises
    // over riseS. `state` is {dip, clearS}; returns the dip, eased so the beam has no step in its rate
    static stepDip(state, inBeam, deltaTime) {
        const beam = Traffic.BEAM;
        // A new state has had a clear road for as long as it likes
        state.clearS = inBeam ? 0 : (state.clearS === undefined ? Infinity : state.clearS + deltaTime);
        const want = inBeam || state.clearS < beam.holdS ? 1 : 0;
        const rate = deltaTime / (want ? beam.dipS : beam.riseS);
        state.dip = Math.max(0, Math.min(1, (state.dip || 0) + (want ? rate : -rate)));
        return state.dip * state.dip * (3 - 2 * state.dip);
    }

    reset() {
        if (this.wrecks) this.wrecks.dispose();
        this.cars.forEach(car => car.remove());
        this.motorcycles.forEach(motorcycle => motorcycle.remove());
        this.cars = [];
        this.motorcycles = [];
        this.initializeCars();
        this.initializeMotorcycles();
        this.clearOfRoadworks();
        this.startCyclists();
        this.startWrecks();
    }
}

// Whether a world's group riders are real bikes (AIMotorcycle.stepBody); off, each is drawn on its plan as before. On since
// 2026-12-16: the group tests hold with it on (docs/sequential-progress.md, "The group riders as real bikes: on")
Traffic.realRiders = true;

// Whether a vehicle's brake lamps are on at `speed` (m/s), read from how it slows, since most of what slows the traffic only
// sets its speed: harder than a lifted throttle does, or stood in a queue. They stay on for a moment, so a speed that
// comes down in steps does not flicker them
const BRAKE_LAMPS = { slowsMs2: 0.8, standsMs: 0.3, holdS: 0.3 };
function brakesOn(v, speed, dt) {
    const was = v.lampSpeed === undefined ? speed : v.lampSpeed;
    if (!(dt > 0)) return !!v.lampS;
    v.lampSpeed = speed;
    v.lampS = speed < BRAKE_LAMPS.standsMs || (was - speed) / dt > BRAKE_LAMPS.slowsMs2 ? BRAKE_LAMPS.holdS : Math.max(0, (v.lampS || 0) - dt);
    return v.lampS > 0;
}

class Car {
    // The glow of a car's headlamps (emissiveIntensity): as built by day, and switched on, over the bloom threshold
    static get LAMP_DAY() { return 0.8; }
    static get LAMP_ON() { return 2.4; }
    // and of the red lamps at the back: the tail light, and the brakes
    static get BRAKE_OFF() { return 0.3; }
    static get BRAKE_ON() { return 2; }

    constructor(scene, environment, options) {
        this.scene = scene;
        this.environment = environment;
        this.direction = options.direction || 1;
        this.baseSpeed = options.speed || 20;
        this.currentSpeed = this.baseSpeed;
        this.currentSegment = options.startSegment || 0;
        // A leg's lane, named by the legs' code sides (+lateral is 'right': .agent/system/world.md); a world car keeps
        // to the side its direction gives (Route.keepRight) and never reads it
        this.lane = options.lane || 'right';
        this.originalLane = this.lane;
        this.color = options.color || 0xff0000;
        this.segmentProgress = 0;
        this.inDetour = false;
        this.detourSide = null;
        // A world car's kind (Traffic.KINDS): its size, its drive and its model. A car made without one is the car as
        // it always was (a leg's, a side road's, a test's)
        // (`vehicleKind`: CarModels writes the drawn model's own name to `kind`)
        this.vehicleKind = options.kind && kindSpec(options.kind) ? options.kind : null;
        this.spec = kindSpec(this.vehicleKind || 'hatchback');
        this.drive = this.spec.drive;
        this.size = { length: this.spec.length, width: this.spec.width };
        this.half = this.spec.length / 2 + 0.2; // (Roadworks.CAR_HALF_M is the car's 2.1 and 0.2)
        this.roofWanted = options.roofColor;
        // Which people sit in it, and whether they wave (js/people.js)
        this.look = options.look === undefined ? this.color % 61 : options.look;
        this.waves = !!options.waves;
        this.cruise = !!options.cruise;
        // Wheels of its own (CarModels `shod`): a rider's car
        this.ownWheels = options.wheels || null;
        // The model it is drawn with: its own once CarModels has it, else the nearest, scaled to its size
        this.modelKind = this.vehicleKind ? (typeof CarModels !== 'undefined' && CarModels.CARS[this.vehicleKind] ? this.vehicleKind : this.spec.model) : null;
        // (CarModels draws the model `style` names: CarModels.LAYOUT has its size, tyres and axles)
        if (this.modelKind) this.style = this.modelKind;
        
        this.createCarModel();
        
        // Ensure initial position is on the road
        if (this.environment && this.environment.route && this.environment.route.unitCount > 0) {
            this.updatePosition();
        }
    }
    
    createCarModel() {
        this.carGroup = new THREE.Group();

        // --- One-piece body: 2D side profile swept across the car width ---
        // Shape space: x = car length (+x is the front), y = height.
        // Wheel arches are cut into the bottom edge with arcs.
        // Wheels are centered at y=0 (as before), so the rocker line sits low
        // and the body hugs the road like the previous model.
        const archZ = 1.35;       // wheel arch centers (matches wheel positions)
        const archR = 0.46;       // arch radius (wheel tire radius is 0.32)
        const archCY = 0.0;       // arch center height (wheel axle height)
        const sillY = 0.06;       // bottom of the rocker panel
        const archDX = Math.sqrt(archR * archR - (sillY - archCY) * (sillY - archCY));
        const archAng = Math.asin((sillY - archCY) / archR);

        const bodyShape = new THREE.Shape();
        bodyShape.moveTo(2.0, sillY);                                   // front bottom
        bodyShape.quadraticCurveTo(2.13, 0.08, 2.12, 0.32);             // bumper curve
        bodyShape.lineTo(2.09, 0.48);                                   // front face
        bodyShape.quadraticCurveTo(2.06, 0.58, 1.8, 0.61);              // nose rounds into hood
        bodyShape.lineTo(0.75, 0.72);                                   // hood rises to cowl
        bodyShape.lineTo(-1.2, 0.74);                                   // belt line under cabin
        bodyShape.quadraticCurveTo(-1.85, 0.74, -2.04, 0.6);            // trunk lip
        bodyShape.lineTo(-2.1, 0.4);                                    // rear face
        bodyShape.quadraticCurveTo(-2.13, 0.08, -2.0, sillY);           // rear bumper curve
        bodyShape.lineTo(-archZ - archDX, sillY);                       // bottom to rear arch
        bodyShape.absarc(-archZ, archCY, archR, Math.PI - archAng, archAng, true); // rear arch
        bodyShape.lineTo(archZ - archDX, sillY);                        // rocker between arches
        bodyShape.absarc(archZ, archCY, archR, Math.PI - archAng, archAng, true);  // front arch
        bodyShape.lineTo(2.0, sillY);

        const bodyExtrude = {
            depth: Route.CAR_HALF_WIDTH * 2, // the width the world's lanes keep inside the road (WorldRoute.laneOffset)
            bevelEnabled: true,
            bevelThickness: 0.09,
            bevelSize: 0.05,
            bevelSegments: 2,
            steps: 1,
            curveSegments: 6
        };
        const bodyGeometry = new THREE.ExtrudeGeometry(bodyShape, bodyExtrude);
        bodyGeometry.translate(0, 0, -bodyExtrude.depth / 2); // center across width
        bodyGeometry.rotateY(-Math.PI / 2);                   // profile x -> world z

        // Decide if this car should be two-tone
        const isTwoTone = Math.random() < 0.25;
        let roofColor = this.color;

        if (isTwoTone) {
            const twoToneOptions = [0x1a1a1a, 0xf5f5f5, 0xc0c0c0];
            roofColor = twoToneOptions[Math.floor(Math.random() * twoToneOptions.length)];
        }
        // (the draws stay: a world's first car draws what the one car drew before, so the crew's draws after it hold)
        if (this.roofWanted !== undefined) roofColor = this.roofWanted;
        this.roofColor = roofColor;

        const bodyMaterial = new THREE.MeshStandardMaterial({
            color: this.color,
            roughness: 0.2,
            metalness: 0.7
        });
        this.body = new THREE.Mesh(bodyGeometry, bodyMaterial);
        this.body.name = 'carBody';
        this.body.castShadow = true;
        this.body.receiveShadow = true;
        this.carGroup.add(this.body);

        // --- Cabin: dark glass greenhouse with slanted windshield/rear ---
        const glassMaterial = new THREE.MeshStandardMaterial({
            color: 0x0a141e,
            roughness: 0.08,
            metalness: 0.6
        });

        const cabinShape = new THREE.Shape();
        cabinShape.moveTo(0.84, 0.7);                          // base of windshield
        cabinShape.quadraticCurveTo(0.5, 1.05, 0.12, 1.22);    // raked windshield
        cabinShape.lineTo(-0.72, 1.24);                        // roof line
        cabinShape.quadraticCurveTo(-1.1, 1.1, -1.4, 0.72);    // fastback rear window
        cabinShape.lineTo(0.84, 0.7);

        const cabinExtrude = {
            depth: 1.42,
            bevelEnabled: true,
            bevelThickness: 0.05,
            bevelSize: 0.03,
            bevelSegments: 2,
            steps: 1,
            curveSegments: 6
        };
        const cabinGeometry = new THREE.ExtrudeGeometry(cabinShape, cabinExtrude);
        cabinGeometry.translate(0, 0, -cabinExtrude.depth / 2);
        cabinGeometry.rotateY(-Math.PI / 2);

        this.cabin = new THREE.Mesh(cabinGeometry, glassMaterial);
        this.cabin.castShadow = true;
        this.cabin.receiveShadow = true;
        this.carGroup.add(this.cabin);

        // Painted roof cap over the glass canopy (carries the two-tone color)
        const roofMaterial = new THREE.MeshStandardMaterial({
            color: roofColor,
            roughness: 0.25,
            metalness: 0.7
        });
        const roofGeometry = new THREE.BoxGeometry(1.36, 0.05, 0.95);
        const roof = new THREE.Mesh(roofGeometry, roofMaterial);
        roof.position.set(0, 1.27, -0.3);
        roof.castShadow = true;
        roof.receiveShadow = true;
        this.carGroup.add(roof);

        // Chrome belt-line trim where glass meets the body
        const chromeMaterial = new THREE.MeshStandardMaterial({
            color: 0xc0c0c0,
            roughness: 0.15,
            metalness: 0.95
        });
        const trimGeometry = new THREE.BoxGeometry(0.02, 0.02, 2.2);

        const leftTrim = new THREE.Mesh(trimGeometry, chromeMaterial);
        leftTrim.position.set(0.74, 0.73, -0.28);
        this.carGroup.add(leftTrim);

        const rightTrim = new THREE.Mesh(trimGeometry, chromeMaterial);
        rightTrim.position.set(-0.74, 0.73, -0.28);
        this.carGroup.add(rightTrim);

        // Wheels - slightly inset so they tuck into the body arches
        const wheelGeometry = new THREE.CylinderGeometry(0.32, 0.32, 0.26, 16);
        const wheelMaterial = new THREE.MeshStandardMaterial({
            color: 0x0d0d0d,
            roughness: 0.98,
            metalness: 0.0
        });

        // Rim with spokes pattern
        const rimOuterGeometry = new THREE.CylinderGeometry(0.22, 0.22, 0.27, 14);
        const rimInnerGeometry = new THREE.CylinderGeometry(0.08, 0.08, 0.28, 10);
        const rimMaterial = new THREE.MeshStandardMaterial({
            color: 0xb0b0b0,
            roughness: 0.25,
            metalness: 0.85
        });

        // Spoke geometry (simple box for performance)
        const spokeGeometry = new THREE.BoxGeometry(0.03, 0.28, 0.16);

        // (the hubs of the model it is drawn with: a kind drawn with another's model is that model scaled)
        const hubs = this.modelKind ? kindSpec(this.modelKind) : { track: 1.52, wheelbase: 2.7 };
        const wheelPositions = [
            { x: hubs.track / 2, z: hubs.wheelbase / 2 },
            { x: -hubs.track / 2, z: hubs.wheelbase / 2 },
            { x: hubs.track / 2, z: -hubs.wheelbase / 2 },
            { x: -hubs.track / 2, z: -hubs.wheelbase / 2 }
        ];
        
        this.wheels = [];
        wheelPositions.forEach(pos => {
            const wheelGroup = new THREE.Group();
            
            // Tire
            const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
            wheel.rotation.z = Math.PI / 2;
            wheelGroup.add(wheel);
            
            // Outer rim
            const rimOuter = new THREE.Mesh(rimOuterGeometry, rimMaterial);
            rimOuter.rotation.z = Math.PI / 2;
            wheelGroup.add(rimOuter);
            
            // Inner hub
            const rimInner = new THREE.Mesh(rimInnerGeometry, rimMaterial);
            rimInner.rotation.z = Math.PI / 2;
            wheelGroup.add(rimInner);
            
            // Add 5 spokes
            for (let i = 0; i < 5; i++) {
                const spoke = new THREE.Mesh(spokeGeometry, rimMaterial);
                spoke.rotation.z = Math.PI / 2;
                spoke.rotation.y = (i * Math.PI * 2) / 5;
                wheelGroup.add(spoke);
            }
            
            wheelGroup.position.set(pos.x, 0, pos.z);
            wheelGroup.castShadow = true;
            wheelGroup.receiveShadow = true;
            this.carGroup.add(wheelGroup);
            this.wheels.push(wheelGroup);
        });
        
        // Headlights - swept-back flattened lamp clusters
        const headlightGeometry = new THREE.SphereGeometry(0.11, 10, 6);
        const headlightMaterial = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0xffffee,
            emissiveIntensity: 0.8,
            roughness: 0.05,
            metalness: 0.5
        });

        const leftHeadlight = new THREE.Mesh(headlightGeometry, headlightMaterial);
        leftHeadlight.name = 'headlights';
        leftHeadlight.position.set(0.58, 0.5, 2.08);
        leftHeadlight.scale.set(1.5, 0.55, 0.7);
        leftHeadlight.castShadow = true;
        this.carGroup.add(leftHeadlight);

        const rightHeadlight = new THREE.Mesh(headlightGeometry, headlightMaterial);
        rightHeadlight.name = 'headlights';
        rightHeadlight.position.set(-0.58, 0.5, 2.08);
        rightHeadlight.scale.set(1.5, 0.55, 0.7);
        rightHeadlight.castShadow = true;
        this.carGroup.add(rightHeadlight);

        // Tail lights - thin wide light bars
        const taillightGeometry = new THREE.BoxGeometry(0.42, 0.12, 0.06);
        const taillightMaterial = new THREE.MeshStandardMaterial({
            color: 0xcc0000,
            emissive: 0xff0000,
            emissiveIntensity: 0.3,
            roughness: 0.1,
            metalness: 0.2
        });

        this.brakeLamp = taillightMaterial;
        const leftTaillight = new THREE.Mesh(taillightGeometry, taillightMaterial);
        leftTaillight.position.set(0.45, 0.6, -2.12);
        leftTaillight.castShadow = true;
        this.carGroup.add(leftTaillight);

        const rightTaillight = new THREE.Mesh(taillightGeometry, taillightMaterial);
        rightTaillight.position.set(-0.45, 0.6, -2.12);
        rightTaillight.castShadow = true;
        this.carGroup.add(rightTaillight);

        // Grille - dark intake set into the nose
        const grilleGeometry = new THREE.BoxGeometry(1.05, 0.24, 0.05);
        const grilleMaterial = new THREE.MeshStandardMaterial({
            color: 0x1a1a1a,
            roughness: 0.8,
            metalness: 0.3
        });
        const grille = new THREE.Mesh(grilleGeometry, grilleMaterial);
        grille.position.set(0, 0.36, 2.15);
        grille.castShadow = true;
        this.carGroup.add(grille);

        // Bumpers - dark plastic wrapping the nose and tail
        const bumperGeometry = new THREE.BoxGeometry(1.88, 0.16, 0.22);
        const bumperMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.7,
            metalness: 0.3
        });

        const frontBumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
        frontBumper.position.set(0, 0.18, 2.08);
        frontBumper.castShadow = true;
        this.carGroup.add(frontBumper);

        const rearBumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
        rearBumper.position.set(0, 0.18, -2.08);
        rearBumper.castShadow = true;
        this.carGroup.add(rearBumper);

        // Side mirrors - body-color housing on a short stalk
        const mirrorMaterial = new THREE.MeshStandardMaterial({
            color: this.color,
            roughness: 0.3,
            metalness: 0.7
        });
        const mirrorStalkGeometry = new THREE.BoxGeometry(0.12, 0.025, 0.03);
        const mirrorHousingGeometry = new THREE.BoxGeometry(0.13, 0.08, 0.1);

        const leftMirrorStalk = new THREE.Mesh(mirrorStalkGeometry, mirrorMaterial);
        leftMirrorStalk.position.set(0.84, 0.84, 0.68);
        this.carGroup.add(leftMirrorStalk);

        const leftMirror = new THREE.Mesh(mirrorHousingGeometry, mirrorMaterial);
        leftMirror.position.set(0.94, 0.86, 0.66);
        leftMirror.castShadow = true;
        this.carGroup.add(leftMirror);

        const rightMirrorStalk = new THREE.Mesh(mirrorStalkGeometry, mirrorMaterial);
        rightMirrorStalk.position.set(-0.84, 0.84, 0.68);
        this.carGroup.add(rightMirrorStalk);

        const rightMirror = new THREE.Mesh(mirrorHousingGeometry, mirrorMaterial);
        rightMirror.position.set(-0.94, 0.86, 0.66);
        rightMirror.castShadow = true;
        this.carGroup.add(rightMirror);

        // License plates
        const plateMaterial = new THREE.MeshStandardMaterial({
            color: 0xf5f5f5,
            roughness: 0.6,
            metalness: 0.1
        });

        const plateGeometry = new THREE.BoxGeometry(0.4, 0.12, 0.02);
        const frontPlate = new THREE.Mesh(plateGeometry, plateMaterial);
        frontPlate.position.set(0, 0.2, 2.2);
        this.carGroup.add(frontPlate);

        const rearPlate = new THREE.Mesh(plateGeometry, plateMaterial);
        rearPlate.position.set(0, 0.42, -2.16);
        this.carGroup.add(rearPlate);

        // Exhaust tips under the rear bumper
        const exhaustTipGeometry = new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10);
        const leftExhaustTip = new THREE.Mesh(exhaustTipGeometry, chromeMaterial);
        leftExhaustTip.rotation.x = Math.PI / 2;
        leftExhaustTip.position.set(0.5, 0.12, -2.16);
        this.carGroup.add(leftExhaustTip);

        const rightExhaustTip = new THREE.Mesh(exhaustTipGeometry, chromeMaterial);
        rightExhaustTip.rotation.x = Math.PI / 2;
        rightExhaustTip.position.set(-0.5, 0.12, -2.16);
        this.carGroup.add(rightExhaustTip);

        // Shark-fin antenna on the roof
        const finMaterial = new THREE.MeshStandardMaterial({
            color: 0x1a1a1a,
            roughness: 0.5,
            metalness: 0.3
        });
        const finGeometry = new THREE.ConeGeometry(0.05, 0.13, 6);
        const sharkFin = new THREE.Mesh(finGeometry, finMaterial);
        sharkFin.position.set(0, 1.33, -0.62);
        sharkFin.scale.set(0.5, 1, 1.7);
        sharkFin.rotation.x = -0.2;
        sharkFin.castShadow = true;
        this.carGroup.add(sharkFin);

        // Indicator lights (turn signals)
        const indicatorGeometry = new THREE.BoxGeometry(0.14, 0.07, 0.06);
        const indicatorMaterial = new THREE.MeshStandardMaterial({
            color: 0xff8800,
            emissive: 0x000000,
            emissiveIntensity: 0,
            roughness: 0.3,
            metalness: 0.2
        });

        this.leftFrontIndicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial.clone());
        this.leftFrontIndicator.position.set(0.78, 0.41, 2.15);
        this.carGroup.add(this.leftFrontIndicator);

        this.rightFrontIndicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial.clone());
        this.rightFrontIndicator.position.set(-0.78, 0.41, 2.15);
        this.carGroup.add(this.rightFrontIndicator);

        this.leftRearIndicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial.clone());
        this.leftRearIndicator.position.set(0.8, 0.6, -2.11);
        this.carGroup.add(this.leftRearIndicator);

        this.rightRearIndicator = new THREE.Mesh(indicatorGeometry, indicatorMaterial.clone());
        this.rightRearIndicator.position.set(-0.8, 0.6, -2.11);
        this.carGroup.add(this.rightRearIndicator);
        
        this.indicatorState = 'off';
        this.indicatorTimer = 0;

        // Every mesh casts a shadow (covers wheel internals, trim, lights)
        this.carGroup.traverse(obj => {
            if (obj.isMesh) obj.castShadow = true;
        });

        // A kind drawn with another kind's model takes its own size (until its own file is in)
        if (this.vehicleKind && this.modelKind !== this.vehicleKind) {
            const base = kindSpec(this.modelKind);
            this.carGroup.scale.set(this.spec.width / base.width, this.spec.height / base.height, this.spec.length / base.length);
        }

        this.scene.add(this.carGroup);

        // The modelled car takes over once its file is in (js/carmodels.js);
        // the parts built above stand until then
        if (typeof CarModels !== 'undefined') CarModels.dress(this);
    }
    
    // On its four wheels on the drawn ground, tilted across the road as well as along it. Near the player only, eased
    // in between STAND_M's two distances: further off the tilt cannot be seen, and each wheel's ground is a search
    standOnGround() {
        const ground = this.environment.ground, at = this.playerAt;
        if (!at || !ground || !ground.locate || typeof WorldGround === 'undefined') return;
        const g = this.carGroup, [near, far] = Car.STAND_M;
        const share = Math.max(0, Math.min(1, (far - Math.hypot(g.position.x - at.x, g.position.z - at.z)) / (far - near)));
        if (!share || Math.abs(g.position.y - at.y) > far) return;
        const scratch = this.standScratch || (this.standScratch = { hint: {}, loc: {}, out: {} });
        const reach = Vehicle.GROUND.segments;
        scratch.hint.start = Math.max(0, this.currentSegment - reach);
        scratch.hint.end = Math.min(this.environment.route.unitCount - 1, this.currentSegment + reach);
        const yAt = scratch.yAt || (scratch.yAt = (x, z) => ground.drawnY(ground.locate(x, z, scratch.hint, scratch.loc)));
        const stood = WorldGround.stand(yAt, g.position.x, g.position.z, g.rotation.y, (this.spec && this.spec.wheelbase) || 2.7, ((this.spec && this.spec.width) || 1.8) * 0.8, scratch.out);
        if (!stood) return;
        g.rotation.x += (stood.pitch - g.rotation.x) * share;
        g.rotation.z = stood.roll * share;
        g.position.y += (stood.y + 0.32 / (Math.cos(stood.pitch) * Math.cos(stood.roll)) - g.position.y) * share;
    }

    static get STAND_M() { return Car.standM || (Car.standM = Object.freeze([110, 160])); }

    updatePosition() {
        const route = this.environment.route;
        // A world car is its lane line: a roadworks detour is a leg system, and a world builds no roadworks
        if (route.laneCurve) {
            const lane = laneOf(route, this, this.currentSegment + this.segmentProgress, this.laneSample || (this.laneSample = {}));
            this.carGroup.position.set(lane.x, lane.y + 0.32, lane.z);
            this.carGroup.rotation.y = this.direction === 1 ? lane.heading : lane.heading + Math.PI;
            // (moved over for a cyclist: Cyclists.share)
            if (this.aside || this.asideRate) {
                this.carGroup.position.x += Math.cos(lane.heading) * this.aside;
                this.carGroup.position.z -= Math.sin(lane.heading) * this.aside;
                this.carGroup.rotation.y += Math.atan(this.asideRate || 0);
            }
            // (the body lies along the road: its axles' heights, a wheelbase apart, give the pitch; yaw first, then pitch)
            const u = this.currentSegment + this.segmentProgress, reach = ((this.spec && this.spec.wheelbase) || 2.7) / 2 / Math.max(lane.metres, 0.05);
            const ahead = laneOf(route, this, u + this.direction * reach, this.pitchAhead || (this.pitchAhead = {}));
            const behind = laneOf(route, this, u - this.direction * reach, this.pitchBehind || (this.pitchBehind = {}));
            this.carGroup.rotation.order = 'YXZ';
            this.carGroup.rotation.x = -Math.atan2(ahead.y - behind.y, Math.hypot(ahead.x - behind.x, ahead.z - behind.z) || 1);
            this.carGroup.rotation.z = 0;
            this.standOnGround();
            return;
        }
        const road = route.sampleAt(this.currentSegment, this.segmentProgress, this.roadSample || (this.roadSample = {}));
        const { x, y, z } = road;
        const interpolatedHeading = road.heading;
        
        // Calculate lane offset based on interpolated heading
        const s = route.fromUnits(this.currentSegment + this.segmentProgress);
        let laneOffset;
        if (this.inDetour) {
            // Use detour lane with wider offset to avoid construction
            const detour = route.detourOffsets(s);
            if (this.detourSide === 'far-left' || this.detourSide === 'left') {
                // Between the containers (inner edge at -4) and the centre
                // cones (-0.5); -5 and -6 drove through the containers
                laneOffset = detour.left;
            } else {
                laneOffset = detour.right; // Right detour
            }
        } else {
            // Normal lane position
            laneOffset = this.lane === 'left' ? -route.laneOffset(s) : route.laneOffset(s);
        }
        const perpX = Math.cos(interpolatedHeading) * laneOffset;
        const perpZ = -Math.sin(interpolatedHeading) * laneOffset;
        
        // Ensure car is placed at correct road elevation
        const roadElevation = y || 0;
        // The wheel hubs are at the model origin: lift the car by the wheel
        // radius, or the tyres run half sunk into the road
        this.carGroup.position.set(x + perpX, roadElevation + 0.32, z + perpZ);
        
        // Calculate the car's facing direction based on movement
        // The car should look where it's going
        let facingAngle;
        
        if (this.direction === 1) {
            // Forward - calculate angle from current to next position
            facingAngle = Math.atan2(road.dx, road.dz);
        } else {
            // Backward - opposite direction
            // 0 - d, not -d: a straight road keeps +0, so atan2 stays +π rather than -π
            facingAngle = Math.atan2(0 - road.dx, 0 - road.dz);
        }
        
        this.carGroup.rotation.y = facingAngle;
    }
    
    update(deltaTime) {
        // Check for roadworks and adjust lane if needed
        this.checkForRoadworks();
        
        // Update indicator lights
        this.indicatorTimer += deltaTime;
        const blinkRate = 0.5;
        const isBlinkOn = Math.floor(this.indicatorTimer / blinkRate) % 2 === 0;
        
        if (this.inDetour && this.detourSide) {
            this.indicatorState = this.detourSide.includes('left') ? 'left' : 'right';
        } else {
            this.indicatorState = 'off';
        }
        
        const emissiveIntensity = isBlinkOn ? 0.6 : 0;
        if (this.indicatorState === 'left') {
            this.leftFrontIndicator.material.emissive.setHex(0xff8800);
            this.leftFrontIndicator.material.emissiveIntensity = emissiveIntensity;
            this.leftRearIndicator.material.emissive.setHex(0xff8800);
            this.leftRearIndicator.material.emissiveIntensity = emissiveIntensity;
            this.rightFrontIndicator.material.emissiveIntensity = 0;
            this.rightRearIndicator.material.emissiveIntensity = 0;
        } else if (this.indicatorState === 'right') {
            this.rightFrontIndicator.material.emissive.setHex(0xff8800);
            this.rightFrontIndicator.material.emissiveIntensity = emissiveIntensity;
            this.rightRearIndicator.material.emissive.setHex(0xff8800);
            this.rightRearIndicator.material.emissiveIntensity = emissiveIntensity;
            this.leftFrontIndicator.material.emissiveIntensity = 0;
            this.leftRearIndicator.material.emissiveIntensity = 0;
        } else {
            this.leftFrontIndicator.material.emissiveIntensity = 0;
            this.leftRearIndicator.material.emissiveIntensity = 0;
            this.rightFrontIndicator.material.emissiveIntensity = 0;
            this.rightRearIndicator.material.emissiveIntensity = 0;
        }
        
        // Move along the road
        const segmentLength = this.environment.route.unitM;
        
        this.setBrakes(brakesOn(this, this.currentSpeed, deltaTime));

        // A world car slows for the bends ahead and moves along its lane line; a leg's moves a share of its segment
        const route = this.environment.route;
        let segmentsToMove;
        if (route.laneCurve) {
            this.currentSpeed = laneSpeed(route, this, this.currentSpeed, this.paceMs ?? this.baseSpeed, this.driveNow || this.drive || LANE_DRIVE.car, deltaTime);
            segmentsToMove = laneStep(route, this, laneMetres(route, this, deltaTime));
        } else {
            segmentsToMove = this.currentSpeed * deltaTime / segmentLength;
        }
        
        // Rotate wheels based on speed
        if (!this.wheelRotation) this.wheelRotation = 0;
        const rotationSpeed = this.currentSpeed / (this.wheelRadius || 0.32); // rad/s = v / r (a model's own tyre: CarModels.LAYOUT)
        // (forward whichever way it goes: a car coming the other way is turned round, and its wheels ran backwards)
        this.wheelRotation += rotationSpeed * deltaTime;
        
        if (this.wheels) {
            this.wheels.forEach(wheel => {
                wheel.rotation.x = this.wheelRotation;
            });
        }
        
        this.segmentProgress += segmentsToMove * this.direction;
        
        // Handle segment transitions
        while (this.segmentProgress >= 1) {
            this.segmentProgress -= 1;
            this.currentSegment += 1;
        }
        
        while (this.segmentProgress < 0) {
            this.segmentProgress += 1;
            this.currentSegment -= 1;
        }
        
        // Loop within the active leg (the only part with road geometry)
        const range = legSegmentRange(this.environment);

        // Hide car during wrap-around transition
        if (this.worldSlot && (this.currentSegment > range.end || this.currentSegment < range.start)) {
            // A world car is spawned again by Traffic.respawnWorldCars
            this.currentSegment = Math.max(range.start, Math.min(range.end, this.currentSegment));
            this.segmentProgress = 0;
            this.carGroup.visible = false;
            this.wrapped = true;
        } else if (this.currentSegment > range.end || this.currentSegment < range.start) {
            this.carGroup.visible = false;

            this.currentSegment = this.direction < 0 ? range.end : range.start;
            this.laneMoving = false;

            // A model that arrived while the car was on the road goes on
            // here, where the car is out of sight
            if (this.modelWaiting) {
                const swap = this.modelWaiting;
                this.modelWaiting = null;
                swap();
            }
            
            // Make visible again after a brief delay to ensure smooth transition
            setTimeout(() => {
                this.carGroup.visible = true;
            }, 100);
        } else {
            // Ensure car is visible during normal driving
            if (!this.carGroup.visible) {
                this.carGroup.visible = true;
            }
        }
        
        // Restore speed if slowed down (a world car's speed is laneSpeed's)
        if (!route.laneCurve && this.currentSpeed < this.baseSpeed) {
            this.currentSpeed += 10 * deltaTime;
            if (this.currentSpeed > this.baseSpeed) {
                this.currentSpeed = this.baseSpeed;
            }
        }
        
        this.updatePosition();
    }
    
    // The brake lamps on or off: the red lamps at the back, a material of the car's own (js/carmodels.js), as a uniform only
    setBrakes(on) {
        if (this.brakesLit === on && this.brakesModelled === !!this.modelled) return;
        this.brakesLit = on;
        this.brakesModelled = !!this.modelled;
        if (this.brakeLamp) this.brakeLamp.emissiveIntensity = on ? Car.BRAKE_ON : Car.BRAKE_OFF;
    }

    // Headlamps on or off. Only the lamps' emissive strength changes, a uniform: no light is added and no program is
    // compiled, so rain arriving costs no frame. The modelled car's lamps are new materials, so its swap is followed.
    setHeadlights(on) {
        if (this.lampsOn === on && this.lampsModelled === !!this.modelled) return;
        this.lampsOn = on;
        this.lampsModelled = !!this.modelled;
        this.carGroup.traverse(object => {
            if (object.name !== 'headlights') return;
            object.traverse(mesh => { if (mesh.material) mesh.material.emissiveIntensity = on ? Car.LAMP_ON : Car.LAMP_DAY; });
        });
    }

    // The driver's or the rider's wave at the player (WAVING, People.waver): the arm goes up and comes down over
    // People.WAVE.easeS. Drawn only
    greet(deltaTime, at) {
        if (!this.waves || !this.waveArm || !at) return;
        const p = this.carGroup.position, yaw = this.carGroup.rotation.y;
        const dx = at.x - p.x, dz = at.z - p.z, near = Math.hypot(dx, dz);
        const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw);
        const on = this.carGroup.visible && (this.direction < 0 ? near < WAVING.fromM && ahead > -1 : near < WAVING.besideM);
        const was = this.waveUp || 0;
        if (!on && !was) return;
        this.waveUp = Math.max(0, Math.min(1, was + (on ? 1 : -1) * deltaTime / People.WAVE.easeS));
        this.waveS = was ? this.waveS + deltaTime : 0;
        this.waveArm.pose(this.waveUp * this.waveUp * (3 - 2 * this.waveUp), this.waveS);
    }

    temporarySlowdown() {
        if (this.inSingleLane) return;
        // Never a speed-up: a car that brakes for a light or a queue is already slower than this, and a car put back to
        // half its speed each frame drove on to the stop line and stood with its nose on it
        this.currentSpeed = Math.min(this.currentSpeed, this.baseSpeed * 0.5);
    }
    
    // `box` is the player's bike in a world (Traffic.playerBox): the car is hit where its body is, box against box. A
    // leg has the ball about the car's origin, as before
    checkCollision(playerPosition, box = null) {
        const dx = this.carGroup.position.x - playerPosition.x;
        const dy = this.carGroup.position.y - playerPosition.y;
        const dz = this.carGroup.position.z - playerPosition.z;
        if (box) {
            if (Math.abs(dy - 0.32) > CONTACT.heightM) return false;
            // (the body's own width, as the model has it: the size a car keeps in the traffic has some air in it, and its
            // mirrors are boxes of their own: Mirrors)
            const own = Traffic.boxOf(this, this.boxSample || (this.boxSample = {})), body = this.modelled && typeof CrashPhysics !== 'undefined' && CrashPhysics.KINDS[this.kind];
            if (body) own.halfWidth = Math.min(own.halfWidth, body.width / 2);
            return Traffic.overlap(box, own) > 0;
        }
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        
        // More accurate collision detection considering actual vehicle sizes
        // Car is about 1.9 units wide, 4.2 units long
        // Motorcycle is much smaller, so reduce threshold
        const collisionThreshold = 2.2; // Reduced from 3.0 for more accurate collision
        return distance < collisionThreshold;
    }
    
    getDistanceToOtherCar(otherCar) {
        const dx = this.carGroup.position.x - otherCar.carGroup.position.x;
        const dz = this.carGroup.position.z - otherCar.carGroup.position.z;
        return Math.sqrt(dx * dx + dz * dz);
    }
    
    remove() {
        this.scene.remove(this.carGroup);
        disposeGroupResources(this.carGroup);
    }

    checkForRoadworks() {
        if (!this.environment.roadworksZones) return;
        
        const currentSegmentIndex = Math.floor(this.currentSegment);
        let inConstructionZone = false;
        
        // Check if we're approaching or in a construction zone
        for (const zone of this.environment.roadworksZones) {
            // Check much earlier - 10 segments before to properly merge
            const approachDistance = 10;
            const exitDistance = 3;
            
            if (this.direction === 1) {
                // Moving forward
                if (currentSegmentIndex >= zone.startSegment - approachDistance && 
                    currentSegmentIndex <= zone.endSegment + exitDistance) {
                    inConstructionZone = true;
                    
                    // All traffic should move to left lane for right lane closure
                    // Force both lanes to merge left to avoid construction
                    if (zone.blockedLane === 'right') {
                        this.enterDetour('left');
                    }
                }
            } else {
                // Moving backward (opposite direction)
                if (currentSegmentIndex <= zone.endSegment + approachDistance && 
                    currentSegmentIndex >= zone.startSegment - exitDistance) {
                    inConstructionZone = true;
                    
                    // For opposite direction, also avoid construction
                    // Since we're going backward, merge appropriately
                    if (zone.blockedLane === 'right') {
                        // Opposite traffic also needs to avoid the construction area
                        this.enterDetour('far-left');
                    }
                }
            }
        }
        
        // Exit detour if we're past the construction zone
        if (!inConstructionZone && this.inDetour) {
            this.exitDetour();
        }
    }
    
    enterDetour(newLane) {
        if (!this.inDetour) {
            this.inDetour = true;
            this.detourSide = newLane;
            console.log(`Car entering detour, moving from ${this.lane} to ${newLane} lane`);
            this.currentSpeed = Math.min(this.currentSpeed, this.baseSpeed * 0.4);
        } else if (this.detourSide !== newLane) {
            this.detourSide = newLane;
            this.currentSpeed = Math.min(this.currentSpeed, this.baseSpeed * 0.4);
        }
    }
    
    exitDetour() {
        if (this.inDetour) {
            console.log(`Car exiting detour, returning to normal lane`);
            this.inDetour = false;
            this.detourSide = null;
        }
    }
}

// A motorcycle with its rider in a world's traffic (ROAD_BIKE): a car to every rule of the road, drawn as a crew
// bike is (BikeModels.crew) in a kit of its own, leaning for the bend. Nothing is drawn, and nothing is hit, until its
// files are in
class RoadBike extends Car {
    // The most it leans (radians) and how fast it rolls to a lean (a second)
    static get LEAN() { return { most: 0.7, rate: 4 }; }

    createCarModel() {
        this.carGroup = new THREE.Group();
        this.carGroup.name = 'road-bike';
        this.drawM = WORLD_CARS.bikeM;
        // (Car.update lights the indicators and the brake lamps: a bike of the traffic has the lens alone)
        const dark = () => ({ material: new THREE.MeshStandardMaterial() });
        Object.assign(this, { leftFrontIndicator: dark(), rightFrontIndicator: dark(), leftRearIndicator: dark(), rightRearIndicator: dark() });
        this.wheels = [];
        this.lean = 0;
        // (a car's group stands at its hubs' height)
        this.stand = new THREE.Group();
        this.stand.position.y = -0.32;
        this.carGroup.add(this.stand);
        this.scene.add(this.carGroup);
        if (typeof BikeModels === 'undefined' || !BikeModels.crew || typeof People === 'undefined') return;
        const [suitColor, suitAccent, pantsColor, helmetColor, helmetAccent, backpackColor] = (this.cruise ? CRUISERS.kits : ROAD_KITS)[this.look % (this.cruise ? CRUISERS.kits : ROAD_KITS).length], rides = this.cruise ? CRUISERS.bikes : ROAD_BIKES;
        const kit = { suitColor, suitAccent, suitTrim: suitAccent, suitPatch: suitColor, pantsColor, pantsAccent: suitAccent, helmetColor, helmetAccent, backpackColor, bootColor: 0x141518, bootAccent: 0x2a2c30, gloveColor: 0x141518 };
        const rider = this.rider = { character: { id: 'road rider', kit }, model: rides[this.look % rides.length], bikeGroup: this.stand, rearWheel: { rotation: new THREE.Euler() }, frontWheel: { rotation: new THREE.Euler() }, brakeLight: { material: new THREE.MeshStandardMaterial({ color: 0x8c0c0c, emissive: 0x500000, roughness: 0.35 }) } };
        const take = (done) => {
            if (!done || !rider.arms) return;
            this.wheels = [rider.rearWheel, rider.frontWheel];
            // (the joined parts are kept for every rider in the same kit)
            this.stand.traverse(object => { if (object.isMesh) { object.geometry.userData.shared = true; object.castShadow = true; } });
            this.waveArm = People.waver(rider.arms[Vehicle.LEFT], People.WAVE.bike);
            this.modelled = true;
            if (typeof ModelFade !== 'undefined') ModelFade.appear(this.stand);
        };
        const done = BikeModels.crew(rider);
        if (done && done.then) done.then(take); else take(done);
    }

    update(deltaTime) {
        const yaw = this.carGroup.rotation.y;
        super.update(deltaTime);
        if (!(deltaTime > 0)) return;
        const turn = Math.atan2(Math.sin(this.carGroup.rotation.y - yaw), Math.cos(this.carGroup.rotation.y - yaw)) / deltaTime;
        const L = RoadBike.LEAN, want = Math.max(-L.most, Math.min(L.most, -Math.atan(this.currentSpeed * turn / 9.81)));
        this.lean += (want - this.lean) * Math.min(1, L.rate * deltaTime);
        this.stand.rotation.z = this.lean;
    }

    // (a bike stays upright on a side slope: it leans for its bends alone)
    standOnGround() {}

    checkCollision(playerPosition, box = null) {
        return !!this.modelled && super.checkCollision(playerPosition, box);
    }

    setHeadlights() {}

    setBrakes(on) {
        if (this.rider) Vehicle.lightTail(this.rider.brakeLight.material, on);
    }
}

class AIMotorcycle {
    // A world rider's pass: metres of road it takes, and how far it swings toward the centre line
    static get PASS_M() { return 40; }
    static get PASS_SWING_M() { return 2; }
    // A world rider closes up on a player who is this far ahead of it (metres along its heading), and not nearer:
    // alongside or just past, it holds its own pace
    static get CHASE_FROM_M() { return 12; }
    static get CHASE_TO_M() { return 35; }
    // Beyond this many metres from the player a rider is out of sight enough to change its model unseen
    static get UNSEEN_M() { return 120; }
    // A rider in sight waits at most this many frames for such a moment, then changes anyway: on the first ride of a
    // page the riders nearest the player start code-drawn, and a change seen once at the start is better than the
    // wrong bike beside the player for the next minutes
    static get SEEN_WAIT_FRAMES() { return 45; }

    constructor(scene, environment, options) {
        this.scene = scene;
        this.environment = environment;
        this.direction = options.direction || 1;
        this.baseSpeed = options.speed || 35;
        this.currentSpeed = this.baseSpeed;
        this.currentSegment = options.startSegment || 0;
        // A leg's lane (Car's note); a world rider's side is its direction's
        this.lane = options.lane || 'left';
        this.color = options.color || 0xff0000;
        this.style = options.style || 'sport';
        this.segmentProgress = 0;
        this.leanAngle = 0;
        this.overtaking = false;
        this.overtakeProgress = 0;

        // Who rides it: one of CHARACTERS on one of its bikes (BIKE_MODELS), for a rider of the touring crew
        this.character = options.character || null;
        this.model = options.model || null;
        this.riderName = options.riderName || (this.character ? this.character.name : 'Unknown Rider');
        this.helmetColor = options.helmetColor || 0x000000;
        this.suitColor = options.suitColor || 0x2a2a2a;
        this.skill = options.skill || 'average';
        // A rider of the crew: {luck, scale}, its share of the pace's spread and the speed scale of the place (takePace)
        this.pace = options.pace || null;

        this.createBikeModel();

        if (this.environment && this.environment.route && this.environment.route.unitCount > 0) {
            this.updatePosition();
        }

        // Log rider identity for debugging
        console.log(`AI Rider spawned: ${this.riderName} (${this.skill}) on ${this.style} bike`);
    }
    
    createBikeModel() {
        this.bikeGroup = new THREE.Group();
        
        // Tire material
        const tireMaterial = new THREE.MeshStandardMaterial({
            color: 0x0d0d0d,
            roughness: 0.98,
            metalness: 0.0
        });

        // Rim material - colored for variety
        const rimMaterial = new THREE.MeshStandardMaterial({
            color: 0xb0b0b0,  // Silver/chrome
            roughness: 0.2,
            metalness: 0.9
        });

        // Rear wheel with spokes
        const rearWheelGroup = new THREE.Group();

        const rearTireGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.12, 16);
        const rearTire = new THREE.Mesh(rearTireGeometry, tireMaterial);
        rearTire.rotation.z = Math.PI / 2;
        rearWheelGroup.add(rearTire);

        const rearRimGeometry = new THREE.CylinderGeometry(0.18, 0.18, 0.13, 14);
        const rearRim = new THREE.Mesh(rearRimGeometry, rimMaterial);
        rearRim.rotation.z = Math.PI / 2;
        rearWheelGroup.add(rearRim);

        const rearHubGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10);
        const rearHub = new THREE.Mesh(rearHubGeometry, rimMaterial);
        rearHub.rotation.z = Math.PI / 2;
        rearWheelGroup.add(rearHub);

        // 5 spokes for AI bikes (simpler than player)
        const rearSpokeGeometry = new THREE.BoxGeometry(0.02, 0.14, 0.1);
        for (let i = 0; i < 5; i++) {
            const spoke = new THREE.Mesh(rearSpokeGeometry, rimMaterial);
            spoke.rotation.z = Math.PI / 2;
            spoke.rotation.y = (i * Math.PI * 2) / 5;
            rearWheelGroup.add(spoke);
        }

        rearWheelGroup.position.set(0, 0.3, -0.6);
        rearWheelGroup.castShadow = true;
        this.rearWheel = rearWheelGroup;
        this.bikeGroup.add(rearWheelGroup);

        // Front wheel with spokes
        const frontWheelGroup = new THREE.Group();

        const frontTireGeometry = new THREE.CylinderGeometry(0.28, 0.28, 0.11, 16);
        const frontTire = new THREE.Mesh(frontTireGeometry, tireMaterial);
        frontTire.rotation.z = Math.PI / 2;
        frontWheelGroup.add(frontTire);

        const frontRimGeometry = new THREE.CylinderGeometry(0.17, 0.17, 0.12, 14);
        const frontRim = new THREE.Mesh(frontRimGeometry, rimMaterial);
        frontRim.rotation.z = Math.PI / 2;
        frontWheelGroup.add(frontRim);

        const frontHubGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.13, 10);
        const frontHub = new THREE.Mesh(frontHubGeometry, rimMaterial);
        frontHub.rotation.z = Math.PI / 2;
        frontWheelGroup.add(frontHub);

        // 5 spokes
        const frontSpokeGeometry = new THREE.BoxGeometry(0.02, 0.13, 0.1);
        for (let i = 0; i < 5; i++) {
            const spoke = new THREE.Mesh(frontSpokeGeometry, rimMaterial);
            spoke.rotation.z = Math.PI / 2;
            spoke.rotation.y = (i * Math.PI * 2) / 5;
            frontWheelGroup.add(spoke);
        }

        frontWheelGroup.position.set(0, 0.3, 0.6);
        frontWheelGroup.castShadow = true;
        this.frontWheel = frontWheelGroup;
        this.bikeGroup.add(frontWheelGroup);
        
        const isSport = this.style === 'sport';
        const isCruiser = this.style === 'cruiser';

        // Shared materials
        const frameMaterial = new THREE.MeshStandardMaterial({
            color: this.color,
            roughness: 0.18,
            metalness: 0.85
        });
        const darkMetalMaterial = new THREE.MeshStandardMaterial({
            color: 0x2a2a2a,
            roughness: 0.5,
            metalness: 0.7
        });
        const chromeMaterial = new THREE.MeshStandardMaterial({
            color: 0xc0c0c0,
            roughness: 0.1,
            metalness: 1.0
        });
        const glassMaterial = new THREE.MeshStandardMaterial({
            color: 0x0a141e,
            roughness: 0.08,
            metalness: 0.6
        });

        // Frame spine (mostly hidden behind tank/fairings)
        const frameGeometry = isCruiser
            ? new THREE.BoxGeometry(0.1, 0.4, 1.1)
            : new THREE.BoxGeometry(0.08, 0.45, 0.95);
        this.frame = new THREE.Mesh(frameGeometry, frameMaterial);
        this.frame.position.set(0, 0.5, 0);
        this.frame.castShadow = true;
        this.bikeGroup.add(this.frame);

        // Front forks - paired tubes from the headstock down to the front axle
        const forkGeometry = new THREE.CylinderGeometry(0.022, 0.022, 0.52, 6);
        const forkTilt = -Math.atan2(0.18, 0.46); // top of the forks rakes rearward
        [-0.07, 0.07].forEach(x => {
            const fork = new THREE.Mesh(forkGeometry, chromeMaterial);
            fork.position.set(x, 0.53, 0.51);
            fork.rotation.x = forkTilt;
            fork.castShadow = true;
            this.bikeGroup.add(fork);
        });

        // Handlebar across the headstock
        const handlebarGeometry = new THREE.CylinderGeometry(0.018, 0.018, 0.36, 6);
        const handlebar = new THREE.Mesh(handlebarGeometry, darkMetalMaterial);
        handlebar.rotation.z = Math.PI / 2;
        handlebar.position.set(0, 0.8, 0.42);
        handlebar.castShadow = true;
        this.bikeGroup.add(handlebar);

        // Swingarm to the rear axle
        const swingarmGeometry = new THREE.BoxGeometry(0.03, 0.06, 0.55);
        [-0.08, 0.08].forEach(x => {
            const swingarm = new THREE.Mesh(swingarmGeometry, darkMetalMaterial);
            swingarm.position.set(x, 0.33, -0.34);
            swingarm.rotation.x = 0.12;
            swingarm.castShadow = true;
            this.bikeGroup.add(swingarm);
        });

        // Sculpted fuel tank - a squashed sphere reads as a teardrop tank
        const tankGeometry = new THREE.SphereGeometry(0.16, 10, 8);
        this.tank = new THREE.Mesh(tankGeometry, frameMaterial);
        this.tank.position.set(0, 0.74, 0.12);
        if (isSport) {
            this.tank.scale.set(1.05, 0.85, 1.9);
        } else if (isCruiser) {
            this.tank.scale.set(1.2, 0.75, 1.7);
        } else {
            this.tank.scale.set(0.9, 0.7, 1.5);
        }
        this.tank.castShadow = true;
        this.bikeGroup.add(this.tank);

        // Fairings for sport bikes only
        if (isSport) {
            // Nose fairing - smooth rounded cowl around the headlight
            const noseGeometry = new THREE.SphereGeometry(0.18, 10, 8);
            this.frontFairing = new THREE.Mesh(noseGeometry, frameMaterial);
            this.frontFairing.position.set(0, 0.64, 0.55);
            this.frontFairing.scale.set(1.0, 1.25, 1.55);
            this.frontFairing.castShadow = true;
            this.bikeGroup.add(this.frontFairing);

            // Windscreen - raked dark glass above the nose
            const windscreenGeometry = new THREE.BoxGeometry(0.24, 0.2, 0.02);
            this.windscreen = new THREE.Mesh(windscreenGeometry, glassMaterial);
            this.windscreen.position.set(0, 0.9, 0.46);
            this.windscreen.rotation.x = -0.65;
            this.windscreen.castShadow = true;
            this.bikeGroup.add(this.windscreen);

            // Side fairings - smooth bulges along the flanks
            const sideFairingGeometry = new THREE.SphereGeometry(0.14, 8, 6);
            this.leftSideFairing = new THREE.Mesh(sideFairingGeometry, frameMaterial);
            this.leftSideFairing.position.set(-0.13, 0.52, 0.1);
            this.leftSideFairing.scale.set(0.5, 1.3, 2.6);
            this.leftSideFairing.castShadow = true;
            this.bikeGroup.add(this.leftSideFairing);

            this.rightSideFairing = new THREE.Mesh(sideFairingGeometry, frameMaterial);
            this.rightSideFairing.position.set(0.13, 0.52, 0.1);
            this.rightSideFairing.scale.set(0.5, 1.3, 2.6);
            this.rightSideFairing.castShadow = true;
            this.bikeGroup.add(this.rightSideFairing);

            // Tail section - pointed cone kicked up behind the seat
            const tailGeometry = new THREE.ConeGeometry(0.13, 0.5, 8);
            this.tailSection = new THREE.Mesh(tailGeometry, frameMaterial);
            this.tailSection.rotation.x = -Math.PI / 2 - 0.15; // apex rearward, kicked up
            this.tailSection.position.set(0, 0.68, -0.42);
            this.tailSection.scale.set(1.2, 1, 0.7);
            this.tailSection.castShadow = true;
            this.bikeGroup.add(this.tailSection);
        }

        const seatGeometry = new THREE.BoxGeometry(0.26, 0.08, 0.38);
        const seatMaterial = new THREE.MeshStandardMaterial({
            color: 0x1a1a1a,
            roughness: 0.8,
            metalness: 0.0
        });
        this.seat = new THREE.Mesh(seatGeometry, seatMaterial);
        this.seat.position.set(0, 0.62, -0.2);
        this.seat.castShadow = true;
        this.bikeGroup.add(this.seat);

        // Rider - capsule torso in a tuck, arms reaching to the bars
        const riderMaterial = new THREE.MeshStandardMaterial({
            color: this.suitColor,  // Use rider's custom suit color
            roughness: 0.65,
            metalness: 0.15
        });
        const crouch = isSport ? 0.7 : (isCruiser ? 0.2 : 0.4);

        const torsoGeometry = new THREE.CapsuleGeometry(0.11, 0.28, 4, 8);
        this.rider = new THREE.Mesh(torsoGeometry, riderMaterial);
        this.rider.position.set(0, 1.0 - crouch * 0.12, -0.08);
        this.rider.rotation.x = crouch;
        this.rider.castShadow = true;
        this.bikeGroup.add(this.rider);

        // Arms to the handlebar
        const armGeometry = new THREE.CapsuleGeometry(0.035, 0.26, 4, 6);
        [-0.13, 0.13].forEach(x => {
            const arm = new THREE.Mesh(armGeometry, riderMaterial);
            arm.position.set(x, 0.93 - crouch * 0.1, 0.16);
            arm.rotation.x = 0.9 + crouch * 0.3;
            arm.castShadow = true;
            this.bikeGroup.add(arm);
        });

        // Thighs gripping the tank
        const legGeometry = new THREE.CapsuleGeometry(0.05, 0.2, 4, 6);
        [-0.14, 0.14].forEach(x => {
            const leg = new THREE.Mesh(legGeometry, riderMaterial);
            leg.position.set(x, 0.68, -0.12);
            leg.rotation.x = 1.2;
            leg.castShadow = true;
            this.bikeGroup.add(leg);
        });

        // Rounded helmet with dark visor, tipped forward with the tuck
        const helmetGeometry = new THREE.SphereGeometry(0.13, 12, 8);
        const helmetMaterial = new THREE.MeshStandardMaterial({
            color: this.helmetColor,  // Use rider's custom helmet color
            roughness: 0.15,
            metalness: 0.6
        });
        this.helmet = new THREE.Mesh(helmetGeometry, helmetMaterial);
        this.helmet.position.set(0, 1.3 - crouch * 0.18, -0.08 + crouch * 0.18);
        this.helmet.scale.set(0.95, 1, 1.1);
        this.helmet.castShadow = true;
        this.bikeGroup.add(this.helmet);

        const visorGeometry = new THREE.SphereGeometry(0.115, 8, 6);
        this.visor = new THREE.Mesh(visorGeometry, glassMaterial);
        this.visor.position.set(
            0,
            this.helmet.position.y - 0.01,
            this.helmet.position.z + 0.05
        );
        this.visor.scale.set(0.8, 0.55, 0.95);
        this.bikeGroup.add(this.visor);

        // Exhaust - upswept can on sport bikes, low pipe otherwise
        const exhaustGeometry = new THREE.CylinderGeometry(0.045, 0.03, 0.5, 10);
        const exhaustMaterial = new THREE.MeshStandardMaterial({
            color: 0xc0c0c0,
            roughness: 0.1,
            metalness: 1.0
        });
        this.exhaust = new THREE.Mesh(exhaustGeometry, exhaustMaterial);
        if (isSport) {
            this.exhaust.rotation.x = Math.PI / 2 + 0.3;
            this.exhaust.position.set(0.14, 0.45, -0.42);
        } else {
            this.exhaust.rotation.x = Math.PI / 2;
            this.exhaust.position.set(0.14, 0.32, -0.35);
        }
        this.exhaust.castShadow = true;
        this.bikeGroup.add(this.exhaust);

        // Dark exhaust tip
        const exhaustTipGeometry = new THREE.CylinderGeometry(0.05, 0.05, 0.06, 10);
        const exhaustTip = new THREE.Mesh(exhaustTipGeometry, darkMetalMaterial);
        exhaustTip.rotation.copy(this.exhaust.rotation);
        if (isSport) {
            exhaustTip.position.set(0.14, 0.37, -0.65);
        } else {
            exhaustTip.position.set(0.14, 0.32, -0.61);
        }
        exhaustTip.castShadow = true;
        this.bikeGroup.add(exhaustTip);

        const brakeLightGeometry = new THREE.BoxGeometry(0.08, 0.04, 0.03);
        const brakeLightMaterial = new THREE.MeshStandardMaterial({
            color: 0xff0000,
            emissive: 0x000000,
            emissiveIntensity: 0,
            roughness: 0.3,
            metalness: 0.2
        });
        this.brakeLight = new THREE.Mesh(brakeLightGeometry, brakeLightMaterial);
        this.brakeLight.position.set(0, 0.74, -0.66);
        this.brakeLight.castShadow = true;
        this.bikeGroup.add(this.brakeLight);

        // Headlight - flattened lens set into the nose
        const headlightGeometry = new THREE.SphereGeometry(0.07, 10, 6);
        const headlightMaterial = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            emissive: 0xffffee,
            emissiveIntensity: 0.6,
            roughness: 0.1,
            metalness: 0.4
        });
        this.headlight = new THREE.Mesh(headlightGeometry, headlightMaterial);
        this.headlight.position.set(0, 0.64, isSport ? 0.72 : 0.6);
        this.headlight.scale.set(1.1, 0.7, 0.6);
        this.headlight.castShadow = true;
        this.bikeGroup.add(this.headlight);

        const numberPlateGeometry = new THREE.BoxGeometry(0.12, 0.06, 0.01);
        const numberPlateMaterial = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.7,
            metalness: 0.1
        });
        this.numberPlate = new THREE.Mesh(numberPlateGeometry, numberPlateMaterial);
        this.numberPlate.position.set(0, 0.6, -0.68);
        this.numberPlate.castShadow = true;
        this.bikeGroup.add(this.numberPlate);
        
        this.isBraking = false;

        // Every mesh casts a shadow (covers wheel internals, visor, forks)
        this.bikeGroup.traverse(obj => {
            if (obj.isMesh) obj.castShadow = true;
        });

        this.scene.add(this.bikeGroup);

        // A rider of the touring crew rides its character's own bike once its files are in
        // (js/bikemodels.js); the parts built above stand until then
        // (dressedAtStart: dressed as it was made, its files already in; else it showed the procedural bike first)
        if (this.character && typeof BikeModels !== 'undefined') this.dressedAtStart = BikeModels.crew(this) === true;
    }

    // The modelled rider's body goes into the turn as its character does (CHARACTERS bodyLean, Vehicle.riderLean),
    // and its hands and feet stay on the grips and the pegs (Vehicle.holdRider). Drawn only: the line, the speed
    // and the bike's own lean are as they were
    leanRider() {
        if (!this.arms || !this.riderBasePos || typeof Vehicle === 'undefined') return;
        const lean = Vehicle.riderLean(this.leanAngle, this.character.bodyLean);
        this.rider.rotation.z = lean.roll;
        this.rider.position.x = this.riderBasePos.x + lean.shift;
        this.drawPosture();
        Vehicle.prototype.holdRider.call(this);
    }

    // The modelled rider's posture from its own speed and its change (Vehicle.POSTURE), as the player's: leaning
    // forward as it gathers speed, tucked at speed by its bike's riding style, braced upright as it slows. The slope's
    // pull is read from its own climb since the last step (a crew bike is drawn level along the road)
    drawPosture() {
        if (typeof Vehicle.postureRider !== 'function') return;
        const state = this.posture || (this.posture = Vehicle.postureState());
        const at = this.bikeGroup.position, speed = this.currentSpeed || 0, dt = this.currentDeltaTime || 0;
        const last = this.postureLast || (this.postureLast = { x: at.x, y: at.y, z: at.z, speed, on: false });
        // (a bike put somewhere outside a step, or whose speed was set rather than ridden, is not a pull or a brake)
        const due = this.postureDue && dt > 0 && last.on && Math.abs(speed - last.speed) <= Vehicle.POSTURE.accelMost * dt;
        this.postureDue = false;
        if (due) {
            const run = Math.hypot(at.x - last.x, at.z - last.z);
            const pitch = run > 0.01 ? -Math.atan2(at.y - last.y, run) : 0;
            const felt = Vehicle.feltAccel(speed - last.speed, dt, pitch);
            Vehicle.stepPosture(state, Vehicle.postureTarget(speed, felt, this.postureGoal || (this.postureGoal = {})), dt);
        }
        Object.assign(last, { x: at.x, y: at.y, z: at.z, speed, on: true });
        Vehicle.postureRider(this, state, this.riderBaseRotX || 0, this.riderBasePos.y, this.riderBasePos.z);
    }
    
    updatePosition() {
        const route = this.environment.route;
        if (route.laneCurve) {
            this.updateLanePosition(route);
            return;
        }
        const road = route.sampleAt(this.currentSegment, this.segmentProgress, this.roadSample || (this.roadSample = {}));
        const { x, y, z } = road;
        const interpolatedHeading = road.heading;
        
        const lane = route.laneOffset(route.fromUnits(this.currentSegment + this.segmentProgress));
        let laneOffset = this.lane === 'left' ? -lane : lane;
        
        // Add pack lateral offset for natural spread
        if (this.packLateralOffset) {
            laneOffset += this.packLateralOffset;
        }
        
        if (this.overtaking) {
            const overtakeLaneOffset = Math.sin(this.overtakeProgress * Math.PI) * 2;
            laneOffset += overtakeLaneOffset;
        }
        
        const perpX = Math.cos(interpolatedHeading) * laneOffset;
        const perpZ = -Math.sin(interpolatedHeading) * laneOffset;
        
        const roadElevation = y || 0;
        this.bikeGroup.position.set(x + perpX, roadElevation, z + perpZ);
        
        const facingAngle = Math.atan2(road.dx, road.dz);
        
        // Calculate turn rate based on heading change
        const headingChange = road.turn;
        
        // Calculate lean angle based on turn rate and speed (motorcycle physics)
        // Lean = arctan(v² * turnRate / g)
        const turnRate = Math.abs(headingChange) * 0.5;
        const speedSquared = this.currentSpeed * this.currentSpeed;
        const targetLean = -Math.atan((speedSquared * turnRate) / (9.81 * 8)) * Math.sign(headingChange);
        
        // Smoothly interpolate to target lean angle
        const leanSpeed = 3.0;
        this.leanAngle += (targetLean - this.leanAngle) * leanSpeed * (this.currentDeltaTime || 0.016);
        
        // Clamp lean angle to realistic limits
        const maxLean = Math.PI / 3; // 60 degrees max
        this.leanAngle = Math.max(-maxLean, Math.min(maxLean, this.leanAngle));
        
        this.bikeGroup.rotation.y = facingAngle;
        this.bikeGroup.rotation.z = this.leanAngle;
        this.leanRider();
    }

    // Where a bike rides across the road off its lane line (+ is Route.LEFT): a bump's nudge, and a rider of the group's
    // own line (CrewGroup.roadOf)
    static sideOf(bike) {
        return (bike.nudge || 0) + (bike.ride ? -Route.keepRight(bike.direction) * (bike.ride.driftShown || 0) : 0);
    }

    // A world rider on its lane line (WorldRoute.laneCurve). A pass swings it out toward the centre line and back over
    // PASS_M of road by sin^4, so its heading and yaw rate have no step at either end; the pack's random spread is
    // left out, as it moved the rider across the road at up to 4 m/s from frame to frame. It leans for the line's own
    // curvature at its speed.
    updateLanePosition(route) {
        const u = this.currentSegment + this.segmentProgress;
        const lane = this.laneSample || (this.laneSample = {});
        route.laneCurve(u, this.direction, 0, 0, lane);
        // (a rider bumped by the player is `nudge` off its line for a while: Traffic.touch, stepNudge)
        let extra = this.nudge || 0, extraRate = 0;
        // A rider of the group passing, or moving into a stopping place or out of it (CrewGroup)
        const ride = this.ride;
        if (ride && (ride.off !== 0 || ride.offRate !== 0)) {
            extra += ride.off;
            extraRate += ride.offRate * lane.metres * this.direction;
        }
        // Its own line across its lane (CrewGroup.roadOf: + toward the centre line)
        if (ride && ride.driftShown) {
            const toCentre = -Route.keepRight(this.direction);
            extra += toCentre * ride.driftShown;
            extraRate += toCentre * ride.driftRate / Math.max(2, this.currentSpeed || 0) * lane.metres * this.direction;
        }
        if (this.overtaking) {
            const p = Math.PI * this.overtakeProgress, sin = Math.sin(p);
            const toCentre = -Route.keepRight(this.direction) * AIMotorcycle.PASS_SWING_M;
            extra += toCentre * sin ** 4;
            extraRate = toCentre * 4 * sin ** 3 * Math.cos(p) * Math.PI / AIMotorcycle.PASS_M * lane.metres * this.direction;
        }
        if (extra !== 0 || extraRate !== 0) route.laneCurve(u, this.direction, extra, extraRate, lane);
        this.laneExtra = extra;
        this.bikeGroup.position.set(lane.x, lane.y, lane.z);
        // In a stopping place it stands on the place's ground, eased over as it moves across
        if (ride && Number.isFinite(ride.at.y) && ride.at.off !== 0 && (ride.state === 'toWait' || ride.state === 'wait' || ride.state === 'out')) {
            this.bikeGroup.position.y += (ride.at.y - lane.y) * Math.max(0, Math.min(1, ride.off / ride.at.off));
        }
        this.bikeGroup.rotation.y = this.direction === 1 ? lane.heading : lane.heading + Math.PI;
        // In a stopping place it stands turned on its spot (CrewGroup.spot), turned in as it moves across
        if (ride && ride.at.yaw && ride.at.off !== 0 && (ride.state === 'toWait' || ride.state === 'wait' || ride.state === 'out')) {
            this.bikeGroup.rotation.y += ride.at.yaw * Math.max(0, Math.min(1, ride.off / ride.at.off)) ** 2;
        }
        // A rider that starts in a bay of the leg's start stop stands there, then pulls out to its lane (LegStart.pullOut)
        if (this.bay && typeof LegStart !== 'undefined') {
            const at = { x: lane.x, y: lane.y, z: lane.z, heading: this.bikeGroup.rotation.y };
            if (LegStart.pullOut(this.bay, route.fromUnits(u), at)) {
                this.bikeGroup.position.set(at.x, at.y, at.z);
                this.bikeGroup.rotation.y = at.heading;
                this.pullLean = Number.isFinite(at.lean) ? at.lean : null;
            } else this.bay = this.pullLean = null;
        }
        const curvature = lane.curvature * this.direction;
        const targetLean = -Math.atan(this.currentSpeed * this.currentSpeed * curvature / 9.81);
        // (out of a bay on the physics' track, its lean is the physics': LegStart.pullTrack)
        if (this.bay && Number.isFinite(this.pullLean)) this.leanAngle = this.pullLean;
        else this.leanAngle += (targetLean - this.leanAngle) * Math.min(1, 3.0 * (this.currentDeltaTime || 0.016));
        const maxLean = Math.PI / 3;
        this.leanAngle = Math.max(-maxLean, Math.min(maxLean, this.leanAngle));
        this.bikeGroup.rotation.z = this.leanAngle;
        this.bikeGroup.rotation.z += this.shake();
        this.leanRider();
    }

    // The roll a rider the player rode into shakes by while it slows (CONTACT.crash), less as it gathers itself
    shake() {
        return this.shakenS > 0 ? CONTACT.crash.wobble * Math.sin(2 * Math.PI * CONTACT.crash.wobbleHz * (this.shakeT || 0)) * this.shakenS / CONTACT.crash.slowS : 0;
    }

    // Where a rider may be off its lane line, for a `want` of metres (+ is Route.LEFT): at most CONTACT.nudge.mostM,
    // its box on its own half of the road and on the carriageway, and on its line in a roadworks single lane
    nudgeRoom(want) {
        const route = this.environment.route;
        if (this.inSingleLane || !this.laneSample || !route.laneCurve) return 0;
        const most = CONTACT.nudge.mostM, half = Traffic.sizeOf('bike', this.model).width / 2 + 0.1;
        const base = this.laneSample.lateral - (this.laneExtra || 0);
        const own = Math.sign(base) || Route.keepRight(this.direction);
        const width = route.sample(route.fromUnits(this.currentSegment + this.segmentProgress), this.widthSample || (this.widthSample = {})).width;
        if (width / 2 - half < half) return 0;
        const at = Math.max(half, Math.min(width / 2 - half, (base + Math.max(-most, Math.min(most, want))) * own));
        return at * own - base;
    }

    // The rider moves toward where a bump sent it while the player is beside it, and back to its line once the player
    // has gone (Traffic.contact sets nudgeFree): never across the road toward a bike that is there
    stepNudge(deltaTime) {
        const held = this.nudgeFree === false;
        // (round a crash of the traffic's: RoadWrecks.round)
        // (room for a cyclist, toward the middle of the road: Cyclists.share)
        const round = !held && Number.isFinite(this.round);
        const want = held ? this.nudgeWant || 0 : round ? this.round : this.roomFor ? this.nudgeRoom(-Route.keepRight(this.direction) * this.roomFor) : 0, now = this.nudge || 0;
        if (now === want) return;
        const most = (held ? CONTACT.bump.shoveMs : round || Math.abs(now) > CONTACT.nudge.mostM ? Math.min(2, Math.max(0.35, (this.currentSpeed || 0) * 0.25)) : CONTACT.nudge.backMs) * deltaTime;
        this.nudge = now + Math.max(-most, Math.min(most, want - now));
        if (!held && this.nudge === 0) this.nudgeWant = 0;
    }

    // Back along its lane line by `metres`: a rider that came into the player's back stands clear of it again
    dropBack(metres) {
        const route = this.environment.route;
        const lane = route.laneCurve(this.currentSegment + this.segmentProgress, this.direction, 0, 0, this.stepSample || (this.stepSample = {}));
        const u = Math.max(0, this.currentSegment + this.segmentProgress - this.direction * metres / Math.max(lane.metres, 0.05));
        this.currentSegment = Math.floor(u);
        this.segmentProgress = u - Math.floor(u);
        this.updatePosition();
        // A real bike goes back as its body does, along the body's own heading: the plan alone went back and the model,
        // drawn at the body, stood on the plan for the step and sprang back to the body the next (the drawn pose jumped
        // by the gap between the two)
        const body = this.body;
        if (body && Traffic.realRiders && this.ride && Number.isFinite(body.yawAngle)) {
            const dx = -Math.sin(body.yawAngle) * metres, dz = -Math.cos(body.yawAngle) * metres;
            body.position.x += dx;
            body.position.z += dz;
            body.group.position.x += dx;
            body.group.position.z += dz;
            this.bikeGroup.position.copy(body.group.position);
        }
    }
    
    // A rider of the crew in a world rides the road it is on at its own pace for that kind of road: its base speed, and
    // the sideways acceleration it takes a bend at. The kinds blend along the road, so neither has a step; the speed
    // itself is eased by laneSpeed. A leg rider keeps the pace it started with.
    takePace(route) {
        if (!this.pace || !this.character || typeof route.kindAt !== 'function') return;
        const kind = route.kindAt(route.fromUnits(this.currentSegment + this.segmentProgress), this.kindSample || (this.kindSample = {}));
        const pace = Traffic.paceOf(Traffic.roadTrait(this.character, kind), this.paceSample || (this.paceSample = {}));
        // (a rider of a world's group rides at the group's pace, GROUP.pace)
        const group = this.ride ? GROUP.pace : 1, grip = Math.min(group * group, this.ride ? GROUP.gripMost : 1);
        this.baseSpeed = (pace.speed + this.pace.luck * pace.spread) * this.pace.scale * group;
        if (!this.drive) this.drive = { ...LANE_DRIVE.bike };
        this.drive.plan = Math.min(LANE_DRIVE.bike.plan * grip, this.ride ? GROUP.planMost : Infinity);
        this.drive.brake = this.ride ? GROUP.brakeMs : LANE_DRIVE.bike.brake;
        const chase = this.ride ? this.ride.chase || 0 : 0;
        if (this.body) this.body.enginePull = this.ride ? GROUP.keepUp.pull + GROUP.keepUp.chase * chase : 1;
        this.drive.accel = LANE_DRIVE.bike.accel * grip;
        this.drive.turnIn = LANE_DRIVE.bike.turnIn * grip;
        // (a rider of the group at a share of its pace takes its bends at that share of their speed)
        const share = this.ride ? this.ride.factor : 1;
        // (the group narrows the crew's spread of cornering to GROUP.cornerSpan of it, up from the slowest)
        const corner = this.ride ? LANE_DRIVE.bike.lateral - (LANE_DRIVE.bike.lateral - pace.corner) * GROUP.cornerSpan * (1 - chase) : pace.corner;
        this.drive.lateral = Math.min(LANE_DRIVE.bike.lateral * grip, corner * grip * (this.ride ? share ** GROUP.bendPower : share * share));
        // A rider drawn as a real bike takes its bends within its own bike's limits and plans its braking at its own
        // bike's brake (LanePilot.limits), its hard braking the bike's upright brake: a real engine gathers speed slower
        // than the plan's drive.accel at speed (5 m/s^2 at 25 m/s, not 7.35), and braking at the plan's 7.35 as well, it
        // rode the straights 1.2 m/s slower than the plan alone
        if (this.body && this.ride) {
            const own = LanePilot.limits(this.body);
            this.drive.lateral = Math.min(this.drive.lateral, own.bend);
            this.drive.plan = own.brake;
            this.drive.brakeAt = own.brakeAt;
            this.drive.brake = Math.max(this.drive.brake, own.brakeAt(0));
            // and gathers speed as hard as its engine pulls at this speed and on this grade where that is more than
            // drive.accel (Vehicle.worldDrive, over the drag): the plan held a bike that pulls 9 m/s^2 out of a hairpin
            // to 7.35
            const body = this.body, world = body.worldPhysics, v = body.speed;
            this.drive.accel = Math.max(this.drive.accel, body.worldDrive(v) * body.worldMultipliers().acceleration - world.aeroDrag * v * v - (body.worldGrade || 0) * 9.81 * world.slopeGravity);
        } else this.drive.brakeAt = null;
        // (one with a keen rider behind it eases its bends and its pull to let it close: GROUP.pass.real)
        if (this.ride && this.ride.letBend) { this.drive.lateral *= GROUP.pass.real.bendShare; this.drive.accel *= GROUP.pass.real.accelShare; }
    }

    update(deltaTime, playerPosition, allBikes, allCars) {
        this.currentDeltaTime = deltaTime;
        // (the rider's posture moves on once a step: drawPosture)
        this.postureDue = true;
        // (the speed the rules start the step from: a real bike's, stepBody)
        this.speedWas = this.currentSpeed;
        const route = this.environment.route;
        const world = !!route.laneCurve;
        if (world) this.takePace(route);
        const segmentLength = route.unitM;
        const distanceToMove = world ? laneMetres(route, this, deltaTime) : this.currentSpeed * deltaTime;
        const segmentsToMove = world ? laneStep(route, this, distanceToMove) : distanceToMove / segmentLength;
        
        if (!this.wheelRotation) this.wheelRotation = 0;
        const rotationSpeed = this.currentSpeed / 0.3; // rad/s = v / r
        this.wheelRotation += rotationSpeed * deltaTime;
        this.rearWheel.rotation.x = this.wheelRotation;
        this.frontWheel.rotation.x = this.wheelRotation;
        
        const previousSpeed = this.currentSpeed;
        
        // "Ahead" is measured as progress along the road path, not world +Z -
        // on a winding course the road frequently heads in -Z, where raw z
        // comparisons invert (drafting off bikes behind, braking for cars behind)
        const myProgress = this.currentSegment + this.segmentProgress;

        // Check for nearby bikes (pack dynamics)
        let nearestBikeAhead = null;
        let minDistanceAhead = Infinity;

        if (allBikes) {
            allBikes.forEach(otherBike => {
                if (otherBike !== this && otherBike.bikeGroup) {
                    const otherProgress = otherBike.currentSegment + otherBike.segmentProgress;
                    const aheadMeters = (otherProgress - myProgress) * segmentLength;

                    if (aheadMeters > 0 && aheadMeters < minDistanceAhead) {
                        minDistanceAhead = aheadMeters;
                        nearestBikeAhead = otherBike;
                    }
                }
            });
        }

        // Check for cars ahead and avoid (the Traffic owner passes its car
        // list - traversing the whole scene graph per bike per tick is O(scene))
        let carAhead = false;
        if (allCars) {
            for (const car of allCars) {
                if (!car.carGroup) continue;
                const carProgress = car.currentSegment + car.segmentProgress;
                const aheadMeters = (carProgress - myProgress) * segmentLength;

                if (aheadMeters > 0 && aheadMeters < 25) {
                    carAhead = true;
                    break;
                }
            }
        }
        
        if (world && this.ride) {
            // A rider of a world's group rides its share of its own pace, or a pass's least speed, or stands
            // (CrewGroup); the following rule keeps it off the back of what is ahead
            this.currentSpeed = this.ride.stand ? 0 : Math.min(this.ride.capMs, Math.max(this.baseSpeed * this.ride.factor, this.ride.floorMs));
        } else if (carAhead) {
            this.currentSpeed = Math.min(this.currentSpeed, this.baseSpeed * 0.7);
        } else if (nearestBikeAhead && minDistanceAhead < 15) {
            // Pack riding - match speed with slight increase for drafting effect
            const draftBoost = minDistanceAhead < 10 ? 1.4 : 1.35;
            this.currentSpeed = Math.min(this.baseSpeed * draftBoost, 58);
            // Close enough to touch: hold the leader's pace instead of
            // riding through its back wheel
            if (minDistanceAhead < 6) {
                this.currentSpeed = Math.min(this.currentSpeed, nearestBikeAhead.currentSpeed);
            }
            
            // Small lateral variation for pack dynamics. A leg's: a world rider keeps its lane line and never read it,
            // so a world draws nothing here (it drew from Math.random each frame a rider was in a pack)
            if (!world) {
                if (!this.packLateralOffset) this.packLateralOffset = 0;
                const targetOffset = (Math.random() - 0.5) * 1.5;
                this.packLateralOffset += (targetOffset - this.packLateralOffset) * 0.05;
            }
        } else if (playerPosition && world) {
            // A world rider never races the player: it starts no pass because the player is near, and it does not
            // speed up while the player is alongside or coming past (the leg rule below did both, and the pass swings
            // toward the centre line: into a player who overtakes there). It closes up only on a player who is ahead
            // of it and clear, by CHASE_FROM_M to CHASE_TO_M along its own heading
            const heading = this.bikeGroup.rotation.y;
            const ahead = (playerPosition.x - this.bikeGroup.position.x) * Math.sin(heading) + (playerPosition.z - this.bikeGroup.position.z) * Math.cos(heading);
            const chase = ahead > AIMotorcycle.CHASE_FROM_M && ahead < AIMotorcycle.CHASE_TO_M;
            this.currentSpeed = chase ? Math.min(this.baseSpeed * 1.28, 54) : this.baseSpeed;
            this.packLateralOffset = 0;
        } else if (playerPosition) {
            const dx = this.bikeGroup.position.x - playerPosition.x;
            const dz = this.bikeGroup.position.z - playerPosition.z;
            const distanceToPlayer = Math.sqrt(dx * dx + dz * dz);
            
            // More aggressive pursuit when close to player
            if (distanceToPlayer < 30 && distanceToPlayer > 10) {
                this.currentSpeed = Math.min(this.baseSpeed * 1.28, 54);
            } else if (distanceToPlayer < 10) {
                this.currentSpeed = Math.min(this.baseSpeed * 1.35, 56);
                // Never a pass that would swing across a roadworks single lane
                const works = world && this.environment.roadworks;
                if (!works || !works.siteAhead(route.fromUnits(myProgress), this.direction, AIMotorcycle.PASS_M + 20)) this.overtaking = true;
            } else {
                this.currentSpeed = this.baseSpeed;
                this.packLateralOffset = 0;
            }
        } else {
            this.currentSpeed = this.baseSpeed;
            this.packLateralOffset = 0;
        }
        
        if (world) {
            // A rider the player rode into slows hard for a moment and cannot be hit again until it has ridden clear
            if (this.ghostS > 0) this.ghostS = Math.max(0, this.ghostS - deltaTime);
            if (this.shakenS > 0) {
                this.shakenS = Math.max(0, this.shakenS - deltaTime);
                this.shakeT = (this.shakeT || 0) + deltaTime;
                this.currentSpeed = Math.min(this.currentSpeed, this.baseSpeed * CONTACT.crash.slowTo);
            }
            this.stepNudge(deltaTime);
        }

        // A rider in a bay of the leg's start gives way to the player coming along the road (it stands until the player
        // has gone by: its pull-out crosses the player's line)
        if (world && this.givesWay(route, playerPosition, deltaTime)) this.currentSpeed = 0;
        // A world rider eases toward what the pack asks, no faster than it can brake for the bends ahead
        if (world) this.currentSpeed = laneSpeed(route, this, previousSpeed, this.currentSpeed, this.drive || LANE_DRIVE.bike, deltaTime);

        this.setBrakes(brakesOn(this, this.currentSpeed, deltaTime));
        
        if (this.overtaking && world) {
            // A world pass runs over PASS_M of road, not a fixed time: at hairpin speed a timed swing crossed 2 m in a few metres
            this.overtakeProgress = Math.min(1, this.overtakeProgress + distanceToMove / AIMotorcycle.PASS_M);
            if (this.overtakeProgress >= 1) {
                this.overtaking = false;
                this.overtakeProgress = 0;
            }
        } else if (this.overtaking) {
            this.overtakeProgress = Math.min(1, this.overtakeProgress + deltaTime * 0.8);
            this.leanAngle = Math.sin(this.overtakeProgress * Math.PI) * 0.2;
            
            // Move to side during overtake
            const overtakeLaneOffset = Math.sin(this.overtakeProgress * Math.PI) * 2;
            
            if (this.overtakeProgress >= 1) {
                this.overtaking = false;
                this.overtakeProgress = 0;
                this.leanAngle = 0;
            }
        }
        
        this.segmentProgress += segmentsToMove * this.direction;
        // A rider of the group moves across the road by the metres it rode (CrewGroup.advance)
        if (this.ride) CrewGroup.advance(this.ride, distanceToMove);
        
        while (this.segmentProgress >= 1) {
            this.segmentProgress -= 1;
            this.currentSegment += 1;
        }
        
        while (this.segmentProgress < 0) {
            this.segmentProgress += 1;
            this.currentSegment -= 1;
        }
        
        // A rider that runs out of rendered road has finished the leg: park
        // it out of sight at the end (it still counts as ahead of the player)
        const range = legSegmentRange(this.environment);
        if (this.currentSegment >= range.end) {
            this.currentSegment = range.end;
            this.segmentProgress = 0;
            this.show(false);
        } else this.show(true);
        
        this.updatePosition();
        this.stepBody(deltaTime);
        this.takeModel(playerPosition);
    }

    // A rider of a world's group is a real bike (.agent/system/group.md, "The riders as real bikes"): each step the
    // rules decide its speed and its offset from its lane line as before (they move a plan by them), and a Vehicle
    // (`body`) is ridden at that speed toward that offset by a LanePilot; the rider's place along its line and its speed
    // are then the body's, so the rules go on from where it really is. The model is drawn where the body is, pitched on the ground under both tyres, leaned as the physics leans it, its wheels turned at its speed and a
    // foot down when it stands. The body is put back on the plan when the plan jumps (a restart, a bay) or it falls: a
    // rider of the crew does not fall (rule 8)
    static get BODY() {
        return Object.freeze({
            // The seconds of the rules' change of speed the body is asked for ahead (LanePilot's throttle and brake
            // are a share of the speed asked for past the bike's own)
            leadS: 1,
            // The seconds over which the change of a step that reached the speed the rules head for is eased before
            // the body is asked for it
            rateS: 0.3,
            // A body further than this from its plan is put back on it (m)
            snapM: 6,
            // In a stopping place the model goes from the road's ground to the place's over this either side of the
            // carriageway's edge (m)
            placeEdgeM: 0.6,
            // s for the model to turn from the body's heading to the plan's while it stands (a rider walks the bike
            // round into its spot in a stopping place)
            turnS: 1.5
        });
    }

    // Whether a rider still in its bay at the leg's start (LegStart.pullOut, the first GIVE_WAY.shareMost of its run)
    // waits for the player: a player moving faster than movingMs on the road from behindM behind the bay's start to
    // aheadM past the end of its run (its speed read from its last positions), or a player in front of it within nearM
    // (on guttannen-grimsel the player rode into a crew bike pulling out across its line, 2.4 s after moving off)
    static get GIVE_WAY() { return Object.freeze({ shareMost: 0.6, movingMs: 1, behindM: 45, aheadM: 4, nearM: 7 }); }

    givesWay(route, playerPosition, dt) {
        const bay = this.bay, was = this.playerWas || (this.playerWas = { x: NaN, z: NaN });
        const moving = playerPosition && Number.isFinite(was.x) && dt > 0 ? Math.hypot(playerPosition.x - was.x, playerPosition.z - was.z) / dt : 0;
        if (playerPosition) { was.x = playerPosition.x; was.z = playerPosition.z; }
        if (!bay || !playerPosition || !route.project) return false;
        const rule = AIMotorcycle.GIVE_WAY, s = route.fromUnits(this.currentSegment + this.segmentProgress);
        if ((s - bay.s0) / bay.runM > rule.shareMost) return false;
        const g = this.bikeGroup.position, yaw = this.bikeGroup.rotation.y;
        const dx = playerPosition.x - g.x, dz = playerPosition.z - g.z;
        if (Math.hypot(dx, dz) < rule.nearM && dx * Math.sin(yaw) + dz * Math.cos(yaw) > 0) return true;
        if (moving < rule.movingMs) return false;
        const p = route.project(playerPosition.x, playerPosition.z, null, this.giveSample || (this.giveSample = {}));
        if (!(p && p.index >= 0)) return false;
        return p.s > bay.s0 - rule.behindM && p.s < bay.s0 + bay.runM + rule.aheadM;
    }

    stepBody(deltaTime) {
        const route = this.environment.route;
        if (!Traffic.realRiders || !this.ride || !route.laneCurve || typeof Vehicle === 'undefined' || typeof LanePilot === 'undefined') return;
        const rule = AIMotorcycle.BODY, g = this.bikeGroup, dir = this.direction;
        const u = this.currentSegment + this.segmentProgress;
        const plan = this.plan || (this.plan = { x: 0, y: 0, z: 0, yaw: 0, line: {}, order: { speed: 0, offset: 0, stopAt: undefined, dt: 0 }, out: {} });
        plan.x = g.position.x; plan.y = g.position.y; plan.z = g.position.z; plan.yaw = g.rotation.y;
        // The plan's offset from its lane line, square to the line, + to the rider's left (LanePilot's)
        const line = route.laneCurve(u, dir, 0, 0, plan.line);
        const off = ((plan.x - line.x) * Math.cos(line.heading) - (plan.z - line.z) * Math.sin(line.heading)) * dir;
        let body = this.body;
        if (!body) {
            // (THREE draws each object's uuid from Math.random: a body built in the ride drew thousands, which moved
            // every later draw of the world's and made the same seed ride differently. Its own stream draws them)
            const random = Math.random;
            Math.random = AIMotorcycle.bodyDraws || (AIMotorcycle.bodyDraws = groupStream(0x5eed));
            try { body = this.body = new Vehicle(new THREE.Scene(), null, this.character, this.model, { model: false, crew: true }); } finally { Math.random = random; }
            body.environment = this.environment;
            // (the hairpin assist's line capture would steer it toward the road's own line, against the pilot)
            body.assistLevel = 'off';
            this.pilot = new LanePilot(LanePilot.lane(route, dir));
            this.bodyResets = -1;
        }
        const far = Math.hypot(body.position.x - plan.x, body.position.z - plan.z) > rule.snapM;
        if (far || body.crashed || this.bodyDirection !== dir) this.putBody(line, u, far ? 'far' : body.crashed ? body.crashCause || 'crashed' : 'start');
        // A speed set from outside since the last step (a restart, a proof) is the body's too
        else if (Number.isFinite(this.syncedSpeed) && Math.abs(this.speedWas - this.syncedSpeed) > 0.01) body.speed = this.speedWas;
        const pilot = this.pilot, order = plan.order;
        const stands = this.currentSpeed < 0.05;
        // The rules asked for this speed and moved the plan by it; the body rides at it, toward the plan's offset, and
        // stops on the plan's spot when the plan stands
        // (and how fast that offset changes along the line: a pass's swing, a move into a stopping place)
        const along = Math.abs(u - (Number.isFinite(plan.u) ? plan.u : u)) * line.metres;
        order.offsetRate = along > 1e-3 && Number.isFinite(plan.off) ? Math.max(-1, Math.min(1, (off - plan.off) / along)) : 0;
        plan.u = u;
        plan.off = off;
        order.offset = off;
        order.dt = deltaTime;
        order.bends = true;
        order.stopAt = stands ? u * dir : undefined;
        order.stopBrake = undefined;
        // A light or what stands ahead in its lane (stopM, metres of ride: Traffic.holdForRoadworks): it plans to stop
        // short of it as the rules do (laneSpeed: 0.3 m short, at drive.plan)
        const hold = this.planM !== undefined ? this.planM : this.stopM;
        if (!stands && hold !== undefined && hold < Infinity) {
            // (on its spot in a stopping place, not short of it: the pilot stops a few tenths short of where it is told,
            // and a rider that stood 0.7 m short of its slot never arrived, CrewGroup.going)
            const at = route.fromUnits(u) + dir * Math.max(0, hold - (this.ride.state === 'toWait' ? 0 : 0.3));
            order.stopAt = route.toUnits(at) * dir;
            order.stopBrake = (this.drive || LANE_DRIVE.bike).plan;
        }
        // The rules changed the speed by a step's worth of their acceleration or braking: the body is asked for
        // `leadS` of that change, so it gathers speed and brakes as hard as the rules do
        const change = this.currentSpeed - (Number.isFinite(this.speedWas) ? this.speedWas : this.currentSpeed);
        // (a step that reached the speed the rules head for is eased over rateS: its change is the last of the way
        // there, not a rate, and asked for as one it put the order metres a second either side of the body's speed each
        // step, so the throttle shut and opened twice a second. A change at the rules' own acceleration or braking is
        // their rate, asked for at once)
        const rate = change / Math.max(1e-6, deltaTime);
        if (!this.laneReached || !Number.isFinite(this.bodyRate)) this.reachedRate = 0;
        else this.reachedRate += (rate - this.reachedRate) * Math.min(1, deltaTime / rule.rateS);
        this.bodyRate = this.laneReached ? this.reachedRate : rate;
        order.speed = stands ? 0 : Math.max(0, this.currentSpeed + this.bodyRate * rule.leadS);
        pilot.drive(body, order, plan.out);
        const before = body.speed;
        body.update(deltaTime, plan.out.steer, plan.out.throttle, plan.out.brake, 0);
        // A rider of the group brakes no harder than the rules' hard braking (GROUP.brakeMs, drive.brake): the bike's
        // full brake is harder
        const most = (this.drive || LANE_DRIVE.bike).brake * deltaTime;
        if (before - body.speed > most) body.speed = before - most;
        // It gathers speed no faster than the rules ask (the throttle that holds the pace is a share of the speed
        // asked for ahead, so it would run past it), and never past its most (CrewGroup: a share of its pace), down a
        // grade with the throttle shut too
        const top = Math.min(this.ride.own ? this.baseSpeed * this.ride.own.most : Infinity, before + Math.max(0, change));
        if (body.speed > top && body.speed > before) body.speed = Math.max(before, top);
        if (body.crashed) {
            this.putBody(line, u, body.crashCause || body.crashWhy || 'crashed');
        } else {
            // The rules go on from where the body is and how fast it goes: its place along its lane line and its speed
            // are the rider's (the plan's offset and state stay the rules')
            pilot.locate(body);
            // (never past where what stands ahead holds it, holdS: a body that ran a little past its place in a queue
            // stands at that place. Put back where the rules' plan stood, a body ahead of the plan stood still and held
            // the plan still for good. A light's line is not held so: a bike that could not stop at it at its braking
            // has run it, and goes on through as on amber, Roadworks.stopDistance)
            const past = Number.isFinite(this.lightS) && this.roadworksHold !== null && this.roadworksHold !== undefined && (route.fromUnits(pilot.t * dir) - this.lightS) * dir > 0;
            if (past) this.roadworksCommit = this.roadworksHold;
            const ran = Number.isFinite(this.holdS) && !past ? Math.min(pilot.t, route.toUnits(this.holdS) * dir) : pilot.t;
            const at = Math.max(0, ran * dir);
            this.currentSegment = Math.floor(at);
            this.segmentProgress = at - this.currentSegment;
            this.currentSpeed = body.speed;
        }
        this.syncedSpeed = this.currentSpeed;
        this.drawBody(deltaTime, stands);
    }

    // The body on the plan: where the plan is, its heading, its speed and upright
    putBody(line, u, why) {
        const body = this.body, g = this.bikeGroup;
        // (the last few reasons, for the proofs: 'start', 'far' or the crash's cause)
        const log = this.bodyLog || (this.bodyLog = []);
        if (log.length < 12) log.push({ why, s: Math.round(this.environment.route.fromUnits(u)), speed: Math.round(body.speed * 10) / 10, plan: Math.round(this.currentSpeed * 10) / 10, state: this.ride ? this.ride.state : null });
        body.reset();
        body.position.set(g.position.x, line.y, g.position.z);
        // (heading as the plan does: a bay's heading at a leg's start)
        body.yawAngle = g.rotation.y;
        body.speed = this.currentSpeed;
        body.environment = this.environment;
        body.findNearestRoadSegment();
        body.updateMesh();
        this.pilot = new LanePilot(LanePilot.lane(this.environment.route, this.direction));
        this.pilot.reset(u * this.direction);
        this.bodyDirection = this.direction;
        this.bodyRate = NaN;
        this.bodyResets++;
    }

    // The model takes the body's pose: its place and height on the ground, its heading, its pitch on the ground and its
    // lean, its wheels at its speed and the rider's lean; standing, a foot down
    drawBody(deltaTime, stands) {
        const body = this.body, g = this.bikeGroup, b = body.group;
        g.rotation.order = 'YXZ';
        g.position.copy(b.position);
        // Standing on its spot, the model turns to the plan's heading (a stopping place's spot is turned)
        this.turnShare = Math.max(0, Math.min(1, (this.turnShare || 0) + (stands ? 1 : -1) * deltaTime / AIMotorcycle.BODY.turnS));
        const turn = Math.atan2(Math.sin(this.plan.yaw - b.rotation.y), Math.cos(this.plan.yaw - b.rotation.y));
        g.rotation.y = b.rotation.y + turn * this.turnShare * this.turnShare * (3 - 2 * this.turnShare);
        // In a stopping place it stands on the place's ground (WorldPlaces), level, as the plan has it: eased over as
        // it moves across, as the plan's height is (updateLanePosition)
        const ride = this.ride;
        // (from the carriageway's edge, over PLACE_EDGE_M across it: the place's ground is not the road's)
        const q = body.projection;
        // (and in a bay of the leg's start, which stands on the stop's own ground: LegStart)
        const placed = (ride && Number.isFinite(ride.at.y) && ride.at.off !== 0 && (ride.state === 'toWait' || ride.state === 'wait' || ride.state === 'out')) || !!this.bay;
        const into = placed && q.index >= 0
            ? Math.max(0, Math.min(1, (Math.abs(q.lateral) - q.width / 2 + AIMotorcycle.BODY.placeEdgeM) / (2 * AIMotorcycle.BODY.placeEdgeM))) : 0;
        g.position.y += (this.plan.y - g.position.y) * into;
        g.rotation.x = b.rotation.x * (1 - into);
        // (upright on a side slope, as the player's is: Vehicle.groundPose)
        g.rotation.z = body.leanAngle + this.shake();
        this.leanAngle = body.leanAngle;
        this.wheelSpin = (this.wheelSpin || 0) + body.speed / 0.3 * deltaTime;
        this.rearWheel.rotation.x = this.wheelSpin;
        this.frontWheel.rotation.x = this.wheelSpin;
        this.leanRider();
        // The foot down at a stop is the player's own rule (Vehicle.updateFooting), on the body's ground
        const foot = this.footing || (this.footing = Object.create(this));
        Object.assign(foot, {
            group: g, speed: body.speed, footDown: body.footDown, crashed: false, isJumping: false, isWheelie: false,
            currentDeltaTime: deltaTime, worldPhysics: body.worldPhysics, groundTilt: (body.groundTilt || 0) * (1 - into), landBob: 0, placeShare: into
        });
        if (!foot.footGroundY || foot.footGroundY === Vehicle.prototype.footGroundY) {
            foot.footGroundY = (x, z) => {
                const y = this.body.footGroundY(x, z);
                return foot.placeShare > 0 ? y + (this.plan.y - y) * foot.placeShare : y;
            };
            foot.standsOnGround = () => this.body.standsOnGround();
            foot.footUnder = Vehicle.prototype.footUnder;
        }
        Vehicle.prototype.updateFooting.call(foot);
    }

    // Drawn or not, faded where the page has the fades (js/world/modelfade.js)
    show(on) {
        if (typeof ModelFade !== 'undefined') ModelFade.show(this.bikeGroup, on);
        else this.bikeGroup.visible = on;
    }

    // A model whose files came after the bike set off (BikeModels.crew) is put on when the player cannot see the
    // change: the bike is hidden, or further off than UNSEEN_M. A bike that stays in sight takes it after
    // SEEN_WAIT_FRAMES
    takeModel(playerPosition) {
        if (!this.modelWaiting) return;
        const at = this.bikeGroup.position;
        const far = playerPosition && Math.hypot(at.x - playerPosition.x, at.z - playerPosition.z) > AIMotorcycle.UNSEEN_M;
        this.modelWaitFrames = (this.modelWaitFrames || 0) + 1;
        if (this.bikeGroup.visible && !far && this.modelWaitFrames <= AIMotorcycle.SEEN_WAIT_FRAMES) return;
        this.modelWaitFrames = 0;
        const swap = this.modelWaiting, old = [...this.bikeGroup.children];
        this.modelWaiting = null;
        swap();
        if (typeof ModelFade === 'undefined' || !this.bikeGroup.visible || this.bikeGroup.children.includes(old[0])) return;
        // (the plain bike goes over to the model: kept in its place, though taken off, until none of it is drawn)
        for (const part of this.bikeGroup.children) ModelFade.appear(part);
        for (const part of old) {
            this.bikeGroup.add(part);
            ModelFade.leave(part, () => { this.bikeGroup.remove(part); disposeGroupResources(part); });
        }
    }
    
    setBrakes(on) {
        this.isBraking = on;
        Vehicle.lightTail(this.brakeLight.material, on);
    }

    checkCollision(playerPosition) {
        const dx = this.bikeGroup.position.x - playerPosition.x;
        const dy = this.bikeGroup.position.y - playerPosition.y;
        const dz = this.bikeGroup.position.z - playerPosition.z;
        const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        return distance < 0.8;
    }
    
    remove() {
        this.scene.remove(this.bikeGroup);
        disposeGroupResources(this.bikeGroup);
    }
}

// Free GPU resources for a removed vehicle - every Car/AIMotorcycle builds
// dozens of unique geometries and materials, and Traffic.reset() rebuilds the
// whole fleet, so removal without disposal leaks WebGL buffers. What all cars of a kind draw stays (`userData.shared`,
// js/carmodels.js): disposed with the last car in sight, its shaders were built again for the next one, in mid-ride
function disposeGroupResources(group) {
    if (!group) return;
    group.traverse(obj => {
        if (obj.geometry && !obj.geometry.userData.shared) {
            obj.geometry.dispose();
        }
        const materials = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
        materials.forEach(material => {
            if (material.userData && material.userData.shared) return;
            Object.values(material).forEach(value => {
                if (value && value.isTexture) {
                    value.dispose();
                }
            });
            material.dispose();
        });
    });
}

// The rider's headlight beam (Traffic.inBeam, Traffic.stepDip, Game): `main` with a clear road and `dipped` with a
// vehicle in front, each the metres ahead the light is aimed at the road, its reach in metres and its share of the
// headlight's strength
Traffic.BEAM = Object.freeze({
    rangeM: 110, nearM: 3, sideM: 3.5, spread: 0.18, dipS: 0.3, holdS: 1, riseS: 0.7,
    main: Object.freeze({ aimM: 48, reachM: 150, gain: 1.15 }),
    dipped: Object.freeze({ aimM: 20, reachM: 70, gain: 0.75 })
});
