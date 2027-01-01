// (read once: in jest each read of a global is a slow lookup, load-game.js)
const { Math, Number } = globalThis;

// The land at the ride's bridge ends and under its verge, read from the drawn triangles. Shared by the node test
// (tests/unit/world-bridge-ends.test.js) and tools/world/debug/bridge-ends.mjs.
//
// bridgeEndsWindow(game, env, store, s0, s1) reads the ride's segments from s0 to s1 and the road works drawn round
// every end of a ride bridge (a row with the bridge bit next to one without) whose row lies in that stretch:
//   voids   a point of the verge where the verge is drawn see-through (its outer part, past VOID_OUT_M from the
//           carriageway's edge, where the hard verge of a structure is not in full: RoadMesh.feather of the structure
//           bit under 1), not under a drawn surface (a wall's coping), with no drawn surface but the ride's own
//           ribbon within `voidM` under it: the verge's thin
//           edge shows the void or the land far below through it. Read every 2 m of the ride, three points across
//           each side
//   faces   a triangle of the land's ground the road works lay (the apron: RoadMesh.edgeWorks group 0, the land's
//           material and its world-space texture) within `nearM` of a bridge's end (and of its metres of ride) that stands steeper than
//           `steepY` (its normal's y): the texture is laid on the ground plane, so on such a face it runs down in
//           streaks, and lit as the land is it reads as a strip of another colour
//   seams   a vertex of that ground within `nearM` of a bridge's end where the light it is drawn with (its normal)
//           turns more than `seamDeg` from the land's own (the normal the land's mesh is drawn with there, evened
//           between its nodes; the land's slope within 2 m where no land is drawn) at its foot, or from the slope it lies on down the slope (not at the verge's edge,
//           a crease the flat ground under the verge and the slope share): a band of another light along the
//           bridge's end
// bridgeEndsReport(store) gives {voids, faces, seams, ends} (the places once each, by 10 m of ride s and side, and
// the bridge ends read).
export const BRIDGE_END_RULES = { voidM: 0.15, voidOutM: 0.35, voidInM: 0.25, nearM: 30, steepY: 0.5, seamDeg: 25, footM: 0.3 };

