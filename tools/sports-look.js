// The traffic sports car on a world road, for world-look: the bike stopped behind it in the near and the far chase,
// the car drawn at its far level 60 m ahead, and close views round it from the roadside. The car is a Car of the game
// dressed with CarModels (its body named by `window.sportsLook.kind`, default 'sports'; `paint` its colour):
//   node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/sports-look.js --out <dir>
const opts = Object.assign({ kind: 'sports', paint: 0xb3121c, s: 2600 }, window.sportsLook || {});
const env = game.environment, v = game.vehicle;
const pictures = {}, said = {};
await CarModels.preload();
const car = new Car(game.scene, null, { color: opts.paint });
car.style = opts.kind;
said.dressed = (await CarModels.dress(car)) === true && car.kind === opts.kind;
// Stand the car on the road `ahead` metres past the bike, facing the way the ride goes
const stand = (ahead) => {
    const p = env.route.sample(opts.s + ahead, {});
    car.carGroup.position.set(p.x, env.ground.groundY(p.x, p.z, null) + CarModels.HUB, p.z);
    car.carGroup.rotation.set(0, p.heading, 0);
    car.carGroup.updateMatrixWorld(true);
    return p;
};
const settle = async (mode) => {
    game.worldLinger = false;
    game.setCameraView(mode);
    await placeAt(opts.s);
    document.querySelectorAll('#finishBanner').forEach(el => el.remove());
    game.worldCamera.reset(v.yawAngle);
    twistyDev.autopilot({ speed: 0 });
    for (let i = 0; i < 90; i++) twistyDev.step(1);
    env.streamer.pump(Infinity);
    twistyDev.step(1, { render: true });
};
const snap = (name) => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.renderer.domElement.toDataURL('image/png');
};
const look = (name, eye, target, fov = 40) => {
    const cam = game.camera, keep = { p: cam.position.clone(), q: cam.quaternion.clone(), fov: cam.fov };
    const g = car.carGroup, at = (q) => g.localToWorld(new THREE.Vector3(...q));
    cam.position.copy(at(eye));
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.lookAt(at(target));
    cam.updateMatrixWorld();
    snap(name);
    cam.position.copy(keep.p);
    cam.quaternion.copy(keep.q);
    cam.fov = keep.fov;
    cam.updateProjectionMatrix();
};
// Hide the ride's own traffic, so the car stands alone
const traffic = game.traffic || {};
const hideTraffic = () => [...(traffic.cars || []).filter(c => c !== car).map(c => c.carGroup), ...(traffic.motorcycles || []).map(m => m.bikeGroup)].filter(Boolean).forEach(o => { o.visible = false; });
await settle('near');
hideTraffic();
stand(9);
snap('chase-near-9m');
await settle('far');
hideTraffic();
stand(16);
snap('chase-far-16m');
stand(60);
snap('chase-far-60m');
const lods = [];
car.carGroup.traverse(o => { if (o.isLOD) lods.push(o.getCurrentLevel()); });
said.levelAt60m = lods;
stand(30);
snap('chase-far-30m');
// Round it from close by (the bike's own place still 30 m behind)
look('rear3q', [-2.8, 1.6, -5.2], [0, 0.4, 0]);
look('front3q', [3.0, 1.4, 5.4], [0, 0.4, 0]);
look('side', [6.5, 0.9, 0], [0, 0.3, 0]);
look('cabin', [1.6, 1.15, -0.4], [-0.1, 0.3, 0.1], 45);
look('wheel', [1.9, 0.3, 2.3], [0.8, 0, 1.35], 30);
look('tail', [-0.8, 0.5, -3.4], [0, 0.1, -2.1], 40);
return { pictures, said };
