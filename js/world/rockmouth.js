// RockMouth: the mouth of a tunnel blown through bare rock, with no concrete frame: an uneven arch, the broken rock face
// round and over it, its crown rolled back into the hill, and the rock cut on each side of the road before it
// (.agent/system/world.md, "Rock mouths"). From an aerial photo of the Susten's west side; StructureStyles.raw says
// which tunnels of a ride have it. A longer one may keep a thin concrete ring in the arch (`rim`), as some of these do.
//
// It is a plain mesh in the boulders' rock with the scan on it, one instance of its own geometry, its corner at the portal's middle. The
// land is cut in front of a portal and in the tube (TerrainMesh.tubeClip); this closes the cut as the wings and the
// headwall of a concrete portal do.
class RockMouth {
    // `stepM` the size of a facet; `lipM` how far the arch's edge stands out before the tube; `insetM` the most the
    // cutting's rock stands in over the tube's wall line, which the riders' wall keeps them off; `crownM` the least
    // rock over the arch; `topM` the most; `sideM` how far the arch's face goes out to each side
    static get RULE() { return { stepM: 0.95, lipM: 1.1, sideM: 4.6, insetM: 0.5, crownM: 1.7, topM: 14, rings: 9, feet: 8, rimM: 0.42, boreM: 0.6, boreTurns: 30 }; }

    // The scan the rock is drawn from (tools/blender/broken_rock.py): metres to a tile, and the mean of its tone
    static get SCAN() { return { tileM: 2.7, neutral: 0.42 }; }

