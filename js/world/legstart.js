// LegStart: where a leg's ride starts. The owner, 2026-11-27: "when beginning leg 2 i'm immediately sent into the verge,
// causing me to crash. let's start in the car park but pointing towards the road straight."
//
// A leg whose start stop opens onto the ride (manifest.stops, `at: 'start'`, `access: 'direct'`) starts parked in a bay
// of it (the player's bay where the leg before parks it: StopScene, EndShot.bays), facing the way out: the straight line
// from the bay to where it joins the ride's own lane runs on the area or its mouth (StopArea) and on the carriageway,
// and meets the ride no more than JOIN_MOST_DEG off its heading, so a rider who holds the throttle and the bars straight
// rides out onto the road. The importer puts a stage's line LEAD_M before its start stop's turn-in (stops.mjs leadM),
// so the bays lie beside the ride past the line: the clock starts when the bike first moves off from its bay, a
// standing start as before (Game.updateWorldRun), and the run's progress and the guide's rules start where it joins
// the ride. A leg with no such stop (its stop is down a side road, or none) starts on the ride at the start line,
// along it.
class LegStart {
    static get JOIN_MOST_DEG() { return 40; }
    // A yard that lies across the road (Andermatt) has no such straight: where no bay has one, a bay faces the road and its
    // rider turns onto it, `turns` on the way out
    static get TURN_MOST_DEG() { return 95; }
    static get JOIN_PAST_M() { return 30; }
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

    // The bays of the start stop as the end of the leg before fills them (StopScene: EndShot.bays for the whole group,
    // faced toward the stop's view, EndShot.views, read on `ground`; bay 0 is the player's, the first to park), else
    // the stop's slots
    // `end` is the leg before's own record of the stop (loadPrevious): its way in and its hold decide the fill order
    static bays(stop, ground = null, end = null, must = -1) {
        if (typeof EndShot === 'undefined') return stop.slots.map(s => ({ x: s.x, z: s.z, heading: s.heading }));
        const n = typeof CHARACTERS !== 'undefined' ? CHARACTERS.length : stop.slots.length;
        const own = end || stop;
        const toward = ground ? EndShot.views(own, own.slots[0], ground)[0] || null : null;
        return EndShot.bays(own, n, toward, must).bays;
    }

    // The leg before's record of this leg's start stop, from its own folder's manifest (env.legStartPrev, null when there
    // is none): a leg ridden the other way, or from another folder, came into the stop along another way, and the end
    // of that leg fills the bays from its own way in. The same place within SAME_M only
    static get SAME_M() { return 30; }
    static async loadPrevious(env) {
        env.legStartPrev = null;
        env.legStartPose = undefined;
        env.legStartBays = undefined;
        const found = LegStart.stopOf(env);
        if (!found || typeof WorldTour === 'undefined' || typeof WorldData === 'undefined') return null;
        const leg = WorldTour.LEGS.find(l => l.id === env.stage.id);
        const prev = leg && WorldTour.LEGS.find(l => l.n === leg.n - 1 && l.folder);
        if (!prev) return null;
        try {
            const manifest = JSON.parse(new TextDecoder().decode(await env.data.fetchBuffer('manifest.json', WorldData.baseFor(prev.id))));
            const stage = (manifest.stages || []).find(st => st.id === prev.id);
            const end = (manifest.stops || []).find(st => (stage && stage.endStop ? st.id === stage.endStop : st.stage === prev.id && st.at === 'end'));
            if (end && Array.isArray(end.slots) && Math.hypot(end.x - found.stop.x, end.z - found.stop.z) < LegStart.SAME_M) env.legStartPrev = end;
        } catch (error) {
            console.warn(`leg start: the leg before's stop was not read (${error.message}); the start bay is chosen from this leg's own record`);
        }
        return env.legStartPrev;
    }

