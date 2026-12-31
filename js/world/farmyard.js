// Farmyard: what stands about the houses and pastures of the ride, by rule from a world's own data, so any world gets
// it where its houses and its grass say so:
//
//   yards    a stack of firewood against a house's flank and a bench by its front door (assets/places/yard.glb,
//            tools/blender/yard.py), at the shares of RULE, on level land clear of roads, ways, steps and other houses.
//            A house is asked by a hash of its own place, so it has the same yard in any order its tiles arrive
//   fences   a stock fence of posts and four wires along the ride where grass lies beside it within RULE.farmM of a
//            building, one side or the other, in runs of a RULE.chunkM stretch, RULE.fieldChunks of them together, and only
//            where a field lies behind it (RULE.behindM): not in a hairpin's loop or on a strip by a stream; a run breaks at a way, a side road, a
//            stream, a wood or a step in the land (GroundCover.site), and none is shorter than RULE.leastPosts posts
//
// All of it is solid to the bike as a house is (Scenery.props). The nearest MOST of each yard piece are drawn within
// YARD_M, the fences within FENCE_M; one stretch of fence is made a frame at the most.
const YardRule = {
    RULE: Object.freeze({
        wood: 0.45, bench: 0.4, riseM: 0.45, fence: 0.42, farmM: 150, chunkM: 72, postM: 2.6, outM: 6.5, leastPosts: 10, stepM: 1.2, fieldChunks: 3, behindM: [6, 14, 24]
    }),
    // The pieces' boxes: along the wall, out from it, and the solid's name
    PIECES: Object.freeze({ firewood: [2.8, 0.6, 'firewood'], bench: [1.7, 0.5, 'bench'] }),
    GRASS: 5,

    hash(x, z, salt) {
        let h = Math.imul(Math.round(x), 73856093) ^ Math.imul(Math.round(z), 19349663) ^ Math.imul(salt + 104729, 83492791);
        h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
        return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
    },

    // A piece whose back is against the wall's face at (x, z), (nx, nz) out of the wall: where it stands and its box
    against(node, x, z, nx, nz) {
        const [along, out, label] = YardRule.PIECES[node];
        return { node, x: x + nx * 0.02, z: z + nz * 0.02, yaw: Math.atan2(-nx, -nz), box: { x: x + nx * out / 2, z: z + nz * out / 2, heading: Math.atan2(nx, nz), along: out, across: along, label } };
    },

    // The places of a house as Scenery poses it ({x, z, home, walls, front}) for each piece it would have, before the land
    // is asked: [[the place first tried, the other side]], one piece to a list
    piecesOf(c) {
        const R = YardRule.RULE, w = c.walls, out = [];
        if (!c.front || !w || (c.home && c.home.plain)) return out;
        const [nx, nz] = c.front.facing, tx = nz, tz = -nx;
        // (the walls' box has its length along its heading: the front looks along it or across it)
        const ahead = Math.abs(Math.sin(w.heading) * nx + Math.cos(w.heading) * nz) > 0.7, deep = ahead ? w.along : w.across, wide = ahead ? w.across : w.along;
        const [woodLong] = YardRule.PIECES.firewood, [benchLong] = YardRule.PIECES.bench;
        // (the barn has a stack of its own beside its door)
        if (YardRule.hash(c.x, c.z, 1) < R.wood && deep > woodLong + 0.9 && !(c.home && c.home.name === 'house_barn')) {
            const first = YardRule.hash(c.x, c.z, 2) < 0.5 ? 1 : -1, back = deep / 2 - woodLong / 2 - 0.35;
            out.push([first, -first].map(side => YardRule.against('firewood', w.x + tx * side * wide / 2 + nx * back, w.z + tz * side * wide / 2 + nz * back, tx * side, tz * side)));
        }
        if (YardRule.hash(c.x, c.z, 3) < R.bench && !c.wagon) {
            const u = (c.front.x - w.x) * tx + (c.front.z - w.z) * tz, reach = c.front.width / 2 + 0.75 + benchLong / 2;
            const first = u > 0 ? -1 : 1;
            const places = [first * reach, first * (reach + 1.6), -first * reach].map(by => u + by).filter(at => Math.abs(at) + benchLong / 2 < wide / 2 - 0.2);
            if (places.length) out.push(places.map(at => YardRule.against('bench', w.x + tx * at + nx * deep / 2, w.z + tz * at + nz * deep / 2, nx, nz)));
        }
        return out;
    },

    // A piece's height on the land, or null where the land is not in, is not level, or `free(x, z)` says no
    seat(piece, landY, free) {
        const b = piece.box, fx = Math.sin(b.heading), fz = Math.cos(b.heading);
        let low = Infinity, high = -Infinity;
        for (const a of [-0.5, 0.5]) for (const s of [-0.5, 0, 0.5]) {
            const x = b.x + fx * b.along * a + fz * b.across * s, z = b.z + fz * b.along * a - fx * b.across * s, y = landY(x, z);
            if (y === null || !Number.isFinite(y)) return null;
            // (its back edge is in its own wall's face)
            if (a > 0 && !free(x, z)) return null;
            low = Math.min(low, y);
            high = Math.max(high, y);
        }
        return high - low > YardRule.RULE.riseM ? null : low;
    },

    // The runs of posts of one stretch, in steps of a post or two, so it is never felt in a frame; and side: [[{x, y, z}]]. `road(s)`: the ride at s ({x, z, heading, width});
    // `stand(x, z)`: the land's height where a fence may stand, else null
    *runs(chunk, side, road, stand) {
        const R = YardRule.RULE, n = Math.round(R.chunkM / R.postM), out = [];
        let run = [];
        const close = () => { if (run.length >= R.leastPosts) out.push(run); run = []; };
        for (let k = 0; k < n; k++) {
            yield;
            const p = road(chunk * R.chunkM + k * R.chunkM / n);
            if (!p) { close(); continue; }
            const off = side * (p.width / 2 + R.outM + 0.5 * Math.sin(k * 0.37 + chunk)), x = p.x + Math.cos(p.heading) * off, z = p.z - Math.sin(p.heading) * off, y = stand(x, z);
            if (y === null) { close(); continue; }
            // (a fence keeps a field: with a road, a wood or water close behind it, it would fence nothing)
            const ox = Math.cos(p.heading) * side, oz = -Math.sin(p.heading) * side;
            if (R.behindM.some(d => stand(x + ox * d, z + oz * d) === null)) { close(); continue; }
            const last = run[run.length - 1];
            if (last) {
                const d = Math.hypot(last.x - x, last.z - z);
                // (inside a tight bend the posts crowd or turn back: the run ends there; and a way between two posts breaks it)
                if (d < 1.2 || d > 4.5 || Math.abs(y - last.y) > R.stepM || stand((x + last.x) / 2, (z + last.z) / 2) === null) close();
            }
            run.push({ x, y, z });
        }
        close();
        return out;
    }
};

