// EndShot: a leg's end as one shot (the owner, 2026-11-27: "at the end of the stage, i want the game to take over the
// riding and actually ride me in to the parking spot (hopefully with the others if they've kept up) and then position
// the camera for the great view all in one smooth, continuous camera shot"). No THREE and no DOM: StopScene builds it,
// Game draws what it gives.
//
// What it plans, once, as the scene starts (the clock has stopped at the line):
//   - who comes in (keep): the player, and each rider of the group that kept up, within keepM and keepS of the player
//     at the line (behind it, or ahead of it and not more than aheadPastM past the stop's turn-in). The others never
//     show in the shot.
//   - the bays (bays): a tidy row of the stop's own slots (manifest.stops[].slots, the one table the start of the next
//     leg reads too), one bay a rider, faced toward the view where the area has room behind the row for an aisle,
//     filled from the far end of the aisle in, so nobody rides behind a bay that someone is turning into.
//   - each rider's way (wayOf): from where it is, on the right half of the road (or round, for a stop behind it), the
//     stop's own path in, along the aisle behind the row, and forward into its bay; the corners rounded (chaikin) and
//     the way read every stepM metres with its heading and its bend.
//   - the ride in (ride): every rider at once, frame by frame at frameHz, at the group's pace where the way is
//     straight (fastMs; a rider of the group at its own) and calm into the bay (calmMs over the last calmLastM): no
//     faster than the bend allows (latMs2), braking for the bay, and never
//     closer to a bike ahead of it than followGapM (parkedGapM to touching one parked). Leaned as the bend and the speed ask.
//   - the view (views, compose): the way the land opens furthest from the bays (or the stop's own view: a lookout's,
//     a photo's hold), and a camera behind and beside the bays that holds them in the lower third, to one side of the
//     picture (the card comes up on the other), every bike and rider in the picture and in a clear line from the eye,
//     and the view in front clear of walls and houses. A stop's own `shot` (or EndShot.SHOTS) sets it by hand.
//   - the camera (Camera): the chase camera's own pose at the line, eased onto a follow camera behind the player as it
//     rides in (its boom drawn in short of a wall, a house or the land), then craned to the composed view once the
//     player is about to park, over an arc high enough to clear what lies between. It holds there; the card fades in
//     once it has held for holdFirstS and everyone has parked.
class EndShot {
    static get TUNING() {
        return EndShot.tuning || (EndShot.tuning = Object.freeze({
            // Who comes in: a rider behind the player at the line within keepM and keepS of riding at its own speed
            // (at least keepLeastMs); one ahead of it no more than aheadPastM past the turn-in
            keepM: 300, keepS: 20, keepLeastMs: 8, aheadPastM: 150,
            // Where the game takes the riding over (EndShot.handoverM; the owner, 2026-12-27: "take over the ride later...as we
            // enter that corner"): the player rides on past the line until what is left to the turn-in is what brakes the
            // bike to handMs at handMs2, from handLeastM to handMostM; at once when it falls, leaves the road, comes to
            // a stand or dawdles past handS seconds
            handMs: 10, handMs2: 5, handLeastM: 12, handMostM: 60, handS: 10,
            // The pace: on the way in at the group's pace (fastMs; a rider of the group at its own, from calmMs to
            // fastMs) where the way is straight, and calmMs over its last calmLastM into the bay; speeding up at
            // gainMs2, easing down at brakeMs2 (more where the line was crossed fast and close to the bay), round a bend
            // at latMs2 across, never under leastMs until the bay
            calmMs: 8, fastMs: 16, calmLastM: 60, gainMs2: 2, brakeMs2: 3, latMs2: 2.2, leastMs: 1.4,
            // Following: a bike that stands within followClearM of a rider's way ahead is kept followGapM off along the way
            // at the most (followLeastM and followGapS seconds of its pace); one that is parked, parkedGapM short of touching
            // it (EndShot.touch: a bike is bikeHalfM long and wide each way, with parkedRoomM between the two). A rider gives
            // way joinGapM short of where its way joins that of one before it (EndShot.joins). Braking at followMs2
            followGapM: 6, followLeastM: 3, followGapS: 1, parkedGapM: 0.4, bikeHalfM: [1.1, 0.4], parkedRoomM: 0.1, joinGapM: 1.6, followMs2: 4, followClearM: 1.5,
            // (nearer than that gap it drops back, to dropBack of the other's pace at the least: at the same pace a rider that
            // came level with the next one stayed level, and the two touched where their ways into one car bay close up)
            dropBack: 0.4,
            // The aisle behind the bays: aisleM behind their middles (the least that fits, from aisles), a bay turned into
            // from turnM along it; round a row's end roundM past the last bay; the way keeps marginM inside the area
            aisles: [3.6, 3.0, 2.5], turnM: 2.4, roundM: 2.8, marginM: 0.4,
            // A bay turned bayAngles degrees (the first that fits) toward the way along the aisle, so the turn into it is
            // an arc of bayTurnM radius at most (bayTurnLeastM at least) with bayStraightM straight after it into the bay:
            // turned square into a bay from the aisle in about a bike's length, a bike read as pivoting
            bayAngles: [30, 20], bayTurnM: 3.2, bayTurnLeastM: 2.2, bayStraightM: 1.4,
            // The last bayLastM into the bay (the turn in and the straight) at bayMs at most: under the physics' fallSpeed,
            // where the steer turns the handlebar and leans the bike no further than it holds up (faster, the bike leaned
            // past 20 degrees on the handlebar's steer, the pilot eased the steer off near fallSpeed and ran wide)
            bayLastM: 7, bayMs: 1.3,
            // and every bend tighter than walkK (1/m: under 3 m, where the handlebar turns the bike), a turn
            // round behind the line among them (at 1.75 m/s on its half circle the bike leaned 21 degrees and ran 1.5 m wide)
            walkK: 0.35,
            // A way's corner of more than filletDeg is an arc of filletM radius (filletLeastM at least: EndShot.fillet)
            filletDeg: 100, filletM: 4, filletLeastM: 2.2,
            // The way: read every stepM metres, its corners rounded by `smooth` passes
            stepM: 0.5, smooth: 3,
            // The ride's first blendS seconds ease the heading from the bike's own; the lean follows at leanRate, at
            // most leanMost
            blendS: 0.8, leanRate: 6, leanMost: 0.6,
            // The follow camera: joinS from the chase camera, its boom turned after the bike at turnRate (at most
            // turnMostDegS), hung from headM
            // over the bike, looking lookAheadM ahead at lookUpM over it; drawn in at boomIn, out at boomOut, clearM short
            // of a wall or the land, read where it is and where it will be foreseeS on
            // (the land under the follow camera and the crane read floorAheadS ahead of it too)
            floorAheadS: 0.3,
            joinS: 2.5, turnRate: 2.2, turnMostDegS: 50, headM: 1.2, lookUpM: 1.0, lookAheadM: 4, boomIn: 4, boomOut: 1.5, clearM: 0.6, foreseeS: 0.8,
            // The crane: from craneLeadS before the player parks, at craneMs on average and turning at craneTurnDegS
            // (craneLeastS to craneMostS); on a long way in from followMostS at the latest, so the shot follows no more
            // than about 25 s of access road (the rest of the ride runs fast while unseen: StopScene.WARP), and a crane
            // from far away at craneFarMs on average at the most (up to craneLongMostS); it rises over its first
            // craneRise and goes across from craneAcross on (cranePlace); up
            // by the least of `arcs` that clears the land, the walls and the houses on the way
            craneLeadS: 2.5, craneLeastS: 6, craneMostS: 14, craneMs: 5, craneTurnDegS: 25, followMostS: 22, craneFarMs: 22, craneLongMostS: 32, craneRise: 0.4, craneAcross: 0.25, arcs: [0, 2, 4, 7, 11, 16, 24, 35],
            // The composed view: hfov across; the bays' middle at groupY (picture height, -1 the foot) and sideX to one
            // side; the view at most yawMostDeg from the way the land opens; pitched pitchLeastDeg to pitchMostDeg; tried
            // at these distances back, heights over the bays and shifts across
            hfov: 60, groupY: -0.4, sideX: 0.38, yawMostDeg: 30, pitchLeastDeg: -16, pitchMostDeg: 4,
            distances: [12, 15, 19, 24, 30, 38], heights: [3, 4.5, 6.5, 9], shifts: [0, 5, -5, 10, -10],
            // The eye keeps eyeClearM over the land when composed; the card waits holdFirstS on the held view
            eyeClearM: 2, holdFirstS: 1,
            // Down a valley with no town in it the eye stands no further back than this: 95 m off at the Grimsel, for half a
            // kilometre of road in sight, the riders were 2 per cent of the picture's height
            emptyMostM: 40,
            // A crane that turns more than ringDeg goes round the group, ringM off it at the least, by either way round up to
            // ringMostDeg, ringSideM clear of the walls and the houses (roofs and balconies stand out past their walls). From
            // further off than ringFromM it goes straight
            ringDeg: 70, ringMostDeg: 250, ringM: 8, ringSideM: 1.6, ringSoonS: 6, ringFromM: 70,
            // A parked vehicle nearer the eye than this share of the way to the bays is kept out of the picture (carsNear)
            carNear: 0.6,
            // A view down a valley (the owner at the lookout over Airolo, 2026-11-28: "this view should be a bit higher
            // so we can see the town below"): where the land in the view falls valleyDropM or more under the bays within
            // valleyReachM, the eye stands at one of valleyHeights over the bays (the lowest that works), valleyDistances back,
            // looking through the longest lens of valleyHfovs that frames it
            // (further: from behind the bays it must see over the lookout's edge down to the town) and pitches down
            // (to valleyPitchLeastDeg) so the town in it (townLeast houses or more, townBelowM under the bays, within
            // townConeDeg of the view and townReachM, gathered round its busiest place within townM) stands at townY of
            // the picture (townX to the side away from the bikes, or where the bikes' framing turns it), in sight from the eye
            // (townSeen of its houses, the land read every 8 m), or the valley's floor; the skyline straight ahead stays
            // in the picture, no higher than skyMostY, with sky over it: looked straight down the hillside, the view lost
            // the sky and the far valley
            // where there is no town; the bikes stay in the lower part of the picture, their middle under groupMostY
            valleyDropM: 60, valleyReachM: 4000, valleyHeights: [6, 9, 13, 18, 25, 35], valleyDistances: [12, 15, 19, 24, 30, 38, 48, 60], valleyHfovs: [60, 72], valleyPitchLeastDeg: -30,
            townLeast: 5, townBelowM: 40, townConeDeg: 35, townReachM: 5000, townM: 400, townYs: [0.05, -0.15, -0.35, -0.5], townX: 0.2, skyMostY: 0.72, townSeen: 0.4, groupMostY: -0.15,
            // The horizon (the owner at the lookout, 2026-12-27: "make sure this scene also shows the horizon. go further
            // back?"): a view whose skyline, read at skyAt across the picture, stands at skyOpenY of the seen height on
            // average or lower goes before one without, after the town. The one line straight ahead let the hills at the
            // sides fill the picture to its bar. To hold the bikes, the town and the sky the eye may stand skyDistances back
            skyOpenY: 0.55, skyAt: [-0.7, -0.35, 0, 0.35, 0.7], skyDistances: [75, 95],
            // The road the leg came by (the owner at a pass's car park, 2026-12-02: "this view should move forward a little
            // so we can see more of the roads"): of every view that fits, the one that shows the most of the ride's last
            // roadBackM, read every roadStepM (EndShot.roadOf), each metre in the picture and in sight from the eye
            // counted, the metres past roadNearM less (by roadNearM / depth); in sight means the line to it clears the
            // land by fenceClearM over its first fenceM (a car park's fence or wall stands at its edge) and by
            // roadClearM after. Read for the road, a view down a valley may also stand roadDistances back (forward,
            // toward the edge), look through roadHfovs and hold its town or floor at roadTownYs (pitched down more);
            // the bikes stay at least bikeLeastY of the picture's height tall. A view shows the road or a town, or
            // the first that fits of the views tried before the road was read is taken, as it was
            // At most roadEyesMost eyes are read for the road (in the order they are tried), and of each way looked
            // only the roadViewsEach views with the most road in the picture: the shot is planned in the frame the
            // line is crossed
            roadDistances: [8, 10], roadHfovs: [84], roadTownYs: [0.2], roadFromM: 150,
            roadBackM: 6000, roadStepM: 30, roadNearM: 800, fenceM: 60, fenceClearM: 1.3, roadClearM: 0.3, bikeLeastY: 0.05, bikeGoodY: 0.085, roadEyesMost: 200, roadViewsEach: 6,
            // The road's own views (EndShot.roadViews): toward where most of the road lies roadBelowM or more under the
            // bays within roadReachM (read in roadBinDeg bins, roadViewLeastM of it at least), looked down on as a valley
            // is, with the road's middle there for its town
            roadBelowM: 20, roadReachM: 4000, roadBinDeg: 10, roadViewLeastM: 100,
            // The ride is planned at frameHz for at most mostS (leg 3 with the group kept up parks its last rider at 117 s)
            frameHz: 60, mostS: 150,
            // Ridden by the physics (rideByPhysics): a bike that stops more than snapM or snapDeg off its bay (or has not
            // stopped by mostS) is eased onto it over snapS, and counted (EndShot.snaps); the tight bends at walking pace
            // at bendMs2 across (LanePilot's bendMs2), its line closed over reachM at walking pace (a bay is short)
            snapM: 0.3, snapDeg: 6, snapS: 0.8, bendMs2: 3, reachM: 1.0,
            // a turn round behind the line (StopScene.TURN_M) is that much further on, braked for at turnBrakeMs2; a bike
            // parked beside the last bayClearM of a rider's way is not in its way (bays are side by side)
            turnBrakeMs2: 4, bayClearM: 4
        }));
    }

    // A stop's composed view set by hand, by stop id: {x, z, upM, bearing, pitch, hfov} (bearing degrees from north,
    // clockwise; pitch degrees, down negative), as StopScene.HOLDS. A stop's own data may carry one as `shot`
    static get SHOTS() {
        return Object.freeze({
            // From the way in, along the yard: the bikes, and the house with the blue shutters over them. The view the search
            // took looked over a neighbour's roof, and the camera came down through it
            'gotthard-north-start': Object.freeze({ x: 632.4, z: -495.2, upM: 2.1, bearing: 252, pitch: 0, hfov: 62 }),
            // From the yard: the bikes before the timber house, and the village past them. In the rain nothing far off is there
            // to show, and the search looked over the house's roof from behind with the bikes as specks
            'innertkirchen-guttannen-end': Object.freeze({ x: -22808, z: -2348.5, upM: 3.2, bearing: 256, pitch: -4, hfov: 60 }),
            // From the road's far side: the whole yard, the inn and the hill, near enough for the fog that hides the valley. The
            // search looked down the valley into the cloud from 90 m back, or round a neighbour's house
            'grindelwald-scheidegg-end': Object.freeze({ x: -37235.4, z: -2395.4, upM: 5.8, bearing: 135, pitch: -7, hfov: 70 }),
            // From the end of the yard's block wall: the hall's front and the bikes before it, clear of the net over the ring and its
            // poles, which cut the view from the road's corner and from the yard's far side
            'disentis-bunker-end': Object.freeze({ x: 19403, z: 422, upM: 3.8, bearing: 80, pitch: -7, hfov: 72 })
        });
    }

