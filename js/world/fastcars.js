// The drivers of the sports cars. They keep a pace of their own, well over the rest of the traffic's, go by whoever holds
// them up once the other side is free for the whole of the pass, and now and then one that meets the player on its way
// races it for a while. Where a car is across the road is RoadWrecks.steer's: a pass only says where it wants to be.
class FastCars {
    static on(environment) { return typeof RoadWrecks !== 'undefined' && RoadWrecks.on(environment); }

    constructor(traffic) {
        this.traffic = traffic;
        this.env = traffic.environment;
        this.draw01 = groupStream(spawnSeed((this.env.config && this.env.config.id) || 'world', 'fast', 0));
        this.restS = FastCars.RULE.race.firstS;
        this.count = { passes: 0, done: 0, dropped: 0, races: 0 };
        const limits = this.env.data && this.env.data.manifest && this.env.data.manifest.limits;
        this.limits = (limits && limits.ride) || [];
    }

    span([least, more]) { return least + more * this.draw01(); }

    static is(v) { return !!(v.carGroup && v.spec && v.spec.fast); }

    // What it would drive on a free road (m/s): its own pace, near the limit where houses stand
    paceAt(v, s) {
        const R = FastCars.RULE, race = v.race;
        let pace = v.baseSpeed;
        if (race) pace = Math.min(v.baseSpeed * R.race.top, race.pace);
        if (race && race.far) return pace;
        for (const [s0, s1, kmh] of this.limits) if (s >= s0 && s <= s1 && kmh <= R.townKmh) return Math.min(pace, kmh / 3.6 * (race ? R.race.over : R.over));
        return pace;
    }

    // Everybody on the road as a driver sees them: {v, s, direction, speed, half, lat, wide}, lat across the road (+ is Route.LEFT)
    seen(list, player) {
        const all = [];
        for (const one of list) {
            const v = one.vehicle, line = this.traffic.wrecks.lineOf(v);
            if (line === null) continue;
            all.push({ v, s: one.s, direction: one.direction, speed: v.currentSpeed || 0, half: one.half, lat: line + this.traffic.wrecks.offOf(v), wide: RoadWrecks.wide(v), out: !!v.pass || !!(v.ride && v.ride.pass && v.ride.pass.phase) });
        }
        if (this.traffic.cyclists) for (const rider of this.traffic.cyclists.list) if (!rider.group.waiting && !rider.wrecked) all.push({ v: rider, s: rider.s, direction: rider.direction, speed: rider.speed, half: rider.half, lat: rider.lat, wide: RoadWrecks.wide(rider) });
        const lead = this.traffic.lastLead;
        if (lead && player) {
            const at = this.env.route.sample(lead.s, this.leadAt || (this.leadAt = {}));
            all.push({ v: 'player', s: lead.s, direction: lead.direction, speed: lead.speed, half: Roadworks.BIKE_HALF_M, lat: (lead.x - at.x) * Math.cos(at.heading) - (lead.z - at.z) * Math.sin(at.heading), wide: CONTACT.boxes.bike.width });
        }
        return all;
    }

    // (between RoadWrecks.round and its steer: what lies on the road, or a driver that looks away, goes before a pass)
    before(list, player, dt) {
        this.restS = Math.max(0, this.restS - dt);
        const all = this.seen(list, player), me = all.find(one => one.v === 'player') || null;
        for (const one of all) {
            const v = one.v;
            if (v === 'player' || !FastCars.is(v)) continue;
            this.race(one, me, player, dt);
            v.paceMs = this.paceAt(v, one.s);
            v.driveNow = v.race ? (v.race.far ? FastCars.RULE.race.far : v.spec.race) : null;
            if (v.wish !== null || v.lapse || v.braced) {
                if (v.pass) this.count.dropped++;
                v.pass = null;
                continue;
            }
            if (v.pass) this.passing(one, all, dt);
            else if ((v.passS = (v.passS || 0) - dt) <= 0) {
                v.passS = FastCars.RULE.tickS;
                this.tryPass(one, all);
            }
        }
    }

