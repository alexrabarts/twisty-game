// A world-look script (tools/terrain-check.mjs world-look --script tools/zfight-look.js --gpu): z-fighting, seen in the
// drawn frame. Two surfaces the depth buffer cannot order take turns from pixel to pixel, and the turns change when the
// camera moves by a hair. So each pose is drawn three times: twice as it is (the noise of the frame: the effects, the
// water, the wind), then with the camera moved 0.2 mm to the right and 0.2 mm ahead. A pixel fights where either moved
// frame differs from the first by more than `tone` in a channel and the two frames as they were agree.
// The geometry's own check (tests/unit/world-structures.test.js, coplanar pairs) cannot see a polygon offset, the
// paving drawn in the shader or the depth buffer's real steps; this sees what the player sees.
// `window.zfightLook` may set {every: 250 (metres between poses), tone: 40, shift: 0.0002, cell: 32, worst: 3 (pictures)}
// It returns said.rows (a pose each: s, pixels that fight, their share of the frame, the cells holding most of them) and
// said.fighting (the share over the whole ride); the worst poses' frames with the fighting pixels in red are pictures.
const opts = window.zfightLook || {};
const every = opts.every || 250, tone = opts.tone || 40, shift = opts.shift || 0.0002, cell = opts.cell || 32, keep = opts.worst || 3;
const env = game.environment, route = env.route;
const canvas = game.graphics.renderer.domElement;
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(canvas)) el.style.visibility = 'hidden'; });
game.worldLinger = false;

const flat = document.createElement('canvas');
const context = flat.getContext('2d', { willReadFrequently: true });
// The frame as it was just drawn, as pixels
const read = () => {
    flat.width = canvas.width; flat.height = canvas.height;
    context.drawImage(canvas, 0, 0);
    return context.getImageData(0, 0, flat.width, flat.height).data;
};
const draw = () => { game.camera.updateMatrixWorld(true); game.graphics.render(game.scene, game.camera); return read(); };
const differs = (a, b, i) => Math.abs(a[i] - b[i]) > tone || Math.abs(a[i + 1] - b[i + 1]) > tone || Math.abs(a[i + 2] - b[i + 2]) > tone;

const rows = [], worst = [];
const from = env.startS + 40, to = env.endS - 40;
let fighting = 0, pixels = 0;
for (let s = from; s < to; s += every) {
    await placeAt(s);
    game.worldCamera.reset(game.vehicle.yawAngle);
    twistyDev.step(30, { render: false });
    twistyDev.step(1, { render: true });
    const a = draw();
    const noise = draw();
    const home = game.camera.position.clone();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(game.camera.quaternion);
    const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(game.camera.quaternion);
    game.camera.position.copy(home).addScaledVector(right, shift);
    const b = draw();
    game.camera.position.copy(home).addScaledVector(ahead, shift);
    const c = draw();
    game.camera.position.copy(home);
    const w = flat.width, h = flat.height;
    const cells = new Map();
    const mask = new Uint8Array(w * h);
    let count = 0;
    for (let i = 0, p = 0; i < a.length; i += 4, p++) {
        if (differs(a, noise, i)) continue;
        if (!differs(a, b, i) && !differs(a, c, i)) continue;
        mask[p] = 1;
        count++;
        const key = `${Math.floor((p % w) / cell)},${Math.floor(p / w / cell)}`;
        cells.set(key, (cells.get(key) || 0) + 1);
    }
    const top = [...cells].sort((x, y) => y[1] - x[1]).slice(0, 4).map(([key, n]) => ({ cell: key, n }));
    rows.push({ s: Math.round(s), fights: count, share: Math.round(count / (w * h) * 1e6) / 1e6, top });
    fighting += count;
    pixels += w * h;
    worst.push({ s: Math.round(s), count, mask, frame: a, w, h });
    worst.sort((x, y) => y.count - x.count);
    worst.length = Math.min(worst.length, keep);
}

// The worst poses with the fighting pixels in red
const pictures = {};
for (const pose of worst) {
    if (!pose.count) continue;
    const out = document.createElement('canvas');
    out.width = pose.w; out.height = pose.h;
    const g = out.getContext('2d');
    const image = g.createImageData(pose.w, pose.h);
    for (let p = 0, i = 0; p < pose.w * pose.h; p++, i += 4) {
        const hit = pose.mask[p];
        image.data[i] = hit ? 255 : pose.frame[i] * 0.6;
        image.data[i + 1] = hit ? 0 : pose.frame[i + 1] * 0.6;
        image.data[i + 2] = hit ? 0 : pose.frame[i + 2] * 0.6;
        image.data[i + 3] = 255;
    }
    g.putImageData(image, 0, 0);
    pictures[`zfight-s${pose.s}`] = out.toDataURL('image/png');
}
return { said: { rows, poses: rows.length, fighting: Math.round(fighting / Math.max(1, pixels) * 1e6) / 1e6, tone, shift }, pictures };
