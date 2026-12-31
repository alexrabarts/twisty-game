// A car to drive, in debug mode only (DriveCar.KEY in a world ride with `?debug`): the black rear-engined coupe of the
// traffic (`flatsix`, js/carmodels.js) with physics of its own. The bike's object goes along unseen where the car is, so
// everything that asks where the player is (the streamed land, the traffic, the chase camera, the HUD) follows the car.
// A ride the car was driven in keeps no time, and the car does not cross the finish.
//
//   CarPhysics   the car, no THREE: a body on four sprung wheels, tyres that share one grip between turning and pulling,
//                an engine with a torque curve, six gears that shift by themselves, a limited-slip rear axle, brakes.
//                Axes of the car: x to its left, y up, z ahead. Metres, seconds, newtons, radians.
//   DriveCar     what Game runs while the car is out: its model, the ground and the walls under it, the traffic it runs
//                into, and what the bike's object and the gearbox of the sound are told.
class CarPhysics {
    static get SPEC() {
        return Object.freeze({
            // The body: its weight and how it sits (the engine is behind the rear axle, so the front carries little of it)
            kg: 1420, frontShare: 0.38, wheelbase: 2.35, trackFront: 1.49, trackRear: 1.49, heightM: 0.47, tyreM: 0.33,
            yawTurn: 2250, pitchTurn: 1900, rollTurn: 520,
            // Each wheel's spring (N/m), damper (N s/m), and the bar across the axle (N/m); the stop at the end of the travel
            spring: [38e3, 58e3], damper: [3300, 5000], bar: [21e3, 9e3], stopM: 0.07, stop: 420e3,
            // The tyres: grip at the load they carry at rest, how it falls with more, and the slip each way at which it is most
            grip: [1.1, 1.16], loadFade: 0.1, slipAlong: 0.1, slipSide: [0.14, 0.115], shape: 1.45,
            wheelTurn: 1.15, engineTurn: 0.16,
            // The air (0.5 rho Cd A), and what the tyres take to roll
            drag: 0.35, roll: 0.013,
            // The engine: [rpm, Nm] at full throttle, idle, the limiter, what it holds back with when shut
            torque: [[600, 170], [1000, 235], [2000, 305], [3000, 345], [4000, 385], [4600, 400], [5500, 392], [6600, 378], [7300, 338], [7450, 300]],
            idle: 780, top: 7400, hold: [22, 62], keep: 0.9,
            gears: [3.91, 2.32, 1.61, 1.28, 1.08, 0.88], reverse: 3.59, final: 3.44, shiftS: 0.2,
            // The brakes (Nm at the wheels of an axle), and the handbrake on the rear
            brakes: [4600, 2400], hand: 3200,
            // The locking of the rear axle: Nm for each rad/s between its wheels, and the most of the drive's own torque
            lock: 110, lockShare: 0.45,
            // The front wheels: the most they turn, and how fast they go there and come back (rad/s)
            steerMost: 0.6, steerRate: 1.5, steerBack: 2.6
        });
    }

    // How far the front wheels turn at a speed: what the turn at the limit of the grip needs and the slip that goes with it
    static steerLimit(v, grip = 1) {
        const C = CarPhysics.SPEC;
        return Math.min(C.steerMost, C.wheelbase * 10.4 * grip / Math.max(v * v, 1) + 0.105);
    }

    static torqueAt(rpm) {
        const T = CarPhysics.SPEC.torque;
        if (rpm <= T[0][0]) return T[0][1];
        for (let i = 1; i < T.length; i++) if (rpm <= T[i][0]) return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (rpm - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
        return 0;
    }

    // `world` {height(x, z): the ground's height, grip(x, z): its share of dry asphalt's, drag(x, z): what loose ground takes (m/s2)}
    constructor({ x, z, yaw, speed = 0 }, world) {
        const C = CarPhysics.SPEC, a = C.wheelbase * (1 - C.frontShare), b = C.wheelbase * C.frontShare;
        this.world = world;
        this.front = a;
        this.rear = b;
        this.wheels = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([side, axle]) => ({
            side, axle, x: side * (axle ? C.trackRear : C.trackFront) / 2, z: axle ? -b : a,
            rest: C.kg * 9.81 * (axle ? 1 - C.frontShare : C.frontShare) / 2,
            ground: 0, next: 0, grip: 1, loose: 0, travel: 0, load: 0, spin: 0, turned: 0, slip: 0, along: 0, across: 0
        }));
        this.place({ x, z, yaw, speed });
    }

