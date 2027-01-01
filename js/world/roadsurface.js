// RoadSurface: what the world road is made of and how it is painted. The textures are made here at load, from
// seeded noise, so the repo holds their source and no picture (tools/world/road-textures.mjs writes them out as PNG
// files to look at).
//
//   asphalt   a 1.5 m tile of chip-sealed alpine asphalt: aggregate chips in a dark binder, as the pass roads
//             above Airolo are surfaced. Albedo and roughness in one texture, the normal and the height in another
//   setts     a 1.6 m tile of the Via Tremola's granite setts laid in segmental arcs: rows of 10 cm setts that follow
//             arcs of 1.6 m chord and 0.3 m rise, the arcs of one row joined end to end across the road, with sanded
//             joints. The normal texture's alpha holds a number for each sett, so the shader can tone each sett again
//             in each copy of the tile and no copy repeats the last
//
// The ride's near ribbon (RoadMesh LOD0) reads them in nearMaterial(): its UV is metres across the road (positive to
// the right) and metres along it, so markings, wheel tracks, patches and cracks are drawn from the road's own
// coordinates and follow every bend smoothly. The textures themselves keep their size across the road in a bend: the
// asphalt's grain is laid on the ground plane (it has no direction), and each 1.6 m arc of setts takes its own metres
// along the road, those of its middle (settAlong), so the inside of a hairpin is not squashed; neighbouring arcs then
// meet out of step at the joint between them, as arcs laid round a bend do. Fine detail fades by the size of the
// patch of texture a pixel covers, measured both ways and allowing for the anisotropic filter (footprint), not by
// distance alone: the sett pattern, its normal and its roughness go to their means before the joints can beat against
// the pixels, and the normal map weakens where the road is seen edge-on. LOD1 keeps a flat colour (farMaterial), the
// mean of the textures, so the change of level is not seen.
//
// Markings follow the Swiss rules (SSV, SR 741.21, Art. 72 to 74; VSS SN 640 850a, as applied in canton Lucerne's
// Richtlinie Markierung 653.201): every longitudinal line is white (yellow is for bus and cycle lanes, parking and
// temporary works); a continuous edge line (Randlinie) 15 cm wide where the carriageway is at least 5.20 m; a broken
// centre line (Leitlinie) of 3 m dashes and 6 m gaps outside built-up areas, 15 cm wide, only where the carriageway
// is at least 6.00 m; a continuous centre line (Sicherheitslinie) where the sight is short (here a bend of less than
// 80 m radius) with a warning line (Vorwarnlinie) of 4 m dashes and 2 m gaps for at least 60 m before it; and an edge
// line broken 50/50 across a side road's mouth. The ride is always drawn 10 m wide (D2), so the rules read the
// width of the real road from its swissTLM3D class, not the drawn width: the old Tremola road ("4m Strasse") has no
// markings, as in the photos, and the main roads at Airolo and the summit have them.
class RoadSurface {
    static get MARKINGS() {
        return {
            // sRGB: road paint with glass beads, a little grey with wear
            paint: [0.86, 0.86, 0.83],
            // the temporary markings of a works site, which overrule the white ones (the ordinance's yellow-orange)
            temporary: [0.95, 0.55, 0.06],
            lineWidthM: 0.15,
            edge: { insetM: 0.3, minWidthM: 5.2 },
            centre: { minWidthM: 6.0, solidRadiusM: 80 },
            broken: { dashM: 3, gapM: 6 },
            warning: { dashM: 4, gapM: 2, lengthM: 60 },
            mouth: { dashM: 0.5, gapM: 0.5 },
            // A side road's mouth on a road with the right of way over it: a broken give-way line (Wartelinie) crosses
            // it along that road's carriageway edge, set back this far, square to it (the road's verge is left out there, so the line lies at its
            // asphalt's edge, where its edge line would run); the side road's own lines stop clearM short of it
            giveWay: { widthM: 0.3, dashM: 0.5, gapM: 0.5, backM: 0.05, clearM: 1 },
            // swissTLM3D road classes and the carriageway width each stands for (m)
            // (the ride's short changes of class: evenClasses)
            evenGapM: 1000, evenRunM: 600, evenLeastM: 7,
            classWidthM: {
                'Autobahn': 11, 'Autostrasse': 9, '10m Strasse': 10, '8m Strasse': 8, '6m Strasse': 6, '4m Strasse': 4,
                '3m Strasse': 3, 'Ausfahrt': 6, 'Einfahrt': 6, 'Verbindung': 4, 'Dienstzufahrt': 3, 'Platz': 0, 'Markierte Spur': 3
            }
        };
    }

    // Values of a row's centre and edge styles (vertex attributes; neighbouring kinds differ by one)
    static get CENTRE() { return { none: 0, broken: 1, warning: 2, solid: 3 }; }
    // (`open`: broken as at a mouth, along a stopping place's open side, where no side road's carriageway cuts it)
    static get EDGE() { return { none: 0, solid: 1, broken: 2, open: 3 }; }

    // Metres one copy of each texture covers, and the period every pattern of the road shares: the ribbon's along-road
    // UV restarts at a multiple of it, so every pattern meets itself across a section joint
    static get ASPHALT_M() { return 1.5; }
    static get SETTS_M() { return 1.6; }

    // The slab tracks of a town's old lane: their middles `at` metres each side of the centre, `half` as wide, each slab
    // `long` (a whole number of them to PERIOD_M), `pale` times the setts' mean tone
    static get SLAB() { return Object.freeze({ at: 1.05, half: 0.32, long: 1.2, pale: 1.18 }); }
    static get PERIOD_M() { return 72; }
    // The setts' arcs: one tile wide, rising 0.3 m at the middle
    static get SETT_RISE_M() { return 0.3; }
    static get SETT_RADIUS_M() { const c = RoadSurface.SETTS_M, r = RoadSurface.SETT_RISE_M; return (c * c / 4 + r * r) / (2 * r); }

    // How many taps along a pixel's long axis the fade counts on from the anisotropic filter: half of what it is set to,
    // as the filter is an approximation and the lit relief aliases sooner than the colour
    static get FOOTPRINT_TAPS() { return RoadSurface.ANISOTROPY / 2; }

    // The metres along the road the setts are laid by at `lat` metres across: those of the middle of the 1.6 m arc that
    // holds `lat`, which is `along` (the centre's metres) less the arc's offset times the heading (`turn`, radians).
    // A column `o` across is 1 - o * curvature as long as the centre, so the arc keeps the setts' size through a bend
    static settAlong(along, turn, lat) {
        const S = RoadSurface.SETTS_M;
        return along - (Math.floor(lat / S) + 0.5) * S * turn;
    }

    // Which copy of the tile (counted along the road) the sett at `t` metres along (settAlong) and `lat` across belongs
    // to: that of its row's arc, which rises `sag` toward the arc's ends, so a sett cut by the tile's edge is one sett.
    // The shader tones each sett again by it
    static settCopy(t, lat) {
        const S = RoadSurface.SETTS_M, R = RoadSurface.SETT_RADIUS_M;
        const u = (lat / S - Math.floor(lat / S) - 0.5) * S;
        return Math.floor((t + R - Math.sqrt(R * R - u * u)) / S);
    }

    // The metres of texture a pixel covers once filtered, from its two screen-space gradients (metres a pixel each
    // way): the short axis, or the long one over the anisotropic filter's taps when that is more
    static footprint(gx, gy) {
        const a = Math.hypot(gx[0], gx[1]), b = Math.hypot(gy[0], gy[1]);
        return Math.max(Math.min(a, b), Math.max(a, b) / RoadSurface.FOOTPRINT_TAPS);
    }
    static get SIZE() { return 512; }

    // Patch repairs on asphalt, one at most in each `cellM` of road, in a share `density` of the cells. Three kinds:
    // a strip laid along one wheel track (it follows the track's wobble), a small patch where a pothole was filled,
    // and a wider patch toward one edge. Each is a rounded box, a little turned, with its outline moved by noise
    // (`wobbleM` at about 0.5 m, a third of it at about 0.2 m), so no edge is a straight line. The fill is a little
    // darker (or, in a share `lighter`, a little lighter) by `tone` and mottled, its grain a little closer to the mean
    // (`smooth`); its sealed seam is `seamM` wide on average, uneven in width and depth, missing in places, and up to
    // `seamDark` darker. All of it goes to `farKeep` of its contrast as the pixel's footprint grows from `far[0]` to
    // `far[1]` metres, and the edge and seam are box-filtered by the footprint, so a patch far off neither aliases nor
    // reads as a flat shape
    static get PATCH() {
        return {
            cellM: 24, density: 0.2,
            kinds: { track: 0.45, small: 0.35 },
            tone: [0.04, 0.09], lighter: 0.3, mottle: 0.5, smooth: 0.3,
            wobbleM: 0.12,
            seamM: 0.035, seamDark: 0.35,
            far: [0.02, 0.12], farKeep: 0.25
        };
    }

    // LandShade's GLSL hash and value noise, in JS, so the patch shapes can be checked off the GPU
    static landHash(x, y) {
        const fr = v => v - Math.floor(v);
        const a = fr(x * 0.1031), b = fr(y * 0.1031), c = a;
        const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
        return fr((a + d + b + d) * (c + d));
    }
    static landNoise(x, y) {
        const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
        const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
        const h = RoadSurface.landHash;
        const lo = h(i, j) + (h(i + 1, j) - h(i, j)) * u, hi = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * u;
        return lo + (hi - lo) * v;
    }

    // The patch of cell `cell` (the ride's 24 m cells from its start) on a road `half` metres wide each side, or null:
    // {kind, along (its middle, metres into the cell), lat, hl, hw (half its length and width), radius, angle, side,
    // track (it follows the wheel track's wobble), tone (the fill's change of albedo)}. RoadSurface.shader draws the same
    static patch(cell, half) {
        const P = RoadSurface.PATCH, h = salt => RoadSurface.landHash(cell, salt);
        if (h(7) >= P.density) return null;
        const pick = h(13);
        const side = h(10) > 0.5 ? 1 : -1;
        let kind, hl, hw, lat;
        if (pick < P.kinds.track) {
            kind = 'track';
            hl = 2.5 + h(9) * 4.5;
            hw = 0.32 + h(11) * 0.18;
            lat = side * half * 0.5 + (h(14) > 0.5 ? 0.85 : -0.85);
        } else if (pick < P.kinds.track + P.kinds.small) {
            kind = 'small';
            hl = 0.35 + h(9) * 0.75;
            hw = 0.3 + h(11) * 0.55;
            lat = (h(14) * 2 - 1) * Math.max(0, half - 0.4 - hw);
        } else {
            kind = 'area';
            hl = 1.2 + h(9) * 1.8;
            hw = 0.7 + h(11) * 0.7;
            lat = side * Math.min(half - 0.35 - hw, hw + 0.2 + h(14) * Math.max(0, half - 0.55 - 2 * hw));
        }
        const radius = (kind === 'area' ? 0.45 : 0.75) * Math.min(hl, hw);
        const along = hl + 0.6 + h(8) * (P.cellM - 2 * hl - 1.2);
        const angle = kind === 'track' ? 0 : (h(12) - 0.5) * 0.16;
        const tone = (h(15) < P.lighter ? 1 : -1) * (P.tone[0] + h(16) * (P.tone[1] - P.tone[0]));
        return { kind, along, lat, hl, hw, radius, angle, side, track: kind === 'track', tone };
    }

    // Metres across of the patch's middle line at `s` metres along the ride: a strip follows its wheel track's wobble
    static patchCentre(p, s) {
        return p.lat + (p.track ? (RoadSurface.landNoise(s * 0.05, p.side * 5) - 0.5) * 0.5 : 0);
    }

    // Signed metres from the patch's outline (negative inside) at `at` metres into the cell, `lat` across, `s` metres
    // along the ride (for the noise)
    static patchDistance(p, cell, at, lat, s) {
        const P = RoadSurface.PATCH, n = RoadSurface.landNoise;
        const centre = RoadSurface.patchCentre(p, s);
        const dx = at - p.along, dy = lat - centre;
        const c = Math.cos(p.angle), sn = Math.sin(p.angle);
        const x = Math.abs(c * dx + sn * dy) - (p.hl - p.radius), y = Math.abs(-sn * dx + c * dy) - (p.hw - p.radius);
        const box = Math.hypot(Math.max(x, 0), Math.max(y, 0)) + Math.min(Math.max(x, y), 0) - p.radius;
        const wobble = (n(s * 1.9, lat * 1.9 + cell) - 0.5) * 2 + (n(s * 5.1, lat * 5.1 + cell * 1.7) - 0.5) * 0.66;
        return box + wobble * P.wobbleM;
    }

