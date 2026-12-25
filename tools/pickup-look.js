// A world-look script (tools/terrain-check.mjs world-look --script tools/pickup-look.js): pictures of a crash's
// pick-up (Vehicle.PICKUP, .agent/system/handling.md "The pick-up"). The bike is put down on a straight at
// `window.pickupLook.at` (900 m), crashed in a lowside at 10 m/s, and the game plays the fall, the dip to black, the
// put-down and the pick-up by its own steps. Pictures: from beside the bike on its low side at each part of the
// pick-up, from the near chase camera at three moments, and the ghost of the same ride (GhostRider from the trace
// recorded here) at three moments with the player's bike hidden. `window.pickupLook` may set {at, speed, moments,
// chase, bike (a BIKE_MODELS id: the player's bike is made again on it), ghost (false: no ghost pictures)}.
const opts = window.pickupLook || {};
const env = game.environment;
if (opts.bike && game.vehicle.model !== opts.bike) {
    await BikeModels.preload([opts.bike]);
    const old = game.vehicle;
    // (the rider as one who owns the bike: a bike the rider does not own is not ridden)
    const made = new Vehicle(game.scene, null, { ...game.selectedCharacter, bikes: [opts.bike, ...(game.selectedCharacter.bikes || [])] }, opts.bike, {});
    made.environment = env;
    if (game.weatherSystem) made.setWeatherSystem(game.weatherSystem);
    made.position.copy(old.position);
    made.yawAngle = old.yawAngle;
    game.scene.remove(old.group);
    game.vehicle = made;
}
const v = game.vehicle;
const pictures = {}, said = { shots: [] };
const K = Vehicle.PICKUP;
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.setCameraView('near');
game.worldLinger = false;
game.worldCrash = null;
game.worldSinceRestartS = Infinity;
await placeAt(env.startS + (opts.at || 900));
game.worldCamera.reset(v.yawAngle);
twistyDev.autopilot({ speed: 0 });
twistyDev.step(1);
env.streamer.pump(Infinity);

// The ride as a trace, frame by frame, as Game.stepGhost takes it
const rec = new GhostTrace.Recorder({ boardId: game.worldBoardId(), rider: game.selectedCharacter ? game.selectedCharacter.id : '', bike: '' });
// (the ride clock by the physics' own steps: one frame of the page can run more than one)
const ticks0 = twistyDev.ticks;
let ms = 0, restarts = game.restarts, putMs = null;
const frame = (render = false) => {
    twistyDev.step(1, { render });
    ms = (twistyDev.ticks - ticks0) * 1000 / 60;
    const restarted = game.restarts !== restarts;
    restarts = game.restarts;
    if (restarted) putMs = ms;
    rec.step(ms, game.ghostPose(), restarted, !!v.crashed);
};
rec.step(0, game.ghostPose());

// The crash: a lowside at speed
const speed = opts.speed || 10, sin = Math.sin(v.yawAngle), cos = Math.cos(v.yawAngle);
v.speed = speed;
v.rodeSpeed = speed;
v.rodeYaw = v.yawAngle;
v.velocity.set(sin * speed, 0, cos * speed);
v.leanAngle = 0.6;
v.updateMesh();
v.worldCrash('Lost the front: too much lean for the grip', 'lowside', 'grip');
for (let i = 0; i < 60 * 6 && putMs === null; i++) frame();
said.putDownAfterS = Math.round(ms) / 1000;
said.fadeAtPut = game.pickupFade();

