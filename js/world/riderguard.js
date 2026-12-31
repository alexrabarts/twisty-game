// RiderGuard: the help of the easy rider mode (js/ridermodes.js, a row with `guard`), for a child or a first ride. No
// THREE and no DOM, so the node harness runs it. It stands between the player's inputs and the bike (Game's physics step):
//   - the road is the rider's own, both lanes of it, to pass a car as anyone would: the steer goes through as it is
//   - at an edge the bike is steered back in, and let go as soon as it heads in. A rider who steers in harder is not held
//   - roadworks are open to a rider who steers for them: the closed lane, and the road behind a diversion's planks
//   - a bike too fast to make the bend ahead has its throttle shut and is braked; else the throttle is the rider's
// The steering back and the bends' speed are LanePilot's, which rides the game's own riders. It never opens the throttle:
// a rider who lets go of everything rolls to a stop on the road. It acts on the ride's road only: a side road, the
// land past reachM and a bike in the air are the rider's
class RiderGuard {
    static get RULE() {
        return Object.freeze({
            // At the edge is within edgeM of it, on a narrow road less, to passM past the middle of a lane, or under lineS
            // (s) from it as the bike heads. A bike heading back in at backMs is past it
            edgeM: 1.8, passM: 0.5, lineS: 0.9, backMs: 0.8,
            // The steer goes over to the pilot at riseS, and back to the rider at fallS. The pilot steers for a line homeM
            // inside the band. A bike that drifts out at slowDriftMs or more, over slowMs, is braked by edgeBrake too
            riseS: 0.03, fallS: 0.1, homeM: 0.8, slowDriftMs: 1, slowMs: 4, edgeBrake: 0.8,
            // The share of the lean and of the brake a bend is planned at, of what LanePilot takes
            bendShare: 0.95, brakeShare: 0.9,
            // Past this from the road's edge (m) there is no help, and under this speed (m/s) no steer
            reachM: 4, walkMs: 1.5,
            // A rider who steers for the works by this much for this long (s) is let in; a diversion's are within worksM of its corner
            wants: 0.3, wantsS: 0.12, worksM: 45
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
        // The works the rider steered into (a site), and for how long he has steered for them (s)
        this.entered = null;
        this.asksS = 0;
        // The line across the road the pilot steers for (m, + to the rider's left of the road's middle)
        this.aim = null;
        // What the last step did, for a test or the HUD: the share of the steer, and whether it braked
        this.braked = false;
    }

    // The roadworks at the bike's place on the ride: a lane closed beside it, or a road closed at a diversion's corner
    static worksAt(env, position, s) {
        const works = env.roadworks;
        if (!works) return null;
        const near = site => Math.hypot(site.x - position.x, site.z - position.z) < RiderGuard.RULE.worksM;
        return works.siteAt(s) || (works.diversions || []).find(site => site.diversion && !site.waits && site.plan && near(site)) || null;
    }

    // One physics step's inputs: { steer, throttle, brake, wheelie }, changed in place where the bike needs help
    step(vehicle, input, dt) {
        const rule = RiderGuard.RULE, env = vehicle.environment, route = env && env.route, at = vehicle.projection;
        this.braked = false;
        const rides = RiderGuard.on && vehicle.worldPhysics && route && typeof route.laneCurve === 'function' && at && at.index >= 0
            && !vehicle.crashed && !vehicle.isJumping && Math.abs(at.lateral) <= at.width / 2 + rule.reachM && at.distance <= at.width / 2 + rule.reachM;
        if (!rides) { this.clear(); return input; }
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
        const site = RiderGuard.worksAt(env, vehicle.position, at.s);
        if (this.entered !== site) this.entered = null;
        const side = Route.keepRight(1) * lane, works = this.direction === 1 && env.roadworks && !this.entered ? env.roadworks.pilotLane(at.s, side) - side : 0;
        const line0 = Route.keepRight(1) > 0 ? lane : -lane, middle = works ? line0 + works : 0;
        const order = this.order || (this.order = { bends: true });
        order.speed = vehicle.speed + 10;
        order.offset = (this.aim === null ? 0 : this.aim - line0);
        order.dt = dt;
        const told = pilot.drive(vehicle, order, this.told || (this.told = {}));

        // At the edge: within edgeM of it, or lineS from it as the bike heads. Anywhere else the steer is the rider's,
        // whatever he does with it
        const v = vehicle.speed, now = at.lateral * this.direction, across = v * this.direction * Math.sin(vehicle.yawAngle - at.heading);
        // (and as the road bends away under a rider who does not turn for it)
        const turned = -v * v * pilot.line.curvature, bend = turned > 0 ? Math.max(0, Math.min(turned, turned - 9.81 * Math.tan(vehicle.leanAngle))) : Math.min(0, Math.max(turned, turned - 9.81 * Math.tan(vehicle.leanAngle)));
        const goes = across * rule.lineS + 0.5 * bend * rule.lineS * rule.lineS;
        const half = works ? lane : at.width / 2, place = now - middle, band = Math.min(rule.edgeM, half - (works ? 0 : lane) - rule.passM);
        const out = goes > 0 && half - place < goes ? 1 : goes < 0 && half + place < -goes ? -1 : Math.abs(place) > half - band ? Math.sign(place) : 0;
        // The works are the rider's to ride into: steered for, against the help, they are let go until the bike is past them. Into
        // the closed lane the road's own edges still hold; at a diversion's corner nothing does, for the way in leads over the edge
        this.asksS = site && !this.entered && out && input.steer * out > rule.wants ? this.asksS + dt : 0;
        if (this.asksS >= rule.wantsS) this.entered = site;
        if (this.entered && this.entered.diversion) { this.share = 0; return input; }
        this.aim = middle + out * Math.max(0, half - band - rule.homeM);
        // (a bike there that already heads back in at backMs or more is let go)
        const want = out && v >= rule.walkMs && goes * out > -rule.backMs * rule.lineS ? 1 : 0;
        this.share = out ? this.share + (want - this.share) * (1 - Math.exp(-dt / (want > this.share ? rule.riseS : rule.fallS))) : 0;
        // The help only ever adds steer away from the edge: a rider who steers in harder than the pilot is not held back
        if (out && (told.steer - input.steer) * out < 0) input.steer += (told.steer - input.steer) * this.share;

        // (a bike about to go over the edge all the same is slowed too: it turns the tighter for it)
        if (want && v > rule.slowMs && goes * out > rule.slowDriftMs * rule.lineS) {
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
