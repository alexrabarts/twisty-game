// Off the bike and on foot, in a world ride. Where the bike stands still, KEY (or the hint's button) gets the rider off,
// and he walks where the land lets him: up to a wall, a house or a slope too steep to climb, and no further from the
// bike than REACH_M. KEY again, anywhere, puts him back on it. A ride's clock runs on under it: a walk costs its time.
//
//   OnFoot         the walk: where the walker is, which way he faces, the pace of his legs. No THREE
//   OnFootBody     the player's own rider taken off the bike and walked by his own rig (Vehicle.rigLimb)
//   OnFootSession  what Game runs while the rider is off: the body, the camera behind it, the bar (a dialog of
//                  js/modals.js, so no key of the ride fires under it) and the prompt
class OnFoot {
    static get KEY() { return 'KeyX'; }
    static get ACT_KEY() { return 'KeyE'; }

    static get WALK() {
        return Object.freeze({
            walkMs: 1.5, runMs: 4.2, easePerS: 5, turnPerS: 7,
            // The body's own half width against a wall; the most he steps up or down over a metre of ground
            radiusM: 0.3, climb: 1.15, drop: 1.5, probeM: 0.5,
            reachM: 250
        });
    }

    static get BINDINGS() {
        return Object.freeze({
            forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
            lookLeft: ['ArrowLeft'], lookRight: ['ArrowRight'], lookUp: ['ArrowUp'], lookDown: ['ArrowDown'],
            run: ['ShiftLeft', 'ShiftRight']
        });
    }

    static reads(code) { return Object.values(OnFoot.BINDINGS).some(codes => codes.includes(code)); }

    // What a set of held keys asks for: {ahead, side (1 to the right), turn (1 to the left), tilt (1 up), run}
    static controlsOf(held) {
        const B = OnFoot.BINDINGS, on = name => (B[name].some(code => held[code]) ? 1 : 0);
        return { ahead: on('forward') - on('back'), side: on('right') - on('left'), turn: on('lookLeft') - on('lookRight'), tilt: on('lookUp') - on('lookDown'), run: !!on('run') };
    }

    static addPad(c, pad) {
        if (!pad || !pad.connected || !pad.axes || pad.axes.length < 2) return c;
        const dead = v => (Math.abs(v) < 0.15 ? 0 : v), clamp = v => Math.max(-1, Math.min(1, v));
        c.side = clamp(c.side + dead(pad.axes[0]));
        c.ahead = clamp(c.ahead - dead(pad.axes[1]));
        if (pad.axes.length >= 4) { c.turn = clamp(c.turn - dead(pad.axes[2])); c.tilt = clamp(c.tilt - dead(pad.axes[3])); }
        const pressed = i => !!(pad.buttons && pad.buttons[i] && pad.buttons[i].pressed);
        c.run = c.run || pressed(7) || pressed(10);
        return c;
    }

    // `at` {x, z, heading}; `world` {ground(x, z, y): the height underfoot or NaN, blocked(from, to, radius): what
    // stands in the way (a label) or null}; `home` where the bike is
    constructor(at, world, home = at) {
        this.world = world;
        this.home = { x: home.x, z: home.z };
        this.x = at.x; this.z = at.z;
        const y = world.ground(at.x, at.z, at.y);
        this.y = Number.isFinite(y) ? y : at.y || 0;
        this.heading = at.heading;
        this.speed = 0;
        this.phase = 0;
        this.stop = null;
    }

    static wrap(a) { return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI)); }

    // `c` as controlsOf gives, `view` the heading the camera looks along: ahead is away from the camera
    step(dt, c, view) {
        const W = OnFoot.WALK, push = Math.min(1, Math.hypot(c.ahead, c.side));
        const want = push < 0.05 ? 0 : push * (c.run ? W.runMs : W.walkMs);
        this.speed += (want - this.speed) * (1 - Math.exp(-W.easePerS * dt));
        if (want === 0 && this.speed < 0.03) this.speed = 0;
        if (want > 0) {
            const to = view + Math.atan2(-c.side, c.ahead);
            this.heading = OnFoot.wrap(this.heading + OnFoot.wrap(to - this.heading) * (1 - Math.exp(-W.turnPerS * dt)));
        }
        this.stop = null;
        const d = this.speed * dt;
        if (d > 0) {
            const dx = Math.sin(this.heading) * d, dz = Math.cos(this.heading) * d;
            // (along a wall he goes on by the part of the step that is free)
            if (!this.tryStep(dx, dz) && !this.tryStep(dx, 0) && !this.tryStep(0, dz)) this.speed = 0;
        }
        const y = this.world.ground(this.x, this.z, this.y);
        if (Number.isFinite(y)) this.y += (y - this.y) * (1 - Math.exp(-14 * dt));
        this.phase = (this.phase + OnFoot.turnsPerS(this.speed) * dt) % 1;
    }

    tryStep(dx, dz) {
        const W = OnFoot.WALK, d = Math.hypot(dx, dz);
        if (d < 1e-6) return false;
        const x = this.x + dx, z = this.z + dz, ux = dx / d, uz = dz / d;
        const far = Math.hypot(x - this.home.x, z - this.home.z);
        if (far > W.reachM && far > Math.hypot(this.x - this.home.x, this.z - this.home.z)) { this.stop = 'far'; return false; }
        const y0 = this.world.ground(this.x, this.z, this.y), y1 = this.world.ground(this.x + ux * W.probeM, this.z + uz * W.probeM, this.y);
        if (!Number.isFinite(y1)) { this.stop = 'land'; return false; }
        if (y1 - y0 > W.climb * W.probeM || y0 - y1 > W.drop * W.probeM) { this.stop = 'steep'; return false; }
        const hit = this.world.blocked({ x: this.x, y: this.y, z: this.z }, { x, y: this.y, z }, W.radiusM);
        // (he who already stands in it, where the bike was left close to a wall, walks out of it)
        if (hit && !this.world.blocked({ x: this.x, y: this.y, z: this.z }, { x: this.x, y: this.y, z: this.z }, W.radiusM)) { this.stop = hit; return false; }
        this.x = x; this.z = z;
        return true;
    }

    // The strides (left and right) a second at `speed`: a walk of 1.5 m/s takes one of 1.4 m, a run of 4.2 m/s one of
    // 2.7 m. They go on at the same beat as he slows, so the feet come together under him where he stops
    static turnsPerS(speed) { return speed <= 0 ? 0 : 0.68 + 0.31 * speed ** 0.7; }

    // The gait at `speed`: `length` of a stride, `run` (0 a walk, 1 a run), `duty` the share of it a foot is on the
    // ground, `front` how far ahead of the hips it lands, `big` how far the stride is a full one
    static gait(speed) {
        const length = speed <= 0 ? 0 : speed / OnFoot.turnsPerS(speed), r = Math.max(0, Math.min(1, (speed - 1.8) / 1.4)), run = r * r * (3 - 2 * r);
        const duty = 0.62 - 0.3 * run, travel = length * duty;
        return { speed, length, run, duty, travel, front: travel * (0.42 - 0.07 * run), big: Math.min(1, length / 1.1) };
    }

    // The foot's pitch over a stride (radians, the toe up over 0): the heel lands, the foot lies flat, the heel comes up
    // and the toe leaves last. Rows of [where, pitch], where 0 to 1 is the time on the ground and 1 to 2 the swing
    static get PITCH() {
        return OnFoot.pitchKeys || (OnFoot.pitchKeys = {
            walk: [[0, 0.32], [0.16, 0], [0.5, 0], [0.75, -0.24], [1, -0.8], [1.2, -0.86], [1.6, -0.05], [1.85, 0.28], [2, 0.32]],
            run: [[0, 0.1], [0.18, 0], [0.42, 0], [0.7, -0.38], [1, -0.95], [1.3, -1.35], [1.7, -0.5], [1.9, 0.06], [2, 0.1]]
        });
    }

    // A curve through `keys` that never goes past them (a flat foot stays flat)
    static curve(keys, q) {
        let i = 0;
        while (i < keys.length - 2 && q > keys[i + 1][0]) i++;
        const slope = k => (k < 0 || k > keys.length - 2 ? null : (keys[k + 1][1] - keys[k][1]) / (keys[k + 1][0] - keys[k][0]));
        // (the last row is the first of the next stride)
        const at = k => { const a = slope(k - 1) ?? slope(keys.length - 2), b = slope(k) ?? slope(0); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
        const [x0, y0] = keys[i], [x1, y1] = keys[i + 1], h = x1 - x0, t = Math.max(0, Math.min(1, (q - x0) / h)), t2 = t * t, t3 = t2 * t;
        return y0 * (2 * t3 - 3 * t2 + 1) + h * at(i) * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + h * at(i + 1) * (t3 - t2);
    }

    // Where a foot is at `u` (0 to 1) of its stride: {ahead, of the hips as it would lie flat; pitch; up, over the ground},
    // on the ground for the first `duty` of it
    static foot(u, g) {
        const swing = Math.max(0, (u - g.duty) / (1 - g.duty)), q = swing > 0 ? 1 + swing : u / g.duty;
        const pitch = (OnFoot.curve(OnFoot.PITCH.walk, q) * (1 - g.run) + OnFoot.curve(OnFoot.PITCH.run, q) * g.run) * g.big;
        if (!(swing > 0)) return { ahead: g.front - g.travel * q, up: 0, pitch };
        // (it leaves the ground and meets it again at the ground's own speed)
        const v = swing, v2 = v * v, v3 = v2 * v, m = -g.length * (1 - g.duty);
        const ahead = (g.front - g.travel) * (2 * v3 - 3 * v2 + 1) + m * (v3 - 2 * v2 + v) + g.front * (3 * v2 - 2 * v3) + m * (v3 - v2);
        const w = v ** 0.75;
        return { ahead, up: (0.045 + 0.2 * g.run) * g.big * Math.sin(Math.PI * w) ** 2, pitch };
    }

    // The ankle of a foot turned by `pitch` about its heel (toe up) or its toe (heel up): how far it goes on and how
    // high it is. `boot` {heel, toe: behind and ahead of the ankle, high: over the sole}
    static ankle(pitch, boot) {
        const c = Math.cos(pitch), n = Math.sin(Math.abs(pitch));
        return pitch >= 0 ? { on: boot.heel * (c - 1) - boot.high * n, up: boot.heel * n + boot.high * c } : { on: boot.toe * (1 - c) + boot.high * n, up: boot.toe * n + boot.high * c };
    }

    // How the hips go up and down over a stride: highest over the standing leg at a walk, lowest there at a run
    static bob(u, g) {
        const walk = -0.036 * Math.cos(4 * Math.PI * (u - 0.07)), run = -0.045 * Math.cos(4 * Math.PI * (u - g.duty / 2));
        return (walk * (1 - g.run) + run * g.run) * g.big;
    }

    // The height of the hips a leg of `reach` carries through the whole stride with the knee never quite straight
    static hipHeight(g, reach, boot) {
        let low = Infinity;
        for (let i = 0; i <= 10; i++) {
            const u = g.duty * i / 10, f = OnFoot.foot(u, g), a = OnFoot.ankle(f.pitch, boot), x = f.ahead + a.on;
            low = Math.min(low, a.up + Math.sqrt(Math.max(0.04, reach * reach - x * x)) - OnFoot.bob(u, g));
        }
        return low;
    }
}

// The player's rider, off the bike: its group taken from the bike's into one of its own on the ground, upright, its
// limbs placed by the walk. The hips turn, dip and shift with each step, the shoulders turn against them, and the head
// stays level and looks where the player does
class OnFootBody {
    static get UPPER() { return ['torso', 'hump', 'backpack', 'neck', 'back', 'scarf']; }

