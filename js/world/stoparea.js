// StopArea: the hard standing of a stop at a leg's end or start (manifest.stops, tools/world/stops.mjs) as one surface
// with the ride it opens onto. The importer lays the land inside the stop's outline on one plane (bench.mjs `pads`),
// and the ride's carriageway lies at its own height beside it: up to 1.4 m under the plane at the lookout over Airolo,
// so the area stood over the road as a step, its edge ragged against the ride's verge, with grass between.
//
// The surface (heightAt) is the area's plane, brought down or up to the ride's carriageway edge where the ride runs
// beside it: within `blendM` of the edge it eases from the edge's height to the plane (smoothstep), no steeper than
// GRADE. That one height is:
//   - drawn: the outline cut into triangles of at most CELL_M, clipped at the carriageway's edge, UP_M over the surface,
//     with a bank out and down from its outer edge to the land, in the land's material (meshes)
//   - ridden: WorldGround.sideRoadY answers with it inside the outline, so the physics reads it as a road's surface
//     (the bike on it is on a road, as on a side road), and the ride's own junction rules read it as a side road at the
//     ride's height: the ride's verge is cut where it opens (WorldEnvironment.mouthCut), and the area's own mouth paves
//     from the carriageway edge out to it, so no strip of verge or land lies between the road and the area
//   - under the land: each height tile's nodes inside the outline (and PAD_M round it) are laid LAND_UNDER_M under it
//     as a tile comes in (shapeTile), as the importer laid them on the plane, so no land stands over the paving
// No THREE outside meshes().
class StopArea {
    // The steepest the surface comes down (or up) from the plane to the road's edge, and the least run it takes
    static get GRADE() { return 0.1; }
    static get BLEND_MIN_M() { return 6; }
    static get BLEND_MOST_M() { return 25; }
    // Ride rows whose carriageway edge is this near the outline are the ones it opens onto
    static get REACH_M() { return 20; }
    // Where the outline lies this near the carriageway's edge (square to the ride), the area is paved out to the edge
    // (its mouth), and laps MOUTH_LAP_M into the outline
    static get MOUTH_M() { return 6; }
    static get MOUTH_LAP_M() { return 0.5; }
    // The triangles of the drawn area are no longer than this along an edge
    static get CELL_M() { return 4; }
    // Cut finer where the surface bends more than BEND_M between corners, and to FINE_M within EDGE_FINE_M of the
    // carriageway's edge
    static get BEND_M() { return 0.02; }
    static get FINE_M() { return 2; }
    static get EDGE_FINE_M() { return 2; }
    // Drawn this far over the surface, as the area was over its plane (StopScene.AREA_UP_M)
    static get UP_M() { return 0.03; }
    // The bank from the area's outer edge goes this far under the surface, BANK_RUN times as far out: down to the land
    // where the land falls away past the outline (a lookout's view, a car park on a bank), buried in it elsewhere
    static get SKIRT_M() { return 3.5; }
    static get BANK_RUN() { return 1.5; }
    // A piece of the outline is the area's outer edge where this far past it is not paved
    static get SKIRT_OUT_M() { return 0.3; }
    // How far the surface stands proud of its ease (over the ride's junction paving there), and over what run it comes
    // up from the carriageway's edge and down again past the ease
    static get RISE_M() { return 0.12; }
    static get RISE_RUN_M() { return 2; }
    // The land's nodes inside the outline lie this far under the surface, and so do those PAD_M round it
    static get LAND_UNDER_M() { return 0.25; }
    static get PAD_M() { return 4; }
    // Land nodes this near the ride's carriageway edge are the ride's (its verge, its bench): left as they are
    static get RIDE_KEEP_M() { return 3; }
    // (a node raised for a bank lies a whole cell's diagonal from the carriageway, or its slope comes out over the edge line)
    static get BANK_KEEP_M() { return 11.5; }

    // Car parks that open onto a side road, not onto the ride: the edge of that road's carriageway beside the opening,
    // [x, z, y] in order along it and a few centimetres in on it (no hair of land between), `at` the stop's own place, `returnM` the radius of the opening's ends and
    // `shut` the row past which the outline stays closed though it lies as near. By hand: a
    // side road's samples are not in when the areas are made, and only one stop needs it (the car park at Gadmen was
    // kerbed all the way round, the owner, 2026-12-31: "this car park needs an entrance to drive into")
    static get ENTRANCES() {
        return [{ at: [-18368.57, -11577.84], returnM: 6, edge: [[-18336.4, -11605.6, 1196.62], [-18335.45, -11601.8, 1196.2], [-18334.72, -11597.98, 1195.77], [-18334.22, -11594.12, 1195.33], [-18333.88, -11590.21, 1194.88], [-18333.66, -11586.28, 1194.42]], shut: 3 }];
    }

