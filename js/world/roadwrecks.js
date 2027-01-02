// The traffic's own accidents. A driver looks ahead and keeps off the others (Traffic.holdForRoadworks), but now and then
// one looks away: drifts over the middle as somebody comes the other way, or closes on a slower one without seeing it. The
// other one brakes and pulls over after a human's time to react, so most of these end well. The rest are crashes, by the
// rules of the player's own (Wreck.Scene). What lies there stays, those behind go round it or stand before it, and it is
// cleared away once the player cannot see it.
class RoadWrecks {
    static on(environment) {
        return typeof Wreck !== 'undefined' && typeof CrashPhysics !== 'undefined' && !!(environment.route && environment.route.laneCurve);
    }

    constructor(traffic) {
        this.traffic = traffic;
        this.env = traffic.environment;
        this.scenes = [];
        this.down = [];
        this.time = 0;
        this.restS = 0;
        this.met = new WeakMap();
        this.draw01 = groupStream(spawnSeed((this.env.config && this.env.config.id) || 'world', 'lapses', 0));
        this.count = { meets: 0, lapses: 0, scrapes: 0, crashes: 0, cleared: 0 };
        this.log = [];
    }

    span([least, more]) { return least + more * this.draw01(); }

    static groupOf(v) { return v.carGroup || v.bikeGroup; }
    static wide(v) { return v.size ? v.size.width : v.kg && v.frail !== undefined ? Cyclists.RULE.size.width : CONTACT.boxes.bike.width; }

    sOf(v) { return v.root ? v.s : this.env.route.fromUnits(v.currentSegment + v.segmentProgress); }

    // Where a vehicle's own line is across the road, without what moves it off it
    lineOf(v) {
        const lane = v.laneSample;
        if (!lane || !Number.isFinite(lane.lateral)) return null;
        return v.carGroup ? lane.lateral : lane.lateral - (v.laneExtra || 0);
    }

    offOf(v) { return v.carGroup ? v.aside || 0 : v.nudge || 0; }

    // --- before the traffic moves: who looks away, who sees it, and the way round what lies there

    before(dt, player, playerS) {
        this.time += dt;
        this.restS = Math.max(0, this.restS - dt);
        const list = this.traffic.worldVehicles().filter(one => !one.vehicle.waiting && !one.vehicle.wrecked && !one.parked && !one.verge && !one.aside);
        const cyclists = this.traffic.cyclists ? this.traffic.cyclists.list.filter(rider => !rider.group.waiting && !rider.wrecked) : [];
        for (const one of list) { one.vehicle.wish = null; one.vehicle.wishMs = Infinity; }
        if (dt > 0) {
            this.look(list, cyclists, player, playerS);
            for (const one of list) if (one.vehicle.lapse) this.lapse(one, dt);
        }
        this.locate(dt);
        if (this.down.length) for (const one of list) this.round(one, list, dt);
        if (this.traffic.fast) this.traffic.fast.before(list, player, dt);
        for (const one of list) this.steer(one.vehicle, dt);
    }

