// RockMouth: the mouth of a tunnel blown through bare rock, with no concrete frame: an uneven arch, the broken rock face
// round and over it, its crown rolled back into the hill, and the rock cut on each side of the road before it
// (.agent/system/world.md, "Rock mouths"). From an aerial photo of the Susten's west side; StructureStyles.raw says
// which tunnels of a ride have it. A longer one may keep a thin concrete ring in the arch (`rim`), as some of these do.
//
// It is a plain mesh in the boulders' rock, one instance of its own geometry, its corner at the portal's middle. The
// land is cut in front of a portal and in the tube (TerrainMesh.tubeClip); this closes the cut as the wings and the
// headwall of a concrete portal do.
class RockMouth {
    // `stepM` the size of a facet; `lipM` how far the arch's edge stands out before the tube; `insetM` the most the
    // cutting's rock stands in over the tube's wall line, which the riders' wall keeps them off; `crownM` the least
    // rock over the arch; `topM` the most; `sideM` how far the arch's face goes out to each side
    static get RULE() { return { stepM: 0.95, lipM: 1.1, sideM: 4.6, insetM: 0.5, crownM: 1.7, topM: 14, rings: 9, rimM: 0.42 }; }

    // 0 to 1, in steps: a face breaks along its joints in flat pieces with an edge between, and is not a cushion
    static broken(a, b, c, seed) {
        const n = LandShade.noise(a + 0.6 * b, c + 0.9 * b, 2.6, 301 + seed), m = LandShade.noise(a - 0.4 * b, c - 0.7 * b, 1.1, 307 + seed);
        const k = n * 4, whole = Math.floor(k), part = k - whole;
        return 0.72 * (whole + Math.min(1, Math.max(0, (part - 0.3) / 0.4))) / 4 + 0.28 * m;
    }

    // The spur of the hill a tunnel goes through, where the land's 8 m grid lost it (a hole of 15 m is two nodes, and both
    // were laid to the road): its height over the floor at `lat` across, by the place's own noise, so the crown of each
    // mouth, the turf between them and what grows on it all stand on one hill
    static spur(lat, half, roof, x, z) {
        const R = RockMouth.RULE, past = Math.max(0, Math.abs(lat) - half * 0.55);
        return roof + R.crownM + 1.5 * LandShade.noise(x, z, 7, 331) + 0.5 * LandShade.noise(x, z, 2.3, 333) - (past < 3 ? 0.14 * past * past : 1.26 + 0.84 * (past - 3));
    }

    // The height of that hill at (x, z) where a raw tunnel of the ride goes under it, or null: what grows there stands on it
    static over(ground, x, z) {
        let best = null;
        for (const row of ground && ground.rawRows ? ground.rawRows() : []) {
            const dx = x - row.x, dz = z - row.z;
            if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
            const along = Math.abs(dx * Math.sin(row.heading) + dz * Math.cos(row.heading)), lat = dx * Math.cos(row.heading) - dz * Math.sin(row.heading);
            if (along < 5 && Math.abs(lat) < row.half + 13 && (!best || along < best.along)) best = { along, y: row.y + RockMouth.spur(lat, row.half, RoadMesh.TUBE_ROOF_M, x, z) };
        }
        return best && best.y;
    }

    // That hill over the rows of a raw tunnel, as turf ({positions, shades} in the world, the land's linear colours), or
    // null where the land covers the tube by itself. `feet` [[l, r]] of its rows
    static hill(feet, roof, groundAt, colourAt) {
        if (!groundAt || feet.length < 2) return null;
        const grid = [], lats = [-1, -0.94, -0.85, -0.74, -0.62, -0.5, -0.38, -0.26, -0.13, 0, 0.13, 0.26, 0.38, 0.5, 0.62, 0.74, 0.85, 0.94, 1];
        let bare = false;
        const station = (l, r) => {
            const span = Math.hypot(r[0] - l[0], r[2] - l[2]) || 1, half = span / 2, ux = (r[0] - l[0]) / span, uz = (r[2] - l[2]) / span, mx = (l[0] + r[0]) / 2, mz = (l[2] + r[2]) / 2, y = (l[1] + r[1]) / 2;
            return lats.map(u => {
                const lat = u * (half + 13), x = mx + ux * lat, z = mz + uz * lat, g = groundAt(x, z), land = Number.isFinite(g) ? g : y, h = y + RockMouth.spur(lat, half, roof, x, z);
                if (h > land + 0.1 && Math.abs(lat) < half) bare = true;
                return [x, h > land - 0.5 ? h : land - 0.5, z];
            });
        };
        for (let k = 0; k + 1 < feet.length; k++) {
            const [la, ra] = feet[k], [lb, rb] = feet[k + 1], n = Math.max(1, Math.round(Math.hypot(lb[0] - la[0], lb[2] - la[2]) / 2));
            const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
            for (let i = 0; i < n; i++) grid.push(station(mix(la, lb, i / n), mix(ra, rb, i / n)));
        }
        grid.push(station(...feet[feet.length - 1]));
        if (!bare) return null;
        const out = { positions: [], shades: [] }, shade = p => (colourAt && colourAt(p[0], p[2])) || RoadMesh.APRON_LINEAR;
        const tones = grid.map(row => row.map(shade));
        for (let i = 0; i + 1 < grid.length; i++) for (let k = 0; k + 1 < lats.length; k++) {
            const ps = [grid[i][k], grid[i + 1][k], grid[i + 1][k + 1], grid[i][k + 1]], cs = [tones[i][k], tones[i + 1][k], tones[i + 1][k + 1], tones[i][k + 1]];
            const up = (ps[1][2] - ps[0][2]) * (ps[3][0] - ps[0][0]) - (ps[1][0] - ps[0][0]) * (ps[3][2] - ps[0][2]) > 0;
            for (const j of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { out.positions.push(...ps[j]); out.shades.push(...cs[j]); }
        }
        return out;
    }

    // The bore's cross section from the left foot over to the right: [[across, up, out x, out y]]. A low arch over the
    // whole width, inside the round tube the camera and the lamps know (StructureStyles.ROUND): over the road's edge it
    // is still 5 m up
    static section(half, roof) {
        const out = [], spring = roof * 0.4, step = RockMouth.RULE.stepM, ups = Math.max(2, Math.round(spring / step)), turns = 18;
        out.push([-half, -0.5]);
        for (let k = 0; k < ups; k++) out.push([-half, spring * k / ups]);
        for (let k = 0; k <= turns; k++) { const a = Math.PI * (1 - k / turns); out.push([half * Math.cos(a), spring + (roof - spring) * Math.sin(a)]); }
        for (let k = ups - 1; k >= 0; k--) out.push([half, spring * k / ups]);
        out.push([half, -0.5]);
        return out.map(([x, y]) => {
            const ox = x / half, oy = Math.max(0, (y - spring * 0.75) / (roof - spring * 0.75)), l = Math.hypot(ox, oy) || 1;
            return [x, y, ox / l, oy / l];
        });
    }

    // How far the bore's rock stands in from its section at (s along, k of the section): the same for both segments that
    // meet there, and a little over the road, where a lorry passes
    static rough(s, x, y, up) {
        // (the noise keeps near its middle: drawn out to its ends, or the bore was as smooth as a cast one)
        const wide = v => Math.max(0, Math.min(1, (v - 0.28) / 0.44)), n = wide(RockMouth.broken(s, y, x, 11));
        const own = LandShade.hash(Math.round(s * 20), Math.round(x * 20), Math.round(y * 20) + 319);
        return 0.06 + (0.62 * n + 0.42 * own) * (1 - 0.35 * up);
    }

    // Segment k of a bore through bare rock into the tube's lining (TubeLining.run), lit as its walls are: the rock from
    // the road's edge over to the other, and broken stone on the floor beside the road
    static bore(buf, k, rows, attr, point, share) {
        const K = TubeLining.KIND, C = TubeLining.COLORS, a = rows[k], b = rows[k + 1], half = row => Math.hypot(row.r[0] - row.l[0], row.r[2] - row.l[2]) / 2;
        const ha = half(a), hb = half(b), n = Math.max(1, Math.round((b.s - a.s) / RockMouth.RULE.stepM));
        // (flush with the mouth's edge at the portal, or a gap of daylight stood between the two)
        const ease = t => Math.min(1, Math.max(0, a.inM + (b.inM - a.inM) * t) / 1.6);
        const ring = i => {
            const t = i / n, s = a.s + (b.s - a.s) * t;
            return RockMouth.section(ha + (hb - ha) * t, a.roof + (b.roof - a.roof) * t).map(([x, y, ox, oy]) => {
                const d = 0.06 + (RockMouth.rough(s, x, y, oy) - 0.06) * ease(t), lat = x - ox * d, h = y - oy * d;
                return { p: point(k, t, lat, h), t, lat, h, d };
            });
        };
        let last = ring(0);
        for (let i = 1; i <= n; i++) {
            const next = ring(i);
            for (let j = 0; j + 1 < last.length; j++) {
                const q = [last[j], next[j], next[j + 1], last[j + 1]], [A, B, , D] = q.map(v => v.p);
                const u = B.map((v, w) => v - A[w]), v = D.map((e, w) => e - A[w]);
                let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
                const c = point(k, q[0].t, 0, 2), turn = (c[0] - A[0]) * N[0] + (c[1] - A[1]) * N[1] + (c[2] - A[2]) * N[2] < 0 ? -1 : 1, l = Math.hypot(...N) * turn || 1;
                N = N.map(e => e / l);
                // (its daylight comes from the nearer mouth and off the road, and the tube's light has no side to it: what
                // a facet turns to the mouth is baked, as is the dark of a hollow)
                const out = a.inM <= b.inM ? -1 : 1, way = [(b.l[0] - a.l[0]) * out, (b.l[2] - a.l[2]) * out], far = Math.hypot(...way) || 1;
                const facing = (N[0] * way[0] + N[2] * way[1]) / far, deep = q.reduce((sum, e) => sum + e.d, 0) / 4;
                const tone = Math.max(0.5, 0.74 + 0.75 * facing + 0.1 * N[1] + 0.55 * (deep - 0.4)) * (0.86 + 0.28 * LandShade.hash(Math.round(A[0] * 9), Math.round(A[2] * 9), Math.round(A[1] * 9)));
                TubeLining.quad(buf, ...q.map(e => e.p), N, K.bare, C.bare.map(v => v * tone), (p, w) => attr(k, q[w].t, q[w].lat, q[w].h), share);
            }
            for (const sign of [-1, 1]) {
                const edge = row => (row.floor ? Math.hypot(row.floor.r[0] - row.floor.l[0], row.floor.r[2] - row.floor.l[2]) / 2 : half(row) - 1.3), ea = edge(a), eb = edge(b);
                const q = [[i - 1, 0], [i, 0], [i, 1], [i - 1, 1]].map(([w, side]) => { const t = w / n, lat = sign * (side ? ha + (hb - ha) * t + 0.3 : ea + (eb - ea) * t), h = RoadMesh.LIFT_M + (side ? 0.22 : 0.01); return { p: point(k, t, lat, h), t, lat, h }; });
                TubeLining.quad(buf, ...q.map(e => e.p), [0, 1, 0], K.bare, C.bare, (p, w) => attr(k, q[w].t, q[w].lat, q[w].h), share);
            }
            last = next;
        }
    }

    // The mouth's facets. `l` and `r` the walls' feet at the portal's row, `heading` into the tube, `lines` the feet of
    // the rows outward (RoadMesh.mouthLines), `groundAt` the land. Returns {at, positions, shades}, or null without land
    static build({ l, r, heading, roof, lines, groundAt, rim = false }) {
        if (!groundAt) return null;
        const R = RockMouth.RULE, at = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2];
        const span = Math.hypot(r[0] - l[0], r[2] - l[2]) || 1, half = span / 2, fall = (r[1] - l[1]) / 2;
        const ux = (r[0] - l[0]) / span, uz = (r[2] - l[2]) / span, fx = Math.sin(heading), fz = Math.cos(heading);
        const out = { at, positions: [], shades: [] };
        const land = (x, z, or) => { const g = groundAt(x, z); return Number.isFinite(g) ? g : or; };
        const place = (lat, h, d) => [at[0] + ux * lat + fx * d, at[1] + h + fall * Math.max(-1, Math.min(1, lat / half)), at[2] + uz * lat + fz * d];
        const spurAt = (lat, d = 1) => RockMouth.spur(lat, half, roof, at[0] + ux * lat + fx * d, at[2] + uz * lat + fz * d);
        // How high the rock goes at `lat` across: the land a little way in, or the spur
        const topAt = lat => {
            let g = -Infinity;
            for (const d of [0.4, 1.2, 2.2]) { const p = place(lat, 0, d); g = Math.max(g, land(p[0], p[2], -Infinity) - at[1]); }
            const n = RockMouth.broken(at[0] + ux * lat, 0, at[2] + uz * lat, 5), least = spurAt(lat) + 0.9 * n - 0.1;
            return Math.min(R.topM, Math.max(Number.isFinite(g) ? g + 0.25 : -1, least));
        };
        const section = RockMouth.section(half, roof), sheet = [];
        for (const [x, y, ox, oy] of section) {
            const ring = [place(x - ox * 0.07, y - oy * 0.07, 0.4)];
            const need = oy > 0.2 ? Math.min(16, Math.max(3.2, (topAt(x + ox * 2) + 1.5 - y) / oy), R.sideM / Math.max(0.05, Math.abs(ox))) : 3.6;
            for (let k = 0; k < R.rings; k++) {
                const e = k === 0 ? 0 : need * Math.pow(k / (R.rings - 1), 1.35);
                let lat = x + ox * e, h = y + oy * e;
                const w = place(lat, h, 0), n = RockMouth.broken(w[0], w[1], w[2], 1), m = RockMouth.broken(w[2], w[1], w[0], 2);
                // (the arch's own edge runs uneven, and never into the tunnel's room)
                const edge = k === 0 ? (rim ? R.rimM + 0.02 : -0.02 + 0.55 * n) : 0;
                lat += ox * edge; h += oy * edge;
                let d = -R.lipM * (k === 0 ? 0.55 + 0.6 * m : 1) + 0.2 * e - (k === 0 ? 0 : 1.9 * (n - 0.35));
                if (k > 0) { h += 0.7 * (m - 0.5); lat += 0.6 * (n - 0.5); }
                const top = topAt(lat);
                if (h > top) { d += Math.min(5, (h - top) * 1.1); h = top + 0.25 * (n - 0.5) - 0.12 * (h - top); }
                ring.push(place(lat, h, d));
            }
            // (its crown goes back into the hill, and under it)
            const last = ring[ring.length - 1];
            for (const [back, under] of [[1.8, 0.1], [3.4, 0.9]]) {
                const p = [last[0] + fx * back + ux * ox * back * 0.5, 0, last[2] + fz * back + uz * ox * back * 0.5];
                const lat = (p[0] - at[0]) * ux + (p[2] - at[2]) * uz;
                p[1] = Math.min(last[1] - under * 0.3, Math.max(land(p[0], p[2], last[1] - 2), at[1] + spurAt(lat, back)) - under + 0.15);
                ring.push(p);
            }
            sheet.push(ring);
        }
        RockMouth.sheet(out, sheet, [-fx, 0.3, -fz]);
        // Past the arch's own face, the end of the spur as a wall from its crown down to the land: on the valley's side the
        // crown alone stood out over the slope as a wing with nothing under it
        for (const sign of [-1, 1]) {
            const wall = [];
            for (let lat = half + 2.4; lat <= half + 13.5; lat += R.stepM) {
                const p = place(sign * lat, 0, -0.6), low = Math.min(land(p[0], p[2], at[1]), land(p[0] + fx * 2, p[2] + fz * 2, at[1])) - at[1] - 0.7;
                const top = Math.max(low + 0.05, topAt(sign * lat)), column = [];
                for (let v = 0; v <= 7; v++) {
                    const h = low + (top - low) * v / 7, n = RockMouth.broken(p[0], at[1] + h, p[2], 4);
                    column.push(place(sign * lat, h, -0.35 - 1.5 * (n - 0.35) * Math.min(1, (top - low) / 2) + 0.16 * (h - low)));
                }
                const last = column[column.length - 1];
                for (const [back, under] of [[1.6, 0.1], [3.2, 0.9]]) {
                    const q = [last[0] + fx * back, 0, last[2] + fz * back];
                    q[1] = Math.min(last[1] - under * 0.3, Math.max(land(q[0], q[2], last[1] - 2), at[1] + spurAt(sign * lat, back)) - under + 0.15);
                    column.push(q);
                }
                wall.push(column);
            }
            RockMouth.sheet(out, wall, [-fx, 0.3, -fz]);
        }
        for (const side of [0, 1]) RockMouth.cutting(out, lines.map(line => line[side]), side ? [ux, uz] : [-ux, -uz], land);
        return out;
    }

    // The rock beside the road before the mouth: from the foot of the cut up to the land, its top rolled over into it.
    // `feet` the wall's line from the portal outward, `away` the way off the road
    static cutting(out, feet, away, land) {
        const R = RockMouth.RULE, sheet = [], lengths = [0];
        for (let k = 1; k < feet.length; k++) lengths.push(lengths[k - 1] + Math.hypot(feet[k][0] - feet[k - 1][0], feet[k][2] - feet[k - 1][2]));
        const whole = lengths[lengths.length - 1];
        if (!(whole > 1)) return;
        const count = Math.ceil(whole / R.stepM);
        for (let j = 0, k = 0; j <= count; j++) {
            const s = whole * j / count;
            while (k < feet.length - 2 && lengths[k + 1] < s) k++;
            const t = (s - lengths[k]) / (lengths[k + 1] - lengths[k] || 1), a = feet[k], b = feet[k + 1];
            const foot = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            // (square to the line here, off the road)
            let nx = -(b[2] - a[2]), nz = b[0] - a[0];
            const len = Math.hypot(nx, nz) || 1, turn = nx * away[0] + nz * away[1] < 0 ? -1 : 1;
            nx *= turn / len; nz *= turn / len;
            const g = off => land(foot[0] + nx * off, foot[2] + nz * off, foot[1]) - foot[1];
            const rise = Math.max(g(0.2), g(0.8)), ends = Math.min(1, (whole - s) / 3.5), column = [];
            const low = rise < 0.9;
            for (let v = 0; v <= 6; v++) {
                const h = low ? -0.5 - 0.1 * v : -0.5 + (rise + 0.65) * v / 6;
                const n = RockMouth.broken(foot[0], foot[1] + h, foot[2], 3);
                // (in over the line by half a metre at the most, and behind it at the top and where it ends)
                const off = low ? 0.5 + 0.2 * v : -R.insetM * ends + (0.95 * (1 - n)) * (0.35 + 0.65 * v / 6) + 0.1 * Math.max(0, h) + 0.6 * (1 - ends);
                column.push([foot[0] + nx * off, foot[1] + h, foot[2] + nz * off]);
            }
            const top = column[column.length - 1], past = Math.hypot(top[0] - foot[0], top[2] - foot[2]);
            for (const [more, under] of [[0.9, -0.12], [2.2, 0.55]]) column.push([foot[0] + nx * (past + more), foot[1] + (low ? -1.2 : Math.min(g(past + more), rise + 0.5) - under), foot[2] + nz * (past + more)]);
            sheet.push(column);
        }
        RockMouth.sheet(out, sheet, [-away[0], 0.3, -away[1]]);
    }