    // Hard standing beside the ride that is no stop of the tour: nothing starts, ends or parks there by rule. `fill`: the
    // land under it is raised to it too. The lay-by 2.3 km under the Susten, where most of the group's photos of this
    // pass were taken: the 2 m height model has it level with the road, 9 m deep, and the 8 m land of the folder fell 20 m
    // to the road under it at the carriageway's edge (its nodes there were shaped by the lower road alone)
    static get WAYSIDE() {
        return [{
            id: 'susten-layby', kind: 'wayside', stage: 'goeschenen-susten', fill: true, x: -10315, z: -11431, plane: { y: 2076.2, gx: -0.04, gz: -0.04 },
            ring: [[-10323.4, -11442.6], [-10321.1, -11435.3], [-10320, -11430.8], [-10319.3, -11426.4], [-10318.9, -11422], [-10318.9, -11418], [-10319, -11414.5], [-10319.7, -11411], [-10315, -11419], [-10311.6, -11423], [-10309.6, -11429], [-10310.2, -11435], [-10313.5, -11441], [-10318, -11444.8], [-10323.4, -11442.6]]
        }, {
            // The car park inside the hairpin on the Susten's west side, its outline from the country's aerial picture:
            // round by the bend, its back a straight line over a bank of grass, narrow by the rock the tunnel goes
            // through. `open` the ride's metres it is entered from: the bend's own verge is grass
            id: 'susten-hairpin-park', kind: 'wayside', stage: 'susten-gadmen', fill: true, bank: 1.7, open: [32118, 32188], x: -13498, z: -11204, plane: { y: 1947.95, gx: 0.049, gz: 0.029 },
            ring: [[-13463.6, -11188.1], [-13480.5, -11198.3], [-13498, -11208.6], [-13511, -11216.2], [-13519.5, -11220.8], [-13522.8, -11221.6], [-13527, -11219.9], [-13529.6, -11218.9], [-13533.3, -11219.6], [-13535.2, -11217], [-13531.9, -11214.9], [-13530.9, -11212.4], [-13527.4, -11209], [-13522.5, -11206.9], [-13517, -11205.2], [-13505.5, -11202.2], [-13498, -11199.2], [-13486, -11194.3], [-13474, -11188.3], [-13465.6, -11183.8]],
            works: {
                // (from the road up to the car park between two standing stones)
                paths: [{ x: -13534.5, z: -11218.55, heading: 0.96, long: 3.9, wide: 2.3, sills: 2 }],
                blocks: [[-13511.8, -11202.9, 1.29, 2.6], [-13507.9, -11201.9, 1.2, 1.5], [-13493.5, -11196.4, 1.16, 2.4], [-13480.2, -11190.4, 1.11, 1.9]],
                boulders: [[-13527.2, -11221.9, 1.05, 0.4, 0, 1], [-13525.2, -11222.1, 0.7, 2.1, 1, 0.9], [-13533.4, -11220, 0.62, 0.3, 1, 1.9], [-13535.4, -11216.9, 0.56, 2.2, 0, 2.2], [-13529.9, -11208.9, 1.1, 0.8, 1, 0.8], [-13462, -11183, 2.3, 0.5, 2, 1.1], [-13459.8, -11185.6, 1.7, 1.9, 0, 1.2], [-13463.3, -11180.6, 1.5, 2.6, 1, 0.9]]
            }
        }, {
            // The lay-by outside the same bend: a strip of asphalt up to 6 m deep, and along its rim the granite wall
            // the group's photos are taken at
            id: 'susten-hairpin-rim', kind: 'wayside', stage: 'susten-gadmen', fill: true, x: -13545, z: -11222, plane: { y: 1945.25, gx: 0.0144, gz: -0.025 },
            ring: [[-13526, -11233.6], [-13531.3, -11233.2], [-13536, -11231.8], [-13540.4, -11228.9], [-13544, -11224.5], [-13546.1, -11219], [-13546.3, -11212.6], [-13545.3, -11207.6], [-13547.4, -11206.9], [-13550.8, -11211.3], [-13552.2, -11216.4], [-13551.9, -11221.4], [-13550.7, -11226], [-13547, -11230], [-13541.8, -11233], [-13534.2, -11235.1], [-13529, -11234.6]],
            works: { kerb: [32191, 32226, -1], walls: [[[-13533.2, -11234.9], [-13541.6, -11232.7], [-13546.7, -11229.7], [-13550.3, -11225.8], [-13551.5, -11221.3], [-13551.8, -11216.4]]] }
        }, {
            // The yard inside the loop over Gadmen, from the aerial picture and the 2 m survey: asphalt, open to the upper
            // road and behind a strip of short grass (`turf`) from the lower one. Round the loop's outside, the mortared wall (`rubble`)
            id: 'susten-loop-yard', kind: 'wayside', stage: 'susten-gadmen', fill: true, bank: 1.7, open: [39612, 39635], dashed: [39585, 39725], turf: true, x: -15993, z: -12233, plane: { y: 1453.355, gx: 0.0738, gz: 0.0205 },
            ring: [[-15977.69, -12223.08], [-15979.24, -12225.65], [-15980.73, -12228.24], [-15982.17, -12230.85], [-15983.59, -12233.38], [-15985.03, -12235.74], [-15986.53, -12237.89], [-15988.09, -12239.81], [-15991.41, -12241.42], [-15993.81, -12242.02], [-15996.52, -12242.32], [-15999.04, -12241.86], [-16001.07, -12240.42], [-16002.27, -12238.34], [-16002.39, -12235.9], [-16001.31, -12233.65], [-15999.29, -12231.71], [-15996.6, -12229.6], [-15992.6, -12227.6], [-15988, -12226.4], [-15982.6, -12225.6]],
            works: { rubble: [39646, 39732, -1] }
        }];
    }

    // Those the ride of this world passes
    static wayside(route, data = null) {
        return StopArea.all(StopArea.WAYSIDE, route, data).filter(area => area.strands.length > 0);
    }

