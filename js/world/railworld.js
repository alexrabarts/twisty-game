// RailWorld: a world's railways joined to its WorldEnvironment (WorldEnvironment calls attach once, before its
// fixtures, then update each step). It gives the land its rule at the track bed (WorldData.reshape, WorldRail.shapeTile),
// cuts the land to the tubes' boxes as to a road's (WorldEnvironment.setSideTubes under the key 'rail'), takes the mapped
// buildings the tracks run through out of the houses (they are drawn as sheds over the tracks), and keeps the track's
// mesh (RailMesh) and the trains (RailTrains) round the bike. The rules: .agent/system/world.md, "The railways".
class RailWorld {
    // The world's clock for the timetable starts here (seconds): a train is on the line from the first frame
    static get START_S() { return 3600; }
    // The railway pays for its triangles from the land's outer level-of-detail ring (payLand): the tiles furthest out
    // that the ring would draw at level 1 are drawn at level 2 instead, the furthest first, until what they give back
    // (landGain) comes nearest what the railway costs the window (landNeed): a tile gives back about 1 700 to 2 700, so
    // the window with the railway stands within about half a tile of the window without it. The ring stays
    // LAND_RING_MIN_M past the inner ring at the least. It is chosen again when the bike has moved PAY_MOVE_M or the
    // railway's mesh is made again, never while the bike stands (the view holds still: Scenery.holdsStill), and only
    // when it pays LAND_SLACK more or less than the cost. In a ride the ring moves toward the one chosen by LAND_RAMP_MPS
    // at the most: the crown clumps' fade follows the ring at 500 m/s (Game.CLUMP_LIMIT_MS), and a ring that jumped
    // 700 m changed the tiles' level while their clumps were drawn (world-pops: 192 clumps in view)
    static get LAND_RING_MIN_M() { return 300; }
    static get PAY_MOVE_M() { return 40; }
    static get LAND_SLACK() { return 2000; }
    static get LAND_RAMP_MPS() { return 200; }
    // What the trains add, counted as one number so a train that comes and goes does not move the ring: their boxes out
    // to 2 km drew 180 to 450 triangles on leg 3 (node, every 500 m). A train near the camera at its model (up to about
    // 3 000 while it passes) stands over it for those seconds, inside the room's HOLD_OVER
    static get TRAIN_ALLOWANCE() { return 500; }
    // The railway's work on the land and the roads round it: its tubes cut the land, the far grid and the roads' works
    // (WorldEnvironment.setSideTubes), its pits close the land at the bed, and the land shaped to its bed changes the
    // roads' walls. Measured as the window with the railway less the window without it, less the railway's own meshes
    // (node, the land at one ring, every 500 m): 5 000 to 8 500 triangles on leg 3 with 230 to 560 rail tube boxes within
    // 2.6 km, 150 to 1 550 on the Tremola with 45. Counted as LAND_WORK_PER_TUBE for each rail tube box within
    // LAND_WORK_REACH_M of the bike, LAND_WORK_MAX at the most
    static get LAND_WORK_PER_TUBE() { return 32; }
    static get LAND_WORK_MAX() { return 8500; }
    static get LAND_WORK_REACH_M() { return 2600; }

    static attach(env, data) {
        const rail = new WorldRail(data);
        const world = new RailWorld(env, rail);
        // (the junctions of roads, which the land shaped to a bed leaves alone: WorldRail.shapeTile)
        const nodes = env.data.nodes;
        rail.hubs = [];
        if (nodes) for (let i = 0; i < nodes.count; i++) if (nodes.degree[i] >= 3) rail.hubs.push({ x: nodes.x[i], z: nodes.z[i] });
        env.data.reshape(tile => rail.shapeTile(tile));
        const tubes = rail.tubeSegments();
        if (env.setSideTubes) env.setSideTubes('rail', tubes);
        // (the middles of the tubes' boxes, for the railway's work on the land: landNeed)
        world.tubeAt = tubes.map(t => [(t.la[0] + t.ra[0] + t.rb[0] + t.lb[0]) / 4, (t.la[2] + t.ra[2] + t.rb[2] + t.lb[2]) / 4]);
        world.takeSheds();
        // (the physics stands on the ballast where it is drawn)
        if (env.ground) env.ground.rail = rail;
        env.group.add(world.group);
        // (the trains' models: plain stand-ins until the file arrives, RailTrains.load)
        if (typeof SceneAssets !== 'undefined' && SceneAssets.loadModel) world.trains.load(SceneAssets.loadModel);
        return world;
    }