    // A grid of points as loose facets, each with its own grey, wound to be seen from `toward`
    static sheet(out, grid, toward) {
        const at = out.at, tris = [];
        for (let i = 0; i + 1 < grid.length; i++) for (let k = 0; k + 1 < grid[i].length; k++) {
            const a = grid[i][k], b = grid[i + 1][k], c = grid[i + 1][k + 1], d = grid[i][k + 1];
            // (the shorter diagonal: long slivers catch the light as scratches)
            const ac = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]), bd = Math.hypot(b[0] - d[0], b[1] - d[1], b[2] - d[2]);
            tris.push(...(ac < bd ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]));
        }
        const normal = ([p, q, r]) => { const a = q.map((v, i) => v - p[i]), b = r.map((v, i) => v - p[i]); return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; };
        let sum = 0;
        for (const t of tris) { const n = normal(t); sum += n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2]; }
        for (const t of tris) {
            const n = normal(t), area = Math.hypot(...n);
            if (area < 1e-4) continue;
            const up = (sum < 0 ? -1 : 1) * n[1] / area, p = t[0];
            const tone = 0.63 + 0.1 * Math.max(0, up) - 0.1 * Math.max(0, -up) + 0.1 * (LandShade.noise(p[0] + p[1], p[2] - p[1], 1.7, 311) - 0.5);
            // (warmer where iron runs down it, and turf and moss on what lies flat)
            const warm = Math.max(0, LandShade.noise(p[0], p[2] + 0.3 * p[1], 3.3, 313) - 0.55), moss = Math.min(1, Math.max(0, (up - 0.72) / 0.2)) * (0.4 + 0.6 * LandShade.noise(p[0], p[2], 2.1, 317));
            const rock = [tone * (1 + 0.16 * warm), tone * (1 - 0.02 * warm), tone * (1 - 0.14 * warm)], green = [0.33, 0.35, 0.19];
            const shade = rock.map((v, i) => v + (green[i] - v) * moss);
            for (const q of sum < 0 ? [t[0], t[2], t[1]] : t) { out.positions.push(q[0] - at[0], q[1] - at[1], q[2] - at[2]); out.shades.push(...shade); }
        }
    }

    // The thin concrete ring a longer tunnel keeps in its arch, into `out` (the structures' soup)
    static rim(out, { l, r, heading, roof }) {
        const at = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], span = Math.hypot(r[0] - l[0], r[2] - l[2]) || 1, half = span / 2, fall = (r[1] - l[1]) / 2;
        const ux = (r[0] - l[0]) / span, uz = (r[2] - l[2]) / span, fx = Math.sin(heading), fz = Math.cos(heading), R = RockMouth.RULE, c = RoadMesh.COLORS.concrete;
        const place = (lat, h, d) => [at[0] + ux * lat + fx * d, at[1] + h + fall * lat / half, at[2] + uz * lat + fz * d];
        const ring = RockMouth.section(half, roof), P = ([x, y, ox, oy], e, d) => place(x + ox * e, y + oy * e, d), inner = -0.03;
        for (let k = 0; k + 1 < ring.length; k++) {
            const a = ring[k], b = ring[k + 1], front = -R.lipM - 0.55;
            RoadMesh.quad(out, P(a, inner, 0.3), P(b, inner, 0.3), P(b, inner, front), P(a, inner, front), c);
            RoadMesh.quad(out, P(a, inner, front), P(b, inner, front), P(b, R.rimM, front), P(a, R.rimM, front), c);
            RoadMesh.quad(out, P(a, R.rimM, front), P(b, R.rimM, front), P(b, R.rimM, 0.3), P(a, R.rimM, 0.3), c);
        }
    }

    // Hangs the mouths of a stretch of road in `group`; returns their triangles
    static add(group, mouths) {
        let triangles = 0;
        for (const mouth of mouths) {
            const geometry = RoadMesh.geometry(mouth.positions, mouth.shades);
            const mesh = new THREE.InstancedMesh(geometry, Scenery.boulderMaterial(), 1);
            mesh.setMatrixAt(0, new THREE.Matrix4().makeTranslation(...mouth.at));
            mesh.instanceMatrix.needsUpdate = true;
            mesh.name = 'rock-mouth';
            mesh.frustumCulled = false;
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.userData.world = 'road';
            group.add(mesh);
            triangles += mouth.positions.length / 9;
        }
        return triangles;
    }
}
if (typeof module !== 'undefined') module.exports = { RockMouth };
