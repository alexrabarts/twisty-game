// CarPark: what makes a stop's area (StopArea) read as a car park, by rule for every area of every world. The owner
// (2026-12-02, of the car park at the lookout over Airolo): "this car park still needs work - more texture detail, more
// coverage so the terrain doesn't show through underneath. more traffic, like coaches, parked cars, etc."
//
//   layout   bays in rows with aisles (CarPark.layout): double rows of BAY bays back to back on a 6 m aisle, laid
//            square to the area's long axis, the frame and offset that hold the most bays; on a large area (COACH
//            .minAreaM2) the outermost row is a coach row (parallel bays of COACH). No bay within ROAD_CLEAR_M of the
//            ride's carriageway, on the way in or round the group's slots (the riders park there)
//   surface  the area's asphalt in the road's material family (the same texture and light) with a detail map of its
//            own (detailTexture): repair patches, oil stains in the bays, tyre wear along the aisles, dust along its
//            edge, and tone fields at three scales (material)
//   paint    the bays' lines, worn (linesGeometry): each line follows the surface, its paint worn through by a noise
//            and faded by a wear of its own
//   props    a waste bin and an info board (a plain panel with a frame, no text) by the way in
//   parked   cars of mixed colours, vans, camper vans and coaches in a share of the bays, the same every ride (by the
//            area's id): ParkedCars
// No THREE outside the builders.
class CarPark {
    // A car bay: widthM along the row, lengthM deep; a 6 m aisle between two rows; bays keep marginM inside the outline
    static get BAY() { return { widthM: 2.5, lengthM: 5, aisleM: 6, marginM: 0.6 }; }
    // A coach bay: parallel to its aisle, lengthM along it, widthM deep; only on an area of minAreaM2 or more
    static get COACH() { return { lengthM: 14, widthM: 4, minAreaM2: 2500 }; }
    // No bay within this of the ride's carriageway, of the way in (the stop's path) or of a slot of the group
    static get ROAD_CLEAR_M() { return 4; }
    static get PATH_CLEAR_M() { return 2.5; }
    static get SLOT_CLEAR_M() { return 5; }
    static get BIKE_CLEAR_M() { return 1; }
    // The paint: a line widthM wide, lifted over the area's drawn surface, in pieces of pieceM along it
    static get LINE() { return { widthM: 0.12, liftM: 0.012, pieceM: 1 }; }
    // The detail map's texel, and the most texels along its longer side
    static get DETAIL_M() { return 0.25; }
    static get DETAIL_MOST() { return 512; }

    // A row of bays laid at an angle to the lane beside it (as at the lookout over Airolo, measured in the owner's photos,
    // 2026-12-28): degrees between a bay and its row, a bay's width and length, the lane behind it, and the mean width of
    // an area that takes such a row by rule (too narrow for two rows on one aisle)
    static get ANGLED() { return { deg: 42, widthM: 2.65, lengthM: 5, laneM: 3.2, fromM: 8, toM: 16 }; }
    // An area's surface: `concrete`, slabs cast `slabM` along and across the row with a tar joint between them, the
    // slabs over a row of bays tinted red; anything else is asphalt. By a stop's kind, where its look names none
    static get SURFACES() { return { lookout: 'concrete' }; }
    static get SLAB_M() { return 5; }
    // The looks laid by hand, by the place of the stop ("x,z", the same in every world's data): where the heads of the
    // angled bays run (a point on that line and its compass bearing), the bays' bearing, where two joints of the
    // slabs cross and the way they run (red behind that joint), the vehicles that stand there by name, and the bin's place. Measured by projecting the owner's
    // two photos of this car park back onto its ground
    static get LOOKS() {
        return {
            '-837.49,10554.03': {
                row: { x: -829.3, z: 10554.17, bearing: 13, bay: 54.5 }, slabs: { x: -831.07, z: 10552.38, bearing: 10 }, slotClearM: 2.2, yellow: true,
                parked: [{ kind: 'sidecar', x: -831.073, z: 10553.33, bearing: 52.3 }, { kind: 'estate', x: -830.3, z: 10549.7, bearing: 56, color: 0x0c0c0e }],
                bin: [-826.6, 10549.85], empty: [-1],
                // (between the lot and the hairpin round it; the wall holds the slope over the hairpin's way out)
                rail: [[-845.6, 10564.4], [-846.6, 10559], [-848.5, 10553.2], [-851, 10549.6], [-852.2, 10547], [-852.3, 10544.6], [-850.7, 10542.3]],
                // (off the carriageway of the hairpin's way out, which the photos show behind them)
                signs: [{ x: -847.8, z: 10558, kind: 'back', bearing: 261 }, { x: -849.5, z: 10552.9, kind: 'back', bearing: 270 }, { x: -852.7, z: 10540.4, kind: 'back', bearing: 300 }, { x: -852.6, z: 10541.6, kind: 'chevron', bearing: 75, upM: 0.9 }, { x: -848.8, z: 10534.8, kind: 'arrow', bearing: 130 }],
                poles: [{ x: -849.1, z: 10555.2, highM: 10 }],
                walls: [{ line: [[-863, 10529], [-878.5, 10531.5], [-889.5, 10528.3]], tops: [[0, 3], [0.3, 7.6], [1, 3.4]] }]
            },
            // The restaurant at Innertkirchen: riders' bikes all along its terrace, beside the group's places and by the
            // road (the owner: "i want us to park up with other bikes"). The khaki bike with the black case and its
            // neighbour with a second one stand as in the owner's photo; the rest fill the yard in the same way
            '-27539.74,-8067.01': {
                bikes: typeof YARD_BIKES === 'undefined' ? [] : YARD_BIKES
            },
            // The lay-by under the Susten: worn asphalt with an open edge, no bay, no bin, no railing
            'susten-layby': { yard: true },
            // The hairpin on the Susten's west side: cars nose to the grass, a camper van, and riders' bikes between them
            'susten-hairpin-park': {
                yard: true, parked: [{ kind: 'crossover', x: -13522.3, z: -11211.4, bearing: 196, color: 0x17191c }, { kind: 'camper', x: -13501.6, z: -11204.6, bearing: 207, color: 0xf2f0ea }, { kind: 'flatsix84', x: -13497.4, z: -11203, bearing: 204, color: 0xefede6 }, { kind: 'hatch05', x: -13487.9, z: -11198.3, bearing: 207, color: 0xc0c4c8 }]
            },
            'susten-hairpin-rim': { yard: true },
            'susten-loop-yard': { yard: true },
            // The helicopters' yard before the old bunker: bare concrete with no bay, no bin and no railing on it
            'disentis-bunker-end': { yard: true, surface: 'concrete' },
            // (`low`: no van and no camper within so many metres of the stop: they hid the lake from the picture that ends the leg)
            'innertkirchen-iseltwald-end': { low: 46 }
        };
    }
    static lookOf(stop) { return CarPark.LOOKS[`${stop.x},${stop.z}`] || CarPark.LOOKS[stop.id] || null; }
    static surfaceOf(stop) { const look = CarPark.lookOf(stop); return (look && look.surface) || CarPark.SURFACES[stop.kind] || 'asphalt'; }

    // A hash in [0, 1) of two integers and a salt
    static hash(i, j, salt = 0) {
        let h = (Math.imul(i | 0, 374761393) + Math.imul(j | 0, 668265263) + Math.imul(salt | 0, 2246822519)) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }

    // A seeded generator ([0, 1) numbers) from a text
    static random(text) {
        let s = 0x9e3779b9;
        for (const c of String(text)) s = Math.imul(s ^ c.charCodeAt(0), 0x85ebca6b) | 0;
        return () => {
            s = (s + 0x6d2b79f5) | 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // The area's frames to try: its long axis and the axis square to it (the outline's second moments)
    static axes(ring) {
        let cx = 0, cz = 0;
        for (const [x, z] of ring) { cx += x; cz += z; }
        cx /= ring.length; cz /= ring.length;
        let xx = 0, zz = 0, xz = 0;
        for (const [x, z] of ring) { xx += (x - cx) ** 2; zz += (z - cz) ** 2; xz += (x - cx) * (z - cz); }
        const a = 0.5 * Math.atan2(2 * xz, xx - zz);
        // (and the outline's longest side, which a row along it fills)
        let side = null;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const len = Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
            if (!side || len > side.len) side = { len, a: Math.atan2(ring[i][1] - ring[j][1], ring[i][0] - ring[j][0]) };
        }
        return [a, a + Math.PI / 2, side.a, side.a + Math.PI / 2].map(t => [Math.cos(t), Math.sin(t)]).map(([ux, uz]) => ({ cx, cz, ux, uz, nx: -uz, nz: ux }));
    }

    // Whether the rect (centre, along u half, across n half, in frame f) lies in the area with `margin` to spare and is
    // clear of the road, the way in and the slots
    static fits(area, clear, x, z, hu, hn, f, margin) {
        for (const [su, sn] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]]) {
            const px = x + f.ux * hu * su + f.nx * hn * sn, pz = z + f.uz * hu * su + f.nz * hn * sn;
            if (!StopArea.inside(area.ring, px, pz)) return false;
            if (su !== 0 || sn !== 0) {
                if (CarPark.edgeIn(area.ring, px, pz) < margin) return false;
            }
            if (clear(px, pz)) return false;
        }
        return true;
    }

    // The distance from a point inside the outline to its edge
    static edgeIn(ring, x, z) {
        let best = Infinity;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [ax, az] = ring[j], [bx, bz] = ring[i];
            const dx = bx - ax, dz = bz - az, run = dx * dx + dz * dz;
            const t = run ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / run)) : 0;
            best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
        }
        return best;
    }

    // Whether a box lies on a way in to one of the bikes' places, or where a rider stands ready to go: fn(box)
    static bikeWays(stop) {
        const boxes = [];
        const run = (a, b) => boxes.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, heading: Math.atan2(b[0] - a[0], b[1] - a[1]), along: Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.6, across: 1.1 });
        for (const { way } of stop.slots || []) for (let i = 0; way && i + 1 < way.length; i++) run(way[i], way[i + 1]);
        for (const p of stop.leave || []) boxes.push({ x: p.x, z: p.z, heading: p.heading, along: 2.4, across: 2 });
        // (and the places themselves: another leg's lot may have its bays a little to one side of them)
        for (const p of stop.slots || []) boxes.push({ x: p.x, z: p.z, heading: p.heading, along: 2.3, across: 1 });
        return box => typeof StopFurniture !== 'undefined' && boxes.some(b => StopFurniture.meet(b, box));
    }

    // Whether a box lies on the player's straight way out of the stop (its `out`: tools/world/parking.mjs), a bike and
    // room either side wide
    static onWayOut(stop, x, z, heading, along, across) {
        const from = stop.out && stop.slots[stop.out.slot];
        if (!from || typeof StopFurniture === 'undefined') return false;
        const [jx, jz] = stop.out.to, dx = jx - from.x, dz = jz - from.z;
        return StopFurniture.meet({ x: from.x + dx / 2, z: from.z + dz / 2, heading: Math.atan2(dx, dz), along: Math.hypot(dx, dz), across: 2 }, { x, z, heading, along, across });
    }

    // What no bay may cover: (x, z) => true where the ride's carriageway, the way in or a slot is near
    static keepClear(area, roads = null, slotM = CarPark.SLOT_CLEAR_M) {
        const stop = area.stop;
        const path = (stop.path || []).map(([x, z]) => ({ x, z }));
        // (bikes that share the car bays stand in them; those in a yard keep their places, and the ways in to them)
        const slots = (stop.slots || []).filter(s => !s.bay), ways = slots.filter(s => s.way).map(s => s.way.map(([x, z]) => ({ x, z })));
        const segDist = (x, z, a, b) => {
            const dx = b.x - a.x, dz = b.z - a.z, run = dx * dx + dz * dz;
            const t = run ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / run)) : 0;
            return Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
        };
        // (the ride's own rows near the area, every leg of it: a hairpin's other leg is no strand of the area, and an
        // outline can reach over it)
        const [x0, z0, x1, z1] = area.box, reach = 40;
        const pts = (area.route && area.route.points) || [];
        const legs = [];
        for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i], b = pts[i + 1];
            if (Math.max(a.x, b.x) < x0 - reach || Math.min(a.x, b.x) > x1 + reach || Math.max(a.z, b.z) < z0 - reach || Math.min(a.z, b.z) > z1 + reach) continue;
            legs.push({ a, b, half: Math.max(a.width, b.width) / 2 });
        }
        return (x, z) => {
            if (area.roadOut(x, z) < CarPark.ROAD_CLEAR_M) return true;
            // (nor among the tables of a terrace: js/world/sights.js)
            if (typeof WorldSights !== 'undefined' && WorldSights.onTerrace(x, z)) return true;
            for (const l of legs) if (segDist(x, z, l.a, l.b) - l.half < CarPark.ROAD_CLEAR_M) return true;
            // (and every side road: the world's carriageways, where the area was built in one)
            if (roads && roads(x, z, CarPark.ROAD_CLEAR_M)) return true;
            for (const s of slots) if (Math.hypot(s.x - x, s.z - z) < slotM) return true;
            for (let k = 0; k + 1 < path.length; k++) if (segDist(x, z, path[k], path[k + 1]) < CarPark.PATH_CLEAR_M) return true;
            for (const way of ways) for (let k = 0; k + 1 < way.length; k++) if (segDist(x, z, way[k], way[k + 1]) < CarPark.BIKE_CLEAR_M) return true;
            // (and the mouth, where the area opens off the ride)
            return !StopArea.inside(area.ring, x, z) && area.paved(x, z);
        };
    }

    // The bays of an area: {frame, bays [{x, z, heading, widthM, lengthM, kind 'car'|'coach', u, n}], lanes [{ax, az,
    // bx, bz}] (the middle of each aisle where bays open onto it), lines [{x, z, heading, lengthM, wear}]}
    static layout(area, roads = null) { return CarPark.whole(CarPark.layoutSteps(area, roads)); }

    // Runs a build in steps to its end at once
    static whole(steps) {
        for (;;) { const { done, value } = steps.next(); if (done) return value; }
    }

    // (in steps, for a world built beside the menu: a large car park tries some hundred plans)
    static *layoutSteps(area, roads = null) {
        const B = CarPark.BAY, C = CarPark.COACH;
        const ring = area.ring;
        const look = CarPark.lookOf(area.stop), clear = CarPark.keepClear(area, roads, look ? look.slotClearM : undefined);
        if (look && look.yard) return { frame: null, bays: [], lanes: [], lines: [], score: 0 };
        if (look && look.row) return CarPark.angled(area, clear, look);
        let areaM2 = 0;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) areaM2 += (ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]) / 2;
        areaM2 = Math.abs(areaM2);
        const coaches = areaM2 >= C.minAreaM2;
        let best = null;
        for (const f of CarPark.axes(ring)) {
            let u0 = Infinity, u1 = -Infinity, n0 = Infinity, n1 = -Infinity;
            for (const [x, z] of ring) {
                const u = (x - f.cx) * f.ux + (z - f.cz) * f.uz, n = (x - f.cx) * f.nx + (z - f.cz) * f.nz;
                u0 = Math.min(u0, u); u1 = Math.max(u1, u); n0 = Math.min(n0, n); n1 = Math.max(n1, n);
            }
            const period = 2 * B.lengthM + B.aisleM;
            for (let off = 0; off < period; off += 2) {
                for (let shift = 0; shift < B.widthM; shift += B.widthM / 2) {
                    const plan = CarPark.plan(area, f, clear, { u0, u1, n0, n1, off, shift, coaches });
                    if (!best || plan.score > best.score) best = plan;
                }
                yield;
            }
        }
        // (a narrow area: a row at an angle to its lane, where it holds as many as the square rows do)
        const A = CarPark.ANGLED, side = CarPark.axes(ring)[2], along = Math.max(...ring.map(([x, z]) => (x - side.cx) * side.ux + (z - side.cz) * side.uz)) - Math.min(...ring.map(([x, z]) => (x - side.cx) * side.ux + (z - side.cz) * side.uz));
        const wide = areaM2 / along;
        if (wide >= A.fromM && wide <= A.toM && !(best && best.bays.some(b => b.kind === 'coach'))) {
            const base = Math.atan2(side.ux, -side.uz) * 180 / Math.PI, across = ring.map(([x, z]) => (x - side.cx) * side.nx + (z - side.cz) * side.nz);
            for (const turn of [0, 180]) for (const hand of [1, -1]) {
                for (let n = Math.min(...across) + 1; n < Math.max(...across); n += 1) {
                    const plan = CarPark.angled(area, clear, { row: { x: side.cx + side.nx * n, z: side.cz + side.nz * n, bearing: base + turn, bay: base + turn + hand * A.deg } });
                    if (plan.score >= (best ? best.score : 1) && !(best && best.row && plan.score === best.score)) best = plan;
                }
                yield;
            }
        }
        return best || { frame: null, bays: [], lanes: [], lines: [], score: 0 };
    }

    // One row of bays at an angle: their heads on the line through (row.x, row.z) toward row.bearing (degrees, 0 north,
    // z south), each bay toward row.bay, its nose at that line. Bays by where they fit, from the row's point both ways
    static angled(area, clear, look) {
        const A = CarPark.ANGLED, r = look.row, rad = Math.PI / 180;
        const ax = Math.sin(r.bearing * rad), az = -Math.cos(r.bearing * rad), dx = Math.sin(r.bay * rad), dz = -Math.cos(r.bay * rad);
        const step = A.widthM / Math.abs(Math.sin((r.bay - r.bearing) * rad)), heading = Math.atan2(dx, dz);
        const frame = { cx: r.x, cz: r.z, ux: ax, uz: az, nx: -az, nz: ax }, own = { ux: dx, uz: dz, nx: -dz, nz: dx };
        const bays = [], lines = [], random = CarPark.random(`${area.stop.id}:lines`);
        const most = Math.ceil(Math.hypot(area.box[2] - area.box[0], area.box[3] - area.box[1]) / step) + 1;
        for (let k = -most; k <= most; k++) {
            const x = r.x + ax * step * (k + 0.5) - dx * A.lengthM / 2, z = r.z + az * step * (k + 0.5) - dz * A.lengthM / 2;
            if (!CarPark.fits(area, clear, x, z, A.lengthM / 2, A.widthM / 2, own, 0.3)) continue;
            // (its lane: behind it, in the area)
            const back = A.lengthM / 2 + A.laneM / 2;
            if (!StopArea.inside(area.ring, x - dx * back, z - dz * back)) continue;
            bays.push({ x, z, heading, widthM: A.widthM, lengthM: A.lengthM, kind: 'car', u: step * (k + 0.5), n: 0, row: 0, k });
        }
        const held = new Set(bays.flatMap(b => [b.k, b.k + 1]));
        for (const k of held) lines.push({ x: r.x + ax * step * k - dx * A.lengthM / 2, z: r.z + az * step * k - dz * A.lengthM / 2, heading, lengthM: A.lengthM, widthM: 0.16, wear: 0.15 + 0.35 * random() });
        const us = bays.map(b => b.u), u0 = Math.min(...us), u1 = Math.max(...us), lanes = [];
        if (bays.length) {
            const off = A.lengthM * Math.abs(Math.sin((r.bay - r.bearing) * rad)) + A.laneM / 2, sx = -Math.sign(dx * frame.nx + dz * frame.nz) * off;
            lanes.push({ ax: r.x + ax * u0 + frame.nx * sx, az: r.z + az * u0 + frame.nz * sx, bx: r.x + ax * u1 + frame.nx * sx, bz: r.z + az * u1 + frame.nz * sx, n: 0 });
            // (a yellow line along the heads: no stopping between the bays and the rail)
            if (look.yellow) lines.push({ x: r.x + ax * (u0 + u1) / 2, z: r.z + az * (u0 + u1) / 2, heading: Math.atan2(ax, az), lengthM: u1 - u0 + step, widthM: 0.16, wear: 0.3, yellow: true });
        }
        return { frame, bays, lanes, lines, score: bays.length, row: r };
    }

    // One try: rows across n from n0 - off, each module a row facing +n, the aisle, a row facing -n
    static plan(area, f, clear, { u0, u1, n0, n1, off, shift, coaches }) {
        const B = CarPark.BAY, C = CarPark.COACH;
        const at = (u, n) => ({ x: f.cx + f.ux * u + f.nx * n, z: f.cz + f.uz * u + f.nz * n });
        const heading = (dx, dz) => Math.atan2(dx, dz);
        const rows = [];
        const period = 2 * B.lengthM + B.aisleM;
        for (let n = n0 - off; n < n1; n += period) {
            // (a row's `face` is the way a car parked nose in points: away from the aisle)
            rows.push({ nMid: n + B.lengthM / 2, face: -1, aisle: n + B.lengthM + B.aisleM / 2 });
            rows.push({ nMid: n + B.lengthM + B.aisleM + B.lengthM / 2, face: 1, aisle: n + B.lengthM + B.aisleM / 2 });
        }
        const bays = [], lanes = [];
        // The coach row: the outer row (the first or the last across the rows) that holds the most of them
        let coachRow = -1;
        if (coaches) {
            let most = 0;
            for (const k of [0, rows.length - 1]) {
                const row = rows[k];
                if (!row) continue;
                let count = 0;
                for (let u = u0 + C.lengthM / 2; u <= u1 - C.lengthM / 2; u += C.lengthM + 1) {
                    const p = at(u, row.nMid + row.face * (B.lengthM - C.widthM) / 2);
                    if (CarPark.fits(area, clear, p.x, p.z, C.lengthM / 2, C.widthM / 2, f, B.marginM) && CarPark.fits(area, clear, at(u, row.aisle).x, at(u, row.aisle).z, 1, 1, f, 0)) count++;
                }
                if (count > most) { most = count; coachRow = k; }
            }
            if (most < 1) coachRow = -1;
        }
        rows.forEach((row, k) => {
            const used = [];
            if (k === coachRow) {
                for (let u = u0 + C.lengthM / 2; u <= u1 - C.lengthM / 2; u += C.lengthM + 1) {
                    // (against the row's back, so the aisle keeps its width)
                    const p = at(u, row.nMid + row.face * (B.lengthM - C.widthM) / 2), a = at(u, row.aisle);
                    if (!CarPark.fits(area, clear, p.x, p.z, C.lengthM / 2, C.widthM / 2, f, B.marginM) || !CarPark.fits(area, clear, a.x, a.z, 1, 1, f, 0)) continue;
                    bays.push({ ...p, heading: heading(f.ux, f.uz), widthM: C.widthM, lengthM: C.lengthM, kind: 'coach', u, n: row.nMid, row: k });
                    used.push(u);
                }
            } else {
                for (let u = Math.ceil((u0 - shift) / B.widthM) * B.widthM + shift + B.widthM / 2; u <= u1; u += B.widthM) {
                    const p = at(u, row.nMid), a = at(u, row.aisle);
                    if (!CarPark.fits(area, clear, p.x, p.z, B.widthM / 2, B.lengthM / 2, f, B.marginM)) continue;
                    if (!CarPark.fits(area, clear, a.x, a.z, B.widthM / 2, 1.5, f, 0)) continue;
                    bays.push({ ...p, heading: heading(row.face * f.nx, row.face * f.nz), widthM: B.widthM, lengthM: B.lengthM, kind: 'car', u, n: row.nMid, row: k });
                    used.push(u);
                }
            }
            if (used.length) {
                const a = at(Math.min(...used) - 2, row.aisle), b = at(Math.max(...used) + 2, row.aisle);
                lanes.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, n: row.aisle });
            }
        });
        // (a row's lane is the aisle's: two rows on one aisle give it once, the longer)
        const aisles = new Map();
        for (const l of lanes) { const key = l.n.toFixed(2); const was = aisles.get(key); if (!was || Math.hypot(l.bx - l.ax, l.bz - l.az) > Math.hypot(was.bx - was.ax, was.bz - was.az)) aisles.set(key, l); }
        const cars = bays.filter(b => b.kind === 'car').length, coach = bays.length - cars;
        return { frame: f, bays, lanes: [...aisles.values()], lines: CarPark.lines(bays, f, area.stop.id), score: cars + 4 * coach };
    }

    // The paint of the bays: for a row of car bays, a line along each side of each bay (one between two bays), the
    // length of the bay less 0.3 m at its aisle end; for a coach bay, its two long sides and its back end. Each line has a
    // wear of its own (0 fresh, 1 gone)
    static lines(bays, f, seed) {
        const random = CarPark.random(`${seed}:lines`);
        const out = [], seen = new Set();
        const h = (dx, dz) => Math.atan2(dx, dz);
        for (const b of bays) {
            const fx = Math.sin(b.heading), fz = Math.cos(b.heading), sx = fz, sz = -fx;
            if (b.kind === 'car') {
                for (const side of [-1, 1]) {
                    const key = `${b.row}:${Math.round((b.u + side * b.widthM / 2) * 10)}`;
                    if (seen.has(key)) continue;
                    seen.add(key);
                    const len = b.lengthM - 0.3;
                    // (from the bay's back, its nose end, toward the aisle: its middle 0.15 m toward the back)
                    out.push({ x: b.x + sx * side * b.widthM / 2 + fx * 0.15, z: b.z + sz * side * b.widthM / 2 + fz * 0.15, heading: b.heading, lengthM: len, wear: 0.25 + 0.5 * random() });
                }
            } else {
                for (const side of [-1, 1]) out.push({ x: b.x + sx * side * b.widthM / 2, z: b.z + sz * side * b.widthM / 2, heading: b.heading, lengthM: b.lengthM, wear: 0.2 + 0.4 * random() });
                out.push({ x: b.x - fx * b.lengthM / 2, z: b.z - fz * b.lengthM / 2, heading: h(sx, sz), lengthM: b.widthM, wear: 0.2 + 0.4 * random() });
            }
        }
        return out;
    }

    // The detail map of an area: RGBA bytes over its box, a texel every `cell` m. R oil (the dark stains in the bays),
    // G wear (the polished tracks of the tyres along each aisle and into each bay), B the repair patches (128 the
    // asphalt as laid, under it patched darker, over it lighter), A dust (along the outline's edge, worn from the lanes)
    static detail(area, plan) {
        const [x0, z0, x1, z1] = area.box;
        const pad = 2;
        const bx = x0 - pad, bz = z0 - pad, w = x1 - x0 + 2 * pad, d = z1 - z0 + 2 * pad;
        const cell = Math.max(CarPark.DETAIL_M, Math.max(w, d) / CarPark.DETAIL_MOST);
        const nx = Math.max(2, Math.ceil(w / cell)), nz = Math.max(2, Math.ceil(d / cell));
        const data = new Uint8Array(nx * nz * 4);
        const oil = new Float32Array(nx * nz), wear = new Float32Array(nx * nz), patch = new Float32Array(nx * nz).fill(0.5), dust = new Float32Array(nx * nz);
        const random = CarPark.random(`${area.stop.id}:detail`);
        const texel = (x, z) => [(x - bx) / cell, (z - bz) / cell];
        // A blob of radius r (m) at (x, z), stretched `along` times along heading h: adds v * falloff to `field`
        const blob = (field, x, z, r, v, h = 0, along = 1, hard = false) => {
            const [cx, cz] = texel(x, z), rr = r * Math.max(1, along) / cell;
            const s = Math.sin(h), c = Math.cos(h);
            for (let j = Math.max(0, Math.floor(cz - rr)); j <= Math.min(nz - 1, Math.ceil(cz + rr)); j++) {
                for (let i = Math.max(0, Math.floor(cx - rr)); i <= Math.min(nx - 1, Math.ceil(cx + rr)); i++) {
                    const dx = (i - cx) * cell, dz = (j - cz) * cell;
                    const a = (dx * s + dz * c) / along, b = dx * c - dz * s;
                    // (a stain's edge is ragged: its radius moves with the angle round it)
                    const ang = Math.atan2(b, a);
                    const rag = 1 + 0.25 * Math.sin(ang * 3 + x) + 0.15 * Math.sin(ang * 5 + z);
                    const q = Math.hypot(a, b) / (r * rag);
                    if (q >= 1) continue;
                    const k = j * nx + i;
                    const fall = hard ? 1 : (1 - q * q) * (1 - q * q);
                    field[k] = Math.min(1, field[k] + v * fall);
                }
            }
        };
        // Oil in a share of the car bays: one or two stains under the engine, near the bay's nose end
        for (const b of plan.bays) {
            const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
            if (b.kind === 'car') {
                if (random() < 0.7) blob(oil, b.x + fx * (0.9 + random()), b.z + fz * (0.9 + random()), 0.35 + 0.45 * random(), 0.35 + 0.5 * random(), random() * 6.3, 1 + random());
                if (random() < 0.3) blob(oil, b.x - fx * (1 + random()), b.z - fz * (1 + random()), 0.25 + 0.3 * random(), 0.3 + 0.3 * random(), random() * 6.3, 1.3);
                // (the tyres' way in: the front half of the bay worn, along it)
                blob(wear, b.x - fx * (b.lengthM / 2 - 0.6), b.z - fz * (b.lengthM / 2 - 0.6), 1.1, 0.25, b.heading, 1.6);
            } else {
                for (let t = -0.35; t <= 0.35; t += 0.35) if (random() < 0.8) blob(oil, b.x + fx * b.lengthM * t, b.z + fz * b.lengthM * t, 0.6 + 0.6 * random(), 0.4 + 0.4 * random(), b.heading, 1.8);
            }
        }
        // Tyre wear: two tracks along the middle of each aisle, 1.7 m apart, a little wavy
        for (const l of plan.lanes) {
            const len = Math.hypot(l.bx - l.ax, l.bz - l.az), ux = (l.bx - l.ax) / len, uz = (l.bz - l.az) / len, sx = uz, sz = -ux;
            for (let t = 0; t <= len; t += cell * 2) {
                const wob = 0.35 * Math.sin(t * 0.21 + l.ax) + 0.2 * Math.sin(t * 0.07);
                for (const side of [-0.85, 0.85]) blob(wear, l.ax + ux * t + sx * (side + wob), l.az + uz * t + sz * (side + wob), 0.45, 0.22);
            }
        }
        // Repair patches: rects 1.5 to 6 m, set darker (a fresh patch) or lighter (an old one)
        const patches = Math.round((w * d) / 220);
        for (let k = 0; k < patches; k++) {
            const px = bx + random() * w, pz = bz + random() * d;
            if (!area.paved(px, pz)) continue;
            const pw = 1.5 + random() * 4.5, pd = 1 + random() * 3, h = plan.frame ? Math.atan2(plan.frame.ux, plan.frame.uz) : 0;
            // (most patched darker, fresh; a few lighter, old; each feathered over 0.4 m: a crisp light rect read as a
            // texture's seam)
            const tone = random() < 0.8 ? -0.14 - 0.1 * random() : 0.05 + 0.06 * random();
            const [cx, cz] = texel(px, pz), r = Math.hypot(pw, pd) / cell;
            const s = Math.sin(h), c = Math.cos(h);
            for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(nz - 1, Math.ceil(cz + r)); j++) {
                for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(nx - 1, Math.ceil(cx + r)); i++) {
                    const dx = (i - cx) * cell, dz = (j - cz) * cell;
                    const inA = pw / 2 - Math.abs(dx * s + dz * c), inB = pd / 2 - Math.abs(dx * c - dz * s);
                    if (inA <= 0 || inB <= 0) continue;
                    const k = j * nx + i, edge = Math.min(1, Math.min(inA, inB) / 0.4);
                    patch[k] = patch[k] + (0.5 + tone - patch[k]) * edge;
                }
            }
        }
        // Dust: the last 2 m in from the outline's edge where it meets the land (not along the ride: there the road's
        // own dirt is the verge's), its edge broken by a noise
        for (let j = 0; j < nz; j++) {
            for (let i = 0; i < nx; i++) {
                const x = bx + (i + 0.5) * cell, z = bz + (j + 0.5) * cell;
                if (x < x0 || x > x1 || z < z0 || z > z1) continue;
                let e = Infinity;
                for (let a = 0, b = area.ring.length - 1; a < area.ring.length; b = a++) {
                    const [ax, az] = area.ring[b], [qx, qz] = area.ring[a];
                    if (Math.min(ax, qx) - 2 > x || Math.max(ax, qx) + 2 < x || Math.min(az, qz) - 2 > z || Math.max(az, qz) + 2 < z) continue;
                    const dx = qx - ax, dz = qz - az, run = dx * dx + dz * dz;
                    const t = run ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / run)) : 0;
                    e = Math.min(e, Math.hypot(ax + dx * t - x, az + dz * t - z));
                }
                if (e > 2 || !StopArea.inside(area.ring, x, z)) continue;
                if (area.roadOut(x, z) < 4) continue;
                const rag = 0.7 + 0.3 * Math.sin(x * 1.7 + Math.sin(z * 0.9) * 2) * Math.sin(z * 1.3);
                dust[j * nx + i] = Math.max(0, 1 - e / (2 * rag)) * (0.6 + 0.4 * CarPark.hash(Math.floor(x / 3), Math.floor(z / 3), 7));
            }
        }
        for (let k = 0; k < nx * nz; k++) {
            data[k * 4] = Math.round(oil[k] * 255);
            data[k * 4 + 1] = Math.round(Math.min(1, wear[k]) * 255);
            data[k * 4 + 2] = Math.round(Math.max(0, Math.min(1, patch[k])) * 255);
            data[k * 4 + 3] = Math.round(Math.max(0, dust[k] - wear[k]) * 255);
        }
        return { data, nx, nz, box: [bx, bz, nx * cell, nz * cell] };
    }

    // The shader's own noise and the asphalt's tone over it, shared by the area and its paint. The noise reads metres from
    // the detail map's corner (cpP), and the hash is a sine-free one (LandShade's): a sine of thousands lost its float
    // precision on the GPU, and the tone fields and the paint's wear came out flat
    static get GLSL() {
        return `
uniform sampler2D cpDetail;
uniform vec4 cpBox;
varying vec2 vCpXZ;
float cpHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cpNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(cpHash(i), cpHash(i + vec2(1.0, 0.0)), u.x), mix(cpHash(i + vec2(0.0, 1.0)), cpHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;
    }

    // The slabs over the asphalt's own tone: washed concrete, its stones showing (a speckle that fades to its mean with
    // distance), each slab a little lighter or darker, red ones between cpRed.x and cpRed.y back from the heads of the
    // bays, and a tar joint at each edge as wide as it is on the ground or, far off, thinned out
    static get SLABS() {
        return `
    vec2 cpQ = cpP - cpSlab.xy;
    cpQ = vec2(dot(cpQ, cpSlab.zw), dot(cpQ, vec2(-cpSlab.w, cpSlab.z))) / ${CarPark.SLAB_M.toFixed(1)};
    vec2 cpCell = floor(cpQ), cpIn = (0.5 - abs(fract(cpQ) - 0.5)) * ${CarPark.SLAB_M.toFixed(1)};
    float cpPix = max(length(dFdx(cpP)), length(dFdy(cpP)));
    float cpFine = 1.0 - smoothstep(0.005, 0.02, cpPix);
    float cpStone = (cpNoise(cpP * 120.0) - 0.5) * 0.3 + (cpNoise(cpP * 260.0 + 9.0) - 0.5) * 0.4 - 0.5 * smoothstep(0.86, 0.95, cpNoise(cpP * 135.0 + 3.0));
    float cpBack = (cpCell.y + 0.5) * ${CarPark.SLAB_M.toFixed(1)};
    float cpIsRed = step(cpRed.x, cpBack) * step(cpBack, cpRed.y);
    vec3 cpConcrete = mix(vec3(0.262, 0.216, 0.157), vec3(0.255, 0.168, 0.132), cpIsRed);
    cpConcrete *= (1.0 + 0.16 * (cpHash(cpCell + 40.0) - 0.5)) * (1.0 + 0.14 * (cpNoise(cpP * 0.5) - 0.5) + 0.10 * (cpNoise(cpP * 2.3 + 3.3) - 0.5));
    cpConcrete *= (1.0 + cpStone * cpFine) * (1.0 - 0.6 * cpD.r * (0.75 + 0.5 * cpNoise(cpP * 3.1))) * (1.0 - 0.16 * cpD.g);
    float cpWide = 0.009 + 0.005 * cpNoise(cpP * 3.0);
    float cpJoint = (1.0 - smoothstep(cpWide, cpWide + max(cpPix, 0.004), min(cpIn.x, cpIn.y))) * min(1.0, 2.0 * cpWide / max(cpPix, 0.001));
    diffuseColor.rgb = mix(mix(cpConcrete, vec3(0.30, 0.285, 0.26), cpD.a * 0.35), vec3(0.022), cpJoint * 0.9);`;
    }

    static injectVertex(shader) {
        shader.vertexShader = `varying vec2 vCpXZ;\n${shader.vertexShader}`.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
    vCpXZ = (modelMatrix * vec4(transformed, 1.0)).xz;`);
    }

    // The area's material: the asphalt of the road's family (its texture, normal map and light, the haze), toned by the
    // area's detail map and three fields of noise, its roughness taken down where oil and tyres polish it. One per area
    // (its own map); one program for all
    static material(detail, slabs = null) {
        const t = typeof RoadSurface !== 'undefined' ? RoadSurface.textures() : null;
        const material = new THREE.MeshStandardMaterial({ map: t ? t.asphalt.map : null, normalMap: t ? t.asphalt.normal : null, vertexColors: true, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        material.name = 'carpark-area';
        if (typeof LandShade !== 'undefined') LandShade.patch(material, { paved: true });
        const texture = new THREE.DataTexture(detail.data, detail.nx, detail.nz, THREE.RGBAFormat);
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        const uniforms = { cpDetail: { value: texture }, cpBox: { value: new THREE.Vector4(...detail.box) } };
        if (slabs) Object.assign(uniforms, { cpSlab: { value: new THREE.Vector4(slabs.x - detail.box[0], slabs.z - detail.box[1], slabs.ux, slabs.uz) }, cpRed: { value: new THREE.Vector2(slabs.redFrom, slabs.redTo) } });
        material.userData.carpark = uniforms;
        const before = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before(shader, renderer);
            Object.assign(shader.uniforms, uniforms);
            CarPark.injectVertex(shader);
            shader.fragmentShader = `${CarPark.GLSL}\n${slabs ? 'uniform vec4 cpSlab;\nuniform vec2 cpRed;\n' : ''}${shader.fragmentShader}`
                .replace('#include <map_fragment>', `#include <map_fragment>
    vec2 cpP = vCpXZ - cpBox.xy;
    vec4 cpD = texture2D(cpDetail, cpP / cpBox.zw);
    float cpTone = 1.0 + 0.12 * (cpNoise(cpP * 0.45) - 0.5) + 0.16 * (cpNoise(cpP * 0.08 + 7.1) - 0.5) + 0.08 * (cpNoise(cpP * 2.3 + 3.3) - 0.5);
    cpTone *= 1.0 + (cpD.b - 0.5) * 1.2;
    // (a grain of stones and binder at 0.15 to 0.3 m over the texture's own: up close it read as one fine noise)
    cpTone *= 1.0 + 0.10 * (cpNoise(cpP * 6.0 + 1.7) - 0.5) + 0.06 * (cpNoise(cpP * 3.0 + 4.1) - 0.5);
    cpTone *= 1.0 - 0.85 * cpD.r * (0.75 + 0.5 * cpNoise(cpP * 3.1));
    cpTone *= 1.0 - 0.3 * cpD.g;
    // (the area's asphalt as dark as the ride's beside it: the bare texture read a step lighter)
    diffuseColor.rgb *= cpTone * 0.84;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.285, 0.26), cpD.a * 0.45 * (0.6 + 0.4 * cpNoise(cpP * 0.9)));${slabs ? CarPark.SLABS : ''}`)
                .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
    roughnessFactor *= 1.0 - 0.4 * cpD.r - 0.12 * cpD.g;`);
        };
        material.customProgramCacheKey = () => (slabs ? 'carpark-slabs-2' : 'carpark-area-2');
        return material;
    }

    // The paint's material: white road paint worn through by a noise (each line's wear in its vertex colour's green
    // channel's complement is read from `cpWear`), on the area's detail map so oil dims it too
    static paintMaterial(detail) {
        const paint = typeof PlaceMesh !== 'undefined' ? PlaceMesh.KIT.colors.paint : [0.88, 0.88, 0.84];
        const material = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(paint[0], paint[1], paint[2], THREE.SRGBColorSpace), roughness: 0.8, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
        material.name = 'carpark-paint';
        if (typeof LandShade !== 'undefined') LandShade.patch(material);
        const texture = new THREE.DataTexture(detail.data, detail.nx, detail.nz, THREE.RGBAFormat);
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearFilter;
        texture.needsUpdate = true;
        const uniforms = { cpDetail: { value: texture }, cpBox: { value: new THREE.Vector4(...detail.box) } };
        const before = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before(shader, renderer);
            Object.assign(shader.uniforms, uniforms);
            CarPark.injectVertex(shader);
            shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float cpWear;\nvarying float vCpWear;\nvarying float vCpYellow;\nvoid main() {\n    vCpYellow = step(1.5, cpWear);\n    vCpWear = cpWear - 2.0 * vCpYellow;');
            shader.fragmentShader = `${CarPark.GLSL}\nvarying float vCpWear;\nvarying float vCpYellow;\n${shader.fragmentShader}`
                .replace('#include <map_fragment>', `#include <map_fragment>
    vec2 cpP = vCpXZ - cpBox.xy;
    // (worn in patches a metre or so long, ragged only at their edges: a fine noise alone read as scattered dots)
    float cpGrain = cpNoise(cpP * 1.3 + 5.0) * 0.7 + cpNoise(cpP * 9.0) * 0.3;
    vec4 cpD = texture2D(cpDetail, cpP / cpBox.zw);
    // (where it is worn the asphalt shows through it, and it goes only in specks: cut out at the patch's edge, a line
    // was a row of dashes from a few metres off)
    float cpWorn = vCpWear * 0.55 + cpD.g * 0.3, cpGone = 1.0 - smoothstep(cpWorn - 0.06, cpWorn + 0.14, cpGrain);
    float cpNear = 1.0 - smoothstep(6.0, 20.0, length(vViewPosition));
    if (cpNoise(cpP * 31.0) < cpGone * 0.3 * cpNear) discard;
    float cpFade = min(0.82, 0.15 + cpWorn + cpGone * 0.45);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.38, 0.06), vCpYellow);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.23, 0.23, 0.22), cpFade) * (1.0 - 0.5 * cpD.r);`);
        };
        material.customProgramCacheKey = () => 'carpark-paint-3';
        return material;
    }

    // The paint as triangles: each line a strip LINE.widthM wide in pieces of LINE.pieceM, each corner on the area's
    // surface (heightAt) lifted LINE.liftM over the area as drawn: {positions, wear} (a yellow line's wear 2 more)
    static linesGeometry(lines, heightAt) {
        const L = CarPark.LINE, positions = [], wear = [];
        for (const line of lines) {
            const widthM = line.widthM || L.widthM;
            const fx = Math.sin(line.heading), fz = Math.cos(line.heading), sx = fz * widthM / 2, sz = -fx * widthM / 2;
            const pieces = Math.max(1, Math.ceil(line.lengthM / L.pieceM));
            const x0 = line.x - fx * line.lengthM / 2, z0 = line.z - fz * line.lengthM / 2;
            const point = (t, side) => {
                const x = x0 + fx * line.lengthM * t + sx * side, z = z0 + fz * line.lengthM * t + sz * side;
                return [x, heightAt(x, z) + StopArea.UP_M + L.liftM, z];
            };
            for (let k = 0; k < pieces; k++) {
                const a = point(k / pieces, -1), b = point(k / pieces, 1), c = point((k + 1) / pieces, 1), d = point((k + 1) / pieces, -1);
                // (wound to face up)
                for (const p of [a, c, b, a, d, c]) { positions.push(...p); wear.push(line.yellow ? line.wear + 2 : line.wear); }
            }
        }
        return { positions, wear };
    }

    // The props by the way in: a waste bin and an info board (two posts, a framed panel, no text), each solid:
    // {positions, shades, solids}
    static propsGeometry(area, plan, heightAt, roads = null, avoid = []) {
        const out = { positions: [], shades: [] }, solids = [];
        if (typeof RoadMesh === 'undefined' || typeof PlaceMesh === 'undefined') return { ...out, solids };
        const stop = area.stop, C = PlaceMesh.KIT.colors;
        const clear = CarPark.keepClear(area, roads);
        const taken = plan.bays;
        const inWay = CarPark.bikeWays(stop);
        // A spot inside the outline, 1.2 m in from its edge, near the way in and clear of the bays, the road, the slots
        const path = (stop.path || []).map(([x, z]) => ({ x, z }));
        const entry = path.length ? path[path.length - 1] : { x: stop.x, z: stop.z };
        const free = (x, z, r) => StopArea.inside(area.ring, x, z) && CarPark.edgeIn(area.ring, x, z) >= 0.8 && CarPark.edgeIn(area.ring, x, z) <= 2.2 && !clear(x, z)
            && !taken.some(b => Math.hypot(b.x - x, b.z - z) < Math.max(b.widthM, b.lengthM) / 2 + r)
            && !(stop.slots || []).some(s => Math.hypot(s.x - x, s.z - z) < 3)
            && !avoid.some(w => Math.hypot(w.x - x, w.z - z) < w.along / 2 + 1 + r)
            && !CarPark.onWayOut(stop, x, z, 0, 1.6, 1.6)
            && !inWay({ x, z, heading: 0, along: 1.6, across: 1.6 })
            && !path.some((p, k) => k + 1 < path.length && CarPark.segDist(x, z, p, path[k + 1]) < 2.5);
        const spots = [];
        const [x0, z0, x1, z1] = area.box;
        for (let x = x0; x <= x1; x += 1) for (let z = z0; z <= z1; z += 1) if (free(x, z, 1)) spots.push({ x, z, d: Math.hypot(x - entry.x, z - entry.z) });
        spots.sort((a, b) => a.d - b.d);
        // (by a kerb where there is one: a place by the edge that lies open to the road beside it was the middle of one
        // wide asphalt, and the bin of the Oberalp stood alone in it)
        const byKerb = spots.filter(s => CarPark.onKerb(area, s.x, s.z, 2.4));
        if (byKerb.length) spots.splice(0, spots.length, ...byKerb);
        const look = CarPark.lookOf(stop);
        const first = look && look.bin ? { x: look.bin[0], z: look.bin[1] } : spots[0];
        const second = first ? spots.find(s => Math.hypot(s.x - first.x, s.z - first.z) > 4) : null;
        // (each faces into the area: away from the nearest edge)
        const facing = (x, z) => {
            let best = null;
            for (let k = 0; k < 16; k++) {
                const h = k * Math.PI / 8, e = CarPark.edgeIn(area.ring, x + Math.sin(h), z + Math.cos(h));
                if (!best || e > best.e) best = { h, e };
            }
            return best.h;
        };
        if (first) {
            const y = heightAt(first.x, first.z) + StopArea.UP_M, drum = look ? !!look.bin : CarPark.hash(Math.round(stop.x), Math.round(stop.z), 11) < 0.5, r = drum ? 0.4 : 0.22;
            if (drum) CarPark.drumBin(out, first.x, y, first.z);
            else {
            PlaceMesh.round(out, [first.x, y, first.z], [first.x, y + 0.25, first.z], 0.04, C.metal);
            PlaceMesh.round(out, [first.x, y + 0.25, first.z], [first.x, y + 0.83, first.z], r, C.bin, true);
            PlaceMesh.round(out, [first.x, y + 0.83, first.z], [first.x, y + 0.88, first.z], r + 0.02, C.metal, true);
            }
            solids.push({ x: first.x, z: first.z, heading: 0, along: 2 * r + 0.01, across: 2 * r + 0.01, label: 'waste bin' });
        }
        if (second) {
            const h = facing(second.x, second.z), y = heightAt(second.x, second.z) + StopArea.UP_M;
            const sx = Math.cos(h), sz = -Math.sin(h);
            for (const side of [-0.6, 0.6]) RoadMesh.box(out, second.x + sx * side, y + 1.0, second.z + sz * side, 0.08, 2.0, 0.08, h, C.metal);
            // (the panel: a frame of timber round a plain board, tilted back a little is not drawn: it stands upright)
            RoadMesh.box(out, second.x, y + 1.45, second.z, 1.36, 0.9, 0.06, h, C.wood);
            RoadMesh.box(out, second.x + Math.sin(h) * 0.035, y + 1.45, second.z + Math.cos(h) * 0.035, 1.2, 0.76, 0.01, h, [0.78, 0.76, 0.7]);
            CarPark.boardFace(out, second.x, y + 1.45, second.z, h);
            RoadMesh.box(out, second.x, y + 1.96, second.z, 1.5, 0.08, 0.3, h, C.wood);
            solids.push({ x: second.x, z: second.z, heading: h, along: 0.3, across: 1.4, label: 'info board' });
        }
        // (what stands so far is steel, timber and paint; the kerb is stone)
        out.bare = [[0, out.positions.length]];
        CarPark.kerb(out, area, heightAt);
        return { ...out, solids };
    }

    // What the board shows, as flat pieces on its panel (1.2 m by .76): a walking map of the valley under a red heading,
    // with a lake, a road and two paths, and beside it a picture of the peaks over rows of text too small to read
    static boardFace(out, x, y, z, h, across = 1, up = 1) {
        const c = Math.cos(h), s = Math.sin(h);
        // (a piece: its middle on the panel, across to the reader's right and up; its size; how far it lies out)
        const at = (u, v, w) => [x + u * across * c + w * s, y + v * up, z - u * across * s + w * c];
        const flat = (u, v, wide, high, out_, color) => RoadMesh.quad(out, at(u - wide / 2, v + high / 2, out_), at(u + wide / 2, v + high / 2, out_), at(u + wide / 2, v - high / 2, out_), at(u - wide / 2, v - high / 2, out_), color);
        const line = (points, wide, out_, color) => {
            for (let i = 1; i < points.length; i++) {
                const [a, b] = [points[i - 1], points[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * wide / 2, ny = (b[0] - a[0]) / l * wide / 2;
                RoadMesh.quad(out, at(a[0] + nx, a[1] + ny, out_), at(b[0] + nx, b[1] + ny, out_), at(b[0] - nx, b[1] - ny, out_), at(a[0] - nx, a[1] - ny, out_), color);
            }
        };
        const red = [0.5, 0.05, 0.04], ink = [0.16, 0.16, 0.17];
        flat(0, 0.33, 1.16, 0.08, 0.046, red);
        flat(-0.38, 0.33, 0.34, 0.028, 0.05, [0.85, 0.84, 0.8]);
        flat(-0.2, -0.04, 0.74, 0.6, 0.046, [0.42, 0.52, 0.3]);
        for (const [u, v, wide, high, color] of [[-0.42, 0.14, 0.26, 0.2, [0.55, 0.56, 0.5]], [0.06, 0.16, 0.2, 0.16, [0.56, 0.57, 0.52]], [-0.02, -0.24, 0.3, 0.16, [0.24, 0.38, 0.22]], [-0.44, -0.2, 0.18, 0.2, [0.26, 0.4, 0.24]], [-0.28, -0.06, 0.2, 0.08, [0.2, 0.42, 0.62]]]) flat(u, v, wide, high, 0.05, color);
        line([[-0.55, -0.3], [-0.36, -0.16], [-0.14, -0.14], [-0.1, 0.02], [0.02, 0.05], [0.15, 0.24]], 0.016, 0.054, [0.85, 0.62, 0.1]);
        line([[-0.14, -0.14], [0.06, -0.1], [0.14, -0.28]], 0.008, 0.054, red);
        line([[-0.36, -0.16], [-0.46, 0.02], [-0.34, 0.2]], 0.008, 0.054, red);
        flat(-0.1, 0.02, 0.03, 0.03, 0.058, red);
        flat(0.37, 0.14, 0.34, 0.22, 0.046, [0.42, 0.6, 0.78]);
        for (const [u, top, wide] of [[0.29, 0.2, 0.16], [0.42, 0.23, 0.2]]) RoadMesh.quad(out, at(u, top, 0.05), at(u + wide / 2, 0.06, 0.05), at(u - wide / 2, 0.06, 0.05), at(u - wide / 4, (top + 0.06) / 2, 0.05), [0.62, 0.64, 0.68]);
        flat(0.37, 0.045, 0.34, 0.03, 0.054, [0.24, 0.38, 0.2]);
        for (let i = 0; i < 9; i++) flat(0.37 - (i % 4 === 3 ? 0.06 : 0), -0.02 - i * 0.034, i % 4 === 3 ? 0.2 : 0.32, 0.012, 0.046, ink);
    }

    // The big round bin of the lookout's photos: a dark green drum with ribs, a red lid with a pale rim and a notice on it
    static drumBin(out, x, y, z) {
        const green = [0.1, 0.17, 0.12], R = (y0, y1, r, c, caps = false) => PlaceMesh.round(out, [x, y + y0, z], [x, y + y1, z], r, c, caps);
        R(0, 1.02, 0.38, green, true);
        for (const h of [0.18, 0.5, 0.84]) R(h, h + 0.05, 0.4, [0.13, 0.21, 0.15], true);
        R(1.02, 1.07, 0.41, [0.62, 0.55, 0.5], true);
        R(1.07, 1.27, 0.39, [0.55, 0.16, 0.13], true);
        R(1.27, 1.31, 0.33, [0.66, 0.6, 0.56], true);
    }

    // A kerb of granite along the outline where it is the area's outer edge (not its mouth, not the ride): KERB.widthM
    // wide, KERB.heightM over the surface, in pieces of KERB.pieceM laid on it, its top a little lighter. The edge
    // between the asphalt and the grass reads as laid, not as a cut
    static get KERB() { return { widthM: 0.16, heightM: 0.1, pieceM: 1.5, color: [0.5, 0.5, 0.48] }; }
    static kerb(out, area, heightAt) {
        const K = CarPark.KERB;
        for (const { x, z, heading, along } of CarPark.kerbPieces(area)) {
            const y = heightAt(x, z) + StopArea.UP_M;
            const shade = 0.92 + 0.16 * CarPark.hash(Math.round(x * 3), Math.round(z * 3), 3);
            RoadMesh.box(out, x, y + K.heightM / 2 - 0.05, z, K.widthM, K.heightM + 0.1, along - 0.02, heading, K.color.map(c => c * shade));
        }
    }

    // Where its pieces lie: [{x, z (the middle), heading, along (m)}]
    static kerbPieces(area) {
        const K = CarPark.KERB, ring = area.ring, out = [];
        for (let i = 0; i < ring.length; i++) {
            const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
            const len = Math.hypot(bx - ax, bz - az);
            if (len < 0.3) continue;
            let ox = (bz - az) / len, oz = -(bx - ax) / len;
            if (StopArea.inside(ring, (ax + bx) / 2 + ox * 0.05, (az + bz) / 2 + oz * 0.05)) { ox = -ox; oz = -oz; }
            const n = Math.max(1, Math.round(len / K.pieceM));
            for (let k = 0; k < n; k++) {
                const t = (k + 0.5) / n, x = ax + (bx - ax) * t - ox * K.widthM / 2, z = az + (bz - az) * t - oz * K.widthM / 2;
                // (only where nothing of the area or the road lies past the outline)
                if (area.paved(x + ox * 0.6, z + oz * 0.6) || area.roadOut(x, z) < 1.5) continue;
                out.push({ x, z, heading: Math.atan2(bx - ax, bz - az), along: len / n });
            }
        }
        return out;
    }

    // Whether (x, z) is within `m` metres of a kerb laid round an area: a way in goes through the opening, not over it
    static onKerb(area, x, z, m) {
        const list = area.kerbs || (area.kerbs = CarPark.kerbPieces(area));
        return list.some(k => {
            const dx = x - k.x, dz = z - k.z, s = Math.sin(k.heading), c = Math.cos(k.heading);
            return Math.hypot(Math.max(0, Math.abs(dx * s + dz * c) - k.along / 2), dx * c - dz * s) < m;
        });
    }

    static segDist(x, z, a, b) {
        const dx = b.x - a.x, dz = b.z - a.z, run = dx * dx + dz * dz;
        const t = run ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / run)) : 0;
        return Math.hypot(a.x + dx * t - x, a.z + dz * t - z);
    }

    // The car parks of a world's stop areas: their layouts, the area materials, the paint and props meshes (added to
    // `group`), the parked vehicles (ParkedCars) and the solids the bike can ride into (`at`)
    // `roads(x, z, margin)`: whether a road's carriageway lies within `margin` of (x, z) (the world's carriageways)
    // `planned`: the lots already laid out, by area (lotOf)
    constructor(areas, group, roads = null, planned = new Map()) {
        this.areas = areas || [];
        this.group = group;
        this.roads = roads;
        this.lots = [];
        this.solids = [];
        this.triangles = 0;
        for (const area of this.areas) this.lots.push(planned.get(area) || CarPark.lotOf(area, roads));
        this.parked = typeof ParkedCars !== 'undefined' ? new ParkedCars(this.lots) : null;
        if (this.parked) this.solids.push(...this.parked.solids);
    }

    // Where an area's slabs lie, or null for asphalt: a joint's crossing, the way they run, and between which distances
    // back from the bays' heads they are red (the side of the row its bays lie on)
    static slabsOf(area, plan) {
        if (CarPark.surfaceOf(area.stop) !== 'concrete') return null;
        const look = CarPark.lookOf(area.stop), f = plan.frame || CarPark.axes(area.ring)[2], r = plan.row;
        if (!r) return { x: f.cx, z: f.cz, ux: f.ux, uz: f.uz, redFrom: 0, redTo: -1 };
        const own = look && look.slabs, a = (r.bay - r.bearing) * Math.PI / 180;
        // (the row's bays lie on the left of the way it runs where they turn right to it)
        const left = Math.sin(a) > 0 ? 1 : -1, way = own && own.bearing * Math.PI / 180;
        const ux = left * (own ? Math.sin(way) : f.ux), uz = left * (own ? -Math.cos(way) : f.uz);
        const nx = -uz, nz = ux, away = ux * 0 + (nx * Math.sin(r.bay * Math.PI / 180) - nz * Math.cos(r.bay * Math.PI / 180)) < 0 ? 1 : -1;
        return { x: own ? own.x : r.x, z: own ? own.z : r.z, ux: ux * away, uz: uz * away, redFrom: 0, redTo: 2 * CarPark.SLAB_M };
    }

    static lotOf(area, roads) { return CarPark.whole(CarPark.lotSteps(area, roads)); }

    static *lotSteps(area, roads) {
        const plan = yield* CarPark.layoutSteps(area, roads);
        yield;
        return { area, plan, detail: CarPark.detail(area, plan) };
    }

    // The area's material for one area (StopArea.meshes asks here)
    materialFor(area) {
        const lot = this.lots.find(l => l.area === area);
        if (!lot) return null;
        lot.material = lot.material || CarPark.material(lot.detail, CarPark.slabsOf(area, lot.plan));
        return lot.material;
    }

    // The paint and props of every lot, as meshes under the group, and the vehicles. heightAt(area, x, z): the area's
    // surface (StopArea.heightAt)
    // `land(x, z)`: the ground as drawn, for what stands round the area (StopFurniture)
    build(land = null) {
        if (typeof THREE === 'undefined') return [];
        const meshes = [];
        for (const lot of this.lots) {
            const at = (x, z) => lot.area.heightAt(x, z);
            const g = CarPark.linesGeometry(lot.plan.lines, at);
            if (g.positions.length) {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
                geometry.setAttribute('cpWear', new THREE.Float32BufferAttribute(g.wear, 1));
                geometry.computeVertexNormals();
                const mesh = new THREE.Mesh(geometry, CarPark.paintMaterial(lot.detail));
                mesh.name = 'carpark-paint';
                mesh.receiveShadow = true;
                mesh.userData.stop = lot.area.stop.id;
                meshes.push(mesh);
                this.triangles += g.positions.length / 9;
            }
            const own = CarPark.lookOf(lot.area.stop);
            if (own && own.yard) continue;
            const p = CarPark.propsGeometry(lot.area, lot.plan, at, this.roads, this.parked ? this.parked.solids : []);
            this.solids.push(...p.solids);
            if (typeof StopFurniture !== 'undefined') {
                const round = StopFurniture.dress(p, lot.area, CarPark.lookOf(lot.area.stop), at, land, this.roads, this.solids);
                this.solids.push(...round.solids);
                meshes.push(...round.meshes);
                for (const mesh of round.meshes) this.triangles += mesh.geometry.index.count / 3;
            }
            if (p.positions.length && typeof RoadMesh !== 'undefined') {
                const mesh = RoadMesh.mesh(RoadMesh.bare(RoadMesh.geometry(p.positions, p.shades), p.bare), 'carpark-props');
                mesh.castShadow = true;
                mesh.userData.stop = lot.area.stop.id;
                meshes.push(mesh);
                this.triangles += p.positions.length / 9;
            }
        }
        if (this.parked) meshes.push(this.parked.group);
        // (laid in world metres about the origin: Game.classifyMeshes' distance cull reads a mesh's own origin)
        for (const mesh of meshes) { mesh.userData.skipCulling = true; this.group.add(mesh); }
        return meshes;
    }

    // Each frame's bike position: the vehicles' levels of detail
    // (`there`: another place than the bike's, a film's camera's. `cut`: the picture has just turned to it or back, and
    // what stands there is drawn at once, without a fade)
    update(position, there = false, cut = false) {
        if (this.parked) this.parked.update(position, there, cut);
    }

    // The triangles drawn now: the paint, the props and the vehicles shown
    get drawnTriangles() { return this.triangles + (this.parked ? this.parked.triangles : 0); }

    // The solid whose footprint (x, z) is in or within `margin` of: {x, z, heading, along, across, label}, or null
    at(x, z, margin = 0) {
        for (const w of this.solids) {
            if (w.struck && (w.struck.over || w.struck.wrecked)) continue;
            const dx = x - w.x, dz = z - w.z;
            if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
            if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return this.breaks(w);
        }
        return null;
    }

    // What gives way when a bike rides into it, told how (Vehicle.worldHouse): a parked vehicle, a bin, a board
    breaks(w) {
        if (w.strike || typeof Struck === 'undefined' || !Struck.RULE[w.label]) return w;
        const props = () => this.group.children.filter(mesh => mesh.name === 'carpark-props');
        if (w.parked) w.strike = (vehicle) => this.parked.strike(w, vehicle);
        else w.strike = (vehicle, ground) => Struck.prop(this.group, props(), w, vehicle, ground);
        return w;
    }

    // A new ride: everything stands again, whole
    mend() {
        for (const w of this.solids) if (w.struck) {
            Object.assign(w, w.was);
            if (w.parked && w.parked.mesh) w.parked.mesh.visible = true;
            Struck.mend(w);
        }
        if (this.parked) for (const v of this.parked.vehicles) if (v.struck) { v.struck = false; this.parked.last = null; }
    }
}

// ParkedCars: the vehicles parked in a share of a car park's bays, the same on every ride (each area's id seeds them).
// Static, instanced, by level of detail: within NEAR_M of the bike the nearest NEAR_MOST of them drawn as the
// traffic's own models (CarModels' files, merged by material: their paint takes each car's colour), the next MID_MOST
// out to MID_M as each kind's light model (about 1 000 triangles, two draws a kind), the rest out to FAR_M as a low
// model of a few dozen faces (`proxy`), none past it. Boxes from the fifth car on stood beside the riders in the
// picture that ends a leg.
class ParkedCars {
    // The share of the car bays taken, by a hash of the area, and of the coach bays
    static get SHARE() { return { carMin: 0.62, carMost: 0.88, coachMin: 0.5, coachMost: 1 }; }
    // The kinds and their shares of the cars; a camper van and a van stand in a car bay
    static get MIX() { return [['hatchback', 0.06], ['estate', 0.06], ['sports', 0.03], ['van', 0.14], ['camper', 0.14], ['hatch05', 0.08], ['saloon00', 0.03], ['crossover', 0.05], ['tourer05', 0.12], ['saloon12', 0.08], ['coupe00', 0.05], ['offroader', 0.06], ['popup', 0.05], ['flatsix', 0.05]]; }
    // Each kind's file (assets/cars)
    static get FILES() { return { hatchback: 'assets/cars/hatchback.glb', estate: 'assets/cars/estate.glb', van: 'assets/cars/van.glb', sports: 'assets/cars/sports.glb', coach: 'assets/cars/coach.glb', camper: 'assets/cars/camper.glb', sidecar: 'assets/lookout/sidecar.glb', ...ParkedCars.SHAPES }; }
    // The traffic's cars of known shapes that are parked too, each with its far level in its own file
    static get SHAPES() { return { hatch05: 'assets/cars/hatch05.glb', saloon00: 'assets/cars/saloon00.glb', tourer05: 'assets/cars/tourer05.glb', saloon12: 'assets/cars/saloon12.glb', coupe00: 'assets/cars/coupe00.glb', crossover: 'assets/cars/crossover.glb', offroader: 'assets/cars/offroader.glb', popup: 'assets/cars/popup.glb', flatsix: 'assets/cars/flatsix.glb', flatsix84: 'assets/cars/flatsix84.glb' }; }
    // Each kind's light model (the sports car's is in its own file: body_far, wheel_far)
    static get LIGHT_FILES() { return { hatchback: 'assets/cars/hatchback_far.glb', estate: 'assets/cars/estate_far.glb', van: 'assets/cars/van_far.glb', sports: 'assets/cars/sports.glb', coach: 'assets/cars/coach_far.glb', camper: 'assets/cars/camper_far.glb', sidecar: 'assets/lookout/sidecar.glb', ...ParkedCars.SHAPES }; }
    // Body colours, sRGB (the traffic's colours and a few more of the parked kind: silver, white, black, dark blue)
    static get COLORS() { return [0xf5f5f5, 0xc0c4c8, 0x1c1c1e, 0x2a3f6b, 0x8e1b1b, 0x606060, 0x2f5d3a, 0xb7b9b4, 0xd8d0c0, 0x7a2e2e, 0x3d4b57, 0xe8e6e0]; }
    // A camper van's white body and a coach's
    static get CAMPER_COLORS() { return [0xf2f0ea, 0xe8e4da, 0xdfe2e4]; }
    static get COACH_COLORS() { return [0xf4f4f2, 0x23406e, 0xb8bcc0, 0x7d1f24]; }
    static get NEAR_M() { return 45; }
    static get NEAR_MOST() { return 4; }
    // (`filmed`, set by a stop's film: its lens is low among them, and in the light models they looked like boxes)
    static get FILM_MOST() { return 12; }
    // (`lite`, set by the graphics level: fewer light models on a phone's)
    static get MID_M() { return 140; }
    static get MID_MOST() { return ParkedCars.lite ? 16 : 56; }
    static get FAR_M() { return 900; }
    // The bike moves this far before the levels are chosen again
    static get STEP_M() { return 8; }

    constructor(lots) {
        this.vehicles = [];
        this.solids = [];
        this.bikes = [];
        this.triangles = 0;
        this.group = typeof THREE !== 'undefined' ? new THREE.Group() : null;
        if (this.group) this.group.name = 'world-parked';
        for (const { area, plan } of lots) this.fill(area, plan);
        this.last = null;
        this.near = new Map();
        this.mid = new Map();
        this.far = new Map();
        this.levels = this.group ? new FadeLevels(() => this.write()) : null;
        if (this.group) this.build();
    }

    // The vehicles of one area: a share of its bays, each a kind and a colour, nose in or backed in
    fill(area, plan) {
        const S = ParkedCars.SHARE, random = CarPark.random(`${area.stop.id}:parked`);
        const carShare = S.carMin + (S.carMost - S.carMin) * random(), coachShare = S.coachMin + (S.coachMost - S.coachMin) * random();
        const pick = (list) => {
            let r = random();
            for (const [kind, share] of list) { if (r < share) return kind; r -= share; }
            return list[list.length - 1][0];
        };
        const look = CarPark.lookOf(area.stop), named = (look && look.parked) || [];
        for (const v of named) {
            const heading = Math.PI - v.bearing * Math.PI / 180, size = ParkedCars.size(v.kind);
            this.vehicles.push({ x: v.x, z: v.z, ...ParkedCars.stand(area, v.x, v.z, heading, size), heading, kind: v.kind, color: v.color || 0xffffff, area: area.stop.id });
            this.solids.push({ x: v.x, z: v.z, heading, along: size[2], across: size[0], label: v.kind === 'sidecar' ? 'parked sidecar outfit' : 'parked car', parked: this.vehicles[this.vehicles.length - 1] });
        }
        // (and the other riders' bikes, each its own model: ParkedCars.standBikes)
        const inWay = CarPark.bikeWays(area.stop);
        for (const b of (look && look.bikes) || []) {
            // (none on this leg's way in: legs come to one stop from different sides)
            if (inWay({ x: b.x, z: b.z, heading: b.heading, along: 2.1, across: 0.75 })) continue;
            this.bikes.push({ ...b, y: area.heightAt(b.x, b.z) + StopArea.UP_M });
            this.solids.push({ x: b.x, z: b.z, heading: b.heading, along: 2.1, across: 0.75, label: 'parked bike', parked: this.bikes[this.bikes.length - 1] });
        }
        for (const bay of plan.bays) {
            // (a bay a vehicle stands in by name is taken)
            if (named.some(v => Math.hypot(v.x - bay.x, v.z - bay.z) < 1.6)) continue;
            // (and one its look keeps free, by its number along the row, is empty)
            if (look && look.empty && look.empty.includes(bay.k)) continue;
            // (and one the group's bikes share)
            if ((area.stop.slots || []).some(s => s.bay && Math.hypot(s.x - bay.x, s.z - bay.z) < 2)) continue;
            // (nor on the way the player rides out)
            if (CarPark.onWayOut(area.stop, bay.x, bay.z, bay.heading, bay.lengthM, bay.widthM)) continue;
            if (random() >= (bay.kind === 'coach' ? coachShare : carShare)) continue;
            const own = bay.kind === 'coach' ? 'coach' : pick(ParkedCars.MIX), high = own === 'van' || own === 'camper';
            const kind = high && look && look.low > Math.hypot(bay.x - area.stop.x, bay.z - area.stop.z) ? 'tourer05' : own;
            const palette = kind === 'coach' ? ParkedCars.COACH_COLORS : kind === 'camper' ? ParkedCars.CAMPER_COLORS : ParkedCars.COLORS;
            const color = palette[Math.floor(random() * palette.length)];
            // (a car in a bay: nose in mostly, some backed in, a little off the bay's middle; a coach along its bay)
            const back = bay.kind === 'car' && random() < 0.25;
            // (a car a little askew and off the middle; a van, a camper van and a coach, wide for their bays, square in them)
            const loose = kind !== 'van' && kind !== 'camper' && kind !== 'coach';
            const heading = bay.heading + (back ? Math.PI : 0) + (loose ? (random() - 0.5) * 0.04 : 0);
            const size = ParkedCars.size(kind);
            const fx = Math.sin(bay.heading), fz = Math.cos(bay.heading);
            const shift = bay.kind === 'car' ? (bay.lengthM - size[2]) / 2 - 0.25 : 0;
            const side = loose ? (random() - 0.5) * 0.2 : 0;
            const x = bay.x + fx * shift + fz * side, z = bay.z + fz * shift - fx * side;
            // (none that sticks out of its bay into the way of a bike coming in, or onto a place the group sets off from)
            if (inWay({ x, z, heading, along: size[2], across: size[0] })) continue;
            // (nor on a bank between two levels of a lot, where the map's outline has bays and nobody could leave a car)
            const stood = ParkedCars.stand(area, x, z, heading, size);
            if (Math.max(Math.abs(stood.pitch), Math.abs(stood.roll)) > ParkedCars.STEEP_MOST) continue;
            this.vehicles.push({ x, z, ...stood, heading, kind, color, area: area.stop.id });
            this.solids.push({ x, z, heading, along: size[2], across: size[0], label: kind === 'coach' ? 'parked coach' : 'parked car', parked: this.vehicles[this.vehicles.length - 1] });
        }
    }

    // The steepest a vehicle is left standing (radians: 9 degrees)
    static get STEEP_MOST() { return 0.157; }

    // How a vehicle stands on the area: {y, pitch, roll}, tilted as the ground under its wheels is
    static stand(area, x, z, heading, size) {
        const stood = WorldGround.stand((a, b) => area.heightAt(a, b), x, z, heading, size[2] * 0.6, size[0] * 0.8) || { y: area.heightAt(x, z), pitch: 0, roll: 0 };
        stood.y += StopArea.UP_M;
        return stood;
    }

    // A kind's size: [width, height, length] in m
    static size(kind) {
        return { hatchback: [1.82, 1.5, 4.28], estate: [1.82, 1.51, 4.7], sports: [1.85, 1.25, 4.4], van: [1.86, 1.95, 4.3], camper: [2.1, 2.75, 6.4], coach: [2.55, 3.6, 12.6], sidecar: [2, 1.2, 2.3],
            hatch05: [1.76, 1.49, 4.23], saloon00: [1.7, 1.43, 4.36], tourer05: [1.78, 1.44, 4.54], saloon12: [1.8, 1.42, 4.62], coupe00: [1.75, 1.4, 4.51], crossover: [1.92, 1.61, 4.68], offroader: [1.79, 1.94, 4.51], popup: [1.68, 1.15, 3.99], flatsix: [1.8, 1.3, 4.46], flatsix84: [1.65, 1.32, 4.29] }[kind] || [1.8, 1.5, 4.3];
    }

    // A kind's low model: boxes and a tapered cabin, its body white (the instance's colour tints it), glass and tyres
    // dark: {positions, shades}
    static proxy(kind) {
        const out = { positions: [], shades: [] };
        if (typeof RoadMesh === 'undefined') return out;
        const [w, h, l] = ParkedCars.size(kind);
        if (kind === 'sidecar') {
            // (the outfit's own colours: the chair on the rider's right, the bike beside it)
            const red = [0.55, 0.03, 0.03], white = [0.85, 0.87, 0.89], blue = [0.03, 0.04, 0.1], black = [0.03, 0.03, 0.03];
            for (const [x, y, z, sx, sy, sz, c] of [[-0.79, 0.27, 0, 0.74, 0.14, 2, blue], [-0.79, 0.42, -0.1, 0.77, 0.17, 1.8, red], [-0.79, 0.57, -0.35, 0.72, 0.14, 1.4, white], [-1.32, 0.5, -0.3, 0.3, 0.18, 0.6, red], [-0.79, 0.84, -0.64, 0.64, 0.3, 0.06, white],
                [0, 0.55, 0.2, 0.36, 0.5, 1.2, white], [0, 0.85, 0.2, 0.34, 0.2, 1.1, red], [0, 0.75, -0.6, 0.3, 0.14, 0.9, black], [0, 0.3, 0.755, 0.14, 0.6, 0.6, black], [0, 0.3, -0.755, 0.17, 0.6, 0.6, black], [-1.335, 0.28, -0.325, 0.18, 0.55, 0.55, black]]) RoadMesh.box(out, x, y, z, sx, sy, sz, 0, c);
            return out;
        }
        // (its glass a grey: as large flat faces with no window that shows a lit inside, the light cars were a fifth
        // darker in the sun than the level they take over from)
        const body = [1, 1, 1], glass = [0.3, 0.31, 0.33], tyre = [0.07, 0.07, 0.07], light = [0.9, 0.85, 0.7], tail = [0.45, 0.05, 0.04];
        const box = (y0, y1, z0, z1, ww, c) => RoadMesh.box(out, 0, (y0 + y1) / 2, (z0 + z1) / 2, ww, y1 - y0, z1 - z0, 0, c);
        const wheelR = kind === 'coach' ? 0.5 : 0.32;
        const axle = kind === 'coach' ? [-l / 2 + 2.6, l / 2 - 2.4] : kind === 'camper' ? [-l / 2 + 1.4, l / 2 - 1.1] : [-l / 2 + 0.85, l / 2 - 0.85];
        for (const z of axle) for (const sx of [-1, 1]) RoadMesh.box(out, sx * (w / 2 - 0.14), wheelR, z, 0.26, wheelR * 2, wheelR * 2, 0, tyre);
        if (kind === 'coach') {
            box(0.35, h * 0.42, -l / 2, l / 2, w, body);
            box(h * 0.42, h * 0.9, -l / 2, l / 2, w * 0.995, glass);
            box(h * 0.9, h, -l / 2 + 0.1, l / 2 - 0.1, w * 0.98, body);
            // (the windscreen's pillars and a band between the windows, in the body's colour)
            for (let z = -l / 2 + 1.6; z < l / 2 - 1; z += 1.6) RoadMesh.box(out, 0, h * 0.66, z, w * 1.004, h * 0.48, 0.12, 0, body);
            RoadMesh.box(out, 0, 0.8, l / 2 + 0.01, w * 0.8, 0.12, 0.02, 0, light);
            RoadMesh.box(out, 0, 0.9, -l / 2 - 0.01, w * 0.85, 0.15, 0.02, 0, tail);
            return out;
        }
        const sill = 0.3, low = kind === 'sports' || kind === 'flatsix' || kind === 'flatsix84' || kind === 'popup', belt = low ? 0.72 : kind === 'offroader' ? 1.2 : kind === 'crossover' ? 1.05 : kind === 'camper' ? 1.1 : 0.85;
        box(sill, belt, -l / 2, l / 2, w, body);
        if (kind === 'van' || kind === 'camper') {
            const roof = kind === 'camper' ? h * 0.8 : h * 0.86, cab = kind === 'camper' ? l / 2 - 1.3 : l / 2 - 0.85;
            // (the window band all round, glass a hair proud of the body, with the body's pillars across it)
            box(belt, roof, -l / 2 + 0.05, cab, w * 1.01, glass);
            box(belt, roof, -l / 2, cab - 0.02, w, body);
            for (const z of kind === 'camper' ? [-l / 2 + 0.08, -l / 2 + 2.2, cab - 0.1] : [-l / 2 + 0.08, cab - 0.1]) RoadMesh.box(out, 0, (belt + roof) / 2, z, w * 1.02, roof - belt, 0.16, 0, body);
            box(roof, h, -l / 2, cab, w * 0.98, body);
            // (the cab: a windscreen sloped by a step, and a camper's bed over it, out over the cab)
            box(belt, belt + (roof - belt) * 0.75, cab, l / 2 - 0.35, w * 0.95, glass);
            if (kind === 'camper') box(roof, h * 0.97, cab - 0.2, l / 2 - 0.2, w * 0.96, body);
        } else {
            const roof0 = -l / 2 + (low ? 1.2 : kind === 'estate' || kind === 'tourer05' || kind === 'offroader' ? 0.3 : 0.55), roof1 = l / 2 - (low ? 1.5 : 1.35);
            box(belt, h, roof0, roof1, w * 0.86, glass);
            box(h - 0.06, h, roof0 + 0.15, roof1 - 0.2, w * 0.84, body);
        }
        RoadMesh.box(out, 0, belt - 0.15, l / 2 + 0.01, w * 0.85, 0.1, 0.02, 0, light);
        RoadMesh.box(out, 0, belt - 0.1, -l / 2 - 0.01, w * 0.85, 0.1, 0.02, 0, tail);
        return out;
    }

    // One InstancedMesh of `count` slots (none drawn until update) of a geometry, in a material, with or without a colour each
    // A mesh of no cars is a draw all the same, one for each of its materials and shadow maps: a quarter of a ride's draws
    // were for cars that stood in no picture. Its first few are left, which make its programs on the way and not at the stop
    static show(mesh) {
        const seen = mesh.userData.looks = (mesh.userData.looks || 0) + 1;
        mesh.visible = mesh.count > 0 || seen <= 3;
    }

    static instanced(geometry, material, count, colored, name) {
        const mesh = Scenery.fading(new THREE.InstancedMesh(geometry, material, Math.max(1, count)));
        mesh.name = name;
        mesh.count = 0;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        // (its instances stand far from its own origin: the game's distance cull, Game.classifyMeshes, read the origin
        // and hid the near models)
        mesh.userData.skipCulling = true;
        if (colored) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3);
        return mesh;
    }

    // The low models' colours in linear light, those that are not the body's as negatives: the paint of the car is not
    // theirs (proxyMaterial). A red car's windows and tyres were red ones
    static untinted(shades) {
        const out = [];
        for (let k = 0; k < shades.length; k += 3) {
            const body = Math.min(shades[k], shades[k + 1], shades[k + 2]) > 0.99, c = new THREE.Color().setRGB(shades[k], shades[k + 1], shades[k + 2]).convertSRGBToLinear();
            out.push(...[c.r, c.g, c.b].map(v => (body ? v : -v)));
        }
        return out;
    }

    static get proxyMaterial() {
        if (!ParkedCars.proxyShared) {
            const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.3 });
            m.name = 'parked-proxy';
            ParkedCars.proxyShared = typeof LandShade !== 'undefined' ? LandShade.patch(m) : m;
            const { onBeforeCompile, customProgramCacheKey } = ParkedCars.proxyShared, key = customProgramCacheKey.call(m);
            m.onBeforeCompile = (shader, renderer) => {
                onBeforeCompile.call(m, shader, renderer);
                shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\nif (color.r < 0.0) vColor.rgb = -color.rgb;');
            };
            m.customProgramCacheKey = () => `${key}|untinted`;
            // (the near models' lacquer: without the sky in it the light cars were darker and redder than they are near by)
            if (typeof Effects !== 'undefined') Effects.coat(m, '0.65');
        }
        return ParkedCars.proxyShared;
    }

    // The bikes that stand at a stop with nobody on them: one mesh each, once its file is in
    standBikes() {
        if (typeof BikeModels === 'undefined' || !BikeModels.parked || typeof CarModels === 'undefined') return;
        for (const b of this.bikes) {
            BikeModels.parked(b.kind, b).then(geometry => {
                const mesh = new THREE.Mesh(geometry, CarModels.mergedFinish());
                mesh.name = 'parked-bike';
                mesh.position.set(b.x, b.y, b.z);
                mesh.rotation.y = b.heading;
                mesh.castShadow = mesh.receiveShadow = true;
                this.group.add(mesh);
                ModelFade.appear(ModelFade.dress(mesh));
                b.mesh = mesh;
            }).catch(error => console.warn(`ParkedCars: a ${b.kind} did not load; its place stays empty`, error));
        }
    }

    build() {
        this.standBikes();
        const kinds = [...new Set(this.vehicles.map(v => v.kind))];
        for (const kind of kinds) {
            const n = this.vehicles.filter(v => v.kind === kind).length;
            const g = ParkedCars.proxy(kind);
            if (!g.positions.length) continue;
            const geometry = RoadMesh.geometry(g.positions, ParkedCars.untinted(g.shades));
            geometry.userData.linearColors = true;
            const mesh = ParkedCars.instanced(geometry, ParkedCars.proxyMaterial, n, true, `parked-far-${kind}`);
            mesh.userData.triangles = g.positions.length / 9;
            this.far.set(kind, mesh);
            this.group.add(mesh);
        }
        // The near models, once their files are in (CarModels' downloads; nothing waits on them)
        if (typeof SceneAssets === 'undefined' || !ParkedCars.NEAR_MOST) return;
        for (const kind of kinds) {
            const n = this.vehicles.filter(v => v.kind === kind).length;
            for (const [level, file, most] of [['near', ParkedCars.FILES[kind], ParkedCars.NEAR_MOST], ['mid', ParkedCars.LIGHT_FILES[kind], ParkedCars.MID_MOST]]) {
                if (!file) continue;
                SceneAssets.loadModel(file).then(model => {
                    const meshes = ParkedCars.merge(model, kind, level === 'mid').map(({ geometry, material, paint }) => ParkedCars.instanced(geometry, material, Math.min(n, most * 2), paint, `parked-${level}-${kind}${paint ? '-paint' : ''}`));
                    for (const mesh of meshes) { mesh.userData.triangles = mesh.geometry.index.count / 3; this.group.add(mesh); }
                    this[level].set(kind, meshes);
                    this.last = null;
                }).catch(error => console.warn(`ParkedCars: ${file} did not load; its ${kind}s stay at a lower model`, error));
            }
        }
    }

    // A model's parts merged by material, each part at its place and the wheels at the hubs: [{geometry, material,
    // paint}] (paint: the body's paint, tinted per car). `light`: its light level, every material but the paint in one
    // (their colours in the vertices, the low models' material), so a kind is two draws
    static merge(model, kind, light = false) {
        const byMaterial = new Map();
        const add = (name, offset, turn) => {
            for (const { geometry, material } of model.meshes.get(name) || []) {
                const key = material.name;
                if (!byMaterial.has(key)) byMaterial.set(key, { material, parts: [] });
                byMaterial.get(key).parts.push({ geometry, offset, turn });
            }
        };
        const place = name => model.places.get(name) || new THREE.Vector3();
        const far = light && model.meshes.has('far'), level = light && model.meshes.has('body_far') ? '_far' : '';
        if (far) add('far', place('far'), false);
        else if (model.meshes.has('near')) add('near', place('near'), false);
        else for (const name of [`body${level}`, 'headlights', 'taillights', 'indicator_fl', 'indicator_fr', 'indicator_rl', 'indicator_rr']) add(name, place(name), false);
        // (the hubs from the traffic's own layout of the file's kind: a coach has three axles; else the file's wheel,
        // mirrored to four)
        const layout = typeof CarModels !== 'undefined' && CarModels.LAYOUT ? CarModels.LAYOUT[kind] : null;
        if (far || model.meshes.has('near')) { /* its wheels are in it */ }
        else if (layout) for (const z of layout.axles) for (const sx of [1, -1]) add(`wheel${level}`, new THREE.Vector3(layout.track * sx, layout.tyre, z), sx < 0);
        else {
            const hub = place('wheel');
            for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) add(`wheel${level}`, new THREE.Vector3(hub.x * sx, hub.y, hub.z * sz), sx < 0);
        }
        // (the camper's file is a longer one than the bay's plan holds)
        const scale = layout && kind === 'camper' ? ParkedCars.size(kind)[2] / layout.length : 1;
        // Two meshes a kind: the paint, coloured per car, and every other material as groups of one geometry
        const sets = [{ paint: true, entries: [] }, { paint: false, entries: [] }];
        // (a model of one vehicle, `near`, keeps its own colours)
        for (const entry of byMaterial.values()) sets[!model.meshes.has('near') && entry.material.name === 'paint' || entry.material.name === 'paint_roof' ? 0 : 1].entries.push(entry);
        const out = [];
        for (const set of sets) {
            if (!set.entries.length) continue;
            let count = 0;
            for (const { parts } of set.entries) for (const p of parts) count += p.geometry.attributes.position.count;
            const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3).fill(1), uv = new Float32Array(count * 2);
            const index = [], groups = [], materials = [];
            let base = 0;
            for (const { material, parts } of set.entries) {
                const start = index.length;
                for (const p of parts) {
                    const g = p.geometry, P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, U = g.attributes.uv;
                    for (let i = 0; i < P.count; i++) {
                        let x = P.getX(i), nx = N ? N.getX(i) : 0, z = P.getZ(i), nz = N ? N.getZ(i) : 0;
                        if (p.turn) { x = -x; z = -z; nx = -nx; nz = -nz; }
                        pos.set([(x + p.offset.x) * scale, (P.getY(i) + p.offset.y) * scale, (z + p.offset.z) * scale], (base + i) * 3);
                        nor.set([nx, N ? N.getY(i) : 1, nz], (base + i) * 3);
                        const tint = light && !set.paint && material.color ? [material.color.r, material.color.g, material.color.b] : [1, 1, 1];
                        col.set([C ? C.getX(i) : 1, C ? C.getY(i) : 1, C ? C.getZ(i) : 1].map((c, q) => c * tint[q]), (base + i) * 3);
                        if (U) uv.set([U.getX(i), U.getY(i)], (base + i) * 2);
                    }
                    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i));
                    else for (let i = 0; i < P.count; i++) index.push(base + i);
                    base += P.count;
                }
                if (light) continue;
                const m = material.clone();
                m.vertexColors = true;
                if (set.paint) m.color.setRGB(1, 1, 1);
                groups.push([start, index.length - start, materials.length]);
                if (typeof LandShade !== 'undefined') LandShade.patch(m);
                if (typeof Effects !== 'undefined' && (set.paint || (model.meshes.has('near') && Effects.lacquered(m.name)))) Effects.coat(m);
                materials.push(m);
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
            geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
            geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
            geometry.setIndex(index);
            for (const [start, n, k] of groups) geometry.addGroup(start, n, k);
            geometry.computeBoundingSphere();
            out.push({ geometry, material: light ? ParkedCars.proxyMaterial : materials.length === 1 ? materials[0] : materials, paint: set.paint });
        }
        return out;
    }

    // A vehicle a bike rode into takes it (Struck): a copy of its own at the finest level there is, in place of its instance
    strike(w, vehicle) {
        const v = w.parked;
        if (!Struck.ready() || !vehicle.group || !this.group) return null;
        if (w.struck) return Struck.meet(w.struck, vehicle);
        const bike = w.label === 'parked bike';
        if (bike && !v.mesh) return null;
        const colour = new THREE.Color().setHex(v.color === undefined ? 0xffffff : v.color).convertSRGBToLinear(), far = this.far.get(v.kind);
        const meshes = bike ? [v.mesh] : this.near.get(v.kind) || this.mid.get(v.kind) || (far ? [far] : []);
        const parts = meshes.flatMap(mesh => Struck.partsOf(mesh, colour));
        if (!parts.length) return null;
        const size = bike ? [0.75, 1.1, 2.1] : ParkedCars.size(v.kind), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(v.pitch || 0, v.heading, v.roll || 0, 'YXZ'));
        w.was = { x: w.x, z: w.z, heading: w.heading };
        w.struck = new Struck.Thing(this.group, { name: w.label, parts, at: new THREE.Vector3(v.x, v.y, v.z), q, vehicle: bike ? 'bike' : v.kind,
            box: { x0: -size[0] / 2, x1: size[0] / 2, z0: -size[2] / 2, z1: size[2] / 2, y1: size[1] }, settled: (x, z, heading) => Object.assign(w, { x, z, heading }) });
        if (bike) v.mesh.visible = false;
        else { v.struck = true; this.levels.drop(v); const at = this.last; this.last = null; this.update(at || v); }
        return Struck.meet(w.struck, vehicle);
    }

    // The levels of detail round the bike: the nearest NEAR_MOST of all kinds within NEAR_M drawn as their models (once
    // their files are in), the next MID_MOST within MID_M as their light models, the rest within FAR_M as low ones
    update(position, there = false, cut = false) {
        // (`eye`, where the stop's held view or a picture tool sets it, stands in for the bike: tools/carpark-look.js. Not for
        // a film's camera at another place, `there`)
        if (this.eye && !there) position = this.eye;
        if (!this.group || !position) return;
        if (this.last && Math.hypot(position.x - this.last.x, position.z - this.last.z) < ParkedCars.STEP_M) return;
        this.last = { x: position.x, z: position.z };
        const byKind = new Map();
        for (const v of this.vehicles) {
            if (v.struck) continue;
            const d = Math.hypot(v.x - position.x, v.z - position.z);
            if (d > ParkedCars.FAR_M) continue;
            (byKind.get(v.kind) || byKind.set(v.kind, []).get(v.kind)).push({ v, d });
        }
        // (the nearest NEAR_MOST of all kinds with a model in, within NEAR_M: about 5 200 triangles each)
        const close = [];
        for (const [kind, list] of byKind) if (this.near.has(kind)) close.push(...list.filter(e => e.d <= ParkedCars.NEAR_M));
        // (the one vehicle of its kind before the cars round it)
        const rank = e => e.d - (e.v.kind === 'sidecar' ? 15 : 0);
        const nearSet = new Set(close.sort((a, b) => rank(a) - rank(b)).slice(0, this.filmed && !ParkedCars.lite ? ParkedCars.FILM_MOST : ParkedCars.NEAR_MOST));
        const next = [];
        for (const [kind, list] of byKind) if (this.mid.has(kind)) next.push(...list.filter(e => e.d <= ParkedCars.MID_M && !nearSet.has(e)));
        const midSet = new Set(next.sort((a, b) => a.d - b.d).slice(0, ParkedCars.MID_MOST));
        this.levels.begin();
        for (const list of byKind.values()) for (const e of list) this.levels.want(e.v, nearSet.has(e) ? 'near' : midSet.has(e) ? 'mid' : 'far');
        this.levels.settle(cut);
    }

    // The meshes a vehicle is drawn in at a level
    partsAt(v, level) {
        const held = this[level].get(v.kind);
        return !held ? [] : Array.isArray(held) ? held : [held];
    }

    // Where a vehicle stands and its colour, worked out once: every frame of a fade writes the instances
    static placed(v) {
        if (!v.matrix) {
            v.matrix = new THREE.Matrix4().compose(new THREE.Vector3(v.x, v.y, v.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(v.pitch, v.heading, v.roll, 'YXZ')), new THREE.Vector3(1, 1, 1));
            v.tint = new THREE.Color().setHex(v.color).convertSRGBToLinear();
        }
        return v.matrix;
    }

    // Writes the vehicles at their levels, one that changes from one to another in both with its share in each
    write() {
        const each = fn => { for (const level of [this.near, this.mid, this.far]) for (const held of level.values()) for (const mesh of Array.isArray(held) ? held : [held]) fn(mesh); };
        this.triangles = 0;
        each(mesh => { mesh.count = 0; });
        this.levels.each((v, level, cut) => {
            const matrix = FadeLevels.matrix(ParkedCars.placed(v), cut);
            for (const mesh of this.partsAt(v, level)) {
                if (mesh.count >= mesh.instanceMatrix.count) continue;
                mesh.setMatrixAt(mesh.count, matrix);
                if (mesh.instanceColor) mesh.setColorAt(mesh.count, v.tint);
                mesh.count++;
                this.triangles += mesh.userData.triangles;
            }
        });
        each(mesh => {
            ParkedCars.show(mesh);
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        });
    }
}
