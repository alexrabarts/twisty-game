// The traffic coach (CarModels kind `coach`, assets/cars/coach.glb) in a world ride, for world-look: the far and the
// near chase with the coach ahead in the bike's lane, the far chase with one coming the other way, then close views
// round it with a camera of the probe's own (front three quarter, side, rear three quarter, a wheel, the windows from
// near) and the far level from beyond CarModels.LAYOUT.coach.farM; the pictures go into --out:
//   node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/coach-look.js --out <dir>
// COACH_S (in the page: window.COACH_S) picks the place on the ride; COACH_COLOR its paint.
const env = game.environment, v = game.vehicle;
const s0 = window.COACH_S || (env.startS || 0) + 900;
const pictures = {};
await CarModels.preload();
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
const snap = (name) => {
    game.graphics.render(game.scene, game.camera);
    pictures[name] = game.renderer.domElement.toDataURL('image/png');
};
// Where the bike stands at s, and its heading
const frameAt = async (s) => {
    await placeAt(s);
    return { p: v.position.clone(), yaw: v.yawAngle };
};
// A coach on the road, built as the traffic builds a car and then dressed as a coach
Car.prototype.style = 'coach';
const car = new Car(game.scene, null, { direction: 1, speed: 0, startSegment: 0, lane: 'right', color: window.COACH_COLOR || 0xededeb });
delete Car.prototype.style;
car.style = 'coach';
if (!car.modelled) await CarModels.dress(car);
if (car.kind !== 'coach') return { error: `the car was dressed as ${car.kind}` };
const group = car.carGroup;
// Stands the coach at a frame, `side` metres to the frame's left, facing along it (or back at it)
let frame = null;
const stand = (f, side = 0, back = false) => {
    frame = { p: f.p.clone(), yaw: f.yaw + (back ? Math.PI : 0) };
    const left = new THREE.Vector3(Math.cos(f.yaw), 0, -Math.sin(f.yaw));
    frame.p.addScaledVector(left, side);
    group.position.set(frame.p.x, frame.p.y + 0.32, frame.p.z);
    group.rotation.set(0, frame.yaw, 0);
    group.updateMatrixWorld(true);
};
// A point in the coach's frame (+z its front, +x its left, y up from the road)
const at = (x, y, z) => {
    const c = Math.cos(frame.yaw), sn = Math.sin(frame.yaw);
    return new THREE.Vector3(frame.p.x + x * c + z * sn, frame.p.y + y, frame.p.z - x * sn + z * c);
};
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

// In the bike's lane, 25 m and 14 m ahead; then coming the other way, 35 m ahead in the other lane
const ahead = await frameAt(s0 + 25);
stand(ahead);
await settle(s0, 'far');
snap('chase-far');
stand(await frameAt(s0 + 14));
await settle(s0, 'near');
snap('chase-near');
stand(await frameAt(s0 + 35), 3.4, true);
await settle(s0, 'far');
snap('oncoming-far');

// Close round it, the bike moved on out of the frame
stand(await frameAt(s0 + 40));
await settle(s0 + 120, 'near');
look('front3q', [-6.5, 2.4, 11.5], [0, 1.7, 0.5], 45);
look('side', [-14, 1.8, 0], [0, 1.8, 0], 50);
look('rear3q', [5.5, 2.6, -11.5], [0, 1.7, -0.5], 45);
look('front', [-1.2, 1.9, 13.5], [0, 1.9, 4], 35);
look('wheel', [-3.2, 0.9, -1.2], [-1.1, 0.6, -3.1], 35);
look('windows', [-3.6, 2.4, 1.5], [0, 2.3, -0.5], 50);
// The far level: past farM the LOD draws the far file
look('far-level', [-14, 6, 150], [0, 1.8, 0], 12);
return { pictures, kind: car.kind, s: s0, children: group.children.length };
