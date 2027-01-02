// Streams: the brooks, rivers and waterfalls beside the ride, drawn as running water. Their lines come from the map
// (assets/streams/<folder>.json, written by tools/streams/extract.mjs); the height comes from the drawn land. The rules
// are in .agent/system/graphics.md, "The streams and the falls".
//
//   ribbon    one mesh for each tile a stream crosses: a strip laid on the land, the water in its middle and a wet
//             stony bank each side. The water's width comes from the kilometres of stream above it (widthOf), or from
//             the bed the map draws for a river (bed)
//   milk      water off a glacier is pale and thick with ground rock, as the Rhone at Gletsch is; clear streams thin it
//   flow      each row carries the time the water takes to reach it from the stream's head (`travel`). The pattern is
//             read at travel less the clock, so it runs down the hill, faster and drawn out longer where it is steep
//   foam      white grows with the slope: a clear brook on the flat, a white one on a hillside, a curtain at a fall
//   far off   a strip thinner than a pixel is widened to one and let through by as much, so a stream across the
//             valley is a steady thin line and does not flicker
//   season    late summer: a brook with little stream above it is dry and is not drawn (lateSummer), its bed kept clear
//   sunk      the land has no bed for a brook (a node every 8 m), so the shader looks one up: the eye's ray goes on below
//             the land to the water, and meets the far bank's earth where it leaves the bed (sunk)
//   mist      soft puffs at the foot of the falls (High)
//
// The effect row 'streams' (js/effects.js) chooses the level. The physics never reads any of it.
class Streams {
    // Metres of water across for the kilometres of stream above (a brook of 1 km is 1 m, the Aare below Guttannen 15 m)
    static widthOf(km) { return Math.min(16, Math.max(0.7, 0.95 * Math.sqrt(Math.max(0, km)))); }
    // The widest a mapped bed is drawn (m), the share of it that is water in late summer, and how far along the river
    // its width is evened out (rows each way)
    static get BED() { return { mostM: 24, wet: 0.8, rows: 3 }; }
    // Late summer: the kilometres of stream above a point that keep water in it, and in a stream with a mapped fall
    static get LATE_KM() { return [3, 1.5]; }
    // The rows' spacing along the water (m), and where it goes under a road
    static get EDGE_ROW_M() { return 0.75; }
    static get ROW_M() { return 6; }
    // The slope is read over this much of the stream (m), so one mapped point off its place makes no fall
    static get SLOPE_M() { return 9; }
    // The strip over the land (m), and over it at a fall, where the water stands off the rock
    static get LIFT_M() { return 0.06; }
    static get FALL_LIFT_M() { return 0.5; }
    // A high fall comes away from its rock and spreads into a veil: from this slope on it stands off the face (m), and a
    // drop of fromM or more widens it by `share` of the metres fallen, mostM at most (the Staubbach, 300 m, lay inside its
    // cliff as a thread)
    static get VEIL() { return { slope: [1.2, 2.5], offM: 2, mostOffM: 16, reachM: 6, rows: 5, fromM: 40, share: 0.05, mostM: 9 }; }
    // The most a strip leans across itself (rise over run)
    static get TILT() { return 1.2; }
    static veilOf(slope) { const [a, b] = Streams.VEIL.slope, t = Math.min(1, Math.max(0, (slope - a) / (b - a))); return t * t * (3 - 2 * t); }
    // The water goes under a road: it fades out over this from the road's edge (m). A deck this far over it is a bridge
    static get ROAD_M() { return [0.3, 1.8]; }
    static get DECK_M() { return 2; }
    // Falls of this much and more throw mist
    static get MIST_DROP_M() { return 8; }
    static get MIST_WIDTH_M() { return 2; }
    static get MIST_PUFFS() { return 36; }
    static get BUILDS_PER_FRAME() { return 1; }

    static get LOOK() {
        return {
            // clear mountain water over stones, its depths, foam, and the wet stones of the bank (sRGB)
            shallow: [0.285, 0.295, 0.25], deep: [0.15, 0.215, 0.195], foam: [0.76, 0.80, 0.80], bank: [0.29, 0.28, 0.26],
            // a glacier's water, and the pale gravel it leaves
            milk: [0.47, 0.545, 0.54], gravel: [0.47, 0.46, 0.43],
            // a cut bank: the turf at its lip and the earth under it
            turf: [0.25, 0.25, 0.12], earth: [0.27, 0.22, 0.16]
        };
    }

    // How white the water is, and how fast it runs (m/s), for its slope (fall over run)
    // (a cascade of 33 degrees is white from side to side, as those beside the Furka road are; a brook of 6 degrees is not)
    static whiteOf(slope) { return Math.min(1, Math.pow(Math.max(0, (Math.sqrt(Math.max(0, slope)) - 0.05) / 0.8), 1.3)); }
    // White for each row of a run: what its own slope breaks, and the foam carried down from the rapid above, which is
    // e times less after FOAM_M (it ended in a line across the river where the slope did)
    static get FOAM_M() { return 22; }
    static whites(run) {
        const held = Streams.whiteRows || (Streams.whiteRows = new WeakMap());
        if (held.has(run)) return held.get(run);
        const out = new Float32Array(run.n);
        for (let i = 0; i < run.n; i++) {
            const own = Streams.whiteOf(run.slope[i]), step = i ? Math.hypot(run.x[i] - run.x[i - 1], run.z[i] - run.z[i - 1]) : 0;
            out[i] = i ? Math.max(own, Math.min(0.5, out[i - 1]) * Math.exp(-step / Streams.FOAM_M)) : own;
        }
        held.set(run, out);
        return out;
    }
    // A cascade spreads over the rock as it breaks: the metres it is wider by, half its width on the flat and 2 m at most
    static spreadOf(slope, width) { const t = Math.min(1, Math.max(0, (slope - 0.38) / 0.22)); return Math.max(0, Math.min(2, 16 - width, width / 2)) * t * t * (3 - 2 * t); }
    static speedOf(slope, width) { return Math.min(10, 0.6 + 5.2 * Math.sqrt(Math.max(0, slope)) + 0.09 * width); }

    static get LEVELS() { return { off: null, low: { mist: false }, high: { mist: true } }; }

    static fileOf(base) { return `assets/streams/${base.replace(/\/$/, '').replace(/^worlds\//, '')}.json`; }

