// A test, no part of the game: one dense hillside of grass, rocks and firs beside a road, drawn by three's WebGPU
// renderer, to time what the move from WebGL would buy (docs/sequential-progress.md, 25 December 2026).
//   ?gl=1       the same scene on the WebGL 2 backend, where nothing is culled on the graphics card
//   ?density=1  blades against the desktop's count (a phone starts at 0.35)
//   ?still=1    the camera stands, for pictures; window.hillside drives it
import * as THREE from 'three/webgpu';
import { Fn, If, abs, atomicAdd, atomicStore, attribute, cos, float, floor, fract, hash, instanceIndex, instancedBufferAttribute, max, mix, normalize, positionGeometry, normalGeometry, positionWorld, pow, sin, smoothstep, step, storage, instancedArray, time, transformNormalToView, uint, uniform, varying, vec2, vec3, vec4, mx_noise_float } from 'three/tsl';

const query = new URLSearchParams(location.search);
const phone = Math.min(innerWidth, innerHeight) < 600;
const density = Number(query.get('density')) || (phone ? 0.35 : 1);
const forceWebGL = query.has('gl');
const panel = document.getElementById('panel');

const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL });
renderer.setPixelRatio(Number(query.get('dpr')) || Math.min(devicePixelRatio, phone ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
await renderer.init();
const gpu = renderer.backend.isWebGPUBackend === true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fc0dc);
scene.fog = new THREE.Fog(0xa9c3d6, 90, 620);
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, 1500);
const sun = new THREE.DirectionalLight(0xfff0d8, 3.4);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(phone ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 260 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target, new THREE.HemisphereLight(0xbfd8f0, 0x55603a, 1.5));

// The land, once for the processor and once for the graphics card: the two must stay the same function
const roadX = z => 14 * Math.sin(z / 70);
const land = (x, z) => {
    const d = x - roadX(z), a = Math.abs(d), rise = Math.max(0, a - 5);
    const bumps = Math.sin(x * 0.11 + z * 0.05) * 1.1 + Math.sin(x * 0.043 - z * 0.071) * 2.2 + Math.sin(x * 0.31 + 1.7) * Math.sin(z * 0.27) * 0.35;
    const off = Math.min(1, Math.max(0, (a - 4) / 12));
    return (d < 0 ? rise * 0.5 : -rise * 0.16) + bumps * off * off * (3 - 2 * off);
};
const roadXNode = z => sin(z.div(70)).mul(14);
const landNode = Fn(([x, z]) => {
    const d = x.sub(roadXNode(z)), a = abs(d), rise = max(0, a.sub(5));
    const bumps = sin(x.mul(0.11).add(z.mul(0.05))).mul(1.1).add(sin(x.mul(0.043).sub(z.mul(0.071))).mul(2.2)).add(sin(x.mul(0.31).add(1.7)).mul(sin(z.mul(0.27))).mul(0.35));
    return d.lessThan(0).select(rise.mul(0.5), rise.mul(-0.16)).add(bumps.mul(smoothstep(4, 16, a)));
});
const landNormal = Fn(([x, z]) => {
    const e = float(0.4);
    return normalize(vec3(landNode(x.sub(e), z).sub(landNode(x.add(e), z)), e.mul(2), landNode(x, z.sub(e)).sub(landNode(x, z.add(e)))));
});
// Where the grass is long, dry or thin: patches some metres across
const patch = (x, z) => mx_noise_float(vec2(x, z).mul(0.09)).mul(0.5).add(0.5);