    // Where a leg that rides on along the ride past its end stop (LegStart.continues) parks the player, and so where the
    // next leg starts: the stop's slot the next leg rides straightest out of (exitSlot: the least angle onto its lane,
    // then the earliest join, from LEAD_M before the turn-in, the next leg's line, to JOIN_PAST_M past the area), held in
    // the row of bays the end fills (EndShot.bays `must`). Read from where the slots are, not from the order the end
    // fills them, which turns with the view it faces its bays to and so with the land in at the time
    static get LEAD_M() { return 60; }
    static reachOf(route, area, from, to) {
        const rows = area.strands.flat().map(e => route.points[e.i].s);
        return rows.length ? [from, Math.min(to, Math.max(...rows) + LegStart.JOIN_PAST_M)] : null;
    }
    static exitSlot(stop, route, area, from, to) {
        const reach = LegStart.reachOf(route, area, from, to);
        if (!reach) return -1;
        const ways = LegStart.waysAt(route, area, stop.slots, reach[0], reach[1]);
        return ways.length ? ways[0].slot : -1;
    }

    // The index in `bays` of the player's bay: the one at slot `exit`, else the bay with the least angle out (`ways`, of
    // those bays), else the first
    static playerIndex(bays, stop, exit, ways) {
        if (exit >= 0) {
            const slot = stop.slots[exit], k = bays.findIndex(b => Math.hypot(b.x - slot.x, b.z - slot.z) < 0.01);
            if (k >= 0) return k;
        }
        return ways && ways.length ? ways[0].slot : 0;
    }

    // The end of a leg's plan of bays for n riders faced toward `toward` (EndShot.bays), and the player's bay in it
    // (StopScene): the exit slot where the next leg rides on along this ride, else the first of the row
    static endPlan(stop, route, n, toward) {
        const leg = LegStart.legOf(stop.stage), next = LegStart.legAfter(stop.stage);
        const area = typeof StopArea !== 'undefined' && stop.plane && Array.isArray(stop.ring) && LegStart.continues(leg, next) ? new StopArea(stop, route) : null;
        const from = Math.max(0, stop.s - LegStart.LEAD_M);
        const exit = area ? LegStart.exitSlot(stop, route, area, from, route.length) : -1;
        // (a stop that names the place the next leg rides out of: `out`, tools/world/parking.mjs)
        if (stop.out && next && stop.out.next === next.id) { const plan = EndShot.bays(stop, n, toward, stop.out.slot); return { plan, player: LegStart.playerIndex(plan.bays, stop, stop.out.slot, []) }; }
        const plan = EndShot.bays(stop, n, toward, exit);
        const reach = area ? LegStart.reachOf(route, area, from, route.length) : null;
        const ways = reach ? LegStart.waysAt(route, area, plan.bays, reach[0], reach[1]) : [];
        return { plan, player: area ? LegStart.playerIndex(plan.bays, stop, exit, ways) : 0 };
    }

    // The tour's legs (WorldTour) by stage id, the one after, and whether the second rides on along the first's ride: one
    // folder and one way
    static legOf(id) { return typeof WorldTour !== 'undefined' ? WorldTour.LEGS.find(l => l.id === id) || null : null; }
    static legAfter(id) {
        const leg = LegStart.legOf(id);
        return leg && typeof WorldTour !== 'undefined' ? WorldTour.LEGS.find(l => l.n === leg.n + 1 && l.folder) || null : null;
    }
    static continues(leg, next) {
        return !!leg && !!next && leg.folder === next.folder && (leg.dir || 1) === (next.dir || 1);
    }

    // Whether (x, z) is somewhere a bike may ride out over: the area or its mouth, or the ride's carriageway
    static rideable(env, area, x, z, scratch) {
        if (area.holds(x, z)) return true;
        const p = env.route.project(x, z, null, scratch);
        return p && p.index >= 0 && Math.abs(p.lateral) <= p.width / 2;
    }

