// TownGround: the ground of a world's towns and villages, by rule from the buildings the folder holds (buildings.bin,
// every building within 200 m of the ride), the same rule for every place (.agent/system/world.md, "Town ground").
//
//   levels     the density of a point is the share of the ground within RULE.radiusM covered by the footprints of
//              houses, chapels and sheds (not walls). Town core from levels.core, village street from levels.street,
//              edge of village from levels.edge; a house with less round it is a farmstead
//   ground     a core is paved wall to wall (setts); a village street is paved within streetRoadM of a road and
//              streetYardM of a house (asphalt or concrete), its gardens are the land; the edge of a village has a
//              gravel yard edgeYardM round each house; a farmstead a gravel yard farmYardM round its house when a road
//              is within farmRoadM. Read per pixel in the land's shader from a window texture round the bike (`mask`,
//              GLSL), and on a ride's verge in the near road's shader. The physics rides the paving as a road
//              (WorldGround.zoneAt), the ground cover and the trees keep off it (GroundCover.site, Scenery tree sites)
//   sidewalks  along the ride in a village street or a core, on each side with a house front within sidewalk.frontM of
//              the carriageway's edge: 1.8 m wide (1.5 m where the gap to the houses is short), a granite kerb
//              kerbM high, the top in a lighter asphalt, dropped to dropM at each end of a run. None on a bridge, in a
//              tube, at a side road's mouth, on a stopping place's pad, on a retaining wall or where its parapet or
//              its taper stands, in a bend under minRadiusM, or where the land at its outer edge stands over its top.
//              The physics stands on its top (WorldGround.heightAt: a step of kerbM at the carriageway's edge) and
//              rides it as a road; the ride's edge line is not painted on a side with one (restyle)
//   lanes      a side road of a lane class in a core is drawn in setts with no lines (the cobbles bit), and no side
//              road in a core or a village street has edge lines (BIT: RoadSurface.styles)
//
// Everything a physics step reads (the levels, the paving, the sidewalks) is a function of the folder's data and of
// what is resident near the bike, never of the texture. No THREE outside the mesh, the texture and the materials.
class TownGround {
    static get RULE() {
        return {
            radiusM: 40,
            coverCellM: 4,
            latticeM: 8,
            hashM: 16,
            levels: { core: 0.22, street: 0.12, edge: 0.04 },
            // The density either side of a level's threshold over which the ground blends from one level's to the next
            blend: 0.02,
            coreReachM: 12,
            streetRoadM: 10,
            streetYardM: 4,
            edgeYardM: 3,
            farmYardM: 4,
            farmRoadM: 60,
            farmMinAreaM2: 50,
            // The share of paving the physics rides as a road
            pavedShare: 0.5,
            sidewalk: {
                widthM: 1.8, narrowM: 1.5, frontM: 10, alongM: 10, wideGapM: 3.3, minGapM: 2.0, wideShare: 0.7,
                kerbM: 0.12, kerbWidthM: 0.15, dropM: 0.02, driveSideM: 0.5, driveReachM: 2.5, minRunM: 8, minRadiusM: 20, skirtM: 0.3, skirtRunM: 0.6,
                landOverM: 0.1, landUnderM: 1.5, reachM: 600, rankM: 40
            },
            window: { sizeM: 1024, texelM: 2, recentreM: 256, budgetMs: 2, sidesEveryMs: 4000 },
            laneClasses: ['3m Strasse', '4m Strasse', 'Platz', 'Dienstzufahrt']
        };
    }

    static get LEVEL() { return { none: 0, farm: 1, edge: 2, street: 3, core: 4 }; }
    static get KIND() { return { asphalt: 0, setts: 1, gravel: 2 }; }
    // A side row in a village street or a core: no edge lines (RoadSurface.styles)
    static get BIT() { return 16; }
    static get COBBLES() { return 8; }

    // The surfaces' colours (sRGB albedo; measured on the owner's photos in overcast light: granite setts 98 to 115,
    // the slab band about 120, a concrete yard 166, 162, 158 in sun; brought to the land's scale, where grass is 0.30:
    // at the photos' own numbers the paving read near white in the game's sun; a little warm, as the photos' granite
    // and its dust are, since the sky's fill turns a neutral grey blue)
    static get COLORS() {
        return {
            setts: [0.33, 0.32, 0.30],
            joint: [0.18, 0.18, 0.17],
            asphalt: [0.34, 0.33, 0.31],
            gravel: [0.36, 0.35, 0.33],
            kerb: [0.50, 0.50, 0.49],
            walk: [0.36, 0.36, 0.36]
        };
    }

    constructor(env) {
        this.env = env;
        this.route = env.route;
        this.ground = env.ground;
        const R = TownGround.RULE;
        TownGround.indexInto(this, (env.data && env.data.buildings) || []);
        // The ride's points by 16 m cell (the roads a village street is paved from)
        this.rideHash = new Map();
        const points = this.route.points;
        for (let i = 0; i < points.length; i++) {
            const key = TownGround.key(Math.floor(points[i].x / R.hashM), Math.floor(points[i].z / R.hashM));
            (this.rideHash.get(key) || this.rideHash.set(key, []).get(key)).push(i);
        }
        this.want = null;
        this.gate = new Int8Array(Math.max(0, points.length * 2)).fill(-1);
        this.scratch = {};
        this.group = typeof THREE !== 'undefined' ? new THREE.Group() : null;
        if (this.group) this.group.name = 'world-town';
        this.mesh = null;
        this.triangles = 0;
        this.atBike = null;
        this.drawnKey = '';
        this.maskJob = null;
        TownGround.active = this;
    }

