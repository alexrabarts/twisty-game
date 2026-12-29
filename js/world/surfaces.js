// WorldSurfaces: the side roads whose surface is not plain asphalt, as data. A worn lane (old asphalt, patched and
// cracked) and a gravel track (two wheel ruts, grass in the middle) each grip less than asphalt and are drawn as such.
//
// The importer does not yet ship swissTLM3D's surface field (Belagsart), so the tracks are named here by the places of
// their edges' two nodes (metres from the import's origin, as nodes.bin holds them): an edge is matched to a piece
// when both its nodes are within MATCH_M of the piece's ends, either way round, so a re-import that numbers the edges
// anew still finds them. A piece whose nodes match no edge is reported by `resolve` (a re-import moved the road).
//
// What it does with them: WorldData.edgeSamples sets the class's bit in each sample's flags (`mark`), so the rows a
// side road is drawn from carry it (RoadMesh's ribbons draw the surface from `bits`), and it keeps the samples of each
// marked edge for the physics (`at`: the class under a place on a marked road, WorldGround.surfaceAt).
class WorldSurfaces {
    // grip: the share of asphalt's grip, for the lean and the brake (Vehicle.syncWorldSurface), and offroadGrip the
    // share for a bike of off-road trait 1 (the bikes between follow the trait); rough: 0 smooth to 1 the roughest, for
    // what is heard and felt; bit: the sample flag (WorldRoute.FLAG holds 1 to 8)
    static get CLASSES() {
        return Object.freeze({
            worn: Object.freeze({ bit: 16, grip: 0.93, offroadGrip: 0.95, rough: 0.3 }),
            gravel: Object.freeze({ bit: 32, grip: 0.72, offroadGrip: 0.9, rough: 1 })
        });
    }

    static get MASK() { return 48; }
    static get MATCH_M() { return 1.5; }
    // How far past a marked road's carriageway edge a place still reads as on it, and how far over or under its height
    static get REACH_M() { return 0.6; }
    static get LEVEL_M() { return 3; }
    static get HASH_M() { return 32; }

    // By data folder: the pieces of each track, in order up it
    static get TRACKS() {
        return {
            // Leg 3: the lane from the gorge's gallery (an underpass out of it at j39) up the hillside to the old
            // fortifications and over the top. Worn asphalt to the sixth hairpin, where the owner's photos still show
            // asphalt (swissTLM3D's surface is natural from the edge before it); gravel to the forts; worn asphalt past
            // them (swissTLM3D: hard)
            'worlds/susten/': [
                { surface: 'worn', a: [64.2, -2030.6], b: [39.3, -2013.7] },
                { surface: 'worn', a: [39.3, -2013.7], b: [-156.7, -1934.9] },
                { surface: 'worn', a: [-218.0, -1953.4], b: [-156.7, -1934.9] },
                { surface: 'worn', a: [-156.7, -1934.9], b: [-31.0, -1906.0] },
                { surface: 'worn', a: [-31.0, -1906.0], b: [-88.2, -1862.6] },
                { surface: 'worn', a: [-88.2, -1862.6], b: [9.4, -1819.1] },
                { surface: 'gravel', a: [9.4, -1819.1], b: [-248.0, -1871.8] },
                { surface: 'gravel', a: [-248.0, -1871.8], b: [-92.2, -1738.1] },
                { surface: 'gravel', a: [-92.2, -1738.1], b: [-515.4, -1514.8] },
                { surface: 'gravel', a: [-515.4, -1514.8], b: [-628.7, -1514.7] },
                { surface: 'worn', a: [-628.7, -1514.7], b: [-810.2, -1703.4] },
                { surface: 'worn', a: [-810.2, -1703.4], b: [-1003.4, -1563.1] }
            ]
        };
    }

