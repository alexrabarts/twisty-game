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
    // The largest outline a chairlift's open shelter has, in square metres; past it the station is a hall
    static get SHELTER_M2() { return 260; }
    static get CABIN_M() { return 450; }
    // The stand-in colour of the faces the game paints in a model (tools/blender/cablecars.py PAINT), sRGB
    static get PAINT() { return [0xA6 / 255, 0x26 / 255, 0x1F / 255]; }
    // The stand-in colour of a model's glass (tools/blender/cablecars.py GLASS): its faces reflect the sky
    static get GLASS() { return [0x7B / 255, 0x8C / 255, 0x98 / 255]; }
    // How often the near set is read again
    static get NEAR_EVERY_S() { return 0.5; }
    // The metres between two points of a lane's path in the path texture
    static get PATH_STEP_M() { return 2; }
    static get PATH_W() { return 1024; }
    // A line segment's least opacity, however thin it is in pixels
    static get MIN_ALPHA() { return 0.3; }

    // Each kind: `gauge` and `hang` as the importer's (tools/world/cablecars.mjs KINDS); `motion` 'loop' (cabins round
    // both lanes at `speed`, `spacing` apart), 'shuttle' (`count` cabins, one a lane, to and fro at `speed` with `accel`
    // and `dwell` s at each end) or 'still' (hangers at rest `spacing` apart: a drag lift does not run in summer);
    // `pylon` its pylon's build; `ropes` per lane (a tram's track ropes and its haul rope); `rope` a rope's width
    // (the spacing is a summer day's: a lift carries few then, and hung as close as for the skiers the chairs filled the sky)
    static get KINDS() {
        return Object.freeze({
            tram: Object.freeze({ gauge: 10, hang: 8.5, motion: 'shuttle', count: 2, speed: 10, accel: 0.6, dwell: 30, pylon: 'lattice', ropes: [0, 0.5], rope: 0.055, cabin: 'cabin_tram', cable: 9, height: 12 }),
            gondola: Object.freeze({ gauge: 6, hang: 4.4, motion: 'loop', speed: 5, spacing: 180, pylon: 'tube', ropes: [0], rope: 0.052, cabin: 'cabin_gondola', cable: 5.5, height: 8 }),
            chair: Object.freeze({ gauge: 5, hang: 2.9, motion: 'loop', speed: 4, spacing: 80, pylon: 'tube', ropes: [0], rope: 0.045, cabin: 'chair', cable: 4.5, height: 6 }),
            drag: Object.freeze({ gauge: 2.4, hang: 2.2, motion: 'still', speed: 0, spacing: 45, pylon: 'mast', ropes: [0], rope: 0.022, cabin: 'tbar', cable: 3.5, height: 3 }),
            goods: Object.freeze({ gauge: 1.6, hang: 2.4, motion: 'shuttle', count: 1, speed: 3, accel: 0.3, dwell: 40, pylon: 'mast', ropes: [0, 0.4], rope: 0.03, cabin: 'carrier', cable: 3.5, height: 4 })
        });
    }
    // A service line (a lift that carries goods and crews, not the public): a smaller cabin, a slower trip
    static get SERVICE() { return Object.freeze({ speed: 6, dwell: 45, scale: 0.6 }); }

    // The colours (sRGB): galvanised steel, a rope, concrete, a station's rendered walls, a timber hut, a metal roof,
    // the dark of an opening, glass, and the cabins' paint (by a hash of the line)
    // (one object for good: a face's surface is looked up by its colour's own array, WorldCableCars.builder, and a new
    // table on each call left every face with no surface)
    static get COLOURS() {
        return WorldCableCars.colours || (WorldCableCars.colours = Object.freeze({
            steel: [0.5, 0.5, 0.47], steelDark: [0.33, 0.33, 0.32], rope: [0.3, 0.3, 0.31], concrete: [0.62, 0.61, 0.58], plinth: [0.47, 0.46, 0.43],
            wall: [0.68, 0.67, 0.64], inside: [0.36, 0.36, 0.35], machine: [0.3, 0.36, 0.33], timber: [0.37, 0.28, 0.2], roof: [0.46, 0.47, 0.48], dark: [0.1, 0.1, 0.11], glass: [0.3, 0.34, 0.37], sky: [0.62, 0.66, 0.7],
            seat: [0.17, 0.19, 0.22], paint: [[0.63, 0.13, 0.11], [0.74, 0.75, 0.74], [0.2, 0.33, 0.24], [0.17, 0.25, 0.42]]
        }));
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
        this.uniforms.uCableRows = { value: this.uniforms.tCablePath.value?.image.height || 1 };
        this.group = new THREE.Group();
        this.group.name = 'world-cablecars';
        this.meshMaterial = this.material(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), false);
        // (every face is wound inward, WorldCableCars.builder: the shadow pass draws the sides away from the sun. Drawn from both
        // sides, the lit walls stood in their own shadow, in stripes)
        this.meshMaterial.shadowSide = THREE.FrontSide;
        this.lineMaterial = this.material(new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }), true);
        this.ropes = this.lineObject(this.ropeGeometry(), 'cablecar-ropes');
        this.group.add(this.ropes);
        this.ropeShadow = new THREE.Mesh(this.ropeShadowGeometry(), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
        Object.assign(this.ropeShadow, { name: 'cablecar-rope-shadows', castShadow: true, frustumCulled: false });
        this.ropeShadow.userData.skipCulling = true;
        this.group.add(this.ropeShadow);
        this.cache = new Map();
        this.near = null;
        this.nearAt = -Infinity;
        this.mesh = null;
        this.sticks = null;
        this.solids = this.lines.flatMap(l => l.solids);
        this.chainSolids();
        if (env && env.group) env.group.add(this.group);
    }

    // The mapped buildings that a line ends in on a road, each set clear of it (its valley station): `slide`
    // metres up its line, there on the land (`floor`) in a hut of its own size (`w`, `d`); `gauge` the lanes' where the
    // hall must be narrower, `nose` its canopy's reach; `back` cut from the hall's closed end
    //   14AF3C30  the goods line above Wassen: its house lies across the ride
    //   80C3E944  the tram at Innertkirchen: a side road goes round the hall in a tight bend
    //   04EDACBC  the tram at the Grimsel: a corner of the hall stands on a side road
    //   63B678AB  the tram at Airolo: a corner of the canopy hung over a side road
    //   00EDF2AF  a tram whose mountain hall, as wide as its lanes, stood 0.4 m over a side road's edge
    static get FITTED() {
        return Object.freeze({
            '14AF3C30': Object.freeze({ slide: 20, w: 7, d: 8, floor: 1275.4, foot: 1262 }),
            '80C3E944': Object.freeze({ gauge: 6, nose: 1 }),
            '04EDACBC': Object.freeze({ back: 4 }),
            '63B678AB': Object.freeze({ nose: 0.4 }),
            '00EDF2AF': Object.freeze({ gauge: 9 })
        });
    }

    static fit(p, q, fitted) {
        const l = Math.hypot(q.x - p.x, q.z - p.z) || 1, ux = (q.x - p.x) / l, uz = (q.z - p.z) / l, out = { ...p, box: { ...p.box } };
        if (fitted.slide) {
            out.x += ux * fitted.slide;
            out.z += uz * fitted.slide;
            out.y = fitted.floor + (p.y - p.floor);
            out.floor = fitted.floor;
            out.foot = fitted.foot;
            out.box = { x: out.x, z: out.z, w: fitted.w, d: fitted.d };
        }
        if (fitted.back) {
            out.box.d -= fitted.back;
            out.box.x += ux * fitted.back / 2;
            out.box.z += uz * fitted.back / 2;
        }
        return out;
    }

    // A line ready to draw: its points, its lanes as paths, its cabins
    prepare(raw, index) {
        const fitted = WorldCableCars.FITTED[raw.id] || null;
        const K = fitted && fitted.gauge ? { ...WorldCableCars.KINDS[raw.kind], gauge: fitted.gauge } : WorldCableCars.KINDS[raw.kind];
        const service = !!raw.service;
        const points = raw.points.map(p => ({ ...p, station: p.station || null }));
        if (fitted) points.forEach((p, k) => { if (p.station === 'valley') points[k] = WorldCableCars.fit(p, points[k ? k - 1 : 1], fitted); });
        const sags = raw.sags || points.slice(1).map(() => 0);
        const hash = WorldCableCars.hash(raw.id);
        const line = { id: raw.id, kind: raw.kind, K, closed: !!raw.closed, service, points, sags, hash, index, nose: fitted && fitted.nose !== undefined ? fitted.nose : 3 };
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
uniform float uCableRows;
uniform float uCableTime;
uniform float uDrop;
attribute vec4 aPath;
attribute vec4 aMove;
vec3 cableAt;
float cableC = 1.0, cableS = 0.0;
vec3 cableTexel(float i) {
    const float width = ${f(WorldCableCars.PATH_W)};
    vec2 at = vec2(mod(i, width), floor(i / width));
#if __VERSION__ >= 300
    return texelFetch(tCablePath, ivec2(at), 0).xyz;
#else
    return texture2D(tCablePath, (at + 0.5) / vec2(width, uCableRows)).xyz;
#endif
}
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
                shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCableA;\nuniform float uCableMinA;')
                    .replace('#include <color_fragment>', '#include <color_fragment>\n// (a thread under a pixel is seen by the sky\'s light on it: it greys as it thins, so it shows on a dark hill)\ndiffuseColor.rgb = mix(vec3(0.15), diffuseColor.rgb, smoothstep(uCableMinA, 1.0, vCableA));\ndiffuseColor.a *= vCableA;');
            } else {
                // (the surfaces: concrete, render, a roof's sheets and boards, WorldCableCars.builder; glass
                // that holds the sky by the angle it is seen at, a lit inside; read in the world's metres)
                vs = vs.replace('#include <common>', '#include <common>\nattribute float aSurf;\nvarying float vSurf;\nvarying vec3 vCableWorld;\nvarying vec3 vCableNormal;')
                    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSurf = aSurf;\nvCableWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvCableNormal = normalize(mat3(modelMatrix) * objectNormal);');
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', `#include <common>
varying float vSurf;
varying vec3 vCableWorld;
varying vec3 vCableNormal;
float cableHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cableNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cableHash(i), cableHash(i + vec2(1.0, 0.0)), f.x), mix(cableHash(i + vec2(0.0, 1.0)), cableHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float cableLine(float v, float every, float width) { float f = abs(fract(v / every + 0.5) - 0.5) * every; float w = max(width, fwidth(v) * 0.75); return 1.0 - smoothstep(w * 0.5, w, f); }`)
                    .replace('#include <color_fragment>', `#include <color_fragment>
if (vSurf > 0.5 && (vSurf < 1.5 || vSurf > 3.5)) {
    vec3 n = normalize(vCableNormal);
    float level = step(0.9, abs(n.y)), away = length(vViewPosition);
    vec2 t = level > 0.5 ? vec2(1.0, 0.0) : normalize(vec2(-n.z, n.x) + vec2(1e-5, 0.0));
    float u = dot(vCableWorld.xz, t), y = level > 0.5 ? vCableWorld.z : vCableWorld.y;
    float near = 1.0 - smoothstep(25.0, 90.0, away), fade = 1.0 - smoothstep(60.0, 300.0, away);
    // (what every wall has: tones a few metres across, and the rain's streaks down it)
    float blotch = cableNoise(vec2(u, y) * 0.45) * 0.6 + cableNoise(vec2(u, y) * 1.7) * 0.4 - 0.5;
    float streak = smoothstep(0.55, 0.95, cableNoise(vec2(u * 2.6, y * 0.18 + 3.0))) * (1.0 - level);
    float dark = 0.0;
    if (vSurf < 1.5) {
        // (concrete: the grain of its boards, 0.12 m each, its lifts and panels, the four tie holes of a panel)
        float board = cableHash(vec2(floor(y / 0.12), floor(u / 2.5))) - 0.5;
        vec2 q = abs(fract(vec2(u / 1.25, y / 1.25)) - 0.5) * 1.25;
        float hole = 1.0 - smoothstep(0.03, 0.045, length(q - vec2(0.3)));
        dark = max(cableLine(y, 1.25, 0.03), cableLine(u, 2.5, 0.025)) * 0.24 + streak * 0.2 - blotch * 0.22;
        dark += near * (board * 0.1 + cableLine(y, 0.12, 0.012) * 0.12 + hole * 0.45) * (1.0 - level);
    } else if (vSurf < 4.5) {
        // (render: its grain, a day's work ending in a faint line)
        dark = streak * 0.16 - blotch * 0.16 + cableLine(y, 2.9, 0.02) * 0.12 + near * (cableNoise(vec2(u, y) * 24.0) - 0.5) * 0.16;
    } else if (vSurf < 5.99) {
        // (the roof's sheets: a raised seam every 0.6 m along the building, each sheet a tone of its own)
        float turn = (vSurf - 5.05) / 0.9 * 3.14159265;
        float across = level > 0.5 ? dot(vCableWorld.xz, vec2(cos(turn), -sin(turn))) : u;
        float seam = cableLine(across, 0.6, 0.05);
        dark = seam * 0.34 - cableLine(across + 0.05, 0.6, 0.03) * 0.16 * near + (cableHash(vec2(floor(across / 0.6 + 0.5), 3.0)) - 0.5) * 0.12 - blotch * 0.2;
    } else {
        // (boards up the wall, 0.17 m each: each its own tone, its grain, the gap between two)
        float board = floor(u / 0.17 + 0.5);
        dark = cableLine(u, 0.17, 0.018) * 0.5 * fade + (cableHash(vec2(board, 5.0)) - 0.5) * 0.34 - blotch * 0.2;
        dark += near * (cableNoise(vec2(u * 45.0, y * 1.6 + board * 7.0)) - 0.5) * 0.3;
    }
    diffuseColor.rgb *= 1.0 - fade * clamp(dark, -0.25, 0.7);
}`)
                    .replace('#include <opaque_fragment>', `#include <opaque_fragment>
if (vSurf > 1.5 && vSurf < 2.5) {
    vec3 v = normalize(vViewPosition);
    float facing = abs(dot(normalize(vNormal), v));
    float fresnel = 0.45 + 0.5 * pow(1.0 - facing, 2.0);
    vec3 sky = mix(vec3(0.07, 0.08, 0.09), uHazeColor * 1.3, clamp(0.35 + 0.5 * normalize(vCableNormal).y + 0.3 * (1.0 - facing), 0.0, 1.0));
    gl_FragColor.rgb = mix(gl_FragColor.rgb * 0.6, sky, fresnel);
} else if (vSurf > 2.5 && vSurf < 3.5) {
    gl_FragColor.rgb += diffuseColor.rgb * 0.35;
}`);
                vs = vs.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\ncableSetup();\nif (aPath.w > 0.5) objectNormal = cableTurn(objectNormal);')
                    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${place}`)
                    .replace('#include <project_vertex>', `#include <project_vertex>\n${drop}`);
            }
            shader.vertexShader = vs;
        };
        material.customProgramCacheKey = () => `cablecars3|${lines ? 'lines' : 'mesh'}`;
        material.needsUpdate = true;
        return typeof LandShade !== 'undefined' && LandShade.haze ? LandShade.haze(material) : material;
    }

    // The sun's depth pass for the near mesh: the same motion and drop as its material (WorldCableCars.GLSL)
    depth() {
        const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
        const uniforms = this.uniforms;
        material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, uniforms);
            shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${WorldCableCars.GLSL}`)
                .replace('#include <begin_vertex>', '#include <begin_vertex>\ncableSetup();\nif (aPath.w > 0.5) transformed = cableAt + cableTurn(transformed);');
        };
        material.customProgramCacheKey = () => 'cablecars|depth';
        return material;
    }

    // sRGB to the linear values the renderer lights (the geometry says its colours are linear: Graphics.fixColorSpaces)
    static linear(c) { return c.map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); }

    // A buffer of triangles (or segments) with the motion attributes; colours in sRGB, kept linear
    static builder(lines = false) {
        const pos = [], nor = [], col = [], path = [], move = [], width = [], surf = [];
        // (each colour's surface in the shader: 1 concrete cast in boards, its joints, tie holes and stains; 2 glass, the
        // sky in it; 3 a lit inside; 4 render; 5 a metal roof, its seams along the building, whose turn is the fraction;
        // 6 boards)
        const C = WorldCableCars.COLOURS, kinds = new Map([[C.wall, 4], [C.concrete, 1], [C.plinth, 1], [C.glass, 2], [C.sky, 2], [C.inside, 3], [C.roof, 5], [C.timber, 6]]);
        let turned = 0;
        const surface = c => { const kind = kinds.get(c) || 0; return kind === 5 ? 5.05 + 0.9 * turned : kind; };
        let anim = [0, 0, 0, 0], motion = [0, 0, 0, 0], w = 0;
        const lin = new Map();
        const colour = c => { const key = c.join(','); if (!lin.has(key)) lin.set(key, WorldCableCars.linear(c)); return lin.get(key); };
        const vertex = (p, n, c) => { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); const l = colour(c); col.push(l[0], l[1], l[2]); path.push(...anim); move.push(...motion); width.push(w); surf.push(surface(c)); };
        const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
        const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
        const b = {
            lines,
            count: () => pos.length / 3,
            moving(a, m) { anim = a; motion = m; return b; },
            still() { anim = [0, 0, 0, 0]; motion = [0, 0, 0, 0]; return b; },
            width(v) { w = v; return b; },
            // The building's heading, for what runs along it (a roof's seams)
            turn(yaw) { turned = (((yaw / Math.PI) % 1) + 1) % 1; return b; },
            tri(p, q, r, c) { const n = unit(cross(sub(q, p), sub(r, p))); vertex(p, n, c); vertex(q, n, c); vertex(r, n, c); return b; },
            quad(p, q, r, s, c) { b.tri(p, q, r, c); b.tri(p, r, s, c); return b; },
            // A quad shaded from `low` at its first edge (p, q) to `high` at its second (r, s): glass that takes the sky
            shade(p, q, r, s, low, high) {
                const n = unit(cross(sub(q, p), sub(r, p)));
                for (const [v, c] of [[p, low], [q, low], [r, high], [p, low], [r, high], [s, high]]) vertex(v, n, c);
                return b;
            },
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
                for (let k = 0; k < sides; k++) b.quad(A[(k + 1) % sides], A[k], B[k], B[(k + 1) % sides], c);
                return b;
            },
            // A tapered upright: radius r0 at y0, r1 at y1, `sides` faces, a cap on top
            column(x, z, y0, y1, r0, r1, c, sides = 8) {
                for (let k = 0; k < sides; k++) {
                    const a0 = (2 * Math.PI * k) / sides, a1 = (2 * Math.PI * (k + 1)) / sides;
                    const p = (a, r, y) => [x + Math.sin(a) * r, y, z + Math.cos(a) * r];
                    b.quad(p(a1, r0, y0), p(a0, r0, y0), p(a0, r1, y1), p(a1, r1, y1), c);
                    b.tri(p(a1, r1, y1), p(a0, r1, y1), [x, y1, z], c);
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
                if (!lines) g.setAttribute('aSurf', new THREE.Float32BufferAttribute(surf, 1));
                if (lines) g.setAttribute('aWidth', new THREE.Float32BufferAttribute(width, 1));
                g.userData.linearColors = true;
                return g;
            },
            arrays() { return { pos, nor, col, path, move, width, surf }; }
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
        if (!lines) g.setAttribute('aSurf', cat('surf', 1));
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
                const G = WorldCableCars.GLASS;
                tris.push([a.p, d.p, b.p, mean.every((v, i) => Math.abs(v - P[i]) < 0.02) ? 'paint' : mean.every((v, i) => Math.abs(v - G[i]) < 0.02) ? 'glass' : mean]);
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
            for (const [p, q, r, c] of own) b.tri(at(p), at(q), at(r), c === 'paint' ? paint : c === 'glass' ? C.glass : c);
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
            // (legs of angle section: two flanges at right angles along each corner, the faces braced in panels a
            // little taller than the face is wide, each crossed both ways, with a strut at each panel's foot; the
            // members are flat strips in the face's plane)
            const panels = Math.max(3, Math.round((headY - foot) / Math.max(2.2, base * 0.75)));
            const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
            const strip = (a, q, width, nx, nz) => {
                const d = [q[0] - a[0], q[1] - a[1], q[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1;
                // (in the face's plane, square to the member: the face's normal crossed with the member)
                let ux = nz * d[1] / l - 0, uy = (nx * d[2] - nz * d[0]) / l, uz = -nx * d[1] / l;
                const ul = Math.hypot(ux, uy, uz) || 1; ux *= width / 2 / ul; uy *= width / 2 / ul; uz *= width / 2 / ul;
                b.quad([a[0] - ux, a[1] - uy, a[2] - uz], [a[0] + ux, a[1] + uy, a[2] + uz], [q[0] + ux, q[1] + uy, q[2] + uz], [q[0] - ux, q[1] - uy, q[2] - uz], C.steel);
            };
            const faceNormal = (i0, j0, i1, j1) => { const ni = (i0 + i1) / 2, nj = (j0 + j1) / 2; return [ni * cs + nj * sn, -ni * sn + nj * cs]; };
            for (const [i, j] of corners) {
                const fl = 0.38;
                for (const [di, dj] of [[-i, 0], [0, -j]]) {
                    const a0 = off((i * base) / 2, (j * base) / 2, foot), a1 = off((i * tip) / 2, (j * tip) / 2, headY);
                    const b0 = off((i * base) / 2 + di * fl, (j * base) / 2 + dj * fl, foot), b1 = off((i * tip) / 2 + di * fl, (j * tip) / 2 + dj * fl, headY);
                    b.quad(a0, b0, b1, a1, C.steel);
                }
            }
            for (let k = 0; k < panels; k++) {
                const y0 = foot + ((headY - foot) * k) / panels, y1 = foot + ((headY - foot) * (k + 1)) / panels;
                const w0 = w(y0) / 2, w1 = w(y1) / 2;
                for (let f = 0; f < 4; f++) {
                    const [i0, j0] = corners[f], [i1, j1] = corners[(f + 1) % 4];
                    const [nx, nz] = faceNormal(i0, j0, i1, j1);
                    strip(off(i0 * w0, j0 * w0, y0), off(i1 * w1, j1 * w1, y1), 0.14, nx, nz);
                    strip(off(i1 * w0, j1 * w0, y0), off(i0 * w1, j0 * w1, y1), 0.14, nx, nz);
                    if (k > 0) strip(off(i0 * w0, j0 * w0, y0), off(i1 * w0, j1 * w0, y0), 0.12, nx, nz);
                }
            }
            b.box(p.x, p.z, foot, Math.max(foot + 0.6, ground + 0.5), base + 0.8, base + 0.8, yaw, C.concrete);
            // (the head: an open frame of two girders across both lanes, braced, a shoe under each lane's ropes on its
            // own short post, a railed walkway between the girders)
            const span = K.gauge / 2 + 1.2;
            for (const j of [-0.6, 0.6]) {
                b.member(off(-span, j, headY + 0.65), off(span, j, headY + 0.65), 0.1, C.steel);
                b.member(off(-span, j, headY), off(span, j, headY), 0.1, C.steel);
                for (let i = -span; i < span - 0.01; i += span / 3) b.member(off(i, j, headY), off(i + span / 3, j, headY + 0.65), 0.04, C.steel, 3);
            }
            for (const i of [-tip / 2, tip / 2]) for (const j of [-tip / 2, tip / 2]) b.member(off(i, j, headY), off(i * 0.4 + Math.sign(i) * span * 0.6, j * 0.4, headY + 0.65), 0.07, C.steel, 3);
            b.box(p.x, p.z, headY + 0.6, headY + 0.66, span * 2, 1.0, yaw, C.steelDark);
            for (const side of [-1, 1]) {
                const [x, , z] = off(side * half, 0, 0);
                b.box(x, z, headY + 0.66, top - 0.35, 0.3, 0.6, yaw, C.steelDark);
                // (the shoe: a curved run under the ropes, low at its ends)
                b.member(off(side * half, -2.2, top - 0.45), off(side * half, -0.8, top - 0.1), 0.14, C.steelDark, 6);
                b.member(off(side * half, -0.8, top - 0.1), off(side * half, 0.8, top - 0.1), 0.14, C.steelDark, 6);
                b.member(off(side * half, 0.8, top - 0.1), off(side * half, 2.2, top - 0.45), 0.14, C.steelDark, 6);
                b.member(off(side * half, -2.2, top - 0.45), off(side * half, 2.2, top - 0.45), 0.06, C.steelDark, 3);
            }
            b.member(off(-span, -0.6, headY + 1.6), off(span, -0.6, headY + 1.6), 0.03, C.steel, 3);
            b.member(off(-span, 0.6, headY + 1.6), off(span, 0.6, headY + 1.6), 0.03, C.steel, 3);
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
        // (centred across its line, its place along the line kept: a mapped building's middle off the line put the
        // ropes into its side wall)
        {
            const nx = Math.cos(p.heading), nz = -Math.sin(p.heading);
            const off = (box.x - p.x) * nx + (box.z - p.z) * nz;
            box.x -= nx * off;
            box.z -= nz * off;
        }
        const yaw = p.heading, floor = p.floor, foot = p.foot;
        b.turn(yaw);
        // (a raised station's rope stands higher over its floor: its walls rise with it)
        const H = Math.max(p.y - floor + 2.5, line.service ? K.height * 0.75 : Math.max(K.height, Math.min(K.height * 1.6, Math.sqrt(box.w * box.d) * 0.45)));
        const timber = line.kind === 'drag' || line.kind === 'goods';
        const walls = timber ? C.timber : line.kind === 'tram' && p.station === 'mountain' ? C.concrete : C.wall;
        const roofTop = floor + H + (far ? 0 : Math.min(2, box.w * 0.08));
        if (far) {
            // (as far off a station is a box in the shade of its walls under the haze: its render's white glowed)
            b.box(box.x, box.z, foot, floor + H, box.w, box.d, yaw, C.plinth, { topColour: C.roof });
            return;
        }
        // (which ends of the box the ropes come through: toward the next point, and for a middle station both)
        const ends = index === 0 ? [1] : index === line.points.length - 1 ? [-1] : [-1, 1];
        // (a chairlift's station in a building of the map's is a hall: drawn as a shelter it was a roof of 25 by 37 m on
        // four posts, the Oberalp's)
        if (line.kind === 'chair' && box.w * box.d < WorldCableCars.SHELTER_M2) {
            b.box(box.x, box.z, foot, floor + 0.05, box.w + 0.4, box.d + 0.4, yaw, C.plinth, { top: false });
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
            // A valley or mountain station of the region: a concrete base storey up to the platform, where the cabins
            // stand; over it the hall, its rope end open from wall to wall under a roof that runs out past it as a
            // canopy, glazing along its sides, a flat metal roof with eaves, and a machine room over its closed end
            const cs = Math.cos(yaw), sn = Math.sin(yaw);
            const at = (i, j, y) => [box.x + i * cs + j * sn, y, box.z - i * sn + j * cs];
            const hw = box.w / 2, hd = box.d / 2;
            const platform = Math.max(floor, Math.min(p.y - K.hang * (line.service ? WorldCableCars.SERVICE.scale : 1) - 0.1, p.y - 2));
            const roof = Math.max(p.y + 2.2, platform + 3.5);
            const nose = Math.min(line.nose, hd * 0.4), eave = 0.6, slab = 0.45;
            const base = timber ? C.plinth : C.concrete;
            // (the base storey, its foot to the platform, a door and two small windows on each long side)
            b.box(box.x, box.z, foot, platform, box.w, box.d, yaw, base, { top: false });
            if (platform - floor > 2.6) for (const side of [-1, 1]) {
                const i = side * (hw + 0.06);
                b.quad(at(i, -1, floor), at(i, 1, floor), at(i, 1, floor + 2.2), at(i, -1, floor + 2.2), C.dark);
            }
            // (the platform's slab, a ledge out past the walls all round and under the canopy: as wide as the walls, its
            // edge fought with theirs)
            const j0 = ends.includes(-1) ? -hd - nose : -hd, j1 = ends.includes(1) ? hd + nose : hd, ledge = 0.14;
            const [lx, , lz] = at(0, (j0 + j1) / 2, 0);
            b.box(lx, lz, platform - 0.05, platform + 0.25, box.w + 2 * ledge, j1 - j0 + 2 * ledge, yaw, C.plinth, { bottom: true });
            // (the hall's walls: the sides in courses with windows; the closed end with a door; each rope end open)
            const win = [platform + 1.1, Math.max(platform + 1.8, roof - 0.9)];
            const bands = timber ? [[platform, roof, walls]] : [[platform, win[0], walls], [win[0], win[1], C.glass], [win[1], roof, walls]];
            const wall = (point, u0, u1) => {
                for (const [y0, y1, c] of bands) {
                    if (c !== C.glass) { b.quad(point(u0, y0), point(u1, y0), point(u1, y1), point(u0, y1), c); continue; }
                    const span = Math.abs(u1 - u0), n = Math.max(1, Math.floor((span - 1) / 3.2)), pier = (span - n * 2.6) / (n + 1), dir = Math.sign(u1 - u0);
                    let u = u0;
                    for (let k = 0; k <= n; k++) {
                        b.quad(point(u, y0), point(u + dir * pier, y0), point(u + dir * pier, y1), point(u, y1), walls);
                        u += dir * pier;
                        if (k === n) break;
                        b.shade(point(u, y0), point(u + dir * 2.6, y0), point(u + dir * 2.6, y1), point(u, y1), C.glass, C.sky);
                        // (its frame, two uprights and a rail, and the sill under it, 0.06 m out)
                        const bar = (a0, a1, v0, v1, c) => b.quad(point(u + dir * a0, v0, 0.06), point(u + dir * a1, v0, 0.06), point(u + dir * a1, v1, 0.06), point(u + dir * a0, v1, 0.06), c);
                        for (const a of [0, 0.83, 1.69, 2.52]) bar(a, a + 0.08, y0, y1, C.steelDark);
                        for (const v of [y0, y1 - 0.08, ...(y1 - y0 > 2 ? [y0 + (y1 - y0) * 0.62] : [])]) bar(0.08, 2.52, v, v + 0.08, C.steelDark);
                        bar(-0.12, 2.72, y0 - 0.14, y0, C.plinth);
                        u += dir * 2.6;
                    }
                }
            };
            // (the side walls run out past an open end as the canopy's cheeks)
            for (const side of [-1, 1]) {
                wall((u, y, out = 0) => at(side * (hw + out), u, y), side < 0 ? j1 : j0, side < 0 ? j0 : j1);
            }
            for (const j of [-1, 1]) {
                const y = j * hd;
                if (!ends.includes(j)) {
                    wall((u, yy, out = 0) => at(u, y + j * out, yy), j * hw, -j * hw);
                    // (a door for the crew, in the wall between two windows)
                    const n = timber ? 0 : Math.max(1, Math.floor((box.w - 1) / 3.2)), pier = (box.w - n * 2.6) / (n + 1), wide = Math.min(1.1, n ? pier - 0.2 : 1.1) / 2;
                    const u = n ? j * hw - j * (Math.floor((n + 1) / 2) * (2.6 + pier) + pier / 2) : 0, out = y + j * 0.08;
                    b.quad(at(u + j * wide, out, platform + 0.25), at(u - j * wide, out, platform + 0.25), at(u - j * wide, out, platform + 2.3), at(u + j * wide, out, platform + 2.3), C.dark);
                    continue;
                }
                // (the rope end: the end wall closed round a mouth wide enough for both lanes, from the platform to
                // over the rope, its inside dark; a saddle beam across the mouth where the ropes turn level; two posts
                // carry the canopy at its front)
                // (one mouth for a loop's two lanes, which run close; one for each track of a tram, a pier between)
                const mTop = Math.min(roof - slab - 0.3, p.y + 1.6);
                const half = K.gauge / 2;
                // (none wider than the hall: a tram's lanes stand near its side walls, and what stands in a berth came out
                // through them)
                const most = hw - 0.4, mouths = line.kind === 'tram' ? [[Math.max(-most, -half - 2.2), -half + 2.2], [half - 2.2, Math.min(most, half + 2.2)]] : [[-Math.min(hw - 0.6, half + 1.6), Math.min(hw - 0.6, half + 1.6)]];
                // (how deep the mouth runs: past a loop's wheel at the rope's end, or a tram's berth, inside the walls)
                const pj = (p.x - box.x) * sn + (p.z - box.z) * cs;
                const reach = line.K.motion === 'loop' || line.K.motion === 'still' ? Math.abs(y - pj) + K.gauge / 2 + 1.5 : Math.min(hd * 1.2, 9);
                const deep = y - j * Math.min(reach, 2 * hd - 0.5);
                // (the wall: under and over each mouth, and the piers between and beside them)
                const edges = [-hw, ...mouths.flat().map(v => Math.max(-hw + 0.4, Math.min(hw - 0.4, v))), hw];
                for (let k = 0; k + 1 < edges.length; k++) {
                    const u0 = edges[k], u1 = edges[k + 1], inMouth = k % 2 === 1;
                    b.quad(at(j * u1, y, inMouth ? mTop : platform), at(j * u0, y, inMouth ? mTop : platform), at(j * u0, y, roof - slab), at(j * u1, y, roof - slab), walls);
                    if (!inMouth) continue;
                    b.quad(at(j * u1, deep, platform), at(j * u0, deep, platform), at(j * u0, deep, mTop), at(j * u1, deep, mTop), C.inside);
                    for (const u of [u0, u1]) b.quad(at(j * u, y, platform), at(j * u, deep, platform), at(j * u, deep, mTop), at(j * u, y, mTop), C.inside);
                    b.quad(at(j * u0, deep, mTop), at(j * u1, deep, mTop), at(j * u1, y, mTop), at(j * u0, y, mTop), C.inside);
                }
                const mw = Math.max(...mouths.flat().map(Math.abs));
                if (line.kind === 'tram') for (const [u0, u1] of mouths) {
                    const [bx, , bz] = at(j * (u0 + u1) / 2, deep + j * 0.3, 0);
                    b.box(bx, bz, platform + 0.6, platform + 1.0, u1 - u0 - 0.4, 0.4, yaw, C.steelDark);
                    // (the berth's machinery: the track ropes' anchor drum over the back, a drive housing beside it, a
                    // platform edge in a lighter stone)
                    const [ax, , az] = at(j * (u0 + u1) / 2, deep + j * 1.2, 0);
                    b.column(ax, az, p.y - 1.6, p.y + 0.2, 0.9, 0.9, C.steelDark, 10);
                    const [hx, , hz] = at(j * (u0 + 0.9), deep + j * 1.6, 0);
                    b.box(hx, hz, platform + 0.25, platform + 2.1, 1.4, 2.0, yaw, C.machine);
                    const [ex, , ez] = at(j * ((u0 + u1) / 2), y - j * 0.4, 0);
                    b.box(ex, ez, platform + 0.25, platform + 0.32, u1 - u0, 0.5, yaw, C.concrete);
                }
                const mouth = y + j * nose;
                for (const side of [-1, 1]) b.box(box.x + (side * (hw - 0.31)) * cs + mouth * sn, box.z - (side * (hw - 0.31)) * sn + mouth * cs, platform, roof - slab, 0.5, 0.5, yaw, walls);
                const [sx, , sz] = at(0, y + j * 0.6, 0);
                b.box(sx, sz, p.y - 0.75, p.y - 0.15, mw * 2 + 0.4, 0.6, yaw, C.steelDark);
                b.box(sx, sz, platform, p.y - 0.75, 0.4, 0.4, yaw, C.steelDark);
            }
            // (the flat roof: a slab with eaves past the walls and the canopy, its fascia the slab's own grey)
            b.box(box.x + ((j0 + j1) / 2) * sn, box.z + ((j0 + j1) / 2) * cs, roof - slab, roof, box.w + 2 * eave, j1 - j0 + 2 * eave, yaw, C.roof, { bottom: true });
            // (the gutters' pipes down the ends of the long sides)
            if (!timber) for (const i of [-1, 1]) for (const j of [j0 + 0.25, j1 - 0.25]) {
                const top = at(i * (hw + 0.24), j, roof - slab), low = at(i * (hw + 0.24), j, foot);
                b.member(low, top, 0.07, C.steelDark, 5);
            }
            // (the machine room over the closed end, or the middle of a middle station)
            if (!timber && box.d > 8) {
                const mj = ends.length === 1 ? -ends[0] * hd * 0.55 : 0, md = Math.min(box.d * 0.35, 9);
                b.box(box.x + mj * sn, box.z + mj * cs, roof, roof + 2.6, box.w * 0.55, md, yaw, walls, { topColour: C.roof });
                // (its louvres, and a vent's cowl on the roof beside it)
                for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
                    const i = side * (box.w * 0.275 + 0.06), y = roof + 0.8 + k * 0.32;
                    b.quad(at(i, mj - 0.9, y), at(i, mj + 0.9, y), at(i, mj + 0.9, y + 0.2), at(i, mj - 0.9, y + 0.2), C.steelDark);
                }
                const [vx, , vz] = at(hw * 0.75, mj, 0);
                b.box(vx, vz, roof, roof + 0.9, 0.9, 0.9, yaw, C.steelDark);
            }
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

    // What the ropes cast their shadows from: lines cast none, so a thin prism round each haul rope that is never drawn itself. ROPE_SHADOW_M
    // across: a rope 5 cm thick is under a texel of the shadow's map, and its shadow a row of dashes
    static get ROPE_SHADOW_M() { return 0.13; }
    ropeShadowGeometry() {
        const at = [], r = WorldCableCars.ROPE_SHADOW_M / 2;
        for (const line of this.lines) for (const lane of [line.left, line.right]) for (let k = 0; k + 1 < lane.length; k++) {
            const [p, q] = [lane[k], lane[k + 1]], l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, nx = -(q[2] - p[2]) / l * r, nz = (q[0] - p[0]) / l * r;
            // (one flat strip and one upright: seen from any side of the sun, one of the two is broad)
            for (const [x, y, z] of [[nx, 0, nz], [0, r, 0]]) {
                const a = [p[0] - x, p[1] - y, p[2] - z], b = [p[0] + x, p[1] + y, p[2] + z], c = [q[0] + x, q[1] + y, q[2] + z], d = [q[0] - x, q[1] - y, q[2] - z];
                at.push(...a, ...b, ...c, ...a, ...c, ...d);
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
        return geometry;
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
                // (a dot: wider than the cabin, so a far cabin keeps a pixel on its line)
                b.width(line.kind === 'tram' ? 6 : line.kind === 'gondola' ? 4 : line.kind === 'chair' ? 2.5 : 0.6);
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
        const old = [this.mesh, this.sticks];
        this.mesh = new THREE.Mesh(geometry, this.meshMaterial);
        this.mesh.name = 'cablecars';
        this.mesh.frustumCulled = false;
        // (the cabins, pylons and stations cast shadows: the sun's depth pass runs the same motion; the mesh is one
        // more draw in that pass, no more meshes)
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.mesh.customDepthMaterial = this.depthMaterial || (this.depthMaterial = this.depth());
        this.mesh.userData.skipCulling = true;
        this.group.add(this.mesh);
        this.sticks = this.lineObject(this.stickGeometry(far), 'cablecar-sticks');
        this.group.add(this.sticks);
        // (the lines whose level stays the same are in both meshes, which draw each other's pixels)
        ModelFade.exchange(this.group, old, [geometry.attributes.position.count > 0 ? this.mesh : null, this.sticks]);
        if (!geometry.attributes.position.count) this.mesh.visible = false;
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
        for (const o of [this.mesh, this.sticks, this.ropes, this.ropeShadow]) if (o) o.geometry.dispose();
        if (this.uniforms.tCablePath.value) this.uniforms.tCablePath.value.dispose();
        this.cache.clear();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldCableCars };
