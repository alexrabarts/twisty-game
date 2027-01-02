// RimWorks: what stands round a wayside area (StopArea.WAYSIDE `works`), as the photos show it: a low wall of pale
// granite, one course of rough split slabs between square posts, with weeds along its foot; a mortared wall of dark
// rubble under a row of upright cap stones, round the outside of a bend; a kerb of setts, a path of broken slabs, granite
// blocks laid for benches along the grass, and boulders. Each piece is solid (WorldEnvironment puts `at` with the
// scenery's other props).
class RimWorks {
    // The wall: posts `postM` square every `everyM`, stones about `stoneM` long between them; a block is `block` [across,
    // up]; a kerb's sett is `sett` [across, up, along], its slabs `flagM` across (m)
    static get RULE() { return { everyM: 4.4, postM: 0.43, postUpM: 0.78, slabM: 0.46, slabUpM: 0.34, stoneM: 0.47, footM: 0.9, weedsM: 70, block: [0.52, 0.46], sett: [0.15, 0.045, 0.3], flagM: 0.78, seenM: 900 }; }
    // The mortared wall: its face `outM` past the carriageway's edge, `thickM` through, its body `upM` over the road and
    // `capUpM` of cap stones on that, each about `capM` along; its foot `footM` under the land
    static get RUBBLE() { return { outM: 0.2, thickM: 0.56, upM: 0.68, capUpM: 0.24, capM: 0.21, footM: 0.3, stepM: 2, tone: [0.27, 0.27, 0.275] }; }
    static get PALE() { return [[0.6, 0.59, 0.555], [0.54, 0.535, 0.51], [0.66, 0.645, 0.605], [0.57, 0.56, 0.525]]; }
    static get TONES() { return [[0.42, 0.42, 0.405], [0.37, 0.374, 0.366], [0.46, 0.456, 0.438], [0.395, 0.394, 0.38]]; }

    // `land` the ground's height at (x, z), for a wall's foot on the outside of the road
    constructor(areas, land = null) {
        this.land = land;
        this.solids = [];
        this.group = new THREE.Group();
        this.group.name = 'rim-works';
        for (const area of areas || []) if (area.stop.works) this.build(area);
    }