    // The streets of the ride that are no country road: old lanes through a town's core, paved in setts with two smooth
    // tracks of granite slabs down the middle, as the owner's photos show them, and as narrow as the houses leave them (the
    // import gives every road of the pass its 10 m, which laid the carriageway through the fronts of Andermatt's old
    // houses, so the import left those out). By the places of their two ends, so every folder that rides one has it:
    // `width` its carriageway, `run` the metres over which the road narrows to it inside each end
    static get STREETS() {
        return Object.freeze([
            // Andermatt: the old lane from the west end of the core to its east end (swissTLM3D: a 4 m road)
            Object.freeze({ a: [447, -245], b: [640, -321], width: 6.4, run: 16 })
        ]);
    }

    static get SLABS() { return 256; }
    static get STREET_MATCH_M() { return 9; }

    // Lays the streets on the ride's points (WorldRoute), before anything reads their width: the setts' bit, the slab
    // tracks' (SLABS, RoadMesh's ribbon) and `street`, which has no sidewalk (TownGround.wants)
    static lay(route, streets = WorldSurfaces.STREETS) {
        const points = route.points;
        for (const street of streets) {
            const near = p => points.reduce((best, q, i) => { const d = Math.hypot(q.x - p[0], q.z - p[1]); return d < best.d ? { d, i } : best; }, { d: Infinity, i: -1 });
            const a = near(street.a), b = near(street.b);
            if (a.d > WorldSurfaces.STREET_MATCH_M || b.d > WorldSurfaces.STREET_MATCH_M) continue;
            const first = Math.min(a.i, b.i), last = Math.max(a.i, b.i);
            for (let i = first; i <= last; i++) {
                const p = points[i], t = Math.min(1, Math.min(p.s - points[first].s, points[last].s - p.s) / street.run);
                p.width += (Math.min(p.width, street.width) - p.width) * t * t * (3 - 2 * t);
                p.street = true;
                p.bits |= WorldRoute.FLAG.cobbles | WorldSurfaces.SLABS;
                p.flags = WorldRoute.flagsOf(p.bits & 255);
            }
        }
        return route;
    }

    // The class name a sample's flags carry, or null
    static kindOf(bits) {
        for (const [name, c] of Object.entries(WorldSurfaces.CLASSES)) if (bits & c.bit) return name;
        return null;
    }

    // The surfaces of the folder `data` reads: {edges: Map edgeId -> class name, missing: [pieces matched to no edge]}
    constructor(data, tracks = WorldSurfaces.TRACKS) {
        this.edges = new Map();
        this.missing = [];
        this.segments = [];
        this.hash = new Map();
        this.kept = new Set();
        const pieces = tracks[data.base] || [];
        if (!pieces.length || !data.nodes || !data.edges) return;
        const near = (id, p) => Math.hypot(data.nodes.x[id] - p[0], data.nodes.z[id] - p[1]) <= WorldSurfaces.MATCH_M;
        for (const piece of pieces) {
            if (!WorldSurfaces.CLASSES[piece.surface]) throw new Error(`WorldSurfaces: no surface class ${piece.surface}`);
            const edge = data.edges.find(e => !e.onRide && ((near(e.a, piece.a) && near(e.b, piece.b)) || (near(e.a, piece.b) && near(e.b, piece.a))));
            if (edge) this.edges.set(edge.id, piece.surface);
            else this.missing.push(piece);
        }
        if (this.missing.length) console.warn(`WorldSurfaces: ${this.missing.length} track pieces of ${data.base} match no edge`);
    }

    // Sets the surface bit in an edge's sample flags (WorldData.edgeSamples' arrays) and keeps its samples for `at`
    mark(edgeId, samples) {
        const kind = this.edges.get(edgeId);
        if (!kind || !samples) return samples;
        const bit = WorldSurfaces.CLASSES[kind].bit;
        for (let i = 0; i < samples.flags.length; i++) samples.flags[i] = (samples.flags[i] & ~WorldSurfaces.MASK) | bit;
        if (!this.kept.has(edgeId)) {
            this.kept.add(edgeId);
            this.keep(kind, samples);
        }
        return samples;
    }

