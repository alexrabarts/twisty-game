// The road's other vehicles while the game rides the bikes into a stop (StopScene). The game does not step the traffic
// in that scene: every car stood still where it was, and the bikes, which ride their ways without knowing of it, went
// through them (the owner, 2026-12-31: "when we transition to the cut scene, the bike rides through other vehicles").
// The bikes' rides are known whole before the scene starts (EndShot.ride), so each vehicle near them is given a drive
// that keeps clear of all of them, and of the vehicles planned before it: it drives on as it was, or drives on quicker
// (one ahead of the group in its lane), or stops short of where the bikes cross its lane and goes on once they are by, or
// waits in its place. One that no drive keeps clear (level with the bike as the game takes over) is taken off the road.
class SceneTraffic {
    static get RULE() {
        return SceneTraffic.rule || (SceneTraffic.rule = Object.freeze({
            // The plan's step, what it looks at (a vehicle further than this off every bike's ride is let drive on), and how
            // long after the last bike has parked it still keeps clear
            dt: 0.1, nearM: 140, afterS: 6,
            // The room kept along a vehicle and beside it (m), the first that gives a drive: oncoming lanes on a pass are close
            rooms: Object.freeze([[1.5, 0.3], [0.5, 0.15], [0.1, 0.05]]),
            // Quicker: a share of its own pace and of its bends' sideways acceleration
            quick: Object.freeze([1.3, 1.7, 2.4]),
            // The stops tried: metres past the least it stops in, on the brake a driver uses and on a hard one (m/s^2)
            stopsM: Object.freeze([0, 3, 7, 12, 18, 26, 36, 50, 70]), brakes: Object.freeze([2.5, 6]),
            // A stopped vehicle goes on at the first of these (s apart) that keeps clear
            goEveryS: 1.5,
            // The most drives tried for one vehicle: the scene starts on the frame the plan is made in
            tries: 40
        }));
    }

