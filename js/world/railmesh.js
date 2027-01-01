// RailMesh: the railways drawn round the camera (js/world/rail.js holds the data): the bed, the sleepers, the rails,
// a rack's bar, the overhead line, the bridges with their piers, the tunnels' portals, the galleries, the level
// crossings' signs, the platforms, the station buildings and the sheds over the tracks. One mesh in one material
// (vertex colours, the haze), made again in steps as the camera moves REBUILD_M, so the whole railway costs the window
// one draw call; the station signs, whose names are a texture, are one more while a station is within SIGN_M.
// The rules: .agent/system/world.md, "The railways".
class RailMesh {
    // The levels by distance from the camera: within DETAIL_M the sleepers, the rails' sides and the rack, in a small
    // mesh of its own made again every DETAIL_STEP_M (`detail`: in the big mesh, made again every REBUILD_M, they stood
    // up to 80 m behind the bike or ahead of it); within NEAR_M
    // the bed's shoulders and skirt, the rails' heads, the overhead line and its masts, the parapets and the crossings'
    // signs; out to FAR_M the bed as a strip
    // every FAR_STEP samples, and every structure, platform and building
    static get DETAIL_M() { return 90; }
    static get DETAIL_STEP_M() { return 10; }
    // The sleepers' long faces, 3 cm high, only this near
    static get SLEEPER_SIDES_M() { return 30; }
    static get NEAR_M() { return 200; }
    static get FAR_M() { return 1200; }
    static get FAR_STEP() { return 6; }
    // (and a new one wherever the track has turned this far, radians: a straight span of 24 m cut a bend's corner by over a
    // metre, and the track moved sideways where the levels change)
    static get FAR_TURN() { return 0.1; }
    static get REBUILD_M() { return 80; }
    // A held shot draws the far level out to this
    static get COARSE_M() { return 900; }
    // ... and the near level this close to the stop: a track beside the car park, drawn far, was sleepers with no rails, and
    // its train a red box 15 m from the riders (the stop at Innertkirchen)
    static get COARSE_NEAR_M() { return 90; }
    // At the near level the bed's top is one textured strip (ballast, sleepers and rails painted: RailMesh.trackTexture),
    // over as many as STRAIGHT_N segments where the track turns and climbs less than STRAIGHT_TURN and STRAIGHT_GRADE
    static get STRAIGHT_N() { return 4; }
    static get STRAIGHT_TURN() { return 0.012; }
    static get STRAIGHT_GRADE() { return 0.004; }
    static get SIGN_M() { return 450; }
    // How far a sleeper's top stands out of the ballast
    static get SLEEPER_UP_M() { return 0.03; }
    // The deepest fill the bed's embankment reaches down to the land (its slope 1:1.5)
    static get EMBANK_M() { return 8; }
    // How far under the land a bank's foot goes, and a wall's under a bank that the land does not take
    static get BANK_IN_M() { return 0.2; }
    static get WALL_IN_M() { return 0.5; }
    // A wall holds the bed where the land is this far under its edge and no bank reaches it, and this many intervals on
    static get HOLD_M() { return 0.8; }
    static get HOLD_N() { return 2; }
    static get WALL_GAP() { return 8; }
    static get BANK_PAD() { return 3; }
    // A bridge's abutment runs this far along the track, half of it under the deck
    static get ABUTMENT_M() { return 8; }
    // No mast within this of a level crossing
    static get MAST_CLEAR_M() { return 22; }
    // Under a road's bridge the overhead line keeps this far under the deck, and comes down to it and goes up from it by
    // this much a metre along the track
    static get LINE_UNDER_M() { return 0.12; }
    static get LINE_FALL() { return 0.05; }
    // A bed's top runs on this far past a piece's end, and slopes down over as far again (RailMesh.bedEnd)
    static get END_M() { return 1.5; }
    // How far from a road's edge the railway's banks and walls stand
    static get ROAD_CLEAR_M() { return 0.6; }
    // How far under a bed's formation a road goes through under the track, and how thick the deck over it is
    static get HEADROOM_UNDER_M() { return 2; }
    static get LINTEL_M() { return 0.7; }
    // Metres of tunnel lining drawn in from each portal (a dark cap closes it), and the headwall's reach past the tube
    // How far the rails in a road stand over its surface: under this they flickered with it from afar
    static get FLUSH_UP_M() { return 0.032; }
    static get LINING_M() { return WorldRail.PORTAL_BOX_M; }
    static get HEADWALL_SIDE_M() { return 3.2; }
    static get HEADWALL_MAX_M() { return 12; }
    // A gallery's pillars on its valley side
    static get PILLAR_M() { return 6; }
    // The colours (sRGB): measured neutral tones of ballast, concrete, steel and plaster
    static get COLOUR() {
        return RailMesh.colours || (RailMesh.colours = Object.freeze({
            // (as dark as crushed stone with brake dust on it: paler, a line in the sun read as a concrete slab)
            ballast: [0.4, 0.375, 0.34], ballastDark: [0.33, 0.305, 0.275],
            formation: [0.42, 0.39, 0.34],
            sleeper: [0.54, 0.53, 0.5], sleeperOld: [0.33, 0.27, 0.22], railSide: [0.33, 0.27, 0.23], railHead: [0.66, 0.66, 0.67], rack: [0.3, 0.29, 0.28],
            mast: [0.56, 0.57, 0.58], wire: [0.54, 0.54, 0.53],
            concrete: [0.6, 0.59, 0.56], concreteDark: [0.42, 0.41, 0.39], stone: [0.55, 0.52, 0.47], lining: [0.2, 0.2, 0.2], void: [0.03, 0.03, 0.03],
            platform: [0.44, 0.44, 0.43], platformEdge: [0.78, 0.77, 0.72], plaster: [0.86, 0.82, 0.72], timber: [0.45, 0.32, 0.21], roof: [0.3, 0.3, 0.32],
            window: [0.12, 0.13, 0.15], door: [0.32, 0.22, 0.15], post: [0.35, 0.36, 0.37], signWhite: [0.92, 0.92, 0.9], soffit: [0.72, 0.71, 0.68], frame: [0.88, 0.86, 0.8], signRed: [0.75, 0.1, 0.08], panel: [0.42, 0.42, 0.4]
        }));
    }

    constructor(rail, { landAt = () => null, colourAt = null, roads = null, surfaceAt = null, sheds = [], crossings = [], coarse = false, pavedAt = () => false, besideGallery = () => false } = {}) {
        this.pavedAt = pavedAt;
        // (whether the ride's own gallery opens onto a place: gallery)
        this.besideGallery = besideGallery;
        this.rail = rail;
        // (coarse: every track at the far level, its structures as far; a stop's held shot, whose window has no room)
        this.coarse = coarse;
        // (the bed's textured top, a list of its own: RailMesh.trackMesh)
        this.track = { positions: [], colours: [], uvs: [] };
        this.landAt = landAt;
        this.edges = new Map();
        // (the land's own colour at a place, for the banks; and every road's surface near one, Carriageways.each)
        this.colourAt = colourAt;
        this.roads = roads;
        // (the banks down from the beds, a list of its own in the land's material)
        this.bank = { positions: [], shades: [] };
        this.sheds = sheds;
        this.crossings = crossings;
        // (the road's surface as it is drawn, where it is drawn: its camber and its ramps in a junction)
        this.surfaceAt = surfaceAt;
        this.galleryMemo = new Map();
        // triangles by part, for the budget's report (RailMesh.tallied wraps each part's builder)
        this.tally = {};
        for (const name of ['bed', 'bedEnd', 'bedFar', 'sleepers', 'rails', 'rack', 'wires', 'deck', 'pier', 'abutment', 'portal', 'gallery', 'platform', 'building', 'shed', 'crossingSigns']) {
            const fn = this[name];
            this[name] = (out, ...args) => {
                const before = out.positions.length;
                const r = fn.call(this, out, ...args);
                this.tally[name] = (this.tally[name] || 0) + (out.positions.length - before) / 9;
                return r;
            };
        }
    }

    // A quad (a, b, c, d: [x, y, z]) into `out`, both triangles with one colour or one for each corner
    static quad(out, a, b, c, d, colour) {
        const each = Array.isArray(colour[0]) ? colour : null;
        const order = [0, 1, 2, 0, 2, 3], corners = [a, b, c, d];
        for (const k of order) {
            const p = corners[k], col = each ? each[k] : colour;
            out.positions.push(p[0], p[1], p[2]);
            out.colours.push(col[0], col[1], col[2]);
        }
    }

    // A quad of stone or concrete in courses: split along its height (a-d and b-c) into rows of about `course` metres,
    // each row its own tone, so a face reads as laid or poured in lifts and not as one flat plane
    static coursed(out, a, b, c, d, colour, course = 0.9, amount = 0.07) {
        const h = Math.max(Math.abs(d[1] - a[1]), Math.abs(c[1] - b[1]));
        const rows = Math.max(1, Math.min(14, Math.round(h / course)));
        const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        for (let k = 0; k < rows; k++) {
            const t0 = k / rows, t1 = (k + 1) / rows;
            const p0 = mix(a, d, t0), p1 = mix(b, c, t0), p2 = mix(b, c, t1), p3 = mix(a, d, t1);
            RailMesh.quad(out, p0, p1, p2, p3, RailMesh.tint(colour, p0[0] + k * 3.1, p0[2] + p0[1], amount));
        }
    }

    // A quad of masonry (a and b along its foot, c over b, d over a): drawn as the roads' retaining walls are, courses and
    // joints in the shader (RoadMesh.stoneMaterial). It lies in `out` with the rest and is noted there (`stones`: its first
    // vertex, the metres along the wall at a and b and the wall's ways out there, or none for a face read by its own
    // place); RailMesh.wallMesh takes it out into a mesh of its own
    static masonry(out, a, b, c, d, along = null) {
        (out.stones || (out.stones = [])).push({ at: out.positions.length / 3, along });
        RailMesh.quad(out, a, b, c, d, RailMesh.COLOUR.stone);
    }

    // {rest: the lists without their masonry, mesh: the masonry's mesh or null}
    static wallMesh(built) {
        const stones = built.stones || [];
        if (!stones.length) return { rest: built, mesh: null };
        const n = stones.length * 6, pos = new Float32Array(n * 3), norm = new Float32Array(n * 3), col = new Float32Array(n * 3), face = new Float32Array(n * 2);
        const P = built.positions, stone = RoadMesh.COLORS.stone.map(v => Math.pow(v, 2.2)), rest = { ...built, positions: [], colours: [] };
        const keep = (from, to) => { for (let k = from * 3; k < to * 3; k++) { rest.positions.push(P[k]); rest.colours.push(built.colours[k]); } };
        let v = 0, done = 0;
        for (const { at, along } of stones) {
            keep(done, at);
            done = at + 6;
            for (let t = 0; t < 2; t++) {
                const corner = t ? [0, 2, 3] : [0, 1, 2], first = at + t * 3;
                const q = [0, 1, 2].map(k => P.slice((first + k) * 3, (first + k) * 3 + 3));
                const e = q[1].map((x, k) => x - q[0][k]), f = q[2].map((x, k) => x - q[0][k]);
                let g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
                const len = Math.hypot(...g) || 1;
                g = g.map(x => x / len);
                // (wound to face its way out: the light of a face is turned round where it is seen from behind)
                const order = along && g[0] * along.n[0][0] + g[2] * along.n[0][1] < 0 ? [0, 2, 1] : [0, 1, 2];
                for (const k of order) {
                    const end = corner[k] === 1 || corner[k] === 2 ? 1 : 0;
                    pos.set(q[k], v * 3);
                    col.set(stone, v * 3);
                    norm.set(along ? [along.n[end][0], 0, along.n[end][1]] : g, v * 3);
                    if (along) face.set([along.u[end], 1], v * 2);
                    v++;
                }
            }
        }
        keep(done, P.length / 3);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geometry.setAttribute('wallFace', new THREE.BufferAttribute(face, 2));
        geometry.userData.linearColors = true;
        geometry.computeBoundingSphere();
        const mesh = RoadMesh.mesh(geometry, 'rail-wall', RoadMesh.stoneMaterial());
        mesh.castShadow = true;
        mesh.userData.world = 'rail';
        return { rest, mesh };
    }

