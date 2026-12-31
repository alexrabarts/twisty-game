// Paragliders: the wings over the slope between the lake and Interlaken, and the ones that land on the playing field in
// the middle of the town, as they do on any dry day there.
//
// Two kinds of flight, both at a paraglider's own speed and sink:
//   - soaring: long figures of eight along the slope to the rider's right, a little over the ground, every turn made
//     away from the hill (the rule there, and what keeps a wing in the lift band)
//   - landing: a glide from the slope to the field, turns over it to lose the height left, a straight last leg into the
//     wind, a flare, and the wing falls behind its pilot, who stands and then bundles it up
// A pilot who has landed stays while the camera could see them go. Each wing is one mesh with its colours in its
// vertices, so all of them are a few dozen draws, and only where they are in view.
class Paragliders {
    // By world folder and stage: where along the ride (metres from its start) wings soar, and the field: its middle, the
    // way of the last leg (game heading) and where the landing wings come from
    static get SITES() {
        return Object.freeze({
            'iseltwald-lauterbrunnen': Object.freeze({
                soar: Object.freeze({ from: 6600, to: 18600, every: 720 }),
                field: Object.freeze({ x: -55870, z: -5590, heading: Math.PI, from: Object.freeze({ x: -55250, z: -6750 }), wings: 6 })
            })
        });
    }
    // Metres a second through the air, metres forward for one down, the radius of a turn over the field, the length of the
    // straight last leg, and the metres from the pilot up to the wing
    static get FLIGHT() { return Object.freeze({ speed: 10.5, glide: 7.2, turnR: 52, finalM: 150, lineM: 8, overM: 40, reachM: 4500 }); }
    // Seconds: between two landings, for the wing to fall, before it is bundled up, for that, and to grow into view far off
    static get TIMES() { return Object.freeze({ apart: 38, fall: 2.6, stand: 14, bundle: 6, grow: 5 }); }
    // The camera's distance past which a pilot on the field may go and fly again
    static get AWAY_M() { return 700; }

    static get COLOURS() {
        return Object.freeze([
            [[0.86, 0.12, 0.08], [0.95, 0.94, 0.9]], [[0.98, 0.62, 0.05], [0.12, 0.2, 0.45]], [[0.08, 0.36, 0.75], [0.96, 0.95, 0.92]],
            [[0.45, 0.75, 0.12], [0.08, 0.28, 0.2]], [[0.96, 0.9, 0.16], [0.86, 0.16, 0.1]], [[0.05, 0.6, 0.66], [0.98, 0.55, 0.12]],
            [[0.94, 0.94, 0.92], [0.85, 0.1, 0.3]], [[0.5, 0.16, 0.55], [0.97, 0.75, 0.2]]
        ]);
    }