    // On the ground at (x, z), rolling straight
    place({ x, z, yaw, speed = 0 }) {
        const C = CarPhysics.SPEC;
        Object.assign(this, { x, z, yaw, vf: speed, vs: 0, turn: 0, y: 0, vy: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, steer: 0, gear: 1, rpm: C.idle, shiftT: 0, sinceShift: 9, throttle: 0, brake: 0, hand: 0, backS: 0, air: 0, accel: 0, side: 0, helped: 0 });
        for (const w of this.wheels) {
            w.ground = w.next = this.heightAt(w, x, z, null);
            w.spin = speed / C.tyreM;
        }
        this.settle();
        while (this.gear < C.gears.length && this.rpmIn(this.gear) > 4200) this.gear++;
    }

    // The body put level with the ground its wheels are on, at rest on its springs
    settle() {
        const C = CarPhysics.SPEC, [fl, fr, rl, rr] = this.wheels.map(w => w.ground);
        const across = (fl - fr + rl - rr) / 2 / C.trackFront, along = (fl + fr - rl - rr) / 2 / C.wheelbase;
        this.roll = across;
        this.pitch = -along;
        this.y = C.heightM + (this.wheels[0].ground + this.wheels[1].ground) / 2 + this.front * this.pitch;
        this.vy = this.vf * along;
        this.pitchV = this.rollV = 0;
        for (const w of this.wheels) { w.travel = 0; w.load = w.rest; }
    }

    spot(w, x = this.x, z = this.z, yaw = this.yaw) {
        const s = Math.sin(yaw), c = Math.cos(yaw);
        return { x: x + w.x * c + w.z * s, z: z - w.x * s + w.z * c };
    }

    heightAt(w, x, z, last, yaw = this.yaw) {
        const p = this.spot(w, x, z, yaw), y = this.world.height(p.x, p.z);
        return Number.isFinite(y) ? y : last === null ? 0 : last;
    }

    get speed() { return Math.hypot(this.vf, this.vs); }

    rpmIn(gear) {
        const C = CarPhysics.SPEC, ratio = (gear < 0 ? C.reverse : C.gears[gear - 1]) * C.final;
        return Math.abs(this.wheels[2].spin + this.wheels[3].spin) / 2 * ratio * 60 / (2 * Math.PI);
    }

    // The gearbox shifts by itself: up near the limiter with the throttle open and early with it shut, down when the engine
    // would pull better there. The brake held once it stands puts it in reverse, and the throttle takes it out again
    shift(dt, told) {
        const C = CarPhysics.SPEC;
        this.shiftT = Math.max(0, this.shiftT - dt);
        this.sinceShift += dt;
        const still = Math.abs(this.vf) < 0.6;
        if (this.gear < 0) {
            if (told.throttle > 0 && this.vf > -0.6) { this.gear = 1; this.backS = 0; }
            return;
        }
        this.backS = still && told.brake > 0.1 && !(told.throttle > 0) ? this.backS + dt : 0;
        if (this.backS > 0.3) { this.gear = -1; return; }
        if (this.shiftT > 0 || this.sinceShift < 0.35 || this.air > 0.1) return;
        const now = this.rpmIn(this.gear), up = 2900 + 4250 * told.throttle ** 1.5, to = (gear) => {
            this.shifted = Math.sign(gear - this.gear);
            this.gear = gear;
            this.shiftT = C.shiftS;
            this.sinceShift = 0;
        };
        // (not while the wheels only spin)
        const spins = this.wheels[2].slip > 0.35 && this.gear < 3;
        if (now > up && this.gear < C.gears.length && !(spins && now < C.top - 60)) return to(this.gear + 1);
        const down = 1300 + 2700 * Math.max(told.throttle, told.brake * 0.75);
        if (this.gear > 1 && this.rpmIn(this.gear - 1) < Math.min(C.top - 700, down * 1.5) && now < down) to(this.gear - 1);
    }

    // One step of the game: `told` {steer: 1 to the left, throttle, brake, hand}, each 0 to 1
    step(dt, told) {
        const C = CarPhysics.SPEC, N = 8, h = dt / N, { world } = this;
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw), wx = this.vf * s + this.vs * c, wz = this.vf * c - this.vs * s;
        this.shift(dt, told);
        const back = this.gear < 0, throttle = back ? told.brake : told.throttle, brake = back ? told.throttle : told.brake;
        this.throttle = throttle;
        this.brake = brake;
        this.hand = told.hand;

        // The ground each wheel comes to in this step. What stands up more than a kerb in front of a wheel is not driven up
        let blocked = false;
        for (const w of this.wheels) {
            const p = this.spot(w, this.x + wx * dt, this.z + wz * dt, this.yaw + this.turn * dt), y = world.height(p.x, p.z);
            const next = Number.isFinite(y) ? y : w.ground;
            if (next - w.ground > 0.32) { blocked = true; w.next = w.ground; } else w.next = next;
            w.grip = world.grip(p.x, p.z);
            w.loose = world.drag(p.x, p.z);
        }
        this.blocked = blocked;