    constructor(scene, bike) {
        this.scene = scene;
        this.bike = bike;
        const rider = this.rider = bike.rider;
        this.kept = { parent: rider.parent, position: rider.position.clone(), quaternion: rider.quaternion.clone(), scale: rider.scale.clone() };
        const scale = rider.parent.getWorldScale(new THREE.Vector3());
        this.group = new THREE.Group();
        this.group.name = 'on-foot';
        scene.add(this.group);
        this.group.add(rider);
        rider.scale.multiply(scale);
        const lean = (bike.riderSpec && bike.riderSpec.torsoLean) || 0;
        this.upright = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, 0, 0));
        this.kept.visor = StopScene.openHelmet(bike);
        // (the foot that held the bike up, and the arms, as they were built: they are measured below)
        for (const side of [-1, 1]) { bike.legs[side].rest(); bike.arms[side].rest(); }
        const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
        this.hips = bike.legs[-1].root.clone().add(bike.legs[1].root).multiplyScalar(0.5);
        this.waist = this.hips.clone().addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(this.upright.clone().invert()), 0.07);
        // What turns with the shoulders, as it was built (a stand-in rider, all one body, has none of them)
        this.upper = rider.children.filter(o => OnFootBody.UPPER.includes(o.name)).map(object => ({ object, position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone() }));
        const head = rider.children.find(o => o.name === 'head');
        this.head = head ? { object: head, position: head.position.clone(), quaternion: head.quaternion.clone() } : null;
        this.limbs = {};
        for (const side of [-1, 1]) {
            const arm = bike.arms[side], leg = bike.legs[side];
            this.limbs[side] = {
                shoulder: arm.root.clone(), upper: arm.root.distanceTo(arm.middle), lower: arm.middle.distanceTo(arm.end),
                // (the way the forearm goes into the glove as it holds the bar)
                wrist: arm.end.clone().sub(arm.middle).normalize(),
                boot: bike.figure ? Pedals.SHOE : OnFootBody.bootOf(leg), leg: V(), arm: V(), turn: Q(), hand: Q()
            };
        }
        // Open hands for the fists that held the bar
        this.hands = {};
        for (const side of [-1, 1]) {
            const fist = bike.arms[side].ends[0];
            // (a stand-in's round glove stays)
            // (and a cyclist's hands are its own)
            if (!fist || !bike.modelled || bike.figure || typeof RiderDetail === 'undefined') continue;
            this.glove = this.glove || new THREE.MeshStandardMaterial({ color: bike.riderSpec.gloveColor ?? 0x101014, roughness: 0.85, metalness: 0, vertexColors: true, ...RiderDetail.sheet() });
            const hand = this.hands[side] = new THREE.Mesh(RiderDetail.hand(side), this.glove);
            hand.castShadow = hand.receiveShadow = true;
            hand.name = 'hand';
            rider.add(hand);
            fist.visible = false;
        }
        this.axes = new THREE.Matrix4();
        this.t = 0;
        this.turning = 0;
        this.pushing = 0;
        this.look = 0;
        this.nod = 0;
        this.last = null;
        this.pelvis = Q(); this.chest = Q(); this.into = Q(); this.rel = Q(); this.q = Q(); this.q2 = Q();
        this.e = new THREE.Euler(0, 0, 0, 'YXZ');
        this.v = V(); this.v2 = V(); this.v3 = V(); this.across = V();
    }

    // A boot about its ankle, laid flat: how far its heel and its toe reach, and the ankle over its sole
    static bootOf(leg) {
        const box = new THREE.Box3(), v = new THREE.Vector3(), flat = -(leg.ends[0] ? leg.ends[0].rotation.x : 0), c = Math.cos(flat), n = Math.sin(flat);
        const m = new THREE.Matrix4();
        for (const end of leg.ends) {
            end.updateWorldMatrix(true, true);
            const into = end.parent.matrixWorld.clone().invert();
            end.traverse(o => {
                if (!o.isMesh) return;
                m.multiplyMatrices(into, o.matrixWorld);
                const at = o.geometry.attributes.position;
                for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).applyMatrix4(m).sub(leg.end); box.expandByPoint(v.set(v.x, v.y * c - v.z * n, v.y * n + v.z * c)); }
            });
        }
        // (he rolls off the ball of the foot, a little behind the boot's tip)
        return box.isEmpty() ? { heel: 0.06, toe: 0.14, high: leg.drop, flat } : { heel: -box.min.z * 0.9, toe: box.max.z * 0.82, high: -box.min.y, flat };
    }

    // The walk's own axes (x his left, y up, z ahead, metres) into the rider's
    inRider(x, y, z, out) { return out.set(x, y, z).sub(this.rider.position).applyQuaternion(this.into).divideScalar(this.rider.scale.y); }

    turnOf(pitch, yaw, roll, out) { return out.setFromEuler(this.e.set(pitch, yaw, roll, 'YXZ')); }

    // `look` {yaw, tilt}: where the player looks, which his head follows as far as a neck turns
    update(walker, dt = 0, look = null) {
        const { bike, rider } = this, g = OnFoot.gait(walker.speed), s = rider.scale.y, TAU = 2 * Math.PI, still = 1 - g.big;
        this.t += dt;
        const ease = rate => 1 - Math.exp(-rate * dt), near = (v, m) => Math.max(-m, Math.min(m, v));
        if (this.last && dt > 0) {
            this.turning += (near(OnFoot.wrap(walker.heading - this.last.heading) / dt, 4) - this.turning) * ease(8);
            this.pushing += (near((walker.speed - this.last.speed) / dt, 6) - this.pushing) * ease(8);
        }
        this.last = { heading: walker.heading, speed: walker.speed };
        // (`beat`: 1 as the left foot lands, -1 as the right does)
        const phase = walker.phase, left = (phase + 0.5) % 1, beat = Math.cos(TAU * (left - 0.02)), run = g.run, big = g.big;
        // Standing, he breathes and lets his weight go from one leg to the other
        const breath = Math.sin(this.t * 1.7), rest = still * Math.sin(this.t * 0.37) * Math.min(1, this.t);
        const ground = (x, z) => { const y = walker.world && walker.world.ground ? walker.world.ground(x, z, walker.y) : NaN; return Number.isFinite(y) ? near(y - walker.y, 0.32) : 0; };
        const sin = Math.sin(walker.heading), cos = Math.cos(walker.heading);
        const reach = bike.legs[1].reach * s * (0.996 - 0.014 * run);
        const feet = {};
        let sunk = 0;
        for (const side of [-1, 1]) {
            const L = this.limbs[side], b = L.boot, boot = { heel: b.heel * s, toe: b.toe * s, high: b.high * s };
            const u = side > 0 ? left : phase, f = OnFoot.foot(u, g);
            // (the feet fall nearly on one line at a walk, and apart where he stands)
            const x = side * (0.058 - 0.02 * run + 0.062 * still), ahead = f.ahead + still * side * 0.035;
            // The ground under the heel and the toe, so the boot lies on a slope and a step up is taken by the leg
            const at = d => ground(walker.x + cos * x + sin * (ahead + d), walker.z - sin * x + cos * (ahead + d));
            const heel = at(-boot.heel), toe = at(boot.toe), y = Math.max((heel * boot.toe + toe * boot.heel) / (boot.toe + boot.heel), 0.5 * (heel + toe));
            const pitch = f.pitch + near(Math.atan2(toe - heel, boot.toe + boot.heel), 0.6) * (f.up > 0 ? 0.6 : 1), a = OnFoot.ankle(f.pitch, boot);
            feet[side] = { x, y: y + a.up + f.up, z: ahead + a.on, pitch, down: f.up <= 0 };
            if (f.up <= 0) sunk = Math.min(sunk, y);
        }
        this.sunk = (this.sunk || 0) + (sunk - (this.sunk || 0)) * (dt > 0 ? ease(12) : 1);
        // The hips: over the leg he stands on, the swinging side a little low, turned with the leg that goes ahead
        const sway = -Math.sin(TAU * (left - 0.06)) * -1, high = OnFoot.hipHeight(g, reach, { heel: this.limbs[1].boot.heel * s, toe: this.limbs[1].boot.toe * s, high: this.limbs[1].boot.high * s });
        const lean = near(this.turning * walker.speed * 0.035, 0.2), push = near(this.pushing * 0.03, 0.12);
        const hipX = (0.024 - 0.012 * run) * big * sway + rest * 0.035, hipY = high + OnFoot.bob(left, g) + this.sunk - 0.004 - Math.abs(rest) * 0.004;
        this.turnOf(0.05 * run + push * 0.4, -beat * (0.085 + 0.05 * run) * big, sway * 0.055 * big + rest * 0.05 - lean * 0.5, this.pelvis);
        rider.quaternion.copy(this.pelvis).multiply(this.upright);
        this.into.copy(rider.quaternion).invert();
        const seat = y => rider.position.set(hipX, y, 0.01 * big + 0.03 * run).sub(this.v.copy(this.hips).multiplyScalar(s).applyQuaternion(rider.quaternion));
        seat(hipY);
        // (no leg is drawn longer than it is: the hips come down to a foot on the ground they would leave)
        let over = 0;
        for (const side of [-1, 1]) {
            const leg = bike.legs[side], f = feet[side], at = this.v.copy(leg.root).multiplyScalar(s).applyQuaternion(rider.quaternion).add(rider.position);
            const flat = Math.hypot(f.x - at.x, f.z - at.z), long = leg.reach * s * 0.996;
            if (f.down) over = Math.max(over, at.y - f.y - Math.sqrt(Math.max(0.02, long * long - flat * flat)));
        }
        if (over > 0) seat(hipY - over);
        for (const side of [-1, 1]) {
            const leg = bike.legs[side], f = feet[side], L = this.limbs[side], out = side * (0.09 + 0.09 * still);
            this.turnOf(-f.pitch, out, 0, this.q).premultiply(this.into);
            L.turn.copy(this.q).multiply(this.q2.setFromAxisAngle(this.v3.set(1, 0, 0), L.boot.flat));
            leg.place(this.inRider(f.x, f.y, f.z, L.leg), L.turn, 0, null, this.v2.set(side * (0.1 + 0.06 * still), 0.1, 1).applyQuaternion(this.into));
        }
        // The shoulders: against the hips, upright over them
        const slope = near(-this.sunk * 0.25, 0.08);
        this.turnOf(-0.05 + 0.03 * big + 0.16 * run + push + slope + 0.006 * breath * still, beat * (0.075 + 0.13 * run) * big + rest * 0.03, -sway * 0.02 * big - rest * 0.02 - lean, this.chest);
        const U = this.rel.copy(this.into).multiply(this.chest).multiply(this.upright), W = this.waist;
        for (const part of this.upper) {
            part.object.position.copy(part.position).sub(W).applyQuaternion(U).add(W);
            part.object.quaternion.copy(U).multiply(part.quaternion);
            if (part.object.name === 'torso') part.object.scale.set(part.scale.x * (1 + 0.004 * breath), part.scale.y, part.scale.z * (1 + 0.014 * breath));
        }
        if (this.head) {
            const wide = look ? near(OnFoot.wrap(look.yaw - walker.heading), Math.PI) : 0;
            // (what lies behind him he does not look round for)
            const to = Math.abs(wide) > 2.1 ? 0 : near(wide, 0.95) * (0.35 + 0.65 * still), down = look ? near(look.tilt - 0.18, 0.5) * 0.5 : 0;
            this.look += (to + near(this.turning * 0.12, 0.3) * big - this.look) * ease(5);
            this.nod += (down + 0.06 * run - this.nod) * ease(5);
            this.head.object.position.copy(this.head.position).sub(W).applyQuaternion(U).add(W).addScaledVector(this.v.set(0, 0, 1).applyQuaternion(this.into), -0.028);
            this.head.object.quaternion.copy(this.turnOf(this.nod + 0.012 * big * Math.cos(2 * TAU * left), this.look, -lean * 0.3 + rest * 0.03, this.q)).premultiply(this.into);
        }
        // Each arm against its own side's leg, the elbow behind it a moment late; bent and carried across him at a run
        const chest = this.v3;
        for (const side of [-1, 1]) {
            const arm = bike.arms[side], L = this.limbs[side], u = side > 0 ? left : phase, wave = d => -Math.cos(TAU * (u - 0.02 - d));
            if (this.upper.length) arm.root.copy(L.shoulder).sub(W).applyQuaternion(U).add(W);
            const swing = (0.05 + wave(0) * (0.33 + 0.27 * run) - 0.24 * run) * big + still * (0.03 + 0.012 * breath);
            const bend = (0.22 + 0.13 * (1 + wave(0.05)) * (1 - run)) * big + (1.62 + 0.25 * wave(0.05)) * run + still * 0.24;
            const wide = 0.1 + 0.05 * run + 0.015 * still, across = -(0.03 * big + 0.34 * run * (0.75 + 0.35 * wave(0)));
            // (the upper arm turned back or ahead from hanging, then the forearm ahead of it by the bend)
            const a1 = swing, a2 = swing + bend;
            chest.set(side * Math.sin(wide) * L.upper + side * Math.sin(across) * L.lower, -Math.cos(a1) * Math.cos(wide) * L.upper - Math.cos(a2) * Math.cos(across) * L.lower, Math.sin(a1) * L.upper + Math.sin(a2) * L.lower);
            const turn = this.q.copy(this.into).multiply(this.chest);
            const to = L.arm.copy(chest).applyQuaternion(turn).add(arm.root);
            const back = this.v2.set(side * 0.18, -0.1, -1).applyQuaternion(turn);
            arm.place(to, null, 0, null, back);
            // The glove on the end of the forearm, its palm to his side
            const fore = this.v.copy(arm.at()).sub(arm.mid()).normalize();
            L.hand.setFromUnitVectors(L.wrist, fore);
            this.q2.setFromAxisAngle(fore, side * OnFootBody.PALM);
            arm.place(to, L.hand.premultiply(this.q2), 0, null, back);
            const hand = this.hands[side];
            if (hand) {
                // (the fingers on along the forearm, the thumb ahead, the palm to his side)
                const up = this.v.copy(arm.at()).sub(arm.mid()).normalize().negate(), front = this.v2.set(-side * 0.35, 0, 1).applyQuaternion(turn);
                front.addScaledVector(up, -front.dot(up)).normalize();
                hand.quaternion.setFromRotationMatrix(this.axes.makeBasis(this.across.crossVectors(up, front), up, front));
                hand.position.copy(arm.at());
            }
        }
        this.group.position.set(walker.x, walker.y, walker.z);
        this.group.rotation.set(0, walker.heading, 0, 'YXZ');
    }

    // How far a hand that held the bar turns for its palm to lie to his side (radians)
    static get PALM() { return 1.25; }

    close() {
        const { bike, rider, kept } = this;
        kept.parent.add(rider);
        rider.position.copy(kept.position);
        rider.quaternion.copy(kept.quaternion);
        rider.scale.copy(kept.scale);
        for (const part of this.upper) { part.object.position.copy(part.position); part.object.quaternion.copy(part.quaternion); part.object.scale.copy(part.scale); }
        if (this.head) { this.head.object.position.copy(this.head.position); this.head.object.quaternion.copy(this.head.quaternion); }
        for (const side of [-1, 1]) if (this.hands[side]) { rider.remove(this.hands[side]); bike.arms[side].ends[0].visible = true; }
        if (this.glove) this.glove.dispose();
        StopScene.shutHelmet(bike, kept.visor);
        for (const side of [-1, 1]) { bike.arms[side].root.copy(this.limbs[side].shoulder); bike.legs[side].rest(); bike.arms[side].rest(); }
        this.scene.remove(this.group);
    }
}

