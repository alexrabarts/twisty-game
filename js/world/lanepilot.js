// A pilot that rides a real Vehicle along a smooth path: it is told a speed, an offset from the path and where to stop,
// and turns them into the steer, throttle and brake that Vehicle.update takes. The curvature it asks for is the path's
// own a little ahead (the lean takes time to come), less a share of how far the bike is off the path and how far it
// heads off it; the steer holds the lean that turns at that curvature, as tools/autopilot.js does (the steer is a
// torque on the lean). The riders of a world's group ride by it (AIMotorcycle.stepBody), the leg's start and end scenes
// ride their bikes by it (EndShot.rideByPhysics, LegStart.pullTrack), and so does the group's physics benchmark
// (tools/group-physics-bench.mjs).
//
// A path is any object with `at(t, out)`: it fills `out` with x, z, heading (the game's yaw: atan2(dx, dz)), curvature
// (1/m, + where the heading grows along the way ridden) and metres (the metres ridden per unit of t) at its parameter
// t, which grows along the way ridden. LanePilot.lane is a world's lane line (WorldRoute.laneCurve) either way, and
// LanePilot.polyline a path through points.
class LanePilot {
    static get RULE() {
        return Object.freeze({
            // Seconds of the path's curvature read ahead, for the lean to come
            previewS: 0.1,
            // The distance (m) the pilot closes its error over: a share 1/L^2 of the offset and 2/L of the heading
            // error go into the curvature asked for, L the larger of `reachM` and `reachS` of the speed
            reachM: 3.5, reachS: 0.55,
            // The steer per radian between the lean held and the lean wanted
            leanGain: 9,
            // The throttle and the brake per m/s off the speed asked for, and the slack before it brakes
            speedGain: 0.6, brakeGain: 1, brakeSlack: 0.2,
            // On a world's physics, the m/s^2 of drive asked for each m/s under the speed asked for, over what holds it
            gainMs2: 6,
            // At walking pace: the handlebar's trim per (1/m) of turn missed per second, its most (1/m), and how soon it
            // fades once the lean alone turns the bike (s)
            trimGain: 6, trimMost: 0.25, trimFadeS: 0.5,
            // The handlebar's share of the turn (Vehicle.lowSpeedShare) from which the steer is the handlebar's alone
            barShare: 0.5,
            // With order.calm (the scenes, seen from close by): the steer that holds the lean wanted is known beforehand and
            // only calmGain a radian off it is added, less calmDamp seconds of the lean's own rate, over calmLagS; the bend is the mean of
            // the path's over calmReadS seconds; and the handlebar takes over from calmShares of the turn on. Its steer
            // is divided by its share: near turnBlendSpeed, where that is next to nothing, it went from one lock to the other
            // and the lean with it, 17 degrees to 1 and back twice a second on one steady bend
            calmGain: 3, calmDamp: 0.1, calmReadS: 0.5, calmLagS: 0.03, calmReachS: 0.8, calmTrim: 2, calmShares: Object.freeze([0.05, 0.4]),
            // With order.bends, the share of the bike's own lean limit a bend is taken at, and of its brake at the lean
            // it holds there (Vehicle.worldBrakeAt) it is braked for at: a quick rider brakes late and trails the brake
            // into the bend, on the brake the lean leaves (LanePilot.limits, bendSpeed). Planned at 0.8 of the brake at
            // full lean, it braked at a quarter of the bike's upright brake for every bend and rode the group's pace
            // 2 m/s slower than the plan; a path tighter than
            // `walkFloor` of the bike's floor radius (WorldPhysics radiusFloor) is ridden at `walkShare` of
            // turnBlendSpeed, where the handlebar turns the bike (the inside lane of a Tremola hairpin is 3.3 m in radius,
            // under the 5 m its lean turns it on); the bends are read `bendAheadM` past the room to brake, every
            // `bendStepM`
            leanShare: 0.9, brakeShare: 0.9, walkFloor: 1.1, walkShare: 0.8, bendAheadM: 6, bendStepM: 2,
            // The braking (m/s^2) a stop is planned at when the order names none
            stopBrake: 3,
            // A stop with a foot down (order.footDown): the throttle is shut and the brake let off where the physics' own
            // foot down (Vehicle.updateWorldSpeed: rollDecel, footDownDecel, the grade) stops the bike at stopAt, less
            // footAtM; up to it the pace eases down at footBrake to footLeastMs
            footBrake: 1.2, footLeastMs: 0.3, footAtM: 0.04,
            // Under the physics' fallSpeed the throttle is never shut while the bike should go on (a shut throttle there puts
            // a foot down and stops it): at least `creep`, over what holds the grade
            creep: 0.04,
            // Near fallSpeed (within tipBandMs over it), where a bike leaned past tipLeanDeg falls over, the steer that leans
            // it further is eased off past tipShare of tipLeanDeg, leanEase a radian past it
            tipShare: 0.75, tipBandMs: 1, leanEase: 5,
            // A tight bend at walking pace is turned on the handlebar, which needs the bike slow: with order.bendMs2 the
            // speed is held to bendMs2 across in the bends within bendLookM (more by the braking distance at bendSlowMs2)
            bendLookM: 2, bendSlowMs2: 1.2,
            // With order.bends on a world's lane, the crests ahead too (LanePilot.crests): a crest is taken at crestShare
            // of the speed that would throw the bike off it (Vehicle.AIR), braked for at the bike's planned brake. The
            // ground's convex turn is read over crestWindowsM each side of each point, every crestStepM
            crestShare: 0.9, crestWindowsM: Object.freeze([1.5, 3, 6, 12]), crestStepM: 0.5
        });
    }

