// The camper (CarModels kind `camper`, assets/cars/camper.glb) on a world's road, for world-look: one ahead of
// the bike in its lane as the far and near chase cameras see it, one coming the other way, one drawn from the far file
// 85 m ahead, then close views round
// the one ahead with a camera of the probe's own (front and rear three quarter, side on each side, the cab through
// its screen, the door and step, the roof from above), and the far file from 60 m. Pictures go into --out:
//   node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/camper-look.js --out <dir>
// TWISTY_CAMPER_S sets where along the ride (m; by default 1 500 m in).
const env = game.environment, route = env.route, v = game.vehicle;
const s0 = (env.startS || 0) + (Number(window.TWISTY_CAMPER_S) || 1500);
const pictures = {};
const snap = (name) => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.renderer.domElement.toDataURL('image/png');
};
const settle = async (s, mode) => {
    game.worldLinger = false;
    game.setCameraView(mode);
    await placeAt(s);
    document.querySelectorAll('#finishBanner').forEach(el => el.remove());
    game.worldCamera.reset(v.yawAngle);
    twistyDev.autopilot({ speed: 0 });
    for (let i = 0; i < 90; i++) twistyDev.step(1);
    env.streamer.pump(Infinity);
    twistyDev.step(1, { render: true });
};
// A camper standing at s in its lane, going the ride's way (1) or against it (-1)
const campers = [];
await CarModels.preload();
const camper = async (s, direction) => {
    Car.prototype.style = 'camper';
    let car;
    try {
        car = new Car(game.scene, env, { direction, speed: 0, startSegment: Math.floor(route.toUnits(s)), lane: direction === 1 ? 'left' : 'right', color: CarModels.PAINTS.camper[0] });
    } finally {
        delete Car.prototype.style;
    }
    car.style = 'camper';
    car.segmentProgress = route.toUnits(s) % 1;
    car.updatePosition();
    car.speed = car.currentSpeed = 0;
    const done = car.modelled || await CarModels.dress(car);
    campers.push(car);
    return { car, done };
};
await settle(s0, 'far');
const ahead = await camper(s0 + 14, 1);
const oncoming = await camper(s0 + 42, -1);
// and one further up the lane, past CarModels.LAYOUT.camper.farM from the far chase camera: its far file
const distant = await camper(s0 + 85, 1);
for (let i = 0; i < 10; i++) twistyDev.step(1);
for (const c of campers) c.updatePosition();
twistyDev.step(1, { render: true });
snap('chase-far');
game.setCameraView('near');
game.worldCamera.reset(v.yawAngle);
for (let i = 0; i < 30; i++) twistyDev.step(1);
for (const c of campers) c.updatePosition();
twistyDev.step(1, { render: true });
snap('chase-near');

// Close round the one ahead, in its own frame (+z its front)
const g = ahead.car.carGroup;
g.updateMatrixWorld(true);
const at = (x, y, z) => new THREE.Vector3(x, y - 0.32, z).applyMatrix4(g.matrixWorld);
const look = (name, eye, target, fov = 40) => {
    const cam = game.camera, keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    cam.position.copy(at(...eye));
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.lookAt(at(...target));
    cam.updateMatrixWorld();
    snap(name);
    cam.position.copy(keep.p);
    cam.quaternion.copy(keep.q);
    cam.fov = keep.fov;
    cam.updateProjectionMatrix();
};
look('front3q', [-4.6, 2.2, 8.2], [0, 1.3, 0.6]);
look('side-left', [9.5, 1.6, 0], [0, 1.4, 0]);
look('side-right', [-9.5, 1.6, 0], [0, 1.4, 0]);
look('rear3q', [4.2, 2.4, -8.6], [0, 1.3, -1.0]);
look('cab', [-1.9, 1.75, 5.6], [0.1, 1.3, 1.6], 35);
look('door', [-3.6, 1.4, 1.2], [-1.15, 1.2, 0.0], 40);
look('above', [5.5, 7.5, -6.5], [0, 1.5, -0.6], 40);
// Finishes of the paint to compare (window.TWISTY_CAMPER_PAINTS: [{ color, roughness, metalness }]), each seen
// front three quarter and from the left, named paint<N>-<view>
const paints = window.TWISTY_CAMPER_PAINTS || [];
const paint = ahead.car.body.material, kept = { color: paint.color.getHex(), roughness: paint.roughness, metalness: paint.metalness };
paints.forEach((p, n) => {
    if (p.color !== undefined) paint.color.setHex(p.color);
    if (p.roughness !== undefined) paint.roughness = p.roughness;
    if (p.metalness !== undefined) paint.metalness = p.metalness;
    look(`paint${n}-front3q`, [-4.6, 2.2, 8.2], [0, 1.3, 0.6]);
    look(`paint${n}-side-left`, [9.5, 1.6, 0], [0, 1.4, 0]);
});
paint.color.setHex(kept.color);
Object.assign(paint, { roughness: kept.roughness, metalness: kept.metalness });
const stats = { triangles: 0, meshes: 0, materials: new Set() };
g.traverse(o => { if (o.isMesh) { stats.meshes++; stats.triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; stats.materials.add(o.material.name); } });
return { pictures, s: s0, dressed: [ahead.done, oncoming.done, distant.done], triangles: stats.triangles, meshes: stats.meshes, materials: [...stats.materials] };