class OnFootSession {
    static get VIEW() { return Object.freeze({ fov: 58, backM: 3.6, insideM: 2.7, sideM: 0.5, headM: 1.6, blendS: 0.7, turnRad: 2.4, tiltRad: 1.3, tiltMin: -0.5, tiltMax: 1.1, dragRad: 0.0052, radiusM: 0.25, clearM: 0.35 }); }

    // `stands` [metres to the bike's left, metres along it]: where getting off left him
    constructor(game, stands = [StopScene.STAND_SIDE_M + 0.1, 0]) {
        const v = this.vehicle = game.vehicle, env = this.env = game.environment, cam = game.camera;
        this.game = game;
        this.held = {};
        this.stick = null;
        this.time = 0;
        const c = Math.cos(v.yawAngle), s = Math.sin(v.yawAngle), [side, along] = stands;
        const world = { ground: (x, z) => this.ground(x, z), blocked: (a, b, r) => this.blocked(a, b, r) };
        this.walker = new OnFoot({ x: v.position.x + c * side + s * along, y: v.position.y, z: v.position.z - s * side + c * along, heading: v.yawAngle }, world, v.position);
        this.body = new OnFootBody(game.scene, v);
        this.streamAt = new THREE.Vector3(this.walker.x, this.walker.y, this.walker.z);
        this.near = null;
        // The bunker under the chalet (js/world/bunker.js): its doors out here, and itself while he is in it
        this.doors = typeof Bunker !== 'undefined' ? Bunker.doorsOf((env.config && env.config.id) || '') : [];
        this.place = null;
        // The camera: which way it looks (yaw, a heading), its tilt, eased from the ride's own as he gets off
        this.yaw = v.yawAngle;
        this.tilt = 0.18;
        const ahead = new THREE.Vector3(0, 0, -10).applyQuaternion(cam.quaternion).add(cam.position);
        this.saved = { fov: cam.fov };
        this.from = { x: cam.position.x, y: cam.position.y, z: cam.position.z, tx: ahead.x, ty: ahead.y, tz: ahead.z, fov: cam.fov };
        this.t = 0;
        this.now = {};
        this.back = OnFootSession.VIEW.backM;
        this.done = false;
        this.buildDom();
    }