    // The buildings' index the levels read (houses, chapels and sheds; walls left out): by 16 m cell, and the
    // footprints' area by 4 m cell, each footprint read every metre; the density lattice filled as it is read
    static indexInto(target, list) {
        const R = TownGround.RULE;
        target.buildings = list.filter(b => b.kind !== 4 && b.w > 0 && b.d > 0).map(b => ({ ...b, reach: Math.hypot(b.w, b.d) / 2, area: b.w * b.d }));
        target.hash = new Map();
        for (const b of target.buildings) {
            const x0 = Math.floor((b.x - b.reach) / R.hashM), x1 = Math.floor((b.x + b.reach) / R.hashM);
            const z0 = Math.floor((b.z - b.reach) / R.hashM), z1 = Math.floor((b.z + b.reach) / R.hashM);
            for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
                const key = TownGround.key(cx, cz);
                (target.hash.get(key) || target.hash.set(key, []).get(key)).push(b);
            }
        }
        target.cover = new Map();
        for (const b of target.buildings) {
            const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
            for (let a = -b.d / 2 + 0.5; a < b.d / 2; a += 1) {
                for (let c = -b.w / 2 + 0.5; c < b.w / 2; c += 1) {
                    const x = b.x + fx * a + fz * c, z = b.z + fz * a - fx * c;
                    const key = TownGround.key(Math.floor(x / R.coverCellM), Math.floor(z / R.coverCellM));
                    target.cover.set(key, (target.cover.get(key) || 0) + 1);
                }
            }
        }
        target.lattice = new Map();
        return target;
    }

    // The level at (x, z) from a list of buildings alone ({x, z, w, d, heading, kind}: buildings.bin's records, the
    // importer's boxes), as the runtime reads it: 'core', 'street', 'edge', 'farm' (within farmYardM of a house of
    // farmMinAreaM2 or more where the density is under the edge's) or null. The one rule for the runtime and the
    // importer (tools/world/access.mjs): the list's index is made once and kept with it
    static levelAt(buildings, x, z) {
        const cache = TownGround.levelCache || (TownGround.levelCache = new WeakMap());
        let index = cache.get(buildings);
        if (!index) cache.set(buildings, (index = TownGround.indexInto(Object.create(TownGround.prototype), buildings)));
        return TownGround.LEVEL_NAMES[index.levelAt(x, z)];
    }

    // The yard a level lays round each house, in metres from its walls: a village street's streetYardM, the edge of a
    // village's edgeYardM, a farmstead's farmYardM (where a road is within farmRoadM); a core is paved wall to wall
    // (Infinity), and no level none
    static yardM(level) {
        const R = TownGround.RULE;
        return { core: Infinity, street: R.streetYardM, edge: R.edgeYardM, farm: R.farmYardM }[level] || 0;
    }

    static get LEVEL_NAMES() { return [null, 'farm', 'edge', 'street', 'core']; }

    static key(i, j) { return (i + 32768) * 65536 + (j + 32768); }

    // Signed distance from (x, z) to a building's box: negative inside (tools/world/buildings.mjs boxDistance)
    static boxDistance(b, x, z) {
        const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
        const dx = x - b.x, dz = z - b.z;
        const along = Math.abs(dx * fx + dz * fz) - b.d / 2, across = Math.abs(dx * fz - dz * fx) - b.w / 2;
        return Math.hypot(Math.max(along, 0), Math.max(across, 0)) + Math.min(Math.max(along, across), 0);
    }

    // Whether a building stands within about `reachM` of (x, z) (by 16 m cell)
    near(x, z, reachM) {
        const R = TownGround.RULE, r = Math.ceil(reachM / R.hashM);
        const cx = Math.floor(x / R.hashM), cz = Math.floor(z / R.hashM);
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (this.hash.has(TownGround.key(cx + a, cz + b))) return true;
        return false;
    }

    // The density at lattice node (i, j): footprint area within radiusM over the circle's area
    node(i, j) {
        const key = TownGround.key(i, j);
        let v = this.lattice.get(key);
        if (v !== undefined) return v;
        const R = TownGround.RULE, x = i * R.latticeM, z = j * R.latticeM;
        v = 0;
        if (this.near(x, z, R.radiusM + R.hashM)) {
            const c = R.coverCellM, r = R.radiusM, n = Math.ceil(r / c);
            const ci = Math.floor(x / c), cj = Math.floor(z / c);
            let sum = 0;
            for (let a = -n; a <= n; a++) {
                for (let b = -n; b <= n; b++) {
                    const dx = (ci + a + 0.5) * c - x, dz = (cj + b + 0.5) * c - z;
                    if (dx * dx + dz * dz > r * r) continue;
                    const area = this.cover.get(TownGround.key(ci + a, cj + b));
                    if (area) sum += area;
                }
            }
            v = sum / (Math.PI * r * r);
        }
        this.lattice.set(key, v);
        return v;
    }

    // The density at (x, z), bilinear over the 8 m lattice
    density(x, z) {
        const m = TownGround.RULE.latticeM;
        const fx = x / m, fz = z / m, i = Math.floor(fx), j = Math.floor(fz), u = fx - i, w = fz - j;
        const a = this.node(i, j), b = this.node(i + 1, j), c = this.node(i, j + 1), d = this.node(i + 1, j + 1);
        return (a * (1 - u) + b * u) * (1 - w) + (c * (1 - u) + d * u) * w;
    }

    // The level at (x, z) (LEVEL), with no blend
    levelAt(x, z) {
        const L = TownGround.RULE.levels, d = this.density(x, z), V = TownGround.LEVEL;
        if (d >= L.core) return V.core;
        if (d >= L.street) return V.street;
        if (d >= L.edge) return V.edge;
        return this.houseDistance(x, z, true) <= TownGround.RULE.farmYardM ? V.farm : V.none;
    }

    // Metres from (x, z) to the nearest building's walls (negative inside), at most 32; `farm` reads only houses
    // of farmMinAreaM2 or more
    houseDistance(x, z, farm = false) {
        const R = TownGround.RULE, list = this.hash.get(TownGround.key(Math.floor(x / R.hashM), Math.floor(z / R.hashM)));
        let best = 32;
        const look = l => {
            for (const b of l) {
                if (farm && (b.kind !== 1 || b.area < R.farmMinAreaM2)) continue;
                const d = TownGround.boxDistance(b, x, z);
                if (d < best) best = d;
            }
        };
        if (list) look(list);
        // (the cells round it: a house 16 m off lies in the next cell)
        if (best > 0) {
            const cx = Math.floor(x / R.hashM), cz = Math.floor(z / R.hashM);
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                if (!a && !b) continue;
                const l = this.hash.get(TownGround.key(cx + a, cz + b));
                if (l) look(l);
            }
        }
        return best;
    }

    // Metres from (x, z) out past the nearest road's carriageway edge (the ride, a side road in residence), at most
    // `most`, and the road's heading there in out.heading
    roadDistance(x, z, most, out = null) {
        const R = TownGround.RULE, cells = Math.ceil(most / R.hashM), points = this.route.points;
        const cx = Math.floor(x / R.hashM), cz = Math.floor(z / R.hashM);
        let best = most, heading = 0;
        const segment = (x0, z0, x1, z1, w0, w1) => {
            const dx = x1 - x0, dz = z1 - z0, run = dx * dx + dz * dz;
            const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / run));
            const d = Math.hypot(x0 + dx * t - x, z0 + dz * t - z) - (w0 + (w1 - w0) * t) / 2;
            if (d < best) { best = d; heading = Math.atan2(dx, dz); }
        };
        for (let a = -cells; a <= cells; a++) {
            for (let b = -cells; b <= cells; b++) {
                const list = this.rideHash.get(TownGround.key(cx + a, cz + b));
                if (!list) continue;
                for (const i of list) {
                    const p = points[i], q = points[Math.min(points.length - 1, i + 1)];
                    segment(p.x, p.z, q.x, q.z, p.width, q.width);
                }
            }
        }
        const g = this.ground;
        if (g && g.sideHash && g.sideSegments && g.sideSegments.length) {
            const H = WorldGround.SIDE_HASH_M, sc = Math.ceil(most / H), sx = Math.floor(x / H), sz = Math.floor(z / H);
            const seen = this.seen || (this.seen = new Set());
            seen.clear();
            for (let a = -sc; a <= sc; a++) {
                for (let b = -sc; b <= sc; b++) {
                    const list = g.sideHash.get((sx + a) * 65536 + (sz + b));
                    if (!list) continue;
                    for (const ref of list) {
                        if (seen.has(ref)) continue;
                        seen.add(ref);
                        const s = g.sideSegments[ref];
                        segment(s.x0, s.z0, s.x1, s.z1, s.w0, s.w1);
                    }
                }
            }
        }
        if (out) out.heading = heading;
        return best;
    }

    // The town's ground at (x, z): out.share (0 to 1 of paving), out.kind (KIND), out.level (LEVEL, unblended),
    // out.heading (the nearest road's, when `oriented`)
    surfaceAt(x, z, out = {}, oriented = false) {
        const R = TownGround.RULE, L = R.levels, K = TownGround.KIND, b = R.blend;
        out.share = 0;
        out.kind = K.gravel;
        out.level = TownGround.LEVEL.none;
        out.heading = 0;
        if (!this.near(x, z, R.radiusM + R.hashM)) return out;
        const d = this.density(x, z);
        const step = (lo, hi, v) => { const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
        const ramp = v => Math.max(0, Math.min(1, v + 0.5));
        // (the edge of a village starts at its threshold: a lone house's yard is a farmstead's, by its own rule)
        const core = step(L.core - b, L.core + b, d), street = step(L.street - b, L.street + b, d), edge = d >= L.edge ? 1 : 0;
        out.level = d >= L.core ? TownGround.LEVEL.core : d >= L.street ? TownGround.LEVEL.street : d >= L.edge ? TownGround.LEVEL.edge : TownGround.LEVEL.none;
        // (a core is paved wall to wall among its houses and along its streets, not out to the end of the density's
        // 40 m reach: past coreReachM of every house and road its edge is the land, as the critics read the paving
        // running on past the last houses as a car park)
        let share = core, kind = K.setts, road = null;
        if (share > 0) {
            const house = this.houseDistance(x, z);
            if (house > R.coreReachM - 0.5) {
                road = this.roadDistance(x, z, R.coreReachM + 2, out);
                share *= Math.max(ramp(R.coreReachM - house), ramp(R.coreReachM - road));
            }
        }
        if (share < 1 && street > 0) {
            road = this.roadDistance(x, z, R.streetRoadM + 2, out);
            const house = this.houseDistance(x, z);
            const v = street * Math.max(ramp(R.streetRoadM - road), ramp(R.streetYardM - house));
            if (v > share) { share = v; if (core < 0.5) kind = K.asphalt; }
        }
        if (share < 1 && edge > 0) {
            const v = edge * ramp(R.edgeYardM - this.houseDistance(x, z));
            if (v > share) { share = v; kind = K.gravel; }
        }
        if (share < 1 && out.level === TownGround.LEVEL.none) {
            const house = this.houseDistance(x, z, true);
            if (house <= R.farmYardM + 0.5) {
                const v = ramp(R.farmYardM - house);
                if (v > share && this.roadDistance(x, z, R.farmRoadM) < R.farmRoadM) {
                    share = v;
                    kind = K.gravel;
                    if (house <= R.farmYardM && out.level === TownGround.LEVEL.none) out.level = TownGround.LEVEL.farm;
                }
            }
        }
        out.share = share;
        out.kind = kind;
        if (oriented && share > 0 && road === null) this.roadDistance(x, z, 40, out);
        return out;
    }

    // The share of paving at (x, z)
    pavedShare(x, z) {
        return this.surfaceAt(x, z, this.scratch).share;
    }

    // Whether the physics rides (x, z) as a paved road
    paved(x, z) {
        return this.pavedShare(x, z) >= TownGround.RULE.pavedShare;
    }

    // The flag bits a side road's sample takes in a town: the cobbles bit on a lane in a core, BIT (no edge lines) in
    // a village street or a core
    laneBits(x, z, cls) {
        if (!this.buildings.length || !this.near(x, z, TownGround.RULE.radiusM + TownGround.RULE.hashM)) return 0;
        const L = TownGround.RULE.levels, d = this.density(x, z);
        if (d >= L.core && TownGround.RULE.laneClasses.includes(cls)) return TownGround.COBBLES | TownGround.BIT;
        return d >= L.street ? TownGround.BIT : 0;
    }

    // The sidewalk each ride row wants on each side from the data alone (the buildings, the ride's flags, places and
    // mouths): a width (0 none) at want[i * 2 + (sign > 0 ? 1 : 0)], made once
    wants() {
        if (this.want) return this.want;
        // (the ride's markings first: their mouths are read here, and they ask for the sidewalks in turn, restyle)
        if (!this.env.styles && this.env.roadStyles) {
            this.env.roadStyles();
            if (this.want) return this.want;
        }
        const R = TownGround.RULE, S = R.sidewalk, points = this.route.points, n = points.length;
        const want = new Float32Array(n * 2);
        this.want = want;
        if (!this.buildings.length || n < 3) return want;
        const env = this.env;
        const styles = env.styles || [];
        for (let i = 1; i < n - 1; i++) {
            const p = points[i];
            if ((p.bits & 7) || p.viaduct) continue;
            const ds = points[i + 1].s - points[i - 1].s;
            let dh = points[i + 1].heading - points[i - 1].heading;
            dh = Math.atan2(Math.sin(dh), Math.cos(dh));
            if (ds > 0 && Math.abs(dh) / ds > 1 / S.minRadiusM) continue;
            const half = p.width / 2, nx = Math.cos(p.heading), nz = -Math.sin(p.heading), fx = Math.sin(p.heading), fz = Math.cos(p.heading);
            for (const sign of [-1, 1]) {
                if ((sign > 0 ? p.padP : p.padN) > 0) continue;
                const style = styles[i] || {};
                if (sign > 0 ? style.mouthR : style.mouthL) continue;
                const mx = p.x + nx * sign * (half + 1), mz = p.z + nz * sign * (half + 1);
                if (!this.near(mx, mz, R.radiusM + R.hashM) || this.density(mx, mz) < R.levels.street) continue;
                // The nearest house front on this side, within alongM of the row along the road
                const ex = p.x + nx * sign * half, ez = p.z + nz * sign * half;
                let gap = Infinity;
                const cx = Math.floor(ex / R.hashM), cz = Math.floor(ez / R.hashM);
                for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                    for (const q of this.hash.get(TownGround.key(cx + a, cz + b)) || []) {
                        const dx = q.x - ex, dz = q.z - ez;
                        if ((dx * nx + dz * nz) * sign <= 0) continue;
                        if (Math.abs(dx * fx + dz * fz) > q.reach + S.alongM) continue;
                        gap = Math.min(gap, TownGround.boxDistance(q, ex, ez));
                    }
                }
                if (!(gap <= S.frontM) || gap < S.minGapM) continue;
                want[i * 2 + (sign > 0 ? 1 : 0)] = gap >= S.wideGapM ? S.widthM : S.narrowM;
            }
        }
        // Runs: a gap of one row between two rows that want one is filled; a run shorter than minRunM is dropped; a run
        // is one width, the wide one where wideShare of its rows have room for it
        for (const k of [0, 1]) {
            for (let i = 1; i < n - 1; i++) if (!want[i * 2 + k] && want[(i - 1) * 2 + k] && want[(i + 1) * 2 + k]) want[i * 2 + k] = Math.min(want[(i - 1) * 2 + k], want[(i + 1) * 2 + k]);
            let i = 0;
            while (i < n) {
                if (!want[i * 2 + k]) { i++; continue; }
                let j = i, wide = 0;
                while (j < n && want[j * 2 + k]) { if (want[j * 2 + k] >= S.widthM - 1e-3) wide++; j++; }
                const run = points[j - 1].s - points[i].s;
                const width = run < S.minRunM ? 0 : wide >= S.wideShare * (j - i) ? S.widthM : S.narrowM;
                for (let r = i; r < j; r++) want[r * 2 + k] = width;
                i = j;
            }
        }
        this.drops = this.dropsOf();
        return want;
    }

    // The ride's markings in a town: no edge line on a side with a sidewalk (RoadSurface.EDGE: the +lateral edge is
    // named 'right')
    restyle(styles) {
        const want = this.wants(), E = RoadSurface.EDGE;
        for (let i = 0; i < styles.length; i++) {
            if (want[i * 2] > 0) styles[i].left = E.none;
            if (want[i * 2 + 1] > 0) styles[i].right = E.none;
        }
    }

    // Whether the segment from row `index` on, on the `sign` side, has a sidewalk drawn now: both rows want one and
    // its place was read (gate) and found clear
    active(index, sign) {
        const want = this.wants(), k = sign > 0 ? 1 : 0;
        if (index < 0 || index + 1 >= this.route.points.length) return false;
        return want[index * 2 + k] > 0 && want[(index + 1) * 2 + k] > 0 && this.gate[index * 2 + k] === 1;
    }

    // The kerb's height over the road at row `r` on a side: dropped at a run's ends
    liftAt(r, sign) {
        const S = TownGround.RULE.sidewalk;
        if (this.drops && this.drops[r * 2 + (sign > 0 ? 1 : 0)]) return S.dropM;
        return this.active(r - 1, sign) && this.active(r, sign) ? S.kerbM : S.dropM;
    }

    // The dropped kerbs where a way to a building meets the ride (AccessWorld, its paths that end at the carriageway's
    // edge): every row within the way's half width and driveSideM of where it meets the edge is dropped to dropM on
    // that side, so the sidewalk ramps down across the drive and up again, as a real street's does. Made once, from
    // the paths' data: drops[i * 2 + (sign > 0 ? 1 : 0)]
    dropsOf() {
        const S = TownGround.RULE.sidewalk, R = TownGround.RULE, points = this.route.points;
        const drops = new Uint8Array(points.length * 2);
        const access = this.env.access && this.env.access.access;
        const paths = (access && access.paths) || [];
        for (const p of paths) {
            for (const end of [0, p.n - 1]) {
                const x = p.x[end], z = p.z[end];
                // The nearest ride row (by 16 m cell)
                let best = -1, bestD = Infinity;
                const cx = Math.floor(x / R.hashM), cz = Math.floor(z / R.hashM);
                for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
                    for (const i of this.rideHash.get(TownGround.key(cx + a, cz + b)) || []) {
                        const d = Math.hypot(points[i].x - x, points[i].z - z);
                        if (d < bestD) { bestD = d; best = i; }
                    }
                }
                if (best < 0) continue;
                const q = points[best];
                const lateral = (x - q.x) * Math.cos(q.heading) - (z - q.z) * Math.sin(q.heading);
                if (Math.abs(lateral) - q.width / 2 > S.driveReachM) continue;
                const along = (x - q.x) * Math.sin(q.heading) + (z - q.z) * Math.cos(q.heading), s = q.s + along;
                const k = lateral > 0 ? 1 : 0, span = p.half + S.driveSideM;
                // (at least the row nearest the drive's middle: the rows lie 4 m apart)
                let any = false;
                for (let i = Math.max(0, best - 4); i <= Math.min(points.length - 1, best + 4); i++) {
                    if (Math.abs(points[i].s - s) <= span) { drops[i * 2 + k] = 1; any = true; }
                }
                if (!any) {
                    const i = Math.abs(points[best].s - s) <= 2 || best === 0 ? best : points[best].s > s ? best - 1 : best + 1;
                    drops[Math.max(0, Math.min(points.length - 1, i)) * 2 + k] = 1;
                }
            }
        }
        return drops;
    }

    // Reads the segment's place once its ground is here: 1 clear, 0 not, -1 not yet known
    readGate(index, sign) {
        const k = index * 2 + (sign > 0 ? 1 : 0);
        if (this.gate[k] !== -1) return this.gate[k];
        const env = this.env, g = this.ground, S = TownGround.RULE.sidewalk;
        const walled = env.walledAt ? env.walledAt(index, sign) : false;
        if (walled === undefined) return -1;
        let ok = !walled;
        if (ok && env.taperAt && env.taperAt(index, sign, 0.5) > 0) ok = false;
        if (ok && env.parapetAt && env.parapetAt(index, sign, 0.5)) ok = false;
        if (ok && env.bridgedAt && env.bridgedAt(index, sign)) ok = false;
        const points = this.route.points;
        for (const r of [index, index + 1]) {
            if (!ok) break;
            const p = points[r], width = this.wants()[r * 2 + (sign > 0 ? 1 : 0)];
            const off = sign * (p.width / 2 + width);
            const x = p.x + Math.cos(p.heading) * off, z = p.z - Math.sin(p.heading) * off;
            const land = g.tileHeight(x, z);
            if (land === null) return -1;
            const zone = g.tileZone(x, z);
            if (zone === WorldData.ZONE.wall || zone === WorldData.ZONE.drop || zone === WorldData.ZONE.water) ok = false;
            else if (land > p.y + S.kerbM + S.landOverM || land < p.y - S.landUnderM) ok = false;
            // (a stop's area opens there: StopArea, ridden as a road)
            else if (g.stopAreas && g.stopAreas.some(area => area.holds(x, z, 0.5))) ok = false;
        }
        this.gate[k] = ok ? 1 : 0;
        return this.gate[k];
    }

    // The sidewalk's top at a located point (WorldGround.locate) `reach` out from the centre line of a road `half`
    // wide, or null where it has none
    sidewalkY(loc, half, reach) {
        if (reach <= half) return null;
        const sign = loc.lateral < 0 ? -1 : 1, i = loc.index;
        if (!this.active(i, sign)) return null;
        const width = this.want[i * 2 + (sign > 0 ? 1 : 0)], run = TownGround.RULE.sidewalk.skirtRunM;
        if (reach > half + width + run) return null;
        const t = Math.max(0, Math.min(1, loc.t || 0));
        const a = this.liftAt(i, sign), b = this.liftAt(i + 1, sign);
        const top = loc.roadY + a + (b - a) * t;
        if (reach <= half + width) return top;
        // (on the bevel down to the land behind it, as it is drawn)
        const at = this.ground.position(loc), land = this.ground.tileHeight(at.x, at.z);
        if (land === null || land >= top) return null;
        return top + (land - top) * (reach - half - width) / run;
    }

    // Reads the places of the sidewalks within reach of the bike, and draws them again when what is drawn changed
    update(position, force = false) {
        if (!position) return;
        const S = TownGround.RULE.sidewalk;
        const want = this.wants();
        if (!force && this.atBike && Math.hypot(position.x - this.atBike.x, position.z - this.atBike.z) < S.rankM && !this.pending) {
            this.stepMask(position);
            return;
        }
        this.atBike = { x: position.x, z: position.z };
        const points = this.route.points, segments = [];
        let pending = false;
        for (let i = 0; i + 1 < points.length; i++) {
            const p = points[i];
            if (Math.abs(p.x - position.x) > S.reachM || Math.abs(p.z - position.z) > S.reachM) continue;
            for (const sign of [-1, 1]) {
                const k = sign > 0 ? 1 : 0;
                if (!(want[i * 2 + k] > 0 && want[(i + 1) * 2 + k] > 0)) continue;
                const gate = this.readGate(i, sign);
                if (gate === -1) pending = true;
                if (gate === 1) segments.push(i * 2 + k);
            }
        }
        this.pending = pending;
        const key = segments.join(',');
        if (key !== this.drawnKey || force) {
            this.drawnKey = key;
            this.build(segments);
        }
        this.stepMask(position);
    }

    // The mesh of the sidewalks of these segments: the kerb's face, the kerb's top, the walk, and a skirt from the
    // walk's outer edge down into the land
    build(segments) {
        if (!this.group) return;
        if (this.mesh) {
            this.group.remove(this.mesh);
            this.mesh.geometry.dispose();
            this.mesh = null;
        }
        this.triangles = 0;
        if (!segments.length) return;
        const S = TownGround.RULE.sidewalk, C = TownGround.COLORS, points = this.route.points;
        const lin = c => c.map(v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
        const kerb = lin(C.kerb), walk = lin(C.walk);
        const positions = [], colors = [], marks = [];
        const lift = RoadMesh.LIFT_M;
        const at = (p, off, y) => [p.x + Math.cos(p.heading) * off, y, p.z - Math.sin(p.heading) * off];
        const quad = (a, b, c, d, color, part, ua, ub) => {
            for (const [v, u] of [[a, ua], [b, ub], [c, ub], [a, ua], [c, ub], [d, ua]]) {
                positions.push(v[0], v[1], v[2]);
                colors.push(color[0], color[1], color[2]);
                marks.push(part, u);
            }
        };
        for (const code of segments) {
            const i = code >> 1, sign = code & 1 ? 1 : -1;
            const width = this.want[code];
            const rows = [i, i + 1].map(r => {
                const p = points[r], half = p.width / 2, top = p.y + lift + this.liftAt(r, sign);
                // (the back edge comes down to the land over skirtRunM as a bevel, not a wall: the paving beyond lies
                // lower, as the land beside the carved road does)
                const out = at(p, sign * (half + width + S.skirtRunM), 0);
                const land = this.ground.tileHeight(out[0], out[2]);
                const foot = Math.min(top - S.skirtM, land === null ? top - S.skirtM : land - 0.05);
                return {
                    s: p.s,
                    edgeLo: at(p, sign * half, p.y + lift - 0.02),
                    edgeHi: at(p, sign * half, top),
                    kerbOut: at(p, sign * (half + S.kerbWidthM), top),
                    walkOut: at(p, sign * (half + width), top),
                    footOut: at(p, sign * (half + width + S.skirtRunM), foot)
                };
            });
            const [a, b] = sign > 0 ? [rows[0], rows[1]] : [rows[1], rows[0]];
            // (wound so each face looks out of the kerb and up: the material is double sided, the normals are not)
            quad(a.edgeLo, b.edgeLo, b.edgeHi, a.edgeHi, kerb, 2, a.s, b.s);
            quad(a.edgeHi, b.edgeHi, b.kerbOut, a.kerbOut, kerb, 0, a.s, b.s);
            quad(a.kerbOut, b.kerbOut, b.walkOut, a.walkOut, walk, 1, a.s, b.s);
            quad(a.walkOut, b.walkOut, b.footOut, a.footOut, walk, 3, a.s, b.s);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        geometry.setAttribute('townMark', new THREE.Float32BufferAttribute(marks, 2));
        // (the colours are linear: Graphics.fixColorSpaces leaves them alone)
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, TownGround.material());
        mesh.name = 'town-sidewalks';
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        mesh.frustumCulled = false;
        Object.assign(mesh.userData, { world: 'road', skipCulling: true });
        this.mesh = mesh;
        this.triangles = positions.length / 9;
        this.group.add(mesh);
        if (this.env.onMeshBuilt) this.env.onMeshBuilt(mesh);
    }

    // The material of the sidewalks: the land's light and haze, the kerb's granite blocks a metre long with their
    // joints, the walk's asphalt grain
    static material() {
        if (TownGround.walkMaterial) return TownGround.walkMaterial;
        const material = LandShade.patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        material.name = 'world-town-sidewalk';
        const land = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
            land(shader, renderer);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec2 townMark;\nvarying vec2 vTownMark;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTownMark = townMark;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec2 vTownMark;')
                .replace('#include <emissivemap_fragment>', `{
    float near = 1.0 - smoothstep(20.0, 120.0, length(vViewPosition));
    float grain = landNoise(vLandPos.xz * 7.0) * 0.6 + landNoise(vLandPos.xz * 23.0) * 0.4;
    if (vTownMark.x < 0.5 || vTownMark.x > 1.5 && vTownMark.x < 2.5) {
        // Granite blocks a metre long, each its own tone, a dark joint between
        float u = vTownMark.y;
        float block = floor(u);
        float joint = 1.0 - smoothstep(0.006, 0.02, min(fract(u), 1.0 - fract(u)));
        diffuseColor.rgb *= (0.9 + 0.2 * landHash(vec2(block, 3.0))) * (0.92 + 0.16 * grain) * (1.0 - 0.45 * joint * near);
        // (the face a shade under the top: the arris between them reads as the kerb's height)
        if (vTownMark.x > 1.5) diffuseColor.rgb *= 0.72;
    } else {
        float patchy = landNoise(vLandPos.xz * 0.45) * 0.5 + landNoise(vLandPos.xz * 0.12) * 0.5;
        diffuseColor.rgb *= (0.9 + 0.2 * grain) * (0.84 + 0.32 * patchy);
    }
}
#include <emissivemap_fragment>`);
        };
        const key = material.customProgramCacheKey;
        material.customProgramCacheKey = () => `${key()}-town-walk-1`;
        TownGround.walkMaterial = material;
        return material;
    }

    // The shared uniforms of the paving mask: the window's texture, its box (x0, z0, size) and whether it is on
    static get uniforms() {
        if (!TownGround.shared) {
            const blank = typeof THREE !== 'undefined' ? new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat) : null;
            if (blank) blank.needsUpdate = true;
            TownGround.shared = {
                uTownOn: { value: 0 },
                tTown: { value: blank },
                uTownBox: { value: typeof THREE !== 'undefined' ? new THREE.Vector4(0, 0, 1, 0) : null }
            };
        }
        return TownGround.shared;
    }

    // The paving's GLSL, after LandShade's noise (it uses landNoise and landHash): townAt reads the mask, townPaving
    // gives the paving's albedo (linear)
    static get GLSL() {
        const C = TownGround.COLORS, f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        const lin = c => `vec3(${c.map(v => f(Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 10000) / 10000)).join(', ')})`;
        return `
uniform float uTownOn;
uniform sampler2D tTown;
uniform vec4 uTownBox;
vec4 townAt(vec2 p) {
    vec2 uv = (p - uTownBox.xy) / uTownBox.z;
    if (uTownOn < 0.5 || uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec4(0.0);
    return texture2D(tTown, uv);
}
// (px: the metres a pixel spans there, fwidth of the position read where the control flow is uniform: the joints and
// grain fade out before they would shimmer, as the land's detail does)
vec3 townPaving(vec2 p, vec4 t, float dist, float px) {
    // Three scales, each faded by the pixel's footprint before it would shimmer: the joints (while a sett spans three
    // pixels or more), a mottle of the setts' and the grain's own tones at 0.3 to 1 m (to 30 cm a pixel), and patches
    // of wear, stain and repair at 2 to 20 m, which every distance keeps, so no stretch reads as one flat slab
    float fine = 1.0 - smoothstep(0.02, 0.06, px);
    float mid = 1.0 - smoothstep(0.08, 0.3, px);
    // Along the nearest street (its heading doubled in t.zw, so it blends between texels)
    float a = 0.5 * atan(t.w * 2.0 - 1.0, t.z * 2.0 - 1.0);
    vec2 d = vec2(sin(a), cos(a));
    vec2 q = vec2(dot(p, d), dot(p, vec2(d.y, -d.x)));
    float wA = clamp(1.0 - t.y * 2.0, 0.0, 1.0), wG = clamp(t.y * 2.0 - 1.0, 0.0, 1.0), wS = 1.0 - wA - wG;
    float patchy = landNoise(p * 0.45) * 0.45 + landNoise(p * 0.12) * 0.35 + landNoise(p * 0.05) * 0.2;
    float macro = 0.78 + 0.44 * patchy;
    float mottle = landNoise(p * 1.9) * 0.6 + landNoise(p * 4.3) * 0.4;
    // Setts: granite blocks 0.12 by 0.16 m in segmental arcs across the street (rows bowed 0.25 m over 1.6 m), each
    // block its own tone, dark joints
    float bow = fract(q.x / 1.6) - 0.5;
    float y = q.y + 1.0 * bow * bow;
    float row = floor(y / 0.12);
    float u = q.x / 0.16 + landHash(vec2(row, 1.0));
    vec2 cell = vec2(floor(u), row);
    vec2 fr = vec2(fract(u) * 0.16, fract(y / 0.12) * 0.12);
    float joint = 1.0 - smoothstep(0.006, 0.016, min(min(fr.x, 0.16 - fr.x), min(fr.y, 0.12 - fr.y)));
    float tone = 0.8 + 0.4 * landHash(cell);
    vec3 setts = ${lin(C.setts)} * mix(1.0, tone * mix(1.0, 0.5, joint), fine) * mix(1.0, 0.86 + 0.28 * mottle, mid) * macro;
    // (the arcs' fan reads on as a faint banding where the joints have gone)
    setts *= 1.0 - 0.06 * (1.0 - fine) * mid * smoothstep(0.35, 0.5, abs(bow));
    // Asphalt or concrete: grain, slab joints every 3 m on concrete
    float grain = landNoise(p * 9.0) * 0.5 + landNoise(p * 31.0) * 0.5;
    float slab = (1.0 - smoothstep(0.01, 0.03, min(abs(fract(q.x / 3.0) - 0.5), abs(fract(q.y / 3.0) - 0.5)) * 3.0 - 1.45)) * step(0.55, landNoise(p * 0.02));
    vec3 asphalt = ${lin(C.asphalt)} * mix(1.0, 0.86 + 0.28 * grain, fine) * mix(1.0, 0.9 + 0.2 * mottle, mid) * macro * (1.0 - 0.25 * slab * fine);
    // Gravel: speckled stones, darker where it is worn to ruts
    float speck = landHash(floor(p * 18.0));
    vec3 gravel = ${lin(C.gravel)} * mix(1.0, 0.75 + 0.5 * speck, fine) * mix(1.0, 0.85 + 0.3 * mottle, mid) * macro;
    return setts * wS + asphalt * wA + gravel * wG;
}`;
    }

    // Adds the paving to a land tile's shader (LandShade.patch with detail), after every other colour of the land:
    // the paving is the ground there, so the grass, its texture and its bent normals give way to it
    static inject(shader) {
        TownGround.shaded = true;
        Object.assign(shader.uniforms, TownGround.uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', `${TownGround.GLSL}\nvoid main() {`)
            .replace('#include <emissivemap_fragment>', `{
    vec4 townT = townAt(vLandPos.xz);
    vec2 townW = fwidth(vLandPos.xz);
    // (the share's edge drawn crisp, over a quarter of the texel's blend: paving meets grass at a line, not a cloud)
    float townS = smoothstep(0.35, 0.65, townT.x);
    if (townS > 0.0) {
        diffuseColor.rgb = mix(diffuseColor.rgb, townPaving(vLandPos.xz, townT, length(vViewPosition), max(townW.x, townW.y)), townS);
        normal = normalize(mix(normal, geometryNormal, townS));
    }
}
#include <emissivemap_fragment>`);
    }

    // Adds the paving to the near road's verge (RoadSurface's shader, LandShade.patch without detail): where a town is
    // paved, the verge's gravel and grass are its paving, drawn whole
    static injectVerge(shader) {
        TownGround.shaded = true;
        Object.assign(shader.uniforms, TownGround.uniforms);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, 'void main() {', `${TownGround.GLSL}\nvoid main() {`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, 'diffuseColor.rgb *= roadAlbedo;', `{
    vec4 townT = townAt(vLandPos.xz);
    vec2 townW = fwidth(vLandPos.xz);
    float townV = smoothstep(0.35, 0.65, townT.x) * roadVerge;
    if (townV > 0.0) {
        roadAlbedo = mix(roadAlbedo, townPaving(vLandPos.xz, townT, length(vViewPosition), max(townW.x, townW.y)), townV);
        roadAlpha = mix(roadAlpha, 1.0 - roadMouth * roadVerge, smoothstep(0.35, 0.65, townT.x));
    }
}
diffuseColor.rgb *= roadAlbedo;`);
    }

    // The paving mask round the bike, made in steps (budgetMs a frame) and swapped in whole when made: a texel every
    // texelM of a square sizeM across, R the share, G the kind (0 asphalt, 0.5 setts, 1 gravel), B and A the nearest
    // street's heading doubled (cos, sin). Made only once a material has the paving in its shader (TownGround.shaded):
    // the physics never reads it. Made again when the bike is recentreM from its centre, or when the side roads held
    // change. Where the bike has no mask under it (the first, a put-down far off) it is made whole at once
    stepMask(position, budgetMs = TownGround.RULE.window.budgetMs) {
        if (!TownGround.shaded || typeof THREE === 'undefined' || !this.buildings.length) return;
        const W = TownGround.RULE.window;
        const sides = this.ground.sideSegments;
        const far = !this.maskBox || Math.abs(position.x - (this.maskBox.x + W.sizeM / 2)) > W.recentreM || Math.abs(position.z - (this.maskBox.z + W.sizeM / 2)) > W.recentreM;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // (the side roads held change often while the bike rides: at most one mask for them every sidesEveryMs)
        if (!this.maskJob && (far || (sides !== this.maskSides && !(now - (this.maskAt || 0) < W.sidesEveryMs)))) {
            this.maskAt = now;
            const snap = 64;
            const x = Math.round((position.x - W.sizeM / 2) / snap) * snap, z = Math.round((position.z - W.sizeM / 2) / snap) * snap;
            this.maskJob = this.maskSteps(x, z);
            this.maskSides = sides;
        }
        if (!this.maskJob) return;
        // (made whole at once where the bike has no mask under it: the first, and after a put-down far off)
        const lost = !this.maskBox || Math.abs(position.x - (this.maskBox.x + W.sizeM / 2)) > W.sizeM / 2 - 64 || Math.abs(position.z - (this.maskBox.z + W.sizeM / 2)) > W.sizeM / 2 - 64;
        if (lost) budgetMs = Infinity;
        const until = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + budgetMs;
        for (;;) {
            const step = this.maskJob.next();
            if (step.done) { this.maskJob = null; break; }
            if ((typeof performance !== 'undefined' ? performance.now() : Date.now()) > until) break;
        }
    }

    // Makes the whole mask now (a probe's or a test's)
    makeMask(position) {
        const W = TownGround.RULE.window, snap = 64;
        this.maskJob = null;
        const job = this.maskSteps(Math.round((position.x - W.sizeM / 2) / snap) * snap, Math.round((position.z - W.sizeM / 2) / snap) * snap);
        while (!job.next().done);
        this.maskSides = this.ground.sideSegments;
    }

    *maskSteps(x0, z0) {
        const W = TownGround.RULE.window, n = Math.round(W.sizeM / W.texelM), t = W.texelM;
        const bytes = new Uint8Array(n * n * 4);
        const out = {}, block = 4;
        const g = this.ground, Z = WorldData.ZONE;
        for (let bj = 0; bj < n; bj += block) {
            yield;
            for (let bi = 0; bi < n; bi += block) {
                const cx = x0 + (bi + block / 2) * t, cz = z0 + (bj + block / 2) * t;
                if (!this.near(cx, cz, TownGround.RULE.radiusM + TownGround.RULE.hashM)) continue;
                for (let j = bj; j < bj + block; j++) {
                    for (let i = bi; i < bi + block; i++) {
                        const x = x0 + (i + 0.5) * t, z = z0 + (j + 0.5) * t;
                        this.surfaceAt(x, z, out, true);
                        if (!(out.share > 0)) continue;
                        const zone = g.tileZone(x, z);
                        if (zone === Z.water || zone === Z.wall || zone === Z.drop) continue;
                        const at = (j * n + i) * 4;
                        bytes[at] = Math.round(out.share * 255);
                        bytes[at + 1] = out.kind === TownGround.KIND.asphalt ? 0 : out.kind === TownGround.KIND.setts ? 128 : 255;
                        bytes[at + 2] = Math.round((0.5 + 0.5 * Math.cos(2 * out.heading)) * 255);
                        bytes[at + 3] = Math.round((0.5 + 0.5 * Math.sin(2 * out.heading)) * 255);
                    }
                }
            }
        }
        this.maskBytes = bytes;
        this.maskBox = { x: x0, z: z0 };
        const texture = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat);
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        const u = TownGround.uniforms;
        const old = u.tTown.value;
        u.tTown.value = texture;
        u.uTownBox.value.set(x0, z0, W.sizeM, 0);
        u.uTownOn.value = 1;
        if (old && old !== texture && old.image && old.image.width > 1) old.dispose();
    }

    // The share the mask holds at (x, z) (a test's: the texel's, as the shader reads it without its blend)
    maskShare(x, z) {
        if (!this.maskBytes || !this.maskBox) return null;
        const W = TownGround.RULE.window, n = Math.round(W.sizeM / W.texelM);
        const i = Math.floor((x - this.maskBox.x) / W.texelM), j = Math.floor((z - this.maskBox.z) / W.texelM);
        if (i < 0 || j < 0 || i >= n || j >= n) return null;
        return this.maskBytes[(j * n + i) * 4] / 255;
    }

    dispose() {
        if (this.mesh) {
            this.group.remove(this.mesh);
            this.mesh.geometry.dispose();
            this.mesh = null;
        }
        if (TownGround.active === this) {
            TownGround.active = null;
            if (TownGround.shared) TownGround.shared.uTownOn.value = 0;
        }
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = TownGround;