    keep(kind, e) {
        const cell = WorldSurfaces.HASH_M;
        for (let i = 0; i + 1 < e.x.length; i++) {
            const ref = this.segments.length;
            const half = Math.max(e.width[i], e.width[i + 1]) / 2 + WorldSurfaces.REACH_M;
            this.segments.push({ kind, x0: e.x[i], z0: e.z[i], y0: e.y[i], x1: e.x[i + 1], z1: e.z[i + 1], y1: e.y[i + 1], w0: e.width[i], w1: e.width[i + 1] });
            for (let cx = Math.floor((Math.min(e.x[i], e.x[i + 1]) - half) / cell); cx <= Math.floor((Math.max(e.x[i], e.x[i + 1]) + half) / cell); cx++) {
                for (let cz = Math.floor((Math.min(e.z[i], e.z[i + 1]) - half) / cell); cz <= Math.floor((Math.max(e.z[i], e.z[i + 1]) + half) / cell); cz++) {
                    const key = `${cx},${cz}`;
                    (this.hash.get(key) || this.hash.set(key, []).get(key)).push(ref);
                }
            }
        }
    }

    // The nearest point of a marked road's centre line to (x, z), within REACH_M of its carriageway and LEVEL_M of y:
    // {x, y, z, heading, kind} with the heading the line's own turned to lie along `heading` (the way the rider went),
    // or null. Where a crash on a track puts the rider back (Game.trackRestartPose)
    centre(x, z, y, heading, out = {}) {
        const list = this.hash.get(`${Math.floor(x / WorldSurfaces.HASH_M)},${Math.floor(z / WorldSurfaces.HASH_M)}`);
        if (!list) return null;
        let best = null, bestD = Infinity, bestT = 0;
        for (const ref of list) {
            const g = this.segments[ref];
            const dx = g.x1 - g.x0, dz = g.z1 - g.z0, run = dx * dx + dz * dz;
            const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - g.x0) * dx + (z - g.z0) * dz) / run));
            const d = Math.hypot(g.x0 + dx * t - x, g.z0 + dz * t - z);
            if (d > (g.w0 + (g.w1 - g.w0) * t) / 2 + WorldSurfaces.REACH_M || d >= bestD) continue;
            if (y !== null && Math.abs(g.y0 + (g.y1 - g.y0) * t - y) > WorldSurfaces.LEVEL_M) continue;
            best = g;
            bestD = d;
            bestT = t;
        }
        if (!best) return null;
        const along = Math.atan2(best.x1 - best.x0, best.z1 - best.z0);
        out.x = best.x0 + (best.x1 - best.x0) * bestT;
        out.y = best.y0 + (best.y1 - best.y0) * bestT;
        out.z = best.z0 + (best.z1 - best.z0) * bestT;
        out.heading = Math.cos(along - heading) < 0 ? along + Math.PI : along;
        out.kind = best.kind;
        return out;
    }

    // The class ({name, grip, rough}) of the marked road under (x, z) at about height y, or null
    at(x, z, y = null) {
        const list = this.hash.get(`${Math.floor(x / WorldSurfaces.HASH_M)},${Math.floor(z / WorldSurfaces.HASH_M)}`);
        if (!list) return null;
        let best = null, bestD = Infinity;
        for (const ref of list) {
            const g = this.segments[ref];
            const dx = g.x1 - g.x0, dz = g.z1 - g.z0, run = dx * dx + dz * dz;
            const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - g.x0) * dx + (z - g.z0) * dz) / run));
            const d = Math.hypot(g.x0 + dx * t - x, g.z0 + dz * t - z);
            if (d > (g.w0 + (g.w1 - g.w0) * t) / 2 + WorldSurfaces.REACH_M || d >= bestD) continue;
            if (y !== null && Math.abs(g.y0 + (g.y1 - g.y0) * t - y) > WorldSurfaces.LEVEL_M) continue;
            best = g;
            bestD = d;
        }
        return best ? { name: best.kind, ...WorldSurfaces.CLASSES[best.kind] } : null;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { WorldSurfaces };
