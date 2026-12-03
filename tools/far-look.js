// A world-look script (tools/terrain-check.mjs world-look --script tools/far-look.js): whether the swap from a
// model's detailed level to its far level shows, in the game's own renderer and light (.agent/system/graphics.md, "A
// far level looks like its model"). Beside the ride it stands a village group (every house and shed model of the
// world, at their far level in the far houses' one mesh, Scenery.farHousesMesh, or whole as the window draws them)
// and a tree line (each species at its near, mid and far level), with the window's own houses and trees put out, and
// looks at each from the switch distances, from the sun's side and from the shade side. For each it saves the two
// pictures (`<group>-<d>-<side>-near`, `-far`) and reports the IoU of the two masks (each drawn alone, white on black),
// the mean linear luminance of each in the frame (the game's post chain) and the far one's over the near one's, and
// the texture detail of each (edge energy) and the far one's over the near one's.
// The page's query: `farLookAt=<s>` the place on the ride (by default 300 m in), `farLookD=<d,d>` the house distances
// (100 and 300 m), `farLookTreeD=<d,d>` the trees' (140 and 420 m: TREE_NEAR_M and TREE_MID_M)
const env = game.environment, scenery = env.scenery, route = env.route;
const query = new URLSearchParams(location.search);
const pictures = {}, said = { houses: [], trees: [] };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const renderer = game.graphics.renderer, scene = game.scene, camera = game.camera;
const lo = env.startS + 20;
const s = Number(query.get('farLookAt') || lo + 300);
await placeAt(s);
twistyDev.step(30, { render: false });
const houseD = (query.get('farLookD') || '100,300').split(',').map(Number);
const treeD = (query.get('farLookTreeD') || `${Scenery.TREE_NEAR_M},${Scenery.TREE_MID_M}`).split(',').map(Number);

const linear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const readGl = () => {
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return { w, h, pixels };
};
const grab = name => { pictures[name] = renderer.domElement.toDataURL('image/webp', 0.9); };
const draw = (times = 3) => { for (let k = 0; k < times; k++) game.graphics.render(scene, camera); return readGl(); };
// The subject alone, white on black
const mask = subject => {
    const hidden = [];
    for (const c of scene.children) if (c !== subject && c.visible && !c.isLight) { c.visible = false; hidden.push(c); }
    const saved = { override: scene.overrideMaterial, background: scene.background, fog: scene.fog };
    scene.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    scene.background = new THREE.Color(0, 0, 0);
    scene.fog = null;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    const read = readGl();
    scene.overrideMaterial.dispose();
    Object.assign(scene, { overrideMaterial: saved.override, background: saved.background, fog: saved.fog });
    hidden.forEach(c => { c.visible = true; });
    return read;
};
// IoU of two masks, the mean luminance of each frame over its own mask, and the texture detail of each: its edge
// energy (the mean step in linear luminance from a pixel to the next across and down, over the mean luminance) over
// the pixels both masks cover with their four neighbours, so the outline's own edge is not counted
const measure = (frames, masks) => {
    let inter = 0, union = 0;
    const sum = [0, 0], n = [0, 0];
    const { w, h } = masks[0];
    const both = new Uint8Array(w * h);
    const L = [new Float32Array(w * h), new Float32Array(w * h)];
    for (let i = 0; i < w * h; i++) {
        const a = masks[0].pixels[i * 4] > 127, b = masks[1].pixels[i * 4] > 127;
        if (a && b) { inter++; both[i] = 1; }
        if (a || b) union++;
        [a, b].forEach((m, k) => {
            const p = frames[k].pixels;
            L[k][i] = 0.2126 * linear(p[i * 4]) + 0.7152 * linear(p[i * 4 + 1]) + 0.0722 * linear(p[i * 4 + 2]);
            if (!m) return;
            sum[k] += L[k][i];
            n[k]++;
        });
    }
    const detail = [0, 1].map(k => {
        let step = 0, total = 0;
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            if (!(both[i] && both[i - 1] && both[i + 1] && both[i - w] && both[i + w])) continue;
            step += Math.abs(L[k][i + 1] - L[k][i]) + Math.abs(L[k][i + w] - L[k][i]);
            total += L[k][i];
        }
        return total ? step / total : 0;
    });
    const lum = sum.map((v, k) => (n[k] ? v / n[k] : 0));
    return { iou: union ? +(inter / union).toFixed(3) : 1, near: +lum[0].toFixed(4), far: +lum[1].toFixed(4), lum: lum[0] ? +((lum[1] / lum[0] - 1)).toFixed(3) : null, detailNear: +detail[0].toFixed(3), detailFar: +detail[1].toFixed(3), detail: detail[0] ? +(detail[1] / detail[0]).toFixed(2) : null, pixels: n[0] };
};

