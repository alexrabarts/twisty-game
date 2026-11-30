// RailWorld: a world's railways joined to its WorldEnvironment (WorldEnvironment calls attach once, before its
// fixtures, then update each step). It gives the land its rule at the track bed (WorldData.reshape, WorldRail.shapeTile),
// cuts the land to the tubes' boxes as to a road's (WorldEnvironment.setSideTubes under the key 'rail'), takes the mapped
// buildings the tracks run through out of the houses (they are drawn as sheds over the tracks), and keeps the track's
// mesh (RailMesh) and the trains (RailTrains) round the bike. The rules: .agent/system/world.md, "The railways".
class RailWorld {
    // The world's clock for the timetable starts here (seconds): a train is on the line from the first frame
    static get START_S() { return 3600; }
    // The land's outer ring comes in LAND_STEP_M for each LAND_STEP_TRIANGLES of railway (a ring 100 m wide at 2 km
    // holds about five tiles, each about 1 500 triangles more at its finer level), LAND_CUT_MAX_M at the most, and stays
    // LAND_RING_MIN_M past the inner ring; TRAIN_ALLOWANCE is what the trains near the camera may add
    static get LAND_STEP_M() { return 100; }
    static get LAND_STEP_TRIANGLES() { return 6000; }
    static get LAND_CUT_MAX_M() { return 700; }
    static get LAND_RING_MIN_M() { return 500; }
    static get TRAIN_ALLOWANCE() { return 3000; }

    static attach(env, data) {
        const rail = new WorldRail(data);
        const world = new RailWorld(env, rail);
        env.data.reshape(tile => rail.shapeTile(tile));
        if (env.setSideTubes) env.setSideTubes('rail', rail.tubeSegments());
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
    }

    // The land's height at (x, z) as the world draws it (the tile's land), or null where no tile is held
    landAt(x, z) {
        const ground = this.env.ground;
        if (!ground || !ground.tileHeight) return null;
        const y = ground.tileHeight(x, z, false);
        return Number.isFinite(y) ? y : null;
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
        // (a stop's held shot raises the land's detail with no room left in the window: the railway draws its far level
        // and the trains their boxes while it holds)
        const coarse = !!(this.env.scenery && this.env.scenery.shot);
        this.trains.update(this.clock, position.x, position.z, coarse);
        const moved = !this.builtAt || coarse !== this.coarse || Math.hypot(position.x - this.builtAt.x, position.z - this.builtAt.z) > RailMesh.REBUILD_M;
        if (moved && !this.building) {
            this.coarse = coarse;
            const draw = new RailMesh(this.rail, { landAt: (x, z) => this.landAt(x, z), sheds: this.sheds, crossings: this.crossings, coarse });
            this.building = { at: { x: position.x, z: position.z }, steps: draw.buildSteps(position.x, position.z) };
        }
        if (this.building) {
            const until = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + budgetMs;
            for (;;) {
                const r = this.building.steps.next();
                if (r.done) { this.swap(r.value, this.building.at); this.building = null; break; }
                if ((typeof performance !== 'undefined' ? performance.now() : Date.now()) > until) break;
            }
        }
    }

    // Builds the mesh round (x, z) at once (a probe, a test, the first frame)
    settle(position) {
        const draw = new RailMesh(this.rail, { landAt: (x, z) => this.landAt(x, z), sheds: this.sheds, crossings: this.crossings });
        this.swap(draw.build(position.x, position.z), { x: position.x, z: position.z });
        this.building = null;
        this.trains.update(this.clock, position.x, position.z);
    }

    // The new mesh in, the old one out (an empty build draws nothing and costs no mesh)
    swap(built, at) {
        for (const m of [this.mesh, this.trackMesh]) if (m) { this.group.remove(m); m.geometry.dispose(); }
        this.mesh = this.trackMesh = null;
        this.builtAt = at;
        const signs = RailMesh.signLists(built.stations, this.rail);
        if (built.positions.length || (signs && signs.positions.length)) {
            this.mesh = RailMesh.mesh(built, signs);
            this.mesh.userData.skipCulling = true;
            this.group.add(this.mesh);
        }
        this.trackMesh = RailMesh.trackMesh(built.track);
        if (this.trackMesh) { this.trackMesh.userData.skipCulling = true; this.group.add(this.trackMesh); }
        this.meshTriangles = (this.mesh ? this.mesh.geometry.attributes.position.count / 3 : 0) + (this.trackMesh ? this.trackMesh.geometry.attributes.position.count / 3 : 0);
        this.payLand();
    }

    // The railway pays for its triangles from the land's detail, never from the trees and the houses: the land's outer
    // level-of-detail ring (WorldStreamer.TILE_LOD_M[1], or a held shot's) comes in by LAND_STEP_M for each
    // LAND_STEP_TRIANGLES the railway draws (its mesh and the trains it may show), so the tiles that turn coarser give
    // back about what the railway takes, and the window's room for the trees and the houses (Game.budgetWindow) stays
    // as it was. A ring that someone else sets (a held shot) is the base it comes in from
    payLand() {
        const streamer = this.env.streamer;
        if (!streamer) return;
        if (streamer.tileLodM !== this.landSet) this.landBase = streamer.tileLodM;
        const base = this.landBase || WorldStreamer.TILE_LOD_M;
        const cost = this.meshTriangles + RailWorld.TRAIN_ALLOWANCE;
        const cut = Math.min(RailWorld.LAND_CUT_MAX_M, Math.ceil(cost / RailWorld.LAND_STEP_TRIANGLES) * RailWorld.LAND_STEP_M);
        const outer = Math.max(base[0] + RailWorld.LAND_RING_MIN_M, base[1] - cut);
        if (this.landSet && this.landSet[0] === base[0] && this.landSet[1] === outer) return;
        this.landSet = [base[0], outer];
        streamer.tileLodM = this.landSet;
        this.landCutM = base[1] - outer;
    }

    // The triangles drawn now (the window's count)
    get triangles() {
        return (this.mesh ? this.meshTriangles : 0) + this.trains.triangles;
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
        if (this.trackMesh) this.trackMesh.geometry.dispose();
        if (this.env.group) this.env.group.remove(this.group);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { RailWorld };
