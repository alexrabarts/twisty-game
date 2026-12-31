// Herds: brown cattle on the pastures beside the ride, placed by rule from a world's own data (from the owner's photo of
// one lying by the Furka road). The model is assets/animals/cow.glb (tools/blender/cow.py): four poses, each with a
// plain far one.
//
//   where    HerdRule.herds(tile, cover, ctx): on grass between RULE.minY and RULE.maxY, no steeper than RULE.steep
//            (1 - cos of the slope), RULE.rideMinM past every road band and within RULE.rideMaxM of the ride's own, clear of
//            houses, woods, water, streams and the places from the photos (ctx.free), and in sight of a rider who comes up
//            to it (ctx.seen); at most one herd to a RULE.cellM
//            cell, chosen by a hash of its own place: the same world gives the same herds in any order its tiles arrive
//   stand    each stays where it is: half of them graze, some lie. A cow is solid to the bike as a house is
//            (Scenery.props), so it stands well off the road
//   sound    a bell now and then from a herd near the bike
//
// No THREE in HerdRule (node tests read it).
const HerdRule = {
    RULE: Object.freeze({ minY: 700, maxY: 2350, steep: 0.04, rideMinM: 9, rideMaxM: 75, riseM: 16, cellM: 256, share: 0.6, tries: 24, least: 3, most: 8, spreadM: 42, apartM: 4, houseM: 12 }),
    // Cover classes of tools/world/landcover.mjs a cow grazes on (none, grass); woods and settlements count as near
    // within NEAR_M
    COVERS: Object.freeze([0, 5]),
    NEAR_M: 7,

    hash(a, b, salt) {
        let h = Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul((salt | 0) + 7919, 83492791);
        h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
        return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
    },

    // Whether a cow may stand at (x, z) of this tile, and its height there
    standAt(tile, cover, x, z, ctx) {
        const R = HerdRule.RULE, m = WorldData.TILE_M, cell = WorldData.CELL_M, n = WorldData.TILE_N;
        const lx = x - tile.tx * m, lz = z - tile.tz * m, i = Math.round(lx / cell), j = Math.round(lz / cell);
        if (i < 1 || j < 1 || i > n - 2 || j > n - 2) return null;
        const at = j * n + i, h = tile.heights;
        if (tile.zones[at] !== WorldData.ZONE.terrain || h[at] < R.minY || h[at] > R.maxY) return null;
        const gx = (h[at + 1] - h[at - 1]) / (2 * cell), gz = (h[at + n] - h[at - n]) / (2 * cell);
        if (1 - 1 / Math.sqrt(gx * gx + gz * gz + 1) > R.steep) return null;
        if (cover) {
            const N = WorldData.COVER_N, size = m / N;
            for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const ci = Math.floor((lx + a * HerdRule.NEAR_M) / size), cj = Math.floor((lz + b * HerdRule.NEAR_M) / size);
                if (ci >= 0 && cj >= 0 && ci < N && cj < N && !HerdRule.COVERS.includes(cover[cj * N + ci])) return null;
            }
        }
        if (ctx.clearance(x, z, R.rideMinM + 1) < R.rideMinM) return null;
        if (ctx.free && !ctx.free(x, z)) return null;
        const y = ctx.landY ? ctx.landY(x, z) : h[at];
        return Number.isFinite(y) ? y : null;
    },

    // The rise of the land to the east and to the south at (x, z), a cow's length across
    lean(x, z, landY) {
        const [e, w, s, n] = [landY(x + 1, z), landY(x - 1, z), landY(x, z + 1), landY(x, z - 1)];
        return [e, w, s, n].every(Number.isFinite) ? [(e - w) / 2, (s - n) / 2] : [0, 0];
    },

    // The herds of one tile: [{id, x, z, cows: [{x, y, z, turn, pose, size, lean}]}]
    herds(tile, cover, ctx) {
        const R = HerdRule.RULE, m = WorldData.TILE_M, cells = Math.round(m / R.cellM), hash = HerdRule.hash, out = [];
        for (let cz = 0; cz < cells; cz++) for (let cx = 0; cx < cells; cx++) {
            const gx = tile.tx * cells + cx, gz = tile.tz * cells + cz;
            if (hash(gx, gz, 1) >= R.share) continue;
            let centre = null;
            for (let t = 0; t < R.tries && !centre; t++) {
                const x = (gx + hash(gx, gz, 10 + t)) * R.cellM, z = (gz + hash(gx, gz, 40 + t)) * R.cellM;
                // (near enough to the ride, and near its height, to be seen from it)
                const near = ctx.ride(x, z, R.rideMaxM + 1);
                if (!near || near.past > R.rideMaxM) continue;
                const y = HerdRule.standAt(tile, cover, x, z, ctx);
                if (y !== null && Math.abs(y - near.y) <= R.riseM && (!ctx.seen || ctx.seen(x, y, z, near.s))) centre = { x, z };
            }
            if (!centre) continue;
            const want = R.least + Math.floor(hash(gx, gz, 2) * (R.most - R.least + 1)), way = hash(gx, gz, 3) * Math.PI * 2, cows = [];
            for (let k = 0; k < want * 4 && cows.length < want; k++) {
                const a = hash(gx, gz, 100 + k) * Math.PI * 2, r = Math.sqrt(hash(gx, gz, 200 + k)) * R.spreadM / 2;
                const x = centre.x + Math.cos(a) * r, z = centre.z + Math.sin(a) * r;
                if (cows.some(o => Math.hypot(o.x - x, o.z - z) < R.apartM)) continue;
                const y = HerdRule.standAt(tile, cover, x, z, ctx);
                if (y === null) continue;
                // A herd grazes one way, more or less
                const roll = hash(gx, gz, 300 + k);
                cows.push({ x, y, z, turn: way + (hash(gx, gz, 400 + k) - 0.5) * 2.4, pose: roll < 0.32 ? 1 : roll < 0.56 ? 2 : roll < 0.78 ? 3 : 0, size: 0.94 + 0.12 * hash(gx, gz, 500 + k), lean: ctx.landY ? HerdRule.lean(x, z, ctx.landY) : [0, 0] });
            }
            if (cows.length >= R.least) out.push({ id: `${gx},${gz}`, x: centre.x, z: centre.z, cows });
        }
        return out;
    }
};