        // The front wheels: turned towards what is asked, and into a slide as a driver's hands let them go
        const v = Math.max(0, this.vf), grip = this.wheels.reduce((sum, w) => sum + w.grip, 0) / 4;
        const slide = v > 4 ? Math.atan2(this.vs - this.turn * this.rear, v) : 0, over = Math.sign(slide) * Math.max(0, Math.abs(slide) - 0.09);
        this.slide = slide;
        const limit = CarPhysics.steerLimit(this.speed, grip), want = Math.max(-C.steerMost, Math.min(C.steerMost, told.steer * limit + over * 0.95));
        const rate = (Math.abs(want) < Math.abs(this.steer) || want * this.steer < 0 ? C.steerBack : C.steerRate) * dt * (1 + Math.abs(over) * 4);
        this.steer += Math.max(-rate, Math.min(rate, want - this.steer));

        const vf0 = this.vf;
        for (let k = 0; k < N; k++) this.substep(h, (k + 1) / N, throttle, brake);
        for (const w of this.wheels) w.ground = w.next;
        this.accel += ((this.vf - vf0) / dt - this.accel) * Math.min(1, dt * 8);
        this.air = this.wheels.every(w => w.load <= 0) ? this.air + dt : 0;
        // (it stands: no creep down a hill with the foot off, as with the handbrake on)
        if (!throttle && Math.abs(this.vf) < 0.25 && Math.abs(this.vs) < 0.25) { this.vf *= 0.5; this.vs *= 0.5; this.turn *= 0.5; for (const w of this.wheels) w.spin *= 0.5; }
    }

    substep(h, share, throttle, brake) {
        const C = CarPhysics.SPEC, W = this.wheels, R = C.tyreM;
        const at = W.map(w => w.ground + (w.next - w.ground) * share);
        const slopeAlong = ((at[0] + at[1]) - (at[2] + at[3])) / 2 / C.wheelbase, slopeAcross = ((at[0] + at[2]) - (at[1] + at[3])) / 2 / C.trackFront;

        // The springs: how far each wheel is pushed up into the body, and what it carries
        W.forEach((w, i) => {
            const hub = this.y - (C.heightM - R) + w.x * this.roll - w.z * this.pitch, travel = at[i] + R - hub;
            w.rate = (travel - w.travel) / h;
            w.travel = travel;
        });
        let up = 0, pitch = 0, roll = 0, ahead = 0, left = 0, yaw = 0;
        W.forEach((w, i) => {
            const other = W[i ^ 1], stop = Math.max(0, w.travel - C.stopM) * C.stop;
            const damp = Math.max(-1.6, Math.min(1.6, w.rate)) * C.damper[w.axle];
            w.load = Math.max(0, Math.min(w.rest * 7, w.rest + C.spring[w.axle] * w.travel + damp + stop + C.bar[w.axle] * (w.travel - other.travel)));
            if (w.travel < -0.13) w.load = 0;
            up += w.load;
            pitch -= w.load * w.z;
            roll += w.load * w.x;
        });

        // The drive: the clutch slips below the revs it pulls away at, and is open while it shifts
        const ratio = (this.gear < 0 ? -C.reverse : C.gears[this.gear - 1]) * C.final, turned = this.rpmIn(this.gear);
        const low = this.gear === 1 || this.gear < 0 ? C.idle + throttle * 2900 : C.idle;
        const slips = turned < low, open = this.shiftT > 0, rpm = Math.max(turned, low);
        this.rpm += ((open ? Math.max(C.idle, turned) : rpm) - this.rpm) * Math.min(1, h * 22);
        // (it holds the wheels it drives at the edge of their grip, not over it, but for a rider on the handbrake)
        const spinning = Math.max(W[2].slip, W[3].slip) * Math.sign(ratio), eased = this.hand > 0 ? 1 : Math.max(0.12, Math.min(1, 1 - (spinning - 1.25) * 1.3));
        let engine = 0;
        if (!open) {
            engine = rpm > C.top ? 0 : CarPhysics.torqueAt(rpm) * throttle * eased;
            if (!slips) engine -= (1 - throttle) * (C.hold[0] + C.hold[1] * rpm / C.top);
        }
        const drive = engine * ratio * C.keep / 2, tied = open || slips ? 0 : C.engineTurn * ratio * ratio / 2;
        const lock = Math.max(-1, Math.min(1, (W[3].spin - W[2].spin) * C.lock / (Math.abs(drive) * C.lockShare + 90))) * (Math.abs(drive) * C.lockShare + 90);

        W.forEach((w, i) => {
            const steer = w.axle ? 0 : this.steer, c = Math.cos(steer), s = Math.sin(steer);
            const vl = this.vs + this.turn * w.z, vf = this.vf - this.turn * w.x, along = vf * c + vl * s, side = vl * c - vf * s;
            const over = Math.max(Math.abs(along), 2.6);
            const sx = (w.spin * R - along) / over / C.slipAlong, sy = -side / over / C.slipSide[w.axle], slip = Math.hypot(sx, sy);
            // (one curve for the whole slip: it rises to the most the tyre has at 1 and falls away past it)
            const most = C.grip[w.axle] * w.grip * (1 - C.loadFade * (w.load / w.rest - 1)) * w.load;
            const pull = slip > 1e-6 ? Math.sin(C.shape * Math.atan(Math.tan(Math.PI / 2 / C.shape) * slip)) / slip * most : 0;
            const fx = pull * sx, fy = pull * sy;
            w.slip = Math.sign(sx) * Math.abs(sx);
            w.slides = slip;

            // Its own turning, solved with the tyre's pull as it will be, which is stiffer than the step is short
            let push = 0;
            if (w.axle) push = drive + (i === 2 ? lock : -lock);
            const stiff = pull / over / C.slipAlong * R * R, own = C.wheelTurn + (w.axle ? tied : 0) + h * stiff;
            w.spin += h * (push - fx * R) / own;
            // (the brakes let go of a wheel that is about to lock)
            const keeps = sx * Math.sign(along || 1) < -1.15 ? 0.25 : 1;
            const holds = brake * C.brakes[w.axle] / 2 * keeps + (w.axle ? this.hand * C.hand / 2 : 0) + 3;
            const slow = h * holds / own;
            w.spin = Math.abs(w.spin) <= slow ? 0 : w.spin - Math.sign(w.spin) * slow;
            w.turned = (w.turned + w.spin * h) % (2 * Math.PI);

            const rub = (C.roll * w.load + w.loose * C.kg / 4) * Math.tanh(along * 2);
            const pa = (fx - rub) * c - fy * s, pl = (fx - rub) * s + fy * c;
            // (the ground pushes square to itself: on a slope some of that is down it)
            const fa = pa - w.load * slopeAlong, fl = pl - w.load * slopeAcross;
            w.along = fx; w.across = fy;
            ahead += fa; left += fl;
            yaw += pa * -w.x + pl * w.z;
            pitch -= C.heightM * pa;
            roll += C.heightM * pl;
        });

        const speed = this.speed;
        ahead -= C.drag * speed * this.vf;
        left -= C.drag * speed * this.vs;
        // The stability control: past a slide a driver would not hold it brakes single wheels against the turn. Off with the
        // handbrake up, for who wants the slide
        this.helped = 0;
        const slide = this.vf > 5 ? Math.atan2(this.vs - this.turn * this.rear, this.vf) : 0, wild = Math.sign(slide) * Math.max(0, Math.abs(slide) - 0.17);
        if (wild && !(this.hand > 0) && up > 0) {
            this.helped = Math.max(-1, Math.min(1, wild * 7 - this.turn * 0.12 * Math.min(1, Math.abs(wild) * 20)));
            yaw += this.helped * 9500;
            ahead -= Math.abs(this.helped) * 1500;
        }

        const vf = this.vf, vs = this.vs;
        // (the axes turn with the car)
        this.vf += h * (ahead / C.kg + this.turn * vs);
        this.vs += h * (left / C.kg - this.turn * vf);
        this.turn += h * yaw / C.yawTurn;
        this.side += (left / C.kg - this.side) * Math.min(1, h * 10);
        this.vy += h * (up / C.kg - 9.81);
        this.pitchV += h * pitch / C.pitchTurn;
        this.rollV += h * roll / C.rollTurn;
        this.y += h * this.vy;
        this.pitch = Math.max(-0.9, Math.min(0.9, this.pitch + h * this.pitchV));
        this.roll = Math.max(-0.9, Math.min(0.9, this.roll + h * this.rollV));
        this.yaw += h * this.turn;
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
        this.x += h * (this.vf * s + this.vs * c);
        this.z += h * (this.vf * c - this.vs * s);
    }

    // The way it goes over the ground, and set from it
    way() {
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
        return { x: this.vf * s + this.vs * c, z: this.vf * c - this.vs * s };
    }

    go(x, z) {
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
        this.vf = x * s + z * c;
        this.vs = x * c - z * s;
    }
}