    constructor(env, rail) {
        this.env = env;
        this.rail = rail;
        this.group = new THREE.Group();
        this.group.name = 'rail';
        this.clock = RailWorld.START_S;
        this.trains = new RailTrains(rail, this.group);
        this.mesh = null;
        this.signs = null;
        this.builtAt = null;
        this.building = null;
        this.sheds = [];
        this.crossings = (rail.rail.crossings || []).map(c => ({ ...c }));
        this.tubeAt = [];
        this.gains = new Map();
        this.paidAt = null;
        this.landWant = null;
    }

    // The land's height at (x, z) as the world draws it (the tile's land), or null where no tile is held
    landAt(x, z) {
        const ground = this.env.ground;
        if (!ground || !ground.tileHeight) return null;
        const y = ground.tileHeight(x, z, false);
        return Number.isFinite(y) ? y : null;
    }

    // Whether the ride's gallery opens onto (x, y, z) from within BESIDE_M of it: a gallery of the line's built against it
    static get BESIDE_M() { return 3.5; }
    besideGallery(x, y, z) {
        const env = this.env, route = env.route;
        if (!route || !env.tubeInfo || typeof RoadMesh === 'undefined') return false;
        const at = route.project(x, z, null, {}), info = env.tubeInfo(), i = at ? route.indexAt(at.s) : -1;
        const run = i >= 0 && info.run[i] >= 0 ? info.runs[info.run[i]] : null;
        if (!run || !run.gallery || !run.open || Math.sign(at.lateral) !== run.open) return false;
        const p = route.sample(at.s, {});
        return Math.abs(p.y - y) < 2.5 && Math.abs(at.lateral) - p.width / 2 - RoadMesh.TUBE_WALL_M < RailWorld.BESIDE_M;
    }