    constructor(env) {
        this.env = env;
        this.group = new THREE.Group();
        this.group.name = 'world-paragliders';
        this.time = 0;
        this.soaring = [];
        this.landing = [];
        this.made = [];
        const site = env.stage && Paragliders.SITES[env.stage.id];
        if (!site || !env.data || !env.data.far) return;
        this.wingMaterial = LandShade.haze(Paragliders.cloth(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
        this.bodyMaterial = LandShade.haze(new THREE.MeshLambertMaterial({ vertexColors: true }));
        this.lineMaterial = LandShade.haze(new THREE.LineBasicMaterial({ color: 0x2a2a2c, transparent: true, opacity: 0.4 }));
        this.made.push(this.wingMaterial, this.bodyMaterial, this.lineMaterial);
        this.seated = this.keep(Paragliders.pilot(true));
        this.standing = this.keep(Paragliders.pilot(false));
        this.landed = this.keep(Paragliders.pilot(false, true));
        this.lines = this.keep(Paragliders.lineGeometry());
        let k = 0;
        for (const path of this.soarPaths(site.soar)) this.soaring.push({ ...this.wing(k++), path });
        const field = site.field;
        for (let i = 0; i < field.wings; i++) {
            const path = this.landingPath(field, i);
            // (the first is on its last turns as the ride starts, and one follows another)
            this.landing.push({ ...this.wing(k++), path, at: path.length - 420 - i * Paragliders.TIMES.apart * Paragliders.FLIGHT.speed, down: 0 });
        }
    }

    // The wing's thin cloth lets the light through: from below, where nearly all of them are seen from, it glows in its own
    // colour (lit from outside alone it was a black shape against the sky)
    static cloth(material) {
        material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.5;');
        };
        material.customProgramCacheKey = () => 'paraglider-cloth';
        return material;
    }

    keep(thing) { this.made.push(thing); return thing; }

    // The land under a wing: the tile where one is loaded, else the far grid
    land(x, z) {
        const near = this.env.ground && this.env.ground.tileHeight ? this.env.ground.tileHeight(x, z) : null;
        return near !== null && near !== undefined ? near : (this.env.data.farHeight(x, z) || 0);
    }

    // One wing with its pilot: { group, canopy, lines, seated, standing, phase, bank }
    wing(k) {
        const colours = Paragliders.COLOURS[k % Paragliders.COLOURS.length];
        const group = new THREE.Group(), lift = Paragliders.FLIGHT.lineM;
        group.rotation.order = 'YXZ';
        group.name = 'paraglider';
        const canopy = new THREE.Mesh(this.keep(Paragliders.canopyGeometry(colours, k % 3)), this.wingMaterial);
        canopy.position.y = lift;
        const lines = new THREE.LineSegments(this.lines, this.lineMaterial);
        const seated = new THREE.Mesh(this.seated, this.bodyMaterial), standing = new THREE.Mesh(this.standing, this.bodyMaterial);
        standing.visible = false;
        canopy.castShadow = seated.castShadow = standing.castShadow = true;
        group.add(canopy, lines, seated, standing);
        this.group.add(group);
        return { group, canopy, lines, seated, standing, phase: k * 1.7, bank: 0, heading: 0 };
    }

    // A closed or open row of points [[x, y, z]] with the metres to each (`s`)
    static measured(points) {
        const s = [0];
        for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][2] - points[i - 1][2]));
        return { points, s, length: s[s.length - 1], hint: 0 };
    }

    static at(path, metres, out = [0, 0, 0]) {
        const { points, s } = path, m = Math.max(0, Math.min(path.length, metres));
        let lo = 0, hi = s.length - 1;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= m) lo = mid; else hi = mid; }
        const t = s[hi] > s[lo] ? (m - s[lo]) / (s[hi] - s[lo]) : 0, a = points[lo], b = points[hi];
        for (let i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * t;
        return out;
    }

    // The figures of eight over the slope to the right of the ride: one or two wings to a place, along the hill's contour
    soarPaths({ from, to, every }) {
        const { env } = this, out = [], start = env.startS || 0, far = (x, z) => env.data.farHeight(x, z);
        for (let m = from, k = 0; m <= to; m += every, k++) {
            const p = env.route.sample(start + m);
            const rx = -Math.cos(p.heading), rz = Math.sin(p.heading);
            let place = null;
            for (let d = 150; d <= 1100 && !place; d += 30) {
                const x = p.x + rx * d, z = p.z + rz * d, y = far(x, z);
                if (y !== null && y > p.y + 75 + (k % 3) * 45) place = { x, z };
            }
            if (!place) continue;
            const step = 120, gx = (far(place.x + step, place.z) || 0) - (far(place.x - step, place.z) || 0), gz = (far(place.x, place.z + step) || 0) - (far(place.x, place.z - step) || 0);
            const g = Math.hypot(gx, gz) || 1, ox = -gx / g, oz = -gz / g;
            for (let n = 0; n < 1 + (k % 2); n++) {
                const along = 170 + ((k * 53 + n * 71) % 90), across = 48 + ((k * 31) % 22), cx = place.x + ox * (70 + n * 40), cz = place.z + oz * (70 + n * 40);
                const points = [];
                for (let i = 0; i <= 96; i++) {
                    const a = (i / 96) * Math.PI * 2, u = Math.sin(a) * along, v = -Math.sin(2 * a) * across;
                    points.push([cx - oz * u + ox * v, 0, cz + ox * u + oz * v]);
                }
                const top = Math.max(...points.map(q => far(q[0], q[2]) || 0)) + Paragliders.FLIGHT.overM + n * 38 + (k % 4) * 9;
                points.forEach((q, i) => { q[1] = top + 7 * Math.sin((i / 96) * Math.PI * 4 + k); });
                out.push(Paragliders.measured(points));
            }
        }
        return out;
    }

    // The way down to the field for its wing `i`: from the slope, round over the field until its height is used, the last leg
    landingPath(field, i) {
        const F = Paragliders.FLIGHT, h = field.heading, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h), r = F.turnR;
        const side = ((i * 3) % field.wings) - (field.wings - 1) / 2, ahead = ((i * 5) % 7) * 7 - 20;
        const tx = field.x + lx * side * 17 + fx * ahead, tz = field.z + lz * side * 17 + fz * ahead;
        const qx = tx - fx * F.finalM, qz = tz - fz * F.finalM, cx = qx + lx * r, cz = qz + lz * r;
        const from = { x: field.from.x + i * 45, z: field.from.z - i * 30 };
        // (a left turn: the pilot is on the circle's right, and the way in touches it going the same way round)
        const place = a => [cx - Math.cos(a) * r, 0, cz + Math.sin(a) * r], dx = cx - from.x, dz = cz - from.z, away = Math.hypot(dx, dz);
        const join = Math.atan2(dx, dz) - Math.asin(Math.min(1, r / away)), over = Math.max(...[0.1, 0.3, 0.5].map(t => (this.env.data.farHeight(from.x + dx * t, from.z + dz * t) || 0)));
        const floor = this.land(tx, tz), high = Math.max(170, (this.env.data.farHeight(from.x, from.z) || 0) + 60 - floor, over + 30 - floor);
        const turn = ((h - join) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2), straight = Math.sqrt(away * away - r * r) + F.finalM;
        const rounds = Math.max(1, Math.round(((high * F.glide - straight) / r - turn) / (Math.PI * 2)));
        const points = [[from.x, 0, from.z]], sweep = turn + rounds * Math.PI * 2, n = Math.ceil(sweep / 0.12);
        for (let k = 0; k <= n; k++) points.push(place(join + (sweep * k) / n));
        for (let k = 1; k <= 12; k++) points.push([qx + fx * F.finalM * k / 12, 0, qz + fz * F.finalM * k / 12]);
        const path = Paragliders.measured(points);
        path.points.forEach((p, k) => { p[1] = floor + (path.length - path.s[k]) * (high / path.length); });
        path.floor = floor;
        path.heading = h;
        return path;
    }

    // Sets a wing on its path, its heading along it, banked for its turn: tan(bank) = v² / (r g)
    fly(w, metres, dt) {
        const F = Paragliders.FLIGHT, p = Paragliders.at(w.path, metres, this.p || (this.p = [0, 0, 0]));
        const a = Paragliders.at(w.path, metres - 6, this.a || (this.a = [0, 0, 0])), b = Paragliders.at(w.path, metres + 6, this.b || (this.b = [0, 0, 0]));
        const heading = Math.atan2(b[0] - a[0], b[2] - a[2]);
        let turn = heading - w.heading;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        if (dt > 0 && Math.abs(turn) < 0.6) {
            const rate = turn / dt, bank = Math.max(-0.6, Math.min(0.6, Math.atan(F.speed * rate / 9.81)));
            w.bank += (bank - w.bank) * Math.min(1, dt * 1.4);
        }
        w.heading = heading;
        w.group.position.set(p[0], p[1], p[2]);
        // (never quite still: the air moves the wing over its pilot)
        const sway = Math.sin(this.time * 1.1 + w.phase) * 0.035;
        w.group.rotation.set(Math.sin(this.time * 0.7 + w.phase) * 0.03, heading, -w.bank + sway);
    }

    update(dt, camera) {
        if (!this.soaring.length && !this.landing.length) return;
        this.time += dt;
        const F = Paragliders.FLIGHT, T = Paragliders.TIMES;
        const reach = w => Math.hypot(w.group.position.x - camera.x, w.group.position.z - camera.z);
        for (const w of this.soaring) {
            w.at = ((w.at === undefined ? (w.phase * 97) % w.path.length : w.at) + dt * F.speed) % w.path.length;
            this.fly(w, w.at, dt);
            this.show(w, reach(w), 1);
        }
        for (const w of this.landing) {
            if (w.at < w.path.length) {
                w.at += dt * F.speed;
                if (w.at < 0) { w.group.visible = false; continue; }
                const left = w.path.length - w.at;
                this.fly(w, w.at, dt);
                // The flare: the wing is braked behind the pilot, whose legs come down for the ground
                if (left < 60 && !w.standing.visible) { w.standing.visible = true; w.seated.visible = false; }
                const flare = Math.max(0, 1 - left / 14);
                w.group.rotation.x -= flare * 0.2;
                if (left < 40) w.group.rotation.z *= left / 40;
                w.group.position.y = Math.max(w.group.position.y, this.land(w.group.position.x, w.group.position.z));
                this.show(w, reach(w), Math.min(1, w.at / (F.speed * T.grow)));
                continue;
            }
            w.down += dt;
            this.settle(w);
            const d = reach(w);
            this.show(w, d, 1);
            if (w.down > T.fall + T.stand + T.bundle && d > Paragliders.AWAY_M) this.again(w);
        }
    }

    show(w, d, grown) {
        w.group.visible = d < Paragliders.FLIGHT.reachM && grown > 0;
        w.group.scale.setScalar(Math.max(0.01, grown));
        w.lines.visible = d < 260 && !w.down;
    }

    // On the ground: the wing comes down behind its pilot on its lines, lies there, and is gathered into a bundle
    settle(w) {
        const T = Paragliders.TIMES, L = Paragliders.FLIGHT.lineM, ease = t => t * t * (3 - 2 * t);
        if (w.down > T.fall) w.standing.geometry = this.landed;
        const fall = Math.min(1, w.down / T.fall), a = fall * fall * (Math.PI / 2 - 0.03);
        const bundle = ease(Math.max(0, Math.min(1, (w.down - T.fall - T.stand) / T.bundle)));
        const g = w.group;
        g.position.y = this.land(g.position.x, g.position.z);
        g.rotation.set(0, w.path.heading, 0);
        const back = Math.sin(a) * L * (1 - bundle * 0.87);
        const bx = g.position.x - Math.sin(w.path.heading) * back, bz = g.position.z - Math.cos(w.path.heading) * back;
        const slope = this.land(bx, bz) - g.position.y;
        w.canopy.position.set(0, Math.cos(a) * L + (0.32 + slope) * fall, -back);
        w.canopy.rotation.x = -Math.sin(fall * Math.PI) * 0.5;
        w.canopy.scale.set((1 - 0.12 * fall) * (1 - bundle * 0.9), 1 - 0.86 * fall + bundle * 0.4, 1 - bundle * 0.72);
    }

    again(w) {
        w.at = -Paragliders.TIMES.apart * Paragliders.FLIGHT.speed;
        w.down = 0;
        w.bank = 0;
        w.canopy.position.set(0, Paragliders.FLIGHT.lineM, 0);
        w.canopy.rotation.set(0, 0, 0);
        w.canopy.scale.set(1, 1, 1);
        w.seated.visible = true;
        w.standing.visible = false;
        w.standing.geometry = this.standing;
    }

    dispose() {
        for (const one of this.made) one.dispose();
        this.made = [];
        this.soaring = [];
        this.landing = [];
        if (this.group.parent) this.group.parent.remove(this.group);
    }

    // The arc of the wing at `t` (-1 the right tip, 1 the left): its middle at the origin, the tips below it
    static rib(t) {
        const R = 6.1, a = t * 1.08, chord = 3.15 * Math.sqrt(Math.max(0.03, 1 - 0.94 * t * t));
        return { x: R * Math.sin(a), y: R * (Math.cos(a) - 1), nx: Math.sin(a), ny: Math.cos(a), chord, back: -0.55 * t * t };
    }

    // The wing: cells that swell between their ribs, open mouths under the leading edge, in two colours by one of three
    // patterns (a band behind the leading edge, tips, a chevron)
    static canopyGeometry([main, second], pattern) {
        const CELLS = 22, U = [0, 0.03, 0.12, 0.3, 0.55, 0.8, 1], THICK = [0, 0.055, 0.105, 0.125, 0.095, 0.045, 0];
        const positions = [], colours = [], mouth = [0.05, 0.05, 0.06], dark = c => c.map(v => v * 0.86);
        const point = (t, k, under, swell) => {
            const r = Paragliders.rib(t), up = THICK[k] * r.chord * swell * (under ? -0.32 : 1);
            return [r.x + r.nx * up, r.y + r.ny * up, (0.36 - U[k]) * r.chord + r.back];
        };
        const paint = (t, k) => {
            const at = Math.abs(t);
            if (pattern === 0) return U[k] < 0.3 ? second : main;
            if (pattern === 1) return at > 0.58 ? second : main;
            return Math.abs(U[k] - 0.15 - at * 0.8) < 0.16 ? second : main;
        };
        const face = (a, b, c, d, colour) => { for (const p of [a, b, c, a, c, d]) { positions.push(...p); colours.push(...colour); } };
        for (let i = 0; i < CELLS * 2; i++) {
            const t0 = i / CELLS - 1, t1 = (i + 1) / CELLS - 1, s0 = i % 2 ? 1.16 : 0.92, s1 = i % 2 ? 0.92 : 1.16, mid = (t0 + t1) / 2;
            for (let k = 0; k + 1 < U.length; k++) {
                face(point(t0, k, false, s0), point(t1, k, false, s1), point(t1, k + 1, false, s1), point(t0, k + 1, false, s0), paint(mid, k));
                face(point(t1, k, true, s1), point(t0, k, true, s0), point(t0, k + 1, true, s0), point(t1, k + 1, true, s1), k === 1 && Math.abs(mid) < 0.9 ? mouth : dark(paint(mid, k)));
            }
        }
        return Paragliders.geometry(positions, colours);
    }

    // The lines, from each riser out to the wing (`lineM` over the pilot)
    static lineGeometry() {
        const positions = [], L = Paragliders.FLIGHT.lineM;
        for (const side of [-1, 1]) for (const [z, u] of [[0.06, 0.08], [0, 0.42], [-0.06, 0.8]]) {
            const knot = [side * 1.25, L * 0.62, (0.36 - u) * 1.5];
            positions.push(side * 0.22, 0.45, z, ...knot);
            for (let k = 0; k < 6; k++) {
                const r = Paragliders.rib(side * (0.06 + k * 0.178));
                positions.push(...knot, r.x, r.y + L, (0.36 - u) * r.chord + r.back);
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        return g;
    }

    static geometry(positions, colours) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        const c = new THREE.Color();
        const linear = [];
        for (let i = 0; i < colours.length; i += 3) { c.setRGB(colours[i], colours[i + 1], colours[i + 2]).convertSRGBToLinear(); linear.push(c.r, c.g, c.b); }
        g.setAttribute('color', new THREE.Float32BufferAttribute(linear, 3));
        g.userData.linearColors = true;
        g.computeVertexNormals();
        return g;
    }

    // The pilot in the harness, hands up at the brakes: seated in flight (the origin at the seat's hang point), or on
    // their feet (the origin at the soles),
    // the hands `down` once the wing lies behind them
    static pilot(seated, down = false) {
        const positions = [], normals = [], colours = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
        const put = (g, matrix, colour) => {
            const flat = g.toNonIndexed().applyMatrix4(matrix), P = flat.attributes.position, N = flat.attributes.normal;
            c.setRGB(...colour).convertSRGBToLinear();
            for (let i = 0; i < P.count; i++) { positions.push(P.getX(i), P.getY(i), P.getZ(i)); normals.push(N.getX(i), N.getY(i), N.getZ(i)); colours.push(c.r, c.g, c.b); }
        };
        const limb = (a, b, r0, r1, colour) => {
            const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), along = to.clone().sub(from), length = along.length();
            q.setFromUnitVectors(up, along.normalize());
            put(new THREE.CylinderGeometry(r1, r0, length, 8), m.compose(from.clone().add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), colour);
            put(new THREE.SphereGeometry(r1, 8, 6), m.makeTranslation(to.x, to.y, to.z), colour);
        };
        const ball = (at, r, colour) => put(new THREE.SphereGeometry(1, 12, 8), m.compose(new THREE.Vector3(...at), q.identity(), new THREE.Vector3(...r)), colour);
        const jacket = [0.16, 0.2, 0.3], trousers = [0.2, 0.21, 0.22], harness = [0.09, 0.09, 0.1], helmet = [0.88, 0.88, 0.86], boot = [0.12, 0.1, 0.09];
        const base = seated ? 0 : 0.92, lean = seated ? -0.16 : 0.03;
        limb([0, base, 0], [0, base + 0.5, lean], 0.155, 0.17, jacket);
        ball([0, base + 0.76, lean + 0.02], [0.125, 0.15, 0.145], helmet);
        ball([0, base + 0.74, lean + 0.09], [0.09, 0.07, 0.09], [0.1, 0.1, 0.12]);
        for (const side of [-1, 1]) {
            const elbow = down ? [side * 0.26, base + 0.2, lean - 0.04] : [side * 0.34, base + 0.62, lean + 0.1], hand = down ? [side * 0.24, base - 0.02, lean + 0.12] : [side * 0.27, base + 0.88, lean + 0.12];
            limb([side * 0.19, base + 0.47, lean], elbow, 0.055, 0.05, jacket);
            limb(elbow, hand, 0.05, 0.04, jacket);
            if (seated) {
                limb([side * 0.1, 0.02, 0.05], [side * 0.11, 0.1, 0.48], 0.085, 0.07, trousers);
                limb([side * 0.11, 0.1, 0.48], [side * 0.1, -0.12, 0.86], 0.065, 0.05, trousers);
                ball([side * 0.1, -0.12, 0.93], [0.055, 0.1, 0.08], boot);
            } else {
                limb([side * 0.1, 0.92, 0], [side * 0.12, 0.5, side * 0.07], 0.085, 0.07, trousers);
                limb([side * 0.12, 0.5, side * 0.07], [side * 0.12, 0.09, side * 0.1], 0.065, 0.055, trousers);
                ball([side * 0.12, 0.06, side * 0.1 + 0.05], [0.055, 0.06, 0.13], boot);
            }
        }
        // (the harness: the seat's thick back, that hangs under a pilot who flies and behind one who stands)
        if (seated) ball([0, 0.06, -0.12], [0.23, 0.22, 0.34], harness); else ball([0, base + 0.16, -0.24], [0.22, 0.34, 0.19], harness);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        g.userData.linearColors = true;
        return g;
    }
}