class DriveCar {
    static get KEY() { return 'KeyH'; }

    static get RULE() {
        return Object.freeze({
            // (black under a blue sky: the coat mirrors the sky, and pure black read as navy)
            kind: 'flatsix', color: 0x241d12,
            // The hubs of a car's model stand this far over its group (CarModels.HUB)
            hubM: 0.32,
            // Where its body meets a wall: [left, ahead] of its middle, and how high over the ground
            corners: [[0.84, 2.05], [-0.84, 2.05], [0, 2.2], [0.88, 0.7], [-0.88, 0.7], [0.88, -0.7], [-0.88, -0.7], [0.84, -2.0], [-0.84, -2.0], [0, -2.2]], bumperM: 0.5,
            // Closing faster than this on another vehicle is a wreck, with a rider or a cyclist sooner; it is over after a while
            hardMs: 8, riderMs: 5, wreckS: 5, heightM: 2,
            // Put back on the road it goes through the others for a moment, as the bike does
            clearS: 3,
            // Tipped this far, or this far over the ground and still, for so long: put back on the road
            tippedRad: 0.7, hungM: 0.7, hungS: 1.5,
            // Loose ground: its share of the grip, what it takes (m/s2), and how rough it is (m)
            loose: { grip: 0.58, drag: 0.9, roughM: 0.012 },
            // Kept this far from the leg's ends (m)
            endM: 40
        });
    }

