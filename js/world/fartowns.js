// FarTowns: the villages of the valleys. The world's own houses (WorldData.buildings) end 200 m from the ride, and its
// scenery draws those within Scenery.HOUSE_OUT_M, so from a pass the valley had roads and no town: Airolo is 400 houses
// and a church in every photo from the lookout.
//
//   which     every other house and every church of the map, from assets/towns/<folder>.bin (tools/world/fartowns.mjs),
//             and the world's own past the scenery's reach, folded away in the vertex shader within it
//   what      walls and a gabled roof on the footprint, plaster or timber over plaster, a roof of slate, brown or red; a
//             large one has a flat roof, a church's tower a pointed one. Windows are drawn in the fragment shader
//   how       one mesh for each tile's square, out to REACH_M, made one a frame, nearest first, and again when the land
//             under it goes from the far grid to a tile or back; the nearest TRIANGLES of them
//
// Nothing here is solid (it stands 200 m from the ride) and nothing casts a shadow.
class FarTowns {
    static get REACH_M() { return 5000; }
    // The most triangles of all of them, the most of one house, and how far the eye moves before they are chosen again
    static get TRIANGLES() { return 24000; }
    static get HOUSE_TRIANGLES() { return 14; }
    static get STEP_M() { return 40; }
    // How far the walls go down into the land (m): the far land is drawn a little lower and flatter than it is
    static get FOOT_M() { return 3; }
    static get KIND() { return { house: 1, chapel: 2, shed: 3, wall: 4, church: 5, tower: 6 }; }
    static fileOf(base) { return `assets/towns/${base.replace(/\/$/, '').replace(/^worlds\//, '')}.bin`; }

    static decode(buffer) {
        const view = new DataView(buffer), list = [];
        for (let o = 0; o + 16 <= view.byteLength; o += 16) {
            list.push({
                x: view.getInt32(o, true) / 1000, z: view.getInt32(o + 4, true) / 1000, w: view.getUint16(o + 8, true) / 10, d: view.getUint16(o + 10, true) / 10,
                heading: view.getInt16(o + 12, true) / 1e4, h: view.getUint8(o + 14) / 2, kind: view.getUint8(o + 15)
            });
        }
        return list;
    }

    // The buildings by the tile they are in: Map key -> list
    static byTile(list, out = new Map()) {
        const m = WorldData.TILE_M;
        for (const b of list) {
            if (b.kind === FarTowns.KIND.wall) continue;
            const key = `${Math.floor(b.x / m)},${Math.floor(b.z / m)}`;
            if (!out.has(key)) out.set(key, []);
            out.get(key).push(b);
        }
        return out;
    }