    // Whether the road from s bends little enough, and has no roadworks, for `metres`
    open(s, direction, metres) {
        const R = FastCars.RULE, route = this.env.route, works = this.env.roadworks, range = legSegmentRange(this.env), at = this.look || (this.look = {});
        const end = s + direction * metres;
        if (end < route.fromUnits(range.start) + R.endM || end > route.fromUnits(range.end) - R.endM) return false;
        if (works && (works.siteAt(s, Roadworks.BLEND_M) || works.siteAhead(s, direction, metres + 40))) return false;
        let before = null;
        for (let d = 0; d <= metres; d += R.stepM) {
            const heading = route.sample(s + direction * d, at).heading;
            if (before !== null && Math.abs(Math.atan2(Math.sin(heading - before), Math.cos(heading - before))) / R.stepM > R.curveMost) return false;
            before = heading;
        }
        return true;
    }

    // Whether nobody comes, or is beside it, while it is out for `metres` and `time`
    free(one, all, row, metres, time) {
        const R = FastCars.RULE;
        for (const other of all) {
            if (other === one || row.includes(other.v)) continue;
            const gap = (other.s - one.s) * one.direction;
            if (other.direction !== one.direction) {
                // (the player may open the throttle meanwhile)
                const speed = other.v === 'player' ? Math.max(other.speed + 4, 18) : Math.max(other.speed, (other.v && other.v.paceMs) || 0);
                if (gap > -10 && gap < metres + speed * time + R.sightM) return false;
            } else if (other.out && Math.abs(gap) < R.apartM) return false;
            // (somebody faster that comes up on that side)
            else if (gap < one.half + other.half + 3 && gap > -R.behindM && other.speed > one.speed + 1 && other.v === 'player') return false;
        }
        return true;
    }

    // Where across the road it must be to go by them all: the offset off its own line, or null where the road is too narrow
    outTo(one, row) {
        const R = FastCars.RULE, side = Route.keepRight(one.direction), route = this.env.route, width = route.sample(one.s, this.edge || (this.edge = {})).width;
        let at = Infinity;
        for (const other of row) at = Math.min(at, other.lat * side - other.wide / 2 - (other.v === 'player' ? R.playerM : R.besideM) - one.wide / 2);
        if (at < one.wide / 2 + R.edgeM - width / 2) return null;
        const line = this.traffic.wrecks.lineOf(one.v);
        return Math.min(0, at - line * side) * side;
    }

    // The metres and the seconds a pass of `last` takes: up to the pace it goes by at, and back in ahead of it
    needs(one, last, pace) {
        const R = FastCars.RULE, apart = (last.s - one.s) * one.direction + last.half + one.half + R.clearM;
        const gain = pace - last.speed, now = Math.max(0, one.speed - last.speed), pull = (one.v.driveNow || one.v.drive).accel * 0.7;
        const gathers = Math.max(0, (gain - now) / pull), met = now * gathers + pull * gathers * gathers / 2;
        const time = (met >= apart ? (Math.sqrt(now * now + 2 * pull * apart) - now) / pull : gathers + (apart - met) / gain) + R.backS;
        return { time, metres: last.speed * time + apart };
    }

    tryPass(one, all) {
        const R = FastCars.RULE, v = one.v;
        if (v.inSingleLane || one.speed < R.leastMs) return;
        const ahead = all.filter(o => o !== one && o.direction === one.direction && (o.s - one.s) * one.direction > 0).sort((a, b) => (a.s - b.s) * one.direction);
        const first = ahead[0];
        if (!first || (first.s - one.s) * one.direction - first.half - one.half > R.lookM) return;
        // (one that waits, or one that is out itself, is not passed; a player who crawls is left alone)
        const pace = Math.min(v.paceMs * R.spurt, first.speed + R.gainMs);
        if (pace - first.speed < R.gainLeastMs || first.out || first.speed < (first.v === 'player' ? 6 : 1.5) || first.v.wrecked || first.v.inSingleLane) return;
        const row = [first];
        for (const next of ahead.slice(1)) {
            const last = row[row.length - 1];
            if ((next.s - last.s) * one.direction - next.half - last.half > R.roomM + 2 * one.half) break;
            if (next.out || next.v.wrecked || row.length >= R.rowMost) return;
            row.push(next);
        }
        const last = row[row.length - 1], { time, metres } = this.needs(one, last, pace);
        if (time > R.longS || metres > R.longM) return;
        // (and room before the next one up the road once it is back in)
        const next = ahead[row.length];
        if (next && (next.s - one.s) * one.direction + next.speed * time < metres + R.roomM) return;
        const wish = this.outTo(one, row);
        if (wish === null || !this.free(one, all, row.map(o => o.v), metres, time) || !this.open(one.s, one.direction, metres)) return;
        v.pass = { row: row.map(o => o.v), phase: 'out', clear: false, wish, t: 0, back: 0 };
        this.count.passes++;
        this.passing(one, all, 0);
    }

    passing(one, all, dt) {
        const R = FastCars.RULE, v = one.v, pass = v.pass, side = Route.keepRight(one.direction);
        pass.t += dt;
        v.wishMs = R.acrossMs;
        const row = all.filter(o => pass.row.includes(o.v) && o.direction === one.direction);
        if (pass.phase === 'back' || !row.length) {
            pass.phase = 'back';
            pass.clear = false;
            v.wish = 0;
            if (Math.abs(v.aside || 0) < 0.05) v.pass = null;
            return;
        }
        const gapOf = o => (o.s - one.s) * one.direction, last = row.reduce((a, b) => (gapOf(a) > gapOf(b) ? a : b)), first = row.reduce((a, b) => (gapOf(a) < gapOf(b) ? a : b));
        const wish = this.outTo(one, row);
        if (wish !== null) pass.wish = wish;
        v.wish = pass.wish;
        // (clear across of every one of them: nothing of the row holds it from here)
        pass.clear = row.every(o => one.lat * side + one.wide / 2 + R.pastM <= o.lat * side - o.wide / 2);
        const ahead = -gapOf(last) - last.half - one.half;
        if (ahead > Math.max(R.inM, (last.speed - one.speed) * 2)) {
            pass.phase = 'back';
            pass.clear = false;
            v.wish = 0;
            this.count.done++;
            return;
        }
        const pace = Math.max(last.speed + R.gainLeastMs, Math.min(v.paceMs * R.spurt, last.speed + R.gainMs));
        if (pass.phase === 'out' && pass.clear) pass.phase = 'by';
        if (pass.phase !== 'drop') {
            v.paceMs = pace;
            const { time, metres } = this.needs(one, last, pace), safe = pass.t < R.longS * 1.5 && this.free(one, all, pass.row, metres, time * 0.85) && this.open(one.s, one.direction, Math.min(metres, 60));
            // Something comes after all: it goes on when it is nearly by, else it falls back in behind
            if (safe || (pass.phase === 'by' && time < R.nearlyS)) return;
            pass.phase = 'drop';
            this.count.dropped++;
        }
        const behind = gapOf(first) - first.half - one.half;
        if (behind > 1.5) { pass.phase = 'back'; pass.clear = false; v.wish = 0; return; }
        v.paceMs = Math.max(0, first.speed - R.dropMs);
    }

