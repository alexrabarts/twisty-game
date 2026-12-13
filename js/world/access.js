// The way to every building (tools/world/access.mjs writes the folder's access/ files; the rules:
// .agent/system/world.md, "Every building has a way to it"):
//   WorldAccess  the paths as data: their beds for the physics (bedAt, kindAt, surfaceAt), the land laid to them
//                (shapeTile: no land over a ribbon, none far under its edge), each building's doors (house)
//   AccessWorld  joined to a WorldEnvironment: the land shaped as each tile is decoded, the physics told, and the
//                ribbons near the bike drawn in one mesh, made again in steps as the bike moves on
// A path is not a route: the off-route rule reads the ride alone, so a rider who turns up a drive is off the route as
// on any side road ("Wrong way", back on the road 10 s later), and the bike rides its bed as a road.
class WorldAccess {
    // Metres either side of a ribbon's carriageway the verge is drawn (RoadMesh.nearRibbon's side road: RoadSurface.VERGE_M)
    static get VERGE_M() { return 1.1; }
    // The land is held this far under the bed over the ribbon and its verge, and no more than FILL_M under it at the
    // verge's edge (deeper and it is raised to it)
    static get UNDER_M() { return 0.12; }
    static get FILL_M() { return 0.3; }
    // The ribbon is drawn this much over the bed (over a road's LIFT_M, so on a road's verge the path's mouth wins)
    static get LIFT_M() { return 0.03; }
    static get CELL_M() { return 8; }
    // A bank falls from each carriageway's edge (BANK_IN_M past it, BANK_UNDER_M under the bed) at 1:1 down BANK_M, in
    // the land's apron: the land's 8 m triangles cannot follow a way's edge across a slope, and where they lie under
    // it the bank closes the gap; where they stand over it they cover it
    static get BANK_IN_M() { return 0.5; }
    static get BANK_UNDER_M() { return 0.04; }
    static get BANK_M() { return 1.6; }
    // (6 m left a face under a drive where it left a town's yard down a slope: a fill that long is still a bank)
    static get BANK_MAX_M() { return 10; }
    static get BANK_INTO_M() { return 0.3; }
    static get HASH_M() { return 32; }
    // Each kind's surface bits for RoadMesh's ribbon (js/world/surfaces.js), by the file's surface name
    static surfaceBits(name) {
        const S = typeof WorldSurfaces === 'undefined' ? null : WorldSurfaces.CLASSES;
        return S && S[name] ? S[name].bit : 0;
    }

    // The access data of a folder, or null where its manifest names none (or it cannot be read: the world rides without)
    static async fetch(data) {
        const pointer = data.manifest && data.manifest.access;
        const files = pointer ? pointer.files || (pointer.file ? [pointer.file] : []) : [];
        if (!files.length) return null;
        try {
            // (access/doors.json holds the kinds and the buildings, each access/p-*.json some of the paths)
            const parts = await Promise.all(files.map(async f => JSON.parse(new TextDecoder().decode(await data.fetchBuffer(f)))));
            const doors = parts.find(p => p.buildings) || { kinds: {}, buildings: [] };
            return WorldAccess.decode({ ...doors, paths: parts.flatMap(p => p.paths || []).sort((a, b) => a.id - b.id) });
        } catch (error) {
            console.warn(`world access unavailable (${error.message}); the world has no paths to its buildings`);
            return null;
        }
    }

    // The file's form read into metres (tools/world/access.mjs decodeAccess is the same)
    static decode(json) {
        const undelta = vs => { const out = new Float64Array(vs.length); let v = 0; for (let i = 0; i < vs.length; i++) out[i] = (v += vs[i]) / 100; return out; };
        return { ...json, paths: json.paths.map(p => ({ ...p, x: undelta(p.x), z: undelta(p.z), y: undelta(p.y) })) };
    }

