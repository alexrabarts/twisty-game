// LegStart: where a leg's ride starts. The owner, 2026-11-27: "when beginning leg 2 i'm immediately sent into the verge,
// causing me to crash. let's start in the car park but pointing towards the road straight."
//
// A leg whose start stop opens onto the ride (manifest.stops, `at: 'start'`, `access: 'direct'`) starts parked in a bay
// of it (one of its slots, where the leg before parks its riders: StopScene), facing the way out: the straight line
// from the bay to where it joins the ride's own lane runs on the area or its mouth (StopArea) and on the carriageway,
// and meets the ride no more than JOIN_MOST_DEG off its heading, so a rider who holds the throttle and the bars straight
// rides out onto the road. The importer puts a stage's line LEAD_M before its start stop's turn-in (stops.mjs leadM),
// so the bays lie beside the ride past the line: the clock starts when the bike first moves off from its bay, a
// standing start as before (Game.updateWorldRun), and the run's progress and the guide's rules start where it joins
// the ride. A leg with no such stop (its stop is down a side road, or none) starts on the ride at the start line,
// along it.
class LegStart {
    static get JOIN_MOST_DEG() { return 40; }
    static get JOIN_PAST_M() { return 30; }
    // The player's own bay (bay 0) is kept where its way out is no more than this further off the ride's heading
    static get OWN_BAY_DEG() { return 5; }
    // The straight is read every STEP_M; a place on it must be on the area, its mouth or the carriageway
    static get STEP_M() { return 0.5; }
    // The stage's start stop when it opens onto the ride, with its area (StopArea), or null
    static stopOf(env) {
        if (!env || !env.stage || !Array.isArray(env.stops)) return null;
        const stop = env.stops.find(s => s.at === 'start' && s.access === 'direct' && Array.isArray(s.slots) && s.slots.length && s.plane);
        if (!stop) return null;
        const area = (env.stopAreas || []).find(a => a.stop.x === stop.x && a.stop.z === stop.z);
        return area ? { stop, area } : null;
    }

    // The bays of the start stop: the ones the leg before parks its riders in (EndShot.bays: the row of slot 0, as many
    // bays as there are riders, the fill order the end of a leg uses, faced toward the way out), else the stop's slots
    static bays(stop) {
        if (typeof EndShot === 'undefined') return stop.slots.map(s => ({ x: s.x, z: s.z, heading: s.heading }));
        const n = typeof CHARACTERS !== 'undefined' ? CHARACTERS.length : stop.slots.length;
        const [px, pz] = stop.path[0], o = stop.slots[0], len = Math.hypot(px - o.x, pz - o.z) || 1;
        return EndShot.bays(stop, n, { x: (px - o.x) / len, z: (pz - o.z) / len }).bays;
    }

    // Whether (x, z) is somewhere a bike may ride out over: the area or its mouth, or the ride's carriageway
    static rideable(env, area, x, z, scratch) {
        if (area.holds(x, z)) return true;
        const p = env.route.project(x, z, null, scratch);
        return p && p.index >= 0 && Math.abs(p.lateral) <= p.width / 2;
    }

    // The way out of each bay (LegStart.bays): {slot (the bay's index), x, z, heading, joinS, joinX, joinZ, angle (radians
    // off the ride's heading where it joins)}, the best first: the least angle, then the earliest join; bay 0 (the
    // player's at the leg before's end: the first to fill) first when it is within OWN_BAY_DEG of the best. Where no bay
    // of the row has a straight way out, the stop's other slots are tried (env.legStartBays is the list read). Empty when
    // none has one
    static ways(env) {
        const found = LegStart.stopOf(env);
        if (!found) return [];
        const row = LegStart.bays(found.stop);
        const ways = LegStart.waysFrom(env, row);
        if (ways.length) { env.legStartBays = row; return ways; }
        env.legStartBays = found.stop.slots.map(s => ({ x: s.x, z: s.z, heading: s.heading }));
        return LegStart.waysFrom(env, env.legStartBays);
    }

    static waysFrom(env, bays) {
        const found = LegStart.stopOf(env);
        if (!found) return [];
        const { stop, area } = found;
        const route = env.route, from = env.stage.from;
        // (the way out joins the ride anywhere beside the area or JOIN_PAST_M past it: the importer puts the stage's line
        // before the stop's turn-in, so the bays mostly lie beside the ride past the line)
        const rows = area.strands.flat().map(e => route.points[e.i].s);
        const last = Math.min(env.endS, (rows.length ? Math.max(...rows) : from) + LegStart.JOIN_PAST_M);
        const most = LegStart.JOIN_MOST_DEG * Math.PI / 180, keep = typeof Route !== 'undefined' && Route.keepRight ? Route.keepRight(1) : -1;
        const p = {}, scratch = {}, out = [];
        bays.forEach((slot, k) => {
            let best = null;
            for (let s = from; s <= last; s += 1) {
                route.sample(s, p);
                // (onto the middle of the rider's own lane)
                const lane = keep * p.width / 4;
                const jx = p.x + lane * Math.cos(p.heading), jz = p.z - lane * Math.sin(p.heading);
                const dx = jx - slot.x, dz = jz - slot.z, len = Math.hypot(dx, dz);
                if (len < 3) continue;
                const heading = Math.atan2(dx, dz);
                const angle = Math.abs(Math.atan2(Math.sin(heading - p.heading), Math.cos(heading - p.heading)));
                if (angle > most || (best && angle >= best.angle)) continue;
                let clear = true;
                for (let d = 0; d <= len && clear; d += LegStart.STEP_M) clear = LegStart.rideable(env, area, slot.x + dx * d / len, slot.z + dz * d / len, scratch);
                if (clear) best = { slot: k, x: slot.x, z: slot.z, heading, joinS: s, joinX: jx, joinZ: jz, angle };
            }
            if (best) out.push(best);
        });
        out.sort((a, b) => a.angle - b.angle || a.joinS - b.joinS);
        // (the bay the leg before parks the player in, bay 0, where its way out is near as straight as the best)
        const own = out.findIndex(w => w.slot === 0);
        if (own > 0 && out[own].angle <= out[0].angle + LegStart.OWN_BAY_DEG * Math.PI / 180) out.unshift(out.splice(own, 1)[0]);
        return out;
    }