    // What the patch does to the albedo at a point, `fp` the pixel's footprint in metres: {cover (0 to 1, the fill),
    // seam (0 to 1), factor (the albedo's multiplier, before the grain is smoothed)}
    static patchShade(p, cell, at, lat, s, fp) {
        const P = RoadSurface.PATCH, n = RoadSurface.landNoise;
        const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
        const d = RoadSurface.patchDistance(p, cell, at, lat, s);
        const aa = Math.max(0.012, fp);
        const cover = 1 - smooth(-aa, aa, d);
        const keep = 1 + (P.farKeep - 1) * smooth(P.far[0], P.far[1], fp);
        const fill = p.tone * (1 + P.mottle * 2 * (n(s * 2.3, lat * 2.3 + cell) - 0.5));
        const w = P.seamM * (0.3 + 1.4 * n(s * 4.3, lat * 4.3 + 5));
        const fw = Math.max(2 * aa, 1e-4);
        const line = (Math.min(Math.max(d + 0.5 * fw, -0.5 * w), 0.5 * w) - Math.min(Math.max(d - 0.5 * fw, -0.5 * w), 0.5 * w)) / fw;
        const seam = line * smooth(0.3, 0.55, n(s * 1.1, lat * 1.1 + 11)) * (0.55 + 0.45 * n(s * 7.3, lat * 7.3 + 3));
        return { cover, seam, factor: (1 + fill * cover * keep) * (1 - P.seamDark * seam * keep) };
    }

    // Metres of verge drawn past the carriageway edge: gravel, then grass that thins out over the ground
    static get VERGE_M() { return 1.1; }
    // The surface of a stopping place's hard standing (the `roadPad` vertex attribute's third value; 0 is no place)
    // (WorldPlaces.STYLE: `asphalt` the full kind with its broken edge line, `plain` asphalt with none, `patched` old
    // asphalt patched and cracked, `patched-line` with its line faded, `gravel` loose stone, `dirt` packed earth)
    static get PAD() { return { asphalt: 1, gravel: 2, dirt: 3, plain: 4, patched: 5, 'patched-line': 6 }; }

    // The carriageway width a swissTLM3D class stands for; an unknown class is a narrow road
    static realWidth(cls) {
        const width = RoadSurface.MARKINGS.classWidthM[cls];
        return width === undefined ? 4 : width;
    }

    // The ride's road classes with the short changes evened out. The real road narrows for a few hundred metres and has no
    // lines there; the game draws the ride as wide as before, and its lines stopped and started again. So a stretch
    // without lines under evenGapM between two with them has them too (where it is drawn wide enough), and then one with
    // them under evenRunM between two without has none. `rows` [{s, width, bits, cls}]; the classes, a row each
    static evenClasses(rows) {
        const { evenGapM, evenRunM, evenLeastM, edge } = RoadSurface.MARKINGS;
        const out = rows.map(r => r.cls);
        const even = (wanted, mostM, cls, fits = () => true) => {
            const runs = [];
            rows.forEach((r, i) => {
                const has = RoadSurface.realWidth(out[i]) >= edge.minWidthM, last = runs[runs.length - 1];
                if (last && last.has === has) last.b = i; else runs.push({ has, a: i, b: i });
            });
            runs.forEach((q, k) => {
                if (q.has !== wanted || k === 0 || k === runs.length - 1 || rows[q.b].s - rows[q.a].s > mostM) return;
                for (let i = q.a; i <= q.b; i++) if (!fits(rows[i])) return;
                for (let i = q.a; i <= q.b; i++) out[i] = cls;
            });
        };
        even(false, evenGapM, '6m Strasse', r => r.width >= evenLeastM);
        even(true, evenRunM, '4m Strasse');
        return out;
    }

    // The centre and edge style of each row: [{centre, left, right}]. `rows` carry {s, heading, bits} and `cls` (or
    // every row takes `cls` when one is given). A cobbled row is never painted.
    static styles(rows, cls = null) {
        const m = RoadSurface.MARKINGS;
        const C = RoadSurface.CENTRE, E = RoadSurface.EDGE;
        const n = rows.length;
        const out = rows.map(row => {
            const width = RoadSurface.realWidth(cls ?? row.cls);
            const painted = (row.bits & 8) === 0;
            // (a side road in a village street or a core has no edge lines: TownGround.BIT)
            const edge = painted && !(row.bits & (typeof TownGround !== 'undefined' ? TownGround.BIT : 64)) && width >= m.edge.minWidthM ? E.solid : E.none;
            return { centre: painted && width >= m.centre.minWidthM ? C.broken : C.none, left: edge, right: edge };
        });
        if (n < 2) return out;
        // A bend tighter than solidRadiusM over 24 m of road takes a continuous centre line, 10 m past each end
        const along = rows.map((row, i) => (row.s !== undefined ? row.s : i * 4));
        const tight = new Uint8Array(n);
        let a = 0, b = 0;
        for (let i = 0; i < n; i++) {
            while (along[i] - along[a] > 12) a++;
            while (b < n - 1 && along[b + 1] - along[i] <= 12) b++;
            const run = along[b] - along[a];
            const turn = Math.abs(rows[b].heading - rows[a].heading);
            if (run > 0 && turn > 0 && run / turn < m.centre.solidRadiusM) tight[i] = 1;
        }
        const solid = new Uint8Array(n);
        for (let i = 0; i < n; i++) {
            if (!tight[i]) continue;
            for (let j = i; j >= 0 && along[i] - along[j] <= 10; j--) solid[j] = 1;
            for (let j = i; j < n && along[j] - along[i] <= 10; j++) solid[j] = 1;
        }
        // A broken stretch too short for its two warning lines and one dash and gap goes solid
        const shortest = 2 * m.warning.lengthM + m.broken.dashM + m.broken.gapM;
        let last = -1;
        for (let i = 0; i < n; i++) {
            if (!solid[i]) continue;
            if (last >= 0 && i - last > 1 && along[i] - along[last] < shortest) for (let j = last + 1; j < i; j++) solid[j] = 1;
            last = i;
        }
        for (let i = 0; i < n; i++) if (solid[i] && out[i].centre !== C.none) out[i].centre = C.solid;
        // Warning lines before and after each continuous line, for either way of travel
        for (let i = 0; i < n; i++) {
            if (out[i].centre !== C.solid) continue;
            for (const step of [-1, 1]) {
                const next = i + step;
                if (next < 0 || next >= n || out[next].centre === C.solid) continue;
                for (let j = next; j >= 0 && j < n && Math.abs(along[j] - along[i]) <= m.warning.lengthM && out[j].centre === C.broken; j += step) out[j].centre = C.warning;
            }
        }
        return out;
    }