    // One tile's houses as arrays about the tile's corner (x0, z0), or null:
    //   wall  (metres along the wall, metres over the ground, 0 plaster / 1 timber over it); under -50 along: a roof
    //   mid   (the house's middle, 1 when it is folded away near the bike)
    static geometry(list, x0, z0, height) {
        const positions = [], colors = [], walls = [], mids = [], K = FarTowns.KIND;
        for (const b of list) {
            const y = height(b.x, b.z);
            if (y === null || !Number.isFinite(y)) continue;
            const w = Math.max(3.5, b.w || 8) / 2, d = Math.max(3.5, b.d || 10) / 2, k = Math.abs(Math.sin(b.x * 12.9898 + b.z * 78.233)) % 1;
            // (a hand or two higher or lower each: the map's heights are in half metres, and where it has one building in two
            // parts their roofs lay in one plane and flickered)
            const h = Math.max(3, b.h || 7) + 0.4 * k, top = y + h, low = y - FarTowns.FOOT_M;
            const c = Math.cos(b.heading || 0), s = Math.sin(b.heading || 0), mx = b.x - x0, mz = b.z - z0, fold = b.near ? 1 : 0;
            const at = (u, v, up) => [mx + u * c + v * s, up, mz - u * s + v * c];
            const q = (k * 7) % 1, sacred = b.kind === K.church || b.kind === K.tower || b.kind === K.chapel;
            const flat = !sacred && w * d * 4 > 520, small = !sacred && w * d * 4 < 48;
            // (linear: plaster in its warm and grey tones; slate, brown and red roofs; a flat roof of gravel)
            const body = b.kind === K.church || b.kind === K.chapel ? [0.56, 0.54, 0.49] : small ? [0.13, 0.08, 0.05] : [0.42 + 0.14 * q, 0.4 + 0.12 * q, 0.35 + 0.12 * k], timber = !sacred && !flat && !small && k > 0.55 ? 1 : 0;
            const roof = flat ? [0.2, 0.2, 0.19] : sacred || q <= 0.45 ? [0.085, 0.085, 0.09] : q > 0.86 ? [0.13, 0.058, 0.042] : [0.1, 0.075, 0.06];
            const push = (p, colour, u, v, t) => { positions.push(p[0], p[1], p[2]); colors.push(...colour); walls.push(u, v, t); mids.push(mx, mz, fold); };
            const roofed = (...points) => { for (const p of points) push(p, roof, -99, 0, 0); };
            const ring = [[-w, d], [w, d], [w, -d], [-w, -d]];
            // (a small shed and a tower have no rows of windows, and a church has tall ones: told by the third number)
            const kind = b.kind === K.church || b.kind === K.chapel ? 3 : small || b.kind === K.tower ? 2 : timber;
            for (let i = 0; i < 4; i++) {
                const [p, r] = [ring[i], ring[(i + 1) % 4]], long = Math.hypot(r[0] - p[0], r[1] - p[1]);
                for (const [e, up, u] of [[p, low, 0], [r, low, long], [r, top, long], [p, low, 0], [r, top, long], [p, top, 0]]) push(at(e[0], e[1], up), body, u, up - y, kind);
            }
            if (flat) { const r = ring.map(e => at(e[0], e[1], top)); roofed(r[0], r[1], r[2], r[0], r[2], r[3]); continue; }
            if (b.kind === K.tower) { for (let i = 0; i < 4; i++) roofed(at(ring[i][0] * 1.12, ring[i][1] * 1.12, top), at(ring[(i + 1) % 4][0] * 1.12, ring[(i + 1) % 4][1] * 1.12, top), at(0, 0, top + w * 3.4)); continue; }
            // The ridge runs along the longer side, the roof half a metre past the walls
            const long = d >= w, half = long ? w : d, run = long ? d : w, rise = half * (sacred ? 1.05 : 0.62), e = 0.5, drop = top - e * rise / half;
            const on = (a, o, up) => (long ? at(o, a, up) : at(a, -o, up));
            for (const g of [1, -1]) for (const [a, o, up] of [[run * g, -half * g, top], [run * g, half * g, top], [run * g, 0, top + rise]]) push(on(a, o, up), body, kind === 3 ? o : 0, up - y, kind === 3 ? 4 + (h + rise * 0.3) / 1000 : kind === 1 ? 1 : 2);
            for (const g of [1, -1]) {
                const p = [on((run + e) * g, (half + e) * g, drop), on(-(run + e) * g, (half + e) * g, drop), on(-(run + e) * g, 0, top + rise + 0.05), on((run + e) * g, 0, top + rise + 0.05)];
                roofed(p[0], p[1], p[2], p[0], p[2], p[3]);
            }
        }
        return positions.length ? { positions, colors, walls, mids } : null;
    }

    // Metres over which a far house makes room for the near one, from Scenery.HOUSE_OUT_M in
    static get FOLD_M() { return 100; }

    static get uniforms() {
        return FarTowns.shared || (FarTowns.shared = { uFarHouseAt: { value: new THREE.Vector2(0, 0) }, uFarHouseFrom: { value: 0 } });
    }