    constructor(json) {
        this.json = json;
        this.paths = json.paths.map(p => {
            const kind = json.kinds[p.kind];
            const n = p.x.length;
            const s = new Float64Array(n);
            for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
            return { id: p.id, kind: p.kind, half: kind.width / 2, surface: kind.surface, x: p.x, z: p.z, y: p.y, s, n, to: p.to, from: p.from };
        });
        this.hash = new Map();
        const m = WorldAccess.HASH_M, reach = WorldAccess.VERGE_M + 2;
        for (const p of this.paths) {
            for (let i = 0; i + 1 < p.n; i++) {
                const r = p.half + reach;
                for (let cx = Math.floor((Math.min(p.x[i], p.x[i + 1]) - r) / m); cx <= Math.floor((Math.max(p.x[i], p.x[i + 1]) + r) / m); cx++) {
                    for (let cz = Math.floor((Math.min(p.z[i], p.z[i + 1]) - r) / m); cz <= Math.floor((Math.max(p.z[i], p.z[i + 1]) + r) / m); cz++) {
                        const key = cx * 65536 + cz;
                        let list = this.hash.get(key);
                        if (!list) this.hash.set(key, (list = []));
                        list.push(p.id * 65536 + i);
                    }
                }
            }
        }
        this.byBuilding = new Map((json.buildings || []).map(r => [r.b, r]));
    }

