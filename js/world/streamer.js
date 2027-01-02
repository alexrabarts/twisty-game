// WorldStreamer: spatial streaming of the world around the bike. The game's
// section engine is one-dimensional in segment index; a figure of 8 crosses
// itself and hairpin legs lie side by side, so ground that is near in space can
// be far in s. Everything here is owned by place.
//
//   - Height tiles (512 m) are reference counted. Two owners hold them: the
//     bike (every tile within 900 m) and the ride (every tile within 600 m of
//     the ride samples in [s - 1 km, s + 3 km]). A tile is built when its count
//     goes from 0 to 1 and its data is here, and disposed after the count has
//     stayed 0 for 3 s. Data residency (what the physics needs) and mesh
//     residency (what is drawn) are separate: the data stays in WorldData's LRU.
//   - Ride sections (256 m of ride) are drawn when in [s - 1 km, s + 3 km] or
//     within 1.2 km of the bike by place, at a level of detail by distance.
//   - Side-edge chunks are resident within 1.2 km of the bike. A chunk draws its side roads within SIDE_NEAR_M of
//     the bike at LOD0, as a ride section within ROAD_LOD_M[0] is: by pieces of road (hooks.sidePieces), each LOD0
//     from SIDE_NEAR_M + SIDE_PAD_M of the bike and LOD1 again past SIDE_SLACK_M more, and the chunk is built again
//     only when its set of LOD0 pieces changes.
//   - Builds go through a queue, nearest first, at most BUDGET_MS a frame
//     (one step at least, so a queue always drains). A build may come in steps: a task whose run returns an iterator
//     (a generator) is taken one step at a time, as the budget allows, over as many frames as it needs, and no other
//     task runs until it is done (WorldStreamer.drain runs one whole, for a caller that needs it now). A step is a few
//     milliseconds at the most, so no frame waits on one whole build (tools/terrain-check.mjs world-steps).
//   - A tile whose data does not come (a failed fetch, a server gone, a network that drops) is asked for again after
//     each wait of FETCH_RETRY_MS, then given up as lost. landState says what the rider is told: the land near the
//     bike missing, the bike's own tile missing, or lost.
//
// The streamer builds nothing itself; `hooks` hold the builders. No THREE.
class WorldStreamer {
    static get BUDGET_MS() { return 4; }
    static get BIKE_TILE_M() { return 900; }
    static get RIDE_TILE_M() { return 600; }
    // The land held round the second place, and how long after all of the bike's own it is built (metres of its order)
    static get ALSO_TILE_M() { return 420; }
    // (and the ride's road within this of it: in detail, and at all)
    static get ALSO_ROAD_M() { return [260, 700]; }
    static get ALSO_LATE_M() { return 900; }
    static get RIDE_BEHIND_M() { return 1000; }
    static get RIDE_AHEAD_M() { return 3000; }
    static get PLACE_M() { return 1200; }
    static get SECTION_M() { return 256; }
    static get DISPOSE_AFTER_MS() { return 3000; }
    // A ride faster than the builds: the frame's budget grows as the road built ahead runs short, in seconds of riding
    // at the bike's speed (haste). From EASY_S of road ahead down to SHORT_S it grows to MOST_MS; under LAST_S with a
    // piece of the ride missing it is LAST_MS: a slow frame is better than no road. The ride drawn coarse (LOD1) within
    // FINE_S grows it to FINE_MS, and a queue of over LONG_MS of builds (BUILD_COST) to LONG_MOST_MS
    static get HASTE() { return { easyS: 32, shortS: 12, mostMs: 24, lastS: 5, lastMs: 60, fineS: 4, fineMs: 20, longMs: 300, fullMs: 1200, longMostMs: 14, slowestMps: 8 }; }
    // The ride's own road before all else: its metres ahead count this much of a tile's or a side road's metres
    static get RIDE_FIRST() { return 0.25; }
    // Land not drawn yet counts this much of its distance: it goes before what stands on nearer land
    static get LAND_FIRST() { return 0.5; }
    // From this speed (m/s) what lies behind the bike waits as if it were this much further (m)
    static get BEHIND() { return { mps: 10, m: 600 }; }
    // Distance from the bike to the nearest edge of a ride section, for each road level of detail
    static get ROAD_LOD_M() { return [400, 1500]; }
    // A side road within this of the bike is drawn at LOD0, like a ride section (WorldStreamer.ROAD_LOD_M[0]). A piece
    // of side road turns LOD0 when its box (its centre line's) comes within SIDE_NEAR_M + SIDE_PAD_M (the pad covers
    // the road's half width and verge) and back to LOD1 only past SIDE_SLACK_M more, so a chunk is not built again for
    // every few metres the bike rides
    static get SIDE_NEAR_M() { return WorldStreamer.ROAD_LOD_M[0]; }
    static get SIDE_PAD_M() { return 10; }
    static get SIDE_SLACK_M() { return 200; }
    // How far the bike may move before a side chunk's LOD0 pieces are read again (less than SIDE_PAD_M less the 5 m
    // a road's verge reaches past its centre line's box)
    static get SIDE_STILL_M() { return 4; }
    // The same for a terrain tile: LOD0 at 8 m, LOD1 at 16 m, LOD2 at 32 m
    static get TILE_LOD_M() { return [700, 2000]; }
    // A tile's data that did not come is asked for again after each of these waits (ms on the streamer's clock): five
    // more tries over about 20 s, then the tile is lost
    static get FETCH_RETRY_MS() { return [1000, 2000, 4000, 6000, 7000]; }
    // The land the rider sees round the bike, and how long a tile of it may wait for its data before the rider is told
    // (a fetch that failed tells at once)
    static get NEAR_LAND_M() { return 300; }
    static get NOTE_AFTER_MS() { return 1500; }