    // A route's crests, built once and kept on the route: for each window w of RULE.crestWindowsM, at every
    // crestStepM of the ride, how much the grade falls from the w metres before to the w metres after (0 where it
    // rises). The same either way the route is ridden
    static crests(route) {
        if (route.crestTable) return route.crestTable;
        const rule = LanePilot.RULE, step = rule.crestStepM, n = Math.max(1, Math.floor(route.length / step) + 1);
        const y = new Float64Array(n), at = {};
        for (let i = 0; i < n; i++) y[i] = route.sample(Math.min(route.length, i * step), at).y;
        const drops = rule.crestWindowsM.map((w) => {
            const k = Math.max(1, Math.round(w / step)), out = new Float32Array(n);
            for (let i = k; i < n - k; i++) out[i] = Math.max(0, ((y[i] - y[i - k]) - (y[i + k] - y[i])) / (k * step));
            return out;
        });
        route.crestTable = { step, n, drops };
        return route.crestTable;
    }

    // The fastest a bike may take the ground at ride distance s and stay on it, by the ground's convex turn there over
    // each window (LanePilot.crests): over w metres each side a grade fall d asks v^2 d / w of the bike downward for
    // 2 w / v s, and the gap under its thrown path, 2 w d - 2 g w^2 / v^2, stays within the suspension's give `travel`
    // at v^2 = 2 g w^2 / (2 w d - travel). Infinity where no window throws it
    static crestLimit(table, s, travel, g = 9.81) {
        const i = Math.round(s / table.step);
        if (!(i >= 0 && i < table.n)) return Infinity;
        let most = Infinity;
        const windows = LanePilot.RULE.crestWindowsM;
        for (let j = 0; j < windows.length; j++) {
            const w = windows[j], over = 2 * w * table.drops[j][i] - travel;
            if (over > 0) most = Math.min(most, Math.sqrt(2 * g * w * w / over));
        }
        return most;
    }

