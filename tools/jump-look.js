// A world-look script (tools/terrain-check.mjs world-look --script tools/jump-look.js): pictures of a jump off the
// ground (Vehicle.AIR, .agent/system/handling.md "Off the ground"). The bike is put `lat` m to the `side` of the ride at
// `s`, turned `turn` rad off the ride's heading toward that side, at `speed` m/s, and ridden straight on with the
// throttle holding that speed (in the air `air` of the throttle). Pictures: the chase camera and a camera that stands
// beside the flight's line, each `every` s from the take-off to the landing and `after` s past it.
// `window.jumpLook` sets {s or at, side, lat, turn, speed, air, every, after, view, aside, rider}.
if (!window.twistyDev) { await new Promise((ok, no) => { const t = document.createElement('script'); t.src = 'tools/autopilot.js'; t.onload = ok; t.onerror = no; document.head.appendChild(t); }); }
const o = Object.assign({ s: 900, side: 1, lat: 12, turn: 0, speed: 24, air: 0, every: 0.15, after: 0.6, view: 'near', aside: 20 }, window.jumpLook || {});
const env = game.environment;
// (`rider`: a rider of CHARACTERS on their first bike, built as Game builds the player's: the page's own rider else)
if (o.rider && typeof CHARACTERS !== 'undefined') {
    const character = CHARACTERS.find(c => c.id === o.rider);
    if (character) {
        const old = game.vehicle;
        if (old.group && old.group.parent) old.group.parent.remove(old.group);
        const bike = Array.isArray(character.bikes) && character.bikes.length ? character.bikes[0] : undefined;
        game.vehicle = new Vehicle(game.scene, null, character, bike, {});
        game.vehicle.environment = env;
        if (game.weatherSystem) game.vehicle.setWeatherSystem(game.weatherSystem);
    }
}
const v = game.vehicle;
const pictures = {}, said = { frames: [], option: o };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.setCameraView(o.view);
game.worldLinger = false;
game.worldCrash = null;
game.worldSinceRestartS = Infinity;
// (`at`: a ride distance from the ride's own start, as the proofs read it; else `s` past the leg's start)
const at = Number.isFinite(o.at) ? o.at : env.startS + o.s;
await placeAt(at);
const p = env.route.sample(at, {});
v.position.set(p.x + Math.cos(p.heading) * o.lat * o.side, p.y, p.z - Math.sin(p.heading) * o.lat * o.side);
v.yawAngle = p.heading + o.side * o.turn;
v.findNearestRoadSegment();
if (v.groundContact) v.groundContact.on = false;
v.speed = o.speed;
v.leanAngle = 0;
// Straight on: no steer, the throttle holds the speed on the ground and is `air` in the air
const input = game.input;
input.getSteeringInput = () => 0;
input.getThrottleInput = () => (v.isJumping ? o.air : v.speed < o.speed ? 1 : 0);
input.getBrakeInput = () => 0;
input.getWheelieInput = () => 0;
game.worldCamera.reset(v.yawAngle);
env.streamer.pump(Infinity);
twistyDev.step(1);

const side = (cam, at) => {
    // Beside the flight's line, square to the heading, a little back and up
    const h = v.yawAngle, s = Math.sin(h), c = Math.cos(h);
    const x = at.x + c * o.aside - s * 4, z = at.z - s * o.aside - c * 4;
    // (over the land there, which on a hillside stands higher than the flight)
    cam.position.set(x, Math.max(at.y, v.surfaceAt(x, z, 25)) + 3, z);
    cam.lookAt(v.position.x, v.position.y + 1, v.position.z);
    cam.updateMatrixWorld(true);
};
let off = null, landed = null, t = 0, next = 0;
const ticks = 60 * 12;
for (let i = 0; i < ticks; i++) {
    twistyDev.step(1, { render: true });
    if (v.crashed && landed === null) landed = { t, crash: v.crashCause };
    if (v.isJumping && !off) { off = { x: v.position.x, y: v.position.y, z: v.position.z, t: 0, speed: v.speed }; t = 0; next = 0; }
    if (!off) continue;
    t += 1 / 60;
    if (!v.isJumping && !landed) landed = { t, crash: v.crashed ? v.crashCause : null, landing: v.lastLanding };
    if (t + 1e-9 >= next) {
        const name = t.toFixed(2);
        game.graphics.render(game.scene, game.camera);
        grab(`jump-chase-${name}`);
        const cam = game.camera, keep = { p: cam.position.clone(), q: cam.quaternion.clone() };
        side(cam, { x: off.x + Math.sin(v.yawAngle) * o.speed * 0.6, y: off.y, z: off.z + Math.cos(v.yawAngle) * o.speed * 0.6 });
        game.graphics.render(game.scene, cam);
        grab(`jump-side-${name}`);
        cam.position.copy(keep.p);
        cam.quaternion.copy(keep.q);
        cam.updateMatrixWorld(true);
        said.frames.push({ t: +name, air: v.isJumping, high: +(v.position.y - off.y).toFixed(2), pitchDeg: Math.round(v.group.rotation.x * 180 / Math.PI), camY: +(game.camera.position.y - v.position.y).toFixed(2) });
        next += o.every;
    }
    if (landed && t > landed.t + o.after) break;
}
said.off = off;
said.landed = landed;
return { said, pictures };