    // The land's own light and haze (LandShade.patch), two-sided so a roof seen from under its eaves is not a hole
    static material() {
        if (FarTowns.shade) return FarTowns.shade;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        material.name = 'far-towns';
        LandShade.patch(material);
        const land = material.onBeforeCompile, key = material.customProgramCacheKey();
        material.onBeforeCompile = (shader, renderer) => {
            land.call(material, shader, renderer);
            Object.assign(shader.uniforms, FarTowns.uniforms);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec3 mid;\nattribute vec3 wall;\nvarying vec3 vTownWall;\nuniform vec2 uFarHouseAt;\nuniform float uFarHouseFrom;')
                .replace('#include <begin_vertex>', `#include <begin_vertex>
vTownWall = wall;
// (a house that comes near stands here until the window's own has come in over it, and thins out under it)
float townFold = mid.z > 0.5 ? (uFarHouseFrom - distance((modelMatrix * vec4(mid.x, 0.0, mid.y, 1.0)).xz, uFarHouseAt)) / ${FarTowns.FOLD_M.toFixed(1)} : 0.0;
if (townFold >= 1.0) transformed = vec3(mid.x, -1000.0, mid.y);
else if (townFold > abs(vFadeCut)) vFadeCut = townFold;`)
                // (a roof a few steps of the depth nearer: a kilometre off one step is a quarter of a metre, and the wall's
                // top showed through the roof half a metre over it)
                .replace('#include <project_vertex>', `#include <project_vertex>
if (wall.x < -50.0) gl_Position.z -= 6.0e-7 * gl_Position.w;`);
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vTownWall;')
                .replace('#include <color_fragment>', `#include <color_fragment>
{
    // Timber over the ground floor; windows 1.1 by 1.3 m, one every 2.9 m of each floor, gone to their mean far off
    float onWall = step(-50.0, vTownWall.x);
    float timber = onWall * step(0.5, vTownWall.z) * step(vTownWall.z, 1.5) * step(2.7, vTownWall.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.08, 0.048), timber);
    vec2 cell = vec2(vTownWall.x / 2.9, vTownWall.y / 2.7), at = abs(fract(cell) - vec2(0.5, 0.55));
    vec2 soft = max(fwidth(cell), vec2(0.02));
    vec2 inside = 1.0 - smoothstep(vec2(0.19, 0.24) - soft * 0.5, vec2(0.19, 0.24) + soft * 0.5, at);
    float pane = mix(inside.x * inside.y, 0.18, clamp(max(soft.x, soft.y) * 1.6 - 0.5, 0.0, 1.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.036, 0.045), pane * onWall * step(vTownWall.z, 1.5) * step(0.0, vTownWall.y));
    // A church's: round-headed, 1.1 m wide and 3.4 m high, one every 4.4 m, in a stone frame
    float bay = (fract(vTownWall.x / 4.4) - 0.5) * 4.4, rise = vTownWall.y - 2.1, blur = max(0.02, fwidth(vTownWall.y) + fwidth(vTownWall.x));
    float out_ = max(length(vec2(bay, max(0.0, rise - 2.85))) - 0.55, -rise), tall = onWall * step(2.5, vTownWall.z) * step(vTownWall.z, 3.5) * clamp(1.6 - blur, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.32, 0.29), tall * (1.0 - smoothstep(0.16 - blur * 0.5, 0.16 + blur * 0.5, out_)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.036, 0.045), tall * (1.0 - smoothstep(-blur * 0.5, blur * 0.5, out_)));
    // ... and a round one in its gable, whose middle the third number holds
    float ring = length(vec2(vTownWall.x, vTownWall.y - (vTownWall.z - 4.0) * 1000.0)) - 1.1, gable = onWall * step(3.5, vTownWall.z) * clamp(1.6 - blur, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.32, 0.29), gable * (1.0 - smoothstep(0.24 - blur * 0.5, 0.24 + blur * 0.5, ring)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.036, 0.045), gable * (1.0 - smoothstep(-blur * 0.5, blur * 0.5, ring)));
}`);
        };
        material.customProgramCacheKey = () => `${key}|far-towns-3`;
        return (FarTowns.shade = ModelFade.material(material));
    }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'far-towns';
        this.blocks = new Map();
        this.tiles = null;
        env.data.fetchBuffer(FarTowns.fileOf(env.data.base), '').then(buffer => { this.extra = FarTowns.decode(buffer); }).catch(error => {
            console.warn(`far towns unavailable (${error.message}); the valleys have their near houses only`);
            this.extra = [];
        });
    }

    // Each frame: at most one block made, the nearest that is not here or stands on land that has changed
    // (`also`: a second place the camera goes to, StopFilm.land)
    update(eye, also = null) {
        const env = this.env;
        if (!this.tiles) {
            if (!this.extra || !env.data.buildings || !env.farUnder) return;
            // (a modelled place of the photos has its own houses there: js/world/sights.js)
            const plots = typeof WorldSights === 'undefined' ? [] : (env.data.manifest.stages || []).flatMap(stage => WorldSights.plotsOf(stage.id));
            const free = b => !plots.some(p => {
                const dx = b.x - p.x, dz = b.z - p.z, c = Math.cos(p.heading), s = Math.sin(p.heading);
                return Math.abs(dx * c - dz * s) <= (p.across + b.w) / 2 && Math.abs(dx * s + dz * c) <= (p.along + b.d) / 2;
            });
            this.tiles = FarTowns.byTile(this.extra.filter(free));
            FarTowns.byTile(env.data.buildings.map(b => ({ ...b, near: true })), this.tiles);
        }
        const at = env.scenery && env.scenery.capsBike, u = FarTowns.uniforms;
        if (at) { u.uFarHouseAt.value.set(at.x, at.z); u.uFarHouseFrom.value = Scenery.HOUSE_OUT_M; }
        this.choose(eye, also);
        // (on the land that is drawn there: the far grid's is up to 60 m under the tile's)
        for (const block of this.wanted) {
            const drawn = env.tileMeshes.has(block.key), land = drawn ? 'tile' : 'far';
            if (block.land !== land && !(drawn && !env.data.tiles.has(block.key))) return this.build({ block, list: block.list, land });
        }
    }

    // The blocks drawn from `eye`, nearest first: within REACH_M, as many as TRIANGLES holds (the window's budget is one
    // for the trees, the houses and these: Game.budgetWindow). Chosen again every STEP_M; the others leave the scene
    choose(eye, also = null) {
        if (this.wanted && this.choseAlso === also && Math.hypot(eye.x - this.choseAt.x, eye.z - this.choseAt.z) < FarTowns.STEP_M) return;
        this.choseAt = { x: eye.x, z: eye.z };
        this.choseAlso = also;
        const m = WorldData.TILE_M;
        if (!this.blocks.size) for (const [key, list] of this.tiles) { const [tx, tz] = key.split(',').map(Number); this.blocks.set(key, { key, tx, tz, list, land: null, mesh: null, d: 0 }); }
        for (const block of this.blocks.values()) block.d = Math.min(...[eye, also, also && also.next].map(p => p ? Math.hypot((block.tx + 0.5) * m - p.x, (block.tz + 0.5) * m - p.z) : Infinity));
        const wanted = [];
        let room = FarTowns.TRIANGLES;
        for (const block of [...this.blocks.values()].filter(q => q.d <= FarTowns.REACH_M).sort((p, q) => p.d - q.d)) {
            room -= block.list.length * FarTowns.HOUSE_TRIANGLES;
            if (room < 0) break;
            wanted.push(block);
        }
        const kept = new Set(wanted);
        for (const block of this.blocks.values()) if (block.mesh) {
            const { mesh } = block;
            if (!kept.has(block)) ModelFade.leave(mesh, () => this.group.remove(mesh));
            else if (mesh.parent) ModelFade.show(mesh, true);
            else { this.group.add(mesh); ModelFade.appear(mesh); }
        }
        this.wanted = wanted;
    }

    build({ block, list, land }) {
        const m = WorldData.TILE_M, env = this.env, far = (x, z) => env.farUnder(x, z);
        const made = FarTowns.geometry(list, block.tx * m, block.tz * m, land === 'tile' ? (x, z) => env.ground.tileHeight(x, z) ?? far(x, z) : far);
        const old = block.mesh;
        block.mesh = null;
        block.land = land;
        if (!made) return ModelFade.exchange(this.group, [old], []);
        const geometry = new THREE.BufferGeometry();
        for (const [name, list, size] of [['position', made.positions, 3], ['color', made.colors, 3], ['wall', made.walls, 3], ['mid', made.mids, 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = block.mesh = new THREE.Mesh(geometry, FarTowns.material());
        mesh.name = 'far-town';
        mesh.position.set(block.tx * m, 0, block.tz * m);
        this.group.add(mesh);
        ModelFade.exchange(this.group, [old], [mesh]);
    }

    // What is drawn, for the probes
    report() {
        const meshes = [...this.blocks.values()].filter(b => b.mesh && b.mesh.parent);
        return { meshes: meshes.length, triangles: meshes.reduce((n, b) => n + b.mesh.geometry.attributes.position.count / 3, 0), onFar: meshes.filter(b => b.land === 'far').length };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { FarTowns };