// The window's own houses and trees put out, so only the subjects are read
for (const g of [scenery.houseGroup, scenery.forest]) if (g) g.visible = false;

// The place: 70 m off the ride to its right, on the land
const p = route.sample(s, {});
const fx = Math.sin(p.heading), fz = Math.cos(p.heading), rx = fz, rz = -fx;
const at = { x: p.x + rx * 70, z: p.z + rz * 70 };
const landY = (x, z) => env.ground.landY(x, z, p.y);
const models = scenery.models;

// The village group: each model on a ring round the place, turned by its index
const homes = [...models.houses, ...models.sheds];
const village = { near: new THREE.Group(), far: new THREE.Group() };
const list = [];
homes.forEach((home, i) => {
    const a = (i / homes.length) * Math.PI * 2;
    const x = at.x + Math.cos(a) * 30 * (i % 2 ? 1 : 0.6), z = at.z + Math.sin(a) * 30 * (i % 2 ? 1 : 0.6);
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, landY(x, z), z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a * 1.7 + i), new THREE.Vector3(1, 1, 1));
    for (const part of Scenery.houseLevels(home).near) {
        const mesh = new THREE.Mesh(part.geometry, part.material);
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(matrix);
        mesh.castShadow = mesh.receiveShadow = true;
        village.near.add(mesh);
    }
    list.push({ home, matrix });
});
village.far.add(Scenery.farHousesMesh(list));
village.far.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });

// The tree line: each species at each level in a row across the view
const treeLine = { near: new THREE.Group(), mid: new THREE.Group(), far: new THREE.Group() };
models.trees.forEach((tree, i) => {
    const x = at.x + fx * (i - models.trees.length / 2) * 9, z = at.z + fz * (i - models.trees.length / 2) * 9;
    for (const level of ['near', 'mid', 'far']) {
        const parts = (tree.lods && tree.lods[level]) || tree.parts;
        for (const part of parts) {
            const mesh = new THREE.Mesh(part.geometry, part.material);
            mesh.position.set(x, landY(x, z), z);
            mesh.castShadow = mesh.receiveShadow = true;
            treeLine[level].add(mesh);
        }
    }
});

const look = (centre, d, side, height) => {
    // (from across the ride, the sun behind the camera or ahead of it)
    const sun = game.directionalLight.position.clone().sub(game.directionalLight.target.position).setY(0).normalize();
    const dir = side === 'sun' ? sun : sun.clone().negate();
    const eye = new THREE.Vector3(centre.x + dir.x * d, 0, centre.z + dir.z * d);
    eye.y = Math.max(landY(eye.x, eye.z) + 4, centre.y + Math.tan(6 * Math.PI / 180) * d);
    camera.position.copy(eye);
    camera.lookAt(centre.x, centre.y + height / 2, centre.z);
    camera.updateMatrixWorld(true);
};
const run = (name, groups, pairs, distances, height, out) => {
    const box = new THREE.Box3();
    for (const g of Object.values(groups)) box.expandByObject(g);
    const centre = box.getCenter(new THREE.Vector3());
    centre.y = box.min.y;
    for (const [a, b] of pairs) for (const d of distances) for (const side of ['sun', 'shade']) {
        const frames = [], masks = [];
        for (const level of [a, b]) {
            for (const g of Object.values(groups)) scene.remove(g);
            scene.add(groups[level]);
            look(centre, d, side, height);
            frames.push(draw());
            grab(`${name}-${d}-${side}-${level}`);
            masks.push(mask(groups[level]));
        }
        for (const g of Object.values(groups)) scene.remove(g);
        out.push({ pair: `${a}>${b}`, d, side, ...measure(frames, masks) });
    }
};
// (`farLookTone=<k,k>`: the far houses' colours scaled by each k in turn, to find the tone that matches)
const tones = (query.get('farLookTone') || '1').split(',').map(Number);
const farColour = village.far.children[0].geometry.attributes.color, base = farColour.array.slice();
for (const k of tones) {
    for (let i = 0; i < base.length; i++) farColour.array[i] = base[i] * k;
    farColour.needsUpdate = true;
    const out = [];
    run(k === 1 ? 'village' : `village-k${k}`, village, [['near', 'far']], houseD, 10, out);
    said.houses.push(...out.map(r => ({ ...r, pair: k === 1 ? r.pair : `${r.pair} k${k}` })));
}
run('trees', treeLine, [['near', 'mid'], ['mid', 'far']], treeD, 20, said.trees);
for (const g of [scenery.houseGroup, scenery.forest]) if (g) g.visible = true;
said.summary = [...said.houses.map(r => `village ${r.pair} ${r.d} ${r.side} iou ${r.iou} lum ${r.lum} detail ${r.detail}`), ...said.trees.map(r => `trees ${r.pair} ${r.d} ${r.side} iou ${r.iou} lum ${r.lum}`)];
return { pictures, ...said };