    constructor(game) {
        const R = DriveCar.RULE, v = this.vehicle = game.vehicle, env = this.env = game.environment;
        this.game = game;
        this.t = this.clearT = 0;
        this.wreck = null;
        this.car = new Car(game.scene, env, { kind: R.kind, color: R.color, direction: 1, speed: 0, startSegment: Math.floor(env.route.toUnits(v.routeS || env.startS)), look: 3 });
        this.car.drivenByPlayer = true;
        this.dressed = false;
        this.walls = typeof CrashWalls !== 'undefined' ? new CrashWalls(v) : null;
        this.physics = new CarPhysics({ x: v.position.x, z: v.position.z, yaw: v.yawAngle, speed: v.speed }, {
            height: (x, z) => this.height(x, z),
            grip: (x, z) => this.gripAt(x, z),
            drag: () => (this.loose ? R.loose.drag : 0)
        });
        this.rests = null;
        this.was = null;
        const name = R.kind;
        this.gearbox = typeof Gearbox !== 'undefined' ? new Gearbox(name, { auto: false, ...Sound.GEARBOX }, Sound.voiceOf(name, true)) : null;
        v.drives = this;
        v.leanAngle = v.leanVelocity = 0;
        this.tell();
        this.draw(1);
    }

    height(x, z) {
        // (at the foot of a wall the bike's own rule keeps its height: a car stands on the land there)
        const v = this.vehicle, read = v.surfaceAt(x, z), y = v.atFoot ? this.env.ground.groundY(x, z, null) : read;
        if (!this.loose) return y;
        return y + DriveCar.RULE.loose.roughM * (Math.sin(x * 2.9 + z * 1.3) + Math.sin(z * 3.7 - x * 1.9));
    }

    gripAt(x, z) {
        const kind = this.env.ground.kindAt ? this.env.ground.kindAt(x, z) : 'road', paved = kind === 'road' || this.vehicle.worldPaved || (this.env.stopAreas || []).some(a => a.edgeDistance(x, z) < 0.6);
        this.loose = !paved;
        return (paved ? 1 : DriveCar.RULE.loose.grip) * (this.vehicle.weatherGrip ? this.vehicle.weatherGrip() : 1);
    }

    // One step of the game's clock, in the place of the bike's own
    step(dt, told) {
        const P = this.physics, v = this.vehicle;
        this.t += dt;
        this.was = this.pose();
        if (this.wreck) this.stepWreck(dt);
        else {
            P.step(dt, told);
            this.hitWalls();
            this.hitTraffic();
            if (!this.wreck) this.leaves(dt);
        }
        this.tell();
        if (this.gearbox) {
            const box = this.gearbox, C = CarPhysics.SPEC;
            box.gear = Math.max(1, P.gear);
            box.reverse = P.gear < 0;
            box.neutral = !!this.wreck;
            box.revs = Math.min(1, P.rpm / C.top);
            box.shift = P.shiftT > 0 ? (P.shifted > 0 ? 'up' : 'down') : null;
            box.cut = P.shiftT > 0 ? (P.shifted > 0 ? 0.25 : 1.1) : 1;
        }
        if (v.position.y !== v.position.y) this.putBack();
    }

    // The bike's object is where the car is, upright and unseen
    tell() {
        const P = this.physics, v = this.vehicle, C = CarPhysics.SPEC, g = this.car.carGroup;
        if (!v.prevRenderPos) v.prevRenderPos = v.position.clone();
        else v.prevRenderPos.copy(v.position);
        v.prevRenderYaw = v.yawAngle;
        if (this.wreck) {
            v.position.set(g.position.x, g.position.y - DriveCar.RULE.hubM, g.position.z);
            v.yawAngle = g.rotation.y;
            v.speed = 0;
        } else {
            v.position.set(P.x, P.y - C.heightM, P.z);
            v.yawAngle = P.yaw;
            v.speed = Math.max(0, P.vf);
        }
        const way = P.way();
        v.velocity.set(way.x, 0, way.z);
        if (!v.meshBasePosition) v.meshBasePosition = new THREE.Vector3();
        v.meshBasePosition.copy(v.position);
        v.group.position.copy(v.position);
        v.leanAngle = v.slideAngle = v.steeringAngle = 0;
        v.isJumping = v.isWheelie = v.crashed = false;
        v.runoff = null;
        v.worldSurfaceKind = this.loose ? 'gravel' : 'asphalt';
        const at = this.env.route.project(v.position.x, v.position.z, { index: v.currentRoadSegment }, v.projection);
        if (at.index >= 0) v.setRouteIndex(at.index);
    }