    // What he stands on: a stop's paving, else the ground the bike rides
    ground(x, z) {
        if (this.place) return this.place.ground(x, z);
        const area = (this.env.stopAreas || []).find(a => a.edgeDistance(x, z) < 0.6);
        if (area) return area.heightAt(x, z) + StopArea.UP_M;
        return this.env.ground.groundY(x, z, null);
    }

    blocked(a, b, r) {
        if (this.place) return this.place.blocked(a, b, r);
        const env = this.env, scenery = env.scenery, v = this.vehicle;
        // His own bike, as a box along it
        const dx = b.x - v.position.x, dz = b.z - v.position.z, c = Math.cos(v.yawAngle), s = Math.sin(v.yawAngle);
        if (!this.homeward && Math.abs(dx * c - dz * s) < 0.3 + r && Math.abs(dx * s + dz * c) < 1.05 + r) return 'the bike';
        if (scenery) {
            const house = (scenery.houseAt && scenery.houseAt(b.x, b.z, r)) || (scenery.edgeAt && scenery.edgeAt(b.x, b.z, r, b.y));
            if (house) return house.label || 'a house';
        }
        const sight = this.game.sights && this.game.sights.at(b.x, b.z, r);
        if (sight) return sight.label;
        const faces = env.cameraFaces ? env.cameraFaces(b.x, b.z, 20) : null;
        if (faces && faces.count && OnFootSession.face(faces, a, b, r)) return 'a wall';
        // (a trunk, not the crown the drone keeps out of)
        if (typeof DroneWorld !== 'undefined') for (const t of DroneWorld.trees(env, b)) if (Math.hypot(t.x - b.x, t.z - b.z) < 0.35 + r) return 'a tree';
        return OnFootSession.inWater(env, b.x, b.z) ? 'the water' : null;
    }