    // How far before a stop's turn-in the game takes over a bike at `speed` m/s
    static handoverM(speed) {
        const T = EndShot.TUNING;
        return Math.max(T.handLeastM, Math.min(T.handMostM, (speed * speed - T.handMs * T.handMs) / (2 * T.handMs2)));
    }

    // The ease of a blend, 0 to 1: its first and second derivatives are 0 at both ends
    static ease(u) {
        const x = Math.max(0, Math.min(1, u));
        return x * x * x * (x * (6 * x - 15) + 10);
    }

    static turn(a, b) {
        let d = (b - a) % (2 * Math.PI);
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        return d;
    }

    static inside(ring, x, z) {
        let c = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const [xi, zi] = ring[i], [xj, zj] = ring[j];
            if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
        }
        return c;
    }

    // How far (x, z) is from the outline
    static edgeM(ring, x, z) {
        let best = Infinity;
        for (let i = 0; i + 1 < ring.length; i++) {
            const [ax, az] = ring[i], [bx, bz] = ring[i + 1];
            const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
            const u = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
            best = Math.min(best, Math.hypot(x - ax - dx * u, z - az - dz * u));
        }
        return best;
    }

    // A polyline [{x, z}] inside the outline by `margin` everywhere (read every half metre)
    static within(ring, pts, margin) {
        for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
            for (let k = 0; k <= n; k++) {
                const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
                if (!EndShot.inside(ring, x, z) || EndShot.edgeM(ring, x, z) < margin) return false;
            }
        }
        return true;
    }

    // Who comes in. `player` {s, speed}; `crew` [{s, speed}]; `stop` {s, keepLine}. True for each rider that kept up
    static keep(stop, player, crew) {
        const T = EndShot.TUNING;
        return crew.map((r) => {
            if (!Number.isFinite(r.s)) return false;
            const gap = player.s - r.s;
            if (gap >= 0) return gap <= Math.min(T.keepM, T.keepS * Math.max(T.keepLeastMs, r.speed || 0));
            // (ahead of the player: still short of the turn-in, or not far past it; a stop behind the line is ridden
            // back to by everyone)
            return -gap <= T.keepM && (stop.keepLine || r.s <= stop.s + T.aheadPastM);
        });
    }

    // The bays for n riders at a stop, and the way along the aisle into each. `toward` {x, z}: the way the view lies
    // (a unit vector) or null. Returns {bays: [{x, z, heading}] in the order they fill, approach(k, from) the points
    // from the entry `from` ({x, z}, the last of the stop's path outside the row) to bay k, entry (that point's index
    // in stop.path), aisle (m), facing (+1 the slots' own heading, -1 turned round), fallback (no aisle fitted)}.
    // The bays are the stop's slots (manifest.stops[].slots): the start of the next leg parks its riders in the same
    // `must`: a slot (its index in stop.slots) the row of bays holds where it is in the row: the bay the player parks in,
    // the one the next leg rides straight out of (LegStart.endPlan)
    // Places found on the ground of the stop, one for each bike, with its way in (tools/world/parking.mjs), as `bays`
    // gives a row: the first n, the furthest in first, `must` among them
    static places(stop, n, must = -1) {
        const slots = stop.slots, count = Math.max(1, Math.min(n, slots.length)), chosen = slots.slice(0, count);
        if (must >= count) chosen[count - 1] = slots[must];
        // (from the road beside it each way starts on the lane its own leg comes by, whichever leg the path is of)
        const first = stop.access === 'direct' && slots[0].way[0], last = first || (stop.path && stop.path[stop.wayFrom || 0]), out = last ? { x: last[0], z: last[1] } : { x: stop.x, z: stop.z };
        return {
            bays: chosen.map(({ x, z, heading, bay }) => ({ x, z, heading, ...(bay ? { bay } : {}) })),
            approach: (k, from = out) => [from, ...chosen[k].way.map(([x, z]) => ({ x, z }))],
            entry: stop.wayFrom || 0, aisle: 0, facing: 1, fallback: false
        };
    }

    static bays(stop, n, toward = null, must = -1) {
        const T = EndShot.TUNING;
        const slots = stop.slots;
        if (slots[0].way) return EndShot.places(stop, n, must);
        const h = slots[0].heading, nx = Math.sin(h), nz = Math.cos(h), ax = Math.cos(h), az = -Math.sin(h);
        const o = slots[0];
        const u = p => (p.x - o.x) * ax + (p.z - o.z) * az, v = p => (p.x - o.x) * nx + (p.z - o.z) * nz;
        const at = (uu, vv) => ({ x: o.x + uu * ax + vv * nx, z: o.z + uu * az + vv * nz });
        // (the row of slot 0, the middle of the area's long axis: tools/world/stops.mjs slotsIn)
        const row = slots.filter(s => Math.abs(v(s)) < 0.5).sort((a, b) => u(a) - u(b));
        const count = Math.max(1, Math.min(n, row.length));
        let first = 0, cost = Infinity;
        const held = must >= 0 ? row.indexOf(slots[must]) : -1;
        for (let i = 0; i + count <= row.length; i++) {
            if (held >= 0 && (held < i || held >= i + count)) continue;
            const mid = Math.abs((u(row[i]) + u(row[i + count - 1])) / 2);
            if (mid < cost - 1e-9) { cost = mid; first = i; }
        }
        const chosen = row.slice(first, first + count);
        const us = chosen.map(u), lo = Math.min(...us), hi = Math.max(...us), mid = (lo + hi) / 2;
        const path = stop.path.map(([x, z]) => ({ x, z }));
        const ring = stop.ring;
        const prefer = toward ? (toward.x * nx + toward.z * nz >= 0 ? 1 : -1) : 1;
        for (const f of [prefer, -prefer]) {
            for (const aisle of T.aisles) {
                const va = -f * aisle;
                // The entry: the last point of the path outside the box of the bays and the aisle
                const box = p => u(p) > lo - 1.5 && u(p) < hi + 1.5 && v(p) > Math.min(0, va) - 1 && v(p) < Math.max(0, va) + 1;
                let entry = path.length - 1;
                while (entry > 0 && box(path[entry])) entry--;
                const e = path[entry];
                if (box(e)) continue;
                // Onto the aisle: straight across from the aisle's own side or past the row's ends, else round an end
                const pu = u(e), pv = v(e);
                const lead = [];
                let uin;
                const past = pu < lo - 1.2 || pu > hi + 1.2;
                if (Math.sign(pv) === -f || Math.abs(pv) < 0.01 || past) {
                    uin = Math.max(lo - T.roundM, Math.min(hi + T.roundM, pu));
                } else {
                    uin = pu >= mid ? hi + T.roundM : lo - T.roundM;
                    lead.push(at(uin, pv));
                }
                lead.push(at(uin, va));
                const order = chosen.map((s, k) => k).sort((a, b) => Math.abs(us[b] - uin) - Math.abs(us[a] - uin) || us[a] - us[b]);
                // (a bay turned toward the way along the aisle: the turn into it is 90 degrees less the angle, on an arc of
                // radius bayTurnM at most, as a rider swings in; a bay with no room for that is square to the row)
                const tilt = chosen.map((s, k) => {
                    const uk = us[k], d = uk >= uin ? 1 : -1;
                    for (const deg of T.bayAngles) {
                        const a = (deg * Math.PI) / 180, half = Math.tan((Math.PI / 2 - a) / 2);
                        const au = uk - d * aisle * Math.tan(a), back = aisle / Math.cos(a);
                        const r = Math.min(T.bayTurnM, (back - T.bayStraightM) / half, ((au - uin) * d) / half);
                        if (r >= T.bayTurnLeastM) return { a, d, r, au };
                    }
                    return null;
                });
                const approach = (k, from = e) => {
                    const uk = us[k], d = uk >= uin ? 1 : -1, pts = [from, ...lead], w = tilt[k];
                    if (w) {
                        // (along the aisle to the arc, round it onto the bay's line, straight in)
                        const th = Math.PI / 2 - w.a, l = w.r * Math.tan(th / 2), u1 = w.au - d * l;
                        pts.push(at(u1, va));
                        for (let j = 1; j <= 6; j++) {
                            const q = (th * j) / 6;
                            pts.push(at(u1 + d * w.r * Math.sin(q), va + f * w.r * (1 - Math.cos(q))));
                        }
                        pts.push(at(uk, 0));
                        return pts;
                    }
                    if (Math.abs(uk - uin) > T.turnM) pts.push(at(uk - d * T.turnM, va));
                    pts.push(at(uk, va), at(uk, 0));
                    return pts;
                };
                // (inside the area from where the way meets the aisle or goes round the row's end: the entry itself may be on the
                // road)
                if (!chosen.every((s, k) => EndShot.within(ring, approach(k).slice(1), T.marginM))) continue;
                const heading = f > 0 ? h : h + Math.PI;
                return {
                    bays: order.map((k) => {
                        const w = tilt[k];
                        if (!w) return { x: chosen[k].x, z: chosen[k].z, heading: Math.atan2(Math.sin(heading), Math.cos(heading)) };
                        const bu = w.d * Math.sin(w.a), bv = f * Math.cos(w.a);
                        return { x: chosen[k].x, z: chosen[k].z, heading: Math.atan2(bu * ax + bv * nx, bu * az + bv * nz) };
                    }),
                    approach: (k, from = e) => approach(order[k], from),
                    entry, aisle, facing: f, fallback: false
                };
            }
        }
        // No aisle fits: in along the stop's path, then into each bay from behind it (the slots' own heading)
        return {
            bays: chosen.map(s => ({ x: s.x, z: s.z, heading: s.heading })),
            approach: (k, from = path[path.length - 1]) => [from, { x: chosen[k].x - nx * 3, z: chosen[k].z - nz * 3 }, { x: chosen[k].x, z: chosen[k].z }],
            entry: path.length - 1, aisle: 0, facing: 1, fallback: true
        };
    }

    // The ride from fromS to the stop's turn-in on the right half of the road (from `from`, the rider's own place, the
    // half joined joinM on), turned round turnM past where it is for a stop behind it (or at `turnAt`, where the group
    // turns round together, so every rider turns in the same place and follows the one ahead): [{x, z, y, s}] (y the road's
    // own height, s its place on the ride)
    static roadPart(stop, route, fromS, from, joinM = 14, turnM = 12, turnAt = null) {
        const pts = [];
        const p = {};
        // (the ride read at s; past its end, straight on along its last heading: a stage's ride ends at its line, and a
        // rider turns round on the road past it)
        const end = Number.isFinite(route.length) ? route.length : Infinity;
        const on = (s) => {
            route.sample(Math.max(0, Math.min(end, s)), p);
            const over = Math.max(0, s - end);
            if (over > 0) { p.x += Math.sin(p.heading) * over; p.z += Math.cos(p.heading) * over; }
            return p;
        };
        if (from) { on(fromS); pts.push({ x: from.x, z: from.z, y: p.y, s: fromS }); }
        const join = from ? joinM : 0;
        const w0 = p.width / 4;
        // (from the bike's own place and heading over to its lane, along the road's bend: one straight line over the join
        // cut the bend with a corner of up to 12 degrees at each end, and the bike threw itself over and back at both)
        const over = (to) => {
            const run = Math.min(join, to - fromS);
            if (!(run > 2)) return;
            on(fromS);
            const d0 = (from.x - p.x) * Math.cos(p.heading) - (from.z - p.z) * Math.sin(p.heading);
            const slope = Number.isFinite(from.yaw) ? Math.max(-0.2, Math.min(0.2, Math.tan(Math.max(-1, Math.min(1, EndShot.turn(p.heading, from.yaw)))))) : 0;
            for (let d = 2; d < run - 1; d += 2) {
                const u = d / run, e = u * u * (3 - 2 * u);
                pts.push(at(fromS + d, d0 + (-w0 - d0) * e + slope * run * u * (1 - u) * (1 - u)));
            }
        };
        const at = (s, lane) => { on(s); return { x: p.x + lane * Math.cos(p.heading), z: p.z - lane * Math.sin(p.heading), y: p.y, s }; };
        if (fromS > stop.s + 1) {
            on(fromS);
            const w = p.width / 4, turn = Number.isFinite(turnAt) ? Math.max(turnAt, fromS + 1) : fromS + turnM;
            if (from) over(fromS + Math.min(join, turnM / 2));
            for (let s = fromS + Math.min(join, turnM / 2); s < turn; s += 2) pts.push(at(s, -w));
            for (let k = 0; k <= 8; k++) {
                const a = (Math.PI * k) / 8;
                on(turn);
                const lane = -w * Math.cos(a), ahead = w * Math.sin(a);
                pts.push({ x: p.x + lane * Math.cos(p.heading) + ahead * Math.sin(p.heading), z: p.z - lane * Math.sin(p.heading) + ahead * Math.cos(p.heading), y: p.y, s: turn });
            }
            for (let s = turn; s > stop.s; s -= 2) pts.push(at(s, w));
        } else {
            if (from) over(stop.s);
            for (let s = fromS + join; s < stop.s; s += 2) { on(s); pts.push(at(s, -p.width / 4)); }
        }
        return pts;
    }

    // A rider's way in with the parts that leave the asphalt led round on it. A stop beside the road has a path of one
    // straight line from the turn-in to its bays, and at the lookout over Airolo that crossed two verges (the owner,
    // 2026-12-28: "it goes across verges etc. follow the road around"). `paved(x, z, room)`: whether the place lies on a
    // road or the stop's area, at least `room` metres in from its edge; `clear(a, b)`: no wall between. From WAY.backM
    // before the first step off the asphalt to the first place back on it for good, the shortest way on a grid of 1 m,
    // the middle of the asphalt before its edges and the rider's own lane before the other (`oncoming(x, z)`), then drawn
    // smooth. The points as they were where there is none
    static pavedWay(pts, paved, clear, oncoming = null) {
        const W = EndShot.WAY;
        const off = (a, b) => {
            const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5));
            for (let k = 0; k <= n; k++) if (!paved(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, 0)) return true;
            return false;
        };
        // (each part off it on its own, so a long way in is not searched from end to end for a verge at each; two parts
        // with less than WAY.apartM of asphalt between them as one)
        const parts = [];
        for (let i = 0, since = Infinity; i + 1 < pts.length; i++) {
            if (off(pts[i], pts[i + 1])) {
                if (parts.length && since < W.apartM) parts[parts.length - 1][1] = i + 1; else parts.push([i, i + 1]);
                since = 0;
            } else since += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
        }
        for (const [first, last] of parts.reverse()) pts = EndShot.ledRound(pts, first, last, paved, clear, oncoming);
        return parts.length ? EndShot.shortened(pts, paved, clear) : pts;
    }

    // A way led round without its detours: where the stop's path goes into a street that no asphalt joins to the lot, the
    // way found came back out of it and went on along the road it had left (at Lauterbrunnen the owner saw the bike turn
    // down the wrong street, 2026-12-31). From each point, the furthest one ahead that is reached straight on along the
    // asphalt and saves more than WAY.detourM. Straight on: the rider's way before, across and after is one direction, so
    // a turn round in the road stays one
    static shortened(pts, paved, clear) {
        const W = EndShot.WAY, m = [0];
        for (let i = 1; i < pts.length; i++) m.push(m[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
        const along = (a, b, c, d) => (b.x - a.x) * (d.x - c.x) + (b.z - a.z) * (d.z - c.z) >= W.straightOn * Math.hypot(b.x - a.x, b.z - a.z) * Math.hypot(d.x - c.x, d.z - c.z);
        const out = [];
        for (let i = 0; i < pts.length; i++) {
            out.push(pts[i]);
            for (let j = pts.length - 2; i > 0 && j > i + 1; j--) {
                const a = pts[i], b = pts[j], l = Math.hypot(b.x - a.x, b.z - a.z);
                if (l < 1 || l > W.acrossM || m[j] - m[i] - l < W.detourM) continue;
                if (!along(pts[i - 1], a, a, b) || !along(a, b, b, pts[j + 1])) continue;
                const n = Math.ceil(l / 0.5);
                let on = true;
                for (let k = 0; on && k <= n; k++) on = paved(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n, W.leastM);
                if (!on || !clear(a, b)) continue;
                i = j - 1;
                break;
            }
        }
        return out;
    }

    // One part of a way, from point `first` to point `last`, led round on the asphalt (pavedWay)
    static ledRound(pts, first, last, paved, clear, oncoming) {
        const W = EndShot.WAY, key = (i, j) => (i + 4096) * 8192 + j + 4096;
        // (a rider who is off the road as the scene starts comes back by the first of its points on it)
        while (first >= 0 && first < last && !paved(pts[first].x, pts[first].z, 0)) first++;
        while (last > 0 && last + 1 < pts.length && !paved(pts[last].x, pts[last].z, 0)) last++;
        if (first < 0 || first >= last || !paved(pts[last].x, pts[last].z, 0)) return pts;
        for (let back = 0; first > 0 && back < W.backM;) { back += Math.hypot(pts[first].x - pts[first - 1].x, pts[first].z - pts[first - 1].z); first--; }
        const from = pts[first], to = pts[last], ox = Math.round(from.x), oz = Math.round(from.z);
        const place = (i, j) => ({ x: ox + i, z: oz + j });
        // (the places of one grid of whole metres, whichever rider asks: a ride's place is dear to look up, and one asked
        // for every rider all round every place was most of a second in one frame)
        const on = (i, j) => paved(ox + i, oz + j, 0), all = (i, j, about) => about.every(([a, b]) => on(i + a, j + b));
        const cost = new Map(), costOf = (i, j) => {
            const k = key(i, j);
            if (!cost.has(k)) { const { x, z } = place(i, j); cost.set(k, !on(i, j) || !all(i, j, EndShot.NEXT_TO) ? W.verge : (all(i, j, EndShot.ROUND) ? 1 : W.edge) * (oncoming && oncoming(x, z) ? W.other : 1)); }
            return cost.get(k);
        };
        const gi = Math.round(to.x) - ox, gj = Math.round(to.z) - oz, shut = new Set();
        // (a wall is looked for only on the way found; one that stands in it shuts that step, and the search runs again)
        for (let again = 0; again < W.tries; again++) {
            const best = new Map([[key(0, 0), 0]]), came = new Map(), done = new Set(), heap = [[0, 0, 0]];
            const push = (e) => { let n = heap.push(e) - 1; while (n > 0) { const up = (n - 1) >> 1; if (heap[up][0] <= heap[n][0]) break; [heap[up], heap[n]] = [heap[n], heap[up]]; n = up; } };
            const pop = () => {
                const top = heap[0], end = heap.pop();
                if (heap.length) { heap[0] = end; for (let n = 0; ;) { let c = 2 * n + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[n][0] <= heap[c][0]) break; [heap[c], heap[n]] = [heap[n], heap[c]]; n = c; } }
                return top;
            };
            let found = false;
            while (heap.length && done.size < W.most) {
                const [, i, j] = pop(), k = key(i, j);
                if (done.has(k)) continue;
                done.add(k);
                if (i === gi && j === gj) { found = true; break; }
                for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
                    const a = i + di, b = j + dj, n = key(a, b), goal = a === gi && b === gj;
                    if ((!di && !dj) || done.has(n)) continue;
                    const c = goal ? 1 : costOf(a, b);
                    if (shut.has(`${k}:${n}`)) continue;
                    const d = best.get(k) + Math.hypot(di, dj) * c;
                    if (d < (best.get(n) ?? Infinity)) { best.set(n, d); came.set(n, [i, j]); push([d + Math.hypot(gi - a, gj - b), a, b]); }
                }
            }
            if (!found) return pts;
            const cells = [[gi, gj]];
            while (came.has(key(...cells[0])) && (cells[0][0] || cells[0][1])) cells.unshift(came.get(key(...cells[0])));
            const wall = cells.findIndex((c, n) => n > 0 && !clear({ ...place(...cells[n - 1]), s: to.s }, { ...place(...c), s: to.s }));
            if (wall > 0) { shut.add(`${key(...cells[wall - 1])}:${key(...cells[wall])}`); continue; }
            // Pulled straight as a band is, each point only to where it has the room it had
            const way = cells.map(c => place(...c));
            way[0] = { x: from.x, z: from.z };
            way[way.length - 1] = { x: to.x, z: to.z };
            // (the points of the road before it hold the way the rider comes on: the first ones lie on along it)
            for (let pass = 0; pass < W.passes; pass++) for (let n = 1; n + 1 < way.length; n++) {
                const x = (way[n - 1].x + way[n + 1].x) / 2, z = (way[n - 1].z + way[n + 1].z) / 2;
                if (oncoming && oncoming(x, z) && !oncoming(way[n].x, way[n].z)) continue;
                if (paved(x, z, W.roomM) || (!paved(way[n].x, way[n].z, W.roomM) && paved(x, z, W.leastM))) { way[n].x = x; way[n].z = z; }
            }
            const out = way.filter((p, n) => n === 0 || n === way.length - 1 || n % 3 === 0).map(p => ({ ...p, s: to.s, y: 0 }));
            return [...pts.slice(0, first), { ...from }, ...out.slice(1, -1), ...pts.slice(last)];
        }
        return pts;
    }

    // pavedWay: how far back on the road it starts (m); the asphalt between two parts led round apart (m); the room from
    // the asphalt's edge a way must have and the room it keeps where there is some (m); what a metre nearer the edge
    // than that costs, one in the oncoming lane, and one off the asphalt (a strip of verge between a lane and a lot
    // that no asphalt joins is crossed at its narrowest); the walls it goes round, the places it looks at, and the
    // passes that draw it smooth; and what a way must save to be cut short, over how long a straight step at the most (m),
    // and how nearly one way the rider's course before, on and after it is (a cosine)
    static get NEXT_TO() { return EndShot.nextTo || (EndShot.nextTo = [[1, 0], [-1, 0], [0, 1], [0, -1]]); }
    static get ROUND() { return EndShot.roundTo || (EndShot.roundTo = [[2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [1, -1], [-1, 1], [-1, -1]]); }
    static get WAY() { return { backM: 4, apartM: 25, leastM: 0.5, roomM: 1.6, edge: 3, other: 5, verge: 40, tries: 60, most: 20000, passes: 160, detourM: 25, acrossM: 30, straightOn: 0.7 }; }

    // A polyline [{x, z, s}] with each corner that turns more than filletDeg replaced by an arc of filletM radius (less
    // where the legs either side are short, not under filletLeastM): a rider back down the road to a stop whose way
    // off it turns back on itself (the Tremola's: 120 degrees) turned it on a radius of a metre in smoothWay, and the
    // physics ran 14 m off its way
    static fillet(pts, deg = EndShot.TUNING.filletDeg, R = EndShot.TUNING.filletM, least = EndShot.TUNING.filletLeastM) {
        const out = pts.slice();
        const dir = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
        const along = (from, step, metres) => {
            // (the point `metres` along the polyline from out[from], toward step -1 or +1, and the index past it)
            let i = from, left = metres;
            while (i + step >= 0 && i + step < out.length) {
                const a = out[i], b = out[i + step], d = Math.hypot(b.x - a.x, b.z - a.z);
                if (d >= left) { const u = d > 0 ? left / d : 0; return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, s: a.s + (b.s - a.s) * u, i: i + step }; }
                left -= d;
                i += step;
            }
            return null;
        };
        // (how long the leg from out[from] toward step runs straight: on, while each piece keeps within 20 degrees of
        // the first; the arc is laid on the legs as straight lines)
        const room = (from, step) => {
            let m = 0;
            const h = dir(out[from], out[from + step]);
            for (let i = from; i + step >= 0 && i + step < out.length; i += step) {
                const d = Math.hypot(out[i + step].x - out[i].x, out[i + step].z - out[i].z);
                if (d > 1e-3 && Math.abs(EndShot.turn(h, dir(out[i], out[i + step]))) > Math.PI / 9) break;
                m += d;
            }
            return m;
        };
        for (let i = 1; i + 1 < out.length; i++) {
            const a = out[i - 1], b = out[i], c = out[i + 1];
            if (Math.hypot(b.x - a.x, b.z - a.z) < 1e-3 || Math.hypot(c.x - b.x, c.z - b.z) < 1e-3) continue;
            const h0 = dir(a, b), turn = EndShot.turn(h0, dir(b, c));
            if (Math.abs(turn) <= (deg * Math.PI) / 180) continue;
            const half = Math.tan(Math.abs(turn) / 2);
            // (the legs either side, read straight from the corner)
            const r = Math.min(R, (room(i, -1) * 0.9) / half, (room(i, 1) * 0.9) / half);
            if (r < least) continue;
            const l = r * half, p = along(i, -1, l), q = along(i, 1, l);
            if (!p || !q) continue;
            const arc = [];
            const n = Math.max(4, Math.ceil(Math.abs(turn) / (Math.PI / 12)));
            // (round from p, heading h0, turning `turn` over the arc's length)
            // (the centre to the side the heading turns toward: (cos h, -sin h) is the right of a heading h)
            const side = Math.sign(turn), cx = p.x + side * Math.cos(h0) * r, cz = p.z - side * Math.sin(h0) * r;
            for (let k = 0; k <= n; k++) {
                const h = h0 + (turn * k) / n;
                arc.push({ x: cx - side * Math.cos(h) * r, z: cz + side * Math.sin(h) * r, s: p.s + ((q.s - p.s) * k) / n, y: b.y });
            }
            out.splice(p.i + 1, q.i - p.i - 1, ...arc);
            i = p.i + arc.length;
        }
        return out;
    }

    // A polyline's corners rounded by `passes` of corner cutting (its ends kept), read every `step` metres:
    // {x, z, y, s, h (heading), k (bend, 1/m), m} arrays and the length (y and s as its points carry them, else NaN)
    static smoothWay(raw, passes = EndShot.TUNING.smooth, step = EndShot.TUNING.stepM) {
        const mix = (a, b, u) => ({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, y: a.y + (b.y - a.y) * u, s: a.s + (b.s - a.s) * u });
        let pts = [];
        for (const q of raw) if (!pts.length || Math.hypot(q.x - pts[pts.length - 1].x, q.z - pts[pts.length - 1].z) > 0.05) pts.push(q);
        for (let k = 0; k < passes && pts.length > 2; k++) {
            const out = [pts[0]];
            for (let i = 0; i + 1 < pts.length; i++) {
                const a = pts[i], b = pts[i + 1];
                if (i > 0) out.push(mix(a, b, 0.25));
                if (i + 2 < pts.length) out.push(mix(a, b, 0.75));
            }
            out.push(pts[pts.length - 1]);
            pts = out;
        }
        // (read every step metres along it)
        const cum = [0];
        for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
        const length = cum[cum.length - 1];
        const n = Math.max(2, Math.ceil(length / step) + 1);
        const x = new Float64Array(n), z = new Float64Array(n), y = new Float64Array(n), ss = new Float64Array(n), m = new Float64Array(n), hh = new Float64Array(n), k = new Float64Array(n);
        let j = 0;
        for (let i = 0; i < n; i++) {
            const at = Math.min(length, (i * length) / (n - 1));
            while (j + 2 < cum.length && cum[j + 1] < at) j++;
            const span = cum[j + 1] - cum[j], u = span > 0 ? (at - cum[j]) / span : 0;
            const a = pts[j], b = pts[Math.min(pts.length - 1, j + 1)];
            x[i] = a.x + (b.x - a.x) * u;
            z[i] = a.z + (b.z - a.z) * u;
            y[i] = a.y + (b.y - a.y) * u;
            ss[i] = a.s + (b.s - a.s) * u;
            m[i] = at;
        }
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
            hh[i] = Math.atan2(x[b] - x[a], z[b] - z[a]);
        }
        // (the bend over 1.5 m either side)
        const span = Math.max(1, Math.round(1.5 / (length / (n - 1) || step)));
        for (let i = 0; i < n; i++) {
            const a = Math.max(0, i - span), b = Math.min(n - 1, i + span);
            k[i] = b > a ? EndShot.turn(hh[a], hh[b]) / Math.max(1e-6, m[b] - m[a]) : 0;
        }
        return { x, z, y, s: ss, h: hh, k, m, n, length };
    }

    // How far along a way from m (within `look` metres) it first comes within `clear` of (x, z), or null
    static reach(way, m, look, x, z, clear) {
        const d = way.length / (way.n - 1 || 1);
        const i0 = Math.max(0, Math.floor(m / d)), i1 = Math.min(way.n - 1, Math.ceil((m + look) / d));
        for (let i = i0; i <= i1; i++) {
            if (Math.hypot(way.x[i] - x, way.z[i] - z) < clear) return Math.max(0, i * d - m);
        }
        return null;
    }

    // How far along a way from m (within `look` metres) a bike on it would first touch one that stands at (x, z, heading
    // h), or null: both as they are long and wide with parkedRoomM between them, not a ring round the parked one. Bays
    // lie under a metre apart, and riders with room to pass waited behind a parked bike for good
    static touch(way, m, look, x, z, h) {
        const T = EndShot.TUNING, d = way.length / (way.n - 1 || 1), [L, W] = T.bikeHalfM, room = T.parkedRoomM, far = 2 * Math.hypot(L, W) + room;
        // (not over the last bayClearM: the bays lie side by side, and the bike in the next one is not in its way)
        const i0 = Math.max(0, Math.floor(m / d)), i1 = Math.min(way.n - 1, Math.ceil(Math.min(m + look, way.length - T.bayClearM) / d));
        for (let i = i0; i <= i1; i++) {
            const dx = way.x[i] - x, dz = way.z[i] - z;
            if (Math.hypot(dx, dz) >= far) continue;
            const turn = way.h[i] - h, c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
            const long = L + L * c + W * s + room, wide = W + L * s + W * c + room;
            const apart = (a, by) => Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) >= by;
            if (apart(h, long) || apart(h + Math.PI / 2, wide) || apart(way.h[i], long) || apart(way.h[i] + Math.PI / 2, wide)) continue;
            return Math.max(0, i * d - m);
        }
        return null;
    }

    // How far along a way another bike is in it, or null: one that is parked where it would be touched, one that rides
    // where it comes within followClearM
    static ahead(way, m, look, x, z, h, parked) {
        return parked ? EndShot.touch(way, m, look, x, z, h) : EndShot.reach(way, m, look, x, z, EndShot.TUNING.followClearM);
    }

    // Where each rider's way comes onto that of a rider before it (they left the road apart, and turn into one car bay
    // from two sides): [{k the other, m along this way, at along the other's}] for each of the `state`'s riders
    static joins(state) {
        const T = EndShot.TUNING, clear = T.followClearM * T.followClearM;
        state.forEach((st, i) => {
            st.joins = [];
            const a = st.way, da = a.length / (a.n - 1 || 1), each = Math.max(1, Math.round(0.5 / da));
            if (st.parked) return;
            for (let k = 0; k < i; k++) {
                if (state[k].parked) continue;
                const b = state[k].way, db = b.length / (b.n - 1 || 1), step = Math.max(1, Math.round(0.5 / db));
                let on = true;
                for (let p = 0; p < a.n && p * da < a.length - T.bayClearM; p += each) {
                    let near = -1, least = clear;
                    for (let q = 0; q < b.n; q += step) {
                        const dx = a.x[p] - b.x[q], dz = a.z[p] - b.z[q], d = dx * dx + dz * dz;
                        if (d < least) { least = d; near = q; }
                    }
                    if (near >= 0 && !on) st.joins.push({ k, m: p * da, at: near * db });
                    on = near >= 0;
                }
            }
        });
    }

    // The pace at which rider i, m along its way, gives way where its way joins that of a rider before it who has not
    // yet gone by: it stops joinGapM short. (Followed only once it was on the way ahead, the one before came in from the
    // side as this one rode past, and the two touched)
    static giveWay(state, i, m) {
        const T = EndShot.TUNING;
        let top = Infinity;
        for (const j of state[i].joins) {
            const o = state[j.k];
            if (m >= j.m || o.parked || o.m > j.at + T.joinGapM) continue;
            top = Math.min(top, Math.sqrt(2 * T.followMs2 * Math.max(0, j.m - m - T.joinGapM)));
        }
        return top;
    }

    // The way at m metres: {x, z, y, s, h, k}
    static wayAt(way, at, out = {}) {
        const n = way.n, d = way.length / (n - 1 || 1);
        const f = Math.max(0, Math.min(n - 1, d > 0 ? at / d : 0));
        const i = Math.min(n - 2, Math.floor(f)), u = f - i;
        out.x = way.x[i] + (way.x[i + 1] - way.x[i]) * u;
        out.z = way.z[i] + (way.z[i + 1] - way.z[i]) * u;
        out.y = way.y[i] + (way.y[i + 1] - way.y[i]) * u;
        out.s = way.s[i] + (way.s[i + 1] - way.s[i]) * u;
        out.h = way.h[i] + EndShot.turn(way.h[i], way.h[i + 1]) * u;
        out.k = way.k[i] + (way.k[i + 1] - way.k[i]) * u;
        return out;
    }

    // The most speed at each point of a way: the bend's (latMs2 across), `calm` over its last calmLastM, and braking at
    // `brake` for what follows, to a stop at its end
    static caps(way, brake, calm = Infinity) {
        const T = EndShot.TUNING, n = way.n, cap = new Float64Array(n);
        for (let i = 0; i < n; i++) {
            cap[i] = Math.max(T.leastMs, Math.sqrt(T.latMs2 / Math.max(1e-4, Math.abs(way.k[i]))));
            if (way.length - way.m[i] <= T.calmLastM) cap[i] = Math.min(cap[i], calm);
            if (way.length - way.m[i] <= T.bayLastM || Math.abs(way.k[i]) >= T.walkK) cap[i] = Math.min(cap[i], T.bayMs);
        }
        cap[n - 1] = 0;
        for (let i = n - 2; i >= 0; i--) cap[i] = Math.min(cap[i], Math.sqrt(cap[i + 1] * cap[i + 1] + 2 * brake * (way.m[i + 1] - way.m[i])));
        return cap;
    }

    // A track's numbers a frame: x, z, heading, speed, lean, m (along the way), the handlebar shown, a foot down (1)
    static get STRIDE() { return 8; }

    // The ride in of every rider at once: riders [{way, v0, cruise, h0, lean0, parked, who, leanRate, bar, throttle}] in
    // the order they arrive (the first leads). Returns {hz, frames, tracks: [Float32Array of frames x STRIDE], parkedAt:
    // [s], snaps, trips}. Each bike is ridden by the physics (LanePilot on a Vehicle) where it is loaded, else drawn on
    // the plan
    static ride(riders, physics = null) {
        if (!EndShot.physicsReady) return EndShot.rideByPlan(riders);
        // (a ride the physics does not finish cleanly, a bike not parked by mostS or a fall, is drawn on the plan whole,
        // logged and counted: EndShot.fallbacks)
        const ride = EndShot.rideByPhysics(riders, physics);
        if (!ride.late && !ride.trips) return ride;
        const plan = EndShot.rideByPlan(riders);
        plan.fallback = { late: ride.late, trips: ride.trips };
        EndShot.fallbacks.push(plan.fallback);
        console.warn('EndShot: the physics did not finish the ride in; drawn on the plan', JSON.stringify(plan.fallback));
        return plan;
    }

    // Whether a rider has stood HELD_S before a bike that is parked: that one never moves off, and the way was found
    // clear of it (tools/world/parking.mjs), so the rider rolls on past. It stood there until the ride's end before,
    // 150 s, at the bunker and at Innertkirchen, where the group had come in before the player. Asked once a frame
    static get HELD_S() { return 1.5; }
    static heldLong(st, v) {
        if (st.rolls) return true;
        const frame = st.track.length;
        if (v < 0.05 && st.heldAt === undefined) st.heldAt = frame;
        else if (v >= 0.05) st.heldAt = undefined;
        st.rolls = st.heldAt !== undefined && (frame - st.heldAt) / EndShot.STRIDE / 60 >= EndShot.HELD_S;
        return st.rolls;
    }

    // The pace a rider may ride at m along its way this frame: the way's bends and the bay (caps), toward its own pace,
    // and behind a bike that stands on its way ahead (read on the way, not by a cone: where the way turns sharp off the
    // road, a rider that has turned is beside the next one, not in front of it)
    static paceOf(state, i, v, m, dt, x, z) {
        const T = EndShot.TUNING, st = state[i], S = EndShot.STRIDE;
        const way = st.way, d = way.length / (way.n - 1 || 1), f = Math.max(0, Math.min(way.n - 1, m / d)), j = Math.min(way.n - 2, Math.floor(f));
        let top = st.cap[j] + (st.cap[j + 1] - st.cap[j]) * (f - j);
        if (dt > 0) top = Math.min(top, Math.max(v, 0) + T.gainMs2 * dt);
        if (v > st.r.cruise && dt > 0) top = Math.min(top, Math.max(st.r.cruise, v - T.brakeMs2 * dt));
        else top = Math.min(top, st.r.cruise);
        top = Math.min(top, EndShot.giveWay(state, i, m));
        const look = Math.max(8, (v * v) / (2 * T.followMs2) + T.followGapM + 2);
        for (let k = 0; k < i; k++) {
            const o = state[k], n = o.track.length;
            const ox = o.track[n - S], oz = o.track[n - S + 1], oh = o.track[n - S + 2];
            if (Math.abs(ox - x) > look + 3 || Math.abs(oz - z) > look + 3) continue;
            const ahead = EndShot.ahead(way, m, look, ox, oz, oh, o.parked);
            if (ahead === null) continue;
            const at = EndShot.wayAt(way, Math.min(way.length, m + ahead), {});
            const pace = o.parked ? 0 : Math.max(0, o.v * Math.cos(oh - at.h));
            // (a bike ridden is followed a second back and followLeastM, followGapM at the most: on the Schöllenen's
            // hairpins to Göschenen, 6 m behind at 3 m/s held each rider a little further back than the one ahead, and
            // the last three of the group kept up were not parked by mostS)
            if (o.parked && EndShot.heldLong(st, v)) continue;
            const gap = o.parked ? T.parkedGapM : Math.min(T.followGapM, T.followLeastM + pace * T.followGapS);
            top = Math.min(top, ahead < gap ? pace * Math.max(T.dropBack, ahead / gap) : pace + Math.sqrt(2 * T.followMs2 * (ahead - gap)));
        }
        return Math.max(0, top);
    }

    // Whether the scenes can ride the physics here: the Vehicle, the world's numbers and the pilot are loaded
    static get physicsReady() {
        return typeof Vehicle !== 'undefined' && typeof WorldPhysics !== 'undefined' && typeof LanePilot !== 'undefined';
    }

    // A scene's bike: a Vehicle with no drawing of this rider's character and model ({character, model}, either may be
    // missing, the first rider's then), at {x, y, z, heading} with its speed, lean, lean rate, handlebar and throttle, on
    // the scene's own ground (Vehicle.cine, which EndShot.ground fills), the hairpin assist off (it fights the pilot)
    static rig(who = {}, at, physics = null) {
        const character = who.character && typeof CHARACTERS !== 'undefined' && CHARACTERS.includes(who.character) ? who.character : null;
        const bike = new Vehicle(null, null, character, character ? who.model || null : null, { headless: true });
        bike.environment = { physics: physics || WorldPhysics };
        bike.assistLevel = 'off';
        bike.position.set(at.x, Number.isFinite(at.y) ? at.y : 0, at.z);
        bike.yawAngle = at.heading;
        bike.speed = Math.max(0, at.speed || 0);
        bike.leanAngle = Number.isFinite(at.lean) ? at.lean : 0;
        bike.leanVelocity = Number.isFinite(at.leanRate) ? at.leanRate : 0;
        bike.handlebarAngle = Number.isFinite(at.bar) ? at.bar : 0;
        bike.worldThrottle = Number.isFinite(at.throttle) ? at.throttle : 0;
        bike.cine = { y: () => NaN, grade: 0, trips: 0 };
        return bike;
    }

    // A way (smoothWay's) as the pilot's path, and the pilot on it. The path starts leadM behind the way's start along the
    // bike's own heading h0 (the way may start off the bike's heading: a rider that turns round behind the line), so the
    // bike is on its path from the first step; `pilot.leadM` is where the way starts along it
    static get LEAD_M() { return 4; }
    static pilotOn(way, h0 = NaN) {
        const h = Number.isFinite(h0) ? h0 : way.h[0], lead = EndShot.LEAD_M;
        const pts = [{ x: way.x[0] - Math.sin(h) * lead, z: way.z[0] - Math.cos(h) * lead }];
        for (let i = 0; i < way.n; i++) pts.push({ x: way.x[i], z: way.z[i] });
        const pilot = new LanePilot(LanePilot.polyline(pts));
        pilot.leadM = lead;
        pilot.reset(lead);
        return pilot;
    }

    // The scene's ground under a bike its pilot rides along `way`: the way's height where the bike is, and its grade along
    // the bike's heading. Returns how far along the way the bike is (m)
    static ground(bike, pilot, way) {
        const line = pilot.locate(bike);
        const m = Math.max(0, Math.min(way.length, pilot.t - pilot.leadM));
        const a = EndShot.wayAt(way, m, pilot.groundAt || (pilot.groundAt = {})), b = pilot.groundTo || (pilot.groundTo = {});
        const span = Math.min(1, way.length / 2);
        const y0 = EndShot.wayAt(way, Math.max(0, m - span), b).y, y1 = EndShot.wayAt(way, Math.min(way.length, m + span), b).y;
        const run = Math.min(way.length, m + span) - Math.max(0, m - span);
        bike.cine.grade = (run > 1e-6 ? (y1 - y0) / run : 0) * Math.cos(bike.yawAngle - a.h);
        // (after the step: the height where the bike went, along the line it was on)
        bike.cine.y = (x, z) => EndShot.wayAt(way, Math.max(0, Math.min(way.length, m + (x - line.x) * Math.sin(line.heading) + (z - line.z) * Math.cos(line.heading))), b).y;
        return m;
    }

    // Each ride drawn on the plan because the physics did not finish it, for the tests: {late, trips}
    static get fallbacks() { return EndShot.fallbackLog || (EndShot.fallbackLog = []); }

    // Each eased snap onto a bay, for the tests: {who, m, deg, late}
    static get snaps() { return EndShot.snapLog || (EndShot.snapLog = []); }
    static snapped(entry) {
        EndShot.snaps.push(entry);
        console.warn('EndShot: snapped onto its bay', JSON.stringify(entry));
    }

    // The ride in by the physics: each bike a Vehicle with no drawing (EndShot.rig) in the state it crossed the line in,
    // its autopilot (LanePilot) steering along its way at the pace paceOf gives, into its bay, where it stops with a foot
    // down. One that stops off its bay (snapM, snapDeg) or has not stopped by mostS is eased onto it over snapS, counted
    static rideByPhysics(riders, physics) {
        const T = EndShot.TUNING, dt = 1 / T.frameHz, order = { speed: 0, stopAt: 0, footDown: true, gain: T.gainMs2, bendMs2: T.bendMs2, reachM: T.reachM, calm: true }, controls = {};
        const state = riders.map((r) => {
            const way = r.way;
            const raw = EndShot.caps(way, 1e9);
            let brake = T.brakeMs2;
            for (let i = 1; i < way.n; i++) if (r.v0 > raw[i]) brake = Math.max(brake, (r.v0 * r.v0 - raw[i] * raw[i]) / (2 * Math.max(0.5, way.m[i])));
            const end = EndShot.wayAt(way, way.length, {});
            const st = { r, way, end, brake, cap: r.parked ? raw : EndShot.caps(way, brake * 1.02, T.calmMs), v: 0, m: 0, parked: !!r.parked, parkedAt: r.parked ? 0 : Infinity, track: [], snap: null };
            if (r.parked) {
                st.m = way.length;
                st.pose = { x: end.x, z: end.z, heading: end.h, speed: 0, lean: 0, bar: 0, foot: 1 };
                return st;
            }
            const start = EndShot.wayAt(way, 0, {});
            st.pilot = EndShot.pilotOn(way, Number.isFinite(r.h0) ? r.h0 : NaN);
            const h0 = Number.isFinite(r.h0) ? r.h0 : start.h;
            st.bike = EndShot.rig(r.who, { x: start.x, y: start.y, z: start.z, heading: h0, speed: r.v0, lean: r.lean0, leanRate: r.leanRate, bar: r.bar, throttle: r.throttle }, physics);
            st.v = st.bike.speed;
            st.pose = EndShot.poseOf(st.bike);
            return st;
        });
        const record = (st) => {
            const p = st.pose;
            st.track.push(p.x, p.z, p.heading, p.speed, p.lean, st.m, p.bar, p.foot);
        };
        state.forEach(record);
        EndShot.joins(state);
        const most = Math.ceil(T.mostS * T.frameHz), last = most + Math.ceil(T.snapS * T.frameHz) + 1;
        let frame;
        for (frame = 1; frame <= last; frame++) {
            const t = frame * dt;
            for (let i = 0; i < state.length; i++) {
                const st = state[i];
                if (st.snap) {
                    // (eased onto its bay, standing, foot down)
                    const u = Math.min(1, (t - st.snap.t) / T.snapS), e = EndShot.ease(u), a = st.snap.from;
                    st.pose = { x: a.x + (st.end.x - a.x) * e, z: a.z + (st.end.z - a.z) * e, heading: a.heading + EndShot.turn(a.heading, st.end.h) * e, speed: 0, lean: a.lean * (1 - e), bar: a.bar * (1 - e), foot: 1 };
                    if (u >= 1) {
                        st.snap = null;
                        const bike = st.bike;
                        if (bike) {
                            bike.position.x = st.end.x;
                            bike.position.z = st.end.z;
                            bike.yawAngle = st.end.h;
                            bike.leanAngle = bike.leanVelocity = bike.steeringAngle = bike.handlebarAngle = 0;
                        }
                    }
                    continue;
                }
                if (st.parked) continue;
                const bike = st.bike, pilot = st.pilot;
                const m = EndShot.ground(bike, pilot, st.way);
                st.m = m;
                // (the pace as the plan has it, which the physics gains on at gainMs2 at the most)
                order.speed = EndShot.paceOf(state, i, bike.speed, m, 0, bike.position.x, bike.position.z);
                order.stopAt = st.way.length + pilot.leadM;
                order.bendSlowMs2 = st.brake;
                const c = pilot.drive(bike, order, controls);
                bike.update(dt, c.steer, c.throttle, c.brake, 0);
                st.v = bike.speed;
                pilot.locate(bike);
                st.m = Math.max(0, Math.min(st.way.length, pilot.t - pilot.leadM));
                st.pose = EndShot.poseOf(bike);
                // (stopped at its bay: the physics put a foot down and the speed is nought)
                const stopped = bike.speed <= 1e-6 && pilot.stopping;
                const late = frame === most;
                if (stopped || late) {
                    st.parked = true;
                    st.parkedAt = t;
                    st.v = 0;
                    st.m = st.way.length;
                    const off = Math.hypot(bike.position.x - st.end.x, bike.position.z - st.end.z), deg = Math.abs(EndShot.turn(bike.yawAngle, st.end.h)) * 180 / Math.PI;
                    st.late = late;
                    if (off > T.snapM || deg > T.snapDeg || late) {
                        st.snap = { t, from: { ...st.pose } };
                        EndShot.snapped({ who: i, m: +off.toFixed(2), deg: +deg.toFixed(1), late });
                    }
                }
            }
            state.forEach(record);
            if (state.every(st => st.parked && !st.snap && Math.abs(st.pose.lean) < 1e-3)) break;
            // (a parked bike's lean eases to upright with its foot down, as the physics does)
            for (const st of state) {
                if (!st.parked || st.snap || !st.bike) continue;
                st.bike.update(dt, 0, 0, 1, 0);
                st.pose = EndShot.poseOf(st.bike);
                st.pose.speed = 0;
                st.pose.foot = 1;
            }
        }
        return {
            hz: T.frameHz, frames: Math.min(frame, last) + 1, tracks: state.map(st => Float32Array.from(st.track)), parkedAt: state.map(st => st.parkedAt),
            trips: state.reduce((n, st) => n + (st.bike ? st.bike.cine.trips : 0), 0), late: state.filter(st => st.late).length, physics: true
        };
    }

    // A physics bike's pose for a track
    static poseOf(bike) {
        return { x: bike.position.x, z: bike.position.z, heading: bike.yawAngle, speed: bike.speed, lean: bike.leanAngle, bar: bike.steeringAngle, foot: bike.footDown || bike.speed < 0.05 ? 1 : 0 };
    }

    // The ride in drawn on the plan (where the physics is not loaded): each bike moved along its way at the pace paceOf
    // gives, leaned as the bend and its speed ask
    static rideByPlan(riders) {
        const T = EndShot.TUNING, dt = 1 / T.frameHz, g = 9.81;
        const state = riders.map((r) => {
            const way = r.way;
            // (braking hard enough to make every bend and the bay from the speed it starts at)
            const raw = EndShot.caps(way, 1e9);
            let brake = T.brakeMs2;
            for (let i = 1; i < way.n; i++) if (r.v0 > raw[i]) brake = Math.max(brake, (r.v0 * r.v0 - raw[i] * raw[i]) / (2 * Math.max(0.5, way.m[i])));
            // (a rider parked already, `parked`: in its bay from the start)
            if (r.parked) return { r, way, cap: raw, m: way.length, v: 0, lean: 0, parked: true, at: {}, parkedAt: 0, track: [] };
            return { r, way, cap: EndShot.caps(way, brake * 1.02, T.calmMs), m: 0, v: Math.max(0, r.v0), lean: r.lean0 || 0, parked: false, at: {}, parkedAt: Infinity, track: [] };
        });
        const most = Math.ceil(T.mostS * T.frameHz);
        let frame = 0;
        const capAt = (st, m) => {
            const way = st.way, d = way.length / (way.n - 1 || 1), f = Math.max(0, Math.min(way.n - 1, m / d)), i = Math.min(way.n - 2, Math.floor(f));
            return st.cap[i] + (st.cap[i + 1] - st.cap[i]) * (f - i);
        };
        const record = (st, t) => {
            const at = EndShot.wayAt(st.way, st.m, st.at);
            const w = 1 - EndShot.ease(t / T.blendS);
            const heading = at.h + EndShot.turn(at.h, Number.isFinite(st.r.h0) ? st.r.h0 : at.h) * w;
            st.track.push(at.x, at.z, heading, st.v, st.lean, st.m, 0, st.parked ? 1 : 0);
        };
        state.forEach(st => record(st, 0));
        EndShot.joins(state);
        for (frame = 1; frame <= most; frame++) {
            const t = frame * dt;
            for (let i = 0; i < state.length; i++) {
                const st = state[i];
                if (st.parked) continue;
                const here = EndShot.wayAt(st.way, st.m, {});
                let top = Math.min(capAt(st, st.m), Math.max(st.v, 0) + T.gainMs2 * dt);
                // (toward its own pace, eased down at brakeMs2)
                if (st.v > st.r.cruise) top = Math.min(top, Math.max(st.r.cruise, st.v - T.brakeMs2 * dt));
                else top = Math.min(top, st.r.cruise);
                // (behind a bike that stands on its way ahead: the first point of its way within followClearM of that bike, and
                // the bike's own pace along it. Read on the way, not by a cone: where the way turns sharp off the road,
                // a rider that has turned is beside the next one, not in front of it)
                top = Math.min(top, EndShot.giveWay(state, i, st.m));
                const look = Math.max(8, (st.v * st.v) / (2 * T.followMs2) + T.followGapM + 2);
                for (let j = 0; j < i; j++) {
                    const o = state[j];
                    const S = EndShot.STRIDE, ox = o.track[o.track.length - S], oz = o.track[o.track.length - S + 1], oh = o.track[o.track.length - S + 2];
                    if (Math.abs(ox - here.x) > look + 3 || Math.abs(oz - here.z) > look + 3) continue;
                    const d = EndShot.ahead(st.way, st.m, look, ox, oz, oh, o.parked);
                    if (d === null) continue;
                    const at = EndShot.wayAt(st.way, Math.min(st.way.length, st.m + d), {});
                    const pace = o.parked ? 0 : Math.max(0, o.v * Math.cos(oh - at.h));
                    // (the gap as paceOf keeps it)
                    if (o.parked && EndShot.heldLong(st, st.v)) continue;
                    const gap = o.parked ? T.parkedGapM : Math.min(T.followGapM, T.followLeastM + pace * T.followGapS);
                    top = Math.min(top, d < gap ? pace * Math.max(T.dropBack, d / gap) : pace + Math.sqrt(2 * T.followMs2 * (d - gap)));
                }
                st.v = Math.max(0, Math.min(top, st.v + T.gainMs2 * dt));
                st.m += st.v * dt;
                // (the last few centimetres at the least speed, so the bay is reached)
                if (st.m >= st.way.length - 0.02 || (st.v < 1e-3 && st.way.length - st.m < 0.3)) {
                    st.m = st.way.length;
                    st.v = 0;
                    st.parked = true;
                    st.parkedAt = t;
                }
                const k = EndShot.wayAt(st.way, st.m, {}).k;
                const want = Math.max(-T.leanMost, Math.min(T.leanMost, -Math.atan(st.v * st.v * k / g)));
                st.lean += (want - st.lean) * Math.min(1, T.leanRate * dt);
            }
            // (a parked rider's lean eases to upright)
            for (const st of state) {
                if (st.parked) st.lean += (0 - st.lean) * Math.min(1, T.leanRate * dt);
                record(st, t);
            }
            if (state.every(st => st.parked && Math.abs(st.lean) < 1e-3)) break;
        }
        return { hz: T.frameHz, frames: Math.min(frame, most) + 1, tracks: state.map(st => Float32Array.from(st.track)), parkedAt: state.map(st => st.parkedAt) };
    }

    // A rider at t seconds of a ride: {x, z, heading, speed, lean, m, bar, foot}
    static trackAt(ride, k, t, out = {}) {
        const S = EndShot.STRIDE, tr = ride.tracks[k], n = tr.length / S;
        const f = Math.max(0, Math.min(n - 1, t * ride.hz)), i = Math.max(0, Math.min(n - 2, Math.floor(f))), u = n > 1 ? f - i : 0;
        const a = i * S, b = Math.min(n - 1, i + 1) * S;
        out.x = tr[a] + (tr[b] - tr[a]) * u;
        out.z = tr[a + 1] + (tr[b + 1] - tr[a + 1]) * u;
        out.heading = tr[a + 2] + EndShot.turn(tr[a + 2], tr[b + 2]) * u;
        out.speed = tr[a + 3] + (tr[b + 3] - tr[a + 3]) * u;
        out.lean = tr[a + 4] + (tr[b + 4] - tr[a + 4]) * u;
        out.m = tr[a + 5] + (tr[b + 5] - tr[a + 5]) * u;
        out.bar = tr[a + 6] + (tr[b + 6] - tr[a + 6]) * u;
        out.foot = u < 0.5 ? tr[a + 7] : tr[b + 7];
        return out;
    }

    // The first share (0 to 1) of the segment a to b ({x, y, z}) that meets a face of `faces` ({data, count}, stride 9:
    // ax, az, bx, bz, topA, topB, footA, footB, road: WorldEnvironment.cameraFaces), or 1 with none
    static faceShare(faces, a, b, over = 0.2) {
        if (!faces || !faces.count) return 1;
        const d = faces.data, N = 9;
        const rx = b.x - a.x, rz = b.z - a.z;
        let best = 1;
        for (let f = 0; f < faces.count; f++) {
            const i = f * N, px = d[i], pz = d[i + 1], sx = d[i + 2] - px, sz = d[i + 3] - pz;
            const den = rx * sz - rz * sx;
            if (Math.abs(den) < 1e-9) continue;
            const qx = px - a.x, qz = pz - a.z;
            const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
            if (t < 0 || t > best || u < 0 || u > 1) continue;
            const y = a.y + (b.y - a.y) * t;
            const top = d[i + 4] + (d[i + 5] - d[i + 4]) * u, foot = d[i + 6] + (d[i + 7] - d[i + 6]) * u;
            if (y <= top + over && y >= foot - 0.1) best = t;
        }
        return best;
    }

    // The first share of the segment a to b under the land (`ground(x, z)`, read every stepM), or 1; the last `spareM`
    // metres not read (the segment ends on a bike on the ground)
    static landShare(ground, a, b, clear = 0.1, spareM = 0, stepM = 1) {
        const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
        const n = Math.max(1, Math.ceil(len / stepM));
        for (let k = 1; k <= n; k++) {
            const t = k / n;
            if (len * (1 - t) < spareM) break;
            const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
            const g = ground(x, z);
            if (Number.isFinite(g) && y < g + clear) return (k - 1) / n;
        }
        return 1;
    }

    // Whether the line from a to b ({x, y, z}) clears the land (`ground(x, z)`) by `clear`: read every 4 m near a and
    // further apart with distance (a twenty-fifth of it), short of its last `spareM` (as landShare, cheaper on a long line).
    // Past fenceM from a the land is read by `land` (the land's own height, cheaper than the drawn ground) when given
    static lineClear(ground, a, b, clear = 0.1, spareM = 0, land = null) {
        const nearM = EndShot.TUNING.fenceM;
        const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy);
        if (!(flat > 1)) return true;
        for (let d = 4; d < flat; d += Math.max(4, d * 0.04)) {
            const u = d / flat;
            if (len * (1 - u) < spareM) break;
            const g = (land && d >= nearM ? land : ground)(a.x + dx * u, a.z + dz * u);
            if (Number.isFinite(g) && a.y + dy * u < g + clear) return false;
        }
        return true;
    }

    // The ways the view might be taken, best first: [{x, z} unit vectors]. A stop's hand-set hold or shot looks its
    // own way, a lookout its view; else the bearings where the land's skyline stands lowest from the bays' middle `at`
    // (the land falls away or the valley opens)
    static views(stop, at, ground) {
        const r = Math.PI / 180;
        const hand = EndShot.SHOTS[stop.id] || stop.shot || (typeof StopScene !== 'undefined' && StopScene.HOLDS[stop.id]) || stop.hold;
        const around = (b, offs) => offs.map(o => ({ x: Math.sin(b + o * r), z: Math.cos(b + o * r) }));
        // (a hold's bearing is degrees from north, clockwise: the way its camera looks, yaw = -bearing, a camera looking
        // down -z; in the route's terms that is the heading of (-sin yaw, -cos yaw))
        if (hand && Number.isFinite(hand.bearing)) {
            const yaw = -hand.bearing * r;
            return around(Math.atan2(-Math.sin(yaw), -Math.cos(yaw)), [0, -10, 10, -20, 20]);
        }
        if (stop.kind === 'lookout' && Number.isFinite(stop.view)) return around(stop.view, [0, -10, 10, -20, 20, -35, 35]);
        const base = ground(at.x, at.z);
        const y0 = (Number.isFinite(base) ? base : 0) + 2;
        const scored = [];
        for (let k = 0; k < 36; k++) {
            const b = k * 10 * r, sx = Math.sin(b), sz = Math.cos(b);
            let sky = -Math.PI / 2, far = 0;
            for (let d = 25; d < 6000; d *= 1.12) {
                const g = ground(at.x + sx * d, at.z + sz * d);
                if (!Number.isFinite(g)) continue;
                const e = Math.atan2(g - y0, d);
                if (e > sky) { sky = e; far = d; }
            }
            scored.push({ x: sx, z: sz, score: -sky / r + Math.min(3, far / 1000) });
        }
        scored.sort((a, b) => b.score - a.score);
        // (the best few, at least 30 degrees apart)
        const out = [];
        for (const s of scored) {
            if (out.every(o => o.x * s.x + o.z * s.z < Math.cos(30 * r))) out.push({ x: s.x, z: s.z });
            if (out.length >= 5) break;
        }
        return out;
    }

    // A point's place in a picture from `eye` turned yaw, pitch (a camera looking down -z, 'YXZ'), at vertical field of
    // view vfov (degrees) and `aspect`: {x, y} (-1 to 1 each way) and its depth, or null behind the eye
    static project(eye, yaw, pitch, vfov, aspect, p) {
        const dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z;
        // (into the camera's frame: undo the yaw about y, then the pitch about x)
        const cy = Math.cos(-yaw), sy = Math.sin(-yaw);
        const x1 = dx * cy + dz * sy, z1 = -dx * sy + dz * cy;
        const cp = Math.cos(-pitch), sp = Math.sin(-pitch);
        const y2 = dy * cp - z1 * sp, z2 = dy * sp + z1 * cp;
        const depth = -z2;
        if (depth < 0.5) return null;
        const tv = Math.tan((vfov * Math.PI / 180) / 2);
        return { x: x1 / (depth * tv * aspect), y: y2 / (depth * tv), depth };
    }

    // The crane's place at share u (0 to 1) of its time from `a` to `b` ({x, y, z}), over an arc of arcM: it rises
    // over its first craneRise and goes across from craneAcross on, so it is over the walls and the banks beside a road
    // before it leaves it (a crane started on a long way in, from followMostS, went through a wall beside the road at
    // Göschenen as it began to go across)
    static cranePlace(a, b, u, arcM) {
        const T = EndShot.TUNING;
        const rise = EndShot.ease(u / T.craneRise), across = EndShot.ease((u - T.craneAcross) / (1 - T.craneAcross));
        return { x: a.x + (b.x - a.x) * across, y: a.y + (b.y - a.y) * across + arcM * rise * (1 - across), z: a.z + (b.z - a.z) * across };
    }

    // The crane's place where it goes round the group (`ring`: {about: {x, y, z}, dir: 1 or -1, arcM, tight}:
    // tight comes in to ringM of them on its way). Straight over their
    // heads it looked at roofs, the hillside or the ground for three seconds of its way (Innertkirchen, the Furka)
    static ringTurn(a, b, ring) {
        const from = Math.atan2(a.x - ring.about.x, a.z - ring.about.z), turn = EndShot.turn(from, Math.atan2(b.x - ring.about.x, b.z - ring.about.z));
        return { from, turn: turn * ring.dir >= 0 ? turn : turn + ring.dir * 2 * Math.PI };
    }

    static ringPlace(a, b, ring, u) {
        const T = EndShot.TUNING, { about, arcM } = ring, { from, turn } = EndShot.ringTurn(a, b, ring);
        const across = EndShot.ease(u), ra = Math.hypot(a.x - about.x, a.z - about.z), rb = Math.hypot(b.x - about.x, b.z - about.z);
        const out = ra + (rb - ra) * across, mid = Math.sin(Math.PI * across), far = out + (ring.tight ? T.ringM - out : Math.max(0, T.ringM - out)) * mid * (2 - mid), at = from + turn * across;
        return { x: about.x + Math.sin(at) * far, y: a.y + (b.y - a.y) * across + arcM * mid, z: about.z + Math.cos(at) * far };
    }

    // The aim of a camera at `eye` looking at `look`: {yaw, pitch}
    static aimOf(eye, look) {
        const dx = look.x - eye.x, dy = look.y - eye.y, dz = look.z - eye.z;
        return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
    }

    static vfovOf(hfov, aspect, most = 60) {
        const r = Math.PI / 180;
        return Math.min(most, (2 * Math.atan(Math.tan((hfov * r) / 2) / Math.max(0.2, aspect || 16 / 9))) / r);
    }

    // The valley the view looks down from `at` ({x, z}, the land y0 there) along `dir`, or null where the land does not
    // fall valleyDropM in it: {target: {x, y, z} (the town's middle, or the valley's floor), houses: [{x, y, z}] (the
    // town's, or none)}. `houses` [{x, z}] the world's buildings
    static valleyOf(dir, at, y0, ground, houses = null) {
        const T = EndShot.TUNING, r = Math.PI / 180;
        let low = Infinity, lowD = 0;
        for (let d = 60; d <= T.valleyReachM; d *= 1.08) {
            const g = ground(at.x + dir.x * d, at.z + dir.z * d);
            if (Number.isFinite(g) && g < low) { low = g; lowD = d; }
        }
        if (!(y0 - low >= T.valleyDropM)) return null;
        const cone = Math.cos(T.townConeDeg * r), near = [];
        for (const h of houses || []) {
            const dx = h.x - at.x, dz = h.z - at.z, d = Math.hypot(dx, dz);
            if (d < 150 || d > T.townReachM || (dx * dir.x + dz * dir.z) / d < cone) continue;
            const g = ground(h.x, h.z);
            if (Number.isFinite(g) && g <= y0 - T.townBelowM) near.push({ x: h.x, y: g + 4, z: h.z, house: h });
        }
        if (near.length >= T.townLeast) {
            // (round its busiest place: the house with the most others within townM)
            let best = null, most = -1;
            const step = Math.max(1, Math.floor(near.length / 200));
            for (let i = 0; i < near.length; i += step) {
                let n = 0;
                for (const o of near) if (Math.abs(o.x - near[i].x) < T.townM && Math.abs(o.z - near[i].z) < T.townM) n++;
                if (n > most) { most = n; best = near[i]; }
            }
            const town = near.filter(o => Math.hypot(o.x - best.x, o.z - best.z) < T.townM);
            if (town.length >= T.townLeast) {
                const c = town.reduce((m, o) => ({ x: m.x + o.x / town.length, y: m.y + o.y / town.length, z: m.z + o.z / town.length }), { x: 0, y: 0, z: 0 });
                return { target: c, houses: town };
            }
        }
        return { target: { x: at.x + dir.x * lowD, y: low + 2, z: at.z + dir.z * lowD }, houses: [] };
    }

    // Where the skyline straight ahead of `eye` (turned yaw, pitch, a vertical lens of vfov degrees) stands in the picture
    // (-1 the foot, 1 the top): the highest the land rises over the eye's level along the way it looks, to 8 km
    // (past fenceM the land is read by `land` when given, as in lineClear. With `memo`, a Map for the eye, the skyline is
    // read every half degree of yaw, once: the views from one eye through each lens and to each side share it)
    static skyY(eye, yaw, pitch, vfov, ground, memo = null, land = null) {
        const r = Math.PI / 180, key = memo ? Math.round(yaw / (0.5 * r)) : 0, way = memo ? key * 0.5 * r : yaw;
        const fx = -Math.sin(way), fz = -Math.cos(way);
        let sky = memo ? memo.get(key) : undefined;
        if (sky === undefined) {
            sky = -Math.PI / 2;
            for (let d = 40; d < 8000; d *= 1.1) {
                const g = (land && d >= EndShot.TUNING.fenceM ? land : ground)(eye.x + fx * d, eye.z + fz * d);
                if (Number.isFinite(g)) sky = Math.max(sky, Math.atan2(g - eye.y, d));
            }
            if (memo) memo.set(key, sky);
        }
        return Math.tan(sky - pitch) / Math.tan((vfov * r) / 2);
    }

    // The skyline's mean place over the picture's width (skyY at each of skyAt, `aspect` the picture's shape; read
    // every two degrees, so the views from one eye share what they read)
    static skyMean(eye, yaw, pitch, vfov, aspect, ground, memo = null, land = null) {
        const at = EndShot.TUNING.skyAt, half = Math.tan((vfov * Math.PI) / 360) * aspect, step = Math.PI / 90;
        return at.reduce((n, u) => n + EndShot.skyY(eye, Math.round((yaw - Math.atan(u * half)) / step) * step, pitch, vfov, ground, memo, land), 0) / at.length;
    }

    // The town of a valley view in sight from `eye` turned yaw, pitch: its middle in the picture, the land not over the
    // line to it, and townSeen of its houses (twelve of them, read) in the picture and in sight
    static townSeen(eye, yaw, pitch, vfov, aspect, valley, ground, memo = null, land = null) {
        const T = EndShot.TUNING;
        const q = EndShot.project(eye, yaw, pitch, vfov, aspect, valley.target);
        if (!q || Math.abs(q.x) > 0.85 || q.y < -0.5 || q.y > 0.5) return false;
        // (the lines from the eye, the same whatever its aim: read once for each eye, `memo` {})
        const line = (key, p, clear, spare) => {
            if (memo && memo[key] !== undefined) return memo[key];
            const v = EndShot.lineClear(ground, eye, p, clear, spare, land);
            if (memo) memo[key] = v;
            return v;
        };
        if (!line('town', valley.target, 0.5, 60)) return false;
        if (!valley.houses.length) return true;
        const step = Math.max(1, Math.floor(valley.houses.length / 12));
        let read = 0, seen = 0;
        for (let i = 0; i < valley.houses.length; i += step) {
            const h = valley.houses[i], p = EndShot.project(eye, yaw, pitch, vfov, aspect, h);
            read++;
            if (p && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 0.76 && line(`h${i}`, h, 0.3, 20)) seen++;
        }
        return seen >= T.townSeen * read;
    }

    // The road the leg came by, for the held view to show (roadSeen): the ride's points every roadStepM from `s` back
    // roadBackM, half a metre over the road ([{x, y, z}])
    static roadOf(route, s, back = EndShot.TUNING.roadBackM, step = EndShot.TUNING.roadStepM) {
        const out = [], p = {};
        for (let d = step; d <= back && s - d >= 0; d += step) {
            route.sample(s - d, p);
            if (Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)) out.push({ x: p.x, y: p.y + 0.5, z: p.z });
        }
        return out;
    }

    // Whether the eye has road point k (EndShot.roadOf) in sight: the line to it clears the land by fenceClearM over its
    // first fenceM (`ground`, the drawn ground) and by roadClearM after (`land`, the land's own height, cheaper), read
    // every 3 m near the eye and further apart with distance; its last 15 m, the road's own banks, not read; and no wall
    // or house of `faces` stands on it. Read once for each eye and point (`sight`: 0 not read, 1 in sight, 2 hidden)
    static roadSight(eye, road, k, sight, ground, land, faces = null) {
        if (sight[k]) return sight[k] === 1;
        const T = EndShot.TUNING, p = road[k], dx = p.x - eye.x, dy = p.y - eye.y, dz = p.z - eye.z, flat = Math.hypot(dx, dz);
        let seen = flat >= 1;
        for (let d = 3; seen && d < flat - 15; d += Math.max(3, d * 0.08)) {
            const u = d / flat, near = d < T.fenceM, g = (near ? ground : land)(eye.x + dx * u, eye.z + dz * u);
            if (Number.isFinite(g) && eye.y + dy * u < g + (near ? T.fenceClearM : T.roadClearM)) seen = false;
        }
        if (seen && faces && faces.count && EndShot.faceShare(faces, eye, p, 0) < 1) seen = false;
        sight[k] = seen ? 1 : 2;
        return seen;
    }

    // How much of the road a view shows: each road point in the picture between the bars and in sight (roadSight)
    // counts its roadStepM, less past roadNearM (by roadNearM / its depth)
    static roadSeen(eye, yaw, pitch, vfov, aspect, visible, road, sight, ground, land = ground, faces = null) {
        return EndShot.run(EndShot.roadSeenSteps(eye, yaw, pitch, vfov, aspect, visible, road, sight, ground, land, faces));
    }

    // roadSeen in steps (a generator: it yields after each ROAD_STEP_N points it reads in full), for a search spread
    // over frames (EndShot.slice)
    static get ROAD_STEP_N() { return 8; }
    static *roadSeenSteps(eye, yaw, pitch, vfov, aspect, visible, road, sight, ground, land = ground, faces = null) {
        const T = EndShot.TUNING;
        let sum = 0, read = 0;
        for (let k = 0; k < road.length; k++) {
            if (!sight[k] && ++read % EndShot.ROAD_STEP_N === 0) yield;
            const q = EndShot.project(eye, yaw, pitch, vfov, aspect, road[k]);
            if (!q || Math.abs(q.x) > 0.98 || Math.abs(q.y) > visible - 0.02) continue;
            if (!EndShot.roadSight(eye, road, k, sight, ground, land, faces)) continue;
            sum += T.roadStepM * Math.min(1, T.roadNearM / q.depth);
        }
        return sum;
    }

    // The ways the road the leg came by lies under the bays' middle `at` (y0 the land there): [{dir: {x, z}, target:
    // {x, y, z}}], the most road first, at least 30 degrees apart, two at the most. Each road point roadBelowM or more
    // under the bays and within roadReachM counts its roadStepM, less past roadNearM, in its roadBinDeg bin; a view
    // takes a bin and the two beside it, toward their middle
    static roadViews(road, at, y0) {
        const T = EndShot.TUNING, n = Math.round(360 / T.roadBinDeg), bins = new Float64Array(n);
        const pts = [];
        for (const p of road) {
            const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz);
            if (d < 80 || d > T.roadReachM || p.y > y0 - T.roadBelowM) continue;
            const b = ((Math.round(Math.atan2(dx, dz) / (T.roadBinDeg * Math.PI / 180)) % n) + n) % n, w = T.roadStepM * Math.min(1, T.roadNearM / d);
            bins[b] += w;
            pts.push({ p, b, w });
        }
        const sum = b => bins[(b + n - 1) % n] + bins[b] + bins[(b + 1) % n];
        const order = [...bins.keys()].sort((a, b) => sum(b) - sum(a) || a - b);
        const out = [];
        for (const b of order) {
            if (out.length >= 2 || sum(b) < T.roadViewLeastM) break;
            if (out.some(o => Math.min(Math.abs(o.b - b), n - Math.abs(o.b - b)) * T.roadBinDeg < 30)) continue;
            let x = 0, y = 0, z = 0, w = 0;
            for (const q of pts) if (Math.min(Math.abs(q.b - b), n - Math.abs(q.b - b)) <= 1) { x += q.p.x * q.w; y += q.p.y * q.w; z += q.p.z * q.w; w += q.w; }
            const target = { x: x / w, y: y / w, z: z / w }, tl = Math.hypot(target.x - at.x, target.z - at.z) || 1;
            out.push({ b, dir: { x: (target.x - at.x) / tl, z: (target.z - at.z) / tl }, target });
        }
        return out.map(({ dir, target }) => ({ dir, target }));
    }

    // The composed view over the bays: {eye: {x, y, z}, yaw, pitch, roll, fov, side (-1 the group on the left), view,
    // town (the valley's target, where it looks down one)} or null where nothing fits. A view down a valley is looked
    // for first (EndShot.valleyOf: higher, pitched down to the town below), then the level view. `bays` [{x, z, heading}] (the bikes parked there, each rider standing STAND_M to its
    // left); `ground(x, z)`; `faces` the walls and houses near ({data, count}); `visible` the share of the picture's
    // height between the bars
    static compose(stop, bays, ground, aspect = 16 / 9, faces = null, visible = 0.76, houses = null, road = null, land = null) {
        return EndShot.run(EndShot.composeSteps(stop, bays, ground, aspect, faces, visible, houses, road, land));
    }

    // A generator's value, run to its end in one go
    static run(steps) {
        for (;;) {
            const step = steps.next();
            if (step.done) return step.value;
        }
    }

    // A generator run on for `budgetMs` (`now()` the clock, ms): {done: true, value} once it has ended, else null. Its
    // steps are each a small part of the work, so a slice runs over its budget by one step at the most
    static slice(steps, budgetMs, now = EndShot.now) {
        const t0 = now();
        for (;;) {
            const step = steps.next();
            if (step.done) return { done: true, value: step.value };
            if (now() - t0 >= budgetMs) return null;
        }
    }

    static now() { return typeof performance !== 'undefined' ? performance.now() : Date.now(); }

    // compose in steps (a generator: one step for each place and aim of the eye tried, and for every few road points
    // read in full; its value is compose's). The search is the same whether it runs in one go (EndShot.run) or in
    // slices over many frames (EndShot.slice): StopScene.prepare runs it before the line
    // The vehicles parked at the stop (`cars`, {x, y, z, heading, along, across, high}) between the eye and the group: one
    // on the line from a to b (carOn), or one nearer the lens than carNear of the way to the bays and in the picture
    // (carsNear). A view chosen with no eye for them stood behind a row of vans at the Susten and at Guttannen
    static carOn(c, a, b) {
        const s = Math.sin(c.heading), k = Math.cos(c.heading);
        let t0 = 0, t1 = 1;
        const slab = (p, q, lo, hi) => {
            const d = q - p;
            if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
            const u = (lo - p) / d, v = (hi - p) / d;
            t0 = Math.max(t0, Math.min(u, v));
            t1 = Math.min(t1, Math.max(u, v));
            return t0 <= t1;
        };
        const at = (p) => { const x = p.x - c.x, z = p.z - c.z; return [x * s + z * k, x * k - z * s, p.y - c.y]; };
        const p = at(a), q = at(b);
        return slab(p[0], q[0], -c.along / 2, c.along / 2) && slab(p[1], q[1], -c.across / 2, c.across / 2) && slab(p[2], q[2], 0, c.high);
    }

    static carsNear(cars, eye, yaw, pitch, vfov, aspect, visible, reach) {
        for (const c of cars) {
            if (Math.hypot(c.x - eye.x, c.z - eye.z) > reach * (c.near || 1)) continue;
            const s = Math.sin(c.heading), k = Math.cos(c.heading);
            for (const al of [-0.5, 0.5]) for (const ac of [-0.5, 0.5]) for (const up of [0, 1]) {
                const q = EndShot.project(eye, yaw, pitch, vfov, aspect, { x: c.x + s * al * c.along + k * ac * c.across, y: c.y + up * c.high, z: c.z + k * al * c.along - s * ac * c.across });
                if (q && Math.abs(q.x) < 1 && q.y > -visible && q.y < 1) return true;
            }
        }
        return false;
    }

    static *composeSteps(stop, bays, ground, aspect = 16 / 9, faces = null, visible = 0.76, houses = null, road = null, land = null, cars = null) {
        const T = EndShot.TUNING, r = Math.PI / 180;
        const hand = EndShot.SHOTS[stop.id] || stop.shot;
        const vfov = EndShot.vfovOf(T.hfov, aspect);
        if (hand) {
            const g = ground(hand.x, hand.z);
            const eye = { x: hand.x, y: (Number.isFinite(g) ? g : 0) + hand.upM, z: hand.z };
            return { eye, yaw: -hand.bearing * r, pitch: hand.pitch * r, roll: 0, fov: EndShot.vfovOf(hand.hfov || T.hfov, aspect), side: 0, view: null, hand: true };
        }
        const yOf = (x, z) => { const g = ground(x, z); return Number.isFinite(g) ? g : 0; };
        const mx = bays.reduce((n, b) => n + b.x, 0) / bays.length, mz = bays.reduce((n, b) => n + b.z, 0) / bays.length;
        const my = yOf(mx, mz);
        // What must be in the picture and in sight: each bike's corners at the ground and at its top, and its rider
        const points = [], sights = [], shoulders = [];
        for (const b of bays) {
            const fx = Math.sin(b.heading), fz = Math.cos(b.heading), y = yOf(b.x, b.z);
            for (const al of [-1.1, 1.1]) for (const ac of [-0.45, 0.45]) {
                const x = b.x + fx * al + fz * ac, z = b.z + fz * al - fx * ac;
                points.push({ x, y, z }, { x, y: y + 1.2, z });
            }
            // (the rider stands STAND_SIDE_M along the bike's own +x: StopScene.stand)
            const rx = b.x + Math.cos(b.heading) * 0.75, rz = b.z - Math.sin(b.heading) * 0.75;
            points.push({ x: rx, y: yOf(rx, rz) + 1.85, z: rz });
            // (and its shoulders: a rider at the row's end was in the picture by half)
            for (const out of [-0.35, 0.35]) shoulders.push({ x: rx + Math.cos(b.heading) * out, y: yOf(rx, rz) + 1.4, z: rz - Math.sin(b.heading) * out });
            sights.push({ x: b.x, y: y + 0.9, z: b.z }, { x: rx, y: yOf(rx, rz) + 1.6, z: rz });
        }
        points.push(...shoulders);
        const edgeY = visible - 0.04;
        const bendOf = v => Math.atan(Math.abs(T.groupY) * Math.tan((v * r) / 2));
        // (the road's sight lines read the land far off by `land`, cheaper than the drawn ground, which looks for the
        // ride's rows near)
        const far = land || ground;
        const views = EndShot.views(stop, { x: mx, z: mz }, ground);
        // (the road counts from roadFromM off the bays to roadReachM: the ride's last few hundred metres into the stop are in
        // every view, and past a few kilometres a road is a thread)
        if (road) road = road.filter(p => { const d = Math.hypot(p.x - mx, p.z - mz); return d >= T.roadFromM && d <= T.roadReachM; });
        if (road && !road.length) road = null;
        // (down a valley first, then level; read for the road, the nearer places, the wider lens and the steeper look too)
        const reading = !!(road && road.length);
        const hfovs = reading ? [...T.valleyHfovs, ...T.roadHfovs] : T.valleyHfovs;
        const distancesOf = valley => (valley && !valley.houses.length ? (reading ? [...T.roadDistances, ...T.valleyDistances] : T.valleyDistances).filter(d => d <= T.emptyMostM) : valley ? (reading ? [...T.roadDistances, ...T.valleyDistances, ...T.skyDistances] : [...T.valleyDistances, ...T.skyDistances]) : T.distances);
        const townYs = reading ? [...T.roadTownYs, ...T.townYs] : T.townYs;
        const tries = [];
        for (const dir of views) {
            const valley = EndShot.valleyOf(dir, { x: mx, z: mz }, my, ground, houses);
            if (!valley) continue;
            // (looked at along the line from the bays to the town, which may stand off the way the land opens)
            const tx = valley.target.x - mx, tz = valley.target.z - mz, tl = Math.hypot(tx, tz) || 1;
            for (const hfov of hfovs) tries.push({ dir: { x: tx / tl, z: tz / tl }, valley, hfov });
        }
        // (and toward where the road the leg came by lies under the bays: down onto it as onto a valley's floor, or onto
        // the town down there)
        if (road && road.length) {
            for (const rv of EndShot.roadViews(road, { x: mx, z: mz }, my)) {
                const town = EndShot.valleyOf(rv.dir, { x: mx, z: mz }, my, ground, houses);
                const valley = town && town.houses.length ? town : { target: rv.target, houses: [] };
                const tx = valley.target.x - mx, tz = valley.target.z - mz, tl = Math.hypot(tx, tz) || 1;
                for (const hfov of hfovs) tries.push({ dir: { x: tx / tl, z: tz / tl }, valley, hfov, fromRoad: true });
            }
        }
        for (const dir of views) tries.push({ dir, valley: null });
        // (each view once: the ways the land opens toward one town all look along the line to it)
        const tried = new Set();
        for (let k = tries.length - 1; k >= 0; k--) {
            const t = tries[k], key = `${Math.round(Math.atan2(t.dir.x, t.dir.z) * 1000)},${t.valley ? `${Math.round(t.valley.target.x)},${Math.round(t.valley.target.z)}` : '-'},${t.hfov || 0}`;
            tries[k].key = key;
        }
        for (let k = 0; k < tries.length; k++) {
            if (tried.has(tries[k].key)) tries.splice(k--, 1);
            else tried.add(tries[k].key);
        }
        // (down a valley the eye stands across from the line to the town by as much as puts the bikes sideX to one
        // side of the picture and the town townX to the other)
        const apart = Math.atan((T.sideX + T.townX) * Math.tan((T.valleyHfovs[0] * r) / 2));
        const valleyShifts = D => [1, -1, 0.6, -0.6, 0].map(k => k * D * Math.tan(apart));
        // (of the views that fit, the one that shows the most of the road the leg came by, roadSeen: a view on a town
        // before one without, sky over the hills before none, bikes bikeLeastY tall before smaller ones, then the first
        // tried. The sight of the road is read once for each eye, for roadEyesMost eyes at the most)
        let best = null, first = null, clear = null;
        const seenFrom = new Map(), memos = new Map(), unders = new Map();
        // (a town in the view ranks first, then the sky, then the bikes tall, then the road: a town in sight from the stop is in the held view)
        const rank = p => p.townIn * 4 + p.sky * 2 + p.tall + p.big * 0.5;
        const better = (a, b) => !b || rank(a) > rank(b) || (rank(a) === rank(b) && a.road > b.road + 1e-9);
        // (the sight of the road is read only for the views that could show the most of it: each view that fits is
        // scored first by the road in its picture (all of it taken as in sight, `open`), then, of each way looked
        // (a try), the roadViewsEach best of them in each class (bikes tall, a town in it) are read in full. The
        // planning runs in the frame the line is crossed: read in full for every view, it took 0.4 to 3.3 s)
        const open = road ? new Uint8Array(road.length).fill(1) : null;
        let pending = [];
        function* settle() {
            const groups = new Map();
            for (const c of pending) {
                const g = `${c.way},${c.pick.tall},${c.pick.townIn},${c.pick.sky},${c.pick.big}`;
                if (!groups.has(g)) groups.set(g, []);
                groups.get(g).push(c);
            }
            const chosen = [];
            for (const list of groups.values()) chosen.push(...list.sort((a, b) => b.pick.road - a.pick.road || a.at - b.at).slice(0, T.roadViewsEach));
            // (and the fallback, whatever its place: the held view never shows less road than it)
            const own = pending.find(c => c.pick === first);
            if (own && !chosen.includes(own)) chosen.push(own);
            // (and the first of them with the sky over the hills, what the search gives with no road to read)
            const airy = pending.find(c => c.pick === clear);
            if (airy && !chosen.includes(airy)) chosen.push(airy);
            // (read the fallback first, then the most road in the picture first: the eyes read, roadEyesMost, go to
            // the views that could show the most)
            chosen.sort((a, b) => (b.pick === first) - (a.pick === first) || b.pick.road - a.pick.road || a.at - b.at);
            for (const { pick, eyeKey, fromRoad, floor, plain } of chosen) {
                // (no road read for a view that could not be better than the best so far)
                if (best && (rank(pick) < rank(best) || (rank(pick) === rank(best) && pick.road <= best.road + 1e-9))) continue;
                let sight = seenFrom.get(eyeKey);
                if (!sight && seenFrom.size < T.roadEyesMost) seenFrom.set(eyeKey, sight = new Uint8Array(road.length));
                pick.road = sight ? yield* EndShot.roadSeenSteps(pick.eye, pick.yaw, pick.pitch, pick.fov, aspect, visible, road, sight, ground, far, faces) : -1;
                // (a view taken toward the road, or onto an empty floor, only for the road: less than
                // roadViewLeastM of it, and it is not one)
                if ((fromRoad || floor) && !(pick.road >= T.roadViewLeastM)) continue;
                if (plain && !first) first = pick;
                if (better(pick, best)) best = pick;
            }
            pending = [];
        }
        for (let tryAt = 0; tryAt < tries.length; tryAt++) {
            const { dir, valley, hfov, fromRoad } = tries[tryAt];
            if (!valley && pending.length) yield* settle();
            if (!valley && (first || (best && (best.road >= T.roadViewLeastM || best.townIn)))) break;
            // (down a valley through the longest of valleyHfovs that frames it: the town and the bikes both larger)
            const lens = valley ? EndShot.vfovOf(hfov, aspect) : vfov;
            const sx = dir.z, sz = -dir.x;
            for (const side of [-1, 1]) {
                for (const H of valley ? T.valleyHeights : [null]) for (const D of distancesOf(valley)) for (const h of valley ? [H] : T.heights) for (const S of valley ? valleyShifts(D) : T.shifts) {
                    yield;
                    const ex = mx - dir.x * D + sx * S, ez = mz - dir.z * D + sz * S;
                    const spot = `${ex},${ez}`;
                    let under = unders.get(spot);
                    if (under === undefined) unders.set(spot, under = ground(ex, ez));
                    const eye = { x: ex, y: my + h, z: ez };
                    if (Number.isFinite(under) && eye.y < under + T.eyeClearM) continue;
                    // (turned so the bays' middle is sideX to `side` of the picture's middle, pitched so it is at groupY)
                    const toward = Math.atan2(-(mx - ex), -(mz - ez));
                    const off = Math.atan(T.sideX * Math.tan((lens * r) / 2) * aspect);
                    // (down a valley also turned to the town, which then stands townX to the other side of the middle)
                    const yaws = [toward + side * off];
                    if (valley) yaws.push(Math.atan2(-(valley.target.x - ex), -(valley.target.z - ez)) - side * Math.atan(T.townX * Math.tan((lens * r) / 2) * aspect));
                    for (const yaw of yaws) {
                        const ahead = Math.atan2(-dir.x, -dir.z);
                        if (Math.abs(EndShot.turn(ahead, yaw)) > T.yawMostDeg * r) continue;
                        const flat = Math.hypot(mx - ex, mz - ez);
                        // (level: the bays' middle at groupY; down a valley: its town at townY, the bikes under it)
                        for (const townY of valley ? townYs : [null]) {
                        let pitch = Math.atan2(my + 0.6 - eye.y, flat) + bendOf(lens);
                        if (valley) {
                            const t = valley.target;
                            pitch = Math.atan2(t.y - eye.y, Math.hypot(t.x - ex, t.z - ez)) - Math.atan(townY * Math.tan((lens * r) / 2));
                        }
                        if (pitch < (valley ? T.valleyPitchLeastDeg : T.pitchLeastDeg) * r || pitch > T.pitchMostDeg * r) continue;
                        let fits = true, sum = 0, lo = Infinity, hi = -Infinity;
                        for (let k = 0; k < points.length; k++) {
                            const q = EndShot.project(eye, yaw, pitch, lens, aspect, points[k]);
                            if (!q || Math.abs(q.x) > 0.95 || q.y < -edgeY || q.y > 0.1) { fits = false; break; }
                            // (and clear of the middle, where the card comes up)
                            if (q.x * side < -0.08) { fits = false; break; }
                            sum += q.y;
                            // (the first bike and its rider, how tall in the picture)
                            if (k < 9) { lo = Math.min(lo, q.y); hi = Math.max(hi, q.y); }
                        }
                        if (!fits || (valley && sum / points.length > T.groupMostY)) continue;
                        // (read for the road, a view down onto a valley's floor with no town in it is taken only for the
                        // road it shows, roadViewLeastM at least: looked down onto an empty floor, the car park filled
                        // the picture at the Susten and the Grimsel)
                        const floor = !!road && !!valley && !valley.houses.length;
                        // (one of the views tried before the road was read: the first of them is the fallback)
                        const plain = !fromRoad && !T.skyDistances.includes(D) && !T.roadDistances.includes(D) && !T.roadHfovs.includes(hfov) && !T.roadTownYs.includes(townY);
                        // (the road in the picture, its sight not read: what the view could show at the most. Under
                        // roadViewLeastM, once the fallback is found, nothing more is read for a view with no town in
                        // it, nor for any once the fallback looks on a town: it could only be taken for the road. A
                        // town's view is read while the fallback has none, as it ranks over the road's: `better`)
                        const most = road ? EndShot.roadSeen(eye, yaw, pitch, lens, aspect, visible, road, open, ground, far, null) : 0;
                        // (never a town's view with the sky over it while none is found)
                        const eyeKey = `${ex},${eye.y},${ez}`;
                        let memo = memos.get(eyeKey);
                        if (!memo) memos.set(eyeKey, memo = { sky: new Map(), town: new Map(), clear: undefined });
                        // (a level view shows its sky in any case, and is chosen by the road alone)
                        const sky = valley && EndShot.skyMean(eye, yaw, pitch, lens, aspect, ground, memo.sky, land) <= T.skyOpenY * visible ? 1 : 0;
                        const sought = sky && valley && valley.houses.length && !(best && best.townIn && best.sky && best.big);
                        if (road && !sought && most < T.roadViewLeastM && (fromRoad || floor || (first && (first.townIn || !(valley && valley.houses.length))))) continue;
                        // (what is read along lines from the eye, whatever its aim, is read once for each eye: the
                        // skyline each way it looks, the town, the bikes in sight)
                        // (the skyline and the town read the land far off by `far`, as the road's sight lines do: the
                        // drawn ground looks for the ride's rows near, which cost most of the search)
                        if (valley && EndShot.skyY(eye, yaw, pitch, lens, ground, memo.sky, land) > T.skyMostY) continue;
                        if (valley && !memo.town.has(valley)) memo.town.set(valley, {});
                        if (valley && valley.houses.length && !EndShot.townSeen(eye, yaw, pitch, lens, aspect, valley, ground, memo.town.get(valley))) continue;
                        if (memo.clear === undefined) {
                            memo.clear = true;
                            for (const p of sights) {
                                if (EndShot.faceShare(faces, eye, p, 0) < 1 || EndShot.landShare(ground, eye, p, 0.05, 1.5) < 1 || (cars && cars.some(c => EndShot.carOn(c, eye, p)))) { memo.clear = false; break; }
                            }
                        }
                        if (!memo.clear) continue;
                        if (cars && EndShot.carsNear(cars, eye, yaw, pitch, lens, aspect, visible, T.carNear * flat)) continue;
                        // (the view in front: nothing stands in it for 80 m)
                        const cp = Math.cos(pitch);
                        const front = { x: eye.x - Math.sin(yaw) * cp * 80, y: eye.y + Math.sin(Math.max(pitch, -2 * r)) * 80, z: eye.z - Math.cos(yaw) * cp * 80 };
                        if (EndShot.faceShare(faces, eye, front, 0) < 1 || EndShot.landShare(ground, eye, front, 0.3, 0, 2) < 0.5) continue;
                        const pick = { eye, yaw, pitch, roll: 0, fov: lens, side, view: dir, hand: false, hfov: valley ? hfov : T.hfov, town: valley ? { ...valley.target, houses: valley.houses.length, list: valley.houses.map(o => o.house) } : null };
                        pick.tall = (hi - lo) / 2 >= T.bikeLeastY ? 1 : 0;
                        pick.townIn = valley && valley.houses.length ? 1 : 0;
                        // (and of two views of a town the one with the bikes larger: over Grindelwald they were specks before it.
                        // Of two views of a pass the road alone decides: the owner asked to see more of the roads)
                        pick.big = pick.townIn && (hi - lo) / 2 >= T.bikeGoodY ? 1 : 0;
                        pick.sky = sky;
                        pick.road = 0;
                        if (plain && !floor && !first) first = pick;
                        if (sky && !clear && !fromRoad && !floor && !T.roadDistances.includes(D) && !T.roadHfovs.includes(hfov) && !T.roadTownYs.includes(townY)) clear = pick;
                        // (no road read for a view that could not be better than the best so far)
                        if (!floor && best && rank(pick) < rank(best)) continue;
                        if (!road) {
                            if (sky || !valley) return pick;
                            if (better(pick, best)) best = pick;
                            continue;
                        }
                        pick.road = most;
                        pending.push({ pick, eyeKey, fromRoad, floor, plain, way: tryAt, at: pending.length });
                        }
                    }
                }
            }
        }
        if (pending.length) yield* settle();
        // (a view that shows less than roadViewLeastM of the road is not worth more than the first that fits, nor is
        // one that ranks under it, `better`, its road aside: the views pruned above for the road leave the fallback
        // as the one of its rank)
        if (first && best && rank(first) > rank(best)) return first;
        return best && (best.road >= T.roadViewLeastM || (first && rank(best) > rank(first))) ? best : first || best;
    }
}

