// RiderGuard: the help of the easy rider mode (js/ridermodes.js, a row with `guard`), for a child or a first ride. No
// THREE and no DOM, so the node harness runs it. It stands between the player's inputs and the bike (Game's physics step):
//   - the middle of the lane is the rider's own: the inputs pass as they are
//   - a bike that is about to leave it is steered back to the lane's middle, and let go there
//   - a bike too fast for the bend ahead has its throttle shut and is braked; under that speed the throttle is the rider's
// The steering back and the bends' speed are LanePilot's, which rides the game's own riders. It never opens the throttle:
// a rider who lets go of everything rolls to a stop in the lane. It acts on the ride's road only: a side road, the
// land past reachM and a bike in the air are the rider's
class RiderGuard {
    static get RULE() {
        return Object.freeze({
            // The bike is read this far ahead (s); the lane's middle is the rider's to edgeM from the road's edge on one
            // side and to centreM from the centre line on the other, and never less than leastM each way
            aheadS: 0.8, edgeM: 1.5, centreM: 0.2, leastM: 0.3,
            // The steer goes over to the pilot across this much more (m), at riseS, and back to the rider at fallS. Once
            // begun it holds until the bike is within homeM of the lane's middle and heads along it within homeRad
            // It takes mostShare of the steer, a nudge which a rider who means it can lean against, and all of it firmM
            // further out, where the road ends
            blendM: 0.4, mostShare: 0.85, firmM: 0.8, riseS: 0.1, fallS: 0.45, homeM: 0.3, homeRad: 0.06,
            // The share of the lean and of the brake a bend is planned at, of what LanePilot takes
            bendShare: 0.7, brakeShare: 0.7,
            // Past this from the road's edge (m) there is no help, and under this speed (m/s) no steer
            reachM: 4, walkMs: 1.5
        });
    }

    // Whether the rider mode in force has the guard (RiderModes.apply)
    static setOn(on) { RiderGuard.on = !!on; }

    constructor() { this.clear(); }

    clear() {
        this.pilot = null;
        this.route = null;
        this.direction = 1;
        this.share = 0;
        this.held = false;
        // What the last step did, for a test or the HUD: the share of the steer, and whether it braked
        this.braked = false;
    }

    // One physics step's inputs: { steer, throttle, brake, wheelie }, changed in place where the bike needs help
    step(vehicle, input, dt) {
        const rule = RiderGuard.RULE, env = vehicle.environment, route = env && env.route, at = vehicle.projection;
        this.braked = false;
        const rides = RiderGuard.on && vehicle.worldPhysics && route && typeof route.laneCurve === 'function' && at && at.index >= 0
            && !vehicle.crashed && !vehicle.isJumping && Math.abs(at.lateral) <= at.width / 2 + rule.reachM && at.distance <= at.width / 2 + rule.reachM;
        if (!rides) { this.clear(); return input; }
        // (a wheelie takes the steer and the brake away)
        input.wheelie = 0;
        const along = Math.cos(vehicle.yawAngle - at.heading);
        if (this.route !== route || along * this.direction < -0.5) {
            this.clear();
            this.route = route;
            this.direction = along < 0 ? -1 : 1;
            this.pilot = new LanePilot(LanePilot.lane(route, this.direction));
        }
        const pilot = this.pilot;
        // (a restart puts the bike elsewhere: the pilot's place is looked up again)
        if (Math.abs(pilot.offM) > 2 * at.width || pilot.toldS !== undefined && Math.abs(at.s - pilot.toldS) > 5) pilot.reset();
        pilot.toldS = at.s;
        const own = LanePilot.limits(vehicle), brakeAt = own.brakeAt;
        pilot.own = { bend: own.bend * rule.bendShare, brake: own.brake * rule.brakeShare, brakeAt: lean => brakeAt(lean) * rule.brakeShare };
        const lane = typeof route.laneOffset === 'function' ? route.laneOffset(at.s) : at.width / 4;
        // (through roadworks the open lane)
        const side = Route.keepRight(1) * lane, offset = this.direction === 1 && env.roadworks ? env.roadworks.pilotLane(at.s, side) - side : 0;
        const order = this.order || (this.order = { bends: true });
        order.speed = vehicle.speed + 10;
        order.offset = offset;
        order.dt = dt;
        const told = pilot.drive(vehicle, order, this.told || (this.told = {}));

        // Where the bike will be across the lane, by its heading and by how it turns against the road
        const v = vehicle.speed, T = rule.aheadS, line = pilot.line;
        const turn = -9.81 * Math.tan(vehicle.leanAngle) - v * v * line.curvature;
        const off = pilot.offM + v * Math.sin(pilot.headErr) * T + 0.5 * turn * T * T;
        const toEdge = Math.max(rule.leastM, at.width / 2 - lane - rule.edgeM), toCentre = Math.max(rule.leastM, lane - rule.centreM);
        // (+ is the rider's left; the road's edge is on the side the lane lies)
        const edgeLeft = Route.keepRight(1) > 0;
        const over = Math.max(off - (edgeLeft ? toEdge : toCentre), -off - (edgeLeft ? toCentre : toEdge));
        if (over > 0) this.held = true;
        else if (Math.abs(pilot.offM) < rule.homeM && Math.abs(pilot.headErr) < rule.homeRad) this.held = false;
        const want = v < rule.walkMs ? 0 : Math.max(this.held ? 0.5 : 0, over > rule.firmM ? 1 : Math.min(rule.mostShare, over / rule.blendM));
        this.share += (want - this.share) * (1 - Math.exp(-dt / (want > this.share ? rule.riseS : rule.fallS)));
        input.steer += (told.steer - input.steer) * this.share;

        if (told.brake > 0) {
            this.braked = true;
            input.throttle = 0;
            input.brake = Math.max(input.brake, told.brake);
        } else input.throttle = Math.min(input.throttle, told.throttle);
        return input;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RiderGuard };