    // Whether (x, z) is in a lake, a river or a stream too wide to step over: the owner, "stop the player from being able
    // to walk on water". A road, a way or a stop's paving over it is dry (a bridge). A lake's shore is drawn as a line
    // between the water's nodes and the land's (Water.surface), so it is read between them here as well
    static get STREAM_M() { return 1.5; }
    static inWater(env, x, z) {
        const { ground, data } = env;
        if (!ground || !ground.tileZone) return false;
        const cell = WorldData.CELL_M, i = Math.floor(x / cell), j = Math.floor(z / cell), u = x / cell - i, v = z / cell - j;
        const wet = (a, b) => (ground.tileZone((i + a) * cell, (j + b) * cell) === WorldData.ZONE.water ? 1 : 0);
        const lake = (wet(0, 0) * (1 - u) + wet(1, 0) * u) * (1 - v) + (wet(0, 1) * (1 - u) + wet(1, 1) * u) * v > 0.5;
        if (!lake && !(data && data.streams && typeof Streams !== 'undefined' && Streams.wet(data.streams, x, z, 0, OnFootSession.STREAM_M))) return false;
        // (a road on its bridge is dry. The land's zones are squares of 8 m and miss parts of a deck: the car was put back
        // from the middle of it, time after time)
        const route = env.route, near = route && typeof route.project === 'function' ? route.project(x, z, null, {}) : null;
        if (near && near.index >= 0 && Math.abs(near.lateral) <= near.width / 2 + 0.5 && near.distance < near.width) return false;
        if (typeof ground.sideRoadY === 'function' && ground.sideRoadY(x, z) !== null) return false;
        return ground.kindAt(x, z) !== 'road' && !(env.stopAreas || []).some(a => a.edgeDistance(x, z) < 0.6);
    }

    // Whether the move from a to b comes within `r` of a face that is higher than a step and starts under his head
    static face(faces, a, b, r) {
        const d = faces.data, N = WorldCamera.FACE;
        for (let i = 0; i < faces.count * N; i += N) {
            const ex = d[i + 2] - d[i], ez = d[i + 3] - d[i + 1], length = Math.hypot(ex, ez);
            if (length < 1e-6) continue;
            const outA = ((a.x - d[i]) * ez - (a.z - d[i + 1]) * ex) / length, outB = ((b.x - d[i]) * ez - (b.z - d[i + 1]) * ex) / length;
            if (Math.abs(outB) > r && Math.sign(outA) === Math.sign(outB)) continue;
            // (away from a face he may always go)
            if (Math.sign(outA) === Math.sign(outB) && Math.abs(outB) >= Math.abs(outA)) continue;
            const along = ((b.x - d[i]) * ex + (b.z - d[i + 1]) * ez) / (length * length);
            if (along < 0 || along > 1) continue;
            const top = d[i + 4] + (d[i + 5] - d[i + 4]) * along, foot = d[i + 6] + (d[i + 7] - d[i + 6]) * along;
            if (top > b.y + 0.45 && foot < b.y + 1.7) return true;
        }
        return false;
    }