export function bridgeEndsWindow(game, env, store, s0, s1, rules = BRIDGE_END_RULES) {
    const { THREE, RoadMesh } = game;
    const v = new THREE.Vector3();
    store.voids = store.voids || new Map();
    store.faces = store.faces || new Map();
    store.seams = store.seams || new Map();
    store.ends = store.ends || new Set();
    store.read = store.read || new Set();
    const triangles = (mesh, start, count) => {
        mesh.updateMatrixWorld(true);
        const pos = mesh.geometry.attributes.position, index = mesh.geometry.index, out = [];
        for (let i = start; i + 2 < start + count; i += 3) {
            const t = new Float64Array(9);
            for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld); t[k * 3] = v.x; t[k * 3 + 1] = v.y; t[k * 3 + 2] = v.z; }
            out.push({ t, i });
        }
        return out;
    };
    // Everything drawn now but the ride's own ribbons, hashed by 4 m cells
    const cell = 4, hash = new Map(), tris = [];
    const add = list => {
        for (const { t } of list) {
            if (Math.abs((t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2])) < 1e-6) continue;
            const ref = tris.push(t) - 1;
            for (let cx = Math.floor(Math.min(t[0], t[3], t[6]) / cell); cx <= Math.floor(Math.max(t[0], t[3], t[6]) / cell); cx++) {
                for (let cz = Math.floor(Math.min(t[2], t[5], t[8]) / cell); cz <= Math.floor(Math.max(t[2], t[5], t[8]) / cell); cz++) {
                    const h = cx * 65536 + cz;
                    (hash.get(h) || hash.set(h, []).get(h)).push(ref);
                }
            }
        }
    };
    const whole = mesh => triangles(mesh, 0, mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count);
    for (const built of env.tileMeshes.values()) {
        const mesh = built.mesh || built;
        if (mesh && mesh.isMesh && /lod0$/.test(mesh.name)) add(whole(mesh));
    }
    const works = [];
    for (const group of env.roadMeshes.values()) {
        group.traverse(o => {
            if (!o.isMesh || o.name === 'tube-fittings' || o.name === 'road-ribbon') return;
            add(whole(o));
            if (o.name === 'road-works') works.push(o);
        });
    }
    for (const group of env.sideMeshes.values()) group.traverse(o => { if (o.isMesh && o.name !== 'tube-fittings') add(whole(o)); });
    if (env.town && env.town.mesh) add(whole(env.town.mesh));
    const topUnder = (x, z, under) => {
        let best = null;
        for (const ref of hash.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) {
            const t = tris[ref];
            const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
            const a = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, b = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, c = 1 - a - b;
            if (a < -1e-9 || b < -1e-9 || c < -1e-9) continue;
            const y = a * t[1] + b * t[4] + c * t[7];
            if (y <= under && (best === null || y > best)) best = y;
        }
        return best;
    };
    const route = env.route, points = route.points;
    const from = Math.max(0, route.indexAt(s0)), to = Math.min(points.length - 2, route.indexAt(s1));
    // The structure's share of each row's verge, as the near ribbon draws it (RoadMesh.nearRibbon `built`)
    const lo = Math.max(0, from - 4), hi = Math.min(points.length - 1, to + 5);
    const rows = points.slice(lo, hi + 1);
    const built = RoadMesh.feather(rows, rows.map(p => p.s), p => (p.bits & 7) !== 0 && !p.viaduct);
    const curve = RoadMesh.curvature(rows);
    // The verge: every 2 m of ride
    for (let i = from; i <= to; i++) {
        const a = points[i], b = points[i + 1];
        if ((a.bits & 7) && (b.bits & 7)) continue;
        if (a.padN || a.padP || b.padN || b.padP) continue;
        const steps = Math.max(1, Math.round((b.s - a.s) / 2));
        for (let n = 0; n < steps; n++) {
            const t = (n + 0.5) / steps, s = a.s + (b.s - a.s) * t;
            if (store.read.has(Math.round(s * 10))) continue;
            store.read.add(Math.round(s * 10));
            const hard = built[i - lo] + (built[i + 1 - lo] - built[i - lo]) * t;
            if (hard > 0.98) continue;
            const p = route.sample(s, {});
            const half = p.width / 2, nx = Math.cos(p.heading), nz = -Math.sin(p.heading);
            // (the verge as wide as the ribbon draws it there: narrowed onto a structure's row, and held within the
            // radius on a bend's inside, RoadMesh.hold)
            const widths = [i, i + 1].map(j => {
                const q = points[j], h = q.width / 2, [vn, vp] = RoadMesh.verges(q);
                const o = RoadMesh.hold([-h - vn, -h, h, h + vp], curve[j - lo]).offsets;
                return [-o[0] - h, o[3] - h];
            });
            for (const side of [-1, 1]) {
                const width = widths[0][side < 0 ? 0 : 1] + (widths[1][side < 0 ? 0 : 1] - widths[0][side < 0 ? 0 : 1]) * t;
                if (width < rules.voidOutM + 0.1) continue;
                for (const out of [rules.voidOutM, (rules.voidOutM + width) / 2, width - rules.voidInM]) {
                    // (no side road's mouth: the verge is not drawn there)
                    const style = env.roadStyles ? env.roadStyles()[i] : null;
                    if (style && (style.mouthL || style.mouthR || style.pavedL || style.pavedR || style.cutL || style.cutR)) continue;
                    const d = half + out, x = p.x + nx * d * side, z = p.z + nz * d * side, y = p.y + RoadMesh.LIFT_M;
                    // (a wall's coping or a structure drawn over it hides it)
                    const over = topUnder(x, z, y + 1.5);
                    if (over !== null && over > y + 0.01) continue;
                    const under = topUnder(x, z, y + 0.01);
                    if (under !== null && y - under <= rules.voidM) continue;
                    const gap = under === null ? null : Math.round((y - under) * 100) / 100;
                    const key = `${Math.round(s / 10)}|${side}`;
                    const old = store.voids.get(key);
                    if (!old || (gap === null ? Infinity : gap) > (old.gapM === null ? Infinity : old.gapM)) store.voids.set(key, { s: Math.round(s * 10) / 10, side, out: Math.round(out * 100) / 100, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, gapM: gap, hard: Math.round(hard * 100) / 100 });
                }
            }
        }
    }
    // The bridge ends in the stretch, and the ground the works lay round them
    const ends = [];
    for (let i = Math.max(1, from); i <= to + 1 && i < points.length; i++) {
        const was = (points[i - 1].bits & 2) !== 0, is = (points[i].bits & 2) !== 0;
        if (was === is) continue;
        const row = is ? points[i] : points[i - 1];
        const key = Math.round(row.s);
        if (store.ends.has(key)) continue;
        store.ends.add(key);
        ends.push({ s: row.s, x: row.x, y: row.y, z: row.z });
    }
    if (!ends.length) return;
    // (on the end's own leg: by a stack of hairpins another leg's works lie within the reach)
    const near = (x, z) => {
        const e = ends.find(q => Math.hypot(x - q.x, z - q.z) < rules.nearM);
        return e && Math.abs(route.project(x, z, null).s - e.s) < rules.nearM ? e : null;
    };
    // (the land as it is drawn: under a way to a house it is the land the way's ribbon lies over, not the way's bed)
    const way = env.access ? env.access.access : null;
    const landAt = (x, z) => { const y = way && way.bedAt(x, z) !== null ? env.ground.tileHeight(x, z, false) : env.ground.landY(x, z, null); return Number.isFinite(y) ? y : null; };
    const landNormal = (x, z) => {
        const h = 2, at = (px, pz) => (landAt ? landAt(px, pz) : null);
        const a = at(x - h, z), b = at(x + h, z), c = at(x, z - h), d = at(x, z + h);
        if ([a, b, c, d].some(q => q === null || !Number.isFinite(q))) return null;
        const n = new THREE.Vector3(a - b, 2 * h, c - d).normalize();
        return n;
    };
    // The light of the land as its mesh carries it between its nodes: the highest land triangle over the point
    const lit = new Map();
    for (const built of env.tileMeshes.values()) {
        const mesh = built.mesh || built, g = mesh && mesh.geometry, normal = g && g.attributes.normal;
        if (!normal) continue;
        const count = g.index ? g.index.count : g.attributes.position.count;
        for (const { t, i } of triangles(mesh, 0, count)) {
            if (!ends.some(e => Math.hypot(t[0] - e.x, t[2] - e.z) < rules.nearM + 16)) continue;
            const n = new Float64Array(9);
            for (let k = 0; k < 3; k++) { const q = g.index ? g.index.getX(i + k) : i + k; n[k * 3] = normal.getX(q); n[k * 3 + 1] = normal.getY(q); n[k * 3 + 2] = normal.getZ(q); }
            for (let cx = Math.floor(Math.min(t[0], t[3], t[6]) / 8); cx <= Math.floor(Math.max(t[0], t[3], t[6]) / 8); cx++) {
                for (let cz = Math.floor(Math.min(t[2], t[5], t[8]) / 8); cz <= Math.floor(Math.max(t[2], t[5], t[8]) / 8); cz++) {
                    const key = `${cx},${cz}`;
                    if (!lit.has(key)) lit.set(key, []);
                    lit.get(key).push({ t, n });
                }
            }
        }
    }
    const landLight = (x, z) => {
        let best = null, top = -Infinity;
        for (const { t, n } of lit.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`) || []) {
            const d = (t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2]);
            if (Math.abs(d) < 1e-6) continue;
            const b = ((x - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (z - t[2])) / d, c = ((t[3] - t[0]) * (z - t[2]) - (x - t[0]) * (t[5] - t[2])) / d;
            if (b < -1e-6 || c < -1e-6 || b + c > 1 + 1e-6) continue;
            const y = t[1] + b * (t[4] - t[1]) + c * (t[7] - t[1]);
            if (y <= top) continue;
            top = y;
            best = new THREE.Vector3(...[0, 1, 2].map(k => n[k] * (1 - b - c) + n[3 + k] * b + n[6 + k] * c)).normalize();
        }
        return best || landNormal(x, z);
    };
    for (const mesh of works) {
        const g = mesh.geometry, group = g.groups.find(q => q.materialIndex === 0);
        if (!group || !group.count) continue;
        const normal = g.attributes.normal;
        for (const { t, i } of triangles(mesh, group.start, group.count)) {
            const cx = (t[0] + t[3] + t[6]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
            const e = near(cx, cz);
            if (!e) continue;
            const u = new THREE.Vector3(t[3] - t[0], t[4] - t[1], t[5] - t[2]), w = new THREE.Vector3(t[6] - t[0], t[7] - t[1], t[8] - t[2]);
            const n = u.cross(w);
            const area = n.length() / 2;
            if (area < 1e-4) continue;
            n.normalize();
            if (n.y < 0) n.negate();
            const side = Math.sign(((cx - e.x) * Math.cos(points[route.indexAt(e.s)].heading) - (cz - e.z) * Math.sin(points[route.indexAt(e.s)].heading)) || 1);
            const key = `${Math.round(e.s)}|${side}`;
            if (n.y < rules.steepY) {
                if (area > 0.05) {
                    const old = store.faces.get(key) || { s: Math.round(e.s), side, triangles: 0, areaM2: 0, at: null };
                    old.triangles++;
                    old.areaM2 = Math.round((old.areaM2 + area) * 100) / 100;
                    const p = route.project(cx, cz, null);
                    if (!old.at || area > old.at.areaM2) old.at = { s: Math.round(p.s * 10) / 10, lateral: Math.round(p.lateral * 10) / 10, overRoadM: Math.round(((t[1] + t[4] + t[7]) / 3 - p.y) * 10) / 10, areaM2: Math.round(area * 100) / 100 };
                    store.faces.set(key, old);
                }
                continue;
            }
            // The light it is drawn with, at each corner, against the land's at its foot or the slope it lies on
            for (let k = 0; k < 3; k++) {
                const drawn = new THREE.Vector3(normal.getX(i + k), normal.getY(i + k), normal.getZ(i + k)).normalize();
                const px = t[k * 3], py = t[k * 3 + 1], pz = t[k * 3 + 2];
                const land = landAt ? landAt(px, pz) : null;
                const foot = land !== null && Number.isFinite(land) && Math.abs(py - land) < rules.footM;
                // (the verge's edge, where the ground under the verge meets the slope, is a crease both share: its
                // light is between the two)
                if (!foot && Math.abs(py - route.project(px, pz, null).y) < 0.15) continue;
                const want = foot ? landLight(px, pz) : n;
                if (!want) continue;
                const deg = Math.acos(Math.max(-1, Math.min(1, drawn.dot(want)))) * 180 / Math.PI;
                if (deg <= rules.seamDeg) continue;
                const old = store.seams.get(key) || { s: Math.round(e.s), side, vertices: 0, worstDeg: 0, at: null };
                old.vertices++;
                if (deg > old.worstDeg) {
                    const q = route.project(px, pz, null);
                    old.at = { s: Math.round(q.s * 10) / 10, lateral: Math.round(q.lateral * 10) / 10, overRoadM: Math.round((py - q.y) * 10) / 10, foot, drawn: drawn.toArray().map(c => Math.round(c * 100) / 100), want: want.toArray().map(c => Math.round(c * 100) / 100) };
                }
                old.worstDeg = Math.max(old.worstDeg, Math.round(deg));
                store.seams.set(key, old);
            }
        }
    }
}

export function bridgeEndsReport(store) {
    const list = map => [...(map || new Map()).values()];
    return {
        voids: list(store.voids).sort((a, b) => (b.gapM ?? 99) - (a.gapM ?? 99)),
        faces: list(store.faces).sort((a, b) => b.areaM2 - a.areaM2),
        seams: list(store.seams).sort((a, b) => b.vertices - a.vertices),
        ends: (store.ends || new Set()).size
    };
}