    // What the mesh reads of the world round it
    reads() {
        const env = this.env, roads = env.carriageways, foot = env.edgeFoot ? env.wallFoot || (env.wallFoot = env.edgeFoot()) : null;
        if (roads) roads.sync();
        // (the tiles it found not here yet: update builds the mesh again when one comes. Built once before the land, a
        // tunnel's earth and the banks were missing until the bike was REBUILD_M on)
        const waits = this.waits = new Set(), size = WorldData.TILE_M;
        const landAt = (x, z) => { const y = this.landAt(x, z); if (y === null) waits.add(`${Math.floor(x / size)},${Math.floor(z / size)}`); return y; };
        return { landAt, besideGallery: (x, y, z) => this.besideGallery(x, y, z), pavedAt: (x, z) => (env.stopAreas || []).some(a => a.holds(x, z, 0.4)), colourAt: foot && foot.colour, roads: roads ? (x, z, margin, fn) => roads.each(x, z, margin, fn) : null,
            // (a stop's paving lies over a crossing in its mouth: read as the side road's height, the rails went in
            // under the restaurant's yard at Innertkirchen and came out in the road. Read a metre past its
            // edge as well: the rails are laid a metre at a time, and dipped under the edge between two readings)
            surfaceAt: (x, z, y) => {
                const area = (env.stopAreas || []).find(a => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([u, v]) => a.holds(x + u, z + v)));
                const on = [env.sideDrawnY ? env.sideDrawnY(x, z, y) : null, env.rideSurfaceAt ? env.rideSurfaceAt(x, z, y) : null, area ? area.heightAt(x, z) + StopArea.UP_M : null].filter(h => h !== null && h !== undefined && Math.abs(h - y) < 2);
                return on.length ? Math.max(...on) : null;
            },
            sheds: this.sheds, crossings: this.crossings };
    }

    // The mapped buildings any track's bed runs through (a station's hall, a depot, a canopy) leave the houses and are
    // drawn as sheds over the tracks: a house there stood across the line
    takeSheds() {
        const list = this.env.data.buildings;
        if (!list || !list.length) return;
        const keep = [];
        for (const b of list) {
            if (b.kind !== 4 && this.overTrack(b)) {
                const land = this.landAt(b.x, b.z);
                const near = this.rail.nearest(b.x, b.z, Math.max(b.w, b.d));
                this.sheds.push({ ...b, y: near ? near.y : (land === null ? 0 : land) });
            } else keep.push(b);
        }
        if (this.sheds.length) this.env.data.buildings = keep;
    }

    // Whether a track's bed reaches into a building's box (a tunnel's track does not)
    overTrack(b) {
        const fx = Math.sin(b.heading), fz = Math.cos(b.heading);
        for (const o of this.rail.near(b.x, b.z, Math.hypot(b.w, b.d) / 2 + 6)) {
            if (o.pc.f[o.i] & WorldRail.FLAG.tunnel) continue;
            const half = WorldRail.bedHalf(o.pc, o.i);
            // the segment's points every metre, against the box
            const ax = o.pc.x[o.i], az = o.pc.z[o.i], bx = o.pc.x[o.i + 1], bz = o.pc.z[o.i + 1];
            const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
            for (let k = 0; k <= steps; k++) {
                const x = ax + ((bx - ax) * k) / steps, z = az + ((bz - az) * k) / steps;
                const dx = x - b.x, dz = z - b.z;
                const along = Math.abs(dx * fx + dz * fz) - b.d / 2, across = Math.abs(dx * fz - dz * fx) - b.w / 2;
                if (Math.hypot(Math.max(0, along), Math.max(0, across)) < half) return true;
            }
        }
        return false;
    }

    // Each step: the timetable's clock moves on by the simulated time, the trains are put where they are, and the
    // track's mesh is made again in steps once the bike is REBUILD_M from where it was made
    update(position, dtSec = 0, budgetMs = 2) {
        if (Number.isFinite(dtSec) && dtSec > 0) this.clock += dtSec;
        // (a stop's held shot raises the land's detail with little room left in the window: the railway draws its near level
        // and the trains their models less far out while it holds)
        const coarse = !!(this.env.scenery && this.env.scenery.shot);
        this.trains.update(this.clock, position.x, position.z, coarse);
        this.at = { x: position.x, z: position.z };
        if (!this.paidAt || Math.hypot(position.x - this.paidAt.x, position.z - this.paidAt.z) > RailWorld.PAY_MOVE_M) this.payLand();
        // (a frame moves the ring toward the one chosen; a step with no time, a probe's or a test's, puts it there)
        this.rampLand(dtSec > 0 ? RailWorld.LAND_RAMP_MPS * dtSec : Infinity);
        const moved = !this.builtAt || coarse !== this.coarse || Math.hypot(position.x - this.builtAt.x, position.z - this.builtAt.z) > RailMesh.REBUILD_M;
        const come = !moved && !this.building && !!this.waits && [...this.waits].some(key => this.env.data.tile && this.env.data.tile(key));
        if ((moved || come) && !this.building) {
            this.coarse = coarse;
            const draw = new RailMesh(this.rail, { ...this.reads(), coarse });
            this.building = { at: { x: position.x, z: position.z }, steps: draw.buildSteps(position.x, position.z) };
        }
        this.updateDetail(position);
        if (this.building) {
            const until = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + budgetMs;
            for (;;) {
                const r = this.building.steps.next();
                if (r.done) { this.swap(r.value, this.building.at); this.building = null; break; }
                if ((typeof performance !== 'undefined' ? performance.now() : Date.now()) > until) break;
            }
        }
    }

    // The track in relief round the bike (RailMesh.detail), made again whole as the bike moves DETAIL_STEP_M: a few hundred
    // triangles
    updateDetail(position) {
        const at = this.detailAt;
        if (at && Math.hypot(position.x - at.x, position.z - at.z) < RailMesh.DETAIL_STEP_M) return;
        this.detailAt = { x: position.x, z: position.z };
        const built = new RailMesh(this.rail).detail(position.x, position.z);
        // (the relief thins out over its last metres by the distance from the eye, RailMesh.reliefMaterial, so a mesh made
        // again shows no edge)
        if (this.detailMesh) { this.group.remove(this.detailMesh); this.detailMesh.geometry.dispose(); }
        this.detailMesh = null;
        if (!built || !built.positions.length) return;
        this.detailMesh = RailMesh.mesh(built, null, 'rail-detail');
        this.detailMesh.material = RailMesh.reliefMaterial();
        // (the sleepers' own shadows would be thinner than the shadow map's cells: they speckle)
        this.detailMesh.castShadow = false;
        this.detailMesh.userData.skipCulling = true;
        this.group.add(this.detailMesh);
    }

    // Builds the mesh round (x, z) at once (a probe, a test, the first frame)
    settle(position) {
        const draw = new RailMesh(this.rail, this.reads());
        this.swap(draw.build(position.x, position.z), { x: position.x, z: position.z });
        this.building = null;
        this.updateDetail(position);
        this.trains.update(this.clock, position.x, position.z);
        this.at = { x: position.x, z: position.z };
        this.payLand();
        this.rampLand(Infinity);
    }

    // The new mesh in, the old one out, over a second or so: what is in both is drawn whole all the while, and the masts,
    // the wires and the boards that only the new one has come in (an empty build draws nothing and costs no mesh)
    swap(built, at) {
        const old = [this.mesh, this.trackMesh, this.bankMesh, this.wallMesh];
        this.mesh = this.trackMesh = this.bankMesh = this.wallMesh = null;
        const walls = RailMesh.wallMesh(built);
        built = walls.rest;
        this.wallMesh = walls.mesh;
        if (this.wallMesh) { this.wallMesh.userData.skipCulling = true; this.group.add(this.wallMesh); }
        this.builtAt = at;
        const signs = RailMesh.signLists(built.stations, this.rail);
        if (built.positions.length || (signs && signs.positions.length)) {
            this.mesh = RailMesh.mesh(built, signs);
            this.mesh.userData.skipCulling = true;
            this.group.add(this.mesh);
        }
        this.trackMesh = RailMesh.trackMesh(built.track);
        if (this.trackMesh) { this.trackMesh.userData.skipCulling = true; this.group.add(this.trackMesh); }
        this.bankMesh = RailMesh.bankMesh(built.bank);
        if (this.bankMesh) { this.bankMesh.userData.skipCulling = true; this.group.add(this.bankMesh); }
        ModelFade.exchange(this.group, old, [this.mesh, this.trackMesh, this.bankMesh, this.wallMesh]);
        this.meshTriangles = (this.wallMesh ? this.wallMesh.geometry.attributes.position.count / 3 : 0) + (this.bankMesh ? this.bankMesh.geometry.attributes.position.count / 3 : 0) + (this.mesh ? this.mesh.geometry.attributes.position.count / 3 : 0) + (this.trackMesh ? this.trackMesh.geometry.attributes.position.count / 3 : 0);
        this.payLand();
    }

    // The railway pays for its triangles from the land's detail, never from the trees and the houses: the tiles
    // furthest out that the outer ring (WorldStreamer.TILE_LOD_M[1], or a held shot's) would draw at level 1 are drawn at
    // level 2, the furthest first, until what they give back covers the railway's cost (landNeed). Game.budgetWindow
    // then measures the land smaller by about what the railway draws, and the room it leaves the trees and the houses
    // stays what it was without the railway. A ring that someone else sets (a held shot) is the base it comes in from
    payLand() {
        const streamer = this.env.streamer;
        const at = this.at || this.builtAt;
        if (!streamer || !at) return;
        this.paidAt = { x: at.x, z: at.z };
        if (streamer.tileLodM !== this.landSet) this.landBase = streamer.tileLodM;
        const base = this.landBase || WorldStreamer.TILE_LOD_M;
        const need = this.landNeed(at);
        const floor = base[0] + RailWorld.LAND_RING_MIN_M;
        const list = [];
        for (const key of streamer.refs.keys()) {
            const d = streamer.tileDistance(key, at);
            if (d >= floor && d < base[1]) list.push({ d, gain: this.landGain(key) });
        }
        list.sort((a, b) => b.d - a.d);
        const paidAt = outer => list.reduce((n, t) => n + (t.d >= outer ? t.gain : 0), 0);
        // (the ring chosen last while it pays within LAND_SLACK of the cost)
        const now = this.landWant && this.landWant.base === base ? this.landWant.outer : base[1];
        const was = paidAt(now);
        let outer = base[1], paid = 0;
        if (Math.abs(was - need) <= RailWorld.LAND_SLACK) {
            outer = now;
            paid = was;
        } else {
            // (the furthest tiles first, up to the one that brings the payment nearest the cost)
            let sum = 0;
            for (const t of list) {
                if (Math.abs(sum + t.gain - need) >= Math.abs(sum - need)) break;
                sum += t.gain;
                outer = Math.floor(t.d);
                paid = sum;
            }
        }
        this.landPaid = paid;
        this.landOwed = need;
        this.landWant = { base, outer };
    }

    // The ring in force moves toward the one payLand chose by `most` metres at the most (no railway to pay for: the
    // base's ring, as without the railway)
    rampLand(most) {
        const streamer = this.env.streamer;
        if (!streamer || !this.landWant) return;
        if (streamer.tileLodM !== this.landSet) {
            // (someone else set the ring, a held shot: chosen again from it)
            this.landBase = streamer.tileLodM;
            this.payLand();
        }
        const { base, outer } = this.landWant;
        const held = streamer.tileLodM ? streamer.tileLodM[1] : base[1];
        const next = Math.abs(outer - held) <= most ? outer : held + Math.sign(outer - held) * most;
        this.landCutM = base[1] - next;
        const set = next >= base[1] ? this.landBase || null : [base[0], Math.round(next)];
        const same = (a, b) => a === b || (a && b && a[0] === b[0] && a[1] === b[1]);
        if (!same(set, streamer.tileLodM)) streamer.tileLodM = set;
        this.landSet = streamer.tileLodM;
    }

    // What the railway costs the window round (x, z): its mesh, the trains (TRAIN_ALLOWANCE) and its work on the land
    // and the roads (LAND_WORK_PER_TUBE)
    landNeed(at) {
        let tubes = 0;
        const reach = RailWorld.LAND_WORK_REACH_M;
        for (const [x, z] of this.tubeAt) if (Math.abs(x - at.x) < reach && Math.abs(z - at.z) < reach && Math.hypot(x - at.x, z - at.z) < reach) tubes++;
        const work = Math.min(RailWorld.LAND_WORK_MAX, tubes * RailWorld.LAND_WORK_PER_TUBE);
        const drawn = !!(this.mesh || this.trackMesh);
        const own = drawn ? this.meshTriangles + RailWorld.TRAIN_ALLOWANCE : this.trains.triangles > 0 ? RailWorld.TRAIN_ALLOWANCE : 0;
        return own > 0 || tubes > 0 ? own + work : 0;
    }

    // The triangles a tile gives back drawn at level 2 where it would be at level 1: each level as last drawn
    // (WorldEnvironment.tileMeshes: the tubes' cuts and the skirts as they are), else as TerrainMesh.triangles gives
    // it, with the forest's crown clumps only level 1 draws
    landGain(key) {
        const held = this.env.tileMeshes && this.env.tileMeshes.get(key);
        let seen = this.gains.get(key);
        if (!seen) {
            const tile = this.env.data.tile(key);
            const cover = this.env.data.cover ? this.env.data.cover(key) : null;
            seen = [null, TerrainMesh.triangles(1) + (tile ? TerrainMesh.clumps(tile, cover, 1).length * TerrainMesh.CLUMP_SIDES : 0), TerrainMesh.triangles(2)];
            if (tile) this.gains.set(key, seen);
        }
        const lod = held && held.mesh && held.mesh.userData ? held.mesh.userData.lod : null;
        if ((lod === 1 || lod === 2) && Number.isFinite(held.triangles)) seen[lod] = held.triangles;
        return Math.max(0, seen[1] - seen[2]);
    }

    // The triangles drawn now (the window's count)
    get triangles() {
        return (this.mesh ? this.meshTriangles : 0) + (this.detailMesh ? this.detailMesh.geometry.attributes.position.count / 3 : 0) + this.trains.triangles;
    }

    // Puts the clock where a train of `route` going `dir` has its head at `s` metres along its way (a probe's picture
    // of a train at a place); returns the clock, or null where no train passes there
    timeAt(route, dir, s) {
        const r = this.rail.routes.find(o => o.id === route);
        if (!r) return null;
        const run = r.runs.find(o => o.dir === dir);
        let lo = 0, hi = run.s.length - 1;
        if (s < run.s[0] || s > run.s[hi]) return null;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (run.s[mid] <= s) lo = mid; else hi = mid; }
        const k = run.s[hi] > run.s[lo] ? (s - run.s[lo]) / (run.s[hi] - run.s[lo]) : 0;
        const tau = run.t[lo] + (run.t[hi] - run.t[lo]) * k;
        const phase = dir === 1 ? 0 : r.intervalS / 2;
        this.clock = RailWorld.START_S + phase + tau - (RailWorld.START_S % r.intervalS);
        return this.clock;
    }

    dispose() {
        this.trains.dispose();
        if (this.mesh) this.mesh.geometry.dispose();
        for (const mesh of [this.trackMesh, this.bankMesh, this.wallMesh]) if (mesh) mesh.geometry.dispose();
        if (this.detailMesh) this.detailMesh.geometry.dispose();
        if (this.env.group) this.env.group.remove(this.group);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RailWorld };
