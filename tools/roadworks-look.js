// A roadworks prop in a world ride, for world-look: the owner's view (the bike stopped behind it in the far chase,
// as at Tremola km 2.2), the near chase, and close views round it with a camera of the probe's own (rear three
// quarter, side, front three quarter, the cab through its glass, the tracks, from above); the pictures go into --out:
//   node tools/terrain-check.mjs world-look --world tremola --gpu --script tools/roadworks-look.js --out <dir>
// `--query rwkind=van` looks at the works van instead (its nose toward -z: the cab through the screen and the door
// glass, the rear doors, the roof); `rwkind=van,toilet,cabin` at each in turn, the owner's views at the first
const kinds = (new URLSearchParams(location.search).get('rwkind') || 'digger').split(',');
const env = game.environment, v = game.vehicle, works = env.roadworks;
const pictures = {};
const elements = {};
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
const VIEWS = {
    digger: {
        rear3q: [[2.6, 2.3, -4.2], [0, 1.0, 0]], side: [[5.2, 1.6, 0], [0, 1.1, 0]], front3q: [[-2.8, 2.2, 4.6], [0, 1.0, 0.2]],
        cab: [[-1.6, 1.9, -1.4], [-0.1, 1.5, -0.3], 35], tracks: [[2.2, 0.7, -2.4], [0.5, 0.3, 0], 35], above: [[3.5, 6.5, -6.5], [0, 0.8, 0], 35]
    },
    van: {
        rear3q: [[3.0, 2.2, 6.0], [0, 1.0, 0]], side: [[6.5, 1.6, 0], [0, 1.0, 0]], front3q: [[-3.4, 2.0, -5.6], [0, 1.0, -0.4]],
        cab: [[-1.2, 1.7, -3.4], [0.1, 1.05, -0.4], 35], door: [[2.6, 1.5, -0.6], [0, 1.0, -0.35], 35],
        tail: [[0.6, 1.4, 4.2], [0, 0.95, 1.9], 38], above: [[3.5, 6.0, 5.5], [0, 1.2, 0], 35]
    },
    toilet: { front3q: [[-1.8, 1.8, -3.2], [0, 1.15, 0]], rear3q: [[2.2, 1.9, 2.8], [0, 1.15, 0]], door: [[-0.3, 1.4, -2.0], [0, 1.1, -0.55], 40] },
    cabin: { side3q: [[4.2, 2.0, -3.6], [0, 1.1, 0]], end3q: [[-3.4, 2.0, 4.4], [0, 1.1, 0]], window: [[2.2, 1.5, 0.2], [0.7, 1.4, 0.6], 40] }
};
for (const [n, kind] of kinds.entries()) {
    const all = (works.elements || []).filter(e => e.kind === kind);
    if (!all.length) { elements[kind] = null; continue; }
    // The one nearest km 2.2 (the owner's)
    const e = all.slice().sort((a, b) => Math.abs(a.s - 2200) - Math.abs(b.s - 2200))[0];
    elements[kind] = { s: +e.s.toFixed(1), x: +e.x.toFixed(1), z: +e.z.toFixed(1), yaw: +e.yaw.toFixed(3), count: all.length };
    // The prop's frame: its foot and yaw
    const at = (x, y, z) => {
        const c = Math.cos(e.yaw), s = Math.sin(e.yaw);
        return new THREE.Vector3(e.x + x * c + z * s, e.y + y, e.z - x * s + z * c);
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
    if (n === 0) {
        // Behind it the way the ride goes, as the owner stopped (about 22 m back)
        const back = e.s - 22;
        await settle(back, 'far');
        snap(`${kind}-owner-far`);
        await settle(back + 12, 'near');
        snap(`${kind}-owner-near`);
    }
    // Close round it, the bike moved on out of the frame: the models drawn at their levels for the probe's camera at
    // the piece (lod0), not for the bike
    await settle(e.s + 60, 'near');
    if (works.placeModels) works.placeModels(e.x, e.z);
    const views = VIEWS[kind] || VIEWS.van;
    for (const [name, [eye, target, fov]] of Object.entries(views)) look(`${kind}-${name}`, eye, target, fov);
    // Each level from the same camera, the levels chosen as for a bike that far off (Roadworks.MODELS[kind].lod)
    if (works.placeModels) {
        const first = Object.values(views)[0];
        for (const [level, off] of [[0, 0], [1, 60], [2, 150]]) {
            works.placeModels(e.x + off, e.z);
            look(`${kind}-lod${level}`, ...first);
        }
        works.placeModels(e.x, e.z);
    }
}
return { pictures, elements };