    // Runs a build that may come in steps (an iterator) to its end, or passes a plain value through: its result
    static drain(value) {
        if (!value || typeof value.next !== 'function') return value;
        let step = value.next();
        while (!step.done) step = value.next();
        return step.value;
    }

    // Whether a task is queued or a build is under way
    get busy() { return this.queue.length > 0 || !!this.active; }

    constructor({ data, route, hooks, now = null, clock = null }) {
        this.data = data;
        // The tiles' level-of-detail distances in force: TILE_LOD_M, or the stop scene's held shot's (Game.raiseShot)
        this.tileLodM = null;
        // The held shot's view (setView): its land tiles and its ride sections are held besides the bike's and the ride's
        this.view = null;
        this.viewKey = null;
        // A second place whose land is held beside the bike's: where a leg's film goes next ({x, z}, StopFilm.land)
        this.also = null;
        this.route = route;
        this.hooks = hooks;
        this.now = now || (typeof performance !== 'undefined' ? () => performance.now() : () => Date.now());
        // What the 3 s of DISPOSE_AFTER_MS is measured on. The wall clock by default; a game that steps faster
        // than real time (a test ride, a replay) passes a clock that moves with its frames.
        this.clock = clock || this.now;
        this.refs = new Map();
        this.owners = new Map();
        this.tiles = new Map();
        this.roads = new Map();
        this.sides = new Map();
        this.queue = [];
        this.queued = new Set();
        // The build under way in steps: {id, iter}
        this.active = null;
        this.loading = new Set();
        // The loads under way, as promises that never reject (settle waits on them)
        this.loads = new Set();
        // key -> {tries, nextAt, lost}: the tiles whose data did not come; key -> when the land near the bike first
        // missed it (landState)
        this.failed = new Map();
        this.missingSince = new Map();
        this.sections = this.planSections();
        this.rideKey = null;
        this.stats = { maxStepMs: 0, maxStepByKind: {}, msByKind: {}, frameBuildMs: 0, maxFrameBuildMs: 0, builds: 0, disposes: 0 };
        data.holds = key => (this.refs.get(key) || 0) > 0;
    }

    // Cuts the ride into runs of about SECTION_M metres: [{from, to, s0, s1, bbox}] by sample index
    planSections() {
        const points = this.route.points;
        const out = [];
        let from = 0;
        for (let i = 1; i < points.length; i++) {
            if (this.route.sArray[i] - this.route.sArray[from] >= WorldStreamer.SECTION_M || i === points.length - 1) {
                let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
                for (let k = from; k <= i; k++) {
                    x0 = Math.min(x0, points[k].x); x1 = Math.max(x1, points[k].x);
                    z0 = Math.min(z0, points[k].z); z1 = Math.max(z1, points[k].z);
                }
                out.push({ index: out.length, from, to: i, s0: this.route.sArray[from], s1: this.route.sArray[i], bbox: [x0, z0, x1, z1] });
                from = i;
            }
        }
        return out;
    }

    static distanceToBox(x, z, [x0, z0, x1, z1]) {
        const dx = Math.max(x0 - x, 0, x - x1);
        const dz = Math.max(z0 - z, 0, z - z1);
        return Math.hypot(dx, dz);
    }

