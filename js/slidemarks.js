// The marks a crash leaves on the ground: scratches of metal and a rider's smear on a hard road, torn earth in the grass, the
// tyres of a car pushed aside, and the track of a bike that is ridden over a meadow. All of them are one mesh laid on the
// ground, and they stay until the leg ends or the oldest give their room to new ones.
//
// Also the one rule for what is hard and what is soft underfoot (SlideMarks.softAt): a slide is stopped sooner on soft
// ground (SOFT_GRIP), and metal throws sparks off a hard road and dirt out of the grass.
class SlideMarks {
    // Pieces held at once; a trail's step, and the gap that ends it (m); how long a place may be off the ground in one trail (s)
    static get MOST() { return 2600; }
    static get STEP_M() { return 0.12; }
    static get GAP_M() { return 2.5; }
    static get OFF_S() { return 0.09; }
    // Over the ground (m), and how far from the first mark the mesh reaches before it starts again
    static get LIFT_M() { return 0.02; }
    static get REACH_M() { return 1500; }
    static get SOFT_GRIP() { return 1.35; }
    // Linear colour, half width (m) and how strong, by what slides and on what. A bike on its side touches at several
    // places, each its own scratch
    static get LOOK() {
        return {
            hard: { metal: [[0.36, 0.35, 0.33], 0.022, 0.75], rider: [[0.2, 0.19, 0.18], 0.13, 0.3], tyre: [[0.008, 0.008, 0.009], 0.1, 0.6] },
            soft: { metal: [[0.055, 0.034, 0.018], 0.11, 0.9], rider: [[0.06, 0.042, 0.02], 0.16, 0.6], tyre: [[0.05, 0.034, 0.018], 0.07, 0.65] }
        };
    }

    // Whether the ground at (x, z) is soft: off the ride's carriageway, every side road, way and paved place. `near` a
    // row of the ride near it
    static softAt(env, x, z, near = null) {
        const route = env && env.route, ground = env && env.ground;
        if (!env || !env.isWorld || !route || !route.points || route.points.length < 2 || !ground || !ground.sideRoadY) return false;
        const last = route.points.length - 2, from = near === null ? 0 : Math.max(0, Math.min(last, near - 40)), to = near === null ? last : Math.max(0, Math.min(last, near + 40));
        const on = route.nearestSegment(x, z, from, to, SlideMarks.on || (SlideMarks.on = {}));
        if (on.distance <= on.width / 2 + 0.1) return false;
        if (ground.sideRoadY(x, z) !== null || (ground.access && ground.access.pathAt(x, z))) return false;
        if (env.town && env.town.pavedShare(x, z) > 0.5) return false;
        const y = ground.groundY(x, z, null);
        return !(env.pavedAt && Number.isFinite(y) && env.pavedAt(x, z, y));
    }

