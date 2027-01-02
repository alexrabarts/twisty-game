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
    // A bank falls from each carriageway's edge (from under it: with the bank's top 0.5 m past the edge, a trench of the
    // lower land lay open between the two, and the way read as afloat; BANK_UNDER_M under the bed) at 1:1 down BANK_M, in
    // the land's apron: the land's 8 m triangles cannot follow a way's edge across a slope, and where they lie under
    // it the bank closes the gap; where they stand over it they cover it
    static get BANK_IN_M() { return -0.15; }
    static get BANK_UNDER_M() { return 0.04; }
    static get BANK_M() { return 1.6; }
    // (6 m left a face under a drive where it left a town's yard down a slope: a fill that long is still a bank)
    static get BANK_MAX_M() { return 10; }
    static get BANK_INTO_M() { return 0.3; }
    // On a slope nearly as steep as itself a bank runs on down it, a metre of fill 5 m long, a skin of earth over the
    // crags: one longer than `BANK_LONG_M`, and over twice as long as the way is high there, is a low wall instead
    static get BANK_LONG_M() { return 3; }
    // A way's wall this high is solid to what comes at it from below; a lower one is a step a bike rides up
    static get WALL_SOLID_M() { return 0.5; }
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
            // (access/doors.json holds the kinds and the buildings, each access/p-*.json some of the paths, each access/land-*.json
            // some of the land's moved nodes)
            const parts = await Promise.all(files.map(async f => JSON.parse(new TextDecoder().decode(await data.fetchBuffer(f)))));
            const doors = parts.find(p => p.buildings) || { kinds: {}, buildings: [] };
            return WorldAccess.decode({ ...doors, paths: parts.flatMap(p => p.paths || []).sort((a, b) => a.id - b.id), land: Object.assign({}, ...parts.map(p => p.land || {})) });
        } catch (error) {
            console.warn(`world access unavailable (${error.message}); the world has no paths to its buildings`);
            return null;
        }
    }

    // The file's form read into metres (tools/world/access.mjs decodeAccess is the same)
    static decode(json) {
        const undelta = vs => { const out = new Float64Array(vs.length); let v = 0; for (let i = 0; i < vs.length; i++) out[i] = (v += vs[i]) / 100; return out; };
        // (a way whose house the game leaves out, on a cliff's edge or with no room for its door, led to nothing: it keeps
        // its place in the list, which the ids count, and has no points. `unbuilt` is tools/world/unbuilt.mjs's)
        const unbuilt = new Set(json.unbuilt || []);
        return { ...json, paths: json.paths.map(p => (unbuilt.has(p.id) ? { ...p, x: undelta([]), z: undelta([]), y: undelta([]) } : { ...p, x: undelta(p.x), z: undelta(p.z), y: undelta(p.y) })) };
    }

    // The ways laid to the railway they meet on the level (within RAIL_RISE_M of its rails). One that crosses the track is
    // brought up to the rails' heads over the bed and eases back to its own height at its kind's grade, so the rails show in
    // it as at any level crossing; one that only brushes the bed goes in under the ballast. Each lay over the rails as a
    // loose sheet, which covered the track and let it out again (lauterbrunnen-grindelwald km 7.74 and 8.34)
    static get RAIL_RISE_M() { return 1.2; }
    static get RAIL_EASE() { return 0.055; }
    static get RAIL_UNDER_M() { return 0.03; }
    meetRail(rail) {
        const F = WorldRail.FLAG, met = [];
        for (const p of this.paths) {
            let at = null, crosses = false;
            for (let i = 0; i < p.n; i++) {
                const next = Math.min(p.n - 1, i + 1);
                for (const o of rail.near(p.x[i], p.z[i], Math.max(6, p.s[next] - p.s[i] + 3))) {
                    if (o.pc.f[o.i] & (F.tunnel | F.bridge | F.gallery)) continue;
                    if (Math.abs(p.y[i] - o.y) > WorldAccess.RAIL_RISE_M) continue;
                    const half = WorldRail.bedHalf(o.pc, o.i);
                    if (!at) at = new Array(p.n).fill(null);
                    if (o.d < half + p.half && (!at[i] || o.d < at[i].d)) at[i] = { d: o.d, y: o.y, half };
                    // (the track between this sample and the next: on one side of it here, on the other there)
                    const ax = o.pc.x[o.i], az = o.pc.z[o.i], ux = o.pc.x[o.i + 1] - ax, uz = o.pc.z[o.i + 1] - az;
                    const side = k => (p.x[k] - ax) * uz - (p.z[k] - az) * ux, along = k => ((p.x[k] - ax) * ux + (p.z[k] - az) * uz) / (ux * ux + uz * uz || 1);
                    const a = side(i), b = side(next);
                    if ((a < 0) !== (b < 0)) { const t = a / (a - b), u = along(i) + (along(next) - along(i)) * t; if (u >= -0.05 && u <= 1.05) { crosses = true; if (!at[i]) at[i] = { d: o.d, y: o.y, half }; } }
                }
            }
            if (!at || !at.some(Boolean)) continue;
            const was = Float64Array.from(p.y), y = p.y = Float64Array.from(p.y);
            // (from the rails out, no steeper than the way's own kind may be, until it is at its own height again)
            const grade = (this.json.kinds[p.kind] || {}).grade || 0.2;
            for (let i = 0; i < p.n; i++) {
                if (at[i]) y[i] = crosses ? at[i].y - WorldAccess.RAIL_UNDER_M - WorldAccess.LIFT_M : Math.min(was[i], at[i].y - 0.6);
            }
            // (a lift of its own fades over the metres; on a way already steep the grade rules)
            for (const most of [WorldAccess.RAIL_EASE, grade]) {
                for (const step of [1, -1]) {
                    for (let i = step > 0 ? 1 : p.n - 2; i >= 0 && i < p.n; i += step) {
                        if (at[i]) continue;
                        const own = most === grade ? 0 : was[i] - was[i - step], reach = most * Math.abs(p.s[i] - p.s[i - step]);
                        const from = y[i - step] + own;
                        y[i] = Math.max(from - reach, Math.min(from + reach, y[i]));
                    }
                }
            }
            met.push({ id: p.id, crosses });
        }
        return (this.met = met);
    }

    // The ways laid to the stops' paved areas (StopArea): over its last STOP_EASE_M before one a way comes to the area's
    // height, and on the area it is the area. A way's own height stood up to 0.32 m over the forecourt at Innertkirchen's
    // way in, its banks strips of earth across the paving, and the bikes of the stop scene rode through it to the axles.
    // `p.paved[i]`: how far in on an area point i lies, m (0: on none). Returns the ids of the ways it changed
    meetStops(areas) {
        let finer = false;
        const met = [], ease = WorldAccess.STOP_EASE_M, smooth = u => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
        const beside = (area, x, z) => x > area.box[0] - ease && x < area.box[2] + ease && z > area.box[1] - ease && z < area.box[3] + ease && area.edgeDistance(x, z) < ease;
        for (const p of this.paths) {
            let y = null, paved = null;
            // (its points lie up to 11 m apart: a point a metre by an area, or it would ease along a whole street)
            const at = [];
            for (let i = 0; i < p.n; i++) {
                at.push([p.x[i], p.z[i], p.y[i]]);
                if (i + 1 === p.n) break;
                const run = p.s[i + 1] - p.s[i], steps = Math.ceil(run), mid = k => [p.x, p.z, p.y].map(v => v[i] + (v[i + 1] - v[i]) * k / steps);
                const more = Array.from({ length: Math.max(0, steps - 1) }, (_, k) => mid(k + 1));
                if (areas.some(area => [[p.x[i], p.z[i]], ...more, [p.x[i + 1], p.z[i + 1]]].some(([x, z]) => beside(area, x, z)))) at.push(...more);
            }
            if (at.length > p.n) {
                [p.x, p.z, p.y] = [0, 1, 2].map(k => Float64Array.from(at, v => v[k]));
                p.n = at.length;
                p.s = new Float64Array(p.n);
                for (let i = 1; i < p.n; i++) p.s[i] = p.s[i - 1] + Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
                finer = true;
            }
            for (const area of areas) {
                const [x0, z0, x1, z1] = area.box;
                for (let i = 0; i < p.n; i++) {
                    const x = p.x[i], z = p.z[i];
                    if (x < x0 - ease || x > x1 + ease || z < z0 - ease || z > z1 + ease) continue;
                    const on = area.holds(x, z), off = on ? 0 : area.edgeDistance(x, z);
                    if (off >= ease) continue;
                    const to = area.heightAt(x, z), by = to - p.y[i];
                    // (a yard held up over the stop by a wall keeps its own height)
                    if (Math.abs(by) > WorldAccess.STOP_MOST_M) continue;
                    y = y || p.y.slice();
                    if (on) { (paved = paved || new Float64Array(p.n))[i] = 1; y[i] = to - WorldAccess.STOP_UNDER_M; }
                    // (and the sill of its door stays where it is)
                    else y[i] = p.y[i] + by * (1 - smooth(off / ease)) * smooth(p.s[i] / 2);
                }
            }
            if (!y) continue;
            p.y = y;
            if (paved) {
                // (how far from the nearest point that is on no area)
                let last = -Infinity;
                for (let i = 0; i < p.n; i++) if (paved[i]) paved[i] = Math.max(0.01, p.s[i] - last); else last = p.s[i];
                last = Infinity;
                for (let i = p.n - 1; i >= 0; i--) if (paved[i]) paved[i] = Math.min(paved[i], Math.max(0.01, last - p.s[i])); else last = p.s[i];
                p.paved = paved;
            }
            met.push(p.id);
        }
        if (finer) this.lay();
        return (this.metStops = met);
    }
    static get STOP_EASE_M() { return 4; }
    static get STOP_MOST_M() { return 0.9; }
    static get STOP_UNDER_M() { return 0.05; }
    // How far in under an area's paving a way's ribbon runs on, m
    static get STOP_IN_M() { return 0.8; }

    constructor(json) {
        this.json = json;
        // The nodes the ways cut, by their place in the 8 m grid: the land's height there before
        this.uncut = new Map();
        this.paths = json.paths.map(p => {
            const kind = json.kinds[p.kind];
            const n = p.x.length;
            const s = new Float64Array(n);
            for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(p.x[i] - p.x[i - 1], p.z[i] - p.z[i - 1]);
            return { id: p.id, kind: p.kind, half: kind.width / 2, surface: kind.surface, x: p.x, z: p.z, y: p.y, s, n, to: p.to, from: p.from };
        });
        this.lay();
        this.byBuilding = new Map((json.buildings || []).map(r => [r.b, r]));
    }

    // The ways' segments by the squares they pass (`near`)
    lay() {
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
            out.push({ p, i, t, d, y: p.y[i] + (p.y[i + 1] - p.y[i]) * t, past: Math.abs(raw - t) * Math.sqrt(run) });
        }
        if (out.length > 1) out.sort((a, b) => a.d - a.p.half - (b.d - b.p.half) || a.p.id - b.p.id);
        return out;
    }

    // The land's height at one of its nodes before a way cut it, or null where none did (TownGround.fallAt)
    landBefore(x, z) {
        const cell = WorldData.TILE_M / (WorldData.TILE_N - 1);
        const y = this.uncut.get(`${Math.round(x / cell)},${Math.round(z / cell)}`);
        return y === undefined ? null : y;
    }

    // The bed's height under (x, z) on a ribbon or its drawn verge (the highest where two meet), or null. `drawn`: only
    // where the ribbon runs, not round past its end
    bedAt(x, z, drawn = false) {
        const hits = this.near(x, z, WorldAccess.VERGE_M, this.scratch || (this.scratch = []));
        let best = null;
        for (const h of hits) if ((best === null || h.y > best) && !(drawn && h.past > 0.05)) best = h.y;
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

    // The land laid to the paths, on a height tile as it is decoded (WorldData.reshape): the nodes the importer moved so
    // that no land stands over a way (tools/world/access.mjs landMoves), whole folder at once, so that the two tiles that
    // share an edge give its node one height. Where a way climbs across a triangle the land lies under its lower side, and
    // the way's banks and faces close the gap down to it (AccessWorld.closure). A node another shaper laid lower (a
    // stop's area) stays there. Returns the nodes moved
    shapeTile(tile) {
        const moves = this.json.land && this.json.land[`${tile.tx},${tile.tz}`];
        if (!moves) return 0;
        const side = WorldData.TILE_N, cells = side - 1;
        for (let i = 0, k = 0; i < moves.k.length; i++) {
            k += moves.k[i];
            const h = moves.h[i] / 100;
            if (!(h < tile.heights[k])) continue;
            this.uncut.set(`${tile.tx * cells + (k % side)},${tile.tz * cells + Math.floor(k / side)}`, tile.heights[k]);
            tile.heights[k] = h;
        }
        return moves.k.length;
    }

    // The land over a way cut down to it, on a tile where a railway's bed holds the land: the importer laid
    // the ways before the tracks shaped the land, and a rack line's bed 5 m from a way lifted the land 0.4 m over it. In
    // the form TerrainMesh.pitCuts reads, as WorldRail.pitsNear gives the ballast's
    pitsNear(tile) {
        const beds = tile.railBed, pits = [];
        if (!beds) return pits;
        const m = WorldData.TILE_M, side = WorldData.TILE_N, cells = side - 1, cell = m / cells, x0 = tile.tx * m, z0 = tile.tz * m;
        const over = (x, z, y) => {
            const u = (x - x0) / cell, v = (z - z0) / cell, a = Math.floor(u), b = Math.floor(v);
            if (a < 0 || b < 0 || a >= cells || b >= cells) return false;
            const fu = u - a, fv = v - b, at = b * side + a;
            const of = fu + fv <= 1 ? [[at, 1 - fu - fv], [at + 1, fu], [at + side, fv]] : [[at + side + 1, fu + fv - 1], [at + side, 1 - fu], [at + 1, 1 - fv]];
            // (a road's ground, a wall's, a drop's and water's are not the way's to cut)
            return !of.some(([k]) => tile.zones && tile.zones[k] !== 0 && tile.zones[k] !== 2) && of.reduce((h, [k, w]) => h + tile.heights[k] * w, 0) > y;
        };
        for (const p of this.paths) {
            const cut = new Set();
            for (let i = 0; i + 1 < p.n; i++) {
                const dx = p.x[i + 1] - p.x[i], dz = p.z[i + 1] - p.z[i], run = Math.hypot(dx, dz);
                if (!(run > 0) || Math.max(p.x[i], p.x[i + 1]) < x0 - 2 || Math.min(p.x[i], p.x[i + 1]) > x0 + m + 2 || Math.max(p.z[i], p.z[i + 1]) < z0 - 2 || Math.min(p.z[i], p.z[i + 1]) > z0 + m + 2) continue;
                const steps = Math.ceil(run * 2);
                for (let q = 0; q <= steps && !cut.has(i); q++) for (const w of [-1, -0.5, 0, 0.5, 1]) {
                    const t = q / steps;
                    if (over(p.x[i] + dx * t + w * p.half * dz / run, p.z[i] + dz * t - w * p.half * dx / run, p.y[i] + (p.y[i + 1] - p.y[i]) * t - 0.02)) { cut.add(i); break; }
                }
            }
            if (!cut.size) continue;
            const list = [...cut].flatMap(i => [i - 1, i, i + 1]).filter((i, k, all) => i >= 0 && i + 1 < p.n && all.indexOf(i) === k).sort((a, b) => a - b);
            const half = p.half + 0.3, box = [Infinity, Infinity, -Infinity, -Infinity];
            // (across the way at its point i, square to its run there, so that two pieces share an edge; on the inside of a
            // sharp bend no farther out than the bend's own centre, where the pieces would cross)
            const across = i => {
                const a = Math.max(0, i - 1), b = Math.min(p.n - 1, i + 1), dx = p.x[b] - p.x[a], dz = p.z[b] - p.z[a], l = Math.hypot(dx, dz) || 1;
                const turn = (p.x[i] - p.x[a]) * (p.z[b] - p.z[i]) - (p.z[i] - p.z[a]) * (p.x[b] - p.x[i]);
                const sides = Math.hypot(p.x[i] - p.x[a], p.z[i] - p.z[a]) * Math.hypot(p.x[b] - p.x[i], p.z[b] - p.z[i]) * l;
                const inside = sides > 0 && turn !== 0 ? 0.8 * sides / (2 * Math.abs(turn)) : Infinity;
                return [-1, 1].map(w => { const out = w * (w * turn < 0 ? Math.min(half, inside) : half); return [p.x[i] + out * dz / l, p.z[i] - out * dx / l]; });
            };
            // (a piece whose inside edge a sharp bend leaves no length, or that has a corner turned in, is one with the next:
            // the land is clipped to convex pieces)
            const turned = c => c.some((q, k) => { const a = c[(k + 3) % 4], b = c[(k + 1) % 4]; return (q[0] - a[0]) * (b[1] - q[1]) - (q[1] - a[1]) * (b[0] - q[0]) > 0; });
            const quads = [], last = p.n - 1;
            for (let k = 0; k < list.length; k++) {
                const i = list[k], [al, ar] = across(i);
                let e = i + 1, [bl, br] = across(e);
                const short = (a, b) => (b[0] - a[0]) * (p.x[e] - p.x[i]) + (b[1] - a[1]) * (p.z[e] - p.z[i]) < 0.15 * Math.hypot(p.x[e] - p.x[i], p.z[e] - p.z[i]);
                while (e < last && (short(al, bl) || short(ar, br) || turned([al, bl, br, ar]))) [bl, br] = across(++e);
                while (list[k + 1] < e) k++;
                const c = [al, bl, br, ar], before = quads[quads.length - 1];
                for (const [x, z] of c) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
                quads.push({ c, f: [i, e].map(q => Math.min(p.y[q], ...p.y.slice(i + 1, e)) - 0.05), outer: [true, list[k + 1] !== e, true, !before || before.outer[1]] });
            }
            pits.push({ quads, box: [box[0] - 1, box[1] - 1, box[2] + 1, box[3] + 1] });
        }
        return pits;
    }
}

