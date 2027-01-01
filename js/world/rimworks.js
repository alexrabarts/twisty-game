// RimWorks: what stands round a wayside area (StopArea.WAYSIDE `works`), as the photos show it: a wall of pale granite,
// one course of rough stones between square posts, along a stretch of its rim, a kerb of setts between it and the road, a
// path of broken slabs, granite blocks laid for benches along the grass, and boulders. One mesh
// for the dressed stone and one for the boulders of an area; each piece solid (WorldEnvironment puts `at` with the
// scenery's other props).
class RimWorks {
    // The wall: posts `postM` square every `everyM`, stones about `stoneM` long between them; a block is `block` [across,
    // up]; a kerb's sett is `sett` [across, up, along], its slabs `flagM` across (m)
    static get RULE() { return { everyM: 3.3, postM: 0.38, postUpM: 0.95, slabM: 0.36, slabUpM: 0.44, stoneM: 0.62, footM: 0.9, block: [0.52, 0.46], sett: [0.15, 0.045, 0.3], flagM: 0.78, seenM: 900 }; }
    static get TONES() { return [[0.42, 0.42, 0.405], [0.37, 0.374, 0.366], [0.46, 0.456, 0.438], [0.395, 0.394, 0.38]]; }

    constructor(areas) {
        this.solids = [];
        this.group = new THREE.Group();
        this.group.name = 'rim-works';
        for (const area of areas || []) if (area.stop.works) this.build(area);
    }

    build(area) {
        const out = { positions: [], shades: [] }, R = RimWorks.RULE, works = area.stop.works, T = RimWorks.TONES;
        const mark = (x, z, heading, along, across, label) => this.solids.push({ x, z, heading, along, across, label });
        const tone = (x, z) => { const k = LandShade.noise(x, z, 1.3, 341), c = T[Math.floor(k * 3.99)]; return c.map(v => v * (0.9 + 0.2 * LandShade.noise(z, x, 0.7, 343))); };
        for (const line of works.walls || []) {
            // (posts at even steps along the whole line, so a corner of it is a post's too or close by one)
            const at = [0];
            for (let k = 1; k < line.length; k++) at.push(at[k - 1] + Math.hypot(line[k][0] - line[k - 1][0], line[k][1] - line[k - 1][1]));
            const point = d => { let k = 1; while (k < line.length - 1 && at[k] < d) k++; const t = (d - at[k - 1]) / (at[k] - at[k - 1]); return [line[k - 1][0] + (line[k][0] - line[k - 1][0]) * t, line[k - 1][1] + (line[k][1] - line[k - 1][1]) * t]; };
            const n = Math.round(at[at.length - 1] / R.everyM), step = at[at.length - 1] / n;
            for (let k = 0; k <= n; k++) {
                const [x, z] = point(k * step), y = area.heightAt(x, z), [nx, nz] = point(Math.min(n, k + 1) * step), [px, pz] = point(Math.max(0, k - 1) * step), h = Math.atan2(nx - px, nz - pz);
                RimWorks.block(out, [x, y - R.footM, z], [R.postM, R.postUpM + R.footM, R.postM], h, 0.05, tone(x, z));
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
                    RimWorks.block(out, [sx, y + rise * t - R.footM, sz], [R.slabM * (0.9 + 0.2 * own), R.slabUpM + 0.1 * (own - 0.5) + R.footM, long - 0.025], g + 0.05 * (own - 0.5), 0.05, tone(sx * 3, sz * 3), rise * long / run);
                }
                mark(mx, mz, g, run, R.slabM, 'granite wall');
            }
        }
        for (const [x, z, heading, long] of works.blocks || []) {
            RimWorks.block(out, [x, this.foot(area, x, z) - 0.16, z], [R.block[0], R.block[1] + 0.16, long], heading, 0.045, tone(x, z));
            mark(x, z, heading, long, R.block[0], 'granite block');
        }
        if (works.kerb && area.route && area.route.sample) this.kerb(out, area, tone);
        for (const path of works.paths || []) this.path(out, area, path);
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
            if (!mesh.userData.middle) { mesh.geometry.computeBoundingSphere(); mesh.userData.middle = (mesh.isInstancedMesh ? mesh.boundingSphere : mesh.geometry.boundingSphere).center.clone(); }
            const m = mesh.userData.middle;
            mesh.visible = Math.hypot(m.x - position.x, m.z - position.z) < RimWorks.RULE.seenM;
        }
    }

    dispose() { for (const mesh of this.group.children) if (mesh.name === 'rim-works') mesh.geometry.dispose(); this.solids = []; }
}
if (typeof module !== 'undefined') module.exports = { RimWorks };