    // The way out of each bay (LegStart.bays): {slot (the bay's index), x, z, heading, joinS, joinX, joinZ, angle (radians
    // off the ride's heading where it joins)}, the best first: the least angle, then the earliest join, the bay the end of
    // the leg before parks the player in (endPlan); after a leg that does not ride on into this one, the first bay of
    // the row where it has a way out. Where no bay of the row has one, the stop's other slots (env.legStartBays is the
    // list read). Empty when none has one
    static ways(env) {
        const found = LegStart.stopOf(env);
        if (!found) return [];
        const leg = LegStart.legOf(env.stage.id);
        const before = leg && typeof WorldTour !== 'undefined' ? WorldTour.LEGS.find(l => l.n === leg.n - 1 && l.folder) : null;
        const rides = LegStart.continues(before, leg);
        const leave = found.stop.leave, out = found.stop.out && found.stop.out.next === env.stage.id ? found.stop.out : null;
        // (the crew of bikes that shared car bays has rolled out to the lane beside them, ready to go)
        env.legStartCrew = leave ? leave.map(s => ({ x: s.x, z: s.z, heading: s.heading })) : null;
        if (out) {
            const row = LegStart.bays(found.stop, null, null, out.slot), k = LegStart.playerIndex(row, found.stop, out.slot, []);
            const [jx, jz] = out.to, on = env.route.project(jx, jz, null, {}), at = env.route.sample(on.s, {}), heading = Math.atan2(jx - row[k].x, jz - row[k].z);
            const angle = Math.abs(Math.atan2(Math.sin(heading - at.heading), Math.cos(heading - at.heading)));
            env.legStartBays = row;
            return [{ slot: k, x: row[k].x, z: row[k].z, heading, joinS: on.s, joinX: jx, joinZ: jz, angle, turns: angle > LegStart.JOIN_MOST_DEG * Math.PI / 180 }];
        }
        // (the exit slot the end of the leg before parked the player in, where that leg rode on into this one)
        const exit = rides ? LegStart.exitSlot(found.stop, env.route, found.area, env.stage.from, env.endS) : -1;
        const row = LegStart.bays(found.stop, (x, z) => env.ground.groundY(x, z, null), env.legStartPrev, exit);
        const straight = LegStart.waysFrom(env, row);
        const slots = found.stop.slots.map(s => ({ x: s.x, z: s.z, heading: s.heading }));
        const spare = straight.length ? [] : LegStart.waysFrom(env, slots);
        const ways = straight.length || spare.length ? straight : LegStart.waysFrom(env, row, LegStart.TURN_MOST_DEG);
        if (ways.length) {
            env.legStartBays = row;
            // (the player's bay at the end of the leg before: LegStart.endPlan. After a leg that does not ride on into this
            // one, the first of the row. Kept where it has a way out)
            const k = rides ? LegStart.playerIndex(row, found.stop, exit, ways) : 0;
            const own = ways.findIndex(w => w.slot === k);
            if (own > 0) ways.unshift(ways.splice(own, 1)[0]);
            return ways;
        }
        env.legStartBays = slots;
        env.legStartCrew = null;
        return spare;
    }

    static waysFrom(env, bays, mostDeg = LegStart.JOIN_MOST_DEG) {
        const found = LegStart.stopOf(env);
        if (!found) return [];
        const { area } = found;
        const rows = area.strands.flat().map(e => env.route.points[e.i].s);
        const from = env.stage.from;
        return LegStart.waysAt(env.route, area, bays, from, Math.min(env.endS, (rows.length ? Math.max(...rows) : from) + LegStart.JOIN_PAST_M), mostDeg);
    }

