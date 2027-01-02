// Roadworks: about half the checkpoints of a world ride are a Swiss roadworks site (Baustelle) on the straight after
// their station: one in a few (Roadworks.worksStations). The others are timing lines with nothing drawn.
//
//   end gates     at each end, on each verge, three red and white boards side by side on one foot frame (the board of
//                 the old checkpoint markers, a fifth taller: 2.45 m, five bands, red at the foot and the top, a silver strip on each white
//                 band). The group on the closed lane's side carries the red-bordered roadworks triangle on the face
//                 toward the traffic that arrives at that end. The boards stand GATE_AFTER_M past each way's stop line.
//                 A gate and a light stand on the verge clear of every wall, railing, parapet and drop
//                 (Roadworks.vergeRoom, vergeFit: one board, or none, on an open side with no room for three; the
//                 closed side's step in onto its lane), fitted again when the walls' plans arrive with the land
//   single lane   one lane is closed from the station (the entry gate) to the exit gate. The closed side is drawn from the station id
//                 (Roadworks.random), so it is the same on every ride and every restart. Leitbaken (red and white
//                 chevron boards on a black rubber foot) stand along the centre line, with a taper at each end out to
//                 the closed lane's edge; their chevrons point toward the open lane. A Swiss mobile traffic light
//                 stands at each entry at its stop line (STOP_M past the station), on the right of its traffic, in front
//                 of the boards, a panel under its lamps and a white stop line across its traffic's lane
//   repair zone   where the lane is fully closed (Roadworks.repairSpan: between the tapers, never under one) it has
//                 another surface (RoadSurface.setWorks: milled asphalt, fresh dark patches, a gravel strip at the
//                 edge, feathered into the old surface). The tapers keep the road's own surface
//   works         cones and barrier planks, and the works in GROUPS of things that belong together (a dig, surfacing,
//                 a stores area, a welfare corner, setts on a cobbled road), with open stretches of plain closed lane
//                 between two. Each site draws its groups, their order and their spacing from its own id
//                 (Roadworks.layout), no kind stands more often in one site than Roadworks.MOST allows, and a site
//                 never has the layout of the site before it, nor of any site before where its draws give another. Some of it is a ramp (a plank ramp, a steel plate up a
//                 gravel heap, a sand heap with a flat top)
//
// The checkpoint line is the station's own s, and the site begins there: the entry gate stands on it, the first stop
// line STOP_M past it, so the split is taken before the rider waits at the light or picks a way through the works.
// The importer puts a station only where a full site fits ahead (tools/world/stations.mjs), and where none does
// nothing is drawn; Roadworks.problems names such a site. A checkpoint is a timing line and nothing else: a rider who
// crashes goes on from where they crashed (Game.restartInPlace), in the open lane when that is inside a site.
//
// Contact (Roadworks.ride, from Vehicle.update; the player's bike alone): the markers (beacons, cones, barrier planks,
// the entry boards: FALLS) fall over away from the bike, to rest on the ground or against a wall, and lie there for the
// rest of the ride (Roadworks.knock, tipRest, rejoin, reset). The light ones (KNOCK_KEEP) are ridden through: the bike
// loses a little speed and wobbles. The entry boards, on posts, crash it. The other heavy things (the lights,
// the fence, the pallets, the roller, the digger, the sign and the rest of the plant and stores: ROLE) are solid
// exactly as drawn, their geometry's own box; the heaps, ramps and plates are ridden:
// the bike stands on the drawn surface, and leaves it where following it would need more than the game's jump gravity
// (Vehicle.updateJump), with the vertical speed the surface gave it, so a ramp throws it at its speed times its slope.
// The lane traffic keeps through a site (WorldRoute.laneWeight, laneTarget) and the stop lines (stopDistance) are here
// too, and the lights' cycle (Roadworks.update): green one way, amber, all red until the lane is clear, then the other.
class Roadworks {
    // A site's length, gate to gate: at least LENGTH_MIN_M (or the closure is skipped) and at most LENGTH_MAX_M. Each
    // site has a most of its own between LENGTH_SHORT_M and LENGTH_MAX_M (Roadworks.mostOf, from the station's id), so
    // some works are a short closure and some run on for half a kilometre where the road gives the room
    static get LENGTH_MIN_M() { return 64; }
    static get LENGTH_SHORT_M() { return 110; }
    static get LENGTH_MAX_M() { return 550; }
    // An end gate's board: its foot over the ground and the height of each of its five bands (2.45 m to its top)
    static get GATE_LOW_M() { return 0.1; }
    static get GATE_BAND_M() { return 0.47; }
    // The open stretch of plain closed lane between two groups of works (cones and surface only), drawn between these
    static get GROUP_GAP_M() { return [12, 30]; }
    // A group's first piece stands this far past the last one's start at the least, and the pieces of a group stand
    // PIECE_GAP_M apart (drawn between the two)
    static get PIECE_GAP_M() { return [1.2, 2.6]; }
    // The works start this far into the full width of the closed lane, past the planks across it; the first group may
    // stand up to LEAD_MAX_M further on where the lane gives the room
    static get WORKS_IN_M() { return 3; }
    static get LEAD_MAX_M() { return 10; }
    // The ramps' line in from the centre line, the clear lane kept after each ramp for the landing, and the room a
    // plate laid in that landing needs before the lane ends
    static get RAMP_LAT_M() { return 2.4; }
    // The strip the widest solid pieces need in from the closed lane's edge (the digger and the cabin), and the gap a
    // bike on the ramps' line keeps to a solid piece
    static get STRIP_M() { return 1.7; }
    static get LINE_CLEAR_M() { return 0.1; }
    static get LANDING_M() { return 9; }
    // The repair surface starts this far inside the closed lane's full width at each end: more than its ragged edge
    // reaches (RoadSurface.shader, roadWorksAt: 0.19 m of noise and a 0.12 m feather), so none of it lies under a taper
    static get REPAIR_INSET_M() { return 0.5; }
    // No stretch of the closed lane's full width longer than this is bare (outside every group of works): a group
    // that does not fit whole before the lane's end stands as far as the lane goes when the end would be barer. And
    // the least solid pieces a site's works hold (Roadworks.problems)
    static get BARE_MAX_M() { return 30; }
    static get TAIL_ROOM_M() { return 8; }
    static get SOLID_MIN() { return 3; }
    // How often a site draws again when its layout is the one of a site before it
    static get LAYOUT_DRAWS() { return 8; }

    // The most of a kind in one site, whatever its length. A group whose piece is at its most stands without it
    static get MOST() { return { digger: 2, roller: 2, compressor: 1, cabin: 1, toilet: 1, van: 1 }; }

    // What stands in the outer strip of the closed lane: each kind's length along the road, its centre in from the
    // closed lane's edge and, for a solid thing, its half width (a piece that would reach the ramps' line on a narrow
    // road is left out, so that line is clear of every solid thing from end to end), and the most a heap is turned
    static get PIECES() {
        return {
            digger: { length: 2.6, out: 0.8, wide: 0.75 }, roller: { length: 2.3, out: 0.75, wide: 0.6 }, pallets: { length: 1.3, out: 0.55, wide: 0.4 },
            heap: { length: 2.5, out: 1.0, turn: 0.6 }, fence: { length: 3.6, out: 0.2, wide: 0.13 }, sign: { length: 0.6, out: 0.5, wide: 0.33 },
            pipes: { length: 3.2, out: 0.75, wide: 0.62 }, kerbs: { length: 1.3, out: 0.55, wide: 0.4 }, compressor: { length: 2.2, out: 0.7, wide: 0.5 },
            cabin: { length: 3.2, out: 0.9, wide: 0.8 }, toilet: { length: 1.2, out: 0.7, wide: 0.58 }, van: { length: 3.9, out: 0.85, wide: 0.85 },
            setts: { length: 1.3, out: 0.55, wide: 0.4 }
        };
    }

    // The ramps and plates of the middle line: their length along the road
    static get RAMPS() { return { plankRamp: 3.2, plateRamp: 4.4, sandRamp: 5.2, plate: 2.4 }; }

    // The groups of works: `strip` the pieces along the outer strip in their order, `mid` the ramps of the middle line
    // (a 'plate' lies in the landing of the ramp before it), `extra` the pieces of which a group may have one more
    // somewhere along its strip, `on` the road surface a group belongs to ('asphalt' or 'cobbles'; none: any), `most`
    // how often it may stand in one site. A site's first group is one with a ramp
    static get GROUPS() {
        return {
            // A trench: the digger, its spoil, a fence along it and a steel plate up the spoil
            dig: { strip: ['fence', 'digger', 'heap'], extra: ['fence', 'sign', 'pallets'], mid: ['plateRamp', 'plate'] },
            // New surfacing: the roller, a heap of chippings, the sign and a heap of sand
            surfacing: { on: 'asphalt', strip: ['sign', 'roller', 'heap'], extra: ['pallets', 'compressor', 'heap'], mid: ['sandRamp'] },
            // The stores: pallets, a stack of pipes, kerb stones, the compressor, and planks up a trestle
            stores: { strip: ['pallets', 'pipes', 'kerbs', 'compressor'], extra: ['pallets', 'fence'], mid: ['plankRamp', 'plate'] },
            // The welfare corner: the site cabin, a portable toilet and a parked van
            welfare: { most: 1, strip: ['cabin', 'toilet', 'van'], extra: ['sign', 'fence'], mid: [] },
            // On a cobbled road: pallets of setts, kerb stones and the sand they are bedded in
            setts: { on: 'cobbles', strip: ['setts', 'kerbs', 'setts'], extra: ['pallets', 'setts'], mid: ['sandRamp', 'plate'] }
        };
    }
    // The taper's length out from the closed lane's edge to the centre line. It ends BLEND_M in from the stop line, where
    // the traffic is in the open lane (Roadworks.laneShare)
    static get TAPER_M() { return 16; }
    static get TAPER_LAG_M() { return 3; }
    // The station (the timing line) to its stop line and light
    static get STOP_M() { return 3; }
    // The stop line to the entry boards past it: the light stands at the line on the right of its traffic, in front of
    // the boards and the works, as a Swiss temporary signal does (it stood beside and behind the boards)
    static get GATE_AFTER_M() { return 4; }
    // Beacons: along the centre line about every BEACON_EVERY_M, every TAPER_EVERY_M in a taper, their centres
    // BEACON_LAT_M into the closed half (the rubber foot then stops 3 cm short of the centre line)
    static get BEACON_EVERY_M() { return 7; }
    static get TAPER_EVERY_M() { return 3.2; }
    static get BEACON_LAT_M() { return 0.28; }
    static get BEACON_HALF_M() { return 0.25; }
    // The narrowest open lane a closure may leave, and the tightest bend it may stand in (1/m: 50 m radius)
    static get OPEN_MIN_M() { return 3.2; }
    static get CURVE_MAX() { return 0.02; }
    // Metres from a ride junction a closure keeps, and from a bridge or a tunnel ahead of its exit gate
    static get JUNCTION_CLEAR_M() { return 25; }
    static get STRUCTURE_CLEAR_M() { return 6; }
    // Ride metres kept clear of works: the way to the rock arch and the hairpin on the Susten's west side
    static get KEPT() { return { 'susten-gadmen': [32010, 32055, 32100, 32145, 32190, 32235, 32280] }; }
    // A gate group's centre and a light's past the carriageway edge, on the drawn verge
    static get GROUP_OUT_M() { return 0.6; }
    static get LIGHT_OUT_M() { return 0.55; }
    // The gap a gate group or a light keeps to a retaining wall's coping where the verge is narrower than they need
    // (Roadworks.vergeOut: the 0.5 m coping took the verge's outer part and a gate stood half on it)
    static get COPING_CLEAR_M() { return 0.05; }
    // A site is drawn while the bike is within this many metres of it (in plan)
    static get REACH_M() { return 230; }
    // The digger's model (tools/blender/roadworks_digger.py): three levels, each inside the procedural digger's box,
    // which the physics and the layout keep reading. A digger is drawn at lod1 from the first distance from the bike
    // and at lod2 from the second (in plan); the procedural digger stands in until the file arrives, or if it fails
    static get DIGGER_FILE() { return 'assets/roadworks/digger.glb'; }
    static get DIGGER_LOD_M() { return [40, 110]; }
    // The works van's model (tools/blender/roadworks_van.py): three levels inside the procedural van's box, drawn as
    // the digger is, its glass lighter than the digger's so the cab's inside shows (VAN_GLASS_OPACITY)
    static get VAN_FILE() { return 'assets/roadworks/van.glb'; }
    static get VAN_LOD_M() { return [40, 110]; }
    // Each modelled kind: its file, the distances its levels change at, its glass's opacity, and `tones`, the share of its
    // colours that each level is drawn at: the mean of the light ones in the sun is not the finest one's
    static get MODELS() {
        return {
            digger: { file: Roadworks.DIGGER_FILE, lod: Roadworks.DIGGER_LOD_M, glass: Roadworks.GLASS_OPACITY, tones: [[1, 1, 1], [0.92, 0.92, 0.93], [0.86, 0.88, 0.93]] },
            van: { file: Roadworks.VAN_FILE, lod: Roadworks.VAN_LOD_M, glass: Roadworks.VAN_GLASS_OPACITY, env: Roadworks.VAN_GLASS_ENV, paint: Roadworks.VAN_PAINT, tones: [[1, 1, 1], [1, 1, 1], [0.87, 0.87, 0.88]] },
            // The welfare corner's toilet and cabin (tools/blender/roadworks_welfare.py): no see-through glass
            toilet: { file: 'assets/roadworks/toilet.glb', lod: [40, 110], glass: Roadworks.GLASS_OPACITY, tones: [[1, 1, 1], [1.09, 1.22, 1.3], [1.05, 1.09, 1.12]] },
            cabin: { file: 'assets/roadworks/cabin.glb', lod: [40, 110], glass: Roadworks.GLASS_OPACITY, tones: [[1, 1, 1], [1.08, 1.08, 1.07], [0.93, 0.92, 0.92]] },
            // The road roller (tools/blender/roadworks_roller.py)
            roller: { file: 'assets/roadworks/roller.glb', lod: [40, 110], glass: Roadworks.GLASS_OPACITY, tones: [[1, 1, 1], [1, 1, 1], [1, 1, 1]] }
        };
    }
    // The lights: green for GREEN_S, amber for AMBER_S, then all red for as long as a car at CLEAR_SPEED_MS (the
    // slowest car's lane speed) needs to clear the single lane from a rolling start, plus CLEAR_LAG_S; and longer while
    // anything is still in the lane
    static get GREEN_S() { return 20; }
    static get AMBER_S() { return 3; }
    static get CLEAR_SPEED_MS() { return 6; }
    static get CLEAR_LAG_S() { return 4; }
    // The bike's half width for contact, and the most a knock costs of its speed
    static get BIKE_R() { return 0.35; }
    // Traffic: half lengths of a car and a rider, the gap a queue keeps, and the speed under which a vehicle at a
    // turning light stops rather than goes on through
    static get CAR_HALF_M() { return 2.3; }
    static get BIKE_HALF_M() { return 1.1; }
    static get QUEUE_GAP_M() { return 1.5; }
    // How far before a single lane the traffic starts to read the rider as one of the queue (Roadworks.riderEntry)
    static get RIDER_QUEUE_M() { return 60; }
    static get RIDER_IN_M() { return 1; }
    // How far a vehicle's front may stand over a stop line and still be held at it, not in the lane: a vehicle braked
    // to the line stops on it to within float error, and counted in the lane it held both lights red for ever
    static get LINE_SLACK_M() { return 0.01; }
    static get COMMIT_SPEED_MS() { return 2; }
    // The lane traffic drives through a site blends to the open lane over BLEND_M in from each stop line, inside the
    // site: a vehicle that waits at a light stands in its own lane, and one that leaves is back in its own lane at the
    // far stop line, beside the queue there. Blended before the line, the queue stood in the open lane and whoever
    // came out of the single lane met its first car head-on
    static get BLEND_M() { return 22; }

    // How much of the way to the open lane's middle the traffic is at s (0 its own lane, 1 the open lane)
    static laneShare(site, s) {
        if (s <= site.stopIn || s >= site.stopOut) return 0;
        return Roadworks.smooth(Math.min(1, (s - site.stopIn) / Roadworks.BLEND_M, (site.stopOut - s) / Roadworks.BLEND_M));
    }
    // Gravity a ridden surface may ask of the bike before it leaves it: the world's flight's own (Vehicle.AIR)
    static get LEAVE_G() { return typeof Vehicle !== 'undefined' && Vehicle.AIR ? Vehicle.AIR.gravity : 9.81; }