// The ground under the grass, and the road
{
    const W = 520, L = 900, geometry = new THREE.PlaneGeometry(W, L, 260, 450).rotateX(-Math.PI / 2), pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, land(pos.getX(i), pos.getZ(i)));
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardNodeMaterial({ roughness: 1 });
    material.colorNode = Fn(() => {
        const p = positionWorld.xz, d = abs(p.x.sub(roadXNode(p.y)));
        const grain = mx_noise_float(p.mul(2.3)).mul(0.5).add(0.5), fine = mx_noise_float(p.mul(9)).mul(0.5).add(0.5);
        const soil = mix(vec3(0.075, 0.06, 0.035), vec3(0.07, 0.095, 0.03), grain).mul(fine.mul(0.5).add(0.75));
        const verge = mix(vec3(0.2, 0.18, 0.15), vec3(0.33, 0.31, 0.27), fine);
        const tarmac = vec3(0.072, 0.075, 0.08).mul(fine.mul(0.35).add(0.82));
        const line = smoothstep(0.07, 0.05, abs(d.sub(3.25))).max(smoothstep(0.07, 0.05, d).mul(step(0.5, fract(p.y.div(9)))));
        return mix(mix(mix(tarmac, vec3(0.75), line), verge, smoothstep(3.45, 3.55, d)), soil, smoothstep(3.9, 5, d.add(grain.mul(0.8))));
    })();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
}

const viewProjection = uniform(new THREE.Matrix4()), eye = uniform(new THREE.Vector3());
const passes = [];
let candidates = 0;

