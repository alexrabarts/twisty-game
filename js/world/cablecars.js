// WorldCableCars: the aerial trams, gondolas, chairlifts, drag lifts and goods ropeways a world folder shows
// (.agent/system/world.md, "Cable cars"), from the folder's cablecars.json (tools/world/cablecars.mjs): each line's
// stations and pylons on the drawn land, and its spans' sag.
//
// What is drawn, and how cheaply:
//   - one mesh for everything solid near the camera (the pylons, stations and cabins of each line within NEAR_M, and a
//     plain box for each station farther out): one draw call. The cabins in it move in the vertex shader: each lane's
//     path is a row of points in a float texture (PATH_STEP_M apart), and a cabin's vertices carry the path, the
//     motion (a loop at constant speed, or a tram's shuttle with its stops) and its phase, so nothing is written per
//     frame but the time.
//   - the ropes of every line, and past NEAR_M the pylons and the cabins, as line segments: a pixel wide, each faded by
//     its real width in pixels at its distance (a rope a few centimetres thick is a faint thread 300 m off, a pylon a
//     line to a few kilometres), so nothing shimmers far away and a far line is a thin line, as a real one is.
//   - neither casts a shadow; both take the world's haze and the far land's curvature drop.
// A station whose building the map has (manifest.cableCars.buildings) is drawn here instead of as a house
// (WorldData.ensureBuildings leaves it out); stations and pylons are solid to the bike (Scenery.houseAt, through the
// props it asks first). No name, logo or text is drawn.
class WorldCableCars {
    static get ASSET() { return 'assets/cablecars/cablecars.glb'; }
    // A line within NEAR_M of the camera is drawn whole; past it, as lines and a box for each station. Within CABIN_M
    // its cabins are the model file's, past it the plain parts (a tenth of the triangles: a gondola line holds fifty
    // cabins and more)
    static get NEAR_M() { return 1200; }
    static get CABIN_M() { return 450; }
    // The stand-in colour of the faces the game paints in a model (tools/blender/cablecars.py PAINT), sRGB
    static get PAINT() { return [0xA6 / 255, 0x26 / 255, 0x1F / 255]; }
    // How often the near set is read again
    static get NEAR_EVERY_S() { return 0.5; }
    // The metres between two points of a lane's path in the path texture
    static get PATH_STEP_M() { return 2; }
    static get PATH_W() { return 1024; }
    // A line segment's least opacity, however thin it is in pixels
    static get MIN_ALPHA() { return 0.22; }

    // Each kind: `gauge` and `hang` as the importer's (tools/world/cablecars.mjs KINDS); `motion` 'loop' (cabins round
    // both lanes at `speed`, `spacing` apart), 'shuttle' (`count` cabins, one a lane, to and fro at `speed` with `accel`
    // and `dwell` s at each end) or 'still' (hangers at rest `spacing` apart: a drag lift does not run in summer);
    // `pylon` its pylon's build; `ropes` per lane (a tram's track ropes and its haul rope); `rope` a rope's width
    static get KINDS() {
        return Object.freeze({
            tram: Object.freeze({ gauge: 10, hang: 8.5, motion: 'shuttle', count: 2, speed: 10, accel: 0.6, dwell: 30, pylon: 'lattice', ropes: [0, 0.6, 1.4], rope: 0.055, cabin: 'cabin_tram', cable: 9, height: 12 }),
            gondola: Object.freeze({ gauge: 6, hang: 4.4, motion: 'loop', speed: 5, spacing: 72, pylon: 'tube', ropes: [0], rope: 0.052, cabin: 'cabin_gondola', cable: 5.5, height: 8 }),
            chair: Object.freeze({ gauge: 5, hang: 2.9, motion: 'loop', speed: 4, spacing: 26, pylon: 'tube', ropes: [0], rope: 0.045, cabin: 'chair', cable: 4.5, height: 6 }),
            drag: Object.freeze({ gauge: 2.4, hang: 2.2, motion: 'still', speed: 0, spacing: 14, pylon: 'mast', ropes: [0], rope: 0.022, cabin: 'tbar', cable: 3.5, height: 3 }),
            goods: Object.freeze({ gauge: 1.6, hang: 2.4, motion: 'shuttle', count: 1, speed: 3, accel: 0.3, dwell: 40, pylon: 'mast', ropes: [0, 0.4], rope: 0.03, cabin: 'carrier', cable: 3.5, height: 4 })
        });
    }
    // A service line (a lift that carries goods and crews, not the public): a smaller cabin, a slower trip
    static get SERVICE() { return Object.freeze({ speed: 6, dwell: 45, scale: 0.6 }); }

    // The colours (sRGB): galvanised steel, a rope, concrete, a station's rendered walls, a timber hut, a metal roof,
    // the dark of an opening, glass, and the cabins' paint (by a hash of the line)
    static get COLOURS() {
        return Object.freeze({
            steel: [0.5, 0.5, 0.47], steelDark: [0.33, 0.33, 0.32], rope: [0.16, 0.16, 0.17], concrete: [0.62, 0.61, 0.58], plinth: [0.47, 0.46, 0.43],
            wall: [0.74, 0.73, 0.70], timber: [0.37, 0.28, 0.2], roof: [0.29, 0.30, 0.31], dark: [0.27, 0.27, 0.28], glass: [0.3, 0.36, 0.42],
            seat: [0.17, 0.19, 0.22], paint: [[0.63, 0.13, 0.11], [0.74, 0.75, 0.74], [0.2, 0.33, 0.24], [0.17, 0.25, 0.42]]
        });
    }

    // The cable cars of `env`'s folder, or null where it has none (no `cableCars` in its manifest)
    static async load(env, loadModel = null) {
        const entry = env && env.data && env.data.manifest && env.data.manifest.cableCars;
        if (!entry || !entry.file) return null;
        let file;
        try {
            file = await env.data.fetchJson(entry.file);
        } catch (error) {
            console.warn(`world cable cars: ${entry.file} unavailable (${error.message}); none drawn`);
            return null;
        }
        let model = null;
        if (loadModel) {
            try { model = await loadModel(WorldCableCars.ASSET); } catch (error) { console.warn(`world cable cars: ${WorldCableCars.ASSET} unavailable (${error.message}); the plain parts are drawn`); }
        }
        return new WorldCableCars(env, file, model);
    }