    // The file read into rows every ROW_M or less: each run { n, x, z, y, sx, sz (across the water), width, slope,
    // travel, fall }, the last a 1 inside a span the map calls a waterfall
    static decode(json) {
        return json.runs.map((run, id) => {
            const count = run.p.length / 3, px = [], pz = [], py = [];
            let x = 0, z = 0, y = 0;
            for (let i = 0; i < count; i++) {
                x += run.p[i * 3]; z += run.p[i * 3 + 1]; y += run.p[i * 3 + 2];
                px.push(x / 10); pz.push(z / 10); py.push(y / 10);
            }
            const rows = { x: [], z: [], y: [], fall: [], along: [], bed: [], milk: [] };
            let along = 0;
            const bedOf = k => (run.bed ? Math.min(Streams.BED.mostM, run.bed[k] / 10) * Streams.BED.wet : 0), milkAt = k => (run.milk || []).reduce((share, [from, value]) => (k >= from ? value : share), 0);
            const falls = k => run.falls.some(([a, b]) => k >= a && k < b);
            for (let i = 0; i < count; i++) {
                const last = i === count - 1;
                const run3 = last ? 0 : Math.hypot(px[i + 1] - px[i], py[i + 1] - py[i], pz[i + 1] - pz[i]);
                const parts = last ? 1 : Math.max(1, Math.ceil(run3 / Streams.ROW_M));
                for (let q = 0; q < parts; q++) {
                    const t = q / parts;
                    rows.x.push(last ? px[i] : px[i] + (px[i + 1] - px[i]) * t);
                    rows.z.push(last ? pz[i] : pz[i] + (pz[i + 1] - pz[i]) * t);
                    rows.y.push(last ? py[i] : py[i] + (py[i + 1] - py[i]) * t);
                    rows.fall.push(!last && falls(i) || (last && falls(i - 1)) ? 1 : 0);
                    rows.along.push(along + run3 * t);
                    rows.milk.push(milkAt(i));
                    rows.bed.push(bedOf(i) + (bedOf(last ? i : i + 1) - bedOf(i)) * t);
                }
                along += run3;
            }
            // The map's corners rounded: water turns in a curve
            for (let pass = 0; pass < 3; pass++) for (const line of [rows.x, rows.z]) {
                const was = line.slice();
                for (let i = 1; i + 1 < line.length; i++) line[i] = (was[i - 1] + 2 * was[i] + was[i + 1]) / 4;
            }
            // (`under`: spans of rows where the water runs under a road, a way or a house's ground: tools/streams/channels.mjs)
            const n = rows.x.length, hidden = new Uint8Array(n);
            for (const [a, b] of run.under || []) hidden.fill(1, a, b + 1);
            const out = { id, of: id, from: 0, under: hidden, n, x: rows.x, z: rows.z, y: rows.y, fall: rows.fall, sx: new Float32Array(n), sz: new Float32Array(n), width: new Float32Array(n), slope: new Float32Array(n), travel: new Float32Array(n), km: new Float32Array(n), milk: new Float32Array(n) };
            for (let i = 0; i < n; i++) {
                const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
                const dx = rows.x[b] - rows.x[a], dz = rows.z[b] - rows.z[a], l = Math.hypot(dx, dz) || 1;
                out.sx[i] = -dz / l; out.sz[i] = dx / l;
                let lo = i, hi = i;
                while (lo > 0 && rows.along[i] - rows.along[lo] < Streams.SLOPE_M / 2) lo--;
                while (hi < n - 1 && rows.along[hi] - rows.along[i] < Streams.SLOPE_M / 2) hi++;
                let flat = 0;
                for (let k = lo; k < hi; k++) flat += Math.hypot(rows.x[k + 1] - rows.x[k], rows.z[k + 1] - rows.z[k]);
                out.slope[i] = Math.max(0, rows.y[lo] - rows.y[hi]) / Math.max(1, flat);
                if (rows.fall[i]) out.slope[i] = Math.max(1.8, out.slope[i]);
                out.km[i] = run.up[0] + (run.up[1] - run.up[0]) * (along ? rows.along[i] / along : 0);
                out.milk[i] = rows.milk[i];
                out.width[i] = Streams.widthOf(out.km[i]);
                if (run.bed) {
                    let sum = 0, count = 0;
                    for (let k = Math.max(0, i - Streams.BED.rows); k <= Math.min(n - 1, i + Streams.BED.rows); k++) { sum += rows.bed[k]; count++; }
                    out.width[i] = Math.max(out.width[i], sum / count);
                }
                if (out.km[i] >= Streams.LATE_KM[0]) out.width[i] += Streams.spreadOf(out.slope[i], out.width[i]);
                if (i) out.travel[i] = out.travel[i - 1] + (rows.along[i] - rows.along[i - 1]) * 2 / (Streams.speedOf(out.slope[i - 1], out.width[i - 1]) + Streams.speedOf(out.slope[i], out.width[i]));
            }
            Streams.spread(out);
            return out;
        });
    }

    // The land laid to the streams' beds, on a height tile as it is decoded (WorldData.reshape): the nodes that
    // tools/streams/channels.mjs moved so that no water runs uphill. Returns the nodes moved
    static channel(land, tile) {
        const moves = land[`${tile.tx},${tile.tz}`];
        if (!moves) return 0;
        for (let i = 0, k = 0; i < moves.k.length; i++) { k += moves.k[i]; tile.heights[k] = moves.h[i] / 100; }
        return moves.k.length;
    }

    // A fall's height at row k: the straight drop from its mapped lip to its foot, or the land where that stands higher.
    // (Read off the land alone, the Staubbach fell 60 m in the cliff's top and ran down the scree for the rest)
    // It starts no higher than the land drawn at its lip (`land`)
    static fallY(run, k, h, land) {
        if (h === null) return run.y[k];
        const veil = Streams.veilOf(run.slope[k]);
        if (veil === 0 || run.y[k] <= h) return h;
        let lip = k;
        while (lip > 0 && run.slope[lip - 1] >= Streams.VEIL.slope[0]) lip--;
        const top = land(run.x[lip], run.z[lip]);
        return h + Math.max(0, Math.min(run.y[k], top === null ? h : top) - h) * veil;
    }

    // Where a row of a fall hangs: { sx, sz } across the cliff and { fx, fz } out from it (the rock's own way of looking,
    // evened over the rows round it, not the mapped line's: the line comes down askew, and one half of the water was in
    // the rock), and `off`, how far out the rock no longer hides any of it (m)
    static hang(run, i, land) {
        const V = Streams.VEIL, r = V.reachM, lookAt = k => {
            const x = run.x[k], z = run.z[k], a = land(x + r, z), b = land(x - r, z), c = land(x, z + r), d = land(x, z - r);
            return a === null || b === null || c === null || d === null ? [0, 0] : [b - a, d - c];
        };
        const lo = Math.max(0, i - V.rows), hi = Math.min(run.n - 1, i + V.rows);
        let fx = 0, fz = 0;
        for (let k = lo; k <= hi; k++) if (run.slope[k] >= V.slope[0]) { const [x, z] = lookAt(k); fx += x; fz += z; }
        const l = Math.hypot(fx, fz);
        if (l < 1) { fx = run.sz[i]; fz = -run.sx[i]; } else { fx /= l; fz /= l; }
        const sx = -fz, sz = fx, clear = k => {
            const half = run.width[k] / 2, y = Streams.fallY(run, k, land(run.x[k], run.z[k]), land);
            for (let off = V.offM; off < V.mostOffM; off += 1.5) {
                if ([-half, 0, half].every(side => { const h = land(run.x[k] + fx * (off - 1.5) + sx * side, run.z[k] + fz * (off - 1.5) + sz * side); return h === null || h < y + 0.5; })) return off;
            }
            return V.mostOffM;
        };
        let sum = 0, count = 0;
        for (let k = lo; k <= hi; k++) if (run.slope[k] >= V.slope[0]) { sum += clear(k); count++; }
        return { fx, fz, sx, sz, off: count ? Math.max(sum / count, clear(i)) : V.offM };
    }

    // The veil of each high fall of a run
    static spread(run) {
        const V = Streams.VEIL;
        for (let i = 0; i < run.n; i++) {
            if (run.slope[i] < V.slope[0]) continue;
            let end = i;
            while (end + 1 < run.n && run.slope[end + 1] >= V.slope[0]) end++;
            // (a dry one has none)
            const least = Streams.LATE_KM[run.fall.some(f => f) ? 1 : 0];
            if (run.y[i] - run.y[end] >= V.fromM && run.km[end] >= least) for (let k = i; k <= end; k++) run.width[k] += Math.min(V.mostM, V.share * (run.y[i] - run.y[k]));
            i = end;
        }
    }

    // The runs that hold water in late summer, each from where enough stream has come together
    static lateSummer(runs) {
        const out = [];
        for (const run of runs) {
            const least = Streams.LATE_KM[run.fall.some(f => f) ? 1 : 0];
            let from = 0;
            while (from < run.n && run.km[from] < least) from++;
            if (run.n - from < 3) continue;
            const kept = { ...run, id: out.length, from, n: run.n - from };
            for (const key of ['x', 'z', 'y', 'fall', 'sx', 'sz', 'width', 'slope', 'travel', 'km', 'milk', 'under']) kept[key] = run[key].slice(from);
            out.push(kept);
        }
        return Streams.join(out);
    }

    // A brook ends in the water of the wider one it runs into: its banks lay across the river to the river's middle.
    // Its last rows go, and the last left is moved well into the river's water. `into` says which run it joins, and where:
    // the strip fades out from the river's edge on and takes the river's colour before it (MEET). Cut off in a line at
    // the edge, a clear brook met a glacier's river like two sheets of paper
    static join(runs) {
        const held = { runs, hash: Streams.hashOf(runs) };
        for (const run of runs) {
            const inside = (i, place) => Streams.wider(held, run, i, place, true);
            let last = run.n - 1;
            const into = inside(last);
            if (!into) continue;
            while (last > 2 && inside(last - 1)) last--;
            if (last <= 2) continue;
            let lo = 0, hi = 1;
            const a = last - 1, at = t => ({ x: run.x[a] + (run.x[last] - run.x[a]) * t, z: run.z[a] + (run.z[last] - run.z[a]) * t });
            for (let k = 0; k < 6; k++) { const t = (lo + hi) / 2; if (inside(a, at(t))) hi = t; else lo = t; }
            const end = at(hi), y = run.y[a] + (run.y[last] - run.y[a]) * hi, travel = run.travel[a] + (run.travel[last] - run.travel[a]) * hi;
            run.x[last] = end.x; run.z[last] = end.z; run.y[last] = y; run.travel[last] = travel;
            run.n = last + 1;
            run.into = into;
            for (const key of ['x', 'z', 'y', 'fall', 'sx', 'sz', 'width', 'slope', 'travel', 'km', 'milk', 'under']) run[key] = run[key].slice(0, run.n);
        }
        return runs;
    }

