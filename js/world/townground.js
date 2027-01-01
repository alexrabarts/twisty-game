// TownGround: the ground of a world's towns and villages, by rule from the buildings the folder holds (buildings.bin,
// every building within 200 m of the ride), the same rule for every place (.agent/system/world.md, "Town ground").
//
//   levels     the density of a point is the share of the ground within RULE.radiusM covered by the footprints of
//              houses, chapels and sheds (not walls). Town core from levels.core, village street from levels.street,
//              edge of village from levels.edge; a house with less round it is a farmstead
//   ground     a core is paved wall to wall (setts); a village street is paved along a road (streetRoadM), before a
//              house that stands within streetFrontM of it and streetYardM round a house (asphalt), its gardens are the
//              land; the edge of a village has a yard edgeYardM round each house and its front (asphalt); a farmstead a gravel yard farmYardM round its house when a road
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
            // Fewer houses than `houses` within `withinM` are no village, however large: one inn alone had a village's
            // paving laid under its two drives, three greys over each other (the owner's picture, leg 2 km 7.9)
            alone: { houses: 3, withinM: 70 },
            // The density either side of a level's threshold over which the ground blends from one level's to the next
            blend: 0.02,
            coreRoadM: 8,
            coreYardM: 4,
            // A core's open plot is paved where it is under plotM from a wall, unless it lies behind the last row of
            // houses: no wall within rowM of the point backM further from the road (and no road within backRoadM)
            plotM: 7,
            backM: 8,
            rowM: 6,
            backRoadM: 40,
            // The density either side of the core's threshold over which setts give way to asphalt
            settBlend: 0.03,
            streetRoadM: 1,
            // Outside a core a house's ground is paved to the road it faces only where it stands within streetFrontM of it, and
            // no wider than its front: what lies between the houses of a village are gardens. Paved 10 m along every road
            // and 40 m before every front, a village lay in one brown stain with wavy edges, over its ditches, banks and
            // gardens alike (the play-through of 2027-01-01: on nine legs of fifteen)
            streetFrontM: 10,
            streetSideM: 0.5,
            streetYardM: 4,
            // In a village (a core, a village street or its edge) the ground between a house and the road it faces is
            // paved to its front, however far it stands back, to frontYardM from the carriageway's edge; frontSideM past
            // each side wall (a house at a slant to the road is met too); at the edge of a village to edgeFrontM only (owner 2026-12-02: short, about 10 m, so slope and plot limit the edge yards)
            frontYardM: 40,
            edgeFrontM: 10,
            frontSideM: 4,
            edgeYardM: 3,
            farmYardM: 4,
            farmRoadM: 60,
            farmMinAreaM2: 50,
            // The land's fall (metres a metre, over 16 m) from which the paving gives way to the land and at which none is
            // left: a yard is built level, and what climbs between two yards is a bank of grass. Without it the asphalt
            // lay over the hill like a cloth (owner 2026-12-23). A core's old lanes and squares climb more. Within besideM of
            // a road's edge the land behindM further back counts too: a verge is level under any bank, and alone it kept
            // a sliver of asphalt
            fall: { yard: [0.08, 0.16], core: [0.14, 0.26], besideM: 8, behindM: 10 },
            // The share of paving the physics rides as a road
            pavedShare: 0.5,
            sidewalk: {
                widthM: 1.8, narrowM: 1.5, frontM: 10, alongM: 10, wideGapM: 3.3, minGapM: 2.0, wideShare: 0.7,
                kerbM: 0.12, kerbWidthM: 0.15, gutterM: 0.3, gutterUpM: 0.006, dropM: 0.02, driveSideM: 0.5, driveReachM: 2.5, minRunM: 8, minRadiusM: 20, skirtM: 0.3, endRunM: 1, skirtRunM: 0.6,
                landOverM: 0.1, landUnderM: 1.5, reachM: 600, rankM: 40
            },
            window: { sizeM: 1024, texelM: 2, recentreM: 256, budgetMs: 2, sidesEveryMs: 4000 },
            laneClasses: ['3m Strasse', '4m Strasse', 'Platz', 'Dienstzufahrt']
        };
    }

    static get LEVEL() { return { none: 0, farm: 1, edge: 2, street: 3, core: 4 }; }
    static get KIND() { return { asphalt: 0, setts: 1, gravel: 2 }; }
    // A side row in a village street or a core: no edge lines (RoadSurface.styles). Not 16 or 32: WorldSurfaces.MASK
    // holds a worn lane and a gravel track there, and a town street with 16 was read as a worn lane (its grip, and
    // the 1.5 m depth RoadMesh.TRACK_WALL_M gives a track's wall, which left a side road's wall feet over the land)
    static get BIT() { return 64; }
    static get COBBLES() { return 8; }

    // The surfaces' colours (sRGB albedo; measured on the owner's photos in overcast light: granite setts 98 to 115,
    // the slab band about 120, a concrete yard 166, 162, 158 in sun; brought to the land's scale, where grass is 0.30:
    // at the photos' own numbers the paving read near white in the game's sun; a little warm, as the photos' granite
    // and its dust are, since the sky's fill turns a neutral grey blue)
    static get COLORS() {
        return {
            setts: [0.33, 0.32, 0.30],
            joint: [0.18, 0.18, 0.17],
            // (near the road's own grey: browner than it, a yard read as bare earth beside the street)
            asphalt: [0.355, 0.355, 0.35],
            // (a yard's gravel warm, as the photos' crushed limestone and its dust are: a grey read as a puddle)
            gravel: [0.39, 0.355, 0.30],
            // (the slab band where setts meet asphalt and a town road's gutter: about 120 on the photos)
            slab: [0.37, 0.36, 0.34],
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

    // A building of the map that the game leaves out (on a road's own ground, on too steep a slope: the access file says
    // so) has no wall to be damp at the foot of and no yard: its plot lay as a dark patch in the paving
    leaveOut(access) {
        for (const b of this.buildings) { const r = access.byBuilding.get(b.index); b.gone = !!(r && /^not drawn/.test(r.why || '')); }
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
    static levelAt(buildings, x, z) { return TownGround.LEVEL_NAMES[TownGround.indexOf(buildings).levelAt(x, z)]; }

    // The density at (x, z) from a list of buildings alone
    static densityAt(buildings, x, z) { return TownGround.indexOf(buildings).density(x, z); }

    static indexOf(buildings) {
        const cache = TownGround.levelCache || (TownGround.levelCache = new WeakMap());
        let index = cache.get(buildings);
        if (!index) cache.set(buildings, (index = TownGround.indexInto(Object.create(TownGround.prototype), buildings)));
        return index;
    }

    // The yard a level lays round each house, in metres from its walls: a village street's streetYardM, the edge of a
    // village's edgeYardM, a farmstead's farmYardM (where a road is within farmRoadM); a core is paved wall to wall
    // (Infinity), and no level none
    static yardM(level) {
        const R = TownGround.RULE;
        return { core: Infinity, street: R.streetYardM, edge: R.edgeYardM, farm: R.farmYardM }[level] || 0;
    }

    // Whether a core's paving lies at (x, z), and whether a house at (x, z) has its yard, where the land falls by `fall`
    static coreHolds(buildings, x, z, fall) {
        if (TownGround.levelAt(buildings, x, z) !== 'core') return false;
        const R = TownGround.RULE, F = R.fall, density = TownGround.levelCache.get(buildings).density(x, z);
        const t = Math.max(0, Math.min(1, (density - R.levels.core + R.blend) / (2 * R.blend))), core = t * t * (3 - 2 * t);
        return fall <= (F.yard[0] + F.yard[1]) / 2 * (1 - core) + (F.core[0] + F.core[1]) / 2 * core;
    }

    static yardHolds(fall) { return fall <= (TownGround.RULE.fall.yard[0] + TownGround.RULE.fall.yard[1]) / 2; }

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
        // (the answer is a cell's, and the houses stand: kept with them. Every stone and tuft asks)
        const known = this.hash.known || (this.hash.known = []), cells = known[r] || (known[r] = new Map()), key = TownGround.key(cx, cz);
        let is = cells.get(key);
        if (is !== undefined) return is;
        is = false;
        for (let a = -r; a <= r && !is; a++) for (let b = -r; b <= r && !is; b++) is = this.hash.has(TownGround.key(cx + a, cz + b));
        cells.set(key, is);
        return is;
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
            if (v >= R.levels.edge && this.housesNear(x, z, R.alone.withinM, R.alone.houses) < R.alone.houses) v = R.levels.edge * 0.5;
        }
        this.lattice.set(key, v);
        return v;
    }

    // How many houses and chapels have their middle within `m` of (x, z), counted up to `most`
    housesNear(x, z, m, most) {
        const h = TownGround.RULE.hashM, seen = new Set();
        for (let i = Math.floor((x - m) / h); i <= Math.floor((x + m) / h); i++) for (let j = Math.floor((z - m) / h); j <= Math.floor((z + m) / h); j++) {
            for (const b of this.hash.get(TownGround.key(i, j)) || []) if (b.kind !== 3 && !seen.has(b) && Math.hypot(b.x - x, b.z - z) < m) { seen.add(b); if (seen.size >= most) return most; }
        }
        return seen.size;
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
                if (b.gone || farm && (b.kind !== 1 || b.area < R.farmMinAreaM2)) continue;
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
    // `most`, the road's heading there in out.heading and the way from the road to the point in out.awayX, awayZ
    // (0, 0 where no road is within `most`)
    roadDistance(x, z, most, out = null) {
        const R = TownGround.RULE, cells = Math.ceil(most / R.hashM), points = this.route.points;
        const cx = Math.floor(x / R.hashM), cz = Math.floor(z / R.hashM);
        let best = most, heading = 0, ax = 0, az = 0;
        const segment = (x0, z0, x1, z1, w0, w1) => {
            const dx = x1 - x0, dz = z1 - z0, run = dx * dx + dz * dz;
            const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / run));
            const ex = x - x0 - dx * t, ez = z - z0 - dz * t, centre = Math.hypot(ex, ez);
            const d = centre - (w0 + (w1 - w0) * t) / 2;
            if (d < best) { best = d; heading = Math.atan2(dx, dz); ax = centre > 1e-6 ? ex / centre : 0; az = centre > 1e-6 ? ez / centre : 0; }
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
        if (out) { out.heading = heading; out.awayX = ax; out.awayZ = az; }
        return best;
    }

    // The town's ground at (x, z): out.share (0 to 1 of paving), out.kind (KIND), out.level (LEVEL, unblended),
    // out.heading (the nearest road's, when `oriented`)
    surfaceAt(x, z, out = {}, oriented = false) {
        const R = TownGround.RULE, L = R.levels, K = TownGround.KIND, b = R.blend;
        out.share = 0;
        out.sett = 0;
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
        // (a core is paved wall to wall along its streets and between its houses. An open plot is a garden, the land,
        // only where it is large (plotM or more from every wall) or behind the last row of houses, away from the
        // street: the critics read paving over the courtyards as a car park, and grass in every gap between houses
        // as a patchy core)
        let share = core, kind = K.setts, road = null;
        out.sett = 1;
        if (share > 0) {
            const house = this.houseDistance(x, z);
            if (house > R.coreYardM - 0.5) {
                road = this.roadDistance(x, z, R.coreRoadM + 2, out);
                let fill = 0;
                if (road > R.coreRoadM - 0.5 && house < R.plotM + 0.5) {
                    const far = this.roadDistance(x, z, R.backRoadM, this.away || (this.away = {}));
                    if (far < R.backRoadM) {
                        const behind = this.houseDistance(x + this.away.awayX * R.backM, z + this.away.awayZ * R.backM);
                        fill = Math.min(ramp(R.plotM - house), ramp(R.rowM - behind));
                    }
                }
                share *= Math.max(ramp(R.coreYardM - house), ramp(R.coreRoadM - road), fill);
            }
        }
        if (share < 1 && street > 0) {
            road = this.roadDistance(x, z, R.streetRoadM + 2, out);
            const house = this.houseDistance(x, z);
            const v = street * Math.max(ramp(R.streetRoadM - road), ramp(R.streetYardM - house));
            // (setts give way to asphalt over settBlend of density, not at a line: the shader lays a band of slabs
            // where the two meet)
            if (v > share) { share = v; out.sett = step(L.core - R.settBlend, L.core + R.settBlend, d); if (out.sett < 0.5) kind = K.asphalt; }
        }
        if (share < 1 && edge > 0) {
            // (the street side of a house to the road, in a core, a village street or at its edge: the critics read
            // meadow there as a field, not a village; at Andermatt's start the houses along the main street stand at
            // the edge's density)
            const v = core > 0 ? this.frontYard(x, z, R.frontYardM) : this.frontYard(x, z, street > 0 ? R.streetFrontM : R.edgeFrontM, R.streetSideM);
            if (v > share) {
                share = v;
                out.sett = step(L.core - R.settBlend, L.core + R.settBlend, d);
                kind = out.sett < 0.5 ? K.asphalt : K.setts;
            }
        }
        if (share < 1 && edge > 0) {
            const v = edge * ramp(R.edgeYardM - this.houseDistance(x, z));
            // (asphalt as the front of it is: a gravel yard round an asphalt front left islands of gravel at the door)
            if (v > share) { share = v; kind = K.asphalt; out.sett = 0; }
        }
        if (share < 1 && out.level === TownGround.LEVEL.none) {
            const house = this.houseDistance(x, z, true);
            if (house <= R.farmYardM + 0.5) {
                const v = ramp(R.farmYardM - house);
                if (v > share && this.roadDistance(x, z, R.farmRoadM) < R.farmRoadM) {
                    share = v;
                    kind = K.gravel;
                    out.sett = 0;
                    if (house <= R.farmYardM && out.level === TownGround.LEVEL.none) out.level = TownGround.LEVEL.farm;
                }
            }
        }
        if (share > 0) {
            const F = R.fall, mix = (a, b) => a + (b - a) * core;
            let fall = this.fallAt(x, z);
            if (fall !== null && core < 1) {
                const by = this.beside || (this.beside = {}), d = this.roadDistance(x, z, F.besideM, by);
                if (d < F.besideM) {
                    const back = this.fallAt(x + by.awayX * F.behindM, z + by.awayZ * F.behindM);
                    if (back !== null) fall = Math.max(fall, back);
                }
            }
            if (fall !== null) share *= 1 - step(mix(F.yard[0], F.core[0]), mix(F.yard[1], F.core[1]), fall);
        }
        out.share = share;
        out.kind = share > 0 ? kind : K.gravel;
        if (oriented && share > 0 && road === null) this.roadDistance(x, z, 40, out);
        return out;
    }

    // The land's fall at (x, z), metres a metre: read at the land's own nodes from the two beside each, and blended
    // between them, so its lines are smooth and not those of the land's triangles. null where a tile is not held
    fallAt(x, z) {
        // (as the land lay before a way to a house cut it, as the importer reads it: the cut's low bank read as a steep
        // slope and left a strip of grass across the paving)
        const ways = this.ground.access, before = (a, b) => (ways && ways.landBefore ? ways.landBefore(a, b) : null);
        const fall = TownGround.fallFrom((a, b) => { const y = this.ground.tileHeight(a, b, false); return y === null ? null : before(a, b) ?? y; }, x, z, this.falls || (this.falls = new Map()));
        if (fall === null) this.unread = true;
        return fall;
    }

    // The same from any land: `height(x, z)` its height or null, `falls` a Map kept for its nodes. The importer's ways
    // to the houses read it (tools/world/access.mjs)
    static fallFrom(height, x, z, falls) {
        const cell = 8, u = x / cell, v = z / cell, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
        const node = (m, n) => {
            const key = TownGround.key(m, n);
            let f = falls.get(key);
            if (f !== undefined) return f;
            const y = (p, q) => height(p * cell, q * cell);
            const x0 = y(m - 1, n), x1 = y(m + 1, n), z0 = y(m, n - 1), z1 = y(m, n + 1);
            if (x0 === null || x1 === null || z0 === null || z1 === null) return null;
            f = Math.hypot(x1 - x0, z1 - z0) / (2 * cell);
            falls.set(key, f);
            return f;
        };
        const p = node(i, j), q = node(i + 1, j), r = node(i, j + 1), s = node(i + 1, j + 1);
        if (p === null || q === null || r === null || s === null) return null;
        return (p * (1 - a) + q * a) * (1 - b) + (r * (1 - a) + s * a) * b;
    }

    // 1 where (x, z) lies between a house and the road it faces (the house within frontSideM of the line out from the
    // nearest road's carriageway edge through the point, the road within F), else 0. Sphere-traced along that
    // line by the distance to the nearest wall
    frontYard(x, z, F = TownGround.RULE.frontYardM, side = TownGround.RULE.frontSideM) {
        const ray = this.ray || (this.ray = {});
        const road = this.roadDistance(x, z, F, ray);
        if (!(road < F) || (!ray.awayX && !ray.awayZ)) return 0;
        for (let t = 0; t <= F - road;) {
            const h = this.houseDistance(x + ray.awayX * t, z + ray.awayZ * t);
            if (h < side) return 1;
            t += Math.max(0.5, h - side);
        }
        return 0;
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
            if ((p.bits & 7) || p.viaduct || p.street) continue;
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
        // (nor along its kerb or between its two rows: a yard's mouth may reach the kerb where the segment's outer
        // corners are clear)
        if (ok && g.stopAreas && g.stopAreas.length) {
            const p = points[index], q = points[index + 1], width = this.wants()[k];
            const turn = Math.atan2(Math.sin(q.heading - p.heading), Math.cos(q.heading - p.heading));
            for (const t of [0, 0.25, 0.5, 0.75, 1]) for (const out of [0.1, width]) {
                const heading = p.heading + turn * t, off = sign * ((p.width + (q.width - p.width) * t) / 2 + out);
                const x = p.x + (q.x - p.x) * t + Math.cos(heading) * off, z = p.z + (q.z - p.z) * t - Math.sin(heading) * off;
                if (g.stopAreas.some(area => area.holds(x, z, 1))) ok = false;
            }
        }
        this.gate[k] = ok ? 1 : 0;
        return this.gate[k];
    }

    // Whether a sidewalk lies, or is to lie, at a located point `reach` out from the centre line: a place whose ground is
    // not read yet counts, as what grows there is sown once
    sidewalkOver(loc, half, reach) {
        const sign = loc.lateral < 0 ? -1 : 1, i = loc.index, k = sign > 0 ? 1 : 0, want = this.wants();
        const width = Math.max(want[i * 2 + k] || 0, want[(i + 1) * 2 + k] || 0);
        return width > 0 && reach <= half + width + TownGround.RULE.sidewalk.skirtRunM && this.readGate(i, sign) !== 0;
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
        const lift = RoadMesh.LIFT_M, VERGE = typeof RoadSurface !== 'undefined' ? RoadSurface.VERGE_M : 1.1;
        const at = (p, off, y) => [p.x + Math.cos(p.heading) * off, y, p.z - Math.sin(p.heading) * off];
        // (`part` is the part's code at a, b and `rise` more at c, d: across the face or the gutter it runs 0 to 0.9,
        // which the shader reads as where in it a pixel lies)
        const quad = (a, b, c, d, color, part, ua, ub, rise = 0) => {
            for (const [v, u, k] of [[a, ua, 0], [b, ub, 0], [c, ub, rise], [a, ua, 0], [c, ub, rise], [d, ua, rise]]) {
                positions.push(v[0], v[1], v[2]);
                colors.push(color[0], color[1], color[2]);
                marks.push(part + k, u);
            }
        };
        const drawn = new Set(segments);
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
                    gutterIn: at(p, sign * (half - S.gutterM), p.y + lift + S.gutterUpM),
                    gutterOut: at(p, sign * half, p.y + lift + S.gutterUpM),
                    edgeLo: at(p, sign * half, p.y + lift - 0.02),
                    edgeHi: at(p, sign * half, top),
                    kerbOut: at(p, sign * (half + S.kerbWidthM), top),
                    walkOut: at(p, sign * (half + width), top),
                    footOut: at(p, sign * (half + width + S.skirtRunM), foot)
                };
            });
            const [a, b] = sign > 0 ? [rows[0], rows[1]] : [rows[1], rows[0]];
            // (wound so each face looks out of the kerb and up: the material is double sided, the normals are not)
            // (a gutter of granite slabs on the road along the kerb, darker toward it; the kerb's face darker toward its foot)
            quad(a.gutterIn, b.gutterIn, b.gutterOut, a.gutterOut, kerb, 4, a.s, b.s, 0.9);
            quad(a.edgeLo, b.edgeLo, b.edgeHi, a.edgeHi, kerb, 2, a.s, b.s, 0.9);
            quad(a.edgeHi, b.edgeHi, b.kerbOut, a.kerbOut, kerb, 0, a.s, b.s);
            quad(a.kerbOut, b.kerbOut, b.walkOut, a.walkOut, walk, 1, a.s, b.s);
            quad(a.walkOut, b.walkOut, b.footOut, a.footOut, walk, 3, a.s, b.s);
            // (a run's end slopes down onto the ground over endRunM: open, the slab hung over ground that falls away
            // before it; closed upright, it stood there as a block. Onto the ground as it is drawn, the road's verge and
            // the land past it, with a corner at the verge's edge: straight from the kerb to the land it ran under the
            // verge, and every sidewalk ended in a torn corner. Its foot lies a centimetre over the ground, one line across)
            for (const [r, row, next, way] of [[i, rows[0], code - 2, -1], [i + 1, rows[1], code + 2, 1]]) {
                if (drawn.has(next)) continue;
                const p = points[r], half = p.width / 2, dx = Math.sin(p.heading) * S.endRunM * way, dz = Math.cos(p.heading) * S.endRunM * way;
                const down = v => {
                    const x = v[0] + dx, z = v[2] + dz, land = this.ground.groundY(x, z, null);
                    return [x, Math.min(v[1], Number.isFinite(land) ? land + lift + 0.012 : row.footOut[1]), z];
                };
                const tops = [row.edgeHi], feet = [down([row.edgeHi[0], row.edgeLo[1] + 0.032, row.edgeHi[2]])];
                for (const lat of [VERGE, VERGE + 0.1].filter(v => v < width)) tops.push(at(p, sign * (half + lat), row.walkOut[1]));
                tops.push(row.walkOut, row.footOut);
                for (const top of tops.slice(1, -1)) feet.push(down(top));
                feet.push(down(row.footOut));
                for (let k = 0; k < tops.length - 1; k++) {
                    const face = [tops[k], tops[k + 1], feet[k + 1], feet[k]];
                    if (sign * way > 0) face.reverse();
                    quad(face[0], face[1], face[2], face[3], walk, 3, row.s, row.s);
                }
            }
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
        // (drawn a little nearer than it lies: its gutter lies on the road's ribbon, a few millimetres over it)
        const material = LandShade.patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -6 }));
        material.name = 'world-town-sidewalk';
        const land = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
            land(shader, renderer);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec2 townMark;\nvarying vec2 vTownMark;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTownMark = townMark;');
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec2 vTownMark;')
                // The kerb's face lit as the ground is, so its dark albedo reads as the same line under the kerb in
                // every bend: lit by its own normal, a face turned to the sun in a bend read as bright as the top
                // and the kerb was lost there
                .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (vTownMark.x > 1.95 && vTownMark.x < 2.95) normal = normalize(mix(normal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.85));`)
                .replace('#include <emissivemap_fragment>', `{
    float near = 1.0 - smoothstep(20.0, 120.0, length(vViewPosition));
    float grain = landNoise(vLandPos.xz * 7.0) * 0.6 + landNoise(vLandPos.xz * 23.0) * 0.4;
    float part = vTownMark.x, u = vTownMark.y;
    bool face = part > 1.95 && part < 2.95, gutter = part > 3.95, top = part < 0.5;
    if (top || face) {
        // Granite blocks a metre long, each its own tone, a dark joint between
        float block = floor(u);
        float joint = 1.0 - smoothstep(0.006, 0.02, min(fract(u), 1.0 - fract(u)));
        diffuseColor.rgb *= (0.9 + 0.2 * landHash(vec2(block, 3.0))) * (0.92 + 0.16 * grain) * (1.0 - 0.45 * joint * near);
        // The face a good shade under the top, darkest at its foot where it meets the gutter: the line under the kerb
        // that reads as its height from the chase camera
        if (face) diffuseColor.rgb *= mix(0.24, 0.5, smoothstep(0.0, 0.9, part - 2.0));
        // (the top a light line against the road and the walk, from the far chase too)
        if (top) diffuseColor.rgb *= 1.18;
    } else if (gutter) {
        // Slabs half a metre long, a joint between, damp and dark toward the kerb
        float slab = floor(u / 0.5);
        float joint = 1.0 - smoothstep(0.004, 0.015, min(fract(u / 0.5), 1.0 - fract(u / 0.5)) * 0.5);
        float wet = smoothstep(0.3, 0.9, part - 4.0);
        diffuseColor.rgb *= (0.85 + 0.2 * landHash(vec2(slab, 5.0))) * (0.9 + 0.2 * grain) * (1.0 - 0.4 * joint * near) * mix(0.8, 0.42, wet);
    } else {
        float patchy = landNoise(vLandPos.xz * 0.45) * 0.5 + landNoise(vLandPos.xz * 0.12) * 0.5;
        diffuseColor.rgb *= (0.9 + 0.2 * grain) * (0.84 + 0.32 * patchy);
    }
}
#include <emissivemap_fragment>`);
        };
        const key = material.customProgramCacheKey;
        material.customProgramCacheKey = () => `${key()}-town-walk-3`;
        TownGround.walkMaterial = material;
        return material;
    }

    // The paving's pattern, made once from seeded numbers (no file): one tile PATTERN_M across, PATTERN_N texels, each
    // channel a multiplier on its surface's albedo (0 to 2, stored halved), tileable, with mipmaps so far off it
    // averages to its mean and the tone fields of the shader carry the distance:
    //   R  setts: rows SETT_H_M high of stones SETT_W_M long in running bond, each stone its own tone, a rounded
    //      shoulder into a dark sanded joint
    //   G  flags: slabs 0.6 by 0.4 m, each its own tone and grain, with their joints
    //   B  gravel: stones 1 to 4 cm of their own tones packed over a darker fines
    //   A  asphalt: aggregate specks and fines
    static get PATTERN_M() { return 2.4; }
    // The band of slabs where setts meet asphalt: two rows of the 0.4 m flags
    static get BAND_M() { return 0.8; }
    // The line of edging stones where a town's paving meets a carriageway (on the verge, past the gutter)
    static get EDGING_M() { return 0.14; }
    // What the road's material multiplies the paving's albedo by on a verge, so it reads as the land's paving beside
    // it (linear; measured at Wassen in the near chase: the ratio of the two in sRGB, linearised)
    static get VERGE_MATCH() { return 'vec3(0.66, 0.63, 0.55)'; }
    // The mask's second texture (tTownX): G the metres to the nearest road's carriageway edge times ROAD_SCALE, B the
    // metres to the nearest wall times HOUSE_SCALE (the stains along kerbs and wall feet), A 1 on gravel (read on its
    // own, so setts that meet gravel never pass through asphalt), R the near roads: 1 within fullM of a town's paving
    // (a share of a half or more, not gravel), falling to none at noneM. A road there has the town's gutter and no
    // open-road rim (the owner, 2026-12-01: the side road beside a village kept its verge's halo)
    static get ROAD_SCALE() { return 10; }
    // How much the mask stretches the share and the share of setts about a half before it rounds them to bytes
    static get STRETCH() { return 8; }
    static get HOUSE_SCALE() { return 20; }
    static get NEAR() { return { fullM: 20, noneM: 26 }; }
    static get PATTERN_N() { return 512; }
    static get SETT_H_M() { return 0.12; }
    static get SETT_W_M() { return 0.16; }

    static pattern() {
        if (TownGround.patternBytes) return TownGround.patternBytes;
        const n = TownGround.PATTERN_N, m = TownGround.PATTERN_M, px = m / n;
        let seed = 977;
        const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const hash = (a, b, c) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791); h = Math.imul(h ^ (h >>> 13), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
        // Tileable value noise of `cells` cells across the tile
        const noise = (x, y, cells, salt) => {
            const gx = x / n * cells, gy = y / n * cells, i = Math.floor(gx), j = Math.floor(gy), u = gx - i, v = gy - j;
            const h = (a, b) => hash(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, salt);
            const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
            return (h(i, j) + (h(i + 1, j) - h(i, j)) * su) * (1 - sv) + (h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * su) * sv;
        };
        const out = new Uint8Array(n * n * 4);
        const rows = Math.round(m / TownGround.SETT_H_M), per = Math.round(m / TownGround.SETT_W_M);
        const sh = m / rows, sw = m / per;
        const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        // Gravel: stones laid at random over the fines
        const gravel = new Float32Array(n * n).fill(0.62);
        for (let k = 0; k < 9000; k++) {
            const cx = random() * n, cy = random() * n, r = (0.006 + 0.014 * random() ** 2) / px, tone = 0.75 + 0.7 * random();
            for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) {
                const d = Math.hypot(dx, dy) / r;
                if (d > 1) continue;
                const at = (((Math.floor(cy) + dy) % n + n) % n) * n + (((Math.floor(cx) + dx) % n + n) % n);
                gravel[at] = Math.max(gravel[at], tone * (1 - 0.35 * d * d));
            }
        }
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                const wx = (x + 0.5) * px, wy = (y + 0.5) * px;
                // Setts
                const row = Math.floor(wy / sh) % rows;
                const shift = hash(row, 7, 1) * sw;
                const u = ((wx + shift) % m + m) % m, col = Math.floor(u / sw) % per;
                const fx = (u - col * sw) / sw, fy = (wy - row * sh) / sh;
                const edge = Math.min(fx * sw, (1 - fx) * sw, fy * sh, (1 - fy) * sh);
                const shoulder = smooth(0.004, 0.022, edge);
                const tone = 0.72 + 0.56 * hash(col, row, 3) + 0.12 * (noise(x, y, 64, 4) - 0.5);
                const setts = Math.max(0.3, tone * (0.42 + 0.58 * shoulder) * (0.92 + 0.16 * noise(x, y, 160, 5)));
                // Flags
                const fw = 0.6, fh = 0.4, fc = Math.floor(wx / fw), fr = Math.floor(wy / fh);
                const fedge = Math.min(wx - fc * fw, (fc + 1) * fw - wx, wy - fr * fh, (fr + 1) * fh - wy);
                const flags = (0.82 + 0.36 * hash(fc, fr, 9)) * (0.9 + 0.2 * noise(x, y, 96, 6)) * (0.55 + 0.45 * smooth(0.003, 0.01, fedge));
                // Asphalt
                const asphalt = 0.86 + 0.18 * noise(x, y, 128, 8) + (hash(x, y, 11) > 0.93 ? 0.35 * hash(x, y, 12) : 0) - (hash(x, y, 13) > 0.97 ? 0.25 : 0);
                const at = (y * n + x) * 4;
                out[at] = Math.round(Math.min(2, setts) * 127.5);
                out[at + 1] = Math.round(Math.min(2, flags) * 127.5);
                out[at + 2] = Math.round(Math.min(2, gravel[y * n + x] * (0.9 + 0.2 * noise(x, y, 48, 14))) * 127.5);
                out[at + 3] = Math.round(Math.min(2, asphalt) * 127.5);
            }
        }
        // (each channel's mean, as a multiplier: the shader divides by it, so the pattern changes the texture and
        // never the surface's tone)
        const sums = [0, 0, 0, 0];
        for (let i = 0; i < out.length; i += 4) for (let c = 0; c < 4; c++) sums[c] += out[i + c];
        TownGround.patternMeans = sums.map(v => v / (out.length / 4) / 127.5);
        TownGround.patternBytes = out;
        return out;
    }

    // The pattern as a texture (once; none in node, where nothing is drawn)
    static patternTexture() {
        if (TownGround.patternTex || typeof THREE === 'undefined' || typeof document === 'undefined' || !document.createElement) return TownGround.patternTex || null;
        const n = TownGround.PATTERN_N;
        const texture = new THREE.DataTexture(TownGround.pattern(), n, n, THREE.RGBAFormat);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = 8;
        texture.needsUpdate = true;
        TownGround.patternTex = texture;
        return texture;
    }

    // The shared uniforms of the paving mask: the window's texture, its box (x0, z0, size) and whether it is on
    static get uniforms() {
        if (!TownGround.shared) {
            const blank = typeof THREE !== 'undefined' ? new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat) : null;
            if (blank) blank.needsUpdate = true;
            TownGround.shared = {
                uTownOn: { value: 0 },
                tTown: { value: blank },
                tTownX: { value: blank },
                uTownBox: { value: typeof THREE !== 'undefined' ? new THREE.Vector4(0, 0, 1, 0) : null },
                tTownPattern: { value: null }
            };
        }
        return TownGround.shared;
    }

    // The paving's GLSL, after LandShade's noise (it uses landNoise and landHash): townAt reads the mask, townPaving
    // gives the paving's albedo (linear)
    static get GLSL() {
        const C = TownGround.COLORS, f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        TownGround.pattern();
        const M = TownGround.patternMeans.map(v => f(Math.round(v * 10000) / 10000));
        const lin = c => `vec3(${c.map(v => f(Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 10000) / 10000)).join(', ')})`;
        const kerb = lin(C.kerb.map(v => v * 0.9));
        return `
uniform float uTownOn;
uniform sampler2D tTown;
uniform sampler2D tTownX;
uniform vec4 uTownBox;
uniform sampler2D tTownPattern;
vec4 townAt(vec2 p) {
    vec2 uv = (p - uTownBox.xy) / uTownBox.z;
    if (uTownOn < 0.5 || uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec4(0.0);
    return texture2D(tTown, uv);
}
vec4 townXAt(vec2 p) {
    vec2 uv = (p - uTownBox.xy) / uTownBox.z;
    if (uTownOn < 0.5 || uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec4(0.0);
    return texture2D(tTownX, uv);
}
// The paving at p: x its share, y the share of setts in the paving that is not gravel, z gravel, w the near roads.
// (the kind channel is 0 setts, a half asphalt, 1 gravel; gravel is read on its own and taken out of it, so where setts
// meet gravel the blend never passes through asphalt: the critics read soft stacked bands there)
vec4 townRead(vec2 p) {
    vec4 t = townAt(p), u = townXAt(p);
    float a = clamp((t.y - u.a) / max(1.0 - u.a, 0.02), 0.0, 1.0);
    return vec4(t.x, clamp(1.0 - 2.0 * a, 0.0, 1.0), u.a, u.r);
}
// The slope of townRead per metre over the ground along x and z (read a metre off each way, so the same from every
// view)
vec4 townSlopeX(vec2 p) { return (townRead(p + vec2(1.0, 0.0)) - townRead(p - vec2(1.0, 0.0))) * 0.5; }
vec4 townSlopeZ(vec2 p) { return (townRead(p + vec2(0.0, 1.0)) - townRead(p - vec2(0.0, 1.0))) * 0.5; }
// Metres from the line where a value of the mask crosses c, by its slope over the ground: positive on its high side
float townLine(float v, vec2 slope, float c) { return (v - c) / max(length(slope), 0.002); }
// How much of p the paving covers: drawn whole on the side of the line where its share is a half or more (the
// physics' own threshold, TownGround.RULE.pavedShare) with a blend a pixel wide, so a large area whose share sits near
// a half is paving or land, never the two half blended; a gravel yard's edge feathered into the grass over about a
// metre, broken by tufts. Far off (dist, metres from the eye) the edge widens into the land, a metre at about 250 m:
// a crisp line there read as a card laid on the slope
float townCover(vec2 p, vec4 r, vec4 gx, vec4 gz, float px, float dist) {
    float edgeM = townLine(r.x, vec2(gx.x, gz.x), 0.5);
    float grassy = landNoise(p * 1.3) * 0.6 + landNoise(p * 4.1) * 0.4;
    float soft = max(max(px * 0.75, 0.02), (dist - 100.0) * 0.006);
    return mix(smoothstep(-soft, soft, edgeM), smoothstep(-0.7, 0.7, edgeM + 1.2 * (grassy - 0.5)), r.z);
}
// The pattern read with its own screen slopes (dq: the slopes of its coordinates along x and y of the screen). Turned
// by the street's heading, which changes from texel to texel of the mask, at a position kilometres from the origin,
// the coordinates' own slopes were huge where the heading changed: the pattern fell to its last mipmap there, flat
// grey, and kept its setts only in texel-shaped patches (the critics' sett patches at Innertkirchen, round 4)
vec4 townTex(vec2 uv, vec4 dq) {
#if __VERSION__ >= 300
    return textureGrad(tTownPattern, uv, dq.xy, dq.zw);
#else
    return texture2D(tTownPattern, uv);
#endif
}
// (dp: the slopes of the position along x and y of the screen, read where the control flow is uniform; px the metres a
// pixel spans there: the joints and grain fade out before they would shimmer, as the land's detail does)
vec3 townPaving(vec2 p, vec4 t, vec4 r, vec4 gx, vec4 gz, vec4 x, vec4 dp) {
    float px = max(abs(dp.x) + abs(dp.z), abs(dp.y) + abs(dp.w));
    // The pattern (TownGround.pattern: setts, flags, gravel, asphalt) at its own scale, its mipmaps averaging it far
    // off; over it tone fields at three scales (1 to 2 m, 6 to 8 m, 20 to 30 m) and a warm or cool cast at 40 m, so a
    // street never reads as one flat tone at any distance or in low light
    // (in steps of a sixteenth of a half turn, each piece laid straight: the pattern turns about an origin kilometres off,
    // so a heading that moved by a thousandth from texel to texel threw the rows tens of metres, and they lay in waves)
    float a = floor(0.5 * atan(t.w * 2.0 - 1.0, t.z * 2.0 - 1.0) * 5.09296 + 0.5) / 5.09296;
    vec2 d = vec2(sin(a), cos(a));
    vec2 q = vec2(dot(p, d), dot(p, vec2(d.y, -d.x)));
    vec4 dq = vec4(dot(dp.xy, d), dot(dp.xy, vec2(d.y, -d.x)), dot(dp.zw, d), dot(dp.zw, vec2(d.y, -d.x))) / ${f(TownGround.PATTERN_M)};
    float soft = max(px, 0.01);
    float f1 = landNoise(p * 0.7), f2 = landNoise(p * 0.15 + 3.1), f3 = landNoise(p * 0.04 + 7.7), f4 = landNoise(p * 0.025 + 1.3);
    // (asphalt is one laying, so its tone moves less: at the setts' own range its patches read as puddles)
    float fields = mix(0.66 + 0.24 * f1 + 0.26 * f2 + 0.36 * f3, 0.95 + 0.06 * f1 + 0.08 * f2 + 0.1 * f3, clamp(1.0 - 2.0 * r.y, 0.0, 1.0) * (1.0 - r.z));
    vec3 townTint = vec3(1.0 + 0.05 * (f4 - 0.5), 1.0, 1.0 - 0.06 * (f4 - 0.5));
    // Gravel where its own share is a half or more, at a line; on the paving's side of it a row of edging stones
    // 0.14 m wide, light, jointed every half metre, with a dark joint to the gravel (a slab band or kerb line wherever
    // two kinds of paving meet)
    vec2 gs = vec2(gx.z, gz.z);
    float gravelM = townLine(r.z, gs, 0.5);
    float wG = smoothstep(-soft, soft, gravelM);
    float edging = (1.0 - wG) * (1.0 - smoothstep(0.14 - soft, 0.14 + soft, -gravelM)) * step(0.01, length(gs));
    // Where setts meet asphalt: the line where the share of setts is a half; on the setts' side of it a band of two
    // rows of slabs laid along it, and the asphalt beside it a little darker where it was patched up to them. The
    // critics read setts that stopped at a soft edge in asphalt as rugs
    vec2 sg = vec2(gx.y, gz.y);
    float slope = max(length(sg), 0.002);
    vec2 across = -sg / slope;
    float edgeM = townLine(r.y, sg, 0.5) + 0.3 * (f1 - 0.5);
    float wS = (1.0 - wG) * smoothstep(${f(TownGround.BAND_M)} - soft, ${f(TownGround.BAND_M)} + soft, edgeM);
    float wB = (1.0 - wG) * smoothstep(-soft, soft, edgeM) - wS;
    float wA = max(0.0, 1.0 - wS - wB - wG);
    // Setts in segmental arcs across the street (rows bowed over 1.6 m)
    float bow = fract(q.x / 1.6) - 0.5;
    vec2 sq = vec2(q.x, q.y + 1.0 * bow * bow);
    float settM = townTex(sq / ${f(TownGround.PATTERN_M)}, dq).r * 2.0 / ${M[0]};
    // (the fan of the arcs, faint, where the stones have gone to their mean)
    float fan = 1.0 - 0.05 * smoothstep(0.03, 0.12, px) * smoothstep(0.35, 0.5, abs(bow));
    // Patches 3 to 6 m across with a crisp edge (setts relaid a little lighter, asphalt patched darker) and faint damp
    // stains a metre or two across: tone a pattern's mipmaps keep and the haze does not take, so the paving is not one
    // flat tone from 40 m. (a dark seam round each patch and a worn lane along the road's distance read to the critics
    // as contour lines on a map, round 5)
    float pn = landNoise(p * 0.17 + 9.1), pe = 0.004 + 0.17 * px;
    float patchA = smoothstep(0.64 - pe, 0.64 + pe, pn);
    float stain = smoothstep(0.6, 0.8, landNoise(p * 0.45 + 2.2));
    vec3 setts = ${lin(C.setts)} * settM * fan * mix(1.0, 1.12, patchA);
    // The slabs: 0.6 m along the line, two rows of 0.4 m from it, each its own tone, their joints dark
    vec2 bq = vec2(dot(p, vec2(across.y, -across.x)), edgeM);
    vec2 bd = vec2(across.y, -across.x);
    vec3 slabs = ${lin(C.slab)} * townTex(bq / ${f(TownGround.PATTERN_M)}, vec4(dot(dp.xy, bd), dot(dp.xy, across), dot(dp.zw, bd), dot(dp.zw, across)) / ${f(TownGround.PATTERN_M)}).g * 2.0 / ${M[1]};
    // Asphalt: its grain at two scales, turned against each other so no repeat lines up
    vec2 rr = mat2(0.8, -0.6, 0.6, 0.8) * p / ${f(TownGround.PATTERN_M * 1.7)} + 0.37;
    float asphM = townTex(q / ${f(TownGround.PATTERN_M)}, dq).a * 2.0 / ${M[3]} * mix(1.0, texture2D(tTownPattern, rr).a * 2.0 / ${M[3]}, 0.5);
    vec3 asphalt = ${lin(C.asphalt)} * asphM * (1.0 - 0.1 * (1.0 - smoothstep(0.0, 1.2, -edgeM)) * (1.0 - wG)) * mix(1.0, 0.95, patchA);
    // Gravel: coarse stones at two scales over warm fines, mottled at a third of a metre, and worn into two ruts
    // a track's width apart where the yard is driven from the road to the house (across the road's heading)
    float gravM = texture2D(tTownPattern, p / ${f(TownGround.PATTERN_M * 1.8)}).b * 2.0 / ${M[2]} * mix(1.0, texture2D(tTownPattern, rr * 0.45).b * 2.0 / ${M[2]}, 0.5);
    float ru = q.x + 6.0 * landNoise(p * 0.05 + 5.3);
    float rk = fract(ru / 9.0) * 9.0;
    float rut = (2.0 - smoothstep(0.12, 0.45, abs(rk - 3.0)) - smoothstep(0.12, 0.45, abs(rk - 4.6))) * (1.0 - smoothstep(0.1, 0.4, px));
    vec3 gravel = ${lin(C.gravel)} * gravM * (0.84 + 0.32 * landNoise(p * 3.1)) * (0.9 + 0.2 * f1) * (1.0 - 0.24 * rut);
    // The edging stones
    float eu = dot(p, vec2(gs.y, -gs.x) / max(length(gs), 0.002)) / 0.5;
    float ej = 1.0 - smoothstep(0.01, 0.03, min(fract(eu), 1.0 - fract(eu)) * 0.5);
    vec3 edge = ${kerb} * (0.9 + 0.2 * landHash(vec2(floor(eu), 3.0))) * (1.0 - 0.3 * ej) * mix(0.6, 1.0, smoothstep(0.0, 0.03, -gravelM));
    vec3 c = (setts * wS + slabs * wB + asphalt * wA + gravel * wG) * fields * townTint;
    c = mix(c, edge, edging);
    // Dirt along a road's edge and damp at the foot of a wall (the distances in tTownX), each broken up
    float roadD = x.g * ${f(25.5)}, houseD = x.b * ${f(12.75)};
    float kerbDirt = 1.0 - smoothstep(0.2, 1.6, roadD + 0.8 * (f1 - 0.5));
    float wallDamp = 1.0 - smoothstep(0.15, 1.2, houseD + 0.5 * (landNoise(p * 1.9) - 0.5));
    return c * mix(1.0, 0.82, kerbDirt) * mix(1.0, 0.76, wallDamp) * mix(1.0, 0.965, stain);
}`;
    }

    // Adds the paving to a land tile's shader (LandShade.patch with detail), after every other colour of the land:
    // the paving is the ground there, so the grass, its texture and its bent normals give way to it
    static inject(shader) {
        TownGround.shaded = true;
        TownGround.uniforms.tTownPattern.value = TownGround.patternTexture();
        Object.assign(shader.uniforms, TownGround.uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('void main() {', `${TownGround.GLSL}\nvoid main() {`)
            .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
${LandShade.pavedShade('townPaved')}`)
            .replace('#include <emissivemap_fragment>', `float townPaved = 0.0;
{
    vec4 townT = townAt(vLandPos.xz);
    vec2 townW = fwidth(vLandPos.xz);
    vec4 townD = vec4(dFdx(vLandPos.xz), dFdy(vLandPos.xz));
    if (townT.x > 0.0) {
        vec4 townR = townRead(vLandPos.xz), townGX = townSlopeX(vLandPos.xz), townGZ = townSlopeZ(vLandPos.xz);
        float townPx = max(townW.x, townW.y);
        float townS = townCover(vLandPos.xz, townR, townGX, townGZ, townPx, length(vViewPosition));
        if (townS > 0.0) {
            diffuseColor.rgb = mix(diffuseColor.rgb, townPaving(vLandPos.xz, townT, townR, townGX, townGZ, townXAt(vLandPos.xz), townD), townS);
            normal = normalize(mix(normal, nonPerturbedNormal, townS));
            townPaved = townS;
        }
    }
}
#include <emissivemap_fragment>`);
    }

    // Adds the paving to the near road's verge (RoadSurface's shader, LandShade.patch without detail): where a town is
    // paved, the verge's gravel and grass are its paving, drawn whole
    static injectVerge(shader) {
        TownGround.shaded = true;
        TownGround.uniforms.tTownPattern.value = TownGround.patternTexture();
        Object.assign(shader.uniforms, TownGround.uniforms);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, 'void main() {', `${TownGround.GLSL}\nvoid main() {`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, LandShade.pavedShade('(1.0 - roadVerge)'), LandShade.pavedShade('(1.0 - roadVerge * (1.0 - roadTown))'));
        // In a town the carriageway's edge is straight and its last gutterM a gutter of granite slabs half a metre long,
        // damp toward the edge, in place of the open road's ragged edge and pale worn rim: the critics read that rim
        // round every side road in a village as a verge's halo
        const C = TownGround.COLORS, S = TownGround.RULE.sidewalk, f = v => (Number.isInteger(v) ? `${v}.0` : `${v}`);
        const kerb = `vec3(${C.kerb.map(v => f(Math.round((v * 0.9 <= 0.04045 ? v * 0.9 / 12.92 : Math.pow((v * 0.9 + 0.055) / 1.055, 2.4)) * 10000) / 10000)).join(', ')})`;
        const slab = `vec3(${C.slab.map(v => f(Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 10000) / 10000)).join(', ')})`;
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, 'float roadOut = abs(roadLat) - roadHalf - roadRag * (1.0 - vRoad.w);', `// (it shows only in the edge's last metre: the rag, the worn rim and the gutter)
vec4 roadTownR = abs(roadLat) < roadHalf - 1.0 ? vec4(0.0) : townRead(vLandPos.xz);
float roadTown = max(smoothstep(0.4, 0.6, roadTownR.x), roadTownR.w);
float roadOut = abs(roadLat) - roadHalf - roadRag * (1.0 - vRoad.w) * (1.0 - roadTown);`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, 'roadAlbedo = mix(roadAlbedo, roadAlbedo * 1.12 + roadGravel * 0.08, roadWorn * (1.0 - roadSett) * 0.7);', `roadAlbedo = mix(roadAlbedo, roadAlbedo * 1.12 + roadGravel * 0.08, roadWorn * (1.0 - roadSett) * 0.7 * (1.0 - roadTown));
if (roadTown > 0.0) {
    float townGutter = smoothstep(-${f(S.gutterM + 0.02)}, -${f(S.gutterM - 0.02)}, roadOut) * (1.0 - smoothstep(-0.01, 0.01, roadOut));
    float townSlab = fract(roadS / 0.5);
    float townJoint = 1.0 - smoothstep(0.004, 0.015, min(townSlab, 1.0 - townSlab) * 0.5);
    vec3 townG = ${slab} * (0.85 + 0.2 * landHash(vec2(floor(roadS / 0.5), 5.0 + roadSide))) * (1.0 - 0.35 * townJoint) * mix(0.82, 0.5, smoothstep(-${f(S.gutterM)}, 0.0, roadOut));
    roadAlbedo = mix(roadAlbedo, townG, townGutter * roadTown * (1.0 - roadWay));
}`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, 'diffuseColor.rgb *= roadAlbedo;', `{
    // (never on the carriageway, only on its verge and on a way)
    vec4 townT = roadVerge > 0.0 || roadWay > 0.0 ? townAt(vLandPos.xz) : vec4(0.0);
    vec2 townW = fwidth(vLandPos.xz);
    vec4 townD = vec4(dFdx(vLandPos.xz), dFdy(vLandPos.xz));
    if (townT.x > 0.0) {
        vec4 townR = townRead(vLandPos.xz), townGX = townSlopeX(vLandPos.xz), townGZ = townSlopeZ(vLandPos.xz);
        float townPx = max(townW.x, townW.y);
        float townC = townCover(vLandPos.xz, townR, townGX, townGZ, townPx, length(vViewPosition));
        // (a way to a building is the paving where it crosses it: its own asphalt lay there as a strip with square ends)
        float townV = townC * max(roadVerge, roadWay);
        // (the road's material is lit lighter and bluer than the land's: the same paving on the verge read as a pale
        // band beside every road in a town, sRGB 132, 135, 134 against 110, 109, 102 on the land beside it at Wassen)
        vec3 townP = townPaving(vLandPos.xz, townT, townR, townGX, townGZ, townXAt(vLandPos.xz), townD) * ${TownGround.VERGE_MATCH};
        // Where the paving meets the carriageway, a line of granite edging stones ${f(TownGround.EDGING_M)} m wide, a metre
        // long, its joint to the gutter dark: the critics saw setts run into asphalt with no edge at all
        float townE = smoothstep(-0.01, 0.01, roadOut) * (1.0 - smoothstep(${f(TownGround.EDGING_M)} - 0.01, ${f(TownGround.EDGING_M)} + 0.01, roadOut)) * (1.0 - townR.z) * (1.0 - roadWay);
        float townEU = fract(roadS);
        vec3 townEC = ${kerb} * ${TownGround.VERGE_MATCH} * (0.88 + 0.2 * landHash(vec2(floor(roadS), 7.0 + roadSide))) * (1.0 - 0.3 * (1.0 - smoothstep(0.004, 0.012, min(townEU, 1.0 - townEU)))) * mix(0.55, 1.0, smoothstep(0.0, 0.025, roadOut));
        townP = mix(townP, townEC, townE);
        roadAlbedo = mix(roadAlbedo, townP, townV);
        roadAlpha = mix(roadAlpha, 1.0 - roadMouth * roadVerge, townC);
    }
}
diffuseColor.rgb *= roadAlbedo;`);
    }

    // The paving mask round the bike, made in steps (budgetMs a frame) and swapped in whole when made: a texel every
    // texelM of a square sizeM across, R the share, G the kind (0 setts, 0.5 asphalt, 1 gravel; setts to asphalt by
    // the share of setts, out.sett), B and A the nearest
    // street's heading doubled (cos, sin). Made only once a material has the paving in its shader (TownGround.shaded):
    // the physics never reads it. Made again when the bike is recentreM from its centre, or when the side roads held
    // change. Where the bike has no mask under it (the first, a put-down far off) it is made whole at once
    stepMask(position, budgetMs = TownGround.RULE.window.budgetMs) {
        if (!TownGround.shaded || typeof THREE === 'undefined' || !this.buildings.length) return;
        const W = TownGround.RULE.window;
        // (and land that was not here when a mask read its fall was drawn paved: read again once more tiles are held)
        const sides = this.ground.sideSegments, held = this.env.data ? this.env.data.heldCount : 0;
        const far = !this.maskBox || Math.abs(position.x - (this.maskBox.x + W.sizeM / 2)) > W.recentreM || Math.abs(position.z - (this.maskBox.z + W.sizeM / 2)) > W.recentreM;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        // (the side roads held change often while the bike rides: at most one mask for them every sidesEveryMs)
        if (!this.maskJob && (far || ((sides !== this.maskSides || (this.unread && held !== this.maskHeld)) && !(now - (this.maskAt || 0) < W.sidesEveryMs)))) {
            this.maskAt = now;
            const snap = 64;
            const x = Math.round((position.x - W.sizeM / 2) / snap) * snap, z = Math.round((position.z - W.sizeM / 2) / snap) * snap;
            this.maskJob = this.maskSteps(x, z);
            this.maskSides = sides;
            this.maskHeld = held;
            this.unread = false;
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
        const bytes = new Uint8Array(n * n * 4), more = new Uint8Array(n * n * 4);
        const out = {}, block = 4, K = TownGround.KIND;
        const g = this.ground, Z = WorldData.ZONE;
        for (let bj = 0; bj < n; bj += block) {
            yield;
            for (let bi = 0; bi < n; bi += block) {
                const cx = x0 + (bi + block / 2) * t, cz = z0 + (bj + block / 2) * t;
                if (!this.near(cx, cz, TownGround.RULE.radiusM + TownGround.RULE.hashM)) continue;
                for (let j = bj; j < bj + block; j++) {
                    for (let i = bi; i < bi + block; i++) {
                        const x = x0 + (i + 0.5) * t, z = z0 + (j + 0.5) * t;
                        this.surfaceAt(x, z, out);
                        if (!(out.share > 0)) continue;
                        const zone = g.tileZone(x, z);
                        if (zone === Z.water || zone === Z.wall || zone === Z.drop) continue;
                        const at = (j * n + i) * 4;
                        const road = this.roadDistance(x, z, 40, out);
                        // (the share and the share of setts stretched about a half: the shader draws each at its line
                        // where it is a half, and over a large area near a half the bytes' rounding flipped texels
                        // across it, drawn as patches of setts or land; the line itself does not move)
                        const share = Math.max(0, Math.min(1, (out.share - 0.5) * TownGround.STRETCH + 0.5));
                        if (!(share > 0)) continue;
                        const sett = Math.max(0, Math.min(1, (out.sett - 0.5) * TownGround.STRETCH + 0.5));
                        bytes[at] = Math.max(1, Math.round(share * 255));
                        bytes[at + 1] = out.kind === K.gravel ? 255 : Math.round((1 - sett) * 127.5);
                        bytes[at + 2] = Math.round((0.5 + 0.5 * Math.cos(2 * out.heading)) * 255);
                        bytes[at + 3] = Math.round((0.5 + 0.5 * Math.sin(2 * out.heading)) * 255);
                        more[at + 1] = Math.min(255, Math.round(road * TownGround.ROAD_SCALE));
                        more[at + 2] = Math.min(255, Math.round(Math.max(0, this.houseDistance(x, z)) * TownGround.HOUSE_SCALE));
                        more[at + 3] = out.kind === K.gravel ? 255 : 0;
                        // (a town's paving: the near roads lose their open-road rim, NEAR)
                        if (out.share >= 0.5 && out.kind !== K.gravel) more[at] = 255;
                    }
                }
            }
        }
        // (an empty texel takes the kind and heading of a paved one beside it: the shader reads them blended, and a
        // blank kind beside the paving drew a strip of another kind along every edge of it)
        const fill = function* () {
            for (let j = 0; j < n; j++) {
                if (!(j % 64)) yield;
                for (let i = 0; i < n; i++) {
                    const at = (j * n + i) * 4;
                    if (bytes[at]) continue;
                    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const u = i + a, v = j + b;
                        if (u < 0 || v < 0 || u >= n || v >= n) continue;
                        const from = (v * n + u) * 4;
                        if (!bytes[from]) continue;
                        bytes[at + 1] = bytes[from + 1];
                        bytes[at + 2] = bytes[from + 2];
                        bytes[at + 3] = bytes[from + 3];
                        more[at + 1] = more[from + 1];
                        more[at + 2] = more[from + 2];
                        more[at + 3] = more[from + 3];
                        break;
                    }
                }
            }
        };
        yield* fill();
        // The share and the kind are near steps from texel to texel, and the line where one is a half ran round the texels as
        // stairs of 2 m along every yard: the mean over a texel's neighbours (1 2 1 each way) brings it back to a line
        for (const [grid, c] of [[bytes, 0], [bytes, 1], [more, 3]]) {
            let above = new Uint8Array(n), here = new Uint8Array(n);
            for (let i = 0; i < n; i++) here[i] = grid[i * 4 + c];
            for (let j = 1; j < n - 1; j++) {
                if (!(j % 32)) yield;
                [above, here] = [here, above];
                for (let i = 0; i < n; i++) here[i] = grid[(j * n + i) * 4 + c];
                const below = (j + 1) * n * 4 + c;
                for (let i = 1; i < n - 1; i++) {
                    const sum = above[i - 1] + above[i + 1] + 2 * above[i] + 2 * (here[i - 1] + here[i + 1]) + 4 * here[i] + grid[below + i * 4 - 4] + grid[below + i * 4 + 4] + 2 * grid[below + i * 4];
                    if (sum) grid[(j * n + i) * 4 + c] = Math.round(sum / 16);
                }
            }
        }
        yield* fill();
        // The near roads (R): 1 within NEAR.fullM of a town's paving, none past NEAR.noneM, by a chamfer distance
        // over the texels (two passes)
        const N = TownGround.NEAR, far = 1e9, dist = new Float32Array(n * n);
        for (let i = 0; i < n * n; i++) dist[i] = more[i * 4] ? 0 : far;
        const diag = Math.SQRT2;
        for (let j = 0; j < n; j++) {
            if (!(j % 128)) yield;
            for (let i = 0; i < n; i++) {
                const k = j * n + i;
                let d = dist[k];
                if (i > 0) d = Math.min(d, dist[k - 1] + 1);
                if (j > 0) {
                    d = Math.min(d, dist[k - n] + 1);
                    if (i > 0) d = Math.min(d, dist[k - n - 1] + diag);
                    if (i < n - 1) d = Math.min(d, dist[k - n + 1] + diag);
                }
                dist[k] = d;
            }
        }
        for (let j = n - 1; j >= 0; j--) {
            if (!(j % 128)) yield;
            for (let i = n - 1; i >= 0; i--) {
                const k = j * n + i;
                let d = dist[k];
                if (i < n - 1) d = Math.min(d, dist[k + 1] + 1);
                if (j < n - 1) {
                    d = Math.min(d, dist[k + n] + 1);
                    if (i < n - 1) d = Math.min(d, dist[k + n + 1] + diag);
                    if (i > 0) d = Math.min(d, dist[k + n - 1] + diag);
                }
                dist[k] = d;
                more[k * 4] = Math.round(255 * Math.max(0, Math.min(1, (N.noneM - d * t) / (N.noneM - N.fullM))));
            }
        }
        this.maskBytes = bytes;
        this.maskMore = more;
        this.maskBox = { x: x0, z: z0 };
        const texture = new THREE.DataTexture(bytes, n, n, THREE.RGBAFormat);
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        const extra = new THREE.DataTexture(more, n, n, THREE.RGBAFormat);
        extra.magFilter = THREE.LinearFilter;
        extra.minFilter = THREE.LinearFilter;
        extra.needsUpdate = true;
        const u = TownGround.uniforms;
        const old = u.tTown.value, oldMore = u.tTownX.value;
        u.tTown.value = texture;
        u.tTownX.value = extra;
        if (oldMore && oldMore !== extra && oldMore.image && oldMore.image.width > 1) oldMore.dispose();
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