    // Two that come to meet: once for each pair, whether the driver has its eyes off the road
    look(list, cyclists, player, playerS) {
        const R = RoadWrecks.RULE, route = this.env.route;
        if (playerS === null || !player || player.crashed || this.restS > 0 || this.scenes.length >= R.most) return;
        const range = legSegmentRange(this.env), startS = route.fromUnits(range.start) + R.endM, endS = route.fromUnits(range.end) - R.endM, pace = player.speed || 0;
        const works = this.env.roadworks, sites = (works && works.closed) || [];
        const here = (s, t) => {
            const off = s - playerS - pace * t;
            return s > startS && s < endS && (off > R.fromM && off < R.toM || off < -R.backM[0] && off > -R.backM[1]) && !sites.some(site => s > site.stopIn - R.worksM && s < site.stopOut + R.worksM);
        };
        const others = [...list, ...cyclists.map(rider => ({ vehicle: rider, s: rider.s, direction: rider.direction, half: rider.half, speed: rider.speed, cyclist: true }))];
        for (const one of list) {
            const v = one.vehicle;
            if (!v.carGroup || v.lapse || v.braced || v.inSingleLane || !(v.currentSpeed > 6) || (v.spec && v.spec.wide)) continue;
            for (const other of others) {
                const w = other.vehicle;
                if (w === v || w.lapse || w.braced || v.pass || w.pass || (w.spec && w.spec.wide)) continue;
                const gap = (other.s - one.s) * one.direction - one.half - other.half;
                if (gap < 0 || gap > 220) continue;
                const head = other.direction !== one.direction, speed = w.currentSpeed || 0, closing = v.currentSpeed + (head ? speed : -speed);
                if (head ? gap / closing > R.meetS || speed < 5 : closing < R.lateMs || gap > R.lateM || (v.spec && v.spec.fast)) continue;
                const seen = this.met.get(v) || new WeakSet();
                if (seen.has(w)) continue;
                const t = gap / closing;
                if (!here(one.s + one.direction * v.currentSpeed * t, t)) continue;
                // (somebody between the two: it is not this one it meets)
                if (others.some(o => o !== one && o !== other && (o.s - one.s) * one.direction > 0 && (o.s - one.s) * one.direction < gap && o.direction === one.direction)) continue;
                seen.add(w);
                this.met.set(v, seen);
                this.count.meets++;
                const chance = (head ? R.drift : R.late) * (w.ride ? R.group : 1), draw = this.draw01();
                if (draw >= chance) continue;
                this.count.lapses++;
                v.lapse = head
                    ? { kind: 'drift', of: w, t: 0, from: Math.max(0, t - this.span(R.leadS)), lasts: this.span(R.driftS), pace: this.span(R.driftMs), sees: this.span(R.reactS), seen: 0 }
                    : { kind: 'late', of: w, t: 0, from: 0, lasts: this.span(R.lateS), blind: true };
                break;
            }
        }
    }

    // One that is not looking, and the one it comes at
    lapse(one, dt) {
        const R = RoadWrecks.RULE, v = one.vehicle, L = v.lapse, w = L.of, side = Route.keepRight(one.direction);
        L.t += dt;
        const gap = (this.sOf(w) - one.s) * one.direction;
        if (w.wrecked || w.dropped || w.waiting || gap < -12 || L.t > 14) return this.over(v);
        if (L.kind === 'late') {
            // (looking again, it brakes as hard as it can until it is as slow as the other)
            L.blind = L.t < L.lasts;
            if (!L.blind) {
                if ((v.currentSpeed || 0) <= (w.currentSpeed || 0) + 0.2) return this.over(v);
                v.currentSpeed = Math.max(0, v.currentSpeed - (R.hardMs2 - (v.drive || LANE_DRIVE.car).brake) * dt);
            }
            return;
        }
        if (L.t < L.from) return;
        const drifts = L.t < L.from + L.lasts;
        // (well over the middle, and no further than into the way of the one that comes)
        const mine = this.lineOf(v), theirs = w.root ? w.lat : this.lineOf(w);
        v.wish = drifts && mine !== null && theirs !== null ? -side * Math.min(5, Math.abs(theirs - mine) * 0.85) : 0;
        v.wishMs = drifts ? L.pace : R.backMs;
        if (Math.abs(v.aside || 0) < 0.4 && !L.seen) return;
        L.seen += dt;
        if (L.seen < L.sees || gap < 0 || w.root) return;
        // The other one has seen it: on the brake, and over to the edge of its own side
        w.braced = 0.3;
        w.planM = 0;
        const line = this.lineOf(w), own = Route.keepRight(w.direction);
        if (line === null) return;
        const edge = route => route.sample(this.sOf(w), this.edge || (this.edge = {})).width / 2 - RoadWrecks.wide(w) / 2 - 0.15;
        w.wish = own * Math.max(0, Math.min(1, edge(this.env.route) - line * own));
        w.wishMs = R.dodgeMs;
    }

    over(v) {
        v.lapse = null;
        if (v.carGroup && v.aside) v.wish = 0;
    }

    // Moves a vehicle across the road to where it means to be, no faster across than a share of its speed along
    steer(v, dt) {
        if (v.braced) v.braced = Math.max(0, v.braced - dt);
        if (!v.carGroup) { v.round = v.wish; return; }
        // (back to its line, then it is the cyclists' again: Cyclists.share)
        if (v.wish === null && v.steered) v.wish = 0;
        if (v.wish === null) return;
        const now = v.aside || 0, speed = v.currentSpeed || 0, most = Math.min(v.wishMs, Math.max(0.35, speed * (v.lapse ? RoadWrecks.RULE.share : 0.3))) * dt;
        const move = Math.max(-most, Math.min(most, v.wish - now));
        v.aside = now + move;
        const rate = dt > 0 && speed > 0.5 ? move / dt / speed : 0;
        v.asideRate = (v.asideRate || 0) + (rate - (v.asideRate || 0)) * Math.min(1, dt * 5);
        v.steered = !(v.wish === 0 && v.aside === 0);
        if (!v.steered) v.asideRate = 0;
    }

    // What lies on the road: {s, lat, half (across), long (along)}
    locate(dt) {
        this.lookS = (this.lookS || 0) - dt;
        if (!this.scenes.length) { this.down.length = 0; return; }
        if (this.lookS > 0) return;
        this.lookS = 0.2;
        this.down.length = 0;
        const route = this.env.route, add = (scene, p, half, long) => {
            const at = route.project(p.x, p.z, { index: route.indexAt(scene.s) }, this.found || (this.found = {}));
            if (at.index >= 0 && Number.isFinite(at.s) && Math.abs(at.lateral) < at.width / 2 + 2.5) this.down.push({ scene, s: at.s, lat: at.lateral, half, long });
        };
        for (const scene of this.scenes) for (const one of scene.bodies) {
            const p = one.group.position, bike = one.kind === 'bike', size = CrashPhysics.kindOf(one.kind), s = route.sample(scene.s, this.way || (this.way = {}));
            const turn = Math.abs(Math.sin(one.group.rotation.y - s.heading)), along = Math.abs(Math.cos(one.group.rotation.y - s.heading));
            add(scene, p, bike ? 0.9 : (turn * size.length + along * size.width) / 2, bike ? 1 : (along * size.length + turn * size.width) / 2);
            if (one.doll) add(scene, one.doll.points[2].p, 0.6, 0.9);
        }
    }

    // The way past what lies there for one of `half` its width whose line is at `line`: the nearest free place across the
    // road, or null where there is none
    gap(down, line, half, width) {
        const R = RoadWrecks.RULE, most = width / 2 - half + 0.25, room = half + R.besideM;
        const free = at => Math.abs(at) <= Math.max(most, Math.abs(line)) + 1e-6 && down.every(one => Math.abs(one.lat - at) >= one.half + room - 1e-6);
        let best = null;
        for (const at of [line, ...down.flatMap(one => [one.lat - one.half - room, one.lat + one.half + room])]) if (free(at) && (best === null || Math.abs(at - line) < Math.abs(best - line))) best = at;
        return best;
    }

    // One that comes to a crash: round it when there is a way, and else it stands before it
    round(one, list, dt) {
        const R = RoadWrecks.RULE, v = one.vehicle, ride = v.ride;
        if (v.lapse || (ride && ride.state !== 'ride' && ride.state !== 'hold')) return;
        const near = this.down.filter(o => { const gap = (o.s - one.s) * one.direction; return gap > -(o.long + one.half + 2) && gap < R.seeM; });
        const line = this.lineOf(v);
        if (!near.length || line === null) { v.waitS = 0; return; }
        // (one that has just crashed is seen after a moment)
        if (near[0].scene.t < R.reactS[0]) return;
        const half = RoadWrecks.wide(v) / 2, width = this.env.route.sample(near[0].s, this.edge || (this.edge = {})).width;
        const gap = Math.min(...near.map(o => (o.s - one.s) * one.direction - o.long)) - one.half, speed = v.currentSpeed || 0;
        const at = this.gap(near, line, half, width), side = Route.keepRight(one.direction), now = line + this.offOf(v);
        if (at === line) { if (Math.abs(now - line) > 0.05) v.wish = 0; return; }
        const over = at !== null && at * side - half < 0;
        const goes = at !== null && (gap < 1.5 && v.rounds || !over || this.free(one, list, gap + 16));
        v.rounds = goes;
        if (goes) {
            v.waitS = 0;
            v.wish = at - line;
            v.wishMs = 2.2;
            const clear = Math.abs(now - at) < 0.25;
            v.planM = Math.min(v.planM ?? Infinity, clear || gap < -1 ? R.roundPlanM : Math.max(0.7, Math.min(R.roundPlanM, gap - 1)));
            if (!clear && gap < 0.8 && gap > -1) this.hold(one, 0, speed);
            if (speed > 9 && gap < speed * speed / 10) v.currentSpeed = Math.max(0, speed - 3 * dt);
            return;
        }
        if (speed < 0.5) v.waitS = (v.waitS || 0) + dt;
        if (Math.abs(this.offOf(v)) > 0.05) v.wish = 0;
        this.hold(one, gap - R.standM, speed, dt);
    }

    // It stops within `room` metres; one that no longer can brakes as hard as it can, and may run into it
    hold(one, room, speed, dt = 0) {
        const R = RoadWrecks.RULE, v = one.vehicle;
        v.planM = Math.min(v.planM ?? Infinity, Math.max(0, room));
        if (speed * speed / (2 * R.hardMs2) > room + R.standM - 1) { v.currentSpeed = Math.max(0, speed - (R.hardMs2 - 5) * dt); return; }
        if (speed * speed / 10 > room) return;
        v.stopM = Math.min(v.stopM ?? Infinity, Math.max(0, room));
        v.holdS = one.s + one.direction * v.stopM;
    }

    // Whether nobody comes the other way for the next `metres`. Of two that wait at both ends the one that has waited longer goes
    free(one, list, metres) {
        const speed = Math.max(4, one.vehicle.currentSpeed || 0), time = metres / speed;
        return !list.some(other => {
            if (other.direction === one.direction) return false;
            const gap = (other.s - one.s) * one.direction, pace = other.vehicle.currentSpeed || 0;
            if (gap < -4 || gap > metres + pace * time + 10) return false;
            return !(pace < 0.5 && !other.vehicle.rounds && gap > metres - 12 && ((other.vehicle.waitS || 0) < (one.vehicle.waitS || 0) || other.vehicle.waitS === undefined));
        });
    }

    // --- after the traffic has moved

    after(dt, player, playerS) {
        if (!(dt > 0)) return;
        const all = this.traffic.cars.some(v => v.lapse) ? [...this.traffic.cars, ...this.traffic.motorcycles, ...(this.traffic.cyclists ? this.traffic.cyclists.list : [])] : [];
        for (const v of this.traffic.cars) for (const other of all) if (v.lapse && other !== v && !v.wrecked && !v.waiting && !other.wrecked && !other.waiting && !(other.group && other.group.waiting)) this.touch(v, other);
        for (const scene of [...this.scenes]) {
            scene.step(dt);
            for (const one of scene.bodies) if (!one.other.roadWreck) this.claim(one.other);
            if (playerS === null) continue;
            const past = playerS - scene.s, far = Math.abs(past);
            if ((past > RoadWrecks.RULE.pastM || far > RoadWrecks.RULE.awayM || (scene.t > RoadWrecks.RULE.longS && far > RoadWrecks.RULE.longM)) && !this.inSight(scene, player)) this.clear(scene);
        }
    }

    // Whether any of it lies in front of the player and near enough to be seen going: on a hairpin road what the player left
    // behind along the road lies before it again across the slope
    inSight(scene, player) {
        if (!player || !player.position) return false;
        const fx = Math.sin(player.yawAngle || 0), fz = Math.cos(player.yawAngle || 0);
        return scene.bodies.some(({ group }) => {
            const dx = group.position.x - player.position.x, dz = group.position.z - player.position.z, far = Math.hypot(dx, dz);
            return far < RoadWrecks.RULE.sightM && dx * fx + dz * fz > far * RoadWrecks.RULE.sightCos;
        });
    }

    claim(other) {
        other.roadWreck = true;
        Object.assign(other, { lapse: null, pass: null, race: null, braced: 0, wish: null, round: null, steered: false, rounds: false, waitS: 0 });
        if (other.carGroup) other.aside = other.asideRate = 0;
        else if (!other.root) other.nudge = 0;
    }

    static box(v, out) {
        return v.root ? Traffic.box(v.root.position.x, v.root.position.z, v.root.rotation.y, v.size, out) : Traffic.boxOf(v, out);
    }

    // Two that are in each other: hard, and it is a crash; else they rub along, and the one that was asleep is awake
    touch(a, b) {
        const pa = RoadWrecks.groupOf(a).position, pb = RoadWrecks.groupOf(b).position;
        if (Math.hypot(pa.x - pb.x, pa.z - pb.z) > 14 || Math.abs(pa.y - pb.y) > 2) return;
        if (!(Traffic.overlap(RoadWrecks.box(a, this.boxA || (this.boxA = {})), RoadWrecks.box(b, this.boxB || (this.boxB = {}))) > 0)) return;
        const A = Wreck.Scene.moving(a), B = Wreck.Scene.moving(b), at = CrashPhysics.face(A.body, A.yaw, B.body, B.yaw);
        const closing = -((A.body.vx - B.body.vx) * at.nx + (A.body.vz - B.body.vz) * at.nz);
        if (closing > CONTACT.hardMs) return this.crash(a, b, at);
        if (a.lapse.scraped) return;
        a.lapse.scraped = true;
        a.lapse.lasts = 0;
        this.count.scrapes++;
        if (a.lapse.kind === 'late') a.currentSpeed = Math.min(a.currentSpeed, b.currentSpeed || 0);
    }

    crash(a, b, at) {
        const s = this.sOf(a), kinds = [a, b].map(v => Wreck.Scene.kindOf(v)), why = a.lapse && a.lapse.kind;
        const scene = new Wreck.Meeting(a, b, at, { scene: this.traffic.scene, ground: this.ground(s), traffic: this.traffic, environment: this.env, index: this.env.route.indexAt(s) });
        scene.s = s;
        this.scenes.push(scene);
        for (const one of scene.bodies) this.claim(one.other);
        if (a.lapse) a.lapse = null;
        this.count.crashes++;
        this.restS = RoadWrecks.RULE.restS;
        this.lookS = 0;
        this.log.push({ s: Math.round(s), t: Math.round(this.time), kinds, why, closing: Math.round(scene.closing * 10) / 10 });
        return scene;
    }

    // The ground about a place of the road: the road's own near it, for another may pass over it or under
    ground(s) {
        const { ground, route } = this.env, index = route.indexAt(s), hint = { start: Math.max(0, index - 25), end: Math.min(route.unitCount - 1, index + 25) }, loc = {}, mid = route.sample(s, {});
        return (x, z) => {
            if (Math.hypot(x - mid.x, z - mid.z) < 35 && ground.locate && ground.drawnY) {
                const y = ground.drawnY(ground.locate(x, z, hint, loc));
                if (Number.isFinite(y)) return y;
            }
            return ground.groundY(x, z, null);
        };
    }

    // The road is clear again: every one of them comes back elsewhere, as its next spawn (Traffic.respawnWorldCars)
    clear(scene) {
        this.scenes = this.scenes.filter(one => one !== scene);
        scene.end();
        this.count.cleared++;
        this.lookS = 0;
        for (const { other } of scene.bodies) RoadWrecks.away(other);
    }

    static away(other) {
        other.roadWreck = false;
        if (other.carGroup) {
            other.wrapped = other.waiting = true;
            other.carGroup.visible = false;
        } else if (other.root) {
            other.group.waiting = true;
            other.group.retry = 0;
            for (const rider of other.group.riders) rider.root.visible = false;
        }
    }

    // The player is put down at s: nothing lies there
    clearAt(s) {
        for (const scene of [...this.scenes]) if (Math.abs(scene.s - s) < 120) this.clear(scene);
    }

    dispose() {
        for (const scene of [...this.scenes]) this.clear(scene);
    }

    // The player's own crash takes over what lies about it, so one scene has them all (Wreck.Scene.begin)
    hand(to) {
        const { x, z } = to.v.position;
        for (const scene of [...this.scenes]) {
            if (!scene.bodies.some(one => Math.hypot(one.group.position.x - x, one.group.position.z - z) < 80)) continue;
            this.scenes = this.scenes.filter(one => one !== scene);
            for (const one of scene.bodies) { one.met = new Map(); one.knockT = undefined; one.other.roadWreck = false; }
            to.bodies.push(...scene.bodies);
            to.pieces.push(...scene.pieces);
            to.people.push(...scene.people);
            for (const one of scene.made) to.made.add(one);
            if (scene.shards) to.shards = [...(to.shards || []), ...scene.shards];
            if (scene.glow) { scene.glow.mesh.removeFromParent(); scene.glow.mesh.geometry.dispose(); }
            scene.done = true;
        }
        this.lookS = 0;
    }