    // The bike's start: {x, y, z, heading, slot, joinS, inBay: true} in the best bay, on the ground as the physics reads
    // it, or null (the leg starts on the ride)
    static pose(env) {
        if (env.legStartPose !== undefined) return env.legStartPose;
        const way = LegStart.ways(env)[0];
        if (!way) return (env.legStartPose = null);
        // (on the area's surface, as the physics reads it there: WorldGround.sideRoadY)
        const { area } = LegStart.stopOf(env);
        env.legStartPose = { x: way.x, y: area.heightAt(way.x, way.z), z: way.z, heading: way.heading, slot: way.slot, joinS: way.joinS, inBay: true };
        return env.legStartPose;
    }

    // A bike that has moved off from its bay: the clock starts (a standing start, as on the ride)
    static get MOVED_MS() { return 0.3; }
    static movedOff(speed) { return speed > LegStart.MOVED_MS; }

    // Whether a bike that rode out of a bay is on the ride's carriageway: the run's progress and the guide start there
    static joined(projection) {
        return !!projection && projection.index >= 0 && Math.abs(projection.lateral) <= projection.width / 2;
    }

    // The crew of a leg that starts in a bay starts in the other bays of the row (the owner: the group starts in the
    // car park too). n bays: {slot, x, y, z, heading, s0, runM}, front first (the bay whose way out joins the ride
    // furthest on), each at a distinct ride distance s0 (the group moves off from a stand by s, front first: CrewGroup).
    // A crew bike stands in its bay until it moves off; over its first runM of ride it pulls out to its lane (pullOut)
    static get CREW_JOIN_MOST_DEG() { return 70; }
    static get CREW_RUN_MOST_M() { return 30; }
    static get CREW_GAP_M() { return 1.5; }
    static crewBays(env, n) {
        const pose = LegStart.pose(env);
        if (!pose || n <= 0) return [];
        const { stop, area } = LegStart.stopOf(env);
        const route = env.route, p = {}, from = env.stage.from;
        const rows = area.strands.flat().map(e => route.points[e.i].s);
        const last = Math.min(env.endS, (rows.length ? Math.max(...rows) : from) + LegStart.JOIN_PAST_M);
        const keep = typeof Route !== 'undefined' && Route.keepRight ? Route.keepRight(1) : -1, most = LegStart.CREW_JOIN_MOST_DEG * Math.PI / 180;
        // (the other bays of the row, in the order the end of a leg fills them)
        const near = (env.legStartBays || LegStart.bays(stop)).map((slot, k) => ({ slot, k })).filter(b => b.k !== pose.slot).slice(0, n);
        const out = near.map(({ slot, k }) => {
            // (its way out: the first place on its lane it meets within CREW_JOIN_MOST_DEG, else the player's)
            let join = null;
            for (let s = from; s <= last && !join; s += 1) {
                route.sample(s, p);
                const lane = keep * p.width / 4, jx = p.x + lane * Math.cos(p.heading), jz = p.z - lane * Math.sin(p.heading);
                const h = Math.atan2(jx - slot.x, jz - slot.z);
                if (Math.hypot(jx - slot.x, jz - slot.z) >= 3 && Math.abs(Math.atan2(Math.sin(h - p.heading), Math.cos(h - p.heading))) <= most) join = { s, len: Math.hypot(jx - slot.x, jz - slot.z), h };
            }
            if (!join) join = { s: pose.joinS, len: Math.hypot(pose.x - slot.x, pose.z - slot.z) + 10, h: pose.heading };
            const runM = Math.min(LegStart.CREW_RUN_MOST_M, join.len);
            return { slot: k, x: slot.x, z: slot.z, y: area.heightAt(slot.x, slot.z), heading: join.h, s0: Math.max(from, join.s - runM), runM };
        });
        out.sort((a, b) => b.s0 - a.s0);
        for (let k = 1; k < out.length; k++) if (out[k].s0 > out[k - 1].s0 - LegStart.CREW_GAP_M) out[k].s0 = out[k - 1].s0 - LegStart.CREW_GAP_M;
        // (all on the stage: moved on together, so each keeps its own distinct s)
        const under = out.length ? from - out[out.length - 1].s0 : 0;
        if (under > 0) for (const bay of out) bay.s0 += under;
        return out;
    }

    // A crew bike with a `bay` (crewBays) drawn where it is: in the bay at its ride distance s0 or before, then eased
    // out to where its lane puts it over runM of ride; past that the bay is let go. `at` {x, y, z, heading} is where its
    // lane puts it now, and is moved
    static pullOut(bay, s, at) {
        const t = (s - bay.s0) / bay.runM;
        if (t >= 1) return false;
        const u = Math.max(0, t), e = u * u * (3 - 2 * u);
        at.x = bay.x + (at.x - bay.x) * e;
        at.z = bay.z + (at.z - bay.z) * e;
        at.y = bay.y + (at.y - bay.y) * e;
        const turn = Math.atan2(Math.sin(at.heading - bay.heading), Math.cos(at.heading - bay.heading));
        at.heading = bay.heading + turn * e;
        return true;
    }
}