    buildDom() {
        const doc = document, off = this.off = [];
        const on = (target, type, handler, options) => { target.addEventListener(type, handler, options); off.push(() => target.removeEventListener(type, handler, options)); };
        on(window, 'keyup', (event) => { delete this.held[event.code]; }, true);
        on(window, 'blur', () => { for (const code of Object.keys(this.held)) delete this.held[code]; });
        const button = (text, key, act, primary) => {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = primary ? 'btn btn-primary' : 'btn';
            if (key) b.dataset.key = key;
            b.textContent = text;
            b.addEventListener('click', (event) => { event.stopPropagation(); act(); });
            return b;
        };
        const bar = this.bar = doc.createElement('div');
        bar.id = 'foot-bar';
        bar.className = 'drone-bar foot-bar panel';
        bar.setAttribute('aria-label', 'On foot');
        bar.tabIndex = -1;
        bar.dataset.pad = 'own';
        const help = doc.createElement('p');
        help.className = 'drone-help';
        help.textContent = 'WASD walk · Shift run · drag or arrows to look';
        this.actButton = button('', OnFoot.ACT_KEY, () => this.act(), true);
        this.actButton.hidden = true;
        bar.append(help, this.actButton, button('Back to the bike (X)', OnFoot.KEY, () => this.goBack()));
        // Under the bar the whole picture takes the finger or the mouse: the left half of a touch screen walks, the rest
        // of it, and a mouse anywhere, turns the view
        const pad = this.pad = doc.createElement('div');
        pad.className = 'foot-pad';
        const thumb = new ThumbStick(doc);
        pad.appendChild(thumb.element);
        const fingers = new Map();
        on(pad, 'pointerdown', (event) => {
            event.preventDefault();
            pad.setPointerCapture(event.pointerId);
            const walk = event.pointerType === 'touch' && event.clientX < window.innerWidth / 2;
            fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, walk });
            if (walk) { thumb.land(event.clientX, event.clientY); this.stick = thumb; }
        });
        on(pad, 'pointermove', (event) => {
            const f = fingers.get(event.pointerId);
            if (!f) return;
            const dx = event.clientX - f.x, dy = event.clientY - f.y;
            if (f.walk) thumb.to(event.clientX, event.clientY);
            else { this.look(-dx * OnFootSession.VIEW.dragRad, dy * OnFootSession.VIEW.dragRad); f.x = event.clientX; f.y = event.clientY; }
        });
        const up = (event) => { const f = fingers.get(event.pointerId); fingers.delete(event.pointerId); if (f && f.walk) { this.stick = null; thumb.lift(); } };
        on(pad, 'pointerup', up);
        on(pad, 'pointercancel', up);
        doc.body.appendChild(pad);
        doc.body.classList.add('on-foot');
        Modals.open(bar, {
            cancel: () => this.goBack(),
            focus: bar,
            onKey: (event) => {
                if (!OnFoot.reads(event.code)) return false;
                this.held[event.code] = true;
                return true;
            }
        });
    }

    look(turn, tilt) {
        const V = OnFootSession.VIEW;
        this.yaw = OnFoot.wrap(this.yaw + turn);
        this.tilt = Math.max(V.tiltMin, Math.min(V.tiltMax, this.tilt + tilt));
    }

    // What E does here
    act() {
        if (this.fade || !this.offer) return;
        if (this.offer.door) this.goIn(this.offer.door);
        else if (this.offer.act === 'out') this.goOut(this.offer.id);
        else if (this.place) {
            const seen = this.place.act(this.offer);
            if (seen) this.showWords(seen);
            this.offer = null;
        }
    }

    // Through a door: the picture goes dark, `change` runs, and it comes back
    static get FADE_S() { return 0.45; }
    through(change) {
        const dark = document.createElement('div');
        dark.className = 'foot-dark';
        document.body.appendChild(dark);
        this.fade = { dark, t: 0, change, done: false };
    }

    stepFade(dt) {
        const f = this.fade, S = OnFootSession.FADE_S;
        f.t += dt;
        f.dark.style.opacity = String(f.done ? Math.max(0, 1 - f.t / S) : Math.min(1, f.t / S));
        if (!f.done && f.t >= S) {
            if (f.change() === false) return;
            f.done = true;
            f.t = 0;
        } else if (f.done && f.t >= S) { f.dark.remove(); this.fade = null; }
    }

    goIn(door) {
        if (!this.bunker && !this.loading) {
            this.loading = Bunker.load().then(b => {
                b.store = OnFootSession.store();
                b.kept = Bunker.read(b.store);
                b.onSound = kind => { const s = this.game.soundManager; if (s && s.playBunker) s.playBunker(kind); };
                this.bunker = b;
            }).catch(error => { console.error('On foot: the bunker did not load', error); this.failed = true; });
        }
        this.through(() => {
            // (dark until its rooms are here)
            if (this.failed) { this.failed = false; this.loading = null; showCallout('The door is stuck', 'warn', Game.CALLOUT_MS.restart); return true; }
            if (!this.bunker) return false;
            this.outside = { ...this.walkerPlace(), door };
            this.moveTo(this.bunker, this.bunker.enter(door.id));
            return true;
        });
    }

    goOut(id) {
        this.through(() => {
            const door = this.doors.find(d => d.id === id) || this.outside.door;
            const at = { x: door.x, z: door.z, heading: door.heading + Math.PI };
            this.moveTo(null, at);
            return true;
        });
    }

    walkerPlace() { const w = this.walker; return { x: w.x, y: w.y, z: w.z, heading: w.heading }; }

    moveTo(place, at) {
        const w = this.walker;
        this.place = place;
        (place ? place.scene : this.game.scene).add(this.body.group);
        w.x = at.x; w.z = at.z; w.heading = at.heading; w.speed = 0;
        const y = this.ground(at.x, at.z);
        w.y = Number.isFinite(y) ? y : at.y || w.y;
        w.home = place ? { x: at.x, z: at.z } : { x: this.vehicle.position.x, z: this.vehicle.position.z };
        this.yaw = OnFoot.wrap(at.heading);
        this.tilt = 0.12;
        this.back = 1;
        this.t = 1;
        this.offer = null;
    }

    // A thing looked at: its words over the bar until he walks on
    showWords({ title, text }) {
        if (this.words) this.words.remove();
        const box = this.words = document.createElement('div');
        box.className = 'foot-words panel';
        box.setAttribute('role', 'status');
        const head = document.createElement('strong'), body = document.createElement('span'), code = document.createElement('small');
        head.textContent = title;
        body.textContent = text;
        code.textContent = this.place ? `Numbers: ${this.place.code().join(' ')}` : '';
        box.append(head, body, code);
        document.body.appendChild(box);
        this.wordsFrom = { x: this.walker.x, z: this.walker.z };
    }

    // The scene to draw: the bunker's while he is in it (Game asks)
    draw(graphics, camera) {
        if (!this.place) return false;
        this.place.draw(graphics, camera);
        return true;
    }

    // Back to the bike: he walks to its side, turns along it, and gets on (`mount`: the side, Vehicle.beginMount). From
    // further than NEAR_M, or out of the bunker, the picture goes dark on the way. A walk from the result card just ends
    static get NEAR_M() { return 7; }
    goBack() {
        if (this.homeward || this.done) return;
        if (this.game.footCard || (this.fade && !this.fade.done)) { this.done = true; return; }
        const w = this.walker, v = this.vehicle, c = Math.cos(v.yawAngle), s = Math.sin(v.yawAngle);
        const dx = w.x - v.position.x, dz = w.z - v.position.z, side = !this.place && dx * c - dz * s < 0 ? -1 : 1;
        const [out, along] = v.mountPlace(side);
        const at = (across) => ({ x: v.position.x + c * side * across + s * along, z: v.position.z - s * side * across + c * along });
        const home = { side, to: at(out), by: at(0.95), heading: v.yawAngle, t: 0 };
        const start = () => { this.homeward = home; };
        if (!this.place && Math.hypot(dx, dz) < OnFootSession.NEAR_M) { start(); return; }
        this.through(() => { this.moveTo(null, { ...home.by, y: v.position.y, heading: v.yawAngle }); start(); return true; });
    }

    stepBack(dt) {
        const w = this.walker, h = this.homeward;
        h.t += dt;
        // (first to beside his place, so he does not walk through the bars or the tail)
        const to = h.beside ? h.to : h.by, dx = to.x - w.x, dz = to.z - w.z, far = Math.hypot(dx, dz);
        if (!h.beside && far < 0.3) h.beside = true;
        const there = h.beside && (far < 0.05 || h.t > 6 || (w.speed === 0 && w.stop));
        if (!there && h.t < 6) {
            w.step(dt, { ahead: Math.max(0.12, Math.min(1, far / 0.5)), side: 0, run: far > 3 }, Math.atan2(dx, dz));
            return;
        }
        w.x = h.to.x; w.z = h.to.z;
        w.step(dt, { ahead: 0, side: 0 }, this.yaw);
        const off = OnFoot.wrap(h.heading - w.heading);
        w.heading = OnFoot.wrap(w.heading + off * (1 - Math.exp(-9 * dt)));
        if (Math.abs(off) > 0.05 || w.speed > 0.05) return;
        this.mount = h.side;
        this.done = true;
    }

    // The view behind him: over his shoulder, drawn in where a wall or the land is between
    view(out) {
        const V = OnFootSession.VIEW, w = this.walker, cp = Math.cos(this.tilt), sp = Math.sin(this.tilt), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
        // (his right is (-cos, sin))
        const hx = w.x - cos * V.sideM, hz = w.z + sin * V.sideM, hy = w.y + V.headM;
        const reach = this.place ? V.insideM : V.backM;
        let back = 0.6;
        const last = { x: w.x, y: hy, z: w.z };
        for (let d = 0.6; d <= reach + 1e-6; d += 0.25) {
            const at = { x: hx - sin * cp * d, y: hy + sp * d, z: hz - cos * cp * d }, floor = this.ground(at.x, at.z);
            if (Number.isFinite(floor) && at.y < floor + V.clearM) { if (d < 1.6) at.y = floor + V.clearM; else break; }
            if (this.cameraBlocked(last, at)) break;
            Object.assign(last, at);
            back = d;
        }
        // (drawn in at once, let out slowly)
        this.back = back < this.back ? back : this.back + (back - this.back) * 0.08;
        out.x = hx - sin * cp * this.back; out.y = hy + sp * this.back; out.z = hz - cos * cp * this.back;
        const floor = this.ground(out.x, out.z);
        if (Number.isFinite(floor)) out.y = Math.max(out.y, floor + V.clearM);
        if (this.place) { const top = this.place.ceiling(out.x, out.z); if (Number.isFinite(top)) out.y = Math.min(out.y, top - 0.22); }
        out.tx = hx + sin * 4; out.ty = hy - Math.tan(this.tilt) * 4; out.tz = hz + cos * 4;
        out.fov = V.fov;
        return out;
    }

    cameraBlocked(a, b) {
        if (this.place) return !!this.place.blocked(a, b, 0.14, false);
        const faces = this.env.cameraFaces ? this.env.cameraFaces(b.x, b.z, 20) : null;
        if (!faces || !faces.count) return false;
        const low = { x: a.x, y: a.y - 0.6, z: a.z }, to = { x: b.x, y: b.y - 0.6, z: b.z };
        return OnFootSession.face(faces, low, to, OnFootSession.VIEW.radiusM);
    }

    // One frame. False once he is back at the bike
    frame(dt) {
        const V = OnFootSession.VIEW, w = this.walker, cam = this.game.camera;
        this.time += dt;
        const c = OnFoot.controlsOf(this.held);
        const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()] : [], raw = pads.find(p => p && p.connected), pad = raw && typeof GamepadInput !== 'undefined' ? GamepadInput.read(raw) : raw;
        if (pad) {
            OnFoot.addPad(c, pad);
            const on = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
            if (on(0) && !this.padAct) this.act();
            if (on(1)) this.goBack();
            this.padAct = on(0);
        }
        if (this.stick) { c.side += this.stick.x; c.ahead -= this.stick.y; c.run = c.run || Math.hypot(this.stick.x, this.stick.y) > 0.98; }
        this.look(c.turn * V.turnRad * dt, -c.tilt * V.tiltRad * dt);
        if (this.homeward) this.stepBack(Math.min(dt, 0.1));
        else if (!this.fade) w.step(Math.min(dt, 0.1), c, this.yaw);
        if (this.fade) this.stepFade(dt);
        if (this.place) this.place.step(dt, w.x, w.z);
        this.body.update(w, dt, { yaw: this.yaw, tilt: this.tilt });
        if (this.words && Math.hypot(w.x - this.wordsFrom.x, w.z - this.wordsFrom.z) > 0.9) { this.words.remove(); this.words = null; }
        const to = this.view(this.to || (this.to = {}));
        if (this.t < 1) {
            this.t = Math.min(1, this.t + dt / V.blendS);
            Drone.blend(this.from, to, this.t, this.now);
        } else Object.assign(this.now, to);
        cam.position.set(this.now.x, this.now.y, this.now.z);
        cam.up.set(0, 1, 0);
        cam.lookAt(this.now.tx, this.now.ty, this.now.tz);
        if (Math.abs(cam.fov - this.now.fov) > 1e-3) { cam.fov = this.now.fov; cam.updateProjectionMatrix(); }
        cam.updateMatrixWorld();
        // (the world goes on round the door he went in by)
        const out = this.place ? this.outside : w;
        this.streamAt.set(out.x, out.y, out.z);
        this.near = this.env.route.project(out.x, out.z, this.near, this.near || {});
        this.prompt();
        return !this.done;
    }

    prompt() {
        const w = this.walker;
        let offer = null;
        if (!this.fade) {
            if (this.place) offer = this.place.offer(w.x, w.z);
            else {
                const door = this.doors.find(d => Math.hypot(d.x - w.x, d.z - w.z) < d.reachM);
                if (door) offer = { text: door.id === 'house' ? 'Try the door (E)' : 'Go in (E)', door };
            }
        }
        const text = offer ? offer.text : '';
        this.offer = offer;
        if (text === this.said) return;
        this.said = text;
        this.actButton.hidden = !offer;
        this.actButton.textContent = text;
    }

    streamS() { return this.near && this.near.index >= 0 ? this.near.s : this.vehicle.routeS || 0; }

    close() {
        this.off.forEach(remove => remove());
        Modals.close(this.bar);
        this.pad.remove();
        if (this.words) this.words.remove();
        if (this.fade) this.fade.dark.remove();
        document.body.classList.remove('on-foot');
        this.body.close();
        return { ...this.now };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { OnFoot, OnFootBody, OnFootSession };