    pose() {
        const P = this.physics;
        return { x: P.x, y: P.y, z: P.z, yaw: P.yaw, pitch: P.pitch, roll: P.roll, travel: P.wheels.map(w => w.travel) };
    }

    // The model between the last two steps, its wheels on the ground and turned
    draw(share) {
        const car = this.car, g = car.carGroup, P = this.physics, C = CarPhysics.SPEC;
        if (!this.dressed) this.dressed = typeof CarModels === 'undefined' || !!car.modelled || CarModels.dress(car) === true;
        this.vehicle.group.visible = false;
        if (this.wreck) return;
        const now = this.pose(), was = this.was || now, mix = (a, b) => a + (b - a) * share;
        const yaw = mix(was.yaw, now.yaw), pitch = mix(was.pitch, now.pitch), roll = mix(was.roll, now.roll), s = Math.sin(yaw), c = Math.cos(yaw);
        // (the model's own middle is halfway between its axles, the body's nearer the rear one)
        const back = C.wheelbase / 2 - this.physics.front, hub = C.heightM - C.tyreM;
        g.rotation.order = 'YXZ';
        g.rotation.set(pitch, yaw, roll);
        g.position.set(mix(was.x, now.x) - back * s, mix(was.y, now.y) - hub - DriveCar.RULE.hubM + C.tyreM + back * pitch, mix(was.z, now.z) - back * c);
        const wheels = car.wheels || [];
        if (wheels.length === 4) {
            if (!this.rests || this.rests[0].wheel !== wheels[0]) this.rests = wheels.map(wheel => ({ wheel, y: wheel.position.y }));
            this.rests.forEach(({ wheel, y }) => {
                const own = P.wheels.findIndex(w => (w.x > 0) === (wheel.position.x > 0) && (w.z > 0) === (wheel.position.z > 0)), w = P.wheels[own];
                wheel.rotation.order = 'YXZ';
                wheel.rotation.y = w.axle ? 0 : P.steer;
                wheel.rotation.x = w.turned;
                wheel.position.y = y + Math.max(-0.1, Math.min(0.09, mix(was.travel[own], now.travel[own])));
            });
        }
        const lit = P.brake > 0.05 || P.hand > 0;
        for (const lamp of [car.leftBrakeLight, car.rightBrakeLight]) if (lamp && lamp.material && lamp.material.emissiveIntensity !== undefined) lamp.material.emissiveIntensity = lit ? 2.4 : 0.6;
        g.updateMatrixWorld(true);
    }

    body() {
        const P = this.physics, way = P.way();
        return CrashPhysics.body(DriveCar.RULE.kind, { x: P.x, z: P.z, vx: way.x, vz: way.z, spin: P.turn, kg: CarPhysics.SPEC.kg });
    }

    take(part) {
        const P = this.physics, way = P.way();
        P.go(way.x + part.dvx, way.z + part.dvz);
        P.turn = Math.max(-5, Math.min(5, P.turn + part.spin));
    }

    // The walls, the houses and the rails (CrashWalls): the corner deepest in one is put out of it and takes the blow
    hitWalls() {
        const P = this.physics, R = DriveCar.RULE;
        if (P.blocked) {
            // (a step of the land too high to drive up: it stops against it)
            const way = P.way(), fast = Math.hypot(way.x, way.z);
            P.x -= way.x / 60; P.z -= way.z / 60;
            P.go(-way.x * 0.12, -way.z * 0.12);
            P.turn *= 0.6;
            // (the ground under each wheel where it is now, not where it would have gone)
            for (const w of P.wheels) w.ground = P.heightAt(w, P.x, P.z, w.ground);
            this.blow(fast);
        }
        if (!this.walls || P.air > 0.3) return;
        const y = P.y - CarPhysics.SPEC.heightM + R.bumperM;
        this.walls.near(P.x, y, P.z);
        for (let go = 0; go < 3; go++) {
            const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
            let worst = null;
            for (const [left, on] of R.corners) {
                const x = P.x + left * c + on * s, z = P.z - left * s + on * c, hit = this.walls.at(x, y, z, 0.04, true);
                if (hit && hit.deep > (worst ? worst.deep : 0)) worst = { x, z, nx: hit.nx, nz: hit.nz, deep: hit.deep };
            }
            if (!worst) return;
            P.x += worst.nx * Math.min(worst.deep, 0.5);
            P.z += worst.nz * Math.min(worst.deep, 0.5);
            const out = CrashPhysics.hit(this.body(), { x: worst.x, z: worst.z, vx: 0, vz: 0, spin: 0, kg: Infinity, turn: Infinity, stiff: 4e6 }, worst);
            if (!(out.closing > 0)) continue;
            this.take(out.a);
            this.blow(out.closing, worst, out.a.crush);
        }
    }