    constructor(env, file, model = null) {
        this.env = env;
        this.file = file;
        this.model = model;
        this.time = 0;
        this.lines = (file.lines || []).filter(l => WorldCableCars.KINDS[l.kind] && l.points && l.points.length >= 2).map((l, k) => this.prepare(l, k));
        this.parts = WorldCableCars.partsOf(model);
        this.uniforms = { tCablePath: { value: null }, uCableTime: { value: 0 }, uCablePx: { value: 800 }, uCableMinA: { value: WorldCableCars.MIN_ALPHA }, uDrop: { value: typeof LandShade !== 'undefined' ? LandShade.DROP_PER_M2 : 0 } };
        this.uniforms.tCablePath.value = this.pathTexture();
        this.group = new THREE.Group();
        this.group.name = 'world-cablecars';
        this.meshMaterial = this.material(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), false);
        this.lineMaterial = this.material(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }), true);
        this.ropes = this.lineObject(this.ropeGeometry(), 'cablecar-ropes');
        this.group.add(this.ropes);
        this.cache = new Map();
        this.near = null;
        this.nearAt = -Infinity;
        this.mesh = null;
        this.sticks = null;
        this.solids = this.lines.flatMap(l => l.solids);
        this.chainSolids();
        if (env && env.group) env.group.add(this.group);
    }

    // A line ready to draw: its points, its lanes as paths, its cabins
    prepare(raw, index) {
        const K = WorldCableCars.KINDS[raw.kind];
        const service = !!raw.service;
        const points = raw.points.map(p => ({ ...p, station: p.station || null }));
        const sags = raw.sags || points.slice(1).map(() => 0);
        const hash = WorldCableCars.hash(raw.id);
        const line = { id: raw.id, kind: raw.kind, K, closed: !!raw.closed, service, points, sags, hash, index };
        // Each lane: the centre line's spans offset across by half the gauge (the mean of the spans' normals at a point)
        const normals = points.map((p, k) => {
            const a = points[Math.max(0, k - 1)], b = points[Math.min(points.length - 1, k + 1)];
            const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
            return [dz / l, -dx / l];
        });
        line.normals = normals;
        // An end station's rope comes in level through its end wall at its own height and runs on to its wheel or berth
        // in the middle (the span's sag ends at the wall): on a steep line the rope met the station's middle well over
        // its roof
        const wallPoint = (k, toward) => {
            const p = points[k];
            if (!p.station || !p.box) return null;
            const q = points[toward], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
            const reach = Math.min(p.box.d / 2, l / 3);
            return { x: p.x + (dx / l) * reach, z: p.z + (dz / l) * reach, y: p.y };
        };
        const first = wallPoint(0, 1), last = wallPoint(points.length - 1, points.length - 2);
        line.lane = side => {
            const out = [];
            const half = (side * K.gauge) / 2;
            const at = (p, n) => [p.x + n[0] * half, p.y, p.z + n[1] * half];
            for (let k = 0; k + 1 < points.length; k++) {
                const a0 = k === 0 && first ? first : points[k], b0 = k + 1 === points.length - 1 && last ? last : points[k + 1];
                if (k === 0 && first) out.push(at(points[0], normals[0]));
                const steps = Math.max(1, Math.ceil(Math.hypot(b0.x - a0.x, b0.z - a0.z) / 8));
                for (let i = k === 0 && !first ? 0 : (k === 0 ? 0 : 1); i <= steps; i++) {
                    const t = i / steps, n = [normals[k][0] * (1 - t) + normals[k + 1][0] * t, normals[k][1] * (1 - t) + normals[k + 1][1] * t];
                    out.push([a0.x + (b0.x - a0.x) * t + n[0] * half, WorldCableCars.ropeY(a0.y, b0.y, sags[k], t), a0.z + (b0.z - a0.z) * t + n[1] * half]);
                }
                if (k + 1 === points.length - 1 && last) out.push(at(points[k + 1], normals[k + 1]));
            }
            return out;
        };
        line.right = line.lane(1);
        line.left = line.lane(-1);
        // The paths a cabin rides: a tram's or a goods line's two lanes from the first point to the last; a loop up the
        // right lane from the valley, round the mountain station's wheel, down the left lane and round the valley's
        const valleyFirst = points[0].station !== 'mountain';
        if (K.motion === 'loop' || K.motion === 'still') {
            const up = valleyFirst ? line.right : line.left.slice().reverse();
            const down = valleyFirst ? line.left.slice().reverse() : line.right;
            const turn = (from, to, centre) => {
                const out = [], a0 = Math.atan2(from[0] - centre.x, from[2] - centre.z), a1 = Math.atan2(to[0] - centre.x, to[2] - centre.z);
                let da = a1 - a0;
                while (da <= 0) da += 2 * Math.PI;
                if (da > 2 * Math.PI - 1e-6) da -= 2 * Math.PI;
                const r = K.gauge / 2;
                for (let i = 1; i < 12; i++) { const a = a0 + (da * i) / 12; out.push([centre.x + Math.sin(a) * r, from[1] + (to[1] - from[1]) * (i / 12), centre.z + Math.cos(a) * r]); }
                return out;
            };
            const top = valleyFirst ? points[points.length - 1] : points[0], bottom = valleyFirst ? points[0] : points[points.length - 1];
            const loop = [...up, ...turn(up[up.length - 1], down[0], top), ...down, ...turn(down[down.length - 1], up[0], bottom), up[0]];
            line.paths = [WorldCableCars.resample(loop, WorldCableCars.PATH_STEP_M)];
        } else {
            line.paths = [WorldCableCars.resample(line.left, WorldCableCars.PATH_STEP_M), WorldCableCars.resample(line.right, WorldCableCars.PATH_STEP_M)];
        }
        // The cabins: { path (index into line.paths), mode, phase, speed, accel, dwell }
        line.cabins = [];
        if (!line.closed) {
            if (K.motion === 'loop' || K.motion === 'still') {
                const L = line.paths[0].length;
                const n = Math.max(2, Math.floor(L / K.spacing));
                for (let i = 0; i < n; i++) line.cabins.push({ path: 0, mode: K.motion === 'loop' ? 1 : 4, phase: (L * (i + (hash % 97) / 97)) / n % L, speed: K.speed, accel: 0, dwell: 0 });
            } else {
                const speed = service ? Math.min(K.speed, WorldCableCars.SERVICE.speed) : K.speed, dwell = service ? WorldCableCars.SERVICE.dwell : K.dwell;
                const offset = (hash % 600) / 10;
                for (let i = 0; i < Math.min(K.count, line.paths.length); i++) line.cabins.push({ path: i, mode: i === 0 ? 2 : 3, phase: offset, speed, accel: K.accel, dwell });
            }
        }
        // What the bike cannot ride through: each station's box, each pylon's foot
        line.solids = points.map(p => p.station
            ? { x: p.box.x, z: p.box.z, heading: p.heading, along: p.box.d, across: p.box.w, label: 'cable car station' }
            : { x: p.x, z: p.z, heading: p.heading, along: K.pylon === 'lattice' ? 4 : 1.6, across: K.pylon === 'lattice' ? 4 : 1.6, label: 'pylon' });
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const p of points) { x0 = Math.min(x0, p.x); z0 = Math.min(z0, p.z); x1 = Math.max(x1, p.x); z1 = Math.max(z1, p.z); }
        line.box = [x0, z0, x1, z1];
        return line;
    }

    static hash(text) {
        let h = 2166136261;
        for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }

    static ropeY(y0, y1, sag, t) { return y0 + (y1 - y0) * t - 4 * sag * t * (1 - t); }

    // A polyline [[x, y, z]] as points `step` m apart along it, and its last point: { points, length }
    static resample(line, step) {
        const out = [line[0].slice()];
        let length = 0, next = step;
        for (let k = 0; k + 1 < line.length; k++) {
            const a = line[k], b = line[k + 1];
            const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            if (!(d > 0)) continue;
            while (next <= length + d) {
                const t = (next - length) / d;
                out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
                next += step;
            }
            length += d;
        }
        if (length > (out.length - 1) * step + 1e-6) out.push(line[line.length - 1].slice());
        return { points: out, length };
    }

    // A point and its unit direction on a path at u metres along it, as the shader reads the texture (the same
    // clamping), for the tools and the tests
    static pathAt(path, u, step = WorldCableCars.PATH_STEP_M) {
        const n = path.points.length;
        const f = Math.max(0, Math.min(n - 1.001, u / step));
        const i = Math.floor(f), t = f - i;
        const a = path.points[i], b = path.points[i + 1];
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[2]) || 1;
        return { x: a[0] + d[0] * t, y: a[1] + d[1] * t, z: a[2] + d[2] * t, dx: d[0] / l, dz: d[2] / l };
    }

    // How far along its path a cabin is at time `time` (the shader's cableU): a loop at constant speed, or a shuttle
    // that dwells at each end, speeds up at `accel` to `speed` and slows to the other end
    static cabinU(cabin, length, time) {
        if (cabin.mode === 1) return ((cabin.phase + cabin.speed * time) % length + length) % length;
        if (cabin.mode === 4) return cabin.phase;
        const L = length, a = cabin.accel;
        let v = cabin.speed, ta = v / a, da = 0.5 * v * ta, T;
        if (2 * da >= L) { ta = Math.sqrt(L / a); T = 2 * ta; v = a * ta; da = L / 2; } else T = 2 * ta + (L - 2 * da) / v;
        const travel = t => (t < ta ? 0.5 * a * t * t : t < T - ta ? da + v * (t - ta) : L - 0.5 * a * (T - t) * (T - t));
        const D = cabin.dwell, P = 2 * (T + D);
        const tau = (((time + cabin.phase) % P) + P) % P, go = tau - D;
        const s = tau < D ? 0 : go < T ? travel(go) : go < T + D ? L : L - travel(go - T - D);
        return cabin.mode === 3 ? L - s : s;
    }

    // Where each cabin of a line is at `time`: [{ x, y, z, dx, dz }] at its grip on the rope
    cabinsAt(line, time) {
        return line.cabins.map(c => WorldCableCars.pathAt(line.paths[c.path], WorldCableCars.cabinU(c, line.paths[c.path].length, time)));
    }

    // Every lane's path in one float texture, rows of PATH_W points: line.paths[k].start is its first texel
    pathTexture() {
        const W = WorldCableCars.PATH_W;
        let count = 0;
        for (const l of this.lines) for (const p of l.paths) { p.start = count; count += p.points.length; }
        const rows = Math.max(1, Math.ceil(count / W));
        const data = new Float32Array(W * rows * 4);
        for (const l of this.lines) for (const p of l.paths) p.points.forEach((q, i) => data.set([q[0], q[1], q[2], 1], (p.start + i) * 4));
        if (typeof THREE === 'undefined') return null;
        const texture = new THREE.DataTexture(data, W, rows, THREE.RGBAFormat, THREE.FloatType);
        texture.minFilter = texture.magFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        return texture;
    }

    // The shader's motion: the GLSL of cabinU and pathAt over the texture
    static get GLSL() {
        const f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        return `
uniform sampler2D tCablePath;
uniform float uCableTime;
uniform float uDrop;
attribute vec4 aPath;
attribute vec4 aMove;
vec3 cableAt;
float cableC = 1.0, cableS = 0.0;
vec3 cableTexel(float i) { return texelFetch(tCablePath, ivec2(int(mod(i, ${f(WorldCableCars.PATH_W)})), int(floor(i / ${f(WorldCableCars.PATH_W)}))), 0).xyz; }
float cableTravel(float t, float a, float v, float ta, float T, float da, float L) {
    if (t < ta) return 0.5 * a * t * t;
    if (t < T - ta) return da + v * (t - ta);
    return L - 0.5 * a * (T - t) * (T - t);
}
float cableU(vec4 path, vec4 move) {
    float L = path.z;
    if (path.w < 1.5) return mod(move.x + move.y * uCableTime, L);
    if (path.w > 3.5) return move.x;
    float a = move.z, v = move.y, ta = v / a, da = 0.5 * v * ta, T;
    if (2.0 * da >= L) { ta = sqrt(L / a); T = 2.0 * ta; v = a * ta; da = 0.5 * L; } else T = 2.0 * ta + (L - 2.0 * da) / v;
    float D = move.w, P = 2.0 * (T + D);
    float tau = mod(uCableTime + move.x, P), go = tau - D, s;
    if (tau < D) s = 0.0;
    else if (go < T) s = cableTravel(go, a, v, ta, T, da, L);
    else if (go < T + D) s = L;
    else s = L - cableTravel(go - T - D, a, v, ta, T, da, L);
    return path.w > 2.5 ? L - s : s;
}
void cableSetup() {
    if (aPath.w < 0.5) return;
    float u = cableU(aPath, aMove);
    float fi = clamp(u / ${f(WorldCableCars.PATH_STEP_M)}, 0.0, aPath.y - 1.001);
    float i = floor(fi);
    vec3 a = cableTexel(aPath.x + i), b = cableTexel(aPath.x + i + 1.0);
    cableAt = mix(a, b, fi - i);
    vec2 d = b.xz - a.xz;
    float l = max(length(d), 1e-4);
    cableS = d.x / l;
    cableC = d.y / l;
}
vec3 cableTurn(vec3 v) { return vec3(v.x * cableC + v.z * cableS, v.y, -v.x * cableS + v.z * cableC); }
`;
    }

    // A material that moves the cabins and takes the curvature drop (and, for the lines, fades each by its width in
    // pixels), with the world's haze after it
    material(material, lines) {
        const uniforms = this.uniforms;
        material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, uniforms);
            let vs = shader.vertexShader.replace('#include <common>', `#include <common>${WorldCableCars.GLSL}${lines ? '\nattribute float aWidth;\nuniform float uCablePx;\nuniform float uCableMinA;\nvarying float vCableA;' : ''}`);
            const place = 'if (aPath.w > 0.5) transformed = cableAt + cableTurn(transformed);';
            // (the far land's curvature drop, from the distance in view space: down in the world, after the projection)
            const drop = '{ float dropM = dot(mvPosition.xyz, mvPosition.xyz) * uDrop; mvPosition.xyz += (viewMatrix * vec4(0.0, -dropM, 0.0, 0.0)).xyz; gl_Position = projectionMatrix * mvPosition; }';
            if (lines) {
                vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\ncableSetup();\n${place}`)
                    .replace('#include <project_vertex>', `#include <project_vertex>\n${drop}\nvCableA = clamp(aWidth * uCablePx / max(-mvPosition.z, 1.0), uCableMinA, 1.0);`);
                shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCableA;')
                    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vCableA;');
            } else {
                vs = vs.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ncableSetup();\nif (aPath.w > 0.5) objectNormal = cableTurn(objectNormal);')
                    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${place}`)
                    .replace('#include <project_vertex>', `#include <project_vertex>\n${drop}`);
            }
            shader.vertexShader = vs;
        };
        material.customProgramCacheKey = () => `cablecars|${lines ? 'lines' : 'mesh'}`;
        material.needsUpdate = true;
        return typeof LandShade !== 'undefined' && LandShade.haze ? LandShade.haze(material) : material;
    }

    // sRGB to the linear values the renderer lights (the geometry says its colours are linear: Graphics.fixColorSpaces)
    static linear(c) { return c.map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); }

    // A buffer of triangles (or segments) with the motion attributes; colours in sRGB, kept linear
    static builder(lines = false) {
        const pos = [], nor = [], col = [], path = [], move = [], width = [];
        let anim = [0, 0, 0, 0], motion = [0, 0, 0, 0], w = 0;
        const lin = new Map();
        const colour = c => { const key = c.join(','); if (!lin.has(key)) lin.set(key, WorldCableCars.linear(c)); return lin.get(key); };
        const vertex = (p, n, c) => { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); const l = colour(c); col.push(l[0], l[1], l[2]); path.push(...anim); move.push(...motion); width.push(w); };
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
        const b = {
            lines,
            count: () => pos.length / 3,
            moving(a, m) { anim = a; motion = m; return b; },
            still() { anim = [0, 0, 0, 0]; motion = [0, 0, 0, 0]; return b; },
            width(v) { w = v; return b; },
            tri(p, q, r, c) { const n = unit(cross(sub(q, p), sub(r, p))); vertex(p, n, c); vertex(q, n, c); vertex(r, n, c); return b; },
            quad(p, q, r, s, c) { b.tri(p, q, r, c); b.tri(p, r, s, c); return b; },
            seg(p, q, c) { vertex(p, [0, 1, 0], c); vertex(q, [0, 1, 0], c); return b; },
            // A box: centre (x, y0 to y1, z), `across` x `along`, turned by `yaw` (along on (sin, cos)); `faces` leaves
            // some out ({ top, bottom, front (+along), back })
            box(x, z, y0, y1, across, along, yaw, c, faces = {}) {
                const cs = Math.cos(yaw), sn = Math.sin(yaw);
                const at = (i, j, y) => [x + i * (across / 2) * cs + j * (along / 2) * sn, y, z - i * (across / 2) * sn + j * (along / 2) * cs];
                const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
                for (let k = 0; k < 4; k++) {
                    const [i0, j0] = corners[k], [i1, j1] = corners[(k + 1) % 4];
                    if (k === 2 && faces.front === false) continue;
                    if (k === 0 && faces.back === false) continue;
                    b.quad(at(i0, j0, y0), at(i1, j1, y0), at(i1, j1, y1), at(i0, j0, y1), (faces.colours && faces.colours[k]) || c);
                }
                if (faces.top !== false) b.quad(at(-1, -1, y1), at(1, -1, y1), at(1, 1, y1), at(-1, 1, y1), faces.topColour || c);
                if (faces.bottom) b.quad(at(-1, 1, y0), at(1, 1, y0), at(1, -1, y0), at(-1, -1, y0), c);
                return b;
            },
            // A thin member from p to q: a prism of `sides` round it, `r` across
            member(p, q, r, c, sides = 4) {
                const d = unit(sub(q, p));
                const up = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
                const u = unit(cross(d, up)), v = cross(d, u);
                const ring = (o) => Array.from({ length: sides }, (_, k) => { const a = (2 * Math.PI * (k + 0.5)) / sides; return [o[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, o[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, o[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r]; });
                const A = ring(p), B = ring(q);
                for (let k = 0; k < sides; k++) b.quad(A[k], A[(k + 1) % sides], B[(k + 1) % sides], B[k], c);
                return b;
            },
            // A tapered upright: radius r0 at y0, r1 at y1, `sides` faces, a cap on top
            column(x, z, y0, y1, r0, r1, c, sides = 8) {
                for (let k = 0; k < sides; k++) {
                    const a0 = (2 * Math.PI * k) / sides, a1 = (2 * Math.PI * (k + 1)) / sides;
                    const p = (a, r, y) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r];
                    b.quad(p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1), p(a0, r1, y1), c);
                    b.tri(p(a0, r1, y1), p(a1, r1, y1), [x, y1, z], c);
                }
                return b;
            },
            geometry() {
                const g = new THREE.BufferGeometry();
                g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
                if (!lines) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
                g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
                g.setAttribute('aPath', new THREE.Float32BufferAttribute(path, 4));
                g.setAttribute('aMove', new THREE.Float32BufferAttribute(move, 4));
                if (lines) g.setAttribute('aWidth', new THREE.Float32BufferAttribute(width, 1));
                g.userData.linearColors = true;
                return g;
            },
            arrays() { return { pos, nor, col, path, move, width }; }
        };
        return b;
    }

    // Several builders' arrays as one geometry
    static joined(list, lines = false) {
        const g = new THREE.BufferGeometry();
        const cat = (key, size) => {
            const total = list.reduce((s, a) => s + a[key].length, 0);
            const out = new Float32Array(total);
            let at = 0;
            for (const a of list) { out.set(a[key], at); at += a[key].length; }
            return new THREE.BufferAttribute(out, size);
        };
        g.setAttribute('position', cat('pos', 3));
        if (!lines) g.setAttribute('normal', cat('nor', 3));
        g.setAttribute('color', cat('col', 3));
        g.setAttribute('aPath', cat('path', 4));
        g.setAttribute('aMove', cat('move', 4));
        if (lines) g.setAttribute('aWidth', cat('width', 1));
        g.userData.linearColors = true;
        return g;
    }

    lineObject(geometry, name) {
        const object = new THREE.LineSegments(geometry, this.lineMaterial);
        object.name = name;
        object.frustumCulled = false;
        object.renderOrder = 1;
        return object;
    }

    // The cabins' and the pylon heads' parts: the model file's nodes where it has them ({ name: [{ geometry,
    // material }] }), else the plain parts below. A part: { tris: [[p, q, r, colour]] } in its own metres, its origin at
    // the grip on the rope (a cabin) or the rope's saddle (a head), +z along the rope, y up
    static partsOf(model) {
        const out = {};
        const meshes = model && model.meshes ? model.meshes : null;
        for (const name of ['cabin_tram', 'cabin_gondola', 'chair', 'tbar', 'carrier']) {
            const parts = meshes && meshes.get ? meshes.get(name) : null;
            out[name] = parts && parts.length ? WorldCableCars.trianglesOf(parts) : null;
        }
        return out;
    }

    // A model node's parts as triangles with their colours (sRGB): each vertex's colour, or its material's
    static trianglesOf(parts) {
        const tris = [];
        const toSrgb = v => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
        for (const part of parts) {
            const g = part.geometry, p = g.attributes.position, c = g.attributes.color, index = g.index;
            const base = part.material && part.material.color ? [part.material.color.r, part.material.color.g, part.material.color.b] : [0.5, 0.5, 0.5];
            const n = index ? index.count : p.count;
            const at = k => { const i = index ? index.getX(k) : k; return { p: [p.getX(i), p.getY(i), p.getZ(i)], c: c ? [c.getX(i) * base[0], c.getY(i) * base[1], c.getZ(i) * base[2]] : base }; };
            const P = WorldCableCars.PAINT;
            for (let k = 0; k + 2 < n; k += 3) {
                const a = at(k), b = at(k + 1), d = at(k + 2);
                const mean = [0, 1, 2].map(i => toSrgb((a.c[i] + b.c[i] + d.c[i]) / 3));
                tris.push([a.p, b.p, d.p, mean.every((v, i) => Math.abs(v - P[i]) < 0.02) ? 'paint' : mean]);
            }
        }
        return tris;
    }

    // One cabin of `kind` into builder `b` (its vertices carry their motion; the shader puts them on the rope)
    cabin(b, line, kind, detailed = true) {
        const C = WorldCableCars.COLOURS, K = line.K;
        const paint = C.paint[line.hash % C.paint.length];
        const s = line.service ? WorldCableCars.SERVICE.scale : 1;
        const own = detailed ? this.parts[kind] : null;
        if (own) {
            // (scaled about the grip for a service line's smaller cabin: it hangs higher, inside the clearance laid for
            // the full one)
            const at = v => [v[0] * s, v[1] * s, v[2] * s];
            for (const [p, q, r, c] of own) b.tri(at(p), at(q), at(r), c === 'paint' ? paint : c);
            return;
        }
        const h = K.hang;
        if (kind === 'cabin_tram') {
            // (the carriage on the track ropes, its hanger, the cabin: glass all round, a roof of gear)
            const L = 7.2 * s, W = 3 * s, H = 2.7 * s, low = -h, top = low + H;
            b.box(0, 0, -0.7, 0, 0.6, 5 * s, 0, C.steelDark);
            b.member([0, -0.6, -1.6 * s], [0, top + 0.6, -0.4 * s], 0.12, C.steelDark).member([0, -0.6, 1.6 * s], [0, top + 0.6, 0.4 * s], 0.12, C.steelDark);
            b.box(0, 0, top, top + 0.6, W * 0.6, L * 0.5, 0, C.steelDark);
            b.box(0, 0, low, low + 0.9 * s, W, L, 0, paint, { top: false, bottom: true });
            b.box(0, 0, low + 0.9 * s, top - 0.25 * s, W, L, 0, C.glass, { top: false });
            b.box(0, 0, top - 0.25 * s, top, W, L, 0, paint, { topColour: C.roof });
        } else if (kind === 'cabin_gondola') {
            const W = 1.9, Ln = 2.1, low = -h, top = low + 2.2;
            b.box(0, 0, -0.35, 0.05, 0.35, 0.9, 0, C.steelDark);
            b.member([0, -0.3, 0], [0, -1.2, 0], 0.07, C.steelDark).member([0, -1.2, 0], [0, top + 0.1, -0.4], 0.07, C.steelDark);
            b.box(0, 0, low, low + 0.8, W, Ln, 0, paint, { bottom: true, top: false });
            b.box(0, 0, low + 0.8, top - 0.2, W * 0.98, Ln * 0.98, 0, C.glass, { top: false });
            b.box(0, 0, top - 0.2, top, W, Ln, 0, paint);
        } else if (kind === 'chair') {
            // (a four-seat chair: the hanger bent back over the seat, the seat, the back, the bar and the footrest)
            const seat = -h + 0.45, back = -0.45, W = 2.3;
            b.box(0, 0, -0.3, 0.05, 0.3, 0.7, 0, C.steelDark);
            b.member([0, -0.25, 0], [0, -0.9, back - 0.1], 0.05, C.steelDark).member([0, -0.9, back - 0.1], [0, seat + 0.6, back], 0.05, C.steelDark);
            b.member([-W / 2, seat + 0.62, back], [W / 2, seat + 0.62, back], 0.04, C.steelDark);
            b.box(0, 0.05, seat, seat + 0.09, W, 0.5, 0, C.seat);
            b.box(0, back + 0.04, seat + 0.09, seat + 0.62, W, 0.08, 0, C.seat);
            b.member([-W / 2, seat + 0.9, back], [-W / 2, seat + 0.9, 0.55], 0.03, C.steelDark).member([W / 2, seat + 0.9, back], [W / 2, seat + 0.9, 0.55], 0.03, C.steelDark);
            b.member([-W / 2, seat + 0.9, 0.55], [W / 2, seat + 0.9, 0.55], 0.03, C.steelDark);
            b.member([0, seat + 0.9, 0.55], [0, seat - 0.35, 0.6], 0.03, C.steelDark);
            b.box(0, 0.6, seat - 0.4, seat - 0.34, W * 0.8, 0.22, 0, C.steelDark);
        } else if (kind === 'tbar') {
            // (a drag lift's hanger at rest: the spring box under the rope and the bar hooked up beside it)
            b.box(0, 0, -0.9, -0.15, 0.22, 0.3, 0, C.steelDark);
            b.member([0, -0.9, 0], [0, -h, 0], 0.025, C.steelDark);
            b.member([-0.5, -h, 0], [0.5, -h, 0], 0.03, C.timber);
        } else {
            // (a goods carrier: a hanger and an open steel box)
            b.member([0, 0, 0], [0, -h + 0.8, 0], 0.05, C.steelDark);
            b.box(0, 0, -h, -h + 0.8, 1.2, 1.7, 0, C.steelDark, { top: false, bottom: true });
        }
    }

    // A pylon: its build by kind, from its foot to the rope's saddle at `y`, its head across both lanes
    pylon(b, line, p) {
        const C = WorldCableCars.COLOURS, K = line.K;
        const top = p.y, foot = p.foot, H = top - foot, yaw = p.heading;
        const cs = Math.cos(yaw), sn = Math.sin(yaw);
        const off = (i, j, y) => [p.x + i * cs + j * sn, y, p.z - i * sn + j * cs];
        const half = K.gauge / 2;
        // (a concrete footing at the land)
        if (K.pylon === 'lattice') {
            const ground = p.ground !== undefined ? p.ground : foot;
            const headY = top - 1.2;
            const base = Math.max(2.4, Math.min(7, 0.12 * (headY - foot))), tip = Math.max(1.2, base * 0.32);
            const w = y => base + (tip - base) * ((y - foot) / Math.max(1, headY - foot));
            const panels = Math.max(2, Math.round((headY - foot) / Math.max(3, base * 1.1)));
            const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
            for (const [i, j] of corners) b.member(off((i * base) / 2, (j * base) / 2, foot), off((i * tip) / 2, (j * tip) / 2, headY), 0.16, C.steel);
            for (let k = 0; k < panels; k++) {
                const y0 = foot + ((headY - foot) * k) / panels, y1 = foot + ((headY - foot) * (k + 1)) / panels;
                const w0 = w(y0) / 2, w1 = w(y1) / 2;
                for (let f = 0; f < 4; f++) {
                    const [i0, j0] = corners[f], [i1, j1] = corners[(f + 1) % 4];
                    b.member(off(i0 * w0, j0 * w0, y0), off(i1 * w1, j1 * w1, y1), 0.06, C.steel, 3);
                    if (k > 0) b.member(off(i0 * w0, j0 * w0, y0), off(i1 * w0, j1 * w0, y0), 0.05, C.steel, 3);
                }
            }
            b.box(p.x, p.z, foot, Math.max(foot + 0.6, ground + 0.5), base + 0.8, base + 0.8, yaw, C.concrete);
            // (the head: a girder across both lanes, a saddle under each lane's ropes, a walkway)
            b.box(p.x, p.z, headY, headY + 0.7, K.gauge + 2.4, 1.2, yaw, C.steelDark);
            for (const side of [-1, 1]) {
                const [x, , z] = off(side * half, 0, 0);
                b.box(x, z, headY + 0.7, top - 0.05, 0.5, 4, yaw, C.steelDark);
                b.member(off(side * half, -2, top - 0.05), off(side * half, 2, top - 0.05), 0.12, C.steel, 6);
            }
            b.box(p.x, p.z, headY - 0.1, headY, K.gauge + 2.4, 2.6, yaw, C.steel, { colours: null });
        } else if (K.pylon === 'tube') {
            const r0 = K.gauge > 5.5 ? 0.55 : 0.42, r1 = r0 * 0.75, arm = top - 0.9;
            b.column(p.x, p.z, foot, arm, r0, r1, C.steel, 10);
            b.box(p.x, p.z, foot, Math.max(foot + 0.5, (p.ground !== undefined ? p.ground : foot) + 0.4), r0 * 3.2, r0 * 3.2, yaw, C.concrete);
            // (a crossarm, then a train of sheaves under each lane: the rope runs over them)
            b.box(p.x, p.z, arm - 0.25, arm + 0.25, K.gauge + 1.2, 0.5, yaw, C.steel);
            for (const side of [-1, 1]) {
                const [x, , z] = off(side * half, 0, 0);
                b.box(x, z, arm + 0.25, top - 0.25, 0.18, 0.4, yaw, C.steel);
                b.box(x, z, top - 0.45, top - 0.05, 0.3, 3.2, yaw, C.steelDark);
                for (const j of [-1.2, -0.4, 0.4, 1.2]) { const [wx, , wz] = off(side * half, j, 0); b.column(wx, wz, top - 0.3, top - 0.05, 0.2, 0.2, C.steel, 6); }
            }
            // (a ladder's rail up the column)
            const [lx, , lz] = off(0, -r0 - 0.2, 0);
            b.member([lx, foot + 2, lz], [lx, arm - 0.3, lz], 0.03, C.steelDark, 3);
        } else {
            const arm = top - 0.6;
            b.column(p.x, p.z, foot, arm, 0.18, 0.13, C.steel, 6);
            b.box(p.x, p.z, arm - 0.12, arm + 0.12, K.gauge + 0.6, 0.25, yaw, C.steel);
            for (const side of [-1, 1]) {
                const [x, , z] = off(side * half, 0, 0);
                b.box(x, z, arm + 0.12, top - 0.05, 0.14, 1.2, yaw, C.steelDark);
            }
        }
    }

    // A station: a plinth from its foot to its floor, walls of the region's kind (concrete or rendered for a tram and a
    // gondola, timber for a drag lift's and a goods line's hut, an open canopy on posts for a chairlift), a low metal
    // roof, a dark opening where the ropes come in; a loop's wheel; `far` a plain box only
    station(b, line, p, index, far = false) {
        const C = WorldCableCars.COLOURS, K = line.K;
        // (at least as wide as its lanes and a walkway either side: the ropes come in through its end wall)
        const box = { ...p.box, w: Math.max(p.box.w, line.kind === 'chair' ? p.box.w : K.gauge + 3) };
        const yaw = p.heading, floor = p.floor, foot = p.foot;
        // (a raised station's rope stands higher over its floor: its walls rise with it)
        const H = Math.max(p.y - floor + 2.5, line.service ? K.height * 0.75 : Math.max(K.height, Math.min(K.height * 1.6, Math.sqrt(box.w * box.d) * 0.45)));
        const timber = line.kind === 'drag' || line.kind === 'goods';
        const walls = timber ? C.timber : line.kind === 'tram' && p.station === 'mountain' ? C.concrete : C.wall;
        const roofTop = floor + H + (far ? 0 : Math.min(2, box.w * 0.08));
        if (far) {
            b.box(box.x, box.z, foot, floor + H, box.w, box.d, yaw, walls, { topColour: C.roof });
            return;
        }
        b.box(box.x, box.z, foot, floor + 0.05, box.w + 0.4, box.d + 0.4, yaw, C.plinth, { top: false });
        // (which ends of the box the ropes come through: toward the next point, and for a middle station both)
        const ends = index === 0 ? [1] : index === line.points.length - 1 ? [-1] : [-1, 1];
        const open = K.gauge + 3, openLow = Math.max(floor + 0.5, p.y - K.hang - 0.6), openTop = Math.min(floor + H - 0.6, p.y + 1.2);
        if (line.kind === 'chair') {
            // (the open shelter: four posts, a flat roof over the wheel, an operator's hut at the side)
            for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
                const x = box.x + (i * box.w / 2 - i * 0.3) * Math.cos(yaw) + (j * box.d / 2 - j * 0.3) * Math.sin(yaw);
                const z = box.z - (i * box.w / 2 - i * 0.3) * Math.sin(yaw) + (j * box.d / 2 - j * 0.3) * Math.cos(yaw);
                b.box(x, z, floor, floor + H - 0.4, 0.3, 0.3, yaw, C.steel);
            }
            b.box(box.x, box.z, floor + H - 0.4, floor + H, box.w + 0.6, box.d + 0.6, yaw, C.roof, { bottom: true });
            b.box(box.x, box.z, floor, floor + 0.35, box.w, box.d, yaw, C.concrete);
            const hx = box.x + (box.w / 2 + 1.6) * Math.cos(yaw), hz = box.z - (box.w / 2 + 1.6) * Math.sin(yaw);
            b.box(hx, hz, floor, floor + 2.6, 2.8, 3.2, yaw, C.wall, { topColour: C.roof });
        } else {
            // (the walls in courses: the face toward the ropes with its opening cut in, the other three whole; a band
            // of windows along the sides; the opening's back 2 m in, dark)
            const cs = Math.cos(yaw), sn = Math.sin(yaw);
            const at = (i, j, y) => [box.x + i * cs + j * sn, y, box.z - i * sn + j * cs];
            const hw = box.w / 2, hd = box.d / 2, roof = floor + H;
            const win = line.kind === 'drag' || line.kind === 'goods' ? null : [floor + H * 0.5, floor + H * 0.72];
            // (a concrete base course to 1.2 m, the wall, a band of windows, the wall to the eaves)
            const base = Math.min(floor + 1.2, (win ? win[0] : roof) - 0.2);
            const bands = win ? [[floor, base, C.concrete], [base, win[0], walls], [win[0], win[1], C.glass], [win[1], roof, walls]] : [[floor, base, C.concrete], [base, roof, walls]];
            // (a wall from (u0) to (u1) along its face, `point(u, y)`: the band of windows is cut into windows 2.4 m wide
            // with piers of 1.2 m between them and at its ends)
            const wall = (point, u0, u1) => {
                for (const [y0, y1, c] of bands) {
                    if (c !== C.glass) { b.quad(point(u0, y0), point(u1, y0), point(u1, y1), point(u0, y1), c); continue; }
                    const span = Math.abs(u1 - u0), n = Math.max(1, Math.floor((span - 1.2) / 3.6)), pier = (span - n * 2.4) / (n + 1), dir = Math.sign(u1 - u0);
                    let u = u0;
                    for (let k = 0; k <= n; k++) {
                        b.quad(point(u, y0), point(u + dir * pier, y0), point(u + dir * pier, y1), point(u, y1), walls);
                        u += dir * pier;
                        if (k === n) break;
                        b.quad(point(u, y0), point(u + dir * 2.4, y0), point(u + dir * 2.4, y1), point(u, y1), C.glass);
                        u += dir * 2.4;
                    }
                }
            };
            for (const side of [-1, 1]) wall((u, y) => at(side * hw, u, y), -side * hd, side * hd);
            for (const j of [-1, 1]) {
                const y = j * hd;
                if (!ends.includes(j)) { wall((u, yy) => at(u, y, yy), j * hw, -j * hw); continue; }
                const ow = Math.min(open, box.w - 1) / 2;
                b.quad(at(-hw, y, floor), at(-ow, y, floor), at(-ow, y, roof), at(-hw, y, roof), walls);
                b.quad(at(ow, y, floor), at(hw, y, floor), at(hw, y, roof), at(ow, y, roof), walls);
                b.quad(at(-ow, y, floor), at(ow, y, floor), at(ow, y, openLow), at(-ow, y, openLow), walls);
                b.quad(at(-ow, y, openTop), at(ow, y, openTop), at(ow, y, roof), at(-ow, y, roof), walls);
                const back = y - j * 2;
                b.quad(at(-ow, back, openLow), at(ow, back, openLow), at(ow, back, openTop), at(-ow, back, openTop), C.dark);
                b.quad(at(-ow, y, openLow), at(-ow, back, openLow), at(-ow, back, openTop), at(-ow, y, openTop), C.dark);
                b.quad(at(ow, back, openLow), at(ow, y, openLow), at(ow, y, openTop), at(ow, back, openTop), C.dark);
                b.quad(at(-ow, back, openLow), at(ow, back, openLow), at(ow, y, openLow), at(-ow, y, openLow), C.concrete);
                b.quad(at(-ow, y, openTop), at(ow, y, openTop), at(ow, back, openTop), at(-ow, back, openTop), C.dark);
            }
            // (a low ridge along the box, the roof's eaves past the walls)
            const eave = 1.1, ridge = roofTop;
            const r = (i, j, y) => at(i, j, y);
            b.quad(r(-hw - eave, -hd - eave, roof), r(-hw - eave, hd + eave, roof), r(0, hd + eave, ridge), r(0, -hd - eave, ridge), C.roof);
            b.quad(r(hw + eave, hd + eave, roof), r(hw + eave, -hd - eave, roof), r(0, -hd - eave, ridge), r(0, hd + eave, ridge), C.roof);
            b.tri(r(-hw, -hd, roof), r(hw, -hd, roof), r(0, -hd, ridge), walls);
            b.tri(r(hw, hd, roof), r(-hw, hd, roof), r(0, hd, ridge), walls);
            b.quad(r(-hw - eave, -hd - eave, roof - 0.25), r(hw + eave, -hd - eave, roof - 0.25), r(hw + eave, hd + eave, roof - 0.25), r(-hw - eave, hd + eave, roof - 0.25), C.roof);
        }
        // (a loop's wheel at the rope's height, the cabins turn round it)
        if (line.K.motion === 'loop' || line.K.motion === 'still') {
            if (index === 0 || index === line.points.length - 1) {
                const r = K.gauge / 2;
                b.column(p.x, p.z, p.y - 0.35, p.y + 0.05, r + 0.15, r + 0.15, C.steelDark, 16);
                b.column(p.x, p.z, floor, p.y - 0.35, 0.35, 0.3, C.steel, 8);
            }
        }
    }

    // The near mesh's part for one line, kept: its pylons, stations and cabins
    nearArrays(line, detailed) {
        const key = `${line.index}:${detailed ? 1 : 0}`;
        if (this.cache.has(key)) return this.cache.get(key);
        const b = WorldCableCars.builder(false);
        line.points.forEach((p, k) => (p.station ? this.station(b, line, p, k) : this.pylon(b, line, p)));
        for (const c of line.cabins) {
            const path = line.paths[c.path];
            b.moving([path.start, path.points.length, path.length, c.mode], [c.phase, c.speed, c.accel || 1, c.dwell || 0]);
            this.cabin(b, line, line.K.cabin, detailed);
            b.still();
        }
        const arrays = b.arrays();
        this.cache.set(key, arrays);
        return arrays;
    }

    // The far boxes of the stations of the lines not near
    farArrays(lines) {
        const b = WorldCableCars.builder(false);
        for (const line of lines) line.points.forEach((p, k) => { if (p.station) this.station(b, line, p, k, true); });
        return b.arrays();
    }

    // The ropes of every line: each lane's ropes, a pixel wide, faded by their width
    ropeGeometry() {
        const b = WorldCableCars.builder(true);
        for (const line of this.lines) {
            const K = line.K;
            b.width(K.rope * 1.5);
            for (const lane of [line.left, line.right]) {
                for (const drop of K.ropes) for (let k = 0; k + 1 < lane.length; k++) {
                    b.seg([lane[k][0], lane[k][1] - drop, lane[k][2]], [lane[k + 1][0], lane[k + 1][1] - drop, lane[k + 1][2]], WorldCableCars.COLOURS.rope);
                }
            }
        }
        return b.geometry();
    }

    // The far lines' pylons (an upright and its arm) and cabins (an upright from the grip to the floor, moving)
    stickGeometry(lines) {
        const b = WorldCableCars.builder(true);
        const C = WorldCableCars.COLOURS;
        for (const line of lines) {
            const K = line.K;
            for (const p of line.points) {
                if (p.station) continue;
                const cs = Math.cos(p.heading), sn = Math.sin(p.heading), half = K.gauge / 2 + 0.5;
                b.width(K.pylon === 'lattice' ? Math.max(1.5, 0.08 * (p.y - p.foot)) : K.pylon === 'tube' ? 1 : 0.35);
                b.seg([p.x, p.foot, p.z], [p.x, p.y, p.z], C.steel);
                b.width(0.6).seg([p.x - half * cs, p.y - 0.6, p.z + half * sn], [p.x + half * cs, p.y - 0.6, p.z - half * sn], C.steel);
            }
            for (const c of line.cabins) {
                const path = line.paths[c.path];
                b.moving([path.start, path.points.length, path.length, c.mode], [c.phase, c.speed, c.accel || 1, c.dwell || 0]);
                b.width(line.kind === 'tram' ? 3 : line.kind === 'gondola' ? 1.9 : line.kind === 'chair' ? 1.6 : 0.4);
                b.seg([0, line.K.cable > 5 ? -line.K.hang * 0.45 : -0.5, 0], [0, -line.K.hang, 0], line.kind === 'chair' ? C.seat : C.paint[line.hash % C.paint.length]);
                b.still();
            }
        }
        return b.geometry();
    }

    // How far (x, z) is from a line: from the nearest of its spans
    static distance(l, x, z) {
        let best = Infinity;
        for (let k = 0; k + 1 < l.points.length; k++) {
            const a = l.points[k], b = l.points[k + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz;
            const t = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2)) : 0;
            best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t));
        }
        return best;
    }

    // The lines within NEAR_M of (x, z), each with whether its cabins are the model's (within CABIN_M)
    nearLines(x, z) {
        const R = WorldCableCars.NEAR_M, out = [];
        for (const l of this.lines) {
            if (x < l.box[0] - R || x > l.box[2] + R || z < l.box[1] - R || z > l.box[3] + R) continue;
            const d = WorldCableCars.distance(l, x, z);
            if (d < R) out.push({ line: l, detailed: d < WorldCableCars.CABIN_M });
        }
        return out;
    }

    // Draws the near lines whole and the rest as lines and boxes (when the near set changed)
    rebuild(near) {
        const set = new Set(near.map(n => n.line));
        const far = this.lines.filter(l => !set.has(l));
        const geometry = WorldCableCars.joined([...near.map(n => this.nearArrays(n.line, n.detailed)), this.farArrays(far)], false);
        if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); }
        this.mesh = new THREE.Mesh(geometry, this.meshMaterial);
        this.mesh.name = 'cablecars';
        this.mesh.frustumCulled = false;
        this.mesh.castShadow = false;
        this.mesh.receiveShadow = false;
        this.mesh.userData.skipCulling = true;
        this.mesh.visible = geometry.attributes.position.count > 0;
        this.group.add(this.mesh);
        if (this.sticks) { this.group.remove(this.sticks); this.sticks.geometry.dispose(); }
        this.sticks = this.lineObject(this.stickGeometry(far), 'cablecar-sticks');
        this.group.add(this.sticks);
        this.near = near;
    }

    // Each frame: the time; the near set every NEAR_EVERY_S round the camera. `pixels` the drawing buffer's height
    update(dt, camera, pixels = null) {
        if (!this.lines.length || !camera) return;
        this.time += Number.isFinite(dt) ? dt : 0;
        this.uniforms.uCableTime.value = this.time;
        if (pixels && camera.fov) this.uniforms.uCablePx.value = pixels / (2 * Math.tan((camera.fov * Math.PI) / 360));
        const at = camera.position;
        if (this.time - this.nearAt < WorldCableCars.NEAR_EVERY_S && this.near) return;
        this.nearAt = this.time;
        const near = this.nearLines(at.x, at.z);
        if (!this.near || near.length !== this.near.length || near.some((n, k) => n.line !== this.near[k].line || n.detailed !== this.near[k].detailed)) this.rebuild(near);
    }

    // Stations and pylons stop the bike as a building does (Scenery.houseAt asks the props first, as for the forts)
    chainSolids() {
        const scenery = this.env && this.env.scenery;
        if (!scenery || !this.solids.length) return;
        const before = scenery.props;
        scenery.props = { at: (x, z, margin = 0) => this.at(x, z, margin) || (before && before.at ? before.at(x, z, margin) : null) };
    }

    at(x, z, margin = 0) {
        for (const line of this.lines) {
            const R = 40 + margin;
            if (x < line.box[0] - R || x > line.box[2] + R || z < line.box[1] - R || z > line.box[3] + R) continue;
            for (const w of line.solids) {
                const dx = x - w.x, dz = z - w.z;
                if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
                const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
                if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return w;
            }
        }
        return null;
    }

    dispose() {
        if (this.group.parent) this.group.parent.remove(this.group);
        for (const o of [this.mesh, this.sticks, this.ropes]) if (o) o.geometry.dispose();
        if (this.uniforms.tCablePath.value) this.uniforms.tCablePath.value.dispose();
        this.cache.clear();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldCableCars };
