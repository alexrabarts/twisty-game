// RiderGuard: the help of the easy rider mode (js/ridermodes.js, a row with `guard`), for a child or a first ride. No
// THREE and no DOM, so the node harness runs it. It stands between the player's inputs and the bike (Game's physics step):
//   - the road is the rider's own, both lanes of it, to pass a car as anyone would: the inputs go through as they are
//   - a bike about to leave it is nudged off that edge, and let go as soon as it no longer heads over it
//   - a bike too fast to make the bend ahead has its throttle shut and is braked; else the throttle is the rider's
// The steering back and the bends' speed are LanePilot's, which rides the game's own riders. It never opens the throttle:
// a rider who lets go of everything rolls to a stop on the road. It acts on the ride's road only: a side road, the
// land past reachM and a bike in the air are the rider's
class RiderGuard {
    static get RULE() {
        return Object.freeze({
            // The road is the rider's to edgeM from either edge, and on a narrow road to passM past the middle of either lane.
            // Through roadworks the open lane is, to laneM short of its sides, and never less than leastM each way
            edgeM: 1.5, passM: 0.7, laneM: 0.7, leastM: 0.3,
            // The bike is read this far ahead (s), and then to where a turn of catchMs2 stops its drift. The rider's own
            // lean is read only within nearM of an edge or turned acrossRad across the road
            aheadS: 0.6, catchMs2: 5, nearM: 2.2, acrossRad: 0.3,
            // The steer goes over to the pilot across this much more (m), at riseS, and back to the rider at fallS. Once
            // begun it holds holdShare of it until the bike is homeM inside and heads no more for the edge. The pilot
            // steers for a line homeM inside that edge, not for the lane
            blendM: 0.2, riseS: 0.03, fallS: 0.2, holdShare: 0.8, homeM: 1,
            // A bike that would go firmM further out all the same is braked by edgeBrake too, over slowMs
            firmM: 0.8, edgeBrake: 0.3, slowMs: 6,
            // The share of the lean and of the brake a bend is planned at, of what LanePilot takes
            bendShare: 0.85, brakeShare: 0.8,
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
        // The line across the road the pilot steers for (m, + to the rider's left of the road's middle)
        this.aim = null;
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
        const limits = LanePilot.limits(vehicle), brakeAt = limits.brakeAt;
        pilot.own = { bend: limits.bend * rule.bendShare, brake: limits.brake * rule.brakeShare, brakeAt: lean => brakeAt(lean) * rule.brakeShare };
        const lane = typeof route.laneOffset === 'function' ? route.laneOffset(at.s) : at.width / 4;
        // Across the road, + to the rider's left of its middle: the lane's middle (the pilot's line), the middle of what is
        // the rider's and half its width. Through roadworks that is the open lane
        const side = Route.keepRight(1) * lane, works = this.direction === 1 && env.roadworks ? env.roadworks.pilotLane(at.s, side) - side : 0;
        const line0 = Route.keepRight(1) > 0 ? lane : -lane, middle = works ? line0 + works : 0;
        const free = Math.max(rule.leastM, works ? lane - rule.laneM : Math.max(at.width / 2 - rule.edgeM, lane + rule.passM));
        const order = this.order || (this.order = { bends: true });
        order.speed = vehicle.speed + 10;
        order.offset = (this.aim === null ? 0 : this.aim - line0);
        order.dt = dt;
        const told = pilot.drive(vehicle, order, this.told || (this.told = {}));

        // How far across the road the bike will get before it can be turned back: where its heading and its turn against
        // the road take it in aheadS, and the metres to stop what it then drifts at catchMs2
        const v = vehicle.speed, T = rule.aheadS, now = line0 + order.offset + pilot.offM;
        const across = v * Math.sin(pilot.headErr), bend = -v * v * pilot.line.curvature;
        const reaches = (turn) => { const drift = across + turn * T; return now + across * T + 0.5 * turn * T * T + drift * Math.abs(drift) / (2 * rule.catchMs2); };
        // The rider's own lean counts only near an edge, or turned across the road: a quick change of lane, to pass a car,
        // leans for the far edge too, and comes upright again. Elsewhere it is the bend he does not turn for
        const own = bend - 9.81 * Math.tan(vehicle.leanAngle), near = !!works || at.width / 2 - Math.abs(now) < Math.min(rule.nearM, at.width / 2 - lane - rule.leastM) || Math.abs(pilot.headErr) > rule.acrossRad;
        const then = reaches(near ? own : bend > 0 ? Math.max(0, Math.min(bend, own)) : Math.min(0, Math.max(bend, own)));
        const out = Math.abs(then - middle) > Math.abs(now - middle) ? then : now, over = Math.abs(out - middle) - free;
        this.aim = middle + Math.sign(out - middle) * Math.max(0, free - rule.homeM);
        // (it holds until the bike is back inside by homeM and heads no more for the edge)
        if (over > 0) this.held = true;
        else if (Math.abs(then - middle) < free - rule.homeM && Math.abs(now - middle) < free - rule.homeM / 2) this.held = false;
        const want = v < rule.walkMs ? 0 : Math.max(this.held ? rule.holdShare : 0, Math.min(1, over / rule.blendM));
        this.share += (want - this.share) * (1 - Math.exp(-dt / (want > this.share ? rule.riseS : rule.fallS)));
        input.steer += (told.steer - input.steer) * this.share;

        // (a bike the nudge alone does not hold is slowed too: it turns the tighter for it)
        if (v > rule.slowMs && over > rule.firmM) {
            this.braked = true;
            input.throttle = 0;
            input.brake = Math.max(input.brake, rule.edgeBrake);
        }
        if (told.brake > 0) {
            this.braked = true;
            input.throttle = 0;
            input.brake = Math.max(input.brake, told.brake);
        }
        return input;
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RiderGuard };