    //   IN     a brook's strip goes on to this share of the river's width from its middle
    //   EDGE   the river's water begins at about this share of its width from its middle
    //   FADE_M the strip is gone this far past that edge
    //   MILK_M the brook's own colour gives way to the river's over this length before it
    static get MEET() { return { in: 0.14, edge: 0.42, fadeM: 4.5, milkM: 30, rows: 14 }; }
    // How the point (x, z) of a brook's strip meets the river it runs into: { cover (1 of its own strip, 0 the river's
    // alone), milk (the least its water has of the river's) }
    static meet(runs, run, x, z) {
        const M = Streams.MEET, other = runs[run.into.run], from = Math.max(0, run.into.row - M.rows), to = Math.min(other.n - 1, run.into.row + M.rows);
        let best = Infinity, at = from;
        for (let j = from; j < to; j++) {
            const dx = other.x[j + 1] - other.x[j], dz = other.z[j + 1] - other.z[j], l = dx * dx + dz * dz;
            const t = l ? Math.max(0, Math.min(1, ((x - other.x[j]) * dx + (z - other.z[j]) * dz) / l)) : 0, d = Math.hypot(other.x[j] + dx * t - x, other.z[j] + dz * t - z);
            if (d < best) { best = d; at = j; }
        }
        const wide = other.width[at], past = wide * M.edge - best, ease = t => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
        return { cover: 1 - ease(past / Math.min(M.fadeM, wide * (M.edge - M.in))), milk: (other.milk ? other.milk[at] : 0) * ease(1 + past / M.milkM) };
    }

    // Whether row `i` of a run (or `place` on it) is in the water of another run wider than it there: { run, row } of
    // that one, or null
    static wider({ runs, hash }, run, i, place = { x: run.x[i], z: run.z[i] }, mouth = false) {
        const cell = Streams.HASH_M, list = hash.get(Math.floor(place.x / cell) * 65536 + Math.floor(place.z / cell)) || [];
        for (let k = 0; k < list.length; k += 2) {
            const other = runs[list[k]], j = list[k + 1];
            if (other === run || j + 1 >= other.n) continue;
            // (at its mouth a brook spreads as wide as the river: what flows on past the place is the river there)
            const on = mouth && j > 2 && j + 4 < other.n && other.width[j] > run.width[i] * 0.5;
            if (!on && other.width[j] <= run.width[i]) continue;
            const dx = other.x[j + 1] - other.x[j], dz = other.z[j + 1] - other.z[j], l = dx * dx + dz * dz;
            const t = l ? Math.max(0, Math.min(1, ((place.x - other.x[j]) * dx + (place.z - other.z[j]) * dz) / l)) : 0;
            if (Math.hypot(other.x[j] + dx * t - place.x, other.z[j] + dz * t - place.z) < other.width[j] * Streams.MEET.in) return { run: list[k], row: j };
        }
        return null;
    }

    // The spans of rows each tile holds, by its key: [run, first row, last row] (a pair of rows is the tile's that holds
    // the middle between them)
    static byTile(runs) {
        const tiles = new Map(), m = WorldData.TILE_M;
        runs.forEach((run, r) => {
            let key = null, span = null;
            for (let i = 0; i + 1 < run.n; i++) {
                const k = `${Math.floor((run.x[i] + run.x[i + 1]) / 2 / m)},${Math.floor((run.z[i] + run.z[i + 1]) / 2 / m)}`;
                if (k !== key) {
                    key = k;
                    span = [r, i, i + 1];
                    if (!tiles.has(k)) tiles.set(k, []);
                    tiles.get(k).push(span);
                } else span[2] = i + 1;
            }
        });
        // (the wider first: a brook's mouth is open through the river's bank)
        for (const spans of tiles.values()) spans.sort((a, b) => runs[b[0]].width[b[1]] - runs[a[0]].width[a[1]]);
        return tiles;
    }

    // Whether (x, z) is in the water of a stream, or within `more` metres of it: nothing grows or stands there. With
    // `least`, a stream narrower than that is not counted (one a walker steps over)
    static get HASH_M() { return 16; }
    static wet(streams, x, z, more = 0, least = 0) {
        if (!streams) return false;
        const cell = Streams.HASH_M, { runs, hash } = streams;
        for (let cx = Math.floor((x - more) / cell); cx <= Math.floor((x + more) / cell); cx++) {
            for (let cz = Math.floor((z - more) / cell); cz <= Math.floor((z + more) / cell); cz++) {
                const list = hash.get(cx * 65536 + cz);
                if (list) for (let k = 0; k < list.length; k += 2) {
                    const run = runs[list[k]], i = list[k + 1], dx = run.x[i + 1] - run.x[i], dz = run.z[i + 1] - run.z[i], l = dx * dx + dz * dz;
                    if (run.width[i] < least) continue;
                    const t = l ? Math.max(0, Math.min(1, ((x - run.x[i]) * dx + (z - run.z[i]) * dz) / l)) : 0;
                    if (Math.hypot(run.x[i] + dx * t - x, run.z[i] + dz * t - z) < run.width[i] / 2 + more) return true;
                }
            }
        }
        return false;
    }

    // How much (x, z) is the bank of a cascade, 0 to 1: a stream of CASCADE.widthM or more that falls this steeply has
    // washed the soil off its banks, and runs between bare slabs (js/world/roadside.js stands them; the falls under the
    // Furka)
    static get CASCADE() { return { slope: [0.38, 0.6], widthM: 1.8, bankM: [5, 11] }; }
    static cascade(streams, x, z) {
        if (!streams) return 0;
        const cell = Streams.HASH_M, { runs, hash } = streams, C = Streams.CASCADE, more = C.bankM[1];
        const ease = (v, [a, b]) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
        let most = 0;
        for (let cx = Math.floor((x - more) / cell); cx <= Math.floor((x + more) / cell); cx++) {
            for (let cz = Math.floor((z - more) / cell); cz <= Math.floor((z + more) / cell); cz++) {
                const list = hash.get(cx * 65536 + cz);
                if (list) for (let k = 0; k < list.length; k += 2) {
                    const run = runs[list[k]], i = list[k + 1];
                    if (run.width[i] < C.widthM || Math.max(run.slope[i], run.slope[i + 1]) <= C.slope[0]) continue;
                    const dx = run.x[i + 1] - run.x[i], dz = run.z[i + 1] - run.z[i], l = dx * dx + dz * dz;
                    const t = l ? Math.max(0, Math.min(1, ((x - run.x[i]) * dx + (z - run.z[i]) * dz) / l)) : 0;
                    const off = Math.hypot(run.x[i] + dx * t - x, run.z[i] + dz * t - z) - run.width[i] / 2;
                    most = Math.max(most, (1 - ease(off, C.bankM)) * ease(run.slope[i] + (run.slope[i + 1] - run.slope[i]) * t, C.slope));
                }
            }
        }
        return most;
    }

    static hashOf(runs) {
        const hash = new Map(), cell = Streams.HASH_M;
        runs.forEach((run, r) => {
            for (let i = 0; i + 1 < run.n; i++) {
                const half = run.width[i] / 2;
                for (let cx = Math.floor((Math.min(run.x[i], run.x[i + 1]) - half) / cell); cx <= Math.floor((Math.max(run.x[i], run.x[i + 1]) + half) / cell); cx++) {
                    for (let cz = Math.floor((Math.min(run.z[i], run.z[i + 1]) - half) / cell); cz <= Math.floor((Math.max(run.z[i], run.z[i + 1]) + half) / cell); cz++) {
                        const key = cx * 65536 + cz, list = hash.get(key);
                        if (list) list.push(r, i); else hash.set(key, [r, i]);
                    }
                }
            }
        });
        return hash;
    }

    // The falls that throw mist: { x, y, z, drop, width } at the foot of each mapped fall of MIST_DROP_M or
    // more, and of a run as steep where the stream is over MIST_WIDTH_M
    static feet(runs) {
        const out = [];
        for (const run of runs) {
            let from = -1, mapped = false;
            for (let i = 0; i <= run.n; i++) {
                const falling = i < run.n && run.slope[i] >= 1.2;
                if (falling && from < 0) { from = i; mapped = false; }
                if (falling && run.fall[i]) mapped = true;
                if (falling || from < 0) continue;
                const drop = run.y[from] - run.y[i - 1];
                if (drop >= Streams.MIST_DROP_M && (mapped || run.width[i - 1] >= Streams.MIST_WIDTH_M)) out.push({ x: run.x[i - 1], y: run.y[i - 1], z: run.z[i - 1], drop, width: run.width[i - 1] });
                from = -1;
            }
        }
        return out;
    }