    // `scene`: the StopScene; `traffic`: the game's Traffic
    constructor(scene, traffic, route) {
        this.route = route;
        this.traffic = traffic;
        this.range = legSegmentRange(traffic.environment);
        const R = SceneTraffic.RULE, ride = scene.ride;
        this.dt = R.dt;
        this.steps = Math.ceil((ride.frames / ride.hz + R.afterS) / R.dt);
        this.taken = 0;
        // Each bike's box at each step
        const at = {};
        this.boxes = scene.riders.map((r, k) => {
            const size = Traffic.sizeOf('bike', r.bike && r.bike.model), out = [];
            for (let i = 0; i <= this.steps; i++) {
                EndShot.trackAt(ride, k, i * R.dt, at);
                out.push(Traffic.box(at.x, at.z, at.heading, size));
            }
            return out;
        });
        // (where the bikes ride, as one box: most of a stage's cars are far from it)
        const xs = this.boxes.flatMap(b => b.map(q => q.x)), zs = this.boxes.flatMap(b => b.map(q => q.z));
        this.area = xs.length ? [xs.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)), zs.reduce((a, b) => Math.min(a, b)), zs.reduce((a, b) => Math.max(a, b))] : [0, 0, 0, 0];
        const list = [
            ...traffic.cars.filter(car => car.carGroup && !car.waiting && !car.wrecked && !car.wrapped),
            ...((traffic.cyclists && traffic.cyclists.list) || []).filter(rider => !rider.group.waiting && !rider.wrecked)
        ].map(vehicle => this.mover(vehicle));
        // (those furthest on first, each way: one that stops is then what the next behind it stops for)
        list.sort((a, b) => b.direction * route.fromUnits(b.u) - a.direction * route.fromUnits(a.u));
        this.movers = [];
        for (const m of list) {
            m.near = this.near(m);
            this.plan(m);
            this.movers.push(m);
        }
    }

    // A vehicle as the plan moves it: its place in route units, its pace, and what laneSpeed reads
    mover(vehicle) {
        const cyclist = !vehicle.carGroup, route = this.route;
        const u = cyclist ? route.toUnits(vehicle.s) : vehicle.currentSegment + vehicle.segmentProgress;
        const m = {
            vehicle, cyclist, u, direction: vehicle.direction, kindLine: cyclist ? null : vehicle.kindLine, laneMoving: true, tries: 0,
            size: vehicle.size || Traffic.sizeOf('car'), speed: cyclist ? vehicle.speed : vehicle.currentSpeed || 0, aside: cyclist ? 0 : vehicle.aside || 0,
            base: cyclist ? Math.max(2.5, vehicle.speed) : vehicle.baseSpeed, drive: cyclist ? { lateral: 3, plan: 2, accel: 0.8, brake: 3, turnIn: 3 } : vehicle.drive || LANE_DRIVE.car, lane: {}
        };
        if (cyclist) {
            const lane = route.laneCurve(u, m.direction, 0, 0, {});
            m.off = vehicle.lat - lane.lateral;
        }
        return m;
    }

    // Its box at u
    box(m, u) {
        const lane = m.cyclist ? this.route.laneCurve(u, m.direction, m.off, 0, m.lane) : laneOf(this.route, m, u, m.lane);
        return Traffic.box(lane.x + Math.cos(lane.heading) * m.aside, lane.z - Math.sin(lane.heading) * m.aside, m.direction === 1 ? lane.heading : lane.heading + Math.PI, m.size);
    }

    near(m) {
        const b = this.box(m, m.u), [x0, x1, z0, z1] = this.area;
        return Math.hypot(Math.max(x0 - b.x, 0, b.x - x1), Math.max(z0 - b.z, 0, b.z - z1)) < SceneTraffic.RULE.nearM;
    }

    // One step of a drive: {u, speed, travelled} on by dt, at `quick` of its pace, stopping at stopM metres from its
    // start until goS
    advance(m, at, order, t) {
        const route = this.route, dt = this.dt, i = Math.floor(at.u);
        m.currentSegment = i;
        m.segmentProgress = at.u - i;
        const held = order.stopM !== undefined && t < order.goS;
        const left = held ? Math.max(0, order.stopM - at.m) : Infinity;
        // (it stands)
        if (left < 1e-3) return at.speed ? { ...at, speed: 0 } : at;
        const brake = order.brake || m.drive.plan;
        const drive = order.quick || order.brake ? { ...m.drive, brakeAt: null, lateral: m.drive.lateral * (order.quick || 1), accel: m.drive.accel * (order.quick || 1), brake: Math.max(m.drive.brake, brake) } : m.drive;
        let speed = laneSpeed(route, m, at.speed, m.base * (order.quick || 1), drive, dt);
        if (held) speed = Math.min(speed, Math.max(0, at.speed - brake * dt, Math.sqrt(2 * brake * left)));
        const metres = Math.min(left, speed * dt);
        const lane = m.cyclist ? route.laneCurve(at.u, m.direction, m.off, 0, m.lane) : laneOf(route, m, at.u, m.lane);
        return { u: at.u + m.direction * metres / Math.max(lane.metres, 0.05), speed, m: at.m + metres };
    }

    // The drive an order gives, a step at a time, or null at the first step in which it meets a bike or a planned vehicle.
    // `from`: a drive that is the same up to order.goS, which is not worked out again
    drive(m, order, room, from = null) {
        if (++m.tries > SceneTraffic.RULE.tries) return null;
        const same = from ? Math.min(this.steps, Math.floor(order.goS / this.dt)) : 0;
        const states = from ? from.states.slice(0, same + 1) : [{ u: m.u, speed: m.speed, m: 0 }], boxes = from ? from.boxes.slice(0, same) : [];
        for (let i = same; i <= this.steps; i++) {
            const at = states[i], off = this.over(at.u);
            const box = off ? null : i && at === states[i - 1] ? boxes[i - 1] : this.box(m, at.u);
            if (box && room && !this.clear(box, i, room)) return null;
            boxes.push(box);
            states.push(off ? at : this.advance(m, at, order, i * this.dt));
        }
        return { states, boxes, order };
    }

    over(u) { return u > this.range.end || u < this.range.start; }

    clear(box, i, [along, beside]) {
        const wide = { ...box, halfLength: box.halfLength + along, halfWidth: box.halfWidth + beside }, reach = wide.halfLength + wide.halfWidth + 8;
        const free = b => !b || Math.abs(b.x - box.x) > reach || Math.abs(b.z - box.z) > reach || Traffic.overlap(wide, b) === 0;
        return this.boxes.every(b => free(b[i])) && this.movers.every(o => !o.near || !o.boxes || free(o.boxes[i]));
    }

    plan(m) {
        const R = SceneTraffic.RULE, take = drive => Object.assign(m, drive);
        if (!m.near) return take({ states: [{ u: m.u, speed: m.speed, m: 0 }], boxes: null, order: {} });
        for (const room of R.rooms) {
            const own = this.drive(m, {}, room);
            if (own) return take(own);
            for (const quick of m.direction === 1 ? R.quick : []) {
                const drive = this.drive(m, { quick }, room);
                if (drive) return take(drive);
            }
            for (const brake of R.brakes) {
                for (const past of R.stopsM) {
                    const stopM = m.speed * m.speed / (2 * brake) + past;
                    const stop = this.drive(m, { stopM, brake, goS: Infinity }, room);
                    if (!stop) continue;
                    // (and on again once the bikes are by)
                    for (let goS = m.speed / brake + 1; goS < this.steps * this.dt; goS += R.goEveryS) {
                        const on = this.drive(m, { stopM, brake, goS }, room, stop);
                        if (on) return take(on);
                    }
                    return take(stop);
                }
            }
        }
        this.taken++;
        m.gone = true;
        take({ states: [{ u: m.u, speed: 0, m: 0 }], boxes: null, order: null });
    }

    // Where it is `t` seconds into the ride (driven on past the plan's end, or with no plan, step by step)
    at(m, t) {
        const f = Math.max(0, t / this.dt), i = Math.floor(f);
        while (m.states.length < i + 2) {
            const last = m.states[m.states.length - 1];
            m.states.push(this.over(last.u) ? last : this.advance(m, last, m.order, (m.states.length - 1) * this.dt));
        }
        const a = m.states[i], b = m.states[i + 1], w = f - i;
        return { u: a.u + (b.u - a.u) * w, speed: a.speed + (b.speed - a.speed) * w };
    }

    // One frame: every vehicle where its drive has it at rideT seconds of the bikes' ride. `eye`: the player's place, for
    // how much of each is drawn (Traffic.showCar)
    step(rideT, eye) {
        const route = this.route, traffic = this.traffic, dt = Math.max(0, rideT - (this.last || 0));
        this.last = rideT;
        traffic.playerAt = eye;
        for (const m of this.movers) {
            const v = m.vehicle, group = v.carGroup || v.root;
            const at = m.gone ? null : this.at(m, rideT);
            if (!at || this.over(at.u)) { group.visible = false; continue; }
            if (m.cyclist) {
                v.s = route.fromUnits(at.u);
                v.speed = at.speed;
                v.wheel = (v.wheel + at.speed * dt / Cyclists.BIKE.wheelR) % (Math.PI * 2);
                if (at.speed > 0.4) v.crank = (v.crank + 2 * Math.PI * at.speed / Math.max(2.6, Math.min(8, at.speed / 1.45)) * dt) % (Math.PI * 200);
                traffic.cyclists.stand(v, dt);
                traffic.cyclists.show(v, eye);
                continue;
            }
            v.currentSegment = Math.floor(at.u);
            v.segmentProgress = at.u - v.currentSegment;
            v.currentSpeed = at.speed;
            v.asideRate = 0;
            v.playerAt = eye;
            v.wheelRotation = (v.wheelRotation || 0) + at.speed / (v.wheelRadius || 0.32) * dt;
            for (const wheel of v.wheels || []) wheel.rotation.x = v.wheelRotation;
            if (v.setBrakes) v.setBrakes(brakesOn(v, at.speed, dt));
            v.updatePosition();
            if (v.worldSlot) traffic.showCar(v, null, this.range);
        }
    }
}
