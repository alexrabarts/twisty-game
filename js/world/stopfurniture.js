// StopFurniture: what stands round a stop's area, in kinds any stop can take, measured in the owner's photos of the
// lookout over Airolo (2026-12-28):
//
//   steelRail   the pass road's guard rail: a W-beam on steel posts that lean out from it, a tube along their heads, and a
//               timber snow stake now and then. By rule along every side of an area with a drop past it (DROP)
//   panelRail   a tube railing hung with grey boards, between a lot and the road beside it
//   signs       a plate on a post by its shape: the blue disc with a white arrow, the black board with white chevrons,
//               and the bare grey back of a board that faces the other way
//   pole        a tall timber pole
//   wingWall    a retaining wall cast in lifts, its head cut to the slope it holds, and the fill behind it
//   rockFace    the bare face a lot was cut out of the hill by: a skin of sprayed and bare rock on the land. By rule
//               along every side of an area with a bank past it (BANK)
//
// The first five go into the one props mesh of their car park (CarPark.propsGeometry's soup: {positions, shades}), so
// they cost no draw; the rock has a material of its own.
class StopFurniture {
    // A drop: the land this far past the outline lies this much lower than the area. A bank: it lies this much higher.
    // `leastM`: the least run of either that gets a rail or a face, `clearM` how far a road keeps both off
    static get DROP() { return { outM: 5, lowM: 1.4, keepM: 0.8, leastM: 6, clearM: 1.6, joinM: 8 }; }
    static get BANK() { return { outM: 14, highM: 6, leastM: 8, clearM: 2.5, footM: 11 }; }
    static get STEEL() { return [0.36, 0.36, 0.35]; }
    static get RAIL() { return { everyM: 2, topM: 1.12, tubeR: 0.045, leanM: 0.2, beam: [0.42, 0.74], steelM: 0.012, stakeEvery: 4, inM: 0.25 }; }
    static get PANEL() { return { everyM: 2.1, topM: 1.32, tubeR: 0.03, board: [0.84, 1.26], board_: [0.66, 0.66, 0.65], tube: [0.42, 0.43, 0.43], inM: 0.35, gateM: 7 }; }
    static get WALL() { return { color: [0.36, 0.35, 0.32], liftM: 1.55, panelM: 5, thickM: 0.45, lean: 0.12, stepM: 1 }; }
    static get ROCK() { return { stepM: 0.8, rows: 16, highM: 12, outM: 0.55 }; }