    // What a blow leaves on it: its panels bent, and the sound
    blow(closing, at = null, crush = 0) {
        if (at && crush > 0.03) {
            const damage = this.damage();
            if (damage) damage.hit({ point: new THREE.Vector3(at.x, this.physics.y + 0.1, at.z), dir: new THREE.Vector3(at.nx, 0, at.nz), depth: crush, parts: 0, broad: 1.6 });
        }
        if (closing > 3 && this.t - (this.soundT || -1) > 0.4 && this.game.soundManager) {
            this.soundT = this.t;
            this.game.soundManager.playCrashSound();
        }
    }

    damage() {
        const group = this.car.carGroup;
        if (typeof Damage === 'undefined' || !this.dressed) return null;
        return this.car.damage && this.car.damage.root === group ? this.car.damage : (this.car.damage = new Damage.Body(group, () => false, this.car.kind));
    }

    // The others on the road, and what lies there after a crash
    hitTraffic() {
        const { traffic } = this.game, P = this.physics, R = DriveCar.RULE;
        if (!traffic || this.t < this.clearT) return;
        const mine = Traffic.box(P.x, P.z, P.yaw, this.car.size, this.mine || (this.mine = {})), theirs = this.theirs || (this.theirs = {});
        const near = (g) => Math.hypot(g.position.x - P.x, g.position.z - P.z) < 12 && Math.abs(g.position.y - P.y) < R.heightM;
        const cyclists = traffic.cyclists ? traffic.cyclists.list : [];
        for (const other of [...traffic.cars, ...traffic.motorcycles, ...cyclists]) {
            const g = Wreck.groupOf(other);
            if (!g || !g.visible || other.waiting || other.wrecked || other.ghostS > 0 || !near(g)) continue;
            if (!(Traffic.overlap(mine, RoadWrecks.box(other, theirs)) > 0)) continue;
            const them = Wreck.Scene.moving(other), me = this.body(), at = CrashPhysics.face(me, P.yaw, them.body, them.yaw), out = CrashPhysics.hit(me, them.body, at);
            if (out.closing > (them.kind === 'bike' || other.root ? R.riderMs : R.hardMs) && traffic.wrecks) return this.crash(other, at);
            P.x += at.nx * (at.deep + 0.02);
            P.z += at.nz * (at.deep + 0.02);
            if (!(out.closing > 0)) continue;
            this.take(out.a);
            other.currentSpeed = Math.max(0, (other.currentSpeed || 0) + out.b.dvx * Math.sin(them.yaw) + out.b.dvz * Math.cos(them.yaw));
            this.blow(out.closing, { ...at }, out.a.crush);
        }
        for (const scene of traffic.wrecks ? traffic.wrecks.scenes : []) for (const one of scene.bodies) {
            if (!near(one.group)) continue;
            const size = CrashPhysics.kindOf(one.kind), g = one.group;
            if (!(Traffic.overlap(mine, Traffic.box(g.position.x, g.position.z, g.rotation.y, size, theirs)) > 0)) continue;
            const me = this.body(), them = CrashPhysics.body(one.kind, { x: g.position.x, z: g.position.z, vx: one.vx, vz: one.vz }), at = CrashPhysics.face(me, P.yaw, them, g.rotation.y), out = CrashPhysics.hit(me, them, at);
            P.x += at.nx * (at.deep + 0.02);
            P.z += at.nz * (at.deep + 0.02);
            if (!(out.closing > 0)) continue;
            this.take(out.a);
            one.vx += out.b.dvx; one.vz += out.b.dvz; one.spin = (one.spin || 0) + out.b.spin;
            scene.asleep = false; scene.stillS = 0;
            this.blow(out.closing, { ...at }, out.a.crush);
        }
    }

    // A hard one is a wreck as the traffic's own are (RoadWrecks): the car is a body of it until it is over
    crash(other, at) {
        const { car, game } = this, P = this.physics;
        this.draw(1);
        car.currentSegment = Math.floor(this.env.route.toUnits(this.vehicle.routeS || 0));
        car.currentSpeed = Math.max(0, P.vf);
        car.lapse = null;
        this.wreck = { scene: game.traffic.wrecks.crash(car, other, at), t: 0 };
        this.blow(9);
    }

