// RoadSigns: the road signs of a world, placed by rule from its data, in the Swiss shapes and colours of the public
// signal designs (the signalisation ordinance's figures). Nothing is placed by hand and nothing names a place the data
// does not name.
//
//   curve     a red-bordered warning triangle with a bend (one bend) or a double bend (a series), before the bends of
//             the ride: a hairpin (WorldRoute.hairpins) or a bend sharper than bendRadiusM. One sign for a series of
//             bends less than seriesGapM apart, approachM before its first bend in the way the traffic runs
//   giveway   the inverted red-bordered triangle, on each paved side road where it meets the ride, on the right of the
//             traffic that comes out of it, clear of the ride's band and of the side road's own (so not in its mouth)
//   town      the blue place-name board (white name; a red bar across it where the town ends) at each end of a town
//             (manifest.towns, tools/world/limits.mjs: a settlement's area of swissTLM3D at the urban limit)
//   limit     the white disc with a red ring and the limit, where OpenStreetMap's limit changes along the ride
//             (manifest.limits); none where a town's board already says it (in at 50, out at 80)
//   tunnel    the blue tunnel board, before each tunnel's portal and each long gallery's
//   pass      a white board with the pass's name and height (manifest.passes, swissTLM3D's pass points), at the summit
// Every sign stands for one way of the traffic, on its right, and faces it: both ways of every road, so a stage
// ridden either way has its signs (WorldData.useStage turns the data round).
//
// Where: the plan (RoadSigns.plan) is made once, from the route and the data, with no ground. A sign stands on the
// drawn ground at its own place (Scenery.footY), and only where nothing else is there: off every road's band, out of
// every side road's mouth, off a bridge, a tunnel or a gallery, not in a stopping place or a roadworks site, not at a
// wall or a drop, and within ROADSIDE_STEP_M of the road's height. Where its place fails it slides back along the way
// its traffic comes (slideM); where no place passes it is left out. Its place is read when its tile is here
// (RoadSigns.resolve) and kept.
//
// Drawn: the signs within reachM of the bike, one mesh for all of them (one draw call): each a post of PlaceMesh.ROUND
// sides and a plate with its face from one canvas atlas (no text in the geometry), its back the grey of the metal. The
// mesh takes the haze (LandShade.haze), and each sign comes in and goes out of view with the scenery's screen-door
// fade (Scenery.fadeOf, slotFade), so none pops in. A bike that hits a sign's post crashes and the sign falls over
// (RoadSigns.ride): it tips about its foot away from the bike, comes to rest on the ground or against a wall
// (Roadworks.tipRest), and is drawn alone, out of the one mesh, until the next ride (RoadSigns.reset). A sign mounted on
// a wall or a bridge is bolted on: the bike meets the structure first.
class RoadSigns {
    static get RULE() {
        return {
            reachM: 700, rankM: 12,
            // How far before the thing it warns of a sign stands, in the way its traffic comes
            approachM: { curve: 70, tunnel: 60, town: 0, limit: 0, pass: 25 },
            // How far a sign may slide back along its traffic's way to find a place (a pass's board: to the summit's
            // car park's far side)
            slideM: { curve: 40, tunnel: 40, town: 80, limit: 80, pass: 120 }, slideStepM: 4,
            // and a warning that found no place behind may come forward to this far short of what it warns of
            nearM: 25,
            bendRadiusM: 45, bendTurn: 50 * Math.PI / 180, bendSpanM: 30, seriesGapM: 150,
            // Two signs of one way stand at least this far apart along the road
            spacingM: 18,
            // No sign this near the ride's ends (a stage's start and finish are in a stop's car park)
            endsM: 60,
            tunnelMinM: 40, galleryMinM: 100, tubeJoinM: 60,
            // A change of limit this near a town's edge is the town board's to tell, where it is the Swiss default
            townDefault: 50, ruralDefault: 80, townLimitM: 90,
            sideClasses: ['4m Strasse', '6m Strasse', '8m Strasse'], sideMinM: 20,
            // A give-way sign keeps this clear of the ride's band, and looks for its place this far along its road
            giveWayClearM: 1.5, giveWayReachM: 30,
            // The plate's near edge past the verge, the plate's lower edge over the ground, the margin of every band
            outM: 0.35, liftM: 1.5, clearM: 0.2, mouthM: 8, worksM: 5,
            // The plate turned this far (radians) from square to the road, toward it
            turnIn: 0.08,
            // No sign's post within markM of a marker stone or post of the road's edge (Scenery.stoneSites)
            markM: 3,
            // metres a plate keeps clear of a leg's stop: a bike rides out past it
            stopClearM: 1,
            // A plate's corners are rounded by this share of its smaller side, as the signal designs' are
            cornerShare: 0.06,
            // The face's white under the scene's light: a sign's white is not whiter than the limewash of a house
            faceWhite: 0.7,
            // The radius of the concrete collar round a post's foot
            collarM: 0.075
        };
    }

    // The plate of each kind: its shape and its size in metres (the Swiss large sizes, for a main road outside a town:
    // at the normal sizes a sign was a speck from the chase camera)
    static get PLATES() {
        return {
            curve: { shape: 'triangle', w: 1.2, h: 1.04 },
            giveway: { shape: 'triangle-down', w: 1.2, h: 1.04 },
            limit: { shape: 'disc', w: 0.86, h: 0.86 },
            tunnel: { shape: 'square', w: 0.86, h: 0.86 },
            town: { shape: 'rect', w: 1.8, h: 0.6 },
            pass: { shape: 'rect', w: 1.9, h: 0.75 }
        };
    }

    // The colours of the faces and the metal: the signal designs' red, blue, white and black, and galvanised steel
    static get COLORS() {
        return { red: '#c1121c', blue: '#1b4f9c', white: '#f4f4f2', black: '#141414', metal: [0.52, 0.52, 0.51], back: [0.42, 0.42, 0.42], collar: [0.5, 0.49, 0.46] };
    }

    // The order a sign takes a place in when two of one way would stand nearer than spacingM: the first keeps it
    static get PRIORITY() { return ['town', 'limit', 'giveway', 'pass', 'tunnel', 'curve']; }

    // The face's width over its height in the atlas, as cells of ATLAS.cell
    static get ATLAS() { return { size: 1536, cell: 192, pad: 6 }; }

    // The bends of the route that a curve sign warns of: [{s0, s1, sign, hairpin}] in ride order. A bend is where the
    // road turns more than bendSpanM / bendRadiusM inside bendSpanM; runs of it less than 10 m apart are one bend, and
    // a bend that turns less than bendTurn in all is none. `sign` is its way for the ride's direction (positive toward
    // +lateral: a left bend), `hairpin` whether a hairpin of WorldRoute.hairpins is in it
    static bends(route, flip = false) {
        const R = RoadSigns.RULE, L = route.length, half = R.bendSpanM / 2, sharp = R.bendSpanM / R.bendRadiusM;
        const runs = [];
        // (read on a grid of the ride's own run, so a stage ridden against it finds the same bends: `flip`)
        const grid = [];
        for (let g = half; g <= L - half; g += 5) grid.push(flip ? L - g : g);
        grid.sort((p, q) => p - q);
        for (const s of grid) {
            const turn = route.headingChange(s - half, s + half);
            if (Math.abs(turn) < sharp) continue;
            const sign = Math.sign(turn), last = runs[runs.length - 1];
            if (last && last.sign === sign && s - last.s1 <= 10) last.s1 = s;
            else runs.push({ s0: s, s1: s, sign });
        }
        const pins = typeof route.hairpins === 'function' ? route.hairpins() : [];
        return runs.filter(b => Math.abs(route.headingChange(Math.max(0, b.s0 - half), Math.min(L, b.s1 + half))) >= R.bendTurn || pins.some(h => h.apex >= b.s0 - half && h.apex <= b.s1 + half))
            .map(b => ({ s0: Math.max(0, b.s0 - half), s1: Math.min(L, b.s1 + half), sign: b.sign, hairpin: pins.some(h => h.apex >= b.s0 - half && h.apex <= b.s1 + half) }));
    }