    // Tile keys whose square lies within `radius` of (x, z), and exist in the data
    tilesNear(x, z, radius, into = new Set()) {
        const m = WorldData.TILE_M;
        for (let tx = Math.floor((x - radius) / m); tx <= Math.floor((x + radius) / m); tx++) {
            for (let tz = Math.floor((z - radius) / m); tz <= Math.floor((z + radius) / m); tz++) {
                const key = `${tx},${tz}`;
                if (into.has(key)) continue;
                if (WorldStreamer.distanceToBox(x, z, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]) <= radius && this.exists(key)) into.add(key);
            }
        }
        return into;
    }

    exists(key) {
        if (!this.tileSet) this.tileSet = new Set(this.data.manifest.tiles.height.map(([tx, tz]) => `${tx},${tz}`));
        return this.tileSet.has(key);
    }

    // Replaces what one owner holds; the counts of every tile that changed move with it
    setOwner(owner, keys) {
        const before = this.owners.get(owner) || new Set();
        for (const key of before) {
            if (!keys.has(key)) this.release(key);
        }
        for (const key of keys) {
            if (!before.has(key)) this.refs.set(key, (this.refs.get(key) || 0) + 1);
        }
        this.owners.set(owner, keys);
    }

    release(key) {
        const count = (this.refs.get(key) || 0) - 1;
        if (count <= 0) this.refs.delete(key);
        else this.refs.set(key, count);
    }

    // Tiles within RIDE_TILE_M of the ride samples in the ride window, one sample in eight (32 m) is enough
    rideTiles(s) {
        const keys = new Set();
        const route = this.route;
        const from = route.indexAt(Math.max(0, s - WorldStreamer.RIDE_BEHIND_M));
        const to = route.indexAt(Math.min(route.length, s + WorldStreamer.RIDE_AHEAD_M));
        for (let i = from; i <= to; i += 8) this.tilesNear(route.points[i].x, route.points[i].z, WorldStreamer.RIDE_TILE_M, keys);
        if (to < route.points.length) this.tilesNear(route.points[to].x, route.points[to].z, WorldStreamer.RIDE_TILE_M, keys);
        return keys;
    }

    // Called every frame with the bike's position and its ride progress s
    update(bike, s) {
        const time = this.clock();
        this.bike = bike;
        // The ride window moves in 32 m steps; the bike's own tiles are cheap and follow it every frame
        const rideStep = Math.floor(s / 32);
        if (rideStep !== this.rideKey) {
            this.rideKey = rideStep;
            this.setOwner('ride', this.rideTiles(s));
        }
        this.setOwner('bike', this.tilesNear(bike.x, bike.z, WorldStreamer.BIKE_TILE_M));
        if (this.also || this.owners.has('also')) this.setOwner('also', new Set(WorldStreamer.chain(this.also).flatMap(p => [...this.tilesNear(p.x, p.z, WorldStreamer.ALSO_TILE_M)])));
        const viewKey = this.view ? `${Math.round(this.view.x)},${Math.round(this.view.z)},${this.view.yaw.toFixed(3)},${this.view.hfov},${Math.round(this.view.reachM)}` : null;
        if (viewKey !== this.viewKey) {
            this.viewKey = viewKey;
            this.setOwner('view', this.view ? this.viewTiles(this.view) : new Set());
        }
        this.readPace(bike, s, time);
        this.updateTiles(bike, time);
        this.updateRoads(bike, s, time);
        this.updateSides(bike, time);
    }

    // The bike's speed over the ground (m/s) and its way (a unit vector, and which way along the ride), on the
    // streamer's clock. A jump (a restart, fast travel) is no speed
    readPace(bike, s, time) {
        const p = this.pace || (this.pace = { x: bike.x, z: bike.z, s, time, mps: 0, fx: 0, fz: 0, along: 1 });
        const dt = (time - p.time) / 1000, dx = bike.x - p.x, dz = bike.z - p.z, moved = Math.hypot(dx, dz);
        if (dt < 0.1 && moved < 50) return;
        if (moved >= 50 && moved > dt * 150) p.mps = 0;
        else if (dt > 0) {
            p.mps = moved / dt;
            if (moved > 0.5) { p.fx = dx / moved; p.fz = dz / moved; }
            if (Math.abs(s - p.s) > 0.5) p.along = s > p.s ? 1 : -1;
        }
        p.x = bike.x; p.z = bike.z; p.s = s; p.time = time;
    }

    // How far a place counts for the queue's order: its distance, further behind a bike that rides (BEHIND)
    orderOf(d, x, z) {
        const p = this.pace, B = WorldStreamer.BEHIND;
        return d > 0 && p && p.mps > B.mps && (x - p.x) * p.fx + (z - p.z) * p.fz < 0 ? d + B.m : d;
    }

    tileOrder(key, bike) {
        const m = WorldData.TILE_M, [tx, tz] = key.split(',').map(Number);
        return this.orderOf(this.tileDistance(key, bike), (tx + 0.5) * m, (tz + 0.5) * m);
    }

    // The metres of the ride ahead that are drawn with no gap: {road (any level, the land under it too), fine (LOD0)}
    lead(s) {
        const along = this.pace ? this.pace.along : 1, ahead = section => (along > 0 ? section.s0 - s : s - section.s1);
        const n = this.sections.length, out = { road: Infinity, fine: Infinity };
        let k = this.sections.findIndex(section => s < section.s1);
        if (k < 0) k = n - 1;
        for (; k >= 0 && k < n; k += along) {
            const d = Math.max(0, ahead(this.sections[k]));
            if (d > WorldStreamer.RIDE_AHEAD_M) break;
            const held = this.roads.get(this.sections[k].index);
            if (out.fine === Infinity && (!held || held.lod > 0)) out.fine = d;
            const p = this.route.points[this.sections[k].from], m = WorldData.TILE_M, key = `${Math.floor(p.x / m)},${Math.floor(p.z / m)}`;
            if (!held || (!this.tiles.has(key) && this.exists(key))) { out.road = d; break; }
        }
        return out;
    }

    // The builds' budget for this frame (ms) at the bike's speed: `budgetMs`, or more where the ride runs ahead of them
    haste(budgetMs, s) {
        const H = WorldStreamer.HASTE, mps = this.pace ? this.pace.mps : 0;
        if (budgetMs === Infinity || mps < H.slowestMps || !this.busy) return budgetMs;
        const lead = this.lead(s), roadS = lead.road / mps, fineS = lead.fine / mps;
        if (roadS < H.lastS) return Math.max(budgetMs, H.lastMs);
        const grow = (share, most) => budgetMs + Math.max(0, Math.min(1, share)) * Math.max(0, most - budgetMs);
        const waits = this.queue.reduce((sum, task) => sum + (task.priority < 1e6 ? WorldStreamer.BUILD_COST[task.id.slice(0, task.id.indexOf(':'))] || 1 : 0), 0);
        return Math.max(grow((H.easyS - roadS) / (H.easyS - H.shortS), H.mostMs), grow((H.fineS - fineS) / H.fineS, H.fineMs), grow((waits - H.longMs) / (H.fullMs - H.longMs), H.longMostMs));
    }

    // What a build of each kind takes beside the others (the bar of the loading screen, settleShown): about its
    // milliseconds on a laptop, the mean of a leg's start
    static get BUILD_COST() { return { tile: 9, scenery: 60, road: 28, side: 27, works: 21, tube: 10, cut: 4 }; }
    // Loads settleShown waits for one by one before it leaves the rest to settle
    static get SHOWN_WAITS() { return 400; }

    // The held shot's view: {x, z (the eye), yaw (the way it looks: a camera looking down -z turned yaw), hfov
    // (degrees across), reachM}, or null. Its tiles and the ride's sections in it are held while it is set (VIEW_PAD_DEG
    // wider than the picture each side), built nearest the bike first as every tile is
    static get VIEW_PAD_DEG() { return 10; }
    setView(view) {
        this.view = view && Number.isFinite(view.x) && Number.isFinite(view.z) && view.reachM > 0 ? { x: view.x, z: view.z, yaw: view.yaw, hfov: view.hfov, reachM: view.reachM } : null;
    }

    // Whether a box [x0, z0, x1, z1] lies in the view: within its reach of the eye, and a corner, its middle or the
    // eye's own place in it within the picture's half angle and VIEW_PAD_DEG
    static inView(view, box) {
        const d = WorldStreamer.distanceToBox(view.x, view.z, box);
        if (d > view.reachM) return false;
        if (d === 0) return true;
        const fx = -Math.sin(view.yaw), fz = -Math.cos(view.yaw), half = ((view.hfov / 2 + WorldStreamer.VIEW_PAD_DEG) * Math.PI) / 180, cos = Math.cos(half);
        const [x0, z0, x1, z1] = box;
        for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1], [(x0 + x1) / 2, (z0 + z1) / 2]]) {
            const dx = x - view.x, dz = z - view.z, l = Math.hypot(dx, dz);
            if (l > 0 && (dx * fx + dz * fz) / l >= cos) return true;
        }
        // (a box the picture's edges pass through, its corners all outside them: either edge read against it)
        for (const side of [-1, 1]) {
            const a = Math.atan2(fx, fz) + side * half, ex = Math.sin(a), ez = Math.cos(a);
            for (let t = 0; t <= view.reachM; t += WorldData.TILE_M / 2) {
                const px = view.x + ex * t, pz = view.z + ez * t;
                if (px >= x0 && px <= x1 && pz >= z0 && pz <= z1) return true;
            }
        }
        return false;
    }

    // The tiles of the data in the view (inView)
    viewTiles(view) {
        const keys = new Set(), m = WorldData.TILE_M, r = view.reachM;
        for (let tx = Math.floor((view.x - r) / m); tx <= Math.floor((view.x + r) / m); tx++) {
            for (let tz = Math.floor((view.z - r) / m); tz <= Math.floor((view.z + r) / m); tz++) {
                const key = `${tx},${tz}`;
                if (WorldStreamer.inView(view, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]) && this.exists(key)) keys.add(key);
            }
        }
        return keys;
    }

    tileLod(key, bike) {
        const m = WorldData.TILE_M;
        const [tx, tz] = key.split(',').map(Number);
        const d = WorldStreamer.distanceToBox(bike.x, bike.z, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
        const limits = this.tileLodM || WorldStreamer.TILE_LOD_M;
        if (this.nearAlso(tx, tz)) return 0;
        return d < limits[0] ? 0 : d < limits[1] ? 1 : 2;
    }

    tileDistance(key, bike) {
        const m = WorldData.TILE_M;
        const [tx, tz] = key.split(',').map(Number);
        const d = WorldStreamer.distanceToBox(bike.x, bike.z, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
        return this.nearAlso(tx, tz) ? Math.min(d, WorldStreamer.ALSO_LATE_M + this.toAlso(tx, tz)) : d;
    }

    // A tile's distance from the second place, and whether it is held for it
    toAlso(tx, tz) {
        const m = WorldData.TILE_M;
        return Math.min(Infinity, ...WorldStreamer.chain(this.also).map(p => WorldStreamer.distanceToBox(p.x, p.z, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m])));
    }
    // The places held beside the ride's: {x, z, next}, each the `next` of the one before it
    static chain(also) { const list = []; for (let p = also; p; p = p.next) list.push(p); return list; }
    nearAlso(tx, tz) { return this.toAlso(tx, tz) <= WorldStreamer.ALSO_TILE_M; }

    // Whether the second place stands: the land within `radius` at its full detail, and nothing of it still to build
    // (`at`: that one place, else every one that is held)
    alsoReady(radius, at = null) {
        if (!this.also) return false;
        return (at ? [at] : WorldStreamer.chain(this.also)).every(p => this.sections.every(({ index, bbox }) => WorldStreamer.distanceToBox(p.x, p.z, bbox) > radius || ((this.roads.get(index) || {}).lod === 0 && !this.queued.has(`road:${index}`))) && [...this.tilesNear(p.x, p.z, radius)].every(key => (this.tiles.get(key) || {}).lod === 0 && !this.queued.has(`tile:${key}`) && !this.queued.has(`scenery:${key}`) && !(this.active && this.active.id.endsWith(`:${key}`))));
    }

    updateTiles(bike, time) {
        for (const [key] of this.refs) {
            const held = this.tiles.get(key);
            if (held) held.zeroSince = null;
            if (!this.data.tile(key) && !this.loading.has(`t${key}`) && this.mayFetch(key, time)) this.fetchTile(key);
            if (!this.data.tile(key)) continue;
            const lod = this.tileLod(key, bike);
            if (!held || held.lod !== lod) this.enqueue(`tile:${key}`, this.tileOrder(key, bike) * (held ? 1 : WorldStreamer.LAND_FIRST), () => this.buildTile(key, this.tileLod(key, bike)));
        }
        for (const [key, held] of this.tiles) {
            if (this.refs.has(key)) continue;
            if (held.zeroSince === null) held.zeroSince = time;
            else if (time - held.zeroSince >= WorldStreamer.DISPOSE_AFTER_MS) {
                this.hooks.disposeTile(key);
                this.tiles.delete(key);
                this.stats.disposes++;
            }
        }
    }

    fetchTile(key) {
        const tag = `t${key}`;
        this.loading.add(tag);
        // The heights are what the land needs: a tile whose heights came is here, whatever its cover did
        this.track(Promise.all([this.data.ensureTile(key), this.data.ensureCover(key)])
            .catch(error => console.warn(`world tile ${key}: ${error.message}`))
            .then(() => {
                if (this.data.tile(key)) this.failed.delete(key);
                else this.fetchFailed(key);
            })
            .finally(() => this.loading.delete(tag)));
    }

    // Keeps a load under way in `loads` until it ends
    track(load) {
        const done = load.catch(() => null).finally(() => this.loads.delete(done));
        this.loads.add(done);
        return done;
    }

    // A fetch of the tile's data failed: the next try after the next wait of FETCH_RETRY_MS, or lost after the last
    fetchFailed(key) {
        const waits = WorldStreamer.FETCH_RETRY_MS;
        const record = this.failed.get(key) || { tries: 0, nextAt: 0, lost: false };
        record.tries++;
        if (record.tries > waits.length) record.lost = true;
        else record.nextAt = this.clock() + waits[record.tries - 1];
        this.failed.set(key, record);
    }

    // Whether the tile's data may be asked for now: never failed, or its wait is over and it is not lost
    mayFetch(key, time = this.clock()) {
        const record = this.failed.get(key);
        return !record || (!record.lost && time >= record.nextAt);
    }

    // The land round the bike as the rider is told it (out, filled again): `missing` while a tile of the data within
    // NEAR_LAND_M has no data after a failed fetch or NOTE_AFTER_MS of waiting, `under` while the bike's own tile has
    // none, `lost` once one of them has failed every try since it came near. A tile given up while it was far (the
    // ride window reaches 3 km ahead) gets a new round of tries when it comes near: the server may be back by then. A
    // tile the world has no data for (past its edge) is not land that is missing
    landState(bike, time = this.clock(), out = {}) {
        out.missing = false;
        out.under = false;
        out.lost = false;
        const m = WorldData.TILE_M, own = `${Math.floor(bike.x / m)},${Math.floor(bike.z / m)}`;
        const near = this.tilesNear(bike.x, bike.z, WorldStreamer.NEAR_LAND_M, new Set());
        for (const key of this.missingSince.keys()) if (!near.has(key)) this.missingSince.delete(key);
        for (const key of near) {
            if (this.data.tile(key)) {
                this.missingSince.delete(key);
                continue;
            }
            if (!this.missingSince.has(key)) this.missingSince.set(key, time);
            const record = this.failed.get(key);
            if (record && !record.near) {
                record.near = true;
                if (record.lost) Object.assign(record, { tries: 0, nextAt: time, lost: false });
            }
            if (record && record.lost) out.lost = true;
            if (record || time - this.missingSince.get(key) >= WorldStreamer.NOTE_AFTER_MS) out.missing = true;
            if (key === own) out.under = true;
        }
        return out;
    }

    buildTile(key, lod) {
        if (!this.refs.has(key) || !this.data.tile(key)) return;
        const held = this.tiles.get(key);
        if (held && held.lod === lod) return;
        const built = this.hooks.buildTile(key, lod, !!held);
        if (built && typeof built.next === 'function') return this.tileInSteps(built, key, lod);
        this.tileBuilt(key, lod);
    }

    // A tile's land built in steps (the hook's iterator): it counts as built once the last step is done
    *tileInSteps(steps, key, lod) {
        yield* steps;
        this.tileBuilt(key, lod);
    }

    tileBuilt(key, lod) {
        this.tiles.set(key, { lod, zeroSince: null });
        this.stats.builds++;
        // What stands on the tile is its own step, so one frame never builds the land and its trees together
        if (this.hooks.buildScenery) {
            this.enqueue(`scenery:${key}`, this.tileOrder(key, this.bike) + 0.5, () => {
                const current = this.tiles.get(key);
                return current ? this.hooks.buildScenery(key, current.lod) : null;
            });
        }
    }

    updateRoads(bike, s, time) {
        const limits = WorldStreamer.ROAD_LOD_M;
        const wanted = new Map();
        for (const section of this.sections) {
            const inWindow = section.s1 >= s - WorldStreamer.RIDE_BEHIND_M && section.s0 <= s + WorldStreamer.RIDE_AHEAD_M;
            const d = WorldStreamer.distanceToBox(bike.x, bike.z, section.bbox);
            // (or in the held shot's view: setView)
            const seen = !!this.view && WorldStreamer.inView(this.view, section.bbox);
            // (or about a place held beside the ride's: toAlso)
            const other = this.also ? Math.min(...WorldStreamer.chain(this.also).map(p => WorldStreamer.distanceToBox(p.x, p.z, section.bbox))) : Infinity, held = other < WorldStreamer.ALSO_ROAD_M[1];
            if (!inWindow && !seen && !held && d > WorldStreamer.PLACE_M) continue;
            if (d >= limits[1] && !inWindow && !seen && !held) continue;
            // (the ride ahead first, by the metres to it along the ride; what is behind waits)
            const along = this.pace ? this.pace.along : 1, ahead = along > 0 ? section.s0 - s : s - section.s1;
            const passed = along > 0 ? section.s1 < s : section.s0 > s;
            const order = inWindow && !passed ? Math.max(0, ahead) * WorldStreamer.RIDE_FIRST : this.orderOf(d, (section.bbox[0] + section.bbox[2]) / 2, (section.bbox[1] + section.bbox[3]) / 2);
            wanted.set(section.index, { lod: d < limits[0] || other < WorldStreamer.ALSO_ROAD_M[0] ? 0 : 1, order: held && !inWindow ? Math.min(order, WorldStreamer.ALSO_LATE_M + other) : order });
        }
        for (const [index, want] of wanted) {
            const held = this.roads.get(index);
            if (held) held.zeroSince = null;
            if (!held || held.lod !== want.lod) {
                const streamer = this;
                this.enqueue(`road:${index}`, want.order, function* () {
                    const prior = streamer.roads.get(index);
                    if (prior && prior.lod === want.lod) return;
                    const built = streamer.hooks.buildRoad(streamer.sections[index], want.lod, !!prior);
                    if (built && typeof built.next === 'function') yield* built;
                    streamer.roads.set(index, { lod: want.lod, zeroSince: null });
                    streamer.stats.builds++;
                });
            }
        }
        for (const [index, held] of this.roads) {
            if (wanted.has(index)) continue;
            if (held.zeroSince === null) held.zeroSince = time;
            else if (time - held.zeroSince >= WorldStreamer.DISPOSE_AFTER_MS) {
                this.hooks.disposeRoad(this.sections[index]);
                this.roads.delete(index);
                this.stats.disposes++;
            }
        }
    }

    updateSides(bike, time) {
        const wanted = new Set(this.data.chunksNear(bike.x, bike.z, WorldStreamer.PLACE_M));
        for (const k of wanted) {
            const held = this.sides.get(k);
            if (held) held.zeroSince = null;
            if (this.data.chunks.has(k)) {
                const near = this.sideNear(k, bike, held);
                const streamer = this;
                if (!held || near !== held.near) this.enqueue(`side:${k}`, WorldStreamer.distanceToBox(bike.x, bike.z, this.data.manifest.chunks[k].bbox), function* () {
                    const prior = streamer.sides.get(k);
                    const now = streamer.sideNear(k, streamer.bike || bike, prior);
                    if (prior && now === prior.near) return;
                    const built = streamer.hooks.buildSide(k, now, !!prior);
                    if (built && typeof built.next === 'function') yield* built;
                    streamer.sides.set(k, { zeroSince: null, near: now });
                    streamer.stats.builds++;
                });
            } else if (!this.loading.has(`c${k}`)) {
                this.loading.add(`c${k}`);
                this.track(this.data.ensureChunks([k]).catch(error => console.warn(`world chunk ${k}: ${error.message}`)).finally(() => this.loading.delete(`c${k}`)));
            }
        }
        for (const [k, held] of this.sides) {
            if (wanted.has(k)) continue;
            if (held.zeroSince === null) held.zeroSince = time;
            else if (time - held.zeroSince >= WorldStreamer.DISPOSE_AFTER_MS) {
                this.hooks.disposeSide(k);
                this.sides.delete(k);
                this.stats.disposes++;
            }
        }
    }

    // The pieces of a side chunk's roads drawn at LOD0 (hooks.sidePieces: [{box}], WorldEnvironment.sidePieces), as
    // a key: their indices joined, '' for none. A piece is LOD0 within SIDE_NEAR_M + SIDE_PAD_M of the bike, and one
    // that was (held.near) stays so within SIDE_SLACK_M more
    // (within SIDE_STILL_M of where it was last read for the chunk, the last answer stands: SIDE_PAD_M covers it)
    sideNear(k, bike, held) {
        const memo = this.sideMemo || (this.sideMemo = new Map());
        const last = memo.get(k);
        if (last && last.held === (held ? held.near : null) && Math.hypot(bike.x - last.x, bike.z - last.z) <= WorldStreamer.SIDE_STILL_M) return last.key;
        const pieces = this.hooks.sidePieces ? this.hooks.sidePieces(k) : null;
        if (!pieces) return '';
        const key = this.sideNearNow(pieces, bike, held);
        memo.set(k, { x: bike.x, z: bike.z, held: held ? held.near : null, key });
        return key;
    }

    sideNearNow(pieces, bike, held) {
        const enter = WorldStreamer.SIDE_NEAR_M + WorldStreamer.SIDE_PAD_M, leave = enter + WorldStreamer.SIDE_SLACK_M;
        const was = held && held.near ? new Set(held.near.split(',').map(Number)) : null;
        const near = [];
        pieces.forEach((piece, i) => {
            const d = WorldStreamer.distanceToBox(bike.x, bike.z, piece.box);
            if (d <= enter || (was && was.has(i) && d <= leave)) near.push(i);
        });
        return near.join(',');
    }

    enqueue(id, priority, run) {
        if (this.queued.has(id)) {
            const task = this.queue.find(t => t.id === id);
            if (task) { task.priority = priority; task.run = run; }
            return;
        }
        this.queued.add(id);
        this.queue.push({ id, priority, run });
    }

    // Runs queued builds, nearest first, until `budgetMs` is spent (one step at least). Returns the steps run. A build
    // in steps under way goes on first; each of its slices counts as a step
    pump(budgetMs = WorldStreamer.BUDGET_MS) {
        if (!this.queue.length && !this.active) {
            this.stats.frameBuildMs = 0;
            return 0;
        }
        this.queue.sort((p, q) => p.priority - q.priority);
        const frameStart = this.now();
        let steps = 0;
        while (this.active || this.queue.length) {
            let entry = this.active;
            const stepStart = this.now();
            if (!entry) {
                const task = this.queue.shift();
                this.queued.delete(task.id);
                const out = task.run();
                entry = { id: task.id, iter: out && typeof out.next === 'function' ? out : null };
            }
            let done = !entry.iter;
            if (entry.iter) {
                do done = entry.iter.next().done; while (!done && this.now() - frameStart < budgetMs);
            }
            this.active = done ? null : entry;
            const stepMs = this.now() - stepStart;
            const kind = entry.id.slice(0, entry.id.indexOf(':'));
            this.stats.maxStepMs = Math.max(this.stats.maxStepMs, stepMs);
            this.stats.msByKind[kind] = (this.stats.msByKind[kind] || 0) + stepMs;
            this.stats.maxStepByKind[kind] = Math.max(this.stats.maxStepByKind[kind] || 0, stepMs);
            steps++;
            if (this.now() - frameStart >= budgetMs) break;
        }
        this.stats.frameBuildMs = this.now() - frameStart;
        this.stats.maxFrameBuildMs = Math.max(this.stats.maxFrameBuildMs, this.stats.frameBuildMs);
        return steps;
    }

    // The first frame builds with no budget, on cold code, behind a loading screen; its steps are not streamed frames
    resetStepStats() {
        this.stats.maxStepMs = 0;
        this.stats.maxStepByKind = {};
        this.stats.msByKind = {};
        this.stats.maxFrameBuildMs = 0;
        this.stats.frameBuildMs = 0;
    }

    // Holds the tiles round (x, z) and resolves when their data is here: a
    // restart or a resume far from the bike waits on this before the bike moves.
    // Never rejects; a tile that cannot be fetched is left to the ground's fallback.
    async ensure(x, z, radius = 200) {
        const keys = this.tilesNear(x, z, radius);
        this.setOwner('placing', keys);
        await Promise.all([...keys].map(key => Promise.all([this.data.ensureTile(key), this.data.ensureCover(key)]).catch(() => null)));
        return [...keys].filter(key => this.data.tile(key));
    }

    // Lets go of the tiles `ensure` held
    releasePlacing() {
        this.setOwner('placing', new Set());
    }

    // Drains the queue and the loads, for tests and for a first frame that must be complete.
    // Its steps are not counted in the streaming stats.
    // A round waits for the loads under way to end (at most SETTLE_WAIT_MS), not for a turn of the event loop: counted in
    // turns, on a busy host the data came after the last round on one ride and not on another, and a settled window
    // held what the other had not built (tests/unit/world-build-steps.test.js)
    static get SETTLE_WAIT_MS() { return 30000; }

    // The same behind a loading screen (LoadBar): built a slice at a time with a frame drawn between, and `show(step,
    // share)` told how far it is. Nothing is built before every load in hand is in, so what comes out does not hang on
    // when a load lands between two slices. settle ends it: what a build starts itself, and a load that never comes
    async settleShown(bike, s, show, frame, sliceMs) {
        this.update(bike, s);
        const most = this.loads.size;
        for (let wait = 0; this.loads.size && wait < WorldStreamer.SHOWN_WAITS; wait++) {
            show('land', 1 - this.loads.size / most);
            let timer = null;
            await Promise.race([...this.loads, new Promise(resolve => { timer = setTimeout(resolve, WorldStreamer.SETTLE_WAIT_MS); })]);
            clearTimeout(timer);
        }
        this.update(bike, s);
        const cost = id => WorldStreamer.BUILD_COST[id.slice(0, id.indexOf(':'))] || 1;
        const left = () => this.queue.reduce((sum, task) => sum + cost(task.id), this.active ? cost(this.active.id) / 2 : 0);
        // (what a build puts in the queue behind it makes the whole larger, so the whole is read again at each slice)
        let done = 0, before = left();
        while (this.busy) {
            this.pump(sliceMs);
            const now = left();
            done += Math.max(0, before - now);
            before = now;
            show('build', done / (done + now));
            await frame();
        }
        return this.settle(bike, s);
    }

    async settle(bike, s, maxRounds = 200) {
        for (let round = 0; round < maxRounds; round++) {
            this.update(bike, s);
            while (this.busy) this.pump(Infinity);
            if (!this.loading.size && !this.loads.size && !this.busy) {
                this.update(bike, s);
                // (nor a load that update started: it came in after the settle, before or after the next builds)
                if (!this.busy && !this.loads.size) {
                    this.resetStepStats();
                    return round;
                }
            }
            // Every load in hand comes in before anything more is built, however long the disk or the network takes
            // (and the loads they start): built round what had come in when SETTLE_WAIT_MS ran out, a section kept
            // what it was built on, and gotthard-north's wall ends read 35 one run and 39 the next on a busy host
            // (world-spikes). A load that never comes in still ends the wait after maxRounds rounds of SETTLE_WAIT_MS
            if (this.loads.size) {
                while (this.loads.size && round < maxRounds) {
                    let timer = null;
                    await Promise.race([Promise.all([...this.loads]), new Promise(resolve => { timer = setTimeout(resolve, WorldStreamer.SETTLE_WAIT_MS); })]);
                    clearTimeout(timer);
                    if (this.loads.size) round++;
                }
            } else await new Promise(resolve => setTimeout(resolve, 0));
        }
        return maxRounds;
    }
}
