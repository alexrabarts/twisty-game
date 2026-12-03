// A world-look script (tools/terrain-check.mjs world-look --world lookout-andermatt --gpu --script tools/pull-out-look.js
// --out <dir>): a strip of pictures of the crew pulling out of the bays at a leg's start (LegStart.pullTrack), from a
// fixed camera behind and above the row. The player holds the throttle with the bars straight; the crew moves off as the
// group does. `window.pullLook` may set {frames: 16, everyS: 0.4, backM: 16, upM: 6, sideM: 9, holdS: 1}
const opts = Object.assign({ frames: 16, everyS: 0.4, backM: 16, upM: 6, sideM: 9, holdS: 1 }, window.pullLook || {});
const env = game.environment, pose = typeof LegStart !== 'undefined' ? LegStart.pose(env) : null;
if (!pose) return { said: { error: 'this leg does not start in a bay' } };
const pictures = {}, said = { pose: { x: +pose.x.toFixed(1), z: +pose.z.toFixed(1) }, frames: [] };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
const crew = game.traffic ? game.traffic.motorcycles.filter(b => b.bay) : [];
const all = [pose, ...crew.map(b => b.bay)];
const mx = all.reduce((n, b) => n + b.x, 0) / all.length, mz = all.reduce((n, b) => n + b.z, 0) / all.length;
const h = pose.heading, my = env.ground.groundY(mx, mz, null);
const eye = new THREE.Vector3(mx - Math.sin(h) * opts.backM + Math.cos(h) * opts.sideM, my + opts.upM, mz - Math.cos(h) * opts.backM - Math.sin(h) * opts.sideM);
const look = new THREE.Vector3(mx + Math.sin(h) * 8, my + 0.8, mz + Math.cos(h) * 8);
const canvas = game.graphics.renderer.domElement;
const cam = new THREE.PerspectiveCamera(55, canvas.width / canvas.height, 0.2, 8000);
cam.position.copy(eye);
cam.lookAt(look);
cam.updateMatrixWorld(true);
const shoot = (k) => {
    game.graphics.render(game.scene, cam);
    pictures[`pull-${String(k).padStart(2, '0')}`] = canvas.toDataURL('image/png');
    said.frames.push({ k, player: { crashed: !!game.vehicle.crashed, cause: game.vehicle.crashCause || game.vehicle.crashWhy || null, speed: +game.vehicle.speed.toFixed(2), x: +game.vehicle.position.x.toFixed(2), z: +game.vehicle.position.z.toFixed(2) }, crew: crew.map(b => ({ x: +b.bikeGroup.position.x.toFixed(2), z: +b.bikeGroup.position.z.toFixed(2), lean: +(b.leanAngle || 0).toFixed(3), inBay: !!b.bay })) });
};
twistyDev.step(Math.round(opts.holdS * 60), { render: false });
shoot(0);
game.input.keys.KeyW = true;
for (let k = 1; k < opts.frames; k++) {
    twistyDev.step(Math.round(opts.everyS * 60), { render: false });
    shoot(k);
}
game.input.keys.KeyW = false;
return { pictures, said };
