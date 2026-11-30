// A world-look script (tools/terrain-check.mjs world-look --script tools/ghost-look.js): pictures of a ghost
// (js/world/ghost.js) ahead of the player in the stage's first hairpin, from the far and the near chase camera. The
// ghost rides a trace made here along the right lane at 9 m/s, leaning into the bend, so the pictures need no ride of
// their own. `window.ghostLook` may set {hairpin: <index>, aheadM: [..]}: the hairpin and how far ahead the ghost is.
const opts = window.ghostLook || {};
const env = game.environment, route = env.route;
const pictures = {}, said = { shots: [] };
const grab = name => { pictures[name] = game.graphics.renderer.domElement.toDataURL('image/png'); };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
const pins = route.hairpins().filter(h => h.apex > env.startS + 200 && h.apex < env.endS - 200);
if (!pins.length) return { said: { error: 'no hairpin in this stage' } };
const pin = pins[opts.hairpin || 0];
const speed = 9, g = 9.81, s0 = pin.apex - 160, s1 = pin.apex + 120;
const rec = new GhostTrace.Recorder({ boardId: game.worldBoardId(), rider: CHARACTERS[1] ? CHARACTERS[1].id : '', bike: '' });
const p = {};
for (let ms = 0; ; ms += 1000 / 60) {
    const s = s0 + speed * ms / 1000;
    if (s > s1) {
        rec.finish(ms, rec.last, { timeMs: Math.round(ms), gates: [] });
        break;
    }
    route.sample(s, p);
    const lane = Route.keepRight(1) * p.width / 4;
    const kappa = route.curvatureAt(s, 8);
    rec.step(ms, { x: p.x + Math.cos(p.heading) * lane, y: env.ground.groundY(p.x + Math.cos(p.heading) * lane, p.z - Math.sin(p.heading) * lane, null), z: p.z - Math.sin(p.heading) * lane, yaw: p.heading, pitch: 0, roll: (opts.flip ? -1 : 1) * Math.atan(speed * speed * kappa / g) });
}
const trace = GhostTrace.quantised(rec.trace);
const ghost = new GhostRider(game.scene, trace, { label: 'GHOST 4:12.345' });
// (the far bike file and the light rider: in when the crew was dressed; wait for the ghost's own dress a while)
for (let k = 0; k < 60 && !ghost.dressed; k++) await new Promise(r => setTimeout(r, 100));
const at = s => (s - s0) / speed * 1000;
for (const ahead of opts.aheadM || [18, 35]) {
    for (const mode of ['far', 'near']) {
        game.setCameraView(mode);
        await placeAt(pin.apex - ahead);
        game.worldCamera.reset(game.vehicle.yawAngle);
        twistyDev.step(30, { render: false });
        ghost.update(at(pin.apex), game.vehicle.position);
        twistyDev.step(1, { render: true });
        ghost.update(at(pin.apex), game.vehicle.position);
        twistyDev.step(1, { render: true });
        grab(`ghost-hairpin-${ahead}m-${mode}`);
        said.shots.push({ ahead, mode, visible: ghost.group.visible, at: ghost.group.position.toArray().map(v => Math.round(v * 10) / 10) });
    }
}
let triangles = 0;
ghost.group.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
said.triangles = triangles;
said.dressed = !!ghost.dressed;
said.hairpin = { apex: Math.round(pin.apex), sign: pin.sign };
said.traceBytes = GhostTrace.pack(trace).length;
ghost.dispose();
return { said, pictures };