    // A race: it holds the player's own pace and a little over from behind, goes by when it can, and stays in sight in front.
    // It is over after a while, or when the player falls out of it
    race(one, me, player, dt) {
        const R = FastCars.RULE.race, v = one.v, off = me ? (me.s - one.s) * one.direction : Infinity;
        if (!v.race) {
            if (one.direction < 0 || v.raced || !me || me.direction !== one.direction || me.speed < R.leastMs || Math.abs(off) > R.nearM && !v.chases) return;
            // (one race at a time)
            if ((this.restS > 0 && !v.chases) || this.traffic.cars.some(car => car !== v && (car.race || car.chases))) return;
            v.raced = true;
            if (!v.chases && this.draw01() >= R.share) return;
            v.race = { t: 0, lasts: this.span(R.lastsS), pace: 0, lost: 0 };
            this.count.races++;
        }
        const race = v.race, near = Math.abs(off) < R.nearM;
        // (the clock runs from when the two are together)
        if (near) race.met = true;
        if (race.met) race.t += dt;
        const gone = !me || !player || player.crashed || me.direction !== one.direction || me.speed < R.leastMs || Math.abs(off) > (race.met ? R.lostM : R.awayM);
        race.lost = gone ? race.lost + dt : 0;
        if (race.t > race.lasts || race.lost > R.lostS) {
            v.race = v.chases = null;
            this.restS = this.span(R.restS);
            return;
        }
        if (!me) return;
        race.pace = off > 0 ? me.speed + Math.min(R.gainMs, Math.max(-2, (off - R.behindM) * 0.3)) + (off < FastCars.RULE.lookM ? FastCars.RULE.gainLeastMs + 1 : 0)
            : me.speed + Math.max(-5, Math.min(R.gainMs, (R.aheadM + off) * 0.25));
        // (well behind the player it comes up faster than it could: nobody sees it, and the race would be over before it began)
        race.far = off > R.farM;
        if (race.far) race.pace = me.speed + R.farMs;
        // (it does not wait for a player who dawdles)
        race.pace = Math.max(race.pace, v.baseSpeed * 0.8);
    }

    // Whether the next car that comes back should come up from behind the player instead, to race (Traffic.respawnAhead)
    due(playerS, player) {
        const R = FastCars.RULE.race;
        return this.restS <= 0 && !!player && !player.crashed && (player.speed || 0) > R.leastMs && !this.traffic.cars.some(car => car.race || car.chases) && this.draw01() < R.comes;
    }
}

FastCars.RULE = {
    // How often one held up looks for a way by (s), from how near behind (m, box to box), and from what speed (m/s)
    tickS: 0.25, lookM: 26, leastMs: 5,
    // It goes by this much faster than the one it passes (m/s), at the least and at the most, and up to `spurt` of its pace
    gainLeastMs: 3, gainMs: 14, spurt: 1.2,
    // The bends it passes in (1 / m), the road it keeps free beyond the pass (m), what it leaves to the leg's ends (m), and the
    // longest pass; `backS` for the way back in
    curveMost: 0.0095, stepM: 6, sightM: 45, endM: 120, longS: 9, longM: 260, backS: 0.8,
    // Air between the two bodies as it goes by, beside the player, and to the road's edge; from pastM it is no longer behind it
    besideM: 0.7, playerM: 1.1, edgeM: 0.12, pastM: 0.3,
    // How far past it is as it comes back in (box to box), the room it needs there, the most it passes at once
    clearM: 7, inM: 6, roomM: 12, rowMost: 3, acrossMs: 3.2,
    // Nobody else is out within apartM; the player close behind and faster goes first
    apartM: 70, behindM: 25, nearlyS: 1.6, dropMs: 6,
    // Over the limit by this among houses, where the limit is townKmh or less
    over: 1.1, townKmh: 60,
    race: {
        // One in so many that meet the player races it; `comes`: the share of the cars that come back, once a race is due, which
        // come up from behind to race
        share: 0.6, comes: 0.6, nearM: 70, leastMs: 10,
        lastsS: [30, 35], firstS: 40, restS: [70, 80],
        // The most over its own pace; how close behind and how far ahead it stays (m); the most it closes at (m/s)
        top: 1.75, over: 1.35, behindM: 9, aheadM: 28, gainMs: 9,
        lostM: 220, awayM: 700, lostS: 4,
        // From farM behind it closes at farMs, with this drive
        farM: 160, farMs: 16, far: { lateral: 9, plan: 7, accel: 7, brake: 9, turnIn: 9 }
    }
};