    // The areas of a world's stops: one for each place (the end of one leg and the start of the next are one), each
    // with a plane and an outline
    static all(stops, route, data = null) {
        const seen = new Set(), out = [];
        for (const stop of stops || []) {
            if (!stop.plane || !Array.isArray(stop.ring) || stop.ring.length < 4) continue;
            const key = `${stop.x},${stop.z}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const area = new StopArea(stop, route);
            area.data = data;
            out.push(area);
        }
        return out;
    }

    constructor(stop, route) {
        this.stop = stop;
        this.route = route;
        const ring = stop.ring;
        const closed = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
        this.ring = closed ? ring.slice(0, -1) : ring.slice();
        this.box = [Infinity, Infinity, -Infinity, -Infinity];
        for (const [x, z] of this.ring) {
            this.box[0] = Math.min(this.box[0], x); this.box[1] = Math.min(this.box[1], z);
            this.box[2] = Math.max(this.box[2], x); this.box[3] = Math.max(this.box[3], z);
        }
        this.strands = this.findStrands();
        this.mouth = this.findMouth();
        const opening = StopArea.ENTRANCES.find(e => Math.hypot(e.at[0] - stop.x, e.at[1] - stop.z) < 1);
        if (opening && !this.mouth.length) {
            this.strands = [this.sideStrand(opening.edge, opening.shut)];
            this.mouth = this.findMouth(opening.returnM);
        }
        // (the mouth's quads by a 4 m grid: paved() is read by the physics and the land's shaping)
        this.mouthCells = new Map();
        this.mouth.forEach((q, k) => {
            const xs = q.map(p => p[0]), zs = q.map(p => p[1]);
            for (let cx = Math.floor(Math.min(...xs) / 4); cx <= Math.floor(Math.max(...xs) / 4); cx++) {
                for (let cz = Math.floor(Math.min(...zs) / 4); cz <= Math.floor(Math.max(...zs) / 4); cz++) {
                    const key = cx * 1048576 + cz;
                    (this.mouthCells.get(key) || this.mouthCells.set(key, []).get(key)).push(k);
                }
            }
            for (const [x, z] of q) {
                this.box[0] = Math.min(this.box[0], x); this.box[1] = Math.min(this.box[1], z);
                this.box[2] = Math.max(this.box[2], x); this.box[3] = Math.max(this.box[3], z);
            }
        });
        // How far the surface eases from the edge's height to the plane: by the largest step it closes
        let most = 0;
        for (const strand of this.strands) for (const e of strand) most = Math.max(most, Math.abs(e.y - this.planeY(e.x, e.z)));
        this.blendM = Math.max(StopArea.BLEND_MIN_M, Math.min(StopArea.BLEND_MOST_M, most / StopArea.GRADE));
    }

    planeY(x, z) {
        const p = this.stop.plane, s = this.stop;
        return p.y + p.gx * (x - s.x) + p.gz * (z - s.z);
    }

    static inside(ring, x, z) {
        let c = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [xi, zi] = ring[i], [xj, zj] = ring[j];
            if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
        }
        return c;
    }

    // The distance from (x, z) to the outline (0 inside it)
    edgeDistance(x, z) {
        if (StopArea.inside(this.ring, x, z)) return 0;
        let best = Infinity;
        for (let i = 0, j = this.ring.length - 1; i < this.ring.length; j = i++) {
            const [ax, az] = this.ring[j], [bx, bz] = this.ring[i];
            const dx = bx - ax, dz = bz - az, run = dx * dx + dz * dz;
            const t = run ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / run)) : 0;
            best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
        }
        return best;
    }

    // The runs of the ride's rows (strands) whose carriageway edge on the side that faces the area lies within REACH_M
    // of its outline: [{x, z, y, ox, oz, half, i}] in row order, (x, z, y) the edge, (ox, oz) out from it
    findStrands() {
        const pts = this.route.points || [];
        const reach = StopArea.REACH_M, [x0, z0, x1, z1] = this.box;
        const strands = [];
        let run = null, last = -2;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (p.x < x0 - reach - p.width || p.x > x1 + reach + p.width || p.z < z0 - reach - p.width || p.z > z1 + reach + p.width) continue;
            // (the side of the row nearer the outline)
            let pick = null;
            for (const sign of [-1, 1]) {
                const ox = sign * Math.cos(p.heading), oz = -sign * Math.sin(p.heading), half = p.width / 2;
                const x = p.x + ox * half, z = p.z + oz * half;
                const d = this.edgeDistance(x, z);
                // (a pull-in's pad on that side is the ride's own hard standing at the road's height: WorldPlaces)
                const pad = (sign > 0 ? p.padP : p.padN) || 0;
                // (past the metres it is entered from, the verge between is the land's)
                if (this.stop.open && (p.s < this.stop.open[0] || p.s > this.stop.open[1])) continue;
                if (d <= reach && (!pick || d < pick.d)) pick = { x, z, y: p.y, ox, oz, half, i, d, pad, cx: p.x, cz: p.z };
            }
            if (!pick) continue;
            if (!run || i !== last + 1) strands.push(run = []);
            run.push(pick);
            last = i;
        }
        return strands.filter(s => s.length >= 2);
    }

    // An entrance's road edge as a strand's rows (`side`: no rows of the ride), out toward the area's middle
    sideStrand(edge, shut) {
        return edge.map(([x, z, y], k) => {
            const a = edge[Math.max(0, k - 1)], b = edge[Math.min(edge.length - 1, k + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            let ox = (b[1] - a[1]) / len, oz = -(b[0] - a[0]) / len;
            if (ox * (this.stop.x - x) + oz * (this.stop.z - z) < 0) { ox = -ox; oz = -oz; }
            return { x, z, y, ox, oz, pad: 0, side: true, shut: k >= shut };
        });
    }

    // The ride's rows the area opens onto, with the side of each (+1 its +lateral side): [{i, sign}]. A wayside area has
    // no junction to name them, and the ride's wall and parapet stood across its way in (WorldEnvironment.roadStyles)
    openRows(route = this.route) {
        return this.strands.flat().filter(e => !e.side && this.edgeDistance(e.x, e.z) <= StopArea.OPEN_M).map(e => ({ i: e.i, sign: e.ox * Math.cos(route.points[e.i].heading) - e.oz * Math.sin(route.points[e.i].heading) > 0 ? 1 : -1 }));
    }
    static get OPEN_M() { return 3; }

    // How far along the ride the area opens onto it (s of each of its rows there), none for one on a side road
    rideRows(route = this.route) {
        return this.strands.flat().filter(e => !e.side).map(e => route.points[e.i].s);
    }

    // The mouth: [[x, z] x 4] quads from the carriageway's edge out to the outline (MOUTH_LAP_M into it), square to
    // the ride, read every MOUTH_STEP_M along each strand where the outline lies within MOUTH_M of the edge (a strand
    // with no row within MOUTH_RISE_M of the area's plane, a leg of a hairpin far under the area, is not its way in: it
    // keeps its bank), with a kerb's return of MOUTH_RETURN_M radius at each end of an opening, so the opening's outline is
    // smooth along the road and round at its ends. Read row by row, the opening stepped out and in at each row of the
    // ride, a notch of grass at each (the owner, 2026-12-02: "stair-stepped"). Leaves only the strands with a mouth
    static get MOUTH_STEP_M() { return 0.5; }
    static get MOUTH_RISE_M() { return 2; }
    static get MOUTH_RETURN_M() { return 4; }
    findMouth(R = StopArea.MOUTH_RETURN_M) {
        const quads = [];
        const reach = e => {
            for (let d = 0; d <= StopArea.MOUTH_M; d += 0.25) if (StopArea.inside(this.ring, e.x + e.ox * d, e.z + e.oz * d)) return d + StopArea.MOUTH_LAP_M;
            return null;
        };
        // (a kerb's return: a quarter circle from the edge, `d` past the opening's end, out to R at it)
        const ret = d => (d >= R ? 0 : R - Math.sqrt(Math.max(0, R * R - (R - d) * (R - d))));
        this.strands = this.strands.filter(strand => {
            // (a strand none of whose rows comes within MOUTH_RISE_M of the plane is another leg of the ride, under or
            // over the area: it keeps its bank)
            if (!strand.some(e => Math.abs(e.y - this.planeY(e.x, e.z)) <= StopArea.MOUTH_RISE_M)) return false;
            const subs = [];
            let u = 0;
            for (let k = 0; k + 1 < strand.length; k++) {
                const a = strand[k], b = strand[k + 1];
                const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(len / StopArea.MOUTH_STEP_M));
                for (let t = 0; t < n || (k + 2 === strand.length && t === n); t++) {
                    const f = t / n;
                    let ox = a.ox + (b.ox - a.ox) * f, oz = a.oz + (b.oz - a.oz) * f;
                    const ol = Math.hypot(ox, oz) || 1;
                    ox /= ol; oz /= ol;
                    const e = { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: a.y + (b.y - a.y) * f, ox, oz, u: u + len * f };
                    e.r = a.shut ? null : reach(e);
                    subs.push(e);
                }
                u += len;
            }
            const open = subs.filter(e => e.r !== null);
            if (!open.length) return false;
            for (const e of subs) {
                let f = e.r || 0;
                for (const o of open) {
                    const d = Math.abs(o.u - e.u);
                    if (d < R) f = Math.max(f, Math.min(o.r, ret(d)));
                }
                e.f = f;
            }
            for (let k = 0; k + 1 < subs.length; k++) {
                const a = subs[k], b = subs[k + 1];
                if (a.f < 0.05 && b.f < 0.05) continue;
                quads.push([[a.x, a.z], [b.x, b.z], [b.x + b.ox * b.f, b.z + b.oz * b.f], [a.x + a.ox * a.f, a.z + a.oz * a.f]]);
            }
            return true;
        });
        return quads;
    }

    // Whether (x, z) is on the ride's carriageway or within `more` of it, whichever leg of it
    onRide(x, z, more) { return this.rideY(x, z, more) !== null; }

    // The ride's height there, null off it
    rideY(x, z, more) {
        for (const p of this.route.points || []) {
            if (Math.abs(p.x - x) > 30 || Math.abs(p.z - z) > 30) continue;
            const dx = x - p.x, dz = z - p.z, along = dx * Math.sin(p.heading) + dz * Math.cos(p.heading);
            if (Math.abs(along) < 4 && Math.abs(dx * Math.cos(p.heading) - dz * Math.sin(p.heading)) < p.width / 2 + more) return p.y;
        }
        return null;
    }

    // Whether (x, z) is in the outline or its mouth
    paved(x, z) {
        if (StopArea.inside(this.ring, x, z)) return true;
        for (const k of this.mouthCells.get(Math.floor(x / 4) * 1048576 + Math.floor(z / 4)) || []) if (StopArea.inside(this.mouth[k], x, z)) return true;
        return false;
    }

    // The nearest place on a strand's carriageway edge to (x, z): {d (metres out past the edge, under 0 on the
    // carriageway), y (the edge's height there)}
    static nearest(strand, x, z) {
        let best = null;
        for (let k = 0; k + 1 < strand.length; k++) {
            const a = strand[k], b = strand[k + 1];
            const dx = b.x - a.x, dz = b.z - a.z, run = dx * dx + dz * dz;
            const t = run ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / run)) : 0;
            const ex = a.x + dx * t, ez = a.z + dz * t;
            const gap = Math.hypot(ex - x, ez - z);
            if (best && gap >= best.gap) continue;
            const ox = a.ox + (b.ox - a.ox) * t, oz = a.oz + (b.oz - a.oz) * t;
            const out = (x - ex) * ox + (z - ez) * oz;
            // (past either end of the strand the point is off the carriageway, whichever side of the edge's line it is:
            // an area behind the ride's first row, where a leg starts at a car park's edge, is all area)
            const len = Math.sqrt(run) || 1;
            const past = (k === 0 && t === 0 && ((x - a.x) * dx + (z - a.z) * dz) / len < -0.01) || (k + 2 === strand.length && t === 1 && ((x - b.x) * dx + (z - b.z) * dz) / len > 0.01);
            best = { gap, d: past ? gap : Math.sign(out || 1) * gap, y: a.y + (b.y - a.y) * t, pad: (a.pad || 0) + ((b.pad || 0) - (a.pad || 0)) * t };
        }
        return best;
    }

    // The signed distance from the carriageway's edge nearest (x, z), along the strands (Infinity with none)
    roadOut(x, z) {
        let d = Infinity;
        for (const strand of this.strands) { const n = StopArea.nearest(strand, x, z); if (n && Math.abs(n.d) < Math.abs(d)) d = n.d; }
        return d;
    }

    // The surface at (x, z): the plane, eased to the height of each carriageway edge near it
    heightAt(x, z) {
        const plane = this.planeY(x, z);
        let sum = 0, weight = 0, rise = 0;
        const smooth = u => { const t = Math.max(0, Math.min(1, u)); return t * t * (3 - 2 * t); };
        for (const strand of this.strands) {
            const n = StopArea.nearest(strand, x, z);
            if (!n) continue;
            // (from the outer edge of a pull-in's pad where the ride has one: the pad is drawn at the road's height)
            const out = n.d - n.pad;
            const w = 1 - smooth(out / this.blendM);
            // (over the ease the area stands RISE_M proud of it, up from the carriageway's edge over RISE_RUN_M and down
            // again past the ease: the ride's junction paving toward a side road beside the stop runs from the edge to that
            // road's height, up to 8 cm over the ease, and drawn under it, it showed through as a dark line by the mouth)
            rise = Math.max(rise, StopArea.RISE_M * smooth(out / StopArea.RISE_RUN_M) * (1 - smooth((out - this.blendM) / StopArea.RISE_RUN_M)));
            if (w <= 0) continue;
            sum += w * (n.y - plane);
            weight += w;
        }
        return plane + (weight > 1 ? sum / weight : sum) + rise;
    }

    // Whether (x, z) is on the area (within `more` of its outline), and not on the ride's carriageway
    holds(x, z, more = 0) {
        const [x0, z0, x1, z1] = this.box;
        if (x < x0 - more || x > x1 + more || z < z0 - more || z > z1 + more) return false;
        if (!this.paved(x, z) && (more <= 0 || this.edgeDistance(x, z) > more)) return false;
        return this.roadOut(x, z) >= 0;
    }

    // Nodes of the land past an area's pad that a wall of the stop's own holds back, [x, z, height]: the slope from them
    // down to the yard came through before the wall as a heap of earth
    static get LOWERED() { return StopArea.lowered || (StopArea.lowered = Object.freeze({ 'disentis-bunker-end': [[19424, 408, 1571.6]] })); }

    // Lays a height tile's land under the areas: each node inside an outline or PAD_M round it, away from the ride's
    // edge, LAND_UNDER_M under the surface (or left where it is lower than that, but for one with `fill`)
    static shapeTile(areas, tile) {
        if (!areas || !areas.length || !tile || tile.shapedByStops) return tile;
        tile.shapedByStops = true;
        const m = WorldData.TILE_M, n = WorldData.TILE_N, cell = WorldData.CELL_M;
        const x0 = tile.tx * m, z0 = tile.tz * m;
        for (const area of areas) {
            const pad = StopArea.PAD_M, [bx0, bz0, bx1, bz1] = area.box;
            if (bx1 + pad < x0 || bx0 - pad > x0 + m || bz1 + pad < z0 || bz0 - pad > z0 + m) continue;
            const kept = new Set();
            const i0 = Math.max(0, Math.floor((bx0 - pad - x0) / cell)), i1 = Math.min(n - 1, Math.ceil((bx1 + pad - x0) / cell));
            const j0 = Math.max(0, Math.floor((bz0 - pad - z0) / cell)), j1 = Math.min(n - 1, Math.ceil((bz1 + pad - z0) / cell));
            for (let j = j0; j <= j1; j++) {
                for (let i = i0; i <= i1; i++) {
                    const x = x0 + i * cell, z = z0 + j * cell;
                    if (area.edgeDistance(x, z) > pad) continue;
                    if (area.roadOut(x, z) < StopArea.RIDE_KEEP_M || (area.stop.open && area.onRide(x, z, StopArea.RIDE_KEEP_M))) continue;
                    const k = j * n + i, under = area.heightAt(x, z) - StopArea.LAND_UNDER_M;
                    // (not raised so near another leg of the ride that the land's slope to it would lie on its lane)
                    if (tile.heights[k] > under || (area.stop.fill && !(area.stop.open && area.onRide(x, z, StopArea.BANK_KEEP_M)))) tile.heights[k] = under;
                    if (area.stop.bank) kept.add(k);
                }
            }
            // (`bank`: past those the land is raised to a bank that falls 1 m in so many, where it lay lower: a slope of
            // grass from the area's edge to what is under it, in place of a wall)
            const run = area.stop.bank, far = run ? 24 : 0;
            if (run) for (let j = Math.max(0, Math.floor((bz0 - far - z0) / cell)); j <= Math.min(n - 1, Math.ceil((bz1 + far - z0) / cell)); j++) {
                for (let i = Math.max(0, Math.floor((bx0 - far - x0) / cell)); i <= Math.min(n - 1, Math.ceil((bx1 + far - x0) / cell)); i++) {
                    const x = x0 + i * cell, z = z0 + j * cell, k = j * n + i, d = area.edgeDistance(x, z);
                    if (kept.has(k) || d > far || area.onRide(x, z, StopArea.BANK_KEEP_M)) continue;
                    const y = area.heightAt(x, z) - StopArea.EDGE[1] - StopArea.LAND_UNDER_M - Math.max(0, d - StopArea.EDGE[0]) / run;
                    if (tile.heights[k] < y) tile.heights[k] = y;
                }
            }
            // (and a node under the edge of a leg that runs along the bank's foot goes down: the land's slope from it up to
            // the next node came out over the edge line in tips)
            if (run && tile.zones) for (let j = j0; j <= j1 + 1 && j < n; j++) for (let i = Math.max(0, i0 - 1); i <= i1 + 1 && i < n; i++) {
                const x = x0 + i * cell, z = z0 + j * cell, k = j * n + i, y = tile.zones[k] === 1 && !area.onRide(x, z, -2.2) ? area.rideY(x, z, 0.3) : null;
                if (y !== null && area.edgeDistance(x, z) < 11 && area.heightAt(x, z) > y + 2) tile.heights[k] = Math.min(tile.heights[k], y - 0.9);
            }
            for (const [x, z, y] of StopArea.LOWERED[area.stop.id] || []) {
                const i = (x - x0) / cell, j = (z - z0) / cell;
                if (i >= 0 && j >= 0 && i < n && j < n && tile.heights[j * n + i] > y) tile.heights[j * n + i] = y;
            }
        }
        return tile;
    }

    // The land under the area as pits (TerrainMesh.pitCuts): the outline cut into triangles no longer than PIT_M, and
    // the mouth's quads, each a pit whose land is held LAND_UNDER_M under the lowest of the surface at its corners and
    // middle. The land's nodes are 8 m apart, and a land triangle with one node laid under the area and one past it
    // stood up through the paving along the outline in teeth (shapeTile lays nodes only): cut to the pits, no land of
    // the full-detail tile stands over the paving anywhere, and a face of land closes the step at the outline where the
    // land past it is higher (a car park cut into a slope). {quads, box}
    static get PIT_M() { return 8; }
    pits() {
        if (this.pitSet) return this.pitSet;
        const quads = [], under = StopArea.LAND_UNDER_M;
        const floorOf = pts => {
            let low = Infinity;
            const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length, mz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
            for (const [x, z] of [...pts, [mx, mz]]) low = Math.min(low, this.heightAt(x, z));
            for (let k = 0; k < pts.length; k++) { const a = pts[k], b = pts[(k + 1) % pts.length]; low = Math.min(low, this.heightAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)); }
            return low - under;
        };
        const ring = this.ring;
        // (an edge of the outline is the pit's own: the land past it keeps its height and a face closes the step)
        const split = (tri, outer, depth) => {
            const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
            const edges = [[0, 1], [1, 2], [2, 0]].map(([i, j]) => len(tri[i], tri[j]));
            const longest = Math.max(...edges);
            if (longest <= StopArea.PIT_M || depth > 6) {
                const f = floorOf(tri);
                quads.push({ c: [tri[0], tri[1], tri[2], tri[2]], f: [f, f], outer: [outer[0], outer[1], false, outer[2]] });
                return;
            }
            // (cut the longest edge in two: the two halves keep its outer flag, the cut is inside)
            const k = edges.indexOf(longest), a = tri[k], b = tri[(k + 1) % 3], c = tri[(k + 2) % 3];
            const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
            const oa = outer[k], ob = outer[(k + 1) % 3], oc = outer[(k + 2) % 3];
            split([a, m, c], [oa, false, oc], depth + 1);
            split([m, b, c], [oa, ob, false], depth + 1);
        };
        const n = ring.length;
        const onRing = (i, j) => Math.abs(i - j) === 1 || Math.abs(i - j) === n - 1;
        if (typeof THREE !== 'undefined') {
            for (const t of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
                split([ring[t[0]], ring[t[1]], ring[t[2]]], [onRing(t[0], t[1]), onRing(t[1], t[2]), onRing(t[2], t[0])], 0);
            }
        }
        // The mouth: two quads of it at a time; its outer side is the pit's edge where it lies outside the outline
        for (let k = 0; k < this.mouth.length; k += 2) {
            const a = this.mouth[k], b = this.mouth[Math.min(this.mouth.length - 1, k + 1)];
            // (two quads in a row share an edge: else each on its own)
            const joined = b !== a && Math.hypot(a[1][0] - b[0][0], a[1][1] - b[0][1]) < 1e-6;
            for (const q of joined ? [[a[0], b[1], b[2], a[3]]] : (b === a ? [a] : [a, b])) {
                const out = !StopArea.inside(this.ring, (q[2][0] + q[3][0]) / 2, (q[2][1] + q[3][1]) / 2);
                const f0 = Math.min(this.heightAt(...q[0]), this.heightAt(...q[3])) - under, f1 = Math.min(this.heightAt(...q[1]), this.heightAt(...q[2])) - under;
                // (corners as a viaduct's: the edge at the first row, at the second, out at the second, out at the first;
                // the floor runs from the first row's to the second's, and the outer side is the edge from out at the
                // second row to out at the first)
                quads.push({ c: [q[0], q[1], q[2], q[3]], f: [f0, f1], outer: [false, false, out, false] });
            }
        }
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const q of quads) for (const [x, z] of q.c) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
        this.pitSet = { quads, box: [x0 - 2, z0 - 2, x1 + 2, z1 + 2] };
        return this.pitSet;
    }

    // The area's triangles: {positions, colors, uvs, bank, bankColors}. The outline is cut into triangles, each split
    // where the surface bends and by the carriageway's edge, then clipped where it reaches onto the carriageway; each
    // corner at the surface, UP_M over it. The bank goes out and down from the outline's outer edges, SKIRT_M under the
    // surface and BANK_RUN times as far out, in the land's colour (RoadMesh's apron): where the land falls away it is
    // the bank the area stands on
    geometry() {
        const pos = [], col = [], uv = [];
        if (typeof THREE === 'undefined') return { positions: pos, colors: col, uvs: uv, bank: [], bankColors: [] };
        const m = typeof RoadSurface !== 'undefined' ? RoadSurface.ASPHALT_M : 4;
        const up = StopArea.UP_M, cell = StopArea.CELL_M, stop = this.stop;
        const put = (x, z, y, shade) => { pos.push(x, y, z); col.push(shade, shade, shade); uv.push((x - stop.x) / m, (z - stop.z) / m); };
        const corner = (x, z) => ({ x, z, d: this.roadOut(x, z) });
        const emit = tri => {
            // (wound to face up, whichever way the outline runs)
            const [a, b, c] = tri;
            const order = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0 ? [a, b, c] : [a, c, b];
            for (const p of order) put(p.x, p.z, this.heightAt(p.x, p.z) + up, 1);
        };
        // Keeps the part of a triangle off the carriageway (d >= 0): the corners' d is near linear over CELL_M
        const clip = tri => {
            const inside = tri.map(p => p.d >= 0);
            if (inside.every(Boolean)) return emit(tri);
            if (!inside.some(Boolean)) return;
            const poly = [];
            for (let k = 0; k < 3; k++) {
                const a = tri[k], b = tri[(k + 1) % 3];
                if (a.d >= 0) poly.push(a);
                if ((a.d >= 0) !== (b.d >= 0)) {
                    const t = a.d / (a.d - b.d);
                    poly.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d: 0 });
                }
            }
            for (let k = 1; k + 1 < poly.length; k++) emit([poly[0], poly[k], poly[k + 1]]);
        };
        // Whether the edge from a to b is cut in two: longer than a cell, longer than FINE_M by the carriageway's edge (where
        // the clip follows its curve) or where the surface leaves it by over BEND_M; on the plane a triangle is flat as it is.
        // Asked of the edge alone, so the two triangles on it agree: asked of each triangle, a fine one lay against
        // a coarse one with a slit of land open between them
        const cut = (a, b) => {
            const len = Math.hypot(a.x - b.x, a.z - b.z), mid = corner((a.x + b.x) / 2, (a.z + b.z) / 2);
            if (len <= StopArea.FINE_M || (Math.min(a.d, b.d) > this.blendM + len && len <= 4 * cell)) return null;
            if (len > cell || Math.min(a.d, b.d, mid.d) < StopArea.EDGE_FINE_M) return mid;
            return Math.abs(this.heightAt(mid.x, mid.z) - (this.heightAt(a.x, a.z) + this.heightAt(b.x, b.z)) / 2) > StopArea.BEND_M ? mid : null;
        };
        const split = (tri, depth) => {
            const mids = depth > 12 ? [null, null, null] : [cut(tri[0], tri[1]), cut(tri[1], tri[2]), cut(tri[2], tri[0])];
            const n = mids.filter(Boolean).length;
            if (!n) return clip(tri);
            if (n === 3) {
                const [ab, bc, ca] = mids;
                for (const t of [[tri[0], ab, ca], [ab, tri[1], bc], [ca, bc, tri[2]], [ab, bc, ca]]) split(t, depth + 1);
                return;
            }
            // (turned so that the first edge is cut and, of two, the second as well)
            const k = n === 1 ? mids.findIndex(Boolean) : (mids.findIndex(m => !m) + 1) % 3;
            const [a, b, c] = [tri[k], tri[(k + 1) % 3], tri[(k + 2) % 3]], ab = mids[k], bc = mids[(k + 1) % 3];
            for (const t of n === 1 ? [[a, ab, c], [ab, b, c]] : [[ab, b, bc], [a, ab, bc], [a, bc, c]]) split(t, depth + 1);
        };
        const ring = this.ring;
        const corners = ring.map(([x, z]) => corner(x, z));
        for (const t of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) split([corners[t[0]], corners[t[1]], corners[t[2]]], 0);
        // (the mouth over the same surface: where it laps onto the outline the two lie as one)
        for (const q of this.mouth) {
            const c = q.map(([x, z]) => corner(x, z));
            split([c[0], c[1], c[2]], 0);
            split([c[0], c[2], c[3]], 0);
        }
        // The bank, from each piece of the outline that is the area's outer edge: off the carriageway, and with no paving
        // of the area past it (its mouth laps over the outline, and a skirt there stood up through the mouth's
        // surface where the surface bends between two corners, a dark line on the paving by the opening)
        const bank = [], shade = [], rim = [];
        // (each piece's bank runs square to it: a corner's two feet are joined, or a wedge stood open between them)
        const feet = ring.map(() => []);
        const edge = (x, z, ox, oz) => !this.paved(x + ox * StopArea.SKIRT_OUT_M, z + oz * StopArea.SKIRT_OUT_M) && this.roadOut(x + ox * StopArea.SKIRT_OUT_M, z + oz * StopArea.SKIRT_OUT_M) >= 0;
        for (let i = 0; i < ring.length; i++) {
            const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
            const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / cell));
            const len = Math.hypot(bx - ax, bz - az) || 1;
            // (out of the outline: whichever side of the piece is not inside it)
            let ox = (bz - az) / len, oz = -(bx - ax) / len;
            if (StopArea.inside(ring, (ax + bx) / 2 + ox * 0.05, (az + bz) / 2 + oz * 0.05)) { ox = -ox; oz = -oz; }
            for (let k = 0; k < steps; k++) {
                const p = corner(ax + (bx - ax) * k / steps, az + (bz - az) * k / steps), q = corner(ax + (bx - ax) * (k + 1) / steps, az + (bz - az) * (k + 1) / steps);
                if (p.d < 0.5 || q.d < 0.5) continue;
                if (!edge((p.x + q.x) / 2, (p.z + q.z) / 2, ox, oz)) continue;
                const pt = this.heightAt(p.x, p.z) + up, qt = this.heightAt(q.x, q.z) + up;
                const pb = pt - up - StopArea.SKIRT_M, qb = qt - up - StopArea.SKIRT_M;
                // (a bank out and down from the edge at BANK_RUN to 1, in the land's own material: its foot is buried where the
                // land lies close under the edge, and where the land falls away it reads as the bank a car park stands
                // on, not as a dark face. Wound to face up and out)
                const run = StopArea.SKIRT_M * StopArea.BANK_RUN;
                const pf = [p.x + ox * run, pb, p.z + oz * run], qf = [q.x + ox * run, qb, q.z + oz * run];
                const a = [p.x, pt, p.z], b = [q.x, qt, q.z];
                if (stop.fill) { rim.push({ a, b, o: [ox, oz], i, k, last: k === steps - 1 }); continue; }
                if (k === 0) feet[i].push([a, pf]);
                if (k === steps - 1) feet[(i + 1) % ring.length].push([b, qf]);
                const faceUp = (u, v, w) => (v[2] - u[2]) * (w[0] - u[0]) - (v[0] - u[0]) * (w[2] - u[2]) > 0;
                for (const tri of [[a, b, qf], [a, qf, pf]]) for (const c of (faceUp(...tri) ? tri : [tri[0], tri[2], tri[1]])) { bank.push(c[0], c[1], c[2]); shade.push(...this.landColour(c[0], c[2])); }
            }
        }
        for (const pair of feet) {
            if (pair.length < 2) continue;
            const [[a, b], [, c]] = pair;
            const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
            for (const v of up ? [a, b, c] : [a, c, b]) { bank.push(v[0], v[1], v[2]); shade.push(...this.landColour(v[0], v[2])); }
        }
        return { positions: pos, colors: col, uvs: uv, bank, bankColors: shade, ...(stop.fill ? this.edge(rim, bank, shade) : {}) };
    }

    // The edge of an area laid on raised land: a lip of turf EDGE[0] m out and EDGE[1] m down, and under it a dry-stone face
    // down into the land. (The land's nodes are 8 m apart: between the last raised one and the road below it lies metres
    // under the outline, and a bank of the usual depth hung in the air.) {face, faceColors, faceUvs}
    static get EDGE() { return [0.9, 0.35]; }
    // (half straw: the land's own colour is drawn with its dry fields over it, and a lip without them was a bright green line)
    static get STRAW() { return [0.17, 0.14, 0.06]; }
    edge(rim, bank, shade) {
        const face = [], faceColors = [], faceUvs = [], [run, fall] = StopArea.EDGE;
        // (one way out at each point of the rim: the mean of its two pieces')
        const out = new Map(), key = p => `${p[0].toFixed(2)},${p[2].toFixed(2)}`;
        for (const r of rim) for (const p of [r.a, r.b]) { const o = out.get(key(p)) || [0, 0]; out.set(key(p), [o[0] + r.o[0], o[1] + r.o[1]]); }
        const foot = p => {
            const o = out.get(key(p)), len = Math.hypot(...o) || 1, x = p[0] + o[0] / len * run, z = p[2] + o[1] / len * run, top = p[1] - fall;
            const bankRun = this.stop.bank;
            const land = Math.min(...[0, 1, 2].map(k => this.landY(x + o[0] / len * k * 0.5, z + o[1] / len * k * 0.5))) - 4;
            // (it leans out as it goes down, and reaches the land under its own foot)
            const lean = 0.06 * Math.max(0, top - land), fx = x + o[0] / len * lean, fz = z + o[1] / len * lean;
            // (a bank of turf goes on out and down at its own slope, its foot in the land)
            if (bankRun) {
                const at = d => [x + o[0] / len * d, z + o[1] / len * d], verge = RoadSurface.VERGE_M + 0.1;
                let d = 0.5, road = null;
                while (d < 12 && top - d / bankRun > this.landY(...at(d)) - 0.3 && (road = this.rideY(...at(d), verge)) === null) d += 0.5;
                // (and ends at the verge of another leg of the ride, steeper there, not out over its lane)
                if (road !== null) d = Math.max(0.1, d - 0.5);
                const [fx, fz] = at(d);
                return { lip: [x, top, z], foot: [fx, road === null ? top - d / bankRun : Math.min(top - d / bankRun, road - 0.15), fz] };
            }
            return { lip: [x, top, z], foot: [fx, Math.min(top - 0.3, land - 0.8, this.landY(fx, fz) - 0.8), fz] };
        };
        // (where the verge's grass and flowers grow: FilmProps.verge)
        this.rim = rim.map(({ a, b, o }) => ({ a, b, o }));
        let along = 0;
        const put = (tri, list) => { const [u, v, w] = tri, up = (v[2] - u[2]) * (w[0] - u[0]) - (v[0] - u[0]) * (w[2] - u[2]) > 0; for (const c of up ? tri : [u, w, v]) list(c); };
        for (const { a, b } of rim) {
            const p = foot(a), q = foot(b), len = Math.hypot(b[0] - a[0], b[2] - a[2]);
            for (const tri of [[a, b, q.lip], [a, q.lip, p.lip]]) put(tri, c => { bank.push(...c); shade.push(...this.landColour(c[0], c[2]).map((v, i) => (v + StopArea.STRAW[i]) / 2)); });
            if (this.stop.bank) { for (const tri of [[p.lip, q.lip, q.foot], [p.lip, q.foot, p.foot]]) put(tri, c => { bank.push(...c); shade.push(...this.landColour(c[0], c[2])); }); continue; }
            for (const tri of [[p.lip, q.lip, q.foot], [p.lip, q.foot, p.foot]]) put(tri, c => { face.push(...c); faceColors.push(0.24, 0.225, 0.2); faceUvs.push(c === p.lip || c === p.foot ? along : along + len, c[1]); });
            along += len;
        }
        return { face, faceColors, faceUvs };
    }

    // The height of the land's grid at (x, z), as shapeTile left it; far down where its tile is not held
    landY(x, z) {
        const m = WorldData.TILE_M, n = WorldData.TILE_N, c = WorldData.CELL_M, tx = Math.floor(x / m), tz = Math.floor(z / m), tile = this.data && this.data.tile(`${tx},${tz}`);
        if (!tile) return this.heightAt(x, z) - StopArea.SKIRT_M;
        const u = (x - tx * m) / c, v = (z - tz * m) / c, i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v)), h = (a, b) => tile.heights[(j + b) * n + i + a];
        return (h(0, 0) * (1 - u + i) * (1 - v + j) + h(1, 0) * (u - i) * (1 - v + j) + h(0, 1) * (1 - u + i) * (v - j) + h(1, 1) * (u - i) * (v - j));
    }

    // The bank's colour at (x, z): the land's own linear colour at the node nearest (TerrainMesh.colours, as the road works'
    // apron takes it), where its tile and cover are held (`data`, set by StopArea.all: WorldEnvironment.load fetches
    // them, tileKeys), else the apron's own colour
    landColour(x, z) {
        const data = this.data;
        if (data && typeof TerrainMesh !== 'undefined' && typeof WorldData !== 'undefined') {
            const m = WorldData.TILE_M, n = WorldData.TILE_N, tx = Math.floor(x / m), tz = Math.floor(z / m);
            const tile = data.tile(`${tx},${tz}`);
            if (tile) {
                const grid = TerrainMesh.colours(tile, data.cover(`${tx},${tz}`));
                const i = Math.max(0, Math.min(n - 1, Math.round((x - tx * m) / WorldData.CELL_M))), j = Math.max(0, Math.min(n - 1, Math.round((z - tz * m) / WorldData.CELL_M)));
                const at = (j * n + i) * 3;
                return [grid[at], grid[at + 1], grid[at + 2]];
            }
        }
        return typeof RoadMesh !== 'undefined' ? RoadMesh.APRON_LINEAR : [0.07, 0.09, 0.03];
    }

    // The height tiles (keys) the areas of `stops` and their banks lie on: held before the areas are built, so a bank
    // takes the land's colour (WorldEnvironment.load)
    static tileKeys(stops) {
        if (typeof WorldData === 'undefined') return [];
        const m = WorldData.TILE_M, reach = StopArea.SKIRT_M * StopArea.BANK_RUN + StopArea.PAD_M, keys = new Set();
        for (const stop of stops || []) {
            if (!stop.plane || !Array.isArray(stop.ring)) continue;
            const xs = stop.ring.map(r => r[0]), zs = stop.ring.map(r => r[1]);
            for (let tx = Math.floor((Math.min(...xs) - reach) / m); tx <= Math.floor((Math.max(...xs) + reach) / m); tx++) {
                for (let tz = Math.floor((Math.min(...zs) - reach) / m); tz <= Math.floor((Math.max(...zs) + reach) / m); tz++) keys.add(`${tx},${tz}`);
            }
        }
        return [...keys];
    }

    // The drawn areas of a world, one mesh each, in its car park's asphalt (CarPark.material: the area's own detail),
    // else the stop area's asphalt (StopScene.areaMaterial when it is loaded)
    static meshes(areas, carPark = null) {
        if (typeof THREE === 'undefined') return [];
        const out = [];
        for (const area of areas) {
            const g = area.geometry();
            if (!g.positions.length) continue;
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
            geometry.setAttribute('color', new THREE.Float32BufferAttribute(g.colors, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(g.uvs, 2));
            geometry.computeVertexNormals();
            const material = (carPark && carPark.materialFor(area)) || (typeof StopScene !== 'undefined' ? StopScene.areaMaterial() : null) || (StopArea.material || (StopArea.material = new THREE.MeshLambertMaterial({ vertexColors: true })));
            const mesh = new THREE.Mesh(geometry, material);
            mesh.name = 'stop-area';
            mesh.receiveShadow = true;
            mesh.userData.stop = area.stop.id;
            out.push(mesh);
            // The bank round its outer edge, in the land's material as the road works' apron is (lit as the land, each
            // face lit as the ground it slopes down to: its normal up)
            if (g.bank.length && typeof RoadMesh !== 'undefined') {
                const bank = RoadMesh.geometry(g.bank, g.bankColors);
                const normal = bank.attributes.normal.array;
                for (let i = 0; i < normal.length; i += 3) { normal[i] = 0; normal[i + 1] = 1; normal[i + 2] = 0; }
                const m = typeof RoadSurface !== 'undefined' ? RoadSurface.ASPHALT_M : 4, uvs = [];
                for (let i = 0; i < g.bank.length; i += 3) uvs.push(g.bank[i] / m, g.bank[i + 2] / m);
                bank.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
                // (its colours are the land's, linear: Graphics.fixColorSpaces leaves them as they are)
                bank.userData.linearColors = true;
                const banked = RoadMesh.mesh(bank, 'stop-bank', RoadMesh.apronMaterial());
                banked.userData.stop = area.stop.id;
                out.push(banked);
            }
            if (g.face && g.face.length && typeof RoadMesh !== 'undefined') {
                const stone = RoadMesh.geometry(g.face, g.faceColors);
                stone.setAttribute('uv', new THREE.Float32BufferAttribute(g.faceUvs, 2));
                stone.userData.linearColors = true;
                const wall = RoadMesh.mesh(stone, 'stop-wall', RoadMesh.stoneMaterial());
                wall.userData.stop = area.stop.id;
                out.push(wall);
            }
        }
        return out;
    }
}
