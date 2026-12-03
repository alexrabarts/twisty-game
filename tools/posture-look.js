// A world-look script (tools/terrain-check.mjs world-look --script tools/posture-look.js): pictures of the rider's
// posture (Vehicle.POSTURE, .agent/system/handling.md "The rider's posture") on a few detailed bikes. Each bike stands
// on a straight at `window.postureLook.at` (900 m) with its owner on it, the game's own bike hidden, and its posture
// shares set: as built, pulling hard, tucked at speed and braking hard. Pictures from behind and above (as the chase
// camera sees it) and from the side. `window.postureLook` may set {at, bikes}.
const opts = window.postureLook || {};
const env = game.environment, player = game.vehicle;
const pictures = {}, said = { shots: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.setCameraView('near');
await placeAt(env.startS + (opts.at || 900));
twistyDev.autopilot({ speed: 0 });
twistyDev.step(1);
env.streamer.pump(Infinity);
player.group.visible = false;
const bikes = opts.bikes || ['bike13_panigale', 'bike07_mt09', 'bike10_tiger900'];
await BikeModels.preload(bikes);
const states = {
    rest: {},
    pull: { pull: 1 },
    tuck: { tuck: 1, pull: 0.3 },
    brace: { brace: 1 }
};
for (const id of bikes) {
    const owner = CHARACTERS.find(c => c.bikes.includes(id));
    const v = new Vehicle(game.scene, null, owner, id);
    for (let k = 0; k < 50 && !v.modelled; k++) await new Promise(r => setTimeout(r, 100));
    v.position.copy(player.position);
    v.yawAngle = player.yawAngle;
    v.speed = 40;
    v.environment = env;
    for (const [name, shares] of Object.entries(states)) {
        v.posture = Object.assign(Vehicle.postureState(), shares);
        v.postureDue = false;
        v.currentDeltaTime = 1 / 60;
        v.leanAngle = 0;
        v.updateMesh();
        v.group.position.copy(player.group.position);
        v.group.rotation.y = player.yawAngle;
        v.group.updateMatrixWorld(true);
        const h = player.yawAngle, s = Math.sin(h), c = Math.cos(h);
        const p = v.group.position;
        const cam = game.camera;
        // Behind and above, as the chase camera
        cam.position.set(p.x - s * 3.4, p.y + 1.9, p.z - c * 3.4);
        cam.lookAt(p.x + s * 0.6, p.y + 1.0, p.z + c * 0.6);
        cam.updateMatrixWorld(true);
        game.graphics.render(game.scene, cam);
        grab(`${id}-${name}-chase`);
        // From the bike's left, level with the rider
        cam.position.set(p.x + c * 2.6, p.y + 1.1, p.z - s * 2.6);
        cam.lookAt(p.x, p.y + 0.95, p.z);
        cam.updateMatrixWorld(true);
        game.graphics.render(game.scene, cam);
        grab(`${id}-${name}-side`);
        said.shots.push({ id, name, pitch: Math.round((v.posturePitch || 0) * 1000) / 1000, spine: Math.round(((v.riderSpec.torsoLean || 0) + v.rider.rotation.x) * 1000) / 1000 });
    }
    game.scene.remove(v.group);
}
player.group.visible = true;
return { said, pictures };