    // Its two pictures, one flat pixel each until they are here; asked for with the first rock of a leg that has any
    static get uniforms() {
        if (!RockMouth.shared) {
            const flat = (r, g, b) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType); t.needsUpdate = true; return t; };
            RockMouth.shared = { tBrokenNormal: { value: flat(128, 128, 190) }, tBrokenTone: { value: flat(107, 107, 107) } };
        }
        return RockMouth.shared;
    }

    static loadScan() {
        if (RockMouth.loading || typeof SceneAssets === 'undefined' || !SceneAssets.loadImage) return;
        const u = RockMouth.uniforms;
        RockMouth.loading = Promise.all(['normal', 'tone'].map(name => SceneAssets.loadImage(`assets/rockface/broken-${name}.webp`))).then(images => {
            [u.tBrokenNormal, u.tBrokenTone].forEach((uniform, k) => {
                const texture = new THREE.Texture(images[k]), flat = uniform.value;
                texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
                texture.anisotropy = 8;
                texture.needsUpdate = true;
                uniform.value = texture;
                flat.dispose();
            });
        }).catch(error => {
            RockMouth.loading = null;
            console.warn('RockMouth: the pictures of the broken rock did not load, it stays plain:', error);
        });
    }

    // 0 to 1, in steps: a face breaks along its joints in flat pieces with an edge between, and is not a cushion
    static broken(a, b, c, seed) {
        const n = LandShade.noise(a + 0.6 * b, c + 0.9 * b, 2.6, 301 + seed), m = LandShade.noise(a - 0.4 * b, c - 0.7 * b, 1.1, 307 + seed);
        const k = n * 4, whole = Math.floor(k), part = k - whole;
        return 0.72 * (whole + Math.min(1, Math.max(0, (part - 0.3) / 0.4))) / 4 + 0.28 * m;
    }

    // The spur of the hill a tunnel goes through, where the land's 8 m grid lost it (a hole of 15 m is two nodes, and both
    // were laid to the road): its height over the floor at `lat` across, by the place's own noise, so the crown of each
    // mouth, the turf between them and what grows on it all stand on one hill
    // (`rises` how much the land beside it goes up on that side, RockMouth.rises: there the crown runs on into the slope,
    // and falls away only toward the valley; falling on both sides, the arch was a hump with a dip behind it)
    static spur(lat, half, roof, x, z, rises = 0) {
        const R = RockMouth.RULE, past = Math.max(0, Math.abs(lat) - half * 0.55), falls = past < 3 ? 0.14 * past * past : 1.26 + 0.84 * (past - 3);
        return roof + R.crownM + 1.5 * LandShade.noise(x, z, 7, 331) + 0.5 * LandShade.noise(x, z, 2.3, 333) + rises * 0.28 * past - (1 - rises) * falls;
    }

    // [left, right] 0 to 1: how far the slope on each side of the road goes up within reach of the spur. `heightAt(lat)`
    // over the floor; 13 m past the wall the slope has to be as high as the crown gets by then, or the spur would end in
    // the air
    static rises(half, heightAt) {
        return [-1, 1].map(sign => {
            const far = heightAt(sign * (half + 13)), t = Number.isFinite(far) ? Math.min(1, Math.max(0, (far - 5.5) / 5)) : 0;
            return t * t * (3 - 2 * t);
        });
    }

    // The spur's height `over` at `lat`, let down into the land (`land`, over the same floor) in its last metres, where it
    // has not met the slope: its end does not stand in the air
    static letDown(over, land, lat, half) {
        if (!(over > land) || !Number.isFinite(land)) return over;
        const t = Math.min(1, Math.max(0, (Math.abs(lat) - half - 8.5) / 4));
        return over + (land - 0.3 - over) * t * t * (3 - 2 * t);
    }

    // The height of that hill at (x, z) where a raw tunnel of the ride goes under it, or null: what grows there stands on it
    static over(ground, x, z) {
        let best = null;
        for (const row of ground && ground.rawRows ? ground.rawRows() : []) {
            const dx = x - row.x, dz = z - row.z;
            if (Math.abs(dx) > 24 || Math.abs(dz) > 24) continue;
            const along = Math.abs(dx * Math.sin(row.heading) + dz * Math.cos(row.heading)), lat = dx * Math.cos(row.heading) - dz * Math.sin(row.heading);
            if (along < 5 && Math.abs(lat) < row.half + 13 && (!best || along < best.along)) {
                const c = Math.cos(row.heading), d = Math.sin(row.heading), rises = row.rises || (row.rises = RockMouth.rises(row.half, l => ground.tileHeight(row.x + c * l, row.z - d * l) - row.y));
                best = { along, y: row.y + RockMouth.letDown(RockMouth.spur(lat, row.half, RoadMesh.TUBE_ROOF_M, x, z, rises[lat < 0 ? 0 : 1]), ground.tileHeight(x, z) - row.y, lat, row.half) };
            }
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
            const rises = RockMouth.rises(half, lat => groundAt(mx + ux * lat, mz + uz * lat) - y);
            return lats.map(u => {
                const lat = u * (half + 13), x = mx + ux * lat, z = mz + uz * lat, g = groundAt(x, z), land = Number.isFinite(g) ? g : y, h = y + RockMouth.letDown(RockMouth.spur(lat, half, roof, x, z, rises[u < 0 ? 0 : 1]), land - y, lat, half);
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
    static section(half, roof, turns = 18, step = RockMouth.RULE.stepM) {
        const out = [], spring = roof * 0.4, ups = Math.max(2, Math.round(spring / step));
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
    // meet there, and a little over the road, where a lorry passes. Slabs of a few metres, pieces of half a metre on them,
    // and lumps; what is smaller is the scan's
    static rough(s, x, y, up) {
        // (the noise keeps near its middle: drawn out to its ends, or the bore was as smooth as a cast one)
        const wide = v => Math.max(0, Math.min(1, (v - 0.28) / 0.44)), n = wide(RockMouth.broken(s, y, x, 11));
        const m = wide(RockMouth.broken(s * 2.3, y * 2.3, x * 2.3, 13)), lump = LandShade.noise(s + 0.5 * x, y - 0.5 * x, 0.9, 319);
        return 0.06 + (0.6 * n + 0.26 * m + 0.16 * lump) * (1 - 0.35 * up);
    }

    // Segment k of a bore through bare rock into the tube's lining (TubeLining.run), lit as its walls are: the rock from
    // the road's edge over to the other, and broken stone on the floor beside the road. Its local coordinates are metres
    // along and metres round the section, so the scan lies on it at its own size; along, 100 tiles more where the nearer
    // mouth is ahead (TubeShade: the day comes in from there)
    static bore(buf, k, rows, attr, point, share) {
        RockMouth.loadScan();
        const K = TubeLining.KIND, C = TubeLining.COLORS, R = RockMouth.RULE, tile = RockMouth.SCAN.tileM, a = rows[k], b = rows[k + 1], half = row => Math.hypot(row.r[0] - row.l[0], row.r[2] - row.l[2]) / 2;
        const ha = half(a), hb = half(b), n = Math.max(1, Math.round((b.s - a.s) / R.boreM)), from = Math.floor(a.s / (tile * 10)) * tile * 10;
        const ahead = a.inM <= b.inM ? 0 : tile * 100;
        // (flush with the mouth's edge at the portal, or a gap of daylight stood between the two)
        const ease = t => Math.min(1, Math.max(0, a.inM + (b.inM - a.inM) * t) / 1.6);
        const ring = i => {
            const t = i / n, s = a.s + (b.s - a.s) * t;
            let round = 0, was = null;
            return RockMouth.section(ha + (hb - ha) * t, a.roof + (b.roof - a.roof) * t, R.boreTurns, R.boreM).map(([x, y, ox, oy]) => {
                if (was) round += Math.hypot(x - was[0], y - was[1]);
                was = [x, y];
                const d = 0.06 + (RockMouth.rough(s, x, y, oy) - 0.06) * ease(t), lat = x - ox * d, h = y - oy * d;
                return { p: point(k, t, lat, h), t, lat, h, d, u: s - from + ahead, v: round };
            });
        };
        // (a ring past each end, for the light across the joint of two segments)
        const rings = [];
        for (let i = -1; i <= n + 1; i++) rings.push(ring(i));
        const minus = (p, q) => p.map((v, i) => v - q[i]), cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], unit = v => { const l = Math.hypot(...v) || 1; return v.map(e => e / l); };
        for (let i = 1; i <= n + 1; i++) {
            const here = rings[i], last = here.length - 1;
            here.forEach((e, j) => {
                e.n = unit(cross(minus(here[Math.min(last, j + 1)].p, here[Math.max(0, j - 1)].p), minus(rings[i + 1][j].p, rings[i - 1][j].p)));
                const c = point(k, e.t, 0, 2);
                if ((c[0] - e.p[0]) * e.n[0] + (c[1] - e.p[1]) * e.n[1] + (c[2] - e.p[2]) * e.n[2] < 0) e.n = e.n.map(v => -v);
                // (the dark of a hollow: how far the rock here stands behind what is round it)
                const near = [rings[i - 1][j], rings[i + 1][j], here[Math.max(0, j - 1)], here[Math.min(last, j + 1)]], lies = near.reduce((sum, q) => sum + q.d, 0) / 4 - e.d;
                e.tone = Math.max(0.55, Math.min(1.25, 0.92 - 1.1 * lies + 0.35 * (e.d - 0.45)));
            });
        }
        for (let i = 1; i <= n; i++) {
            const last = rings[i], next = rings[i + 1];
            for (let j = 0; j + 1 < last.length; j++) {
                const q = [last[j], next[j], next[j + 1], last[j + 1]], N = unit(cross(minus(q[2].p, q[0].p), minus(q[3].p, q[1].p))), turn = N[0] * q[0].n[0] + N[1] * q[0].n[1] + N[2] * q[0].n[2] < 0 ? -1 : 1;
                // (part of the piece's own face in its corners: broken rock has edges)
                TubeLining.quad(buf, ...q.map(e => e.p), q.map(e => unit(e.n.map((v, w) => 0.6 * v + 0.4 * turn * N[w]))), K.bare, q.map(e => C.bare.map(v => v * e.tone)), (p, w) => attr(k, q[w].t, q[w].lat, q[w].h, q[w].u, q[w].v), share);
            }
            for (const sign of [-1, 1]) {
                const edge = row => (row.floor ? Math.hypot(row.floor.r[0] - row.floor.l[0], row.floor.r[2] - row.floor.l[2]) / 2 : half(row) - 1.3), ea = edge(a), eb = edge(b);
                const q = [[i - 1, 0], [i, 0], [i, 1], [i - 1, 1]].map(([w, side]) => { const t = w / n, lat = sign * (side ? ha + (hb - ha) * t + 0.3 : ea + (eb - ea) * t), h = RoadMesh.LIFT_M + (side ? 0.09 : 0.01); return { p: point(k, t, lat, h), t, lat, h, u: a.s + (b.s - a.s) * t - from + ahead, v: lat }; });
                TubeLining.quad(buf, ...q.map(e => e.p), [0, 1, 0], K.bare, C.bare, (p, w) => attr(k, q[w].t, q[w].lat, q[w].h, q[w].u, q[w].v), share);
            }
        }
    }

    // The mouth's facets. `l` and `r` the walls' feet at the portal's row, `heading` into the tube, `lines` the feet of
    // the rows outward (RoadMesh.mouthLines), `groundAt` the land. Returns {at, positions, normals, shades}, or null without land
    static build({ l, r, heading, roof, lines, groundAt, rim = false }) {
        if (!groundAt) return null;
        const R = RockMouth.RULE, at = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2];
        const span = Math.hypot(r[0] - l[0], r[2] - l[2]) || 1, half = span / 2, fall = (r[1] - l[1]) / 2;
        const ux = (r[0] - l[0]) / span, uz = (r[2] - l[2]) / span, fx = Math.sin(heading), fz = Math.cos(heading);
        const out = { at, positions: [], normals: [], shades: [] };
        const land = (x, z, or) => { const g = groundAt(x, z); return Number.isFinite(g) ? g : or; };
        const place = (lat, h, d) => [at[0] + ux * lat + fx * d, at[1] + h + fall * Math.max(-1, Math.min(1, lat / half)), at[2] + uz * lat + fz * d];
        // (read a few metres in: at the portal itself the land is cut back for the road)
        const rises = RockMouth.rises(half, lat => { const p = place(lat, 0, 5); return land(p[0], p[2], NaN) - at[1]; });
        const spurAt = (lat, d = 1) => {
            const x = at[0] + ux * lat + fx * d, z = at[2] + uz * lat + fz * d, over = RockMouth.spur(lat, half, roof, x, z, rises[lat < 0 ? 0 : 1]);
            return RockMouth.letDown(over, land(x, z, -Infinity) - at[1], lat, half);
        };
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
        // The arch's feet, down to the land where it falls away from the road: they ended at the road's height and stood in
        // the air over the slope, and past the end of the road's wall one saw in under the tunnel's floor
        for (const [sign, ring] of [[-1, sheet[0]], [1, sheet[sheet.length - 1]]]) {
            // (from under the floor's edge, where that wall ends, out to where the spur's own end starts)
            const top = [place(sign * (half - 1.2), 0, 0.3), place(sign * half, 0, 0.35), ...ring.slice(0, R.feet)];
            const low = top.map(p => Math.min(land(p[0], p[2], at[1]), land(p[0] + fx * 2, p[2] + fz * 2, at[1])) - 0.7), drop = Math.max(...top.map((p, k) => p[1] - low[k]));
            if (!(drop > 0.9)) continue;
            const rows = Math.ceil(drop / 2.5);
            RockMouth.sheet(out, Array.from({ length: rows + 1 }, (_, v) => top.map((p, k) => {
                const y = Math.min(p[1] - 0.05 * v, p[1] + (low[k] - p[1]) * v / rows), proud = v ? 0.16 * (p[1] - y) + 0.5 * (RockMouth.broken(p[0], y, p[2], 4) - 0.4) : 0;
                return [p[0] - fx * proud, y, p[2] - fz * proud];
            })), [-fx, 0.3, -fz]);
        }
        // Past the arch's own face, the end of the spur as a wall from its crown down to the land: on the valley's side the
        // crown alone stood out over the slope as a wing with nothing under it
        for (const sign of [-1, 1]) {
            const wall = [];
            for (let lat = half + 2.4; lat <= half + 13.5; lat += R.stepM) {
                const p = place(sign * lat, 0, -0.6), low = Math.min(land(p[0], p[2], at[1]), land(p[0] + fx * 2, p[2] + fz * 2, at[1])) - at[1] - 0.7;
                // (where the land stands over the spur by itself there is nothing to close: laid up over it, the rock
                // stood on a grass mound beside the mouth as a lump of its own)
                const buried = Math.max(land(p[0], p[2], -Infinity), land(p[0] + fx * 2, p[2] + fz * 2, -Infinity)) - at[1] > spurAt(sign * lat) - 0.2;
                const top = Math.max(low + 0.05, buried ? low + 0.1 : topAt(sign * lat)), column = [];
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

    // A grid of points as broken rock, wound to be seen from `toward`: each square in four, the new points knocked in or
    // out by the place's own noise (not along the grid's edges, which meet the bore and the land), lit part round and
    // part flat, so it has edges and is not a paper fold
    static sheet(out, grid, toward) {
        const at = out.at, rows = grid.length, cols = Math.min(...grid.map(row => row.length)), mid = (...ps) => [0, 1, 2].map(i => ps.reduce((sum, p) => sum + p[i], 0) / ps.length);
        if (rows < 2 || cols < 2) return;
        const minus = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const unit = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
        const fine = [];
        for (let i = 0; i < 2 * rows - 1; i++) {
            const a = grid[i >> 1], b = grid[(i + 1) >> 1], row = [];
            for (let k = 0; k < 2 * cols - 1; k++) row.push(mid(a[k >> 1], a[(k + 1) >> 1], b[k >> 1], b[(k + 1) >> 1]));
            fine.push(row);
        }
        const I = fine.length, J = fine[0].length, clamp = (v, most) => Math.max(0, Math.min(most, v));
        const normals = () => {
            let sum = 0;
            const all = fine.map((row, i) => row.map((p, k) => {
                const n = cross(minus(fine[clamp(i + 1, I - 1)][k], fine[clamp(i - 1, I - 1)][k]), minus(row[clamp(k + 1, J - 1)], row[clamp(k - 1, J - 1)]));
                sum += n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2];
                return unit(n);
            }));
            return { all, turn: sum < 0 ? -1 : 1 };
        };
        const first = normals();
        for (let i = 1; i < I - 1; i++) for (let k = 1; k < J - 1; k++) {
            const p = fine[i][k], off = ((i | k) & 1 ? 0.34 : 0.16) * (RockMouth.broken(p[0] * 1.7, p[1] * 1.7, p[2] * 1.7, 6) - 0.45) * first.turn;
            fine[i][k] = p.map((v, w) => v + first.all[i][k][w] * off);
        }
        const { all, turn } = normals();
        const shade = (p, up) => {
            const tone = 0.63 + 0.06 * Math.max(0, up) - 0.08 * Math.max(0, -up) + 0.1 * (LandShade.noise(p[0] + p[1], p[2] - p[1], 1.7, 311) - 0.5);
            // (warmer where iron runs down it, and turf and moss on what lies flat)
            const warm = Math.max(0, LandShade.noise(p[0], p[2] + 0.3 * p[1], 3.3, 313) - 0.55), moss = Math.min(1, Math.max(0, (up - 0.72) / 0.2)) * (0.4 + 0.6 * LandShade.noise(p[0], p[2], 2.1, 317));
            const rock = [tone * (1 + 0.16 * warm), tone * (1 - 0.02 * warm), tone * (1 - 0.14 * warm)], green = [0.33, 0.35, 0.19];
            return rock.map((v, i) => v + (green[i] - v) * moss);
        };
        const shades = fine.map((row, i) => row.map((p, k) => shade(p, all[i][k][1] * turn)));
        for (let i = 0; i + 1 < I; i++) for (let k = 0; k + 1 < J; k++) {
            const q = [[i, k], [i + 1, k], [i + 1, k + 1], [i, k + 1]], p = q.map(([a, b]) => fine[a][b]);
            // (the shorter diagonal: long slivers catch the light as scratches)
            const ac = Math.hypot(...minus(p[0], p[2])), bd = Math.hypot(...minus(p[1], p[3]));
            for (const t of ac < bd ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]]) {
                const n = cross(minus(p[t[1]], p[t[0]]), minus(p[t[2]], p[t[0]])), area = Math.hypot(...n);
                if (area < 1e-4) continue;
                for (const w of turn < 0 ? [t[0], t[2], t[1]] : t) {
                    const [a, b] = q[w], own = all[a][b];
                    out.positions.push(p[w][0] - at[0], p[w][1] - at[1], p[w][2] - at[2]);
                    out.normals.push(...unit(own.map((v, e) => turn * (0.55 * v + 0.45 * n[e] / area))));
                    out.shades.push(...shades[a][b]);
                }
            }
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

    // The boulders' rock with the scan in place of its drawn grain and joints, and as dark as the walls inside
    static material() {
        RockMouth.loadScan();
        if (!RockMouth.stone) {
            if (typeof Roadside === 'undefined') return Scenery.boulderMaterial();
            RockMouth.stone = Roadside.rockMaterial({ reach: 1e5, seen: 1e5, whole: 2000 }, false, true, RockMouth.uniforms);
            RockMouth.stone.vertexColors = true;
        }
        return RockMouth.stone;
    }

    // Hangs the mouths of a stretch of road in `group`; returns their triangles
    static add(group, mouths) {
        let triangles = 0;
        for (const mouth of mouths) {
            const geometry = RoadMesh.geometry(mouth.positions, mouth.shades);
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(mouth.normals, 3));
            const mesh = new THREE.InstancedMesh(geometry, RockMouth.material(), 1);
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