    // Every segment of a path within `reach` of the carriageway's edge at (x, z): [{p, i, t, d, y}], nearest first. A
    // point past a segment's end belongs to the next one, except past the path's own ends (`any`: every segment)
    near(x, z, reach = 0, out = [], any = false) {
        out.length = 0;
        const list = this.hash.get(Math.floor(x / WorldAccess.HASH_M) * 65536 + Math.floor(z / WorldAccess.HASH_M));
        if (!list) return out;
        for (const ref of list) {
            const p = this.paths[Math.floor(ref / 65536)], i = ref % 65536;
            const dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], run = dx * dx + dz * dz;
            const raw = run === 0 ? 0 : ((x - p.x[i]) * dx + (z - p.z[i]) * dz) / run;
            if (!any && ((raw < 0 && i > 0) || (raw > 1 && i < p.n - 2))) continue;
            const t = Math.max(0, Math.min(1, raw));
            const d = Math.hypot(p.x[i] + dx * t - x, p.z[i] + dz * t - z);
            if (d > p.half + reach) continue;
            out.push({ p, i, t, d, y: p.y[i] + (p.y[i + 1] - p.y[i]) * t });
        }
        if (out.length > 1) out.sort((a, b) => a.d - a.p.half - (b.d - b.p.half) || a.p.id - b.p.id);
        return out;
    }

    // The bed's height under (x, z) on a ribbon or its drawn verge (the highest where two meet), or null
    bedAt(x, z) {
        const hits = this.near(x, z, WorldAccess.VERGE_M, this.scratch || (this.scratch = []));
        let best = null;
        for (const h of hits) if (best === null || h.y > best) best = h.y;
        return best;
    }

    // The path whose carriageway holds (x, z) ({p, d, y}), or null
    pathAt(x, z, more = 0.2) {
        const hits = this.near(x, z, more, this.scratch || (this.scratch = []));
        return hits.length ? hits[0] : null;
    }

    // The surface class under (x, z) where it is not plain asphalt (WorldGround.surfaceAt's form), or null; `y` the
    // height read at, within WorldSurfaces.LEVEL_M of the bed
    surfaceAt(x, z, y = null) {
        const hit = this.pathAt(x, z, 0.3);
        if (!hit || hit.p.surface === 'asphalt' || typeof WorldSurfaces === 'undefined') return null;
        if (y !== null && Math.abs(hit.y - y) > WorldSurfaces.LEVEL_M) return null;
        const c = WorldSurfaces.CLASSES[hit.p.surface];
        return c ? { name: hit.p.surface, ...c } : null;
    }

    // A building's record by its index in the folder's buildings.bin: {b, reach, door, garage} (the doors' interface,
    // .agent/system/world.md "Every building has a way to it"), or null
    house(index) {
        return this.byBuilding.get(index) || null;
    }

    // The land laid to the paths, on a height tile as it is decoded (WorldData.reshape). Points every half metre along
    // each way, across its carriageway and CUT_PAST_M past its edges: every node of a land triangle that holds one is
    // cut to UNDER_M under that point's bed (the lowest over all its points), so no land the mesh draws stands over a
    // ribbon; such a node is also filled up to FILL_M under the bed at the way's point nearest it where that leaves the
    // cut standing (the cut wins). Where a way climbs across a triangle the cut leaves the land under its upper end, and
    // the way's banks and faces close the gap down to it (AccessWorld.closure). A node is read by its place on the
    // land's grid, not by its tile, so the two tiles that share an edge give its node the same height. A node the
    // importer gave a road, a wall, a drop or water is never moved: the road keeps its ground. Returns the nodes moved
    static get CUT_PAST_M() { return 0.3; }
    shapeTile(tile) {
        const N = 65, cell = WorldAccess.CELL_M, x0 = tile.tx * 512, z0 = tile.tz * 512;
        const heights = tile.heights, zones = tile.zones;
        const fixed = k => zones && (zones[k] === 1 || zones[k] === 3 || zones[k] === 4 || zones[k] === 5);
        const margin = cell + 4;
        const low = new Float64Array(N * N).fill(Infinity);
        const nodesOf = (x, z) => {
            const u = (x - x0) / cell, v = (z - z0) / cell;
            const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
            const tri = a + b <= 1 ? [[i, j], [i + 1, j], [i, j + 1]] : [[i + 1, j + 1], [i, j + 1], [i + 1, j]];
            return tri.filter(([gi, gj]) => gi >= 0 && gj >= 0 && gi < N && gj < N).map(([gi, gj]) => gj * N + gi);
        };
        let any = false;
        for (const p of this.paths) {
            let inside = false;
            for (let i = 0; i < p.n && !inside; i++) inside = p.x[i] >= x0 - margin - 16 && p.x[i] <= x0 + 512 + margin + 16 && p.z[i] >= z0 - margin - 16 && p.z[i] <= z0 + 512 + margin + 16;
            if (!inside) continue;
            const steps = Math.max(1, Math.ceil(p.s[p.n - 1] / 0.5));
            let i = 0;
            for (let q = 0; q <= steps; q++) {
                const s = (p.s[p.n - 1] * q) / steps;
                while (i < p.n - 2 && p.s[i + 1] < s) i++;
                const run = p.s[i + 1] - p.s[i], t = run > 0 ? (s - p.s[i]) / run : 0;
                const x = p.x[i] + (p.x[i + 1] - p.x[i]) * t, z = p.z[i] + (p.z[i + 1] - p.z[i]) * t, y = p.y[i] + (p.y[i + 1] - p.y[i]) * t;
                if (x < x0 - margin || x > x0 + 512 + margin || z < z0 - margin || z > z0 + 512 + margin) continue;
                const len = Math.hypot(p.x[i + 1] - p.x[i], p.z[i + 1] - p.z[i]) || 1;
                const lx = (p.z[i + 1] - p.z[i]) / len, lz = -(p.x[i + 1] - p.x[i]) / len;
                const edge = p.half + WorldAccess.CUT_PAST_M;
                for (let u = -edge; u <= edge + 1e-6; u += 0.5) {
                    for (const k of nodesOf(x + lx * u, z + lz * u)) { low[k] = Math.min(low[k], y - WorldAccess.UNDER_M); any = true; }
                }
            }
        }
        if (!any) return 0;
        let moved = 0;
        const hits = [];
        for (let k = 0; k < N * N; k++) {
            if (low[k] === Infinity || fixed(k)) continue;
            this.near(x0 + (k % N) * cell, z0 + Math.floor(k / N) * cell, WorldAccess.CUT_PAST_M + cell * Math.SQRT2, hits, true);
            const fill = hits.length ? hits[0].y - WorldAccess.FILL_M : -Infinity;
            const held = Math.min(low[k], Math.max(fill, heights[k]));
            if (held !== heights[k]) { heights[k] = held; moved++; }
        }
        return moved;
    }
}

class AccessWorld {
    // A bank's colour, linear: sRGB (0.42, 0.38, 0.22)
    static get BANK_LINEAR() { return [0.42, 0.38, 0.22].map(v => Math.pow(v, 2.2)); }
    // Bare earth at a bank's foot, linear: sRGB (0.40, 0.33, 0.24)
    static get EARTH_LINEAR() { return [0.40, 0.33, 0.24].map(v => Math.pow(v, 2.2)); }
    // Ribbons are drawn whole for every path with a point within DRAW_M of the bike, made again once it has moved
    // REBUILD_M; rows every ROW_M or at a turn of ROW_TURN radians
    static get DRAW_M() { return 320; }
    static get REBUILD_M() { return 60; }
    static get ROW_M() { return 3; }
    static get ROW_TURN() { return 0.12; }