    // Every sign of the world, with no ground: [{key, kind, face, dir, s, side, warns}] for a sign by the ride (`s` its
    // place before any slide, `dir` +1 for the traffic that runs the ride's way, -1 for the other, `side` its lateral
    // side: the right of its traffic), and [{key, kind: 'giveway', face, edgeId, node, toward}] for a side road's.
    // `warns` is the span a curve or tunnel sign warns of. `data` gives manifest (limits, towns, passes, structures),
    // junctions, edges and nodes
    static plan(route, data) {
        const R = RoadSigns.RULE, L = route.length, manifest = data.manifest || {};
        const out = [];
        const add = (kind, face, dir, s, extra = {}) => {
            if (!(s >= R.endsM && s <= L - R.endsM) && kind !== 'pass') return;
            out.push({ key: `${kind}:${dir}:${Math.round(s)}:${face}`, kind, face, dir, s: Math.max(1, Math.min(L - 1, s)), side: -dir, ...extra });
        };
        const towns = manifest.towns || [];
        const inTown = s => towns.some(t => s >= t.s0 && s <= t.s1);

        // The bends, grouped into series for each way of the traffic
        const bends = RoadSigns.bends(route, !!(data.stage && data.stage.dir === -1));
        for (const dir of [1, -1]) {
            const list = dir === 1 ? bends : bends.slice().reverse();
            let group = null;
            const close = () => {
                if (!group) return;
                const first = group[0], at = dir === 1 ? first.s0 - R.approachM.curve : first.s1 + R.approachM.curve;
                const way = first.sign * dir > 0 ? 'left' : 'right';
                const span = dir === 1 ? { s0: first.s0, s1: group[group.length - 1].s1 } : { s0: group[group.length - 1].s0, s1: first.s1 };
                if (!inTown(at)) add('curve', `${group.length > 1 ? 'double' : 'curve'}-${way}`, dir, at, { warns: { ...span, hairpin: group.some(b => b.hairpin) } });
                group = null;
            };
            for (const b of list) {
                const gap = group ? (dir === 1 ? b.s0 - group[group.length - 1].s1 : group[group.length - 1].s0 - b.s1) : Infinity;
                if (gap > R.seriesGapM) close();
                (group || (group = [])).push(b);
            }
            close();
        }

        // The tunnels and the long galleries: runs of tube less than tubeJoinM apart are one
        const tubes = [];
        for (const st of (manifest.structures || []).filter(st => st.kind === 'tunnel' || st.kind === 'gallery').sort((a, b) => a.s0 - b.s0)) {
            const last = tubes[tubes.length - 1];
            if (last && st.s0 - last.s1 < R.tubeJoinM) { last.s1 = Math.max(last.s1, st.s1); last.long = last.long || RoadSigns.longTube(st); }
            else tubes.push({ s0: st.s0, s1: st.s1, long: RoadSigns.longTube(st) });
        }
        for (const t of tubes) {
            if (!t.long) continue;
            add('tunnel', 'tunnel', 1, t.s0 - R.approachM.tunnel, { warns: { s0: t.s0, s1: t.s1 } });
            add('tunnel', 'tunnel', -1, t.s1 + R.approachM.tunnel, { warns: { s0: t.s0, s1: t.s1 } });
        }

        // The towns' boards: in where the traffic comes into the town, out where it leaves
        for (const t of towns) {
            add('town', `town-in:${t.name}`, 1, t.s0);
            add('town', `town-out:${t.name}`, 1, t.s1);
            add('town', `town-in:${t.name}`, -1, t.s1);
            add('town', `town-out:${t.name}`, -1, t.s0);
        }

        // The limits where they change, but where a town's board says the Swiss default
        const runs = (manifest.limits && manifest.limits.ride) || [];
        for (let i = 1; i < runs.length; i++) {
            const s = runs[i][0];
            for (const dir of [1, -1]) {
                const now = dir === 1 ? runs[i][2] : runs[i - 1][2];
                const entering = towns.some(t => Math.abs((dir === 1 ? t.s0 : t.s1) - s) <= R.townLimitM);
                const leaving = towns.some(t => Math.abs((dir === 1 ? t.s1 : t.s0) - s) <= R.townLimitM);
                if ((entering && now === R.townDefault) || (leaving && now === R.ruralDefault)) continue;
                add('limit', `limit-${now}`, dir, s);
            }
        }

        // The passes' boards at the summit, before it in each way
        for (const p of manifest.passes || []) {
            const face = `pass:${p.name}:${p.heightM}`;
            add('pass', face, 1, Math.max(R.approachM.pass, p.s - R.approachM.pass));
            add('pass', face, -1, Math.min(L - R.approachM.pass, p.s + R.approachM.pass));
        }

        // Two signs of one way nearer than spacingM: the one of lower priority moves back along its traffic's way
        const rank = k => RoadSigns.PRIORITY.indexOf(k);
        for (const dir of [1, -1]) {
            // (in the order its traffic meets them, so a stage ridden either way keeps the same ones)
            const mine = out.filter(q => q.dir === dir).sort((a, b) => rank(a.kind) - rank(b.kind) || dir * (a.s - b.s));
            const kept = [];
            for (const q of mine) {
                for (let guard = 0; guard < 20 && kept.some(k => Math.abs(k.s - q.s) < R.spacingM); guard++) q.s -= dir * R.spacingM / 2;
                kept.push(q);
            }
        }

        // The give-way signs: each paved side road at each junction node of the ride
        const seen = new Set();
        for (const j of data.junctions || []) {
            for (const e of data.edges || []) {
                if (e.onRide || (e.a !== j.node && e.b !== j.node) || !R.sideClasses.includes(e.cls) || e.length < R.sideMinM) continue;
                const key = `giveway:${e.id}:${j.node}`;
                if (seen.has(key)) continue;
                seen.add(key);
                out.push({ key, kind: 'giveway', face: 'giveway', edgeId: e.id, node: j.node, toward: e.b === j.node ? 1 : -1 });
            }
        }
        return out;
    }

    static longTube(st) {
        const R = RoadSigns.RULE;
        return st.s1 - st.s0 >= (st.kind === 'tunnel' ? R.tunnelMinM : R.galleryMinM);
    }

    // `env` a WorldEnvironment (or what the tests give: route, data, ground, scenery, roadworks)
    constructor(env) {
        this.env = env;
        this.route = env.route;
        this.signs = RoadSigns.plan(env.route, env.data);
        this.group = typeof THREE !== 'undefined' ? new THREE.Group() : null;
        if (this.group) this.group.name = 'world-road-signs';
        this.mesh = null;
        this.drawn = [];
        this.triangles = 0;
        this.atBike = null;
        this.scratch = {};
        this.shut = ((env.roadworks && env.roadworks.sites) || []).map(site => ({ s0: site.s0, s1: site.s1 }));
        // Where each ride sign is, roughly, before its place is read: the way to tell which are near the bike
        for (const q of this.signs) {
            if (q.kind === 'giveway') {
                const nodes = env.data.nodes;
                q.near = { x: nodes.x[q.node], z: nodes.z[q.node] };
            } else {
                const p = this.route.sample(q.s, this.scratch);
                q.near = { x: p.x, z: p.z };
            }
        }
    }