// The camera of the shot: the chase camera's pose at the line, eased onto the follow camera behind the player, then
// craned to the composed view (`hold`). `from` {offset: {x, y, z} (the eye less the bike's place), yaw, pitch, roll,
// fov}; `ground(x, z)`; `faces(x, z, reach)` the walls and houses near; `craneAt` and `craneS` when the crane starts and
// how long it takes; `arcM` how high it goes on the way
EndShot.Camera = class {
    constructor({ from, hold, ground, faces = null, craneAt, craneS, arcM = 0 }) {
        const T = EndShot.TUNING;
        this.from = from;
        this.hold = hold;
        this.ground = ground;
        this.faces = faces;
        this.craneAt = craneAt;
        this.craneS = craneS;
        this.arcM = arcM;
        // The follow camera's boom: as long and as high as the chase camera's at the line, within reason
        this.back = Math.max(4.5, Math.min(14, Math.hypot(from.offset.x, from.offset.z)));
        this.up = Math.max(1.6, Math.min(8, from.offset.y));
        this.gaps = {};
        this.share = 1;
        this.T = T;
    }

    // The share of a boom behind `bike` turned to heading h that is clear of the walls, the houses and the land
    clearOf(bike, h) {
        const T = this.T;
        const head = { x: bike.x, y: bike.y + T.headM, z: bike.z };
        const end = { x: bike.x - Math.sin(h) * this.back, y: bike.y + this.up, z: bike.z - Math.cos(h) * this.back };
        const faces = this.faces ? this.faces(bike.x, bike.z, this.back + 8) : null;
        return { head, end, wall: EndShot.faceShare(faces, head, end, 0.3), hit: Math.min(EndShot.faceShare(faces, head, end, 0.3), EndShot.landShare(this.ground, head, end, T.clearM, 0, 0.5)) };
    }

    // The follow camera behind the bike ({x, y, z, heading}): its boom turned after the bike's heading, drawn in short of
    // a wall, a house or the land, and already drawing in for one that the boom will meet foreseeS on (`ahead`, the
    // bike then), so it is drawn in on its spring and not caught in a frame. `dt` 0 sets it where it is
    follow(bike, dt, ahead = null, soft = false) {
        const T = this.T;
        if (this.hs === undefined) {
            // (its first heading: the chase camera's boom, so its first place is the chase camera's own)
            const o = this.from.offset, l = Math.hypot(o.x, o.z);
            this.hs = l > 0.5 ? Math.atan2(-o.x, -o.z) : bike.heading;
            this.hr = 0;
        }
        if (dt > 0) {
            const w = T.turnRate, most = T.turnMostDegS * Math.PI / 180;
            this.hr += (w * w * EndShot.turn(this.hs, bike.heading) - 2 * w * this.hr) * dt;
            // (no faster than turnMostDegS: where the way turns round in a few metres, the spring swung the boom round
            // faster than a frame's turn may be)
            this.hr = Math.max(-most, Math.min(most, this.hr));
            this.hs += this.hr * dt;
        }
        // (its height follows the ground under the bike on a spring: where the way steps from the road onto a stop's
        // standing, or over the edge of a land triangle, the camera does not step with it)
        if (this.baseY === undefined || !(dt > 0)) { this.baseY = bike.y; this.baseRate = 0; } else {
            const w = 6;
            this.baseRate += (w * w * (bike.y - this.baseY) - 2 * w * this.baseRate) * dt;
            this.baseY += this.baseRate * dt;
        }
        bike = { ...bike, y: this.baseY };
        const fx = Math.sin(this.hs), fz = Math.cos(this.hs);
        const { head, end, hit, wall } = this.clearOf(bike, this.hs);
        const len = Math.hypot(end.x - head.x, end.y - head.y, end.z - head.z);
        // (the boom as it will be: the bike foreseeS on, the boom's heading carried on at its rate)
        const soon = ahead ? this.clearOf(ahead, this.hs + this.hr * T.foreseeS).hit : 1;
        const near = Math.min(hit, soon);
        const want = near < 1 ? Math.max(0.15, near - T.clearM / len) : 1;
        // (held at once short of a wall or a house only: the land is kept off by the shot's soft floor, and a bank that
        // stands over the boom's head, where the way steps up onto a stop, drew it in to the head in a frame)
        const hard = wall < 1 ? Math.max(0.1, wall - 0.25 / len) : 1;
        // (held while the crane goes: the camera has left the boom, and the boom's own draw in and out at the walls
        // and banks beside the way carried into the crane's path as kinks)
        if (!soft) {
            if (dt > 0) this.share += (want - this.share) * Math.min(1, (want < this.share ? T.boomIn : T.boomOut) * dt);
            else this.share = want;
            this.share = Math.min(this.share, hard);
        }
        const eye = { x: head.x + (end.x - head.x) * this.share, y: head.y + (end.y - head.y) * this.share, z: head.z + (end.z - head.z) * this.share };
        const look = { x: bike.x + fx * T.lookAheadM, y: bike.y + T.lookUpM, z: bike.z + fz * T.lookAheadM };
        return { ...eye, ...EndShot.aimOf(eye, look), roll: 0, fov: this.from.fov };
    }

    // Two poses blended by w; each angle's gap followed from frame to frame (a hold turned near 180 degrees from the
    // follow camera's aim would flip sides the shorter way round)
    mix(key, a, b, w) {
        const gap = (k, x, y) => {
            const raw = EndShot.turn(x, y), g = this.gaps;
            g[k] = g[k] === undefined ? raw : g[k] + EndShot.turn(g[k], raw);
            return g[k];
        };
        return {
            x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, z: a.z + (b.z - a.z) * w,
            yaw: a.yaw + gap(`${key}yaw`, a.yaw, b.yaw) * w, pitch: a.pitch + (b.pitch - a.pitch) * w,
            roll: a.roll + gap(`${key}roll`, a.roll, b.roll) * w, fov: a.fov + (b.fov - a.fov) * w
        };
    }

    // Where the way round the group starts ({x, y, z}): the follow camera's place as the crane begins, carried on a little at
    // its speed. Started from where the follow camera is now, the whole way swung round with the bike's turn into its bay
    leaves(near, u, dt) {
        const was = this.left;
        if (!(u > 0) || !was) { this.left = { x: near.x, y: near.y, z: near.z, vx: 0, vy: 0, vz: 0 }; if (was && dt > 0) Object.assign(this.left, { vx: (near.x - was.x) / dt, vy: (near.y - was.y) / dt, vz: (near.z - was.z) / dt }); } else if (dt > 0) {
            const keep = Math.exp(-dt / 0.5);
            for (const [k, v] of [['x', 'vx'], ['y', 'vy'], ['z', 'vz']]) { was[k] += was[v] * dt; was[v] *= keep; }
        }
        return this.left;
    }

    // The camera t seconds into the shot with the player's bike at `bike` ({x, y, z, heading}): {eye, yaw, pitch, roll,
    // fov, look}
    at(t, bike, dt, ahead = null) {
        const T = this.T, from = this.from;
        const chase = { x: bike.x + from.offset.x, y: bike.y + from.offset.y, z: bike.z + from.offset.z, yaw: from.yaw, pitch: from.pitch, roll: from.roll, fov: from.fov };
        const u = (t - this.craneAt) / this.craneS;
        const w1 = EndShot.ease(t / T.joinS), w2 = EndShot.ease(u);
        let c;
        if (w2 >= 1) c = { x: this.hold.eye.x, y: this.hold.eye.y, z: this.hold.eye.z, yaw: this.hold.yaw, pitch: this.hold.pitch, roll: 0, fov: this.hold.fov };
        else {
            const follow = this.follow(bike, dt, ahead, u > 0);
            const held = { x: this.hold.eye.x, y: this.hold.eye.y, z: this.hold.eye.z, yaw: this.hold.yaw, pitch: this.hold.pitch, roll: 0, fov: this.hold.fov };
            if (!(w2 > 0)) { this.gaps.holdyaw = undefined; this.gaps.holdroll = undefined; }
            const near = this.mix('join', chase, follow, w1);
            c = this.mix('hold', near, held, w2);
            // (the place by the crane's own path: up first, then across, EndShot.cranePlace; the aim, roll and lens by w2)
            const at = this.ring ? EndShot.ringPlace(this.leaves(near, u, dt), held, this.ring, u) : EndShot.cranePlace(near, held, u, this.arcM);
            c.x = at.x; c.y = at.y; c.z = at.z;
            // (round the group it looks at the group: what either end looks past it by is eased out and in. Blended from the
            // one aim to the other, the aim turned the shorter way while the eye went round the longer)
            if (this.ring) {
                const to = (eye) => EndShot.aimOf(eye, this.ring.about), aim = to(at), a = to(this.left), b = to(held);
                const out = 1 - EndShot.ease(u / 0.5), into = EndShot.ease((u - 0.5) / 0.5);
                c.yaw = aim.yaw + EndShot.turn(a.yaw, near.yaw) * out + EndShot.turn(b.yaw, held.yaw) * into;
                c.pitch = aim.pitch + (near.pitch - a.pitch) * out + (held.pitch - b.pitch) * into;
            }
            // (never under the land: a soft floor on a spring that follows the ground, eased in from none at the line
            // and out as the crane comes to the hold, which keeps its own clearance)
            let under = this.ground(c.x, c.z);
            if (Number.isFinite(under)) {
                // (the faster the camera goes across the land, the faster the spring: a long crane went 30 m/s over
                // land that rose under it and the spring at 6 lagged it into the hill; read with a hard limit, the ground
                // under a deck's edge kinked its path)
                const fast = this.lastX === undefined || !(dt > 0) ? 0 : Math.hypot(c.x - this.lastX, c.z - this.lastZ) / dt;
                // (and the land a moment ahead on its way, where it is higher: the spring lags land that rises under a
                // fast crane, and the Tremola's crane over the hairpins went half a metre into the hill)
                if (fast > 0) {
                    const ahead = this.ground(c.x + ((c.x - this.lastX) / dt) * T.floorAheadS, c.z + ((c.z - this.lastZ) / dt) * T.floorAheadS);
                    if (Number.isFinite(ahead) && ahead > under) under = ahead;
                }
                this.lastX = c.x;
                this.lastZ = c.z;
                if (this.floorY === undefined) { this.floorY = under; this.floorRate = 0; } else if (dt > 0) {
                    const w = Math.min(30, 6 + 0.6 * fast);
                    this.floorRate += (w * w * (under - this.floorY) - 2 * w * this.floorRate) * dt;
                    this.floorY += this.floorRate * dt;
                }
                under = this.floorY;
                // (held whole until the crane is near its end: a long crane comes down to the hold over the land)
                const share = w1 * (1 - EndShot.ease((u - 0.85) / 0.15)), knee = Math.max(1e-6, 0.6 * share);
                const floor = under + 1.2 * share, x = (c.y - floor) / knee;
                c.y = floor + knee * (x > 30 ? x : Math.log1p(Math.exp(x)));
            }
        }
        const cp = Math.cos(c.pitch);
        return { eye: { x: c.x, y: c.y, z: c.z }, yaw: c.yaw, pitch: c.pitch, roll: c.roll, fov: c.fov, look: { x: c.x - Math.sin(c.yaw) * cp * 10, y: c.y + Math.sin(c.pitch) * 10, z: c.z - Math.cos(c.yaw) * cp * 10 } };
    }
};
