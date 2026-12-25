// The front page's view (js/garage.js, Garage.backdrop): the lookout over Airolo at sunset, all round from 1.6 m over
// the car park, as one equirect picture. A script for world-look, run on a machine with a graphics card:
//
//   node tools/terrain-check.mjs world-look --world lookout-andermatt --gpu --desk --script tools/garage-backdrop.js --out <dir>
//
// then copy <dir>/lookout.webp and <dir>/lookout-small.webp to assets/garage/. The light is kept linear, divided by
// Garage.LIGHT, so that the menu's own tone map draws it once, as it draws the bike.
const LIGHT = 3, FACE = 2048, wait = ms => new Promise(r => setTimeout(r, ms));
if (typeof twistyDev === 'undefined') await new Promise((ok, no) => { const e = document.createElement('script'); e.src = 'tools/autopilot.js'; e.onload = ok; e.onerror = no; document.head.append(e); });
game.quality.fix(Quality.LEVELS.length - 1);
game.worldLinger = false;
const env = game.environment, g = game.graphics, renderer = g.renderer, at = game.vehicle.position.clone();
if (env.streamer) env.streamer.tileLodM = [1400, 3500];
for (let i = 0; i < 90; i++) { twistyDev.step(1, { render: i % 20 === 0 }); await wait(60); }

// The place without the ride: no player, no group, no parked vehicles
game.vehicle.group.visible = false;
game.traffic.reset();
game.traffic.update = () => {};
// (a parked group's bikes too: each is the parent of its `rider`)
game.scene.traverse(o => { if (o.name === 'world-parked') o.visible = false; if (o.name === 'rider' && o.parent) o.parent.visible = false; });
game.setTimeOfDay('sunset');
// (nearer the fence than the bay, clear of its painted line)
const out = { from: at.toArray() };
const step = window.garageStep || [0, 0];
const camera = new THREE.PerspectiveCamera(90, 1, 0.1, game.camera.far);
const ground = env.ground.tileHeight(at.x + step[0], at.z + step[1]) ?? at.y;
camera.position.set(at.x + step[0], ground + 1.6, at.z + step[1]);
// What stands near the eye cannot be in the picture: laid flat on the ground it leans over from where the menu's camera
// looks. The fence is left out, its shadow stays, and js/garage.js builds it again from its runs (`rail`, copied to
// Garage.RAIL: each run's two ends from the eye and its foot, m). The bin's vertices go under the ground
const bin = { x: camera.position.x + 8 * Math.cos(0.09), z: camera.position.z + 8 * Math.sin(0.09) }, v = new THREE.Vector3();
out.hidden = 0;
out.rail = [];
out.near = {};
game.scene.updateMatrixWorld(true);
game.scene.traverse((o) => {
    const place = o.isMesh && !o.isInstancedMesh && o.geometry.getAttribute('position');
    if (!place || place.isInterleavedBufferAttribute) return;
    if (o.name === 'stop-props') {
        v.fromBufferAttribute(place, 0).applyMatrix4(o.matrixWorld);
        if (Math.hypot(v.x - camera.position.x, v.z - camera.position.z) > 150) return;
        // (a box is 30 vertices, StopScene.propsGeometry: corners 0 1 2, 0 2 3, 5 4 7, 5 7 6, ...; the lower rails are the runs)
        const at = i => new THREE.Vector3().fromBufferAttribute(place, i).applyMatrix4(o.matrixWorld);
        for (let i = 0; i + 29 < place.count; i += 30) {
            const p0 = at(i), p1 = at(i + 1), p5 = at(i + 6), p4 = at(i + 7);
            const foot = p0.y - ground, along = p4.clone().sub(p0);
            if (along.length() < 0.3) continue;
            const mid = p0.clone().add(p5).multiplyScalar(0.5), half = along.multiplyScalar(0.5);
            out.rail.push([mid.x - half.x - camera.position.x, mid.z - half.z - camera.position.z, mid.x + half.x - camera.position.x, mid.z + half.z - camera.position.z, foot].map(n => +n.toFixed(2)));
        }
        o.material = o.material.clone();
        o.material.colorWrite = o.material.depthWrite = false;
        return;
    }
    for (let i = 0; i < place.count; i++) {
        v.fromBufferAttribute(place, i).applyMatrix4(o.matrixWorld);
        const far = Math.hypot(v.x - camera.position.x, v.z - camera.position.z);
        if (far < 40 && v.y > ground + 0.4 && o.visible) out.near[`${o.parent && o.parent.name}/${o.name}`] = Math.min(out.near[`${o.parent && o.parent.name}/${o.name}`] ?? 99, +far.toFixed(1));
        if (Math.hypot(v.x - bin.x, v.z - bin.z) > 1.6 || v.y < ground + 0.08 || v.y > ground + 1.4) continue;
        v.y = ground - 2;
        o.worldToLocal(v);
        place.setXYZ(i, v.x, v.y, v.z);
        place.needsUpdate = true;
        out.hidden++;
    }
});
out.sun = game.directionalLight.position.clone().sub(game.directionalLight.target.position).normalize().toArray();

