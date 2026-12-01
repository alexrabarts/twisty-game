// A world-look script (tools/terrain-check.mjs world-look --script tools/house-light-look.js): how much darker a
// house's wall is drawn when it faces away from the sun than when it faces it (.agent/system/graphics.md, "A house's
// shaded side"). At each spot of the stage (the start and the middle of each town of the manifest; `&houseLightAt=s,s`
// in the page's query names them) the houses nearest the bike are each looked at square on, `D` m in front of the wall
// that faces the sun most, at its middle height: once in the sun as the stage has it, and once with the sun turned
// half round (its offset's x and z negated), so that the same wall, the same pixels and the same colours face away from
// it. A wall's pixels are those of a patch round its middle whose normal (a normal pass) is the wall's and whose depth
// (a depth pass) is the wall's; their median luminance, linear and as the picture's encoded luma, is the wall's. The
// wall away over the wall in the sun is the ratio (`ratio` linear, `lumaRatio` encoded, as the eye reads the picture);
// a house fails above MAX_LUMA, and the stage when the median is above MAX_MEDIAN (the owner's photos: about 0.51). A wall the sun does not reach where it is
// (a cast shadow: under SUN_MIN of its light from the sun), a patch the turned sun still lights (not the wall) or a
// wall less than half on screen is not read. The land in the
// frame (upward faces within 40 m) is read in the sun for comparison.
// The page's query: `houseLightAblate` puts each light out in turn and reports what it gives each wall;
// `houseLightNear=<n>`, `houseLightFar=<n>`: how many houses at each level a spot reads (3 and 2).
// (a house at 75%: a wall the high day sun reaches at a third of its strength reads 72 to 74% today)
const MAX_LUMA = 0.75, MAX_MEDIAN = 0.6, SUN_MIN = 0.15;
const env = game.environment, data = env.data, scenery = env.scenery;
const query = new URLSearchParams(location.search);
const ablate = query.has('houseLightAblate');
const nearCount = Number(query.get('houseLightNear') || 3), farCount = Number(query.get('houseLightFar') || 2);
const pictures = {}, said = { maxLuma: MAX_LUMA, maxMedian: MAX_MEDIAN, time: game.timeOfDay, sunOffset: null, houses: [], skipped: [], failures: [] };
document.querySelectorAll('body *').forEach(el => { if (el.tagName !== 'CANVAS' && !el.contains(game.graphics.renderer.domElement)) el.style.visibility = 'hidden'; });
game.worldLinger = false;
const renderer = game.graphics.renderer, scene = game.scene, camera = game.camera;
const lo = env.startS + 20, hi = env.endS - 20;
let spots = [];
const asked = query.get('houseLightAt');
if (asked) spots = asked.split(',').map(Number).filter(Number.isFinite).map(s => ({ s, name: `s${Math.round(s)}` }));
else {
    spots.push({ s: lo + 40, name: 'start' });
    for (const t of (data.manifest && data.manifest.towns) || []) {
        const a = Math.max(lo, t.s0), b = Math.min(hi, t.s1);
        if (b - a < 20) continue;
        spots.push({ s: (a + b) / 2, name: t.name.replace(/[^a-z0-9]+/gi, '_') });
    }
}