    // The player against what lies there: a slow touch stops the bike beside it, a hard one is a crash
    contact(player, mine) {
        if (!this.scenes.length || player.crashed) return null;
        for (const scene of this.scenes) for (const one of scene.bodies) {
            const g = one.group, rx = player.position.x - g.position.x, rz = player.position.z - g.position.z;
            if (Math.hypot(rx, rz) > 9 || Math.abs(player.position.y - g.position.y) > CONTACT.heightM + 0.4) continue;
            const size = CrashPhysics.kindOf(one.kind), box = Traffic.box(g.position.x, g.position.z, g.rotation.y, size, this.boxA || (this.boxA = {})), deep = Traffic.overlap(mine, box);
            if (!(deep > 0)) continue;
            const pace = player.speed || 0, body = CrashPhysics.body('bike', { x: player.position.x, z: player.position.z, vx: Math.sin(player.yawAngle) * pace, vz: Math.cos(player.yawAngle) * pace });
            const { nx, nz } = CrashPhysics.face(body, player.yawAngle, CrashPhysics.body(one.kind, { x: g.position.x, z: g.position.z, vx: one.vx, vz: one.vz }), g.rotation.y);
            const closing = -((body.vx - one.vx) * nx + (body.vz - one.vz) * nz);
            if (closing > CONTACT.hardMs) {
                player.isJumping = false;
                const what = one.kind === 'bike' ? 'bike' : 'car';
                player.worldCrash(`Rode into a crashed ${what}`, 'lowside', 'rider');
                if (player.hitFrom) player.hitFrom(nx, nz, one.vx, one.vz);
                player.hitVehicle = one.other;
                return { kind: 'crash', name: `a crashed ${what}` };
            }
            player.position.x += nx * (deep + CONTACT.bump.clearM);
            player.position.z += nz * (deep + CONTACT.bump.clearM);
            if (closing > 0) player.speed = Math.max(0, pace - closing);
            return { kind: 'bump', name: 'a crash' };
        }
        return null;
    }

    drawn() { for (const scene of this.scenes) if (!scene.asleep || !scene.drawnStill) { scene.draw(); scene.drawnStill = scene.asleep; } }
}

RoadWrecks.RULE = {
    // The chance that a driver looks away as it meets one, for each pair that meets: drifting over the middle, and
    // closing on the one ahead. A rider of the player's group is met by one that drifts at `group` of that chance
    drift: 0.13, late: 0.12, group: 0.2,
    // It drifts at this pace (m/s, at most `share` of its speed along) for this long (s, at least and the spread),
    // begins this long before they meet (s), and comes back at backMs
    driftMs: [1.3, 0.7], share: 0.24, driftS: [1.7, 2.6], leadS: [2.2, 1], backMs: 2.6,
    // It does not see the one ahead for this long (s), from this far off (m, and s of the gap it closes)
    lateS: [1.4, 2.4], lateM: 45, lateMs: 2, meetS: 4,
    // Whoever is met sees it after this long (s), and pulls over at this pace (m/s)
    reactS: [0.6, 0.7], dodgeMs: 1.2,
    // Only where the player may come upon it: they meet from fromM to toM ahead of the player, or as far behind;
    // so much of the road at the stage's ends and about a roadworks site has none, and after a crash there is none
    // for restS seconds
    fromM: 120, toM: 1000, backM: [120, 500], endM: 400, worksM: 250, restS: 60, most: 2,
    // Those behind: what they see (m), the room beside what lies there (m), where they stand before it (m), and the
    // pace they go round it at (planM: v2 / 2 plan)
    seeM: 90, besideM: 0.45, standM: 9, roundPlanM: 9, hardMs2: 8,
    // It is cleared once the player is this far past it, or this far from it, or after longS this much nearer (m)
    // (and not while it lies within sightM and the player faces it: the cosine of half the view, with room)
    pastM: 200, awayM: 1500, longS: 150, longM: 450, sightM: 700, sightCos: 0.35
};