    // A seeded random in [0, 1) (mulberry32): the same station id gives the same site on every ride
    static random(seed) {
        let a = seed >>> 0;
        return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    static seedOf(id) {
        return (Math.imul((id | 0) + 1, 2654435761) ^ 0x5bd1e995) >>> 0;
    }

    // The closed side of the station with this id: Route.LEFT or Route.RIGHT
    static closedSide(id) {
        return Roadworks.random(Roadworks.seedOf(id))() < 0.5 ? Route.LEFT : Route.RIGHT;
    }

    static smooth(t) {
        const x = Math.max(0, Math.min(1, t));
        return x * x * (3 - 2 * x);
    }

    // Every checkpoint station as a site: [{id, s, side, open, closed, reason, s0, s1, ...}] (no THREE: the node tests read it)
    static plan(route, stations, junctionS = []) {
        const sites = [];
        // (the layouts of the closed sites so far, the last one the site just before)
        const before = [];
        for (const st of stations) {
            const site = Roadworks.site(route, st, junctionS, before);
            if (site.closed) before.push(site.layout);
            sites.push(site);
        }
        return sites;
    }

    // The most metres the site of the station with this id may run: its own draw between the short closure and the
    // longest (a seed of its own, so the closed side and the layout keep their draws)
    static mostOf(id) {
        const t = Roadworks.random(Roadworks.seedOf(id) ^ 0x9e3779b9)();
        return Math.round(Roadworks.LENGTH_SHORT_M + (Roadworks.LENGTH_MAX_M - Roadworks.LENGTH_SHORT_M) * t);
    }

    // Where a closure may run on from the station: how many metres ahead stay straight enough, wide enough for the
    // open lane, clear of a junction and out of a tunnel or gallery, and the reason the stretch ends
    static stretch(route, s, junctionS, most = Roadworks.LENGTH_MAX_M) {
        const p = {};
        const why = (at) => {
            // (a structure STRUCTURE_CLEAR_M ahead too: the verge narrows toward a bridge or a tunnel over the row before
            // it, and an end gate there had no verge to stand on)
            for (const ahead of [Roadworks.STRUCTURE_CLEAR_M, 0]) {
                route.sample(Math.min(route.length, at + ahead), p);
                if (p.flags && (p.flags.tunnel || p.flags.gallery)) return 'a tunnel';
                if (p.flags && p.flags.bridge) return 'a bridge';
            }
            if (junctionS.some(j => Math.abs(j - at) < Roadworks.JUNCTION_CLEAR_M)) return 'a junction';
            const k = Math.abs(route.curvatureAt(at - 4, 8));
            if (k >= Roadworks.CURVE_MAX) return `a bend of ${Math.round(1 / k)} m radius`;
            const open = p.width / 2 - Roadworks.BEACON_HALF_M + Roadworks.BEACON_LAT_M;
            if (open < Roadworks.OPEN_MIN_M) return `a road that leaves an open lane of ${open.toFixed(2)} m`;
            return null;
        };
        let on = 0, reason = why(s);
        while (!reason && on < most && s + on + 1 <= route.length) {
            reason = why(s + on + 1);
            if (!reason) on++;
        }
        return { on, reason: on >= most ? null : reason || 'the end of the ride' };
    }

    // `before` holds the layouts of the closed sites before this one along the ride (or the one layout of the site just
    // before): this one takes none of them where its draws give another, and never the last
    static site(route, st, junctionS, before = null) {
        const rand = Roadworks.random(Roadworks.seedOf(st.id));
        const side = rand() < 0.5 ? Route.LEFT : Route.RIGHT;
        const p = route.sample(st.s, {});
        const most = Roadworks.mostOf(st.id);
        const { on, reason } = Roadworks.stretch(route, st.s, junctionS, most);
        const length = Math.min(most, on);
        const site = { id: st.id, s: st.s, side, open: -side, closed: false, reason: null, s0: st.s, rand, most };
        // The narrowest carriageway over the site, and the open lane it leaves (centre line to its edge, past the beacons' feet)
        let half = p.width / 2;
        for (let d = 0; d <= length; d += 4) half = Math.min(half, route.sample(st.s + d, {}).width / 2);
        site.half = half;
        site.openWidth = half - Roadworks.BEACON_HALF_M + Roadworks.BEACON_LAT_M;
        if (length < Roadworks.LENGTH_MIN_M) {
            site.reason = `the straight after it is ${on} m long (it ends at ${reason}), under the ${Roadworks.LENGTH_MIN_M} m a closure needs`;
        } else if (site.openWidth < Roadworks.OPEN_MIN_M) {
            site.reason = `the open lane would be ${site.openWidth.toFixed(2)} m wide, under ${Roadworks.OPEN_MIN_M} m`;
        } else {
            site.closed = true;
        }
        if (!site.closed) {
            // No room for a closed lane: the plan keeps the station and its reason (problems), and nothing is drawn of it
            site.s1 = Math.min(route.length, st.s + 24);
            site.gates = [];
            site.lights = [];
            site.items = [];
            return site;
        }
        const s0 = st.s, s1 = st.s + length;
        Object.assign(site, { s0, s1, length });
        site.stopIn = s0 + Roadworks.STOP_M;
        site.stopOut = s1 - Roadworks.STOP_M;
        // (the taper closes the lane TAPER_LAG_M after the traffic has left it: on a narrow road a car still on its way
        // across came within a hand of the taper's beacons)
        site.sb = site.stopIn + Roadworks.BLEND_M + Roadworks.TAPER_LAG_M;
        site.sa = site.sb - Roadworks.TAPER_M;
        site.sc = site.stopOut - Roadworks.BLEND_M - Roadworks.TAPER_LAG_M;
        site.sd = site.sc + Roadworks.TAPER_M;
        // The lane both directions drive in the single lane: the middle of the open lane
        site.laneLat = site.open * half / 2;
        // The entry boards of each way stand GATE_AFTER_M past its stop line, so its light is in front of them
        site.gates = [{ s: site.stopIn + Roadworks.GATE_AFTER_M, facing: 1 }, { s: site.stopOut - Roadworks.GATE_AFTER_M, facing: -1 }];
        // Each light at its stop line on the right of its traffic (lateral +1 is the ride's left: the right of the way
        // toward increasing s is -1), on the verge of the road as wide as it is there (over a long site the road's
        // width changes, and a light placed by the site's narrowest width stood in the lane where the road was wider)
        const halfAt = s => route.sample(s, {}).width / 2;
        site.lights = [
            { s: site.stopIn, lat: Route.RIGHT * (halfAt(site.stopIn) + Roadworks.LIGHT_OUT_M), side: Route.RIGHT, facing: 1, direction: 1 },
            { s: site.stopOut, lat: Route.LEFT * (halfAt(site.stopOut) + Roadworks.LIGHT_OUT_M), side: Route.LEFT, facing: -1, direction: -1 }
        ];
        // The road the works stand on: cobbles where most of the closed lane is cobbled (the groups' `on`)
        let cobbled = 0, samples = 0;
        for (let s = site.sb; s <= site.sc; s += 4, samples++) if ((route.sample(s, {}).flags || {}).cobbles) cobbled++;
        site.surface = cobbled * 2 > samples ? 'cobbles' : 'asphalt';
        const earlier = Array.isArray(before) ? before : before === null ? [] : [before];
        const last = earlier[earlier.length - 1];
        let spare = null;
        for (let draw = 0; draw < Roadworks.LAYOUT_DRAWS; draw++) {
            site.items = Roadworks.layout(site, draw);
            if (!earlier.includes(site.layout)) { spare = null; break; }
            // (a short lane has few layouts to draw: the first that is not its neighbour's stands if none is new)
            if (spare === null && site.layout !== last) spare = draw;
        }
        if (spare !== null) site.items = Roadworks.layout(site, spare);
        // The light cycle: the all-red phase clears the single lane at the slowest car's speed from a rolling start
        const lane = site.stopOut - site.stopIn + 2 * Roadworks.CAR_HALF_M;
        site.redS = Math.ceil(lane / Roadworks.CLEAR_SPEED_MS + Roadworks.CLEAR_LAG_S);
        site.cycleS = 2 * (Roadworks.GREEN_S + Roadworks.AMBER_S + site.redS);
        // (a seed of its own: the layout's draws do not move a site's lights)
        site.phaseOffsetS = Math.floor(Roadworks.random(Roadworks.seedOf(st.id) ^ 0x85ebca6b)() * site.cycleS);
        return site;
    }

    // The closed lane's lateral at s: from the closed edge (taper start) in to the beacon line, along it, and out again
    static beaconLat(site, s) {
        const edge = site.half - 0.35, line = Roadworks.BEACON_LAT_M;
        let t = 1;
        if (s < site.sb) t = (s - site.sa) / (site.sb - site.sa);
        else if (s > site.sc) t = (site.sd - s) / (site.sd - site.sc);
        t = Math.max(0, Math.min(1, t));
        return site.side * (edge + (line - edge) * t);
    }

    // The stretch of a closed site that has the repair surface, [from, to] along the ride: the lane's full width less
    // REPAIR_INSET_M at each end. Under the tapers the surface is the road's own, drawn and ridden (the bike reads no
    // grip from a site: Vehicle.syncWorldSurface)
    static repairSpan(site) {
        return [site.sb + Roadworks.REPAIR_INSET_M, site.sc - Roadworks.REPAIR_INSET_M];
    }

    // What stands in the closed lane, as {kind, s, lat, yaw}: the beacons, cones along its edge, and in its full width
    // (sb to sc) the barrier planks across it and the works in groups (GROUPS): each group's pieces along the outer
    // strip, its ramps on the middle line with a clear landing after each, and plain lane between two groups. The
    // groups, their order, which way round each stands and every spacing come from the site's id and `draw` (a site
    // draws again when its layout is its neighbour's). Sets site.groups ([{name, s0, s1, flip, strip1}]: `strip1`
    // where its strip ends, `s1` where its last thing or landing does) and site.layout
    static layout(site, draw = 0) {
        const items = [];
        const side = site.side, half = site.half;
        const rand = Roadworks.random((Roadworks.seedOf(site.id) ^ 0xc2b2ae35) + Math.imul(draw, 0x27d4eb2f));
        const add = (kind, s, lat, yaw = 0) => items.push({ kind, s, lat: side * lat, yaw });
        const beacon = (s) => items.push({ kind: 'beacon', s, lat: Roadworks.beaconLat(site, s), yaw: 0 });
        for (let s = site.sa; s < site.sb - 0.5; s += Roadworks.TAPER_EVERY_M) beacon(s);
        const core = site.sc - site.sb;
        const n = Math.max(1, Math.round(core / Roadworks.BEACON_EVERY_M));
        for (let k = 0; k <= n; k++) beacon(site.sb + core * k / n);
        for (let s = site.sd; s > site.sc + 0.5; s -= Roadworks.TAPER_EVERY_M) beacon(s);
        // Cones: along the closed lane's edge in the tapers, and inside the beacon line in its full width (the works
        // have the edge there), clear of the plate across the lane at its start
        for (let s = site.sa + 2; s <= site.sd - 2; s += 9) {
            if (s < site.sb || s > site.sc) add('cone', s, half - 0.45);
            else if (Math.abs(s - (site.sb + 3)) > 1.4) add('cone', s, 1.0);
        }
        // The planks across the lane at the start of its full width, and a plate across it behind them
        add('planks', site.sb + 1.2, 2.1, Math.PI / 2);
        add('plate', site.sb + 3, 1.25, Math.PI / 2);

        const G = Roadworks.GROUPS, P = Roadworks.PIECES, R = Roadworks.RAMPS, most = Roadworks.MOST;
        const between = ([low, high]) => low + (high - low) * rand();
        const shuffled = (list) => {
            const out = list.slice();
            for (let i = out.length - 1; i > 0; i--) {
                const j = Math.floor(rand() * (i + 1));
                [out[i], out[j]] = [out[j], out[i]];
            }
            return out;
        };
        const ramped = name => G[name].mid.some(kind => kind !== 'plate');
        const names = Object.keys(G).filter(name => !G[name].on || G[name].on === site.surface);
        // The order the groups come in: every group once before any comes again, the first of all one with a ramp
        let order = shuffled(names);
        const lead = order.findIndex(ramped);
        if (lead > 0) order.unshift(order.splice(lead, 1)[0]);
        const stood = {}, count = {};
        let turn = 0;
        const next = () => {
            for (let tries = 0; tries < names.length * 2; tries++) {
                if (turn === order.length) {
                    // (again in another order, not starting with the group that has just stood)
                    const last = order[order.length - 1];
                    order = shuffled(names);
                    if (order.length > 1 && order[0] === last) order.push(order.shift());
                    turn = 0;
                }
                const name = order[turn++];
                if ((stood[name] || 0) < (G[name].most || Infinity)) return name;
            }
            return null;
        };
        const end = site.sc - 1;
        const groups = [];
        const solid = () => items.filter(item => P[item.kind] && P[item.kind].wide).length;
        let at = site.sb + Roadworks.WORKS_IN_M;
        // The ramps' line: at RAMP_LAT_M, or nearer the centre line where the road is too narrow to hold the strip
        // beside it, but never so near that a ramp reaches the beacons' feet
        const reach = Roadworks.BIKE_R + Roadworks.LINE_CLEAR_M;
        const rampLat = Math.max(Roadworks.BEACON_LAT_M + Roadworks.BEACON_HALF_M + 1, Math.min(Roadworks.RAMP_LAT_M, half - Roadworks.STRIP_M - reach));
        const clear = kind => !P[kind].wide || half - P[kind].out - P[kind].wide >= rampLat + reach - 1e-9;
        site.rampLat = rampLat;
        while (at + 4 < end) {
            const name = next();
            if (!name) break;
            const group = G[name];
            const flip = rand() < 0.5;
            const pieces = flip ? group.strip.slice().reverse() : group.strip.slice();
            // One of its extras, or none, anywhere along the strip
            const extra = Math.floor(rand() * ((group.extra || []).length + 1)), where = Math.floor(rand() * (pieces.length + 1));
            if (extra < (group.extra || []).length) pieces.splice(where, 0, group.extra[extra]);
            const held = {};
            const strip = pieces.filter(kind => clear(kind) && (count[kind] || 0) + (held[kind] = (held[kind] || 0) + 1) <= (most[kind] || Infinity));
            const gaps = strip.map(() => between(Roadworks.PIECE_GAP_M));
            const length = strip.reduce((sum, kind, i) => sum + P[kind].length + gaps[i], 0);
            // A group after the first stands whole, or not at all where the lane then ends bare for BARE_MAX_M at the
            // most and the site has its SOLID_MIN solid pieces; else it stands as far as the lane goes, as the first does
            if (groups.length && at + length > end && site.sc - groups[groups.length - 1].s1 <= Roadworks.BARE_MAX_M && solid() >= Roadworks.SOLID_MIN) break;
            if (!groups.length) at += rand() * Math.min(Roadworks.LEAD_MAX_M, Math.max(0, end - at - Math.max(length, 3 + (R[group.mid[0]] || 0) + Roadworks.LANDING_M)));
            const s0 = at;
            let s1 = at;
            strip.forEach((kind, i) => {
                const piece = P[kind];
                if (at + piece.length > end) return;
                add(kind, at + piece.length / 2, half - piece.out, piece.turn ? (rand() - 0.5) * piece.turn : 0);
                count[kind] = (count[kind] || 0) + 1;
                at += piece.length + gaps[i];
                s1 = at - gaps[i];
            });
            const stripS1 = s1;
            // The middle line: each ramp with LANDING_M of clear lane after it, a plate in that landing
            let s = s0 + 3, landed = null;
            for (const kind of group.mid) {
                if (kind === 'plate') {
                    if (landed !== null && landed + Roadworks.LANDING_M + R.plate + 4 < site.sc) add('plate', landed + Roadworks.LANDING_M / 2, rampLat, 0);
                    continue;
                }
                if (s + R[kind] + Roadworks.LANDING_M > site.sc) break;
                add(kind, s + R[kind] / 2, rampLat);
                s += R[kind] + Roadworks.LANDING_M;
                landed = s - Roadworks.LANDING_M;
                s1 = Math.max(s1, s);
            }
            // (a group of which nothing found room is no group)
            if (s1 === s0) break;
            stood[name] = (stood[name] || 0) + 1;
            groups.push({ name, s0, s1, flip, strip1: stripS1 });
            // The plain lane to the next group, from this one's last thing. Where the lane would end bare for longer
            // than BARE_MAX_M, the next group starts with TAIL_ROOM_M of lane left, so some of it stands
            let gap = between(Roadworks.GROUP_GAP_M);
            if (site.sc - s1 > Roadworks.BARE_MAX_M) gap = Math.min(gap, end - s1 - Roadworks.TAIL_ROOM_M);
            at = s1 + gap;
        }
        // A site still short of its solid pieces (a short lane, a small group) has pallets stood after a group's
        // strip, the last group's first, where the lane or the plain stretch to the next group gives the room
        for (let i = groups.length - 1; i >= 0; i--) {
            const group = groups[i];
            const limit = i + 1 < groups.length ? groups[i + 1].s0 - Roadworks.GROUP_GAP_M[0] : end;
            for (let s = group.strip1; solid() < Roadworks.SOLID_MIN && clear('pallets');) {
                s += between(Roadworks.PIECE_GAP_M);
                if (s + P.pallets.length > limit) break;
                add('pallets', s + P.pallets.length / 2, half - P.pallets.out);
                s += P.pallets.length;
                group.s1 = Math.max(group.s1, s);
            }
        }
        site.groups = groups;
        site.layout = groups.map(group => group.name).join(' ');
        return items;
    }

    // The longest stretch of a closed site's full-width lane that is outside every group of works, in metres
    static bare(site) {
        let from = site.sb, longest = 0;
        for (const group of site.groups || []) {
            longest = Math.max(longest, group.s0 - from);
            from = Math.max(from, group.s1);
        }
        return Math.max(longest, site.sc - from);
    }

    // The solid pieces of a site's works (the plant and the stores: not the gates, the lights or the beacons)
    static solid(site) {
        const pieces = Roadworks.PIECES;
        return (site.items || []).filter(item => pieces[item.kind] && pieces[item.kind].wide).length;
    }

    // Why a checkpoint's site is not real roadworks, as a list of sentences (none: it is): no lane closed, no group
    // of works, under SOLID_MIN solid pieces, or a bare stretch over BARE_MAX_M
    static problems(site) {
        if (!site.closed) return [`no lane is closed: ${site.reason}`];
        const out = [];
        const core = Math.round(site.sc - site.sb);
        if (!(site.groups || []).length) out.push(`no works stand in its closed lane of ${core} m`);
        const solid = Roadworks.solid(site);
        if (solid < Roadworks.SOLID_MIN) out.push(`${solid} solid pieces in its closed lane of ${core} m, under ${Roadworks.SOLID_MIN}`);
        const bare = Roadworks.bare(site);
        if (bare > Roadworks.BARE_MAX_M + 1e-6) out.push(`${bare.toFixed(1)} m of its closed lane is bare, over ${Roadworks.BARE_MAX_M} m`);
        return out;
    }

    // The ride's stations that are checkpoints (every station but the start and the finish)
    static checkpointStations(stations) {
        return stations.slice(1, -1);
    }

    // The least ride distance (m) between one site and the next. The timing lines are not shown and say nothing of the
    // works: a site stands at a line only because a line is where the ride has a station to place it at
    static get SITE_GAP_M() { return 6000; }

    // The checkpoints that carry a roadworks site: the first from a start drawn from the leg's first checkpoint's id (a
    // seed of its own), then each one SITE_GAP_M or more on from the last, so a few to a leg, and the same on every ride,
    // restart and ghost. A leg with checkpoints has one site at least. The others are timing lines with nothing drawn
    // (the owner, 2026-12-04: "split by some sensible distance, decouple from the roadworks")
    static worksStations(checkpoints) {
        if (!checkpoints.length) return [];
        const first = Roadworks.random(Roadworks.seedOf(checkpoints[0].id) ^ 0x27d4eb2f)() < 0.5 ? 0 : 1;
        const chosen = [];
        for (const st of checkpoints.slice(first)) if (!chosen.length || st.s - chosen[chosen.length - 1].s >= Roadworks.SITE_GAP_M) chosen.push(st);
        return chosen.length ? chosen : [checkpoints[0]];
    }

    constructor(env, stations) {
        this.env = env;
        this.route = env.route;
        const junctionS = [];
        for (const j of (env.graph && env.graph.junctions) || []) for (const pass of j.passes) junctionS.push(pass.sIn);
        // (and off what a photo of the owner's shows: read as a junction there, no works begin or reach it)
        junctionS.push(...(Roadworks.KEPT[env.stage && env.stage.id] || []));
        // (a station with no room for a closed lane gets nothing: its boards alone at the roadside had no works behind them)
        this.sites = env.trail ? [] : Roadworks.plan(this.route, Roadworks.worksStations(Roadworks.checkpointStations(stations || [])), junctionS).filter(site => site.closed);
        this.closed = this.sites.filter(site => site.closed);
        this.clock = 0;
        this.occupied = new Map();
        this.laneShift();
        if (typeof THREE !== 'undefined') this.build();
    }

    // The lane traffic drives (WorldRoute.laneCurve): each row near a closed site blends from its own lane to the
    // open lane's middle over BLEND_M in from each stop line (Roadworks.laneShare), and holds it between them
    laneShift() {
        const pts = this.route.points;
        const weight = new Float32Array(pts.length), target = new Float32Array(pts.length);
        for (const site of this.closed) {
            for (let k = this.route.indexAt(Math.max(0, site.stopIn)); k < pts.length && pts[k].s <= site.stopOut; k++) {
                const w = Roadworks.laneShare(site, pts[k].s);
                if (w > weight[k]) { weight[k] = w; target[k] = site.laneLat; }
            }
        }
        this.route.laneWeight = weight;
        this.route.laneTarget = target;
    }

    // The light's state for traffic going in `direction` at a site: 'green', 'amber' or 'red'
    light(site, direction) {
        const phase = this.phase(site).index;
        if (phase === 0) return direction > 0 ? 'green' : 'red';
        if (phase === 1) return direction > 0 ? 'amber' : 'red';
        if (phase === 3) return direction < 0 ? 'green' : 'red';
        if (phase === 4) return direction < 0 ? 'amber' : 'red';
        return 'red';
    }

    // The phase a site is in: 0 green one way (toward increasing s), 1 amber, 2 all red, 3 green the other way, 4 amber,
    // 5 all red. Each site holds its own timer, which an all-red phase cannot leave while the lane holds a vehicle
    phase(site) {
        if (!site.timer) site.timer = { index: 0, left: 0, started: false };
        if (!site.timer.started) {
            // Start each site part way through its cycle (seeded), so they are not all in step
            site.timer.started = true;
            let t = site.phaseOffsetS % site.cycleS;
            let index = 0;
            while (t >= this.phaseLength(site, index)) { t -= this.phaseLength(site, index); index = (index + 1) % 6; }
            site.timer.index = index;
            site.timer.left = this.phaseLength(site, index) - t;
        }
        return site.timer;
    }

    phaseLength(site, index) {
        return index === 0 || index === 3 ? Roadworks.GREEN_S : index === 1 || index === 4 ? Roadworks.AMBER_S : site.redS;
    }

    // Advances the lights by dt seconds
    step(dt) {
        if (!(dt > 0)) return;
        this.clock += dt;
        for (const site of this.closed) {
            const timer = this.phase(site);
            timer.left -= dt;
            this.sense(site, timer);
            while (timer.left <= 0) {
                // All red ends only once the single lane is empty (Traffic tells occupy what is in it)
                if ((timer.index === 2 || timer.index === 5) && this.occupied.get(site.id)) { timer.left = 0; break; }
                timer.index = (timer.index + 1) % 6;
                timer.left += this.phaseLength(site, timer.index);
                this.lampsDirty = true;
            }
        }
    }

    // The lights see who comes, as a mobile light's sensor does: a green nobody uses ends once GREEN_LEAST_S of it have
    // passed and somebody waits at the other end, one nobody waits against stays, and the all-red phase ends as soon as the
    // lane has stood empty past its first seconds. On the clock alone a rider stood up to three minutes before an empty
    // lane (the play-through of 2027-01-01: on six legs of ten a queue stood longer than 40 s). Each phase's length stays
    // the longest it lasts. Nothing is sensed before the traffic has told who is about (occupy)
    static get GREEN_LEAST_S() { return 7; }
    static get SENSE_M() { return 80; }
    sense(site, timer) {
        const near = site.near;
        if (!near) return;
        const k = timer.index;
        if (k === 0 || k === 3) {
            const mine = k === 0 ? near[0] : near[1], other = k === 0 ? near[1] : near[0];
            if (!other) timer.left = Math.max(timer.left, 0.5);
            else if (!mine && Roadworks.GREEN_S - timer.left >= Roadworks.GREEN_LEAST_S) timer.left = 0;
        } else if ((k === 2 || k === 5) && !this.occupied.get(site.id) && site.redS - timer.left >= Roadworks.CLEAR_LAG_S) timer.left = 0;
    }

    // The vehicles traffic moves this frame: [{s, direction, half}]. Records what is in each single lane (between its
    // stop lines), which holds an all-red phase until the lane is clear
    occupy(vehicles) {
        for (const site of this.closed) {
            let n = 0;
            const near = site.near || (site.near = [0, 0]);
            near[0] = near[1] = 0;
            for (const v of vehicles) {
                const gap = v.direction > 0 ? site.stopIn - v.s : v.s - site.stopOut;
                if (gap > -v.half && gap < Roadworks.SENSE_M) near[v.direction > 0 ? 0 : 1]++;
                // (the rider only once past a stop line by RIDER_IN_M: a rider who waits with the wheel on the line is
                // not in the lane, and counted there held its own light red for ever)
                const half = v.rider ? -Roadworks.RIDER_IN_M : v.half;
                const slack = Roadworks.LINE_SLACK_M;
                if (v.s + half > site.stopIn + slack && v.s - half < site.stopOut - slack) n++;
            }
            this.occupied.set(site.id, n);
        }
    }

    // The metres a vehicle at s going in `direction` (front `half` metres ahead of s), at `speed` and able to brake at
    // `brake`, may still move before it must stand at a stop line: Infinity when no light holds it. A vehicle past its
    // stop line is never held; one that was too near to stop when its light left green, or that cannot stop at the line
    // at `brake` while its light is amber (committed), goes on through. The site that holds it is vehicle.roadworksHold
    stopDistance(vehicle, s, direction, half, speed, brake) {
        let best = Infinity;
        vehicle.roadworksHold = null;
        for (const site of this.closed) {
            const line = direction > 0 ? site.stopIn : site.stopOut;
            const d = (line - (s + direction * half)) * direction;
            if (d < -Roadworks.LINE_SLACK_M || d > 200) {
                if (vehicle.roadworksCommit === site.id && d > 200) vehicle.roadworksCommit = null;
                continue;
            }
            const stopping = speed * speed / (2 * brake);
            if (vehicle.roadworksCommit === site.id && d > stopping + 5) vehicle.roadworksCommit = null;
            const state = this.light(site, direction);
            if (state === 'green') {
                if (speed >= Roadworks.COMMIT_SPEED_MS && d <= stopping + 0.5) vehicle.roadworksCommit = site.id;
                continue;
            }
            // (a real bike cannot stop in an instant: one that cannot stop at the line by its braking goes through on
            // amber, as a rider does; the far light stays red until its lane is clear)
            if (state === 'amber' && vehicle.roadworksCommit !== site.id && speed >= Roadworks.COMMIT_SPEED_MS && d <= stopping) vehicle.roadworksCommit = site.id;
            if (vehicle.roadworksCommit === site.id) continue;
            if (Math.max(0, d) < best) vehicle.roadworksHold = site.id;
            best = Math.min(best, Math.max(0, d));
        }
        return best;
    }

    // The closed site whose single lane holds s (stopIn to stopOut), or null
    siteAt(s, margin = 0) {
        for (const site of this.closed) if (s >= site.stopIn - margin && s <= site.stopOut + margin) return site;
        return null;
    }

    // A place for a vehicle at s going in `direction` that is out of every single lane: s itself, or the nearest
    // place before the lane's entry in its direction of travel (so it queues at its light)
    clearOf(s, direction, half) {
        for (const site of this.closed) {
            if (s + half > site.stopIn - 1 && s - half < site.stopOut + 1) return direction > 0 ? site.stopIn - half - 6 : site.stopOut + half + 6;
        }
        return s;
    }

    // Whether a rider passing should hold off: a single lane within `ahead` metres in its direction of travel
    siteAhead(s, direction, ahead) {
        for (const site of this.closed) {
            const near = direction > 0 ? site.stopIn - s : s - site.stopOut;
            const inside = s > site.stopIn - Roadworks.BLEND_M && s < site.stopOut + Roadworks.BLEND_M;
            if (inside || (near > 0 && near < ahead)) return site;
        }
        return null;
    }

    // The lateral a pilot rides at s: its own, or the open lane's middle through a closed site (blended as traffic's)
    pilotLane(s, own = 0) {
        for (const site of this.closed) {
            if (s <= site.stopIn || s >= site.stopOut) continue;
            return own + (site.laneLat - own) * Roadworks.laneShare(site, s);
        }
        return own;
    }

    // Metres a pilot going toward increasing s has until a stop line it must stop at (red or amber ahead), else Infinity
    pilotStop(s) {
        for (const site of this.closed) {
            const d = site.stopIn - s;
            if (d < 0 || d > 150) continue;
            if (this.light(site, 1) !== 'green') return d;
        }
        return Infinity;
    }

    // ---- what is drawn and what it does

    // The atlas of printed faces, drawn in code: the roadworks triangle (a red border, a figure digging at a heap) in
    // its top-left quarter, the beacon's chevrons in the column at u 0.5 to 0.75
    static atlas() {
        if (Roadworks.atlasTexture) return Roadworks.atlasTexture;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const g = canvas.getContext('2d');
        g.fillStyle = '#d9d9d6';
        g.fillRect(0, 0, 256, 256);
        // The triangle: apex up in the box (0, 0)-(128, 112)
        const tri = (inset, colour) => {
            g.beginPath();
            g.moveTo(64, 4 + inset * 1.9);
            g.lineTo(124 - inset * 1.65, 108 - inset);
            g.lineTo(4 + inset * 1.65, 108 - inset);
            g.closePath();
            g.fillStyle = colour;
            g.fill();
        };
        tri(0, '#c8102e');
        tri(11, '#f4f4f0');
        // (smaller than it is written and on the white's own middle: at its full size the head and the ground's line
        // touched the red border)
        g.save();
        g.translate(64, 93);
        g.scale(0.82, 0.82);
        g.translate(-68, -98);
        g.fillStyle = '#111111';
        // The heap
        g.beginPath();
        g.moveTo(72, 96); g.quadraticCurveTo(86, 70, 100, 96); g.closePath(); g.fill();
        // The figure: head, body bent over, legs, and the spade into the heap
        g.beginPath(); g.arc(57, 46, 5, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.moveTo(50, 52); g.lineTo(62, 54); g.lineTo(58, 74); g.lineTo(48, 72); g.closePath(); g.fill();
        g.fillRect(47, 72, 5, 24);
        g.fillRect(55, 72, 5, 24);
        g.lineWidth = 3;
        g.strokeStyle = '#111111';
        g.beginPath(); g.moveTo(58, 60); g.lineTo(80, 84); g.stroke();
        g.beginPath(); g.moveTo(77, 82); g.lineTo(86, 88); g.lineTo(82, 92); g.closePath(); g.fill();
        g.fillRect(36, 95, 70, 3);
        g.restore();
        // The chevrons: white, with red wedges pointing toward u = 0.5 (the left of the column)
        g.fillStyle = '#f4f4f0';
        g.fillRect(128, 0, 64, 256);
        g.fillStyle = '#c8102e';
        for (let y = 0; y < 256; y += 64) {
            g.beginPath();
            g.moveTo(192, y + 4); g.lineTo(131, y + 32); g.lineTo(192, y + 60);
            g.closePath();
            g.fill();
        }
        // The panel under a light, in the box (4, 140)-(124, 196): stop here on red, black on white in a red border
        g.fillStyle = '#c8102e';
        g.fillRect(4, 140, 120, 56);
        g.fillStyle = '#f4f4f0';
        g.fillRect(9, 145, 110, 46);
        g.fillStyle = '#111111';
        g.font = 'bold 19px sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('Bei Rot', 64, 157);
        g.fillText('hier halten', 64, 179);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        texture.name = 'roadworks-atlas';
        Roadworks.atlasTexture = texture;
        return texture;
    }

    // Quads and boxes in an element's own frame (x across the road toward +lateral, y up, z along the road), wound so
    // each face's normal points out of the solid
    static face(out, a, b, c, d, color) {
        for (const p of [a, b, c, a, c, d]) out.positions.push(p[0], p[1], p[2]);
        for (let i = 0; i < 6; i++) out.shades.push(color[0], color[1], color[2]);
    }

    static tri(out, a, b, c, color) {
        for (const p of [a, b, c]) out.positions.push(p[0], p[1], p[2]);
        for (let i = 0; i < 3; i++) out.shades.push(color[0], color[1], color[2]);
    }

    // `skip` leaves out the named sides ('x0', 'x1', 'z0', 'z1'), for a side drawn with its openings (`wall`)
    static box(out, x0, x1, y0, y1, z0, z1, color, top = true, skip = '') {
        const f = Roadworks.face;
        if (!skip.includes('z0')) f(out, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], color);
        if (!skip.includes('z1')) f(out, [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], color);
        if (!skip.includes('x0')) f(out, [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], color);
        if (!skip.includes('x1')) f(out, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], color);
        if (top) f(out, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], color);
    }

    // A box's side with openings cut into it: the side square to `axis` ('x' or 'z') at `at`, over a0..a1 along the
    // other level axis and y0..y1, less each hole [a0, a1, y0, y1]. A door or a pane laid in the opening is in no
    // face's plane, so the depth buffer never has to choose between the two (a pane laid 5 mm proud fought its wall
    // from 100 m off)
    static wall(out, axis, at, a0, a1, y0, y1, holes, color) {
        const as = [...new Set([a0, a1, ...holes.flatMap(h => [h[0], h[1]])])].sort((p, q) => p - q);
        const ys = [...new Set([y0, y1, ...holes.flatMap(h => [h[2], h[3]])])].sort((p, q) => p - q);
        const point = (a, y) => (axis === 'x' ? [at, y, a] : [a, y, at]);
        // Each column between the holes' edges as few pieces as it has runs of wall from bottom to top
        for (let i = 0; i + 1 < as.length; i++) {
            const ma = (as[i] + as[i + 1]) / 2;
            let start = null;
            for (let j = 0; j + 1 < ys.length; j++) {
                const my = (ys[j] + ys[j + 1]) / 2;
                const open = holes.some(h => ma > h[0] && ma < h[1] && my > h[2] && my < h[3]);
                if (!open && start === null) start = ys[j];
                if ((open || j + 2 === ys.length) && start !== null) {
                    const top = open ? ys[j] : ys[j + 1];
                    Roadworks.face(out, point(as[i], start), point(as[i], top), point(as[i + 1], top), point(as[i + 1], start), color);
                    start = null;
                }
            }
        }
    }

    // An opening's pane set `depth` into its wall (`outside` the sign of the wall's outward axis), with its four
    // reveals in the wall's colour: the same hole as `wall` cuts
    static pane(out, axis, at, outside, hole, depth, color, reveal) {
        const [a0, a1, y0, y1] = hole, inner = at - outside * depth;
        const point = (x, a, y) => (axis === 'x' ? [x, y, a] : [a, y, x]);
        const F = Roadworks.face;
        F(out, point(inner, a0, y0), point(inner, a0, y1), point(inner, a1, y1), point(inner, a1, y0), color);
        F(out, point(at, a0, y0), point(inner, a0, y0), point(inner, a1, y0), point(at, a1, y0), reveal);
        F(out, point(at, a0, y1), point(at, a1, y1), point(inner, a1, y1), point(inner, a0, y1), reveal);
        F(out, point(at, a0, y0), point(at, a0, y1), point(inner, a0, y1), point(inner, a0, y0), reveal);
        F(out, point(at, a1, y0), point(inner, a1, y0), point(inner, a1, y1), point(at, a1, y1), reveal);
    }

    // A colour made lighter or darker by k
    static shade(color, k) { return color.map(c => Math.min(1, c * k)); }

    // A flat disc square to x at (x, y, z), `r` round, facing +x when `out` (a wheel's hub, a drum's end)
    static disc(out, x, y, z, r, sides, color, facing = true) {
        for (let k = 0; k < sides; k++) {
            const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
            const p = a => [x, y + r * Math.cos(a), z + r * Math.sin(a)];
            if (facing) Roadworks.tri(out, [x, y, z], p(a1), p(a0), color);
            else Roadworks.tri(out, [x, y, z], p(a0), p(a1), color);
        }
    }

    // A prism with `sides` faces round the x axis (a drum or a roller), from x0 to x1, centred at (y, z)
    static drum(out, x0, x1, y, z, r, sides, color) {
        for (let k = 0; k < sides; k++) {
            const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
            const p = a => [y + r * Math.cos(a), z + r * Math.sin(a)];
            const [ya, za] = p(a0), [yb, zb] = p(a1);
            Roadworks.face(out, [x0, ya, za], [x0, yb, zb], [x1, yb, zb], [x1, ya, za], color);
        }
    }

    // A surface over a grid from the profile h(a, c): `along` the a of each row (the profile's own breaks among them, so
    // the drawn surface and the ridden one agree there), `nc` columns across [-lc, lc]
    static surface(out, h, along, lc, nc, color, tint = null) {
        const na = along.length - 1;
        const at = (i, j) => {
            const a = along[i], c = -lc + (2 * lc * j) / nc;
            return [c, h(a, c) + 0.005, a];
        };
        for (let i = 0; i < na; i++) {
            for (let j = 0; j < nc; j++) {
                const k = tint ? tint(along[i], j) : color;
                Roadworks.face(out, at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), k);
            }
        }
    }

    static get COLORS() {
        return {
            red: [0.78, 0.07, 0.07], white: [0.94, 0.94, 0.92], silver: [0.70, 0.72, 0.76], metal: [0.38, 0.39, 0.41],
            black: [0.05, 0.05, 0.05], rubber: [0.08, 0.08, 0.08], yellow: [0.95, 0.72, 0.08], orange: [0.95, 0.35, 0.05],
            grey: [0.45, 0.46, 0.47], steel: [0.42, 0.44, 0.47], wood: [0.58, 0.43, 0.26], gravel: [0.52, 0.51, 0.48],
            sand: [0.76, 0.66, 0.46], sack: [0.85, 0.83, 0.78], glass: [0.12, 0.16, 0.2], concrete: [0.62, 0.62, 0.6], mesh: [0.55, 0.57, 0.58],
            pipe: [0.72, 0.36, 0.16], granite: [0.5, 0.5, 0.53], panel: [0.74, 0.77, 0.76], blue: [0.13, 0.33, 0.58], green: [0.2, 0.42, 0.3]
        };
    }

    // The ridden surfaces: h(a, c) in metres over the element's foot, along a (toward +z) and across c; null outside
    static get PROFILES() {
        const s = Roadworks.smooth;
        return {
            // Two planks up a trestle: a wedge 3.2 m long rising to 0.5 m, cut off square at its lip
            plankRamp: { la: 1.6, lc: 0.6, h: (a, c) => (Math.abs(a) <= 1.6 && Math.abs(c) <= 0.6 ? 0.5 * (a + 1.6) / 3.2 : null) },
            // A gravel heap with a steel plate laid up its front: the plate rises straight to 0.6 m at its crest, the
            // gravel falls away behind it and to the sides
            plateRamp: { la: 2.2, lc: 1.0, h: (a, c) => {
                if (Math.abs(a) > 2.2 || Math.abs(c) > 1.0) return null;
                const along = a < 0.6 ? (a + 2.2) / 2.8 : s((2.2 - a) / 1.6);
                const across = Math.abs(c) <= 0.6 && a < 0.6 ? 1 : s((1.0 - Math.abs(c)) / 0.4);
                return 0.6 * along * across + (Math.abs(c) <= 0.6 && a < 0.6 ? 0.03 : 0);
            } },
            // A sand heap: a straight run up to a flat top 0.7 m high, smooth across, falling away behind
            sandRamp: { la: 2.6, lc: 0.95, h: (a, c) => {
                if (Math.abs(a) > 2.6 || Math.abs(c) > 0.95) return null;
                const along = a < -0.2 ? (a + 2.6) / 2.4 : a < 1.0 ? 1 : s((2.6 - a) / 1.6);
                return 0.7 * along * s((0.95 - Math.abs(c)) / 0.35);
            } },
            // A heap of gravel to ride over
            heap: { la: 1.25, lc: 0.9, h: (a, c) => (Math.abs(a) > 1.25 || Math.abs(c) > 0.9 ? null : 0.55 * s(1 - Math.abs(a) / 1.25) * s(1 - Math.abs(c) / 0.9)) },
            // A steel road plate, 3 cm thick
            plate: { la: 1.2, lc: 0.75, h: (a, c) => (Math.abs(a) <= 1.2 && Math.abs(c) <= 0.75 ? 0.03 : null) }
        };
    }

    // What each kind does on contact
    static get ROLE() {
        return {
            gate: 'heavy', gate1: 'heavy', light: 'heavy', fence: 'heavy', pallets: 'heavy', roller: 'heavy', digger: 'heavy', sign: 'heavy',
            pipes: 'heavy', kerbs: 'heavy', compressor: 'heavy', cabin: 'heavy', toilet: 'heavy', van: 'heavy', setts: 'heavy',
            beacon: 'light', cone: 'light', planks: 'light', ...Object.fromEntries(Roadworks.DIVERTS.map(kind => [kind, 'heavy'])),
            plankRamp: 'surface', plateRamp: 'surface', sandRamp: 'surface', heap: 'surface', plate: 'surface'
        };
    }

    // The sign of a closed road, for each word and way (js/world/diversion.js)
    static get DIVERTS() { return ['divert-it-left', 'divert-it-right', 'divert-de-left', 'divert-de-right']; }

    // What a rider is told it hit
    static get NAMES() {
        return {
            gate: 'roadworks boards', gate1: 'roadworks board', light: 'traffic light', fence: 'site fence', pallets: 'stack of pallets', roller: 'road roller',
            digger: 'digger', sign: 'roadworks sign', pipes: 'stack of pipes', kerbs: 'pallet of kerb stones', compressor: 'compressor',
            cabin: 'site cabin', toilet: 'portable toilet', ...Object.fromEntries(Roadworks.DIVERTS.map(kind => [kind, 'diversion sign'])), van: 'works van', setts: 'pallet of setts',
            beacon: 'marker post', cone: 'cone', planks: 'barrier'
        };
    }

    // What falls over when the bike hits it: the markers, the boards, the signs and the fences. The bike crashes into the
    // rest, which takes the damage and is shoved (Roadworks.strike)
    static get FALLS() { return { beacon: true, cone: true, planks: true, gate: true, gate1: true, fence: true, sign: true, light: true, ...Object.fromEntries(Roadworks.DIVERTS.map(kind => [kind, true])) }; }

    // The markers ridden through, and the share of its speed a bike keeps as it knocks one over
    static get KNOCK_KEEP() { return { beacon: 0.88, cone: 0.94, planks: 0.75 }; }

    // The lean a knock leaves in the bike (rad), and how fast it goes (a second)
    static get WOBBLE() { return { rad: 0.12, most: 0.2, ease: 4 }; }

    // Each kind's geometry, in its own frame
    static geometries() {
        if (Roadworks.built) return Roadworks.built;
        const C = Roadworks.COLORS;
        const make = (fill) => {
            const out = { positions: [], shades: [] };
            fill(out);
            const geometry = RoadMesh.geometry(out.positions, out.shades);
            geometry.computeBoundingBox();
            return geometry;
        };
        const B = Roadworks.box;
        const geo = {};
        // The end gate: three boards on one foot frame, faces along the road; gate1 one board on a narrow frame, where
        // the verge before a wall has no room for three (Roadworks.vergeFit)
        const gate = (xs, frame) => make(out => {
            // Each board as its faces only (boxes for each band would cost three times as much): the bands front and
            // back, a silver strip on each white band, the two edges and the top
            const half = 0.095, depth = 0.0125, band = Roadworks.GATE_BAND_M, low = Roadworks.GATE_LOW_M, top = low + 5 * band;
            const F = Roadworks.face;
            for (const x of xs) {
                const x0 = x - half, x1 = x + half;
                for (let k = 0; k < 5; k++) {
                    const y0 = low + band * k, y1 = y0 + band, color = k % 2 ? C.white : C.red;
                    F(out, [x0, y0, -depth], [x0, y1, -depth], [x1, y1, -depth], [x1, y0, -depth], color);
                    F(out, [x1, y0, depth], [x1, y1, depth], [x0, y1, depth], [x0, y0, depth], color);
                    if (k % 2) {
                        const d = depth + 0.008, s0 = x - 0.03, s1 = x + 0.03, v0 = y0 + 0.04, v1 = y1 - 0.04;
                        F(out, [s0, v0, -d], [s0, v1, -d], [s1, v1, -d], [s1, v0, -d], C.silver);
                        F(out, [s1, v0, d], [s1, v1, d], [s0, v1, d], [s0, v0, d], C.silver);
                    }
                }
                F(out, [x0, low, depth], [x0, top, depth], [x0, top, -depth], [x0, low, -depth], C.white);
                F(out, [x1, low, -depth], [x1, top, -depth], [x1, top, depth], [x1, low, depth], C.white);
                F(out, [x0, top, -depth], [x0, top, depth], [x1, top, depth], [x1, top, -depth], C.white);
            }
            // The frame: a cross bar under the boards and two feet along the road
            const f = frame;
            B(out, -f + 0.02, f - 0.02, 0.16, 0.22, depth, depth + 0.04, C.metal);
            B(out, -f, -f + 0.06, 0.01, 0.06, -0.3, 0.3, C.metal);
            B(out, f - 0.06, f, 0.01, 0.06, -0.3, 0.3, C.metal);
            B(out, -f + 0.02, -f + 0.04, 0.06, 0.2, depth, depth + 0.04, C.metal);
            B(out, f - 0.04, f - 0.02, 0.06, 0.2, depth, depth + 0.04, C.metal);
        });
        geo.gate = gate([-0.29, 0, 0.29], 0.44);
        geo.gate1 = gate([0], 0.11);
        // The traffic light: a weighted base, a post and a yellow housing with three black visors; its lamps face -z
        geo.light = make(out => {
            B(out, -0.3, 0.3, 0.01, 0.13, -0.25, 0.25, C.rubber);
            B(out, -0.04, 0.04, 0.13, 1.72, -0.04, 0.04, C.grey);
            B(out, -0.18, 0.18, 1.7, 2.65, -0.11, 0.11, C.yellow);
            for (const y of Roadworks.LAMP_Y) B(out, -0.13, 0.13, y + 0.1, y + 0.125, -0.24, -0.11, C.black);
        });
        // The stop line: white paint across a lane, 1 m long here (along +x) and stretched to its lane (Roadworks.matrixOf)
        // (0.5 m wide, as a Swiss stop line is: at 0.3 m it read as a centre-line dash from the far chase)
        geo.stopLine = make(out => B(out, 0, 1, 0.006, 0.012, -0.25, 0.25, C.white));
        // The beacon's foot and stem; its board is in the atlas (beaconBoard)
        geo.beacon = make(out => {
            B(out, -0.25, 0.25, 0.01, 0.13, -0.15, 0.15, C.rubber);
            B(out, -0.02, 0.02, 0.13, 0.27, -0.02, 0.02, C.grey);
        });
        // A cone: six sides in three bands (orange, white, orange) on a black foot
        geo.cone = make(out => {
            B(out, -0.17, 0.17, 0.01, 0.04, -0.17, 0.17, C.black);
            const bands = [[0.04, 0.2, 0.14, 0.1, C.orange], [0.2, 0.32, 0.1, 0.07, C.white], [0.32, 0.55, 0.07, 0.02, C.orange]];
            for (const [y0, y1, r0, r1, color] of bands) {
                for (let k = 0; k < 6; k++) {
                    const a0 = k * Math.PI / 3, a1 = (k + 1) * Math.PI / 3;
                    Roadworks.face(out, [r0 * Math.sin(a0), y0, r0 * Math.cos(a0)], [r0 * Math.sin(a1), y0, r0 * Math.cos(a1)], [r1 * Math.sin(a1), y1, r1 * Math.cos(a1)], [r1 * Math.sin(a0), y1, r1 * Math.cos(a0)], color);
                }
            }
        });
        // Barrier planks on two trestles, 2 m long (along z)
        geo.planks = make(out => {
            for (const z of [-0.85, 0.85]) {
                B(out, -0.3, -0.25, 0.01, 1.0, z - 0.03, z + 0.03, C.wood);
                B(out, 0.25, 0.3, 0.01, 1.0, z - 0.03, z + 0.03, C.wood);
            }
            // Each plank's two faces in red and white stripes, and its top
            for (const y of [0.55, 0.85]) {
                for (let k = 0; k < 4; k++) {
                    const z0 = -1.0 + k * 0.5, z1 = z0 + 0.5, color = k % 2 ? C.white : C.red;
                    Roadworks.face(out, [-0.02, y, z1], [-0.02, y + 0.15, z1], [-0.02, y + 0.15, z0], [-0.02, y, z0], color);
                    Roadworks.face(out, [0.02, y, z0], [0.02, y + 0.15, z0], [0.02, y + 0.15, z1], [0.02, y, z1], color);
                }
                Roadworks.face(out, [-0.02, y + 0.15, -1.0], [-0.02, y + 0.15, 1.0], [0.02, y + 0.15, 1.0], [0.02, y + 0.15, -1.0], C.white);
            }
        });
        // A mesh fence panel on two concrete feet, 3.5 m along the road
        geo.fence = make(out => {
            B(out, -0.125, 0.125, 0.01, 0.16, -1.75, -1.45, C.concrete);
            B(out, -0.125, 0.125, 0.01, 0.16, 1.45, 1.75, C.concrete);
            for (const z of [-1.72, 1.72]) B(out, -0.02, 0.02, 0.16, 2.0, z - 0.02, z + 0.02, C.metal);
            B(out, -0.02, 0.02, 1.96, 2.0, -1.72, 1.72, C.metal);
            B(out, -0.02, 0.02, 0.2, 0.24, -1.72, 1.72, C.metal);
            B(out, -0.005, 0.005, 0.24, 1.96, -1.7, 1.7, C.mesh, false);
        });
        // Two pallets stacked, each a deck of five boards on three runners, and six sacks on top in two rows, each its
        // own height, in the box the two blocks and the sack block had
        // (`boards` false: the deck as one board, for a pallet whose load hides it)
        const pallet = (out, y, boards = true) => {
            for (const x of [-0.4, -0.05, 0.3]) B(out, x, x + 0.1, y, y + 0.1, -0.6, 0.6, Roadworks.shade(C.wood, 0.85));
            if (!boards) return B(out, -0.4, 0.4, y + 0.1, y + 0.15, -0.6, 0.6, C.wood);
            for (let k = 0; k < 5; k++) B(out, -0.4, 0.4, y + 0.1, y + 0.15, -0.6 + k * 0.26, -0.6 + k * 0.26 + 0.16, C.wood);
            B(out, -0.4, 0.4, y + 0.1, y + 0.15, 0.44, 0.6, C.wood);
        };
        geo.pallets = make(out => {
            pallet(out, 0.01);
            pallet(out, 0.16);
            for (let r = 0; r < 2; r++) {
                for (let k = 0; k < 3; k++) {
                    const x0 = -0.36 + r * 0.37, z0 = -0.55 + k * 0.37, top = 0.6 + 0.1 * ((r + k) % 2);
                    B(out, x0, x0 + 0.35, 0.31, top, z0, z0 + 0.35, Roadworks.shade(C.sack, 0.92 + 0.08 * ((r * 3 + k) % 3)));
                }
            }
            B(out, -0.355, 0.355, 0.69, 0.71, -0.2, 0.2, Roadworks.shade(C.sack, 0.96));
        });
        // A small roller: two drums of twelve faces with their end discs, a yellow frame and the engine under a hood with
        // its grille, the seat and its back, the steering column and wheel, the side rails and the roll bar
        geo.roller = make(out => {
            for (const z of [-0.75, 0.75]) {
                Roadworks.drum(out, -0.6, 0.6, 0.38, z, 0.37, 12, C.steel);
                for (const x of [-0.6, 0.6]) Roadworks.disc(out, x, 0.38, z, 0.37, 12, Roadworks.shade(C.steel, 0.8), x > 0);
            }
            B(out, -0.5, 0.5, 0.45, 1.05, -0.45, 0.45, C.yellow);
            B(out, -0.42, 0.42, 0.62, 0.95, 0.44, 0.47, C.black);
            B(out, -0.25, 0.25, 1.05, 1.15, -0.2, 0.2, C.black);
            B(out, -0.25, 0.25, 1.15, 1.55, -0.2, -0.12, C.black);
            B(out, -0.02, 0.02, 1.05, 1.42, 0.25, 0.29, C.metal);
            B(out, -0.15, 0.15, 1.42, 1.45, 0.17, 0.37, C.black);
            B(out, -0.6, -0.55, 0.75, 1.0, -1.12, 1.12, C.yellow);
            B(out, 0.55, 0.6, 0.75, 1.0, -1.12, 1.12, C.yellow);
            // (the roll bar over the seat: the model's stands inside this box, and the physics reads it)
            for (const x of [-0.445, 0.445]) B(out, x - 0.04, x + 0.04, 1.0, 2.17, -0.95, -0.85, C.black);
            B(out, -0.485, 0.485, 2.17, 2.25, -0.95, -0.85, C.black);
        });
        // A mini digger: two tracks, each a frame with rollers and the drive wheel at its end; the body with its
        // counterweight; the cab of four posts round tinted glass under its roof; the boom and the dipper folded over
        // the front with the bucket down, a ram on the boom; the dozer blade at the front of the tracks
        geo.digger = make(out => {
            for (const [x0, x1] of [[-0.75, -0.4], [0.4, 0.75]]) {
                B(out, x0 + 0.01, x1 - 0.01, 0.06, 0.4, -1.08, 1.08, C.black);
                B(out, x0, x1, 0.01, 0.06, -0.95, 0.95, C.black);
                for (const z of [-1.0, 1.0]) Roadworks.drum(out, x0, x1, 0.2, z, 0.15, 8, C.black);
                for (const z of [-0.55, -0.18, 0.18, 0.55]) Roadworks.disc(out, x0 < 0 ? x0 + 0.002 : x1 - 0.002, 0.16, z, 0.09, 6, C.metal, x0 > 0);
            }
            B(out, -0.75, 0.75, 0.42, 0.45, -1.15, 1.15, C.black);
            B(out, -0.65, 0.65, 0.45, 1.25, -0.8, 0.7, C.yellow);
            B(out, -0.62, 0.62, 0.5, 1.1, -0.83, -0.79, C.black);
            for (const [x, z] of [[-0.55, -0.75], [0.33, -0.75], [-0.55, 0.08], [0.33, 0.08]]) B(out, x, x + 0.04, 1.25, 2.3, z, z + 0.04, C.yellow);
            B(out, -0.53, 0.35, 1.3, 2.25, -0.73, 0.1, C.glass);
            B(out, -0.6, 0.4, 2.3, 2.38, -0.8, 0.15, C.yellow);
            // The beacon on the roof, as the model has it (its box is the one the physics reads)
            B(out, -0.55, -0.45, 2.38, 2.42, -0.3, -0.2, C.orange);
            B(out, 0.4, 0.6, 1.0, 2.0, 0.6, 0.85, C.yellow);
            B(out, 0.44, 0.56, 1.5, 1.95, 0.86, 0.92, C.metal);
            B(out, 0.42, 0.58, 0.35, 1.1, 0.9, 1.1, C.yellow);
            B(out, 0.3, 0.7, 0.05, 0.4, 0.85, 1.2, C.metal);
            B(out, 0.32, 0.68, 0.06, 0.1, 1.16, 1.21, C.black);
        });
        // A stack of pipes on two timber bearers: three and two on top, six-sided, open at the ends, 3 m along the road
        geo.pipes = make(out => {
            for (const z of [-1.0, 1.0]) B(out, -0.62, 0.62, 0.01, 0.09, z - 0.05, z + 0.05, C.wood);
            const r = 0.2;
            for (const [x, y] of [[-0.4, 0.29], [0, 0.29], [0.4, 0.29], [-0.2, 0.635], [0.2, 0.635]]) {
                for (let k = 0; k < 6; k++) {
                    const a0 = k * Math.PI / 3, a1 = (k + 1) * Math.PI / 3;
                    Roadworks.face(out, [x + r * Math.cos(a0), y + r * Math.sin(a0), -1.5], [x + r * Math.cos(a1), y + r * Math.sin(a1), -1.5], [x + r * Math.cos(a1), y + r * Math.sin(a1), 1.5], [x + r * Math.cos(a0), y + r * Math.sin(a0), 1.5], C.pipe);
                }
            }
        });
        // Kerb stones on a pallet: a full layer of five and a part layer of three, each stone its own block with a
        // gap to the next and its own grey, and a strap round the full layer
        geo.kerbs = make(out => {
            pallet(out, 0.01, false);
            for (let k = 0; k < 5; k++) B(out, -0.38 + k * 0.152, -0.38 + k * 0.152 + 0.14, 0.15, 0.4, -0.5, 0.5, Roadworks.shade(C.concrete, 0.9 + 0.05 * (k % 3)));
            for (let k = 0; k < 3; k++) B(out, -0.38 + k * 0.17, -0.38 + k * 0.17 + 0.16, 0.4, 0.65, -0.5, 0.5, Roadworks.shade(C.concrete, 0.95 - 0.04 * k));
            B(out, -0.385, 0.385, 0.24, 0.27, -0.505, 0.505, C.black, false);
        });
        // Setts on a pallet: a banded block of them, its two straps, and a loose row of setts on top, each its own
        geo.setts = make(out => {
            pallet(out, 0.01, false);
            B(out, -0.37, 0.37, 0.15, 0.72, -0.55, 0.55, C.granite);
            for (const y of [0.3, 0.55]) B(out, -0.375, 0.375, y, y + 0.03, -0.555, 0.555, C.black, false);
            for (let k = 0; k < 6; k++) {
                const x0 = -0.37 + (k % 3) * 0.25, z0 = -0.2 + Math.floor(k / 3) * 0.38;
                B(out, x0, x0 + 0.22, 0.72, 0.84, z0, z0 + 0.35, Roadworks.shade(C.granite, 0.88 + 0.06 * (k % 3)));
            }
        });
        // A towed compressor: one axle on two wheels, a green housing with its louvres and a lid seam, the tow bar and
        // its jockey leg
        geo.compressor = make(out => {
            for (const x of [-0.5, 0.36]) {
                Roadworks.drum(out, x, x + 0.14, 0.255, 0.18, 0.245, 10, C.black);
                Roadworks.disc(out, x < 0 ? x : x + 0.14, 0.255, 0.18, 0.12, 6, C.metal, x > 0);
            }
            B(out, -0.36, 0.36, 0.22, 0.28, 0.15, 0.21, C.metal);
            B(out, -0.42, 0.42, 0.3, 1.15, -0.5, 0.9, C.green);
            // (each louvre's back is inside the housing and left out, so no face of it lies in the housing's)
            for (let k = 0; k < 3; k++) for (const [x0, x1, back] of [[-0.428, -0.415, 'x1'], [0.415, 0.428, 'x0']]) B(out, x0, x1, 0.6 + k * 0.12, 0.64 + k * 0.12, -0.3, 0.6, Roadworks.shade(C.green, 0.6), true, back);
            B(out, -0.425, 0.425, 1.0, 1.02, -0.505, 0.905, Roadworks.shade(C.green, 0.75), false);
            B(out, -0.04, 0.04, 0.36, 0.44, -1.1, -0.5, C.metal);
            B(out, -0.03, 0.03, 0.01, 0.36, -1.02, -0.96, C.metal);
        });
        // The site cabin: a small hut on two skids, a door and a window on each long side
        geo.cabin = make(out => {
            for (const x of [-0.6, 0.45]) B(out, x, x + 0.15, 0.01, 0.12, -1.5, 1.5, C.metal);
            B(out, -0.75, 0.75, 0.12, 2.2, -1.5, 1.5, C.panel, true, 'x0 x1');
            B(out, -0.8, 0.8, 2.2, 2.28, -1.55, 1.55, C.white);
            // Each long side with its door and window cut in, each set into the wall
            const door = [-1.2, -0.4, 0.14, 2.0], window = [0.1, 1.1, 1.1, 1.8];
            for (const sign of [-1, 1]) {
                Roadworks.wall(out, 'x', sign * 0.75, -1.5, 1.5, 0.12, 2.2, [door, window], C.panel);
                Roadworks.pane(out, 'x', sign * 0.75, sign, door, 0.03, C.grey, C.panel);
                Roadworks.pane(out, 'x', sign * 0.75, sign, window, 0.05, C.glass, C.panel);
            }
        });
        // A portable toilet: a dark base, a blue cabin with its door toward -z, a white roof
        geo.toilet = make(out => {
            B(out, -0.57, 0.57, 0.01, 0.14, -0.57, 0.57, C.black);
            B(out, -0.55, 0.55, 0.14, 2.2, -0.55, 0.55, C.blue, true, 'z0');
            B(out, -0.58, 0.58, 2.2, 2.3, -0.58, 0.58, C.white);
            const door = [-0.35, 0.35, 0.2, 1.95];
            Roadworks.wall(out, 'z', -0.55, -0.55, 0.55, 0.14, 2.2, [door], C.blue);
            Roadworks.pane(out, 'z', -0.55, -1, door, 0.02, C.white, C.blue);
        });
        // A parked works van, a city panel van at its real size: its nose toward -z, a glazed cab, the load body, the
        // folded mirrors, a roof rack and an amber bar on it. It stands in until its model arrives
        // (tools/blender/roadworks_van.py, Roadworks.MODELS), and its box is the physics' and holds every level of it
        geo.van = make(out => {
            for (const z of [-1.2, 1.31]) B(out, -0.8, 0.8, 0.01, 0.6, z - 0.31, z + 0.31, C.black);
            B(out, -0.82, 0.82, 0.27, 1.06, -1.95, 1.95, C.white);
            B(out, -0.78, 0.78, 1.06, 1.79, -0.47, 1.93, C.white, true, 'z0 x0 x1');
            // The windscreen and the cab's side windows, each set into its opening
            const screen = [-0.7, 0.7, 1.1, 1.72], side = [-0.47, 0.0, 1.1, 1.7];
            Roadworks.wall(out, 'z', -0.47, -0.78, 0.78, 1.06, 1.79, [screen], C.white);
            Roadworks.pane(out, 'z', -0.47, -1, screen, 0.03, C.glass, C.white);
            for (const sign of [-1, 1]) {
                Roadworks.wall(out, 'x', sign * 0.78, -0.47, 1.93, 1.06, 1.79, [side], C.white);
                Roadworks.pane(out, 'x', sign * 0.78, sign, side, 0.02, C.glass, C.white);
                B(out, sign > 0 ? 0.78 : -0.85, sign > 0 ? 0.85 : -0.78, 1.06, 1.25, -0.98, -0.74, C.black);
            }
            B(out, -0.56, 0.56, 1.9, 2.0, -0.31, -0.05, C.orange);
        });
        // The portable sign's A frame; its triangle face is the atlas's (signFace)
        geo.sign = make(out => {
            for (const x of [-0.3, 0.3]) {
                B(out, x - 0.025, x + 0.025, 0.01, 1.3, -0.2, -0.15, C.metal);
                B(out, x - 0.025, x + 0.025, 0.01, 0.06, -0.2, 0.25, C.metal);
            }
            B(out, -0.33, 0.33, 0.55, 0.6, -0.165, -0.12, C.metal);
        });
        // The ridden surfaces from their profiles (the physics reads the same functions)
        const P = Roadworks.PROFILES;
        geo.plankRamp = make(out => {
            const { la, lc } = P.plankRamp, top = 0.5, low = 0.005;
            // The sloping deck, the square lip and the trestle's two sides
            Roadworks.face(out, [-lc, low, -la], [-lc, top, la], [lc, top, la], [lc, low, -la], C.wood);
            Roadworks.face(out, [lc, low, la], [lc, top, la], [-lc, top, la], [-lc, low, la], C.metal);
            Roadworks.tri(out, [-lc, low, -la], [-lc, low, la], [-lc, top, la], C.metal);
            Roadworks.tri(out, [lc, low, la], [lc, low, -la], [lc, top, la], C.metal);
        });
        geo.plateRamp = make(out => {
            const p = P.plateRamp;
            Roadworks.surface(out, (a, c) => p.h(Math.max(-p.la, Math.min(p.la, a)), Math.max(-p.lc, Math.min(p.lc, c))), [-2.2, -1.5, -0.8, -0.1, 0.6, 1.0, 1.4, 1.8, 2.2], p.lc, 5, C.gravel, (a, j) => (a < 0.6 && j > 0 && j < 4 ? C.steel : C.gravel));
        });
        geo.sandRamp = make(out => {
            const p = P.sandRamp;
            Roadworks.surface(out, (a, c) => p.h(Math.max(-p.la, Math.min(p.la, a)), Math.max(-p.lc, Math.min(p.lc, c))), [-2.6, -2.0, -1.4, -0.8, -0.2, 0.4, 1.0, 1.4, 1.8, 2.2, 2.6], p.lc, 4, C.sand);
        });
        geo.heap = make(out => {
            const p = P.heap;
            Roadworks.surface(out, (a, c) => p.h(Math.max(-p.la, Math.min(p.la, a)), Math.max(-p.lc, Math.min(p.lc, c))), [-1.25, -0.8, -0.4, 0, 0.4, 0.8, 1.25], p.lc, 4, C.gravel);
        });
        geo.plate = make(out => B(out, -0.75, 0.75, 0.005, 0.03, -1.2, 1.2, C.steel));
        // The lamp lens: an octagon facing -z
        geo.lamp = (() => {
            const out = { positions: [], shades: [] };
            for (let k = 0; k < 8; k++) {
                const a0 = k * Math.PI / 4, a1 = (k + 1) * Math.PI / 4, r = 0.085;
                for (const p of [[0, 0, 0], [r * Math.cos(a1), r * Math.sin(a1), 0], [r * Math.cos(a0), r * Math.sin(a0), 0]]) out.positions.push(p[0], p[1], p[2]);
                for (let i = 0; i < 3; i++) out.shades.push(1, 1, 1);
            }
            const geometry = RoadMesh.geometry(out.positions, out.shades);
            geometry.computeBoundingBox();
            return geometry;
        })();
        // The printed faces: the triangle (0.9 m a side, the printed face toward -z, a grey back) and the beacon board
        const printed = (quads) => {
            const pos = [], uv = [];
            for (const [corners, uvs] of quads) {
                const order = corners.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
                for (const i of order) { pos.push(...corners[i]); uv.push(...uvs[i]); }
            }
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
            geometry.computeVertexNormals();
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();
            return geometry;
        };
        const triangle = (y0, side) => {
            const h = side * Math.sqrt(3) / 2;
            const u = (px) => px / 256, v = (py) => 1 - py / 256;
            // Seen from -z the face's -x is on the viewer's right: the picture's right corner goes there
            const front = [[[0, y0 + h, -0.01], [-side / 2, y0, -0.01], [side / 2, y0, -0.01]], [[u(64), v(4)], [u(124), v(108)], [u(4), v(108)]]];
            const back = [[[0, y0 + h, 0.0], [side / 2, y0, 0.0], [-side / 2, y0, 0.0]], [[u(250), v(250)], [u(250), v(250)], [u(250), v(250)]]];
            return [front, back];
        };
        geo.triangle = printed(triangle(0.95, 0.9));
        // The panel on a light's post under its housing, toward its traffic: stop here on red (atlas)
        geo.lightPanel = (() => {
            const w = 0.2, y0 = 1.28, y1 = 1.5, z = -0.055, u = (px) => px / 256, v = (py) => 1 - py / 256, grey = [u(250), v(250)];
            return printed([
                [[[w, y0, z], [w, y1, z], [-w, y1, z], [-w, y0, z]], [[u(4), v(196)], [u(4), v(140)], [u(124), v(140)], [u(124), v(196)]]],
                [[[-w, y0, z + 0.01], [-w, y1, z + 0.01], [w, y1, z + 0.01], [w, y0, z + 0.01]], [grey, grey, grey, grey]]
            ]);
        })();
        geo.signFace = printed(triangle(0.55, 0.62).map(([corners, uvs]) => [corners.map(p => [p[0], p[1], p[2] - 0.16]), uvs]));
        geo.beaconBoard = (() => {
            const w = 0.125, y0 = 0.27, y1 = 1.27, d = 0.012;
            const u0 = 0.5, u1 = 0.75;
            // Both faces map the same world points to the same texels, so the chevrons point the same way seen from either
            return printed([
                [[[-w, y0, -d], [-w, y1, -d], [w, y1, -d], [w, y0, -d]], [[u0, 0], [u0, 1], [u1, 1], [u1, 0]]],
                [[[w, y0, d], [w, y1, d], [-w, y1, d], [-w, y0, d]], [[u1, 0], [u1, 1], [u0, 1], [u0, 0]]],
                [[[-w, y0, d], [-w, y1, d], [-w, y1, -d], [-w, y0, -d]], [[0.98, 0.02], [0.98, 0.02], [0.98, 0.02], [0.98, 0.02]]],
                [[[w, y0, -d], [w, y1, -d], [w, y1, d], [w, y0, d]], [[0.98, 0.02], [0.98, 0.02], [0.98, 0.02], [0.98, 0.02]]],
                [[[-w, y1, -d], [-w, y1, d], [w, y1, d], [w, y1, -d]], [[0.98, 0.02], [0.98, 0.02], [0.98, 0.02], [0.98, 0.02]]]
            ]);
        })();
        // The closed road's sign: one mesh of its plates for each word and way, and the frame they all stand on
        if (typeof Diversion !== 'undefined') {
            geo.divertFrame = make(out => Diversion.frame(out));
            for (const [kind, faces] of Object.entries(Diversion.faces())) {
                geo[kind] = printed(faces);
                geo[kind].boundingBox.union(geo.divertFrame.boundingBox);
            }
        }
        Roadworks.built = geo;
        return geo;
    }

    // Heights of the lamps' centres on the housing: red at the top, then amber, then green
    static get LAMP_Y() { return [2.42, 2.15, 1.88]; }

    // The lamp colours: lit over the bloom threshold, as a car's headlamps are; dark when off
    static get LAMPS() {
        return {
            red: { on: [3.2, 0.18, 0.1], off: [0.16, 0.03, 0.03] },
            amber: { on: [3.0, 1.5, 0.1], off: [0.16, 0.1, 0.02] },
            green: { on: [0.2, 2.8, 1.0], off: [0.03, 0.12, 0.06] }
        };
    }

    // The verge pieces (the entry boards, their triangle, the lights) stand on the drawn verge, clear of whatever
    // stands past it: a retaining wall's coping and its railing or parapet (WorldGround.wallBand), any wall, rock face
    // or bridge parapet the physics reads (WorldGround.zoneAt 'wall'), and a drop ('fall'). vergeRoom is the metres
    // past the carriageway's edge that are free there, less VERGE_CLEAR_M; a piece's box keeps OPEN_EDGE_CLEAR_M off
    // the carriageway. Where the free verge is narrower than a piece:
    //   boards on the closed lane's side   step in onto the closed lane's edge, clear of the wall (the works' lane)
    //   boards on the open side            one board in place of three (gate1) where it fits, else none on that side
    //   a light                            on the right of its traffic; where that verge has no room for it, on the
    //                                      left; where neither has, on the closed lane's edge
    // So no post stands in or through a wall, a railing or a parapet (tests/unit/world-roadworks-verge.test.js). The
    // walls' plans arrive with the land, after the sites are built: a site is fitted again whenever a plan changes
    // and it is near (fitVerge, place)
    static get OPEN_EDGE_CLEAR_M() { return 0.05; }
    static get VERGE_CLEAR_M() { return 0.05; }
    // How far out the free verge is read: past the most any piece asks of it (three boards at GROUP_OUT_M), so a
    // site's fit is a few hundred reads (it runs again whenever a wall's plan changes near the bike)
    static get VERGE_READ_M() { return 1.2; }

    // The free verge past the carriageway's edge at s on `sign`'s side over `depth` metres either way along the road
    // (the piece's own depth): metres, or null where the ground is not known
    vergeRoom(s, sign, depth = 0.3) {
        const ground = this.env && this.env.ground;
        const route = this.route;
        if (!ground || typeof ground.zoneAt !== 'function' || typeof route.indexAt !== 'function') return null;
        const p = {};
        let room = Roadworks.VERGE_READ_M;
        for (const ds of [-depth, 0, depth]) {
            const at = Math.max(0, Math.min(route.length, s + ds));
            route.sample(at, p);
            const index = route.indexAt(at), half = p.width / 2;
            for (let d = 0; d < room; d += 0.04) {
                const lat = sign * (half + d + 0.001);
                const loc = ground.locate(p.x + lat * Math.cos(p.heading), p.z - lat * Math.sin(p.heading), { start: index - 2, end: index + 2 });
                if (!loc || !Number.isFinite(loc.lateral)) continue;
                const h = loc.width / 2, reach = Math.abs(loc.lateral);
                if (reach <= h) continue;
                const band = ground.wallBand(loc, h);
                let wall = !!band && reach >= band.from;
                if (!wall) { const zone = ground.zoneAt(loc, h); wall = !!zone && (zone.kind === 'wall' || zone.kind === 'fall'); }
                // (the last free read before it: the reads are a step apart)
                if (wall) { room = Math.min(room, Math.max(0, reach - h - 0.04)); break; }
            }
        }
        return Math.max(0, room - Roadworks.VERGE_CLEAR_M);
    }

    // Where a verge piece stands: {kind, sign, out} (out: its centre past the carriageway's edge; negative on the
    // closed lane), or null where it stands nowhere (boards on an open side with no room for one board)
    static vergeFit(piece, sides) {
        const clear = Roadworks.OPEN_EDGE_CLEAR_M, geo = Roadworks.geometries();
        const reachOf = kind => { const b = geo[kind].boundingBox; return Math.max(-b.min.x, b.max.x); };
        const fits = (kind, r) => r === null || r >= 2 * reachOf(kind) + clear;
        const at = (kind, r, most) => (r === null ? most : Math.min(most, r - reachOf(kind)));
        if (piece === 'gate') {
            const [{ sign, closed, room: r }] = sides;
            if (fits('gate', r)) return { kind: 'gate', sign, out: at('gate', r, Roadworks.GROUP_OUT_M) };
            if (closed) return { kind: 'gate', sign, out: r - reachOf('gate') };
            if (fits('gate1', r)) return { kind: 'gate1', sign, out: at('gate1', r, Roadworks.GROUP_OUT_M) };
            return null;
        }
        // A light: its right, then its left, then the closed lane's edge
        for (const side of sides) if (fits('light', side.room)) return { kind: 'light', sign: side.sign, out: at('light', side.room, Roadworks.LIGHT_OUT_M) };
        const closed = sides.find(side => side.closed);
        return { kind: 'light', sign: closed.sign, out: closed.room - reachOf('light') };
    }

    // The sections of the ride whose walls a verge piece's fit reads: its own rows', and the next on either side, which a
    // whole wall may reach into (WorldEnvironment.wallRailed)
    wallSections(e) {
        const { rowSection } = this.env, last = rowSection.length - 1, row = this.route.indexAt(Math.max(0, Math.min(this.route.length, e.s)));
        const at = k => rowSection[Math.max(0, Math.min(last, k))];
        return [at(row - 3) - 1, at(row - 3), at(row), at(row + 3), at(row + 3) + 1];
    }

    // Whether the walls a verge piece was last fitted to have been planned, drawn or let go of since; keeps what they are now
    wallsChanged(e) {
        const env = this.env;
        if (!env || !env.rideWallCache || !env.rowSection || !env.roadMeshes) return true;
        const now = [env.sideStamp || 0], was = e.fittedTo;
        for (const k of this.wallSections(e)) now.push(env.rideWallCache.get(k), env.roadMeshes.get(k));
        e.fittedTo = now;
        return !was || now.some((v, i) => v !== was[i]);
    }

    // Whether the wall plans a verge piece's fit reads (WorldEnvironment.rideWalls) are made; makes a slice of one that is
    // not. Read before it was, the plan was made whole there: up to 12 ms of a frame
    static get PLAN_MS() { return 1; }

    wallsPlanned(e) {
        const env = this.env;
        if (!env || !env.rideWallsSteps || !env.rideWallCache || !env.rowSection || !e.verge) return true;
        const until = performance.now() + Roadworks.PLAN_MS, last = env.rowSection.length - 1, row = this.route.indexAt(Math.max(0, Math.min(this.route.length, e.s)));
        for (const k of [row - 3, row, row + 3]) {
            const section = env.rowSection[Math.max(0, Math.min(last, k))];
            if (section === undefined || section < 0 || env.rideWallCache.has(section)) continue;
            if (!this.planning || this.planning.section !== section) this.planning = { section, steps: env.rideWallsSteps(section) };
            while (!this.planning.steps.next().done) if (performance.now() >= until) return false;
            this.planning = null;
            if (performance.now() >= until) return false;
        }
        return true;
    }

    // Puts a site's verge pieces where the verge gives today. True when one moved
    fitVerge(site, pieces = site.elements) {
        const p = {}, geo = Roadworks.geometries();
        let moved = false;
        for (const e of pieces) {
            if (!e.verge) continue;
            const v = e.verge;
            const sides = v.signs.map(sign => ({ sign, closed: sign === site.side, room: this.vergeRoom(e.s, sign, v.depth) }));
            const fit = Roadworks.vergeFit(v.piece === 'triangle' ? 'gate' : v.piece, sides);
            const hidden = !fit;
            const kind = fit ? (v.piece === 'triangle' ? 'triangle' : fit.kind) : e.kind;
            if (hidden !== !!e.hidden) moved = true;
            e.hidden = hidden;
            if (!fit) continue;
            this.route.sample(Math.max(0, Math.min(this.route.length, e.s)), p);
            const lat = fit.sign * (p.width / 2 + fit.out);
            if (kind !== e.kind) {
                e.kind = kind;
                const box = geo[kind].boundingBox;
                e.box = { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, y0: box.min.y, y1: box.max.y };
                moved = true;
            }
            if (Math.abs(lat - e.lat) < 1e-6) continue;
            e.lat = lat;
            e.x = p.x + lat * Math.cos(p.heading);
            e.z = p.z - lat * Math.sin(p.heading);
            moved = true;
        }
        for (const light of site.lights) if (light.element) light.lat = light.element.lat;
        return moved;
    }

    // Every element of every site placed in the world, and the meshes that draw them. Each element:
    // {kind, role, site, x, y, z, yaw, matrix, box: {hx, hz, y0, y1} in its own frame}
    build() {
        const geo = Roadworks.geometries();
        const route = this.route;
        const p = {};
        const elements = [];
        const place = (site, kind, s, lat, yaw, extra = {}) => {
            route.sample(Math.max(0, Math.min(route.length, s)), p);
            const box = geo[kind].boundingBox;
            // What stands in the closed lane lies on the road's grade (a heap or a ramp level on a 10% climb floated at one
            // end and sank at the other); the gates and the lights on the verge stand upright
            const tilt = kind !== 'gate' && kind !== 'gate1' && kind !== 'triangle' && kind !== 'light';
            const element = {
                kind, role: Roadworks.ROLE[kind] || 'none', site, s, lat,
                x: p.x + lat * Math.cos(p.heading), y: p.y + RoadMesh.LIFT_M, z: p.z - lat * Math.sin(p.heading),
                yaw: p.heading + yaw, heading: p.heading, grade: tilt ? p.grade || 0 : 0,
                box: { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, y0: box.min.y, y1: box.max.y }, ...extra
            };
            elements.push(element);
            return element;
        };
        for (const site of this.sites) {
            site.elements = [];
            const keep = e => { site.elements.push(e); return e; };
            // (each verge piece placed nominally, then fitted to the verge it finds: fitVerge)
            for (const gate of site.gates) {
                const yaw = gate.facing > 0 ? 0 : Math.PI;
                for (const sign of [Route.LEFT, Route.RIGHT]) {
                    const half = route.sample(gate.s, p).width / 2;
                    const lat = sign * (half + Roadworks.GROUP_OUT_M);
                    keep(place(site, 'gate', gate.s, lat, yaw, { verge: { piece: 'gate', signs: [sign], depth: 0.3 } }));
                    // The triangle on the closed lane's side, in front of the boards toward the arriving traffic
                    if (sign === site.side) keep(place(site, 'triangle', gate.s, lat, yaw, { role: 'none', verge: { piece: 'triangle', signs: [sign], depth: 0.3 } }));
                }
            }
            for (const light of site.lights) {
                const yaw = light.facing > 0 ? 0 : Math.PI;
                // (its right, then its left: Roadworks.vergeFit)
                const body = keep(place(site, 'light', light.s, light.lat, yaw, { verge: { piece: 'light', signs: [light.side, -light.side], depth: 0.25 } }));
                body.direction = light.direction;
                light.element = body;
                // The white stop line across the lane of its traffic, from the centre line to the edge on its right
                const half = route.sample(light.s, p).width / 2;
                keep(place(site, 'stopLine', light.s, -light.direction * 0.1, light.direction > 0 ? Math.PI : 0, { role: 'none', stretch: Math.max(0.5, half - 0.25) }));
            }
            this.fitVerge(site);
            site.vergeStamp = this.env && this.env.faceStamp;
            for (const item of site.items) {
                // A beacon turns so its chevrons point toward the open lane (the atlas's point toward its -x)
                const yaw = item.kind === 'beacon' ? (site.open === Route.LEFT ? Math.PI : 0) : item.yaw;
                const e = keep(place(site, item.kind, item.s, item.lat, yaw));
                if (item.kind === 'beacon') e.board = true;
                if (item.kind === 'sign') e.face = true;
            }
        }
        this.elements = elements;
        this.diversions = typeof Diversion === 'undefined' ? [] : Diversion.sites(this);
        const drawn = [...elements, ...this.diversions.flatMap(site => site.elements)];
        // The meshes, one for each kind, drawn only for the sites near the bike (update)
        // Plain materials, as the marker stones': the land's shading reads the model matrix, which an instance does not move
        const lambert = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        const printed = new THREE.MeshLambertMaterial({ map: Roadworks.atlas(), side: THREE.DoubleSide });
        const diverted = drawn.length > elements.length ? new THREE.MeshLambertMaterial({ map: Diversion.atlas(), side: THREE.DoubleSide }) : null;
        this.group = new THREE.Group();
        this.group.name = 'world-roadworks';
        this.meshes = {};
        const kinds = ['gate', 'gate1', 'triangle', 'light', 'lightPanel', 'stopLine', 'beacon', 'beaconBoard', 'cone', 'planks', 'fence', 'pallets', 'roller', 'digger', 'sign', 'signFace', 'pipes', 'kerbs', 'setts', 'compressor', 'cabin', 'toilet', 'van', 'plankRamp', 'plateRamp', 'sandRamp', 'heap', 'plate', 'divertFrame', ...Roadworks.DIVERTS];
        // (the boards of every gate may be one board or three as the verge is fitted again: fitVerge)
        const count = kind => drawn.filter(e => (kind === 'divertFrame' ? Roadworks.DIVERTS.includes(e.kind) : kind === 'gate' || kind === 'gate1' ? e.verge && e.verge.piece === 'gate' : e.kind === kind) || (kind === 'beaconBoard' && e.board) || (kind === 'signFace' && e.face) || (kind === 'lightPanel' && e.kind === 'light')).length;
        for (const kind of kinds) {
            const n = count(kind);
            if (!n) continue;
            const material = Roadworks.DIVERTS.includes(kind) ? diverted : kind === 'triangle' || kind === 'beaconBoard' || kind === 'signFace' || kind === 'lightPanel' ? printed : lambert;
            const mesh = Scenery.fading(new THREE.InstancedMesh(geo[kind], material, n));
            mesh.name = `roadworks:${kind}`;
            mesh.count = 0;
            mesh.frustumCulled = false;
            mesh.userData.skipCulling = true;
            mesh.userData.world = 'roadworks';
            this.meshes[kind] = mesh;
            this.group.add(mesh);
        }
        // The lamps: three to a light, their colours switched in place (no new material, no new program)
        const lights = elements.filter(e => e.kind === 'light');
        if (lights.length) {
            const lamps = Scenery.fading(new THREE.InstancedMesh(geo.lamp, new THREE.MeshBasicMaterial({ toneMapped: false }), lights.length * 3));
            lamps.name = 'roadworks:lamps';
            lamps.count = 0;
            lamps.frustumCulled = false;
            lamps.userData.skipCulling = true;
            const off = new THREE.Color(0, 0, 0);
            for (let i = 0; i < lights.length * 3; i++) lamps.setColorAt(i, off);
            this.meshes.lamps = lamps;
            this.group.add(lamps);
        }
        this.group.visible = false;
        this.near = [];
        this.placedKey = null;
        // The sites drawn, one that comes near or is left behind with its share for a second, and the levels of the
        // modelled pieces (FadeLevels, js/world/modelfade.js)
        this.shown = new FadeLevels(() => { this.knocking = this.lampsDirty = true; });
        this.modelFades = {};
        this.modelLevels = {};
        this.modelKeys = {};
        for (const [kind, spec] of Object.entries(Roadworks.MODELS)) {
            if (!this.meshes[kind] || typeof SceneAssets === 'undefined' || !SceneAssets.loadModel) continue;
            SceneAssets.loadModel(spec.file).then(model => this.dressModel(kind, model))
                .catch(error => console.warn(`roadworks: the ${kind}'s model did not load (${error.message}); the plain one stands in`));
        }
    }

    // Every mesh of the works shown once, for the frame that builds the shaders behind the loading screen
    // (Game.prewarmWorldScenery): first drawn when a site came near, they were 48 ms of that frame. Returns what puts
    // the meshes back
    warm() {
        if (!this.group) return () => {};
        const was = this.group.children.map(mesh => [mesh, mesh.visible, mesh.count]), shown = this.group.visible;
        this.group.visible = true;
        for (const [mesh, , count] of was) {
            mesh.visible = true;
            mesh.count = Math.max(1, count);
        }
        return () => {
            this.group.visible = shown;
            for (const [mesh, visible, count] of was) Object.assign(mesh, { visible, count });
        };
    }

    dressDigger(model) { this.dressModel('digger', model); }

    // A kind's model in place of its plain mesh: an instanced mesh for each material of each level, as many instances
    // as there are pieces of the kind. The opaque materials cast and take the sun's shadow; the glass takes the smoked
    // glass (Roadworks.smokedGlass, at the kind's opacity) and casts none
    dressModel(kind, model) {
        const plain = this.meshes[kind];
        if (!plain || !this.group) return;
        const n = plain.instanceMatrix.count;
        const levels = ['lod0', 'lod1', 'lod2'].map((name, level) => {
            const group = model.groups && model.groups.get(name);
            const parts = group && [...group.meshes.values()][0];
            if (!parts || !parts.length) throw new Error(`the ${kind}'s file has no ${name}`);
            return parts.map(part => {
                const glass = part.material.name === 'glass';
                const paint = Roadworks.MODELS[kind].paint;
                const material = glass ? Roadworks.smokedGlass(Roadworks.MODELS[kind].glass, Roadworks.MODELS[kind].env)
                    : paint && part.material.name === 'paint' ? Object.assign(part.material.clone(), paint) : level ? part.material.clone() : part.material;
                if (!glass && level) material.color = material.color.clone().multiply(new THREE.Color(...Roadworks.MODELS[kind].tones[level]));
                if (typeof Effects !== 'undefined' && Effects.lacquered(material)) Effects.coat(material);
                const mesh = Scenery.fading(new THREE.InstancedMesh(part.geometry, material, n));
                mesh.name = `roadworks:${kind}:${name}:${part.material.name}`;
                mesh.count = 0;
                mesh.visible = false;
                mesh.frustumCulled = false;
                mesh.castShadow = !glass;
                mesh.receiveShadow = true;
                mesh.userData.skipCulling = true;
                mesh.userData.world = 'roadworks';
                this.group.add(mesh);
                return mesh;
            });
        });
        plain.visible = false;
        this.modelLevels[kind] = levels;
        this.modelFades[kind] = new FadeLevels(() => this.writeModel(kind));
        this.modelKeys[kind] = null;
        this.placeModel(kind);
    }

    placeDiggers(x = this.lastX, z = this.lastZ) { this.placeModels(x, z); }

    placeModels(x = this.lastX, z = this.lastZ) {
        for (const kind of Object.keys(this.modelLevels || {})) this.placeModel(kind, x, z);
    }

    // Each piece of a modelled kind drawn at its level by its distance from the bike (MODELS[kind].lod); rewrites the
    // instances only when a level or the set of sites changes
    placeModel(kind, x = this.lastX, z = this.lastZ) {
        const levels = this.modelLevels && this.modelLevels[kind];
        if (!levels) return;
        const [near, far] = Roadworks.MODELS[kind].lod;
        const pieces = [];
        for (const site of this.near || []) for (const e of site.elements) if (e.kind === kind && !e.hidden && !e.struck) pieces.push(e);
        const levelOf = e => {
            if (x === undefined) return 2;
            const d = Math.hypot(e.x - x, e.z - z);
            return d < near ? 0 : d < far ? 1 : 2;
        };
        const chosen = pieces.map(levelOf);
        const key = `${this.placedKey}|${chosen.join('')}`;
        if (key === this.modelKeys[kind]) return;
        this.modelKeys[kind] = key;
        const fades = this.modelFades[kind];
        for (const e of [...fades.things.keys()]) if (e.hidden || e.struck) fades.drop(e);
        fades.begin();
        pieces.forEach((e, k) => fades.want(e, chosen[k]));
        fades.settle();
    }

    writeModel(kind) {
        const levels = this.modelLevels[kind], matrix = this.modelMatrix || (this.modelMatrix = new THREE.Matrix4());
        for (const meshes of levels) for (const mesh of meshes) mesh.count = 0;
        this.modelFades[kind].each((e, level, cut) => {
            FadeLevels.matrix(Roadworks.matrixOf(e, matrix), cut);
            for (const mesh of levels[level]) if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, matrix);
        });
        // (a level no piece is drawn at is hidden: no draw call, and no mesh in the window's count)
        for (const meshes of levels) for (const mesh of meshes) {
            mesh.visible = mesh.count > 0;
            mesh.instanceMatrix.needsUpdate = true;
        }
    }

    // The cab's glass: smoked, so the cab's inside shows faintly, the sky's reflection in it (the scene's environment
    // map) and more of it toward a grazing view. Each pane faces out of the cab and is drawn one sided, so at most one
    // pane lies in front of any pixel and the panes need no order among themselves; it writes no depth, so what is
    // behind it is drawn as it is (the cab's inside, the land), and it casts no shadow
    static smokedGlass(opacity = Roadworks.GLASS_OPACITY, env = 1.4) {
        const [face, edge] = opacity;
        const cacheKey = `roadworks-glass-${face.toFixed(3)}-${edge.toFixed(3)}-${env.toFixed(2)}`;
        Roadworks.glasses = Roadworks.glasses || {};
        if (Roadworks.glasses[cacheKey]) return Roadworks.glasses[cacheKey];
        const glass = new THREE.MeshStandardMaterial({
            name: 'glass', color: new THREE.Color(0.0024, 0.003, 0.0037), roughness: 0.08, metalness: 0,
            envMapIntensity: env, transparent: true, opacity: face, depthWrite: false, side: THREE.FrontSide
        });
        glass.onBeforeCompile = (shader) => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `float glassFacing = clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 );
diffuseColor.a = mix( ${edge.toFixed(3)}, ${face.toFixed(3)}, glassFacing );
#include <opaque_fragment>`);
        };
        glass.customProgramCacheKey = () => cacheKey;
        Roadworks.glasses[cacheKey] = glass;
        return glass;
    }

    // The glass's opacity seen square on and at a grazing view: the digger's, and the van's, lighter so its seats,
    // dash and wheel show through the screen and the doors' glass from the chase camera. The van's takes less of the
    // sky (VAN_GLASS_ENV, the environment map's share): at the digger's share its raked screen went milky
    static get GLASS_OPACITY() { return [0.78, 0.95]; }
    static get VAN_GLASS_OPACITY() { return [0.55, 0.88]; }
    static get VAN_GLASS_ENV() { return 0.8; }
    // The van's paint as the traffic's cars have it (CarModels.LAYOUT paint): a little metal and more of the sky's map, so
    // the bonnet and the roof show the sky. The file's plain dielectric paint (metalness 0) gave a flat white
    static get VAN_PAINT() { return { metalness: 0.15, roughness: 0.32, envMapIntensity: 1.4 }; }

    // An element's matrix: its place and yaw on the road's grade (its frame's up the road's normal), tipped over by its
    // knock (a light thing knocked flat)
    static matrixOf(e, out) {
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e.yaw);
        if (e.grade) {
            const h = e.heading;
            const lateral = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
            const along = new THREE.Vector3(Math.sin(h), e.grade, Math.cos(h)).normalize();
            const normal = new THREE.Vector3().crossVectors(along, lateral).normalize();
            const road = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(lateral, normal, along));
            q.copy(road.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), e.yaw - h)));
        }
        const position = new THREE.Vector3(e.x, e.y, e.z);
        if (e.knock) {
            // About the horizontal axis square to the push, at the foot: falling as a body tips, faster as it goes
            // over, to its rest (Roadworks.knock)
            const k = e.knock;
            const t = Math.min(1, k.t / (k.fallS || 0.35));
            const angle = (k.rest ?? Math.PI / 2 - 0.08) * t * t;
            const axis = new THREE.Vector3(Math.cos(k.heading), 0, -Math.sin(k.heading));
            q.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
        }
        return out.compose(position, q, new THREE.Vector3(e.stretch || 1, 1, 1));
    }

    // Draws the sites within REACH_M of (x, z) and no others, and keeps the lamps and the repair surface on the sites
    // drawn. Rewrites the instances only when the set changes or something was knocked over
    // (`stepped`, in a ride: one verge piece fitted a frame. The walls' plans change many times a second while the land
    // comes in, and a whole site's fit is 5 ms)
    place(x, z, reach = Roadworks.REACH_M, stepped = false) {
        if (!this.group) return;
        this.lastX = x;
        this.lastZ = z;
        if (this.diversions.length && Diversion.place(this, x, z)) this.knocking = true;
        const near = [...this.sites, ...this.diversions.filter(site => site.plan)].filter(site => site.elements.some(e => Math.hypot(e.x - x, e.z - z) < reach));
        // A wall's plan waits on the land's tiles (WorldEnvironment.rideWalls), which arrive after the sites are built:
        // the verge pieces are fitted again whenever a plan changes
        const stamp = this.env && this.env.faceStamp;
        // (each site when it comes near too: a plan that changed while it was far was not fitted)
        for (const site of near) {
            if (site.diversion) continue;
            if (site.vergeStamp !== stamp) {
                site.vergeStamp = stamp;
                // (in a ride only the pieces whose own walls changed: the stamp moves for any wall of the window, and the
                // pieces of a site fitted again each time were up to 12 ms of a frame)
                const waits = new Set(site.unfitted);
                site.unfitted = site.elements.filter(e => e.verge && (!stepped || waits.has(e) || this.wallsChanged(e)));
            }
            if (!site.unfitted || !site.unfitted.length) continue;
            // (a piece still to be fitted when a plan changes again goes last, so every piece has its turn)
            const from = ((site.fitted || 0) + 1) % site.unfitted.length;
            // (in a ride the walls it reads are planned first, over as many frames as they take)
            if (stepped && !this.wallsPlanned(site.unfitted[from])) break;
            site.fitted = (site.fitted || 0) + 1;
            if (this.fitVerge(site, stepped ? site.unfitted.splice(from, 1) : site.unfitted.splice(0))) this.knocking = true;
            if (stepped) break;
        }
        const key = near.map(site => site.id).join(',');
        if (key !== this.placedKey) {
            this.shown.begin();
            for (const site of near) this.shown.want(site, 0);
            this.shown.settle();
        }
        if (key !== this.placedKey || this.knocking) {
            this.placedKey = key;
            this.near = near;
            this.knocking = false;
            const matrix = new THREE.Matrix4();
            const counts = {};
            for (const kind of Object.keys(this.meshes)) counts[kind] = 0;
            let cut = 0;
            const set = (kind, e) => {
                const mesh = this.meshes[kind];
                if (!mesh) return;
                mesh.setMatrixAt(counts[kind]++, FadeLevels.matrix(Roadworks.matrixOf(e, matrix), cut));
            };
            for (const site of this.shown.things.keys()) {
                cut = this.shown.cutOf(site);
                for (const e of site.elements) {
                    if (e.hidden || e.struck) continue;
                    if (e.knock && e.knock.t < e.knock.fallS) this.knocking = true;
                    set(e.kind, e);
                    if (e.board) set('beaconBoard', e);
                    if (e.face) set('signFace', e);
                    if (e.kind === 'light') set('lightPanel', e);
                    if (site.diversion && Roadworks.DIVERTS.includes(e.kind)) set('divertFrame', e);
                }
            }
            for (const [kind, mesh] of Object.entries(this.meshes)) {
                if (kind === 'lamps') continue;
                mesh.count = counts[kind];
                mesh.instanceMatrix.needsUpdate = true;
            }
            this.group.visible = this.shown.things.size > 0;
            this.lampsDirty = true;
            if (typeof RoadSurface !== 'undefined' && RoadSurface.setWorks) RoadSurface.setWorks(near.filter(site => site.closed).slice(0, 2));
            for (const site of this.diversions) if (site.lines) site.lines.visible = near.includes(site);
            if (typeof RoadSurface !== 'undefined' && RoadSurface.setDivert) RoadSurface.setDivert(this.diversions.length ? Diversion.markings(this, near.filter(site => site.diversion), x, z) : null);
        }
        if (this.lampsDirty) this.writeLamps();
        this.placeModels(x, z);
    }

    // The lamps of the lights drawn: each light's state in its colours
    writeLamps() {
        this.lampsDirty = false;
        const lamps = this.meshes && this.meshes.lamps;
        if (!lamps) return;
        const L = Roadworks.LAMPS;
        const matrix = new THREE.Matrix4(), local = new THREE.Matrix4(), color = new THREE.Color();
        let i = 0;
        for (const site of this.shown.things.keys()) {
            const cut = this.shown.cutOf(site);
            for (const light of site.lights) {
                const e = light.element;
                const state = this.light(site, light.direction);
                Roadworks.matrixOf(e, matrix);
                ['red', 'amber', 'green'].forEach((name, k) => {
                    local.makeTranslation(0, Roadworks.LAMP_Y[k], -0.115);
                    lamps.setMatrixAt(i, FadeLevels.matrix(local.premultiply(matrix), cut));
                    const lit = name === state ? L[name].on : L[name].off;
                    lamps.setColorAt(i, color.setRGB(lit[0], lit[1], lit[2]));
                    i++;
                });
            }
        }
        lamps.count = i;
        lamps.instanceMatrix.needsUpdate = true;
        if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
    }

    // One step of the world: the lights' timers, and what is drawn round the bike
    update(position, dtSec = 0) {
        this.step(dtSec);
        // (each fall once: a triangle shares its boards' fall)
        const falls = new Set();
        for (const site of this.near || []) {
            for (const e of site.elements) if (e.knock && e.knock.t < e.knock.fallS) falls.add(e.knock);
        }
        for (const k of falls) { k.t += dtSec; this.knocking = true; }
        if (position) this.place(position.x, position.z, undefined, dtSec > 0);
    }

    // A rider put down at s (a restart in place, a debug skip): where that is inside a single lane, its lights go
    // to green the rider's way, as for a rider who had entered on green. The traffic is moved out of every single
    // lane at the same time (Traffic.clearOfRoadworks), so nothing comes the other way in the lane
    admit(s) {
        const site = this.siteAt(s);
        if (!site) return null;
        site.timer = { index: 0, left: Roadworks.GREEN_S, started: true };
        this.lampsDirty = true;
        return site;
    }

    // A new ride (Game.armWorldStart, a restart of the leg): every knocked thing stands again
    reset() {
        this.rejoin();
        for (const e of this.elements || []) e.knock = null;
        for (const site of this.diversions || []) for (const e of site.elements) e.knock = null;
        for (const e of this.elements || []) if (e.struck) { Object.assign(e, e.struck.was); e.struck.dispose(); e.struck = null; }
        this.knocking = true;
    }

    // A restart in place after a crash: the rider is put down again, and what was knocked over stays down for the rest
    // of the ride
    rejoin() {
        this.riderS = undefined;
        this.riderDirection = 1;
    }

    // Knocks a marker over, away from the bike: it tips about its foot along the bike's way, square to it, and comes to
    // rest where it meets the drawn ground or a wall (Roadworks.tipRest), in a fall as long as gravity takes for its
    // height. Only the player's bike knocks anything (Roadworks.ride; never a ghost, the crew or a scene's bike)
    knock(e, vehicle) {
        const heading = Number.isFinite(vehicle.yawAngle) ? vehicle.yawAngle : e.heading;
        const height = Math.max(0.3, e.box.y1);
        e.knock = { t: 0, heading, rest: this.tipRest(e, heading), fallS: Math.sqrt(2 * height / 9.81) * 1.2 };
        // (the triangle on the closed side's boards is mounted on them: it falls with them, as one body)
        if (e.verge && e.verge.piece === 'gate' && e.site) {
            for (const o of e.site.elements) if (o.kind === 'triangle' && o.s === e.s && Math.sign(o.lat) === Math.sign(e.lat)) o.knock = e.knock;
        }
        this.knocking = true;
        return e.knock;
    }

    // The angle (radians from upright) at which an element tipped toward `heading` about its foot first meets what is
    // drawn there: the ground (the road, the verge, the land) or a wall, a parapet or a rock face (WorldGround.zoneAt).
    // So a board knocked toward a wall leans on it and one knocked along the road lies on the road
    tipRest(e, heading) {
        const most = Math.PI / 2 - 0.04;
        const ground = this.env && this.env.ground, route = this.route;
        if (!ground || typeof ground.locate !== 'function' || typeof route.indexAt !== 'function') return most;
        const index = route.indexAt(Math.max(0, Math.min(route.length, e.s)));
        const b = e.box, ax = Math.cos(heading), az = -Math.sin(heading), fx = Math.sin(heading), fz = Math.cos(heading);
        // (as it is drawn upright, leaning with the road's grade: read plumb, a fence on a hill came to rest in the bank)
        const upright = Roadworks.matrixOf({ ...e, x: 0, y: 0, z: 0, knock: null }, new THREE.Matrix4());
        let points = [];
        for (const lx of [b.x0, (b.x0 + b.x1) / 2, b.x1]) for (const lz of [b.z0, b.z1]) for (const ly of [b.y1, b.y1 * 0.75, b.y1 / 2]) {
            points.push(new THREE.Vector3(lx, ly, lz).applyMatrix4(upright));
        }
        const at = { x: 0, z: 0 };
        // (a point that stands in a wall or under the ground upright is not read: its piece is already against
        // that, and only what it falls into stops it)
        const blocked = (angle, list = points) => {
            const ca = Math.cos(angle), sa = Math.sin(angle);
            for (const p of list) {
                // (rotated about the horizontal axis square to the push: up goes over toward the push)
                const along = p.x * fx + p.z * fz, across = p.x * ax + p.z * az;
                const a2 = along * ca + p.y * sa, y2 = p.y * ca - along * sa;
                at.x = e.x + ax * across + fx * a2;
                at.z = e.z + az * across + fz * a2;
                const loc = ground.locate(at.x, at.z, { start: index - 4, end: index + 4 });
                if (!loc || !Number.isFinite(loc.roadY)) continue;
                const zone = ground.zoneAt(loc, loc.width / 2);
                if (zone && zone.kind === 'wall') return true;
                const y = ground.drawnY(loc);
                if (Number.isFinite(y) && e.y + y2 < y - 0.02) return true;
            }
            return false;
        };
        points = points.filter(p => !blocked(0, [p]));
        // (a step of 0.02 rad: a 2.45 m board comes to rest within 5 cm of what it meets)
        const step = 0.02;
        for (let angle = step; angle <= most; angle += step) if (blocked(angle)) return Math.max(0, angle - step);
        return most;
    }

    // The height of an element's foot under (x, z): its own on the road's grade
    static baseY(e, x, z) {
        return e.y + e.grade * ((x - e.x) * Math.sin(e.heading) + (z - e.z) * Math.cos(e.heading));
    }

    // (x, z) in an element's frame: {a along, c across}
    static local(e, x, z) {
        const dx = x - e.x, dz = z - e.z;
        const cos = Math.cos(e.yaw), sin = Math.sin(e.yaw);
        return { c: dx * cos - dz * sin, a: dx * sin + dz * cos };
    }

    // The gap from (x, z) to an element's box in plan (0 inside)
    static gap(e, x, z) {
        const { a, c } = Roadworks.local(e, x, z);
        const dc = Math.max(e.box.x0 - c, 0, c - e.box.x1);
        const da = Math.max(e.box.z0 - a, 0, a - e.box.z1);
        return Math.hypot(dc, da);
    }

    // The elements of the sites within `reach` of (x, z)
    nearElements(x, z, reach = 30) {
        const out = [];
        for (const site of [...this.sites, ...(this.diversions || []).filter(q => q.plan)]) {
            if (!site.elements) continue;
            const mid = site.elements[0];
            if (!mid || Math.hypot(mid.x - x, mid.z - z) > (site.length || 30) + reach) continue;
            for (const e of site.elements) if (!site.diversion || !e.hidden) out.push(e);
        }
        return out;
    }

    // The top of the ridden surfaces at (x, z), absolute, or null where none is
    surfaceAt(x, z, list = null) {
        let best = null;
        const P = Roadworks.PROFILES;
        for (const e of list || this.nearElements(x, z)) {
            if (e.role !== 'surface') continue;
            const { a, c } = Roadworks.local(e, x, z);
            const h = P[e.kind].h(a, c);
            if (h === null) continue;
            const y = Roadworks.baseY(e, x, z) + h;
            if (best === null || y > best) best = y;
        }
        return best;
    }

    // Contact for the rider's bike, after Vehicle.update has moved it: the ridden surfaces, the light things it knocks,
    // the heavy ones it hits, and the red light it runs
    ride(vehicle, dt) {
        if (!this.elements || vehicle.crashed || !(dt > 0)) return;
        // (eased here, before a bike clear of the site goes no further)
        if (vehicle.roadworksWobble) vehicle.roadworksWobble *= Math.exp(-Roadworks.WOBBLE.ease * dt);
        const pos = vehicle.position;
        const list = this.nearElements(pos.x, pos.z);
        this.followRider(vehicle);
        if (!list.length) { vehicle.roadworksSurface = null; return; }
        const r = Roadworks.BIKE_R;
        // (a scene's bike rides the surfaces but knocks and hits nothing: its fall is the scene's, not the ride's)
        if (vehicle.cine) { this.surfaces(vehicle, dt, list); return; }
        for (const e of list) {
            if (e.role !== 'light' && e.role !== 'heavy') continue;
            if (e.knock || e.hidden || (e.struck && e.struck.over)) continue;
            if (pos.y >= Roadworks.baseY(e, pos.x, pos.z) + e.box.y1 - 0.05) continue;
            if (Roadworks.gap(e, pos.x, pos.z) > r) continue;
            const names = Roadworks.NAMES, keep = Roadworks.KNOCK_KEEP[e.kind];
            if (keep) {
                // A light marker falls over and the bike goes on, leaning for a moment away from the side it was hit on
                const { rad, most } = Roadworks.WOBBLE;
                const side = (e.x - pos.x) * Math.cos(vehicle.yawAngle) - (e.z - pos.z) * Math.sin(vehicle.yawAngle) < 0 ? -1 : 1;
                this.knock(e, vehicle);
                vehicle.speed *= keep;
                vehicle.roadworksWobble = Math.max(-most, Math.min(most, (vehicle.roadworksWobble || 0) + side * rad));
                continue;
            }
            if (Roadworks.FALLS[e.kind]) {
                // An entry board falls over, away from the bike, and the bike crashes: it lies where it fell for the
                // rest of the ride (Roadworks.reset stands it again)
                this.knock(e, vehicle);
                vehicle.isJumping = false;
                vehicle.worldCrash(`Hit the ${names[e.kind]}`, null, 'obstacle');
                vehicle.roadworksSurface = null;
                return;
            }
            const dx = pos.x - e.x, dz = pos.z - e.z, len = Math.hypot(dx, dz) || 1;
            vehicle.velocity.set(dx / len * vehicle.speed * 0.5, 2, dz / len * vehicle.speed * 0.5);
            vehicle.isJumping = false;
            vehicle.worldCrash(`Hit the ${names[e.kind] || 'roadworks'}`, null, 'obstacle');
            if (this.strike(e, vehicle)) { /* the crash has its shape */ }
            else if (vehicle.blockRider) vehicle.blockRider(e.x, e.z, Math.min(e.box.x1 - e.box.x0, e.box.z1 - e.box.z0) / 2);
            vehicle.roadworksSurface = null;
            return;
        }
        this.surfaces(vehicle, dt, list);
    }

    // A heavy piece takes the hit itself: a copy of its own in place of its instance (Struck), at its finest level, which
    // the crash dents and shoves. False where it cannot (no drawing, a scene's bike)
    strike(e, vehicle) {
        if (typeof Struck === 'undefined' || !Struck.ready() || !this.group || !this.meshes || !this.meshes[e.kind] || !vehicle.group) return false;
        if (!e.struck) {
            const levels = this.modelLevels && this.modelLevels[e.kind], matrix = Roadworks.matrixOf(e, new THREE.Matrix4()), at = new THREE.Vector3(), q = new THREE.Quaternion();
            matrix.decompose(at, q, new THREE.Vector3());
            const parts = (levels ? levels[0] : [this.meshes[e.kind]]).flatMap(mesh => Struck.partsOf(mesh));
            const was = { x: e.x, z: e.z, yaw: e.yaw };
            e.struck = new Struck.Thing(this.group, { name: e.kind, parts, at, q, box: e.box, vehicle: e.kind === 'van' ? 'van' : null,
                settled: (x, z, yaw) => Object.assign(e, { x, z, yaw }) });
            e.struck.was = was;
            this.knocking = true;
            this.place(this.lastX, this.lastZ);
        }
        Struck.meet(e.struck, vehicle);
        return true;
    }

    // The ridden surfaces: on one, the bike stands on it as drawn; it leaves it where following it would ask more than
    // LEAVE_G of it downward (a lip, a crest taken fast), with the vertical speed the surface was giving it. In the air,
    // a surface under the bike is landed on as the road is (Vehicle.land and its rules)
    surfaces(vehicle, dt, list) {
        const pos = vehicle.position;
        const top = this.surfaceAt(pos.x, pos.z, list);
        // A surface the bike was on a frame ago and not here now (a restart moved it) is forgotten
        let was = vehicle.roadworksSurface;
        if (was && Math.hypot(pos.x - was.x, pos.z - was.z) > Math.max(3, vehicle.speed * dt * 3)) was = vehicle.roadworksSurface = null;
        if (vehicle.isJumping) {
            vehicle.roadworksSurface = null;
            if (top !== null && vehicle.jumpVelocityY < 0 && pos.y <= top) vehicle.land(top);
            return;
        }
        if (top === null && !was) return;
        const road = vehicle.surfaceAt(pos.x, pos.z);
        const ground = top === null ? road : Math.max(top, road);
        if (!was) {
            // Onto a surface from the road
            if (top !== null && top > pos.y - 0.3) {
                vehicle.roadworksSurface = { y: top, vy: 0, x: pos.x, z: pos.z, road };
                pos.y = top;
            }
            return;
        }
        const vy = (ground - was.y) / dt;
        const moving = vehicle.speed > 0.5;
        // A plate's 3 cm edge is a step down, not a jump: the bike leaves only what stands clear of the road or rises
        // from it. Both are measured from the road, which climbs or falls under the surface itself: on a climb a flat
        // plate rises as fast as the road does, and read alone that threw the bike off its far edge
        const climb = (road - was.road) / dt;
        const clear = was.y - was.road > 0.08 || was.vy - climb > 0.5;
        if (moving && clear && was.vy - vy > Roadworks.LEAVE_G * dt) {
            // Airborne at the speed the surface gave it: the jump's own flight, landing and scoring take over
            vehicle.isJumping = true;
            vehicle.jumpStartHeight = was.y;
            vehicle.jumpVelocityY = was.vy;
            // (with the pitch the surface gave it, as the drawn bike stood: Vehicle.updateMesh, and no rate)
            vehicle.jumpRotation = -Math.atan(vehicle.worldGrade || 0) - (vehicle.rampPitch || 0);
            vehicle.jumpStartRotation = vehicle.jumpRotation;
            vehicle.jumpAngularVel = 0;
            vehicle.jumpWheelSpin = Math.min(vehicle.speed / 50, 0.4);
            vehicle.airWheel = 0;
            vehicle.airTime = 0;
            pos.y = was.y + was.vy * dt;
            vehicle.roadworksSurface = null;
            vehicle.rampPitch = 0;
            return;
        }
        if (top === null) {
            vehicle.roadworksSurface = null;
            vehicle.rampPitch = 0;
            return;
        }
        pos.y = top;
        // The pitch over the road's own (Vehicle.updateMesh adds it to the road's grade)
        vehicle.rampPitch = Math.atan2(vy - climb, Math.max(0.5, vehicle.speed));
        vehicle.roadworksSurface = { y: top, vy, x: pos.x, z: pos.z, road };
    }

    // The rider as the traffic and the lights read it near a single lane: {s, direction, half, rider}, or null away from
    // every site. Traffic keeps its queue gap behind a rider who waits at a light (a car drove on to its place at the
    // line through the bike), and the lights hold their all-red phase while the rider is still in the lane (the far
    // light went green and sent traffic in head-on, which on a long site every rider met)
    riderEntry() {
        const s = this.riderS;
        if (s === null || s === undefined) return null;
        const direction = this.riderDirection || 1;
        return this.siteAhead(s, direction, Roadworks.RIDER_QUEUE_M) ? { vehicle: null, s, direction, half: Roadworks.BIKE_HALF_M, rider: true } : null;
    }

    // Where the rider is on the ride and which way they go along it, for the traffic (riderEntry)
    followRider(vehicle) {
        const s = vehicle.projection && vehicle.projection.index >= 0 ? vehicle.projection.s : null;
        const before = this.riderS;
        this.riderS = s;
        if (s !== null && before !== null && before !== undefined && s !== before && Math.abs(s - before) <= 5) this.riderDirection = Math.sign(s - before);
    }
}