// What is drawn many times over. `place(i)` gives the i-th one's place and seed, `keep(p)` whether it is drawn at all.
// On WebGPU a compute pass writes the places of those in view into a buffer and their count into the draw call itself;
// on WebGL 2 every one is sent to the card and those not wanted shrink to a point
function field({ geometry, count, place, keep, reach, material, shape, cast = false }) {
    candidates += count;
    let placed, shown = float(1);
    const inView = Fn(([p]) => {
        const c = viewProjection.mul(vec4(p.xyz, 1)), m = c.w.add(reach);
        return abs(c.x).lessThan(m).and(abs(c.y).lessThan(m)).and(c.w.greaterThan(float(reach).negate()));
    });
    const drawn = new THREE.InstancedBufferGeometry();
    drawn.index = geometry.index;
    for (const [name, a] of Object.entries(geometry.attributes)) drawn.setAttribute(name, a);
    if (gpu) {
        const places = instancedArray(count, 'vec4');
        const call = new THREE.IndirectStorageBufferAttribute(new Uint32Array([geometry.index.count, 0, 0, 0, 0]), 1);
        const calls = storage(call, 'uint').toAtomic();
        passes.push(Fn(() => { atomicStore(calls.element(uint(1)), uint(0)); })().compute(1));
        passes.push(Fn(() => {
            const p = place(instanceIndex).toVar();
            If(keep(p).and(inView(p)), () => { places.element(atomicAdd(calls.element(uint(1)), uint(1))).assign(p); });
        })().compute(count));
        drawn.setIndirect(call);
        drawn.instanceCount = count;
        placed = places.element(instanceIndex);
        placed.calls = call;
    } else {
        drawn.instanceCount = count;
        placed = place(instanceIndex, true);
        shown = keep(placed).and(inView(placed)).select(float(1), float(0));
    }
    const { position, normal } = shape(placed, shown);
    material.positionNode = position;
    material.normalNode = transformNormalToView(varying(normal)).normalize();
    const mesh = new THREE.Mesh(drawn, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    scene.add(mesh);
    return { mesh, call: placed.calls, triangles: geometry.index.count / 3 };
}
const fields = [];

// Grass: three rings about the eye, each a grid of cells that moves with it, one blade a cell, wider and simpler outward
function blade(rows) {
    const p = [], index = [];
    for (let i = 0; i < rows; i++) for (const s of [-1, 1]) p.push(s, i / rows, 0);
    p.push(0, 1, 0);
    for (let i = 0; i + 1 < rows; i++) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    index.push(rows * 2 - 2, rows * 2 - 1, rows * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setIndex(index);
    return g;
}
const thin = 1 / Math.sqrt(density);
for (const ring of [{ near: 0, far: 14, cell: 0.055, rows: 4, wide: 0.0065 }, { near: 13, far: 42, cell: 0.115, rows: 2, wide: 0.014 }, { near: 40, far: 150, cell: 0.36, rows: 1, wide: 0.05 }]) {
    const cell = ring.cell * thin, side = Math.ceil(ring.far * 2 / cell), wide = ring.wide * thin;
    const place = Fn(([i]) => {
        const c = floor(eye.xz.div(cell)).add(vec2(float(i.mod(uint(side))), float(i.div(uint(side)))).sub(side / 2));
        const seed = c.x.add(32768).toUint().bitAnd(uint(65535)).bitOr(c.y.add(32768).toUint().shiftLeft(uint(16)));
        const x = c.x.add(hash(seed)).mul(cell), z = c.y.add(hash(seed.add(uint(7919)))).mul(cell);
        return vec4(x, landNode(x, z), z, hash(seed.add(uint(104729))));
    });
    const keep = p => {
        const d = p.xz.sub(eye.xz).length(), a = abs(p.x.sub(roadXNode(p.z)));
        const share = smoothstep(4, 5.6, a).mul(smoothstep(0.12, 0.42, patch(p.x, p.z).add(p.w.mul(0.25))));
        // (the rings hand over blade by blade across a metre or two, so no edge is seen)
        const soft = ring.far * 0.12, at = d.add(p.w.sub(0.5).mul(soft));
        return at.greaterThanEqual(ring.near).and(at.lessThan(ring.far - soft / 2)).and(fract(p.w.mul(31.7)).lessThan(share));
    };
    const shape = (p, shown) => {
        const h = positionGeometry.y, tone = fract(p.w.mul(57.31)), turn = p.w.mul(6.2832), lush = patch(p.x, p.z);
        const tall = mix(0.16, 0.5, lush).mul(tone.mul(0.6).add(0.7));
        const face = vec3(cos(turn), 0, sin(turn)), out = vec3(sin(turn).negate(), 0, cos(turn));
        const gust = sin(p.x.mul(0.35).add(p.z.mul(0.22)).add(time.mul(1.7))).mul(0.5).add(0.5).mul(sin(time.mul(3.1).add(p.w.mul(20))).mul(0.25).add(0.75));
        const lean = tone.mul(0.55).add(0.15), bend = out.mul(lean).add(vec3(0.45, 0, 0.18).mul(gust)).mul(h.mul(h)).mul(tall);
        const width = float(wide).mul(float(1).sub(h.mul(h).mul(0.85)));
        const position = p.xyz.add(face.mul(positionGeometry.x.mul(width))).add(bend).add(vec3(0, h.mul(tall).mul(float(1).sub(h.mul(lean).mul(0.35))).sub(0.02), 0)).mul(shown);
        // (a blade is lit mostly as the land under it, or a field of them sparkles)
        const normal = normalize(landNormal(p.x, p.z).add(out.mul(0.35)).add(face.mul(positionGeometry.x.mul(0.25))));
        return { position, normal };
    };
    const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
    const up = varying(positionGeometry.y);
    fields.push(field({ geometry: blade(ring.rows), count: side * side, place, keep, reach: 0.6, material, shape: (q, shown) => {
        const tone = varying(fract(q.w.mul(91.7))), lush = varying(patch(q.x, q.z)), dry = tone.greaterThan(0.86);
        const green = mix(vec3(0.16, 0.2, 0.045), vec3(0.075, 0.17, 0.028), lush).mul(tone.mul(0.5).add(0.75));
        material.colorNode = mix(green.mul(0.3), dry.select(vec3(0.42, 0.34, 0.16), green.mul(1.5)), pow(up, 1.2));
        return shape(q, shown);
    } }));
}

// A small seeded generator, so each run has the same hillside
let state = 7;
const random = () => { state = (state * 1664525 + 1013904223) % 4294967296; return state / 4294967296; };

function lodField({ list, lods, material, shape, reach }) {
    const data = new Float32Array(list.length * 4);
    list.forEach((o, i) => data.set([o.x, land(o.x, o.z), o.z, o.w], i * 4));
    for (const lod of lods) {
        const own = material();
        const stored = gpu ? storage(new THREE.StorageBufferAttribute(data, 4), 'vec4').toReadOnly() : null;
        const read = gpu ? null : instancedBufferAttribute(new THREE.InstancedBufferAttribute(data, 4));
        const keep = p => { const d = p.xz.sub(eye.xz).length(); return d.greaterThanEqual(lod.near).and(d.lessThan(lod.far)); };
        fields.push(field({ geometry: lod.geometry, count: list.length, place: i => (gpu ? stored.element(i) : read), keep, reach, material: own, shape, cast: lod.cast }));
    }
}

// Rocks: a ball cut by planes, then roughened, so it has flat faces, sharp edges and a broken surface
{
    const noise = (x, y, z) => Math.sin(x * 1.7 + 3.1 * Math.sin(y * 1.3)) * Math.sin(y * 1.9 + 2.3 * Math.sin(z * 1.1)) * Math.sin(z * 1.6 + 2.7 * Math.sin(x * 1.2));
    const build = (detail, seed) => {
        state = seed;
        const planes = Array.from({ length: 13 }, () => { const u = random() * 2 - 1, a = random() * 6.283, r = Math.sqrt(1 - u * u); return [r * Math.cos(a), u, r * Math.sin(a), 0.55 + random() * 0.3]; });
        const ball = new THREE.IcosahedronGeometry(1, detail), pos = ball.attributes.position, seen = new Map(), p = [], index = [];
        for (let i = 0; i < pos.count; i++) {
            const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
            if (!seen.has(key)) {
                let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = 1;
                for (const [a, b, c, d] of planes) { const t = a * x + b * y + c * z; if (t > 0.01) r = Math.min(r, d / t); }
                r *= 1 + 0.05 * noise(x * 3, y * 3, z * 3) + 0.028 * noise(x * 9, y * 9, z * 9) + 0.014 * noise(x * 23, y * 23, z * 23);
                seen.set(key, p.length / 3);
                p.push(x * r, y * r * 0.72, z * r);
            }
            index.push(seen.get(key));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(index); g.computeVertexNormals();
        return g;
    };
    for (const seed of [11, 29, 53, 97]) {
        const [a, b, c] = [phone ? 14 : 26, 9, 3].map(d => build(d, seed));
        state = seed * 1000;
        const list = [];
        while (list.length < 420) {
            const z = random() * 800 - 400, d = 6 + random() ** 1.6 * 130, x = roadX(z) + (random() < 0.8 ? -d : d);
            // (they lie in runs, as fallen rock does)
            if (Math.sin(x * 0.06 + 1) + Math.sin(z * 0.045) + random() * 1.4 > 0.9) list.push({ x, z, w: 0.12 + random() ** 4 * 2.1 });
        }
        const material = () => {
            const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.93 }), at = varying(positionGeometry), n = varying(normalGeometry);
            m.colorNode = Fn(() => {
                const coarse = mx_noise_float(at.mul(3)).mul(0.5).add(0.5), fine = mx_noise_float(at.mul(26)).mul(0.5).add(0.5);
                const lichen = smoothstep(0.62, 0.72, mx_noise_float(at.mul(8).add(5)).mul(0.5).add(0.5));
                const stone = mix(vec3(0.17, 0.17, 0.165), vec3(0.36, 0.345, 0.32), coarse).mul(fine.mul(0.6).add(0.7));
                const moss = smoothstep(0.45, 0.85, n.y.add(coarse.sub(0.5).mul(0.9)));
                return mix(mix(stone, vec3(0.42, 0.42, 0.33), lichen.mul(0.6)), vec3(0.075, 0.105, 0.03).mul(fine.add(0.6)), moss.mul(0.85));
            })();
            return m;
        };
        const shape = (p, shown) => {
            const t = fract(p.w.mul(913.7)).mul(6.2832), c = cos(t), s = sin(t), turn = v => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
            return { position: p.xyz.add(turn(positionGeometry).mul(p.w)).add(vec3(0, p.w.mul(0.02), 0)).mul(shown), normal: turn(normalGeometry) };
        };
        lodField({ list, material, shape, reach: 2.5, lods: [{ geometry: a, near: 0, far: 26, cast: true }, { geometry: b, near: 26, far: 80, cast: true }, { geometry: c, near: 80, far: 420 }] });
    }
}

// Firs: whorls of drooping branches, each hung with needles as thin leaves. The next levels hold fewer, larger ones
{
    const build = (whorls, branches, tufts, size, seed) => {
        state = seed;
        const p = [], n = [], tone = [], index = [];
        const tri = (a, b, c, m, t) => { index.push(p.length / 3, p.length / 3 + 1, p.length / 3 + 2); p.push(...a, ...b, ...c); n.push(...m, ...m, ...m); tone.push(t, t, t); };
        for (let i = 0; i < 7; i++) {
            const a = i / 7 * 6.283, b = (i + 1) / 7 * 6.283, r = 0.022;
            tri([Math.cos(a) * r, 0, Math.sin(a) * r], [0, 0.97, 0], [Math.cos(b) * r, 0, Math.sin(b) * r], [Math.cos(a), 0, Math.sin(a)], -1);
        }
        for (let w = 0; w < whorls; w++) {
            const h = 0.1 + 0.88 * (w / whorls) ** 0.92, reach = 0.2 * (1 - h) ** 0.78 * (0.85 + random() * 0.3) + 0.008;
            for (let b = 0; b < branches; b++) {
                const a = (b + random() * 0.7) / branches * 6.283 + w * 2.4, dx = Math.cos(a), dz = Math.sin(a), len = reach * (0.75 + random() * 0.4), droop = 0.35 + 0.35 * (1 - h);
                for (let k = 0; k < tufts; k++) {
                    const t = (k + 0.6) / tufts, side = k % 2 ? 1 : -1, x = dx * len * t, z = dz * len * t, y = h - droop * len * t * t + 0.06 * len * t;
                    const l = len * size * (1.15 - t * 0.6), sx = -dz * side, sz = dx * side, f = 0.55;
                    const tip = [x + (sx * 0.8 + dx * f) * l, y - l * (0.3 + random() * 0.35), z + (sz * 0.8 + dz * f) * l], g = l * 0.2;
                    const normal = new THREE.Vector3(dx * 0.6 + sx * 0.25, 0.75, dz * 0.6 + sz * 0.25).normalize().toArray(), shade = t * 0.7 + random() * 0.3;
                    tri([x - dx * g, y, z - dz * g], [x + dx * g, y + g * 0.3, z + dz * g], tip, normal, shade);
                }
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('tone', new THREE.Float32BufferAttribute(tone, 1)); g.setIndex(index);
        return g;
    };
    for (const seed of [5, 41]) {
        const full = phone ? [26, 8, 34, 0.2] : [34, 9, 60, 0.13], a = build(...full, seed), b = build(26, 7, 14, 0.36, seed), c = build(15, 6, 4, 0.85, seed);
        state = seed * 77;
        const list = [];
        while (list.length < 520) {
            const z = random() * 860 - 430, d = 16 + random() * 210, x = roadX(z) + (random() < 0.75 ? -d : d);
            if (Math.sin(x * 0.035 + 2) + Math.sin(z * 0.028 + 1) + random() * 1.5 > 0.95) list.push({ x, z, w: 7 + random() * 13 });
        }
        const material = () => {
            const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85 }), tone = varying(attribute('tone', 'float'));
            m.colorNode = tone.lessThan(0).select(vec3(0.11, 0.075, 0.05), mix(vec3(0.012, 0.028, 0.012), vec3(0.055, 0.105, 0.034), tone));
            return m;
        };
        const shape = (p, shown) => {
            const t = fract(p.w.mul(77.7)).mul(6.2832), c2 = cos(t), s = sin(t), turn = v => vec3(v.x.mul(c2).add(v.z.mul(s)), v.y, v.z.mul(c2).sub(v.x.mul(s)));
            const q = turn(positionGeometry).mul(p.w), sway = sin(time.mul(1.1).add(p.x)).mul(0.012).mul(q.y.mul(q.y)).div(p.w).add(sin(time.mul(3.3).add(q.x.mul(2)).add(p.z)).mul(0.012).mul(positionGeometry.xz.length().mul(5)));
            return { position: p.xyz.add(q).add(vec3(sway, -0.2, 0)).mul(shown), normal: turn(normalGeometry) };
        };
        lodField({ list, material, shape, reach: 22, lods: [{ geometry: a, near: 0, far: 38, cast: true }, { geometry: b, near: 38, far: 110, cast: true }, { geometry: c, near: 110, far: 460 }] });
    }
}

let at = 60;
function stand(z, up = 1.7, side = 1.6) {
    camera.position.set(roadX(z) + side, land(roadX(z) + side, z) + up, z);
    camera.lookAt(roadX(z - 26) - 5, land(roadX(z - 26) - 5, z - 26) + up * 0.75, z - 26);
    camera.updateMatrixWorld();
    viewProjection.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    eye.value.copy(camera.position);
    const fx = roadX(z - 26) - 6, fz = z - 26;
    sun.target.position.set(fx, land(fx, fz), fz);
    sun.position.copy(sun.target.position).add(new THREE.Vector3(70, 85, 30));
    sun.target.updateMatrixWorld();
}
function draw() { if (gpu) renderer.compute(passes); renderer.render(scene, camera); }

const timer = new THREE.GPUTimer(renderer);
let gpuMs = null, waiting = false;
function timed() {
    if (waiting) { draw(); return null; }
    timer.begin();
    draw();
    waiting = true;
    return timer.end().then(r => { waiting = false; if (r) gpuMs = r.delta; return r ? r.delta : null; }, () => { waiting = false; return null; });
}
async function shown() {
    if (!gpu) return null;
    let blades = 0, tris = 0;
    for (const [i, f] of fields.entries()) { const n = new Uint32Array(await renderer.getArrayBufferAsync(f.call))[1]; tris += n * f.triangles; if (i < 3) blades += n; }
    return { blades, triangles: tris };
}
window.hillside = { stand, draw, timed, shown, renderer, gpu, candidates, fields, camera };

addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
if (!query.has('still')) {
    const frames = [], costs = [];
    let last = performance.now(), told = 0;
    renderer.setAnimationLoop(now => {
        const dt = now - last;
        last = now;
        at -= Math.min(dt, 50) / 1000 * 14;
        if (at < -300) at = 300;
        stand(at);
        timed();
        frames.push(dt); if (gpuMs !== null) costs.push(gpuMs);
        if (frames.length > 240) frames.shift();
        if (costs.length > 240) costs.shift();
        if (now - told > 1000) {
            told = now;
            const mid = l => (l.length ? [...l].sort((a, b) => a - b)[l.length >> 1].toFixed(1) : '?'), slow = [...frames].sort((a, b) => a - b)[Math.floor(frames.length * 0.95)];
            panel.innerText = `${gpu ? 'WebGPU' : 'WebGL 2'}, ${renderer.domElement.width} × ${renderer.domElement.height}\nFrame ${mid(frames)} ms (slow ones ${slow.toFixed(1)} ms)\nGraphics card ${mid(costs)} ms`;
            const other = document.createElement('a');
            other.href = gpu ? '?gl=1' : '?'; other.innerText = gpu ? 'Try WebGL 2' : 'Try WebGPU';
            panel.append(document.createElement('br'), other);
        }
    });
} else panel.remove();
window.hillsideReady = true;