    // How many signs of each kind the plan has
    counts() {
        const out = {};
        for (const q of this.signs) out[q.kind] = (out[q.kind] || 0) + 1;
        return out;
    }

    // The place of a sign: {x, y, z, heading (the way its face looks), s} or null where it has none; undefined while
    // the ground under its first try is not here. Read once and kept
    resolve(q) {
        if (q.place !== undefined) return q.place;
        this.unread = null;
        const got = q.kind === 'giveway' ? this.sidePlace(q) : this.ridePlace(q);
        q.unread = this.unread;
        if (q.unread) return undefined;
        if (got !== undefined) q.place = got;
        return got;
    }

    // A ride sign's place: at its s, else slid back along the way its traffic comes, slideStepM at a time
    ridePlace(q) {
        const R = RoadSigns.RULE, plate = RoadSigns.PLATES[q.kind];
        const others = this.signs.filter(o => o !== q && o.dir === q.dir && o.kind !== 'giveway');
        // Back along its traffic's way first; a warning may then come forward, to `nearM` short of what it warns of
        const tries = [];
        for (let k = 0; k * R.slideStepM <= R.slideM[q.kind]; k++) tries.push(k);
        const ahead = q.warns ? Math.floor(((q.dir === 1 ? q.warns.s0 - q.s : q.s - q.warns.s1) - R.nearM) / R.slideStepM) : 0;
        for (let k = 1; k <= ahead; k++) tries.push(-k);
        // Where no verge in reach is free, a warning or a limit is mounted on a bridge's parapet or a retaining wall's
        // coping instead (mountSpot), at the first of the same places that has one
        for (const spot of [(s) => this.rideSpot(s, q.side, plate), (s) => (q.kind === 'pass' || q.kind === 'town' ? null : this.mountSpot(s, q.side, plate))]) {
            for (const k of tries) {
                const s = q.s - q.dir * k * R.slideStepM;
                if (s < 1 || s > this.route.length - 1) break;
                // (not where another sign of its way was planned)
                if (k !== 0 && others.some(o => Math.abs(o.s - s) < R.spacingM / 2)) continue;
                const got = spot(s);
                // (a place not here yet may be free: judged without it, a sign was left out or not by where the bike came from)
                if (got === undefined) return undefined;
                if (got) {
                    // Its face looks back along its traffic's way, turned a little toward the road (so its edge shows)
                    got.heading = got.roadHeading + (q.dir === 1 ? Math.PI : 0) - R.turnIn;
                    got.s = s;
                    return got;
                }
            }
        }
        return null;
    }

    // A plate mounted where the road's edge is a structure: {x, y, z, roadHeading, mount, post, foot, lift} or null.
    // On a bridge (not a viaduct: its faces are its own) the post is bolted to the parapet's outer face, from the
    // deck's underside up; on a retaining wall with no row of stones the post stands on the coping's inner edge (the
    // band the physics reads, WorldGround.wallBand). The plate's inner edge stands over the parapet's inner face or the
    // coping's inner edge, so no plate is over the carriageway; its lower edge liftM over the road. Never in a tunnel or
    // a gallery
    mountSpot(s, side, plate) {
        const R = RoadSigns.RULE, env = this.env, ground = env.ground, roads = env.scenery.roads, route = this.route, points = route.points;
        if (!roads) return null;
        for (const span of this.shut) if (s >= span.s0 - R.worksM && s <= span.s1 + R.worksM) return null;
        const i = Math.min(points.length - 2, route.indexAt(s));
        const a = points[i], b = points[i + 1];
        for (const q of [a, b]) if (q.flags && (q.flags.tunnel || q.flags.gallery)) return null;
        const p = route.sample(s, this.scratch);
        const half = p.width / 2, cos = Math.cos(p.heading), sin = Math.sin(p.heading);
        const at = o => ({ x: p.x + side * o * cos, z: p.z - side * o * sin });
        let post, inner, foot;
        if (a.flags && b.flags && a.flags.bridge && b.flags.bridge) {
            if (a.viaduct || b.viaduct) return null;
            inner = half + WorldGround.PARAPET_M;
            post = inner + RoadMesh.PARAPET_W_M + 0.04;
            foot = p.y - RoadMesh.DECK_M;
        } else if (typeof env.walledAt === 'function' && env.walledAt(i, side) && !(env.wallStoned && env.wallStoned(i, side))) {
            const band = ground.wallBand({ index: i, lateral: side, t: 0, flags: a.flags }, half);
            if (!band || !(band.to - band.from > 0.3)) return null;
            // (the plate centred on its post, the post on the coping)
            inner = band.from;
            post = band.from + plate.w / 2;
            if (post > band.to - 0.1) return null;
            const c = at(post);
            foot = ground.groundY(c.x, c.z, { start: i - 4, end: i + 4 }, false, {});
            if (!Number.isFinite(foot) || Math.abs(foot - p.y - RoadMesh.COPING_UP_M) > 0.3) return null;
        } else return null;
        if (inner < half + 0.3) return null;
        const c = at(inner + plate.w / 2), q = at(post);
        if (ground.tileHeight(c.x, c.z) === null || !this.sidesHere(c.x, c.z)) return undefined;
        // (by its own strand of the ride, and out of every side road's mouth)
        const near = {};
        roads.clearance(c.x, c.z, plate.w + 2, null, false, near);
        if (!near.segment || near.segment.edgeId !== null || Math.abs((near.segment.index ?? i) - i) > 6) return null;
        if (roads.clearanceOfSides(c.x, c.z, R.mouthM) < R.mouthM) return null;
        return { x: c.x, y: p.y, z: c.z, roadHeading: p.heading, mount: foot < p.y ? 'bridge' : 'wall', post: { x: q.x, z: q.z }, foot, lift: p.y + R.liftM };
    }

    // Whether a plate of `plate` may stand beside the ride at s on `side`: {x, y, z, roadHeading} or null; undefined
    // where its ground is not here yet
    rideSpot(s, side, plate) {
        const R = RoadSigns.RULE, env = this.env, ground = env.ground, scenery = env.scenery, roads = scenery.roads, route = this.route, points = route.points;
        if (!roads) return null;
        for (const span of this.shut) if (s >= span.s0 - R.worksM && s <= span.s1 + R.worksM) return null;
        const i = Math.min(points.length - 2, route.indexAt(s));
        const loc = { lateral: side, t: 0 };
        for (let j = Math.max(0, i - 1); j <= Math.min(points.length - 1, i + 2); j++) {
            const q = points[j];
            if (q.flags && (q.flags.bridge || q.flags.tunnel || q.flags.gallery)) return null;
            if (q[side > 0 ? 'safeP' : 'safeN']) return null;
            loc.index = j;
            loc.flags = q.flags;
            if (typeof ground.bridgeOrDrop === 'function' && ground.bridgeOrDrop(loc, q.width / 2)) return null;
        }
        const p = route.sample(s, this.scratch);
        const cos = Math.cos(p.heading), sin = Math.sin(p.heading);
        const edge = p.width / 2 + RoadClearance.verge();
        const o = side * (edge + R.outM + plate.w / 2);
        const x = p.x + o * cos, z = p.z - o * sin;
        if (ground.tileHeight(x, z) === null || !this.sidesHere(x, z)) return undefined;
        if (this.onStop(x, z, plate)) return null;
        // Off every band, the plate's ends too, and by its own strand of the ride
        const near = {};
        if (roads.clearance(x, z, plate.w / 2 + R.clearM + 1, null, false, near) < plate.w / 2 + R.clearM) return null;
        if (!near.segment || near.segment.edgeId !== null || near.segment.place || Math.abs(near.segment.index - i) > 6) return null;
        if (roads.clearanceOfSides(x, z, R.mouthM) < R.mouthM) return null;
        const y = scenery.footY(x, z, i, Scenery.ROADSIDE_STEP_M);
        if (y === null) return null;
        // (a house, or a stopping place's prop: a marker post of a layby markM off)
        if (typeof scenery.houseAt === 'function' && scenery.houseAt(x, z, Math.max(plate.w / 2 + 0.3, R.markM))) return null;
        if (this.nearMarker(x, z)) return null;
        return { x, y, z, roadHeading: p.heading };
    }

