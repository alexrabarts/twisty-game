// (read once: in jest each read of a global is a slow lookup, load-game.js)
const { Math, Number } = globalThis;

// The stopping places of a world as they are drawn where they meet the road (tests/unit/world-places-clean.test.js;
// .agent/system/world.md, "A stopping place meets the road"). The owner, 2026-11-27, at the start of leg 2: "all the
// junctions around these car parks are a bit of a mess. clean them up."
//
// placeWindow(game, env, store, place) reads one stopping place from the drawn triangles only (the ride's ribbon as its
// shader shows it, the road works, the side roads, the land at full detail, the stops' areas), with its window streamed
// in. A place is either
//   - a pull-in on the ride's verge (manifest.places, a `surface`: WorldPlaces), read square to the ride every metre of
//     its full depth, from the carriageway's edge out to its outer edge, or
//   - a stop's area (manifest.stops, a `plane` and a `ring`), read square to the ride every metre along each run of the
//     ride whose carriageway edge comes within MOUTH_M of its outline, from the edge out into the area, and round its
//     outline, and over a grid inside it.
// On each line, every `stepM`:
//   - slivers: the top of what is drawn is the land, the ground a road lays (a slope's apron) or the ride's verge where
//     its shader shows it (its gravel and grass), between the carriageway and the place: a strip of grass or land
//     where the place should meet the road as one paved surface
//   - steps: the top jumps more than `stepTolM` between two points `stepM` apart (the place at another height from the
//     road)
//   - holes: nothing drawn at a point between two that have a surface
//   - walls: the ride's stone (a wall, its coping, its parapet) or an upright face drawn over the line more than
//     `wallUpM` over the surface: a wall or its end standing in the opening
//   - cover: the land more than `coverM` over the surface of the place (on the lines, and inside a stop's outline every
//     `gridM`)
// and round a stop's outline (away from the ride's edge), every `stepM`:
//   - gaps: the area's edge stands more than `gapM` over the land just past it with nothing drawn down from it (a
//     skirt, a wall's face): the area floats, its edge open
// placeReport(store) gives {places, slivers, steps, holes, walls, cover, gaps}: each a list of {place, s, ...}, one
// entry for each line (or outline point) with the fault, worst first.
export function placeWindow(game, env, store, place, { stepM = 0.25, stepTolM = 0.1, wallUpM = 0.15, coverM = 0.05, gapM = 0.3, gridM = 2, mouthM = 6, lapM = 1.5, vergeM = 1.1 } = {}) {
    const { THREE } = game;
    store.grids = store.grids || new Map();
    for (const k of ['places', 'slivers', 'steps', 'holes', 'walls', 'cover', 'gaps']) store[k] = store[k] || [];
    const v = new THREE.Vector3();
    const r2 = n => Math.round(n * 100) / 100;

    const gridOf = (mesh, start, count, cell, key, attrs = null) => {
        const id = `${mesh.geometry.uuid}:${key}`;
        if (store.grids.has(id)) return store.grids.get(id);
        mesh.updateMatrixWorld(true);
        const pos = mesh.geometry.attributes.position, index = mesh.geometry.index;
        const tris = [], hash = new Map(), values = [];
        for (let i = start; i + 2 < start + count; i += 3) {
            const t = new Float64Array(9);
            for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld); t[k * 3] = v.x; t[k * 3 + 1] = v.y; t[k * 3 + 2] = v.z; }
            if (Math.abs((t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2])) < 1e-6) continue;
            const ref = tris.push(t) - 1;
            if (attrs) values[ref] = [0, 1, 2].map(k => attrs(index ? index.getX(i + k) : i + k));
            for (let cx = Math.floor(Math.min(t[0], t[3], t[6]) / cell); cx <= Math.floor(Math.max(t[0], t[3], t[6]) / cell); cx++) {
                for (let cz = Math.floor(Math.min(t[2], t[5], t[8]) / cell); cz <= Math.floor(Math.max(t[2], t[5], t[8]) / cell); cz++) {
                    const h = cx * 65536 + cz;
                    (hash.get(h) || hash.set(h, []).get(h)).push(ref);
                }
            }
        }
        const grid = {
            hits(x, z, out = []) {
                for (const ref of hash.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) {
                    const t = tris[ref];
                    const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
                    const a = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d, b = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d, c = 1 - a - b;
                    if (a < -1e-9 || b < -1e-9 || c < -1e-9) continue;
                    const w = values[ref];
                    out.push({ y: a * t[1] + b * t[4] + c * t[7], a: w ? w[0].map((_, j) => a * w[0][j] + b * w[1][j] + c * w[2][j]) : null });
                }
                return out;
            }
        };
        store.grids.set(id, grid);
        return grid;
    };
    // Whether (x, z) lies within FACE_M of a face in plan, by its sides (an upright face is a line there). Its box alone
    // holds ground metres off a long face that stands askew to the axes: the hairpin car park's wall, 0.9 m past its
    // bays, was read as standing on them. FACE_M is over half of `stepM`, so a line that crosses a face meets it
    const FACE_M = 0.15;
    const onPlan = (plan, x, z) => plan.some(([ax, az], i) => {
        const [bx, bz] = plan[(i + 1) % 3], dx = bx - ax, dz = bz - az, run = dx * dx + dz * dz;
        const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / run));
        return Math.hypot(ax + dx * t - x, az + dz * t - z) <= FACE_M;
    });
    // Upright faces (walls, parapets, a skirt) by their boxes: closes(x, z, y0, y1) where one stands within 0.4 m of
    // (x, z) and reaches from under y0 + 0.3 up to y1 - 0.3 or higher
    const facesOf = (mesh, start, count, key) => {
        const id = `${mesh.geometry.uuid}:${key}`;
        if (store.grids.has(id)) return store.grids.get(id);
        mesh.updateMatrixWorld(true);
        const pos = mesh.geometry.attributes.position, index = mesh.geometry.index;
        const boxes = [], plans = [], hash = new Map(), cell = 4;
        for (let i = start; i + 2 < start + count; i += 3) {
            const plan = [];
            const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
            for (let k = 0; k < 3; k++) { v.fromBufferAttribute(pos, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld); b[0] = Math.min(b[0], v.x); b[1] = Math.min(b[1], v.y); b[2] = Math.min(b[2], v.z); b[3] = Math.max(b[3], v.x); b[4] = Math.max(b[4], v.y); b[5] = Math.max(b[5], v.z); plan.push([v.x, v.z]); }
            if (b[4] - b[1] < 0.2) continue;
            const ref = boxes.push(b) - 1;
            plans.push(plan);
            for (let cx = Math.floor((b[0] - 0.4) / cell); cx <= Math.floor((b[3] + 0.4) / cell); cx++) for (let cz = Math.floor((b[2] - 0.4) / cell); cz <= Math.floor((b[5] + 0.4) / cell); cz++) { const h = cx * 65536 + cz; (hash.get(h) || hash.set(h, []).get(h)).push(ref); }
        }
        const faces = {
            closes(x, z, y0, y1) { for (const ref of hash.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) { const b = boxes[ref]; if (x >= b[0] - 0.4 && x <= b[3] + 0.4 && z >= b[2] - 0.4 && z <= b[5] + 0.4 && b[1] <= y0 + 0.3 && b[4] >= y1 - 0.3) return true; } return false; },
            over(x, z, y) { for (const ref of hash.get(Math.floor(x / cell) * 65536 + Math.floor(z / cell)) || []) { const b = boxes[ref]; if (x >= b[0] - FACE_M && x <= b[3] + FACE_M && z >= b[2] - FACE_M && z <= b[5] + FACE_M && b[4] > y && b[1] < y + 2 && onPlan(plans[ref], x, z)) return b[4]; } return null; }
        };
        store.grids.set(id, faces);
        return faces;
    };

    // What is drawn now: the land, the ride's ribbon (with what its shader reads for the verge), the side roads, the
    // road works by material, the stops' areas
    const land = [], rideSkins = [], rideFlat = [], sides = [], aprons = [], pavings = [], stone = [], upright = [], areas = [];
    for (const tile of env.tileMeshes.values()) {
        const mesh = tile.mesh || tile;
        if (!mesh || !mesh.isMesh || !/lod0$/.test(mesh.name)) continue;
        land.push(gridOf(mesh, 0, mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count, 8, 'land'));
    }
    const rideGroups = new Set(env.roadMeshes.values());
    for (const group of [...env.roadMeshes.values(), ...env.sideMeshes.values()]) {
        group.traverse(o => {
            if (!o.isMesh) return;
            const whole = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
            if (o.name === 'road-works') {
                for (const g of o.geometry.groups) {
                    if (g.materialIndex === 0) aprons.push(gridOf(o, g.start, g.count, 4, 'apron'));
                    else if (g.materialIndex === 3) pavings.push(gridOf(o, g.start, g.count, 4, 'paving'));
                    if (g.materialIndex === 2 && rideGroups.has(group)) stone.push(gridOf(o, g.start, g.count, 4, 'stone'));
                    if (g.materialIndex === 1 || g.materialIndex === 2 || g.materialIndex >= 4) upright.push(facesOf(o, g.start, g.count, `faces${g.materialIndex}`));
                }
            } else if (o.name === 'road-ribbon' || o.name === 'road-side') {
                const { uv, road, edge, roadArc, roadCutL, roadCutR } = o.geometry.attributes;
                if (!rideGroups.has(group)) sides.push(gridOf(o, 0, whole, 4, 'ribbon'));
                else if (uv && road && edge && roadArc) {
                    const cut = (attr, i) => (attr ? [attr.getX(i), attr.getY(i), attr.getZ(i), attr.getW(i)] : [0, 0, 0, 0]);
                    rideSkins.push(gridOf(o, 0, whole, 4, 'skin', i => [uv.getX(i), road.getX(i), edge.getZ(i), edge.getW(i), roadArc.getX(i), roadArc.getZ(i), ...cut(roadCutL, i), ...cut(roadCutR, i)]));
                } else rideFlat.push(gridOf(o, 0, whole, 4, 'ribbon'));
            }
        });
    }
    // The stops' areas as drawn: the game's meshes (StopArea), or, before them, each outline flat on its plane 5 cm
    // over it as StopScene.areaGeometry laid it
    const meshes = (env.stopMeshes || []).filter(m => m.isMesh && m.name === 'stop-area');
    // (an area's skirt hangs under its surface: it closes an open edge, and is never a wall in the opening)
    const skirts = [];
    for (const mesh of meshes) {
        areas.push(gridOf(mesh, 0, mesh.geometry.attributes.position.count, 4, 'area'));
        skirts.push(facesOf(mesh, 0, mesh.geometry.attributes.position.count, 'skirt'));
    }
    // (and its bank down to the land, StopArea: a mesh of its own in the land's material)
    for (const mesh of (env.stopMeshes || []).filter(m => m.isMesh && m.name === 'stop-bank')) skirts.push(facesOf(mesh, 0, mesh.geometry.attributes.position.count, 'bank'));
    if (!meshes.length && !store.flatAreas) {
        store.flatAreas = (env.stops || []).filter(s => s.plane && Array.isArray(s.ring)).map(stop => ({ stop }));
    }
    const inRing = (ring, x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const planeY = (stop, x, z) => stop.plane.y + stop.plane.gx * (x - stop.x) + stop.plane.gz * (z - stop.z);
    const flatArea = (x, z, out) => { if (meshes.length) return out; for (const { stop } of store.flatAreas || []) if (inRing(stop.ring, x, z)) out.push({ y: planeY(stop, x, z) + 0.05 }); return out; };

    const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const shown = h => {
        const [lat, half, mouthL, mouthR, arcX, arcZ, ...cuts] = h.a;
        const out = Math.abs(lat) - half;
        if (out < 0) return { verge: out, alpha: 1 };
        const c = cuts.slice(lat < 0 ? 0 : 4, lat < 0 ? 4 : 8), t = Math.max(0, Math.min(1, out / vergeM)), along = arcX / (arcZ || 1);
        const lo = c[0] + (c[1] - c[0]) * t, hi = c[2] + (c[3] - c[2]) * t;
        const cut = hi > lo && along >= lo && along <= hi ? 1 : 0;
        return { verge: out, alpha: (1 - smooth(0.3, 1.0, out)) * (1 - Math.max(lat < 0 ? mouthL : mouthR, cut)) };
    };
    // The top of what is drawn at (x, z) within 3 m of y: {y, kind}, kind 'paving' (the carriageway, a pull-in's hard
    // standing, the junction's paving, a side road, a stop's area) or 'ground' (the land, an apron, the ride's verge as
    // its shader shows it); null with nothing drawn. `pad` is the pull-in's outer lateral on this row: the ribbon is its
    // hard standing out to there
    const topAt = (x, z, y, pad = 0) => {
        let top = null;
        const take = (h, kind) => { if (Math.abs(h - y) <= 3 && (top === null || h > top.y + 0.005 || (Math.abs(h - top.y) <= 0.005 && kind === 'paving'))) top = { y: h, kind }; };
        for (const g of land) for (const h of g.hits(x, z)) take(h.y, 'ground');
        for (const g of aprons) for (const h of g.hits(x, z)) take(h.y, 'ground');
        for (const g of [...pavings, ...sides, ...areas, ...rideFlat]) for (const h of g.hits(x, z)) take(h.y, 'paving');
        for (const h of flatArea(x, z, [])) take(h.y, 'paving');
        for (const g of rideSkins) for (const h of g.hits(x, z)) {
            const look = shown(h);
            // (a centimetre's grace: a line's last point falls on the hard standing's outer edge itself)
            if (look.verge < 0 || Math.abs(h.a[0]) <= pad + 0.01) take(h.y, 'paving');
            else if (look.alpha >= 0.5) take(h.y, 'ground');
        }
        return top;
    };
    const landAt = (x, z) => { let y = null; for (const g of land) for (const h of g.hits(x, z)) if (y === null || h.y > y) y = h.y; return y; };
    const stoneOver = (x, z, y) => { let top = null; for (const g of stone) for (const h of g.hits(x, z)) if (h.y > y + wallUpM && h.y < y + 3 && (top === null || h.y > top)) top = h.y; for (const f of upright) { const t = f.over(x, z, y + wallUpM); if (t !== null && (top === null || t > top)) top = t; } return top; };

    // One line out from (x, z) along (ox, oz) for `len` metres, the first `paved` of them read for slivers
    const line = (label, s, x, z, y, ox, oz, len, paved, pad = 0) => {
        let last = null, seen = false, gapOpen = false;
        const faults = {};
        const note = (kind, what) => { if (!faults[kind] || what.size > faults[kind].size) faults[kind] = what; };
        for (let d = 0.05; d <= len + 1e-9; d += stepM) {
            const px = x + ox * d, pz = z + oz * d;
            const top = topAt(px, pz, last ? last.y : y, pad);
            if (!top) { if (seen) gapOpen = true; continue; }
            if (gapOpen) note('holes', { d: r2(d), size: stepM });
            gapOpen = false;
            seen = true;
            if (d <= paved && top.kind === 'ground') note('slivers', { d: r2(d), size: 1 });
            if (last && Math.abs(top.y - last.y) > stepTolM) note('steps', { d: r2(d), size: r2(Math.abs(top.y - last.y)) });
            const ground = landAt(px, pz);
            if (top.kind === 'paving' && ground !== null && ground > top.y + coverM) note('cover', { d: r2(d), size: r2(ground - top.y) });
            const wall = d <= paved ? stoneOver(px, pz, top.y) : null;
            if (wall !== null) note('walls', { d: r2(d), size: r2(wall - top.y) });
            last = top;
        }
        for (const [kind, what] of Object.entries(faults)) store[kind].push({ place: label, s: r2(s), ...what });
    };

    const route = env.route, p = {};
    if (place.kind === 'pull-in') {
        const pl = place.place;
        const verge = typeof game.RoadSurface !== 'undefined' ? game.RoadSurface.VERGE_M : vergeM;
        store.places.push(pl.id);
        for (let s = pl.s + (pl.taper || 0); s <= pl.s + pl.length - (pl.taper || 0); s += 1) {
            route.sample(s, p);
            const half = p.width / 2, ox = pl.side * Math.cos(p.heading), oz = -pl.side * Math.sin(p.heading);
            line(pl.id, s, p.x + ox * half, p.z + oz * half, p.y, ox, oz, verge + pl.depth - 0.2, pl.depth, half + pl.depth);
        }
        return;
    }
    // A stop's area: its mouth along the ride, then its outline and its inside
    const stop = place.stop, ring = stop.ring;
    store.places.push(stop.id);
    for (const sign of [-1, 1]) {
        for (let k = 0; k < route.points.length; k++) {
            const q = route.points[k];
            if (Math.hypot(q.x - stop.x, q.z - stop.z) > 400) continue;
            const s0 = q.s, s1 = k + 1 < route.points.length ? route.points[k + 1].s : q.s;
            for (let s = s0; s < Math.max(s0 + 0.5, s1); s += 1) {
                route.sample(s, p);
                const half = p.width / 2, ox = sign * Math.cos(p.heading), oz = -sign * Math.sin(p.heading);
                const ex = p.x + ox * half, ez = p.z + oz * half;
                let enter = null;
                for (let d = -half; d <= mouthM; d += 0.25) if (inRing(ring, ex + ox * d, ez + oz * d)) { enter = d; break; }
                if (enter === null) continue;
                // (from the edge, or where the outline starts on the carriageway, out lapM into the area)
                const from = Math.max(0, enter);
                line(stop.id, s, ex, ez, p.y, ox, oz, from + lapM, from);
            }
        }
    }
    // Round the outline: the area's edge against the land past it, away from the ride's carriageway
    const near = (x, z) => { const pr = route.project(x, z, null, {}); return pr && pr.index >= 0 ? Math.abs(pr.lateral) - pr.width / 2 : Infinity; };
    for (let i = 0; i < ring.length - 1; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.1) continue;
        let nx = (bz - az) / len, nz = -(bx - ax) / len;
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (inRing(ring, mx + nx * 0.3, mz + nz * 0.3)) { nx = -nx; nz = -nz; }
        for (let d = 0.5; d < len; d += 1) {
            const x = ax + (bx - ax) * d / len, z = az + (bz - az) * d / len;
            if (near(x, z) < mouthM + 2) continue;
            const inside = topAt(x - nx * 0.2, z - nz * 0.2, planeY(stop, x, z));
            const outside = landAt(x + nx * 0.3, z + nz * 0.3);
            if (!inside || outside === null) continue;
            if (inside.y - outside > gapM && ![...upright, ...skirts].some(f => f.closes(x, z, outside, inside.y))) store.gaps.push({ place: stop.id, s: r2(route.project(x, z, null, {}).s), at: [r2(x), r2(z)], size: r2(inside.y - outside) });
        }
    }
    // Inside: no land over the area
    const xs = ring.map(r => r[0]), zs = ring.map(r => r[1]);
    let worst = null;
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += gridM) {
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += gridM) {
            if (!inRing(ring, x, z)) continue;
            const top = topAt(x, z, planeY(stop, x, z)), ground = landAt(x, z);
            if (top && top.kind === 'paving' && ground !== null && ground > top.y + coverM && (!worst || ground - top.y > worst.size)) worst = { place: stop.id, s: r2(route.project(x, z, null, {}).s), at: [r2(x), r2(z)], size: r2(ground - top.y), inside: true };
        }
    }
    if (worst) store.cover.push(worst);
}

export function placeReport(store) {
    const out = { places: store.places || [] };
    for (const k of ['slivers', 'steps', 'holes', 'walls', 'cover', 'gaps']) out[k] = (store[k] || []).slice().sort((a, b) => (b.size || 0) - (a.size || 0));
    return out;
}

// The faults counted for a stage's table: lines (or outline points) with each kind
export function placeCounts(report) {
    const out = {};
    for (const k of ['slivers', 'steps', 'holes', 'walls', 'cover', 'gaps']) out[k] = report[k].length;
    return out;
}