    build(area) {
        const out = { positions: [], shades: [] }, rock = { positions: [], shades: [] }, weeds = [], R = RimWorks.RULE, works = area.stop.works, T = RimWorks.TONES;
        const mark = (x, z, heading, along, across, label) => this.solids.push({ x, z, heading, along, across, label });
        const tone = (x, z) => { const k = LandShade.noise(x, z, 1.3, 341), c = T[Math.floor(k * 3.99)]; return c.map(v => v * (0.9 + 0.2 * LandShade.noise(z, x, 0.7, 343))); };
        const pale = (x, z) => { const c = RimWorks.PALE[Math.floor(LandShade.hash(Math.round(x * 9), Math.round(z * 9), 361) * 3.99)]; return c.map(v => v * (0.88 + 0.24 * LandShade.hash(Math.round(z * 11), Math.round(x * 7), 363))); };
        for (const line of works.walls || []) {
            // (posts at even steps along the whole line, so a corner of it is a post's too or close by one)
            const at = [0];
            for (let k = 1; k < line.length; k++) at.push(at[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
            const point = d => { let k = 1; while (k < line.length - 1 && at[k] < d) k++; const t = (d - at[k - 1]) / (at[k] - at[k - 1]); return [line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t]; };
            const n = Math.round(at[at.length - 1] / R.everyM), step = at[at.length - 1] / n;
            for (let k = 0; k <= n; k++) {
                const [x, z] = point(k * step), y = area.heightAt(x, z), [nx, nz] = point(Math.min(n, k + 1) * step), [px, pz] = point(Math.max(0, k - 1) * step), h = Math.atan2(nx - px, nz - pz);
                RimWorks.rough(rock, [x, y - R.footM, z], [R.postM, R.postUpM + R.footM, R.postM], h, pale(x, z), R.footM);
                mark(x, z, h, R.postM, R.postM, 'granite wall');
                if (k === n) continue;
                const mx = (x + nx) / 2, mz = (z + nz) / 2, yn = area.heightAt(nx, nz), run = Math.hypot(nx - x, nz - z), g = Math.atan2(nx - x, nz - z), rise = yn - y;
                // (rough stones side by side, no two of a length, a height or a line)
                const room = run - R.postM + 0.04, count = Math.max(1, Math.round(room / R.stoneM)), cuts = [0];
                for (let i = 1; i < count; i++) cuts.push((i + 0.36 * (LandShade.hash(i, k, 347) - 0.5)) / count);
                cuts.push(1);
                for (let i = 0; i < count; i++) {
                    const long = (cuts[i + 1] - cuts[i]) * room, t = ((cuts[i] + cuts[i + 1]) / 2 - 0.5) * room / run + 0.5, own = LandShade.hash(k, i, 349), by = 0.05 * (LandShade.hash(i, k, 351) - 0.5);
                    const sx = x + (nx - x) * t + Math.cos(g) * by, sz = z + (nz - z) * t - Math.sin(g) * by;
                    RimWorks.rough(rock, [sx, y + rise * t - R.footM, sz], [R.slabM * (0.9 + 0.2 * own), R.slabUpM + 0.045 * (own - 0.5) + R.footM, long - 0.008], g + 0.05 * (own - 0.5), pale(sx, sz), R.footM, rise * long / run, 0.035);
                }
                mark(mx, mz, g, run, R.slabM, 'granite wall');
                // (what grows where no wheel comes: along the foot, on the side of the asphalt, thick here and bare there)
                const side = area.edgeDistance(mx + Math.cos(g) * 0.5, mz - Math.sin(g) * 0.5) < area.edgeDistance(mx - Math.cos(g) * 0.5, mz + Math.sin(g) * 0.5) ? 1 : -1;
                for (let i = 0; i < run * 70; i++) {
                    const u = LandShade.hash(i, k, 365), d = u * run, own = LandShade.hash(k, i, 367), off = side * (R.slabM / 2 - 0.03 + 0.2 * own * own), wx = x + Math.sin(g) * d + Math.cos(g) * off, wz = z + Math.cos(g) * d - Math.sin(g) * off;
                    if (LandShade.noise(wx, wz, 0.8, 369) < 0.3) continue;
                    weeds.push({ x: wx - area.stop.x, y: area.heightAt(wx, wz) - area.stop.plane.y, z: wz - area.stop.z, kind: LandShade.hash(i, k, 371) < 0.012 ? 'hawkbit' : 'grass', high: 0.05 + 0.13 * LandShade.hash(k, i, 373) });
                }
            }
        }
        for (const [x, z, heading, long] of works.blocks || []) {
            RimWorks.block(out, [x, this.foot(area, x, z) - 0.16, z], [R.block[0], R.block[1] + 0.16, long], heading, 0.045, tone(x, z));
            mark(x, z, heading, long, R.block[0], 'granite block');
        }
        if (works.kerb && area.route && area.route.sample) this.kerb(out, area, tone);
        for (const path of works.paths || []) this.path(out, area, path);
        if (works.rubble && area.route && area.route.sample) this.rubble(rock, area);
        if (rock.positions.length) {
            // (about the area's own middle: the stone's grain is read from a place in the mesh, and the world's metres are
            // too large for it)
            const { x, z } = area.stop, y = area.stop.plane.y;
            for (let i = 0; i < rock.positions.length; i += 3) { rock.positions[i] -= x; rock.positions[i + 1] -= y; rock.positions[i + 2] -= z; }
            const mesh = RoadMesh.mesh(RoadMesh.geometry(rock.positions, rock.shades), 'rim-stones', Stonework.hewn(true));
            mesh.position.set(x, y, z);
            mesh.castShadow = true;
            this.add(mesh, area);
        }
        if (weeds.length && typeof FilmProps !== 'undefined') {
            const mesh = FilmProps.meadow(weeds, false);
            mesh.position.set(area.stop.x, area.stop.plane.y, area.stop.z);
            mesh.castShadow = false;
            mesh.name = 'rim-weeds';
            mesh.userData.seenM = R.weedsM;
            this.add(mesh, area);
        }
        if (out.positions.length) {
            const mesh = RoadMesh.mesh(RoadMesh.geometry(out.positions, out.shades), 'rim-works');
            mesh.castShadow = mesh.receiveShadow = true;
            this.add(mesh, area);
        }
        (works.boulders || []).forEach(([x, z, size, turn, shape = 0, up = 0.8]) => {
            const part = Scenery.boulderPart(shape % Scenery.BOULDER_SHAPES), mesh = new THREE.InstancedMesh(part.geometry, Scenery.boulderMaterial(), 1);
            const at = new THREE.Matrix4().compose(new THREE.Vector3(x, this.foot(area, x, z) + size * 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12 * Math.sin(turn * 7), turn, 0.1 * Math.cos(turn * 5))), new THREE.Vector3(size * 1.3, size * up, size));
            mesh.setMatrixAt(0, at);
            mesh.computeBoundingSphere();
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.name = 'rim-boulder';
            this.add(mesh, area);
            mark(x, z, turn, size, size * 1.25, 'boulder');
        });
    }

    // A kerb of granite setts, nearly flush, along the carriageway's edge where the area opens on it: `kerb` [from, to (the
    // ride's metres), side (1 its left)]
    kerb(out, area, tone) {
        const [w, h, long] = RimWorks.RULE.sett, [from, to, side] = area.stop.works.kerb, p = {};
        let last = null;
        for (let s = from; s <= to; s += 0.05) {
            area.route.sample(s, p);
            const lat = side * (p.width / 2 + w * 0.6), x = p.x + lat * Math.cos(p.heading), z = p.z - lat * Math.sin(p.heading);
            if (last && Math.hypot(x - last[0], z - last[1]) < long) continue;
            last = [x, z];
            RimWorks.block(out, [x, p.y - 0.1, z], [w, h + 0.1, long - 0.02], p.heading, 0.012, tone(x * 5, z * 5).map(v => v * 0.9));
        }
    }

    // A path of broken slabs laid in the ground, {x, z, heading, long, wide, sills}: irregular pieces with a joint between,
    // and at its near end `sills` long dark slabs, the steps down to the road
    path(out, area, { x, z, heading, long, wide, sills = 0 }) {
        const M = RimWorks.RULE.flagM, sin = Math.sin(heading), cos = Math.cos(heading), rows = Math.round(long / M), lines = Math.round(wide / M), T = RimWorks.TONES;
        const spot = (u, v) => [x + u * cos + v * sin, z - u * sin + v * cos];
        const lay = (ring, color, up) => {
            const points = ring.map(([u, v]) => { const [px, pz] = spot(u, v); return [px, area.heightAt(px, pz) + up, pz]; });
            RoadMesh.quad(out, points[3], points[2], points[1], points[0], color);
            points.forEach((p, i) => { const q = points[(i + 1) % 4]; RoadMesh.quad(out, p, q, [q[0], q[1] - 0.08, q[2]], [p[0], p[1] - 0.08, p[2]], color.map(c => c * 0.8)); });
        };
        // (the corner of four slabs, off its place on the grid: but the path's own edge only along itself)
        const corner = (i, j) => [(j / lines - 0.5) * wide + (LandShade.hash(i, j, 353) - 0.5) * M * (j === 0 || j === lines ? 0.35 : 0.6), i * long / rows + (LandShade.hash(i, j, 357) - 0.5) * M * 0.6];
        for (let i = sills; i < rows; i++) for (let j = 0; j < lines; j++) {
            const ring = [corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), corner(i + 1, j)], mu = ring.reduce((n, p) => n + p[0], 0) / 4, mv = ring.reduce((n, p) => n + p[1], 0) / 4;
            const own = LandShade.hash(i, j, 359);
            lay(ring.map(([u, v]) => [mu + (u - mu) * 0.93, mv + (v - mv) * 0.93]), T[Math.floor(own * 3.99)].map(v => v * (0.78 + 0.2 * own)), 0.045);
        }
        for (let i = 0; i < sills; i++) {
            const v = i * long / rows, d = long / rows - 0.04, w = wide / 2;
            lay([[-w, v], [w, v], [w, v + d], [-w, v + d]], [0.3, 0.32, 0.32], 0.05 + 0.03 * i);
        }
    }