    // Whether a plate at (x, z) would stand on a leg's stop or in its way in (StopArea): a sign stood in the way out of the
    // yard at Andermatt
    onStop(x, z, plate) {
        return (this.env.stopAreas || []).some(area => area.holds(x, z, plate.w / 2 + RoadSigns.RULE.stopClearM));
    }

    // Whether a marker stone or post of the road's edge stands within markM of (x, z): the stones the rule puts on the
    // tile there (Scenery.stoneSites, every one, whether the window draws it or not), read once a tile
    nearMarker(x, z) {
        const scenery = this.env.scenery;
        if (typeof scenery.stoneSites !== 'function') return false;
        const m = typeof WorldData !== 'undefined' ? WorldData.TILE_M : 512, R = RoadSigns.RULE;
        const cache = this.marks || (this.marks = new Map());
        for (let tx = Math.floor((x - R.markM) / m); tx <= Math.floor((x + R.markM) / m); tx++) {
            for (let tz = Math.floor((z - R.markM) / m); tz <= Math.floor((z + R.markM) / m); tz++) {
                const key = `${tx},${tz}`;
                // (in a ride a tile not read yet is left to the frames to come, and the sign asks again: resolve)
                if (!cache.has(key) && this.stepping) {
                    this.unread = [tx, tz];
                    return true;
                }
                if (!cache.has(key)) cache.set(key, scenery.stoneSites({ tx, tz, key }).map(q => [q.x, q.z]));
                if (cache.get(key).some(([sx, sz]) => Math.hypot(sx - x, sz - z) < R.markM)) return true;
            }
        }
        return false;
    }

    // Whether the stones of the tile at (x, z) are read (nearMarker's); reads a slice of them where they are not
    marksNear(x, z) {
        const m = typeof WorldData !== 'undefined' ? WorldData.TILE_M : 512;
        return this.marksOf(Math.floor(x / m), Math.floor(z / m));
    }

    marksOf(tx, tz) {
        const scenery = this.env.scenery;
        if (typeof scenery.stoneSitesSteps !== 'function') return true;
        const key = `${tx},${tz}`;
        const cache = this.marks || (this.marks = new Map());
        if (cache.has(key)) return true;
        // (one tile at a time: the one begun is ended first, whichever sign asks)
        if (!this.marking) this.marking = { key, steps: scenery.stoneSitesSteps({ tx, tz, key }) };
        const until = performance.now() + RoadSigns.MARKS_MS;
        for (;;) {
            const got = this.marking.steps.next();
            if (got.done) {
                cache.set(this.marking.key, got.value.map(q => [q.x, q.z]));
                this.marking = null;
                return cache.has(key);
            }
            if (performance.now() >= until) return false;
        }
    }

    // The time a frame may spend on it
    static get MARKS_MS() { return 1.5; }

    // Whether every side road that could reach a sign at (x, z) is here (its chunk resident): a mouth or a band not yet
    // known is not clear of it. Read again as the bike comes nearer
    // (and every chunk of each side road that has a sample there: RoadClearance knows a side road once all of it is
    // here). The missing chunks are asked for
    sidesHere(x, z) {
        const data = this.env.data;
        if (!data.chunksNear || !data.chunks || !data.edges) return true;
        const near = data.chunksNear(x, z, RoadSigns.RULE.mouthM + 30);
        if (!near.length) return true;
        const lo = Math.min(...near), hi = Math.max(...near), missing = new Set();
        for (const edge of data.edges) {
            if (edge.onRide || edge.spur) continue;
            const c0 = data.chunkOf(edge.first), c1 = data.chunkOf(edge.first + edge.count - 1);
            if (c1 < lo || c0 > hi || !near.some(k => k >= c0 && k <= c1)) continue;
            for (let k = c0; k <= c1; k++) if (!data.chunks.has(k)) missing.add(k);
        }
        if (!missing.size) return true;
        // (a load the streamer keeps, so a settle waits for it: the chunks change what the roads built after them keep
        // clear of, and came in before or after those builds by how long the read took, WorldStreamer.settle)
        const load = data.ensureChunks([...missing]).catch(error => console.warn(`road signs: side chunks: ${error.message}`));
        if (this.env.streamer) this.env.streamer.track(load);
        return false;
    }

    // A give-way sign's place: along its side road from the junction outward, on the right of the traffic that comes to
    // the ride, where the plate keeps clear of every band and giveWayClearM clear of the ride's
    sidePlace(q) {
        const R = RoadSigns.RULE, env = this.env, data = env.data, scenery = env.scenery, roads = scenery.roads, plate = RoadSigns.PLATES.giveway;
        const e = data.edgeSamples(q.edgeId);
        if (!e || !roads) return undefined;
        const n = e.x.length;
        // From the node out along the edge: the node is its end b (toward +1) or its start a
        const order = Array.from({ length: n }, (_, k) => (q.toward === 1 ? n - 1 - k : k));
        // The right of the traffic coming to the node: it runs the edge's way when the node is b
        const side = q.toward === 1 ? -1 : 1;
        let run = 0;
        for (let k = 1; k < n; k++) {
            const i = order[k], h = order[k - 1];
            run += Math.hypot(e.x[i] - e.x[h], e.z[i] - e.z[h]);
            if (run > R.giveWayReachM + 15) return null;
            const cos = Math.cos(e.heading[i]), sin = Math.sin(e.heading[i]);
            const o = side * (e.width[i] / 2 + RoadClearance.verge() + R.outM + plate.w / 2);
            const x = e.x[i] + o * cos, z = e.z[i] - o * sin;
            if (env.ground.tileHeight(x, z) === null || !this.sidesHere(x, z)) return undefined;
            if (roads.clearance(x, z, plate.w / 2 + R.clearM + 1) < plate.w / 2 + R.clearM) continue;
            if (this.onStop(x, z, plate)) continue;
            // (not in the ride's mouth: the whole plate keeps giveWayClearM off the ride)
            if (roads.clearance(x, z, plate.w / 2 + R.giveWayClearM + 1, () => true) < plate.w / 2 + R.giveWayClearM) continue;
            const y = scenery.footY(x, z, null, Infinity);
            if (y === null || Math.abs(y - e.y[i]) > Scenery.ROADSIDE_STEP_M) continue;
            if (typeof scenery.houseAt === 'function' && scenery.houseAt(x, z, plate.w / 2 + 0.3)) continue;
            if (this.nearMarker(x, z)) continue;
            // Its face looks along the side road away from the ride, at the traffic that comes
            return { x, y, z, heading: e.heading[i] + (q.toward === 1 ? Math.PI : 0), s: null };
        }
        return null;
    }