class Herds {
    static get POSES() { return ['cow_stand', 'cow_graze', 'cow_pied', 'cow_lie']; }
    // nearM: the close shapes to here; drawM: drawn to here, growing over the last growM; moveM: listed again when the
    // camera has moved this far; bellM and bellS: how near a bell is heard and the seconds between two
    static get LIFE() { return Object.freeze({ nearM: 70, nearBand: 0.25, drawM: 420, growM: 60, moveM: 3, drawnM: 1, reachM: 450, solidM: 140, most: 48, bellM: 65, bellS: [1.2, 4.5] }); }
    // A cow's plan, standing and lying (m)
    static get BODY() { return Object.freeze({ along: 2.2, across: 0.8, lying: [1.9, 1.0] }); }

    static get FAR_TONES() { return { cow_pied: 0.89, cow_lie: 0.92 }; }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'herds';
        this.tiles = new Map();
        this.solids = [];
        this.meshes = null;
        this.bell = 2;
        SceneAssets.loadModel('assets/animals/cow.glb').then(model => this.dress(model)).catch(error => console.warn(`herds: the model did not load (${error.message}); none are drawn`));
    }

    dress(model) {
        this.meshes = ['', '_far'].map(level => Herds.POSES.map(name => {
            const parts = model.meshes.get(name + level);
            if (!parts || !parts.length) throw new Error(`the model lacks ${name}${level}`);
            // (a far cow whose colours come out lighter than the near one's is drawn at less of them)
            const tone = level ? Herds.FAR_TONES[name] || 1 : 1, own = { ...parts[0], material: tone === 1 ? parts[0].material : parts[0].material.clone() };
            if (tone !== 1) own.material.color.multiplyScalar(tone);
            const [part] = typeof LandShade !== 'undefined' ? LandShade.adopt([own]) : [own];
            const mesh = Scenery.fading(new THREE.InstancedMesh(part.geometry, part.material, Herds.LIFE.most));
            Object.assign(mesh, { name: name + level, count: 0, frustumCulled: false, castShadow: true, receiveShadow: true });
            mesh.userData.skipCulling = true;
            mesh.userData.world = 'scenery';
            this.group.add(mesh);
            return mesh;
        }));
        this.seen = null;
        if (this.env.onMeshBuilt) this.env.onMeshBuilt(this.group);
        ModelFade.appear(ModelFade.dress(this.group));
    }

    // What HerdRule asks of the world
    context() {
        const env = this.env, scenery = env.scenery, roads = scenery.roads, R = HerdRule.RULE, near = {}, at = {};
        const houses = Herds.houseIndex(env.data.buildings || []);
        return {
            clearance: (x, z, reach) => roads.clearance(x, z, reach),
            landY: (x, z) => env.ground.tileHeight(x, z),
            free: (x, z) => scenery.clear(x, z, 1.4, 2) && !houses(x, z, R.houseM),
            ride: (x, z, reach) => {
                near.segment = null;
                const past = roads.clearance(x, z, reach, () => true, false, near);
                if (!near.segment || near.segment.edgeId !== null) return null;
                const s = env.route.sArray[near.segment.index];
                return { past, s, y: env.route.sample(s, at).y };
            },
            seen: (x, y, z, s) => this.sight(x, y, z, s)
        };
    }

    // Whether a rider sees a cow at (x, y, z) from two of the three places SIGHT_M before the ride's nearest point
    // (metres along it) with their eyes 2 m up: no bank stands in the way
    static get SIGHT_M() { return [35, 70, 110]; }
    sight(x, y, z, s) {
        const { route, ground } = this.env, p = {};
        let clear = 0;
        for (const back of Herds.SIGHT_M) {
            if (s - back < 0) continue;
            route.sample(s - back, p);
            let open = true;
            for (let k = 1; k < 14 && open; k++) {
                const t = k / 14, g = ground.tileHeight(p.x + (x - p.x) * t, p.z + (z - p.z) * t);
                open = g === null || g < p.y + 2 + (y + 1 - p.y - 2) * t;
            }
            if (open) clear++;
        }
        return clear >= 2;
    }

    // (x, z, metres) => whether a mapped house's middle and half its length are that near
    static houseIndex(list, cell = 64) {
        const hash = new Map();
        for (const b of list) {
            const key = Math.floor(b.x / cell) * 65536 + Math.floor(b.z / cell);
            if (hash.has(key)) hash.get(key).push(b); else hash.set(key, [b]);
        }
        return (x, z, metres) => {
            for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
                for (const b of hash.get((Math.floor(x / cell) + i) * 65536 + Math.floor(z / cell) + j) || []) if (Math.hypot(b.x - x, b.z - z) < metres + Math.hypot(b.w, b.d) / 2) return true;
            }
            return false;
        };
    }

    // The herds of the tiles round (x, z), one tile a frame as its data comes; true when one was made
    gather(x, z) {
        const env = this.env, m = WorldData.TILE_M, reach = Herds.LIFE.reachM;
        if (!env.scenery || !env.scenery.roads || !env.data.buildings) return false;
        for (let tz = Math.floor((z - reach) / m); tz <= Math.floor((z + reach) / m); tz++) for (let tx = Math.floor((x - reach) / m); tx <= Math.floor((x + reach) / m); tx++) {
            const key = `${tx},${tz}`, tile = this.tiles.has(key) ? null : env.data.tile(key);
            if (!tile) continue;
            this.tiles.set(key, HerdRule.herds(tile, env.data.cover(key), this.ctx || (this.ctx = this.context())));
            return true;
        }
        return false;
    }

    // Once a frame
    update(dt, bike, camera, sound = null) {
        const L = Herds.LIFE;
        this.addSolids();
        const made = this.gather(bike.x, bike.z);
        if (!this.meshes) return;
        if (made || !this.seen || Math.hypot(camera.x - this.seen.x, camera.z - this.seen.z) > (this.drawn ? L.drawnM : L.moveM)) {
            this.seen = { x: camera.x, z: camera.z };
            this.list(bike, camera);
        }
        // (its first frames shown with nothing in it, so its programs are made at the ride's start)
        this.frames = (this.frames || 0) + 1;
        this.group.visible = this.frames <= 2 || this.drawn > 0;
        if (!sound || !sound.playCowbell || !(this.nearest < L.bellM)) return;
        this.bell -= dt;
        if (this.bell > 0) return;
        this.rings = (this.rings || 0) + 1;
        this.bell = L.bellS[0] + (L.bellS[1] - L.bellS[0]) * HerdRule.hash(this.rings, 5, 9);
        sound.playCowbell(this.nearest, HerdRule.hash(this.rings, 6, 9));
    }

    list(bike, camera) {
        const L = Herds.LIFE, B = Herds.BODY, S = Herds.scratch || (Herds.scratch = { matrix: new THREE.Matrix4(), quat: new THREE.Quaternion(), at: new THREE.Vector3(), size: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), normal: new THREE.Vector3(), tip: new THREE.Quaternion() });
        for (const level of this.meshes) for (const mesh of level) mesh.count = 0;
        this.solids = [];
        this.nearest = Infinity;
        this.drawn = 0;
        for (const herds of this.tiles.values()) for (const herd of herds) for (const cow of herd.cows) {
            const ride = Math.hypot(cow.x - bike.x, cow.z - bike.z), d = Math.hypot(cow.x - camera.x, cow.z - camera.z);
            this.nearest = Math.min(this.nearest, ride);
            if (ride < L.solidM) this.solids.push({ x: cow.x, z: cow.z, heading: cow.turn, along: cow.pose === 3 ? B.lying[0] : B.along, across: cow.pose === 3 ? B.lying[1] : B.across, label: 'cow' });
            if (d > L.drawM) continue;
            S.matrix.compose(S.at.set(cow.x, cow.y, cow.z), Herds.lie(cow, S), S.size.setScalar(cow.size * Math.min(1, Math.max(0.05, (L.drawM - d) / L.growM))));
            // (it grows in at the edge; the one level goes over to the other round nearM, both drawn between)
            const past = ModelFade.ramp(d, L.nearM, L.nearBand);
            for (let level = 0; level < 2; level++) {
                const share = level ? past : 1 - past, mesh = this.meshes[level][cow.pose];
                if (share <= 0 || mesh.count >= L.most) continue;
                mesh.setMatrixAt(mesh.count++, FadeLevels.matrix(S.matrix, ModelFade.cut(share, !level)));
            }
            this.drawn++;
        }
        for (const level of this.meshes) for (const mesh of level) mesh.instanceMatrix.needsUpdate = true;
    }

    // Turned its own way, and tipped with the land: one that lies down all the way, one on its feet a part of it
    static lie(cow, S) {
        const share = cow.pose === 3 ? 1 : 0.45;
        S.tip.setFromUnitVectors(S.up, S.normal.set(-cow.lean[0] * share, 1, -cow.lean[1] * share).normalize());
        return S.quat.setFromAxisAngle(S.up, cow.turn).premultiply(S.tip);
    }

    // A cow stops the bike as a building does: Scenery.houseAt asks its props first
    addSolids() {
        const scenery = this.env.scenery;
        if (this.solid || !scenery) return;
        this.solid = true;
        const before = scenery.props;
        scenery.props = { at: (x, z, margin = 0) => (before && before.at ? before.at(x, z, margin) : null) || this.at(x, z, margin) };
    }

    at(x, z, margin = 0) {
        for (const w of this.solids) {
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return w;
        }
        return null;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Herds, HerdRule };
