// A world-look script (tools/terrain-check.mjs world-look --script tools/traffic-look.js): pictures of a world's traffic
// for the critic rounds (Traffic.KINDS, .agent/system/world.md, "How much traffic, and of which kinds").
// - busy-*: one of each kind coming toward the bike, 30 m apart, driven for a few seconds by the traffic's own rules,
//   from the far and the near chase camera and from a rider's eye at the roadside;
// - hairpin-*: a coach in one of its wide zones (Traffic.wideZones) taking the whole road, with the bike waiting before
//   the bend, from the chase camera and from above the bend.
// window.trafficLook may set {busyS, zone (index into the coach's zones)}.
//   node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/traffic-look.js --out <dir>
const opts = window.trafficLook || {};
const env = game.environment, route = env.route, v = game.vehicle, traffic = game.traffic;
const pictures = {}, said = { shots: [] };
if (typeof CarModels !== 'undefined') await CarModels.preload();
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const grab = (name) => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.renderer.domElement.toDataURL('image/png');
    said.shots.push(name);
};
const Car = traffic.cars[0].constructor;
const clear = () => {
    traffic.cars.forEach(car => car.remove());
    traffic.cars = [];
    traffic.spawns = null;
};
const add = (kind, s, direction = -1, speed = 7, paint = 0) => {
    const u = route.toUnits(s);
    const spec = Traffic.KINDS[kind];
    const car = new Car(game.scene, env, { direction, speed, startSegment: Math.floor(u), kind, color: spec.colours[paint % spec.colours.length], roofColor: spec.colours[paint % spec.colours.length] });
    car.segmentProgress = u - Math.floor(u);
    car.kindLine = Traffic.lineFor(route, kind, direction);
    car.updatePosition();
    traffic.cars.push(car);
    return car;
};
const settle = async (s, mode, frames = 60) => {
    game.setCameraView(mode);
    await placeAt(s);
    game.worldCamera.reset(v.yawAngle);
    twistyDev.autopilot({ speed: 0 });
    for (let i = 0; i < frames; i++) twistyDev.step(1);
    env.streamer.pump(Infinity);
    twistyDev.step(1, { render: true });
};
// A camera of the probe's own from `from` toward `to` ({x, y, z}); the game's camera is put back after (twistyDev.viewPose
// hides the traffic, so it is not used)
const aim = (name, from, to, fov = 45) => {
    const cam = game.camera, keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    cam.position.set(from.x, from.y, from.z);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.lookAt(to.x, to.y, to.z);
    cam.updateMatrixWorld();
    grab(name);
    cam.position.copy(keep.p);
    cam.quaternion.copy(keep.q);
    cam.fov = keep.fov;
    cam.updateProjectionMatrix();
};
// A place on the road at s, `side` metres to the ride's left, `up` over the road
const roadAt = (s, side = 0, up = 0) => {
    const p = route.sample(s, {});
    return { x: p.x + Math.cos(p.heading) * side, y: p.y + up, z: p.z - Math.sin(p.heading) * side };
};

// Busy: one of each kind coming down toward the bike
const busyS = opts.busyS || env.startS + 1200;
clear();
const kinds = ['hatchback', 'sports', 'van', 'hatchback', 'camper', 'coach'];
kinds.forEach((kind, i) => add(kind, busyS + 70 + i * 30, -1, 7, [5, 0, 2, 6, 1, 0][i]));
await settle(busyS, 'far', 120);
grab('busy-chase-far');
await settle(busyS + 20, 'near', 30);
grab('busy-chase-near');
aim('busy-roadside', roadAt(busyS + 40, -6.5, 1.6), roadAt(busyS + 110, 1.5, 1.2), 40);
said.busy = { s: Math.round(busyS), cars: traffic.cars.map(car => ({ kind: car.vehicleKind, s: Math.round(route.fromUnits(car.currentSegment + car.segmentProgress)) })) };

// A coach across a hairpin, the bike waiting below it
const zones = Traffic.wideZones(route, 'coach', -1) || [];
const zone = zones[opts.zone !== undefined ? opts.zone : Math.floor(zones.length / 2)];
if (zone) {
    clear();
    const coach = add('coach', (zone.s0 + zone.s1) / 2 + 4, -1, 4);
    await settle(zone.s0 - 30, 'far', 40);
    grab('hairpin-chase-far');
    // From above the bend and from the bike's place, aimed at where the coach stands
    const c = coach.carGroup.position;
    aim('hairpin-above', { x: c.x + 14, y: c.y + 24, z: c.z + 14 }, c, 55);
    aim('hairpin-rider-eye', { x: v.position.x, y: v.position.y + 1.6, z: v.position.z }, { x: c.x, y: c.y + 1.5, z: c.z }, 40);
    said.hairpin = { zone: { s0: Math.round(zone.s0), s1: Math.round(zone.s1) }, zones: zones.length, coachS: Math.round(route.fromUnits(coach.currentSegment + coach.segmentProgress)), lateral: +coach.laneSample.lateral.toFixed(2) };
}
return { said, pictures };