    // Joined to `env` once, before its tiles are drawn: the land shaped as each tile is decoded, the physics told, and
    // each building's front door handed to the houses (Scenery.housePose turns a house's front to it)
    static attach(env, data) {
        const access = new WorldAccess(data);
        const world = new AccessWorld(env, access);
        // (the land is laid to the paths by `shapeLand`, which the environment calls once the railway has shaped its own:
        // a bed's batter near a path would else lift the land the path cut)
        if (env.ground) env.ground.access = access;
        const list = env.data.buildings || [];
        list.forEach((b, index) => {
            const rec = access.house(index);
            if (rec && rec.door) b.facing = rec.door.facing;
            // (and the whole record, for the garage door: Scenery.driveReaches)
            if (rec) b.access = rec;
        });
        env.group.add(world.group);
        return world;
    }

    // The land laid to the paths, after the other shapers of every tile held or decoded from here on
    shapeLand() {
        this.env.data.reshape(tile => this.access.shapeTile(tile));
    }

    constructor(env, access) {
        this.env = env;
        this.access = access;
        this.group = new THREE.Group();
        this.group.name = 'access';
        this.mesh = null;
        this.builtAt = null;
        this.building = null;
        this.meshTriangles = 0;
        // (the land as drawn, for the banks: the tile's land, not the way's bed over it)
        this.landAt = (x, z) => { const y = env.ground && env.ground.tileHeight ? env.ground.tileHeight(x, z, false) : null; return Number.isFinite(y) ? y : null; };
        this.shade = (x, z, down) => AccessWorld.shade(AccessWorld.landColour(env.data, x, z), x, z, down);
    }

    // The ribbon of a way: roadKind.x -1 tells the road's shader (RoadSurface) a way's soft edge and ruts
    static mark(geometry) {
        const kind = geometry.attributes.roadKind;
        if (kind) { for (let k = 0; k < kind.count; k++) kind.array[k * 2] = -1; kind.needsUpdate = true; }
        return geometry;
    }