const linear = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const median = list => { if (!list.length) return null; const s = [...list].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const round = v => v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 1000) / 1000;
const readGl = () => {
    const gl = renderer.getContext();
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return { w, h, pixels };
};
// The frame drawn with one material over everything, the sky left out
const pass = material => {
    const saved = { override: scene.overrideMaterial, background: scene.background, sky: game.graphics.skyMesh ? game.graphics.skyMesh.visible : null };
    scene.overrideMaterial = material;
    scene.background = new THREE.Color(0, 0, 0);
    if (game.graphics.skyMesh) game.graphics.skyMesh.visible = false;
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
    const read = readGl();
    scene.overrideMaterial = saved.override;
    scene.background = saved.background;
    if (game.graphics.skyMesh) game.graphics.skyMesh.visible = saved.sky;
    material.dispose();
    return read;
};
// Each pixel's view normal and its distance along the view
const geometryPass = () => {
    const normals = pass(new THREE.MeshNormalMaterial());
    const depth = pass(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    const n = camera.near, f = camera.far;
    const far = i => {
        const p = depth.pixels;
        const d = (p[i] / 255) * (255 / 256) / (256 ** 3) + (p[i + 1] / 255) * (255 / 256) / (256 ** 2) + (p[i + 2] / 255) * (255 / 256) / 256 + (p[i + 3] / 255) * (255 / 256);
        return (n * f) / (f - d * (f - n));
    };
    // (the houses alone: a pixel is a house's where the houses alone are drawn at the depth of the whole frame, so
    // land or a wall standing over a far house's box is not read as its wall)
    const line = [];
    for (let o = scenery.houseGroup; o; o = o.parent) line.push(o);
    const hidden = [];
    for (const o of line.slice(1)) for (const c of o.children) if (!line.includes(c) && c.visible) { c.visible = false; hidden.push(c); }
    const own = pass(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
    hidden.forEach(c => { c.visible = true; });
    const unpack = (p, i) => (p[i] / 255) * (255 / 256) / (256 ** 3) + (p[i + 1] / 255) * (255 / 256) / (256 ** 2) + (p[i + 2] / 255) * (255 / 256) / 256 + (p[i + 3] / 255) * (255 / 256);
    const house = i => {
        const a = unpack(depth.pixels, i), b = unpack(own.pixels, i);
        return b > 0 && Math.abs(a - b) < 1e-5;
    };
    return { ...normals, far, house };
};
// The pixels of the patch round the frame's middle that are the wall's (its normal, its distance), and the land's
const wallPixels = (geo, wallNormal, d, half) => {
    const { w, h, pixels, far, house } = geo;
    const view = wallNormal.clone().transformDirection(camera.matrixWorldInverse);
    const cx = Math.floor(w / 2), cy = Math.floor(h / 2), r = Math.floor(h * half);
    const keep = [];
    let total = 0;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
        const i = (y * w + x) * 4;
        total++;
        const nx = pixels[i] / 255 * 2 - 1, ny = pixels[i + 1] / 255 * 2 - 1, nz = pixels[i + 2] / 255 * 2 - 1;
        if (nx * view.x + ny * view.y + nz * view.z > 0.97 && Math.abs(far(i) - d) < 1.2 && house(i)) keep.push(i);
    }
    const land = [];
    const up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
        const i = (y * w + x) * 4;
        const nx = pixels[i] / 255 * 2 - 1, ny = pixels[i + 1] / 255 * 2 - 1, nz = pixels[i + 2] / 255 * 2 - 1;
        if (nx * up.x + ny * up.y + nz * up.z > 0.85 && far(i) < 40) land.push(i);
    }
    return { keep, share: keep.length / total, land };
};
const lumaOf = (frame, keep) => {
    const lin = [], enc = [];
    for (const i of keep) {
        const r = frame.pixels[i], g = frame.pixels[i + 1], b = frame.pixels[i + 2];
        lin.push(0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b));
        enc.push((0.299 * r + 0.587 * g + 0.114 * b) / 255);
    }
    return { linear: median(lin), luma: median(enc) };
};
const grab = name => { pictures[name] = renderer.domElement.toDataURL('image/webp', 0.85); };
// (a few draws, so the far shadow cascade, drawn every few draws, follows a turned sun)
const draw = (times = 1) => { for (let k = 0; k < times; k++) game.graphics.render(scene, camera); return readGl(); };

const lights = () => ({
    ambient: game.ambientLight, hemisphere: game.hemisphereLight, sun: game.directionalLight, distant: game.distantLight,
    fill: game.fillLight, rim: game.rimLight
});
const without = keep => {
    const out = {};
    const all = lumaOf(draw(), keep).linear;
    for (const [name, light] of Object.entries(lights())) {
        const was = light.intensity;
        light.intensity = 0;
        out[name] = round(1 - lumaOf(draw(), keep).linear / all);
        light.intensity = was;
    }
    const env0 = scene.environment;
    scene.environment = null;
    out.environment = round(1 - lumaOf(draw(), keep).linear / all);
    scene.environment = env0;
    draw();
    return out;
};
const turnSun = half => {
    const o = game.sunOffset;
    game.sunOffset = half ? { x: -o.x, y: o.y, z: -(o.z || 0) } : o;
    game.updateShadowCamera(game.vehicle.position);
    return o;
};