class Farmyard {
    static get YARD_M() { return 200; }
    static get FENCE_M() { return 240; }
    static get MOST() { return 9; }
    static get STEP_M() { return 12; }
    static get STEP_MS() { return 0.6; }
    // Wires: heights (m) and half thickness; the posts' height over the land and under it
    static get FENCE() { return { wires: [0.35, 0.62, 0.89, 1.14], wire: 0.007, post: 0.05, topM: 1.25, footM: 0.35, wood: [0.17, 0.14, 0.11], steel: [0.28, 0.28, 0.28] }; }

    constructor(env, model) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'farmyard';
        this.meshes = new Map();
        for (const node of Object.keys(YardRule.PIECES)) {
            const raw = model && model.meshes.get(node);
            if (!raw) continue;
            this.meshes.set(node, (typeof Scenery !== 'undefined' ? Scenery.dress(raw, Scenery.surfaceMaps) : raw).map(part => {
                // (room for as many again: those that go are drawn beside those that come)
                const mesh = Scenery.fading(new THREE.InstancedMesh(part.geometry, part.material, Farmyard.MOST * 2));
                mesh.name = `yard:${node}`;
                mesh.count = 0;
                mesh.castShadow = mesh.receiveShadow = true;
                mesh.frustumCulled = false;
                mesh.userData.skipCulling = true;
                this.group.add(mesh);
                return mesh;
            }));
        }
        if (env.group) env.group.add(this.group);
        // What each house has, by the house as posed: a tile built again poses its houses again
        this.yards = new WeakMap();
        this.near = [];
        this.levels = new FadeLevels(() => this.write());
        // The stretches of fence made: `${chunk}:${side}` to {mesh, solids}
        this.fences = new Map();
        this.last = null;
        const scenery = env.scenery, before = scenery.props;
        scenery.props = { at: (x, z, margin = 0) => this.at(x, z, margin) || (before && before.at ? before.at(x, z, margin) : null) };
    }

    static async load(env, loadModel) {
        const model = await loadModel('assets/places/yard.glb').catch(error => { console.warn(`farmyard: the yards' models are unavailable (${error.message})`); return null; });
        return new Farmyard(env, model && typeof LandShade !== 'undefined' && LandShade.adoptModel ? LandShade.adoptModel(model, { building: true }) : model);
    }

    // The pieces of a posed house that have room, each with its height
    yardOf(c) {
        if (this.yards.has(c)) return this.yards.get(c);
        const env = this.env, ground = env.ground, scenery = env.scenery;
        const free = (x, z) => ground.kindAt(x, z) === 'runoff' && !scenery.standsOnSight(x, z, 1.5) && scenery.clearOfRoad(x, z, 0.3, 0.6)
            && !(ground.access && ground.access.near(x, z, 0.8, []).length) && !scenery.wetAt(x, z) && !this.walled(x, z, c);
        const out = [];
        for (const places of YardRule.piecesOf(c)) for (const p of places) {
            const y = YardRule.seat(p, (x, z) => ground.tileHeight(x, z), free);
            if (y === null) continue;
            out.push({ ...p, y });
            break;
        }
        this.yards.set(c, out);
        return out;
    }

    // Whether another house's walls, or any house's steps, are within half a metre of (x, z)
    walled(x, z, own) {
        const inside = w => {
            const dx = x - w.x, dz = z - w.z, cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            return Math.abs(dx * cos - dz * sin) < w.across / 2 + 0.5 && Math.abs(dx * sin + dz * cos) < w.along / 2 + 0.5;
        };
        for (const held of this.env.scenery.perTile.values()) for (const c of (held.candidates && held.candidates.houses) || []) {
            if (Math.abs(c.x - x) + Math.abs(c.z - z) > 45) continue;
            if ((c !== own && inside(c.walls)) || (c.solids || []).some(inside)) return true;
        }
        return false;
    }

    // Each frame: the yards round the bike again every STEP_M it goes, and a stretch of fence
    update(position) {
        if (!position) return;
        const env = this.env, moved = !this.last || Math.hypot(position.x - this.last.x, position.z - this.last.z) > Farmyard.STEP_M;
        // (houses come in with their tiles while the bike stands)
        this.wait = moved ? 45 : (this.wait || 0) - 1;
        if (moved || this.wait <= 0) {
            this.wait = 45;
            this.last = { x: position.x, z: position.z };
            this.standYards(position);
        }
        if (env.route && env.route.sample) this.fence(position);
    }

    standYards(position) {
        const near = [];
        let asked = 0;
        for (const held of this.env.scenery.perTile.values()) for (const c of (held.candidates && held.candidates.houses) || []) {
            const d = Math.hypot(c.x - position.x, c.z - position.z);
            if (d > Farmyard.YARD_M) continue;
            // (a few new houses a time: each asks the roads, the ways and the land)
            if (!this.yards.has(c) && ++asked > 2) { this.wait = 1; continue; }
            for (const p of this.yardOf(c)) near.push({ p, d });
        }
        near.sort((a, b) => a.d - b.d);
        this.near = near.map(e => e.p);
        // (instances are placed from the bike's place: a place far from the origin loses millimetres in 32 bits)
        this.base = { x: Math.round(position.x), y: Math.round(position.y || 0), z: Math.round(position.z) };
        this.levels.begin();
        for (const node of this.meshes.keys()) {
            let n = 0;
            for (const p of this.near) if (p.node === node && n++ < Farmyard.MOST) this.levels.want(p, 0);
        }
        this.levels.settle();
    }

    // The pieces drawn, each with its share while it comes or goes
    write() {
        const { matrix, turn, up, one, at } = this.scratch || (this.scratch = { matrix: new THREE.Matrix4(), turn: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), one: new THREE.Vector3(1, 1, 1), at: new THREE.Vector3() }), { base } = this;
        for (const meshes of this.meshes.values()) for (const mesh of meshes) {
            mesh.count = 0;
            mesh.position.set(base.x, base.y, base.z);
            mesh.updateMatrix();
        }
        this.levels.each((p, level, cut) => {
            FadeLevels.matrix(matrix.compose(at.set(p.x - base.x, p.y - base.y, p.z - base.z), turn.setFromAxisAngle(up, p.yaw), one), cut);
            for (const mesh of this.meshes.get(p.node)) if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, matrix);
        });
        for (const meshes of this.meshes.values()) for (const mesh of meshes) {
            mesh.visible = mesh.count > 0;
            mesh.instanceMatrix.needsUpdate = true;
        }
    }

    // The next stretch of fence near the bike that is not made, and those left behind dropped
    fence(position) {
        const env = this.env, R = YardRule.RULE, s = this.rideS(position);
        if (s === null) return;
        // (a stretch in the making first, for STEP_MS of a frame)
        if (this.making) {
            const until = performance.now() + Farmyard.STEP_MS;
            let step = this.making.steps.next();
            while (!step.done && performance.now() < until) step = this.making.steps.next();
            if (step.done) { this.fences.set(this.making.key, step.value); this.making = null; }
            return;
        }
        const mid = Math.floor(s / R.chunkM), reach = Math.ceil(Farmyard.FENCE_M / R.chunkM);
        for (const [key, f] of this.fences) if (Math.abs(f.chunk - mid) > reach + 1) { for (const w of f.solids) if (w.struck) Struck.mend(w); if (f.mesh) ModelFade.exchange(this.group, [f.mesh], []); this.fences.delete(key); }
        for (let k = 0; k <= reach; k++) for (const chunk of k ? [mid + k, mid - k] : [mid]) for (const side of [1, -1]) {
            const key = `${chunk}:${side}`;
            if (chunk < 0 || this.fences.has(key)) continue;
            // (land that is not in yet is asked for again)
            const steps = this.fenceSteps(chunk, side);
            if (!steps) continue;
            this.making = { key, steps };
            return;
        }
    }

    rideS(position) {
        const r = this.env.route, out = this.loc || (this.loc = {});
        const seg = r.nearestSegment ? r.nearestSegment(position.x, position.z, Math.max(0, (this.at_ || 0) - 60), this.at_ === undefined ? r.points.length - 2 : Math.min(r.points.length - 2, this.at_ + 60), out) : null;
        const index = seg ? seg.index ?? out.index : out.index;
        if (!Number.isFinite(index)) return null;
        const p = r.points[index];
        // (put down elsewhere: looked for along the whole ride)
        if (Math.hypot(p.x - position.x, p.z - position.z) > 90 && this.at_ !== undefined) { this.at_ = undefined; return null; }
        this.at_ = index;
        return p.s;
    }

    // One side of one stretch in steps, its last value {chunk, mesh, solids}; null while its land is not in
    fenceSteps(chunk, side) {
        const env = this.env, R = YardRule.RULE, r = env.route, none = (function* () { return { chunk, mesh: null, solids: [] }; })();
        const s0 = chunk * R.chunkM, end = r.points[r.points.length - 1].s;
        if (s0 + R.chunkM > end) return none;
        const p = r.sample(s0 + R.chunkM / 2), field = r.sample(Math.min(end, (Math.floor(chunk / R.fieldChunks) + 0.5) * R.fieldChunks * R.chunkM));
        if (YardRule.hash(field.x, field.z, side > 0 ? 11 : 12) > R.fence || !this.farmed(p)) return none;
        const at = p => `${Math.floor(p.x / WorldData.TILE_M)},${Math.floor(p.z / WorldData.TILE_M)}`;
        if (![r.sample(s0), p, r.sample(s0 + R.chunkM)].every(q => env.tileMeshes.has(at(q)))) return null;
        return this.makeFence(chunk, side);
    }

    *makeFence(chunk, side) {
        const env = this.env, r = env.route;
        const place = { colour: [0, 0, 0] }, scenery = env.scenery;
        const stand = (x, z) => {
            if (this.coverAt(x, z) !== YardRule.GRASS || scenery.standsOnSight(x, z, 1) || scenery.houseAt(x, z, 1.5)) return null;
            if (env.ground.access && env.ground.access.near(x, z, 0.8, []).length) return null;
            const got = GroundCover.site(env, x, z, 0.25, place);
            return got === null || got === false || !Number.isFinite(place.y) ? null : place.y;
        };
        const runs = yield* YardRule.runs(chunk, side, s => r.sample(s), stand);
        if (!runs.length) return { chunk, mesh: null, solids: [] };
        const mesh = this.fenceMesh(runs), solids = [];
        for (const run of runs) for (let k = 1; k < run.length; k++) {
            const a = run[k - 1], b = run[k];
            solids.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: Math.atan2(b.x - a.x, b.z - a.z), along: Math.hypot(b.x - a.x, b.z - a.z), across: 0.12, label: 'fence' });
        }
        this.group.add(mesh);
        if (env.onMeshBuilt) env.onMeshBuilt(mesh);
        ModelFade.appear(ModelFade.dress(mesh));
        return { chunk, mesh, solids };
    }

    farmed(p) {
        const list = this.farms || (this.farms = this.env.data.buildings || []);
        return list.some(b => Math.abs(b.x - p.x) < YardRule.RULE.farmM && Math.abs(b.z - p.z) < YardRule.RULE.farmM);
    }

    coverAt(x, z) {
        const m = WorldData.TILE_M, n = WorldData.COVER_N, tx = Math.floor(x / m), tz = Math.floor(z / m), cover = this.env.data.cover(`${tx},${tz}`);
        return cover ? cover[Math.min(n - 1, Math.floor((z - tz * m) * n / m)) * n + Math.min(n - 1, Math.floor((x - tx * m) * n / m))] : -1;
    }

    // Posts of wood and the wires between them, in one mesh about the stretch's first post
    fenceMesh(runs) {
        const F = Farmyard.FENCE, base = runs[0][0], v = [], c = [];
        const quad = (a, b, d, e, colour) => { for (const q of [a, b, d, a, d, e]) { v.push(...q); c.push(...colour); } };
        for (const run of runs) run.forEach((p, k) => {
            const n = run[k + 1] || p, q = run[k + 1] ? p : run[k - 1], len = Math.hypot(n.x - q.x, n.z - q.z) || 1, ux = (n.x - q.x) / len, uz = (n.z - q.z) / len;
            const x = p.x - base.x, y = p.y - base.y, z = p.z - base.z, h = YardRule.hash(p.x * 10, p.z * 10, 5), tone = F.wood.map(t => t * (0.8 + 0.45 * h));
            const top = F.topM + 0.12 * (h - 0.5), lx = 0.07 * (h - 0.5), r = F.post, ring = (up, w) => [[-w, -w], [w, -w], [w, w], [-w, w]].map(([a, b]) => [x + ux * a - uz * b + lx * up, y + up, z + uz * a + ux * b + lx * up]);
            const lo = ring(-F.footM, r), hi = ring(top, r * 0.85);
            for (let i = 0; i < 4; i++) quad(lo[i], hi[i], hi[(i + 1) % 4], lo[(i + 1) % 4], tone);
            quad(hi[0], hi[3], hi[2], hi[1], tone.map(t => t * 1.3));
            if (!run[k + 1]) return;
            const nx = n.x - base.x, ny = n.y - base.y, nz = n.z - base.z, sag = 0.04 + 0.05 * h;
            for (const up of F.wires) {
                // (each wire two flat pieces that hang a little: seen from both sides)
                const mx = (x + nx) / 2, my = (y + ny) / 2 + up - sag, mz = (z + nz) / 2, w = F.wire;
                for (const [a, b] of [[[x, y + up, z], [mx, my, mz]], [[mx, my, mz], [nx, ny + up, nz]]]) quad([a[0], a[1] - w, a[2]], [a[0], a[1] + w, a[2]], [b[0], b[1] + w, b[2]], [b[0], b[1] - w, b[2]], F.steel);
            }
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, Farmyard.fenceMaterial());
        mesh.name = 'yard:fence';
        mesh.position.set(base.x, base.y, base.z);
        mesh.castShadow = mesh.receiveShadow = true;
        return mesh;
    }

    static fenceMaterial() {
        if (!Farmyard.material) {
            const material = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
            Farmyard.material = typeof LandShade !== 'undefined' && LandShade.adopt ? LandShade.adopt([{ geometry: null, material }])[0].material : material;
        }
        return Farmyard.material;
    }

    // The yard's piece or the length of fence whose footprint (x, z) is in or within `margin` of, or null
    at(x, z, margin = 0) {
        const hit = w => {
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) return false;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            return Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin;
        };
        for (const p of this.near) if (hit(p.box)) return p.box;
        for (const f of this.fences.values()) for (const w of f.solids) if (!w.struck && hit(w)) {
            // (a length of it goes over when a bike rides into it: Vehicle.worldHouse)
            if (!w.strike && typeof Struck !== 'undefined') w.strike = (vehicle, ground) => Struck.prop(this.group, [f.mesh], w, vehicle, ground);
            return w;
        }
        return null;
    }

    // A new ride: the fences stand again
    mend() {
        for (const f of this.fences.values()) for (const w of f.solids) if (w.struck) Struck.mend(w);
    }

    dispose() {
        for (const f of this.fences.values()) if (f.mesh) f.mesh.geometry.dispose();
        for (const meshes of this.meshes.values()) for (const mesh of meshes) mesh.dispose();
        if (this.group.parent) this.group.parent.remove(this.group);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { Farmyard, YardRule };