    // The ways out of `bays` onto the ride between ride distances `from` and `last`, over the area `area` (StopArea)
    static waysAt(route, area, bays, from, last, mostDeg = LegStart.JOIN_MOST_DEG) {
        const env = { route };
        // (the way out joins the ride anywhere beside the area or JOIN_PAST_M past it: the importer puts the stage's line
        // before the stop's turn-in, so the bays mostly lie beside the ride past the line)
        const most = mostDeg * Math.PI / 180, keep = typeof Route !== 'undefined' && Route.keepRight ? Route.keepRight(1) : -1;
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
                if (clear) best = { slot: k, x: slot.x, z: slot.z, heading, joinS: s, joinX: jx, joinZ: jz, angle, turns: mostDeg > LegStart.JOIN_MOST_DEG };
            }
            if (best) out.push(best);
        });
        out.sort((a, b) => a.angle - b.angle || a.joinS - b.joinS);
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
        env.legStartPose = { x: way.x, y: area.heightAt(way.x, way.z), z: way.z, heading: way.heading, slot: way.slot, joinS: way.joinS, inBay: true, turns: way.turns };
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
        const near = env.legStartCrew ? env.legStartCrew.slice(0, n).map((slot, k) => ({ slot, k: 100 + k })) : (env.legStartBays || LegStart.bays(stop, (x, z) => env.ground.groundY(x, z, null), env.legStartPrev)).map((slot, k) => ({ slot, k })).filter(b => b.k !== pose.slot).slice(0, n);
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
        // (each pull-out ridden by the physics from a stand, LegStart.pullTrack, where PULL_PHYSICS is on)
        if (LegStart.PULL_PHYSICS) for (const bay of out) bay.track = LegStart.pullTrack(env, bay);
        out.sort((a, b) => b.s0 - a.s0);
        for (let k = 1; k < out.length; k++) if (out[k].s0 > out[k - 1].s0 - LegStart.CREW_GAP_M) out[k].s0 = out[k - 1].s0 - LegStart.CREW_GAP_M;
        // (all on the stage: moved on together, so each keeps its own distinct s)
        const under = out.length ? from - out[out.length - 1].s0 : 0;
        if (under > 0) for (const bay of out) bay.s0 += under;
        return out;
    }

    // A crew bike's pull-out from its bay ridden by the physics (LanePilot on a Vehicle): from a stand, bars turned toward its way, along
    // a curve from the bay (its heading) to the middle of its lane at s0 + runM (the lane's heading), the throttle opened
    // as a rider moves off, at most PULL_MS and latMs2 across. {n, m, x, z, heading, lean, bar, speed} a frame, or null
    // where the physics is not loaded (the pull-out is then eased as before)
    // Off: drawn on the physics' track, a crew bike leaving the bay ahead of the player's crossed the player's straight
    // line out of its own bay as the player rode past (guttannen-grimsel, tools/pull-out-look.js: "Rode into" a rider of
    // the crew 2.4 s after moving off); the eased pull-out keeps clear of it. On again once the pull-out's way gives way
    // to the player (.agent/system/world.md, "The scenes ride the physics")
    static get PULL_PHYSICS() { return false; }
    static get PULL_MS() { return 9; }
    static get PULL_GAIN_MS2() { return 2.2; }
    // (the pull-out's tight bends at 1.2 m/s^2 across: at the end's 3, EndShot bendMs2, it ended 1.2 m off its lane)
    static get PULL_BEND_MS2() { return 1.2; }
    static pullTrack(env, bay, who = null) {
        if (typeof EndShot === 'undefined' || !EndShot.physicsReady || !env.route) return null;
        const route = env.route, p = route.sample(bay.s0 + bay.runM, {});
        const keep = typeof Route !== 'undefined' && Route.keepRight ? Route.keepRight(1) : -1, lane = keep * p.width / 4;
        const end = { x: p.x + lane * Math.cos(p.heading), z: p.z - lane * Math.sin(p.heading), h: p.heading };
        const len = Math.hypot(end.x - bay.x, end.z - bay.z), arm = 0.4 * len;
        // (a cubic from the bay, along its heading, to the lane, along the ride)
        const ax = bay.x + Math.sin(bay.heading) * arm, az = bay.z + Math.cos(bay.heading) * arm;
        const bx = end.x - Math.sin(end.h) * arm, bz = end.z - Math.cos(end.h) * arm;
        const ground = env.ground;
        const pts = [];
        for (let i = 0; i <= 40; i++) {
            const u = i / 40, w = 1 - u;
            const x = w * w * w * bay.x + 3 * w * w * u * ax + 3 * w * u * u * bx + u * u * u * end.x;
            const z = w * w * w * bay.z + 3 * w * w * u * az + 3 * w * u * u * bz + u * u * u * end.z;
            const y = ground && ground.groundY ? ground.groundY(x, z, null) : bay.y;
            pts.push({ x, z, y: Number.isFinite(y) ? y : bay.y, s: bay.s0 + bay.runM * u });
        }
        const way = EndShot.smoothWay(pts, 0);
        way.y[0] = bay.y;
        const pilot = EndShot.pilotOn(way, bay.heading);
        const bike = EndShot.rig(who || {}, { x: bay.x, y: bay.y, z: bay.z, heading: bay.heading, speed: 0 }, env.physics);
        const T = EndShot.TUNING, dt = 1 / 60;
        const track = { n: 0, m: [], x: [], y: [], z: [], heading: [], lean: [], bar: [], speed: [], trips: 0 };
        const push = (m) => {
            track.m.push(m); track.x.push(bike.position.x); track.y.push(EndShot.wayAt(way, m, {}).y); track.z.push(bike.position.z); track.heading.push(bike.yawAngle);
            track.lean.push(bike.leanAngle); track.bar.push(bike.steeringAngle); track.speed.push(bike.speed);
            track.n++;
        };
        push(0);
        let want = 0;
        const order = { speed: 0, gain: LegStart.PULL_GAIN_MS2, bendMs2: LegStart.PULL_BEND_MS2 }, controls = {};
        for (let k = 0; k < 60 * 20 && pilot.t - pilot.leadM < way.length; k++) {
            const m = EndShot.ground(bike, pilot, way);
            const d = way.length / (way.n - 1 || 1), i = Math.min(way.n - 1, Math.round(m / d));
            const bend = Math.sqrt(T.latMs2 / Math.max(1e-4, Math.abs(way.k[Math.min(way.n - 1, i + 4)])));
            want = Math.min(LegStart.PULL_MS, bend, want + LegStart.PULL_GAIN_MS2 * dt);
            order.speed = Math.max(1.2, want);
            const c = pilot.drive(bike, order, controls);
            bike.update(dt, c.steer, c.throttle, c.brake, 0);
            pilot.locate(bike);
            push(Math.max(track.m[track.n - 1], Math.min(way.length, pilot.t - pilot.leadM)));
        }
        track.length = way.length;
        track.end = end;
        track.trips = bike.cine.trips;
        return track;
    }

    // The pull-out's frame at m metres along it: {x, z, heading, lean, bar}
    static pullAt(track, m, out) {
        let lo = 0, hi = track.n - 1;
        while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            if (track.m[mid] <= m) lo = mid; else hi = mid;
        }
        const span = track.m[hi] - track.m[lo], u = span > 1e-9 ? Math.max(0, Math.min(1, (m - track.m[lo]) / span)) : 0;
        const mix = (k) => track[k][lo] + (track[k][hi] - track[k][lo]) * u;
        out.x = mix('x');
        out.y = mix('y');
        out.z = mix('z');
        out.heading = track.heading[lo] + Math.atan2(Math.sin(track.heading[hi] - track.heading[lo]), Math.cos(track.heading[hi] - track.heading[lo])) * u;
        out.lean = mix('lean');
        out.bar = mix('bar');
        return out;
    }

    // A share of the pull-out over which its last frames are handed to the lane, so the lane takes it on with no step
    static get HAND_SHARE() { return 0.2; }

    // A crew bike with a `bay` (crewBays) drawn where it is: in the bay at its ride distance s0 or before, then out to where
    // its lane puts it over runM of ride (on the physics' track where there is one, else eased); past that the bay is let
    // go. `at` {x, y, z, heading} is where its lane puts it now, and is moved; with a track it takes its lean and handlebar
    // (`lean`, `bar`), and a foot down in the bay (`foot`)
    static pullOut(bay, s, at) {
        const t = (s - bay.s0) / bay.runM;
        if (t >= 1) return false;
        if (bay.track) {
            const track = bay.track, lane = { x: at.x, y: at.y, z: at.z, heading: at.heading };
            if (t <= 0) {
                at.x = bay.x; at.z = bay.z; at.y = bay.y; at.heading = bay.heading; at.lean = 0; at.bar = track.bar[0]; at.foot = true;
                return true;
            }
            // (along it as the crew's eased pull-out was timed, slow off the stand: the player and the bays round it keep the
            // spacing they had; its lean, heading and handlebar are the physics')
            const q = LegStart.pullAt(track, t * t * (3 - 2 * t) * track.length, {});
            const w = t < 1 - LegStart.HAND_SHARE ? 0 : EndShot.ease((t - 1 + LegStart.HAND_SHARE) / LegStart.HAND_SHARE);
            at.x = q.x + (lane.x - q.x) * w;
            at.z = q.z + (lane.z - q.z) * w;
            at.y = q.y + (lane.y - q.y) * w;
            at.heading = q.heading + Math.atan2(Math.sin(lane.heading - q.heading), Math.cos(lane.heading - q.heading)) * w;
            at.lean = q.lean;
            at.bar = q.bar * (1 - w);
            at.foot = false;
            return true;
        }
        const u = Math.max(0, t), e = u * u * (3 - 2 * u);
        at.x = bay.x + (at.x - bay.x) * e;
        at.z = bay.z + (at.z - bay.z) * e;
        at.y = bay.y + (at.y - bay.y) * e;
        const turn = Math.atan2(Math.sin(at.heading - bay.heading), Math.cos(at.heading - bay.heading));
        at.heading = bay.heading + turn * e;
        return true;
    }
}
