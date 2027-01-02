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
        return CarPhysics.base || (CarPhysics.base = Object.freeze({
            // The body: its weight and how it sits (the engine is behind the rear axle, so the front carries little of it)
            kg: 1420, frontShare: 0.38, wheelbase: 2.35, trackFront: 1.486, trackRear: 1.534, heightM: 0.47, tyreM: 0.33,
            yawTurn: 2250, pitchTurn: 1900, rollTurn: 520,
            // Each wheel's spring (N/m), damper (N s/m), and the bar across the axle (N/m); the stop at the end of the travel
            spring: [46e3, 70e3], damper: [3650, 5500], bar: [37e3, 24.5e3], stopM: 0.07, stop: 420e3,
            // The tyres: grip at the load they carry at rest, how it falls with more, and the slip each way at which it is most
            // (past it they let go slowly: that is what a slide is held on)
            grip: [1.32, 1.31], loadFade: 0.08, slipAlong: 0.1, slipSide: [0.13, 0.12], shape: 1.4,
            wheelTurn: 1.15, engineTurn: 0.16,
            // The air (0.5 rho Cd A), and what the tyres take to roll
            drag: 0.35, roll: 0.013,
            // The engine: [rpm, Nm] at full throttle, idle, the limiter, what it holds back with when shut
            torque: [[600, 170], [1000, 235], [2000, 305], [3000, 345], [4000, 385], [4600, 400], [5500, 392], [6600, 378], [7300, 338], [7450, 300]],
            idle: 780, top: 7400, hold: [22, 62], keep: 0.9, litres: 3.8,
            // Which axle it drives (0 front, 1 rear); the revs it shifts up at with the foot off and what the whole throttle adds,
            // the same for down; what the clutch adds to the idle as it pulls away
            drives: 1, up: [2900, 4250], down: [1300, 2700], pulls: 2900,
            gears: [3.91, 2.32, 1.61, 1.28, 1.08, 0.88], reverse: 3.59, final: 3.44, shiftS: 0.24,
            // The brakes (Nm at the wheels of an axle), the handbrake on the rear, and how much more a braked tyre holds along
            // than it does to the side: a stop on the tyres' own grip (33 m from 100 km/h) felt weak to the player
            brakes: [6200, 3100], hand: [2400, 1400], bite: 1.4,
            // How much more a tyre holds to the side and along while it is braked and turned at once, and how much of the
            // front brakes the lock takes off before the two share the grip. With none of it the full brakes took a third of
            // the turn and more, and the player found no steering left: about 1.2 g each way at once is what they asked for
            keen: [0.35, 0.58], yields: 0.45,
            // The locking of the rear axle: Nm for each rad/s between its wheels, and the most of the drive's own torque
            lock: 110, lockShare: 0.45, lockLeast: 90,
            // What the stability control brakes with (Nm of turning, and N along)
            helps: 8000, helpDrag: 1200,
            // The hands. The lock they use to turn in (a turning circle of about 11 m), the most the wheels go (against a slide), and
            // how fast: hands on a real wheel turn the road wheels about 1 rad/s, and quicker to catch a slide
            lockMost: 0.5, steerMost: 0.95, steerRate: [1.8, 4],
            // The foot: how long it takes to the floor (s). And without the help, the wheelspin (m/s) past which it eases off:
            // a key cannot hold half a pedal
            footS: 0.35, spins: 2,
            // How long they take to ask for all of the turn, at a walk and at speed, and to let go of it (s); the turn itself
            // follows `lagS` behind (with the help on, and off)
            askS: [0.22, 0.14], letGoS: 0.1, lagS: [0.05, 0.12],
            // What full lock asks for: a turn that pulls this much to the side (g), a share of it at a walk and all from
            // `fullMs`, and how near to the tyres' best slip the front may go for it
            turnG: 1.24, walk: 0.6, fullMs: 15, near: 0.97,
            // With the help on: how much slip the front wheels take for each rad/s the turning is off what was asked for, and
            // the most of it (rad)
            holds: 0.3, holdMost: 0.1,
            // What of the body meets the ground: [left, from which axle (1 front, -1 rear, 0 halfway), how far past it, how high]
            // in metres. They give the angles of CrashPhysics.SLOPES: a bank steeper than about 15 degrees meets the nose before
            // the tyres. What the ground pushes back with (N/m, N s/m, N at the most), and the rub of metal along it
            clears: 0.26,
            shell: [[0.7, 1, 0.95, 0.245], [-0.7, 1, 0.95, 0.245], [0.7, -1, 0.9, 0.22], [-0.7, -1, 0.9, 0.22], [0.5, 0, 0, 0.18], [-0.5, 0, 0, 0.18]],
            shove: 2.2e5, shoveDamp: 1.3e4, shoveMost: 2.6e5, scrape: 0.35,
            // A bank a little steeper than the nose clears lifts it, and it scrapes up. Steeper by all of `digs` (rad) it meets
            // the front of the car and not its underside: that stops it
            digs: 0.28,
            // A tyre pushes to the side once it has rolled this far (m): what makes the first touch soft
            rollM: 0.25,
            // The hands turn in with more lock than the bend needs once the car turns, and take it off again: rad for each rad/s
            // still to come, from nothing at a walk to all of it at 20 m/s
            lead: 0.12,
            // What the air presses it down with (0.5 rho Cl A), and the share of it on the front. More than the real car has: the
            // grip it adds at speed is what a player feels as steering
            wing: 1.1, wingFront: 0.38,
            // The throttle drives the rear wheels alone, so it takes nothing from the front tyres but the weight it lifts off
            // them. That alone took 14 % of the turn at half throttle, and the car felt slow to turn: this share of the loss
            // is given back at half throttle and at all of it (more there, and every bend on full throttle is a slide)
            nose: [0.9, 0.1],
            // The slide the driver holds with the lock on, and with it off (rad), below `slowMs` and over `fastMs`
            tail: { slowMs: 15, fastMs: 38, turned: [0.52, 0.1], straight: [0.16, 0.05] },
            // The side grip the throttle takes from the rear in a bend: with the help off (CarPhysics.free, the rider mode
            // Track), and with it on
            free: { loose: 0.3, held: 0.15 },
            // The foot comes off in a bend: the rear gives up this share of its side grip ([help, Track]), less each moment for
            // `liftS`, and the tail steps out. (Little of it without the help: at 0.3 a driver with keys spun off the Susten road)
            lift: [0.3, 0.1], liftS: 0.7,
            // A slide the throttle makes, with the help on: most of the lock and the throttle ask for the tail to be out at `angle`
            // rad once both are held for `holdS`, and `growS` more until it is all there; all of it below `slowMs` and none
            // over `fastMs`. The front wheels hold it there (by `in` and `gain`, as a catch) and the rear
            // gives up `loose` of its side grip, so it goes out and comes in by the throttle, and never snaps
            power: { from: 0.5, holdS: 0.2, growS: 0.5, angle: 0.5, slowMs: 22, fastMs: 50, loose: 0.55, in: 2.2, gain: 0.35, slip: 0.13 },
            // A slide held on the throttle with the hands off the wheel or nearly (every mode): past `from` rad with the foot down
            // the front wheels run free and follow the way the car goes, as a real car's do when they are let go, and the foot
            // sets the angle: `least` rad with a little throttle and `most` with all of it. What counts is the foot over the last
            // `footS`, so a key can be feathered. `hands` is how much lock takes the wheels back without the help
            drift: { from: 0.14, out: 0.06, footS: 0.35, least: 0.17, most: 0.6, hands: 0.35, trim: 0.05, loose: 0.3, in: 2.4, gain: 0.35, slip: 0.13, fastMs: [32, 55] },
            // A slide that is caught: steered against over `from` rad it is. (Measured at the rear axle: the middle of a car in
            // a tight slow turn goes up to 10 degrees sideways with no slide at all, and was taken for one: the lock came off.)
            // `from` is past the slip of a hard bend, or the way into the next bend is taken for a catch and the wheels stand
            // straight. The tail comes in by `in` of its angle each second; the front wheels
            // take `gain` rad of slip for each rad/s it is off that, and never more than `slip`. The
            // opposite lock still held fades within `near` rad of straight, and counts again `restS` after. The rear tyres
            // hold `grips` more while it still goes out: a driver feels the tail go a good while before a player sees it
            caught: { from: 0.17, in: 1.5, gain: 0.35, slip: 0.13, near: 0.06, restS: 0.05, grips: 0.8 },
            // A doughnut: full lock and full throttle held for `holdS` below `belowMs` say that a spin is meant (a hairpin
            // is taken faster than that, or its exit would be one), and nobody
            // catches the tail then. How fast the car comes round (rad/s), and how hard that is held (1/s2)
            loop: { holdS: 1, belowMs: 7.5, turn: 2.3, pull: 5, steer: 0.1 }
        }));
    }

    // The other cars that can be driven, each by what it has of its own (specOf). Power, torque and weight are the published
    // ones of the real types; weight on the front axle, springs and gears of some are from memory. `ends`: half the body's
    // width, how far past the front axle the nose is and how high, the same of the tail, and the belly's height
    static get KINDS() {
        return CarPhysics.kinds || (CarPhysics.kinds = Object.freeze({
            // The open two-seater with the high engine (177 kW at 8300 rpm): even on its axles, quick to turn, nothing below 6000
            highrev: {
                kg: 1270, roofM: 1.285, litres: 2, frontShare: 0.5, wheelbase: 2.4, trackFront: 1.47, trackRear: 1.47, heightM: 0.46, tyreM: 0.313,
                yawTurn: 1850, spring: [54e3, 54e3], damper: [4150, 4150], bar: [34e3, 20e3], grip: [1.27, 1.25],
                drag: 0.38, wing: 1, wingFront: 0.5, wheelTurn: 0.95, engineTurn: 0.1,
                torque: [[600, 110], [1500, 160], [2500, 181], [4000, 191], [5600, 192], [6100, 201], [7500, 208], [8300, 204], [8900, 186], [9050, 150]],
                idle: 850, top: 9000, gears: [3.133, 2.045, 1.481, 1.161, 0.971, 0.811], reverse: 2.8, final: 4.756, shiftS: 0.18,
                // (pulled away at high revs, as it has to be)
                pulls: 4600, lock: 90, lockLeast: 40, turnG: 1.2, steerRate: [2.1, 4.2],
                power: { angle: 0.46, loose: 0.58 }, free: { loose: 0.42 }, drift: { loose: 0.36 }, lift: [0.34, 0.14],
                ends: [0.66, 0.79, 0.186, 0.79, 0.186, 0.14], clears: 0.24
            },
            // The open two-seater with the long bonnet and the six in it (141 kW): softer, and its torque is low down
            longnose: {
                kg: 1290, roofM: 1.29, litres: 2.8, frontShare: 0.51, wheelbase: 2.54, trackFront: 1.45, trackRear: 1.45, heightM: 0.49, tyreM: 0.313,
                yawTurn: 2000, spring: [39e3, 39e3], damper: [2900, 2900], bar: [22e3, 9e3], grip: [1.18, 1.16],
                drag: 0.44, wing: 0.8, wingFront: 0.48, wheelTurn: 0.95, engineTurn: 0.17,
                torque: [[600, 150], [1000, 190], [2000, 238], [3000, 264], [3950, 280], [4800, 270], [5300, 254], [6000, 222], [6500, 185]],
                idle: 750, top: 6500, gears: [4.21, 2.49, 1.66, 1.24, 1], reverse: 3.85, final: 3.15, shiftS: 0.3,
                lock: 60, lockShare: 0.25, lockLeast: 30, turnG: 1.1, steerRate: [1.7, 3.8],
                power: { angle: 0.5, loose: 0.6 }, free: { loose: 0.34 }, lift: [0.28, 0.1],
                ends: [0.66, 0.65, 0.163, 0.65, 0.174, 0.14], clears: 0.26
            },
            // The small saloon (96 kW): the front wheels pull it, so the throttle makes it run wide, and only lifting off or the
            // handbrake brings its tail round
            saloon00: {
                kg: 1235, roofM: 1.43, litres: 2, drives: 0, frontShare: 0.61, wheelbase: 2.615, trackFront: 1.49, trackRear: 1.49, heightM: 0.54, tyreM: 0.307,
                yawTurn: 2050, spring: [34e3, 25e3], damper: [2750, 1900], bar: [13e3, 17e3], grip: [1.08, 1.06],
                drag: 0.42, wing: 0.7, wingFront: 0.5, wheelTurn: 0.9, engineTurn: 0.15,
                torque: [[600, 95], [1000, 125], [2000, 150], [3000, 164], [4300, 174], [5000, 170], [5500, 166], [6200, 146], [6700, 120]],
                idle: 800, top: 6600, gears: [3.42, 2.14, 1.45, 1.03, 0.81], reverse: 3.46, final: 3.82, shiftS: 0.32,
                lock: 12, lockShare: 0.03, lockLeast: 15, turnG: 1, steerRate: [1.7, 3.6], nose: [0.5, 0],
                tail: { turned: [0.3, 0.07] }, lift: [0.3, 0.24], loop: { holdS: Infinity },
                ends: [0.64, 0.77, 0.209, 0.77, 0.222, 0.16], clears: 0.28
            },
            // The tiny one with two cylinders behind (18 kW): it weighs nothing and has no power, so what it has is corner speed
            tiny: {
                kg: 600, roofM: 1.335, litres: 0.65, frontShare: 0.41, wheelbase: 1.84, trackFront: 1.14, trackRear: 1.14, heightM: 0.5, tyreM: 0.275,
                yawTurn: 430, pitchTurn: 380, rollTurn: 150, spring: [12.5e3, 18.5e3], damper: [1000, 1500], bar: [3e3, 0], grip: [1.06, 1.04],
                drag: 0.42, wing: 0.3, wingFront: 0.42, wheelTurn: 0.3, engineTurn: 0.05,
                torque: [[600, 24], [1000, 31], [2000, 39], [3000, 42], [3800, 41], [4500, 37.5], [5200, 30], [5600, 22]],
                idle: 850, top: 5500, gears: [3.25, 2.067, 1.3, 0.872], reverse: 4.024, final: 4.875, shiftS: 0.35,
                lock: 4, lockShare: 0.03, lockLeast: 5, turnG: 0.98, steerRate: [2.2, 4.2],
                power: { angle: 0.28, loose: 0.5 }, free: { loose: 0.2 }, drift: { least: 0.1, most: 0.32 }, lift: [0.36, 0.2], loop: { holdS: Infinity },
                ends: [0.5, 0.5, 0.258, 0.48, 0.151, 0.12], clears: 0.33
            }
        }));
    }

    // The numbers of this car
    get spec() { return CarPhysics.specOf(this.kind); }

    // Every car's numbers: the black coupe's (SPEC) with what its row in CarPhysics.KINDS has of its own. What the row
    // leaves out of the stiff things that hold a car up and stop it goes by its weight
    static specOf(kind) {
        const own = CarPhysics.KINDS[kind];
        if (!own) return CarPhysics.SPEC;
        const made = CarPhysics.made || (CarPhysics.made = {});
        if (made[kind]) return made[kind];
        const C = CarPhysics.SPEC, kg = own.kg / C.kg, top = own.top / C.top, parts = {};
        for (const key of ['stop', 'shove', 'shoveDamp', 'shoveMost', 'yawTurn', 'pitchTurn', 'rollTurn', 'helps', 'helpDrag', 'lockLeast']) parts[key] = C[key] * kg;
        for (const key of ['brakes', 'hand']) parts[key] = C[key].map(n => n * kg * own.tyreM / C.tyreM);
        for (const key of ['up', 'down', 'hold']) parts[key] = C[key].map(n => n * (key === 'hold' ? own.litres / C.litres : top));
        parts.pulls = C.pulls * top;
        const [half, nose, high, tail, up, belly] = own.ends;
        parts.shell = [[half, 1, nose, high], [-half, 1, nose, high], [half, -1, tail, up], [-half, -1, tail, up], [half * 0.7, 0, 0, belly], [-half * 0.7, 0, 0, belly]];
        for (const key of Object.keys(own)) parts[key] = C[key] && typeof C[key] === 'object' && !Array.isArray(C[key]) ? { ...C[key], ...own[key] } : own[key];
        return (made[kind] = Object.freeze({ ...C, ...parts }));
    }

    // The slide the driver lets the car take at a speed, `lock` 0 to 1 how much of the lock is on into the bend. Low gears
    // have the pull to hold the tail out, and that is meant; at speed it is a twitch, and is caught
    static slideFor(v, lock, C = CarPhysics.SPEC) {
        const H = C.tail, u = Math.max(0, Math.min(1, (v - H.slowMs) / (H.fastMs - H.slowMs))), at = ([slow, fast]) => slow + (fast - slow) * Math.sqrt(u);
        return at(H.straight) + (at(H.turned) - at(H.straight)) * lock;
    }

    // The envelope of a tyre's grip. What it can do is a circle: what it turns with and what it brakes (or pulls) with are
    // the two sides of a right angle, and together they are never longer than the grip. Asked for more than that the ask
    // keeps its direction, atan2(pull, turn), and comes back to the circle: full lock with full brakes gives cos 45 and
    // sin 45, 71 % of each, and half brakes still leave 89 % of the turn
    static envelope(turn, pull) {
        const asks = Math.hypot(turn, pull);
        if (asks <= 1) return { turn, pull };
        const angle = Math.atan2(pull, turn);
        return { turn: Math.cos(angle), pull: Math.sin(angle) };
    }

    // The slip (1 at the most grip) at which a tyre gives `share` of what it has
    static slipAt(share, C = CarPhysics.SPEC) {
        const n = C.shape;
        return Math.tan(Math.asin(Math.max(0, Math.min(1, share))) / n) / Math.tan(Math.PI / 2 / n);
    }

    // What `ask` of the lock (-1 to 1) is at a speed: how fast the car turns (rad/s), the slip of its front tyres for that, and
    // the angle of its front wheels once it turns so and nothing slides
    bendFor(v, grip, ask) {
        const C = this.spec, much = Math.min(1, Math.abs(ask)), sign = Math.sign(ask);
        const g = 9.81 * (C.turnG + C.wing * v * v / C.kg / 9.81) * grip * (C.walk + (1 - C.walk) * Math.min(1, v / C.fullMs));
        // (the tighter of the two limits, run into each other)
        const tight = Math.tan(C.lockMost) / C.wheelbase, pulls = g / Math.max(1, v * v), curve = much / Math.cbrt(tight ** -3 + pulls ** -3);
        const share = curve * v * v / 9.81 / grip / (1 + C.wing * v * v / C.kg / 9.81), slip = CarPhysics.slipAt(Math.min(C.near, share / C.grip[0]), C) * C.slipSide[0], rear = CarPhysics.slipAt(Math.min(C.near, share / C.grip[1]), C) * C.slipSide[1];
        return { turn: sign * curve * v, slip: sign * slip, steer: sign * Math.min(C.lockMost, Math.atan(curve * C.wheelbase) + slip - rear) };
    }

    static torqueAt(rpm, C = CarPhysics.SPEC) {
        const T = C.torque;
        if (rpm <= T[0][0]) return T[0][1];
        for (let i = 1; i < T.length; i++) if (rpm <= T[i][0]) return T[i - 1][1] + (T[i][1] - T[i - 1][1]) * (rpm - T[i - 1][0]) / (T[i][0] - T[i - 1][0]);
        return 0;
    }

    // `world` {height(x, z): the ground's height, grip(x, z): its share of dry asphalt's, drag(x, z): what loose ground takes (m/s2)}
    constructor({ x, z, yaw, speed = 0 }, world, kind = 'flatsix') {
        this.kind = kind;
        const C = this.spec, a = C.wheelbase * (1 - C.frontShare), b = C.wheelbase * C.frontShare;
        this.world = world;
        this.front = a;
        this.rear = b;
        this.wheels = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([side, axle]) => ({
            side, axle, x: side * (axle ? C.trackRear : C.trackFront) / 2, z: axle ? -b : a,
            rest: C.kg * 9.81 * (axle ? 1 - C.frontShare : C.frontShare) / 2,
            ground: 0, next: 0, grip: 1, loose: 0, travel: 0, load: 0, spin: 0, turned: 0, slip: 0, lean: 0, along: 0, across: 0
        }));
        this.shell = C.shell.map(([left, end, out, up]) => ({ x: left, z: end > 0 ? a + out : end < 0 ? -b - out : (a - b) / 2, end, up, ground: 0, next: 0, slope: 0, deep: null }));
        this.nosed = 0;
        this.place({ x, z, yaw, speed });
    }

    // On the ground at (x, z), rolling straight
    place({ x, z, yaw, speed = 0 }) {
        const C = this.spec;
        Object.assign(this, { x, z, yaw, vf: speed, vs: 0, turn: 0, y: 0, vy: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, steer: 0, gear: 1, rpm: C.idle, shiftT: 0, sinceShift: 9, wanted: 0, power: 0, powerS: 0, drift: 0, foot: 0, lifts: 0, throttle: 0, brake: 0, hand: 0, ask: 0, topS: 0, backS: 0, air: 0, accel: 0, side: 0, helped: 0, loop: 0, loopS: 0, free: false, over: null, caught: 0 });
        for (const w of this.wheels) {
            w.ground = w.next = this.heightAt(w, x, z, null);
            w.spin = speed / C.tyreM;
        }
        this.settle();
        while (this.gear < C.gears.length && this.rpmIn(this.gear) > C.top * 0.57) this.gear++;
    }

    // The body put level with the ground its wheels are on, at rest on its springs
    settle() {
        const C = this.spec, [fl, fr, rl, rr] = this.wheels.map(w => w.ground);
        const across = (fl - fr + rl - rr) / 2 / C.trackFront, along = (fl + fr - rl - rr) / 2 / C.wheelbase;
        this.roll = across;
        this.pitch = -along;
        this.y = C.heightM + (this.wheels[0].ground + this.wheels[1].ground) / 2 + this.front * this.pitch;
        this.vy = this.vf * along;
        this.pitchV = this.rollV = 0;
        for (const w of this.wheels) { w.travel = w.lean = 0; w.load = w.rest; }
        for (const b of this.shell) {
            const p = this.spot(b), y = this.world.height(p.x, p.z);
            b.ground = b.next = Number.isFinite(y) ? y : this.y - C.heightM;
            b.deep = null;
        }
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
        const C = this.spec, ratio = (gear < 0 ? C.reverse : C.gears[gear - 1]) * C.final;
        return Math.abs(this.wheels[2 * C.drives].spin + this.wheels[2 * C.drives + 1].spin) / 2 * ratio * 60 / (2 * Math.PI);
    }

    // The gearbox shifts by itself: up near the limiter with the throttle open and early with it shut, down when the engine
    // would pull better there. The brake held once it stands puts it in reverse, and the throttle takes it out again
    shift(dt, told) {
        const C = this.spec;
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
        // (with the tail out it stays in its gear until it has sung at the limiter for a while: a shift drops the slide)
        this.topS = this.rpmIn(this.gear) > C.top - 150 ? this.topS + dt : 0;
        if (Math.abs(this.slide || 0) > 0.14 && told.throttle > 0.5 && this.topS < (this.gear > 1 ? 0.25 : 0.7)) return;
        if (this.loop > 0 && this.gear === 1) return;
        const now = this.rpmIn(this.gear), up = C.up[0] + C.up[1] * told.throttle ** 1.5, to = (gear) => {
            this.shifted = Math.sign(gear - this.gear);
            this.gear = gear;
            this.shiftT = C.shiftS;
            this.sinceShift = 0;
        };
        // (not while the wheels only spin)
        const spins = this.wheels[2 * C.drives].slip > 0.35 && this.gear < 3;
        if (now > up && this.gear < C.gears.length && !(spins && now < C.top - 60)) return to(this.gear + 1);
        const down = C.down[0] + C.down[1] * Math.max(told.throttle, told.brake * 0.75);
        if (this.gear > 1 && this.rpmIn(this.gear - 1) < Math.min(C.top * 0.905, down * 1.5) && now < down) to(this.gear - 1);
    }

    // One step of the game: `told` {steer: 1 to the left, throttle, brake, hand}, each 0 to 1
    step(dt, told) {
        const C = this.spec, N = 8, h = dt / N, { world } = this;
        if (this.over) return this.roll3(dt);
        const s = Math.sin(this.yaw), c = Math.cos(this.yaw), wx = this.vf * s + this.vs * c, wz = this.vf * c - this.vs * s;
        this.shift(dt, told);
        const back = this.gear < 0, asks = back ? told.brake : told.throttle, brake = back ? told.throttle : told.brake;
        // (a key is all or nothing: the foot takes `footS` to the floor)
        const throttle = Math.min(asks, this.throttle + dt / C.footS);
        // (the pedal as it is asked for: `footS` down and nothing up made 60 % of a key count as 25)
        this.foot += (asks - this.foot) * Math.min(1, dt / C.drift.footS);
        this.lifts = Math.max(0, this.lifts - dt / C.liftS, (this.throttle - throttle) * Math.min(1, Math.max(0, Math.abs(this.vf) - 6) / 6));
        this.throttle = throttle;
        this.brake = brake;
        this.hand = told.hand;
        const L = C.loop, meant = !back && throttle > 0.9 && Math.abs(told.steer) > 0.9 && !(brake > 0) && this.gear === 1 && Math.hypot(this.vf, this.vs) < L.belowMs * (this.loop ? 2 : 1) && !(this.air > 0.1) && told.steer * this.ask >= 0;
        this.loopS = meant ? this.loopS + dt : 0;
        this.loop = Math.max(0, Math.min(1, this.loop + (this.loopS > L.holdS ? dt / 0.5 : meant ? 0 : -dt / 0.35)));

        // The ground each wheel comes to in this step. What stands up more than a kerb in front of a wheel is not driven up
        let blocked = false;
        for (const w of this.wheels) {
            const p = this.spot(w, this.x + wx * dt, this.z + wz * dt, this.yaw + this.turn * dt), y = world.height(p.x, p.z);
            const next = Number.isFinite(y) ? y : w.ground;
            if (next - w.ground > Math.max(0.32, 1.6 * Math.hypot(wx, wz) * dt)) { blocked = true; w.next = w.ground; } else w.next = next;
            w.grip = world.grip(p.x, p.z);
            w.loose = world.drag(p.x, p.z);
        }
        this.blocked = blocked;
        // And what the nose, the tail and the belly come to. `up` is how fast the ground rises on the way there
        this.nosed = 0;
        for (const b of this.shell) {
            const p = this.spot(b, this.x + wx * dt, this.z + wz * dt, this.yaw + this.turn * dt), y = world.height(p.x, p.z);
            b.ground = b.next;
            b.next = Number.isFinite(y) ? y : b.ground;
            const ahead = world.height(p.x + s * 0.25, p.z + c * 0.25), back = world.height(p.x - s * 0.25, p.z - c * 0.25);
            b.slope = Number.isFinite(ahead) && Number.isFinite(back) ? Math.max(-2, Math.min(2, (ahead - back) / 0.5)) : 0;
        }

        // What the hands ask: 0 to 1 of the grip the front tyres have, never more. A key is all or nothing, so it comes on
        // over a moment, longer at speed
        const v = Math.max(0, this.vf), far = Math.min(1, v / 40), away = Math.abs(told.steer) < Math.abs(this.ask) || told.steer * this.ask < 0;
        const askS = away ? C.letGoS * (1 + far * 0.5) : C.askS[0] + (C.askS[1] - C.askS[0]) * far, most = dt / askS;
        this.ask += Math.max(-most, Math.min(most, told.steer - this.ask));
        this.slide = v > 3 ? Math.atan2(this.vs - this.turn * this.rear, v) : 0;
        const K = C.caught, drifts = v > 4 ? Math.atan2(this.vs - this.turn * this.rear, v) : 0;
        if (Math.abs(drifts) > K.from && told.steer * drifts > 0 && !(this.hand > 0) && !this.loop) this.caught = K.restS * Math.sign(drifts);
        else if (this.caught && (Math.abs(drifts) < 0.05 || drifts * this.caught < 0 || this.hand > 0)) this.caught = this.hand > 0 || told.steer * this.caught < -0.3 ? 0 : Math.sign(this.caught) * Math.max(0, Math.abs(this.caught) - dt);
        // (steered into it again: the player wants the slide)
        else if (this.caught && told.steer * drifts < -0.3) this.caught = 0;

        const vf0 = this.vf;
        for (let k = 0; k < N; k++) this.substep(h, (k + 1) / N, throttle, brake);
        for (const w of this.wheels) w.ground = w.next;
        this.accel += ((this.vf - vf0) / dt - this.accel) * Math.min(1, dt * 8);
        this.air = this.wheels.every(w => w.load <= 0) ? this.air + dt : 0;
        if (this.tips()) this.turnOver();
        // (it stands: no creep down a hill with the foot off, as with the handbrake on)
        if (!throttle && Math.abs(this.vf) < 0.25 && Math.abs(this.vs) < 0.25) { this.vf *= 0.5; this.vs *= 0.5; this.turn *= 0.5; for (const w of this.wheels) w.spin *= 0.5; }
    }

    substep(h, share, throttle, brake) {
        const C = this.spec, W = this.wheels, R = C.tyreM;
        const at = W.map(w => w.ground + (w.next - w.ground) * share);
        const slopeAlong = ((at[0] + at[1]) - (at[2] + at[3])) / 2 / C.wheelbase, slopeAcross = ((at[0] + at[2]) - (at[1] + at[3])) / 2 / C.trackFront;

        // What the driver lets the tail do, and how far past that it is (the help's business alone, and not in a doughnut)
        const v = this.vf, slide = v > 3 ? Math.atan2(this.vs - this.turn * this.rear, v) : 0, out = Math.sign(slide), into = Math.max(0, -this.ask * out);
        const want = CarPhysics.slideFor(v, into, C) + 3 * (this.free || this.hand > 0 ? 1 : Math.max(this.loop, this.drift)), over = Math.max(0, Math.abs(slide) - want);
        const front = v > 1 ? Math.atan2(this.vs + this.turn * this.front, v) : 0, follow = Math.max(0, Math.min(1, (v - 2) / 3));
        // The pedal and the wheel share the grip (envelope); the rear tyres turn with what they have to, and brake with the rest
        const wing = C.wing * v * v, has = (w) => C.grip[w.axle] * w.grip * (1 - C.loadFade * (w.load / w.rest - 1)) * (w.load > 0 ? w.load + wing * (w.axle ? 1 - C.wingFront : C.wingFront) / 2 : 0);
        const wants = brake * C.brakes[0] / C.bite / R / Math.max(1, has(W[0]) + has(W[1])), ends = CarPhysics.envelope(Math.abs(this.ask), Math.min(1.2, wants) * (1 - C.yields * Math.min(1, Math.abs(this.ask))));
        const drift = v > 4 ? slide : 0, K = C.caught, against = this.caught && this.ask * this.caught > 0;
        const eases = against ? Math.max(0, Math.min(1, drift * Math.sign(this.caught) / K.near)) : 1;

        // The hands ask for a turn and not for an angle of the wheels: as tight as the lock allows at a walk, and at speed as
        // much as pulls `turnG` to the side. The turn asked for comes on a moment behind the hands, as a car's does
        const asked = this.ask * eases * (Math.abs(this.ask) > 0.01 ? Math.max(0.5, ends.turn / Math.abs(this.ask)) : 1), bend = this.bendFor(v, (W[0].grip + W[1].grip) / 2, asked);
        this.wanted += (bend.turn - this.wanted) * Math.min(1, h / (this.free ? C.lagS[1] : C.lagS[0]));
        const P = C.power, past = (x) => Math.max(0, Math.min(1, (x - P.from) / (0.85 - P.from)));
        // (keys are all or nothing, so a bend taken on the throttle looks the same as a slide that is meant: that one is held)
        const asks = throttle > P.from && Math.abs(this.ask) > P.from && !(this.hand > 0);
        this.powerS = Math.max(0, Math.min(P.holdS + P.growS, this.powerS + (asks ? h : -3 * h)));
        this.power = !C.drives || this.free || this.loop || this.air > 0.1 ? 0 : Math.max(0, this.powerS - P.holdS) / P.growS * past(throttle) * past(Math.abs(this.ask)) * Math.max(0, Math.min(1, (P.fastMs - v) / (P.fastMs - P.slowMs)));
        // (the foot that is let up and put down again a few times a second holds the tail where it is)
        const D = C.drift;
        const held = C.drives && Math.abs(slide) > (this.drift > 0 ? D.out : D.from) && this.foot > 0.1 && v > 4 && !against && !(this.hand > 0) && !this.loop && !(this.air > 0.1) && this.ask * slide < 0.05;
        this.drift = Math.max(0, Math.min(1, this.drift + (held ? h / 0.12 : -h / 0.25)));
        const lets = this.drift * (this.free ? Math.max(0, Math.min(1, (D.hands + 0.2 - Math.abs(this.ask)) / 0.2)) : 1);
        let aim;
        if (this.free) aim = bend.steer + Math.max(-0.08, Math.min(0.08, (bend.turn - this.wanted) * C.lead * Math.min(1, v / 20)));
        else {
            // (the front wheels follow the way the front of the car goes, as a real car's do by themselves, and go on from there
            // by the slip that turn needs; what the car turns more or less than asked is taken up by a little more or less of it)
            const calm = Math.max(0, 1 - Math.abs(slide) / 0.25) * (this.air > 0 || this.hand > 0 ? 0 : 1);
            const slip = bend.slip * Math.max(0, 1 - over * 5 * into) + out * Math.min(0.1, over * 0.45) + Math.max(-C.holdMost, Math.min(C.holdMost, (this.wanted - this.turn) * C.holds)) * calm;
            aim = (front + Math.max(-C.slipSide[0], Math.min(C.slipSide[0], slip))) * follow + bend.steer * (1 - follow);
            if (this.power > 0 && v > 2) {
                const turn = this.side / Math.max(4, v) + P.in * (slide + Math.sign(this.ask) * P.angle * this.power);
                aim += (front + Math.max(-P.slip, Math.min(P.slip, (turn - this.turn) * P.gain)) - aim) * Math.min(1, this.power * 1.5) * follow;
            }
        }
        if (lets > 0 && v > 2) {
            const far = (D.least + (D.most - D.least) * this.foot + D.trim * Math.abs(this.ask)) * Math.max(0.15, Math.min(1, (D.fastMs[1] - v) / (D.fastMs[1] - D.fastMs[0])));
            const turn = this.side / Math.max(4, v) + D.in * (slide - Math.sign(slide) * far);
            aim += (front + Math.max(-D.slip, Math.min(D.slip, (turn - this.turn) * D.gain)) - aim) * lets;
        }
        // Steered against a slide, in every mode: the hands hold the front wheels where the tail comes in at a steady share of
        // its angle each second, so it slows as it nears straight and does not go out on the other side. All of it goes
        // through the front tyres: what they cannot hold is a spin
        if (against && v > 4) {
            const turn = this.side / v + K.in * drift, slip = Math.max(-K.slip, Math.min(K.slip, (turn - this.turn) * K.gain));
            aim += (front + slip - aim) * Math.min(1, Math.abs(this.ask) * 1.5) * Math.min(1, Math.abs(drift) / K.from);
        }
        // (in a doughnut the front wheels are what the car turns about: they are held, `steer` into it)
        aim += (this.ask * C.loop.steer - aim) * this.loop;
        const quick = (against ? C.steerRate[1] : C.steerRate[0] + (this.free ? 0 : Math.abs(slide) * 6)) * h;
        this.steer += Math.max(-quick, Math.min(quick, Math.max(-C.steerMost, Math.min(C.steerMost, aim)) - this.steer));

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

        // The drive: the clutch slips below the revs it pulls away at, and is open while it shifts and while the handbrake is
        // pulled: or the engine turns the wheels the handbrake should hold, and in some gears no tail came out
        const ratio = (this.gear < 0 ? -C.reverse : C.gears[this.gear - 1]) * C.final;
        // (rolling the other way than the gear goes, as after a spin, the clutch is in: an engine turned backwards drove the
        // car on, faster and faster)
        const turned = (W[2 * C.drives].spin + W[2 * C.drives + 1].spin) * ratio < 0 ? 0 : this.rpmIn(this.gear);
        const low = this.gear === 1 || this.gear < 0 ? C.idle + throttle * C.pulls : C.idle;
        const slips = turned < low, open = this.shiftT > 0 || (this.hand > 0 && v > 4), rpm = Math.max(turned, low);
        this.rpm += ((open ? Math.max(C.idle, turned) : rpm) - this.rpm) * Math.min(1, h * (open ? 9 : 24));
        // The foot: straight on, a little wheelspin and no more; in a bend as much as holds the slide, and less past it
        const spinning = Math.max(W[2 * C.drives].slip, W[2 * C.drives + 1].slip) * Math.sign(ratio), may = 1.5 + 6 * Math.max(this.power, this.loop, this.drift) * Math.max(0, 1 - Math.max(0, v - 14) / 22);
        const eased = this.free ? Math.max(0.3, Math.min(1, 1 - (spinning - C.spins) * 0.35)) : this.hand > 0 ? 1 : this.loop + (1 - this.loop) * Math.max(0.15, Math.min(1, 1 - (spinning - may) * 0.8)) * Math.max(0.12, Math.min(1, 1 - (over - 0.04) * 3.2));
        let engine = 0;
        if (!open) {
            engine = rpm > C.top ? 0 : CarPhysics.torqueAt(rpm, C) * throttle * eased;
            if (!slips) engine -= (1 - throttle) * (C.hold[0] + C.hold[1] * rpm / C.top);
        }
        const drive = engine * ratio * C.keep / 2, tied = open || slips ? 0 : C.engineTurn * ratio * ratio / 2;
        // (without the help the throttle takes side grip from the rear in a bend: that is how the tail is brought out by hand)
        const gives = (this.free ? C.free.loose * (0.3 + 0.7 * Math.min(1, Math.max(this.drift, this.powerS / P.holdS))) : C.free.held + Math.max(C.power.loose * this.power, D.loose * this.drift)) * (this.caught || !C.drives ? 0 : throttle) * Math.min(1, Math.max(Math.abs(this.ask), this.drift)) * Math.max(0, Math.min(1, (38 - v) / 18)) + (this.caught ? 0 : C.lift[this.free ? 1 : 0] * this.lifts * Math.min(1, Math.abs(this.ask)) * Math.max(0, Math.min(1, (45 - v) / 20))) - (against ? K.grips * Math.max(0, Math.min(1, (this.side / Math.max(4, v) - this.turn) * Math.sign(drift) * 2)) : 0);
        const lock = Math.max(-1, Math.min(1, (W[2 * C.drives + 1].spin - W[2 * C.drives].spin) * C.lock / (Math.abs(drive) * C.lockShare + C.lockLeast))) * (Math.abs(drive) * C.lockShare + C.lockLeast);

        const nose = W[0].load + W[1].load, rest = W[0].rest + W[1].rest, kept = nose > rest * 0.4 && this.gear > 0 ? 1 + (throttle < 0.5 ? C.nose[0] * throttle * 2 : C.nose[0] + (C.nose[1] - C.nose[0]) * (throttle * 2 - 1)) * Math.max(0, Math.min(0.6, rest / nose - 1)) : 1;
        W.forEach((w, i) => {
            const steer = w.axle ? 0 : this.steer, c = Math.cos(steer), s = Math.sin(steer);
            const vl = this.vs + this.turn * w.z, vf = this.vf - this.turn * w.x, along = vf * c + vl * s, side = vl * c - vf * s;
            const over = Math.max(Math.abs(along), 2.6);
            const sx = (w.spin * R - along) / over / C.slipAlong, sy = w.lean += (-side / over / C.slipSide[w.axle] - w.lean) * Math.min(1, h * Math.max(3, Math.abs(along)) / C.rollM), slip = Math.hypot(sx, sy);
            // (one curve for the whole slip: it rises to the most the tyre has at 1 and falls away past it)
            const most = has(w);
            const pull = slip > 1e-6 ? Math.sin(C.shape * Math.atan(Math.tan(Math.PI / 2 / C.shape) * slip)) / slip * most : 0;
            const both = brake * Math.min(1, Math.abs(this.ask)), bite = sx * along < 0 ? 1 + (C.bite - 1) * brake + C.keen[1] * both : 1, keen = 1 + C.keen[0] * both, fx = pull * sx * bite, fy = pull * sy * keen * (w.axle ? 1 - gives : kept);
            w.slip = Math.sign(sx) * Math.abs(sx);
            w.slides = slip;

            // Its own turning, solved with the tyre's pull as it will be, which is stiffer than the step is short
            let push = 0;
            if (w.axle === C.drives) push = drive + (i % 2 ? -lock : lock);
            const stiff = pull * bite / over / C.slipAlong * R * R, own = C.wheelTurn + (w.axle === C.drives ? tied : 0) + h * stiff;
            w.spin += h * (push - fx * R) / own;
            // (the brakes let go of a wheel that is about to lock)
            const keeps = sx * Math.sign(along || 1) < -1.15 ? 0.25 : 1;
            const spare = w.axle ? Math.sqrt(Math.max(0.05, 1 - Math.min(1, sy * sy))) : ends.pull;
            const holds = Math.min(brake * C.brakes[w.axle] / 2, spare * 0.97 * most * bite * R) * keeps + (w.axle ? this.hand * C.hand[this.free ? 1 : 0] / 2 : 0) + 3;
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

        // The nose, the tail and the belly on the ground: pushed out square to it, and rubbed along it
        for (const b of this.shell) {
            const deep = b.ground + (b.next - b.ground) * share - (this.y - C.heightM + b.up + b.x * this.roll - b.z * this.pitch), before = b.deep, rate = before === null ? 0 : (deep - before) / h;
            b.deep = deep;
            if (!(deep > 0)) continue;
            // (how steep the ground is to the car as it stands now, past the angle that end of it clears)
            const end = Math.sign(b.z), to = b.end ? (Math.atan(b.slope) + this.pitch) * end - C.clears : 0, digs = Math.max(0, Math.min(1, to / C.digs));
            const n = Math.hypot(1, b.slope), push = Math.max(0, Math.min(C.shoveMost, C.shove * deep + C.shoveDamp * Math.max(-2, rate))) / 2;
            const lift = push / n * (1 - digs), back = -(b.slope / n + (Math.sign(b.slope) - b.slope / n) * digs) * push - C.scrape * lift * Math.tanh(this.vf * 2);
            // (how hard it met it, for the damage: the speed into the slope)
            if (before !== null && before <= 0 && b.end) this.nosed = Math.max(this.nosed, Math.abs(this.vf) * (Math.abs(b.slope) / n + (1 - Math.abs(b.slope) / n) * digs));
            up += lift;
            pitch -= lift * b.z;
            roll += lift * b.x;
            ahead += back;
            yaw -= back * b.x;
        }

        const speed = this.speed;
        ahead -= C.drag * speed * this.vf;
        left -= C.drag * speed * this.vs;
        // The stability control: well past the slide the driver wants it brakes single wheels against the turn, and it damps
        // the swing back. Off with the handbrake up
        this.helped = 0;
        const wild = Math.max(0, over - 0.06);
        if (this.loop) yaw += C.yawTurn * C.loop.pull * this.loop * (Math.sign(this.ask) * C.loop.turn - this.turn);
        if (wild && !against && !(this.hand > 0) && up > 0 && v > 4) {
            this.helped = out * Math.min(1, wild * 5) - (this.turn - out * -0.2) * 0.1 * Math.min(1, wild * 10);
            yaw += this.helped * C.helps;
            ahead -= Math.min(1, Math.abs(this.helped)) * C.helpDrag;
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

    // Whether the springs' small angles no longer do: leaning far from the ground under it, or in the air and turning
    tips() {
        if (typeof CarTumble === 'undefined') return false;
        const C = this.spec, [a, b, c, d] = this.wheels.map(w => w.ground), flies = this.air > 0.06;
        const pitch = this.pitch - Math.atan((c + d - a - b) / 2 / C.wheelbase), roll = this.roll - Math.atan((a + c - b - d) / 2 / C.trackFront);
        return Math.max(Math.abs(pitch), Math.abs(roll)) > (flies ? 0.4 : 0.55) || (flies && Math.max(Math.abs(this.pitchV), Math.abs(this.rollV)) > 1.5);
    }

    turnOver() {
        if (!this.over && typeof CarTumble !== 'undefined') this.over = new CarTumble(this);
        return this.over;
    }

    // A step off its wheels (CarTumble). The place, the way and the turning stay this class's own, so a wall or another
    // vehicle pushes it as before; the heading goes on by the turning alone, or it would jump half a circle end over end
    roll3(dt) {
        const C = this.spec, T = this.over, way = this.way();
        T.p[0] = this.x; T.p[2] = this.z;
        T.v[0] = way.x; T.v[2] = way.z;
        T.w[1] += this.turn - T.told;
        const lands = T.step(dt, (x, z) => this.world.height(x, z), this.world.grip(this.x, this.z));
        [this.x, this.y, this.z] = T.p;
        this.turn = T.told = T.w[1];
        this.yaw += this.turn * dt;
        this.vy = T.v[1];
        this.air = T.touching ? 0 : this.air + dt;
        this.throttle = this.brake = this.ask = this.steer = this.loop = this.loopS = this.slide = this.accel = this.side = 0;
        this.rpm += (C.idle - this.rpm) * Math.min(1, dt * 4);
        this.blocked = false;
        for (const w of this.wheels) { w.slides = w.slip = 0; w.turned = (w.turned + w.spin * dt) % (2 * Math.PI); }
        if (lands) {
            const at = T.angles(), v = [...T.v];
            Object.assign(this, { yaw: at.yaw, pitch: at.pitch, roll: at.roll, pitchV: 0, rollV: 0, over: null, gear: 1, air: 0 });
            this.go(v[0], v[2]);
            for (const w of this.wheels) {
                const p = this.spot(w, this.x, this.z, this.yaw);
                w.ground = w.next = this.world.height(p.x, p.z);
                w.travel = w.rate = 0;
                w.spin = this.vf / C.tyreM;
            }
        } else this.go(T.v[0], T.v[2]);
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
            // The car of debug mode (RiderCars)
            car: 'car01_claw',
            // The hubs of a car's model stand this far over its group (CarModels.HUB)
            hubM: 0.32,
            // Where its body meets a wall: [left, ahead] of its middle on the black coupe (`size`, by which the others' are
            // scaled), and how high over the ground
            size: [1.8, 4.46],
            // Where a ride in it begins, past the leg's start
            startM: 8,
            // Slower than this (m/s), and with no pedal pressed, it is held on its handbrake
            heldMs: 0.5,
            corners: [[0.84, 2.05], [-0.84, 2.05], [0, 2.2], [0.88, 0.7], [-0.88, 0.7], [0.88, -0.7], [-0.88, -0.7], [0.84, -2.0], [-0.84, -2.0], [0, -2.2]], bumperM: 0.5,
            // Closing faster than this on another vehicle is a wreck, with a rider or a cyclist sooner; it is over after a while
            hardMs: 8, riderMs: 5, wreckS: 5, heightM: 2,
            // Closing faster than this on a wall or a vehicle the car leaves its wheels
            upsetMs: 13,
            // Put back on the road it goes through the others for a moment, as the bike does
            clearS: 3,
            // Tipped this far, or this far over the ground and still, for so long: put back on the road
            tippedRad: 0.7, hungM: 0.7, hungS: 1.5,
            // Loose ground: its share of the grip, what it takes (m/s2), and how rough it is (m)
            loose: { grip: 0.58, drag: 0.9, roughM: 0.012 },
            // How much more of its lean on the springs is drawn than there is
            leanMore: 0.8,
            // Kept this far from the leg's ends (m)
            endM: 40
        });
    }

    // `id`: which car of RiderCars
    constructor(game, id = DriveCar.RULE.car) {
        const R = DriveCar.RULE, v = this.vehicle = game.vehicle, env = this.env = game.environment;
        this.game = game;
        this.own = RiderCars.LIST[id] || RiderCars.LIST[R.car];
        const { kind } = this.own, size = CrashPhysics.kindOf(kind);
        this.half = size.length / 2;
        this.corners = R.corners.map(([left, on]) => [left * size.width / R.size[0], on * size.length / R.size[1]]);
        this.t = this.clearT = 0;
        this.track = null;
        if (typeof TestTrack !== 'undefined' && TestTrack.wanted(window.location.search)) {
            this.track = new TestTrack({ x: v.position.x, y: v.position.y + TestTrack.RULE.overM, z: v.position.z, yaw: v.yawAngle }).build(game.scene);
            this.track.tune(kind);
            this.track.free = typeof RiderModes !== 'undefined' && RiderModes.get().assist === 'off';
            this.track.panel(() => this.putBack());
            if (game.setTimeOfDay) game.setTimeOfDay('day');
        }
        this.wreck = null;
        this.car = new Car(game.scene, env, { ...RiderCars.made(RiderCars.has(id) ? id : R.car), direction: 1, speed: 0, startSegment: Math.floor(env.route.toUnits(v.routeS || env.startS)) });
        this.car.drivenByPlayer = true;
        this.dressed = false;
        this.walls = typeof CrashWalls !== 'undefined' && !this.track ? new CrashWalls(v) : null;
        this.physics = new CarPhysics(this.track ? this.track.start : { x: v.position.x, z: v.position.z, yaw: v.yawAngle, speed: v.speed }, {
            height: (x, z) => this.height(x, z),
            grip: (x, z) => this.gripAt(x, z),
            drag: () => (this.wheelLoose ? R.loose.drag : 0)
        }, kind);
        this.rests = null;
        this.was = null;
        this.gearbox = typeof Gearbox !== 'undefined' ? new Gearbox(kind, { auto: false, ...Sound.GEARBOX }, Sound.voiceOf(kind, true)) : null;
        v.drives = this;
        v.leanAngle = v.leanVelocity = 0;
        this.tell();
        this.draw(1);
    }

    height(x, z) {
        if (this.track) return this.track.height(x, z);
        // (at the foot of a wall the bike's own rule keeps its height: a car stands on the land there)
        const v = this.vehicle, read = v.surfaceAt(x, z), y = v.atFoot ? this.env.ground.groundY(x, z, null) : read;
        if (!this.wheelLoose) return y;
        return y + DriveCar.RULE.loose.roughM * (Math.sin(x * 2.9 + z * 1.3) + Math.sin(z * 3.7 - x * 1.9));
    }

    gripAt(x, z) {
        if (this.track) return this.track.grip(x, z);
        const ground = this.env.ground, kind = ground.kindAt ? ground.kindAt(x, z) : 'road';
        // (the land's zones are squares of 8 m: at one place in six the middle of the tarmac was a shoulder by them, and the
        // car lost its grip there. The road is as wide as it is drawn)
        const onRoad = () => { const loc = this.vehicle.locateNear ? this.vehicle.locateNear(x, z, 10) : null; return !!loc && Math.abs(loc.lateral) <= ground.halfRoad(loc) + 0.15; };
        const paved = kind === 'road' || this.vehicle.worldPaved || onRoad() || (this.env.stopAreas || []).some(a => a.edgeDistance(x, z) < 0.6);
        // (each wheel has its own ground: one on the verge does not make a gravel road of the whole)
        this.wheelLoose = !paved;
        this.looseN = (this.looseN || 0) + (paved ? 0 : 1);
        return (paved ? 1 : DriveCar.RULE.loose.grip) * (this.vehicle.weatherGrip ? this.vehicle.weatherGrip() : 1);
    }

    // One step of the game's clock, in the place of the bike's own
    step(dt, told) {
        // (the rider mode without the hairpin help has none for the car either: the player looked for it there)
        this.physics.free = this.track ? this.track.free : typeof RiderModes !== 'undefined' && RiderModes.get().assist === 'off';
        const P = this.physics, v = this.vehicle;
        this.t += dt;
        // (over the line it rolls to a stand under the card)
        if (this.rides && this.game.finished) told = { ...told, throttle: 0, brake: 0.5, hand: 0 };
        // (a car that stands with no foot on a pedal is held: on a hill it rolled away while its driver looked round)
        else if (!told.throttle && !told.brake && P.speed < DriveCar.RULE.heldMs && !P.over) told = { ...told, hand: 1 };
        this.was = this.pose();
        if (this.wreck) this.stepWreck(dt);
        else {
            this.looseN = 0;
            P.step(dt, told);
            this.scraped();
            this.loose = this.looseN > 2;
            this.hitWalls();
            this.hitTraffic();
            this.nosedIn();
            if (this.track) this.track.watch(P, dt);
            if (!this.wreck) { if (!P.over) this.leaveMarks(); this.leaves(dt); }
        }
        this.tell();
        if (this.gearbox) {
            const box = this.gearbox, C = this.physics.spec;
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
        const P = this.physics, v = this.vehicle, C = this.physics.spec, g = this.car.carGroup;
        if (!v.prevRenderPos || !v.renderPosition) {
            v.prevRenderPos = v.position.clone();
            v.renderPosition = v.position.clone();
        } else v.prevRenderPos.copy(v.position);
        v.prevRenderYaw = v.yawAngle;
        if (this.wreck && !this.wreck.flew && !P.over) {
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
        // (always the road's: gravel is the mark of a side road, and the chase camera starts again on one)
        v.worldSurfaceKind = 'asphalt';
        const at = this.env.route.project(v.position.x, v.position.z, { index: v.currentRoadSegment }, v.projection);
        if (at.index >= 0) v.setRouteIndex(at.index);
    }

    pose() {
        const P = this.physics;
        return { x: P.x, y: P.y, z: P.z, yaw: P.yaw, over: P.over ? [...P.over.q] : null, pitch: P.pitch, roll: P.roll, travel: P.wheels.map(w => w.travel),
            // (how far the body leans on its springs, each way)
            leanPitch: ((P.wheels[0].travel + P.wheels[1].travel) - (P.wheels[2].travel + P.wheels[3].travel)) / 2 / P.spec.wheelbase, leanRoll: ((P.wheels[1].travel + P.wheels[3].travel) - (P.wheels[0].travel + P.wheels[2].travel)) / 2 / CarPhysics.SPEC.trackRear };
    }

    // The model between the last two steps, its wheels on the ground and turned
    draw(share) {
        const car = this.car, g = car.carGroup, P = this.physics, C = this.physics.spec;
        if (!this.dressed) this.dressed = typeof CarModels === 'undefined' || !!car.modelled || CarModels.dress(car) === true;
        this.vehicle.group.visible = false;
        if (this.wreck && !this.wreck.flew && !P.over) return;
        const now = this.pose(), was = this.was || now, mix = (a, b) => a + (b - a) * share;
        const yaw = mix(was.yaw, now.yaw), pitch = mix(was.pitch, now.pitch), roll = mix(was.roll, now.roll), s = Math.sin(yaw), c = Math.cos(yaw);
        // (the model's own middle is halfway between its axles, the body's nearer the rear one)
        const back = C.wheelbase / 2 - this.physics.front, over = C.heightM - DriveCar.RULE.hubM - this.own.raised;
        g.rotation.order = 'YXZ';
        if (now.over) {
            // (the whole rotation: the nearer way between the two steps, and the model's middle from the weight's)
            const last = was.over || CarTumble.from(was.yaw, was.pitch, was.roll), sign = last.reduce((sum, each, i) => sum + each * now.over[i], 0) < 0 ? -1 : 1;
            const q = last.map((each, i) => each * sign * (1 - share) + now.over[i] * share), size = Math.hypot(...q), turned = q.map(each => each / size);
            const [x, y, z] = CarTumble.turn(turned, [0, -over, -back]);
            g.quaternion.set(...turned);
            g.position.set(mix(was.x, now.x) + x, mix(was.y, now.y) + y, mix(was.z, now.z) + z);
            g.updateMatrixWorld(true);
            return;
        }
        // (from behind and above a sports car hardly seems to lean: a little more of it is drawn, and the wheels stay put)
        const more = DriveCar.RULE.leanMore, held = v => Math.max(-0.045, Math.min(0.045, v * more)), nod = held(mix(was.leanPitch, now.leanPitch)), tip = held(mix(was.leanRoll, now.leanRoll));
        g.rotation.set(pitch + nod, yaw, roll + tip);
        g.position.set(mix(was.x, now.x) - back * s, mix(was.y, now.y) - over + back * pitch, mix(was.z, now.z) - back * c);
        const wheels = car.wheels || [];
        if (wheels.length === 4) {
            if (!this.rests || this.rests[0].wheel !== wheels[0]) this.rests = wheels.map(wheel => ({ wheel, y: wheel.position.y }));
            this.rests.forEach(({ wheel, y }) => {
                const own = P.wheels.findIndex(w => (w.x > 0) === (wheel.position.x > 0) && (w.z > 0) === (wheel.position.z > 0)), w = P.wheels[own];
                wheel.rotation.order = 'YXZ';
                wheel.rotation.y = w.axle ? 0 : Math.max(-0.72, Math.min(0.72, P.steer)); // (the arches have no room for more)
                wheel.rotation.x = w.turned;
                wheel.position.y = y + Math.max(-0.1, Math.min(0.12, mix(was.travel[own], now.travel[own]) - w.x * tip + w.z * nod));
                // (a caliper goes with its hub and steers, and does not turn with the wheel)
                const held = car.calipers && car.calipers[wheels.indexOf(wheel)];
                if (held) { held.position.y = wheel.position.y; held.rotation.y = wheel.rotation.y; }
            });
        }
        car.setBrakes(P.brake > 0.05);
        g.updateMatrixWorld(true);
    }

    body() {
        const P = this.physics, way = P.way();
        return CrashPhysics.body(this.own.kind, { x: P.x, z: P.z, vx: way.x, vz: way.z, spin: P.turn, kg: P.spec.kg });
    }

    take(part) {
        const P = this.physics, way = P.way();
        P.go(way.x + part.dvx, way.z + part.dvz);
        P.turn = Math.max(-5, Math.min(5, P.turn + part.spin));
    }

    // The nose or the tail into a bank steeper than it clears (CarPhysics.SPEC.shell): heard, and dented by a hard one
    nosedIn() {
        const P = this.physics, met = P.nosed;
        if (!(met > 3) || P.over) return;
        const end = P.vf < 0 ? -1 : 1, s = Math.sin(P.yaw) * end, c = Math.cos(P.yaw) * end;
        this.blow(met, { x: P.x + s * (this.half - 0.13), z: P.z + c * (this.half - 0.13), nx: -s, nz: -c }, Math.min(0.35, (met - 3) * 0.03));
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
        const y = P.y - P.spec.heightM + R.bumperM;
        this.walls.near(P.x, y, P.z);
        for (let go = 0; go < 3; go++) {
            const s = Math.sin(P.yaw), c = Math.cos(P.yaw);
            let worst = null;
            for (const [left, on] of this.corners) {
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
            if (!P.over) this.upset(out.closing, worst.nx, worst.nz);
        }
    }

    // A hard blow lifts the car and turns it over the thing it ran into, sooner from the side than head-on: below the
    // bumpers it stops, and the rest goes on. (nx, nz) points away from the thing
    upset(closing, nx, nz) {
        const P = this.physics, R = DriveCar.RULE, past = closing - R.upsetMs;
        if (!(past > 0)) return false;
        const T = P.turnOver(), side = Math.abs(nx * Math.cos(P.yaw) - nz * Math.sin(P.yaw)), turn = Math.min(5, past * (0.07 + 0.2 * side));
        if (T) T.kick([0, Math.min(4, 0.6 + past * 0.11), 0], [-nz * turn, 0, nx * turn]);
        return !!T;
    }

    // On its roof or its side: what strikes the ground hard is bent and heard
    scraped() {
        const T = this.physics.over, P = this.physics;
        if (!T || !(T.hardest > 2.5)) return;
        const [x, y, z] = CarTumble.turn(T.q, T.hit), damage = this.t - (this.bentT || -1) > 0.15 ? this.damage() : null;
        if (damage) {
            this.bentT = this.t;
            this.draw(1);
            damage.hit({ point: new THREE.Vector3(P.x + x, P.y + y, P.z + z), dir: new THREE.Vector3(0, 1, 0), depth: Math.min(0.22, T.hardest * 0.022), parts: 0, broad: 1.4 });
        }
        this.blow(T.hardest);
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
        if (this.track) return;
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
        const scene = game.traffic.wrecks.crash(car, other, at), mine = scene.bodies.find(one => one.other === car);
        this.wreck = { scene, mine, t: 0 };
        // (thrown over: the scene has the other one and its people, and this car goes on as a body of its own)
        if (mine) {
            P.go(mine.vx, mine.vz);
            P.turn = Math.max(-5, Math.min(5, P.turn + mine.spin));
            this.upset(scene.closing, at.nx, at.nz);
        }
        this.blow(9);
    }

    stepWreck(dt) {
        this.wreck.t += dt;
        const g = this.car.carGroup, P = this.physics;
        if (P.over) {
            P.step(dt, {});
            this.scraped();
            this.hitWalls();
            const { mine } = this.wreck, way = P.way();
            if (mine) Object.assign(mine, { vx: way.x, vz: way.z, spin: P.turn });
            this.wreck.flew = true;
            if (P.over ? P.over.stillS > DriveCar.RULE.hungS || this.wreck.t > 14 : this.wreck.t > DriveCar.RULE.wreckS) this.putBack();
            return;
        }
        if (this.wreck.flew) {
            // (back on its wheels it stands on the brakes until the wreck is over)
            P.step(dt, { steer: 0, throttle: 0, brake: P.vf > 0.5 ? 1 : 0, hand: 0 });
            this.hitWalls();
            if (this.wreck.t > DriveCar.RULE.wreckS) this.putBack();
            return;
        }
        P.x = g.position.x; P.z = g.position.z; P.yaw = g.rotation.y; P.y = g.position.y - DriveCar.RULE.hubM + P.spec.heightM;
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
        if (this.track) {
            this.hungS = P.over && P.over.stillS > 0 ? (this.hungS || 0) + dt : 0;
            if (this.track.off(P.x, P.z) || this.hungS > R.hungS) this.putBack();
            return;
        }
        const lost = typeof ground.mapped === 'function' && !ground.mapped(P.x, P.z);
        const wet = !lost && typeof OnFootSession !== 'undefined' && Math.floor(this.t * 6) !== Math.floor((this.t - 1 / 60) * 6) && OnFootSession.inWater(env, P.x, P.z) && P.y - P.spec.heightM < ground.groundY(P.x, P.z, null) + 0.4;
        const past = Number.isFinite(s) && (s > env.endS + (this.rides ? DriveCar.RULE.endM : -5) || s < env.startS - 60);
        const over = P.y - P.spec.heightM - this.height(P.x, P.z);
        const hung = P.over ? P.over.stillS > 0 || P.over.t > 14 : Math.max(Math.abs(P.pitch), Math.abs(P.roll)) > R.tippedRad || (over > R.hungM && P.speed < 2);
        this.hungS = hung ? (this.hungS || 0) + dt : 0;
        if (lost || wet || past || this.hungS > R.hungS) this.putBack();
    }

    // A ride begins on the road beside the bikes' bays: in the lane, standing
    toStart() {
        const { env } = this, P = this.physics, v = this.vehicle, lane = {}, s = env.startS + DriveCar.RULE.startM;
        env.route.laneCurve(env.route.toUnits(s), 1, 0, 0, lane);
        v.position.set(lane.x, lane.y, lane.z);
        v.setRouteIndex(Math.floor(env.route.toUnits(s)));
        P.place({ x: lane.x, z: lane.z, yaw: lane.heading, speed: 0 });
        this.was = null;
        this.tell();
        v.prevRenderPos.copy(v.position);
        v.prevRenderYaw = v.yawAngle;
    }

    // On the road where it is nearest, whole, in the lane of the way it was going
    putBack() {
        const { env } = this, P = this.physics, v = this.vehicle, lane = {}, M = DriveCar.RULE.endM;
        this.endWreck();
        if (this.track) {
            this.hungS = 0;
            P.place({ ...this.track.start, speed: 0 });
            this.was = null;
            this.tell();
            v.prevRenderPos.copy(v.position);
            v.prevRenderYaw = v.yawAngle;
            return;
        }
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
        // (a tyre sings before it lets go: that is how a driver hears where the grip ends)
        const tyres = frame.tyres = { squeal: 0, rub: 0, pitch: 0 };
        if (!this.wreck && !this.loose) for (const w of P.wheels) {
            const [squeal, over] = this.sings(w);
            tyres.rub = Math.max(tyres.rub, squeal * 0.6 + over * 0.4);
            if (squeal > tyres.squeal) { tyres.squeal = squeal; tyres.pitch = over; }
        }
        if (frame.wet) tyres.squeal *= 0.15;
        frame.slide = 0;
    }

    // How loud a wheel's tyre is, 0 to 1, from three quarters of its grip to a whole slide, and how far past its grip it is
    sings(w) {
        const P = this.physics, C = this.physics.spec, past = w.slides || 0;
        if (!(w.load > 0)) return [0, 0];
        const rubs = Math.hypot(w.slip * C.slipAlong, past * C.slipSide[w.axle] * 0.7) * Math.max(P.speed, Math.abs(w.spin) * C.tyreM);
        return [Math.max(0, Math.min(1, (past - 0.75) / 0.9)) * Math.min(1, rubs / 1.6) * Math.min(1, 0.35 + 0.65 * w.load / w.rest), Math.max(0, Math.min(1, (past - 1.1) / 3))];
    }

    // The black lines and the smoke of the tyres that slide
    leaveMarks() {
        const { game } = this, P = this.physics, C = this.physics.spec, marks = game.slideMarks;
        let smoke = 0, from = null;
        P.wheels.forEach((w, i) => {
            const past = w.slides || 0, at = P.spot(w);
            if (!(w.load > 0) || past < 1.25) return;
            if (marks) marks.touch(`car${i}`, at.x, w.ground, at.z, 'tyre', this.vehicle.currentRoadSegment, Math.min(1, (past - 1) * 0.8));
            const rubs = Math.abs(w.spin * C.tyreM - P.vf) + Math.abs(P.vs - P.turn * P.rear);
            const puff = this.loose || (this.vehicle.weatherGrip && this.vehicle.weatherGrip() < 1) ? 0 : Math.min(1.7, (past - 1.6) * 0.3 * Math.min(1, rubs / 6));
            if (puff > smoke) { smoke = puff; from = { x: at.x, y: w.ground + 0.1, z: at.z }; }
        });
        if (from && smoke > 0.34 && game.particles) game.particles.createTireSmoke(from, this.vehicle.velocity, smoke);
    }

    // The camera is the car's own, not the road's: it stands behind the way the car goes, so in a slide the car turns in
    // the picture and the road ahead stays in it, and it is still when the car is. All of it moves smoothly: the slide
    // comes in with speed, and through a spring
    view(input, dt = 1 / 60) {
        const P = this.physics, v = Math.hypot(P.vf, P.vs), way = Math.atan2(P.vs, P.vf), slide = P.gear < 0 ? 0 : way * Math.max(0, Math.min(1, (Math.PI - Math.abs(way)) / 0.6)), share = Math.max(0, Math.min(1, (v - 3) / 6));
        const want = this.wreck ? 0 : Math.max(-0.5, Math.min(0.5, slide * 0.7)) * share;
        this.lookSide = (this.lookSide || 0) + (want - (this.lookSide || 0)) * (1 - Math.exp(-dt * 6));
        input.offset.z = input.offset.z < -9 ? input.offset.z - 1 : input.offset.z * 1.25;
        input.yaw += this.lookSide;
        input.track = input.trackEase = true;
        input.atRide = false;
    }

    // The bike back on the road where the car is
    close() {
        const { car, vehicle: v } = this;
        this.endWreck();
        v.drives = null;
        if (this.track) this.track.close();
        this.track = null;
        v.group.visible = true;
        v.speed = 0;
        if (car.carGroup) car.carGroup.removeFromParent();
        return { x: v.position.x, z: v.position.z };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { CarPhysics, DriveCar };