// From beside the bike on its low side, a little back and up, looking at the place between him and the bike
const side = (cam, lay) => {
    const low = lay > 0 ? -1 : 1, h = v.yawAngle, s = Math.sin(h), c = Math.cos(h);
    const lx = c * low, lz = -s * low;
    const mx = v.position.x + lx * 0.9, mz = v.position.z + lz * 0.9, my = v.position.y + 0.8;
    cam.position.set(mx + lx * 3.6 - s * 1.4, my + 0.7, mz + lz * 3.6 - c * 1.4);
    cam.lookAt(mx, my, mz);
    cam.updateMatrixWorld(true);
};
// From behind and a little to the low side, up, closer: the leg-over, the leg against the seat and the tail
const rear = (cam, lay) => {
    const low = lay > 0 ? -1 : 1, h = v.yawAngle, s = Math.sin(h), c = Math.cos(h);
    const lx = c * low, lz = -s * low;
    const mx = v.position.x - s * 0.3, mz = v.position.z - c * 0.3, my = v.position.y + 0.9;
    cam.position.set(mx + lx * 1.3 - s * 2.6, my + 0.9, mz + lz * 1.3 - c * 2.6);
    cam.lookAt(mx, my, mz);
    cam.updateMatrixWorld(true);
};
const lay = v.pickup ? v.pickup.lay : 1;
// (the leg-over: Vehicle.MOUNT.knots)
const moments = opts.moments || [0.45, 1.1, 1.7, 2.2, 2.6, 3.0, 3.4, 3.6, 3.8, 3.95, 4.05, 4.15, 4.25, 4.35, 4.45, 4.6, 4.75, 4.88];
const chase = opts.chase || [0.6, 2.4, 2.9, 3.6, 3.95, 4.15, 4.35];
let t = 0;
const marks = [...new Set([...moments, ...chase])].sort((a, b) => a - b);
for (const mark of marks) {
    while (v.pickup && v.pickup.t < mark - 1e-9) frame();
    if (!v.pickup) break;
    t = v.pickup.t;
    const rider = new THREE.Vector3();
    v.group.updateMatrixWorld(true);
    v.rider.getWorldPosition(rider);
    const name = `${t.toFixed(2)}`;
    // (the camera as the last step left it: the chase camera's; the side view below moves it for one render only)
    if (chase.includes(mark)) {
        game.graphics.render(game.scene, game.camera);
        grab(`pickup-chase-${name}`);
    }
    if (moments.includes(mark)) {
        side(game.camera, lay);
        game.graphics.render(game.scene, game.camera);
        grab(`pickup-side-${name}`);
        if (mark >= K.raise) {
            rear(game.camera, lay);
            game.graphics.render(game.scene, game.camera);
            grab(`pickup-rear-${name}`);
        }
    }
    said.shots.push({ ms: Math.round(ms - putMs), t: Math.round(t * 100) / 100, roll: Math.round(v.group.rotation.z * 100) / 100, speed: v.speed, rider: [rider.x - v.position.x, rider.y - v.position.y, rider.z - v.position.z].map(n => Math.round(n * 100) / 100) });
}
while (v.pickup) frame();
said.pickupS = Math.round((ms - putMs)) / 1000;
said.pickupT = K.T;
for (let i = 0; i < 30; i++) frame();
const trace = GhostTrace.quantised(rec.finish(ms, game.ghostPose(), { timeMs: Math.round(ms), gates: [] }));
said.traceRestarts = GhostTrace.restarts(trace).map(r => ({ ms: r.ms, roll: Math.round(trace.roll[r.i] * 100) / 100 }));

// The ghost of the same ride, at the same moments, with the player's bike out of the picture
// (no label: it would stand over the rider in a picture this close)
if (opts.ghost === false) return { said, pictures };
const ghost = new GhostRider(game.scene, trace);
for (let k = 0; k < 60 && !ghost.dressed; k++) await new Promise(r => setTimeout(r, 100));
said.ghostDressed = !!ghost.dressed;
said.ghostRig = !!ghost.rig;
const shown = v.group.visible;
v.group.visible = false;
for (const at of [1.1, 2.6, 3.7]) {
    ghost.update(putMs + at * 1000, null);
    said.ghost = said.ghost || [];
    said.ghost.push({ at, pickup: GhostRider.pickupAt(trace, putMs + at * 1000, K.T), roll: Math.round(ghost.pose.roll * 100) / 100, putMs: Math.round(putMs) });
    side(game.camera, lay);
    game.graphics.render(game.scene, game.camera);
    grab(`pickup-ghost-${at.toFixed(2)}`);
}
v.group.visible = shown;
ghost.dispose();
return { said, pictures };