    // The signs drawn now: those placed within reachM of the bike. Chosen again every rankM the bike moves; a sign that
    // comes or goes in view fades (Scenery.fadeOf)
    // (`stepped`, in a ride: the stones of a tile, read for the first sign near it, are read a slice a frame: 6 to 22 ms)
    update(position, force = false, stepped = false) {
        if (!position || !this.group) return;
        const R = RoadSigns.RULE, scenery = this.env.scenery;
        const ended = this.drawn.some(d => d.going && !(d.st.amount > 0 && d.st.dir < 0));
        if (!force && !ended && this.atBike && Math.hypot(position.x - this.atBike.x, position.z - this.atBike.z) < R.rankM) return;
        this.atBike = { x: position.x, z: position.z };
        const chosen = [];
        for (const q of this.signs) {
            if (Math.hypot(q.near.x - position.x, q.near.z - position.z) > R.reachM + 60) continue;
            // (and those of a tile beside it, which a place it tried reads: 26 ms at once)
            if (stepped && q.place === undefined && !(this.marksNear(q.near.x, q.near.z) && (!q.unread || this.marksOf(...q.unread)))) {
                // (asked again on the next frame)
                this.atBike = null;
                continue;
            }
            this.stepping = stepped;
            const place = this.resolve(q);
            this.stepping = false;
            if (q.unread) this.atBike = null;
            if (!place || Math.hypot(place.x - position.x, place.z - position.z) > R.reachM) continue;
            chosen.push(q);
        }
        const keys = new Set(chosen.map(q => q.key));
        const next = [];
        for (const q of chosen) {
            const st = scenery.fadeOf(`sign:${q.key}`, 'sign');
            scenery.fadeTo(st, 'sign', scenery.inView(q.place.x, q.place.y + 2, q.place.z, 1));
            next.push({ q, st, going: false });
        }
        // What was drawn and is no longer chosen fades out in view, and goes at once out of it
        for (const d of this.drawn) {
            if (keys.has(d.q.key)) continue;
            if (scenery.fadeOut(d.st, scenery.inView(d.q.place.x, d.q.place.y + 2, d.q.place.z, 1))) next.push({ ...d, going: true });
        }
        const same = next.length === this.drawn.length && next.every((d, k) => this.drawn[k].q === d.q && this.drawn[k].going === d.going);
        this.drawn = next;
        if (!same || !this.mesh) this.build();
    }

    // The posts of a sign at its place, [{x, z}] (as signGeometry stands them), none for a mounted sign: its post is
    // bolted to a wall or a bridge, which stops the bike first
    static postsOf(q, place) {
        if (!place || place.post) return [];
        const R = RoadSigns.RULE, plate = RoadSigns.plateOf(q.face), thick = 0.04, radius = RoadSigns.POST_R_M;
        const fx = Math.sin(place.heading), fz = Math.cos(place.heading), rx = fz, rz = -fx;
        const offsets = plate.w > 1.2 ? [-plate.w * 0.3, plate.w * 0.3] : [0];
        return offsets.map(lx => ({ x: place.x + rx * lx - fx * (thick + radius), z: place.z + rz * lx - fz * (thick + radius), top: (place.lift ?? place.y + R.liftM) + plate.h }));
    }

    // A post's radius
    static get POST_R_M() { return 0.035; }

    // Contact for the player's bike: a post within the bike's half width (Roadworks.BIKE_R) under the plate's top
    // crashes it and knocks the sign over. A scene's bike hits nothing. The fallen signs' fall goes on here
    ride(vehicle, dt) {
        this.stepFalls(dt);
        if (!vehicle || vehicle.crashed || vehicle.cine || !(dt > 0)) return;
        const pos = vehicle.position, reach = Roadworks.BIKE_R + RoadSigns.POST_R_M;
        for (const d of this.drawn) {
            const q = d.q;
            if (q.knock || !q.place || Math.abs(q.place.x - pos.x) > 3 || Math.abs(q.place.z - pos.z) > 3) continue;
            for (const post of RoadSigns.postsOf(q, q.place)) {
                if (Math.hypot(post.x - pos.x, post.z - pos.z) > reach || pos.y > post.top) continue;
                this.knock(q, vehicle.yawAngle);
                vehicle.isJumping = false;
                vehicle.worldCrash('Hit a road sign', null, 'obstacle');
                return;
            }
        }
    }

    // Knocks a sign over toward `heading`: it falls about its post's foot to its rest (Roadworks.tipRest, read on a box
    // of the sign's own size) as gravity takes it, and is drawn alone from now on (fallenMesh)
    knock(q, heading) {
        const place = q.place, plate = RoadSigns.plateOf(q.face), R = RoadSigns.RULE;
        const top = (place.lift ?? place.y + R.liftM) + plate.h - place.y;
        const foot = RoadSigns.postsOf(q, place)[0] || place;
        const box = { x0: -plate.w / 2, x1: plate.w / 2, z0: -0.05, z1: 0.05, y0: 0, y1: top };
        const element = { x: foot.x, y: place.y, z: foot.z, s: place.s ?? 0, yaw: place.heading, box };
        const works = this.env.roadworks;
        const rest = works && works.tipRest ? works.tipRest(element, heading) : Math.PI / 2 - 0.04;
        q.knock = { t: 0, heading, rest, fallS: Math.sqrt(2 * top / 9.81) * 1.2, foot: { x: foot.x, y: place.y, z: foot.z } };
        this.knocked = (this.knocked || 0) + 1;
        if (this.group) this.build();
        return q.knock;
    }

    // The fallen signs' fall: each one's angle by its time, written to its own mesh's matrix
    stepFalls(dt) {
        if (!this.fallen) return;
        for (const [q, mesh] of this.fallen) {
            const k = q.knock;
            if (k.t >= k.fallS && mesh.userData.rested) continue;
            k.t += dt > 0 ? dt : 0;
            RoadSigns.fallMatrix(k, mesh.matrix);
            mesh.userData.rested = k.t >= k.fallS;
        }
    }

    // A fallen sign's matrix: turned about the horizontal axis square to the push, through its post's foot
    static fallMatrix(k, out) {
        const t = Math.min(1, k.t / k.fallS), angle = k.rest * t * t;
        const axis = new THREE.Vector3(Math.cos(k.heading), 0, -Math.sin(k.heading));
        const foot = new THREE.Vector3(k.foot.x, k.foot.y, k.foot.z);
        const turn = new THREE.Matrix4().makeRotationAxis(axis, angle);
        return out.makeTranslation(foot.x, foot.y, foot.z).multiply(turn).multiply(new THREE.Matrix4().makeTranslation(-foot.x, -foot.y, -foot.z));
    }

    // A new ride: every fallen sign stands again
    reset() {
        let any = false;
        for (const q of this.signs) if (q.knock) { q.knock = null; any = true; }
        if (this.fallen) {
            for (const mesh of this.fallen.values()) { this.group.remove(mesh); mesh.geometry.dispose(); }
            this.fallen = null;
        }
        if (any && this.group) this.build();
    }