    // A box about (cx, cy, cz), sx across, sy up, sz along `heading`; `faces` leaves out the bottom by default
    static box(out, cx, cy, cz, sx, sy, sz, heading, colour, bottom = false) {
        const cos = Math.cos(heading), sin = Math.sin(heading);
        const at = (lx, ly, lz) => [cx + lx * cos + lz * sin, cy + ly, cz - lx * sin + lz * cos];
        const hx = sx / 2, hy = sy / 2, hz = sz / 2;
        const v = [at(-hx, -hy, -hz), at(hx, -hy, -hz), at(hx, hy, -hz), at(-hx, hy, -hz), at(-hx, -hy, hz), at(hx, -hy, hz), at(hx, hy, hz), at(-hx, hy, hz)];
        const faces = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7]];
        if (bottom) faces.push([4, 5, 1, 0]);
        for (const f of faces) RailMesh.quad(out, v[f[3]], v[f[2]], v[f[1]], v[f[0]], colour);
    }

    // A beam from a to b ([x, y, z]) of square section `w`
    static beam(out, a, b, w, colour) {
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.hypot(dx, dy, dz);
        if (len < 1e-6) return;
        const ux = dx / len, uy = dy / len, uz = dz / len;
        // two axes square to the beam
        let px = -uz, py = 0, pz = ux;
        if (Math.hypot(px, pz) < 1e-6) { px = 1; pz = 0; }
        const pl = Math.hypot(px, py, pz); px /= pl; py /= pl; pz /= pl;
        const qx = uy * pz - uz * py, qy = uz * px - ux * pz, qz = ux * py - uy * px;
        const h = w / 2;
        const ring = (p) => [[p[0] + (px + qx) * h, p[1] + (py + qy) * h, p[2] + (pz + qz) * h], [p[0] + (px - qx) * h, p[1] + (py - qy) * h, p[2] + (pz - qz) * h], [p[0] - (px + qx) * h, p[1] - (py + qy) * h, p[2] - (pz + qz) * h], [p[0] - (px - qx) * h, p[1] - (py - qy) * h, p[2] - (pz - qz) * h]];
        const ra = ring(a), rb = ring(b);
        for (let k = 0; k < 4; k++) RailMesh.quad(out, ra[k], ra[(k + 1) % 4], rb[(k + 1) % 4], rb[k], colour);
    }

    // A colour with a small steady change by place (no two sleepers or stones of one tone)
    static tint(colour, x, z, amount = 0.06) {
        const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        const k = 1 + (h - Math.floor(h) - 0.5) * 2 * amount;
        return [colour[0] * k, colour[1] * k, colour[2] * k];
    }

    // The frame of a piece at sample i (or at t between i and i + 1): the point, the right vector and the heading
    static frame(pc, i, t = 0) {
        const j = Math.min(pc.n - 1, i + 1);
        const h = t > 0 ? RailMesh.mixAngle(pc.heading[i], pc.heading[j], t) : pc.heading[i];
        return { x: pc.x[i] + (pc.x[j] - pc.x[i]) * t, y: pc.y[i] + (pc.y[j] - pc.y[i]) * t, z: pc.z[i] + (pc.z[j] - pc.z[i]) * t, rx: Math.cos(h), rz: -Math.sin(h), heading: h };
    }

    static mixAngle(a, b, t) {
        let d = b - a;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        return a + d * t;
    }

    // The height of the road that something at (x, z) spanning heights y0 to y1 would stand in, or null
    roadIn(x, z, y0, y1, margin = RailMesh.ROAD_CLEAR_M) {
        let y = null;
        if (this.roads) this.roads(x, z, margin, r => { if (y1 > r.y - 0.4 && y0 < r.y + Carriageways.HEADROOM_M && (y === null || r.y > y)) y = r.y; });
        return y;
    }

    // The height of the road a bank's point `p` lies in or stands over, or null. A bank is earth down to the land: read by the
    // room a road needs (roadIn), one that starts higher over the road than that ran out over it and came down inside it
    roadBelow(p) {
        let y = null;
        if (this.roads) this.roads(p[0], p[2], RailMesh.ROAD_CLEAR_M, r => { if (!r.tube && p[1] > r.y - 0.4 && p[1] < r.y + RailMesh.EMBANK_M + 2 && (y === null || r.y > y)) y = r.y; });
        return y;
    }

    // How far a bank down from the bed's edge at `fr` on side `sgn` runs at 1:1.5: to where it goes into the land, or to
    // the edge of a road it would lie in (and that road's height). A hillside that falls as steeply as the bank never
    // takes it, and the bank ended in the air over the slope below: there it does not start (run 0), and the wall under
    // its foot (bankDown) holds the bed
    bankRun(fr, sgn, half, form, drop) {
        let known = true;
        for (let u = 0; u <= RailMesh.EMBANK_M * 1.5; u += 0.5) {
            const p = RailMesh.at(fr, sgn * (half + u), form - u / 1.5), road = this.roadBelow(p);
            if (road !== null) {
                // (to the road's own edge and not to the half metre before it: the wall there stood in and out by turns)
                let lo = Math.max(0, u - 0.5), hi = u, y = road;
                for (let k = 0; k < 4 && hi > 0; k++) {
                    const mid = (lo + hi) / 2, at = this.roadBelow(RailMesh.at(fr, sgn * (half + mid), form - mid / 1.5));
                    if (at === null) lo = mid; else { hi = mid; y = at; }
                }
                return { run: Math.max(0, lo - 0.1), road: y };
            }
            const land = this.landAt(p[0], p[2]);
            if (land === null) known = false;
            else if (land > p[1] + RailMesh.BANK_IN_M) return { run: u, road: null };
        }
        return { run: known ? 0 : drop * 1.5, road: null, steep: known };
    }

    // The land at the bed's edge along interval k (`low`, its lowest), and whether a bank there would not reach it
    edgeOf(pc, k, sgn) {
        const key = `${sgn}:${k}`, kept = this.edges.get(pc) || this.edges.set(pc, new Map()).get(pc);
        if (kept.has(key)) return kept.get(key);
        const F = WorldRail.FLAG, edge = { low: Infinity, steep: false }, half = WorldRail.bedHalf(pc, k);
        if (!(pc.f[k] & (F.bridge | F.gallery | F.tunnel | F.crossing))) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const fr = RailMesh.frame(pc, k, t), form = pc.formation[k] + (pc.formation[k + 1] - pc.formation[k]) * t, p = RailMesh.at(fr, sgn * half, form), land = this.landAt(p[0], p[2]);
            if (land === null) continue;
            edge.low = Math.min(edge.low, land);
            if (!edge.steep && p[1] - land > RailMesh.HOLD_M) edge.steep = !!this.bankRun(fr, sgn, half, form, p[1] - land).steep;
        }
        kept.set(key, edge);
        return edge;
    }

    // The foot of the wall that holds the bed from sample i to j, null where none does. The land's grid is 8 m wide and
    // beside a road under the track its nodes lie at the road's height or at the bed's by turns: a wall that followed it
    // was a row of teeth, so one wall goes on HOLD_N intervals past each steep one, down past the lowest land of them
    holdLow(pc, i, j, sgn) {
        let low = Infinity, steep = false;
        for (let k = Math.max(0, i - RailMesh.HOLD_N); k < Math.min(pc.n - 1, j + RailMesh.HOLD_N); k++) {
            const edge = this.edgeOf(pc, k, sgn);
            low = Math.min(low, edge.low);
            steep = steep || edge.steep;
        }
        return steep && Number.isFinite(low) ? low - RailMesh.WALL_IN_M : null;
    }

    // A point `u` metres right of the frame and `v` over its rail
    static at(fr, u, v) { return [fr.x + fr.rx * u, fr.y + v, fr.z + fr.rz * u]; }

    // Builds the railway round (cx, cz) in steps (a step a piece, or a station): yields while it works, returns
    // {positions, colours, triangles, stations (the names to sign near)}
    *buildSteps(cx, cz) {
        this.cx = cx;
        this.cz = cz;
        const out = { positions: [], colours: [] };
        const near = [];
        for (const pc of this.rail.pieces) {
            this.piece(out, pc, cx, cz);
            yield;
        }
        for (const st of this.rail.stations) {
            const d = Math.hypot(st.x - cx, st.z - cz);
            if (d > RailMesh.FAR_M) continue;
            if (st.platform.s1 > st.platform.s0) this.platform(out, st);
            if (st.building) this.building(out, st.building, st.y + st.platform.top);
            if (d < RailMesh.SIGN_M) near.push(st);
            yield;
        }
        for (const shed of this.sheds) if (Math.hypot(shed.x - cx, shed.z - cz) < RailMesh.FAR_M) this.shed(out, shed);
        for (const c of this.crossings) if (Math.hypot(c.x - cx, c.z - cz) < RailMesh.NEAR_M) this.crossingSigns(out, c);
        return { positions: out.positions, colours: out.colours, stones: out.stones, track: this.track, bank: this.bank, triangles: (out.positions.length + this.track.positions.length + this.bank.positions.length) / 9, stations: near };
    }

    // Whole, at once (a test, a probe)
    build(cx, cz) {
        const it = this.buildSteps(cx, cz);
        for (;;) { const r = it.next(); if (r.done) return r.value; }
    }

    // The track in relief within DETAIL_M of (cx, cz): the sleepers and the rails over the painted ones, and a rack's bar.
    // It lies on the bed the big mesh draws, sleeper on painted sleeper, so where it ends only the relief ends
    detail(cx, cz) {
        const F = WorldRail.FLAG, out = { positions: [], colours: [] }, done = new Set();
        for (const { pc, i, d } of this.rail.near(cx, cz, RailMesh.DETAIL_M)) {
            const key = `${pc.id}:${i}`;
            if (done.has(key) || pc.f[i] & (F.tunnel | F.crossing | F.under)) continue;
            done.add(key);
            this.sleepers(out, pc, i, d < RailMesh.SLEEPER_SIDES_M);
            this.rails(out, pc, i, false, true);
            if (pc.f[i] & F.rack) this.rack(out, pc, i);
        }
        return out;
    }

    // One piece's track and structures round (cx, cz)
    piece(out, pc, cx, cz) {
        const F = WorldRail.FLAG;
        const level = i => {
            const d = Math.hypot((pc.x[i] + pc.x[Math.min(pc.n - 1, i + 1)]) / 2 - cx, (pc.z[i] + pc.z[Math.min(pc.n - 1, i + 1)]) / 2 - cz);
            if (this.coarse) return d < RailMesh.COARSE_NEAR_M ? 2 : d < RailMesh.COARSE_M ? 1 : 0;
            return d < RailMesh.NEAR_M ? 2 : d < RailMesh.FAR_M ? 1 : 0;
        };
        const tube = k => k >= 0 && k < pc.n - 1 && (pc.f[k] & F.tunnel) !== 0;
        for (const end of pc.mouths || []) if (level(end) && !pc.shared.has(end)) this.portal(out, pc, end, end ? -1 : 1);
        let spanEnd = -1, farEnd = -1;
        this.strips = [];
        for (let i = 0; i + 1 < pc.n; i++) {
            const lv = level(i);
            if (!lv) continue;
            const f = pc.f[i];
            // a portal at sample i (a tunnel starts or ends there)
            if (i > 0 && tube(i) !== tube(i - 1) && !(pc.shared && pc.shared.has(i))) this.portal(out, pc, i, tube(i) ? 1 : -1);
            if (f & (F.tunnel | F.under)) continue;
            if (lv === 1) {
                // the far strip: the bed's top and its slopes in spans that end at every FAR_STEP samples, and wherever the
                // kind of track changes or the near level begins. (Spans that started only at the steps left the rest of
                // a step out after a bridge's end, a tunnel's mouth and the near level: decks ended in the air)
                if (i < farEnd) continue;
                const kind = F.bridge | F.gallery | F.under;
                let j = i + 1;
                while (j < pc.n - 1 && j % RailMesh.FAR_STEP !== 0 && !(pc.f[j] & F.tunnel) && (pc.f[j] & kind) === (f & kind) && level(j) === 1 && Math.abs(RailMesh.mixAngle(pc.heading[i], pc.heading[j], 1) - pc.heading[i]) < RailMesh.FAR_TURN) j++;
                farEnd = j;
                this.bedFar(out, pc, i, j);
                if (pc.section.wired && !(f & F.siding)) {
                    const a = this.lineAt(pc, pc.s[i], 0), b = this.lineAt(pc, pc.s[j], 0), w = Math.max(0.05, Math.hypot(a.x - this.cx, a.z - this.cz) * 0.0007);
                    RailMesh.quad(out, [a.x, a.contact - w, a.z], [b.x, b.contact - w, b.z], [b.x, b.contact + w, b.z], [a.x, a.contact + w, a.z], RailMesh.COLOUR.wire);
                }
                if (f & F.bridge) this.deck(out, pc, i, j, false);
                if (f & F.gallery) this.gallery(out, pc, i, j, false);
                continue;
            }
            if (f & F.crossing) this.rails(out, pc, i, true);
            else {
                if (f & F.bridge) { this.deck(out, pc, i, i + 1, true); this.cutting(out, pc, i); }
                else if (spanEnd <= i) {
                    // (a straight run of one kind as one span, but where the bed's shoulder eases up to a crossing)
                    let j = i + 1;
                    while (j < pc.n - 1 && j - i < RailMesh.STRAIGHT_N && pc.f[j] === f && level(j) === 2 && pc.formation[i] === pc.formation[i + 1] && pc.formation[j + 1] === pc.formation[i] && Math.abs(RailMesh.mixAngle(pc.heading[i], pc.heading[j + 1], 1) - pc.heading[i]) < RailMesh.STRAIGHT_TURN
                        && Math.abs((pc.y[j + 1] - pc.y[j]) / Math.max(0.1, pc.s[j + 1] - pc.s[j]) - (pc.y[i + 1] - pc.y[i]) / Math.max(0.1, pc.s[i + 1] - pc.s[i])) < RailMesh.STRAIGHT_GRADE) j++;
                    this.bed(out, pc, i, j);
                    spanEnd = j;
                }
            }
            if (f & F.gallery) this.gallery(out, pc, i, i + 1, true);
            if (pc.section.wired) this.wires(out, pc, i);
        }
        this.banks(out);
        // the bed's ends: carried on past the piece's end and sloped down to the formation, so a bed meets the next at a
        // switch with no cut face, and a dead end is a sloped heap
        for (const end of [0, pc.n - 1]) {
            const k = end === 0 ? 0 : pc.n - 2;
            if (pc.f[k] & (F.tunnel | F.bridge | F.crossing | F.under)) continue;
            if (Math.hypot(pc.x[end] - cx, pc.z[end] - cz) > RailMesh.NEAR_M) continue;
            this.bedEnd(out, pc, end, end === 0 ? -1 : 1);
            if (this.rail.openEnds && this.rail.openEnds.has(`${pc.id}:${end}`)) this.buffer(out, pc, end, end === 0 ? -1 : 1);
        }
        // (and either side of what the map left open between two bridges: the first place clear of the road)
        const piers = [...(pc.piers || [])];
        for (const [at, way] of pc.joints || []) for (let k = at; k > 0 && k + 1 < pc.n && Math.abs(k - at) < 5; k += way) {
            if (!(pc.f[k] & F.bridge)) break;
            const fr = RailMesh.frame(pc, k), clear = [-1, 0, 1].every(u => this.roadIn(fr.x + fr.rx * u * 1.8, fr.z + fr.rz * u * 1.8, fr.y - 20, fr.y, 1.6) === null);
            if (clear) { if (!piers.some(s => Math.abs(s - pc.s[k]) < 12)) piers.push(pc.s[k]); break; }
        }
        for (const s of piers) {
            const p = WorldRail.pointAt(pc, s);
            if (Math.hypot(p.x - cx, p.z - cz) > RailMesh.FAR_M) continue;
            this.pier(out, pc, p);
        }
        // the bridges' abutments: where a bridge meets the ground
        for (let i = 1; i + 1 < pc.n; i++) {
            if (((pc.f[i] & F.bridge) !== 0) === ((pc.f[i - 1] & F.bridge) !== 0)) continue;
            if (Math.hypot(pc.x[i] - cx, pc.z[i] - cz) > RailMesh.FAR_M) continue;
            this.abutment(out, pc, i);
        }
    }

    // The tracks' lateral offsets at a sample (one track, or two of a double)
    // `t`: that share of the way to the next sample
    static tracks(pc, i, t = 0) {
        if (!(pc.f[i] & WorldRail.FLAG.double)) return [0];
        const g = pc.gap ? pc.gap[i] + (pc.gap[Math.min(pc.n - 1, i + 1)] - pc.gap[i]) * t : pc.section.trackGap / 2;
        return [-g, g];
    }

    // The ballast bed of segment i: a skirt down past the formation either side (the land may lie lower between its
    // nodes), the shoulders and the top
    bed(out, pc, i, j = i + 1) {
        const C = RailMesh.COLOUR, S = pc.section;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, j);
        const half = WorldRail.bedHalf(pc, i), top = S.topHalf + (pc.f[i] & WorldRail.FLAG.double ? S.trackGap / 2 : 0);
        const fa = pc.formation[i], fb = pc.formation[j];
        const skirt = 1.2;
        const col = RailMesh.tint(C.ballast, pc.x[i], pc.z[i], 0.05);
        for (const sgn of [-1, 1]) {
            // (a skirt down past the formation only where the land at the bed's edge lies under it)
            const la = this.landAt(a.x + a.rx * sgn * half, a.z + a.rz * sgn * half), lb = this.landAt(b.x + b.rx * sgn * half, b.z + b.rz * sgn * half);
            // (where the land lies lower than the skirt reaches, an embankment at 1:1.5 down to it, EMBANK_M at the most)
            const hold = this.holdLow(pc, i, j, sgn);
            if (hold !== null || la === null || lb === null || la < a.y + fa - 0.05 || lb < b.y + fb - 0.05) {
                const da = la === null ? skirt : Math.max(skirt, a.y + fa - la + 0.3), db = lb === null ? skirt : Math.max(skirt, b.y + fb - lb + 0.3);
                if (hold === null && da <= skirt + 0.2 && db <= skirt + 0.2) RailMesh.quad(out, RailMesh.at(a, sgn * half, fa - skirt), RailMesh.at(b, sgn * half, fb - skirt), RailMesh.at(b, sgn * half, fb), RailMesh.at(a, sgn * half, fa), C.formation);
                else {
                    this.bankDown(out, pc, i, j, sgn, half, Math.min(RailMesh.EMBANK_M, da), Math.min(RailMesh.EMBANK_M, db), fr => this.roadUnder(fr, half, fa), hold);
                }
            }
            RailMesh.quad(out, RailMesh.at(a, sgn * half, fa), RailMesh.at(b, sgn * half, fb), RailMesh.at(b, sgn * top, S.ballastY), RailMesh.at(a, sgn * top, S.ballastY), col);
        }
        this.underpass(out, pc, i, j, half);
        // (not in a tunnel's lining, whose bed is laid by its portal: the walls stood up through the earth over the tube to
        // the land on it, and their tops lay across the ride at Brienz as two pale strips)
        for (let k = i; k < j; k++) if (!(pc.f[k] & WorldRail.FLAG.tunnel)) this.cutting(out, pc, k);
        this.top(pc, i, j, a, b);
    }

    // The walls of a cutting: where the land by the bed may not be laid back (a road's band beside it), the pit's side is
    // a step of bare earth (WorldRail.pitsNear), and a wall of stone holds it from CUT_MIN_M up. Along a gallery the pit
    // lies open over the roof: there it stands on the roof's edge
    static get CUT_MIN_M() { return 0.4; }
    cutting(out, pc, i) {
        const F = WorldRail.FLAG, S = pc.section, gallery = (pc.f[i] & F.gallery) !== 0;
        if (gallery && WorldRail.buried(pc, i, this.landAt)) return;
        const half = WorldRail.bedHalf(pc, i) + WorldRail.PIT_SIDE_M - 0.02;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, i + 1), stone = RailMesh.tint(RailMesh.COLOUR.stone, pc.x[i], pc.z[i], 0.05);
        const foot = (fr, k) => (gallery ? S.roof + 0.7 : pc.f[i] & F.bridge ? -WorldRail.DECK_M - 0.15 : pc.formation[k]) - 0.1;
        for (const sgn of [-1, 1]) {
            const up = fr => { const y = this.landAt(fr.x + fr.rx * sgn * (half + 0.1), fr.z + fr.rz * sgn * (half + 0.1)); return y === null ? null : y - fr.y; };
            const ua = up(a), ub = up(b), fa = foot(a, i), fb = foot(b, i + 1);
            if (ua === null || ub === null || Math.max(ua - fa, ub - fb) < RailMesh.CUT_MIN_M) continue;
            const ta = Math.max(fa, ua + 0.05), tb = Math.max(fb, ub + 0.05), u = sgn * half, back = sgn * (half + 0.3);
            RailMesh.masonry(out, RailMesh.at(a, u, fa), RailMesh.at(b, u, fb), RailMesh.at(b, u, tb), RailMesh.at(a, u, ta), { u: [pc.s[i], pc.s[i + 1]], n: [a, b].map(f => [-sgn * f.rx, -sgn * f.rz]) });
            RailMesh.quad(out, RailMesh.at(a, u, ta), RailMesh.at(b, u, tb), RailMesh.at(b, back, tb), RailMesh.at(a, back, ta), stone);
        }
        // (and across the gallery's roof where the hill closes over it)
        if (!gallery) return;
        for (const [fr, k, next] of [[a, i, i - 1], [b, i + 1, i + 1]]) {
            if (next < 0 || next >= pc.n - 1 || !(pc.f[next] & F.gallery) || !WorldRail.buried(pc, next, this.landAt)) continue;
            const way = next < i ? -0.1 : 0.1, low = foot(fr, k), n = 4;
            const top = u => { const y = this.landAt(fr.x + fr.rx * u + Math.sin(fr.heading) * way, fr.z + fr.rz * u + Math.cos(fr.heading) * way); return Math.max(low, (y === null ? fr.y + low : y) - fr.y + 0.05); };
            for (let m = 0; m < n; m++) {
                const u0 = -half + (2 * half * m) / n, u1 = u0 + (2 * half) / n;
                RailMesh.masonry(out, RailMesh.at(fr, u0, low), RailMesh.at(fr, u1, low), RailMesh.at(fr, u1, top(u1)), RailMesh.at(fr, u0, top(u0)));
            }
        }
    }

    // The bank from the bed's edge down to the land, `da` and `db` metres at its two ends, in the land's own colours. In a
    // road it stops at the road's edge, on a stone wall down past the road: the land's batter leaves a road its ground
    // (WorldRail.shapeTile), and the bank laid down to it covered half the ride below the Schoellenen gallery
    bankDown(out, pc, i, j, sgn, half, da, db, open, hold = null) {
        const row = (k, t = 0) => {
            const fr = RailMesh.frame(pc, k, t), form = pc.formation[k] + (t ? (pc.formation[k + 1] - pc.formation[k]) * t : 0), share = (pc.s[k] + (t ? (pc.s[k + 1] - pc.s[k]) * t : 0) - pc.s[i]) / (pc.s[j] - pc.s[i] || 1), drop = da + (db - da) * share;
            return { fr, drop, form, open: open(fr), ...(hold === null ? this.bankRun(fr, sgn, half, form, drop) : { run: 0, road: null }) };
        };
        // (and the rows of BANK_PAD intervals before and after, for the runs alone: laid by itself, each stretch began at a
        // width of its own, and at the side of an opening the bank stood off the wall with a gap between)
        const rows = [], F = WorldRail.FLAG, shut = F.tunnel | F.bridge | F.crossing | F.gallery | F.under;
        const beside = k => {
            const fr = RailMesh.frame(pc, k), form = pc.formation[k], q = Math.min(k, pc.n - 2);
            return { fr, drop: k < i ? da : db, form, open: open(fr), ...(this.holdLow(pc, q, q + 1, sgn) === null ? this.bankRun(fr, sgn, half, form, k < i ? da : db) : { run: 0, road: null }) };
        };
        const pad = (from, way) => { const out = []; if (this.roads && hold === null) for (let k = from; k >= 0 && k < pc.n && out.length < RailMesh.BANK_PAD && !(pc.f[Math.min(k, pc.n - 2)] & shut); k += way) out.push([k, beside(k)]); return out; };
        const before = pad(i - 1, -1), after = pad(j + 1, 1);
        // (the metres between two of them, as rows: a run changes by a metre a metre)
        const spread = (a, b, m) => Array.from({ length: Math.max(0, Math.ceil(m) - 1) }, (_, q) => { const t = (q + 1) / Math.ceil(m), n = t < 0.5 ? a : b; return { ...n, run: a.run + (b.run - a.run) * t }; });
        for (let k = i; k <= j; k++) {
            rows.push(row(k));
            const n = k < j && this.roads ? Math.ceil(pc.s[k + 1] - pc.s[k]) : 1;
            for (let m = 1; m < n; m++) rows.push(row(k, m / n));
        }
        let first = 0, own = rows.length;
        for (const [q, [k, r]] of before.entries()) { const next = rows[0], fill = spread(r, next, pc.s[q ? before[q - 1][0] : i] - pc.s[k]); rows.unshift(r, ...fill); first += 1 + fill.length; }
        for (const [q, [k, r]] of after.entries()) rows.push(...spread(rows.at(-1), r, pc.s[k] - pc.s[q ? after[q - 1][0] : j]), r);
        // (a bank runs out no faster than its bed goes along: one that starts beside a wall widens from it)
        for (let k = 1; k < rows.length; k++) rows[k].run = Math.min(rows[k].run, rows[k - 1].run + 1);
        for (let k = rows.length - 2; k >= 0; k--) rows[k].run = Math.min(rows[k].run, rows[k + 1].run + 1);
        // (each row no further out than the rows beside it: between two the wall cut a corner off a road that runs aslant)
        const near = rows.some(r => r.road !== null || r.open), runs = rows.map((r, k) => Math.min(r.run, rows[k - 1]?.run ?? Infinity, rows[k + 1]?.run ?? Infinity));
        if (near) rows.forEach((r, k) => { r.run = runs[k]; r.road = r.road ?? rows[k - 1]?.road ?? rows[k + 1]?.road ?? null; });
        // (a wall along a road goes on over a gap of WALL_GAP rows: the bank met the land there for a metre or two, and the
        // wall had a notch in it)
        if (near && hold === null) for (let k = 1; k < rows.length; k++) {
            if (rows[k].road !== null || rows[k - 1].road === null) continue;
            let to = k;
            while (to < rows.length && rows[to].road === null && to - k < RailMesh.WALL_GAP) to++;
            if (to >= rows.length || rows[to].road === null) continue;
            for (let m = k; m < to; m++) { const t = (m - k + 1) / (to - k + 1); rows[m].road = rows[k - 1].road + (rows[to].road - rows[k - 1].road) * t; rows[m].run = Math.min(rows[m].run, rows[k - 1].run + (rows[to].run - rows[k - 1].run) * t); }
        }
        rows.splice(first + own);
        rows.splice(0, first);
        for (const r of rows) r.hold = hold;
        this.holdFeet(rows, sgn, half);
        // (the rows between the ends as well where the feet stand unevenly: a bank drawn straight past a hollow hung over it)
        const span = rows.map(r => r.run), held = rows.some(r => r.held !== null) || Math.max(...span) - Math.min(...span) > 1, last = rows.length - 1;
        const list = near ? rows : rows.filter((r, k) => k === 0 || k === last || (held && hold === null && k % 3 === 0));
        const strip = { i, j, sgn, half, list };
        if (this.strips) this.strips.push(strip); else this.bankStrip(out, strip);
    }

    // The land under the foot of each row's bank: a foot over it stands on a wall (`held`: the wall's own foot)
    holdFeet(rows, sgn, half) {
        for (const r of rows) {
            const p = RailMesh.at(r.fr, sgn * (half + r.run), r.form - r.run / 1.5), land = this.landAt(p[0], p[2]);
            r.held = r.hold ?? (land !== null && p[1] > land ? land - RailMesh.WALL_IN_M : null);
        }
    }

    // The banks and walls of a piece, each side's stretches that follow each other drawn as one: drawn one by one, two
    // that ended at different widths left a gap in the wall between them (Oberalp to Disentis km 7.3)
    banks(out) {
        const strips = this.strips.sort((a, b) => a.sgn - b.sgn || a.i - b.i);
        this.strips = null;
        for (let k = 0; k < strips.length; k++) {
            const one = { ...strips[k], list: [...strips[k].list] };
            while (k + 1 < strips.length && strips[k + 1].sgn === one.sgn && strips[k + 1].i === one.j && Math.abs(strips[k + 1].half - one.half) < 0.01) {
                const next = strips[++k], a = one.list.pop(), [b, ...rest] = next.list;
                one.list.push({ ...a, run: Math.min(a.run, b.run), road: a.road ?? b.road, drop: Math.max(a.drop, b.drop), open: a.open || b.open, hold: a.hold === null ? b.hold : b.hold === null ? a.hold : Math.min(a.hold, b.hold) }, ...rest);
                one.j = next.j;
            }
            this.smoothWall(one);
            this.bankStrip(out, one);
        }
    }

    // A wall along a road in one easy line: the least width within SMOOTH_N rows, then the mean of those, which is never
    // over the width a row had, so no part of it comes nearer to the road; then only the rows that the line turns at
    static get SMOOTH_N() { return 4; }
    static get STRAIGHT_IN_M() { return 0.03; }
    smoothWall(strip) {
        const { list, sgn, half } = strip, N = RailMesh.SMOOTH_N, wall = r => r.road !== null && !r.open && r.hold === null;
        for (let k = 0; k < list.length; k++) {
            if (!wall(list[k])) continue;
            let to = k;
            while (to + 1 < list.length && wall(list[to + 1])) to++;
            const part = list.slice(k, to + 1), near = (q, v) => v.slice(Math.max(0, q - N), q + N + 1);
            const least = part.map((r, q) => Math.min(...near(q, part.map(p => p.run)))), mean = least.map((r, q) => { const w = near(q, least); return w.reduce((a, b) => a + b, 0) / w.length; });
            part.forEach((r, q) => { r.run = mean[q]; });
            k = to;
        }
        this.holdFeet(list, sgn, half);
        const foot = r => RailMesh.at(r.fr, sgn * (half + r.run), r.form - r.run / 1.5), top = r => RailMesh.at(r.fr, sgn * half, r.form);
        const off = (p, a, b) => { const d = b.map((v, q) => v - a[q]), n = d.reduce((m, v) => m + v * v, 0), t = n ? Math.max(0, Math.min(1, p.reduce((m, v, q) => m + (v - a[q]) * d[q], 0) / n)) : 0; return Math.hypot(...p.map((v, q) => v - a[q] - d[q] * t)); };
        const kept = [list[0]];
        for (let k = 1, from = 0; k < list.length; k++) {
            const run = list.slice(from, k + 2), straight = k + 1 < list.length && k + 1 - from <= 8 && run.every(wall) && run.slice(1, -1).every(r => off(foot(r), foot(run[0]), foot(run.at(-1))) < RailMesh.STRAIGHT_IN_M && off(top(r), top(run[0]), top(run.at(-1))) < RailMesh.STRAIGHT_IN_M);
            if (straight) continue;
            kept.push(list[k]);
            from = k;
        }
        strip.list = kept;
    }

    // One stretch of bank with the walls under its foot
    bankStrip(out, { list, sgn, half }) {
        const colour = p => (this.colourAt && this.colourAt(p[0], p[2])) || RoadMesh.APRON_LINEAR;
        const top = r => RailMesh.at(r.fr, sgn * half, r.form), foot = r => RailMesh.at(r.fr, sgn * (half + r.run), r.form - r.run / 1.5);
        // (as deep as the bank goes, and past the road's own surface)
        const low = r => r.road === null ? r.held ?? foot(r)[1] : Math.min(r.fr.y + r.form - r.drop, r.road - 0.6, r.held ?? Infinity);
        let u = 0;
        for (let k = 0; k + 1 < list.length; k++) {
            const a = list[k], b = list[k + 1], ta = top(a), tb = top(b);
            if (a.open || b.open) {
                // The road goes through under the track: the deck's edge alone
                const da = a.open || b.open, db = b.open || a.open;
                RailMesh.quad(out, [ta[0], ta[1] - da, ta[2]], [tb[0], tb[1] - db, tb[2]], tb, ta, RailMesh.COLOUR.concrete);
                // (and the bank's own end beside the opening's face, out to its foot: it was open between the two)
                const end = a.open ? b : a;
                if (!end.open && end.run > 0.02) {
                    const t = top(end), f = foot(end), y = Math.min(low(end), end.fr.y + end.form - RailMesh.EMBANK_M);
                    RailMesh.masonry(out, [t[0], y, t[2]], [f[0], y, f[2]], f, t);
                }
                continue;
            }
            const pa = foot(a), pb = foot(b), from = u;
            u += Math.hypot(pb[0] - pa[0], pb[2] - pa[2]);
            if (a.run > 0 || b.run > 0) RoadMesh.quad(this.bank, pa, pb, tb, ta, [colour(pa), colour(pb), colour(tb), colour(ta)]);
            if (a.road === null && b.road === null && a.held === null && b.held === null) continue;
            // (its ways out square to the wall, between the two lengths that meet at a row)
            const way = q => { const p = foot(list[Math.max(0, q - 1)]), n = foot(list[Math.min(list.length - 1, q + 1)]), dx = n[0] - p[0], dz = n[2] - p[2], len = Math.hypot(dx, dz) || 1, r = list[q].fr, side = Math.sign(-dz * r.rx + dx * r.rz) * sgn || 1; return [(-dz / len) * side, (dx / len) * side]; };
            const n = [way(k), way(k + 1)];
            RailMesh.masonry(out, [pa[0], low(a), pa[2]], [pb[0], low(b), pb[2]], pb, pa, { u: [from, u], n });
            if (a.road !== null && b.road !== null && pa[1] - a.road > 0.5 && pb[1] - b.road > 0.5) this.wallCap(out, [pa, pb], n);
        }
    }

    // The coping on a wall beside a road: OUT_M past its face and IN_M back into the bank over it
    static get WALL_CAP() { return { outM: 0.07, inM: 0.32, upM: 0.14, downM: 0.05 }; }
    wallCap(out, feet, n) {
        const K = RailMesh.WALL_CAP, P = (q, o, y) => [feet[q][0] + n[q][0] * o, feet[q][1] + y, feet[q][2] + n[q][1] * o], C = RailMesh.COLOUR.concrete;
        RailMesh.quad(out, P(0, K.outM, -K.downM), P(1, K.outM, -K.downM), P(1, K.outM, K.upM), P(0, K.outM, K.upM), C);
        RailMesh.quad(out, P(0, K.outM, K.upM), P(1, K.outM, K.upM), P(1, -K.inM, K.upM), P(0, -K.inM, K.upM), C);
        RailMesh.quad(out, P(0, -0.01, -K.downM), P(1, -0.01, -K.downM), P(1, K.outM, -K.downM), P(0, K.outM, -K.downM), C);
    }

    // Whether a road goes under the bed at `fr`, HEADROOM_UNDER_M or more below it, where the map names no bridge: one in
    // its own tunnel does not (the bed lies on the ground over it, and the faces of an opening stood in the tunnel, Wassen).
    // Returns how thick the deck over it may be with ROAD_ROOM_M left for the road, LINTEL_M at the most, or 0 for no road
    static get ROAD_ROOM_M() { return 2.8; }
    static get LINTEL_MIN_M() { return 0.2; }
    roadUnder(fr, half, form) {
        let deck = 0;
        if (this.roads) for (const u of [-1, -0.5, 0, 0.5, 1]) {
            const p = RailMesh.at(fr, half * u, form);
            this.roads(p[0], p[2], RailMesh.ROAD_CLEAR_M, r => {
                const room = p[1] - r.y;
                if (r.tube || room <= RailMesh.HEADROOM_UNDER_M || room >= RailMesh.EMBANK_M + 2) return;
                deck = Math.min(deck || RailMesh.LINTEL_M, Math.max(RailMesh.LINTEL_MIN_M, room - RailMesh.ROAD_ROOM_M));
            });
        }
        return deck;
    }

    // The deck's underside over such a road from sample i to j, and the face of the fill at either side of the opening
    underpass(out, pc, i, j, half) {
        if (!this.roads) return;
        const C = RailMesh.COLOUR;
        let last = null;
        for (let k = i; k < j; k++) {
            const n = Math.max(1, Math.ceil(pc.s[k + 1] - pc.s[k]));
            for (let m = k === i ? 0 : 1; m <= n; m++) {
                const t = m / n, fr = RailMesh.frame(pc, k, t), form = pc.formation[k] + (pc.formation[k + 1] - pc.formation[k]) * t, row = { fr, form, open: this.roadUnder(fr, half, form) };
                if (last && (last.open || row.open)) {
                    const la = last.open || row.open, lb = row.open || last.open;
                    RailMesh.quad(out, RailMesh.at(last.fr, -half, last.form - la), RailMesh.at(fr, -half, form - lb), RailMesh.at(fr, half, form - lb), RailMesh.at(last.fr, half, last.form - la), C.concreteDark);
                    if (!last.open || !row.open) { const f = last.open ? row : last, L = la || lb; RailMesh.masonry(out, RailMesh.at(f.fr, -half, f.form - RailMesh.EMBANK_M), RailMesh.at(f.fr, half, f.form - RailMesh.EMBANK_M), RailMesh.at(f.fr, half, f.form - L), RailMesh.at(f.fr, -half, f.form - L)); }
                }
                last = row;
            }
        }
    }

    // The bed's top from sample i to j into the textured list: each track its strip (the painted ballast, sleepers and
    // rails, u across the strip, v along the piece's metres by the tile's length), a double track's middle plain ballast
    // `far`: the plain ballast in one strip, whose streaks are too fine to see there
    top(pc, i, j, a, b, far = false) {
        const S = pc.section, T = this.track, ca = this.clip(pc, i), cb = this.clip(pc, j);
        const tile = S.sleeper[3] * 8, lo = pc.gauge === 'standard' ? 0 : 0.5;
        const va = pc.s[i] / tile, vb = pc.s[j] / tile;
        const col = RailMesh.tint([1, 1, 1], pc.x[i], pc.z[i], 0.04);
        // (from u0 to u1 at sample i and w0 to w1 at j; `side`: -1, 1 the half a track of two may lie in, where they run
        // together, 0 for all of it)
        const strip = (u0, u1, w0, w1, uv0, uv1, side = 0, on = 0) => {
            const cut = ([lo, hi], u0, u1) => {
                if (side < 0) hi = Math.min(hi, 0); else if (side > 0) lo = Math.max(lo, 0);
                return [Math.min(u1, Math.max(u0, lo)), Math.max(u0, Math.min(u1, Math.max(lo, hi)))];
            };
            const [a0, a1] = cut(ca, u0, u1), [b0, b1] = cut(cb, w0, w1), uv = (u, p, q) => uv0 + (uv1 - uv0) * (u - p) / (q - p);
            if (a1 - a0 < 0.01 && b1 - b0 < 0.01) return;
            const pts = [RailMesh.at(a, a0, S.ballastY), RailMesh.at(b, b0, S.ballastY), RailMesh.at(b, b1, S.ballastY), RailMesh.at(a, a1, S.ballastY)];
            const uvs = [[uv(a0, u0, u1), va + on], [uv(b0, w0, w1), vb + on], [uv(b1, w0, w1), vb + on], [uv(a1, u0, u1), va + on]];
            for (const k of [0, 1, 2, 0, 2, 3]) { T.positions.push(...pts[k]); T.colours.push(...col); T.uvs.push(...uvs[k]); }
        };
        const ua = RailMesh.tracks(pc, i), ub = RailMesh.tracks(pc, j - 1, 1), T2 = S.topHalf;
        ua.forEach((u, k) => strip(u - T2, u + T2, ub[k] - T2, ub[k] + T2, lo + 0.002, lo + 0.498, ua.length > 1 ? k * 2 - 1 : 0));
        if (ua.length > 1) {
            const wide = S.trackGap / 2 + T2;
            // (the tile's own margin of bare stones is a hand wide: laid side by side, each a little further on, every
            // other one turned. One of it over the whole middle was drawn out into long streaks)
            const BAND = 0.028 * 2 * T2 / 0.496, bare = (u0, u1, w0, w1) => {
                const n = far ? 1 : Math.max(1, Math.round(Math.max(u1 - u0, w1 - w0) / BAND)), part = (p, q, k) => p + (q - p) * k / n;
                for (let k = 0; k < n; k++) strip(part(u0, u1, k), part(u0, u1, k + 1) + 1e-5, part(w0, w1, k), part(w0, w1, k + 1) + 1e-5, ...(k % 2 ? [lo + 0.03, lo + 0.002] : [lo + 0.002, lo + 0.03]), 0, k * 0.37);
            };
            if (ua[1] > T2 || ub[1] > T2) bare(Math.min(0, ua[0] + T2), Math.max(0, ua[1] - T2) + 1e-4, Math.min(0, ub[0] + T2), Math.max(0, ub[1] - T2) + 1e-4);
            // (and plain ballast outside the two where they draw together, out to the bed's own top)
            if (wide - ua[1] - T2 > 0.02 || wide - ub[1] - T2 > 0.02) for (const sgn of [-1, 1]) {
                const a0 = sgn * (ua[1] + T2), b0 = sgn * (ub[1] + T2), e = sgn * (wide + 1e-4);
                bare(Math.min(a0, e), Math.max(a0, e), Math.min(b0, e), Math.max(b0, e));
            }
        }
    }



    // How far the ballast's top at sample i reaches, [left, right] metres of the track's middle: to the edge of the top of
    // a track that comes before it in the list and lies beside it at its height. Two tracks at a station or a switch
    // lay their tops over one another in one plane, which flickered from afar (Wassen, km 3.8 of leg 4)
    static get CLIP_LEVEL_M() { return 0.12; }
    static get CLIP_IN_M() { return 0.5; }
    clip(pc, i) {
        if (!this.clips) this.clips = new Map();
        let kept = this.clips.get(pc);
        if (!kept) this.clips.set(pc, kept = []);
        if (kept[i]) return kept[i];
        const F = WorldRail.FLAG, topOf = (q, k) => q.section.topHalf + (q.f[Math.min(k, q.n - 2)] & F.double ? q.section.trackGap / 2 : 0);
        const fr = RailMesh.frame(pc, i), fx = Math.sin(fr.heading), fz = Math.cos(fr.heading), own = topOf(pc, i);
        // (at the piece's own end, read CLIP_IN_M inside it: a track that only leads on to this one ends there and lies
        // beside none of it, and read at the shared sample it cut a hole in the ballast at the joint)
        const into = i === 0 ? RailMesh.CLIP_IN_M : i === pc.n - 1 ? -RailMesh.CLIP_IN_M : 0;
        fr.x += fx * into;
        fr.z += fz * into;
        let lo = -own, hi = own;
        for (const q of this.rail.pieces) {
            if (q === pc) break;
            const top = topOf(q, 0) + (q.section.trackGap || 0);
            if (!q.box) q.box = [Math.min(...q.x), Math.min(...q.z), Math.max(...q.x), Math.max(...q.z)];
            const pad = own + top;
            if (fr.x < q.box[0] - pad || fr.x > q.box[2] + pad || fr.z < q.box[1] - pad || fr.z > q.box[3] + pad) continue;
            for (let k = 0; k + 1 < q.n; k++) {
                if (q.f[k] & (F.tunnel | F.crossing | F.under)) continue;
                // (where the other track crosses the line square to this one at its sample)
                const d0 = (q.x[k] - fr.x) * fx + (q.z[k] - fr.z) * fz, d1 = (q.x[k + 1] - fr.x) * fx + (q.z[k + 1] - fr.z) * fz;
                if (d0 * d1 > 0 || d0 === d1) continue;
                const t = d0 / (d0 - d1), c = (q.x[k] + (q.x[k + 1] - q.x[k]) * t - fr.x) * fr.rx + (q.z[k] + (q.z[k + 1] - q.z[k]) * t - fr.z) * fr.rz;
                const half = topOf(q, k);
                if (Math.abs(c) >= own + half || Math.abs(q.y[k] + (q.y[k + 1] - q.y[k]) * t + q.section.ballastY - fr.y - pc.section.ballastY) > RailMesh.CLIP_LEVEL_M) continue;
                if (c >= 0) hi = Math.min(hi, c - half); else lo = Math.max(lo, c + half);
            }
        }
        return kept[i] = [lo, Math.max(lo, hi)];
    }

    // A bed's end at sample `end`, going on `way` (+1 past the last sample, -1 before the first): the top carried on
    // END_M and sloped down to the formation over as far again
    bedEnd(out, pc, end, way) {
        const C = RailMesh.COLOUR, S = pc.section, F = WorldRail.FLAG;
        const a = RailMesh.frame(pc, end), fx = Math.sin(a.heading) * way, fz = Math.cos(a.heading) * way;
        const half = WorldRail.bedHalf(pc, Math.min(end, pc.n - 2)), top = S.topHalf + (pc.f[Math.min(end, pc.n - 2)] & F.double ? S.trackGap / 2 : 0);
        const form = pc.formation[end];
        const at = (along, u, v) => [a.x + fx * along + a.rx * u, a.y + v, a.z + fz * along + a.rz * u];
        const L = RailMesh.END_M, col = RailMesh.tint(C.ballast, a.x, a.z, 0.05);
        RailMesh.quad(out, at(0, -top, S.ballastY), at(L, -top, S.ballastY), at(L, top, S.ballastY), at(0, top, S.ballastY), C.ballastDark);
        for (const sgn of [-1, 1]) RailMesh.quad(out, at(0, sgn * half, form), at(L, sgn * half, form), at(L, sgn * top, S.ballastY), at(0, sgn * top, S.ballastY), col);
        RailMesh.quad(out, at(L, -top, S.ballastY), at(L * 2, -half, form), at(L * 2, half, form), at(L, top, S.ballastY), col);
        for (const sgn of [-1, 1]) RailMesh.quad(out, at(L, sgn * top, S.ballastY), at(L * 2, sgn * half, form), at(L, sgn * half, form), at(L, sgn * half, form), col);
    }

    // A buffer stop at a track's open end, on each track of it: two raking posts and a beam in red and white
    buffer(out, pc, end, way) {
        const C = RailMesh.COLOUR, a = RailMesh.frame(pc, end), fx = Math.sin(a.heading) * way, fz = Math.cos(a.heading) * way, top = pc.section.ballastY;
        for (const off of RailMesh.tracks(pc, Math.min(end, pc.n - 2))) {
            const at = (along, u, v) => [a.x + fx * along + a.rx * (u + off), a.y + top + v, a.z + fz * along + a.rz * (u + off)];
            for (const u of [-0.7, 0.7]) {
                RailMesh.beam(out, at(0, u, 0), at(0, u, 1.15), 0.2, C.post);
                RailMesh.beam(out, at(1.3, u, 0), at(0.05, u, 0.95), 0.16, C.post);
            }
            for (let k = 0; k < 5; k++) RailMesh.beam(out, at(-0.12, -1.25 + k * 0.5, 0.95), at(-0.12, -0.75 + k * 0.5, 0.95), 0.32, k % 2 ? C.signWhite : C.signRed);
        }
    }

    // The far bed from sample i to j: its top, its shoulders and their skirts
    bedFar(out, pc, i, j) {
        const C = RailMesh.COLOUR, S = pc.section;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, j);
        const half = WorldRail.bedHalf(pc, i), top = S.topHalf + (pc.f[i] & WorldRail.FLAG.double ? S.trackGap / 2 : 0);
        // (the near bed's own section, its shoulder and its skirt: as one steep face from the top to the skirt's foot it took
        // the light otherwise, and the outline moved where the levels change)
        const fa = pc.formation[i], fb = pc.formation[j];
        for (const sgn of [-1, 1]) {
            RailMesh.quad(out, RailMesh.at(a, sgn * half, fa), RailMesh.at(b, sgn * half, fb), RailMesh.at(b, sgn * top, S.ballastY), RailMesh.at(a, sgn * top, S.ballastY), C.ballast);
            RailMesh.quad(out, RailMesh.at(a, sgn * half, fa - 0.6), RailMesh.at(b, sgn * half, fb - 0.6), RailMesh.at(b, sgn * half, fb), RailMesh.at(a, sgn * half, fa), C.formation);
        }
        // (the near bed's painted top: as one flat colour the sleepers and rails came up all at once on the way there)
        this.top(pc, i, j, a, b, true);
    }

    // The sleepers of segment i, every `spacing` along it: on the painted ones (trackTexture: the middle of each eighth of
    // the tile), never between them. Half a spacing off, they hid the ballast between the
    // painted sleepers, and the track near the bike was a black strip
    sleepers(out, pc, i, sides = true) {
        const C = RailMesh.COLOUR, [len, wide, , spacing] = pc.section.sleeper;
        const s0 = pc.s[i], s1 = pc.s[i + 1];
        const colour = pc.gauge === 'standard' ? C.sleeper : C.sleeperOld;
        for (let s = (Math.ceil(s0 / spacing - 0.5) + 0.5) * spacing; s < s1; s += spacing) {
            const t = (s - s0) / (s1 - s0);
            const fr = RailMesh.frame(pc, i, t);
            for (const u of RailMesh.tracks(pc, i, t)) {
                // (the top and the two long faces: the ends and the underside lie in the ballast)
                const col = RailMesh.tint(colour, fr.x + u, fr.z, 0.07), y0 = pc.section.ballastY - 0.04, y1 = y0 + 0.04 + RailMesh.SLEEPER_UP_M;
                const fx = Math.sin(fr.heading) * wide / 2, fz = Math.cos(fr.heading) * wide / 2;
                const l = RailMesh.at(fr, u - len / 2, 0), r = RailMesh.at(fr, u + len / 2, 0);
                const P = (p, sgn, y) => [p[0] + fx * sgn, fr.y + y, p[2] + fz * sgn];
                RailMesh.quad(out, P(l, -1, y1), P(r, -1, y1), P(r, 1, y1), P(l, 1, y1), col);
                if (sides) for (const sgn of [-1, 1]) RailMesh.quad(out, P(l, sgn, y0), P(r, sgn, y0), P(r, sgn, y1), P(l, sgn, y1), col);
            }
        }
    }

    // The drawn height of the road at (x, z) near the height `y`, or null where no road is
    roadY(x, z, y) {
        let on = this.surfaceAt ? this.surfaceAt(x, z, y) : null, depth = -Infinity;
        if (on === null && this.roads) this.roads(x, z, 0.3, r => { if (Math.abs(r.y - y) < 2 && r.depth > depth) { on = r.y; depth = r.depth; } });
        return on;
    }

    // The height a level crossing lies at over (x, z): the road's own there, or the track's (`y`) where no road is
    crossingY(x, z, y) {
        const on = this.roadY(x, z, y);
        return on === null ? y : on;
    }

    // The rails in a road, a metre at a time on its surface, the asphalt between them the road's own (panels over it went
    // in and out of it where a junction ramps). Laid straight at the track's
    // own height they went down through the road's camber and ended in the middle of it
    flushRails(out, pc, i) {
        const C = RailMesh.COLOUR, g = pc.section.gauge / 2, n = Math.max(1, Math.ceil(pc.s[i + 1] - pc.s[i]));
        const on = (fr, u) => { const p = RailMesh.at(fr, u, 0); return [p[0], this.crossingY(p[0], p[2], p[1]) + RailMesh.FLUSH_UP_M, p[2]]; };
        for (let m = 0; m < n; m++) {
            const a = RailMesh.frame(pc, i, m / n), b = RailMesh.frame(pc, i, (m + 1) / n);
            const ua = RailMesh.tracks(pc, i, m / n), ub = RailMesh.tracks(pc, i, (m + 1) / n);
            ua.forEach((u, k) => { for (const sgn of [-1, 1]) {
                const u0 = u + sgn * g - 0.035, u1 = u0 + 0.07, w0 = ub[k] + sgn * g - 0.035, w1 = w0 + 0.07;
                RailMesh.quad(out, on(a, u0), on(b, w0), on(b, w1), on(a, u1), C.railHead);
            } });
            // Between the asphalt's edge and the ballast a slab carries them: they hung over the grass there
            for (const [k, u] of ua.entries()) {
                const v = ub[k], mid = RailMesh.at(a, u, 0), next = RailMesh.at(b, v, 0);
                if (this.roadY(mid[0], mid[2], mid[1]) !== null && this.roadY(next[0], next[2], next[1]) !== null) continue;
                const w = g + 0.6, top = (fr, v) => { const p = on(fr, v); return [p[0], p[1] - 0.03, p[2]]; }, foot = p => { const land = this.landAt(p[0], p[2]); return [p[0], Math.min(p[1] - 0.3, land === null ? p[1] : land - 0.1), p[2]]; };
                const al = top(a, u - w), ar = top(a, u + w), bl = top(b, v - w), br = top(b, v + w);
                RailMesh.quad(out, al, bl, br, ar, C.panel);
                RailMesh.quad(out, foot(al), foot(bl), bl, al, C.panel);
                RailMesh.quad(out, ar, br, foot(br), foot(ar), C.panel);
            }
        }
    }

    // The two rails of each track of segment i: a head and two sides. `flush`: in a road (a level crossing), the head
    // just over the road's surface and no sides
    rails(out, pc, i, flush, sides = true) {
        const C = RailMesh.COLOUR;
        if (flush) return this.flushRails(out, pc, i);
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, i + 1);
        const head = 0.07, high = 0.16, top = 0;
        const ub = RailMesh.tracks(pc, i, 1);
        for (const [k, u] of RailMesh.tracks(pc, i).entries()) {
            for (const sgn of [-1, 1]) {
                const r = u + sgn * pc.section.gauge / 2, q = ub[k] + sgn * pc.section.gauge / 2;
                RailMesh.quad(out, RailMesh.at(a, r - head / 2, top), RailMesh.at(b, q - head / 2, top), RailMesh.at(b, q + head / 2, top), RailMesh.at(a, r + head / 2, top), C.railHead);
                if (sides) for (const side of [-1, 1]) RailMesh.quad(out, RailMesh.at(a, r + side * head / 2, top - high), RailMesh.at(b, q + side * head / 2, top - high), RailMesh.at(b, q + side * head / 2, top), RailMesh.at(a, r + side * head / 2, top), C.railSide);
            }
        }
    }

    // A rack's bar between the rails of segment i
    rack(out, pc, i) {
        const C = RailMesh.COLOUR;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, i + 1);
        const ub = RailMesh.tracks(pc, i, 1);
        for (const [k, u] of RailMesh.tracks(pc, i).entries()) {
            for (const w of [-0.06, 0.06]) RailMesh.quad(out, RailMesh.at(a, u + w, -0.12), RailMesh.at(b, ub[k] + w, -0.12), RailMesh.at(b, ub[k] + w, 0.03), RailMesh.at(a, u + w, 0.03), C.rack);
            RailMesh.quad(out, RailMesh.at(a, u - 0.06, 0.03), RailMesh.at(b, ub[k] - 0.06, 0.03), RailMesh.at(b, ub[k] + 0.06, 0.03), RailMesh.at(a, u + 0.06, 0.03), C.railSide);
        }
    }

    // The highest the overhead line may hang over the rail at sample i, under the decks of the roads that cross over the
    // piece: Infinity where none is near. (At its full height it ran through the road of a bridge whose deck is 5.4 m over
    // the rail, on Hospental to Oberalp.) `lo`, `hi`: also under every deck over the samples from lo to i or i to hi, for a
    // far strip's long span
    lineTop(pc, i, lo = i, hi = i) {
        const decks = this.decksOver(pc);
        let top = Infinity;
        for (const d of decks) {
            const off = d.k >= Math.min(lo, i) && d.k <= Math.max(hi, i) && hi - lo > 0 && Math.abs(d.k - i) <= RailMesh.FAR_STEP ? 0 : Math.abs(pc.s[d.k] - pc.s[i]);
            top = Math.min(top, d.y - pc.y[i] + off * RailMesh.LINE_FALL);
        }
        return top;
    }

    // The undersides of the roads over a piece's samples in the window: [{ k, y }]
    decksOver(pc) {
        if (!this.decks) this.decks = new Map();
        let list = this.decks.get(pc.id);
        if (list) return list;
        this.decks.set(pc.id, (list = []));
        if (!this.roads || !pc.section.wired) return list;
        const most = pc.section.wired.catenaryY + RoadMesh.DECK_M + 1, F = WorldRail.FLAG;
        for (let k = 0; k < pc.n; k++) {
            if (pc.f[k] & F.tunnel || Math.hypot(pc.x[k] - this.cx, pc.z[k] - this.cz) > RailMesh.COARSE_M) continue;
            let y = Infinity;
            // (a road's own margin: the deck's edges and parapets, and the span to the next sample)
            this.roads(pc.x[k], pc.z[k], 2.5, r => { const up = r.y - pc.y[k]; if (up > 3 && up < most) y = Math.min(y, r.y); });
            if (y < Infinity) list.push({ k, y: y - RoadMesh.DECK_M - RailMesh.LINE_UNDER_M });
        }
        return list;
    }

    // Where a piece's overhead line is held: at every mastM, closer in a bend or over a change of grade, so that a straight
    // wire from one to the next is within SPAN_OFF_M of its track (more only where that would need spans under SPAN_LEAST_M: 0.8 m at a radius of 80), and at the decks it goes down under. (`mast`: a mast
    // stands there.) A wire is pulled tight: it ran round each bend with the rails, and no wire does
    static get SPAN_OFF_M() { return 0.45; }
    static get SPAN_LEAST_M() { return 14; }
    // How far the wire runs to one side and to the other of its track at the masts, so it does not wear a groove
    static get STAGGER_M() { return 0.18; }
    spansOf(pc) {
        if (!this.spans) this.spans = new Map();
        let list = this.spans.get(pc.id);
        if (list) return list;
        const W = pc.section.wired, length = pc.s[pc.n - 1], at = new Map([[0, false], [length, false]]);
        const point = s => { let lo = 0, hi = pc.n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (pc.s[mid] <= s) lo = mid; else hi = mid; } const t = (s - pc.s[lo]) / (pc.s[hi] - pc.s[lo] || 1); return { i: lo, t, fr: RailMesh.frame(pc, lo, t) }; };
        for (let s = W.mastM; s < length; s += W.mastM) at.set(s, true);
        const split = (a, b) => {
            const p = point(a).fr, q = point(b).fr;
            let off = 0;
            for (let i = point(a).i + 1; i < pc.n && pc.s[i] < b; i++) {
                const t = (pc.s[i] - a) / (b - a);
                off = Math.max(off, Math.hypot(p.x + (q.x - p.x) * t - pc.x[i], p.y + (q.y - p.y) * t - pc.y[i], p.z + (q.z - p.z) * t - pc.z[i]));
            }
            if (off <= RailMesh.SPAN_OFF_M || (b - a) / 2 < RailMesh.SPAN_LEAST_M) return;
            const mid = (a + b) / 2;
            at.set(mid, true); split(a, mid); split(mid, b);
        };
        const rows = [...at.keys()].sort((a, b) => a - b);
        for (let k = 0; k + 1 < rows.length; k++) split(rows[k], rows[k + 1]);
        for (const d of this.decksOver(pc)) if (!at.has(pc.s[d.k])) at.set(pc.s[d.k], false);
        list = [...at].sort((a, b) => a[0] - b[0]).map(([s, mast], k) => {
            const { i, t, fr } = point(s), top = Math.min(this.lineTop(pc, i), this.lineTop(pc, Math.min(pc.n - 1, i + 1)));
            const off = mast ? RailMesh.STAGGER_M * (k % 2 ? 1 : -1) : 0;
            return { s, mast, i, t, fr, top, contact: Math.min(W.contactY, top - 0.12), carrier: Math.min(W.catenaryY, top), tracks: RailMesh.tracks(pc, i, t).map(u => u + off) };
        });
        this.spans.set(pc.id, list);
        return list;
    }

    // The wires over track `k` at `s` metres along a piece: { x, z, contact, carrier } (heights). The carrier sags between
    // its masts, and the contact wire hangs from it
    lineAt(pc, s, k) {
        const list = this.spansOf(pc);
        let lo = 0, hi = list.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (list[mid].s <= s) lo = mid; else hi = mid; }
        const a = list[lo], b = list[hi], t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1))), mix = (p, q) => p + (q - p) * t;
        const u = a.tracks[Math.min(k, a.tracks.length - 1)], v = b.tracks[Math.min(k, b.tracks.length - 1)];
        const contact = mix(a.fr.y + a.contact, b.fr.y + b.contact), carrier = mix(a.fr.y + a.carrier, b.fr.y + b.carrier);
        const sag = Math.min(0.75 * (carrier - contact), (b.s - a.s) ** 2 / 3000) * 4 * t * (1 - t);
        return { x: mix(a.fr.x + a.fr.rx * u, b.fr.x + b.fr.rx * v), z: mix(a.fr.z + a.fr.rz * u, b.fr.z + b.fr.rz * v), contact, carrier: carrier - sag };
    }

    // The overhead line over segment i: the contact wire and the catenary over each track with the droppers between them, and
    // the masts it is held at (none in a tube; one beside a gallery's roof is its own)
    wires(out, pc, i) {
        const C = RailMesh.COLOUR, W = pc.section.wired;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, i + 1);
        const tubeRoof = pc.section.roof - 0.4;
        // (a siding is not wired; within DETAIL_M the catenary over the contact wire, beyond it the contact wire alone)
        if (pc.f[i] & WorldRail.FLAG.siding) return;
        const dist = Math.hypot(pc.x[i] - this.cx, pc.z[i] - this.cz), near = dist < RailMesh.DETAIL_M * 4;
        // (a wire a pixel or so wide at any distance: its thickness grows with the distance from where the mesh is made)
        const w = Math.max(0.012, dist * 0.0006);
        const catenary = pc.f[i] & WorldRail.FLAG.gallery ? Math.min(W.catenaryY, tubeRoof) : W.catenaryY;
        const s0 = pc.s[i], s1 = pc.s[i + 1], roof = [a.y + catenary, b.y + catenary], wide = W.catenaryY > catenary;
        for (const k of RailMesh.tracks(pc, i).keys()) {
            // (the ends of the segment, and the masts inside it: the wires turn there)
            const cuts = [s0, ...this.spansOf(pc).filter(p => p.s > s0 + 0.01 && p.s < s1 - 0.01).map(p => p.s), s1], at = cuts.map(s => this.lineAt(pc, s, k));
            for (let q = 0; q + 1 < at.length; q++) for (const name of near ? ['contact', 'carrier'] : ['contact']) {
                const p = at[q], r = at[q + 1], ya = wide ? Math.min(p[name], roof[0]) : p[name], yb = wide ? Math.min(r[name], roof[1]) : r[name], h = name === 'carrier' ? w * 0.8 : w;
                RailMesh.quad(out, [p.x, ya - h, p.z], [r.x, yb - h, r.z], [r.x, yb + h, r.z], [p.x, ya + h, p.z], C.wire);
            }
            // (a dropper every other sample)
            if (dist < RailMesh.DETAIL_M * 2 && i % 2 === 0 && !wide && at[0].carrier - at[0].contact > 0.1) {
                const p = at[0], h = w * 0.6;
                RailMesh.quad(out, [p.x - a.rz * h, p.contact, p.z + a.rx * h], [p.x + a.rz * h, p.contact, p.z - a.rx * h], [p.x + a.rz * h, p.carrier, p.z - a.rx * h], [p.x - a.rz * h, p.carrier, p.z + a.rx * h], C.wire);
            }
        }
        if (pc.f[i] & WorldRail.FLAG.gallery) return;
        // (no mast in a road: none within MAST_CLEAR_M of a level crossing or a track laid in a road's paving)
        for (let k = i; k >= 0 && pc.s[i] - pc.s[k] < RailMesh.MAST_CLEAR_M; k--) if (pc.f[k] & WorldRail.FLAG.crossing) return;
        for (let k = i; k < pc.n && pc.s[k] - pc.s[i] < RailMesh.MAST_CLEAR_M; k++) if (pc.f[k] & WorldRail.FLAG.crossing) return;
        for (const held of this.spansOf(pc)) if (held.mast && held.i === i) this.mast(out, pc, held);
    }

    // The mast at a place the line is held at, its two arms out over the tracks
    mast(out, pc, { i, fr, top: line, contact, carrier, tracks: held, t }) {
        const C = RailMesh.COLOUR, W = pc.section.wired, tracks = RailMesh.tracks(pc, i, t), bridge = (pc.f[i] & WorldRail.FLAG.bridge) !== 0;
        // (on a bridge it is bolted to the deck's side: beside the bed as elsewhere, it stood in the air)
        const u = tracks[tracks.length - 1] + pc.section.bedHalf + (bridge ? -0.24 : 0.5);
        const foot = RailMesh.at(fr, u, pc.section.formationY);
        // (no mast on another track's bed: the next track's side, else none)
        const blocked = p => this.rail.near(p[0], p[2], 6).some(o => o.pc.id !== pc.id && o.d < WorldRail.bedHalf(o.pc, o.i) + 0.3 && Math.abs(o.y - pc.y[i]) < 3);
        // (nor in a road)
        const inRoad = p => this.roadIn(p[0], p[2], p[1], p[1] + W.catenaryY) !== null;
        let side = 1;
        if (blocked(foot) || inRoad(foot)) {
            side = -1;
            const other = RailMesh.at(fr, -u, pc.section.formationY);
            if (blocked(other) || inRoad(other)) return;
        }
        const high = carrier, low = Math.min(contact + 0.35, line - 0.12);
        const mu = side * u, top = high + 0.5, base = bridge ? 0.2 - WorldRail.DECK_M : pc.section.formationY;
        const mast = RailMesh.at(fr, mu, (base + top) / 2);
        RailMesh.box(out, mast[0], mast[1], mast[2], 0.32, top - base, 0.32, fr.heading, C.mast, bridge);
        for (const y of [low, high]) RailMesh.beam(out, RailMesh.at(fr, mu, y), RailMesh.at(fr, (side > 0 ? Math.min(...held) : Math.max(...held)) - side * 0.2, y), 0.09, C.mast);
    }

    // A bridge's deck from sample i to j: the ballast's trough (its top), the deck's sides and soffit, and at the near
    // level its parapets
    deck(out, pc, i, j, near) {
        const C = RailMesh.COLOUR, S = pc.section;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, j);
        const half = WorldRail.bedHalf(pc, i) - 0.4, low = -WorldRail.DECK_M;
        const top = S.topHalf + (pc.f[i] & WorldRail.FLAG.double ? S.trackGap / 2 : 0);
        RailMesh.quad(out, RailMesh.at(a, -half, S.ballastY - 0.05), RailMesh.at(b, -half, S.ballastY - 0.05), RailMesh.at(b, half, S.ballastY - 0.05), RailMesh.at(a, half, S.ballastY - 0.05), C.ballastDark);
        if (near) this.top(pc, i, j, a, b);
        RailMesh.quad(out, RailMesh.at(a, -half, low), RailMesh.at(b, -half, low), RailMesh.at(b, half, low), RailMesh.at(a, half, low), C.concreteDark);
        for (const sgn of [-1, 1]) {
            RailMesh.quad(out, RailMesh.at(a, sgn * half, low), RailMesh.at(b, sgn * half, low), RailMesh.at(b, sgn * half, near ? 0.9 : S.ballastY), RailMesh.at(a, sgn * half, near ? 0.9 : S.ballastY), RailMesh.tint(C.concrete, pc.x[i], pc.z[i], 0.03));
            if (near) {
                RailMesh.quad(out, RailMesh.at(a, sgn * (half - 0.3), S.ballastY - 0.05), RailMesh.at(b, sgn * (half - 0.3), S.ballastY - 0.05), RailMesh.at(b, sgn * (half - 0.3), 0.9), RailMesh.at(a, sgn * (half - 0.3), 0.9), C.concrete);
                RailMesh.quad(out, RailMesh.at(a, sgn * (half - 0.3), 0.9), RailMesh.at(b, sgn * (half - 0.3), 0.9), RailMesh.at(b, sgn * half, 0.9), RailMesh.at(a, sgn * half, 0.9), C.concrete);
            }
        }
    }

    // A bridge's pier at point p: from the soffit down into the land
    pier(out, pc, p) {
        const C = RailMesh.COLOUR;
        const land = this.landAt(p.x, p.z);
        const top = p.y - WorldRail.DECK_M, bottom = (land === null ? top - 12 : land) - 1;
        if (!(top - bottom > 0.5)) return;
        const across = WorldRail.bedHalf(pc, p.i) * 1.4;
        RailMesh.box(out, p.x, (top + bottom) / 2, p.z, across, top - bottom, 1.8, p.heading, RailMesh.tint(C.concrete, p.x, p.z, 0.04));
        RailMesh.box(out, p.x, top - 0.3, p.z, across + 0.6, 0.6, 2.4, p.heading, C.concreteDark);
    }

    // A bridge's abutment at sample i: a wall across the track from the deck down into the land
    abutment(out, pc, i) {
        const fr = RailMesh.frame(pc, i);
        const half = WorldRail.bedHalf(pc, i) + 0.6, M = RailMesh.ABUTMENT_M / 2;
        // (down past the lowest land under any of it: by the land at its middle its corner hung over a slope)
        let land = null;
        for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
            const y = this.landAt(fr.x + fr.rx * half * u + Math.sin(fr.heading) * M * v, fr.z + fr.rz * half * u + Math.cos(fr.heading) * M * v);
            if (y !== null) land = Math.min(land ?? Infinity, y);
        }
        const top = fr.y + pc.section.formationY, bottom = (land === null ? fr.y - 6 : Math.min(land, top)) - 1.5;
        // (`land`: the way along the track that is off the bridge. Out of a road that runs close under the bridge's end:
        // from the first place clear of it back to the land)
        const land1 = pc.f[i] & WorldRail.FLAG.bridge ? -1 : 1, fx = Math.sin(fr.heading) * land1, fz = Math.cos(fr.heading) * land1;
        const inRoad = t => [-1, -0.5, 0, 0.5, 1].some(u => this.roadIn(fr.x + fx * t + fr.rx * half * u, fr.z + fz * t + fr.rz * half * u, bottom, top) !== null);
        let from = -M;
        for (let t = -M; t <= M; t += 0.5) if (inRoad(t)) from = t + 0.5;
        // (the road under the bed itself: the opening has its own faces, `underpass`)
        if (from > M - 1) return;
        // (its top goes up and down with the track: a level one stood out of a rack line's bed as a step)
        const level = t => WorldRail.pointAt(pc, Math.max(0, Math.min(pc.s[pc.n - 1], pc.s[i] + t * land1))).y + pc.section.formationY - 0.04;
        const cut = t => [[-1, bottom], [1, bottom], [1, level(t)], [-1, level(t)]].map(([u, y]) => [fr.x + fx * t + fr.rx * half * u, y, fr.z + fz * t + fr.rz * half * u]);
        const [a, b] = [cut(from), cut(M)];
        for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; RailMesh.masonry(out, a[k], a[n], b[n], b[k]); }
        RailMesh.masonry(out, a[0], a[1], a[2], a[3]);
        RailMesh.masonry(out, b[1], b[0], b[3], b[2]);
    }

    // The roof of a tunnel's drawn part at the portal at sample i: the section's, or lower where a road runs close over it, with
    // room for the headwall's coping (at Disentis lining and coping stood out of the ride). PORTAL_LOW_M at the least
    static get PORTAL_LOW_M() { return 4.2; }
    static get COPING_M() { return 0.5; }
    portalRoof(pc, i, into, half) {
        let roof = pc.section.roof;
        if (this.roads) for (let j = i, walked = 0; j >= 0 && j < pc.n && walked < RailMesh.LINING_M; j += into) {
            const fr = RailMesh.frame(pc, j);
            for (const u of [-1, -0.5, 0, 0.5, 1]) {
                const p = RailMesh.at(fr, u * (half + 0.5), 0);
                this.roads(p[0], p[2], 1, r => { const up = r.y - fr.y; if (up > RailMesh.PORTAL_LOW_M) roof = Math.min(roof, Math.max(RailMesh.PORTAL_LOW_M, up - RailMesh.COPING_M - 0.6)); });
            }
            if (j + into >= 0 && j + into < pc.n) walked += Math.abs(pc.s[j + into] - pc.s[j]);
        }
        return roof;
    }

    // A tunnel's portal at sample i (`into` 1: the tube runs on from i, -1: it ends at i): the headwall in the portal's
    // plane up to the land behind it with the tube's opening in it, the lining LINING_M in, and a dark cap there
    portal(out, pc, i, into) {
        const C = RailMesh.COLOUR, S = pc.section;
        const fr = RailMesh.frame(pc, i);
        const half = WorldRail.tubeHalf(pc, i), roof = this.portalRoof(pc, i, into, half), floor = S.formationY - 0.2;
        const fx = Math.sin(fr.heading) * into, fz = Math.cos(fr.heading) * into;
        const behind = this.landAt(fr.x + fx * 8, fr.z + fz * 8);
        let head = Math.min(roof + RailMesh.HEADWALL_MAX_M, Math.max(roof + 1.5, behind === null ? roof + 4 : behind - fr.y + 1));
        const P = (u, v) => RailMesh.at(fr, u, v);
        // Under a road that runs over the tube the headwall ends below it: up to the land behind, its top and its coping
        // stood out of the ride at Wassen. And each wing ends at the edge of a road beside the mouth
        const wing = [half + RailMesh.HEADWALL_SIDE_M, half + RailMesh.HEADWALL_SIDE_M];
        if (this.roads) {
            for (let u = -wing[0]; u <= wing[1]; u += 1) this.roads(P(u, 0)[0], P(u, 0)[2], 1, r => { if (r.y - fr.y > roof) head = Math.min(head, Math.max(roof + 0.2, r.y - fr.y - 1.2)); });
            for (const [k, sgn] of [[0, -1], [1, 1]]) for (let u = half + 0.3; u <= wing[k]; u += 0.25) {
                const p = P(sgn * u, 0);
                if (this.roadIn(p[0], p[2], p[1] + floor, p[1] + head) !== null) { wing[k] = Math.max(half + 0.3, u - 0.25); break; }
            }
        }
        const [wl, wr] = wing;
        const stone = RailMesh.tint(C.stone, fr.x, fr.z, 0.03);
        // the arch: the opening's outline from its left foot over the crown to its right foot
        const spring = roof - half * 0.55, arch = [];
        for (let k = 0; k <= 6; k++) {
            const a = Math.PI - (Math.PI * k) / 6;
            arch.push([Math.cos(a) * half, spring + Math.sin(a) * (roof - spring)]);
        }
        // (each wing's feet in the land, where the hill falls away beside the mouth)
        const foot = u => { const p = P(u, 0), y = this.landAt(p[0], p[2]); return y === null ? floor - 1 : Math.max(floor - 9, Math.min(floor - 1, y - fr.y - 0.5)); };
        RailMesh.masonry(out, P(-wl, foot(-wl)), P(-half, foot(-half)), P(-half, spring), P(-wl, spring));
        RailMesh.masonry(out, P(half, foot(half)), P(wr, foot(wr)), P(wr, spring), P(half, spring));
        for (let k = 0; k < arch.length - 1; k++) {
            const [u0, v0] = arch[k], [u1, v1] = arch[k + 1];
            const t0 = -wl + ((u0 + half) / (2 * half)) * (wl + wr), t1 = -wl + ((u1 + half) / (2 * half)) * (wl + wr);
            RailMesh.masonry(out, P(u0, v0), P(u1, v1), P(t1, head), P(t0, head));
        }
        RailMesh.masonry(out, P(-wl, spring), P(-half, spring), P(-wl, head), P(-wl, head));
        RailMesh.masonry(out, P(half, spring), P(wr, spring), P(wr, head), P(wr, head));
        // the coping along the headwall's top
        const cap = RailMesh.at(fr, (wr - wl) / 2, head + 0.25);
        RailMesh.box(out, cap[0], cap[1], cap[2], wl + wr + (wl === wr ? 0.6 : 0), 0.5, 1.2, fr.heading, C.concreteDark);
        // the lining, in along the tube (near the camera; far off the opening's dark cap stands a few metres in)
        let j = i, walked = 0;
        const reach = Math.hypot(fr.x - this.cx, fr.z - this.cz) < RailMesh.NEAR_M ? RailMesh.LINING_M : 4;
        while (walked < reach && j + into >= 0 && j + into < pc.n) {
            const a = RailMesh.frame(pc, j), b = RailMesh.frame(pc, j + into);
            const shade = walked < 6 ? C.concreteDark : C.lining;
            for (const sgn of [-1, 1]) RailMesh.quad(out, RailMesh.at(a, sgn * half, floor), RailMesh.at(b, sgn * half, floor), RailMesh.at(b, sgn * half, spring), RailMesh.at(a, sgn * half, spring), shade);
            for (let k = 0; k < arch.length - 1; k++) RailMesh.quad(out, RailMesh.at(a, arch[k][0], arch[k][1]), RailMesh.at(b, arch[k][0], arch[k][1]), RailMesh.at(b, arch[k + 1][0], arch[k + 1][1]), RailMesh.at(a, arch[k + 1][0], arch[k + 1][1]), shade);
            this.bed(out, pc, Math.min(j, j + into));
            walked += Math.abs(pc.s[j + into] - pc.s[j]);
            j += into;
        }
        // (over the section's own roof: the land is cut to that, WorldRail.tubes)
        this.cover(out, pc, i, into, half, S.roof);
        const end = RailMesh.frame(pc, j);
        RailMesh.quad(out, RailMesh.at(end, -half, floor), RailMesh.at(end, half, floor), RailMesh.at(end, half, roof), RailMesh.at(end, -half, roof), C.void);
    }

    // The earth over a tunnel's first metres where the land lies lower than its roof: a bank over it in the land's colours,
    // 1:1.5 down to the land at its sides and past its lining. With none the dark lining lay in the open as a black box.
    // On a side where the hill falls away faster than that bank, or a road is in its way, a wall of stone holds the earth
    // from the tube's edge down to the land: the bank ended in the air 10 m out over the lake road before Interlaken
    cover(out, pc, i, into, half, roof) {
        const rows = [], side = half + 0.3, colour = p => (this.colourAt && this.colourAt(p[0], p[2])) || RoadMesh.APRON_LINEAR;
        const land = p => { const y = this.landAt(p[0], p[2]); return y === null ? Infinity : y; };
        // From `p` down along (dx, dz) at 1:1.5 to the land, or to the edge of a road
        const down = (p, dx, dz) => {
            let q = p;
            for (let u = 0; u <= 15 && land(q) < q[1]; u += 0.5) {
                const next = [p[0] + dx * u, p[1] - u / 1.5, p[2] + dz * u];
                if (this.roadIn(next[0], next[2], next[1], next[1]) !== null) break;
                q = next;
            }
            return q;
        };
        const met = q => land(q) > q[1] - RailMesh.BANK_GAP_M, bared = p => land(p) < p[1];
        for (let j = i, walked = 0; j >= 0 && j < pc.n; j += into) {
            const fr = RailMesh.frame(pc, j);
            let up = roof + 0.3;
            if (this.roads) for (const u of [-side, 0, side]) { const p = RailMesh.at(fr, u, 0); this.roads(p[0], p[2], 0.5, r => { if (r.y - fr.y > roof - 0.5) up = Math.min(up, r.y - fr.y - 0.4); }); }
            const l = RailMesh.at(fr, -side, up), r = RailMesh.at(fr, side, up);
            rows.push({ fr, l, r, left: down(l, -fr.rx, -fr.rz), right: down(r, fr.rx, fr.rz), bare: [l, r, RailMesh.at(fr, 0, up)].some(p => land(p) < p[1]) });
            if (walked >= RailMesh.LINING_M || j + into < 0 || j + into >= pc.n) break;
            walked += Math.abs(pc.s[j + into] - pc.s[j]);
        }
        // (a side is the one or the other all along: a bank next to a wall left the end of the bank open)
        const held = {};
        for (const [side, top] of [['left', 'l'], ['right', 'r']]) {
            held[side] = rows.some(row => row.bare && !met(row[side]));
            if (held[side]) for (const row of rows) row[side] = row[top];
        }
        // The stone under the edge from a to b, facing (nx, nz), its foot in the lowest land under it
        const wall = (a, b, nx, nz) => {
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.5)), at = t => a.map((v, k) => v + (b[k] - v) * t);
            for (let k = 0, u = 0; k < n; k++) {
                const p = at(k / n), q = at((k + 1) / n), len = Math.hypot(q[0] - p[0], q[2] - p[2]);
                const foot = c => { const y = Math.min(land(c), land([c[0] + nx * 0.4, 0, c[2] + nz * 0.4])); return Math.min(c[1], Number.isFinite(y) ? y - 0.5 : c[1]); };
                const fp = foot(p), fq = foot(q);
                if (p[1] - fp > 0.01 || q[1] - fq > 0.01) RailMesh.masonry(out, [p[0], fp, p[2]], [q[0], fq, q[2]], q, p, { u: [u, u + len], n: [[nx, nz], [nx, nz]] });
                u += len;
            }
        };
        const quad = (a, b, c, d) => RoadMesh.quad(this.bank, a, b, c, d, [colour(a), colour(b), colour(c), colour(d)]);
        const face = (a, b, c, d) => (into > 0 ? quad(a, b, c, d) : quad(b, a, d, c));
        for (let k = 0; k + 1 < rows.length; k++) {
            const a = rows[k], b = rows[k + 1];
            if (!a.bare && !b.bare) continue;
            face(a.l, b.l, b.r, a.r);
            face(a.left, b.left, b.l, a.l);
            face(a.r, b.r, b.right, a.right);
            if (held.left) wall(a.l, b.l, -a.fr.rx, -a.fr.rz);
            if (held.right) wall(a.r, b.r, a.fr.rx, a.fr.rz);
        }
        const last = rows[rows.length - 1];
        if (!last.bare) return;
        const dx = Math.sin(last.fr.heading) * into, dz = Math.cos(last.fr.heading) * into, { rx, rz } = last.fr;
        const el = down(last.l, dx, dz), er = down(last.r, dx, dz);
        if (!met(el) || !met(er)) {
            for (const [a, b] of [[last.left, last.l], [last.l, last.r], [last.r, last.right]]) if (bared(a) || bared(b)) wall(a, b, dx, dz);
            return;
        }
        face(last.l, el, er, last.r);
        if (held.left) wall(last.l, el, -rx, -rz); else face(last.left, el, el, last.l);
        if (held.right) wall(last.r, er, rx, rz); else face(last.r, er, er, last.right);
    }

    // How far over the land the foot of a tunnel's bank may end and still count as lying on it
    static get BANK_GAP_M() { return 0.3; }

    // A gallery from sample i to j: the roof, the solid wall on the mountain side, pillars and a parapet on the valley
    // side (the higher land 12 m out either side is the mountain's, chosen once for each run)
    gallery(out, pc, i, j, near) {
        const C = RailMesh.COLOUR, S = pc.section;
        const a = RailMesh.frame(pc, i), b = RailMesh.frame(pc, j);
        const half = WorldRail.tubeHalf(pc, i), roof = S.roof, floor = S.formationY - 0.2;
        let run = i;
        while (run > 0 && pc.f[run - 1] & WorldRail.FLAG.gallery) run--;
        const key = `${pc.id}:${run}`;
        if (!this.galleryMemo.has(key)) {
            const fr = RailMesh.frame(pc, run);
            const left = this.landAt(fr.x - fr.rx * (half + 12), fr.z - fr.rz * (half + 12)), right = this.landAt(fr.x + fr.rx * (half + 12), fr.z + fr.rz * (half + 12));
            if (left !== null || right !== null) this.galleryMemo.set(key, (right === null ? -Infinity : right) > (left === null ? -Infinity : left) ? 1 : -1);
        }
        const hill = this.galleryMemo.get(key) || 1;
        const concrete = RailMesh.tint(C.concrete, pc.x[run], pc.z[run], 0.03);
        RailMesh.quad(out, RailMesh.at(a, -half - 0.4, roof), RailMesh.at(b, -half - 0.4, roof), RailMesh.at(b, half + 0.4, roof), RailMesh.at(a, half + 0.4, roof), C.soffit);
        RailMesh.quad(out, RailMesh.at(a, -half - 0.4, roof + 0.7), RailMesh.at(b, -half - 0.4, roof + 0.7), RailMesh.at(b, half + 0.4, roof + 0.7), RailMesh.at(a, half + 0.4, roof + 0.7), concrete);
        for (const sgn of [-1, 1]) RailMesh.quad(out, RailMesh.at(a, sgn * (half + 0.4), roof), RailMesh.at(b, sgn * (half + 0.4), roof), RailMesh.at(b, sgn * (half + 0.4), roof + 0.7), RailMesh.at(a, sgn * (half + 0.4), roof + 0.7), concrete);
        // (none where the road's gallery stands against it and opens this way: the two share that gallery's pillars, and the
        // valley is seen through both. With the wall, every opening of the road's gallery was blocked by stone)
        const shared = this.besideGallery((a.x + b.x) / 2 + hill * half * (a.rx + b.rx) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2 + hill * half * (a.rz + b.rz) / 2);
        // (the wall against the mountain is masonry, as the line's other walls are: seen through the road's own gallery, a flat
        // colour read as blue panels in its openings)
        const back = [RailMesh.at(a, hill * half, floor), RailMesh.at(b, hill * half, floor), RailMesh.at(b, hill * half, roof), RailMesh.at(a, hill * half, roof)];
        if (shared) { /* open */ } else if (near) RailMesh.masonry(out, ...back, { u: [pc.s[i], pc.s[j]], n: [[-hill * a.rx, -hill * a.rz], [-hill * b.rx, -hill * b.rz]] });
        else RailMesh.coursed(out, ...back, concrete, 1.2, 0.05);
        if (!near) return;
        RailMesh.quad(out, RailMesh.at(a, -hill * half, floor), RailMesh.at(b, -hill * half, floor), RailMesh.at(b, -hill * half, 1.0), RailMesh.at(a, -hill * half, 1.0), concrete);
        const every = RailMesh.PILLAR_M;
        for (let s = Math.ceil(pc.s[i] / every) * every; s < pc.s[j]; s += every) {
            const fr = RailMesh.frame(pc, i, (s - pc.s[i]) / (pc.s[j] - pc.s[i]));
            const c = RailMesh.at(fr, -hill * (half + 0.2), (floor + roof) / 2);
            RailMesh.box(out, c[0], c[1], c[2], 0.6, roof - floor, 0.7, fr.heading, concrete);
        }
    }

    // A station's platform along its track, on its side: the top (its edge's band paler), the face to the track, the
    // back down into the land, and both ends
    platform(out, st) {
        const C = RailMesh.COLOUR;
        const pc = this.rail.byId.get(st.piece);
        const { s0, s1, edge, width, top } = st.platform;
        if (!(s1 - s0 > 1)) return;
        const side = -st.side;
        const marks = [s0];
        for (let i = 0; i < pc.n; i++) if (pc.s[i] > s0 + 0.5 && pc.s[i] < s1 - 0.5) marks.push(pc.s[i]);
        marks.push(s1);
        const fr = s => { const p = WorldRail.pointAt(pc, s); const k = Math.min(1, Math.max(0, p.t)); return RailMesh.frame(pc, p.i, k); };
        const band = 0.3;
        for (let k = 0; k + 1 < marks.length; k++) {
            const a = fr(marks[k]), b = fr(marks[k + 1]);
            const u = v => side * v;
            RailMesh.quad(out, RailMesh.at(a, u(edge), top), RailMesh.at(b, u(edge), top), RailMesh.at(b, u(edge + band), top), RailMesh.at(a, u(edge + band), top), C.platformEdge);
            RailMesh.quad(out, RailMesh.at(a, u(edge + band), top), RailMesh.at(b, u(edge + band), top), RailMesh.at(b, u(edge + width), top), RailMesh.at(a, u(edge + width), top), RailMesh.tint(C.platform, a.x, a.z, 0.02));
            RailMesh.quad(out, RailMesh.at(a, u(edge), pc.section.ballastY - 0.1), RailMesh.at(b, u(edge), pc.section.ballastY - 0.1), RailMesh.at(b, u(edge), top), RailMesh.at(a, u(edge), top), C.concreteDark);
            RailMesh.quad(out, RailMesh.at(a, u(edge + width), pc.section.formationY - 1), RailMesh.at(b, u(edge + width), pc.section.formationY - 1), RailMesh.at(b, u(edge + width), top), RailMesh.at(a, u(edge + width), top), C.concrete);
        }
        for (const [s, k] of [[s0, 0], [s1, 1]]) {
            const f = fr(s);
            RailMesh.quad(out, RailMesh.at(f, side * edge, pc.section.formationY - 1), RailMesh.at(f, side * (edge + width), pc.section.formationY - 1), RailMesh.at(f, side * (edge + width), top), RailMesh.at(f, side * edge, top), C.concrete);
        }
        // a shelter in the platform's middle: a roof on two posts
        const mid = fr((s0 + s1) / 2);
        const c = RailMesh.at(mid, side * (edge + width * 0.6), top + 2.7);
        RailMesh.box(out, c[0], c[1], c[2], width * 0.8, 0.18, Math.min(14, (s1 - s0) * 0.5), mid.heading, C.soffit);
        for (const along of [-4, 4]) {
            const p = RailMesh.at(mid, side * (edge + width * 0.75), top + 1.3);
            RailMesh.box(out, p[0] + Math.sin(mid.heading) * along, p[1], p[2] + Math.cos(mid.heading) * along, 0.16, 2.6, 0.16, mid.heading, C.post);
        }
    }

    // A station's building on its pad ({x, z, heading, along, across}), its floor at `floor`: a plastered ground floor,
    // a timbered upper floor, a gable roof with deep eaves over the long sides, windows and a door to the platform;
    // its footing goes down to the land under its corners
    building(out, b, floor) {
        const C = RailMesh.COLOUR;
        const fx = Math.sin(b.heading), fz = Math.cos(b.heading), rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
        const lands = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => this.landAt(b.x + rx * u * b.across / 2 + fx * v * b.along / 2, b.z + rz * u * b.across / 2 + fz * v * b.along / 2)).filter(v => v !== null);
        const low = lands.length ? Math.min(floor - 0.3, ...lands) - 0.4 : floor - 1.5;
        const ground = 3.2, upper = 2.8, eaves = 1.1, pitch = 0.55;
        RailMesh.box(out, b.x, (low + floor) / 2, b.z, b.across + 0.2, floor - low, b.along + 0.2, b.heading, C.stone);
        RailMesh.box(out, b.x, floor + ground / 2, b.z, b.across, ground, b.along, b.heading, RailMesh.tint(C.plaster, b.x, b.z, 0.03));
        RailMesh.box(out, b.x, floor + ground + upper / 2, b.z, b.across, upper, b.along, b.heading, C.timber);
        const top = floor + ground + upper, ridge = top + (b.across / 2 + eaves) * pitch;
        const P = (u, v, y) => [b.x + rx * u + fx * v, y, b.z + rz * u + fz * v];
        const hu = b.across / 2 + eaves, hv = b.along / 2 + eaves * 0.8;
        for (const sgn of [-1, 1]) RailMesh.quad(out, P(sgn * hu, -hv, top - eaves * pitch), P(sgn * hu, hv, top - eaves * pitch), P(0, hv, ridge), P(0, -hv, ridge), RailMesh.tint(C.roof, b.x + sgn, b.z, 0.03));
        // the gables
        for (const v of [-b.along / 2, b.along / 2]) RailMesh.quad(out, P(-b.across / 2, v, top), P(b.across / 2, v, top), P(0, v, ridge - eaves * pitch * 0.2), P(0, v, ridge - eaves * pitch * 0.2), C.timber);
        // windows on the long sides, a door on each
        for (const sgn of [-1, 1]) {
            const u = sgn * (b.across / 2 + 0.03);
            for (let v = -b.along / 2 + 2; v <= b.along / 2 - 2 + 1e-6; v += (b.along - 4) / 3) {
                for (const [y0, y1] of [[floor + 1.0, floor + 2.3], [floor + ground + 0.8, floor + ground + 2.0]]) {
                    // (a pale frame, then the pane set in it)
                    const uf = sgn * (b.across / 2 + 0.03), up = sgn * (b.across / 2 + 0.05);
                    RailMesh.quad(out, P(uf, v - 0.68, y0 - 0.13), P(uf, v + 0.68, y0 - 0.13), P(uf, v + 0.68, y1 + 0.13), P(uf, v - 0.68, y1 + 0.13), C.frame);
                    RailMesh.quad(out, P(up, v - 0.55, y0), P(up, v + 0.55, y0), P(up, v + 0.55, y1), P(up, v - 0.55, y1), C.window);
                }
            }
            RailMesh.quad(out, P(u, -0.7, floor), P(u, 0.7, floor), P(u, 0.7, floor + 2.4), P(u, -0.7, floor + 2.4), C.door);
        }
    }

    // A shed over the tracks (a mapped building the tracks run through: a station's hall, a depot, a canopy): its posts
    // and a low gable roof at the map's height, open at the ends so a train passes
    shed(out, b) {
        const C = RailMesh.COLOUR;
        const fx = Math.sin(b.heading), fz = Math.cos(b.heading), rx = Math.cos(b.heading), rz = -Math.sin(b.heading);
        const y0 = b.y, h = Math.max(5.5, Math.min(12, b.h || 7));
        const P = (u, v, y) => [b.x + rx * u + fx * v, y, b.z + rz * u + fz * v];
        const hu = b.w / 2, hv = b.d / 2, ridge = y0 + h + Math.min(2.5, hu * 0.25);
        for (const sgn of [-1, 1]) RailMesh.quad(out, P(sgn * (hu + 0.4), -hv, y0 + h), P(sgn * (hu + 0.4), hv, y0 + h), P(0, hv, ridge), P(0, -hv, ridge), C.roof);
        for (const sgn of [-1, 1]) for (let v = -hv; v <= hv + 1e-6; v += Math.max(6, b.d / Math.max(1, Math.round(b.d / 8)))) RailMesh.beam(out, P(sgn * hu, v, y0 - 1), P(sgn * hu, v, y0 + h), 0.3, C.post);
    }

    // A level crossing's signs: a crossbuck on a post at the road's edge either side of the track, facing the road
    crossingSigns(out, c) {
        const C = RailMesh.COLOUR;
        const rx = c.rz, rz = -c.rx;
        for (const sgn of [-1, 1]) {
            // (on the road's right as it meets the track, beside its band, back from the track's bed)
            let px = 0, pz = 0, aside = 0.6;
            // (and further out where another road joins there, or a stop's paving lies: one stood in a side road's mouth near
            // Hospental, one among the bikes in the restaurant's yard at Innertkirchen)
            for (; aside <= 6; aside += 0.5) {
                px = c.x + c.rx * sgn * (c.trackHalf + 2) + rx * sgn * (c.half + aside); pz = c.z + c.rz * sgn * (c.trackHalf + 2) + rz * sgn * (c.half + aside);
                if (this.roadIn(px, pz, c.y, c.y + 1, 0.3) === null && !this.pavedAt(px, pz)) break;
            }
            if (aside > 6) continue;
            const heading = Math.atan2(c.rx, c.rz) + (sgn > 0 ? 0 : Math.PI);
            RailMesh.box(out, px, c.y + 1.25, pz, 0.1, 2.5, 0.1, heading, C.post);
            for (const tilt of [0.6, -0.6]) {
                const ax = Math.cos(heading), az = -Math.sin(heading);
                const a = [px - ax * Math.cos(tilt) * 0.6, c.y + 2.3 - Math.sin(tilt) * 0.6, pz - az * Math.cos(tilt) * 0.6];
                const b = [px + ax * Math.cos(tilt) * 0.6, c.y + 2.3 + Math.sin(tilt) * 0.6, pz + az * Math.cos(tilt) * 0.6];
                RailMesh.beam(out, a, b, 0.14, sgn > 0 ? C.signWhite : C.signRed);
            }
        }
    }

    // The bed's top painted once (512 by 512): the left half a standard gauge track (concrete sleepers), the right half a
    // narrow gauge one (timber sleepers), each eight sleepers along over grey-brown ballast of stones in three tones, the
    // rails a dark web with a bright head. Deterministic: a fixed sequence, no random
    static trackTexture() {
        if (RailMesh.trackMap !== undefined) return RailMesh.trackMap;
        if (typeof document === 'undefined') return (RailMesh.trackMap = null);
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 512;
        const g = canvas.getContext('2d');
        let seed = 12345;
        const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        for (const [x0, gauge, top, sleeperLen, sleeperW, wood] of [[0, 1.5, 1.75, 2.6, 0.26, false], [256, 1.06, 1.35, 1.9, 0.22, true]]) {
            const px = m => (m / (2 * top)) * 256;
            g.fillStyle = '#6f6a63';
            g.fillRect(x0, 0, 256, 512);
            for (let k = 0; k < 2600; k++) {
                const t = next();
                g.fillStyle = t < 0.33 ? '#5c5852' : t < 0.66 ? '#86817a' : '#9a958d';
                const r = 1 + next() * 2.5;
                g.beginPath();
                g.arc(x0 + next() * 256, next() * 512, r, 0, Math.PI * 2);
                g.fill();
            }
            for (let k = 0; k < 8; k++) {
                const y = (k + 0.5) * 64, h = (sleeperW / (gauge === 1.5 ? 4.8 : 5.2)) * 512;
                g.fillStyle = wood ? '#4a3d31' : '#8c8a84';
                g.fillRect(x0 + 128 - px(sleeperLen / 2), y - h / 2, px(sleeperLen), h);
                g.fillStyle = wood ? '#3a3027' : '#77756f';
                g.fillRect(x0 + 128 - px(sleeperLen / 2), y + h / 2 - 2, px(sleeperLen), 2);
            }
            for (const sgn of [-1, 1]) {
                const c = x0 + 128 + sgn * px(gauge / 2);
                g.fillStyle = '#3b332d';
                g.fillRect(c - 4, 0, 8, 512);
                g.fillStyle = '#b9bbbe';
                g.fillRect(c - 1.5, 0, 3, 512);
            }
        }
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 8;
        return (RailMesh.trackMap = texture);
    }

    // The mesh of the bed's textured tops (a second draw call of the railway's)
    static trackMesh(track) {
        if (!track || !track.positions.length) return null;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(track.positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(track.colours, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(track.uvs, 2));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        if (!RailMesh.trackMaterial) {
            const map = RailMesh.trackTexture();
            RailMesh.trackMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map, side: THREE.DoubleSide });
            if (typeof LandShade !== 'undefined') LandShade.patch(RailMesh.trackMaterial, { paved: true });
        }
        const mesh = new THREE.Mesh(geometry, RailMesh.trackMaterial);
        mesh.name = 'rail-track';
        mesh.receiveShadow = true;
        mesh.userData.world = 'rail';
        return mesh;
    }

    // Turns each triangle that faces down to face up: a bank is lit by its own face, and one laid the other way round (the
    // bank on one side of every track) was black
    static faceUp({ positions: p, shades: c }) {
        for (let k = 0; k < p.length; k += 9) {
            const ax = p[k + 3] - p[k], az = p[k + 5] - p[k + 2], bx = p[k + 6] - p[k], bz = p[k + 8] - p[k + 2];
            if (az * bx - ax * bz >= 0) continue;
            for (const list of [p, c]) for (let q = 3; q < 6; q++) [list[k + q], list[k + q + 3]] = [list[k + q + 3], list[k + q]];
        }
    }

    // The banks' mesh, in the material of the earth on a tunnel's roof
    static bankMesh(bank) {
        if (!bank || !bank.positions.length) return null;
        RailMesh.faceUp(bank);
        const geometry = RoadMesh.geometry(bank.positions, bank.shades);
        geometry.userData.linearColors = true;
        const mesh = RoadMesh.mesh(geometry, 'rail-bank', RoadMesh.turfMaterial());
        mesh.userData.world = 'rail';
        return mesh;
    }

    // The material of the railway: vertex colours, both sides lit, the world's haze
    // (its shade greyed and its underside lit by the ground, as the roads' structures are: lit by the sky alone a gallery's
    // pillars were violet at dawn and its soffit near black)
    static material() {
        if (RailMesh.shared) return RailMesh.shared;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        if (typeof LandShade !== 'undefined') LandShade.patch(material, { paved: true, weathered: true });
        RailMesh.shared = material;
        return material;
    }

    // The relief's: the same, thinned out before its edge, which is DETAIL_M from where it was made less the DETAIL_STEP_M
    // the bike goes until it is made again
    static reliefMaterial() {
        if (RailMesh.relief) return RailMesh.relief;
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        if (typeof LandShade !== 'undefined') LandShade.patch(material, { paved: true, weathered: true });
        const to = RailMesh.DETAIL_M - RailMesh.DETAIL_STEP_M - 4;
        material.defines = { ...(material.defines || {}), FADE_FROM: (to - 25).toFixed(1), FADE_REACH: to.toFixed(1) };
        return (RailMesh.relief = Scenery.fadeable(material));
    }

    // The mesh of a build's lists, with the station signs near the camera in it (RailMesh.signLists): one mesh, one
    // material, the track's vertices reading the atlas's white row
    static mesh(built, signs = null, name = 'rail') {
        const geometry = new THREE.BufferGeometry();
        const positions = signs ? built.positions.concat(signs.positions) : built.positions;
        const colours = signs ? built.colours.concat(signs.colours) : built.colours;
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        if (signs) {
            const uvs = new Float32Array((positions.length / 3) * 2);
            for (let k = 0; k < built.positions.length / 3; k++) { uvs[k * 2] = signs.white[0]; uvs[k * 2 + 1] = signs.white[1]; }
            uvs.set(signs.uvs, (built.positions.length / 3) * 2);
            geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        }
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, signs ? signs.material : RailMesh.material());
        mesh.name = name;
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.userData.world = 'rail';
        return mesh;
    }

    // The station signs near the camera: a white board on two posts at each end of each platform, the station's name
    // on both faces, from one atlas of every name the world's stations have
    static signLists(stations, rail) {
        if (typeof document === 'undefined' || !rail.stations.length) return null;
        const names = [...new Set(rail.stations.map(st => st.name))].sort();
        if (!RailMesh.atlas || RailMesh.atlas.key !== names.join('|')) {
            const row = 64, canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = row * (names.length + 1);
            const g = canvas.getContext('2d');
            // (row 0 is white: the rest of the railway's vertices read it, so one material draws the signs and the track)
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, 512, row);
            names.forEach((name, n) => {
                const k = n + 1;
                g.fillStyle = '#f2f2ee';
                g.fillRect(0, k * row, 512, row);
                g.strokeStyle = '#1c1c1c';
                g.lineWidth = 4;
                g.strokeRect(3, k * row + 3, 506, row - 6);
                g.fillStyle = '#1c1c1c';
                let size = 40;
                g.font = `600 ${size}px sans-serif`;
                while (g.measureText(name).width > 480 && size > 16) { size -= 2; g.font = `600 ${size}px sans-serif`; }
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText(name, 256, k * row + row / 2 + 2);
            });
            const texture = new THREE.CanvasTexture(canvas);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 4;
            const material = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true, side: THREE.DoubleSide });
            // (the same rules as RailMesh.material: this one draws the near track wherever the world has a station)
            if (typeof LandShade !== 'undefined') LandShade.patch(material, { paved: true, weathered: true });
            RailMesh.atlas = { key: names.join('|'), material, rows: names.length + 1, index: new Map(names.map((n, k) => [n, k + 1])) };
        }
        const A = RailMesh.atlas;
        const positions = [], uvs = [], colours = [];
        const push = (p, uv, c) => { positions.push(...p); uvs.push(...uv); colours.push(...c); };
        const blank = [0.5, 1 - 0.5 / A.rows];
        for (const st of stations) {
            const pc = rail.byId.get(st.piece);
            const k = A.index.get(st.name);
            const v0 = 1 - (k + 1) / A.rows, v1 = 1 - k / A.rows;
            const side = -st.side;
            for (const s of new Set([0.2, 0.8].map(t => st.platform.s0 + (st.platform.s1 - st.platform.s0) * t))) {
                const p = WorldRail.pointAt(pc, s);
                const fr = RailMesh.frame(pc, p.i, Math.max(0, Math.min(1, p.t)));
                const u = side * (st.platform.edge + st.platform.width * 0.55), y = st.y + st.platform.top;
                const fx = Math.sin(fr.heading), fz = Math.cos(fr.heading);
                const c = RailMesh.at(fr, u, y + 2.55);
                const corner = (a, v) => [c[0] + fx * a, c[1] + v, c[2] + fz * a];
                const quad = (a, b, cc, d, uv, col) => {
                    for (const idx of [0, 1, 2, 0, 2, 3]) push([a, b, cc, d][idx], uv[idx], col);
                };
                const w = 1.45, h = 0.24;
                quad(corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h), [[0, v0], [1, v0], [1, v1], [0, v1]], [1, 1, 1]);
                // (the back face reads the right way round from behind)
                quad(corner(w, -h), corner(-w, -h), corner(-w, h), corner(w, h), [[0, v0], [1, v0], [1, v1], [0, v1]], [1, 1, 1]);
                for (const a of [-1.2, 1.2]) {
                    const base = [c[0] + fx * a, y, c[2] + fz * a];
                    const out = { positions: [], colours: [] };
                    RailMesh.box(out, base[0], y + 1.3, base[2], 0.08, 2.6, 0.08, fr.heading, [0.4, 0.4, 0.42]);
                    for (let n = 0; n < out.positions.length / 3; n++) push(out.positions.slice(n * 3, n * 3 + 3), blank, out.colours.slice(n * 3, n * 3 + 3));
                }
            }
        }
        return { positions, uvs, colours, material: A.material, white: blank };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RailMesh };