    // The outline cut into points about `step` apart, each with the way along it and the way out of the area
    static walk(ring, step) {
        const n = ring.length, out = [];
        let s = 0;
        for (let i = 0; i < n; i++) {
            const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % n], len = Math.hypot(bx - ax, bz - az);
            if (len < 0.05) continue;
            const ux = (bx - ax) / len, uz = (bz - az) / len;
            let ox = uz, oz = -ux;
            if (StopArea.inside(ring, (ax + bx) / 2 + ox * 0.05, (az + bz) / 2 + oz * 0.05)) { ox = -ox; oz = -oz; }
            const k = Math.max(1, Math.round(len / step));
            for (let j = 0; j < k; j++) out.push({ x: ax + ux * len * j / k, z: az + uz * len * j / k, ux, uz, ox, oz, s: s + len * j / k });
            s += len;
        }
        // (the way out turns through a corner, not at it)
        const m = out.length;
        return out.map((p, i) => {
            const a = out[(i + m - 1) % m], b = out[(i + 1) % m];
            const x = a.ox + 2 * p.ox + b.ox, z = a.oz + 2 * p.oz + b.oz, l = Math.hypot(x, z) || 1;
            return { ...p, ox: x / l, oz: z / l };
        });
    }

    // The runs of the outline's points that pass `test`, each at least `leastM` long (the ring closes on itself)
    static runs(points, test, leastM, joinM = 0, may = () => true, goesOn = () => false) {
        const n = points.length, out = [], ok = points.map(test);
        // (a gap of up to `joinM` between two of them, one to a point a metre, is one run with them)
        for (let i = 0; i < n && joinM; i++) if (ok[i] && !ok[(i + 1) % n]) {
            let k = 1;
            while (k <= joinM && !ok[(i + 1 + k) % n]) k++;
            if (k <= joinM && Array.from({ length: k }, (_, q) => points[(i + 1 + q) % n]).every(may)) for (let q = 0; q < k; q++) ok[(i + 1 + q) % n] = true;
        }
        // (and one of any length all of whose points pass `goesOn`)
        const ends = ok.slice();
        for (let i = 0; i < n; i++) if (ends[i] && !ends[(i + 1) % n]) {
            let k = 1;
            while (k < n && !ends[(i + 1 + k) % n]) k++;
            if (k < n && Array.from({ length: k }, (_, q) => points[(i + 1 + q) % n]).every(goesOn)) for (let q = 0; q < k; q++) ok[(i + 1 + q) % n] = true;
        }
        const start = ok.findIndex((v, i) => v && !ok[(i + n - 1) % n]);
        if (start < 0) return ok[0] ? [points.slice()] : [];
        for (let k = 0, run = null; k <= n; k++) {
            const i = (start + k) % n;
            if (k < n && ok[i]) (run = run || []).push(points[i]);
            else if (run) {
                let len = 0;
                for (let j = 1; j < run.length; j++) len += Math.hypot(run[j].x - run[j - 1].x, run[j].z - run[j - 1].z);
                if (len >= leastM) out.push(run);
                run = null;
            }
        }
        return out;
    }

    // Where an area has a drop past it, and where a bank: `land(x, z)` the ground as drawn, `road(x, z, margin)` whether a
    // carriageway is that near
    static sides(area, land, road) {
        const points = StopFurniture.walk(area.ring, 1), D = StopFurniture.DROP, B = StopFurniture.BANK;
        const off = (p, clearM) => { for (const t of [0, 2, 4]) if ((road && road(p.x + p.ox * t, p.z + p.oz * t, clearM)) || area.paved(p.x + p.ox * (t + 0.6), p.z + p.oz * (t + 0.6))) return false; return true; };
        const over = (p, outM) => { const y = land(p.x + p.ox * outM, p.z + p.oz * outM); return Number.isFinite(y) && y !== null ? y - area.heightAt(p.x, p.z) : 0; };
        return {
            drops: StopFurniture.runs(points, p => over(p, D.outM) < -D.lowM && off(p, D.clearM), D.leastM, D.joinM, p => off(p, D.clearM),
                // (a rail goes on past a lesser drop between two parts of it: at the lookout 15 m of it was missing where the
                // land lay 1.1 to 1.3 m down)
                p => over(p, D.outM) < -D.keepM && off(p, D.clearM)),
            banks: StopFurniture.runs(points, p => over(p, B.outM) > B.highM && over(p, 2) > -0.4 && off(p, B.clearM), B.leastM)
        };
    }

    // A run without the few metres the group rides in through: where the way in crosses it, if that way is on a road all
    // along up to there. (One that is not has its riders led round by the road to the lot's own mouth, StopScene)
    static gated(run, area, road) {
        const path = area.stop.path || [], [a, b] = path, gate = StopFurniture.PANEL.gateM / 2;
        if (!b || !road) return [run];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
        const aside = p => (p.x - a[0]) * uz - (p.z - a[1]) * ux, along = p => (p.x - a[0]) * ux + (p.z - a[1]) * uz;
        const at = run.reduce((best, p) => (Math.abs(aside(p)) < Math.abs(aside(best)) ? p : best)), far = along(at);
        if (Math.abs(aside(at)) > 1 || far < 0 || far > len) return [run];
        for (let d = 0; d < far - 1; d++) { const x = a[0] + ux * d, z = a[1] + uz * d; if (!road(x, z, 0) && !area.paved(x, z)) return [run]; }
        const parts = [[]];
        for (const p of run) if (Math.hypot(p.x - at.x, p.z - at.z) > gate) parts.at(-1).push(p); else if (parts.at(-1).length) parts.push([]);
        return parts.filter(p => p.length > 1);
    }

    // A tube through points [x, y, z]
    static tube(out, points, r, color) {
        for (let i = 0; i + 1 < points.length; i++) PlaceMesh.round(out, points[i], points[i + 1], r, color);
    }

    // Points `every` apart along a run, each `inM` in from it
    static posts(run, every, inM) {
        const out = [];
        let left = 0;
        for (let i = 0; i < run.length; i++) {
            const p = run[i], q = run[i + 1];
            if (!q) { if (!out.length || Math.hypot(out.at(-1).x - (p.x - p.ox * inM), out.at(-1).z - (p.z - p.oz * inM)) > every * 0.4) out.push({ ...p, x: p.x - p.ox * inM, z: p.z - p.oz * inM }); break; }
            const d = Math.hypot(q.x - p.x, q.z - p.z);
            for (; left < d; left += every) { const u = left / d; out.push({ ...p, x: p.x + (q.x - p.x) * u - p.ox * inM, z: p.z + (q.z - p.z) * u - p.oz * inM }); }
            left -= d;
        }
        return out;
    }

    static solids(posts, label) {
        const out = [];
        for (let i = 0; i + 1 < posts.length; i++) {
            const a = posts[i], b = posts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
            if (len > 0.5) out.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: Math.atan2(b.x - a.x, b.z - a.z), along: Math.max(0.3, len - 0.35), across: 0.2, label });
        }
        return out;
    }

    // Whether two boxes on the ground ({x, z, heading, along, across}) lie over each other
    static meet(a, b) {
        const dx = b.x - a.x, dz = b.z - a.z, axes = w => [[Math.sin(w.heading), Math.cos(w.heading), w.along / 2], [Math.cos(w.heading), -Math.sin(w.heading), w.across / 2]];
        const A = axes(a), B = axes(b), reach = (X, ux, uz) => X.reduce((n, [x, z, half]) => n + half * Math.abs(x * ux + z * uz), 0);
        return [...A, ...B].every(([ux, uz]) => Math.abs(dx * ux + dz * uz) < reach(A, ux, uz) + reach(B, ux, uz));
    }

    static steelRail(out, run, at) {
        const R = StopFurniture.RAIL, steel = StopFurniture.STEEL, posts = StopFurniture.posts(run, R.everyM, R.inM);
        const y = p => at(p.x, p.z), lift = (p, h, o) => [p.x + p.ox * o, y(p) + h, p.z + p.oz * o];
        posts.forEach((p, i) => {
            // (upright past the beam, then leaning out to the tube at its head)
            const heading = Math.atan2(p.ox, p.oz);
            RoadMesh.box(out, p.x + p.ox * 0.1, y(p) + 0.32, p.z + p.oz * 0.1, 0.12, 0.94, 0.09, heading, steel);
            PlaceMesh.round(out, lift(p, 0.74, 0.1), lift(p, R.topM, R.leanM), 0.05, steel);
            if (i % R.stakeEvery === 2) RoadMesh.box(out, p.x + p.ox * 0.42, y(p) + 0.65, p.z + p.oz * 0.42, 0.1, 1.5, 0.05, heading, [0.5, 0.45, 0.36]);
        });
        StopFurniture.tube(out, posts.map(p => lift(p, R.topM, R.leanM)), R.tubeR, steel.map(c => c * 1.12));
        // The W-beam: two ridges and the valley between them, both faces
        const [lo, hi] = R.beam, mid = (lo + hi) / 2;
        const profile = [[0, lo], [-0.07, lo + 0.06], [-0.07, mid - 0.045], [-0.02, mid], [-0.07, mid + 0.045], [-0.07, hi - 0.06], [0, hi]];
        for (let i = 0; i + 1 < posts.length; i++) for (let k = 0; k + 1 < profile.length; k++) {
            const c = steel.map(v => v * (k === 1 || k === 4 ? 1.12 : k === 0 || k === 3 ? 0.86 : 1));
            const a = lift(posts[i], profile[k][1], profile[k][0]), b = lift(posts[i + 1], profile[k][1], profile[k][0]), d = lift(posts[i], profile[k + 1][1], profile[k + 1][0]), e = lift(posts[i + 1], profile[k + 1][1], profile[k + 1][0]);
            RoadMesh.quad(out, a, b, e, d, c);
            // (the other face the steel's thickness behind it: in one plane the two flickered through each other)
            const back = [posts[i], posts[i + 1]].map(q => v => [v[0] + q.ox * R.steelM, v[1], v[2] + q.oz * R.steelM]);
            RoadMesh.quad(out, back[0](d), back[1](e), back[1](b), back[0](a), c);
        }
        return StopFurniture.solids(posts, 'guard rail');
    }

    static panelRail(out, run, at) {
        const P = StopFurniture.PANEL, posts = StopFurniture.posts(run, P.everyM, P.inM), y = p => at(p.x, p.z);
        for (const p of posts) PlaceMesh.round(out, [p.x, y(p) - 0.1, p.z], [p.x, y(p) + P.topM + 0.06, p.z], P.tubeR * 1.2, P.tube, true);
        for (const h of [P.board[0] - 0.05, P.topM]) StopFurniture.tube(out, posts.map(p => [p.x, y(p) + h, p.z]), P.tubeR * 0.8, P.tube);
        for (let i = 0; i + 1 < posts.length; i++) {
            const a = posts[i], b = posts[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z), heading = Math.atan2(b.x - a.x, b.z - a.z);
            const tone = 0.94 + 0.12 * CarPark.hash(Math.round(a.x * 3), Math.round(a.z * 3), 5), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, my = (y(a) + y(b)) / 2;
            RoadMesh.box(out, mx, my + (P.board[0] + P.board[1]) / 2, mz, 0.025, P.board[1] - P.board[0], len - 0.24, heading, P.board_.map(c => c * tone));
        }
        return StopFurniture.solids(posts, 'railing');
    }

    // A plate on its post: {x, z, heading (the way its face looks), kind 'arrow' | 'chevron' | 'back', upM its lower edge}
    static sign(out, { x, z, heading, kind, upM = 1.9 }, at) {
        const y = at(x, z), grey = [0.4, 0.42, 0.44], post = [0.42, 0.43, 0.43], white = [0.8, 0.8, 0.78];
        const fx = Math.sin(heading), fz = Math.cos(heading), rx = fz, rz = -fx;
        const p = (l, h, o) => [x + rx * l + fx * o, y + h, z + rz * l + fz * o];
        const tri = (a, b, c, color) => { out.positions.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) out.shades.push(...color); };
        // (a flat shape of corners [l, h], anticlockwise to one who looks at the face)
        const flat = (corners, o, color) => { for (let i = 1; i + 1 < corners.length; i++) tri(p(...corners[0], o), p(...corners[i], o), p(...corners[i + 1], o), color); };
        if (kind === 'arrow') {
            const r = 0.4, mid = upM + r, disc = (q, o, color) => flat(Array.from({ length: 24 }, (_, k) => [Math.cos(k * Math.PI / 12) * q, mid + Math.sin(k * Math.PI / 12) * q]), o, color);
            disc(r, 0.05, white);
            disc(r - 0.025, 0.052, [0.03, 0.2, 0.55]);
            flat([[-0.05, mid - 0.27], [0.05, mid - 0.27], [0.05, mid + 0.1], [-0.05, mid + 0.1]], 0.054, white);
            flat([[0, mid + 0.29], [-0.17, mid + 0.07], [-0.09, mid + 0.05], [0, mid + 0.16]], 0.054, white);
            flat([[0, mid + 0.29], [0, mid + 0.16], [0.09, mid + 0.05], [0.17, mid + 0.07]], 0.054, white);
            PlaceMesh.round(out, p(0, mid, 0.02), p(0, mid, 0.048), r, grey, true);
        } else {
            const w = kind === 'chevron' ? 0.25 : 0.42, h = kind === 'chevron' ? 1.2 : 1;
            RoadMesh.box(out, ...p(0, upM + h / 2, 0.055), 2 * w, h, 0.02, heading, kind === 'chevron' ? [0.05, 0.05, 0.05] : grey);
            if (kind === 'chevron') for (const c of [0.3, 0.9]) {
                flat([[-w, upM + c], [w, upM + c + 0.22], [w, upM + c + 0.42], [-w, upM + c + 0.2]], 0.068, white);
                flat([[-w, upM + c], [-w, upM + c - 0.2], [w, upM + c - 0.42], [w, upM + c - 0.22]].map(([l, v]) => [l, Math.max(upM, v)]), 0.068, white);
            } else for (const k of [0.25, 0.75]) RoadMesh.box(out, ...p(0, upM + h * k, 0.03), 1.7 * w, 0.05, 0.03, heading, post);
        }
        const high = kind === 'arrow' ? upM + 0.75 : upM + (kind === 'chevron' ? 1.2 : 1.05);
        PlaceMesh.round(out, [x, y - 0.3, z], [x, y + high, z], 0.035, post, true);
        return [{ x, z, heading: 0, along: 0.12, across: 0.12, label: 'sign post' }];
    }

    static pole(out, { x, z, highM = 9 }, at) {
        const y = at(x, z);
        PlaceMesh.round(out, [x, y - 0.3, z], [x + 0.05, y + highM, z], 0.12, [0.42, 0.38, 0.31], true);
        return [{ x, z, heading: 0, along: 0.3, across: 0.3, label: 'pole' }];
    }

    // A wall along `line` ([x, z] points, its face on the left of the way they run), as high over the ground as `tops`
    // ([share of its length, metres]) says; behind its head the fill runs back to where the land is as high
    static wingWall(out, { line, tops, backM = 14 }, land) {
        const W = StopFurniture.WALL, pts = [];
        let total = 0;
        for (let i = 0; i + 1 < line.length; i++) total += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
        for (let i = 0, s = 0; i + 1 < line.length; i++) {
            const [ax, az] = line[i], [bx, bz] = line[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / W.stepM));
            for (let k = i ? 1 : 0; k <= n; k++) pts.push({ x: ax + (bx - ax) * k / n, z: az + (bz - az) * k / n, nx: (bz - az) / len, nz: -(bx - ax) / len, s: s + len * k / n });
            s += len;
        }
        const high = u => { for (let i = 0; i + 1 < tops.length; i++) if (u <= tops[i + 1][0]) return tops[i][1] + (tops[i + 1][1] - tops[i][1]) * (u - tops[i][0]) / (tops[i + 1][0] - tops[i][0]); return tops.at(-1)[1]; };
        const base = Math.min(...pts.map(p => land(p.x, p.z)));
        const cols = pts.map(p => { const g = land(p.x, p.z); return { ...p, foot: g - 0.4, top: g + high(p.s / total) }; });
        const at = (c, y, o = 0) => { const back = (y - c.foot) * W.lean + o; return [c.x - c.nx * back, y, c.z - c.nz * back]; };
        for (let i = 0; i + 1 < cols.length; i++) {
            const a = cols[i], b = cols[i + 1];
            // Lift by lift, each its own tone, a dark joint under each and down each panel's side
            for (let k = 0; ; k++) {
                const y0 = base - 0.6 + k * W.liftM, y1 = y0 + W.liftM;
                if (y0 > Math.max(a.top, b.top)) break;
                const cut = (c, y) => Math.max(c.foot, Math.min(c.top, y)), tone = 0.92 + 0.16 * CarPark.hash(Math.floor(a.s / W.panelM), k, 19) - 0.03 * k;
                const face = (ya, yb, yc, yd, o, color) => { if (yc - ya > 1e-3 || yd - yb > 1e-3) RoadMesh.quad(out, at(b, yb, o), at(a, ya, o), at(a, yc, o), at(b, yd, o), color); };
                face(cut(a, y0), cut(b, y0), cut(a, y1), cut(b, y1), 0, W.color.map(c => c * tone));
                if (k) face(cut(a, y0 - 0.02), cut(b, y0 - 0.02), cut(a, y0 + 0.02), cut(b, y0 + 0.02), -0.006, W.color.map(c => c * 0.5));
            }
            if (i && Math.floor(a.s / W.panelM) !== Math.floor(cols[i - 1].s / W.panelM)) RoadMesh.quad(out, at({ ...a, x: a.x + a.nz * -0.02, z: a.z + a.nx * 0.02 }, a.foot, -0.006), at({ ...a, x: a.x + a.nz * 0.02, z: a.z - a.nx * 0.02 }, a.foot, -0.006), at({ ...a, x: a.x + a.nz * 0.02, z: a.z - a.nx * 0.02 }, a.top, -0.006), at({ ...a, x: a.x + a.nz * -0.02, z: a.z + a.nx * 0.02 }, a.top, -0.006), W.color.map(c => c * 0.6));
            // The coping, and the fill
            const cap = W.color.map(c => c * 1.25);
            RoadMesh.quad(out, at(b, b.top, -0.03), at(a, a.top, -0.03), at(a, a.top, W.thickM), at(b, b.top, W.thickM), cap);
            RoadMesh.quad(out, at(b, b.top - 0.12, -0.03), at(a, a.top - 0.12, -0.03), at(a, a.top, -0.03), at(b, b.top, -0.03), cap);
            const back = c => { for (let t = W.thickM; t <= backM; t += 0.5) { const [x, , z] = at(c, c.top, t), g = land(x, z); if (g !== null && g >= c.top - 0.1) return [x, g - 0.1, z]; } const [x, , z] = at(c, c.top, backM); return [x, land(x, z) - 0.2, z]; };
            RoadMesh.quad(out, at(b, b.top - 0.1, W.thickM), at(a, a.top - 0.1, W.thickM), back(a), back(b), LandShade.PALETTE.grass.map(c => c * 0.9));
        }
        for (const [c, turn] of [[cols[0], 1], [cols.at(-1), -1]]) {
            const q = [at(c, c.foot), at(c, c.foot, W.thickM), at(c, c.top, W.thickM), at(c, c.top)];
            RoadMesh.quad(out, ...(turn > 0 ? q : q.reverse()), W.color);
        }
        const solids = [];
        for (let i = 0; i + 1 < line.length; i++) { const [a, b] = [line[i], line[i + 1]]; solids.push({ x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, heading: Math.atan2(b[0] - a[0], b[1] - a[1]), along: Math.hypot(b[0] - a[0], b[1] - a[1]) - 0.6, across: 0.6, label: 'retaining wall' }); }
        return solids;
    }

    // The bare face along a run of an area's outline, as a BufferGeometry's {positions, index}: columns stepM apart up
    // the land's own surface, pushed out of it in slabs and hollows, its edges tucked into it
    static rockFace(run, at, land) {
        const R = StopFurniture.ROCK, B = StopFurniture.BANK, cols = StopFurniture.posts(run, R.stepM, 0), n = R.rows + 1, m = cols.length;
        // (where each column's foot is, the land's turn up out of a flat strip past the area, and its head, highM up or
        // where the steep ends; both run smoothly from column to column)
        const spans = cols.map((c, i) => {
            const up = d => land(c.x + c.ox * d, c.z + c.oz * d);
            let from = 0;
            while (from < B.footM && !(up(from + 2) - up(from) > 1.3)) from += 0.5;
            const y0 = up(from), high = R.highM + 5 * (LandShade.noise(i * R.stepM, 0, 9, 61) - 0.5);
            let to = from + 1;
            while (to < from + 22 && up(to) - y0 < high && up(to + 1.5) - up(to) > 0.7) to += 0.5;
            return [from, to];
        });
        const soft = (k, i) => { let sum = 0, w = 0; for (let d = -5; d <= 5; d++) { const s = spans[i + d]; if (s) { sum += s[k] * (6 - Math.abs(d)); w += 6 - Math.abs(d); } } return sum / w; };
        const positions = [], index = [];
        let along = 0;
        cols.forEach((c, i) => {
            if (i) along += Math.hypot(c.x - cols[i - 1].x, c.z - cols[i - 1].z);
            const from = soft(0, i), to = soft(1, i), side = Math.min(1, i / 4, (m - 1 - i) / 4);
            for (let k = 0; k < n; k++) {
                const d = from + (to - from) * k / R.rows, y = land(c.x + c.ox * d, c.z + c.oz * d);
                // (ledges and hollows some metres across, and a finer break on them)
                const big = LandShade.noise(along * 0.8 + y * 0.35, y - along * 0.25, 3.6, 71) - 0.5, small = LandShade.noise(along, y, 1.3, 73) - 0.5;
                const edge = Math.min(side, k > R.rows - 2 ? (R.rows - k) / 2 : 1), off = -0.5 + (0.5 + R.outM * (1 + 2.2 * big + 0.9 * small)) * edge;
                positions.push(c.x + c.ox * d - c.ox * off * 0.8, y + (k ? off * 0.6 : -0.4), c.z + c.oz * d - c.oz * off * 0.8);
            }
        });
        const flip = m > 1 && (cols[1].x - cols[0].x) * cols[0].oz - (cols[1].z - cols[0].z) * cols[0].ox > 0;
        for (let i = 0; i + 1 < m; i++) for (let k = 0; k + 1 < n; k++) { const a = i * n + k, b = a + n, d = a + 1, e = b + 1; index.push(...(flip ? [a, b, d, b, e, d] : [a, d, b, b, d, e])); }
        return { positions, index };
    }

    // Rock as the photos have it: grey-tan, smooth where it was sprayed, long dark cracks, stains down it, green in the
    // hollows of its head
    static rockMaterial() {
        if (StopFurniture.rock) return StopFurniture.rock;
        const material = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
        material.name = 'rock-face';
        LandShade.patch(material);
        const before = material.onBeforeCompile;
        material.onBeforeCompile = (shader, renderer) => {
            before(shader, renderer);
            shader.vertexShader = `varying vec3 vFaceP;\n${shader.vertexShader}`.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
    vFaceP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
            shader.fragmentShader = `varying vec3 vFaceP;
float faceHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float faceNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(faceHash(i), faceHash(i + vec2(1.0, 0.0)), f.x), mix(faceHash(i + vec2(0.0, 1.0)), faceHash(i + vec2(1.0, 1.0)), f.x), f.y); }
${shader.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
    vec3 faceN = normalize(cross(dFdx(vFaceP), dFdy(vFaceP)));
    vec2 faceQ = vec2(vFaceP.x + vFaceP.z * 0.73, vFaceP.y);
    float facePix = length(fwidth(faceQ));
    float faceNear = 1.0 - smoothstep(0.03, 0.2, facePix);
    float faceBroad = faceNoise(faceQ * 0.35), faceMid = faceNoise(faceQ * 1.3 + 7.0), faceFine = mix(0.5, faceNoise(faceQ * 9.0) * 0.6 + faceNoise(faceQ * 26.0) * 0.4, faceNear);
    vec3 faceC = mix(vec3(0.115, 0.100, 0.076), vec3(0.235, 0.205, 0.160), faceBroad * 0.6 + faceMid * 0.4) * (0.72 + 0.56 * faceFine);
    vec2 faceL = vec2(faceQ.x + faceQ.y * 0.45, faceQ.y - faceQ.x * 0.5);
    float faceCrack = min(abs(faceNoise(faceL * vec2(0.55, 0.22) + faceMid * 0.25) - 0.5), abs(faceNoise(faceL.yx * vec2(0.7, 0.25) + 31.0 + faceMid * 0.2) - 0.5) * 1.5);
    faceC *= mix(1.0, 0.4 + 0.6 * smoothstep(0.004, 0.03, faceCrack), 1.0 - smoothstep(0.1, 0.5, facePix));
    faceC *= 1.0 - 0.28 * smoothstep(0.55, 0.85, faceNoise(vec2(faceQ.x * 1.7, faceQ.y * 0.16)));
    float faceUp = smoothstep(0.86, 0.97, abs(faceN.y) + (faceMid - 0.5) * 0.35);
    faceC = mix(faceC, vec3(0.085, 0.105, 0.045) * (0.7 + 0.6 * faceFine), faceUp * 0.85);
    diffuseColor.rgb = faceC;`);
        };
        material.customProgramCacheKey = () => 'rock-face-1';
        StopFurniture.rock = material;
        return material;
    }

    // Everything round one area: into `out` (the props' soup) and as meshes of its own: {solids, meshes}. `look` a look
    // laid by hand (CarPark.LOOKS): `rail` [[x, z], …] the line of a panel railing, `signs`,
    // `poles`, `walls`
    static dress(out, area, look, at, land, road, taken = []) {
        const solids = [], meshes = [], from = out.positions.length;
        if (!land) return { solids, meshes };
        const { drops, banks } = StopFurniture.sides(area, land, road);
        for (const run of drops) solids.push(...StopFurniture.steelRail(out, run, at));
        if (look && look.rail) {
            // (its line cut into points a metre apart, each with the way out of the lot)
            const run = [], line = look.rail, { x: cx, z: cz } = area.stop;
            for (let i = 0; i + 1 < line.length; i++) {
                const [ax, az] = line[i], [bx, bz] = line[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len));
                const side = Math.sign((bz - az) * (ax - cx) - (bx - ax) * (az - cz)) || 1, ox = side * (bz - az) / len, oz = -side * (bx - ax) / len;
                for (let k = 0; k < n + (i + 2 === line.length ? 1 : 0); k++) run.push({ x: ax + (bx - ax) * k / n, z: az + (bz - az) * k / n, ox, oz });
            }
            for (const part of StopFurniture.gated(run, area, road)) solids.push(...StopFurniture.panelRail(out, part, at));
        }
        const ground = (x, z) => (StopArea.inside(area.ring, x, z) ? at(x, z) : land(x, z));
        // (a post that stands in the railing needs no box of its own)
        const alone = posts => posts.filter(p => !solids.some(w => Math.hypot(w.x - p.x, w.z - p.z) < (w.along + p.along) / 2));
        for (const s of (look && look.signs) || []) solids.push(...alone(StopFurniture.sign(out, { ...s, heading: Math.PI - s.bearing * Math.PI / 180 }, ground)));
        for (const s of (look && look.poles) || []) solids.push(...alone(StopFurniture.pole(out, s, ground)));
        if (out.bare) out.bare.push([from, out.positions.length]);
        for (const w of (look && look.walls) || []) solids.push(...StopFurniture.wingWall(out, w, land));
        if (typeof THREE !== 'undefined' && banks.length) {
            const positions = [], index = [];
            for (const run of banks) { const g = StopFurniture.rockFace(run, at, land), base = positions.length / 3; positions.push(...g.positions); for (const i of g.index) index.push(base + i); }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geometry.setIndex(index);
            geometry.computeVertexNormals();
            const mesh = new THREE.Mesh(geometry, StopFurniture.rockMaterial());
            mesh.name = 'rock-face';
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            mesh.userData.stop = area.stop.id;
            meshes.push(mesh);
        }
        // (nothing solid in a vehicle's or a prop's own box: held off by their lengths, a rail beside a parked car had none)
        return { solids: solids.filter(s => !taken.some(w => StopFurniture.meet(w, s))), meshes };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { StopFurniture };