    constructor(env) {
        const n = SlideMarks.MOST, geometry = new THREE.BufferGeometry(), index = new Uint16Array(n * 12), up = new Float32Array(n * 18);
        this.env = env;
        this.position = new Float32Array(n * 18);
        this.colour = new Float32Array(n * 24);
        // (each face up)
        for (let k = 0; k < n; k++) {
            const a = k * 6;
            index.set([a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5], k * 12);
        }
        for (let k = 1; k < up.length; k += 3) up[k] = 1;
        geometry.setIndex(new THREE.BufferAttribute(index, 1));
        geometry.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
        geometry.setAttribute('normal', new THREE.BufferAttribute(up, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(this.colour, 4).setUsage(THREE.DynamicDrawUsage));
        geometry.userData.linearColors = true;
        // (one piece of no size from the start, so its shader is made with the leg and not in the first crash)
        geometry.setDrawRange(0, 12);
        const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.name = 'slide-marks';
        this.mesh.frustumCulled = false;
        this.mesh.userData.skipCulling = true;
        this.mesh.receiveShadow = true;
        this.mesh.renderOrder = 1;
        this.t = 0;
        this.kinds = new Map();
        this.clear();
    }

    clear() {
        this.trails = new Map();
        this.count = this.next = 0;
        this.base = null;
        this.position.fill(0);
        this.colour.fill(0);
        for (const name of ['position', 'color']) this.mesh.geometry.attributes[name].needsUpdate = true;
        this.mesh.geometry.setDrawRange(0, 12);
    }

    // softAt, held by the half metre: a slide asks for the same few places many times
    soft(x, z, near = null) {
        const key = `${Math.round(x * 2)},${Math.round(z * 2)}`;
        if (!this.kinds.has(key)) {
            if (this.kinds.size > 3000) this.kinds.clear();
            this.kinds.set(key, SlideMarks.softAt(this.env, x, z, near));
        }
        return this.kinds.get(key);
    }

    // The place `key` of a thing touches the ground at (x, y, z): its trail goes on to there. `what` a row of LOOK
    touch(key, x, y, z, what, near = null, strong = 1) {
        const S = SlideMarks, last = this.trails.get(key);
        if (last && this.t - last.t <= S.OFF_S) {
            const dx = x - last.x, dz = z - last.z, d = Math.hypot(dx, dz);
            if (d < S.STEP_M) { last.t = this.t; return; }
            if (d < S.GAP_M && Math.abs(y - last.y) < d) {
                const [rgb, half, strength] = S.LOOK[this.soft(x, z, near) ? 'soft' : 'hard'][what];
                // (uneven in width and strength, as what scrapes hops and digs)
                const w = half * (0.7 + 0.6 * Math.random()), a = Math.min(1, strength * strong * (0.55 + 0.6 * Math.random()));
                const edge = { x, y, z, lx: dz / d * w, lz: -dx / d * w, a };
                if (!last.edge) last.edge = { x: last.x, y: last.y, z: last.z, lx: edge.lx, lz: edge.lz, a: 0 };
                this.piece(last.edge, edge, rgb);
                Object.assign(last, { x, y, z, t: this.t, edge });
                return;
            }
        }
        this.trails.set(key, { x, y, z, t: this.t, edge: null });
    }

    piece(from, to, rgb) {
        const S = SlideMarks, { geometry } = this.mesh;
        if (this.base && Math.hypot(to.x - this.base.x, to.z - this.base.z) > S.REACH_M) this.clear();
        if (!this.base) { this.base = { x: Math.round(to.x), y: Math.round(to.y), z: Math.round(to.z) }; this.mesh.position.set(this.base.x, this.base.y, this.base.z); this.mesh.updateMatrix(); this.mesh.updateMatrixWorld(true); }
        const k = this.next, { base } = this;
        let p = k * 18, c = k * 24;
        // (across it: faint at both edges, strong in the middle)
        for (const e of [from, to]) for (const side of [-1, 0, 1]) {
            this.position[p++] = e.x + e.lx * side - base.x; this.position[p++] = e.y + S.LIFT_M - base.y; this.position[p++] = e.z + e.lz * side - base.z;
            this.colour[c++] = rgb[0]; this.colour[c++] = rgb[1]; this.colour[c++] = rgb[2]; this.colour[c++] = side ? e.a * 0.12 : e.a;
        }
        geometry.attributes.position.addUpdateRange(k * 18, 18);
        geometry.attributes.color.addUpdateRange(k * 24, 24);
        geometry.attributes.position.needsUpdate = geometry.attributes.color.needsUpdate = true;
        this.next = (k + 1) % S.MOST;
        this.count = Math.min(S.MOST, this.count + 1);
        geometry.setDrawRange(0, this.count * 12);
    }

    // The places of an outline (`points`, moved by `put`) that are on the ground, a hand apart at the least
    outline(key, points, put, ground, near) {
        const at = this.at || (this.at = new THREE.Vector3()), low = this.low || (this.low = []);
        low.length = 0;
        let least = Infinity;
        points.forEach((point, i) => { put(at, point); low.push({ i, x: at.x, y: at.y, z: at.z }); least = Math.min(least, at.y); });
        const held = [];
        for (const q of low) {
            if (q.y > least + 0.25 || held.length > 6 || held.some(h => Math.hypot(h.x - q.x, h.z - q.z) < 0.22)) continue;
            const y = ground(q.x, q.z);
            if (!Number.isFinite(y) || Math.abs(q.y - y) > 0.035) continue;
            held.push(q);
            this.touch(`${key}:${q.i}`, q.x, y, q.z, 'metal', near);
        }
    }

    body(key, body, ground, near) { this.outline(key, body.points, (at, point) => at.copy(point.r).applyQuaternion(body.q).add(body.c), ground, near); }

    doll(key, doll, near) {
        doll.points.forEach((point, i) => {
            if (!point.on) return;
            const y = doll.ground(point.p.x, point.p.z);
            // (his trunk smears, his hands and feet only brush)
            if (Number.isFinite(y)) this.touch(`${key}:${i}`, point.p.x, y, point.p.z, 'rider', near, i === 1 || i === 2 ? 1 : 0.35);
        });
    }

    // Each frame: what slides now, the player's bike and rider and all a crash set going (Wreck.Scene), and the rear
    // tyre of a bike ridden over soft ground
    update(dt, v, wreck) {
        if (!(dt > 0) || !v || !v.position) return;
        this.t += dt;
        if (this.trails.size > 400) for (const [key, trail] of this.trails) if (this.t - trail.t > 1) this.trails.delete(key);
        const near = v.currentRoadSegment === undefined ? null : v.currentRoadSegment, pace = v.velocity ? Math.hypot(v.velocity.x, v.velocity.z) : 0;
        if (v.crashed) {
            const { fall } = v;
            if (fall && pace > 0.6 && !v.fallingOffCliff) {
                if (fall.body) this.body('bike', fall.body, fall.body.ground, near);
                else if (fall.hull) {
                    v.group.updateMatrixWorld(true);
                    this.outline('bike', fall.hull, (at, point) => at.copy(point).applyMatrix4(v.group.matrixWorld), fall.ground, near);
                }
            }
            const rf = v.riderFall;
            if (rf && rf.on && rf.doll) this.doll('rider', rf.doll, near);
        } else if (v.skidShare > 0.2 && !v.isJumping && pace > 1) {
            // (a bicycle's locked rear wheel draws its line on any ground)
            const at = v.rearSpot();
            // (the road is drawn a little over the ground the bike is on)
            this.touch('tyre', at.x, at.y + (v.runoff ? 0 : RoadMesh.LIFT_M), at.z, 'tyre', near, 0.6 + 0.8 * v.skidShare);
        } else if (v.runoff && !v.pickup && !v.isJumping && pace > 1.5) {
            const back = 0.68, x = v.position.x - Math.sin(v.yawAngle) * back, z = v.position.z - Math.cos(v.yawAngle) * back;
            if (this.soft(x, z, near)) this.touch('tyre', x, v.position.y, z, 'tyre', near, 0.7);
        }
        for (const [n, one] of ((wreck && wreck.bodies) || []).entries()) {
            const going = Math.hypot(one.vx, one.vz);
            if (one.body && going > 0.6) this.body(`b${n}`, one.body, one.body.ground, near);
            if (one.doll) this.doll(`r${n}`, one.doll, near);
            if (one.kind === 'bike' || going < 1) continue;
            const size = CrashPhysics.kindOf(one.kind), p = one.group.position, yaw = one.group.rotation.y, s = Math.sin(yaw), c = Math.cos(yaw);
            for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
                const l = a * size.length * 0.31, w = b * size.width * 0.42, x = p.x + s * l + c * w, z = p.z + c * l - s * w, y = wreck.ground(x, z);
                if (Number.isFinite(y)) this.touch(`w${n}:${a}${b}`, x, y, z, 'tyre', near);
            }
        }
    }

    dispose() {
        if (this.mesh.parent) this.mesh.parent.remove(this.mesh);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { SlideMarks };