    // The land's own linear colour at (x, z), between its four nodes (TerrainMesh.colours), or null where its tile is
    // not held
    static landColour(data, x, z) {
        if (!data || !data.tile || typeof TerrainMesh === 'undefined') return null;
        const m = WorldData.TILE_M, n = WorldData.TILE_N, cell = WorldData.CELL_M, tx = Math.floor(x / m), tz = Math.floor(z / m);
        const tile = data.tile(`${tx},${tz}`);
        if (!tile) return null;
        const grid = TerrainMesh.colours(tile, data.cover ? data.cover(`${tx},${tz}`) : null);
        const gx = Math.max(0, Math.min(n - 1.001, (x - tx * m) / cell)), gz = Math.max(0, Math.min(n - 1.001, (z - tz * m) / cell));
        const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, out = [0, 0, 0];
        for (let q = 0; q < 3; q++) {
            const a = grid[(j * n + i) * 3 + q], b = grid[(j * n + i + 1) * 3 + q], c = grid[((j + 1) * n + i) * 3 + q], d = grid[((j + 1) * n + i + 1) * 3 + q];
            out[q] = (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
        }
        return out;
    }

    // A bank's colour: the land's (`land`, linear; BANK_LINEAR where none is held), mottled over a metre or two, and
    // toward bare earth at its foot (`down` 1), where the cut or the fill shows through the turf
    static shade(land, x, z, down) {
        const base = land || AccessWorld.BANK_LINEAR, earth = AccessWorld.EARTH_LINEAR;
        const mottle = 0.82 + 0.36 * (LandShade.noise(x, z, 1.7, 21) * 0.6 + LandShade.noise(x, z, 0.6, 22) * 0.4);
        const bare = Math.min(1, Math.max(0, down * 0.75 + (LandShade.noise(x, z, 2.3, 23) - 0.5) * 0.5));
        return base.map((v, k) => (v + (earth[k] - v) * bare) * mottle);
    }

    // The rows of a path for RoadMesh's ribbon: decimated, the last row at a road's edge (its mouth on the verge)
    static rowsOf(p) {
        const bits = WorldAccess.surfaceBits(p.surface);
        const rows = [];
        for (let i = 0; i < p.n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(p.n - 1, i + 1);
            const heading = Math.atan2(p.x[b] - p.x[a], p.z[b] - p.z[a]);
            rows.push({ x: p.x[i], z: p.z[i], y: p.y[i] + WorldAccess.LIFT_M - RoadMesh.LIFT_M, heading, width: p.half * 2, bits, s: p.s[i], centre: 0, left: 0, right: 0, keep: i === 0 || i === p.n - 1 });
        }
        return RoadMesh.decimate(rows, AccessWorld.ROW_M, AccessWorld.ROW_TURN);
    }

    // The ribbons round (x, z), in steps (one path a step): {geometry, triangles}
    *buildSteps(x, z) {
        const parts = [], banks = [], walls = [], downs = [];
        const reach = AccessWorld.DRAW_M;
        for (const p of this.access.paths) {
            let near = false;
            for (let i = 0; i < p.n && !near; i += 4) near = Math.hypot(p.x[i] - x, p.z[i] - z) <= reach;
            if (!near) continue;
            const rows = AccessWorld.rowsOf(p);
            if (rows.length < 2) continue;
            parts.push(AccessWorld.mark(RoadMesh.nearRibbon(rows, null, true).geometry));
            const closed = AccessWorld.bank(rows, this.landAt);
            banks.push(closed.bank);
            walls.push(closed.wall);
            downs.push(closed.bankDown);
            yield;
        }
        const built = AccessWorld.merge(parts);
        built.bank = AccessWorld.bankGeometry(banks, downs, this.shade);
        built.wall = AccessWorld.wallGeometry(walls, this.shade);
        return built;
    }

    // How each side of a way's row is closed down to the land (`landAt(x, z)`: the land as drawn, or null where no tile
    // is held): a bank at 1:1 from BANK_IN_M past the carriageway's edge, out until it meets the land and BANK_INTO_M
    // into it (BANK_M where the land is not known); where it would run more than BANK_MAX_M, a dry-stone face from the
    // edge down to BANK_INTO_M under the land there, as a road's retaining wall stands: {top, foot, kind}
    static closure(row, sign, landAt) {
        const B = WorldAccess, lift = WorldAccess.LIFT_M - RoadMesh.LIFT_M;
        const y0 = row.y - lift - B.BANK_UNDER_M;
        const point = (out, down) => { const p = RoadMesh.place(row, sign * (row.width / 2 + B.BANK_IN_M + out)); return [p.x, y0 - down, p.z]; };
        const top = point(0, 0);
        if (!landAt) return { top, foot: point(B.BANK_M, B.BANK_M), kind: 'bank' };
        for (let d = 0; d <= B.BANK_MAX_M; d += 0.25) {
            const [x, , z] = point(d, 0);
            const land = landAt(x, z);
            if (land === null) return { top, foot: point(B.BANK_M, B.BANK_M), kind: 'bank' };
            // (and its foot, BANK_INTO_M on, in the land too: on a crest the land fell away again past the bank's foot)
            if (land >= y0 - d) {
                const foot = point(d + B.BANK_INTO_M, d + B.BANK_INTO_M), under = landAt(foot[0], foot[2]);
                if (under === null || under >= foot[1]) return { top, foot, kind: 'bank' };
            }
        }
        const land = landAt(top[0], top[2]);
        return { top, foot: [top[0], (land === null ? y0 - B.BANK_MAX_M : Math.min(land, y0)) - B.BANK_INTO_M, top[2]], kind: 'wall' };
    }

    // The banks and the faces of a way's rows, both sides: {bank, wall} positions of their triangles
    static bank(rows, landAt = null) {
        const bank = [], wall = [], bankDown = [];
        for (const sign of [-1, 1]) {
            const ends = rows.map(row => AccessWorld.closure(row, sign, landAt));
            for (let k = 0; k + 1 < rows.length; k++) {
                const p = ends[k], q = ends[k + 1];
                // (a face where either end needs one: a bank's foot beside a face's would leave a hole)
                const out = p.kind === 'wall' || q.kind === 'wall' ? wall : bank;
                const pf = out === wall && p.kind !== 'wall' ? [p.top[0], Math.min(p.foot[1], q.foot[1]), p.top[2]] : p.foot;
                const qf = out === wall && q.kind !== 'wall' ? [q.top[0], Math.min(p.foot[1], q.foot[1]), q.top[2]] : q.foot;
                out.push(...p.top, ...q.top, ...qf, ...p.top, ...qf, ...pf);
                if (out === bank) bankDown.push(0, 0, 1, 0, 1, 1);
            }
        }
        return { bank, wall, bankDown };
    }

    // (the faces in the land's material in the retaining walls' stone colour: the stone material's courses need
    // the road works' attributes, and without them a face was drawn black)
    // (a face is the land's earth darkened toward the walls' stone: in the walls' pale stone colour, lit by its up normal
    // as the land is, it read as a white box under the way. Its normal stays up: wound either way along a row, a true
    // one faced into the hill on one side and was drawn black)
    static wallGeometry(walls, shade = null) {
        const geometry = AccessWorld.bankGeometry(walls);
        if (!geometry) return null;
        const stone = RoadMesh.COLORS.wall.map(v => Math.pow(v, 2.2)), colours = geometry.attributes.color.array, at = geometry.attributes.position.array;
        for (let k = 0; k < colours.length; k += 3) {
            const earth = shade ? shade(at[k], at[k + 2], 1) : stone;
            colours.set(earth.map((v, q) => (v * 0.6 + stone[q] * 0.4) * 0.7), k);
        }
        // (its detail read along the face and down it: read from x and z, an upright face drew it in streaks)
        const uvs = geometry.attributes.uv.array, m = RoadSurface.ASPHALT_M;
        for (let k = 0, v = 0; k < at.length; k += 3, v += 2) { uvs[v] = (at[k] + at[k + 2]) / m; uvs[v + 1] = at[k + 1] / m; }
        return geometry;
    }

    // `downs`: for each vertex of `banks`, 0 at a bank's top and 1 at its foot (none: a face, all one colour);
    // `shade(x, z, down)`: its linear colour (none: BANK_LINEAR)
    static bankGeometry(banks, downs = null, shade = null) {
        const count = banks.reduce((n, b) => n + b.length, 0);
        if (!count) return null;
        const positions = new Float32Array(count), colours = new Float32Array(count), down = new Float32Array(count / 3);
        const c = AccessWorld.BANK_LINEAR;
        let at = 0;
        for (const b of banks) { positions.set(b, at); at += b.length; }
        if (downs) { let v = 0; for (const d of downs) { down.set(d, v); v += d.length; } }
        // (each triangle wound to face up and out, so its normal is lit as the land beside it: wound as the rows ran,
        // one side's banks faced down and were drawn black)
        for (let k = 0; k < count; k += 9) {
            const ax = positions[k + 3] - positions[k], ay = positions[k + 4] - positions[k + 1], az = positions[k + 5] - positions[k + 2];
            const bx = positions[k + 6] - positions[k], by = positions[k + 7] - positions[k + 1], bz = positions[k + 8] - positions[k + 2];
            const ny = az * bx - ax * bz;
            const flat = Math.abs(ny) < 1e-6 * (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) + 1e-9);
            if (!flat && ny < 0) {
                for (let q = 0; q < 3; q++) { const t = positions[k + 3 + q]; positions[k + 3 + q] = positions[k + 6 + q]; positions[k + 6 + q] = t; }
                const v = k / 3, t = down[v + 1]; down[v + 1] = down[v + 2]; down[v + 2] = t;
            }
        }
        for (let k = 0; k < count; k += 3) colours.set(shade ? shade(positions[k], positions[k + 2], down[k / 3]) : c, k);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        // (lit as the land it slopes down to: its normal up, as a stop's bank is; and a uv for the land's detail, which
        // the apron's material reads)
        const normals = new Float32Array(count), uvs = new Float32Array((count / 3) * 2), m = RoadSurface.ASPHALT_M;
        for (let k = 0; k < count; k += 3) { normals[k + 1] = 1; uvs[(k / 3) * 2] = positions[k] / m; uvs[(k / 3) * 2 + 1] = positions[k + 2] / m; }
        geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
        geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        // (its colours are linear already: Graphics.fixColorSpaces decoded them a second time, near black)
        geometry.userData.linearColors = true;
        geometry.computeBoundingSphere();
        return geometry;
    }