// The houses drawn now: near ones from the instanced meshes (their model's walls), far ones from the far mesh's list
const homes = new Map([...(scenery.set().houses || []), ...(scenery.set().sheds || [])].map(h => [h.name, h]));
const drawn = () => {
    const list = [];
    const m = new THREE.Matrix4();
    for (const mesh of scenery.houseGroup.children) {
        if (mesh.isInstancedMesh && mesh.name.startsWith('houses:')) {
            const home = homes.get(mesh.name.slice(7));
            if (!home) continue;
            const walls = Scenery.wallsOf(home);
            let top = 0;
            for (const part of home.parts) { if (!part.geometry.boundingBox) part.geometry.computeBoundingBox(); top = Math.max(top, part.geometry.boundingBox.max.y); }
            for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, m);
                list.push({ level: 'near', name: home.name, matrix: m.clone(), walls, low: 0, top });
            }
        } else if (mesh.name === 'houses:far' && mesh.userData.farHouses) {
            for (const f of mesh.userData.farHouses) {
                const b = f.box;
                list.push({ level: 'far', matrix: f.matrix, walls: { x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z }, low: b.min.y, top: b.max.y });
            }
        }
    }
    const seen = new Set();
    return list.filter(e => { const key = `${e.level}:${e.matrix.elements[12].toFixed(2)},${e.matrix.elements[14].toFixed(2)}`; if (seen.has(key)) return false; seen.add(key); return true; });
};
const pose = (wall, d, vfov) => {
    camera.position.set(wall.p.x + wall.n.x * d, wall.p.y, wall.p.z + wall.n.z * d);
    camera.rotation.order = 'YXZ';
    camera.rotation.set(0, Math.atan2(wall.n.x, wall.n.z), 0);
    camera.fov = vfov;
    const size = renderer.getSize(new THREE.Vector2());
    camera.aspect = size.x / size.y;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
};
const levelAt = house => {
    const x = house.matrix.elements[12], z = house.matrix.elements[14];
    const found = drawn().filter(e => Math.abs(e.matrix.elements[12] - x) < 0.01 && Math.abs(e.matrix.elements[14] - z) < 0.01).map(e => e.level);
    return found.includes('near') ? 'near' : found[0] || null;
};
// A house's four walls in the world: middle point, outward normal, width
const wallsOf = house => {
    const { x0, x1, z0, z1 } = house.walls;
    const y = house.low + Math.min(Math.max(0.3 * (house.top - house.low), 2), 4);
    const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
    const rot = new THREE.Matrix3().setFromMatrix4(house.matrix);
    const scale = new THREE.Vector3().setFromMatrixScale(house.matrix).x;
    return [
        { side: '+x', p: [x1, y, zm], n: [1, 0, 0], width: z1 - z0 }, { side: '-x', p: [x0, y, zm], n: [-1, 0, 0], width: z1 - z0 },
        { side: '+z', p: [xm, y, z1], n: [0, 0, 1], width: x1 - x0 }, { side: '-z', p: [xm, y, z0], n: [0, 0, -1], width: x1 - x0 }
    ].map(w => ({ ...w, width: w.width * scale, p: new THREE.Vector3(...w.p).applyMatrix4(house.matrix), n: new THREE.Vector3(...w.n).applyMatrix3(rot).setY(0).normalize() }));
};