class AccessWorld {
    // A bank's colour, linear: sRGB (0.42, 0.38, 0.22)
    static get BANK_LINEAR() { return [0.42, 0.38, 0.22].map(v => Math.pow(v, 2.2)); }
    // Bare earth at a bank's foot, linear: sRGB (0.40, 0.33, 0.24)
    static get EARTH_LINEAR() { return [0.40, 0.33, 0.24].map(v => Math.pow(v, 2.2)); }
    // Ribbons are drawn whole for every path with a point within DRAW_M of the bike, made again once it has moved
    // REBUILD_M; rows every ROW_M or at a turn of ROW_TURN radians
    static get DRAW_M() { return 600; }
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
        if (env.town) env.town.leaveOut(access);
        const list = env.data.buildings || [];
        list.forEach((b, place) => {
            const rec = access.house(b.index === undefined ? place : b.index);
            if (rec && rec.door) b.facing = rec.door.facing;
            // (and the whole record, for the garage door: Scenery.driveReaches)
            if (rec) b.access = rec;
        });
        env.group.add(world.group);
        return world;
    }

    // The land laid to the paths, after the other shapers of every tile held or decoded from here on
    shapeLand() {
        if (this.env.rail && this.env.rail.rail) this.access.meetRail(this.env.rail.rail);
        if (this.env.stopAreas && this.env.stopAreas.length) this.access.meetStops(this.env.stopAreas);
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
        // (`missed`: how much land the data held when some was wanted and not there yet, as in a leg's first frame: the
        // ways are made again once more of it has come, or their banks kept the colour of no land, a yellow band on a
        // dark slope)
        this.missed = null;
        this.shade = (x, z, down) => {
            const land = AccessWorld.landColour(env.data, x, z);
            if (!land) this.missed = this.held();
            return AccessWorld.shade(land, x, z, down);
        };
    }

    held() { return this.env.data ? this.env.data.heldCount || 0 : 0; }

    // The land's own normal at (x, z), from its heights a cell apart, or straight up where none is held
    static landNormal(landAt, x, z, out = [0, 1, 0]) {
        const d = WorldData.CELL_M / 2, a = landAt(x - d, z), b = landAt(x + d, z), c = landAt(x, z - d), e = landAt(x, z + d);
        out[0] = 0; out[1] = 1; out[2] = 0;
        if (a === null || b === null || c === null || e === null) return out;
        const nx = (a - b) / (2 * d), nz = (c - e) / (2 * d), l = Math.hypot(nx, 1, nz);
        out[0] = nx / l; out[1] = 1 / l; out[2] = nz / l;
        return out;
    }

    // The ribbon of a way: roadKind.x -1 tells the road's shader (RoadSurface) a way's soft edge and ruts
    static mark(geometry) {
        const kind = geometry.attributes.roadKind;
        if (kind) { for (let k = 0; k < kind.count; k++) kind.array[k * 2] = -1; kind.needsUpdate = true; }
        return geometry;
    }

    // A way's banks and faces: the roads' apron, and in a village the paving over it (TownGround): in the land's colour
    // alone, a drive's low bank lay as a strip of grass across the paving
    static sideMaterial() {
        if (!AccessWorld.sharedSide) AccessWorld.sharedSide = LandShade.patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }), { detail: true, town: true });
        return AccessWorld.sharedSide;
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
            rows.push({ x: p.x[i], z: p.z[i], y: p.y[i] + WorldAccess.LIFT_M - RoadMesh.LIFT_M, heading, width: p.half * 2, bits, s: p.s[i], centre: 0, left: 0, right: 0, keep: i === 0 || i === p.n - 1 || (p.paved && p.paved[i] > 0 && p.paved[i] <= 2 * WorldAccess.STOP_IN_M) || (p.paved && !p.paved[i] && (p.paved[i - 1] > 0 || p.paved[i + 1] > 0)) });
        }
        return RoadMesh.decimate(rows, AccessWorld.ROW_M, AccessWorld.ROW_TURN);
    }

    // The way (heading) the road runs that a path ends at, and what it climbs a metre along it (`rise`), or null: a path to a path, or a road not here yet
    roadWay(p) {
        const data = this.env.data, id = p.to ? p.to.edge : undefined;
        if (id === undefined || !data || !data.edges || !data.edges[id] || !data.edgeSamples) return null;
        if (!this.ways) this.ways = new Map();
        if (this.ways.has(p.id)) return this.ways.get(p.id);
        const e = data.edgeSamples(id), x = p.x[p.n - 1], z = p.z[p.n - 1];
        if (!e) return null;
        let best = Infinity, way = null;
        for (let i = 0; i + 1 < e.x.length; i++) {
            const d = Math.hypot((e.x[i] + e.x[i + 1]) / 2 - x, (e.z[i] + e.z[i + 1]) / 2 - z);
            if (d >= best) continue;
            const dx = e.x[i + 1] - e.x[i], dz = e.z[i + 1] - e.z[i];
            best = d;
            way = { way: Math.atan2(dx, dz), rise: (e.y[i + 1] - e.y[i]) / Math.max(0.1, Math.hypot(dx, dz)) };
        }
        this.ways.set(p.id, way);
        return way;
    }

    // A path's rows where it ends on another path, its last one laid along that one's near edge, a hand under it, at its
    // height; or null where it ends on none. Cut square at its own end, it lay across the other as a flap, or stopped short
    // of it with a dark slot between (the owner's picture, leg 2 km 7.9)
    static get JOIN_IN_M() { return 0.3; }
    joinWay(p, rows) {
        const other = p.to && p.to.path !== undefined && this.access && this.access.paths ? this.access.paths.find(q => q.id === p.to.path) : null;
        if (!other || other === p || rows.length < 2) return null;
        const last = rows[rows.length - 1], before = rows[rows.length - 2];
        let best = Infinity, at = null;
        for (let i = 0; i + 1 < other.n; i++) {
            const dx = other.x[i + 1] - other.x[i], dz = other.z[i + 1] - other.z[i], l2 = dx * dx + dz * dz;
            if (!(l2 > 0)) continue;
            const t = Math.max(0, Math.min(1, ((last.x - other.x[i]) * dx + (last.z - other.z[i]) * dz) / l2));
            const x = other.x[i] + dx * t, z = other.z[i] + dz * t, d = Math.hypot(last.x - x, last.z - z);
            if (d < best) { best = d; at = { x, z, y: other.y[i] + (other.y[i + 1] - other.y[i]) * t, way: Math.atan2(dx, dz) }; }
        }
        if (!at || best > other.half + 3) return null;
        // (the side the path comes from)
        const nx = Math.cos(at.way), nz = -Math.sin(at.way), side = Math.sign((before.x - at.x) * nx + (before.z - at.z) * nz) || 1;
        const heading = Math.atan2(-nx * side, -nz * side), lean = Math.cos(heading - last.heading), out = other.half - AccessWorld.JOIN_IN_M;
        if (lean < 0.35) return null;
        const width = last.width / lean + AccessWorld.MOUTH_OPEN_M, back = width / 2 * Math.sqrt(1 - lean * lean) + 1.2;
        const end = { ...last, x: at.x + nx * side * out, z: at.z + nz * side * out, y: at.y + WorldAccess.LIFT_M - RoadMesh.LIFT_M - 0.02, heading, width, tilt: 0 };
        const kept = rows.slice(0, -1).filter((row, k) => k === 0 || Math.hypot(row.x - end.x, row.z - end.z) > back);
        return [...kept, end];
    }

    // A path's rows with its last one laid along the edge of the road it meets, which runs `way`, and opened a little
    // there: cut square to the path, a drive that came at an angle left a corner of grass on one side and lay over the
    // road with the other. It climbs as the road does (`tilt`, a metre to its right): level, its two corners stood over a
    // steep road's verge and under it
    static get MOUTH_OPEN_M() { return 1; }
    static mouth(rows, way, rise = 0) {
        const last = rows[rows.length - 1];
        if (way === null || rows.length < 2 || !last) return rows;
        // (a row lies square to its heading: the road's normal, on the side the path heads to)
        let heading = way + Math.PI / 2;
        if (Math.cos(heading - last.heading) < 0) heading += Math.PI;
        const lean = Math.cos(heading - last.heading);
        // (a path that runs along the road has no mouth to speak of)
        if (lean < 0.35) return rows;
        const width = last.width / lean + AccessWorld.MOUTH_OPEN_M, back = width / 2 * Math.sqrt(1 - lean * lean) + 1.2;
        const kept = rows.slice(0, -1).filter((row, k) => k === 0 || last.s - row.s > back);
        return [...kept, { ...last, heading, width, tilt: rise * Math.sin(way - heading) }];
    }

    // The height a point of a ribbon is drawn at: the bed, and past the carriageway's edge the verge lies on the bank, or
    // on the land where that is the higher (level over a slope, its ragged edge hung in the air)
    static drape(landAt) {
        const B = WorldAccess;
        return (x, y, z, row) => {
            const past = Math.hypot(x - row.x, z - row.z) - row.width / 2;
            if (row.tilt) y += ((x - row.x) * Math.cos(row.heading) - (z - row.z) * Math.sin(row.heading)) * row.tilt;
            if (past < 0.01) return y;
            const bank = y - (past - B.BANK_IN_M) + 0.02, land = landAt ? landAt(x, z) : null;
            return Math.min(y, land === null ? bank : Math.max(bank, land + 0.02));
        };
    }

    // The ribbons round (x, z), in steps (one path a step): {geometry, triangles}
    *buildSteps(x, z) {
        const parts = [], banks = [], walls = [], downs = [];
        const reach = AccessWorld.DRAW_M;
        for (const p of this.access.paths) {
            let near = false;
            for (let i = 0; i < p.n && !near; i += 4) near = Math.hypot(p.x[i] - x, p.z[i] - z) <= reach;
            if (!near) continue;
            const road = this.roadWay(p);
            const own = AccessWorld.rowsOf(p), joined = this.joinWay(p, own);
            for (const rows of AccessWorld.offStops(joined || AccessWorld.mouth(own, road && road.way, road ? road.rise : 0), p)) {
                if (rows.length < 2) continue;
                parts.push(AccessWorld.mark(RoadMesh.nearRibbon(rows, AccessWorld.drape(this.landAt), true).geometry));
                const closed = AccessWorld.bank(rows, this.landAt);
                banks.push(closed.bank);
                walls.push(closed);
                downs.push(closed.bankDown);
                yield;
            }
        }
        const built = AccessWorld.merge(parts);
        built.bank = AccessWorld.bankGeometry(banks, downs, this.shade, this.landAt);
        built.wall = AccessWorld.wallGeometry(walls);
        built.solids = walls.flatMap(w => w.solids);
        return built;
    }

    // A way's rows without those on a stop's paved area (WorldAccess.meetStops), in runs
    static offStops(rows, p) {
        if (!p.paved) return [rows];
        const runs = [[]];
        for (const row of rows) {
            let i = 0;
            while (i < p.n - 1 && p.s[i] < row.s - 1e-6) i++;
            if (p.paved[i] > WorldAccess.STOP_IN_M) { if (runs.at(-1).length) runs.push([]); } else runs.at(-1).push(row);
        }
        return runs;
    }

    // How each side of a way's row is closed down to the land (`landAt(x, z)`: the land as drawn, or null where no tile
    // is held): a bank at 1:1 from BANK_IN_M past the carriageway's edge, out until it meets the land and BANK_INTO_M
    // into it (BANK_M where the land is not known); where it would run more than BANK_MAX_M, a dry-stone face from the
    // edge down to BANK_INTO_M under the land there, as a road's retaining wall stands: {top, foot, kind}
    static closure(row, sign, landAt) {
        const B = WorldAccess, lift = WorldAccess.LIFT_M - RoadMesh.LIFT_M;
        const y0 = row.y - lift - B.BANK_UNDER_M + sign * row.width / 2 * (row.tilt || 0);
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
                if (under !== null && under < foot[1]) continue;
                const at = landAt(top[0], top[2]);
                if (d > B.BANK_LONG_M && at !== null && d > 2 * (y0 - at)) break;
                return { top, foot, kind: 'bank' };
            }
        }
        const land = landAt(top[0], top[2]);
        return { top, foot: [top[0], (land === null ? y0 - B.BANK_MAX_M : Math.min(land, y0)) - B.BANK_INTO_M, top[2]], kind: 'wall' };
    }

    // The banks and the faces of a way's rows, both sides: {bank, wall} positions of their triangles
    static bank(rows, landAt = null) {
        const bank = [], wall = [], bankDown = [], wallFace = [], solids = [];
        for (const sign of [-1, 1]) {
            const ends = rows.map(row => AccessWorld.closure(row, sign, landAt));
            const along = [0];
            for (let k = 1; k < rows.length; k++) along.push(along[k - 1] + Math.hypot(ends[k].top[0] - ends[k - 1].top[0], ends[k].top[2] - ends[k - 1].top[2]));
            for (let k = 0; k + 1 < rows.length; k++) {
                const p = ends[k], q = ends[k + 1];
                // (a face where either end needs one: a bank's foot beside a face's would leave a hole)
                const out = p.kind === 'wall' || q.kind === 'wall' ? wall : bank;
                const pf = out === wall && p.kind !== 'wall' ? [p.top[0], Math.min(p.foot[1], q.foot[1]), p.top[2]] : p.foot;
                const qf = out === wall && q.kind !== 'wall' ? [q.top[0], Math.min(p.foot[1], q.foot[1]), q.top[2]] : q.foot;
                if (out === bank) {
                    out.push(...p.top, ...q.top, ...qf, ...p.top, ...qf, ...pf);
                    bankDown.push(0, 0, 1, 0, 1, 1);
                    continue;
                }
                // (as a box: what a bike on the land below it rides into, AccessWorld.solidAt)
                const high = Math.max(p.top[1] - pf[1], q.top[1] - qf[1]) - WorldAccess.BANK_INTO_M, dx = q.top[0] - p.top[0], dz = q.top[2] - p.top[2], run = Math.hypot(dx, dz);
                if (high >= WorldAccess.WALL_SOLID_M && run > 0.05) solids.push({ x: p.top[0] + dx / 2, z: p.top[2] + dz / 2, heading: Math.atan2(dx, dz), along: run, across: 0.2, top: Math.min(p.top[1], q.top[1]) - 0.3, foot: Math.min(pf[1], qf[1]) - 1, label: 'wall' });
                // (wound to face out of the way, or the stone is lit from its back)
                const a = { at: p.top, u: along[k], h: rows[k].heading }, b = { at: q.top, u: along[k + 1], h: rows[k + 1].heading }, c = { ...b, at: qf }, d = { ...a, at: pf };
                for (const v of sign > 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) {
                    out.push(...v.at);
                    wallFace.push(v.u, sign * Math.cos(v.h), -sign * Math.sin(v.h));
                }
            }
        }
        return { bank, wall, bankDown, wallFace, solids };
    }

    // The faces of the ways (`walls`: what bank gives of each) as dry-stone walls, in the road works' stone
    // (RoadMesh.stoneMaterial): its courses run along the face's own metres (`wallFace`) and its light is the face's. In the
    // land's material a face 8 m high was a bare upright strip of streaks (km 2.7 of leg 4)
    static wallGeometry(walls) {
        const geometry = AccessWorld.bankGeometry(walls.map(w => w.wall));
        if (!geometry) return null;
        const stone = RoadMesh.COLORS.stone.map(v => Math.pow(v, 2.2)), colours = geometry.attributes.color.array, normals = geometry.attributes.normal.array;
        const face = new Float32Array(colours.length / 3 * 2);
        let v = 0;
        for (const { wallFace } of walls) for (let k = 0; k < wallFace.length; k += 3, v++) {
            face.set([wallFace[k], 1], v * 2);
            normals.set([wallFace[k + 1], 0, wallFace[k + 2]], v * 3);
            colours.set(stone, v * 3);
        }
        geometry.setAttribute('wallFace', new THREE.BufferAttribute(face, 2));
        return geometry;
    }

    // `downs`: for each vertex of `banks`, 0 at a bank's top and 1 at its foot (none: a face, all one colour);
    // `shade(x, z, down)`: its linear colour (none: BANK_LINEAR)
    static bankGeometry(banks, downs = null, shade = null, landAt = null) {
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
        // (lit as the land it lies on, by the land's own normal: straight up, a bank on a slope in the shade was sunlit;
        // a face, with no land given, up; and a uv for the land's detail, which
        // the apron's material reads)
        const normals = new Float32Array(count), uvs = new Float32Array((count / 3) * 2), m = RoadSurface.ASPHALT_M;
        const n = [0, 1, 0];
        for (let k = 0; k < count; k += 3) { if (landAt) AccessWorld.landNormal(landAt, positions[k], positions[k + 2], n); normals.set(n, k); uvs[(k / 3) * 2] = positions[k] / m; uvs[(k / 3) * 2 + 1] = positions[k + 2] / m; }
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
        const late = this.missed !== null && this.missed !== this.held();
        if ((moved || late) && !this.building) this.missed = null;
        if ((moved || late) && !this.building) this.building = { at: { x: position.x, z: position.z }, steps: this.buildSteps(position.x, position.z) };
        if (!this.building) return;
        const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
        const until = now() + budgetMs;
        for (;;) {
            const r = this.building.steps.next();
            if (r.done) { this.swap(r.value, this.building.at); this.building = null; break; }
            if (now() > until) break;
        }
    }

    // The wall under a way at (x, z), within `margin` of its face, for wheels at height `y`: a bike on the way is over its
    // top, one on the land below rides into it
    solidAt(x, z, margin = 0, y = -Infinity) {
        for (const w of this.solids || []) {
            const ox = x - w.x, oz = z - w.z, reach = w.along / 2 + margin + 0.2;
            if (ox > reach || ox < -reach || oz > reach || oz < -reach || y >= w.top || (y !== -Infinity && y < w.foot)) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(ox * cos - oz * sin) <= w.across / 2 + margin && Math.abs(ox * sin + oz * cos) <= w.along / 2 + margin) return w;
        }
        return null;
    }

    // Builds the ribbons round (x, z) at once (a probe, a test, the first frame)
    settle(position) {
        this.building = null;
        this.swap(this.build(position.x, position.z), { x: position.x, z: position.z });
    }

    swap(built, at) {
        // (the paths lie flat, a pixel or two wide where the furthest come in 540 m off: the banks and the walls fade)
        if (this.mesh) { this.group.remove(this.mesh); this.mesh.geometry.dispose(); }
        const old = [this.bankMesh, this.wallMesh];
        this.mesh = this.bankMesh = this.wallMesh = null;
        this.builtAt = at;
        this.solids = built.solids || [];
        this.meshTriangles = built.triangles + (built.bank ? built.bank.attributes.position.count / 3 : 0) + (built.wall ? built.wall.attributes.position.count / 3 : 0);
        if (built.wall) {
            this.wallMesh = RoadMesh.mesh(built.wall, 'access-walls', RoadMesh.stoneMaterial());
            this.wallMesh.userData.world = 'access';
            this.group.add(this.wallMesh);
        }
        if (built.bank) {
            this.bankMesh = RoadMesh.mesh(built.bank, 'access-banks', AccessWorld.sideMaterial());
            this.bankMesh.userData.world = 'access';
            this.group.add(this.bankMesh);
        }
        ModelFade.exchange(this.group, old, [this.bankMesh, this.wallMesh]);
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