    build(x, z) {
        const steps = this.buildSteps(x, z);
        for (;;) { const r = steps.next(); if (r.done) return r.value; }
    }

    // Indexed geometries of one layout into one (null when there are none)
    static merge(parts) {
        if (!parts.length) return { geometry: null, triangles: 0 };
        const names = Object.keys(parts[0].attributes);
        const geometry = new THREE.BufferGeometry();
        let count = 0, indices = 0;
        for (const g of parts) { count += g.attributes.position.count; indices += g.index.count; }
        for (const name of names) {
            const size = parts[0].attributes[name].itemSize;
            const out = new Float32Array(count * size);
            let at = 0;
            for (const g of parts) { out.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
            geometry.setAttribute(name, new THREE.BufferAttribute(out, size));
        }
        const index = new Uint32Array(indices);
        let at = 0, base = 0;
        for (const g of parts) {
            const src = g.index.array;
            for (let k = 0; k < src.length; k++) index[at + k] = src[k] + base;
            at += src.length;
            base += g.attributes.position.count;
            g.dispose();
        }
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.computeBoundingSphere();
        return { geometry, triangles: indices / 3 };
    }

    // Each step: the ribbons are made again in steps once the bike is REBUILD_M from where they were made
    update(position, budgetMs = 2) {
        const moved = !this.builtAt || Math.hypot(position.x - this.builtAt.x, position.z - this.builtAt.z) > AccessWorld.REBUILD_M;
        if (moved && !this.building) this.building = { at: { x: position.x, z: position.z }, steps: this.buildSteps(position.x, position.z) };
        if (!this.building) return;
        const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const until = now() + budgetMs;
        for (;;) {
            const r = this.building.steps.next();
            if (r.done) { this.swap(r.value, this.building.at); this.building = null; break; }
            if (now() > until) break;
        }
    }

    // Builds the ribbons round (x, z) at once (a probe, a test, the first frame)
    settle(position) {
        this.building = null;
        this.swap(this.build(position.x, position.z), { x: position.x, z: position.z });
    }

    swap(built, at) {
        for (const m of [this.mesh, this.bankMesh, this.wallMesh]) if (m) { this.group.remove(m); m.geometry.dispose(); }
        this.mesh = this.bankMesh = this.wallMesh = null;
        this.builtAt = at;
        this.meshTriangles = built.triangles + (built.bank ? built.bank.attributes.position.count / 3 : 0) + (built.wall ? built.wall.attributes.position.count / 3 : 0);
        if (built.wall) {
            this.wallMesh = RoadMesh.mesh(built.wall, 'access-walls', RoadMesh.apronMaterial());
            this.wallMesh.userData.world = 'access';
            this.group.add(this.wallMesh);
        }
        if (built.bank) {
            this.bankMesh = RoadMesh.mesh(built.bank, 'access-banks', RoadMesh.apronMaterial());
            this.bankMesh.userData.world = 'access';
            this.group.add(this.bankMesh);
        }
        if (!built.geometry) return;
        this.mesh = RoadMesh.mesh(built.geometry, 'access-paths', RoadSurface.nearMaterial());
        this.mesh.userData.world = 'access';
        this.group.add(this.mesh);
    }

    // The triangles drawn now (the window's count)
    get triangles() {
        return this.mesh ? this.meshTriangles : 0;
    }

    dispose() {
        if (this.mesh) this.mesh.geometry.dispose();
        if (this.bankMesh) this.bankMesh.geometry.dispose();
        if (this.wallMesh) this.wallMesh.geometry.dispose();
        if (this.env.group) this.env.group.remove(this.group);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldAccess, AccessWorld };