// (`houseLightEnv=<k>&houseLightLift=<f>`: for a trial, the houses' materials take the sky's environment map at k and
// their colours times f, over what LandShade.building gives them)
if (query.has('houseLightEnv')) {
    const k = Number(query.get('houseLightEnv'));
    said.envMapIntensity = k;
    const lift = Number(query.get('houseLightLift') || 1);
    said.lift = lift;
    const done = new Set();
    scenery.houseGroup.traverse(o => { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m && !done.has(m) && 'envMapIntensity' in m && m.name !== 'glass') { done.add(m); m.envMapIntensity = k; m.color.multiplyScalar(lift); } }); });
}
for (const spot of spots) {
    const bike = await placeAt(spot.s);
    twistyDev.freeze();
    const traffic = game.traffic || {};
    [game.vehicle.group, ...(traffic.cars || []).map(c => c.carGroup), ...(traffic.motorcycles || []).map(m => m.bikeGroup)].filter(Boolean).forEach(o => { o.visible = false; });
    said.sunOffset = { ...game.sunOffset };
    const l = game.directionalLight;
    const sun = new THREE.Vector3().subVectors(l.position, l.target.position).normalize();
    const all = drawn().map(h => ({ ...h, dist: Math.hypot(h.matrix.elements[12] - bike.x, h.matrix.elements[14] - bike.z) })).sort((a, b) => a.dist - b.dist);
    for (const [level, count, d, vfov] of [['near', nearCount, 12, 40], ['far', farCount, 12, 40]]) {
        let done = 0;
        for (const house of all.filter(h => h.level === level).slice(0, 40)) {
            if (done >= count) break;
            const wall = wallsOf(house).map(w => ({ ...w, sun: w.n.dot(sun) })).sort((a, b) => b.sun - a.sun)[0];
            const tag = `${spot.name}-${level}${done}`;
            // (the camera alone moves: the bike stays where the spot put it, so each house keeps its level)
            pose(wall, d, vfov);
            const drawnAs = levelAt(house);
            if (drawnAs !== level) { said.skipped.push(`${tag}: drawn ${drawnAs} from the camera`); continue; }
            const geo = geometryPass();
            const half = Math.min(0.2, Math.atan(wall.width * 0.17 / d) / (vfov * Math.PI / 180));
            const { keep, share, land } = wallPixels(geo, wall.n, d, half);
            if (share < 0.5) { said.skipped.push(`${tag}: ${Math.round(share * 100)}% of its patch on screen`); continue; }
            const lit = lumaOf(draw(), keep);
            const litFrom = without(keep);
            if (litFrom.sun < SUN_MIN) { said.skipped.push(`${tag}: in a shadow (${litFrom.sun} of its light from the sun)`); continue; }
            const ground = lumaOf(draw(), land);
            grab(`${tag}-lit`);
            // (and a picture from the corner between it and the wall beside it further from the sun, both in view)
            const side = wallsOf(house).filter(w => Math.abs(w.n.dot(wall.n)) < 0.5).sort((a, b) => a.n.dot(sun) - b.n.dot(sun))[0];
            if (side) {
                const n = wall.n.clone().add(side.n).normalize();
                const middle = new THREE.Vector3(house.matrix.elements[12], wall.p.y, house.matrix.elements[14]);
                pose({ p: middle, n }, 24, 45);
                camera.position.y += 3;
                camera.rotation.x = -0.1;
                camera.updateMatrixWorld(true);
                draw();
                grab(`${tag}-corner`);
                pose(wall, d, vfov);
            }
            const saved = turnSun(true);
            const away = lumaOf(draw(8), keep);
            const awayFrom = ablate ? without(keep) : null;
            const sunLight = game.directionalLight.intensity;
            game.directionalLight.intensity = 0;
            const awaySun = 1 - lumaOf(draw(), keep).linear / away.linear;
            game.directionalLight.intensity = sunLight;
            grab(`${tag}-away`);
            game.sunOffset = saved;
            game.updateShadowCamera(game.vehicle.position);
            draw(8);
            // (what the turned sun still reaches is no wall facing away from it: the patch is not the wall)
            if (awaySun > SUN_MIN) { said.skipped.push(`${tag}: the turned sun still gives ${round(awaySun)} of the patch's light`); continue; }
            const ratio = away.linear / lit.linear, lumaRatio = away.luma / lit.luma;
            const row = {
                spot: spot.name, s: Math.round(spot.s), level, name: house.name || null, x: Math.round(house.matrix.elements[12]), z: Math.round(house.matrix.elements[14]),
                sunDot: round(wall.sun), lit: { linear: round(lit.linear), luma: round(lit.luma) }, away: { linear: round(away.linear), luma: round(away.luma) },
                land: { linear: round(ground.linear), luma: round(ground.luma), pixels: land.length },
                ratio: round(ratio), lumaRatio: round(lumaRatio)
            };
            if (ablate) Object.assign(row, { litFrom, awayFrom });
            said.houses.push(row);
            if (lumaRatio > MAX_LUMA) said.failures.push(`${tag} (${house.name || 'far'}): the wall away from the sun is drawn at ${Math.round(lumaRatio * 100)}% of itself in the sun (over ${MAX_LUMA * 100}%)`);
            done++;
        }
        if (!done) said.skipped.push(`${spot.name}: no ${level} house could be read`);
    }
}
const ratios = said.houses.map(h => h.ratio);
const by = level => said.houses.filter(h => h.level === level);
said.summary = {
    houses: ratios.length, median: round(median(ratios)), max: round(Math.max(...ratios)), medianLuma: round(median(said.houses.map(h => h.lumaRatio))),
    near: round(median(by('near').map(h => h.ratio))), far: round(median(by('far').map(h => h.ratio))),
    litLuma: round(median(said.houses.map(h => h.lit.luma))), landLuma: round(median(said.houses.map(h => h.land.luma)))
};
if (!said.houses.length) said.failures.push('no house could be read');
else if (said.summary.medianLuma > MAX_MEDIAN) said.failures.push(`the median wall away from the sun is drawn at ${Math.round(said.summary.medianLuma * 100)}% of itself in the sun (over ${MAX_MEDIAN * 100}%)`);
return { said, pictures };