    // Raises a river's surface over what of the land still comes up through its triangles (the Reuss in the Schoellenen: the
    // rows are 6 m apart and the land's own corners lie between them). The land at the river's sides is its bank and stays
    // over it: read out to `mid` of the half width. A place more than `mostM` under the land is a bank or a rock and stays
    static get CLEAR() { return { mid: 0.8, mostM: 1.6, passes: 6, stepM: 2 }; }
    static clearLand(positions, flow, index, from, land) {
        const K = Streams.CLEAR, P = positions;
        // (the places first, once: a triangle's corners, its weights there and the land; plain numbers, as it runs in a frame)
        const at = [], tall = [];
        for (let t = from; t < index.length; t += 3) {
            const a = index[t], b = index[t + 1], c = index[t + 2], ax = P[a * 3], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cx = P[c * 3], cz = P[c * 3 + 2];
            const fa = flow[a * 4 + 1], fb = flow[b * 4 + 1], fc = flow[c * 4 + 1], half = K.mid * Math.min(flow[a * 4 + 2], flow[b * 4 + 2], flow[c * 4 + 2]);
            const long = Math.max(Math.hypot(ax - bx, az - bz), Math.hypot(bx - cx, bz - cz), Math.hypot(cx - ax, cz - az)), n = Math.min(4, Math.max(2, Math.ceil(long / K.stepM)));
            for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
                const u = i / n, v = j / n, w = 1 - u - v;
                // (an edge two triangles share is read by the first of them)
                if ((u === 0 || v === 0) && (t - from) % 6 === 3) continue;
                if (Math.abs(u * fa + v * fb + w * fc) > half) continue;
                const y = land(u * ax + v * bx + w * cx, u * az + v * bz + w * cz);
                if (y === null) continue;
                at.push(a, b, c);
                tall.push(u, v, w, y + Streams.LIFT_M / 2);
            }
        }
        for (let pass = 0, raised = true; raised && pass < K.passes; pass++) {
            raised = false;
            for (let k = 0, q = 0; k < at.length; k += 3, q += 4) {
                const a = at[k] * 3 + 1, b = at[k + 1] * 3 + 1, c = at[k + 2] * 3 + 1, u = tall[q], v = tall[q + 1], w = tall[q + 2];
                const over = tall[q + 3] - (u * P[a] + v * P[b] + w * P[c]);
                if (over <= 0.005 || over > K.mostM) continue;
                const by = over / (u * u + v * v + w * w);
                P[a] += by * u; P[b] += by * v; P[c] += by * w;
                raised = true;
            }
        }
    }

    // One tile's strip as plain arrays (no THREE), or null. `land(x, z)` is the drawn land's height there (or null) and
    // `open(x, z, y)` how much of the water shows beside a road (0 to 1). Positions are the tile's own metres.
    // `milk` is the share of the water that came off a glacier. `flow` is [travel, metres across, half the water's width, white], `strip` [across x, across z (a unit long), half the strip, cover]
    static strip(tx, tz, spans, runs, land, open) {
        const positions = [], normals = [], flow = [], strip = [], milk = [], index = [], m = WorldData.TILE_M, ox = tx * m, oz = tz * m;
        for (const [r, first, last] of spans) {
            const run = runs[r];
            // (a river's strip takes the land's shape across it in four or six parts, a brook's in two)
            let most = 0;
            for (let i = first; i <= last; i++) most = Math.max(most, run.width[i]);
            const parts = most > 12 ? 6 : most > 4 ? 4 : 2;
            let before = -1, shown = 0;
            const started = index.length;
            // (a row every few metres faded the water out over the whole of one beside a road: there the rows are close)
            const dry = i => (run.under ? 1 - run.under[i] : 1), places = [], shows = i => Math.min(dry(i), open(run.x[i], run.z[i], run.y[i]));
            for (let i = first; i <= last; i++) {
                places.push(i);
                if (i === last) break;
                const long = Math.hypot(run.x[i + 1] - run.x[i], run.z[i + 1] - run.z[i]), a = shows(i), b = shows(i + 1);
                const meets = run.into && run.n - 1 - i <= 6;
                if (!meets && a === b && (a === 0 || open((run.x[i] + run.x[i + 1]) / 2, (run.z[i] + run.z[i + 1]) / 2, (run.y[i] + run.y[i + 1]) / 2) === a)) continue;
                const count = Math.ceil(long / Streams.EDGE_ROW_M);
                for (let q = 1; q < count; q++) places.push(i + q / count);
            }
            for (const place of places) {
                const i = Math.min(run.n - 1, Math.floor(place)), part = place - i, whole = part === 0;
                const of = line => (whole ? line[i] : line[i] + (line[i + 1] - line[i]) * part);
                const x = of(run.x), z = of(run.z), half = of(run.width) / 2, wide = half * 1.35 + 0.5;
                let sx = of(run.sx), sz = of(run.sz);
                const slope = of(run.slope), white = of(Streams.whites(run)), at = land(x, z), rise = k => { const h = land(run.x[k], run.z[k]); return h === null ? 0 : Streams.fallY(run, k, h, land) - h; };
                const y = at === null ? of(run.y) : slope >= Streams.VEIL.slope[0] ? at + (whole ? rise(i) : rise(i) + (rise(i + 1) - rise(i)) * part) : at;
                // The stream's two ends taper: it rises out of the ground, and runs into a lake or a bigger water
                const taper = Math.min(1, (place + 0.35) / 2) * (run.under ? 1 - of(run.under) : 1) * (run.veiled ? 1 - of(run.veiled) : 1);
                // Over the land, and over the rise of the land between this row and the next: a chord cuts a hump
                let hump = 0;
                const veil = Streams.veilOf(slope), hang = veil > 0 ? Streams.hang(run, i, land) : null, off = hang ? hang.off * veil : 0;
                for (const j of whole ? [i - 1, i + 1] : [i, i + 1]) {
                    if (at === null || j < 0 || j >= run.n) continue;
                    const there = land(run.x[j], run.z[j]), mid = land((x + run.x[j]) / 2, (z + run.z[j]) / 2);
                    if (there !== null && mid !== null) hump = Math.max(hump, mid - (at + there) / 2);
                }
                const lift = Streams.LIFT_M + Math.min(1, hump) + Streams.FALL_LIFT_M * Math.max(0, white - 0.85) / 0.15;
                if (hang) {
                    const way = hang.sx * sx + hang.sz * sz < 0 ? -1 : 1, ax = sx + (hang.sx * way - sx) * veil, az = sz + (hang.sz * way - sz) * veil, l = Math.hypot(ax, az) || 1;
                    sx = ax / l; sz = az / l;
                }
                const nl = Math.hypot(1, slope), fx = hang ? hang.fx : sz, fz = hang ? hang.fz : -sx, base = positions.length / 3;
                // (read at each point across the water: a river beside a road, its middle well clear, lay over the tarmac)
                let row = 0;
                for (let c = 0; c <= parts; c++) {
                    const side = c * 2 / parts - 1, px = x + sx * wide * side, pz = z + sz * wide * side;
                    // (on a cliff the land a few metres to the side is far up or down it: a fall's two edges fall with its middle)
                    const found = side === 0 ? y : land(px, pz), tilt = Math.abs(wide * side) * Streams.TILT;
                    // (and a brook along a cliff's lip hung one side of its strip down the whole of it)
                    const h = found === null ? y : Math.min(y + tilt, Math.max(y - tilt, found + (y - found) * veil));
                    const meet = run.into ? Streams.meet(runs, run, px, pz) : null;
                    const cover = open(px, pz, h) * taper * (meet ? meet.cover : 1);
                    row = Math.max(row, cover);
                    positions.push(px - ox + fx * off, h + lift, pz - oz + fz * off);
                    normals.push(fx * slope / nl, 1 / nl, fz * slope / nl);
                    flow.push(of(run.travel), wide * side, half, white);
                    strip.push(sx, sz, wide, cover);
                    milk.push(Math.max(run.milk ? of(run.milk) : 0, meet ? meet.milk : 0));
                }
                // (a river is wide enough to have humps of its own across it: corners of the land came up through the Aare's
                // side. The two points either side of one go up by it)
                if (parts > 2 && row > 0) for (let c = 0; c <= parts; c++) {
                    for (const q of [c ? base + c - 1 : -1, before >= 0 ? before + c : -1]) {
                        if (q < 0) continue;
                        const k = (base + c) * 3, o = q * 3, ax = positions[k] - positions[o], az = positions[k + 2] - positions[o + 2];
                        if (ax * ax + az * az < 4) continue;
                        const mid = land(ox + positions[o] + ax / 2, oz + positions[o + 2] + az / 2);
                        const over = mid === null ? 0 : Math.min(1, mid + Streams.LIFT_M - (positions[k + 1] + positions[o + 1]) / 2);
                        if (over > 0) { positions[k + 1] += over; positions[o + 1] += over; }
                    }
                }
                if (before >= 0 && (row > 0 || shown > 0)) {
                    for (let c = 0; c < parts; c++) index.push(before + c, before + c + 1, base + c, before + c + 1, base + c + 1, base + c);
                }
                before = base; shown = row;
            }
            if (parts > 2) Streams.clearLand(positions, flow, index, started, (x, z) => land(ox + x, oz + z));
        }
        if (!index.length) return null;
        return { positions: new Float32Array(positions), normals: new Float32Array(normals), flow: new Float32Array(flow), strip: new Float32Array(strip), milk: new Float32Array(milk), index };
    }

    static get uniforms() {
        if (!Streams.shared) {
            const colour = c => new THREE.Color().setRGB(...c).convertSRGBToLinear(), L = Streams.LOOK;
            Streams.shared = {
                tWaves: { value: null }, tStreamNoise: { value: null }, uStreamTime: { value: 0 }, uStreamPixel: { value: 0.001 },
                uStreamShallow: { value: colour(L.shallow) }, uStreamDeep: { value: colour(L.deep) }, uStreamFoam: { value: colour(L.foam) }, uStreamBank: { value: colour(L.bank) }, uStreamTurf: { value: colour(L.turf) }, uStreamEarth: { value: colour(L.earth) }, uStreamMilk: { value: colour(L.milk) }, uStreamGravel: { value: colour(L.gravel) },
                uStreamFade: { value: new THREE.Vector2(1900, 2700) }
            };
        }
        return Streams.shared;
    }

    // The noise map: four fields of plain random values, one a texel, smooth between them. The same on every page
    static noiseField(n = 128, seed = 11) {
        let s = seed >>> 0;
        const out = new Uint8Array(n * n * 4);
        for (let k = 0; k < out.length; k++) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            out[k] = s >>> 24;
        }
        return out;
    }

    static noiseTexture() {
        if (!Streams.sharedNoise) {
            const n = 128, texture = new THREE.DataTexture(Streams.noiseField(n), n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
            texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
            texture.magFilter = THREE.LinearFilter;
            // (no smaller sizes: they average to one value, and the far water would be one repeated part again)
            texture.minFilter = THREE.LinearFilter;
            texture.generateMipmaps = false;
            texture.needsUpdate = true;
            Streams.sharedNoise = texture;
        }
        return Streams.sharedNoise;
    }

    static get SHADER() {
        return {
            vertex: `
attribute vec4 aFlow;
attribute vec4 aStrip;
attribute float aMilk;
uniform float uStreamPixel;
varying vec4 vFlow;
varying vec4 vStream;
varying vec4 vStreamAt;
varying vec3 vStreamEye;`,
            // vStreamEye: the eye from here, across the water and off the land, and the glacier's share. Widened to a pixel and a half across; vStream: the strip's half width as drawn, the share let through, the cover
            begin: `
{
    float streamFar = distance((modelMatrix * vec4(position, 1.0)).xyz, cameraPosition);
    float streamHalf = max(aStrip.z, streamFar * uStreamPixel * 0.75);
    transformed.xz += aStrip.xy * (aFlow.y / aStrip.z) * (streamHalf - aStrip.z);
    vStream = vec4(streamHalf / aStrip.z, streamFar, aStrip.w, aStrip.z);
    vFlow = aFlow;
    vec3 streamPlace = (modelMatrix * vec4(position, 1.0)).xyz;
    vStreamAt = vec4(streamPlace.xz, aStrip.xy);
    vStreamEye = vec3(dot(cameraPosition.xz - streamPlace.xz, aStrip.xy), dot(cameraPosition - streamPlace, normal), aMilk);
}`,
            // Drawn a little nearer the eye along its own line of sight: its place on the screen is the same, and the far
            // land, drawn in larger triangles, does not cut it
            project: `
{
    float streamPull = min(0.5, 0.004 + 0.010 * smoothstep(450.0, 900.0, vStream.y)) * smoothstep(4.0, 30.0, vStream.y);
    vec4 streamNear = projectionMatrix * vec4(mvPosition.xyz * (1.0 - streamPull), 1.0);
    gl_Position.z = streamNear.z / streamNear.w * gl_Position.w;
}`,
            fragment: `
uniform sampler2D tWaves;
uniform sampler2D tStreamNoise;
uniform float uStreamTime;
uniform vec3 uStreamShallow;
uniform vec3 uStreamDeep;
uniform vec3 uStreamFoam;
uniform vec3 uStreamBank;
uniform vec3 uStreamTurf;
uniform vec3 uStreamEarth;
uniform vec3 uStreamMilk;
uniform vec3 uStreamGravel;
uniform vec2 uStreamFade;
varying vec4 vFlow;
varying vec4 vStream;
varying vec4 vStreamAt;
varying vec3 vStreamEye;
float streamFoam;
float streamSteep;
// The wave picture repeats every few metres, and laid side by side its repeats showed as tiles. So the noise map, which
// does not repeat within a leg's stretch of river, says for each patch which part of the picture is read there:
// \`pick\` is that number, and a patch goes over to the next one's part where the two are most alike
vec4 streamAny(vec2 p, vec2 drift, float pick) {
    float n = floor(pick), f = fract(pick);
    vec4 one = texture2D(tWaves, p * (1.0 - 2.0 * mod(n, 2.0)) + drift * (1.0 - 2.0 * mod(n, 2.0)) + fract(vec2(n * 0.618, n * 0.383)));
    vec4 two = texture2D(tWaves, p * (2.0 * mod(n, 2.0) - 1.0) + drift * (2.0 * mod(n, 2.0) - 1.0) + fract(vec2(n * 0.618 + 0.618, n * 0.383 + 0.383)));
    // (a part read turned about has its slopes the other way round)
    if (mod(n, 2.0) > 0.5) one.rg = 1.0 - one.rg; else two.rg = 1.0 - two.rg;
    return mix(one, two, smoothstep(0.25, 0.75, f - 0.25 * (one.b - two.b)));
}
// The water's pattern at \`at\` (seconds of travel, metres across), torn up as it runs: each patch lives a short time,
// runs down only for that long and is made again elsewhere in the pattern. Two such lives half a life apart, each
// unseen when it is made again; \`own\` puts every place at its own moment of it, so the river does not pulse.
// \`lives\` is lives a second, whole over the 400 s the clock runs
vec4 streamSheet(vec2 at, vec2 scale, vec2 pace, float lives, float own, float pick) {
    float life = uStreamTime * lives + own, a = fract(life), b = fract(life + 0.5);
    float na = mod(floor(life), 400.0 * lives), nb = mod(floor(life + 0.5), 400.0 * lives) + 0.5, share = 1.0 - abs(1.0 - 2.0 * a);
    vec4 one = streamAny((at - pace * (a - 0.5) / lives) * scale, fract(vec2(na * 0.618, na * 0.383)), pick);
    vec4 two = streamAny((at - pace * (b - 0.5) / lives) * scale, fract(vec2(nb * 0.618, nb * 0.383)), pick + 3.0);
    // (two patterns laid over each other are flatter than one: the contrast is put back)
    return 0.5 + (mix(two, one, share) - 0.5) / sqrt(share * share + (1.0 - share) * (1.0 - share));
}`,
            colour: `
float streamAlpha;
float streamWater;
vec2 streamRipple;
{
    float halfW = vFlow.z, white = vFlow.w;
    // (patches of about 3 m; the map comes round again after 380 m)
    vec4 noise = texture2D(tStreamNoise, vStreamAt.xy / 380.0);
    float stones = streamAny(vStreamAt.xy * 0.23, vec2(0.0), noise.r * 9.0).b;
    float broad = texture2D(tWaves, vStreamAt.xy * 0.031).b;
    // Rapids: from a fall of about 7 in 100 the water breaks, and at 25 in 100 all of it does
    streamSteep = smoothstep(0.14, 0.46, white);
    float fall = smoothstep(0.86, 1.0, white), close = 1.0 - smoothstep(60.0, 220.0, vStream.y);
    // Sunk: the water lies this far below the land, and the eye's ray goes on to it across the bed. \`reach\` is where it
    // meets the water's level; past the bed's side it has met the far bank on its way down, \`down\` of the way
    float small = 1.0 - smoothstep(1.4, 3.5, halfW);
    float deep = min(0.6, 0.20 + 0.15 * halfW) * (0.75 + 0.6 * broad) * (1.0 - fall) * (1.0 - smoothstep(50.0, 160.0, vStream.y));
    float lip = halfW * (0.92 + 0.35 * (broad - 0.5)) + 0.22 + 0.24 * (stones - 0.5);
    float reach = vFlow.y - clamp(vStreamEye.x / max(vStreamEye.y, 0.05), -6.0, 6.0) * deep;
    float across = abs(reach), into = 1.0 - smoothstep(lip - 0.10, lip + 0.04, abs(vFlow.y));
    float down = clamp((lip - abs(vFlow.y)) / max(0.02, across - abs(vFlow.y)), 0.0, 1.0);
    // The way the water runs, on the ground: a quarter turn from the strip's own way across
    vec2 along = normalize(vec2(vStreamAt.w, -vStreamAt.z));
    // Slow eddies and a quick churn push the pattern about, and the middle runs faster than the banks: with two sheets
    // that slid down the bed as they were, the same light and dark patches rode the river from end to end. But they push
    // it far less than it runs: churned about as much as it ran, and made again every second and a half, the water moved
    // everywhere and ran nowhere (the owner, 2026-12-31: "movement but not direction")
    vec4 swirl = texture2D(tWaves, vStreamAt.xy * 0.057 + uStreamTime * vec2(0.0125, -0.0075));
    vec2 eddy = swirl.rg - 0.5;
    vec2 churn = texture2D(tWaves, vStreamAt.xy * 0.173 + uStreamTime * vec2(-0.0425, 0.0325)).rg - 0.5;
    float pace = (0.85 + 0.3 * broad) * (1.0 - 0.4 * min(1.0, across * across / (halfW * halfW))) + 0.35 * fall + 0.55 * streamSteep * (1.0 - fall);
    vec2 at = vec2(vFlow.x, reach) + (eddy * vec2(0.45, 0.35) + churn * vec2(0.07, 0.12)) * (1.0 - 0.7 * fall);
    // (each place is at nearly the same moment of its life as those about it: with several lives between one side of the
    // water and the other the pattern was folded into rings, and the rings moved as they liked. Which part of the
    // picture a place shows is \`pick\`'s to say)
    // (drawn out down the stream, three times as long as wide, as foam and ripples are in water that runs)
    vec4 one = streamSheet(at, vec2(0.19, 0.40), vec2(pace, 0.0), 0.3, broad * 0.5, noise.g * 9.0);
    // (the finer sheet is another part of the picture, turned a quarter, and runs a little faster than the first)
    vec4 two = streamSheet(at.yx * vec2(0.62, 1.0) + churn * 0.05, vec2(1.45, 0.38), vec2(0.0, pace * 1.2), 0.5, broad * 0.6 + 0.3, noise.b * 9.0);
    float run = clamp(one.b * 0.55 + two.b * 0.45, 0.0, 1.0);
    // Heaps and rafts of foam that run faster than the rest (what a rapid and a river far off are drawn by, below)
    float surge = streamSheet(vec2(vFlow.x, reach) + churn * vec2(0.3, 0.6) + eddy.yx * vec2(0.4, 0.9), vec2(0.15, 0.14), vec2(1.5 * pace + 0.2, 0.0), 0.25, broad * 0.4, noise.a * 9.0).b;
    // From afar the fine pattern is an even speckle: the rafts, several times as wide, take over there
    run = mix(run, run * 0.45 + (swirl.b * 0.3 + surge * 0.7) * 0.55, 0.75 * smoothstep(35.0, 150.0, vStream.y) * (1.0 - fall));
    // Calm stretches and broken ones, 8 to 30 m long, from the noise map: with one amount of it everywhere the flecks
    // covered the whole river as evenly as a printed pattern. A calm one is smooth: few flecks, a flat face, darker
    float calm = texture2D(tStreamNoise, (vStreamAt.xy + eddy * 9.0) / 1150.0).r * 0.45 + texture2D(tStreamNoise, (vStreamAt.xy + eddy * 9.0) / 3300.0 + 0.31).g * 0.55;
    calm = smoothstep(0.34, 0.62, calm + 0.25 * eddy.y) * (1.0 - smoothstep(0.35, 0.8, white));
    // Stones stand in a slow stream and part it
    float edge = halfW * (0.76 + 0.6 * (stones - 0.5) + 0.35 * (broad - 0.5)) + 0.06;
    float soft = 0.10 + 0.07 * halfW;
    float water = 1.0 - smoothstep(edge - soft, edge + soft, across);
    // A glacier's river runs low in late summer and parts round bars of its own gravel, more of them toward its sides
    float bar = smoothstep(0.05, 0.6, vStreamEye.z) * smoothstep(3.0, 5.0, halfW) * (1.0 - smoothstep(0.35, 0.7, white));
    if (bar > 0.0) bar *= smoothstep(0.44, 0.50, texture2D(tStreamNoise, vStreamAt.xy / 2300.0 + 0.17).r * 0.8 + 0.2 * stones + 0.16 * (across / halfW - 0.55));
    water *= 1.0 - bar;
    // From far off a brook is seen in pieces: it runs wide and white over one rock and thin between the stones or under the
    // scrub before the next. White and as wide from end to end, it was a line painted down the hillside
    float afar = smoothstep(70.0, 260.0, vStream.y) * (1.0 - smoothstep(3.0, 7.0, halfW));
    vec2 piece = texture2D(tStreamNoise, vStreamAt.xy / 1300.0 + 0.43).rb * 0.5 + texture2D(tStreamNoise, vStreamAt.xy / 420.0 + 0.11).gr * 0.5;
    float shown = smoothstep(0.42, 0.60, piece.x);
    water *= 1.0 - afar * (1.0 - smoothstep(-0.25, 0.25, (0.18 + 0.75 * shown + 0.9 * (stones - 0.5)) * halfW * (1.0 + 0.5 * fall) - across)) * 0.85;
    float bank = (1.0 - smoothstep(halfW * 0.9, vStream.w, abs(vFlow.y) + (stones - 0.5) * 0.7)) * mix(0.75, 0.45, small * close);
    // White where it breaks: in patches down a slow river, in most of a hillside's brook, in all of a fall
    // (and always against a boulder, where it stands and flickers while the river runs past)
    float boulder = streamAny(vStreamAt.xy * 0.41 + 0.37, vec2(0.0), noise.a * 9.0).b, shallow = smoothstep(0.03, 0.2, white) * (1.0 - fall) * close;
    // (little water runs in a brook now: less of it breaks)
    float low = mix(0.80, 0.30, white) + 0.14 * small * (1.0 - fall) + ((broad - 0.5) * 0.30 + eddy.x * 0.35) * (1.0 - fall) - 0.42 * smoothstep(0.52, 0.68, boulder) * shallow * (0.6 + churn.y);
    low += 0.17 * calm * (1.0 - streamSteep);
    // A tail of broken water runs down from every boulder: the boulders of the places up the stream from here
    float tail = max(streamAny((vStreamAt.xy - along * 0.55) * 0.41 + 0.37, vec2(0.0), noise.a * 9.0).b, streamAny((vStreamAt.xy - along * 1.15) * 0.41 + 0.37, vec2(0.0), noise.a * 9.0).b - 0.06);
    low -= 0.34 * smoothstep(0.56, 0.72, tail) * shallow * (0.55 + 0.9 * (surge - 0.5));
    // (and flecks of foam ride a quiet river, so that it is seen to run)
    low -= 0.13 * smoothstep(0.54, 0.72, surge) * (1.0 - streamSteep) * (1.0 - small);
    // A rapid is white water with dark tongues in it, not dark water with bright lines on it: foam as soft heaps
    // (\`surge\`), that run down the bed faster than the rest, each for 4 s, and are torn up by the eddies on the way
    float torrent = streamSteep * (1.0 - fall);
    low = mix(low, 0.24 + 0.46 * (1.0 - smoothstep(0.38, 0.62, surge)) + (broad - 0.5) * 0.2 - 0.10 * smoothstep(0.4, 0.75, white), torrent);
    streamFoam = smoothstep(low, low + 0.26 + 0.20 * torrent, run + 0.12 * (1.0 - smoothstep(0.0, soft * 2.0, abs(across - edge))));
    streamFoam = mix(streamFoam * (0.75 + 0.25 * white), 0.55 + 0.45 * smoothstep(0.25, 0.62, run), fall);
    streamFoam *= 1.0 - afar * mix(0.85, 0.45, fall) * (1.0 - shown * (0.25 + 0.55 * smoothstep(0.38, 0.62, piece.y)));
    vec3 body = mix(uStreamShallow, uStreamDeep, smoothstep(0.4, 5.0, halfW - across));
    // (and full of air where it breaks: pale green-grey, no depth to look into)
    body = mix(body, uStreamFoam * vec3(0.31, 0.40, 0.385), 0.75 * torrent);
    // (a glacier's water: a third of it is enough to hide the bed)
    float milk = smoothstep(0.05, 0.6, vStreamEye.z);
    body = mix(body, uStreamMilk * (0.72 + 0.3 * broad + 0.26 * swirl.b), 0.92 * milk);
    // (a brook is a hand deep: its bed shows through)
    body = mix(body, uStreamBank * (0.45 + 0.6 * stones), 0.5 * small * (1.0 - 0.7 * milk));
    vec3 wet = mix(body, uStreamFoam * (1.0 - 0.22 * torrent * (1.0 - smoothstep(0.35, 0.75, two.b * 0.6 + surge * 0.4))), streamFoam);
    // Boulders in the bed, dark and wet, the water white against them (seen near; far off they are the stream's own grey)
    float rock = smoothstep(0.66, 0.74, boulder - 0.4 * torrent) * shallow;
    vec3 bed = mix(uStreamBank, uStreamGravel, milk * (1.0 - small));
    vec3 shore = bed * (0.40 + 0.9 * stones);
    // The bank's cut face: turf at the lip, earth below it, wet and in shade at the water
    vec3 face = mix(uStreamTurf * (0.7 + 0.5 * broad), uStreamEarth * (0.55 + 1.0 * stones), smoothstep(0.10, 0.55, down + 0.7 * (stones - 0.5))) * (1.0 - 0.35 * down);
    // (a cascade and a river have washed the soil away: wet rock to the water's edge)
    face = mix(face, bed * (0.45 + 0.75 * stones), max(smoothstep(0.35, 0.7, white), 1.0 - small));
    vec3 stone = shore;
    shore = mix(shore, face, into * smoothstep(0.02, 0.12, deep));
    // (and the water dark under the near bank and along the far one)
    float shade = 1.0 - 0.45 * smoothstep(0.55, 1.0, across / max(edge, 0.05)) * smoothstep(0.02, 0.2, deep);
    diffuseColor.rgb = mix(shore, mix(wet * shade, stone, rock), water);
    water *= into;
    streamFoam *= water * (1.0 - rock);
    streamWater = water * (1.0 - rock);
    // (a strip held to a pixel lets the land through by as much as it was widened)
    streamAlpha = max(max(max(bank, bar * into), into * smoothstep(0.02, 0.2, deep)), water * mix(0.80, 0.97, max(streamFoam, smoothstep(0.5, 3.0, halfW)))) * vStream.z;
    streamAlpha *= 1.0 - afar * 0.7 * (1.0 - shown) * (1.0 - 0.6 * fall);
    streamAlpha *= mix(1.0, 1.0 / vStream.x, 0.8) * (1.0 - smoothstep(uStreamFade.x, uStreamFade.y, vStream.y));
    // (the ripples' slopes are down and across the stream, and turn with it)
    vec2 ripple = (one.rg - 0.5) * vec2(0.55, 0.8) + (two.gr - 0.5) * vec2(0.4, 0.55) * (1.0 - 0.6 * calm);
    streamRipple = (along * ripple.x + vec2(-along.y, along.x) * ripple.y) * (1.0 - 0.6 * calm) * (1.0 + 0.8 * torrent) * water * (1.0 - smoothstep(60.0, 260.0, vStream.y));
    diffuseColor.a = streamAlpha;
    if (streamAlpha < 0.01) discard;
}`,
            rough: `
roughnessFactor = mix(0.95, mix(0.26 + 0.44 * streamSteep, 0.85, streamFoam), streamWater);`,
            normal: `
normal = normalize(normal + (viewMatrix * vec4(streamRipple.x, 0.0, streamRipple.y, 0.0)).xyz);`,
            // Broken water shows the whole sky at once and the banks with it, not the deep blue overhead: the sky's
            // reflection goes most of the way to grey, and foam has none
            lights: `
{
    float streamSky = dot(reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722));
    reflectedLight.indirectSpecular = mix(vec3(streamSky), reflectedLight.indirectSpecular, 0.28) * 0.45 * (1.0 - 0.85 * streamSteep) * (1.0 - streamFoam) * mix(0.15, 1.0, streamWater);
}`
        };
    }

    static material() {
        if (Streams.sharedMaterial) return Streams.sharedMaterial;
        const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        material.polygonOffset = true;
        material.polygonOffsetFactor = -2;
        material.polygonOffsetUnits = -6;
        const u = Streams.uniforms, S = Streams.SHADER;
        u.tWaves.value = Water.waveTexture();
        u.tStreamNoise.value = Streams.noiseTexture();
        material.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, u);
            const swap = (source, chunk, text) => {
                if (!source.includes(chunk)) throw new Error(`Streams: no ${chunk} to patch`);
                return source.replace(chunk, `${chunk}${text}`);
            };
            shader.vertexShader = swap(swap(swap(shader.vertexShader, '#include <common>', S.vertex), '#include <begin_vertex>', S.begin), '#include <project_vertex>', S.project);
            shader.fragmentShader = swap(swap(swap(swap(shader.fragmentShader, '#include <common>', S.fragment), '#include <color_fragment>', S.colour), '#include <roughnessmap_fragment>', S.rough), '#include <normal_fragment_maps>', S.normal);
            shader.fragmentShader = swap(shader.fragmentShader, '#include <lights_fragment_end>', S.lights);
        };
        material.customProgramCacheKey = () => 'world-streams-downstream';
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        Streams.sharedMaterial = material;
        return material;
    }

    // The mist at the falls' feet: points, each a soft puff that is thrown out, rises and thins
    static mistMaterial() {
        if (Streams.sharedMist) return Streams.sharedMist;
        const u = Streams.uniforms;
        Streams.sharedMist = new THREE.ShaderMaterial({
            uniforms: { uStreamTime: u.uStreamTime, uStreamPixel: u.uStreamPixel, tWaves: u.tWaves, uMist: { value: new THREE.Color(1, 1, 1) } },
            transparent: true, depthWrite: false,
            vertexShader: `
attribute vec4 aPuff;
attribute vec2 aFall;
uniform float uStreamTime;
uniform float uStreamPixel;
varying float vMist;
varying vec2 vTurn;
void main() {
    float life = fract(aPuff.w + uStreamTime * (0.11 + 0.07 * aPuff.z));
    float reach = aFall.y * 0.5 + aFall.x * 0.11;
    vec3 at = position + vec3(aPuff.x, 0.0, aPuff.y) * reach * (0.35 + life);
    at.y += aFall.x * (0.02 + 0.16 * life * (0.3 + aPuff.z));
    vec4 view = modelViewMatrix * vec4(at, 1.0);
    float far = max(1.0, -view.z);
    gl_Position = projectionMatrix * view;
    gl_PointSize = min(300.0, reach * (0.5 + 1.2 * life) * (0.5 + aPuff.z) / (far * uStreamPixel));
    vMist = smoothstep(0.0, 0.18, life) * (1.0 - life) * (1.0 - life) * smoothstep(4.0, 16.0, far) * (1.0 - smoothstep(700.0, 1100.0, far));
    vTurn = aPuff.xy;
}`,
            fragmentShader: `
uniform sampler2D tWaves;
uniform vec3 uMist;
varying float vMist;
varying vec2 vTurn;
void main() {
    vec2 p = gl_PointCoord - 0.5;
    float cloud = texture2D(tWaves, (p + vTurn) * 0.21).b;
    float round = 1.0 - smoothstep(0.02, 0.30 + 0.20 * cloud, length(p));
    gl_FragColor = vec4(uMist, vMist * round * smoothstep(0.2, 0.8, cloud) * 0.26);
    if (gl_FragColor.a < 0.004) discard;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`
        });
        return Streams.sharedMist;
    }

    static mist(feet) {
        const positions = [], puffs = [], falls = [];
        // (the same puffs on every page: a plain generator, not the game's random numbers)
        let s = 12345;
        const random = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
        for (const foot of feet) for (let k = 0; k < Streams.MIST_PUFFS; k++) {
            const a = random() * 2 * Math.PI, r = Math.sqrt(random());
            positions.push(foot.x, foot.y, foot.z);
            puffs.push(Math.cos(a) * r, Math.sin(a) * r, random(), random());
            // (a fall that is spray before it lands throws more of it, and further)
            falls.push(foot.drop >= 150 ? 110 : Math.min(40, foot.drop), foot.width);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('aPuff', new THREE.Float32BufferAttribute(puffs, 4));
        geometry.setAttribute('aFall', new THREE.Float32BufferAttribute(falls, 2));
        const points = new THREE.Points(geometry, Streams.mistMaterial());
        points.name = 'streams:mist';
        points.frustumCulled = false;
        points.userData.skipCulling = true;
        return points;
    }

    static buildMesh(env, state, key) {
        const [tx, tz] = key.split(',').map(Number), ground = env.ground, roads = env.scenery && env.scenery.roads, rail = env.rail && env.rail.rail;
        const [r0, r1] = Streams.ROAD_M;
        const open = (x, z, y) => {
            let clear = roads ? roads.clearance(x, z, r1 + 1, null, false, null, y + Streams.DECK_M) : r1;
            // (and a railway's bed as a road: the Reuss lay over the track's edge at Wassen. Not under its bridges)
            if (rail) for (const o of rail.near(x, z, r1 + 6)) {
                if (o.pc.f[o.i] & (WorldRail.FLAG.tunnel | WorldRail.FLAG.bridge) || o.y > y + Streams.DECK_M + 1) continue;
                clear = Math.min(clear, o.d - WorldRail.bedHalf(o.pc, o.i));
            }
            const t = Math.min(1, Math.max(0, (clear - r0) / (r1 - r0)));
            return t * t * (3 - 2 * t);
        };
        // (under a railway bridge the water keeps below the deck: the strip is wider between its points than a deck, and lay
        // over the low bridges at Göschenen)
        const land = (x, z) => {
            let y = ground.tileHeight(x, z);
            const bridges = y !== null && rail ? rail.near(x, z, r1 + 6).filter(o => o.pc.f[o.i] & WorldRail.FLAG.bridge) : [];
            // (the height on a bridge is its deck's: the Reuss climbed 70 m to the track at Wassen and fell off it again)
            if (bridges.length) y = ground.tileHeight(x, z, true, true);
            for (const o of bridges) y = Math.min(y, Math.max(y - 4, o.y - WorldRail.DECK_M - WorldRail.BRIDGE_UNDER_M));
            return y;
        };
        const made = Streams.strip(tx, tz, state.tiles.get(key), state.runs, land, open);
        if (!made) return null;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(made.positions, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(made.normals, 3));
        geometry.setAttribute('aFlow', new THREE.BufferAttribute(made.flow, 4));
        geometry.setAttribute('aStrip', new THREE.BufferAttribute(made.strip, 4));
        geometry.setAttribute('aMilk', new THREE.BufferAttribute(made.milk, 1));
        geometry.setIndex(made.index);
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, Streams.material());
        mesh.name = `streams:${key}`;
        mesh.position.set(tx * WorldData.TILE_M, 0, tz * WorldData.TILE_M);
        mesh.updateMatrixWorld();
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        // (after the lakes, which it runs into: Water draws at -2)
        mesh.renderOrder = -1;
        mesh.userData.skipCulling = true;
        mesh.userData.triangles = made.index.length / 3;
        return mesh;
    }

    static set(game, level) {
        Streams.level = Streams.LEVELS[level] ? level : 'off';
        const state = game && game.streamState, look = Streams.LEVELS[Streams.level];
        if (!state) return;
        state.group.visible = !!look;
        if (state.mist) state.mist.visible = !!(look && look.mist);
    }

    static clear(game) {
        const state = game && game.streamState;
        if (!state) return;
        for (const mesh of state.meshes.values()) mesh.geometry.dispose();
        if (state.veils) Veil.clear(state);
        if (state.mist) state.mist.geometry.dispose();
        if (state.group.parent) state.group.parent.remove(state.group);
        game.streamState = null;
    }

    // The streams of a world's data, before its first tile is built (WorldEnvironment.create), or null: a world with no
    // file (a test's, or one the tool has not read) rides without
    static async fetch(data) {
        try {
            const json = JSON.parse(new TextDecoder().decode(await data.fetchBuffer(Streams.fileOf(data.base), ''))), all = Streams.decode(json);
            const runs = Streams.lateSummer(all);
            // (`beds`: a dry brook's bed too, where no tree or boulder stands)
            if (json.land) data.reshape(tile => Streams.channel(json.land, tile));
            return { runs, tiles: Streams.byTile(runs), hash: Streams.hashOf(runs), feet: Streams.feet(runs), high: typeof Veil !== 'undefined' ? Veil.mark(Veil.find(runs)) : [], beds: { runs: all, hash: Streams.hashOf(all) } };
        } catch (error) {
            console.warn(`streams unavailable (${error.message}); the world has no running water`);
            return null;
        }
    }

    // Once a frame (Effects.frame): the strips follow the land's tiles, and the water runs
    static frame(game) {
        const env = game && game.environment, look = Streams.LEVELS[Streams.level || 'off'];
        if (game && game.streamState && game.streamState.env !== env) Streams.clear(game);
        if (!look || !env || !env.isWorld || !env.tileMeshes || !env.data || !env.data.streams) return;
        let state = game.streamState;
        if (!state) {
            const group = new THREE.Group();
            group.name = 'streams';
            env.group.add(group);
            state = game.streamState = { env, group, meshes: new Map(), none: new Set(), mist: null, ...env.data.streams };
        }
        let built = 0;
        for (const key of env.tileMeshes.keys()) {
            if (!state.tiles.has(key) || state.meshes.has(key) || state.none.has(key) || !env.data.tile(key)) continue;
            if (built >= Streams.BUILDS_PER_FRAME) break;
            if (!Streams.landReady(env, state, key)) continue;
            built++;
            const mesh = Streams.buildMesh(env, state, key);
            if (mesh) {
                state.meshes.set(key, mesh);
                state.group.add(mesh);
            } else state.none.add(key);
        }
        if (state.cutting && !env.tileMeshes.has(state.cutting.key)) state.cutting = null;
        for (const [key, mesh] of state.meshes) {
            if (env.tileMeshes.has(key)) continue;
            state.group.remove(mesh);
            mesh.geometry.dispose();
            state.meshes.delete(key);
        }
        for (const key of state.none) if (!env.tileMeshes.has(key)) state.none.delete(key);
        if (state.high && state.high.length) Veil.frame(env, state);
        if (look.mist && state.feet.length && !state.mist) state.group.add(state.mist = Streams.mist(state.feet));
        Streams.step(game, state);
    }

    // Whether the tile's land is cut to its walls (WorldEnvironment.cutsOf), which the strip's bed is read on; cuts a
    // slice of it where it is not. A far tile is drawn without the cut, and made for the strip at once it was 20 ms
    static landReady(env, state, key) {
        if (!env.cutsOfSteps || !env.cutCache || env.cutCache.has(key)) return true;
        if (!state.cutting) state.cutting = { key, steps: Streams.cutSteps(env, key) };
        if (state.cutting.key !== key) return false;
        const until = performance.now() + Streams.CUT_MS;
        let done = false;
        do done = state.cutting.steps.next().done; while (!done && performance.now() < until);
        if (done) state.cutting = null;
        return done;
    }

    // The walls near the tile planned first, each in steps: the cut asks for them all at once, and the plans it found
    // missing were made there and then (23 ms in one frame on leg 12)
    static *cutSteps(env, key) {
        const [tx, tz] = key.split(',').map(Number), m = WorldData.TILE_M;
        if (env.wallPlansNear) yield* env.wallPlansNear([tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
        return yield* env.cutsOfSteps(key);
    }

    // The time a frame may spend on it
    static get CUT_MS() { return 2; }

    static step(game) {
        const u = Streams.uniforms, camera = game.camera, now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
        // (held small over a tour of hours; both sheets of the pattern are the same again after 400 s)
        u.uStreamTime.value = (Number.isFinite(game.waterTime) ? game.waterTime : now) % 400;
        if (camera && camera.isPerspectiveCamera) {
            const height = game.graphics && game.graphics.renderer ? game.graphics.renderer.domElement.height * (game.graphics.sharpness || 1) : 900;
            u.uStreamPixel.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, height);
        }
        if (typeof Veil !== 'undefined') Veil.light(game);
        if (Streams.sharedMist) {
            const sun = game.directionalLight, sky = game.hemisphereLight || game.ambientLight, c = Streams.sharedMist.uniforms.uMist.value.setRGB(0, 0, 0);
            if (sun) c.add(Streams.tint(sun, 0.12));
            if (sky) c.add(Streams.tint(sky, 0.45));
            if (!sun && !sky) c.setRGB(0.7, 0.75, 0.8);
        }
    }

    static tint(light, share) {
        return (Streams.scratch || (Streams.scratch = new THREE.Color())).copy(light.color).multiplyScalar(light.intensity * share);
    }

    static report(game) {
        const state = game && game.streamState, meshes = state ? [...state.meshes.values()] : [];
        return { level: Streams.level || 'off', runs: state ? state.runs.length : 0, meshes: meshes.length, triangles: meshes.reduce((sum, m) => sum + m.userData.triangles, 0), falls: state ? state.feet.length : 0 };
    }
}

Streams.level = 'off';