    // Small seeded generator (mulberry32), so every load makes the same textures
    static random(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    static hash(i, j, salt) {
        let k = Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(salt + 1, 83492791);
        k = Math.imul(k ^ (k >>> 13), 0x5bd1e995);
        return ((k ^ (k >>> 15)) >>> 0) / 4294967296;
    }

    // Tileable value noise over `cells` cells across the tile, at pixel (x, y) of an n-pixel tile
    static noise(x, y, n, cells, salt) {
        const gx = (x / n) * cells, gy = (y / n) * cells;
        const i = Math.floor(gx), j = Math.floor(gy);
        const u = gx - i, v = gy - j;
        const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
        const h = (a, b) => RoadSurface.hash(((a % cells) + cells) % cells, ((b % cells) + cells) % cells, salt);
        const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
        return (a + (b - a) * su) * (1 - sv) + (c + (d - c) * su) * sv;
    }

    // The normal of a tileable height field (RGB, 0.5 is flat), `strength` scaling its slopes
    static normals(height, n, strength, alpha) {
        const out = new Uint8Array(n * n * 4);
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                const at = (dx, dy) => height[((y + dy + n) % n) * n + ((x + dx + n) % n)];
                const sx = (at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1)) / 8;
                const sy = (at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1)) / 8;
                let nx = -sx * strength, ny = -sy * strength;
                const len = Math.hypot(nx, ny, 1);
                const o = (y * n + x) * 4;
                out[o] = Math.round((nx / len * 0.5 + 0.5) * 255);
                out[o + 1] = Math.round((ny / len * 0.5 + 0.5) * 255);
                out[o + 2] = Math.round((1 / len * 0.5 + 0.5) * 255);
                out[o + 3] = Math.round(Math.min(1, Math.max(0, alpha[y * n + x])) * 255);
            }
        }
        return out;
    }

    // Chip-sealed asphalt: {albedo (sRGB RGB, roughness in A), normal (RGB, height in A), mean (sRGB)}
    static asphalt(n = RoadSurface.SIZE) {
        const rand = RoadSurface.random(1871);
        // (granite chips: a warm grey in every photo of the passes. A neutral one read blue under the sky)
        // A chip every 4 px (about 12 mm) on a jittered grid, 1 to 2.8 px in radius
        const step = 4, cells = n / step;
        const chips = new Float32Array(cells * cells * 6);
        for (let k = 0; k < cells * cells; k++) {
            const i = k % cells, j = Math.floor(k / cells);
            const kind = rand();
            const tone = kind < 0.1 ? 0.37 + rand() * 0.05 : kind < 0.7 ? 0.30 + rand() * 0.05 : 0.26 + rand() * 0.04;
            chips.set([(i + 0.15 + rand() * 0.7) * step, (j + 0.15 + rand() * 0.7) * step, 1.3 + Math.pow(rand(), 0.7) * 1.3, tone, 1 + rand() * 0.05, 0.6 + rand() * 0.4], k * 6);
        }
        const height = new Float32Array(n * n);
        const albedo = new Uint8Array(n * n * 4);
        let sum = [0, 0, 0], roughSum = 0;
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                const ci = Math.floor(x / step), cj = Math.floor(y / step);
                let best = 1, chip = -1;
                for (let dj = -1; dj <= 1; dj++) {
                    for (let di = -1; di <= 1; di++) {
                        const i = (ci + di + cells) % cells, j = (cj + dj + cells) % cells;
                        const k = (j * cells + i) * 6;
                        // The chip's centre, moved by whole tiles to the copy nearest this pixel
                        let dx = chips[k] - x, dy = chips[k + 1] - y;
                        dx -= Math.round(dx / n) * n;
                        dy -= Math.round(dy / n) * n;
                        const d = Math.hypot(dx, dy) / chips[k + 2];
                        if (d < best) { best = d; chip = k; }
                    }
                }
                const sand = RoadSurface.hash(x, y, 5);
                const grain = RoadSurface.noise(x, y, n, 64, 6);
                let tone, warm, rough, h;
                if (chip >= 0) {
                    const dome = Math.sqrt(1 - best * best);
                    h = 0.2 + dome * chips[chip + 5] * 0.6;
                    tone = chips[chip + 3] * (0.94 + 0.08 * dome) * (0.97 + sand * 0.06);
                    warm = chips[chip + 4];
                    rough = 0.8 + 0.06 * (1 - dome) + sand * 0.03;
                } else {
                    h = 0.1 * grain + 0.05 * sand;
                    tone = 0.24 + 0.03 * grain + 0.02 * sand;
                    warm = 1.02;
                    rough = 0.9;
                }
                height[y * n + x] = h;
                const o = (y * n + x) * 4;
                const r = Math.min(1, tone * warm), g = Math.min(1, tone), b = Math.min(1, tone * (2 - warm) * 0.95);
                albedo[o] = Math.round(r * 255);
                albedo[o + 1] = Math.round(g * 255);
                albedo[o + 2] = Math.round(b * 255);
                albedo[o + 3] = Math.round(rough * 255);
                sum[0] += r; sum[1] += g; sum[2] += b;
                roughSum += albedo[o + 3] / 255;
            }
        }
        const normal = RoadSurface.normals(height, n, 0.9, height.map(h => h / 0.85));
        return { albedo, normal, mean: sum.map(v => v / (n * n)), rough: roughSum / (n * n), size: n };
    }

    // Granite setts in segmental arcs: {albedo (sRGB, roughness in A), normal (RGB, a number per sett in A), mean}
    static setts(n = RoadSurface.SIZE) {
        const tile = RoadSurface.SETTS_M;
        const px = tile / n;
        // One arc a tile wide; a row of setts every 10 cm along the road (16 to the tile); 12 mm joints
        const chord = tile, pitch = 0.1, joint = 0.012;
        const radius = RoadSurface.SETT_RADIUS_M;
        const height = new Float32Array(n * n);
        const ids = new Float32Array(n * n);
        const albedo = new Uint8Array(n * n * 4);
        const rows = Math.round(tile / pitch);
        let sum = [0, 0, 0], roughSum = 0;
        for (let y = 0; y < n; y++) {
            for (let x = 0; x < n; x++) {
                const u = x * px - chord / 2;
                const v = y * px;
                // Distance along the road from the arc through this point's row: rows are arcs, highest mid-chord
                const sag = radius - Math.sqrt(radius * radius - u * u);
                const w = v + sag;
                const row = Math.floor(w / pitch);
                const across = (w / pitch - row) * pitch;
                const ring = ((row % rows) + rows) % rows;
                // Along the arc: its length from mid-chord; each row starts its setts at its own place
                const t = radius * Math.asin(u / radius);
                const size = 0.09 + RoadSurface.hash(ring, 1, 11) * 0.04;
                const shift = RoadSurface.hash(ring, 2, 12) * size;
                const k = Math.floor((t + shift) / size);
                const alongIn = (t + shift) - k * size;
                // Metres to the nearest joint: the row's two edges, the sett's two ends, and the seam where arcs meet
                const edge = Math.min(across, pitch - across, alongIn, size - alongIn, chord / 2 - Math.abs(u));
                const id = RoadSurface.hash(ring, k, 13);
                const inJoint = edge < joint / 2;
                const speck = RoadSurface.hash(x, y, 14);
                const mottle = RoadSurface.noise(x, y, n, 96, 15);
                let r, g, b, rough, h;
                if (inJoint) {
                    // Sand and grit in the joint, a little dirt
                    const grit = 0.2 + 0.08 * speck + 0.04 * mottle;
                    r = grit * 1.08; g = grit; b = grit * 0.88;
                    rough = 0.96;
                    h = 0.05 * speck;
                } else {
                    // Grey granite, a warmer or darker sett here and there; black mica and white feldspar specks
                    const pick = RoadSurface.hash(ring, k, 16);
                    let tone = 0.46 + (id - 0.5) * 0.12 + (pick > 0.9 ? -0.08 : 0);
                    const warm = pick > 0.8 && pick <= 0.9 ? 1.06 : 1 + (RoadSurface.hash(ring, k, 17) - 0.5) * 0.04;
                    tone *= 0.9 + 0.2 * mottle;
                    if (speck > 0.95) tone *= 0.6;
                    else if (speck < 0.04) tone = Math.min(0.85, tone * 1.25);
                    // The arrises are worn round and hold dirt; the tops are polished
                    const round = Math.min(1, (edge - joint / 2) / 0.018);
                    const dome = 1 - Math.pow(Math.abs(alongIn / size - 0.5) * 2, 2) * 0.25 - Math.pow(Math.abs(across / pitch - 0.5) * 2, 2) * 0.25;
                    h = 0.25 + 0.75 * Math.sin(round * Math.PI / 2) * dome;
                    tone *= 0.8 + 0.2 * round;
                    r = tone * warm * 1.02; g = tone; b = tone * (2 - warm) * 0.93;
                    rough = 0.62 + 0.22 * (1 - round) + 0.08 * RoadSurface.hash(ring, k, 18);
                }
                height[y * n + x] = h;
                ids[y * n + x] = inJoint ? 0 : id;
                const o = (y * n + x) * 4;
                albedo[o] = Math.round(Math.min(1, r) * 255);
                albedo[o + 1] = Math.round(Math.min(1, g) * 255);
                albedo[o + 2] = Math.round(Math.min(1, b) * 255);
                albedo[o + 3] = Math.round(rough * 255);
                sum[0] += r; sum[1] += g; sum[2] += b;
                roughSum += albedo[o + 3] / 255;
            }
        }
        const normal = RoadSurface.normals(height, n, 3.0, ids);
        return { albedo, normal, mean: sum.map(v => v / (n * n)), rough: roughSum / (n * n), size: n };
    }

    // A repeating, mipmapped, anisotropically filtered texture of `data` (RGBA bytes)
    static texture(data, n, srgb, name) {
        const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.name = name;
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.magFilter = THREE.LinearFilter;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.generateMipmaps = true;
        texture.anisotropy = RoadSurface.ANISOTROPY;
        texture.flipY = false;
        if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        return texture;
    }

    static get ANISOTROPY() { return 8; }

    // The four textures and their means, made once: {asphalt: {map, normal, mean}, setts: {...}, bytes}
    static textures() {
        if (!RoadSurface.made) {
            const a = RoadSurface.asphalt(), s = RoadSurface.setts();
            RoadSurface.made = {
                asphalt: { map: RoadSurface.texture(a.albedo, a.size, true, 'road-asphalt'), normal: RoadSurface.texture(a.normal, a.size, false, 'road-asphalt-normal'), mean: a.mean, rough: a.rough },
                setts: { map: RoadSurface.texture(s.albedo, s.size, true, 'road-setts'), normal: RoadSurface.texture(s.normal, s.size, false, 'road-setts-normal'), mean: s.mean, rough: s.rough },
                // GPU bytes: four RGBA8 textures with their mip chains (a third more)
                bytes: Math.round((a.size * a.size + s.size * s.size) * 4 * 2 * 4 / 3)
            };
        }
        return RoadSurface.made;
    }

    // The mean colours of the two surfaces (sRGB), for the flat far ribbon and the structures
    static means() {
        const t = RoadSurface.textures();
        return { asphalt: t.asphalt.mean, setts: t.setts.mean };
    }

    // The road in rain: at `wet` 1 the asphalt keeps `asphalt` of its albedo (water fills its pores), the setts
    // `setts`, and the roughness goes toward `rough` (the setts' domed tops `settRough`) as a film of water lies on
    // it, with the clamp's floor at `floor`. The wheel tracks and the low places hold water first: elsewhere the film
    // is `pool` thinner. In a tunnel it is dry `dryM` metres in from the portal, and the tyres' tracks fade over `carryM`
    // (the mirror's as well: GFX_COMPOSITE). LOD1 and the side roads take the asphalt's values flat (farMaterial)
    static get WET() { return { asphalt: 0.5, setts: 0.5, rough: 0.15, settRough: 0.3, floor: 0.08, pool: 0.35, farRough: 0.9, dryM: [0.5, 8], carryM: 30 }; }

    // How wet the road is, 0 (dry) to 1: the near ribbon's uniform and the far material's albedo and roughness
    static setWet(wet) {
        const w = Math.min(1, Math.max(0, wet || 0));
        RoadSurface.wetness = w;
        if (typeof Stonework !== 'undefined') Stonework.setWet(w);
        if (RoadSurface.near) RoadSurface.near.userData.roadUniforms.roadWet.value = w;
        if (RoadSurface.far) RoadSurface.writeFarWet(RoadSurface.far, w);
        if (RoadSurface.paving) RoadSurface.writeFarWet(RoadSurface.paving, w);
    }

    static writeFarWet(material, w) {
        const W = RoadSurface.WET;
        material.roughness = W.farRough + (W.rough + 0.1 - W.farRough) * w;
        material.color.setScalar(1 + (W.asphalt - 1) * w);
    }

    // The far ribbon (LOD1) and side roads: flat vertex colours, lit like the near ribbon so the change of level hides
    static farMaterial() {
        if (!RoadSurface.far) {
            RoadSurface.far = LandShade.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: RoadSurface.WET.farRough, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { paved: true });
            if (RoadSurface.wetness) RoadSurface.writeFarWet(RoadSurface.far, RoadSurface.wetness);
        }
        return RoadSurface.far;
    }

    // A junction's paving (RoadMesh.addEdgeWorks): the asphalt's texture on the ground plane, pushed back in depth so that every ribbon
    // laid on it wins (the far material is drawn nearer than it lies, and would show through a ribbon seen edge-on)
    static pavingMaterial() {
        if (!RoadSurface.paving) {
            const t = RoadSurface.textures();
            RoadSurface.paving = LandShade.patch(new THREE.MeshStandardMaterial({ map: t.asphalt.map, normalMap: t.asphalt.normal, vertexColors: true, roughness: RoadSurface.WET.farRough, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }), { paved: true });
            if (RoadSurface.wetness) RoadSurface.writeFarWet(RoadSurface.paving, RoadSurface.wetness);
        }
        return RoadSurface.paving;
    }

    // 1 where the picture has no multisampling (Graphics.setQuality): alpha-to-coverage does nothing there, and the verge was
    // drawn whole, a straight-edged strip in a green of its own. Its edge is cut by the grain of the ground instead
    static get cutout() { return RoadSurface.cutoutUniform || (RoadSurface.cutoutUniform = { value: 0 }); }

    // The near ribbon: textured asphalt or setts, markings, wear and the verge (see the header)
    static nearMaterial() {
        if (RoadSurface.near) return RoadSurface.near;
        const t = RoadSurface.textures();
        const material = new THREE.MeshStandardMaterial({
            map: t.asphalt.map, normalMap: t.asphalt.normal, roughness: 1, metalness: 0, side: THREE.DoubleSide,
            // Drawn a little nearer than it lies, by a fixed amount only: scaled by the surface's slope to the view (a
            // factor), a road seen edge-on was drawn in front of everything before it, a light line across the stone
            // of its own retaining wall at the height of its edge. The land lies TerrainMesh.SINK_M under it and a side
            // road WorldEnvironment.SIDE_UNDER_M, which the depth buffer tells apart within the near ribbon's reach
            polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4, alphaToCoverage: true
        });
        material.name = 'world-road-near';
        // (the place across the road is the UV's own: `vUv`)
        material.defines = { ...material.defines, USE_UV: '' };
        LandShade.patch(material);
        const land = material.onBeforeCompile;
        const m = RoadSurface.MARKINGS;
        const linear = c => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
        const grass = LandShade.PALETTE.grass;
        const uniforms = {
            roadSettMap: { value: t.setts.map },
            roadSettNormal: { value: t.setts.normal },
            roadPaint: { value: linear(m.paint) },
            roadTemporary: { value: linear(m.temporary) },
            // The corner the ride takes beside a closed road (RoadSurface.setDivert)
            roadDivertS: { value: new THREE.Vector4(1, 0, 0, 0) },
            roadDivertC: { value: new THREE.Vector4() },
            roadGrass: { value: linear(grass) },
            roadGravel: { value: linear([0.40, 0.38, 0.34]) },
            roadAsphaltMean: { value: linear(t.asphalt.mean) },
            roadSettMean: { value: linear(t.setts.mean) },
            roadAsphaltRough: { value: t.asphalt.rough },
            roadSettRough: { value: t.setts.rough },
            roadWet: { value: RoadSurface.wetness || 0 },
            roadCutout: RoadSurface.cutout,
            // The roadworks sites drawn now (RoadSurface.setWorks): their s, their sides and their centres
            roadWorksS: { value: [new THREE.Vector4(1, 0, 0, 0), new THREE.Vector4(1, 0, 0, 0)] },
            roadWorksL: { value: [new THREE.Vector4(), new THREE.Vector4()] },
            roadWorksC: { value: [new THREE.Vector4(), new THREE.Vector4()] }
        };
        material.userData.roadUniforms = uniforms;
        material.onBeforeCompile = (shader, renderer) => {
            land(shader, renderer);
            Object.assign(shader.uniforms, uniforms, TubeShade.uniforms);
            RoadSurface.shader(shader);
            // (the towns' paving on the verge: TownGround)
            if (typeof TownGround !== 'undefined') TownGround.injectVerge(shader);
        };
        material.customProgramCacheKey = () => `world-road-near-20${typeof TownGround !== 'undefined' ? '-town' : ''}`;
        if (RoadSurface.works) RoadSurface.setWorks(RoadSurface.works);
        RoadSurface.near = material;
        if (RoadSurface.divert) RoadSurface.setDivert(RoadSurface.divert);
        return material;
    }

    // The closed lanes of up to two roadworks sites (Roadworks sites: their repair span, side, half, and their elements'
    // places for a centre), drawn in the near ribbon's shader as the repair surface. The span is the lane's full width
    // only (Roadworks.repairSpan): the tapers keep the road's own surface. Only uniforms change, so a site coming into
    // reach compiles nothing
    static setWorks(sites) {
        RoadSurface.works = sites;
        const material = RoadSurface.near;
        if (!material) return;
        const u = material.userData.roadUniforms;
        for (let i = 0; i < 2; i++) {
            const site = sites[i];
            if (!site || !site.closed) {
                u.roadWorksS.value[i].set(1, 0, 0, 0);
                continue;
            }
            const [from, to] = Roadworks.repairSpan(site);
            u.roadWorksS.value[i].set(from, from, to, to);
            u.roadWorksL.value[i].set(site.side, Roadworks.BEACON_LAT_M + Roadworks.BEACON_HALF_M, site.half, 0);
            const e = site.elements || [];
            let x = 0, z = 0;
            for (const el of e) { x += el.x; z += el.z; }
            const n = Math.max(1, e.length);
            u.roadWorksC.value[i].set(x / n, z / n, (site.s1 - site.s0) / 2 + 12, 0);
        }
    }

    // The markings where the ride turns off a road that is closed (Diversion): the ride's own lines are the temporary
    // ones from `from` to `to`, whole across the closed road's mouth, and no side road is painted within `radius` of its
    // mouth (x, z): the closed road is the road that goes on there, with lines of its own (Diversion.lines). Null: none. Only uniforms change
    static setDivert(divert) {
        RoadSurface.divert = divert;
        if (!RoadSurface.near) return;
        const u = RoadSurface.near.userData.roadUniforms;
        if (!divert) {
            u.roadDivertS.value.set(1, 0, 0, 0);
            return;
        }
        u.roadDivertS.value.set(divert.from, divert.to, 0, 0);
        u.roadDivertC.value.set(divert.x, divert.z, divert.radius, 0);
    }

    static swap(source, chunk, code) {
        if (!source.includes(chunk)) throw new Error(`road surface shader: no ${chunk} to replace`);
        return source.replace(chunk, code);
    }

    static shader(shader) {
        const m = RoadSurface.MARKINGS;
        const W = RoadSurface.WET;
        const f = v => v.toFixed(4);
        shader.vertexShader = RoadSurface.swap(shader.vertexShader, '#include <common>', `#include <common>
attribute vec4 road;
attribute vec4 edge;
attribute float roadBase;
attribute vec2 roadBow;
attribute vec3 roadArc;
attribute vec2 roadPlane;
attribute vec3 roadPad;
attribute vec4 roadCutL;
attribute vec4 roadCutR;
attribute vec4 roadPaintCut;
varying vec4 vRoadPaint;
varying vec3 vRoadPad;
varying vec4 vRoad;
varying vec4 vEdge;
varying vec3 vRoadBase;
varying vec3 vRoadArc;
varying vec2 vRoadPlane;
varying vec4 vRoadCutL;
varying vec4 vRoadCutR;`);
        // The light of a tunnel or gallery over the road (TubeShade): its share and metres in from a portal (RoadMesh: roadTube)
        shader.vertexShader = RoadSurface.swap(shader.vertexShader, '#include <common>', `#include <common>
attribute vec2 roadTube;
varying vec2 vRoadTube;
attribute vec4 roadDay;
varying vec4 vRoadDay;
attribute vec2 roadKind;
varying vec2 vRoadKind;`);
        shader.vertexShader = RoadSurface.swap(shader.vertexShader, '#include <uv_vertex>', `#include <uv_vertex>
vRoadTube = roadTube;
vRoadDay = roadDay;
vRoadKind = roadKind;
vRoad = road;
vEdge = edge;
vRoadBase = vec3(roadBase, roadBow);
vRoadArc = roadArc;
vRoadPlane = roadPlane;
vRoadPad = roadPad;
vRoadCutL = roadCutL;
vRoadCutR = roadCutR;
vRoadPaint = roadPaintCut;`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <common>', `#include <common>
uniform sampler2D roadSettMap;
uniform sampler2D roadSettNormal;
uniform vec3 roadPaint;
uniform vec3 roadTemporary;
uniform vec4 roadDivertS;
uniform vec4 roadDivertC;
uniform vec3 roadGrass;
uniform float roadCutout;
uniform vec3 roadGravel;
uniform vec3 roadAsphaltMean;
uniform vec3 roadSettMean;
uniform float roadAsphaltRough;
uniform float roadSettRough;
uniform float roadWet;
uniform vec4 roadWorksS[2];
uniform vec4 roadWorksL[2];
uniform vec4 roadWorksC[2];
varying vec4 vRoad;
varying vec4 vEdge;
varying vec3 vRoadBase;
varying vec3 vRoadArc;
varying vec2 vRoadPlane;
varying vec3 vRoadPad;
varying vec4 vRoadCutL;
varying vec4 vRoadCutR;
varying vec2 vRoadKind;
varying vec4 vRoadPaint;
// RoadSurface.footprint: metres of texture a pixel covers once the anisotropic filter has done what it can
float roadFootprint(vec2 gx, vec2 gy) {
    float a = length(gx), b = length(gy);
    return max(min(a, b), max(a, b) / ${f(RoadSurface.FOOTPRINT_TAPS)});
}
// Share of [x - fw/2, x + fw/2] inside a line of width w centred on c: a box filter, so a line far off fades to its
// mean cover instead of flickering
float roadLine(float x, float c, float w, float fw) {
    fw = max(fw, 1e-4);
    return (clamp(x + 0.5 * fw - c, -0.5 * w, 0.5 * w) - clamp(x - 0.5 * fw - c, -0.5 * w, 0.5 * w)) / fw;
}
// The integral of a dash pattern (dash d, period p) from 0 to x, for the same box filter along the road
float roadDashSum(float x, float d, float p) { return floor(x / p) * d + min(mod(x, p), d); }
float roadDash(float x, float d, float p, float fw) {
    fw = max(fw, 1e-4);
    return (roadDashSum(x + 0.5 * fw, d, p) - roadDashSum(x - 0.5 * fw, d, p)) / fw;
}`);
        // After LandShade's noise: the roadworks' closed lane (RoadSurface.setWorks). Its weight is 1 inside, from the
        // beacon line out to the edge (in the tapers from the edge in to it), feathered over a ragged edge as the setts
        // are. `into` is metres into the closed half, `edge` metres in from its edge
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <map_pars_fragment>', `#include <map_pars_fragment>
float roadWorksAt(float s, float lat, vec2 xz, out float into, out float edge) {
    float best = 0.0;
    into = 0.0; edge = 99.0;
    for (int i = 0; i < 2; i++) {
        vec4 S = roadWorksS[i], L = roadWorksL[i], C = roadWorksC[i];
        if (S.x >= S.w || distance(xz, C.xy) > C.z) continue;
        float t = clamp(min((s - S.x) / max(S.y - S.x, 0.01), (S.w - s) / max(S.w - S.z, 0.01)), 0.0, 1.0);
        float inner = mix(L.z - 0.35, L.y, t);
        float x = lat * L.x;
        float rag = (landNoise(vec2(s * 1.7, lat * 1.7 + 3.0)) - 0.5) * 0.3 + (landNoise(vec2(s * 6.1, lat * 6.1)) - 0.5) * 0.08;
        float d = min(min(x - inner, L.z + 0.05 - x), min(s - S.x, S.w - s)) + rag;
        float w = smoothstep(-0.12, 0.12, d);
        if (w > best) { best = w; into = x; edge = L.z - x; }
    }
    return best;
}`);
        // After LandShade's noise (it is declared after <common>)
        const P = RoadSurface.PATCH;
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <map_pars_fragment>', `#include <map_pars_fragment>
// RoadSurface.patch: the patch of a cell, or kind < 0. shape = (along, lat, hl, hw), more = (radius, angle, side, tone)
float roadPatch(float cell, float halfW, out vec4 shape, out vec4 more) {
    shape = vec4(0.0); more = vec4(0.0);
    if (landHash(vec2(cell, 7.0)) >= ${f(P.density)}) return -1.0;
    float pick = landHash(vec2(cell, 13.0));
    float side = landHash(vec2(cell, 10.0)) > 0.5 ? 1.0 : -1.0;
    float h9 = landHash(vec2(cell, 9.0)), h11 = landHash(vec2(cell, 11.0)), h14 = landHash(vec2(cell, 14.0));
    float kind, hl, hw, lat;
    if (pick < ${f(P.kinds.track)}) {
        kind = 0.0;
        hl = 2.5 + h9 * 4.5;
        hw = 0.32 + h11 * 0.18;
        lat = side * halfW * 0.5 + (h14 > 0.5 ? 0.85 : -0.85);
    } else if (pick < ${f(P.kinds.track + P.kinds.small)}) {
        kind = 1.0;
        hl = 0.35 + h9 * 0.75;
        hw = 0.3 + h11 * 0.55;
        lat = (h14 * 2.0 - 1.0) * max(0.0, halfW - 0.4 - hw);
    } else {
        kind = 2.0;
        hl = 1.2 + h9 * 1.8;
        hw = 0.7 + h11 * 0.7;
        lat = side * min(halfW - 0.35 - hw, hw + 0.2 + h14 * max(0.0, halfW - 0.55 - 2.0 * hw));
    }
    float radius = (kind > 1.5 ? 0.45 : 0.75) * min(hl, hw);
    float along = hl + 0.6 + landHash(vec2(cell, 8.0)) * (${f(P.cellM)} - 2.0 * hl - 1.2);
    float angle = kind < 0.5 ? 0.0 : (landHash(vec2(cell, 12.0)) - 0.5) * 0.16;
    float tone = (landHash(vec2(cell, 15.0)) < ${f(P.lighter)} ? 1.0 : -1.0) * (${f(P.tone[0])} + landHash(vec2(cell, 16.0)) * ${f(P.tone[1] - P.tone[0])});
    shape = vec4(along, lat, hl, hw);
    more = vec4(radius, angle, side, tone);
    return kind;
}
// RoadSurface.patchDistance: signed metres from the outline, negative inside (further off than reach, without its wobble)
float roadPatchDistance(float kind, vec4 shape, vec4 more, float cell, float at, float lat, float s, float reach) {
    float centre = shape.y + (kind < 0.5 ? (landNoise(vec2(s * 0.05, more.z * 5.0)) - 0.5) * 0.5 : 0.0);
    vec2 d = vec2(at - shape.x, lat - centre);
    float c = cos(more.y), sn = sin(more.y);
    vec2 q = abs(vec2(c * d.x + sn * d.y, -sn * d.x + c * d.y)) - (shape.zw - more.x);
    float box = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - more.x;
    if (abs(box) > reach) return box;
    float wobble = (landNoise(vec2(s * 1.9, lat * 1.9 + cell)) - 0.5) * 2.0 + (landNoise(vec2(s * 5.1, lat * 5.1 + cell * 1.7)) - 0.5) * 0.66;
    return box + wobble * ${f(P.wobbleM)};
}`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <map_fragment>', `
// Metres across. The ribbon is straight between two rows and the road is not: in a hairpin its lines had a corner every
// 4 m. The bend's own place is this far out over the chord (RoadMesh: roadBow)
float roadStretch = vRoadBase.y / vRoadArc.z;
float roadLat = vUv.x + 0.5 * vRoadArc.z * vRoadBase.z * roadStretch * (1.0 - roadStretch);
// Metres along the centre and the heading, divided out of their projective form (RoadMesh: q is the column's share of
// the centre's length), so a line across the road stays straight across a trapezoid quad in a bend
float roadAlong = vRoadArc.x / vRoadArc.z;
float roadTurn = vRoadArc.y / vRoadArc.z;
// Metres along the ride from its start, for noise only (the UV restarts every ${RoadSurface.PERIOD_M} m)
float roadS = roadAlong + vRoadBase.x * ${f(RoadSurface.PERIOD_M)};
float roadHalf = vRoad.x;
float roadSide = roadLat < 0.0 ? -1.0 : 1.0;
float roadDist = length(vViewPosition);
vec2 roadDx = vec2(dFdx(roadLat), dFdx(roadAlong));
vec2 roadDy = vec2(dFdy(roadLat), dFdy(roadAlong));
// Which way along the road goes deeper into a tunnel (1 or -1), for the lane that carries the rain in
// (roadLat is positive on the left of the way roadAlong runs)
float roadInward = dFdx(vRoadTube.y) * roadDx.y + dFdy(vRoadTube.y) * roadDy.y < 0.0 ? -1.0 : 1.0;
vec2 roadDTurn = vec2(dFdx(roadTurn), dFdy(roadTurn));
// Taken here, outside the branches below: a derivative inside a branch the pixels of one quad may not all take is undefined
vec2 gxA = dFdx(vRoadPlane), gyA = dFdy(vRoadPlane);
float roadFwLat = abs(roadDx.x) + abs(roadDy.x);
float roadFwAlong = abs(roadDx.y) + abs(roadDy.y);
// Detail that fades with distance: the normal, the cracks' relief
float roadNear = 1.0 - smoothstep(18.0, 140.0, roadDist);

// The setts' weight (RoadMesh.feather): 0 asphalt, 1 setts, between them over FEATHER_M where the surface changes, so
// the change is a blend and never a line across the road. Each surface is read only where it has weight
float roadSett = clamp(vRoad.y, 0.0, 1.0);
vec4 roadAS = vec4(0.0), roadNS = vec4(0.5, 0.5, 1.0, 0.0), roadAA = vec4(0.0), roadNA = vec4(0.5, 0.5, 1.0, 0.0);
float roadFineS = 0.0, roadFineA = 0.0;
if (roadSett > 0.001) {
    // Each 1.6 m arc takes the metres along of its own middle (RoadSurface.settAlong), so the setts keep their size on
    // the inside of a bend; the gradients follow it, without the step at the joint between two arcs
    float settBand = floor(roadLat / ${f(RoadSurface.SETTS_M)});
    float settMid = (settBand + 0.5) * ${f(RoadSurface.SETTS_M)};
    float settT = roadAlong - settMid * roadTurn;
    vec2 uvS = vec2(roadLat, settT) / ${f(RoadSurface.SETTS_M)};
    vec2 gxS = vec2(roadDx.x, roadDx.y - settMid * roadDTurn.x);
    vec2 gyS = vec2(roadDy.x, roadDy.y - settMid * roadDTurn.y);
    roadAS = textureGrad(roadSettMap, uvS, gxS / ${f(RoadSurface.SETTS_M)}, gyS / ${f(RoadSurface.SETTS_M)});
    roadNS = textureGrad(roadSettNormal, uvS, gxS / ${f(RoadSurface.SETTS_M)}, gyS / ${f(RoadSurface.SETTS_M)});
    // Each sett toned again in each copy of the tile, so no two copies match. The copy is that of the sett's own row
    // (the arc through it, up to the tile's edge), not the pixel's, so a sett across the tile's edge keeps one tone
    float settU = (fract(uvS.x) - 0.5) * ${f(RoadSurface.SETTS_M)};
    float settSag = ${f(RoadSurface.SETT_RADIUS_M)} - sqrt(${f(RoadSurface.SETT_RADIUS_M * RoadSurface.SETT_RADIUS_M)} - settU * settU);
    float settCopy = floor((settT + settSag) / ${f(RoadSurface.SETTS_M)}) + vRoadBase.x * ${f(RoadSurface.PERIOD_M / RoadSurface.SETTS_M)};
    float again = landHash(vec2(roadNS.a * 251.0, settBand * 17.0 + settCopy * 3.0));
    // By the patch a pixel covers: the relief goes flat first (its light aliases soonest), then once a pixel spans
    // about half a sett the colour and roughness are the means, before the joints can beat against the pixels (moire)
    roadFineS = roadFootprint(gxS, gyS);
    float settFade = smoothstep(0.02, 0.06, roadFineS);
    roadAS.rgb *= mix(1.0, 0.86 + 0.28 * again, step(0.004, roadNS.a) * (1.0 - settFade));
    roadAS = mix(roadAS, vec4(roadSettMean, roadSettRough), settFade);
    roadNS.xyz = mix(roadNS.xyz, vec3(0.5, 0.5, 1.0), smoothstep(0.006, 0.03, roadFineS));
}
if (roadSett < 0.999) {
    // The grain has no direction: it is laid on the ground plane, so it keeps its size round any bend
    vec2 uvA = vRoadPlane / ${f(RoadSurface.ASPHALT_M)};
    // A second, larger copy (72 m / 13), turned square to the first, breaks the 1.5 m repeat; it only modulates the first
    vec2 uvB = vec2(-vRoadPlane.y, vRoadPlane.x) / ${f(RoadSurface.PERIOD_M / 13)} + vec2(0.37, 0.0);
    roadAA = textureGrad(map, uvA, gxA / ${f(RoadSurface.ASPHALT_M)}, gyA / ${f(RoadSurface.ASPHALT_M)});
    roadNA = textureGrad(normalMap, uvA, gxA / ${f(RoadSurface.ASPHALT_M)}, gyA / ${f(RoadSurface.ASPHALT_M)});
    vec4 roadB = textureGrad(map, uvB, vec2(-gxA.y, gxA.x) / ${f(RoadSurface.PERIOD_M / 13)}, vec2(-gyA.y, gyA.x) / ${f(RoadSurface.PERIOD_M / 13)});
    roadAA.rgb *= mix(1.0, roadB.g / max(roadAsphaltMean.g, 0.01), 0.35);
    // The aggregate is read only close to: past about 8 mm a pixel it is the mean, and its relief goes sooner
    roadFineA = roadFootprint(gxA, gyA);
    float grainFade = smoothstep(0.004, 0.016, roadFineA);
    roadAA.rgb = mix(roadAA.rgb, roadAsphaltMean * (roadB.g / max(roadAsphaltMean.g, 0.01) * 0.35 + 0.65), grainFade * 0.7);
    roadAA.a = mix(roadAA.a, roadAsphaltRough, grainFade);
    roadNA.xyz = mix(roadNA.xyz, vec3(0.5, 0.5, 1.0), max(grainFade, smoothstep(4.0, 30.0, roadDist)));
}
vec4 roadA = mix(roadAA, roadAS, roadSett);
vec4 roadN = mix(roadNA, roadNS, roadSett);
float roadFine = mix(roadFineA, roadFineS, roadSett);
vec3 roadAlbedo = roadA.rgb;
float roadRough = roadA.a;
// A town's old lane (WorldSurfaces.STREETS): two tracks of smooth granite slabs down its middle, for the wheels of carts,
// and a course of long setts on each side of the pair
float roadSlabs = clamp(vRoad.y - 1.0, 0.0, 1.0);
if (roadSlabs > 0.001) {
    float slabOff = abs(abs(roadLat) - ${f(RoadSurface.SLAB.at)}) - ${f(RoadSurface.SLAB.half)};
    float slabFp = max(roadFwLat, 0.004);
    float slabIn = 1.0 - smoothstep(-slabFp, slabFp, slabOff);
    float slabN = roadAlong / ${f(RoadSurface.SLAB.long)} + (roadLat > 0.0 ? 0.4 : 0.0);
    float slabCell = fract(slabN) * ${f(RoadSurface.SLAB.long)};
    float slabEnd = min(slabCell, ${f(RoadSurface.SLAB.long)} - slabCell);
    float slabJoint = max(1.0 - smoothstep(0.004, 0.012 + roadFwAlong, slabEnd), 1.0 - smoothstep(0.004, 0.012 + roadFwLat, -slabOff)) * (1.0 - smoothstep(0.03, 0.12, max(roadFwLat, roadFwAlong)));
    float slabTone = 0.9 + 0.2 * landHash(vec2(floor(slabN) + vRoadBase.x * ${f(RoadSurface.PERIOD_M / RoadSurface.SLAB.long)}, roadLat > 0.0 ? 11.0 : 29.0));
    vec3 slabRgb = roadSettMean * ${f(RoadSurface.SLAB.pale)} * slabTone * (0.84 + 0.2 * landNoise(vec2(roadS * 1.3, roadLat * 2.0)) + 0.14 * landNoise(vec2(roadS * 31.0, roadLat * 37.0))) * (1.0 - 0.45 * slabJoint);
    float slabK = slabIn * roadSlabs;
    roadAlbedo = mix(roadAlbedo, slabRgb, slabK);
    roadRough = mix(roadRough, 0.62, slabK);
    roadN.xyz = mix(roadN.xyz, vec3(0.5, 0.5, 1.0), slabK);
}

// Tone across the road and along it: broad patches of older and newer surface, and the lanes' centres darker with drips
float roadBroad = landNoise(vec2(roadS * 0.021, roadLat * 0.09 + 3.0)) * 0.6 + landNoise(vLandPos.xz * 0.11) * 0.4;
roadAlbedo *= (0.82 + 0.22 * roadBroad) * mix(0.92, 0.95, roadSett);

// Wheel tracks, two to a lane: polished smoother, darker on asphalt. Their polish shows only where the road faces the eye:
// seen edge-on its sheen is the sky's reflection near full strength (Fresnel) and draws bright stripes along the road
float roadLane = roadSide * roadHalf * 0.5;
float roadWobble = (landNoise(vec2(roadS * 0.05, roadSide * 5.0)) - 0.5) * 0.5;
float roadTrack = 0.0;
for (int k = 0; k < 2; k++) {
    float c = roadLane + (float(k) * 2.0 - 1.0) * 0.85 + roadWobble;
    float d = (roadLat - c) / 0.32;
    roadTrack += exp(-d * d);
}
roadTrack = min(1.0, roadTrack) * step(abs(roadLat), roadHalf);
roadAlbedo *= 1.0 - roadTrack * mix(0.12, -0.03, roadSett);
// (under a tunnel's lamps the polish of the wheel tracks shone as if both lanes were wet)
roadRough -= roadTrack * mix(0.2, 0.03, smoothstep(-2.0, 6.0, vRoadTube.y)) * smoothstep(0.12, 0.5, abs(dot(normalize(vNormal), normalize(vViewPosition))));

// Repairs on asphalt: a patch in some cells (RoadSurface.patch, patchShade), and sealed cracks. The patch's edge and
// seam are filtered by the footprint of a pixel in the road's own metres, and its contrast falls with it
float roadPatchFp = roadFootprint(roadDx, roadDy);
vec3 roadBare = roadAlbedo;
float roadBareRough = roadRough;
if (roadSett < 0.999) {
    float cell = floor(roadAlong / ${f(P.cellM)}) + vRoadBase.x * ${f(RoadSurface.PERIOD_M / P.cellM)};
    vec4 shape, more;
    float kind = roadPatch(cell, roadHalf, shape, more);
    float aa = max(0.012, roadPatchFp);
    // Noise is most of this shader's work, so it is read only where its result can show: here within reach of the
    // patch (its edge wanders ${f(P.wobbleM * 1.33)} m at the most, and its seam is ${f(P.seamM * 1.7)} m wide at the most)
    float patchReach = aa + ${f(P.wobbleM * 1.33 + P.seamM + 0.01)};
    float patchAt = mod(roadAlong, ${f(P.cellM)});
    if (kind >= 0.0 && abs(patchAt - shape.x) < shape.z + shape.w + patchReach) {
        float d = roadPatchDistance(kind, shape, more, cell, patchAt, roadLat, roadS, patchReach);
        float cover = 1.0 - smoothstep(-aa, aa, d);
        float keep = mix(1.0, ${f(P.farKeep)}, smoothstep(${f(P.far[0])}, ${f(P.far[1])}, roadPatchFp));
        float fill = cover > 0.0 ? more.w * (1.0 + ${f(P.mottle * 2)} * (landNoise(vec2(roadS * 2.3, roadLat * 2.3 + cell)) - 0.5)) : 0.0;
        // Newer binder: the chips a little less proud, so the grain a little nearer its mean
        roadAlbedo = mix(roadAlbedo, roadAsphaltMean * (0.82 + 0.22 * roadBroad) * 0.92, ${f(P.smooth)} * cover * keep);
        roadAlbedo *= 1.0 + fill * cover * keep;
        roadRough += cover * keep * (more.w < 0.0 ? -0.04 : 0.03);
        // The seam, sealed with bitumen over the cut: uneven in width and missing in places
        if (abs(d) < aa + ${f(P.seamM)}) {
            float w = ${f(P.seamM)} * (0.3 + 1.4 * landNoise(vec2(roadS * 4.3, roadLat * 4.3 + 5.0)));
            float seam = roadLine(d, 0.0, w, 2.0 * aa) * smoothstep(0.3, 0.55, landNoise(vec2(roadS * 1.1, roadLat * 1.1 + 11.0))) * (0.55 + 0.45 * landNoise(vec2(roadS * 7.3, roadLat * 7.3 + 3.0)));
            roadAlbedo *= 1.0 - ${f(P.seamDark)} * seam * keep;
            roadRough -= seam * keep * 0.2;
        }
    }
    // Transverse cracks, one in some 8 m cells: a jagged run part way across the road; a longitudinal joint along some stretches
    float crackCell = floor(roadAlong / 8.0) + vRoadBase.x * 9.0;
    float crackPick = landHash(vec2(crackCell, 21.0));
    float crack = 0.0;
    if (crackPick <= 0.3) {
        float crackFrom = (landHash(vec2(crackCell, 23.0)) * 2.0 - 1.0) * roadHalf;
        float crackLen = 1.2 + landHash(vec2(crackCell, 24.0)) * 3.5;
        float crackAt = mod(roadAlong, 8.0) - 1.0 - landHash(vec2(crackCell, 22.0)) * 6.0 - 0.3 * (landNoise(vec2(roadLat * 1.1, crackCell)) - 0.5) - 0.07 * (landNoise(vec2(roadLat * 7.0, crackCell + 3.0)) - 0.5);
        float crackSpan = smoothstep(0.0, 0.3, roadLat - crackFrom) * smoothstep(0.0, 0.3, crackFrom + crackLen - roadLat);
        crack = roadLine(crackAt, 0.0, 0.012 + 0.012 * crackPick, roadFwAlong) * crackSpan * step(abs(roadLat), roadHalf - 0.1);
    }
    // The longitudinal joint is one line where the two paving lanes met, a little off the centre to one side for the
    // whole stretch (it was mirrored by the side, and drew a pair of dark lines down the road), sealed and worn: a
    // tone, not a crack
    float joint = 0.0;
    if (abs(roadLat) < 0.24 + 0.5 * roadFwLat) {
        float jointAt = (landHash(vec2(floor(roadS / 240.0), 5.0)) > 0.5 ? 0.12 : -0.12) + (landNoise(vec2(roadS * 0.4, 1.0)) - 0.5) * 0.18;
        joint = roadLine(roadLat, jointAt, 0.03, roadFwLat) * smoothstep(0.55, 0.62, landNoise(vec2(roadS * 0.012, 4.0))) * (0.5 + 0.5 * landNoise(vec2(roadS * 2.1, 9.0)));
    }
    roadAlbedo *= 1.0 - 0.18 * joint;
    roadAlbedo = mix(roadAlbedo, vec3(0.025), crack * 0.85);
    roadRough -= crack * 0.45;
}
roadAlbedo = mix(roadAlbedo, roadBare, roadSett);
roadRough = mix(roadRough, roadBareRough, roadSett);

// A worn lane and a gravel track (js/world/surfaces.js; the roadKind attribute, their shares blended between rows).
// The worn lane: old asphalt gone pale and grey, darker patches over it, its edges crumbled to grit
// A way to a building (js/world/access.js) carries roadKind.x -1: its edge is soft and its ruts are its width's
float roadWay = step(vRoadKind.x, -0.5);
// (and a mountain bike trail -2: one band of bare trodden earth, TrailWorks)
float roadSingle = step(vRoadKind.x, -1.5);
float roadWornK = max(vRoadKind.x, 0.0), roadGravelK = min(vRoadKind.y, 1.0);
// (a trail's corner has a rut in it: how deep, 0 to 1, and how far across from its middle, wandering a little)
float roadDug = clamp(-2.0 - vRoadKind.x, 0.0, 1.0);
float roadDugAt = roadLat - (vRoadKind.y - 3.0) - (landNoise(vec2(roadS * 0.45, 31.0)) - 0.5) * 0.14;
float roadDugW = 0.13 + 0.05 * landNoise(vec2(roadS * 0.9, 37.0));
float roadDugK = roadDug * exp(-pow(abs(roadDugAt) / roadDugW, 4.0));
float roadLipK = roadDug * exp(-pow((abs(roadDugAt) - roadDugW - 0.13) / 0.09, 2.0));
if (roadWornK > 0.0) {
    float wornPatch = smoothstep(0.6, 0.64, landNoise(vec2(roadS * 0.22 + 5.0, roadLat * 0.7)) + (landNoise(vec2(roadS * 3.1, roadLat * 3.1)) - 0.5) * 0.05);
    vec3 wornTone = mix(roadAlbedo * 1.08 + roadGravel * 0.04, roadAlbedo * 0.72, wornPatch);
    float crumble = smoothstep(roadHalf - 0.4, roadHalf - 0.02, abs(roadLat) + (landNoise(vec2(roadS * 2.3, roadSide * 5.0)) - 0.5) * 0.35);
    wornTone = mix(wornTone, roadGravel * (0.78 + 0.4 * landNoise(vec2(roadS * 9.0, roadLat * 9.0))), crumble * step(abs(roadLat), roadHalf));
    roadAlbedo = mix(roadAlbedo, wornTone, roadWornK);
    roadRough = mix(roadRough, mix(mix(0.88, 0.8, wornPatch), 0.97, crumble), roadWornK);
}
// The gravel track: loose stone, two packed wheel ruts, grass along its middle and its edges
if (roadGravelK > 0.0) {
    float grain = landNoise(vec2(roadS * 6.0, roadLat * 6.0)) * 0.6 + landNoise(vec2(roadS * 23.0, roadLat * 23.0)) * 0.4;
    vec3 stone = roadGravel * (0.6 + 0.4 * grain);
    float rutAt = roadHalf * 0.48 + (landNoise(vec2(roadS * 0.07, 3.0)) - 0.5) * 0.25;
    float rutD = (abs(roadLat) - rutAt) / 0.24;
    // (a way's ruts are a wheel's width at its own track, deeper in tone; a footpath's one worn line down its middle)
    // (each wheel's rut wanders on its own across the way and widens and narrows, so the pair is never parallel for long)
    float wayWander = (landNoise(vec2(roadS * 0.06, roadSide * 7.0 + 3.0)) - 0.5) * roadHalf * 0.32 + (landNoise(vec2(roadS * 0.31, roadSide * 3.0)) - 0.5) * 0.12;
    float wayRutW = roadHalf * 0.16 * (0.65 + 0.7 * landNoise(vec2(roadS * 0.23, roadSide * 9.0 + 1.0)));
    float wayRutD = roadHalf < 0.9 ? (abs(roadLat) - wayWander * 0.5) / max(roadHalf * 0.45, 0.1) : (abs(roadLat) - roadHalf * 0.55 - wayWander) / max(wayRutW, 0.08);
    wayRutD = mix(wayRutD, (abs(roadLat) - wayWander * 0.5) / max(roadHalf * 0.85, 0.1), roadSingle);
    rutD = mix(rutD, wayRutD, roadWay);
    // (and broken along their length, each wheel's on its own, so the pair does not read as rails)
    float wayRutK = smoothstep(0.2, 0.65, landNoise(vec2(roadS * 0.18, roadSide * 5.0 + 11.0)) * 0.75 + landNoise(vec2(roadS * 1.1, roadLat * 2.0)) * 0.25);
    wayRutK = max(wayRutK, roadSingle * (0.75 + 0.25 * grain));
    float rut = exp(-rutD * rutD) * mix(1.0, wayRutK, roadWay);
    float tuftG = landNoise(vec2(roadS * 2.7, roadLat * 2.7)) * 0.7 + landNoise(vec2(roadS * 9.0, roadLat * 9.0)) * 0.3;
    float middle = 1.0 - smoothstep(0.12, 0.38, abs(roadLat) + (tuftG - 0.5) * 0.3);
    float rim = smoothstep(roadHalf - 0.4, roadHalf - 0.05, abs(roadLat) + (tuftG - 0.5) * 0.3);
    // (a farm track's crown is grass in long patches and its sides are grown over in places; a footpath has neither)
    float wayPatch = landNoise(vec2(roadS * 0.12, 21.0)) * 0.7 + landNoise(vec2(roadS * 0.5, roadLat * 0.5 + 4.0)) * 0.3;
    float wayMiddle = (1.0 - smoothstep(roadHalf * 0.18, roadHalf * 0.42, abs(roadLat) + (tuftG - 0.5) * 0.35)) * smoothstep(0.3, 0.55, wayPatch) * step(0.9, roadHalf) * (1.0 - roadSingle);
    float wayRim = smoothstep(roadHalf * (0.55 + 0.25 * wayPatch), roadHalf * 0.98, abs(roadLat) + (tuftG - 0.5) * 0.4);
    middle = mix(middle, wayMiddle, roadWay);
    rim = mix(rim, wayRim, roadWay);
    float grass = max(middle, rim) * smoothstep(0.25, 0.55, tuftG + 0.15) * (1.0 - rut);
    // (and its stone in blotches of a few metres, darker and lighter, so no band of it runs on pale and even)
    stone *= mix(1.0, 0.7 + 0.5 * landNoise(vec2(roadS * 0.35, roadLat * 0.9 + 8.0)), roadWay);
    vec3 track = mix(stone, stone * mix(0.78, 0.55, roadWay), rut * 0.75);
    track = mix(track, roadGrass * (0.75 + 0.5 * tuftG), grass);
    track *= mix(vec3(1.0), vec3(1.16, 1.0, 0.82) * (0.8 + 0.4 * tuftG), roadSingle);
    // (the rut: damp earth packed smooth by tyres, its knobs' marks across it, crumbs thrown up pale on either lip)
    float knobs = 0.5 + 0.5 * sin((roadS + abs(roadDugAt) * 0.6) * 6.2832 / 0.07);
    knobs = mix(0.5, knobs, 1.0 - smoothstep(0.01, 0.035, roadFwAlong));
    track = mix(track, roadGravel * vec3(1.1, 0.9, 0.7) * (0.3 + 0.07 * knobs + 0.06 * grain), roadDugK * 0.92);
    track = mix(track, roadGravel * vec3(1.16, 1.0, 0.82) * (0.8 + 0.45 * grain), roadLipK * (0.45 + 0.4 * tuftG));
    roadAlbedo = mix(roadAlbedo, track, roadGravelK);
    roadRough = mix(roadRough, mix(0.97, 0.88, rut), roadGravelK);
}

// The roadworks' closed lane: the old surface milled off in fine grooves along the road (lighter and rougher, the grooves
// fading to their mean once a pixel spans them), patches of fresh dark asphalt, and a strip of grey gravel at its edge
float roadInto, roadEdge;
float roadWorks = roadWorksAt(roadS, roadLat, vLandPos.xz, roadInto, roadEdge);
if (roadWorks > 0.0) {
    float groove = 0.5 + 0.5 * sin(roadLat * 6.2832 / 0.06);
    float grooveFade = 1.0 - smoothstep(0.006, 0.02, roadFwLat);
    vec3 milled = roadAsphaltMean * (1.35 + 0.25 * (groove - 0.5) * grooveFade) * (0.9 + 0.2 * landNoise(vec2(roadS * 0.8, roadLat * 0.8)));
    // (a length saw-cut out and filled, 4 to 9 m in every 12, its edges straight: a patch with a wandering edge read as a
    // strip of blue water on the lane)
    float cutCell = floor(roadS / 12.0), cutAt = roadS - cutCell * 12.0, cutFrom = 0.8 + landHash(vec2(cutCell, 31.0)) * 2.0, cutLong = 4.0 + landHash(vec2(cutCell, 37.0)) * 5.0;
    float cutIn = 0.55 + landHash(vec2(cutCell, 41.0)) * 0.5, cutWide = 1.3 + landHash(vec2(cutCell, 43.0)) * 0.9;
    float cutD = min(min(cutAt - cutFrom, cutFrom + cutLong - cutAt), min(roadInto - cutIn, cutIn + cutWide - roadInto));
    float roadFresh = step(0.45, landHash(vec2(cutCell, 29.0))) * smoothstep(-0.02, 0.02 + roadFwLat, cutD);
    vec3 repair = mix(milled, roadAsphaltMean * (0.5 + 0.12 * landNoise(vec2(roadS * 7.0, roadLat * 7.0))), roadFresh);
    float roadGrit = smoothstep(0.75, 0.6, roadEdge + (landNoise(vec2(roadS * 3.0, 17.0)) - 0.5) * 0.2);
    repair = mix(repair, roadGravel * (0.8 + 0.4 * landNoise(vec2(roadS * 9.0, roadLat * 9.0))), roadGrit);
    roadAlbedo = mix(roadAlbedo, repair, roadWorks);
    roadRough = mix(roadRough, mix(mix(0.92, 0.86, roadFresh), 0.97, roadGrit), roadWorks);
}

// Markings: white, worn through where the surface is low, with a slightly uneven edge
float roadPaintCover = 0.0;
if (roadSett < 0.999) {
    float edgeKind = floor((roadSide < 0.0 ? vEdge.x : vEdge.y) + 0.5);
    // (setDivert: the ride's metres are read within reach of the corner alone, as a side road counts its own)
    float divertNear = step(roadDivertS.x, roadDivertS.y) * step(distance(vLandPos.xz, roadDivertC.xy), 90.0);
    float divert = divertNear * step(roadDivertS.x, roadS) * step(roadS, roadDivertS.y);
    if (divert > 0.5) edgeKind = 1.0;
    float lineC = roadSide * (roadHalf - ${f(m.edge.insetM)});
    float uneven = min(abs(roadLat - lineC), abs(roadLat)) < ${f(m.lineWidthM / 2 + 0.012)} + 0.5 * roadFwLat ? (landNoise(vec2(roadS * 3.0, roadSide * 9.0)) - 0.5) * 0.02 : 0.0;
    float across = roadLine(roadLat + uneven, lineC, ${f(m.lineWidthM)}, roadFwLat);
    // A broken edge line is spaced along the edge itself (its metres are 1 - lineC * curvature of the centre's)
    float edgeLine = edgeKind > 1.5 ? across * roadDash(roadS - lineC * roadTurn, ${f(m.mouth.dashM)}, ${f(m.mouth.dashM + m.mouth.gapM)}, roadFwAlong) : edgeKind > 0.5 ? across : 0.0;
    // The ride's edge line is left out where a side road's carriageway crosses its edge (vRoadCutL, R: x to z, the
    // metres along it covers there, WorldEnvironment.mouthCut): the side road's give-way line lies at the edge there,
    // and the edge line ends square at either side of the mouth
    vec4 lineCut = roadSide < 0.0 ? vRoadCutL : vRoadCutR;
    edgeLine *= 1.0 - (1.0 - divert) * step(edgeKind, 2.5) * step(lineCut.x, lineCut.z - 0.001) * step(lineCut.x - ${f(m.giveWay.widthM)}, roadAlong) * step(roadAlong, lineCut.z + ${f(m.giveWay.widthM)});
    float centreKind = floor(vRoad.z + 0.5);
    if (divert > 0.5) centreKind = 3.0;
    float centreAcross = roadLine(roadLat + uneven, 0.0, ${f(m.lineWidthM)}, roadFwLat);
    float centre = centreKind > 2.5 ? centreAcross
        : centreKind > 1.5 ? centreAcross * roadDash(roadAlong, ${f(m.warning.dashM)}, ${f(m.warning.dashM + m.warning.gapM)}, roadFwAlong)
        : centreKind > 0.5 ? centreAcross * roadDash(roadAlong, ${f(m.broken.dashM)}, ${f(m.broken.dashM + m.broken.gapM)}, roadFwAlong) : 0.0;
    // A side road's lines stop inside a road with the right of way over it, and its give-way line crosses its mouth
    // there, on a road that is marked (RoadMesh.nearRibbon roadPaintCut: x and y the metres along before and after which
    // it lies in that road's carriageway, z and w how far along the side road a metre square to that road's edge runs
    // there, 0 at an end that meets no such road). The give-way line lies along that road's edge: its set back and its
    // width are square to the edge and its dashes are spaced along it, so a side road that leaves at a shallow angle has
    // one line along the edge, not long smears. The side road's own lines stop clearM short of it
    float gwHasA = step(0.5, vRoadPaint.z), gwHasB = step(0.5, vRoadPaint.w);
    float gwA = max(vRoadPaint.z, 1.0), gwB = max(vRoadPaint.w, 1.0);
    float paintFrom = vRoadPaint.x + gwHasA * ${f(m.giveWay.backM + m.giveWay.widthM + m.giveWay.clearM)} * gwA;
    float paintTo = vRoadPaint.y - gwHasB * ${f(m.giveWay.backM + m.giveWay.widthM + m.giveWay.clearM)} * gwB;
    float paintOn = step(paintFrom, roadAlong) * step(roadAlong, paintTo);
    float giveWay = 0.0;
    giveWay = max(giveWay, gwHasA * roadLine(roadAlong, vRoadPaint.x + ${f(m.giveWay.backM + m.giveWay.widthM / 2)} * gwA, ${f(m.giveWay.widthM)} * gwA, roadFwAlong)
        * roadDash((roadLat + roadHalf) * gwA, ${f(m.giveWay.dashM)}, ${f(m.giveWay.dashM + m.giveWay.gapM)}, roadFwLat * gwA));
    giveWay = max(giveWay, gwHasB * roadLine(roadAlong, vRoadPaint.y - ${f(m.giveWay.backM + m.giveWay.widthM / 2)} * gwB, ${f(m.giveWay.widthM)} * gwB, roadFwAlong)
        * roadDash((roadLat + roadHalf) * gwB, ${f(m.giveWay.dashM)}, ${f(m.giveWay.dashM + m.giveWay.gapM)}, roadFwLat * gwB));
    float marked = step(0.5, max(floor(vEdge.x + 0.5), max(floor(vEdge.y + 0.5), centreKind)));
    giveWay *= marked * (1.0 - smoothstep(roadHalf - ${f(m.edge.insetM)}, roadHalf - ${f(m.edge.insetM)} + roadFwLat, abs(roadLat)));
    float divertBare = divertNear * (1.0 - divert) * step(distance(vLandPos.xz, roadDivertC.xy), roadDivertC.z);
    giveWay *= 1.0 - divertBare;
    paintOn *= 1.0 - divertBare;
    roadPaintCover = max(max(edgeLine, centre) * paintOn, giveWay) * (1.0 - roadSett) * (1.0 - roadWorks) * (1.0 - roadGravelK);
    if (roadPaintCover > 0.0) {
        float wear = smoothstep(0.15, 0.55, landNoise(vec2(roadS * 1.7, roadLat * 6.0)) * 0.55 + roadN.a * 0.7);
        roadPaintCover *= mix(0.45, 0.95, wear);
        roadAlbedo = mix(roadAlbedo, mix(roadPaint, roadTemporary, divert) * (0.92 + 0.08 * roadN.a), roadPaintCover);
        roadRough = mix(roadRough, 0.55, roadPaintCover);
    }
}

// Rain (RoadSurface.WET): water darkens the surface and a film of it smooths it to a sheen, first in the wheel tracks
// and the low places, then everywhere; paint darkens less, as its beads stand proud. Under the roof of a tunnel or a
// gallery the road is dry a few metres in (vRoadTube.y, metres in from the portal) but for what the tyres carry in, which
// breaks up and dries out along the wheel tracks of the lane that goes in, the right-hand one
float roadWater = 0.0;
if (roadWet > 0.0) {
    float pool = smoothstep(0.45, 0.8, landNoise(vec2(roadS * 0.09, roadLat * 0.35 + 7.0)) * 0.7 + roadTrack * 0.5);
    float roadDry = smoothstep(${f(W.dryM[0])}, ${f(W.dryM[1])}, vRoadTube.y + (landNoise(vec2(roadS * 0.6, roadLat * 0.9)) - 0.5) * 3.0);
    float carried = exp(-max(vRoadTube.y, 0.0) / ${f(W.carryM)});
    carried *= roadTrack * step(roadLat * roadInward, 0.0) * smoothstep(0.75 - carried, 1.15 - carried, landNoise(vec2(roadS * 0.35, roadLat * 2.5 + 11.0)) * 0.5 + 0.35);
    roadWater = roadWet * mix(mix(1.0 - ${f(W.pool)}, 1.0, pool), carried, roadDry);
    roadAlbedo *= mix(1.0, mix(mix(${f(W.asphalt)}, ${f(W.setts)}, roadSett), 0.8, roadPaintCover), roadWater);
    roadRough = mix(roadRough, mix(${f(W.rough)}, ${f(W.settRough)}, roadSett), roadWater);
}

// The edge of the carriageway: ragged, a lighter worn strip, then gravel, then grass thinning out over the ground.
// Where a junction's paving lies beside the road (vEdge.z, w) or the road is on a bridge or in a tunnel (vRoad.w), the
// verge is not drawn or is hard
float roadMouth = roadSide < 0.0 ? vEdge.z : vEdge.w;
// Where a side road crosses the verge (vRoadCutL, R: the metres along it covers at the carriageway's edge, x to z, and
// at the verge's outer edge, y to w) the verge is not drawn and the edge is not ragged: the side road's surface drawn
// under it meets the carriageway, and between the two lines the cut runs as a mitre from the side road's carriageway
// to its verge's outer edge, so the two verges' gravel meets at the corner
vec4 roadCut = roadSide < 0.0 ? vRoadCutL : vRoadCutR;
float roadCutT = clamp((abs(roadLat) - roadHalf) / ${f(RoadSurface.VERGE_M)}, 0.0, 1.0);
float roadCutLo = mix(roadCut.x, roadCut.y, roadCutT), roadCutHi = mix(roadCut.z, roadCut.w, roadCutT);
float roadCutFw = max(roadFwAlong, 0.001);
float roadCutIn = step(roadCutLo, roadCutHi - 0.001) * smoothstep(roadCutLo - roadCutFw, roadCutLo + roadCutFw, roadAlong) * (1.0 - smoothstep(roadCutHi - roadCutFw, roadCutHi + roadCutFw, roadAlong));
roadMouth = max(roadMouth, roadCutIn);
// (more than a metre inside the edge the rag, 0.35 m at the most, changes nothing)
float roadRag = abs(roadLat) < roadHalf - 1.0 ? 0.0 : ((landNoise(vec2(roadS * 1.3, roadSide * 13.0)) - 0.5) * mix(0.22, 0.5, roadWay) + (landNoise(vec2(roadS * 7.0, roadSide * 7.0)) - 0.5) * mix(0.08, 0.2, roadWay)) * (1.0 - roadCutIn);
float roadOut = abs(roadLat) - roadHalf - roadRag * (1.0 - vRoad.w);
float roadWorn = smoothstep(-0.5, 0.0, roadOut) * (1.0 - step(0.0, roadOut)) * (1.0 - roadWay);
roadAlbedo = mix(roadAlbedo, roadAlbedo * 1.12 + roadGravel * 0.08, roadWorn * (1.0 - roadSett) * 0.7);
// A stopping place (WorldPlaces, the roadPad attribute): the hard standing goes on past the edge by the pad's depth on
// that side, in its surface (RoadSurface.PAD): asphalt new or old, with or without a broken white line along the
// carriageway's edge, loose gravel, or a dirt strip of packed earth with tyre ruts and dark wet patches. The verge's
// gravel and grass start at the pad's outer edge; a loose pad's outer edge is ragged and a dirt strip meets the grass
// with no rim of pale gravel
float roadPadM = roadSide < 0.0 ? vRoadPad.x : vRoadPad.y;
float roadPadDirt = 0.0;
// (the part of the strip past the hard standing: drawn as verge, its grass whole out to the strip's edge)
float roadPadRest = 0.0;
vec3 roadEarth = roadGravel * vec3(0.9, 0.72, 0.5) * 0.78;
if (roadPadM > 0.0) {
    float padKind = floor(vRoadPad.z + 0.02);
    float padHardM = roadPadM * (1.0 - clamp((fract(vRoadPad.z + 0.02) - 0.02) / 0.9, 0.0, 1.0));
    roadPadRest = roadPadM - padHardM;
    float padGravel = step(1.5, padKind) * step(padKind, 2.5);
    roadPadDirt = step(2.5, padKind) * step(padKind, 3.5);
    float padOld = step(4.5, padKind);
    float padLoose = padGravel + roadPadDirt;
    // (the ragged edge comes in with the depth, so the tapers stay inside the strip the physics reads)
    // (out past the hard standing only, never into it: the riders' strip is hard to its depth)
    float padRag = (landNoise(vec2(roadS * 0.8, roadSide * 5.0)) * 0.3 + landNoise(vec2(roadS * 3.7, roadSide * 9.0)) * 0.15) * padLoose * min(1.0, padHardM);
    float padEdgeM = padHardM + padRag;
    float padSoft = 0.015 + 0.3 * padLoose;
    float roadOnPad = smoothstep(-0.015, 0.015, roadOut) * (1.0 - smoothstep(0.0, padSoft, roadOut - padEdgeM)) * step(0.001, padHardM);
    float padGrain = landNoise(vec2(roadS * 6.0, roadLat * 6.0)) * 0.6 + landNoise(vec2(roadS * 23.0, roadLat * 23.0)) * 0.4;
    // (a bay's loose stone is coarser and greyer than the verge's pale gravel, with darker stones in it)
    vec3 padStone = roadGravel * vec3(0.9, 0.9, 0.88) * (0.55 + 0.6 * padGrain) * (1.0 - 0.35 * step(0.7, landNoise(vec2(roadS * 31.0, roadLat * 31.0))));
    // (the stones themselves, as the verge's are read below: noise alone was brown paint beside the road's real grain)
    float padGrit = textureGrad(map, vRoadPlane / ${f(RoadSurface.ASPHALT_M * 4)}, gxA / ${f(RoadSurface.ASPHALT_M * 4)}, gyA / ${f(RoadSurface.ASPHALT_M * 4)}).g * 0.55
        + textureGrad(map, vRoadPlane.yx / ${f(RoadSurface.ASPHALT_M * 8)}, gxA.yx / ${f(RoadSurface.ASPHALT_M * 8)}, gyA.yx / ${f(RoadSurface.ASPHALT_M * 8)}).g * 0.45;
    padGrit = clamp(1.0 + (padGrit / max(roadAsphaltMean.g, 0.01) - 1.0) * 1.8, 0.35, 1.9);
    padStone *= mix(1.0, padGrit, 0.8);
    // Asphalt: the road's own surface a little lighter; old, greyer still, with patches and cracks
    vec3 padTar = roadAlbedo * 0.94 + roadGravel * 0.05;
    float padCellS = floor(roadS / 2.6), padCellL = floor(roadOut / 1.3);
    float padPatch = step(0.62, landHash(vec2(padCellS, padCellL + 31.0))) * smoothstep(0.08, 0.2, fract(roadS / 2.6)) * smoothstep(0.08, 0.2, 1.0 - fract(roadS / 2.6));
    float padCrack = 1.0 - smoothstep(0.0, 0.008 + roadFwLat, abs(landNoise(vec2(roadS * 0.9, roadOut * 1.6 + 7.0)) - 0.5));
    vec3 padAged = mix(padTar, vec3(dot(padTar, vec3(0.333))) * 1.18 + roadGravel * 0.06, 0.55);
    padAged = mix(padAged, padTar * 0.72, padPatch);
    padAged = mix(padAged, padAged * 0.55, padCrack * (1.0 - padPatch) * 0.6);
    padTar = mix(padTar, padAged, padOld);
    // Dirt: earth and fine stone, two wheel ruts along it that hold the wet, dark wet patches, grass in the middle
    float padRutAt = 0.2 + 0.18 * padHardM + (landNoise(vec2(roadS * 0.12, roadSide * 3.0)) - 0.5) * 0.35;
    float padRut = max(1.0 - smoothstep(0.02, 0.32, abs(roadOut - padRutAt)), (1.0 - smoothstep(0.02, 0.32, abs(roadOut - padRutAt - 1.35))) * step(padRutAt + 1.55, padHardM)) * smoothstep(0.25, 0.65, landNoise(vec2(roadS * 0.22, roadOut * 0.4 + 29.0)));
    float padWet = smoothstep(0.6, 0.68, landNoise(vec2(roadS * 0.3, roadOut * 0.6 + 17.0)) + padRut * 0.12);
    float padTuft = smoothstep(0.55, 0.75, landNoise(vec2(roadS * 2.2, roadOut * 2.2 + 5.0))) * (1.0 - padRut) * 0.3;
    vec3 padDirt = mix(roadEarth * (0.8 + 0.4 * padGrain), padStone * vec3(0.95, 0.88, 0.78), 0.35 + 0.5 * smoothstep(0.35, 0.75, landNoise(vec2(roadS * 1.1, roadOut * 1.4)))) * mix(1.0, padGrit, 0.75);
    padDirt = mix(padDirt, roadGrass * (0.7 + 0.4 * padGrain), padTuft);
    padDirt *= 1.0 - 0.2 * padRut;
    padDirt = mix(padDirt, padDirt * 0.66, padWet);
    vec3 padAlbedo = mix(mix(padTar, padStone, padGravel), padDirt, roadPadDirt);
    roadAlbedo = mix(roadAlbedo, padAlbedo, roadOnPad);
    float padRough = mix(mix(roadRough, 0.97, padLoose), 0.55, padWet * roadPadDirt);
    roadRough = mix(roadRough, padRough, roadOnPad);
    // The line: the full kind's, or an old one's faded and broken
    float padLine = roadLine(roadLat, roadSide * (roadHalf + ${f(m.lineWidthM)}), ${f(m.lineWidthM)}, roadFwLat) * roadDash(roadS, ${f(m.mouth.dashM)}, ${f(m.mouth.dashM + m.mouth.gapM)}, roadFwAlong);
    float padLined = step(padKind, 1.5) * 0.8 + step(5.5, padKind) * 0.2 * smoothstep(0.45, 0.6, landNoise(vec2(roadS * 0.35, 3.0))) * (0.5 + 0.5 * landNoise(vec2(roadS * 4.0, roadLat * 9.0)));
    padLine *= padLined * (1.0 - roadSett) * smoothstep(0.6, 1.2, padHardM);
    roadAlbedo = mix(roadAlbedo, roadPaint, padLine);
    roadOut -= padEdgeM;
}
float roadVerge = smoothstep(-0.015, 0.015, roadOut);
float roadAlpha = 1.0;
if (roadVerge > 0.0) {
    float tuft = landNoise(vec2(roadS * 2.7, roadLat * 2.7)) * 0.7 + landNoise(vec2(roadS * 9.0, roadLat * 9.0)) * 0.3;
    // Loose stone, not a pale band: grain and darker stones in the gravel, and the turf comes over it in clumps. Each
    // size of clump goes to its mean before the longest side of a pixel spans half of it (noise has no mipmaps to
    // average it), so nothing crawls as the road runs by
    float vergeFp = max(length(roadDx), length(roadDy));
    vec3 vergeSeen = 1.0 - smoothstep(vec3(0.4), vec3(1.0), vergeFp * vec3(1.6, 6.5, 17.0));
    // The stones: the asphalt's aggregate read four and eight times its size (whole parts of PERIOD_M), whose
    // mipmaps average it far off (the surface's own colour is not read here: on the setts it drew their joints
    // through the gravel)
    float stones = textureGrad(map, vRoadPlane / ${f(RoadSurface.ASPHALT_M * 4)}, gxA / ${f(RoadSurface.ASPHALT_M * 4)}, gyA / ${f(RoadSurface.ASPHALT_M * 4)}).g * 0.6
        + textureGrad(map, vRoadPlane.yx / ${f(RoadSurface.ASPHALT_M * 8)}, gxA.yx / ${f(RoadSurface.ASPHALT_M * 8)}, gyA.yx / ${f(RoadSurface.ASPHALT_M * 8)}).g * 0.4;
    float grit = clamp(1.0 + (stones / max(roadAsphaltMean.g, 0.01) - 1.0) * 1.8, 0.35, 1.9);
    float bald = landNoise(vec2(roadS * 0.45, roadSide * 7.0));
    vec3 gravel = roadGravel * vec3(0.84, 0.79, 0.71) * grit * (0.9 + 0.2 * tuft);
    float clump = 0.5 + (landNoise(vec2(roadS * 1.6, roadLat * 1.6 + 3.0)) - 0.5) * 0.45 * vergeSeen.x + (vergeSeen.y > 0.0 ? (landNoise(vec2(roadS * 6.5, roadLat * 6.5)) - 0.5) * 0.5 * vergeSeen.y : 0.0) + (vergeSeen.z > 0.0 ? (landNoise(vec2(roadS * 17.0 + 5.0, roadLat * 17.0)) - 0.5) * 0.4 * vergeSeen.z : 0.0);
    float turf = roadOut + (clump - 0.5) * 1.1 + (0.5 - bald) * 0.4;
    // (the turf's edge is as hard as the finest clump still seen)
    float vergeSoft = 0.09 + 0.2 * (1.0 - vergeSeen.y);
    // (past a dirt strip the verge is its earth going into the grass)
    gravel = mix(gravel, roadEarth * (0.85 + 0.3 * tuft), roadPadDirt);
    float green = smoothstep(0.3 - vergeSoft, 0.3 + vergeSoft, turf) * (1.0 - vRoad.w);
    vec3 verge = mix(gravel, roadGrass * (0.5 + 0.6 * clump), green);
    roadAlbedo = mix(roadAlbedo, verge, roadVerge);
    roadRough = mix(roadRough, 0.95, roadVerge);
    // (cut, the land itself is the grass from the gravel out: its colour cannot differ)
    float vergeEnd = mix(0.52, 0.34, roadCutout);
    roadAlpha = mix(1.0, 1.0 - max(smoothstep(vergeEnd - vergeSoft, vergeEnd + vergeSoft, turf - roadPadRest), smoothstep(0.85, 1.05, roadOut - roadPadRest)), (1.0 - vRoad.w) * roadVerge);
    roadAlpha *= 1.0 - roadMouth * roadVerge;
    // (a way has no rim of pale gravel: its edge is darker grit and grass that thins out into the land within
    // a third of a metre, which shows through)
    // (in the grit's warm tone, not the road's cool gravel: that drew a blue-grey skirt over the turf)
    roadAlbedo = mix(roadAlbedo, mix(roadGravel * vec3(0.9, 0.78, 0.6) * 0.6, roadGrass * (0.6 + 0.4 * tuft), 0.75), roadWay * roadVerge);
    // (beside a trail: crumbled earth with gaps and small stones in it, then short turf in tufts, thicker outward)
    float edgeFine = landNoise(vec2(roadS * 24.0, roadLat * 24.0)) * 0.6 + landNoise(vec2(roadS * 61.0, roadLat * 61.0)) * 0.4;
    edgeFine = mix(0.5, edgeFine, 1.0 - smoothstep(0.02, 0.08, max(roadFwLat, roadFwAlong)));
    float edgeTurf = smoothstep(0.42, 0.62, tuft * 0.55 + edgeFine * 0.3 + roadOut * 0.55);
    vec3 edgeEarth = roadGravel * vec3(1.1, 0.92, 0.72) * (0.34 + 0.62 * edgeFine + 0.5 * smoothstep(0.72, 0.8, edgeFine));
    vec3 edgeTone = mix(edgeEarth, roadGrass * (0.3 + 1.1 * edgeFine) * (0.8 + 0.4 * tuft), edgeTurf);
    roadAlbedo = mix(roadAlbedo, edgeTone, roadSingle * roadVerge);
    roadAlpha = mix(roadAlpha, 1.0 - smoothstep(-0.15, 0.2, roadOut + (tuft - 0.5) * 0.3), roadWay * (1.0 - roadSingle));
    roadAlpha = mix(roadAlpha, min(roadAlpha, 1.0 - smoothstep(0.1, 0.55, roadOut + (tuft - 0.5) * 0.5 + (edgeFine - 0.5) * 0.3)), roadSingle);
}
// (a way's gravel is the dull grey-brown of a farm track, and far off takes the land's tone more, so it is not a
// bright line across a slope)
roadAlbedo = mix(roadAlbedo, roadAlbedo * vec3(0.9, 0.78, 0.6), roadWay * roadGravelK);
float roadWayFar = roadWay * roadGravelK * smoothstep(30.0, 200.0, length(vViewPosition));
roadAlbedo = mix(roadAlbedo, roadAlbedo * 0.55 + roadGrass * 0.3, roadWayFar);
// (gone into the land by the far end of the ways' reach: a ribbon under a pixel wide drew a bright hairline)
roadAlpha *= 1.0 - 0.45 * roadWayFar - 0.55 * roadWay * roadGravelK * smoothstep(160.0, 300.0, length(vViewPosition));
if (roadCutout > 0.5) {
    // The grain is the ground's own near by; far off it is the pixels', so the edge stays soft and does not crawl
    float cutSeen = 1.0 - smoothstep(0.3, 0.8, max(length(roadDx), length(roadDy)) * 24.0);
    float cutGrain = mix(fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), landNoise(vec2(roadS * 24.0, roadLat * 24.0)), cutSeen);
    if (roadAlpha < 0.08 + 0.84 * cutGrain) discard;
    roadAlpha = 1.0;
}
diffuseColor.rgb *= roadAlbedo;
diffuseColor.a *= roadAlpha;
`);
        // Under a tunnel's or a gallery's roof the sun and the sky are held out by the tube's share and a lit tunnel's
        // lamps light the road (TubeShade.LAMPS_GLSL, the lining's own light): a road in a tube does not take the sky's
        // blue. A gallery's openings let the sun in again, with the pillars' shadows (tubeWindow), a headlight (a spot
        // light) is never held out (TubeShade.splitLights), and the rider's beam by day lights the road in a tube
        // (tubeBeam). vRoadDay: the lamps, the sun the roof holds out, the valley wall's metres across, its bay open
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <common>', `#include <common>
varying vec2 vRoadTube;
varying vec4 vRoadDay;
${TubeShade.LAMPS_GLSL}`);
        shader.fragmentShader = TubeShade.splitLights(shader.fragmentShader);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <aomap_fragment>', `#include <aomap_fragment>
${LandShade.pavedShade('(1.0 - roadVerge)')}
${LandShade.PAVED_SHEEN}
if (vRoadTube.y > -59.0) {
    float tubeShare = vRoadTube.x;
    vec3 tubeLight = vRoadDay.x > 0.001 ? tubeLamps(roadAlong, roadLat, 0.0, vec3(0.0, 0.0, 1.0), vRoadTube.y) * vRoadDay.x : vec3(0.0);
    vec3 tubeAlong = vec3(sin(roadTurn), 0.0, cos(roadTurn));
    float tubeHold = vRoadDay.y;
    float tubeSun = 1.0 - tubeHold * (1.0 - (tubeHold > 0.0 ? tubeWindow(roadAlong, roadLat, 0.0, tubeAlong, vRoadDay.z, vRoadDay.w) : 0.0));
    reflectedLight.directDiffuse = tubeNearDiffuse + (reflectedLight.directDiffuse - tubeNearDiffuse) * tubeSun;
    reflectedLight.directSpecular = tubeNearSpecular + (reflectedLight.directSpecular - tubeNearSpecular) * tubeSun;
    vec3 tubeN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    reflectedLight.directDiffuse += diffuseColor.rgb * tubeBeam(tubeWorldOf(-vViewPosition), tubeN) * tubeHold * (abs(vRoadDay.z) > 0.5 ? mix(${f(TubeShade.BEAM.gallery)}, 1.0, vRoadDay.x) : 1.0);
    // (in a gallery the sky comes in sideways, grey, and the road mirrors the roof, not the sky: tubeGalleryFill; the
    // road's own sky light is a dark asphalt's, so it takes 2.6 times the fill to read as the walkway beside it does)
    bool tubeGallery = abs(vRoadDay.z) > 0.5;
    // (under the roof from its first metres what light there is comes off the walls and the land in front, grey: the open
    // sky's own blue lay on the road there, navy between grey walls)
    float tubeRoofed = max(tubeHold, smoothstep(-2.0, 3.0, vRoadTube.y));
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, vec3(dot(reflectedLight.indirectSpecular, vec3(0.2126, 0.7152, 0.0722))), tubeRoofed);
    reflectedLight.indirectDiffuse = (tubeGallery ? tubeGalleryFill(reflectedLight.indirectDiffuse, tubeShare, tubeHold, 1.0, roadLat / vRoadDay.z, vRoadDay.x) * mix(1.0, 2.6, tubeHold * (1.0 - 0.5 * vRoadDay.x)) : tubeDayLeft(mix(reflectedLight.indirectDiffuse, vec3(dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722))), tubeRoofed), tubeShare) * mix(1.0, 2.6, tubeJoint(tubeHold, tubeShare))) + diffuseColor.rgb * tubeLight;
    // (the sky's sheen held out by the roof, as the sun is: a dark tunnel's paint does not shine blue)
    tubeShare = max(tubeShare, (tubeGallery ? 0.9 : 0.97) * tubeHold);
    // (the lamps' sheen on the surface, more on a wet road, in place of the sky's)
    float tubeGraze = pow(1.0 - clamp(dot(normal, normalize(-vViewPosition)), 0.0, 1.0), 3.0);
    reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1.0 - tubeShare) + tubeLight * (0.05 + 0.25 * tubeGraze) * (1.15 - roughnessFactor) * tubeShare;
}`);
        // An opaque material writes alpha 1; the verge needs its alpha for alpha-to-coverage
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, roadAlpha);');
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <roughnessmap_fragment>', `float roughnessFactor = clamp(roadRough, mix(0.2, ${f(W.floor)}, roadWater), 1.0);`);
        shader.fragmentShader = RoadSurface.swap(shader.fragmentShader, '#include <normal_fragment_maps>', `
vec3 mapN = roadN.xyz * 2.0 - 1.0;
// Seen edge-on, the relief's light is all in the pixels' few last rows and flickers: it weakens as the road turns away
float roadFacing = smoothstep(0.03, 0.3, abs(dot(normal, normalize(vViewPosition))));
mapN.xy *= normalScale * mix(0.25, 1.0, roadNear) * roadFacing * (1.0 - roadPaintCover * 0.6) * (1.0 - roadVerge * 0.5);
// (a trail's rut has sides: they tilt away from it up to the lip and down again outside it)
float dugSide = roadDug * (exp(-pow((abs(roadDugAt) - roadDugW) / 0.07, 2.0)) - 0.5 * exp(-pow((abs(roadDugAt) - roadDugW - 0.24) / 0.08, 2.0)));
mapN.x -= sign(roadDugAt) * dugSide * 0.9 * (1.0 - smoothstep(0.03, 0.15, roadFwLat));
normal = normalize(tbn * mapN);`);
    }
}