    // A fallen sign's own mesh (its geometry as the one mesh's, its fade cut nought: it is near the bike)
    fallenMesh(q) {
        const out = { positions: [], uvs: [], colors: [] };
        RoadSigns.signGeometry(out, q, q.place, this.atlas());
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(out.uvs, 2));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colors, 3));
        geometry.setAttribute('fadeCut', new THREE.Float32BufferAttribute(new Float32Array(out.positions.length / 3), 1));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, RoadSigns.material(this.atlas()));
        mesh.customDepthMaterial = Scenery.fadeDepth(mesh.material);
        mesh.name = 'road-sign-fallen';
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        Object.assign(mesh.userData, { world: 'scenery', skipCulling: true, sign: q.key });
        RoadSigns.fallMatrix(q.knock, mesh.matrix);
        if (this.env.onMeshBuilt) this.env.onMeshBuilt(mesh);
        return mesh;
    }

    // The one mesh of the signs drawn, its fades written; a fallen sign is drawn alone (fallenMesh)
    build() {
        if (this.mesh) {
            this.group.remove(this.mesh);
            this.mesh.geometry.dispose();
            this.mesh = null;
        }
        this.triangles = 0;
        const out = { positions: [], uvs: [], colors: [] };
        const runs = [];
        // (each fallen sign of those drawn in its own mesh, made once; one no longer drawn goes)
        for (const d of this.drawn) {
            if (!d.q.knock) continue;
            if (!this.fallen) this.fallen = new Map();
            if (!this.fallen.has(d.q)) {
                const mesh = this.fallenMesh(d.q);
                this.fallen.set(d.q, mesh);
                this.group.add(mesh);
            }
        }
        if (this.fallen) {
            for (const [q, mesh] of this.fallen) {
                mesh.visible = this.drawn.some(d => d.q === q && !d.going);
                if (mesh.visible) this.triangles += mesh.geometry.attributes.position.count / 3;
            }
        }
        for (const d of this.drawn) {
            if (d.q.knock) continue;
            const first = out.positions.length / 3;
            RoadSigns.signGeometry(out, d.q, d.q.place, this.atlas());
            runs.push({ st: d.st, first, count: out.positions.length / 3 - first });
        }
        if (!runs.length) return;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.positions, 3));
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(out.uvs, 2));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(out.colors, 3));
        geometry.setAttribute('fadeCut', new THREE.Float32BufferAttribute(new Float32Array(out.positions.length / 3), 1));
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, RoadSigns.material(this.atlas()));
        mesh.customDepthMaterial = Scenery.fadeDepth(mesh.material);
        mesh.name = 'road-signs';
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        Object.assign(mesh.userData, { world: 'scenery', skipCulling: true, signs: this.drawn.filter(d => !d.q.knock).map(d => d.q.key) });
        const scenery = this.env.scenery;
        for (const r of runs) {
            r.st.slots.length = 0;
            scenery.slotFade(r.st, geometry.attributes.fadeCut, r.first, 1, r.count, false);
        }
        this.mesh = mesh;
        this.triangles += out.positions.length / 9;
        this.group.add(mesh);
        if (this.env.onMeshBuilt) this.env.onMeshBuilt(mesh);
    }

    // The atlas of every face the plan uses: a canvas texture, or null where there is no canvas (node)
    atlas() {
        if (this.atlasMade) return this.atlasMade;
        const faces = [...new Set(this.signs.map(q => q.face))].sort();
        this.atlasMade = RoadSigns.makeAtlas(faces);
        return this.atlasMade;
    }

    // {texture, cells: Map(face -> {u0, v0, u1, v1})}; the cells are laid in rows, a rectangular face four cells wide, in as
    // many rows as the faces need: a sheet of a set height left the boards of a leg with many towns blank
    static makeAtlas(faces) {
        const A = RoadSigns.ATLAS, per = A.size / A.cell;
        const cells = new Map();
        let col = 0, row = 0;
        const place = (face, wide) => {
            if (col + wide > per) { col = 0; row++; }
            const box = { x: col * A.cell, y: row * A.cell, w: wide * A.cell, h: A.cell };
            col += wide;
            return box;
        };
        // (the first cell is the metal: the post and the plate's back)
        const boxes = new Map([['metal', place('metal', 1)]]);
        // (the small ones first: they fill their rows)
        for (const wide of [false, true]) for (const face of faces) if (RoadSigns.wideFace(face) === wide) boxes.set(face, place(face, wide ? 4 : 1));
        const high = (row + 1) * A.cell;
        const uv = box => ({ u0: (box.x + A.pad) / A.size, u1: (box.x + box.w - A.pad) / A.size, v0: 1 - (box.y + box.h - A.pad) / high, v1: 1 - (box.y + A.pad) / high });
        for (const [face, box] of boxes) cells.set(face, uv(box));
        let texture = null;
        if (typeof document !== 'undefined' && typeof THREE !== 'undefined') {
            const canvas = document.createElement('canvas');
            canvas.width = A.size;
            canvas.height = high;
            const g = canvas.getContext('2d');
            if (g) {
                for (const [face, box] of boxes) {
                    g.save();
                    g.beginPath();
                    g.rect(box.x, box.y, box.w, box.h);
                    g.clip();
                    g.translate(box.x + A.pad, box.y + A.pad);
                    RoadSigns.paint(g, face, box.w - 2 * A.pad, box.h - 2 * A.pad);
                    g.restore();
                }
                texture = new THREE.CanvasTexture(canvas);
                texture.anisotropy = 8;
            }
        }
        return { texture, cells };
    }

    static wideFace(face) { return /^(town-in|town-out|pass):/.test(face); }

    // The plate of a face: the kind is its first word
    static plateOf(face) {
        if (face === 'giveway') return RoadSigns.PLATES.giveway;
        if (/^(curve|double)-/.test(face)) return RoadSigns.PLATES.curve;
        if (/^limit-/.test(face)) return RoadSigns.PLATES.limit;
        if (face === 'tunnel') return RoadSigns.PLATES.tunnel;
        if (/^town-/.test(face)) return RoadSigns.PLATES.town;
        if (/^pass:/.test(face)) return RoadSigns.PLATES.pass;
        return RoadSigns.PLATES.limit;
    }

    // Where a warning triangle's white starts, inside its red border (the inset RoadSigns.paint draws it with)
    static get TRIANGLE_WHITE() { return 0.15; }

    // How wide half the white of a warning triangle is at height y (shares of the plate's width and height, y up)
    static whiteHalf(y) {
        const k = RoadSigns.TRIANGLE_WHITE, top = 1 - k * 1.3, foot = k * 0.65;
        return y < foot || y > top ? 0 : ((top - y) / (top - foot)) * (0.5 - k * 1.15);
    }

    // The arrow of a bend to the right, or of two bends the first to the right: its line (Bezier curves) and its head, x
    // from the middle of the plate and y up from its foot, in shares of the plate. The white narrows fast with height, so
    // the arrow stays low and near the middle: one that turned out level at half height lay across the red border
    static bend(double) {
        return double
            ? { width: 0.08, from: [-0.05, 0.15], curves: [[[-0.05, 0.25], [0.09, 0.24], [0.06, 0.33]], [[0.04, 0.39], [0, 0.41], [0, 0.49]]], head: [[-0.08, 0.48], [0.08, 0.48], [0, 0.62]] }
            : { width: 0.09, from: [-0.1, 0.15], curves: [[[-0.1, 0.3], [-0.08, 0.34], [0.04, 0.44]]], head: [[-0.055, 0.465], [0.075, 0.345], [0.1, 0.5]] };
    }

    // Paints a face into a w by h box of a 2D canvas context, its shape filling the box as the plate's outline does
    static paint(g, face, w, h) {
        const C = RoadSigns.COLORS;
        if (face === 'metal') {
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, w, h);
            return;
        }
        // (the margin round a shape is the metal's, so a mip that bleeds past the outline is grey, not white)
        g.fillStyle = '#9da2a8';
        g.fillRect(0, 0, w, h);
        const triangle = (down) => {
            const at = (x, y) => [x * w, down ? y * h : h - y * h];
            const path = (inset) => {
                const k = inset;
                const pts = [at(0.5, 1 - k * 1.3), at(k * 1.15, k * 0.65), at(1 - k * 1.15, k * 0.65)];
                g.beginPath();
                g.moveTo(...pts[0]); g.lineTo(...pts[1]); g.lineTo(...pts[2]); g.closePath();
            };
            path(0); g.fillStyle = C.white; g.fill();
            path(0.025); g.fillStyle = C.red; g.fill();
            path(RoadSigns.TRIANGLE_WHITE); g.fillStyle = C.white; g.fill();
        };
        if (/^(curve|double)-/.test(face)) {
            triangle(false);
            const m = /left$/.test(face) ? -1 : 1, bend = RoadSigns.bend(/^double/.test(face));
            const to = ([x, y]) => [w * (0.5 + m * x), h * (1 - y)];
            g.save();
            g.strokeStyle = g.fillStyle = C.black;
            g.lineWidth = w * bend.width;
            g.lineCap = 'butt';
            g.beginPath();
            g.moveTo(...to(bend.from));
            for (const [a, b, c] of bend.curves) g.bezierCurveTo(...to(a), ...to(b), ...to(c));
            g.stroke();
            g.beginPath();
            bend.head.forEach((q, k) => (k ? g.lineTo(...to(q)) : g.moveTo(...to(q))));
            g.closePath();
            g.fill();
            g.restore();
            return;
        }
        if (face === 'giveway') {
            triangle(true);
            return;
        }
        if (/^limit-/.test(face)) {
            const r = Math.min(w, h) / 2;
            g.beginPath(); g.arc(w / 2, h / 2, r, 0, Math.PI * 2); g.fillStyle = C.white; g.fill();
            g.beginPath(); g.arc(w / 2, h / 2, r * 0.95, 0, Math.PI * 2); g.fillStyle = C.red; g.fill();
            g.beginPath(); g.arc(w / 2, h / 2, r * 0.76, 0, Math.PI * 2); g.fillStyle = C.white; g.fill();
            const text = face.slice(6);
            g.fillStyle = C.black;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.font = `bold ${Math.round(r * (text.length > 2 ? 0.72 : 0.9))}px "Arial Narrow", Arial, Helvetica, sans-serif`;
            g.fillText(text, w / 2, h / 2 + r * 0.06);
            return;
        }
        if (face === 'tunnel') {
            g.fillStyle = C.blue; g.fillRect(0, 0, w, h);
            g.strokeStyle = C.white; g.lineWidth = w * 0.035; g.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
            // A portal on the blue: a white arch, the bore black under it
            g.fillStyle = C.white;
            g.beginPath();
            g.moveTo(w * 0.2, h * 0.8); g.lineTo(w * 0.2, h * 0.52); g.arc(w * 0.5, h * 0.52, w * 0.3, Math.PI, 0); g.lineTo(w * 0.8, h * 0.8); g.closePath();
            g.fill();
            g.fillStyle = C.black;
            g.beginPath();
            g.moveTo(w * 0.32, h * 0.8); g.lineTo(w * 0.32, h * 0.56); g.arc(w * 0.5, h * 0.56, w * 0.18, Math.PI, 0); g.lineTo(w * 0.68, h * 0.8); g.closePath();
            g.fill();
            return;
        }
        const fit = (text, size, maxW, weight = 'bold') => {
            let px = size;
            do { g.font = `${weight} ${Math.round(px)}px "Arial Narrow", Arial, Helvetica, sans-serif`; px *= 0.94; } while (g.measureText(text).width > maxW && px > 8);
        };
        if (/^town-/.test(face)) {
            const name = face.slice(face.indexOf(':') + 1);
            g.fillStyle = C.blue; g.fillRect(0, 0, w, h);
            g.strokeStyle = C.white; g.lineWidth = h * 0.05; g.strokeRect(h * 0.08, h * 0.08, w - h * 0.16, h * 0.84);
            g.fillStyle = C.white; g.textAlign = 'center'; g.textBaseline = 'middle';
            fit(name, h * 0.64, w - h * 0.4);
            g.fillText(name, w / 2, h * 0.54);
            if (face.startsWith('town-out')) {
                g.strokeStyle = C.red; g.lineWidth = h * 0.11; g.lineCap = 'butt';
                g.beginPath(); g.moveTo(w * 0.08, h * 0.86); g.lineTo(w * 0.92, h * 0.14); g.stroke();
            }
            return;
        }
        if (/^pass:/.test(face)) {
            const [, name, height] = face.split(':');
            g.fillStyle = C.white; g.fillRect(0, 0, w, h);
            g.strokeStyle = C.black; g.lineWidth = h * 0.05; g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86);
            g.fillStyle = C.black; g.textAlign = 'center'; g.textBaseline = 'middle';
            fit(name, h * 0.42, w - h * 0.4);
            g.fillText(name, w / 2, h * 0.36);
            fit(`${height} m`, h * 0.34, w - h * 0.4);
            g.fillText(`${height} m`, w / 2, h * 0.72);
        }
    }

    // A sign out of sight in the signs' group, for the frame that builds the shaders behind the loading screen
    // (Game.prewarmWorldScenery): the first sign of a ride built them on its own frame. Returns what takes it out
    warm() {
        if (!this.group) return () => {};
        const geometry = new THREE.PlaneGeometry(0.1, 0.1), n = geometry.attributes.position.count;
        geometry.translate(0, -10000, 0);
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
        geometry.setAttribute('fadeCut', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
        const mesh = new THREE.Mesh(geometry, RoadSigns.material(this.atlas()));
        mesh.customDepthMaterial = Scenery.fadeDepth(mesh.material);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        // (kept, for a graphics level that comes in later: Game.warmKept)
        this.warmed = new THREE.Group().add(mesh);
        this.group.add(this.warmed);
        return () => this.group.remove(this.warmed);
    }

    // The material of the signs: lit, the atlas as its map, the haze and the fade
    static material(atlas) {
        const key = atlas && atlas.texture ? atlas.texture.uuid : 'plain';
        RoadSigns.materials = RoadSigns.materials || new Map();
        let material = RoadSigns.materials.get(key);
        if (material) return material;
        material = new THREE.MeshLambertMaterial({ vertexColors: true, map: atlas && atlas.texture ? atlas.texture : null, side: THREE.DoubleSide });
        // (lit as the land is, with no emissive: a face that kept its daylight value glowed in a dusk scene)
        material.userData.fadeAttribute = true;
        if (typeof LandShade !== 'undefined') LandShade.haze(material);
        Scenery.fadeable(material);
        RoadSigns.materials.set(key, material);
        return material;
    }

    // The outline of a plate in its own plane, (lx across, ly up from its lower edge), counter-clockwise
    static outline(plate) {
        const w = plate.w, h = plate.h;
        if (plate.shape === 'disc') return Array.from({ length: 16 }, (_, k) => { const t = (k / 16) * Math.PI * 2; return [Math.cos(t) * w / 2, h / 2 + Math.sin(t) * h / 2]; });
        const corners = plate.shape === 'triangle' ? [[-w / 2, 0], [w / 2, 0], [0, h]] : plate.shape === 'triangle-down' ? [[0, 0], [w / 2, h], [-w / 2, h]] : [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
        return RoadSigns.rounded(corners, RoadSigns.RULE.cornerShare * Math.min(w, h), plate.shape === 'rect' || plate.shape === 'square' ? 2 : 3);
    }

    // A convex outline with each corner rounded by radius r in `steps` pieces, counter-clockwise as given
    static rounded(corners, r, steps) {
        const n = corners.length, out = [];
        for (let k = 0; k < n; k++) {
            const [px, py] = corners[(k + n - 1) % n], [cx, cy] = corners[k], [nx, ny] = corners[(k + 1) % n];
            const ax = px - cx, ay = py - cy, bx = nx - cx, by = ny - cy;
            const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
            const ua = [ax / la, ay / la], ub = [bx / lb, by / lb];
            const angle = Math.acos(Math.max(-1, Math.min(1, ua[0] * ub[0] + ua[1] * ub[1])));
            // (the arc touches both sides `d` from the corner; its middle on the bisector)
            const d = r / Math.tan(angle / 2), m = r / Math.sin(angle / 2);
            const bis = [(ua[0] + ub[0]), (ua[1] + ub[1])], lbis = Math.hypot(bis[0], bis[1]);
            const ox = cx + bis[0] / lbis * m, oy = cy + bis[1] / lbis * m;
            const t0 = [cx + ua[0] * d, cy + ua[1] * d], t1 = [cx + ub[0] * d, cy + ub[1] * d];
            let a0 = Math.atan2(t0[1] - oy, t0[0] - ox), a1 = Math.atan2(t1[1] - oy, t1[0] - ox);
            while (a1 < a0) a1 += Math.PI * 2;
            if (a1 - a0 > Math.PI) a1 -= Math.PI * 2;
            for (let j = 0; j <= steps; j++) { const t = a0 + (a1 - a0) * j / steps; out.push([ox + Math.cos(t) * r, oy + Math.sin(t) * r]); }
        }
        return out;
    }

    // The triangles of one sign at its place, into `out` (positions, uvs, colours): its post (two under a wide plate),
    // the plate's face, its back and its rim. The face looks along place.heading
    static signGeometry(out, q, place, atlas) {
        const R = RoadSigns.RULE, C = RoadSigns.COLORS, plate = RoadSigns.plateOf(q.face);
        const cells = atlas ? atlas.cells : new Map();
        const face = cells.get(q.face) || null, metal = cells.get('metal') || null;
        // The face looks along f; across it, to the right of one who looks at it, is r (so r x up is f)
        const fx = Math.sin(place.heading), fz = Math.cos(place.heading);
        const rx = fz, rz = -fx;
        const base = place.lift ?? place.y + R.liftM, thick = 0.04;
        const at = (lx, ly, back = 0) => [place.x + rx * lx - fx * back, base + ly, place.z + rz * lx - fz * back];
        const white = [R.faceWhite, R.faceWhite, R.faceWhite];
        const metalUv = metal ? [(metal.u0 + metal.u1) / 2, (metal.v0 + metal.v1) / 2] : [0, 0];
        const tri = (a, b, c, color, uvs = [metalUv, metalUv, metalUv]) => {
            for (const [p, uv] of [[a, uvs[0]], [b, uvs[1]], [c, uvs[2]]]) {
                out.positions.push(p[0], p[1], p[2]);
                out.uvs.push(uv[0], uv[1]);
                out.colors.push(color[0], color[1], color[2]);
            }
        };
        const outline = RoadSigns.outline(plate);
        const uvOf = ([lx, ly]) => (face ? [face.u0 + (lx / plate.w + 0.5) * (face.u1 - face.u0), face.v0 + (ly / plate.h) * (face.v1 - face.v0)] : metalUv);
        // The face: a fan from the first corner, wound to look along f (the side the traffic sees)
        const front = outline.map(([lx, ly]) => at(lx, ly, 0));
        const color = face ? white : RoadSigns.flatColor(q.face);
        for (let k = 1; k + 1 < outline.length; k++) tri(front[0], front[k], front[k + 1], color, [uvOf(outline[0]), uvOf(outline[k]), uvOf(outline[k + 1])]);
        // The back, grey, and the rim between the two
        const back = outline.map(([lx, ly]) => at(lx, ly, thick));
        for (let k = 1; k + 1 < outline.length; k++) tri(back[0], back[k + 1], back[k], C.back);
        for (let k = 0; k < outline.length; k++) {
            const j = (k + 1) % outline.length;
            tri(front[k], back[k], back[j], C.back);
            tri(front[k], back[j], front[j], C.back);
        }
        // The post (or two), from under the ground to under the plate's top, behind the plate
        const top = base + plate.h * (plate.shape === 'triangle' ? 0.7 : 0.85);
        // (a mounted sign's one post is bolted to its structure: place.post, from place.foot)
        const posts = place.post ? [null] : plate.w > 1.2 ? [-plate.w * 0.3, plate.w * 0.3] : [0];
        const radius = 0.035, sides = typeof PlaceMesh !== 'undefined' ? PlaceMesh.ROUND : 6;
        const prism = (cx, cz, r, y0, y1, color, cap, sides) => {
            const ring = y => Array.from({ length: sides }, (_, k) => { const t = (k / sides + (cap ? 0.125 : 0)) * Math.PI * 2; return [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r]; });
            const low = ring(y0), high = ring(y1);
            for (let k = 0; k < sides; k++) {
                const j = (k + 1) % sides;
                tri(low[k], high[k], high[j], color);
                tri(low[k], high[j], low[j], color);
                if (cap) tri([cx, y1, cz], high[j], high[k], color);
            }
        };
        for (const lx of posts) {
            const cx = lx === null ? place.post.x - fx * (thick + radius) : place.x + rx * lx - fx * (thick + radius);
            const cz = lx === null ? place.post.z - fz * (thick + radius) : place.z + rz * lx - fz * (thick + radius);
            prism(cx, cz, radius, lx === null ? place.foot : place.y - 0.4, top, C.metal, false, sides);
            // A post in the ground stands in a square concrete collar
            if (lx !== null) prism(cx, cz, R.collarM, place.y - 0.1, place.y + 0.08, C.collar, true, 4);
        }
    }

    // A face's colour where there is no atlas (node): its ground colour
    static flatColor(face) {
        if (/^(town|tunnel)/.test(face)) return [0.11, 0.31, 0.61];
        if (face === 'giveway' || /^(curve|double|limit)/.test(face)) return [0.95, 0.95, 0.94];
        return [0.95, 0.95, 0.94];
    }

    dispose() {
        if (this.mesh) {
            this.group.remove(this.mesh);
            this.mesh.geometry.dispose();
            this.mesh = null;
        }
        if (this.fallen) for (const mesh of this.fallen.values()) { this.group.remove(mesh); mesh.geometry.dispose(); }
        this.fallen = null;
        if (this.atlasMade && this.atlasMade.texture) this.atlasMade.texture.dispose();
        this.drawn = [];
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = RoadSigns;