    stepWreck(dt) {
        this.wreck.t += dt;
        const g = this.car.carGroup, P = this.physics;
        P.x = g.position.x; P.z = g.position.z; P.yaw = g.rotation.y; P.y = g.position.y - DriveCar.RULE.hubM + CarPhysics.SPEC.heightM;
        P.vf = P.vs = P.turn = 0;
        if (this.wreck.t > DriveCar.RULE.wreckS || !this.game.traffic.wrecks.scenes.includes(this.wreck.scene)) this.putBack();
    }

    endWreck() {
        const wreck = this.wreck, { traffic } = this.game;
        this.wreck = null;
        if (wreck && traffic && traffic.wrecks && traffic.wrecks.scenes.includes(wreck.scene)) traffic.wrecks.clear(wreck.scene);
        // (the traffic puts a cleared car away, out of sight)
        Object.assign(this.car, { wrecked: false, roadWreck: false, waiting: false, wrapped: false });
        this.car.carGroup.visible = true;
        if (this.car.damage) { this.car.damage.undo(); this.car.damage.hits.length = 0; }
    }

    // Off the map, in the water, past the leg's ends, or hung on an edge or on its side for a while: back on the road
    leaves(dt) {
        const P = this.physics, R = DriveCar.RULE, { env } = this, { ground } = env, s = this.vehicle.projection.s;
        const lost = typeof ground.mapped === 'function' && !ground.mapped(P.x, P.z);
        const wet = !lost && typeof OnFootSession !== 'undefined' && Math.floor(this.t * 6) !== Math.floor((this.t - 1 / 60) * 6) && OnFootSession.inWater(env, P.x, P.z) && P.y - CarPhysics.SPEC.heightM < ground.groundY(P.x, P.z, null) + 0.4;
        const past = Number.isFinite(s) && (s > env.endS - 5 || s < env.startS - 60);
        const over = P.y - CarPhysics.SPEC.heightM - this.height(P.x, P.z);
        const hung = Math.max(Math.abs(P.pitch), Math.abs(P.roll)) > R.tippedRad || (over > R.hungM && P.speed < 2);
        this.hungS = hung ? (this.hungS || 0) + dt : 0;
        if (lost || wet || past || this.hungS > R.hungS) this.putBack();
    }

    // On the road where it is nearest, whole, in the lane of the way it was going
    putBack() {
        const { env } = this, P = this.physics, v = this.vehicle, lane = {}, M = DriveCar.RULE.endM;
        this.endWreck();
        const near = env.route.project(P.x, P.z, { index: v.currentRoadSegment }, {}), s = Math.max(env.startS + M, Math.min(env.endS - M, near.index >= 0 ? near.s : v.routeS));
        const way = near.index >= 0 && Math.cos(P.yaw - near.heading) < 0 ? -1 : 1;
        env.route.laneCurve(env.route.toUnits(s), way, 0, 0, lane);
        // (laneCurve's heading is the way the lane is driven)
        v.position.set(lane.x, lane.y, lane.z);
        v.setRouteIndex(Math.floor(env.route.toUnits(s)));
        this.loose = false;
        this.hungS = 0;
        P.place({ x: lane.x, z: lane.z, yaw: lane.heading, speed: 0 });
        this.was = null;
        this.clearT = this.t + DriveCar.RULE.clearS;
        const { traffic } = this.game;
        if (traffic && traffic.clearAround) traffic.clearAround(env.route.toUnits(s), Math.ceil(Game.RESTART_CLEAR_SEGMENTS * 20 / env.route.unitM));
        this.tell();
        v.prevRenderPos.copy(v.position);
        v.prevRenderYaw = v.yawAngle;
    }

    // What the sound of this frame hears of the car, and where the chase camera stands: further back than for a bike, and
    // round toward the way it slides
    heard(frame) {
        const P = this.physics;
        frame.engine = 'car';
        frame.throttle = P.shiftT > 0 ? 0 : P.throttle;
        frame.brake = P.brake;
        frame.speed = P.speed;
        const spins = Math.max(0, Math.max(...P.wheels.map(w => (w.load > 0 ? w.slides || 0 : 0))) - 1.1);
        frame.slide = this.loose || this.wreck ? 0 : Math.min(0.4, spins * 0.25);
    }

    view(input) {
        const P = this.physics;
        input.offset.z = input.offset.z < -9 ? input.offset.z - 1 : input.offset.z * 1.25;
        if (!this.wreck && P.vf > 4) input.yaw += Math.max(-0.35, Math.min(0.35, Math.atan2(P.vs, P.vf) * 0.6));
    }

    // The bike back on the road where the car is
    close() {
        const { car, vehicle: v } = this;
        this.endWreck();
        v.drives = null;
        v.group.visible = true;
        v.speed = 0;
        if (car.carGroup) car.carGroup.removeFromParent();
        return { x: v.position.x, z: v.position.z };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { CarPhysics, DriveCar };