    // A world's lane line ridden in `direction` (1 the way the route runs, -1 against it): t is the route's unit
    // (WorldRoute.toUnits) times the direction
    static lane(route, direction = 1) {
        return {
            at(t, out) {
                route.laneCurve(t * direction, direction, 0, 0, out);
                if (direction === -1) {
                    out.heading += Math.PI;
                    out.curvature = -out.curvature;
                }
                return out;
            },
            // The parameter at a ride distance (m along the route)
            from(s) { return route.toUnits(s) * direction; },
            // The ride distance at a parameter, and the route (for its crests: LanePilot.crests)
            s(t) { return route.fromUnits(t * direction); },
            route, direction
        };
    }

    // A path through points [{x, z}] (each at least 0.05 m from the last), t in metres along it. The heading turns
    // between the points' chords, so the path should be smooth already (EndShot.smoothWay)
    static polyline(points) {
        const pts = points.filter((p, i) => i === 0 || Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z) >= 0.05);
        const n = pts.length;
        if (n < 2) throw new Error('LanePilot.polyline: two points or more');
        const s = [0], head = [];
        for (let i = 1; i < n; i++) {
            s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
            head.push(Math.atan2(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
        }
        const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
        // The heading and curvature at each point: the mean of the chords' headings, their turn over the mean chord
        const h = [], k = [];
        for (let i = 0; i < n; i++) {
            const a = head[Math.max(0, i - 1)], b = head[Math.min(n - 2, i)];
            h.push(a + wrap(b - a) / 2);
            const span = (s[Math.min(n - 1, i + 1)] - s[Math.max(0, i - 1)]) / 2;
            k.push(i === 0 || i === n - 1 || span <= 0 ? 0 : wrap(b - a) / span);
        }
        return {
            length: s[n - 1],
            at(t, out) {
                const at = Math.max(0, Math.min(s[n - 1], t));
                let lo = 0, hi = n - 1;
                while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s[mid] <= at) lo = mid; else hi = mid; }
                const f = (at - s[lo]) / Math.max(1e-9, s[hi] - s[lo]);
                out.x = pts[lo].x + (pts[hi].x - pts[lo].x) * f;
                out.z = pts[lo].z + (pts[hi].z - pts[lo].z) * f;
                out.heading = h[lo] + wrap(h[hi] - h[lo]) * f;
                out.curvature = k[lo] + (k[hi] - k[lo]) * f;
                out.metres = 1;
                // Past either end the path goes on straight
                if (t !== at) { out.x += Math.sin(out.heading) * (t - at); out.z += Math.cos(out.heading) * (t - at); out.curvature = 0; }
                return out;
            },
            from() { return 0; }
        };
    }

    // What a Vehicle can ride: `bend` the sideways m/s^2 it takes a bend at (leanShare of its own lean limit) and
    // `brake` the m/s^2 it plans its braking at in a bend taken at that (brakeShare of its brake at that bend's lean,
    // Vehicle.worldBrakeAt). `brakeAt(lean)` is brakeShare of its brake at any lean
    static limits(vehicle) {
        const rule = LanePilot.RULE, world = vehicle.worldPhysics, g = 9.81;
        const lean = Math.min(Number.isFinite(vehicle.leanMostRad) ? vehicle.leanMostRad : Infinity, world.leanCapDeg * Math.PI / 180);
        const bend = rule.leanShare * g * Math.tan(lean);
        const multipliers = vehicle.worldMultipliers();
        const at = typeof vehicle.worldBrakeAt === 'function' ? lean => rule.brakeShare * vehicle.worldBrakeAt(lean, multipliers) : () => rule.brakeShare * 6;
        return { bend, brake: at(Math.atan(bend / g)), brakeAt: at };
    }

    // The most speed the bike can have here and still take every bend ahead within its limits (order.bends). It is
    // built back from the farthest bend in reach: each step is braked at the brake the bike's lean leaves there at that
    // speed (upright on a straight, less as it leans into the bend), as a quick rider brakes upright and trails the
    // brake in. Braked at each bend's own lean over the whole way to it, it braked early for every bend
    bendSpeed(vehicle, from, metres) {
        const rule = LanePilot.RULE, world = vehicle.worldPhysics, g = 9.81;
        const own = this.own || (this.own = LanePilot.limits(vehicle));
        const reach = vehicle.speed * vehicle.speed / (2 * own.brake) + rule.bendAheadM;
        const floor = rule.walkFloor * world.radiusFloor, walk = rule.walkShare * world.turnBlendSpeed;
        const at = this.bend || (this.bend = {});
        const ks = this.bendKs || (this.bendKs = []);
        let n = 0;
        for (let d = 0; d <= reach; d += rule.bendStepM) ks[n++] = Math.abs(this.path.at(from + d / Math.max(1e-6, metres), at).curvature);
        let v2 = Infinity;
        for (let i = n - 1; i >= 0; i--) {
            const k = ks[i];
            if (v2 < Infinity) v2 += 2 * own.brakeAt(Math.atan(v2 * k / g)) * rule.bendStepM;
            if (k < 1e-4) continue;
            const corner = Math.min(Math.sqrt(own.bend / k), 1 / k < floor ? walk : Infinity);
            v2 = Math.min(v2, corner * corner);
        }
        return Math.sqrt(v2);
    }

    // The most speed the bike can have here and still keep its wheels on every crest ahead within reach of its
    // planned brake (crestShare of LanePilot.crestLimit, braked for at LanePilot.limits' brake). Infinity off a lane
    crestSpeed(vehicle) {
        const path = this.path;
        if (!path.route || typeof path.s !== 'function' || typeof vehicle.airTravel !== 'function') return Infinity;
        const rule = LanePilot.RULE, table = LanePilot.crests(path.route);
        const own = this.own || (this.own = LanePilot.limits(vehicle));
        const travel = vehicle.airTravel(), g = vehicle.constructor.AIR ? vehicle.constructor.AIR.gravity : 9.81;
        const s0 = path.s(this.t), dir = path.direction || 1;
        const reach = vehicle.speed * vehicle.speed / (2 * own.brake) + rule.bendAheadM;
        let most = Infinity;
        for (let d = 0; d <= reach; d += table.step) {
            const limit = rule.crestShare * LanePilot.crestLimit(table, s0 + dir * d, travel, g);
            if (limit < Infinity) most = Math.min(most, Math.sqrt(limit * limit + 2 * own.brake * d));
        }
        return most;
    }

    constructor(path) {
        this.path = path;
        this.line = {};
        this.ahead = {};
        this.t = NaN;
        // How far the bike is off the point it is told (m, + to its left), off the path's heading (rad), and how far
        // the stop is ahead of it (m), at the last call
        this.offM = 0;
        this.headErr = 0;
        this.toStopM = Infinity;
        this.trim = 0;
        this.lastYaw = NaN;
        this.lastWanted = 0;
        this.lastShare = 0;
        // A stop with a foot down under way (order.footDown): the throttle is shut and the physics stops the bike
        this.stopping = false;
    }

    // The most speed the bends ahead allow at bendMs2 across, slowing toward them at `slow` (rule.bendSlowMs2 unless
    // the order names its own, order.bendSlowMs2: the braking its plan has; read every 0.5 m)
    bendPace(vehicle, bendMs2, slow = LanePilot.RULE.bendSlowMs2) {
        const rule = LanePilot.RULE, path = this.path, at = this.bendAt || (this.bendAt = {});
        const v = vehicle.speed, look = rule.bendLookM + (v * v) / (2 * slow);
        let most = Infinity;
        for (let d = 0; d <= look; d += 0.5) {
            path.at(this.t + d / Math.max(1e-6, this.line.metres || 1), at);
            const k = Math.abs(at.curvature);
            if (k > 1e-3) most = Math.min(most, Math.sqrt(bendMs2 / k + 2 * slow * d));
        }
        return most;
    }

    // Start the search for the nearest point of the path from t (a new path, or the bike put somewhere)
    reset(t = NaN) { this.t = t; this.trim = 0; this.lastYaw = NaN; this.stopping = false; }

    // The point of the path nearest the bike, from the last one: Newton steps along the path's tangent
    locate(vehicle) {
        const path = this.path, line = this.line, p = vehicle.position;
        let t = this.t;
        if (!Number.isFinite(t)) t = path.from ? path.from(vehicle.projection && vehicle.projection.index >= 0 ? vehicle.projection.s : 0) : 0;
        for (let k = 0; k < 3; k++) {
            path.at(t, line);
            const along = (p.x - line.x) * Math.sin(line.heading) + (p.z - line.z) * Math.cos(line.heading);
            t += along / Math.max(1e-6, line.metres);
        }
        path.at(t, line);
        this.t = t;
        return line;
    }

    // The path's curvature as a rider reads it: the mean over calmReadS seconds from here on, the corners of the points
    // it is drawn through evened out
    calmCurve(v, metres) {
        const n = 8, far = LanePilot.RULE.calmReadS * v / Math.max(1e-6, metres);
        let sum = 0;
        for (let i = 0; i < n; i++) sum += this.path.at(this.t + far * (i + 0.5) / n, this.ahead).curvature;
        return sum / n;
    }

    // The steer that brings the bike to the lean which turns it at `wanted` and holds it there. Holding a lean takes a
    // steer of its own (against selfRighting), and at walking pace that steer turns the handlebar too: the lean asked
    // for is what the handlebar leaves
    calmSteer(vehicle, wanted) {
        const rule = LanePilot.RULE, world = vehicle.worldPhysics, v = Math.max(1, vehicle.speed), g = 9.81;
        if (!world) return (vehicle.leanAngle + Math.atan(v * v * wanted / g)) * rule.leanGain;
        const share = vehicle.lowSpeedShare(vehicle.speed), lock = Math.atan(vehicle.wheelbase / world.lockRadius);
        const righting = world.selfRighting / world.leanRate;
        let hold = 0, lean = 0;
        for (let i = 0; i < 4; i++) {
            const turn = (wanted - share * Math.tan(hold * lock) / vehicle.wheelbase) / Math.max(0.3, 1 - share);
            lean = -Math.atan(v * v * turn / g);
            hold = Math.max(-0.6, Math.min(0.6, -lean * righting * (1 - Math.abs(hold)) ** 2));
        }
        return hold + (vehicle.leanAngle - lean) * rule.calmGain + vehicle.leanVelocity * rule.calmDamp;
    }

    // The steer, throttle and brake for a Vehicle told `order`: { speed (m/s), offset (m off the path, + to the
    // rider's left; 0 by default), stopAt (the path's t to stop at, none by default), stopBrake (m/s^2), footDown (stop
    // at stopAt with the throttle shut and a foot down, to the centimetre), gain (the most m/s^2 to gain), bendMs2 (slow
    // for the bends ahead at walking pace, braking for them at bendSlowMs2), reachM (the least distance it closes its error over, for a tight line into a
    // bay; rule.reachM by default), offsetRate (the offset's change, m a metre along), bends (hold the speed to the
    // bends and the crests ahead within the bike's own limits, LanePilot.limits, crestSpeed) }. Fills and
    // returns `out`. `order.dt` is the step it is driven at (1/60 s by default)
    drive(vehicle, order, out = {}) {
        const rule = LanePilot.RULE, g = 9.81, dt = order.dt || 1 / 60;
        const line = this.locate(vehicle);
        const offset = order.offset || 0;
        const p = vehicle.position;
        const sin = Math.sin(line.heading), cos = Math.cos(line.heading);
        // (cos h, -sin h) is the rider's left of a path ridden along h
        const off = (p.x - line.x) * cos - (p.z - line.z) * sin - offset;
        // (an offset that changes along the path, order.offsetRate metres a metre, turns the heading wanted by its angle)
        const aim = line.heading + Math.atan(order.offsetRate || 0);
        const err = Math.atan2(Math.sin(vehicle.yawAngle - aim), Math.cos(vehicle.yawAngle - aim));
        this.offM = off;
        this.headErr = err;
        const v = Math.max(1, vehicle.speed);
        const ahead = this.path.at(this.t + rule.previewS * v / Math.max(1e-6, line.metres), this.ahead);
        // Off the path by `offset` toward the centre of a bend, the bend is tighter: k / (1 - k offset)
        const curve = order.calm ? this.calmCurve(v, line.metres) : ahead.curvature;
        const bend = curve / Math.max(0.2, 1 - curve * offset);
        const reach = Math.max(Number.isFinite(order.reachM) ? order.reachM : rule.reachM, (order.calm ? rule.calmReachS : rule.reachS) * v);
        // A bike off to the path's left (+) turns right (a smaller yaw) back to it
        const wanted = bend - off / (reach * reach) - 2 * Math.sin(err) / reach;
        const lean = -Math.atan(v * v * wanted / g);
        let steer = order.calm ? this.calmSteer(vehicle, wanted) : (vehicle.leanAngle - lean) * rule.leanGain;
        // At walking pace the handlebar turns the bike (Vehicle.lowSpeedShare of it, WorldPhysics turnBlendSpeed): the
        // steer is a handlebar angle there, its share of the lock that turns at the curvature wanted
        const share = typeof vehicle.lowSpeedShare === 'function' ? vehicle.lowSpeedShare(vehicle.speed) : 0;
        if (share > 0 && vehicle.wheelbase > 0 && vehicle.worldPhysics) {
            // The bike turns at (1 - share) of its lean's curvature (under its floor radius) and share of the
            // handlebar's: the handlebar takes what the lean does not give
            // (the lean's turn under the floor radius as the physics blends it toward lockRadius at walking pace)
            const world = vehicle.worldPhysics, lock = Math.atan(vehicle.wheelbase / world.lockRadius);
            const floor = world.lockRadius + (world.radiusFloor - world.lockRadius) * (1 - share);
            const leanTurn = -Math.sign(vehicle.leanAngle) * Math.min(1 / floor, g * Math.tan(Math.abs(vehicle.leanAngle)) / (v * v));
            // What the bike turned at over the last step against what was asked trims the handlebar (its model of the
            // turn at walking pace is not exact: the floor radius blends too)
            if (Number.isFinite(this.lastYaw) && this.lastShare > 0) {
                const turned = Math.atan2(Math.sin(vehicle.yawAngle - this.lastYaw), Math.cos(vehicle.yawAngle - this.lastYaw)) / (v * dt);
                this.trim = Math.max(-rule.trimMost, Math.min(rule.trimMost, this.trim + (this.lastWanted - turned) * (order.calm ? rule.calmTrim : rule.trimGain) * dt));
            }
            // The steer turns the handlebar to steer x lock (Vehicle.updateWorldPhysics), so where the handlebar turns
            // the bike the steer is that handlebar's share of the lock: blended by `share` as well, the handlebar turned
            // share^2 of the turn wanted and a bike ran wide into a bay. barShare and under: the handlebar's alone
            const bar = Math.atan(vehicle.wheelbase * (wanted + this.trim - (1 - share) * leanTurn) / share);
            const [from, full] = rule.calmShares, c = Math.max(0, Math.min(1, (share - from) / (full - from)));
            const w = order.calm ? c * c * (3 - 2 * c) : Math.min(1, share / rule.barShare);
            steer = (1 - w) * steer + w * bar / lock;
        }
        if (share <= 0) this.trim *= Math.exp(-dt / rule.trimFadeS);
        this.lastYaw = vehicle.yawAngle;
        this.lastWanted = wanted;
        this.lastShare = share;
        // (near fallSpeed: not leaned past tipShare of tipLeanDeg by the steer)
        const world = vehicle.worldPhysics;
        if (world && vehicle.speed < world.fallSpeed + rule.tipBandMs) {
            const over = -vehicle.leanAngle * Math.sign(steer) - world.tipLeanDeg * Math.PI / 180 * rule.tipShare;
            if (over > 0) steer *= Math.max(0, 1 - over * rule.leanEase);
        }
        steer = Math.max(-1, Math.min(1, steer));
        if (order.calm) {
            if (Number.isFinite(this.lastSteer)) steer = this.lastSteer + (steer - this.lastSteer) * (1 - Math.exp(-dt / rule.calmLagS));
            this.lastSteer = steer;
        }
        out.steer = steer;
        let speed = Math.max(0, order.speed);
        this.toStopM = Infinity;
        if (Number.isFinite(order.bendMs2)) speed = Math.min(speed, this.bendPace(vehicle, order.bendMs2, Number.isFinite(order.bendSlowMs2) ? order.bendSlowMs2 : rule.bendSlowMs2));
        if (order.bends && world) speed = Math.min(speed, this.bendSpeed(vehicle, this.t, line.metres), this.crestSpeed(vehicle));
        if (Number.isFinite(order.stopAt)) {
            this.toStopM = (order.stopAt - this.t) * line.metres;
            if (order.footDown && world) {
                // (the glide a shut throttle and a foot down give from here, on this grade)
                const slows = Math.max(0.5, world.footDownDecel + world.rollDecel + (vehicle.worldGrade || 0) * g * world.slopeGravity);
                const glide = Math.max(0, (vehicle.speed * vehicle.speed - world.footDownSpeed * world.footDownSpeed) / (2 * slows));
                this.stopping = this.stopping || (vehicle.speed < world.fallSpeed && this.toStopM <= glide + rule.footAtM);
                if (this.stopping) {
                    out.throttle = 0;
                    out.brake = 0;
                    return out;
                }
                speed = Math.min(speed, Math.max(rule.footLeastMs, Math.sqrt(2 * rule.footBrake * Math.max(0, this.toStopM - 0.1))));
            } else speed = Math.min(speed, Math.sqrt(2 * (order.stopBrake || rule.stopBrake) * Math.max(0, this.toStopM)));
        }
        const dv = speed - vehicle.speed;
        // (with order.gain, no quicker than that many m/s^2: the throttle gives it over what holds the speed)
        // On a world's physics the throttle holds the speed against the drag and the grade, and gives gainMs2 a m/s
        // short on top (order.gain the most): a throttle that was only a share of the speed short let the bike drop
        // off its speed in every long bend and climb, and the rules then rode on from the slower speed
        const drive = world && vehicle.worldDrive ? Math.max(0.1, vehicle.worldDrive(vehicle.speed)) : 0;
        const hold = drive ? (world.aeroDrag * vehicle.speed * vehicle.speed + (vehicle.worldGrade || 0) * g * world.slopeGravity) / drive : 0;
        const gain = Math.max(0, Number.isFinite(order.gain) ? Math.min(order.gain, dv * rule.speedGain * 2) : dv * rule.gainMs2);
        out.throttle = drive
            ? (dv > -rule.brakeSlack && speed > 0 ? Math.min(1, Math.max(0, hold) + gain / drive) : 0)
            : dv > 0 ? Math.min(1, dv * rule.speedGain) : 0;
        out.throttle = Math.max(0, out.throttle);
        out.brake = dv < -rule.brakeSlack || speed === 0 ? Math.min(1, Math.max(speed === 0 ? 0.5 : 0, (-dv - rule.brakeSlack) * rule.brakeGain)) : 0;
        if (speed > 0 && world && vehicle.speed < world.fallSpeed && out.throttle < rule.creep) {
            out.throttle = Math.min(1, rule.creep + Math.max(0, (vehicle.worldGrade || 0) * g * world.slopeGravity) / Math.max(0.1, vehicle.worldDrive ? vehicle.worldDrive(vehicle.speed) : 1));
        }
        return out;
    }
}