const target = new THREE.WebGLRenderTarget(FACE, FACE, { type: THREE.FloatType, samples: 4 });
const faces = () => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map((d) => {
    camera.up.set(0, d[1] ? 0 : 1, d[1] ? -d[1] : 0);
    camera.lookAt(camera.position.x + d[0], camera.position.y + d[1], camera.position.z + d[2]);
    camera.updateMatrixWorld();
    g.dressAdded(game.scene);
    if (g.onRender) g.onRender(camera);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(game.scene, camera);
    const data = new Float32Array(FACE * FACE * 4);
    renderer.readRenderTargetPixels(target, 0, 0, FACE, FACE, data);
    renderer.setRenderTarget(null);
    return { data, m: camera.matrixWorldInverse.elements.slice() };
});
g.render(game.scene, camera);
faces();
await wait(500);
const sides = faces();
const encode = v => { const c = Math.max(0, Math.min(1, v / LIGHT)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055); };
const picture = (width) => {
    const height = width / 2, canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d'), image = context.createImageData(width, height), o = image.data;
    for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        // (three's equirect: u from atan2(z, x))
        const lon = ((i + 0.5) / width - 0.5) * 2 * Math.PI, lat = (0.5 - (j + 0.5) / height) * Math.PI;
        const x = Math.cos(lat) * Math.cos(lon), y = Math.sin(lat), z = Math.cos(lat) * Math.sin(lon);
        const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
        const { data, m } = sides[ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : (z > 0 ? 4 : 5)];
        const depth = -(m[2] * x + m[6] * y + m[10] * z);
        const sx = Math.min(FACE - 1.001, Math.max(0, ((m[0] * x + m[4] * y + m[8] * z) / depth + 1) / 2 * FACE - 0.5));
        const sy = Math.min(FACE - 1.001, Math.max(0, ((m[1] * x + m[5] * y + m[9] * z) / depth + 1) / 2 * FACE - 0.5));
        const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, q = (y0 * FACE + x0) * 4, t = (j * width + i) * 4;
        const c = [0, 1, 2].map(n => (data[q + n] * (1 - fx) + data[q + 4 + n] * fx) * (1 - fy) + (data[q + FACE * 4 + n] * (1 - fx) + data[q + FACE * 4 + 4 + n] * fx) * fy);
        // The low sun turns the asphalt maroon, and it fills half the page: most of its colour goes, none of its light
        const grey = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], fade = 0.75 * Math.max(0, Math.min(1, (-lat - 0.12) / 0.1));
        for (let n = 0; n < 3; n++) o[t + n] = encode(c[n] + (grey * [1.06, 0.98, 1][n] - c[n]) * fade);
        o[t + 3] = 255;
    }
    context.putImageData(image, 0, 0);
    return canvas;
};
const large = picture(4096), small = document.createElement('canvas');
small.width = 2048;
small.height = 1024;
small.getContext('2d').drawImage(large, 0, 0, 2048, 1024);
return { ...out, pictures: { lookout: large.toDataURL('image/webp', 0.82), 'lookout-small': small.toDataURL('image/webp', 0.78) } };