    add(mesh, area) { mesh.userData.skipCulling = true; mesh.userData.stop = area.stop.id; this.group.add(mesh); }

    // The ground a piece stands on: the area's surface by its rim, the turf of its lip a little under it
    foot(area, x, z) { return area.paved(x, z) ? area.heightAt(x, z) : area.heightAt(x, z) - StopArea.EDGE[1] * Math.min(1, area.edgeDistance(x, z) / StopArea.EDGE[0]); }

    // A dressed block: its middle at the foot, [across, up, along], its upper arrises worn round by `bevel`, its far end
    // `rise` higher than its near one
    static block(out, [x, y, z], [w, h, d], heading, bevel, color, rise = 0) {
        const cos = Math.cos(heading), sin = Math.sin(heading), a = w / 2, b = d / 2, t = h - bevel, worn = color.map(v => v * 1.08);
        const P = (u, v, s) => [x + u * cos + s * sin, y + v + rise * s / d, z - u * sin + s * cos];
        const low = [P(-a, 0, -b), P(a, 0, -b), P(a, 0, b), P(-a, 0, b)], mid = [P(-a, t, -b), P(a, t, -b), P(a, t, b), P(-a, t, b)], e = bevel;
        const top = [P(-a + e, h, -b + e), P(a - e, h, -b + e), P(a - e, h, b - e), P(-a + e, h, b - e)];
        for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            RoadMesh.quad(out, low[j], low[i], mid[i], mid[j], color);
            RoadMesh.quad(out, mid[j], mid[i], top[i], top[j], worn);
        }
        RoadMesh.quad(out, top[3], top[2], top[1], top[0], worn);
    }

    // A split stone: a block whose faces are drawn in a grid and pushed in and out of true, its arrises broken, its top
    // hollowed by `dish`. No underside. Its foot is `foot` m in the ground: that part is one plain quad a side
    static rough(out, [x, y, z], [w, h, d], heading, color, foot = 0, rise = 0, dish = 0) {
        const cos = Math.cos(heading), sin = Math.sin(heading), seed = Math.round(x * 50) * 31 + Math.round(z * 50), own = k => LandShade.hash(seed, k, 375) - 0.5;
        const nx = Math.max(2, Math.round(w / 0.14)), nz = Math.max(2, Math.round(d / 0.14)), ny = Math.max(2, Math.round((h - foot) / 0.14));
        const lean = [own(1) * 0.04, own(2) * 0.04], tilt = [own(3) * 0.05, own(4) * 0.05];
        // (one place in the block's own lattice, so the faces share their edges: an arris is drawn in, unevenly)
        const at = (i, j, k) => {
            const u = i / nx * 2 - 1, s = k / nz * 2 - 1, v = j / ny, n = (a) => LandShade.hash(seed + i * 7 + k * 131, j * 17 + a, 377) - 0.5;
            const edge = (Math.abs(u) === 1 ? 1 : 0) + (Math.abs(s) === 1 ? 1 : 0) + (j === ny ? 1 : 0), cut = edge > 1 ? 0.012 * (edge - 1) * (1 + 1.6 * (n(1) + 0.5)) : 0;
            const a = u * (w / 2 - cut) + n(2) * 0.024 + lean[0] * v * h, b = s * (d / 2 - cut) + n(3) * 0.016 + lean[1] * v * h;
            const up = j < 0 ? 0 : foot + v * (h - foot) + (j ? n(4) * 0.02 : 0) - (j === ny ? cut + dish * (1 - u * u) * (0.6 + 0.8 * (own(5) + 0.5)) + tilt[0] * u * w / 2 + tilt[1] * s * d / 2 : 0);
            return [x + a * cos + b * sin, y + up + rise * (d ? b / d : 0), z - a * sin + b * cos];
        };
        const tone = (v, k) => { const g = v * (1 + 0.16 * (LandShade.hash(seed, k, 379) - 0.5)); return color.map(c => c * g); };
        let q = 0;
        for (let j = -1; j < ny; j++) {
            const low = j < 0 ? 0.6 : j === 0 ? 0.8 : 0.95;
            for (let i = 0; i < nx; i++) for (const k of [0, nz]) { const p = [at(i, j, k), at(i + 1, j, k), at(i + 1, j + 1, k), at(i, j + 1, k)]; RoadMesh.quad(out, ...(k ? p : [p[1], p[0], p[3], p[2]]), tone(low, q++)); }
            for (let k = 0; k < nz; k++) for (const i of [0, nx]) { const p = [at(i, j, k), at(i, j, k + 1), at(i, j + 1, k + 1), at(i, j + 1, k)]; RoadMesh.quad(out, ...(i ? [p[1], p[0], p[3], p[2]] : p), tone(low, q++)); }
        }
        for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) RoadMesh.quad(out, at(i, ny, k + 1), at(i + 1, ny, k + 1), at(i + 1, ny, k), at(i, ny, k), tone(1.06, q++));
    }

    // The mortared wall along the ride: `rubble` [from, to (the ride's metres), side]. Its two faces in their own stone
    // (Stonework.mortared), each cap a split stone, and its whole length solid
    rubble(rock, area) {
        const W = RimWorks.RUBBLE, [from, to, side] = area.stop.works.rubble, { route } = area, p = {}, rows = [], n = Math.round((to - from) / W.stepM), pos = [], uv = [], { x: ox, z: oz } = area.stop, oy = area.stop.plane.y;
        let along = 0;
        for (let k = 0; k <= n; k++) {
            route.sample(from + (to - from) * k / n, p);
            const cos = Math.cos(p.heading) * side, sin = Math.sin(p.heading) * side, l = p.width / 2 + W.outM, place = (m) => [p.x + cos * (l + m), p.z - sin * (l + m)];
            const row = { y: p.y, s: p.s, inner: place(0), outer: place(W.thickM), mid: place(W.thickM / 2), out: [cos, -sin] };
            if (k) along += Math.hypot(row.mid[0] - rows[k - 1].mid[0], row.mid[1] - rows[k - 1].mid[1]);
            row.along = along;
            const land = this.land ? this.land(...place(W.thickM + 0.3)) : null;
            // (a deep drop is a retaining wall of the road's own: this one stands on its top)
            row.held = !(Number.isFinite(land) && land > p.y - RoadMesh.PARAPET_DROP_M);
            row.low = (row.held ? p.y : Math.min(p.y, land)) - W.footM;
            rows.push(row);
        }
        const face = (a, b, c, d, ua, ub) => [[a, ua], [b, ub], [c, ub], [a, ua], [c, ub], [d, ua]].forEach(([v, u]) => { pos.push(v[0] - ox, v[1] - oy, v[2] - oz); uv.push(u, v[1] - oy); });
        const P = ([x, z], y) => [x, y, z];
        for (let k = 0; k < n; k++) {
            const a = rows[k], b = rows[k + 1], way = side > 0 ? 1 : -1, quad = (...q) => (way > 0 ? face(...q) : face(q[1], q[0], q[3], q[2], q[5], q[4]));
            quad(P(a.inner, a.y - W.footM), P(b.inner, b.y - W.footM), P(b.inner, b.y + W.upM), P(a.inner, a.y + W.upM), a.along, b.along);
            quad(P(b.outer, b.low), P(a.outer, a.low), P(a.outer, a.y + W.upM), P(b.outer, b.y + W.upM), b.along, a.along);
            const dx = b.mid[0] - a.mid[0], dz = b.mid[1] - a.mid[1];
            // (on a retaining wall the ride's own rule for its top holds the bike: WorldGround.zoneAt)
            if (!a.held || !b.held) this.solids.push({ x: (a.mid[0] + b.mid[0]) / 2, z: (a.mid[1] + b.mid[1]) / 2, heading: Math.atan2(dx, dz), along: Math.hypot(dx, dz) + 0.1, across: W.thickM, label: 'rubble wall' });
        }
        for (const [q, way] of [[rows[0], -1], [rows[n], 1]]) {
            const f = [P(q.inner, q.y - W.footM), P(q.outer, q.low), P(q.outer, q.y + W.upM), P(q.inner, q.y + W.upM)];
            if (way * side < 0) face(f[1], f[0], f[3], f[2], W.thickM, 0); else face(...f, 0, W.thickM);
        }
        const body = new THREE.BufferGeometry();
        body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        body.computeVertexNormals();
        body.computeBoundingSphere();
        const mesh = RoadMesh.mesh(body, 'rim-rubble', Stonework.mortared());
        mesh.position.set(ox, oy, oz);
        mesh.castShadow = true;
        this.add(mesh, area);
        const count = Math.round(along / W.capM);
        for (let i = 0, k = 0; i < count; i++) {
            const d = (i + 0.5) / count * along;
            while (k < n - 1 && rows[k + 1].along < d) k++;
            const a = rows[k], b = rows[k + 1], t = (d - a.along) / (b.along - a.along), own = LandShade.hash(i, 5, 381), mix = (u, v) => u + (v - u) * t;
            const tone = W.tone.map(v => v * (0.75 + 0.6 * LandShade.hash(i, 7, 383)));
            RimWorks.block(rock, [mix(a.mid[0], b.mid[0]), mix(a.y, b.y) + W.upM - 0.03, mix(a.mid[1], b.mid[1])], [W.thickM + 0.02, W.capUpM * (0.84 + 0.32 * own) + 0.03, along / count - 0.022], Math.atan2(b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]), 0.03, tone);
            // (the mortar between it and the next)
            RimWorks.block(rock, [mix(a.mid[0], b.mid[0]) + Math.sin(Math.atan2(b.mid[0] - a.mid[0], b.mid[1] - a.mid[1])) * along / count / 2, mix(a.y, b.y) + W.upM - 0.03, mix(a.mid[1], b.mid[1]) + Math.cos(Math.atan2(b.mid[0] - a.mid[0], b.mid[1] - a.mid[1])) * along / count / 2], [W.thickM - 0.02, W.capUpM * 0.8, 0.03], Math.atan2(b.mid[0] - a.mid[0], b.mid[1] - a.mid[1]), 0.004, [0.5, 0.49, 0.47]);
        }
    }

    // Whether a wall of these guards the ride's edge at s on `side`: no marker stones stand there (Scenery.stoneSpot)
    static guards(areas, s, side) {
        return (areas || []).some(({ stop }) => stop.works && stop.works.rubble && stop.works.rubble[2] === side && s > stop.works.rubble[0] - 1.5 && s < stop.works.rubble[1] + 1.5);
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

    // Drawn within seenM of the bike: past it a post is under a pixel
    update(position) {
        for (const mesh of this.group.children) {
            if (!mesh.userData.middle) { mesh.geometry.computeBoundingSphere(); mesh.userData.middle = (mesh.isInstancedMesh ? mesh.boundingSphere : mesh.geometry.boundingSphere).center.clone().add(mesh.position); }
            const m = mesh.userData.middle;
            mesh.visible = Math.hypot(m.x - position.x, m.z - position.z) < (mesh.userData.seenM || RimWorks.RULE.seenM);
        }
    }

    dispose() { for (const mesh of this.group.children) if (mesh.name !== 'rim-boulder') { mesh.geometry.dispose(); if (mesh.name === 'rim-weeds') mesh.material.dispose(); } this.solids = []; }
}
if (typeof module !== 'undefined') module.exports = { RimWorks };
