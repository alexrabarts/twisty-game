// RoadClearance: where the roads of a world are, for whatever is placed beside them. The road bands are the ride's
// samples (from the route) and every side edge's samples (from the chunks in residence), each with its own drawn width
// plus the verge (RoadSurface.VERGE_M) and the strip of each stopping place beside the ride (WorldPlaces), in a 16 m hash. A side edge is added the first time its chunks are here and
// kept after they go: the data never changes. No THREE.
class RoadClearance {
    static get HASH_M() { return 16; }

    constructor(route, data) {
        this.route = route;
        this.data = data;
        this.segments = [];
        this.hash = new Map();
        this.indexed = new Set();
        this.chunksSeen = new Set();
        this.laid = new Map();
        const verge = RoadClearance.verge();
        const points = route.points;
        for (let i = 0; i + 1 < points.length; i++) {
            const a = points[i], b = points[i + 1];
            this.add({ edgeId: null, index: i, x0: a.x, z0: a.z, x1: b.x, z1: b.z, h0: a.width / 2 + verge, h1: b.width / 2 + verge });
            // A stopping place beside the ride (WorldPlaces: safeN, safeP on the route's points) is a band of its own,
            // along the middle of its strip, so nothing is planted where a rider pulls in
            for (const [key, sign] of [['safeN', -1], ['safeP', 1]]) {
                const pa = a[key] || 0, pb = b[key] || 0;
                if (!pa && !pb) continue;
                const oa = sign * (a.width / 2 + verge + pa / 2), ob = sign * (b.width / 2 + verge + pb / 2);
                this.add({
                    edgeId: null, index: i, place: true, h0: pa / 2, h1: pb / 2,
                    x0: a.x + oa * Math.cos(a.heading), z0: a.z - oa * Math.sin(a.heading), x1: b.x + ob * Math.cos(b.heading), z1: b.z - ob * Math.sin(b.heading)
                });
            }
        }
    }

    // The height of the deck between samples i and i + 1 of a road where both are on a bridge, else undefined
    static over(flags, y, i) { return flags && y && flags[i] & flags[i + 1] & 2 ? Math.min(y[i], y[i + 1]) : undefined; }

    // The deck of a band: a side road's was read with its samples; the ride's points take their bridges after this is made
    // (a viaduct is a wall and no bridge)
    deckY(g) {
        if (g.edgeId !== null) return g.over;
        const a = this.route.points[g.index], b = this.route.points[g.index + 1];
        return a.viaduct || b.viaduct ? undefined : RoadClearance.over([a.bits, b.bits], [a.y, b.y], 0);
    }

    static verge() { return typeof RoadSurface !== 'undefined' ? RoadSurface.VERGE_M : 1.1; }

    add(segment) {
        const ref = this.segments.length;
        this.segments.push(segment);
        const cell = RoadClearance.HASH_M;
        const reach = Math.max(segment.h0, segment.h1);
        for (let cx = Math.floor((Math.min(segment.x0, segment.x1) - reach) / cell); cx <= Math.floor((Math.max(segment.x0, segment.x1) + reach) / cell); cx++) {
            for (let cz = Math.floor((Math.min(segment.z0, segment.z1) - reach) / cell); cz <= Math.floor((Math.max(segment.z0, segment.z1) + reach) / cell); cz++) {
                const key = cx * 65536 + cz;
                let list = this.hash.get(key);
                if (!list) this.hash.set(key, (list = []));
                list.push(ref);
            }
        }
    }

    // Adds the side edges, or the parts of them, whose chunks have arrived since the last call. The chunks are an LRU map
    // whose size stops growing once it is full, so it is the keys that tell a new chunk, not the count. An edge that runs
    // on into a chunk further off counts for the part that is here: a tile waits for the chunks near it alone
    // (WorldEnvironment.buildScenerySteps), and a tree stood on the near part of such a road
    sync() {
        const data = this.data;
        if (!data || !data.edges || !data.chunks || (data.chunkStamp !== undefined && data.chunkStamp === this.stamp)) return;
        this.stamp = data.chunkStamp;
        let fresh = false;
        for (const k of data.chunks.keys()) if (!this.chunksSeen.has(k)) { this.chunksSeen.add(k); fresh = true; }
        if (!fresh) return;
        for (const edge of data.edges) {
            if (edge.onRide || edge.spur || this.indexed.has(edge.id)) continue;
            const first = data.chunkOf(edge.first), last = data.chunkOf(edge.first + edge.count - 1);
            let here = 0;
            for (let k = first; k <= last; k++) if (data.chunks.has(k)) here++;
            if (!here) continue;
            // (a road moved to make room for a slip road keeps its own samples, whichever chunks are here)
            const e = edge.swung || here > last - first ? data.edgeSamples(edge.id) : null;
            if (e) this.indexed.add(edge.id);
            this.lay(edge, e || this.partOf(edge, first, last));
            if (e) this.laid.delete(edge.id);
        }
    }

    // The samples of an edge whose chunks are here (`has`), at the file's widths
    partOf(edge, first, last) {
        const data = this.data, n = edge.count;
        const e = { x: new Float64Array(n), z: new Float64Array(n), y: new Float64Array(n), width: new Float32Array(n), flags: new Uint8Array(n), has: new Uint8Array(n) };
        for (let k = first; k <= last; k++) {
            const chunk = data.chunks.get(k), from = data.manifest.chunks[k].first;
            if (!chunk) continue;
            for (let i = Math.max(0, from - edge.first); i < Math.min(n, from + data.manifest.chunks[k].count - edge.first); i++) {
                const j = edge.first + i - from;
                for (const key of ['x', 'z', 'y', 'width', 'flags']) e[key][i] = chunk[key][j];
                e.has[i] = 1;
            }
        }
        return e;
    }

    // Adds the bands of an edge between the samples given, each once
    lay(edge, e) {
        const verge = RoadClearance.verge();
        let laid = this.laid.get(edge.id);
        if (!laid) this.laid.set(edge.id, (laid = new Uint8Array(edge.count)));
        for (let i = 0; i + 1 < e.x.length; i++) {
            if (laid[i] || (e.has && !(e.has[i] && e.has[i + 1]))) continue;
            laid[i] = 1;
            this.add({ edgeId: edge.id, x0: e.x[i], z0: e.z[i], x1: e.x[i + 1], z1: e.z[i + 1], h0: e.width[i] / 2 + verge, h1: e.width[i + 1] / 2 + verge, over: RoadClearance.over(e.flags, e.y, i) });
        }
    }

    // Metres from (x, z) past the edge of the nearest road band (negative inside one), looked for within `reach`
    // metres; `reach` when there is none that near. `skip(edgeId)` leaves side edges out; `sidesOnly` leaves the ride out.
    // `near.segment` is set to the band found (edgeId null and `index`, the ride's point, for the ride). A bridge whose
    // deck is higher than `under` (m) passes over the place and does not count
    clearance(x, z, reach = 20, skip = null, sidesOnly = false, near = null, under = Infinity) {
        this.sync();
        const cell = RoadClearance.HASH_M;
        let best = reach;
        // (a band is in several cells: `marks` has the number of the question it was last read for)
        const marks = this.marks || (this.marks = []), asked = (this.asked = (this.asked || 0) + 1);
        for (let cx = Math.floor((x - reach) / cell); cx <= Math.floor((x + reach) / cell); cx++) {
            for (let cz = Math.floor((z - reach) / cell); cz <= Math.floor((z + reach) / cell); cz++) {
                const list = this.hash.get(cx * 65536 + cz);
                if (!list) continue;
                for (const ref of list) {
                    if (marks[ref] === asked) continue;
                    marks[ref] = asked;
                    const g = this.segments[ref];
                    if ((under < Infinity && this.deckY(g) > under) || (g.edgeId === null ? sidesOnly : skip && skip(g.edgeId))) continue;
                    const dx = g.x1 - g.x0, dz = g.z1 - g.z0;
                    const run = dx * dx + dz * dz;
                    const t = run === 0 ? 0 : Math.max(0, Math.min(1, ((x - g.x0) * dx + (z - g.z0) * dz) / run));
                    const past = Math.hypot(g.x0 + dx * t - x, g.z0 + dz * t - z) - (g.h0 + (g.h1 - g.h0) * t);
                    if (past < best) {
                        best = past;
                        if (near) near.segment = g;
                    }
                }
            }
        }
        return best;
    }

    // clearance() of the side roads alone, the ride left out
    clearanceOfSides(x, z, reach = 20) {
        return this.clearance(x, z, reach, null, true);
    }

    // Whether a thing of plan radius `radius` at (x, z) keeps `margin` metres clear of every road band
    clearOfRoad(x, z, radius, margin = 0, skip = null) {
        return this.clearance(x, z, radius + margin + 1, skip) >= radius + margin;
    }

    // Whether a rectangle (centre x, z; `along` metres along `heading` and `across` metres across it) keeps `margin`
    // clear of every band: its outline is tested every `step` metres
    clearOfRoadBox(x, z, heading, along, across, margin = 0, skip = null, step = 1) {
        const fx = Math.sin(heading), fz = Math.cos(heading), lx = Math.cos(heading), lz = -Math.sin(heading);
        const a = along / 2, c = across / 2;
        const corners = [[-a, -c], [a, -c], [a, c], [-a, c]];
        for (let k = 0; k < 4; k++) {
            const [p0, q0] = corners[k], [p1, q1] = corners[(k + 1) % 4];
            const n = Math.max(1, Math.ceil(Math.hypot(p1 - p0, q1 - q0) / step));
            for (let i = 0; i < n; i++) {
                const p = p0 + (p1 - p0) * i / n, q = q0 + (q1 - q0) * i / n;
                if (!this.clearOfRoad(x + p * fx + q * lx, z + p * fz + q * lz, 0, margin, skip)) return false;
            }
        }
        return this.clearOfRoad(x, z, 0, margin, skip);
    }
}

// Scenery: what stands on the land of a world, all instanced, none of it random.
//   trees       from the land cover classes (forest, open forest, grass), each species at three levels of detail
//               from assets/trees/alpine.glb when it is loaded (Scenery.rankTrees)
//   buildings   from buildings.bin, in the modelled houses of assets/village/houses.glb
//   landmarks   the boxes of landmarks.json beside the road
//   stones      rows of granite marker stones on the edge of the ride where the land drops sharply from it
//   tufts       dry grass tussocks and low green clumps on the open strip beside the ride
// Every one stands on the drawn ground: its height is read from the ground at its own place (Scenery.footY), never
// from the road beside it, and where there is no ground to read it is left out.
// Placement uses a stable integer hash of the cell, so the same tile is the same
// every time. Nothing is placed in a road: every footprint keeps CLEAR_M of every road band
// (RoadClearance: the ride and every side road, each sample's own width plus the verge), and a
// tile's scenery waits for the side roads round it (WorldEnvironment.buildScenery).
// Counts are capped against the window budget of 1 400 instances,
// nearest first (tiles are built nearest first): BUILDING_CAP instances of house parts,
// TREE_CAP trees and STONE_CAP marker stones (the nearest to the bike, chosen
// again as it moves: Scenery.rankTrees, Scenery.rankStones).
class Scenery {
    // (1000 until the far trees were drawn at their far level: at about 60 triangles a tree the triangle cap no longer
    // holds the count, and the Gotthard leg stood at 1 414 instances at km 4 with 1000 trees, over the window's 1 400)
    static get TREE_CAP() { return 900; }
    // The levels a world draws its trees at (tools/blender/tree_species.py): `near` for the trees nearest the bike
    // (the trunk to the top, each branch, the foliage in clumps), `mid` past them (the shapes the legs draw) and `far`
    // for the rest (a few faces in the same outline). Scenery.rankTrees chooses again for every TREE_RANK_M the bike
    // moves: of the trees drawn, the TREE_NEAR_CAP nearest within TREE_NEAR_M are near (the quality level may take
    // fewer, Quality treeNear), the TREE_MID_CAP after them within TREE_MID_M are mid, while the triangle cap has room
    static get TREE_LEVELS() { return ['near', 'mid', 'far']; }
    static get TREE_NEAR_CAP() { return 48; }
    static get TREE_NEAR_M() { return 140; }
    static get TREE_MID_CAP() { return 200; }
    static get TREE_MID_M() { return 420; }
    static get BUSH_REACH_M() { return 220; }
    static get TREE_RANK_M() { return 8; }
    // The near trees the triangle cap keeps room for when a tile is built: the houses and the far trees take the rest
    static get TREE_NEAR_KEPT() { return 16; }
    // The species of a world's trees: its kind, the node of each level in assets/trees/alpine.glb (`<node>_<level>`),
    // its palette (js/world/vegetation.js) and its share of its kind's trees. Over LARCH_FROM_M the larch's share is
    // `high`: the larch takes over the upper slopes of the Gotthard, the spruce the valley floors
    static get SPECIES() {
        return [
            { kind: 'conifer', name: 'conifer_spruce', node: 'spruce', share: 0.45, high: 0.3 },
            { kind: 'conifer', name: 'conifer_larch', node: 'larch', palette: 'larch', share: 0.2, high: 0.45 },
            { kind: 'conifer', name: 'conifer_pine', node: 'pine', share: 0.2, high: 0.15 },
            { kind: 'conifer', name: 'conifer_fir', node: 'fir', share: 0.15, high: 0.1 },
            { kind: 'broadleaf', name: 'broadleaf_beech', node: 'beech', share: 0.55, high: 0.55 },
            { kind: 'broadleaf', name: 'broadleaf_ash', node: 'ash', share: 0.45, high: 0.45 }
        ];
    }
    static get LARCH_FROM_M() { return 1650; }
    // The shrubs of a world, drawn as the trees are, at three levels from assets/trees/shrubs.glb
    // (tools/blender/tree_shrub.py, `<node>_<level>`): the alpine rose of the Gotthard's upper slopes, in its own
    // palette (js/world/vegetation.js), each bush its own size, girth, turn and tint. One species: each is a forest
    // mesh at each level (Scenery.forestMesh, kept once made), and the window has about 120 meshes to spare; with the
    // green alder as a second the Tremola at km 4 had 118. Without the file a world draws the legs' two bushes
    static get SHRUBS() {
        return [
            { kind: 'bush', name: 'bush_rose', node: 'rose', palette: 'rose', share: 1, high: 1 }
        ];
    }
    // How light a level's colours are against its kind's palette (Vegetation.shape). The near level's branches and leaf
    // clumps look up more than the mid level's skirts and lobes, so the sky lights them more: drawn at the palette's
    // own middle they stood lighter and yellower than the same tree a step further off
    // A species whose levels need their own has them by its name (tools/far-match.mjs: as bright past the step as before)
    static get LEVEL_SHADE() {
        const conifer = { near: 0.78 }, broadleaf = { near: 0.9 };
        return { conifer, broadleaf, bush: { near: 0.9 }, conifer_pine: { ...conifer, mid: 0.97, far: 1.1 }, broadleaf_beech: { near: 0.92, mid: 0.9, far: 0.99 }, broadleaf_ash: { ...broadleaf, mid: 0.96, far: 1.02 } };
    }
    static levelShade(species, level) { return ((Scenery.LEVEL_SHADE[species.name] || Scenery.LEVEL_SHADE[species.kind]) || {})[level] || 1; }
    // The houses of a valley (tools/blender/regional_houses.py, after the owner's photos), for the stages that pass
    // through it. On a mapped building inside `holds` each stands in for the house of assets/village/houses.glb named
    // before it, which has the same walls, eaves and door: the pick, the ways, the steps and the footings stay as they
    // were, and a house costs what the other did. Three houses in five stay common ones, so a village is a mix. `at`: a building the photos show, [x, z, house]
    static get REGIONS() {
        return [
            {
                file: 'assets/village/oberland.glb', stages: ['susten-gadmen', 'gadmen-innertkirchen', 'innertkirchen-guttannen', 'guttannen-grimsel', 'innertkirchen-iseltwald', 'iseltwald-lauterbrunnen', 'lauterbrunnen-grindelwald', 'grindelwald-scheidegg', 'scheidegg-innertkirchen'],
                holds: (x, z) => x < -11000, houses: { house_chalet: 'house_oberland', house_farm: 'house_haslital' }, at: [[-27509, -8033, 'house_oberland']]
            },
            {
                file: 'assets/village/uri.glb', stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'goeschenen-susten', 'furka-hospental', 'hospental-oberalp'],
                holds: (x, z) => x > -11000 && x < 6500 && z < 9000, houses: { house_farm: 'house_shingle', house_cottage: 'house_plank' }, at: []
            }
        ];
    }
    static regionOf(stage) { return Scenery.REGIONS.find(r => r.stages.includes(stage)) || null; }

    // The buildings of the last forty years (tools/blender/modern_houses.py): in the valley's towns and on its working
    // land, never in the small villages or on the passes. As a region's houses do, each stands in for the common house
    // named before it, whose walls and door it has. `towns`: { at: [x, z], r, share } with the share of the buildings
    // that are new, and `old`: [x, z, r], the town's old streets, which keep their houses. `from`: the least footprint
    // in m2 a model stands on (a block of flats on a cottage's plot would be a tower)
    static get MODERN() {
        return {
            file: 'assets/village/modern.glb',
            houses: { house_inn: 'house_flats', house_chalet: 'house_larch', house_farm: 'house_duplex', house_barn: 'house_works' },
            from: { house_flats: 110, house_works: 90 },
            towns: [
                // Interlaken, but Unterseen's old town over the river
                { at: [-55700, -5400], r: 1500, share: 0.5, old: [-56380, -5390, 190], stages: ['iseltwald-lauterbrunnen'] },
                // The land beside the airfield at Unterbach
                { at: [-37400, -12300], r: 2300, share: 0.6, stages: ['innertkirchen-iseltwald'] },
                { at: [-27200, -8050], r: 1600, share: 0.3, stages: ['gadmen-innertkirchen', 'innertkirchen-guttannen', 'innertkirchen-iseltwald', 'scheidegg-innertkirchen'] },
                // Andermatt round its old street
                { at: [430, -650], r: 800, share: 0.65, old: [625, -370, 200], stages: ['gotthard-north', 'lookout-andermatt', 'andermatt-goeschenen', 'furka-hospental', 'hospental-oberalp'] }
            ]
        };
    }

    // The modern house on the building at (x, z) of `area` m2 whose common pick is `home`, or null for an old one
    static modernName(home, x, z, area, stage) {
        const M = Scenery.MODERN, name = M.houses[home.name];
        if (!name || area < (M.from[name] || 0)) return null;
        const town = M.towns.find(t => t.stages.includes(stage) && Math.hypot(t.at[0] - x, t.at[1] - z) < t.r);
        if (!town || (town.old && Math.hypot(town.old[0] - x, town.old[1] - z) < town.old[2])) return null;
        return Scenery.hash(Math.round(x), Math.round(z), 21) < town.share ? name : null;
    }

    // The house drawn on the building at (x, z) whose common pick is `home` (REGIONS, MODERN)
    localHome(home, x, z, area = 0) {
        const local = this.models && this.models.local, modern = this.models && this.models.modern;
        const shown = local && local.region.holds(x, z) ? local.region.at.find(a => Math.hypot(a[0] - x, a[1] - z) < 6) : null;
        if (shown) return local.houses.get(shown[2]) || home;
        const name = modern && Scenery.modernName(home, x, z, area, modern.stage);
        if (name && modern.houses.has(name)) return modern.houses.get(name);
        if (!local || !local.region.holds(x, z)) return home;
        return local.houses.get(local.region.houses[home.name]) || home;
    }

    static get BUILDING_CAP() { return 300; }
    // Triangles the trees and houses may add up to in a window (the window budget is 450 000 in all)
    // (200 000 until the far land took about 50 000 of the window: js/world/horizon.js FarLand)
    // (140 000 until the tufts beside the road took 2 000, TUFT_CAP, and the window stood 2 600 over its budget at
    // km 4, where this cap is what holds the trees: world-budget)
    // (134 000 until the touring crew rode their own bikes: five riders at about 3 100 triangles each, 15 500, where
    // the window had counted four procedural bikes, 10 300, and stood 1 400 over at km 4 with a fifth)
    // (128 000 until the marker stones stood along the drops: the rows of a window are 2 300 triangles at the most,
    // where the rows before the junctions were 1 440)
    // (The detail pass of the roadside models kept it: the nearest edge furniture's near shapes, up to about 600 more
    // triangles at a row of hairpins, are paid by fewer tufts (TUFT_CAP) and the stopping places' props drawn nearer
    // the bike (PlaceMesh reachM), so a window holds less of those than before. A cap of 122 000 drew about 100 fewer
    // far trees on the Tremola at km 4, which tests/unit/world-tree-count.test.js now holds against)
    static get TRIANGLE_CAP() { return 127000; }
    // Boulders on rock and scree, nearest first
    // (160 until a boulder was a broken block of 28 to 30 triangles, where it was 20: 110 of them cost what 160 did)
    static get BOULDER_CAP() { return 110; }
    // Of those, what the houses (4 000 triangles each, 5 parts) may take
    // (77 000, what the windows spent while the tiles' build order chose the houses: chosen over the window, nearest
    // first, they fill the cap to the last house, and at 80 000 drew about 10 fewer far trees on the Tremola's first km)
    // (75 500 since the far conifers have four tiers: a far tree costs more, and the window drew 18 to 38 fewer of them)
    static get HOUSE_TRIANGLES() { return 75500; }
    // The whole window's triangles the scenery's caps keep under: 3% under LEG_BUDGET (tools/terrain-check.mjs,
    // 450 000), so the window holds it whatever the land, the roads and the riders draw. Game.budgetWindow measures
    // what all but the houses, boulders and trees draw (`rest`), and the room left (setWindowRoom) is shared by rule:
    // the trees keep TREE_ROOM, the houses give way first, the furthest first, down to HOUSE_FLOOR, then the trees, the
    // furthest first. The models pass's detail stays where it shows most, on the nearest houses
    // (with the models pass's cap of 127 000 the Tremola stood at 459 000 at km 2 and the Gotthard leg at 451 000)
    static get WINDOW_TRIANGLES() { return 436000; }
    static get TREE_ROOM() { return 50000; }
    // The room the trees have whatever is left of the window's, over it if need be (the owner, 2026-12-26). The land,
    // the roads and the houses fill the base window alone on most of the Tremola and of the leg from Andermatt, and no
    // tree stood there. 900 trees took 0.2 ms of a frame on an M-series Mac; they are not measured on a phone
    static get TREES_LEAST() { return 100000; }
    static get HOUSE_FLOOR() { return 32000; }
    // The caps above are a window of WINDOW_TRIANGLES. A quality level carries its own window (Quality.LEVELS `window`,
    // measured for its frame time: .agent/system/graphics.md, "The window of each level"); what the land, the roads
    // and the riders draw does not change with the level, so the whole difference goes to the scenery, and each cap
    // scales by the scenery's share it gives (`scale`): the houses, the trees, their rooms and the floor keep their
    // shares of TRIANGLE_CAP. A window under WINDOW_TRIANGLES scales them down the same way
    static capsOf(window = Scenery.WINDOW_TRIANGLES) {
        const scale = Math.max(0.25, (Scenery.TRIANGLE_CAP + window - Scenery.WINDOW_TRIANGLES) / Scenery.TRIANGLE_CAP);
        const of = base => Math.round(base * scale);
        return { window, scale, triangles: of(Scenery.TRIANGLE_CAP), houses: of(Scenery.HOUSE_TRIANGLES), treeRoom: of(Scenery.TREE_ROOM), houseFloor: of(Scenery.HOUSE_FLOOR) };
    }
    // Marker stones: STONE_GAP_M apart along the road's edge, STONE_OUT_M past the verge, sunk STONE_SINK_M. Sawn
    // granite blocks stand along the edge of the pass roads in the photos, on a low kerb course of granite setts; no
    // yellow sign does. A block is STONE_WIDTH_M square and its top STONE_HEIGHT_M over its seat (in the photos
    // about 0.6 m square and 0.6 to 0.7 m high, 2 to 2.5 m apart)
    static get STONE_GAP_M() { return 2.5; }
    static get STONE_OUT_M() { return 0.25; }
    // (from its middle to a corner)
    static get STONE_RADIUS_M() { return 0.42; }
    static get STONE_WIDTH_M() { return 0.6; }
    static get STONE_HEIGHT_M() { return 0.68; }
    static get STONE_SINK_M() { return 0.15; }
    // The kerb course a row's stones stand on: this wide, this far over the row's seat, and this far on under it. The
    // seat of a stone is the verge's edge beside it where that is higher than the ground at its own middle: a fill
    // starts to fall at the verge's edge, and a row seated on the fill stood half a metre under the road it guards.
    // The kerb's sides go down into the fill, as the course of setts on the edge of a wall does in the photos (as far
    // as a stone's root, STONE_ROOT_M, and wider than the stone, so the root is inside it), and they are drawn as the
    // retaining walls are (RoadMesh.stoneMaterial): where the fill lies low the row stands on a low dry-stone wall
    static get KERB() { return { widthM: 0.66, proudM: 0.12, rootM: 2 }; }
    // Granite as the photos have it: a light speckled grey, a little cool. Measured on the photos, sRGB: a block's
    // face in the sun 165 169 176 and in its own shade 85 89 96, the setts of the kerb 150 155 165, the asphalt
    // beside them 143 143 146. The game's sky light is blue: a neutral 0.60 is drawn on an overcast ride at
    // 120 130 137 on a face and 138 146 153 on the top, beside asphalt at 88 93 95. The kerb is the dry-stone granite
    // of the walls (LandShade.STONE), which draws its tone at about 0.84 of this: 0.83 of the block, as the setts
    // are in the photos
    static get STONE_COLORS() { return { block: [0.60, 0.60, 0.60], kerb: [0.59, 0.595, 0.61] }; }
    // A stone goes on this far under its foot, as a post set in the ground does: on a bank that falls from it no corner
    // of it hangs in the air, and the drawn bank may lie under the ground the physics reads
    // (0.9 under the post of 0.3 m. A block's corners are twice as far from its middle. And round the outside of a
    // hairpin the fill is drawn flat from one row of the ride to the next, inside the cone the physics reads: 0.67 m
    // past the verge it was drawn up to 1.8 m under the road where the physics has 0.45 m)
    static get STONE_ROOT_M() { return 2; }
    // (120 at 24 triangles until the stone lost its hidden faces: the same 2 880 triangles at the most)
    // (160 at 18 until the rows went round the hairpins: a block is 10 triangles, and the cap takes the stones nearest
    // the bike: Scenery.rankStones. With 140 the rows are drawn to 190 m from the bike at the least, where the
    // hairpins stand closest; with 100 to 83 m)
    static get STONE_CAP() { return 140; }
    // Of the stones drawn, the STONE_NEAR_CAP nearest within STONE_NEAR_M are drawn in their near shapes (chamfered
    // stone, a post's band and reflector, a steel post's section, the W-beam's profile: EdgeStyles.nearPiece, nearLink),
    // at most about 600 triangles more than their far shapes, which the tufts pay (TUFT_CAP); one mesh of the window for
    // each near shape (Scenery.nearEdge)
    static get STONE_NEAR_CAP() { return 14; }
    static get STONE_NEAR_M() { return 25; }
    // The pieces of kerb drawn, under the stones nearest the bike (6 triangles each): from further off a row is its
    // blocks. 140 blocks and 50 pieces are 1 700 triangles, where the 160 posts were 2 880 and the window of the
    // upper hairpins had 150 of them
    static get KERB_CAP() { return 50; }
    // Metres the bike moves before the nearest stones are chosen again
    static get STONE_RANK_M() { return 20; }
    // A marker stone is road furniture: it stands only where the drawn ground at its foot is within this of the road
    // beside it (not at the foot of a retaining wall, not on the land under a bridge)
    static get ROADSIDE_STEP_M() { return 0.8; }
    // Where the marker stones stand (Scenery.stonePlace, stoneStretches, hairpinRuns, wallRuns, stoneSites). On an old
    // pass road the stones are the guard of an edge: a row is seen only where the land falls away from the road's
    // edge, on the side it falls, and not at every one. A row also goes round the outside of a hairpin, over the part
    // of its arc that is a drop. And a row stands on the top of a retaining wall that holds the road up and has no
    // parapet: the wall's coping is the stones' seat (RoadMesh.COPING_W_M holds a stone and a margin either side). So
    // no stone stands on a level verge, on the uphill side, round a hairpin whose outside is level or the bank that
    // rises from it, on the inside of a hairpin, on a wall that carries a parapet (the parapet is the guard), or where
    // a bridge already guards the edge. Only a hairpin's row stands on a kerb course (KERB): at a drop
    // and on a wall the blocks stand alone, each in the ground or on the wall's top.
    //   dropM, reachM   a sharp drop: the drawn ground reachM past the verge lies more than dropM under the road. A
    //                   fill at the batter (RoadMesh.BATTER, 1:1.5) falls 6.7 m in 10, and the downhill edge of a
    //                   mountain road stands on one for kilometres: 7 m takes only the banks that fall more steeply
    //                   than a plain fill. The measure of a stretch
    //   hairpinDropM    the drop a hairpin's row needs behind it, by the same measure (reachM past the verge): less
    //                   than a stretch's, as the outside of a hairpin is where a rider runs wide. Its row still stands
    //                   only over the part of the arc that is an edge, never where the outside is level or the bank
    //   share           not every drop has them: a stretch is the whole run of stations next to each other that stand
    //                   at a drop, and a share of the stretches, drawn from the stretch's first station and its side,
    //                   have stones over all of it (a rule of the ride's own metres: the order the tiles arrive in
    //                   cannot change it). A stretch ends only where a station is no place for a stone at a drop
    //   minM            a row is at least this long: a shorter stretch gets none
    //   mouthM          metres a stone keeps from every side road's band: a junction's mouth is not an edge to guard
    //   worksM          metres a row keeps from the first and the last thing of a roadworks site
    //   footM           the most the ground may fall under a stone's own foot, from its middle to its lowest corner:
    //                   on more its root (STONE_ROOT_M) could show, so that stone of the row is left out, and with
    //                   it a stone that would then stand alone
    //   hairpinShare    the share of the hairpins (WorldRoute.hairpins) that have a row round their outside, drawn
    //                   from the metre of the hairpin's apex: most of them, not all. The row is on the arc only, its
    //                   stones STONE_GAP_M apart along the outer edge itself, over the part of the arc that is a drop
    //                   (hairpinDropM), all of it or none, and every rule above holds for it. Along a hairpin's arc the
    //                   drop rule places nothing, on either side
    //   wallMaxM        a low retaining wall: its face drops less than this from the road's edge all along it. On
    //                   such a wall a row of stones may take the parapet's place (a higher wall keeps its parapet)
    //   wallShare       the share of the low walls under the ride's edge that have a row on their top, drawn from the
    //                   metre of the wall's first row and its side: a chosen wall has stones over all of it and no
    //                   parapet, or no stone at all (WorldEnvironment.wallStoned). Only a wall that holds the road up
    //                   (its face drops wallLowM or more from the edge all along) and meets no structure
    static get STONE_RULE() { return { dropM: 7, hairpinDropM: 4, reachM: 10, share: 0.6, minM: 7.5, mouthM: 8, worksM: 5, footM: 0.6, hairpinShare: 0.75, wallMaxM: 4, wallShare: 0.6, wallLowM: 0.3 }; }
    // Tufts: the dry tussock grass and the low green clumps the photos show right beside the roads, on the strip the
    // trees and boulders leave open. TUFT_TRIES places a side for each point of the ride, a TUFT_SHARE of them taken, out to TUFT_REACH_M past the verge,
    // 4 or 6 triangles each (the window is within 1 000 triangles of its budget where the land is densest), at most TUFT_CAP in a window and TUFTS_PER_TILE in a tile, nearest the bike first
    // (500 at 3 and 4 triangles until a tuft was 4 and 6: 240 cost about 550 less, and pay for the near edge
    // furniture; a tuft is a few pixels from 150 m)
    static get TUFT_CAP() { return 240; }
    // How far from the bike a tuft is drawn: a tuft of 0.7 m is a few pixels at 400 m. Past it the cap went to the far
    // tiles' tufts where the ride had few near (a leg's last 400 m), 2 km off, and a tile let go of took them at once
    // (world-pops: 197 in view on leg 1's end)
    static get TUFT_DRAW_M() { return 400; }
    static get TUFTS_PER_TILE() { return 250; }
    static get TUFT_REACH_M() { return 7; }
    static get TUFT_TRIES() { return 6; }
    static get TUFT_SHARE() { return 0.5; }
    static get TUFT_SINK_M() { return 0.05; }
    // How far the ground read with no road in mind may stand over a tuft's own: past it the place is another strand's
    static get TUFT_UNDER_M() { return 0.3; }
    // The chance of a second tree in a wood's cell. (No tile stops at a number of trees: one that stopped at 350 left the
    // last rows of a full wood bare, a straight edge across the hillside)
    static get YOUNG_TREES() { return 0.45; }
    // Metres of open ground a tree keeps from the road, the bench and any other road
    static get ROAD_CLEAR_M() { return 6; }
    // Metres past the edge of every road band (its drawn width and the verge, RoadClearance) that the plan footprint
    // of each kind keeps clear: a tree's crown or a boulder, a house, a marker stone, a tuft, a landmark
    static get CLEAR_M() { return { tree: 2, boulder: 2, house: 0, stone: 0.15, tuft: 0.2, landmark: 3 }; }
    static get BUILDING_REACH_M() { return 450; }
    // Past it the houses go on at their far level out to HOUSE_OUT_M, up to HOUSE_OUT_TRIANGLES of them, those in view
    // first, then the nearest. A house is about 14 px high at 450 m, and a village came in house by house on the way to
    // it; at 1 200 m one is 5 px high. Their triangles are on top of the houses' and the trees' shares (out of the 3%
    // WINDOW_TRIANGLES keeps under LEG_BUDGET): out of the shares they took 27 to 52 trees from two stations
    static get HOUSE_OUT_M() { return 1200; }
    static get HOUSE_OUT_TRIANGLES() { return 8000; }
    // The most houses drawn at their far level (houseLevels), and how near a house must be to be drawn at its near level
    static get HOUSE_FAR_CAP() { return 400; }
    static get HOUSE_NEAR_M() { return 300; }
    // Scale a modelled house is drawn at, at most and at least (the models are about 16 m by 11 m)
    static get HOUSE_SCALE_MAX() { return 1.2; }
    static get HOUSE_SCALE_MIN() { return 0.45; }
    // The same for a shed (the models are about 6 m by 5 m): a footprint too small for a house and too small for a shed
    // at SHED_SCALE_MIN is a hut of its own size
    static get SHED_SCALE_MAX() { return 1.4; }
    static get SHED_SCALE_MIN() { return 0.6; }
    // How a building meets the land (Scenery.seat): its floor (the model's y 0, its door sill) stands FLOOR_SINK_M under
    // the highest land under its walls, so no door is sunk, and a footing of stone runs from FOOTING_UNDER_M under the
    // lowest land up FOOTING_OVER_M into the walls, so no corner floats. A model's walls are its plinth (Scenery.wallsOf),
    // or its plan box FOOTING_INSET_M in from every side (the eaves stand out past the walls)
    static get FLOOR_SINK_M() { return 0.1; }
    static get FOOTING_UNDER_M() { return 0.3; }
    static get FOOTING_OVER_M() { return 0.3; }
    static get FOOTING_INSET_M() { return 0.8; }
    // How far a modelled house's or a hut's footing reaches up past the foot of its own walls (Scenery.footTop): a lap that
    // leaves no gap and next to no band that both draw
    static get FOOTING_LAP_M() { return 0.02; }
    // The most the land may rise under a house's walls: a storey and a plinth of footing, as an alpine house shows on its
    // downhill side. More is a plot the drawn land does not hold (a road's cut or fill: bench.mjs builds them at 1:1.5), where
    // the house would stand on a stone tower or sink to its eaves, so it is left out
    static get FOOTING_MAX_M() { return 4.5; }
    // The room round a house's walls in which no land may stand over its plinth (tools/world/bench.mjs cuts its pad to
    // the same; tests/unit/house-footing.test.js)
    static get HOUSE_RING_M() { return 1.5; }
    // Metres a landmark may be moved along the ride from the s it was snapped to, and out from the road, to find dry
    // land clear of every road
    static get LANDMARK_ALONG_M() { return 150; }
    static get LANDMARK_OUT_M() { return 80; }
    // The most the land may rise under a landmark's walls where a flatter place is near: its front faces the ride,
    // and on more the front would stand on a storey of footing
    static get LANDMARK_RISE_M() { return 1.5; }

    // Integer hash of a cell, 0 to 1
    static hash(ix, iz, salt) {
        let h = Math.imul(ix, 73856093) ^ Math.imul(iz, 19349663) ^ Math.imul(salt, 83492791);
        h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
        return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
    }

    // The shapes and houses of the modelled assets, or null when they cannot be had.
    // loadModel: SceneAssets.loadModel (a path to a promise of {meshes, places})
    // `breathe`: a promise of the next frame, for a load beside the menu
    static async loadModels(loadModel, breathe = null, stage = null) {
        try {
            const region = Scenery.regionOf(stage);
            const recent = Scenery.MODERN.towns.some(t => t.stages.includes(stage));
            const [alpine, bush, houses, shrubs, valley, modern] = await Promise.all([
                loadModel('assets/trees/alpine.glb'), loadModel('assets/trees/bush.glb'), loadModel('assets/village/houses.glb'),
                loadModel('assets/trees/shrubs.glb').catch(error => { console.warn(`world scenery: shrubs unavailable (${error.message}); using the legs' bushes`); return null; }),
                region ? loadModel(region.file).catch(error => { console.warn(`world scenery: ${region.file} unavailable (${error.message}); using the common houses`); return null; }) : null,
                recent ? loadModel(Scenery.MODERN.file).catch(error => { console.warn(`world scenery: ${Scenery.MODERN.file} unavailable (${error.message}); using the common houses`); return null; }) : null
            ]);
            // A world draws the shapes in its own palette and light (js/world/vegetation.js); the legs keep the files' colours
            // and materials: a house draws with world copies of them, which take the haze (LandShade.adopt)
            const trees = [];
            for (const species of Scenery.SPECIES) {
                const lods = {};
                for (const level of Scenery.TREE_LEVELS) {
                    const parts = alpine.meshes.get(`${species.node}_${level}`);
                    if (parts) lods[level] = Vegetation.shape(parts, species.kind, species.palette, Scenery.levelShade(species, level));
                }
                if (!lods.mid) continue;
                trees.push({ kind: species.kind, name: species.name, node: species.node, share: species.share, high: species.high, parts: lods.mid, lods });
            }
            const before = trees.length;
            for (const species of shrubs ? Scenery.SHRUBS : []) {
                const lods = {};
                for (const level of Scenery.TREE_LEVELS) {
                    const parts = shrubs.meshes.get(`${species.node}_${level}`);
                    if (parts) lods[level] = Vegetation.shape(parts, species.kind, species.palette, Scenery.levelShade(species, level));
                }
                if (!lods.mid) continue;
                trees.push({ kind: species.kind, name: species.name, node: species.node, share: species.share, high: species.high, parts: lods.mid, lods });
            }
            if (trees.length === before) for (const name of ['bush_round', 'bush_low']) if (bush.meshes.get(name)) trees.push({ kind: 'bush', name, parts: Vegetation.shape(bush.meshes.get(name), 'bush') });
            const read = (prefix, file = houses) => [...file.meshes.keys()].filter(name => name.startsWith(prefix) && !name.includes(':')).sort().map(name => ({ name, parts: LandShade.adopt(file.meshes.get(name), { building: true }), wallBox: Scenery.wallBoxOf(file.places, name) }));
            // (the models are made anew for each leg, and so is their atlas: on a session's second leg the first one's
            // charts filled it, and the far houses had no windows)
            Scenery.clearFarAtlas();
            Scenery.farTexel = modern ? Scenery.FAR_ATLAS.townTexel : null;
            const homes = read('house_');
            // The sheds: a mapped building too small for a house (a hay store, a garage) is one of them where it fits
            const sheds = read('shed_');
            const locals = valley ? read('house_', valley) : [];
            const news = modern ? read('house_', modern) : [];
            if (!trees.length || !homes.length) return null;
            // The faces' surface maps (Scenery.SURFACE), when they can be had: without them a house keeps its colours
            const surfaces = await Scenery.loadSurfaces(typeof SceneAssets !== 'undefined' ? SceneAssets.loadImage : null);
            // (the footings take the stone's: Scenery.footingMaterial)
            Scenery.surfaceMaps = surfaces;
            for (const home of [...homes, ...sheds, ...locals, ...news]) home.parts = Scenery.dress(home.parts, surfaces);
            // (each model's far level made now, at the load: 20 to 60 ms each, a hitch in the ride when first asked for)
            Scenery.farPacking = true;
            try {
                for (const home of [...homes, ...sheds, ...locals, ...news]) { Scenery.houseLevels(home); if (breathe) await breathe(); }
            } finally {
                Scenery.farPacking = false;
            }
            Scenery.packFarCharts();
            return { trees, houses: homes, sheds, local: locals.length ? { region, houses: new Map(locals.map(h => [h.name, h])) } : null, modern: news.length ? { stage, houses: new Map(news.map(h => [h.name, h])) } : null };
        } catch (error) {
            console.warn(`world scenery: modelled assets unavailable (${error.message}); using plain shapes`);
            return null;
        }
    }

    constructor(ground, data, models = null) {
        this.ground = ground;
        this.data = data;
        this.models = models;
        this.perTile = new Map();
        // The trees drawn (Scenery.rankTrees) and their triangles, which `triangles` includes
        this.treeCount = 0;
        this.treeTriangles = 0;
        this.houseInstances = 0;
        this.houseTriangles = 0;
        this.triangles = 0;
        this.fallback = null;
        // The road bands everything here keeps clear of (null for a ground with no route: nothing to keep clear of)
        this.roads = ground && ground.route && ground.route.points ? new RoadClearance(ground.route, data) : null;
        // Every tree of the window, at the level Scenery.rankTrees chose: an instanced mesh for each part of each
        // shape at each level, over all the tiles (WorldEnvironment puts the group under its scenery)
        this.forest = new THREE.Group();
        // The window's boulders, one instanced mesh for each shape over every tile (Scenery.rankCaps): one for each
        // tile with any put the window over its meshes' margin once the cap was shared over the window
        this.boulderGroup = new THREE.Group();
        this.boulderGroup.name = 'world-boulders';
        // and its houses: one instanced mesh for each part of each model over every tile, and one mesh of their footings
        this.houseGroup = new THREE.Group();
        this.houseGroup.name = 'world-houses';
        this.forest.name = 'world-forest';
        this.forestMeshes = new Map();
        // The share of the window's trees drawn and the most drawn at the near level (the quality level: Game.thinTrees)
        this.treeShare = 1;
        this.treeNear = Scenery.TREE_NEAR_CAP;
        this.treesDirty = false;
        this.treeLevelCounts = { near: 0, mid: 0, far: 0 };
    }

    // Whether a thing of plan radius `radius` at (x, z) keeps `margin` clear of every road band
    clearOfRoad(x, z, radius, margin = 0) {
        return !this.roads || this.roads.clearOfRoad(x, z, radius, margin);
    }

    // The radius in plan of a set of parts about its origin, whichever way it is turned (measured once)
    static planRadius(shape) {
        if (shape.planRadius === undefined) {
            let x = 0, z = 0;
            // (every level: the near level's branches reach a little past the mid level's skirts)
            for (const part of Object.values(Scenery.levelsOf(shape)).flat()) {
                part.geometry.computeBoundingBox();
                const box = part.geometry.boundingBox;
                x = Math.max(x, Math.abs(box.min.x), Math.abs(box.max.x));
                z = Math.max(z, Math.abs(box.min.z), Math.abs(box.max.z));
            }
            shape.planRadius = Math.hypot(x, z);
        }
        return shape.planRadius;
    }

    // Plain shapes for when no model is loaded: a cone, a ball on a trunk's height, a low blob
    plain() {
        if (!this.fallback) {
            const material = (hex) => new THREE.MeshLambertMaterial({ color: hex, flatShading: true });
            const cone = new THREE.ConeGeometry(2.2, 9, 6); cone.translate(0, 4.5, 0);
            const ball = new THREE.IcosahedronGeometry(3, 0); ball.translate(0, 5.5, 0);
            const blob = new THREE.IcosahedronGeometry(1, 0); blob.translate(0, 0.6, 0);
            const wall = new THREE.BoxGeometry(1, 1, 1); wall.translate(0, 0.5, 0);
            this.fallback = {
                trees: [
                    { kind: 'conifer', name: 'plain_conifer', parts: [{ geometry: cone, material: Vegetation.plainMaterial('conifer') }] },
                    { kind: 'broadleaf', name: 'plain_broadleaf', parts: [{ geometry: ball, material: Vegetation.plainMaterial('broadleaf') }] },
                    { kind: 'bush', name: 'plain_bush', parts: [{ geometry: blob, material: Vegetation.plainMaterial('bush') }] }
                ],
                houses: [{ name: 'plain_hut', parts: Scenery.hutParts(), plain: true }],
                // A big mapped wall (buildings.mjs KIND.wall) is a block of stone, not a house
                walls: [{ name: 'plain_wall', parts: [{ geometry: wall, material: material(0x8f8a80) }], plain: true }]
            };
        }
        return this.fallback;
    }

    set() { return this.models || this.plain(); }

    shapesOf(kind) { return this.set().trees.filter(s => s.kind === kind); }

    // A shape's parts at each level (Scenery.TREE_LEVELS); a shape made at one level only (a bush, a plain shape) is
    // the same at all three
    // The box of a shape's mid level (its outline at every level: tests/unit/scenery-levels.test.js), measured once
    static boxOf(shape) {
        if (!shape.box) {
            shape.box = new THREE.Box3();
            for (const part of Scenery.levelsOf(shape).mid) {
                if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
                shape.box.union(part.geometry.boundingBox);
            }
        }
        return shape.box;
    }

    static levelsOf(shape) {
        const lods = shape.lods || {};
        return { near: lods.near || shape.parts, mid: lods.mid || shape.parts, far: lods.far || lods.mid || shape.parts };
    }

    // One of a kind's shapes by `at` (0 to 1), each taking its share (`high` over LARCH_FROM_M), equal shares where a
    // shape has none
    static pickShape(shapes, at, y) {
        const weights = shapes.map(s => (y > Scenery.LARCH_FROM_M && s.high !== undefined ? s.high : s.share) ?? 1);
        const total = weights.reduce((a, b) => a + b, 0);
        let sum = 0;
        for (let n = 0; n < shapes.length; n++) {
            sum += weights[n] / total;
            if (at < sum) return shapes[n];
        }
        return shapes[shapes.length - 1];
    }

    // Whether the land drawn round (x, z) shows water: a node of the 8 m cell under it, or of the cells beside it, is a
    // water node or takes its colour from a water cover cell. TerrainMesh.colours colours every other node from the
    // cover and blends the nodes between, so water shows up to two nodes from where it is mapped; a point no such node
    // reaches is drawn as land. Dry where the tile is not resident (nothing is drawn there).
    wetAt(x, z) {
        const data = this.data;
        if (!data || !data.tile) return false;
        const m = WorldData.TILE_M, cell = WorldData.CELL_M, n = WorldData.TILE_N;
        const i0 = Math.floor(x / cell), j0 = Math.floor(z / cell);
        const water = WorldData.ZONE.water, terrain = WorldData.ZONE.terrain;
        for (let j = j0 - 1; j <= j0 + 2; j++) {
            for (let i = i0 - 1; i <= i0 + 2; i++) {
                const nx = i * cell, nz = j * cell;
                const tx = Math.floor(nx / m), tz = Math.floor(nz / m);
                const key = `${tx},${tz}`;
                const tile = data.tile(key);
                if (!tile) continue;
                const a = Math.round((nx - tx * m) / cell), b = Math.round((nz - tz * m) / cell);
                const zone = tile.zones[b * n + a];
                if (zone === water) return true;
                if (zone !== terrain) continue;
                const cover = data.cover ? data.cover(key) : null;
                if (!cover) continue;
                const ci = Math.min(WorldData.COVER_N - 1, Math.floor((a * cell) / (m / WorldData.COVER_N)));
                const cj = Math.min(WorldData.COVER_N - 1, Math.floor((b * cell) / (m / WorldData.COVER_N)));
                if (cover[cj * WorldData.COVER_N + ci] === Scenery.COVER_WATER) return true;
            }
        }
        return false;
    }

    // A big mapped wall (tools/world/buildings.mjs KIND.wall)
    static get KIND_WALL() { return 4; }

    // The cover class of standing water (tools/world/landcover.mjs COVER.water)
    static get COVER_WATER() { return 7; }

    // Points over a rectangle (centre x, z; `along` metres along `heading`, `across` square to it) every `step` metres
    // at most, its corners and edges included
    static rectPoints(x, z, heading, along, across, step = 2) {
        const fx = Math.sin(heading), fz = Math.cos(heading), lx = Math.cos(heading), lz = -Math.sin(heading);
        const na = Math.max(1, Math.ceil(along / step)), nc = Math.max(1, Math.ceil(across / step));
        const out = [];
        for (let a = 0; a <= na; a++) {
            for (let c = 0; c <= nc; c++) {
                const p = (a / na - 0.5) * along, q = (c / nc - 0.5) * across;
                out.push([x + p * fx + q * lx, z + p * fz + q * lz]);
            }
        }
        return out;
    }

    // Whether any of a rectangle stands on drawn water (wetAt), `margin` metres round it included
    wetUnder(x, z, heading, along, across, margin = 0) {
        for (const [px, pz] of Scenery.rectPoints(x, z, heading, along + 2 * margin, across + 2 * margin)) if (this.wetAt(px, pz)) return true;
        return false;
    }

    // The points of a rectangle where the drawn land under it can be at its lowest or highest: the land is flat on each
    // triangle of the 8 m grid (TerrainMesh: each cell split where its u + v is 1), so they are the rectangle's corners,
    // the grid's nodes inside it and where its edges cross the grid's lines (x, z and x + z a whole number of cells).
    // (Read every 2 m, a hut's door stood up to 0.2 m in the land between two readings; every metre, the Tremola's
    // houses took a tenth longer to seat, and the footing's suite ran past its hook's time)
    static seatPoints(x, z, heading, along, across) {
        const C = WorldData.CELL_M;
        const corners = Scenery.rectCorners(x, z, heading, along, across);
        const out = corners.map(p => p.slice());
        const fx = Math.sin(heading), fz = Math.cos(heading), lx = Math.cos(heading), lz = -Math.sin(heading);
        const inside = (px, pz) => {
            const dx = px - x, dz = pz - z;
            return Math.abs(dx * fx + dz * fz) <= along / 2 + 1e-6 && Math.abs(dx * lx + dz * lz) <= across / 2 + 1e-6;
        };
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (const [px, pz] of corners) { x0 = Math.min(x0, px); x1 = Math.max(x1, px); z0 = Math.min(z0, pz); z1 = Math.max(z1, pz); }
        for (let i = Math.ceil(x0 / C); i * C <= x1; i++) for (let j = Math.ceil(z0 / C); j * C <= z1; j++) if (inside(i * C, j * C)) out.push([i * C, j * C]);
        for (let k = 0; k < 4; k++) {
            const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
            // (each family of grid lines as a value along the edge that is a whole number of cells on a line)
            for (const f of [(px, pz) => px, (px, pz) => pz, (px, pz) => px + pz]) {
                const va = f(ax, az) / C, vb = f(bx, bz) / C;
                if (Math.abs(vb - va) < 1e-9) continue;
                for (let n = Math.ceil(Math.min(va, vb)); n <= Math.floor(Math.max(va, vb)); n++) {
                    const t = (n - va) / (vb - va);
                    out.push([ax + (bx - ax) * t, az + (bz - az) * t]);
                }
            }
        }
        return out;
    }

    // The four corners of a rectangle (centre x, z; `along` metres along `heading`, `across` square to it), in order
    static rectCorners(x, z, heading, along, across) {
        const fx = Math.sin(heading), fz = Math.cos(heading), lx = Math.cos(heading), lz = -Math.sin(heading);
        return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, c]) => [x + (a * along / 2) * fx + (c * across / 2) * lx, z + (a * along / 2) * fz + (c * across / 2) * lz]);
    }

    // The lowest and highest drawn land under a rectangle (Scenery.seatPoints, and every 4 m): {low, high}, or null
    // where a tile under it is not resident
    seat(x, z, heading, along, across) {
        return WorldStreamer.drain(this.seatSteps(x, z, heading, along, across));
    }

    // The same in steps
    *seatSteps(x, z, heading, along, across, spacing = 4) {
        let low = Infinity, high = -Infinity, read = 0;
        // (and every 4 m, for the land cut to a road's walls and a dam's top, which are not on the grid)
        // (and every half metre where a way to a building passes: its bed is narrower than the land's own cells)
        const ways = this.ground.access ? this.ground.access.near(x, z, Math.hypot(along, across) / 2 + WorldAccess.VERGE_M, []) : [];
        for (const [px, pz] of [...Scenery.seatPoints(x, z, heading, along, across), ...Scenery.rectPoints(x, z, heading, along, across, ways.length ? 0.5 : 4),
            ...(spacing < 4 && !ways.length ? Scenery.rectPoints(x, z, heading, along, across, spacing) : [])]) {
            if (++read % 60 === 0) yield;
            const y = this.ground.tileHeight(px, pz);
            if (y === null || !Number.isFinite(y)) return null;
            low = Math.min(low, y);
            high = Math.max(high, y);
        }
        return { low, high };
    }

    // The footings of a set of buildings as one mesh in the world's own metres, so the dry-stone courses of the
    // retaining walls (RoadMesh.stoneMaterial, drawn from the world position) lie on them at their true size.
    // `boxes`: [{rect, bottom, top}] from Scenery.footing. Each footing is kept in userData.footings for the checks.
    // `fade`: each footing's share in its run of vertices (userData.runs), as its house's (Scenery.FADE_S)
    static footingMesh(boxes, name, fade = false) {
        const out = { positions: [], shades: [], kinds: [], turns: [] };
        const stone = [0.6, 0.58, 0.54];
        // Each footing a run of the vertices, its box and then its door's faces (Scenery.doorFaces: `door` at `doorLevel`)
        const runs = [];
        for (const f of boxes) {
            const first = out.positions.length / 3;
            RoadMesh.box(out, f.rect.x, (f.bottom + f.top) / 2, f.rect.z, f.rect.across, f.top - f.bottom, f.rect.along, f.rect.heading, stone);
            const box = out.positions.length / 3 - first;
            for (let i = 0; i < box; i++) { out.kinds.push(Scenery.SURFACE.stone.tile); out.turns.push(0); }
            if (f.door) Scenery.doorFaces(out, f.door, Scenery.faces(f.rect)[f.door.face], f.doorLevel || 'near');
            if (f.steps && f.steps.flight) Scenery.stepsFaces(out, f.steps, f.doorLevel || 'near');
            if (f.ramp && f.ramp.ramp) Scenery.rampFaces(out, f.ramp);
            if (f.wagonSteps && f.wagonSteps.flight) Scenery.stepsFaces(out, f.wagonSteps, f.doorLevel || 'near');
            runs.push({ first, count: out.positions.length / 3 - first, box });
        }
        const geometry = RoadMesh.geometry(out.positions, out.shades);
        // Damp and soil darken a footing toward its foot, so where the land meets it on the downhill side the stone is
        // dark (FOOTING_DAMP of its colour at the foot, its own colour FOOTING_DAMP_M up: a crisp foot on the grass read
        // as a box set down on the slope, the critics' finding); a door's foot less so (its step is dressed stone)
        const pos = geometry.attributes.position, col = geometry.attributes.color;
        boxes.forEach((f, k) => {
            const r = runs[k];
            for (let i = r.first; i < r.first + r.count; i++) {
                const t = Math.min(1, Math.max(0, (pos.getY(i) - f.bottom) / Scenery.FOOTING_DAMP_M));
                const damp = i < r.first + r.box ? Scenery.FOOTING_DAMP : 1 - (1 - Scenery.FOOTING_DAMP) / 2;
                const shade = damp + (1 - damp) * t;
                col.setXYZ(i, col.getX(i) * shade, col.getY(i) * shade, col.getZ(i) * shade);
            }
        });
        if (fade && Scenery.surfaceMaps) {
            Scenery.surfaceUv(geometry, Scenery.SURFACE.stone.period);
            // (a panel's ribs run across: their grain turned)
            const uv = geometry.attributes.uv;
            out.turns.forEach((t, i) => { if (t) uv.setXY(i, uv.getY(i), -uv.getX(i)); });
            geometry.setAttribute('surfaceKind', new THREE.BufferAttribute(Float32Array.from(out.kinds), 1));
        }
        if (fade) geometry.setAttribute('fadeCut', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
        const mesh = new THREE.Mesh(geometry, fade ? Scenery.footingMaterial() : RoadMesh.stoneMaterial());
        if (fade) {
            mesh.customDepthMaterial = Scenery.fadeDepth(mesh.material);
            mesh.userData.runs = runs;
        }
        mesh.name = name;
        mesh.receiveShadow = true;
        mesh.userData.world = 'scenery';
        mesh.userData.footings = boxes.map(f => ({ rect: { ...f.rect }, bottom: f.bottom, top: f.top }));
        // (and each door drawn, for the checks: tests/unit/house-doors.test.js)
        mesh.userData.doors = boxes.filter(f => f.door).map(f => ({ ...f.door, rect: { ...f.rect }, level: f.doorLevel || 'near' }));
        mesh.userData.steps = boxes.filter(f => f.steps && f.steps.flight).map(f => ({ ...f.steps, level: f.doorLevel || 'near' }));
        mesh.userData.ramps = boxes.filter(f => f.ramp && f.ramp.ramp).map(f => ({ ...f.ramp }));
        return mesh;
    }

    // The far levels of a list of houses (houseLevels) in one mesh, each moved to its place: one draw and no instance
    // for all of them, as a village holds a few hundred (the window's budget counts 1 400 instances). Each house is a run
    // of the mesh's vertices whose share is its `fadeCut` (userData.runs: house to {first, count}); `farHouses` lists
    // where each stands
    static farHousesMesh(list) {
        // (a phone's half atlas made again once, after the models' charts went in at the load)
        Scenery.farAtlas();
        Scenery.packFarCharts();
        Scenery.setFarAtlasSize();
        const positions = [], colours = [], places = [], runs = new Map();
        const v = new THREE.Vector3();
        for (const c of list) {
            const [part] = Scenery.houseLevels(c.home).far;
            const pos = part.geometry.attributes.position, col = part.geometry.attributes.color, uv = part.geometry.attributes.uv;
            runs.set(c, { first: positions.length / 3, count: pos.count });
            for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i).applyMatrix4(c.matrix);
                positions.push(v.x, v.y, v.z);
                colours.push(col.getX(i), col.getY(i), col.getZ(i));
                places.push(uv.getX(i), uv.getY(i));
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        // (each house's place in the far atlas: Scenery.farAtlas)
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(places, 2));
        geometry.setAttribute('fadeCut', new THREE.BufferAttribute(new Float32Array(positions.length / 3), 1));
        // (the colours are linear, as the whole houses' are: decoded again as sRGB, Graphics.fixColorSpaces, the far
        // houses were drawn at 0.1 to 0.5 of their models' luminance, flat dark blocks among the whole houses)
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        const mesh = new THREE.Mesh(geometry, Scenery.farHouseMaterial());
        mesh.customDepthMaterial = Scenery.fadeDepth(mesh.material);
        mesh.name = 'houses:far';
        mesh.frustumCulled = false;
        mesh.userData.world = 'scenery';
        mesh.userData.runs = runs;
        // (and each house's own placement and its far level's box in the model's plan, for a check that reads each house
        // as a thing of its own: tests/helpers/world-clearance.js)
        mesh.userData.farHouses = list.map(c => {
            const [part] = Scenery.houseLevels(c.home).far;
            if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
            return { x: c.matrix.elements[12], y: c.matrix.elements[13], z: c.matrix.elements[14], matrix: c.matrix, box: part.geometry.boundingBox, ...runs.get(c) };
        });
        return mesh;
    }

    // The far houses' one material: their charts in the far atlas (Scenery.farAtlas) times the colours in their
    // vertices, lit as the whole houses are (LandShade.building), the haze, the fade by vertex (fadeCut). One material
    // and one texture for every far house: the far houses' mesh is one draw
    static farHouseMaterial() {
        if (!Scenery.farHouseShade) {
            const material = new THREE.MeshStandardMaterial({ name: 'house-far', vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0, map: Scenery.farAtlas().texture });
            material.userData.fadeAttribute = true;
            Scenery.farHouseShade = Scenery.fadeable(typeof LandShade !== 'undefined' ? LandShade.building(LandShade.haze(material)) : material);
        }
        return Scenery.farHouseShade;
    }

    // How dark a footing is at its foot, and how far up it is its own colour (Scenery.footingMesh)
    static get FOOTING_DAMP() { return 0.55; }
    static get FOOTING_DAMP_M() { return 1.6; }
    static get FOOTING_TONE() { return 0.6; }

    // The stone of a house's footing: the houses' own rubble (the stone of their surface maps, Scenery.SURFACE) where
    // the maps are loaded, else the walls' stone (RoadMesh.stoneMaterial), its own copy; it fades with its house. (The
    // walls' dressed courses read as a grid of tiles under a house: the critics' finding)
    // Its box runs FOOTING_OVER_M up into the walls, in the plane of a hut's timber and 5 cm behind a house's plinth,
    // so it is drawn pushed back in the depth (FOOTING_OFFSET units) and the building's own faces win there at any
    // distance. (Pulled forward, -4, its rubble showed through a shed's walls by the road: the owner's screenshot,
    // 2026-12-05; tests/unit/house-coplanar.test.js)
    static get FOOTING_OFFSET() { return 4; }
    static footingMaterial() {
        const maps = Scenery.surfaceMaps;
        if (!Scenery.footingStone && maps) {
            const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: Scenery.FOOTING_OFFSET, map: maps.colour, normalMap: maps.normal, roughnessMap: maps.orm, aoMap: maps.orm, roughness: 1, metalness: 0 });
            material.name = 'footing';
            // (the footing's vertex colours are the walls' pale stone, which the rubble map over them showed as foam or
            // snow: FOOTING_TONE brings it to the plinth's grey)
            material.color.setScalar(Scenery.SURFACE_LIFT * Scenery.FOOTING_TONE);
            material.normalScale.set(Scenery.SURFACE_BUMP, Scenery.SURFACE_BUMP);
            material.userData.fadeAttribute = true;
            Scenery.footingStone = Scenery.fadeable(Scenery.atlasMaterial(LandShade.building(LandShade.haze(material))));
        }
        if (!Scenery.footingStone) {
            const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: Scenery.FOOTING_OFFSET });
            material.userData.fadeAttribute = true;
            Scenery.footingStone = Scenery.fadeable(LandShade.patch(material, { stone: true }));
        }
        return Scenery.footingStone;
    }

    // The doors' colours (linear, before the material's FOOTING_TONE and the timber map): weathered larch going silver,
    // dark stained timber, and the muted paints of a valley's doors (a dark green, an oxblood, a grey blue); a garage's
    // panel also a painted steel's grey. The stone of the jambs and lintel is a paler granite than the footing's rubble,
    // the iron of the straps and bars near black, the dark of an opening behind a board
    static get DOOR_TONES() {
        return {
            cellar: [[0.4, 0.35, 0.3], [0.32, 0.25, 0.19], [0.25, 0.3, 0.25], [0.36, 0.23, 0.19], [0.44, 0.42, 0.38]],
            garage: [[0.39, 0.34, 0.29], [0.31, 0.24, 0.18], [0.25, 0.3, 0.25], [0.36, 0.23, 0.19], [0.35, 0.38, 0.4], [0.44, 0.45, 0.45]],
            ramp: [0.4, 0.37, 0.31], stone: [0.52, 0.53, 0.53], iron: [0.09, 0.085, 0.08], dark: [0.05, 0.045, 0.04]
        };
    }

    // The colour of a door's leaves (Scenery.DOOR_TONES by its kind and `tone`)
    static doorTone(door) {
        const list = Scenery.DOOR_TONES[door.kind];
        return list[door.tone % list.length];
    }

    // A door's faces (Scenery.doorOf) on face `f` of its footing (Scenery.faces) into `out` {positions, shades, kinds,
    // turns}, at level `level` ('near' or 'far'): each vertex's surface (Scenery.SURFACE: timber for a leaf's boards,
    // stone for the frame) in `kinds`, and in `turns` whether its grain runs across (a panel's ribs). A face no one can
    // see (against the footing) is not drawn. Near: a stone step to the lowest land, two jambs and a lintel standing
    // out of the footing, the leaves of boards (each its own tone) over a dark opening, a cellar door's two iron straps,
    // and the window's stone frame and bars. Far: the frame and the leaf as two flat faces
    static doorFaces(out, door, f, level = 'near') {
        const S = Scenery.SURFACE, T = Scenery.DOOR_TONES;
        const p = (u, y, d) => [f.cx + f.ux * u + f.nx * d, y, f.cz + f.uz * u + f.nz * d];
        const face = (a, b, c, d, normal, colour, kind, turn = false) => {
            // (wound so the face's own normal is `normal`: computeVertexNormals reads the winding)
            const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
            const quad = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
            for (const q of quad) {
                out.positions.push(q[0], q[1], q[2]);
                out.shades.push(colour[0], colour[1], colour[2]);
                out.kinds.push(kind);
                out.turns.push(turn ? 1 : 0);
            }
        };
        const N = [f.nx, 0, f.nz], U = [f.ux, 0, f.uz];
        // A block from u0 to u1, y0 to y1, d0 to d1 out of the face, with the faces named in `sides`
        const slab = (u0, u1, y0, y1, d0, d1, colour, kind, sides = 'flrtb', turn = false) => {
            if (sides.includes('f')) face(p(u0, y0, d1), p(u1, y0, d1), p(u1, y1, d1), p(u0, y1, d1), N, colour, kind, turn);
            if (sides.includes('l')) face(p(u0, y0, d0), p(u0, y0, d1), p(u0, y1, d1), p(u0, y1, d0), [-U[0], 0, -U[2]], colour, kind, turn);
            if (sides.includes('r')) face(p(u1, y0, d0), p(u1, y0, d1), p(u1, y1, d1), p(u1, y1, d0), U, colour, kind, turn);
            if (sides.includes('t')) face(p(u0, y1, d0), p(u1, y1, d0), p(u1, y1, d1), p(u0, y1, d1), [0, 1, 0], colour, kind, turn);
            if (sides.includes('b')) face(p(u0, y0, d0), p(u1, y0, d0), p(u1, y0, d1), p(u0, y0, d1), [0, -1, 0], colour, kind, turn);
        };
        const tone = Scenery.doorTone(door);
        const w = door.width / 2, j = door.jamb, u = door.u;
        const y0 = door.sill, y1 = door.sill + door.height, y2 = y1 + door.lintel;
        if (level === 'far') {
            slab(u - w - j, u + w + j, y0, y2, 0, 0.06, T.stone, S.stone.tile, 'f');
            slab(u - w, u + w, y0, y1, 0, 0.08, tone, S.timber.tile, 'f');
            return;
        }
        const garage = door.kind === 'garage';
        // The step: stone from under the lowest land up to the sill, out in front of the jambs
        // (a garage's is a threshold flush with the drive, so a car runs in: no step, only its stone where the land falls)
        if (garage) slab(u - w - j, u + w + j, Math.min(door.step, door.sill) - 0.15, y0, 0, 0.12, T.stone, S.stone.tile, 'flrt');
        else slab(u - w - j, u + w + j, Math.min(door.step, door.sill) - 0.15, y0, 0, 0.3, T.stone, S.stone.tile, 'flrt');
        // The jambs and the lintel, standing out of the footing
        // (deep enough that the leaf, 0.045 out of the footing, reads set back in its frame with a shadow under the lintel)
        const jd = garage ? 0.2 : 0.17;
        // (the reveal's inner faces and the lintel's soffit in shade, so the leaf reads set back in a hole of the wall)
        const shadeOf = (c, k) => [c[0] * k, c[1] * k, c[2] * k], reveal = shadeOf(T.stone, 0.45);
        // Each jamb three dressed blocks of their own tone and height, and the lintel one block (a frame of one tone read as
        // a painted band, the critics' finding)
        const blockTone = (k, n) => shadeOf(T.stone, 0.86 + 0.24 * Scenery.hash(door.tone, k, 80 + n));
        for (const [a, b, out, inner, n] of [[u - w - j, u - w, 'fl', 'r', 0], [u + w, u + w + j, 'fr', 'l', 1]]) {
            const cut1 = y0 + (y1 - y0) * (0.3 + 0.1 * Scenery.hash(door.tone, n, 83)), cut2 = y0 + (y1 - y0) * (0.62 + 0.1 * Scenery.hash(door.tone, n, 84));
            [[y0, cut1], [cut1, cut2], [cut2, y1]].forEach(([c0, c1], k) => {
                slab(a, b, c0 + (k ? 0.008 : 0), c1, 0, jd, blockTone(k, n), S.stone.tile, out + (k ? 'b' : ''));
                slab(a, b, c0, c1, 0, jd, reveal, S.stone.tile, inner);
            });
        }
        slab(u - w - j - 0.06, u + w + j + 0.06, y1 + 0.008, y2, 0, jd + 0.02, blockTone(3, 2), S.stone.tile, 'flrtb');
        slab(u - w, u + w, y1 + 0.008, y2, 0, jd + 0.02, shadeOf(T.stone, 0.35), S.stone.tile, 'b');
        // The dark of the opening behind the leaves, and the leaves set back in the frame
        slab(u - w, u + w, y0, y1, 0, 0.01, T.dark, S.stone.tile, 'f');
        const shade = (k, n) => {
            const v = 0.9 + 0.2 * Scenery.hash(door.tone, k, 65 + n);
            return [tone[0] * v, tone[1] * v, tone[2] * v];
        };
        if (garage && door.style === 'panel') {
            // A sectional door of painted steel: four sections across it with dark joints between, and a handle
            const sections = 4, gap = 0.025;
            for (let k = 0; k < sections; k++) {
                const a = y0 + 0.03 + (y1 - y0 - 0.05) * k / sections, b = y0 + 0.03 + (y1 - y0 - 0.05) * (k + 1) / sections;
                slab(u - w + 0.02, u + w - 0.02, a + gap / 2, b - gap / 2, 0.01, 0.045, shade(k, 1), S.wall.tile, 'ftb');
            }
            slab(u - 0.12, u + 0.12, y0 + 0.3, y0 + 0.35, 0.045, 0.07, T.iron, S.stone.tile, 'ftb');
            return;
        }
        // Boards: a cellar door's five, a garage's two leaves of five
        const boards = garage ? 10 : 5;
        const gap = 0.012;
        for (let k = 0; k < boards; k++) {
            const a = u - w + (2 * w) * k / boards, b = u - w + (2 * w) * (k + 1) / boards;
            const mid = garage && k === boards / 2 - 1 ? 0.01 : 0;
            slab(a + gap / 2, b - gap / 2 - mid, y0 + 0.03, y1 - 0.015, 0.01, 0.045, shade(k, 0), S.timber.tile, 'flrt');
        }
        // A cellar door's strap hinges of iron, a garage leaf's handle
        if (!garage) {
            for (const y of [y0 + 0.3, y1 - 0.3]) slab(u - w + 0.03, u + w * 0.45, y - 0.025, y + 0.025, 0.045, 0.055, T.iron, S.stone.tile, 'frtb');
            // (and a thumb latch's plate on the far side)
            slab(u + w - 0.14, u + w - 0.08, y0 + 0.95, y0 + 1.12, 0.045, 0.06, T.iron, S.stone.tile, 'flrtb');
        } else slab(u - 0.12, u - 0.04, y0 + 1.0, y0 + 1.06, 0.045, 0.065, T.iron, S.stone.tile, 'ftb');
        // The window: a stone frame, the dark behind its bars, three bars of iron
        const win = door.window;
        if (win) {
            const a = win.u - win.width / 2, b = win.u + win.width / 2, lo = win.bottom, hi = win.bottom + win.height;
            slab(a - 0.1, b + 0.1, lo - 0.1, hi + 0.1, 0, 0.07, T.stone, S.stone.tile, 'flrtb');
            slab(a, b, lo, hi, 0, 0.075, T.dark, S.stone.tile, 'f');
            for (let k = 1; k <= 3; k++) {
                const x = a + (b - a) * k / 4;
                slab(x - 0.012, x + 0.012, lo, hi, 0.075, 0.1, T.iron, S.stone.tile, 'flr');
            }
        }
    }

    // Triangles of a door at a level (Scenery.doorFaces), counted once for each kind of door
    static doorTriangles(door, level = 'near') {
        const key = `${door.kind}:${door.style}:${door.window ? 1 : 0}:${level}`;
        const known = Scenery.doorCounts || (Scenery.doorCounts = new Map());
        if (!known.has(key)) {
            const out = { positions: [], shades: [], kinds: [], turns: [] };
            Scenery.doorFaces(out, door, { cx: 0, cz: 0, ux: 1, uz: 0, nx: 0, nz: 1, length: 10 }, level);
            known.set(key, out.positions.length / 9);
        }
        return known.get(key);
    }

    // Triangles of one footing (a box: 6 faces of 2)
    static get FOOTING_TRIANGLES() { return 12; }

    // A small building with no model to fit it (a hut, a garage, a store): walls of weathered timber under a pitched
    // slate roof, in a unit cube standing on y 0 (the walls to WALL_SHARE of its height, the ridge along z), drawn at
    // the footprint's size. The roof keeps inside the footprint, as a modelled house does.
    static get HUT_WALL_SHARE() { return 0.62; }
    static get HUT_FOOT_SHARE() { return 0.985; }

    // Its walls are upright boards, each its own shade of the weather, with a plank door in the front and paler feet; the
    // roof is in courses. All of it is colour in the vertices, so a hut has no face lying on another
    static hutParts() {
        if (!Scenery.hut) {
            const e = Scenery.HUT_WALL_SHARE, r = 1, BOARDS = 9, COURSES = 6;
            let seed = 7;
            const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
            const sheet = () => ({ position: [], color: [] });
            const quad = (s, points, colour, low = 1) => {
                for (const k of [0, 1, 2, 0, 2, 3]) {
                    s.position.push(...points[k]);
                    const c = k < 2 ? low : 1;
                    s.color.push(colour.r * c, colour.g * c, colour.b * c);
                }
            };
            const walls = sheet(), roof = sheet();
            const shade = (hex, by) => new THREE.Color(hex).multiplyScalar(1 - by / 2 + by * random());
            // (each side from its left as it is looked at: the front -z, the back, the left, the right)
            const q = 0.5, sides = [[[q, -q], [-q, -q]], [[-q, q], [q, q]], [[-q, -q], [-q, q]], [[q, q], [q, -q]]];
            sides.forEach(([a, b], side) => {
                const at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
                const top = t => (side < 2 ? e + (r - e) * (1 - Math.abs(2 * t - 1)) : e);
                for (let n = 0; n < BOARDS; n++) {
                    const cuts = [n / BOARDS, ...(side < 2 && n === (BOARDS - 1) / 2 ? [0.5] : []), (n + 1) / BOARDS];
                    const door = side === 0 && n >= 3 && n <= 5, wood = shade(0x6b5440, 0.5), leaf = shade(0x4a3527, 0.25);
                    for (let k = 0; k + 1 < cuts.length; k++) {
                        const [x0, z0] = at(cuts[k]), [x1, z1] = at(cuts[k + 1]), sill = door ? e * 0.8 : 0;
                        if (door) quad(walls, [[x0, 0, z0], [x1, 0, z1], [x1, sill, z1], [x0, sill, z0]], leaf, 0.8);
                        quad(walls, [[x0, sill, z0], [x1, sill, z1], [x1, top(cuts[k + 1]), z1], [x0, top(cuts[k]), z0]], wood, door ? 1 : 0.7);
                    }
                }
            });
            for (const s of [-1, 1]) {
                for (let n = 0; n < COURSES; n++) {
                    const p = t => [s * q * (1 - t), e + (r - e) * t], [x0, y0] = p(n / COURSES), [x1, y1] = p((n + 1) / COURSES);
                    const strip = [[x0, y0, -q * s], [x0, y0, q * s], [x1, y1, q * s], [x1, y1, -q * s]];
                    quad(roof, strip, shade(0x55565a, 0.3), 0.75);
                }
            }
            Scenery.hut = [walls, roof].map(s => {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.Float32BufferAttribute(s.position, 3));
                geometry.setAttribute('color', new THREE.Float32BufferAttribute(s.color, 3));
                geometry.userData.linearColors = true;
                geometry.computeVertexNormals();
                return { geometry, material: new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true, side: THREE.DoubleSide }) };
            });
        }
        return Scenery.hut;
    }

    // The height a hut is drawn at: the mapped height, but no taller than a hut of its width would be
    static hutHeight(b) {
        return Math.min(b.h || 6, 2.2 + 0.6 * Math.min(b.w, b.d));
    }

    // A house model's far level, made from the model in code (Scenery.farHouse: its walls, its roof slab with the
    // eaves and the verges, a block for each chimney, balcony or dormer, each face its chart in the far atlas), in one
    // part of 30 to 70 triangles where the model is about 4 000 in five. A house is drawn whole at
    // the near level only while the houses' share of the window has room for it (HOUSE_TRIANGLES, houseCap), which held
    // about 19 houses: in a village the next house in came in 40 to 80 m from the bike (world-pops, villages). Every house
    // within BUILDING_REACH_M is drawn, the far ones at this level, so none comes in near the bike for the room's sake.
    // Measured once for each model; a plain hut or wall is its own far level
    static houseLevels(home) {
        if (!home.farLevel) {
            // (one far level for each list of parts: its charts take room in the one far atlas once)
            const made = Scenery.farLevels || (Scenery.farLevels = new WeakMap());
            if (!made.has(home.parts)) made.set(home.parts, [home.plain ? Scenery.bakedPart(home.parts) : Scenery.farHouse(home.parts, Scenery.wallsOf(home))]);
            home.farLevel = made.get(home.parts);
            // (one model's charts at once, unless the load packs every model's together: Scenery.loadModels)
            if (!Scenery.farPacking) Scenery.packFarCharts();
        }
        return { near: home.parts, far: home.farLevel };
    }

    // A plain hut or wall block (Scenery.plain) as one part with its materials' colours in its vertices, its own far
    // level: drawn in the far houses' one mesh, a hut takes no instance. Drawn instanced at that level, a village's
    // huts took two instances each past the parts' cap (BUILDING_CAP), and the Tremola's window stood at 1 406
    // instances in node, over the 1 400 of LEG_BUDGET
    static bakedPart(parts) {
        const positions = [], colours = [];
        for (const part of parts) {
            const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
            const c = part.material && part.material.color ? part.material.color : new THREE.Color(1, 1, 1);
            const pos = g.attributes.position, own = g.attributes.color;
            for (let i = 0; i < pos.count; i++) {
                positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
                colours.push(c.r * (own ? own.getX(i) : 1), c.g * (own ? own.getY(i) : 1), c.b * (own ? own.getZ(i) : 1));
            }
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        // (the far atlas's white texel: its colours are its vertices')
        const white = Scenery.farAtlas().white;
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: positions.length / 3 * 2 }, (unused, i) => white[i % 2]), 2));
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        return { geometry, material: Scenery.farHouseMaterial() };
    }

    // The far level's rules (Scenery.farHouse): the roof slab's depth under its top (m); how far a piece of the model
    // may stand off the walls and the roof before it is a block of its own (a chimney, a balcony, a dormer), the grid
    // (m) such pieces are gathered on, the most blocks and the fewest cells of a block; how far in front of and behind
    // a face a piece of the model counts for its chart in the far atlas (Scenery.chartFace);
    // `tone`, the share of its albedo a far face is drawn at: the whole house's surface maps, its glass and the shadows
    // of its own eaves and balconies draw it darker in the sun than the mean of its colours, by about a fifth (in the
    // game's frame, tools/far-look.js: at 1 the far houses stood 22 to 27% lighter in the sun, at 0.85 4 to 9%, at 0.75
    // 5 to 9% darker; in the shade within 5% at each)
    static get FAR_HOUSE() { return { slab: 0.3, margin: 0.3, cell: 0.5, blocks: 3, blocksFlat: 8, fewest: 3, front: 0.5, back: 1.2, tone: 0.8 }; }

    // A house model's triangles: corners (9 a triangle), the normal (3, outward by the model's own normals), the area,
    // and the albedo (3, linear: the vertex colours times the material's, a surface material's lift taken back); and
    // for the far level's atlas (Scenery.chartFace) each corner's albedo (`cv`, 9) and, on a face with surface maps,
    // each corner's place on the map (`uv`, 6) and its atlas cell (`kind`; -1 for none)
    static houseFaces(parts) {
        const out = { p: [], n: [], c: [], area: [], cv: [], uv: [], kind: [] };
        const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), m = new THREE.Vector3();
        for (const part of parts) {
            const g = part.geometry, pos = g.attributes.position, colour = g.attributes.color, normal = g.attributes.normal, index = g.index;
            const surface = !!(part.material && part.material.userData.surface);
            const uv = surface ? g.attributes.uv : null, kinds = surface ? g.attributes.surfaceKind : null;
            // (a face with surface maps is its colour times its map's mean, which its material's colour lifts back:
            // the far level takes the same, so the fade from one level to the other shows no step in tone)
            const tint = part.material && part.material.color ? part.material.color.clone().multiplyScalar(surface ? 1 / Scenery.SURFACE_LIFT : 1) : new THREE.Color(1, 1, 1);
            const rgb = [tint.r, tint.g, tint.b];
            const count = (index ? index.count : pos.count) / 3;
            for (let t = 0; t < count; t++) {
                const k = [0, 1, 2].map(i => (index ? index.getX(t * 3 + i) : t * 3 + i));
                a.fromBufferAttribute(pos, k[0]);
                b.fromBufferAttribute(pos, k[1]);
                c.fromBufferAttribute(pos, k[2]);
                n.subVectors(b, a).cross(m.subVectors(c, a));
                const area = n.length() / 2;
                if (!(area > 1e-6)) continue;
                n.normalize();
                if (normal) {
                    m.set(0, 0, 0);
                    for (const i of k) m.x += normal.getX(i), m.y += normal.getY(i), m.z += normal.getZ(i);
                    if (m.dot(n) < 0) n.negate();
                }
                out.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
                out.n.push(n.x, n.y, n.z);
                out.area.push(area);
                const mean = [0, 0, 0];
                for (const i of k) {
                    for (let ch = 0; ch < 3; ch++) {
                        const v = (colour ? (ch === 0 ? colour.getX(i) : ch === 1 ? colour.getY(i) : colour.getZ(i)) : 1) * rgb[ch];
                        out.cv.push(v);
                        mean[ch] += v / 3;
                    }
                    out.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
                }
                out.c.push(...mean);
                out.kind.push(uv && kinds ? Math.round(kinds.getX(k[0])) : -1);
            }
        }
        return out;
    }

    // The far houses' one atlas (Scenery.farAtlas): its side in texels; a texel's size on a face (m: at the swap's 100
    // m a pixel of a 1 080 px view at 70 degrees is 0.13 m, of the owner's 1 800 px view 0.08 m); the texels of the
    // edge round each chart (each its chart's own edge again, so the mip levels and the filter read no other chart);
    // the samples a texel takes across and down (sub x sub); the cavity's darkening at most and its reach (m: the
    // model's own occlusion, baked in its vertex colours, is coarse, a vertex a corner; the cavity is what lies under
    // the face's own relief: a window's reveal, the gaps of a balcony's slats, the shade of a frame); and the colour of
    // the atlas where no chart is (linear)
    // (`texel`: a town's leg has its modern houses' charts too, 1.2 times the texels there are at 0.1 m, and the last ones
    // had no windows: its texels are `townTexel` wide)
    static get FAR_ATLAS() { return { size: 1024, texel: Scenery.farTexel || 0.1, townTexel: 0.12, pad: 2, sub: 2, cavity: 0.55, reach: 0.45, fill: [0.4, 0.38, 0.35] }; }

    // The far houses' atlas, made once: { size, data (sRGB bytes, RGBA), texture, shelf, white, charts }. Each house
    // model's far level takes its charts in it as it is made (Scenery.farHouse); a hut or a wall block reads its white
    // texel (Scenery.bakedPart) under its vertex colours. Its bytes are sRGB and the texture says so, as
    // Graphics.fixColorSpaces would make any map: the far houses' colours were once decoded twice and drawn at 0.1 to
    // 0.5 of their models' luminance (.agent/system/graphics.md, "A far level looks like its model")
    static farAtlas() {
        if (!Scenery.farAtlasState) {
            const A = Scenery.FAR_ATLAS, size = A.size;
            const data = new Uint8Array(size * size * 4);
            const fill = A.fill.map(Scenery.srgbByte);
            for (let i = 0; i < size * size; i++) { data[i * 4] = fill[0]; data[i * 4 + 1] = fill[1]; data[i * 4 + 2] = fill[2]; data[i * 4 + 3] = 255; }
            const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.flipY = false;
            texture.generateMipmaps = true;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            texture.magFilter = THREE.LinearFilter;
            texture.anisotropy = 4;
            texture.needsUpdate = true;
            const state = { size, data, texture, shelf: { x: 0, y: 0, h: 0 }, charts: 0, used: 0, full: false, level: size, stale: false };
            Scenery.farAtlasState = state;
            // (the white texel's 4 x 4 block, for the parts drawn in their vertex colours)
            const white = Scenery.atlasPlace(4, 4);
            for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) data.set([255, 255, 255, 255], ((white.y + y) * size + white.x + x) * 4);
            state.white = [(white.x + 2) / size, (white.y + 2) / size];
        }
        return Scenery.farAtlasState;
    }

    // The atlas emptied for a new set of models: its texture and material stay, and what still draws from the old set is
    // a leg that has ended
    static clearFarAtlas() {
        const state = Scenery.farAtlasState;
        if (!state) return;
        Scenery.farPending = [];
        state.shelf = { x: 0, y: 0, h: 0 };
        state.charts = 0;
        state.used = 0;
        state.full = false;
        state.stale = true;
        // (the white texel's block is the first one placed: it keeps its place and its bytes)
        Scenery.atlasPlace(4, 4);
    }

    // A linear colour channel as an sRGB byte
    static srgbByte(v) {
        v = Math.min(1, Math.max(0, v));
        return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    }

    // A rectangle of w x h texels in the atlas, on shelves top down: { x, y }, or null when it is full
    static atlasPlace(w, h) {
        const state = Scenery.farAtlasState, size = state.size, shelf = state.shelf;
        if (w > size) return null;
        if (shelf.x + w > size) { shelf.y += shelf.h; shelf.x = 0; shelf.h = 0; }
        if (shelf.y + h > size) { state.full = true; return null; }
        const at = { x: shelf.x, y: shelf.y };
        shelf.x += w;
        shelf.h = Math.max(shelf.h, h);
        state.used += w * h;
        return at;
    }

    // The far atlas at the side a graphics level draws it (Quality.LEVELS `farAtlas`; none: the side asked last, else
    // the whole one): the whole one, or each 2 x 2 texels as one (averaged linear) for a phone's levels. The texture
    // keeps its place in every material; only its texels change (a new side is a new texture on the GPU: three
    // keeps a texture's first size)
    static setFarAtlasSize(side = null) {
        if (side) Scenery.farAtlasSide = side;
        const state = Scenery.farAtlasState;
        if (!state) return;
        const level = Math.min(state.size, Math.max(64, Scenery.farAtlasSide || state.size));
        state.level = level;
        const image = state.texture.image;
        if (image.width === level && !state.stale) return;
        state.stale = false;
        let data = state.data, n = state.size;
        while (n > level) {
            const m = n / 2, out = new Uint8Array(m * m * 4);
            for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
                for (let ch = 0; ch < 3; ch++) {
                    let sum = 0;
                    for (let k = 0; k < 4; k++) sum += Scenery.SRGB_LINEAR[data[(((2 * y + (k >> 1)) * n) + 2 * x + (k & 1)) * 4 + ch]];
                    out[(y * m + x) * 4 + ch] = Scenery.srgbByte(sum / 4);
                }
                out[(y * m + x) * 4 + 3] = 255;
            }
            data = out;
            n = m;
        }
        if (image.width !== n) state.texture.dispose();
        state.texture.image = { data, width: n, height: n };
        state.texture.needsUpdate = true;
    }

    // sRGB bytes as linear values
    static get SRGB_LINEAR() {
        if (!Scenery.srgbLinear) Scenery.srgbLinear = Float32Array.from({ length: 256 }, (unused, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
        return Scenery.srgbLinear;
    }

    // The houses' surface colour map's texels (linear RGB, its side), read once from its picture where a canvas can
    // read it; null without one (node), when the far atlas takes the faces' own colours
    static surfaceTexels() {
        if (Scenery.surfaceRead !== undefined) return Scenery.surfaceRead;
        Scenery.surfaceRead = null;
        const maps = Scenery.surfaceMaps, image = maps && maps.colour && maps.colour.image;
        if (!image || !image.width) return null;
        try {
            const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(image.width, image.height) : document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const context = canvas.getContext('2d');
            context.drawImage(image, 0, 0);
            const bytes = context.getImageData(0, 0, image.width, image.height).data;
            const lin = Scenery.SRGB_LINEAR, rgb = new Float32Array(image.width * image.height * 3);
            let sum = 0;
            for (let i = 0; i < image.width * image.height; i++) for (let ch = 0; ch < 3; ch++) sum += (rgb[i * 3 + ch] = lin[bytes[i * 4 + ch]]);
            // (a canvas that reads nothing back, a stand-in's, reads black: the faces keep their own colours)
            if (sum > 0) Scenery.surfaceRead = { rgb, width: image.width, height: image.height };
        } catch (error) {
            console.warn(`world scenery: the surface map cannot be read for the far houses (${error.message})`);
        }
        return Scenery.surfaceRead;
    }

    // The surface map's colour at a face's place (`u`, `v` in periods) in its atlas cell (`kind`, Scenery.SURFACE `tile`),
    // its texel nearest, as the near level's material reads it (Scenery.atlasMaterial), times SURFACE_LIFT
    static surfaceAt(map, kind, u, v, out) {
        const cell = Scenery.ATLAS_TILE + 2 * Scenery.ATLAS_PAD;
        const fu = u - Math.floor(u), fv = v - Math.floor(v);
        const x = Math.min(map.width - 1, Math.floor((kind % 2) * cell + Scenery.ATLAS_PAD + fu * Scenery.ATLAS_TILE));
        const y = Math.min(map.height - 1, Math.floor(Math.floor(kind / 2) * cell + Scenery.ATLAS_PAD + fv * Scenery.ATLAS_TILE));
        const at = (y * map.width + x) * 3;
        for (let ch = 0; ch < 3; ch++) out[ch] = map.rgb[at + ch] * Scenery.SURFACE_LIFT;
        return out;
    }

    // A face of a far level as a chart of the far atlas: the model seen square on to the face (its normal `n`, a convex
    // polygon `poly` of points [x, y, z]) on a grid of FAR_ATLAS `texel` m, sub x sub samples a texel, each the nearest
    // piece of the model facing that way within FAR_HOUSE `front` before and `back` behind the face, its colour from
    // its corners' (their baked occlusion) and its surface map's where it has one, darkened by its cavity in the face's
    // own relief. A texel with nothing of the model takes the face's mean. { w, h, rgb (linear, w x h), o, u, v, u0,
    // v0, mean }
    static chartFace(faces, poly, n, fallback, back = Scenery.FAR_HOUSE.back) {
        const R = Scenery.FAR_HOUSE, A = Scenery.FAR_ATLAS;
        let u = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2], 0, n[0]];
        const ul = Math.hypot(...u);
        u = u.map(x => x / ul);
        const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
        const o = poly[0];
        const at = q => { const d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]]; return [d[0] * u[0] + d[1] * u[1] + d[2] * u[2], d[0] * v[0] + d[1] * v[1] + d[2] * v[2], d[0] * n[0] + d[1] * n[1] + d[2] * n[2]]; };
        const flat = poly.map(at);
        const u0 = Math.min(...flat.map(q => q[0])), u1 = Math.max(...flat.map(q => q[0])), v0 = Math.min(...flat.map(q => q[1])), v1 = Math.max(...flat.map(q => q[1]));
        const w = Math.max(1, Math.ceil((u1 - u0) / A.texel - 1e-6)), h = Math.max(1, Math.ceil((v1 - v0) / A.texel - 1e-6));
        const S = A.sub, step = A.texel / S, cols = w * S, rows = h * S;
        const depth = new Float32Array(cols * rows).fill(-Infinity), colour = new Float32Array(cols * rows * 3);
        const map = Scenery.surfaceTexels();
        const s = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], texel = [0, 0, 0];
        for (let t = 0; t < faces.area.length; t++) {
            if (faces.n[t * 3] * n[0] + faces.n[t * 3 + 1] * n[1] + faces.n[t * 3 + 2] * n[2] < 0.2) continue;
            for (let k = 0; k < 3; k++) s[k] = at([faces.p[t * 9 + k * 3], faces.p[t * 9 + k * 3 + 1], faces.p[t * 9 + k * 3 + 2]]);
            if (Math.max(s[0][2], s[1][2], s[2][2]) < -back || Math.min(s[0][2], s[1][2], s[2][2]) > R.front) continue;
            const x = s.map(q => (q[0] - u0) / step - 0.5), y = s.map(q => (q[1] - v0) / step - 0.5);
            const area = (x[1] - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (y[1] - y[0]);
            if (Math.abs(area) < 1e-9) continue;
            const ix0 = Math.max(0, Math.ceil(Math.min(...x))), ix1 = Math.min(cols - 1, Math.floor(Math.max(...x)));
            const iy0 = Math.max(0, Math.ceil(Math.min(...y))), iy1 = Math.min(rows - 1, Math.floor(Math.max(...y)));
            const kind = map ? faces.kind[t] : -1;
            for (let iy = iy0; iy <= iy1; iy++) {
                for (let ix = ix0; ix <= ix1; ix++) {
                    const w0 = ((x[1] - ix) * (y[2] - iy) - (x[2] - ix) * (y[1] - iy)) / area;
                    const w1 = ((x[2] - ix) * (y[0] - iy) - (x[0] - ix) * (y[2] - iy)) / area;
                    const w2 = 1 - w0 - w1;
                    if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
                    const d = w0 * s[0][2] + w1 * s[1][2] + w2 * s[2][2];
                    const cell = iy * cols + ix;
                    if (d < -back || d > R.front || d <= depth[cell]) continue;
                    depth[cell] = d;
                    if (kind >= 0) Scenery.surfaceAt(map, kind, w0 * faces.uv[t * 6] + w1 * faces.uv[t * 6 + 2] + w2 * faces.uv[t * 6 + 4], w0 * faces.uv[t * 6 + 1] + w1 * faces.uv[t * 6 + 3] + w2 * faces.uv[t * 6 + 5], texel);
                    for (let ch = 0; ch < 3; ch++) colour[cell * 3 + ch] = (w0 * faces.cv[t * 9 + ch] + w1 * faces.cv[t * 9 + 3 + ch] + w2 * faces.cv[t * 9 + 6 + ch]) * (kind >= 0 ? texel[ch] : 1);
                }
            }
        }
        // Each texel the mean of its samples, its depth their mean (a texel with none: the face's plane)
        const rgb = new Float32Array(w * h * 3), height = new Float32Array(w * h), hit = new Uint8Array(w * h);
        const sum = [0, 0, 0];
        let hits = 0;
        for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
            const i = ty * w + tx, c = [0, 0, 0];
            let k = 0, dsum = 0;
            for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
                const cell = (ty * S + sy) * cols + tx * S + sx;
                if (depth[cell] === -Infinity) continue;
                for (let ch = 0; ch < 3; ch++) c[ch] += colour[cell * 3 + ch];
                dsum += depth[cell];
                k++;
            }
            if (!k) continue;
            hit[i] = k;
            height[i] = dsum / k;
            for (let ch = 0; ch < 3; ch++) { rgb[i * 3 + ch] = c[ch] / k; sum[ch] += c[ch] / k; }
            hits++;
        }
        const mean = hits ? sum.map(x => x / hits) : fallback;
        // (a texel some of whose samples saw nothing takes the mean for those)
        for (let i = 0; i < w * h; i++) {
            const k = hit[i];
            if (k === S * S) continue;
            for (let ch = 0; ch < 3; ch++) rgb[i * 3 + ch] = (rgb[i * 3 + ch] * k + mean[ch] * (S * S - k)) / (S * S);
        }
        // The cavity: how much of the sky over each texel its own relief hides, each of eight ways out to `reach`
        // (the sine of the highest the relief stands over it that way), as horizon-based occlusion does
        const reach = Math.max(1, Math.round(A.reach / A.texel));
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
        for (let ty = 0; ty < h; ty++) for (let tx = 0; tx < w; tx++) {
            const i = ty * w + tx;
            if (!hit[i]) continue;
            let occluded = 0;
            for (const [dx, dy] of dirs) {
                let most = 0;
                const len = Math.hypot(dx, dy) * A.texel;
                for (let r = 1; r <= reach; r++) {
                    const x = tx + dx * r, y = ty + dy * r;
                    if (x < 0 || y < 0 || x >= w || y >= h) break;
                    const j = y * w + x;
                    if (!hit[j]) continue;
                    const rise = height[j] - height[i];
                    if (rise > 0) most = Math.max(most, rise / Math.hypot(rise, r * len));
                }
                occluded += most / dirs.length;
            }
            const keep = 1 - A.cavity * occluded;
            for (let ch = 0; ch < 3; ch++) rgb[i * 3 + ch] *= keep;
        }
        return { w, h, rgb, o, u, v, u0, v0, mean };
    }

    // A chart into the far atlas: its texels with FAR_ATLAS `pad` of its own edge round them; { x, y } of its first
    // texel, or null when the atlas is full
    static atlasChart(chart) {
        const state = Scenery.farAtlas(), A = Scenery.FAR_ATLAS, pad = A.pad, size = state.size;
        const place = Scenery.atlasPlace(chart.w + 2 * pad, chart.h + 2 * pad);
        if (!place) return null;
        for (let y = -pad; y < chart.h + pad; y++) for (let x = -pad; x < chart.w + pad; x++) {
            const sx = Math.min(chart.w - 1, Math.max(0, x)), sy = Math.min(chart.h - 1, Math.max(0, y));
            const from = (sy * chart.w + sx) * 3, to = ((place.y + pad + y) * size + place.x + pad + x) * 4;
            for (let ch = 0; ch < 3; ch++) state.data[to + ch] = Scenery.srgbByte(chart.rgb[from + ch]);
            state.data[to + 3] = 255;
        }
        state.charts++;
        state.stale = true;
        state.texture.needsUpdate = true;
        return { x: place.x + pad, y: place.y + pad };
    }

    // A house model's far level, made from the model in code, so its outline is the model's from every side and each
    // face is the colour the model shows there: the walls (the plinth's box, Scenery.wallsOf) up under a roof slab
    // FAR_HOUSE `slab` deep with the model's eaves and verges, from its eaves to its ridge (along the model's axis its
    // roof's slopes face across), and a block for each piece of the model that stands FAR_HOUSE `margin` or more off
    // them (a chimney, a balcony and its wooden front, a dormer, the steps), the largest FAR_HOUSE `blocks` of them.
    // Each face is a chart of the far atlas: the model seen square on to it (Scenery.chartFace: the colours of the
    // model's faces, whose occlusion is baked into them, its surface maps, its windows, shutters, frames and slats, and
    // the cavity under its own relief). 30 triangles, 10 or 12 a block, where the model is about 4 000
    // (.agent/system/graphics.md, "A far level looks like its model"). The 14 triangles of a box and a roof from the
    // eaves to the ridge without the overhangs, in the mean colour of every face of the model (hidden ones too), came
    // to an outline IoU of 0.72 to 0.82 and drew 0.1 to 0.6 of the model's luminance; a face of one colour (or two
    // bands) with a pane for each window lost the texture of the model, which showed where a house swapped at 100 m
    static farHouse(parts, walls = null) {
        const R = Scenery.FAR_HOUSE;
        // (its glass too: the windows are in the far atlas's charts, each as the model shows it)
        const faces = Scenery.houseFaces(parts);
        const T = faces.area.length;
        let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < faces.p.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], faces.p[i + k]); hi[k] = Math.max(hi[k], faces.p[i + k]); }
        const base = lo[1];
        // The ridge's axis: the slopes face across it (mostly along z: the ridge runs along x)
        let across = 0;
        for (let t = 0; t < T; t++) if (faces.n[t * 3 + 1] > 0.5 && faces.n[t * 3 + 1] < 0.97) across += faces.area[t] * (Math.abs(faces.n[t * 3 + 2]) - Math.abs(faces.n[t * 3]));
        const alongX = across > 0;
        // (a: along the ridge, c: across it; world axes from them)
        const A = alongX ? 0 : 2, C = alongX ? 2 : 0;
        const xyz = (a, y, c) => (alongX ? [a, y, c] : [c, y, a]);
        // The main roof: its pitched faces that slope across the ridge (a dormer's slope along it is a block), high on
        // the model; each slope the plane through the ridge that fits them best, and its extent the faces on that plane
        // (a sill's or a step's slope is not the roof)
        const corner = (t, k, axis) => faces.p[t * 9 + k * 3 + axis];
        const centre = (t, axis) => (corner(t, 0, axis) + corner(t, 1, axis) + corner(t, 2, axis)) / 3;
        let pitched = [];
        for (let t = 0; t < T; t++) {
            const ny = faces.n[t * 3 + 1], nc = Math.abs(faces.n[t * 3 + C]), na = Math.abs(faces.n[t * 3 + A]);
            if (ny > 0.5 && ny < 0.97 && nc > 2 * na) pitched.push(t);
        }
        let top = -Infinity;
        for (const t of pitched) for (let k = 0; k < 3; k++) top = Math.max(top, corner(t, k, 1));
        pitched = pitched.filter(t => centre(t, 1) > base + 0.5 * (top - base));
        const box = walls ? (alongX ? { a0: walls.x0, a1: walls.x1, c0: walls.z0, c1: walls.z1 } : { a0: walls.z0, a1: walls.z1, c0: walls.x0, c1: walls.x1 }) : null;
        if (!box) return Scenery.farBox(faces, lo, hi);
        // A flat roof: a slab over the walls, level with the top of their parapet
        const flat = !pitched.length;
        if (flat) {
            const { a0, a1, c0, c1 } = box;
            for (let t = 0; t < T; t++) {
                const a = centre(t, A), c = centre(t, C), na = Math.abs(faces.n[t * 3 + A]), nc = Math.abs(faces.n[t * 3 + C]);
                const wall = (na > 0.99 && Math.min(Math.abs(a - a0), Math.abs(a - a1)) < 0.01) || (nc > 0.99 && Math.min(Math.abs(c - c0), Math.abs(c - c1)) < 0.01);
                if (wall) top = Math.max(top, corner(t, 0, 1), corner(t, 1, 1), corner(t, 2, 1));
            }
            if (!Number.isFinite(top)) return Scenery.farBox(faces, lo, hi);
        }
        let ridgeSum = 0, ridgeN = 0;
        for (const t of pitched) for (let k = 0; k < 3; k++) if (corner(t, k, 1) > top - 0.15) { ridgeSum += corner(t, k, C); ridgeN++; }
        const cm = !flat && ridgeN ? ridgeSum / ridgeN : (box.c0 + box.c1) / 2;
        const fall = [0, 1].map(side => {
            let num = 0, den = 0;
            for (const t of pitched) {
                const c = centre(t, C), run = side ? c - cm : cm - c;
                if (run <= 0.2) continue;
                num += faces.area[t] * (top - centre(t, 1)) * run;
                den += faces.area[t] * run * run;
            }
            return den ? num / den : 0;
        });
        if (!fall[0]) fall[0] = fall[1];
        if (!fall[1]) fall[1] = fall[0];
        const plane = c => top - (c < cm ? fall[0] * (cm - c) : fall[1] * (c - cm));
        let rc0 = Infinity, rc1 = -Infinity, ra0 = Infinity, ra1 = -Infinity;
        if (flat) [ra0, ra1, rc0, rc1] = [box.a0, box.a1, box.c0, box.c1];
        const roof = pitched.filter(t => Math.abs(centre(t, 1) - plane(centre(t, C))) < 0.4);
        for (const t of roof) for (let k = 0; k < 3; k++) {
            rc0 = Math.min(rc0, corner(t, k, C)); rc1 = Math.max(rc1, corner(t, k, C));
            ra0 = Math.min(ra0, corner(t, k, A)); ra1 = Math.max(ra1, corner(t, k, A));
        }
        if (!roof.length && !flat) return Scenery.farBox(faces, lo, hi);
        const e0 = plane(rc0), e1 = plane(rc1);
        const roofAt = plane;
        const under = c => roofAt(c) - R.slab;
        const { a0, a1, c0, c1 } = box;
        // The pieces that stand off the walls and the roof: points on each face of the model, gathered on a grid
        const m = R.margin;
        const inHull = (a, y, c) => {
            if (c < rc0 - m || c > rc1 + m || a < ra0 - m || a > ra1 + m || y > roofAt(c) + m) return false;
            if (y >= under(c) - m) return true;
            return c >= c0 - m && c <= c1 + m && a >= a0 - m && a <= a1 + m && y >= base - m;
        };
        const cells = new Map();
        const key = (i, j, k) => `${i},${j},${k}`;
        for (let t = 0; t < T; t++) {
            const P = [0, 1, 2].map(k => faces.p.slice(t * 9 + k * 3, t * 9 + k * 3 + 3));
            const edge = Math.max(...[0, 1, 2].map(k => Math.hypot(...P[k].map((x, j) => x - P[(k + 1) % 3][j]))));
            const steps = Math.max(1, Math.ceil(edge / (R.cell * 0.8)));
            for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
                const w1 = i / steps, w2 = j / steps, w0 = 1 - w1 - w2;
                const q = [0, 1, 2].map(k => w0 * P[0][k] + w1 * P[1][k] + w2 * P[2][k]);
                if (inHull(q[A], q[1], q[C])) continue;
                const ijk = [Math.floor(q[0] / R.cell), Math.floor(q[1] / R.cell), Math.floor(q[2] / R.cell)];
                const id = key(...ijk);
                let cell = cells.get(id);
                if (!cell) cells.set(id, (cell = { ijk, lo: q.slice(), hi: q.slice() }));
                for (let k = 0; k < 3; k++) { cell.lo[k] = Math.min(cell.lo[k], q[k]); cell.hi[k] = Math.max(cell.hi[k], q[k]); }
            }
        }
        // (the cells that touch, each lot a block: its points' box)
        const blocks = [];
        const seen = new Set();
        for (const [id, cell] of cells) {
            if (seen.has(id)) continue;
            seen.add(id);
            const lot = { lo: cell.lo.slice(), hi: cell.hi.slice(), count: 0 };
            const queue = [cell];
            while (queue.length) {
                const at = queue.pop();
                lot.count++;
                for (let k = 0; k < 3; k++) { lot.lo[k] = Math.min(lot.lo[k], at.lo[k]); lot.hi[k] = Math.max(lot.hi[k], at.hi[k]); }
                for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (let dk = -1; dk <= 1; dk++) {
                    const next = key(at.ijk[0] + di, at.ijk[1] + dj, at.ijk[2] + dk);
                    if (seen.has(next) || !cells.has(next)) continue;
                    seen.add(next);
                    queue.push(cells.get(next));
                }
            }
            if (lot.count >= R.fewest) blocks.push(lot);
        }
        const face = b => Math.max((b.hi[0] - b.lo[0]) * (b.hi[1] - b.lo[1]), (b.hi[2] - b.lo[2]) * (b.hi[1] - b.lo[1]), (b.hi[0] - b.lo[0]) * (b.hi[2] - b.lo[2]));
        blocks.sort((p, q) => face(q) - face(p));
        // (a block of flats has a balcony to each flat, and they are what is seen of it)
        blocks.length = Math.min(blocks.length, flat ? R.blocksFlat : R.blocks);
        // (a plain box needs no more than its box)
        if (flat && !blocks.length) return Scenery.farBox(faces, lo, hi);
        const mean = (() => {
            const out = [0, 0, 0];
            let w = 0;
            for (let t = 0; t < T; t++) { w += faces.area[t]; for (let ch = 0; ch < 3; ch++) out[ch] += faces.c[t * 3 + ch] * faces.area[t]; }
            return w ? out.map(x => x / w) : [0.5, 0.48, 0.45];
        })();
        const v = [], col = [], uv = [], charts = [];
        // A convex polygon (points in order, wound outward to `n`): its chart in the far atlas, the model seen square
        // on to it (Scenery.chartFace)
        const poly = (points, n, back = R.back) => Scenery.farPolygon(points, n, faces, mean, back, v, col, uv, charts);
        const unit = w => { const l = Math.hypot(...w); return w.map(x => x / l); };
        const N = (a, y, c) => unit(xyz(a, y, c));
        // The walls up under the roof, and the gables
        poly([xyz(a0, base, c0), xyz(a1, base, c0), xyz(a1, under(c0), c0), xyz(a0, under(c0), c0)], N(0, 0, -1));
        poly([xyz(a0, base, c1), xyz(a1, base, c1), xyz(a1, under(c1), c1), xyz(a0, under(c1), c1)], N(0, 0, 1));
        for (const [a, s] of [[a0, -1], [a1, 1]]) poly([xyz(a, base, c0), xyz(a, base, c1), xyz(a, under(c1), c1), xyz(a, under(cm), cm), xyz(a, under(c0), c0)], N(s, 0, 0));
        // The roof slab: its slopes, their undersides, the eaves' and the verges' edges
        const slope0 = N(0, cm - rc0, -(top - e0)), slope1 = N(0, rc1 - cm, top - e1);
        poly([xyz(ra0, e0, rc0), xyz(ra1, e0, rc0), xyz(ra1, top, cm), xyz(ra0, top, cm)], slope0);
        poly([xyz(ra0, e1, rc1), xyz(ra1, e1, rc1), xyz(ra1, top, cm), xyz(ra0, top, cm)], slope1);
        poly([xyz(ra0, e0 - R.slab, rc0), xyz(ra1, e0 - R.slab, rc0), xyz(ra1, top - R.slab, cm), xyz(ra0, top - R.slab, cm)], slope0.map(x => -x));
        poly([xyz(ra0, e1 - R.slab, rc1), xyz(ra1, e1 - R.slab, rc1), xyz(ra1, top - R.slab, cm), xyz(ra0, top - R.slab, cm)], slope1.map(x => -x));
        poly([xyz(ra0, e0 - R.slab, rc0), xyz(ra1, e0 - R.slab, rc0), xyz(ra1, e0, rc0), xyz(ra0, e0, rc0)], N(0, 0, -1));
        poly([xyz(ra0, e1 - R.slab, rc1), xyz(ra1, e1 - R.slab, rc1), xyz(ra1, e1, rc1), xyz(ra0, e1, rc1)], N(0, 0, 1));
        for (const [a, s] of [[ra0, -1], [ra1, 1]]) {
            poly([xyz(a, e0 - R.slab, rc0), xyz(a, e0, rc0), xyz(a, top, cm), xyz(a, top - R.slab, cm)], N(s, 0, 0));
            poly([xyz(a, top - R.slab, cm), xyz(a, top, cm), xyz(a, e1, rc1), xyz(a, e1 - R.slab, rc1)], N(s, 0, 0));
        }
        // The blocks: a chimney's runs down into the roof under it; one clear of the ground shows its underside
        for (const b of blocks) {
            const ac = [[b.lo[A], b.hi[A]], [b.lo[C], b.hi[C]]];
            let y0 = b.lo[1];
            const y1 = b.hi[1];
            const onRoof = y1 > roofAt(Math.min(Math.max(ac[1][0], rc0), rc1)) + m && ac[1][0] >= rc0 - m && ac[1][1] <= rc1 + m;
            if (onRoof) y0 = Math.min(y0, Math.min(roofAt(ac[1][0]), roofAt(ac[1][1])) - R.slab);
            const [p0, p1] = ac[0], [q0, q1] = ac[1];
            // (a block's face sees through to the wall behind it, as the model's balcony shows the wall between its rails)
            const deep = R.back + Math.max(p1 - p0, q1 - q0);
            poly([xyz(p0, y0, q0), xyz(p1, y0, q0), xyz(p1, y1, q0), xyz(p0, y1, q0)], N(0, 0, -1), deep);
            poly([xyz(p0, y0, q1), xyz(p1, y0, q1), xyz(p1, y1, q1), xyz(p0, y1, q1)], N(0, 0, 1), deep);
            poly([xyz(p0, y0, q0), xyz(p0, y0, q1), xyz(p0, y1, q1), xyz(p0, y1, q0)], N(-1, 0, 0), deep);
            poly([xyz(p1, y0, q0), xyz(p1, y0, q1), xyz(p1, y1, q1), xyz(p1, y1, q0)], N(1, 0, 0), deep);
            poly([xyz(p0, y1, q0), xyz(p1, y1, q0), xyz(p1, y1, q1), xyz(p0, y1, q1)], [0, 1, 0], deep);
            if (!onRoof && y0 > base + 1) poly([xyz(p0, y0, q0), xyz(p1, y0, q0), xyz(p1, y0, q1), xyz(p0, y0, q1)], [0, -1, 0], deep);
        }
        return Scenery.farPart(v, col.map(x => x * R.tone), uv, charts);
    }

    // A convex polygon of a far level (points in order, wound outward to `n`) into the lists of corners `v`, colours
    // `col` and places `uv`: its chart (Scenery.chartFace), its corners' places in texels of the chart, and the chart
    // into `charts` with the run of `uv` it places ({ chart, from, count }; Scenery.packFarCharts puts it in the atlas)
    static farPolygon(points, n, faces, fallback, back, v, col, uv, charts) {
        const A = Scenery.FAR_ATLAS;
        const chart = Scenery.chartFace(faces, points, n, fallback, back);
        const e1 = points[1].map((x, k) => x - points[0][k]), e2 = points[2].map((x, k) => x - points[0][k]);
        const w = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const list = w[0] * n[0] + w[1] * n[1] + w[2] * n[2] >= 0 ? points : points.slice().reverse();
        const places = list.map(q => {
            const d = [q[0] - chart.o[0], q[1] - chart.o[1], q[2] - chart.o[2]];
            return [(d[0] * chart.u[0] + d[1] * chart.u[1] + d[2] * chart.u[2] - chart.u0) / A.texel, (d[0] * chart.v[0] + d[1] * chart.v[1] + d[2] * chart.v[2] - chart.v0) / A.texel];
        });
        const from = uv.length / 2;
        for (let i = 1; i + 1 < list.length; i++) {
            v.push(...list[0], ...list[i], ...list[i + 1]);
            uv.push(...places[0], ...places[i], ...places[i + 1]);
            for (let k = 0; k < 3; k++) col.push(1, 1, 1);
        }
        charts.push({ chart, from, count: uv.length / 2 - from });
    }

    // The charts of far levels made since the last call into the far atlas, the tallest first (shelves packed by
    // height waste the least: in the order they were made, the seven models' charts overran 1 024 x 1 024 at 55% of
    // its texels), and each run of places from the chart's texels to the atlas's. A chart the atlas has no room for
    // reads the white texel in its face's mean colour
    static packFarCharts() {
        const pending = Scenery.farPending;
        if (!pending || !pending.length) return;
        Scenery.farPending = [];
        const state = Scenery.farAtlas(), size = state.size;
        const runs = pending.flatMap(p => p.charts.map(c => ({ ...c, part: p })));
        runs.sort((a, b) => b.chart.h - a.chart.h || b.chart.w - a.chart.w);
        for (const run of runs) {
            const place = Scenery.atlasChart(run.chart);
            const uv = run.part.geometry.attributes.uv, col = run.part.geometry.attributes.color;
            for (let i = run.from; i < run.from + run.count; i++) {
                if (place) {
                    uv.setXY(i, (place.x + uv.getX(i)) / size, (place.y + uv.getY(i)) / size);
                } else {
                    uv.setXY(i, state.white[0], state.white[1]);
                    col.setXYZ(i, col.getX(i) * run.chart.mean[0], col.getY(i) * run.chart.mean[1], col.getZ(i) * run.chart.mean[2]);
                }
            }
            uv.needsUpdate = true;
            col.needsUpdate = true;
        }
    }

    // The far level's part from its corners, its linear colours and its places in the far atlas (Scenery.farAtlas;
    // none: its white texel)
    static farPart(v, col, uv = null, charts = []) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const white = Scenery.farAtlas().white;
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv || Array.from({ length: v.length / 3 * 2 }, (unused, i) => white[i % 2]), 2));
        // (its charts wait for Scenery.packFarCharts, which places them with every model's)
        if (charts.length) (Scenery.farPending || (Scenery.farPending = [])).push({ geometry, charts });
        geometry.userData.linearColors = true;
        geometry.computeVertexNormals();
        return { geometry, material: Scenery.farHouseMaterial() };
    }

    // A model with no pitched roof as its far level: its box, each face the colour the model shows there
    static farBox(faces, lo, hi) {
        const v = [], col = [], uv = [], charts = [];
        const sides = [
            [[[lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]], [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]], [0, 0, 1]],
            [[[hi[0], lo[1], lo[2]], [lo[0], lo[1], lo[2]], [lo[0], hi[1], lo[2]], [hi[0], hi[1], lo[2]]], [0, 0, -1]],
            [[[hi[0], lo[1], hi[2]], [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [hi[0], hi[1], hi[2]]], [1, 0, 0]],
            [[[lo[0], lo[1], lo[2]], [lo[0], lo[1], hi[2]], [lo[0], hi[1], hi[2]], [lo[0], hi[1], lo[2]]], [-1, 0, 0]],
            [[[lo[0], hi[1], hi[2]], [hi[0], hi[1], hi[2]], [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]]], [0, 1, 0]]
        ];
        for (const [q, n] of sides) Scenery.farPolygon(q, n, faces, [0.5, 0.48, 0.45], Scenery.FAR_HOUSE.back, v, col, uv, charts);
        return Scenery.farPart(v, col, uv, charts);
    }

    // The surface maps of the village's faces (tools/blender/village_surfaces.py, assets/village/surface): one atlas of
    // four tileable kinds, each laid on its faces in metres (Scenery.surfaceUv) and repeating every `period` m, the
    // grain up the face or along it (`along`: logs). A model's faces of these kinds are drawn as one part, `surface`,
    // its kind in each vertex (`surfaceKind`), and its body, shutters and lamps as one more: a house is three parts
    // (body, glass, surface) where its file has up to nine, so the window holds fewer meshes than before the maps.
    // The colour map multiplies the face's own colour about SURFACE_LIFT under 1 (its mean, 0.8), which the
    // material's colour gives back
    static get SURFACE() {
        return {
            wall: { tile: 0, period: 3 },
            stone: { tile: 1, period: 2 },
            timber: { tile: 2, period: 2 },
            log: { tile: 2, period: 2, along: true },
            roof: { tile: 3, period: 2 }
        };
    }
    // The parts drawn as the body (the night lights of the legs are gone; a world draws them in their colours)
    static get BODY_PARTS() { return ['body', 'shutter', 'lamp']; }
    static get SURFACE_LIFT() { return 1.25; }
    // The atlas: 2 x 2 cells of ATLAS_CELL px, each its tile of ATLAS_TILE px in the middle and the tile again round it
    // ATLAS_PAD px deep, so a coarser mip level reads its own tile and not the next one's (village_surfaces.py)
    static get ATLAS_TILE() { return 256; }
    static get ATLAS_PAD() { return 32; }
    // The bump's strength in the normal map's own units (0.5, 1 and 2 compared in the chase view and close by: the
    // grain of the roofs reads from 1.5)
    static get SURFACE_BUMP() { return 1.5; }
    // The window glass's roughness: smooth enough to show the sky (0.92, the file's, read as a painted square; 0.4 and
    // 0.15 compared)
    static get GLASS_ROUGHNESS() { return 0.15; }
    // The fewest triangles of glass a model draws as a part of its own
    static get GLASS_OWN_MIN() { return 16; }

    // The atlas's maps as textures: { colour, normal, orm }, or null when any cannot be had
    static async loadSurfaces(loadImage) {
        if (!loadImage) return null;
        try {
            const out = {};
            await Promise.all(['colour', 'normal', 'orm'].map(async (map) => {
                const texture = new THREE.Texture(await loadImage(`assets/village/surface/${map}.webp`));
                texture.flipY = false;
                texture.anisotropy = 4;
                if (map === 'colour') texture.colorSpace = THREE.SRGBColorSpace;
                texture.needsUpdate = true;
                out[map] = texture;
            }));
            return out;
        } catch (error) {
            console.warn(`world scenery: the houses' surface maps are unavailable (${error.message}); the houses keep their colours`);
            return null;
        }
    }

    // A face's place on its surface map: u along its level edge and v up it (on a level face, x and z), in periods.
    // A kit model's faces share no corner across a crease, so each corner's normal is its face's
    static surfaceUv(geometry, period, along = false) {
        const pos = geometry.attributes.position, nor = geometry.attributes.normal;
        const uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
            let u, v;
            const flat = Math.hypot(nx, nz);
            if (flat < 0.3) {
                u = x; v = z;
            } else {
                const ux = nz / flat, uz = -nx / flat;
                u = x * ux + z * uz;
                v = x * ny * uz + y * (nz * ux - nx * uz) - z * ny * ux;
            }
            uv[i * 2] = (along ? v : u) / period;
            uv[i * 2 + 1] = (along ? -u : v) / period;
        }
        const attribute = new THREE.BufferAttribute(uv, 2);
        geometry.setAttribute('uv', attribute);
    }

    // Parts as one geometry: their positions, normals, colours and indices, and the attributes `extra` gives each
    static mergeParts(parts, extra = () => ({})) {
        const out = { position: [], normal: [], color: [], uv: [], surfaceKind: [], index: [] };
        let base = 0;
        for (const part of parts) {
            const g = part.geometry, pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, uv = g.attributes.uv;
            const more = extra(part);
            for (let i = 0; i < pos.count; i++) {
                out.position.push(pos.getX(i), pos.getY(i), pos.getZ(i));
                out.normal.push(nor.getX(i), nor.getY(i), nor.getZ(i));
                out.color.push(col ? col.getX(i) : 1, col ? col.getY(i) : 1, col ? col.getZ(i) : 1);
                if (uv) out.uv.push(uv.getX(i), uv.getY(i));
                if (more.kind !== undefined) out.surfaceKind.push(more.kind);
            }
            const count = g.index ? g.index.count : pos.count;
            for (let i = 0; i < count; i++) out.index.push(base + (g.index ? g.index.getX(i) : i));
            base += pos.count;
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
        // (linear 16-bit shares, as the reader keeps a kit model's colours: a float colour is taken for sRGB and decoded
        // again by the game, js/graphics.js fixColorSpaces, and the roofs and boards came out near black)
        geometry.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(out.color, v => Math.round(Math.min(1, Math.max(0, v)) * 65535)), 3, true));
        if (out.uv.length) {
            const uv = new THREE.Float32BufferAttribute(out.uv, 2);
            geometry.setAttribute('uv', uv);
        }
        if (out.surfaceKind.length) geometry.setAttribute('surfaceKind', new THREE.Float32BufferAttribute(out.surfaceKind, 1));
        geometry.setIndex(out.index);
        geometry.computeBoundingSphere();
        geometry.computeBoundingBox();
        return geometry;
    }

    // A material that reads its maps from the atlas cell of each vertex's `surfaceKind` (Scenery.SURFACE `tile`): the
    // map, normal, roughness and occlusion chunks sample the cell with the gradients of the face's own place, so a
    // tile's edge is no seam and a coarser mip level stays in its cell
    static atlasMaterial(material) {
        if (material.userData.atlas) return material;
        material.userData.atlas = true;
        // (the face's own place, `vUv`, whatever maps the material has)
        material.defines = { ...material.defines, USE_UV: '' };
        const before = material.onBeforeCompile;
        const key = `${material.customProgramCacheKey()}|atlas`;
        const cell = (Scenery.ATLAS_TILE + 2 * Scenery.ATLAS_PAD), size = 2 * cell;
        const inner = (Scenery.ATLAS_TILE / size).toFixed(6), pad = (Scenery.ATLAS_PAD / size).toFixed(6), step = (cell / size).toFixed(6);
        const sample = (chunk, names) => {
            let text = THREE.ShaderChunk[chunk];
            for (const n of names) text = text.replace(new RegExp(`texture2D\\( ${n}, v\\w+Uv \\)`, 'g'), `surfaceSample( ${n} )`);
            return text;
        };
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before.call(material, shader, renderer);
            shader.vertexShader = shader.vertexShader
                .replace('#include <common>', '#include <common>\nattribute float surfaceKind;\nvarying float vSurfaceKind;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceKind = surfaceKind;');
            // (the sampler is written before main, after the chunks that declare vUv)
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying float vSurfaceKind;')
                .replace('void main() {', `vec4 surfaceSample( sampler2D t ) {
    vec2 cell = vec2( mod( floor( vSurfaceKind + 0.5 ), 2.0 ), floor( ( vSurfaceKind + 0.5 ) / 2.0 ) );
    vec2 at = cell * ${step} + ${pad} + fract( vUv ) * ${inner};
    return textureGrad( t, at, dFdx( vUv ) * ${inner}, dFdy( vUv ) * ${inner} );
}
void main() {`)
                .replace('#include <map_fragment>', sample('map_fragment', ['map']))
                .replace('#include <normal_fragment_maps>', sample('normal_fragment_maps', ['normalMap']))
                .replace('#include <roughnessmap_fragment>', sample('roughnessmap_fragment', ['roughnessMap']))
                .replace('#include <aomap_fragment>', sample('aomap_fragment', ['aoMap']));
        };
        material.customProgramCacheKey = () => key;
        material.needsUpdate = true;
        return material;
    }

    // The atlas's material for a body of surfaces (made once from `like`, a house's adopted body material: its haze)
    static surfaceMaterial(like, maps) {
        if (!Scenery.villageSurface) {
            const m = like.clone();
            m.name = 'surface';
            m.map = maps.colour;
            m.normalMap = maps.normal;
            m.normalScale = new THREE.Vector2(Scenery.SURFACE_BUMP, Scenery.SURFACE_BUMP);
            m.roughnessMap = maps.orm;
            m.aoMap = maps.orm;
            m.roughness = 1;
            m.metalness = 0;
            m.vertexColors = true;
            m.color.setScalar(Scenery.SURFACE_LIFT);
            m.userData = { ...like.userData, surface: true };
            if (like.onBeforeCompile) m.onBeforeCompile = like.onBeforeCompile;
            if (like.customProgramCacheKey) m.customProgramCacheKey = like.customProgramCacheKey;
            Scenery.villageSurface = Scenery.atlasMaterial(m);
        }
        return Scenery.villageSurface;
    }

    // A model's parts as a world draws them: its glass smooth, and with the maps its surfaces as one part on the atlas
    // and its body, shutters and lamps as one (a new list; the file's parts are not changed)
    static dress(parts, maps) {
        for (const part of parts) {
            if (part.material && part.material.name === 'glass' && !part.material.userData.glazed) {
                part.material.userData.glazed = true;
                part.material.roughness = Scenery.GLASS_ROUGHNESS;
                part.material.metalness = 0;
                part.material.needsUpdate = true;
            }
        }
        if (!maps) return parts;
        const named = n => parts.filter(p => p.material && p.material.name === n);
        const surfaces = parts.filter(p => p.material && Scenery.SURFACE[p.material.name]);
        // (a shed's two small windows are drawn with its body: a part of their own was a mesh more in the window for
        // four triangles)
        const tris = p => (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3;
        const small = parts.filter(p => p.material && p.material.name === 'glass' && tris(p) <= Scenery.GLASS_OWN_MIN);
        const bodies = parts.filter(p => p.material && (Scenery.BODY_PARTS.includes(p.material.name) || small.includes(p)));
        const rest = parts.filter(p => !surfaces.includes(p) && !bodies.includes(p));
        const like = (named('body')[0] || parts[0]).material;
        const out = [...rest];
        if (bodies.length) out.unshift({ geometry: bodies.length > 1 ? Scenery.mergeParts(bodies) : bodies[0].geometry, material: like });
        if (surfaces.length) {
            for (const p of surfaces) {
                const spec = Scenery.SURFACE[p.material.name];
                p.geometry = p.geometry.clone();
                Scenery.surfaceUv(p.geometry, spec.period, spec.along);
            }
            out.push({ geometry: Scenery.mergeParts(surfaces, p => ({ kind: Scenery.SURFACE[p.material.name].tile })), material: Scenery.surfaceMaterial(like, maps) });
        }
        return out;
    }

    // A house file's walls in its own plan, from its anchors `<house>:walls_min` and `<house>:walls_max` (the corners
    // of its plinth, village_houses.py shell): { x0, x1, z0, z1 }, or null for a file without them
    static wallBoxOf(places, name) {
        const a = places && places.get(`${name}:walls_min`), b = places && places.get(`${name}:walls_max`);
        if (!a || !b) return null;
        return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) };
    }

    // The plinth of a model reaches under its y 0 (its door sill) by this much at least, and nothing else does
    static get PLINTH_UNDER_M() { return 0.3; }

    // A model's walls in its own plan: { x0, x1, z0, z1 } from its file's anchors (wallBox), else of the faces that
    // reach PLINTH_UNDER_M under its y 0 (the plinth stands under every wall), else of all its parts FOOTING_INSET_M in
    // from every side (measured once). (They were the parts named `wall`, the plaster: the barn's only plaster is its
    // chimney's, so it was seated on the land under its chimney, its uphill corner sunk and its downhill side floating)
    static wallsOf(shape) {
        if (!shape.walls) {
            if (shape.wallBox) {
                shape.walls = { ...shape.wallBox };
                return shape.walls;
            }
            const all = new THREE.Box3(), plinth = new THREE.Box3(), v = new THREE.Vector3();
            for (const part of shape.parts) {
                part.geometry.computeBoundingBox();
                all.union(part.geometry.boundingBox);
                const pos = part.geometry.attributes.position;
                for (let i = 0; i < pos.count; i++) if (pos.getY(i) < -Scenery.PLINTH_UNDER_M) plinth.expandByPoint(v.fromBufferAttribute(pos, i));
            }
            const inset = Scenery.FOOTING_INSET_M;
            shape.walls = !plinth.isEmpty() && plinth.max.y < all.min.y + 0.5
                ? { x0: plinth.min.x, x1: plinth.max.x, z0: plinth.min.z, z1: plinth.max.z }
                : { x0: Math.min(all.min.x + inset, (all.min.x + all.max.x) / 2), x1: Math.max(all.max.x - inset, (all.min.x + all.max.x) / 2), z0: Math.min(all.min.z + inset, (all.min.z + all.max.z) / 2), z1: Math.max(all.max.z - inset, (all.min.z + all.max.z) / 2) };
        }
        return shape.walls;
    }

    // The walls of a model drawn at (x, z) turned `turn` and scaled `scale` about its plan point `centre` (the point
    // that stands on x, z): { x, z, heading, along, across } in the world, `along` its model z and `across` its model x
    static wallRect(shape, x, z, turn, scale, centre) {
        const w = Scenery.wallsOf(shape);
        const mx = ((w.x0 + w.x1) / 2 - centre[0]) * scale, mz = ((w.z0 + w.z1) / 2 - centre[1]) * scale;
        const cos = Math.cos(turn), sin = Math.sin(turn);
        return { x: x + mx * cos + mz * sin, z: z - mx * sin + mz * cos, heading: turn, along: (w.z1 - w.z0) * scale, across: (w.x1 - w.x0) * scale };
    }

    // Where the footing of a house standing with its y 0 at `floor` ends, `scale` its model's in height: at the foot of the
    // model's own walls (a plinth's, 0.6 m under y 0; a hut's boards', at it) and FOOTING_LAP_M past it. Carried
    // FOOTING_OVER_M over the floor, it stood over the plinth of a house drawn small, in the plane of the plaster, and all
    // up the far level's walls, which stand in its plane: each fought it in the depth (the owner, 2026-12-31: "z-fighting
    // on the band at the top of the skirt"), as a place 40 km from the origin is held to 4 mm and no offset covers that
    static footTop(home, floor, scale) {
        if (home.footY === undefined) {
            home.footY = 0;
            for (const { geometry } of home.parts) {
                if (!geometry.boundingBox) geometry.computeBoundingBox();
                home.footY = Math.min(home.footY, geometry.boundingBox.min.y);
            }
        }
        return floor + home.footY * scale + Scenery.FOOTING_LAP_M;
    }

    // How a building meets the land under its walls `rect`: { floor, rect, bottom, top, land } with `floor` the height
    // of its model's y 0 and the footing (Scenery.footingMesh) from `bottom`, under the lowest land, up to `top`, into
    // the walls. null where the land under it is not resident.
    // `ring`: metres round the walls whose land the floor stands over too (a house's HOUSE_RING_M), so no land beside a
    // wall stands over its plinth: on a slope the house stands at its uphill land's height and its footing takes the
    // fall, as an Alpine house's cellar does (tools/world/bench.mjs cuts the land round a house of the map level first)
    footing(rect, ring = 0) {
        return WorldStreamer.drain(this.footingSteps(rect, ring));
    }

    // The same in steps
    *footingSteps(rect, ring = 0) {
        const land = yield* this.seatSteps(rect.x, rect.z, rect.heading, rect.along, rect.across);
        // (the ring every metre: the lip a road cuts in the land is narrower than 4 m, and stood over a house's plinth)
        if (!land) return null;
        const round = ring > 0 ? yield* this.seatSteps(rect.x, rect.z, rect.heading, rect.along + 2 * ring, rect.across + 2 * ring, 1) : land;
        if (!round) return null;
        const floor = Math.max(land.high, round.high) - Scenery.FLOOR_SINK_M;
        // A cut between wall samples can show up on the staggered ring. Use both surveys for the base too,
        // without counting the slope outside the walls against the building's height limit.
        const bottom = Math.min(land.low, round.low) - Scenery.FOOTING_UNDER_M;
        return { floor, rect, bottom, top: floor + Scenery.FOOTING_OVER_M, land };
    }

    // The doors of a house's cellar storey (Scenery.doorOf). An Alpine house on a slope shows a storey of stone on its
    // downhill side with a timber door in it, and a garage door where a road reaches that side. Sizes in metres, from real
    // doors: a cellar door 0.9 to 1.0 m wide and 1.85 to 2.0 m high, a garage door 2.4 to 2.8 m wide and 2.1 to 2.25 m
    // high, each under a lintel and between jambs, its lintel's top `head` under the house's floor. So a face takes a
    // cellar door where the plinth shows 2.14 m over the sill and a garage door where it shows 2.45 m
    static get DOOR() {
        return {
            cellar: { width: [0.9, 1.0], height: [1.85, 2.0], lintel: 0.24, jamb: 0.16, swing: 1.2 },
            garage: { width: [2.4, 2.8], height: [2.1, 2.25], lintel: 0.3, jamb: 0.22, swing: 1.2 },
            // under the floor, from a corner, the most the land may fall across the door (a step takes it), the most it
            // may rise over the sill in front within the door's swing (a bank), the step (along the face) of the places tried
            head: 0.05, corner: 0.7, fall: 0.6, bank: 0.15, step: 0.25,
            // a garage's road: looked for out to `reach` metres in front, at most `level` metres over or under its sill
            reach: 6, level: 0.6,
            // a small barred window on a face at least `long` metres, `gap` metres from the door's frame, its sill `over`
            // m over the land under it: `size` [width, height]
            window: { long: 7, gap: 1.2, over: 0.7, size: [0.5, 0.4] }
        };
    }

    // The faces of a footing's walls `rect`: [{ cx, cz, ux, uz, nx, nz, length }] (its middle, the unit along it, the
    // unit out of the house, its length), in the order +along, -along, +across, -across
    static faces(rect) {
        const fx = Math.sin(rect.heading), fz = Math.cos(rect.heading), lx = Math.cos(rect.heading), lz = -Math.sin(rect.heading);
        const a = rect.along / 2, c = rect.across / 2;
        return [
            { cx: rect.x + a * fx, cz: rect.z + a * fz, ux: lx, uz: lz, nx: fx, nz: fz, length: rect.across },
            { cx: rect.x - a * fx, cz: rect.z - a * fz, ux: -lx, uz: -lz, nx: -fx, nz: -fz, length: rect.across },
            { cx: rect.x + c * lx, cz: rect.z + c * lz, ux: -fx, uz: -fz, nx: lx, nz: lz, length: rect.along },
            { cx: rect.x - c * lx, cz: rect.z - c * lz, ux: fx, uz: fz, nx: -lx, nz: -lz, length: rect.along }
        ];
    }

    // The door of a house's cellar storey, by rule, or null (Scenery.DOOR). `foot` is its footing (Scenery.footing),
    // `seed` [x, z] its place for the hash, `others` the footings beside it (no door opens into one), `avoid` the stretches
    // of its faces it keeps clear of ({face, u0, u1}: the front door and its steps, Scenery.frontKeep).
    // The face is the downhill one: of every face and every place along it where a door's frame keeps `corner` from each
    // corner, the one where the plinth shows most over the sill. The sill is the highest land along the door's width at
    // the face and a step out from it, so no land cuts the door, and a stone step goes down to the lowest. No door where
    // the land falls more than `fall` across it, rises over the sill in front within the door's swing (a bank), or where
    // it stands on water, a wall's or a fall's zone or another house. On that face it is a garage door where the face is
    // long enough, the plinth shows a garage door's height and a road (the ride, a side road, a track or a stop's area)
    // is within `reach` in front at its sill's height, else a cellar door. A long face also takes a small barred window.
    // { kind, face, u, width, height, lintel, jamb, sill, step, floor, style, tone, window } with `face` an index into
    // Scenery.faces(foot.rect) and `u` the door's middle along it
    doorOf(foot, seed, others = [], avoid = [], access = undefined) {
        return Scenery.drain(this.doorOfSteps(foot, seed, others, avoid, access));
    }

    // The same in steps, a few places along a face at a time (whole, a house on a steep slope took 11 ms of a frame)
    *doorOfSteps(foot, seed, others = [], avoid = [], access = undefined) {
        const D = Scenery.DOOR;
        const g = this.ground;
        if (!foot || !g || !g.tileHeight) return null;
        const hx = Math.round(seed[0]), hz = Math.round(seed[1]);
        const pick = (range, salt) => range[0] + (range[1] - range[0]) * Scenery.hash(hx, hz, salt);
        const land = (x, z) => {
            const y = g.tileHeight(x, z);
            return y === null || !Number.isFinite(y) ? null : y;
        };
        const blocked = (x, z) => {
            if (this.wetAt(x, z)) return true;
            const kind = g.kindAt ? g.kindAt(x, z) : 'runoff';
            if (kind === 'wall' || kind === 'fall') return true;
            return others.some(o => o !== foot && Scenery.inRect(o.rect, x, z, 0.2));
        };
        const faces = Scenery.faces(foot.rect);
        const at = (f, u, d) => [f.cx + f.ux * u + f.nx * d, f.cz + f.uz * u + f.nz * d];
        // A door of half width `half` (its frame's) at `u` along face `f`: its sill and step (the land along its width at
        // the face and a step out), or null where a tile is not resident
        const sillOf = (f, u, half) => {
            let sill = -Infinity, low = Infinity;
            for (let k = -half; k <= half + 1e-6; k += D.step) {
                for (const d of [0.15, 0.6]) {
                    const y = land(...at(f, u + k, d));
                    if (y === null) return null;
                    sill = Math.max(sill, y);
                    if (d < 0.5) low = Math.min(low, y);
                }
            }
            return { sill, step: low };
        };
        // Whether the door may stand there: the land falls no more than `fall` across it, stays under the sill in front
        // out to its swing, and no point of it or its swing is on water, a wall's or a fall's zone or another house
        const fits = function* (f, u, half, swing, sill, step) {
            // (read again at a finer step, the sill raised to the highest land found: the land between two readings of
            // the first pass stood 0.2 m over a sill)
            for (let k = -half; k <= half + 1e-6; k += 0.1) {
                for (const d of [0.05, 0.15, 0.6]) {
                    const p = at(f, u + k, d);
                    const y = land(...p);
                    if (y === null || blocked(...p)) return null;
                    sill = Math.max(sill, y);
                    if (d < 0.5) step = Math.min(step, y);
                }
            }
            if (sill - step > D.fall) return null;
            for (let d = 0.9, row = 1; d <= swing + 1e-6; d += 0.15, row++) {
                if (row % 4 === 0) yield;
                for (let k = -half; k <= half + 1e-6; k += 0.1) {
                    const p = at(f, u + k, d);
                    const y = land(...p);
                    if (y === null || y > sill + D.bank || blocked(...p)) return null;
                }
            }
            return { sill, step };
        };
        // The place along face `f` (index i) with the most room over the sill, at least `need`; of equal room the one
        // nearest the face's middle, so a door is not pushed to a corner. `also(u, sill)` may refuse a place. (The land is
        // read first, the rest only for the best places: most faces show too little plinth for any door)
        const along = function* (f, i, spec, need, also = () => true) {
            const half = spec.w / 2 + spec.jamb;
            const span = f.length / 2 - half - D.corner;
            if (span < 0) return null;
            const list = [];
            // (on a grid through the face's middle)
            const steps = Math.floor(span / D.step + 1e-6);
            for (let k = -steps; k <= steps; k++) {
                const u = k * D.step;
                if ((k + steps) % 8 === 7) yield;
                const y = land(...at(f, u, 0.15));
                if (y === null || foot.floor - D.head - y < need) continue;
                // (clear of the front door and its steps: `avoid` [{face, u0, u1}])
                if (avoid.some(a => a.face === i && u + half > a.u0 && u - half < a.u1)) continue;
                const s = sillOf(f, u, half);
                if (!s || foot.floor - D.head - s.sill < need) continue;
                list.push({ face: i, u, room: foot.floor - D.head - s.sill, ...s });
            }
            list.sort((p, q) => (Math.abs(p.room - q.room) > 0.05 ? q.room - p.room : Math.abs(p.u) - Math.abs(q.u)));
            for (const c of list) {
                yield;
                const fine = yield* fits(f, c.u, half, spec.swing, c.sill, c.step);
                if (!fine) continue;
                const room = foot.floor - D.head - fine.sill;
                if (room >= need && also(c.u, fine.sill)) return { ...c, ...fine, room };
            }
            return null;
        };
        const cellar = { ...D.cellar, w: pick(D.cellar.width, 61) };
        let low = null;
        for (let i = 0; i < faces.length; i++) {
            const best = yield* along(faces[i], i, cellar, cellar.height[0] + cellar.lintel);
            if (best && (!low || best.room > low.room + 0.05)) low = best;
        }
        if (!low) return null;
        const f = faces[low.face];
        // A garage door where a drive reaches it (Scenery.driveReaches): on that face by the house's own rule, or where the
        // import's record puts it
        const garage = { ...D.garage, w: pick(D.garage.width, 62) };
        let wide = null;
        if (access === undefined) wide = yield* along(f, low.face, garage, garage.height[0] + garage.lintel, (u, sill) => this.driveReaches(f, u, sill));
        else {
            const at = this.driveReaches(null, 0, 0, access, foot);
            if (at) {
                const g2 = faces[at.face];
                const half = garage.w / 2 + garage.jamb;
                const u = Math.max(-(g2.length / 2 - half - D.corner), Math.min(g2.length / 2 - half - D.corner, at.u));
                const need = garage.height[0] + garage.lintel;
                const s0 = g2.length / 2 - half - D.corner >= 0 && !avoid.some(a => a.face === at.face && u + half > a.u0 && u - half < a.u1) ? yield* fits(g2, u, half, garage.swing, at.y, at.y) : null;
                // (its sill at the record's height: the land laid to the drive meets it)
                if (s0 && s0.sill <= at.y + 0.05 && foot.floor - D.head - at.y >= need) wide = { face: at.face, u, room: foot.floor - D.head - at.y, sill: at.y, step: s0.step };
            }
        }
        const door = wide ? { kind: 'garage', spec: garage, ...wide } : { kind: 'cellar', spec: cellar, ...low };
        const spec = door.spec;
        const out = {
            kind: door.kind, face: wide ? wide.face : low.face, u: door.u, width: spec.w, height: Math.min(spec.height[1], door.room - spec.lintel),
            lintel: spec.lintel, jamb: spec.jamb, sill: door.sill, step: door.step, floor: foot.floor,
            // (a garage's leaves are timber boards or a sectional steel door; a cellar door is boarded)
            style: door.kind === 'garage' && Scenery.hash(hx, hz, 63) < 0.5 ? 'panel' : 'boards',
            tone: Math.floor(Scenery.hash(hx, hz, 64) * 1e6),
            window: null
        };
        const fd = faces[out.face];
        // The window: on a long face, toward the far end from the door, its sill over the land under it, its head under
        // the floor
        const W = D.window;
        if (fd.length >= W.long) {
            const half = W.size[0] / 2 + 0.08;
            const u = (out.u > 0 ? -1 : 1) * (fd.length / 2 - D.corner - half - 0.5);
            if (Math.abs(u - out.u) >= out.width / 2 + out.jamb + W.gap + half && !avoid.some(a => a.face === out.face && u + half > a.u0 && u - half < a.u1)) {
                let ground = -Infinity;
                for (const k of [-half, 0, half]) {
                    const y = land(fd.cx + fd.ux * (u + k) + fd.nx * 0.15, fd.cz + fd.uz * (u + k) + fd.nz * 0.15);
                    ground = y === null ? Infinity : Math.max(ground, y);
                }
                const top = foot.floor - D.head - 0.3;
                const bottom = Math.max(ground + W.over, out.sill + out.height - W.size[1] - 0.15);
                if (Number.isFinite(ground) && bottom + W.size[1] <= top) out.window = { u, bottom, width: W.size[0], height: W.size[1] };
            }
        }
        return out;
    }

    // The front doors of the models (tools/blender/village_houses.py `door`, `barn_door`): on the front face (the model's
    // z 0, looking to -z), `x` its middle along it, `width` its leaf's, `sill` its height over the model's y 0. The barn's is
    // its small door beside the wagon door (its `wagon`: Scenery.wagonDoor), the store shed's its double door. A model not
    // named here (the hut, a wall's block, a stand-in) has none
    static get FRONT_DOORS() {
        return {
            house_chalet: { x: -3.9, width: 1.15, sill: 0.14 },
            house_farm: { x: 0, width: 1.25, sill: 0.16 },
            house_inn: { x: 0, width: 1.7, sill: 0.16 },
            house_barn: { x: 3.1, width: 1.05, sill: 0.14, wagon: { x: -3.5, width: 2.8, sill: 0.05 } },
            house_cottage: { x: 2.8, width: 1.15, sill: 0.15 },
            house_oberland: { x: -3.9, width: 1.15, sill: 0.16 },
            house_haslital: { x: 0, width: 1.25, sill: 0.16 },
            house_shingle: { x: 0, width: 1.25, sill: 0.16 },
            house_plank: { x: 2.8, width: 1.15, sill: 0.15 },
            house_flats: { x: 0, width: 1.7, sill: 0.16 },
            house_larch: { x: -3.9, width: 1.15, sill: 0.16 },
            house_duplex: { x: 0, width: 1.25, sill: 0.16 },
            house_works: { x: 3.1, width: 1.05, sill: 0.14, wagon: { x: -3.5, width: 2.8, sill: 0.05 } },
            shed_hay: { x: -1.5, width: 0.95, sill: 0.08 },
            shed_store: { x: 0, width: 2.6, sill: 0.06 }
        };
    }

    // A house's front door in the world (the access paths read it too): { x, z, y, facing: [x, z], width, face, u } with
    // (x, z) the middle of its sill on the walls' face, y the sill's height, `facing` the unit out of the house, `face`
    // the index of that face in Scenery.faces(house.walls) and `u` the door's middle along it; null for a model with none.
    // `house`: a house as Scenery builds it ({home, matrix, walls})
    static frontDoor(house) {
        return Scenery.doorIn(house, house && house.home && Scenery.FRONT_DOORS[house.home.name]);
    }

    // A model's wagon door (the barn's) in the world, as Scenery.frontDoor gives a front door; null for a model with none
    static wagonDoor(house) {
        const spec = house && house.home && Scenery.FRONT_DOORS[house.home.name];
        return Scenery.doorIn(house, spec && spec.wagon);
    }

    // A door of a model (`spec`: {x, width, sill} on its front face) in the world, as Scenery.frontDoor gives it
    static doorIn(house, spec) {
        if (!spec || !house.matrix || !house.walls) return null;
        const e = house.matrix.elements;
        const at = (x, y, z) => [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]];
        const [x, y, z] = at(spec.x, spec.sill, 0);
        const ahead = at(spec.x, spec.sill, -1);
        const len = Math.hypot(ahead[0] - x, ahead[2] - z);
        const facing = [(ahead[0] - x) / len, (ahead[2] - z) / len];
        const faces = Scenery.faces(house.walls);
        let face = 0;
        faces.forEach((f, i) => { if (f.nx * facing[0] + f.nz * facing[1] > faces[face].nx * facing[0] + faces[face].nz * facing[1]) face = i; });
        const f = faces[face];
        const scale = Math.hypot(e[0], e[1], e[2]);
        return { x, z, y, facing, width: spec.width * scale, face, u: (x - f.cx) * f.ux + (z - f.cz) * f.uz };
    }

    // A wagon door's ramp (Scenery.rampOf): earth faced with stone, as an Alpine barn has up to its wagon door, at most
    // `grade` (rise over run), `margin` m wider than the door each side, falling at most `cap` m; a door whose land in
    // front lies no more than STEPS.level under its sill stands on the land
    static get RAMP() {
        return { grade: 0.3, margin: 0.3, cap: 2.0, spread: 1.0 };
    }

    // The ramp up to a door (Scenery.wagonDoor) from the land in front: {ramp: false} on the land; { ramp: true, length,
    // width, grade, drop, lows, rect, door } where its top falls from the sill at `grade` until it meets the land; or
    // {blocked: true} where it would fall past RAMP.cap, stand on water, a road, a wall's or a fall's zone or another
    // mapped building (`plots`; `loose`: water alone stops it), or fall more than RAMP.spread across its width
    rampOf(door, plots = [], loose = false) {
        return WorldStreamer.drain(this.rampOfSteps(door, plots, loose));
    }

    // The same in steps (a door's ramp read whole was 11 ms of a frame)
    *rampOfSteps(door, plots = [], loose = false) {
        const R = Scenery.RAMP, g = this.ground;
        const [nx, nz] = door.facing, ux = -nz, uz = nx;
        const width = door.width + 2 * R.margin;
        const at = (d, k) => [door.x + nx * d + ux * k, door.z + nz * d + uz * k];
        const land = (x, z) => {
            const y = g.tileHeight(x, z);
            return y === null || !Number.isFinite(y) ? null : y;
        };
        const across = (d) => {
            let high = -Infinity, low = Infinity;
            for (let k = -width / 2; k <= width / 2 + 1e-6; k += 0.1) {
                const y = land(...at(d, k));
                if (y === null) return null;
                high = Math.max(high, y);
                low = Math.min(low, y);
            }
            return { high, low };
        };
        let near = Infinity;
        for (let k = -door.width / 2; k <= door.width / 2 + 1e-6; k += 0.1) {
            for (const d of [0.3, 0.6]) {
                const y = land(...at(d, k));
                if (y === null) return { ramp: false, unknown: true };
                near = Math.min(near, y);
            }
        }
        if (door.y - near <= Scenery.STEPS.level) return { ramp: false };
        const open = (x, z) => {
            if (this.wetAt(x, z)) return false;
            if (loose) return true;
            if ((g.kindAt ? g.kindAt(x, z) : 'runoff') !== 'runoff') return false;
            return !plots.some(o => Scenery.inRect(o.rect, x, z, 0.1));
        };
        // Out from the wall until the ramp's top meets the highest land across it
        let length = null;
        const lows = [];
        for (let d = 0.1; d <= R.cap / R.grade + 0.15; d += 0.1) {
            if (lows.length % 3 === 2) yield;
            const a = across(d);
            if (!a) return { blocked: true };
            if (a.high - a.low > R.spread) return { blocked: true };
            lows.push(a.low);
            if (a.high >= door.y - d * R.grade - 0.02) { length = d; break; }
        }
        if (length === null) return { blocked: true };
        for (let d = 0.1; d <= length + 1e-6; d += 0.3) {
            yield;
            for (let k = -width / 2; k <= width / 2 + 1e-6; k += width / 4) if (!open(...at(d, k))) return { blocked: true };
        }
        const rect = { x: door.x + nx * length / 2, z: door.z + nz * length / 2, heading: Math.atan2(nx, nz), along: length, across: width };
        return { ramp: true, length, width, grade: R.grade, drop: length * R.grade, low: Math.min(...lows), rect, door };
    }

    // Triangles of a ramp (Scenery.rampFaces: its top, two sides and its end)
    static get RAMP_TRIANGLES() { return 8; }

    // A ramp's faces (Scenery.rampOf) into `out` as Scenery.doorFaces does: its top falling from the sill to the land, its
    // two sides and its end down into the land, faced with stone at the wall's foot and earth toward the land (one block
    // at either level)
    static rampFaces(out, ramp) {
        const kind = Scenery.SURFACE.stone.tile, door = ramp.door, [nx, nz] = door.facing, ux = -nz, uz = nx;
        const p = (k, y, d) => [door.x + ux * k + nx * d, y, door.z + uz * k + nz * d];
        const push = (quad, normal, colour) => {
            const [a, b, c, d] = quad;
            const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
            const list = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
            for (const q of list) {
                out.positions.push(q[0], q[1], q[2]);
                out.shades.push(colour[0], colour[1], colour[2]);
                out.kinds.push(kind);
                out.turns.push(0);
            }
        };
        const w = ramp.width / 2, L = ramp.length, top = door.y, end = top - L * ramp.grade, low = ramp.low - 0.2;
        const earth = Scenery.DOOR_TONES.ramp, stone = Scenery.DOOR_TONES.stone;
        push([p(-w, top, 0), p(w, top, 0), p(w, end, L), p(-w, end, L)], [nx * ramp.grade, 1, nz * ramp.grade], earth);
        for (const [k, normal] of [[-w, [-ux, 0, -uz]], [w, [ux, 0, uz]]]) push([p(k, low, 0), p(k, low, L), p(k, end, L), p(k, top, 0)], normal, stone);
        push([p(-w, low, L), p(w, low, L), p(w, end, L), p(-w, end, L)], [nx, 0, nz], stone);
    }

    // A front door's steps (Scenery.stepsOf). Real stone steps: risers of at most `rise` m and treads of `run` m, a
    // landing `landing` m deep at the door and `margin` m wider than it each side (at least `wide`), iron rails on both
    // sides from `railFrom` steps. A door whose land in front lies no more than `level` under its sill stands on the
    // land. A flight that would fall more than `most` m is on the wrong face (Scenery.buildTileSteps turns the house),
    // and one of more than `cap` m is not built, nor one whose land falls more than `spread` m across a tread
    static get STEPS() {
        return { rise: 0.18, run: 0.29, landing: 1.2, margin: 0.4, wide: 1.3, railFrom: 4, level: 0.1, most: 2.5, cap: 4.5, rail: 0.9, spread: 0.5, road: 0.6, shy: 0.25 };
    }

    // The steps from a front door (Scenery.frontDoor) down to the land: {flight: false} where the land in front is
    // within STEPS.level of the sill; else { flight: true, n, rise, run, landing, width, drop, high, way, flightFrame,
    // lows, rects, front }: a landing at the sill, and n treads, each `rise` lower, the last riser's foot on the land.
    // The flight goes straight out from the landing, or along the wall from either side of it (as a house on a slope
    // has its steps beside its wall), whichever reaches the land soonest (the straight one unless along the wall saves three steps); `high` where its
    // drop is past STEPS.most. {blocked: true} where no flight of at most STEPS.cap has room: each would stand on water,
    // a road, a wall's or a fall's zone or another mapped building (`plots` [{rect}]), or under land that rises over a
    // tread. `rects` (the landing's and the flight's plan) are solid to the bike. `loose`: only water stops a flight (a
    // door whose side the import chose). `taken`: the plans of the house's other door's steps, which no flight enters;
    // `landing`: the depth of its landing, and of a flight along the wall
    stepsOf(front, plots = [], loose = false, taken = [], landing = Scenery.STEPS.landing) {
        return Scenery.drain(this.stepsOfSteps(front, plots, loose, taken, landing));
    }

    // The same in steps, a few treads at a time (whole, one flight of a high door took 7 ms of a frame)
    *stepsOfSteps(front, plots = [], loose = false, taken = [], landing = Scenery.STEPS.landing) {
        const S = Scenery.STEPS, g = this.ground;
        const [nx, nz] = front.facing, ux = -nz, uz = nx;
        const width = Math.max(S.wide, front.width + 2 * S.margin);
        const land = (x, z) => {
            const y = g.tileHeight(x, z);
            return y === null || !Number.isFinite(y) ? null : y;
        };
        // In the door's frame: d out of the wall, k along it
        const door = (d, k) => [front.x + nx * d + ux * k, front.z + nz * d + uz * k];
        let near = Infinity;
        for (let k = -front.width / 2; k <= front.width / 2 + 1e-6; k += 0.1) {
            for (const d of [0.3, 0.6]) {
                const y = land(...door(d, k));
                if (y === null) return { flight: false, unknown: true };
                near = Math.min(near, y);
            }
        }
        if (front.y - near <= S.level) return { flight: false };
        const open = (x, z) => {
            if (this.wetAt(x, z)) return false;
            // (no flight comes down on a carriageway or its edge, whoever chose the door's side: at km 8.6 of leg 4 one stood
            // in the lane)
            if (this.roads && this.roads.clearance && this.roads.clearance(x, z, S.road + 0.1) < S.road) return false;
            if (taken.some(r => Scenery.inRect(r, x, z, 0.1))) return false;
            if (loose) return true;
            if ((g.kindAt ? g.kindAt(x, z) : 'runoff') !== 'runoff') return false;
            return !plots.some(o => Scenery.inRect(o.rect, x, z, 0.1));
        };
        // The landing, open land under it
        for (let d = 0.1; d <= landing + 0.2 + 1e-6; d += 0.3) for (let k = -width / 2; k <= width / 2 + 1e-6; k += width / 4) if (!open(...door(d, k))) return { blocked: true };
        // A flight from `origin` along the unit `t`, `w` wide about it (`s` the unit across): its treads, or null
        const flightOf = function* (way, origin, t, w) {
            const s = [-t[1], t[0]];
            const p = (a, c) => [origin[0] + t[0] * a + s[0] * c, origin[1] + t[1] * a + s[1] * c];
            const across = (a) => {
                let high = -Infinity, low = Infinity;
                // (every 0.1 m: a way's edge between two wider readings stood 0.19 m over a flight's foot)
                for (let c = -w / 2; c <= w / 2 + 1e-6; c += 0.1) {
                    const y = land(...p(a, c));
                    if (y === null) return null;
                    high = Math.max(high, y);
                    low = Math.min(low, y);
                }
                return { high, low };
            };
            const most = Math.ceil(S.cap / S.rise);
            let n = 0, foot = null;
            for (; ; n++) {
                if (n > most) return null;
                const at = across(n * S.run + 0.15);
                if (!at) return null;
                if (n % 6 === 5) yield;
                foot = at.high;
                if ((front.y - foot) / (n + 1) <= S.rise) break;
            }
            const drop = front.y - foot, rise = drop / (n + 1), length = n * S.run;
            const lows = [];
            for (let k = 1; k <= n; k++) {
                if (k % 3 === 0) yield;
                const mid = across((k - 0.5) * S.run), ends = [across((k - 1) * S.run + 0.05), across(k * S.run - 0.05)];
                // (no land over a tread, and no tread over land that falls across it by more than SPREAD: a flight
                // across a slope stands on the land at one side only)
                if (!mid || ends.some(e => !e) || mid.high > front.y - k * rise + 0.05 || mid.high - mid.low > S.spread) return null;
                lows.push(Math.min(mid.low, ...ends.map(e => e.low)));
            }
            for (let a = 0.1; a <= length + 0.3 + 1e-6; a += 0.3) for (let c = -w / 2; c <= w / 2 + 1e-6; c += w / 4) if (!open(...p(a, c))) return null;
            const rect = { x: origin[0] + t[0] * length / 2, z: origin[1] + t[1] * length / 2, heading: Math.atan2(t[0], t[1]), along: Math.max(length, 0.01), across: w };
            return { way, n, rise, drop, origin, t, w, lows, rect };
        };
        yield;
        const ways = [
            yield* flightOf('out', door(landing, 0), [nx, nz], width),
            // (along the wall: the landing's depth wide, from its side)
            yield* flightOf('right', door(landing / 2, width / 2), [ux, uz], landing),
            yield* flightOf('left', door(landing / 2, -width / 2), [-ux, -uz], landing)
        ].filter(Boolean);
        if (!ways.length) return { blocked: true };
        // (straight out unless along the wall saves three steps)
        ways.sort((p, q) => p.n - q.n - (p.way === 'out' ? 2.5 : 0) + (q.way === 'out' ? 2.5 : 0));
        const fl = ways[0];
        // The landing's land, for its foot
        let landingLow = Infinity;
        for (let d = 0.05; d <= landing + 1e-6; d += landing / 3) for (let k = -width / 2; k <= width / 2 + 1e-6; k += width / 4) landingLow = Math.min(landingLow, land(...door(d, k)));
        const landingRect = { x: front.x + nx * landing / 2, z: front.z + nz * landing / 2, heading: Math.atan2(nx, nz), along: landing, across: width };
        return {
            flight: true, way: fl.way, n: fl.n, rise: fl.rise, run: S.run, landing, width, drop: fl.drop, high: fl.drop > S.most,
            flightFrame: { origin: fl.origin, t: fl.t, w: fl.w }, lows: [landingLow, ...fl.lows], rects: [landingRect, fl.rect], front, rail: fl.n >= S.railFrom
        };
    }

    // The stretch of a face a front door and its steps take, which a cellar door keeps clear of: {face, u0, u1}
    static frontKeep(front, steps) {
        const S = Scenery.STEPS;
        const half = Math.max(S.wide, front.width + 2 * S.margin) / 2 + 0.6;
        let u0 = front.u - half, u1 = front.u + half;
        // (a flight along the wall takes the face as far as it runs; the face's u runs as the door frame's k)
        if (steps && steps.flight && steps.way !== 'out') {
            const reach = steps.n * steps.run;
            if (steps.way === 'right') u1 += reach; else u0 -= reach;
        }
        return { face: front.face, u0, u1 };
    }

    // A front door's steps (Scenery.stepsOf) into `out` as Scenery.doorFaces does. Near: the landing and each step a
    // block of stone from under the land to its tread, its sides down to the land; iron rails on posts each side of a
    // long flight. Far: the landing a block, the flight one wedge
    static stepsFaces(out, steps, level = 'near') {
        const T = Scenery.DOOR_TONES, kind = Scenery.SURFACE.stone.tile;
        const front = steps.front, [nx, nz] = front.facing;
        const push = (quad, normal, colour) => {
            const [a, b, c, d] = quad;
            const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
            const list = n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2] >= 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c];
            for (const q of list) {
                out.positions.push(q[0], q[1], q[2]);
                out.shades.push(colour[0], colour[1], colour[2]);
                out.kinds.push(kind);
                out.turns.push(0);
            }
        };
        // A frame: `o` origin, `t` the unit along (a), `s` the unit across (c); p(a, y, c)
        const frame = (o, t) => {
            const s = [-t[1], t[0]];
            return { p: (a, y, c) => [o[0] + t[0] * a + s[0] * c, y, o[1] + t[1] * a + s[1] * c], T: [t[0], 0, t[1]], S: [s[0], 0, s[1]] };
        };
        // A block from a0 to a1 along, c0 to c1 across, y0 to y1, with the faces named: f (the a1 end), b (the a0 end),
        // l (c0), r (c1), t (top)
        const block = (F, a0, a1, c0, c1, y0, y1, colour, sides) => {
            const { p } = F, neg = v => [-v[0], -v[1], -v[2]];
            if (sides.includes('f')) push([p(a1, y0, c0), p(a1, y0, c1), p(a1, y1, c1), p(a1, y1, c0)], F.T, colour);
            if (sides.includes('b')) push([p(a0, y0, c0), p(a0, y0, c1), p(a0, y1, c1), p(a0, y1, c0)], neg(F.T), colour);
            if (sides.includes('l')) push([p(a0, y0, c0), p(a1, y0, c0), p(a1, y1, c0), p(a0, y1, c0)], neg(F.S), colour);
            if (sides.includes('r')) push([p(a0, y0, c1), p(a1, y0, c1), p(a1, y1, c1), p(a0, y1, c1)], F.S, colour);
            if (sides.includes('t')) push([p(a0, y1, c0), p(a1, y1, c0), p(a1, y1, c1), p(a0, y1, c1)], [0, 1, 0], colour);
            if (sides.includes('u')) push([p(a0, y0, c0), p(a1, y0, c0), p(a1, y0, c1), p(a0, y0, c1)], [0, -1, 0], colour);
        };
        const stone = T.stone, top = front.y, w = steps.width / 2;
        const D = frame([front.x, front.z], [nx, nz]);
        const fl = steps.flightFrame, F = frame(fl.origin, fl.t), fw = fl.w / 2;
        const length = steps.n * steps.run;
        const out1 = steps.way === 'out';
        // The landing (its end the flight starts from left open where the flight's first step stands against it)
        block(D, 0, steps.landing, -w, w, steps.lows[0] - 0.2, top, stone, out1 && steps.n ? 'lrt' : steps.way === 'right' && steps.n ? 'flt' : steps.way === 'left' && steps.n ? 'frt' : 'flrt');
        if (!steps.n) return;
        const low = Math.min(...steps.lows) - 0.2;
        if (level === 'far') {
            const last = top - steps.n * steps.rise;
            const { p } = F;
            push([p(0, top, -fw), p(0, top, fw), p(length, last, fw), p(length, last, -fw)], [0, 1, 0], stone);
            push([p(length, low, -fw), p(length, low, fw), p(length, last, fw), p(length, last, -fw)], F.T, stone);
            for (const [c, normal] of [[-fw, [-F.S[0], 0, -F.S[2]]], [fw, F.S]]) push([p(0, low, c), p(length, low, c), p(length, last, c), p(0, top, c)], normal, stone);
            return;
        }
        for (let k = 1; k <= steps.n; k++) {
            const a0 = (k - 1) * steps.run;
            const v = 0.94 + 0.12 * Scenery.hash(Math.round(front.x), Math.round(front.z), 70 + k);
            // (a flight along the wall has its wall side against the house: not drawn)
            const sides = steps.way === 'right' ? 'flt' : steps.way === 'left' ? 'frt' : 'flrt';
            // (the tread worn paler than its riser, so each step reads at its nosing)
            const tone = [stone[0] * v, stone[1] * v, stone[2] * v];
            // (and a tread slab 0.05 m thick over it, standing 0.03 m out over the riser below: its nosing)
            const y = top - k * steps.rise;
            block(F, a0, a0 + steps.run, -fw, fw, steps.lows[k] - 0.2, y - 0.05, tone.map(c => c * 0.82), sides.replace('t', ''));
            block(F, a0, a0 + steps.run + 0.03, -fw, fw, y - 0.05, y, tone.map(c => c * 1.12), sides.includes('r') && sides.includes('l') ? 'flrtu' : sides.includes('r') ? 'frtu' : 'fltu');
        }
        if (!steps.rail) return;
        // The rails: a post at the flight's head and one at its foot (and one between on a long flight), a rail over
        // them RAIL high over the treads' nosing, on each open side
        const R = Scenery.STEPS.rail, iron = T.iron;
        const bar = (a, b, size) => {
            // A square bar from a to b, each [along, y, across] in the flight's frame
            const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
            const vertical = Math.abs(dir[1]) > Math.hypot(dir[0], dir[2]);
            const s1 = vertical ? [1, 0, 0] : [0, 1, 0], s2 = vertical ? [0, 0, 1] : [0, 0, 1];
            const c = (q, i, j) => F.p(q[0] + (s1[0] * i + s2[0] * j) * size, q[1] + (s1[1] * i + s2[1] * j) * size, q[2] + (s1[2] * i + s2[2] * j) * size);
            const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
            for (let r = 0; r < 4; r++) {
                const [i0, j0] = ring[r], [i1, j1] = ring[(r + 1) % 4];
                const m = [(s1[0] * (i0 + i1) + s2[0] * (j0 + j1)) / 2, (s1[1] * (i0 + i1) + s2[1] * (j0 + j1)) / 2, (s1[2] * (i0 + i1) + s2[2] * (j0 + j1)) / 2];
                push([c(a, i0, j0), c(a, i1, j1), c(b, i1, j1), c(b, i0, j0)], [F.T[0] * m[0] + F.S[0] * m[2], m[1], F.T[2] * m[0] + F.S[2] * m[2]], iron);
            }
        };
        const nosing = a => top - Math.max(0, Math.min(steps.n, Math.ceil(a / steps.run - 1e-6))) * steps.rise;
        const posts = [0.1, length - 0.15];
        if (steps.n >= 5) posts.splice(1, 0, (posts[0] + posts[1]) / 2);
        const sides = steps.way === 'out' ? [-fw + 0.06, fw - 0.06] : steps.way === 'right' ? [-fw + 0.06] : [fw - 0.06];
        for (const c of sides) {
            for (const a of posts) bar([a, nosing(a), c], [a, nosing(a) + R + 0.03, c], 0.025);
            const a = posts[0], b = posts[posts.length - 1];
            bar([a - 0.05, nosing(a) + R, c], [b + 0.05, nosing(b) + R, c], 0.022);
        }
    }

    // Triangles of a front door's steps at a level
    static stepsTriangles(steps, level = 'near') {
        const out = { positions: [], shades: [], kinds: [], turns: [] };
        Scenery.stepsFaces(out, steps, level);
        return out.positions.length / 9;
    }

    // Whether a drive reaches a garage door at `u` along face `f` at its sill's height: the one question a garage door asks
    // of a house's access (the owner, 2026-11-30: every building has a path to its road or track, and a garage in the
    // apron a drive to it). Until the import gives each house its access record (drives and paths, alex/access), it is
    // this rule: a road (the ride, a side road, a track or a stop's area) lies within DOOR.reach in front of the door,
    // at its sill's height within DOOR.level, the nearest road met going out
    // With the import's record (`access`, js/world/access.js `house`; null for a building it has none for), the garage is
    // where the record puts one a drive reaches (`garage.reach`): {face, u, y} on the footing `foot`'s faces, or null
    driveReaches(f, u, sill, access = undefined, foot = null) {
        if (access !== undefined) {
            const gar = access && access.garage;
            if (!gar || !gar.reach || !foot) return null;
            const hx = Math.sin(gar.facing), hz = Math.cos(gar.facing);
            const faces = Scenery.faces(foot.rect);
            let face = 0;
            faces.forEach((q, i) => { if (q.nx * hx + q.nz * hz > faces[face].nx * hx + faces[face].nz * hz) face = i; });
            const q = faces[face];
            return { face, u: (gar.x - q.cx) * q.ux + (gar.z - q.cz) * q.uz, y: gar.y };
        }
        const D = Scenery.DOOR, g = this.ground;
        // (no road band within reach of the face at all: none to look for)
        if (this.roads && this.roads.clearance(f.cx + f.ux * u, f.cz + f.uz * u, D.reach + 1) > D.reach) return false;
        for (let d = 1; d <= D.reach + 1e-6; d += 0.5) {
            const x = f.cx + f.ux * u + f.nx * d, z = f.cz + f.uz * u + f.nz * d;
            let y = g.sideRoadY ? g.sideRoadY(x, z, 0.3) : null;
            if (y === null && g.route && g.route.points && g.locate) {
                const loc = g.locate(x, z, null, this.doorLoc || (this.doorLoc = {}));
                if (loc && Number.isFinite(loc.lateral) && Math.abs(loc.lateral) <= loc.width / 2 + 0.3) y = loc.roadY;
            }
            if (y !== null && Number.isFinite(y)) return Math.abs(y - sill) <= D.level;
        }
        return false;
    }

    // Whether two plans {x, z, heading, along, across} meet, by the separating axes (`gap` m apart is meeting)
    static rectsMeet(p, q, gap = 0.05) {
        const axes = r => [[Math.sin(r.heading), Math.cos(r.heading), r.along / 2], [Math.cos(r.heading), -Math.sin(r.heading), r.across / 2]];
        const P = axes(p), Q = axes(q);
        return [...P, ...Q].every(([x, z]) => {
            const half = R => R.reduce((n, [u, v, h]) => n + Math.abs(u * x + v * z) * h, 0);
            return Math.abs((p.x - q.x) * x + (p.z - q.z) * z) < half(P) + half(Q) + gap;
        });
    }

    // Whether (x, z) is in a rectangle {x, z, heading, along, across}, `margin` metres to spare
    static inRect(r, x, z, margin = 0) {
        const dx = x - r.x, dz = z - r.z, s = Math.sin(r.heading), c = Math.cos(r.heading);
        return Math.abs(dx * s + dz * c) <= r.along / 2 + margin && Math.abs(dx * c - dz * s) <= r.across / 2 + margin;
    }

    // Whether (x, z), `radius` round it, is on a place that stands from the photos (js/world/sights.js) or a stop's hard
    // standing: the folder's cover knows neither where a stop was moved since its import
    standsOnSight(x, z, radius = 0) {
        if (typeof Stands !== 'undefined' && Stands.holds(x, z, radius)) return true;
        if (typeof WorldSights === 'undefined' || !this.stageId) return false;
        if (this.sightPlots === undefined) this.sightPlots = WorldSights.plotsOf(this.stageId);
        if (!this.sightPlots.length) return false;
        if (this.sightPlots.some(r => Scenery.inRect({ ...r, along: r.along + 2 * radius, across: r.across + 2 * radius }, x, z))) return true;
        return !!(this.ground.stopAreas && this.ground.stopAreas.some(area => area.holds(x, z, radius)));
    }

    // Whether open ground at (x, z) is clear of road, bench and wall, and dry, and a thing of plan radius `radius`
    // there keeps `margin` clear of every road band (the zone layer is 8 m nodes and knows only the side roads drawn
    // so far; the bands are every sample's own width)
    clear(x, z, radius = 0, margin = 0) {
        if (this.standsOnSight(x, z, radius)) return false;
        const g = this.ground;
        const around = Scenery.ROAD_CLEAR_M;
        for (const [dx, dz] of [[0, 0], [around, 0], [-around, 0], [0, around], [0, -around]]) {
            if (g.kindAt(x + dx, z + dz) !== 'runoff' || g.tileZone(x + dx, z + dz) === WorldData.ZONE.water) return false;
        }
        // (nor in a stream: its foot, not its crown, which may hang over the water)
        if (this.data && this.data.streams && Streams.wet(this.data.streams.beds || this.data.streams, x, z, Math.min(radius, 0.8))) return false;
        return this.clearOfRoad(x, z, radius, margin);
    }

    // Whether the graphics card picks the trees drawn (js/gpu/forest.js) in place of rankTrees
    static onCard() { return typeof GpuForest !== 'undefined' && GpuForest.on(); }

    // Tree sites of a tile: [{x, y, z, shape, scale, turn}] in cell order, capped
    treeSites(tile, cover) {
        return Scenery.drain(this.treeSitesSteps(tile, cover));
    }

    // A build in steps (a generator) run to its end: its result (WorldStreamer.drain)
    static drain(steps) {
        let step = steps.next();
        while (!step.done) step = steps.next();
        return step.value;
    }

    // The share of the open wood's trees that stand in alder scrub (TerrainMesh.isScrub); the rest there are bushes
    static get SCRUB_TREES() { return 0.4; }

    // The same in steps, a row of cells at a time (WorldStreamer: a build no frame waits on whole)
    *treeSitesSteps(tile, cover) {
        const sites = [];
        if (!cover) return sites;
        const n = WorldData.COVER_N;
        const cell = WorldData.TILE_M / n;
        for (let cj = 0; cj < n; cj++) {
            yield;
            for (let ci = 0; ci < n; ci++) {
                const cls = cover[cj * n + ci];
                const chance = cls === 1 ? 0.55 : cls === 2 ? 0.2 : cls === 5 ? 0.025 : 0;
                if (!chance) continue;
                const ix = tile.tx * n + ci, iz = tile.tz * n + cj;
                // (a place read from the aerial picture has its own plants: Grove)
                if (typeof Grove !== 'undefined' && this.data && Grove.holds(this.data.groves, (tile.tx * n + ci + 0.5) * cell, (tile.tz * n + cj + 0.5) * cell)) continue;
                // (a wood's cell may hold a second, younger tree: one tree to 465 m2 was a park, not a wood)
                for (let second = 0; second < (cls === 1 ? 2 : 1); second++) {
                    const h = k => Scenery.hash(ix, iz, second ? 350 + k : k);
                    if (h(1) >= (second ? Scenery.YOUNG_TREES : chance)) continue;
                    const x = tile.tx * WorldData.TILE_M + (ci + h(2)) * cell;
                    const z = tile.tz * WorldData.TILE_M + (cj + h(3)) * cell;
                    // (no tree or bush on a town's paving: TownGround)
                    if (this.ground.town && this.ground.town.pavedShare(x, z) > 0) continue;
                    if (typeof Airbase !== 'undefined' && Airbase.covers(x, z)) continue;
                    const y = this.ground.tileHeight(x, z);
                    if (y === null || y > 2300 || TerrainMesh.sheerAt(tile.tx, tile.tz, x, z, (a, b) => this.ground.tileHeight(a, b))) continue;
                    const roll = h(4), scrub = TerrainMesh.isScrub(cls, y);
                    const kind = cls === 5 ? 'bush' : y > 1750 || roll < 0.6 ? (cls === 2 && (roll < 0.2 || (scrub && roll > Scenery.SCRUB_TREES)) ? 'bush' : 'conifer') : 'broadleaf';
                    const shapes = this.shapesOf(kind);
                    if (!shapes.length) continue;
                    const shape = Scenery.pickShape(shapes, h(5), y);
                    // (a green alder is taller than a rider, twice an alpine rose)
                    const scale = (second ? 0.5 + 0.5 * h(6) : 0.8 + 0.6 * h(6)) * (scrub && kind === 'bush' ? 1.8 : 1);
                    // Each tree its own girth and its own green: a crown 0.88 to 1.12 as wide for its height, and a tint
                    // (Scenery.treeTint) darker or lighter and toward yellow or blue
                    const width = 0.88 + 0.24 * h(8);
                    // The whole crown keeps clear of every road band, not only the trunk
                    if (!this.clear(x, z, Scenery.planRadius(shape) * scale * Math.max(1, width), Scenery.CLEAR_M.tree)) continue;
                    sites.push({ x, y, z, shape, scale, width, turn: h(7) * Math.PI * 2, tint: Scenery.treeTint(h(9), h(10)) });
                }
            }
        }
        return sites;
    }

    // The trees people plant and the ones that follow water: a village stood bare on its grass and its paving, and every photo of one is
    // half trees (Lauterbrunnen, Grindelwald, the shore by Iseltwald). `each` a house: that many places tried round it,
    // `gapM` clear of every wall; `shore` and `stream` the share of the grass cells beside a lake or within `streamM` of
    // a brook that carry one; `row` the share along the rows between the valley's fields (a line `rowWide` of the noise
    // either side); none over topM, none within stopM of a stop (its view is kept)
    static get GARDEN() { return { each: 7, share: 0.7, gapM: 2, outM: 13, topM: 1650, shore: 0.5, stream: 0.5, streamM: 9, waterTopM: 1400, row: 0.62, rowWide: 0.03, rowTopM: 1250, stopM: 14, viewM: 60 }; }

    *gardenSitesSteps(tile, cover) {
        const G = Scenery.GARDEN, M = WorldData.TILE_M, sites = [], list = (this.data && this.data.buildings) || [];
        if (!this.gardenHouses || this.gardenHouses.list !== list) {
            const cells = new Map();
            for (const b of list) {
                const key = `${Math.floor(b.x / 64)},${Math.floor(b.z / 64)}`;
                if (cells.has(key)) cells.get(key).push(b); else cells.set(key, [b]);
            }
            this.gardenHouses = { list, cells };
        }
        const stops = this.ground.stopAreas || [];
        const bare = (x, z, metres) => stops.some(a => a.edgeDistance && a.edgeDistance(x, z) < metres);
        // (every house within reach, drawn or not: which are drawn changes with the ride, a tree stays)
        const free = (x, z, gap) => {
            const ci = Math.floor(x / 64), cj = Math.floor(z / 64);
            for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
                for (const b of this.gardenHouses.cells.get(`${ci + i},${cj + j}`) || []) if (Scenery.inRect({ x: b.x, z: b.z, heading: b.heading, along: Math.max(b.w, b.d), across: Math.max(b.w, b.d) }, x, z, gap)) return false;
            }
            return true;
        };
        const plant = (x, z, kind, salt, low, stopM) => {
            const ix = Math.round(x * 10), iz = Math.round(z * 10), h = k => Scenery.hash(ix, iz, salt + k);
            const y = this.ground.tileHeight(x, z);
            if (y === null || y > low || bare(x, z, stopM) || TerrainMesh.sheerAt(tile.tx, tile.tz, x, z, (a, b) => this.ground.tileHeight(a, b))) return;
            const shapes = this.shapesOf(kind);
            if (!shapes.length) return;
            const shape = Scenery.pickShape(shapes, h(5), y), scale = kind === 'broadleaf' ? 0.5 + 0.5 * h(6) : kind === 'conifer' ? 0.5 + 0.4 * h(6) : 0.9 + 0.8 * h(6), width = 0.95 + 0.3 * h(8);
            const crown = Scenery.planRadius(shape) * scale * Math.max(1, width);
            if (!free(x, z, Math.max(G.gapM, crown * 0.7)) || sites.some(t => Math.hypot(t.x - x, t.z - z) < 2.5 + crown * 0.5)) return;
            if (!this.clear(x, z, crown, Scenery.CLEAR_M.tree)) return;
            sites.push({ x, y, z, shape, scale, width, turn: h(7) * Math.PI * 2, tint: Scenery.treeTint(h(9), h(10)) });
        };
        for (const b of list) {
            if (b.x < tile.tx * M || b.x >= (tile.tx + 1) * M || b.z < tile.tz * M || b.z >= (tile.tz + 1) * M || b.kind === 4) continue;
            yield;
            const bx = Math.round(b.x), bz = Math.round(b.z), half = Math.max(b.w, b.d) / 2;
            for (let k = 0; k < G.each; k++) {
                const h = n => Scenery.hash(bx, bz, 200 + k * 10 + n);
                if (h(0) >= G.share) continue;
                const way = (k + h(1)) / G.each * Math.PI * 2, out = half + G.gapM + h(2) * G.outM;
                plant(b.x + Math.sin(way) * out, b.z + Math.cos(way) * out, h(3) < 0.5 ? 'broadleaf' : h(3) < 0.88 ? 'bush' : 'conifer', 240, G.topM, G.stopM);
            }
        }
        if (!cover) return sites;
        const n = WorldData.COVER_N, cell = M / n, water = (i, j) => i >= 0 && j >= 0 && i < n && j < n && cover[j * n + i] === 7;
        const beds = this.data && this.data.streams && (this.data.streams.beds || this.data.streams);
        for (let cj = 0; cj < n; cj++) {
            yield;
            for (let ci = 0; ci < n; ci++) {
                if (cover[cj * n + ci] !== 5) continue;
                const ix = tile.tx * n + ci, iz = tile.tz * n + cj, roll = Scenery.hash(ix, iz, 21);
                if (roll >= Math.max(G.shore, G.stream, G.row)) continue;
                const x = tile.tx * M + (ci + Scenery.hash(ix, iz, 22)) * cell, z = tile.tz * M + (cj + Scenery.hash(ix, iz, 23)) * cell;
                const shore = water(ci - 1, cj) || water(ci + 1, cj) || water(ci, cj - 1) || water(ci, cj + 1);
                const row = roll < G.row && Math.abs(LandShade.noise(x, z, 210, 31) - 0.5) < G.rowWide && LandShade.noise(x, z, 700, 32) > 0.4;
                if (!row && !(shore && roll < G.shore) && !(beds && roll < G.stream && Streams.wet(beds, x, z, G.streamM))) continue;
                plant(x, z, Scenery.hash(ix, iz, 24) < 0.75 ? 'broadleaf' : 'bush', 260, row ? G.rowTopM : G.waterTopM, shore ? G.viewM : G.stopM);
            }
        }
        return sites;
    }

    // The stones in the rivers' beds and along the lakes' edges: the photos' rivers run round grey boulders, and their
    // lakes end in a line of blocks. A river of riverM or more has one every `every` metres (steeper than `steep` it has
    // washed them down), somewhere across its bed; a shore has `shore` a height node along its line
    static get WET_STONES() { return { riverM: 3, every: 2.6, steep: 0.5, river: [0.3, 1.3], shore: 0.75, shoreM: [0.4, 1.0], stopM: 12 }; }
    waterStones(tile) {
        const W = Scenery.WET_STONES, sites = [], g = this.ground, M = WorldData.TILE_M, streams = this.data && this.data.streams;
        const stops = g.stopAreas || [];
        const put = (x, z, size, turn, sunk, water) => {
            if (g.kindAt(x, z) !== 'runoff' || stops.some(a => a.edgeDistance && a.edgeDistance(x, z) < W.stopM)) return;
            if (!water && streams && Streams.wet(streams.beds || streams, x, z, 0.8)) return;
            if (typeof WorldSights !== 'undefined' && this.standsOnSight(x, z, size)) return;
            const y = g.tileHeight(x, z);
            if (y === null || !this.clearOfRoad(x, z, size * Math.hypot(1.3, 1), Scenery.CLEAR_M.boulder)) return;
            // (worn by the water: flatter and longer than a block fallen from a wall)
            sites.push({ x, y: y - sunk * size, z, size, turn, flat: 0.62, long: 1 + 0.35 * Scenery.hash(Math.round(x * 10), Math.round(z * 10), 340) });
        };
        for (const [r, first, last] of (streams && streams.tiles && streams.tiles.get(tile.key)) || []) {
            const run = streams.runs[r];
            let past = 0;
            for (let i = first; i < last; i++) {
                const long = Math.hypot(run.x[i + 1] - run.x[i], run.z[i + 1] - run.z[i]), h = k => Scenery.hash(Math.round(run.x[i] * 4), Math.round(run.z[i] * 4), 300 + k);
                past += long;
                if (past < W.every * (0.6 + 0.8 * h(0))) continue;
                past = 0;
                if (run.width[i] < W.riverM || run.slope[i] > W.steep) continue;
                // (more of them to its sides, where the water is slow)
                const t = h(1), side = (h(2) < 0.5 ? -1 : 1) * (0.25 + 0.8 * Math.sqrt(h(3))) * run.width[i] / 2;
                const size = W.river[0] + (W.river[1] - W.river[0]) * h(4) ** 2;
                put(run.x[i] + (run.x[i + 1] - run.x[i]) * t + run.sx[i] * side, run.z[i] + (run.z[i + 1] - run.z[i]) * t + run.sz[i] * side, size, h(5) * Math.PI * 2, 0.05, true);
            }
        }
        const grid = tile.zones, n = Math.round(M / WorldData.CELL_M) + 1;
        if (grid && grid.length === n * n && grid.includes(WorldData.ZONE.water)) {
            const wet = (i, j) => grid[j * n + i] === WorldData.ZONE.water, C = WorldData.CELL_M;
            for (let j = 0; j + 1 < n; j++) for (let i = 0; i + 1 < n; i++) {
                for (const [di, dj] of [[1, 0], [0, 1]]) {
                    if (wet(i, j) === wet(i + di, j + dj)) continue;
                    const h = k => Scenery.hash(tile.tx * (n - 1) + i, tile.tz * (n - 1) + j, 320 + di * 10 + k);
                    if (h(0) >= W.shore) continue;
                    // (on the land's side of the line between the two)
                    const t = wet(i, j) ? 0.55 + 0.25 * h(1) : 0.45 - 0.25 * h(1), slip = h(2) - 0.5;
                    put(tile.tx * M + (i + di * t + dj * slip) * C, tile.tz * M + (j + dj * t + di * slip) * C, W.shoreM[0] + (W.shoreM[1] - W.shoreM[0]) * h(3), h(4) * Math.PI * 2, 0.1, true);
                }
            }
        }
        return sites;
    }

    // Boulder sites of a tile: [{x, y, z, size, turn}] on rock and scree cells clear of the roads
    boulderSites(tile, cover) {
        const sites = this.waterStones(tile);
        if (typeof Grove !== 'undefined') sites.push(...Grove.stones(this, tile));
        if (!cover) return sites;
        const n = WorldData.COVER_N;
        const cell = WorldData.TILE_M / n;
        for (let cj = 0; cj < n; cj++) {
            for (let ci = 0; ci < n; ci++) {
                const cls = cover[cj * n + ci];
                const chance = cls === 4 ? 0.14 : cls === 3 ? 0.06 : 0;
                if (!chance) continue;
                const ix = tile.tx * n + ci, iz = tile.tz * n + cj;
                if (Scenery.hash(ix, iz, 31) >= chance) continue;
                const x = tile.tx * WorldData.TILE_M + (ci + Scenery.hash(ix, iz, 32)) * cell;
                const z = tile.tz * WorldData.TILE_M + (cj + Scenery.hash(ix, iz, 33)) * cell;
                const size = 0.8 + 2.2 * Scenery.hash(ix, iz, 34) ** 2;
                // A boulder is drawn 1.3 by 1 times its size in plan (buildTile)
                if (!this.clear(x, z, size * Math.hypot(1.3, 1), Scenery.CLEAR_M.boulder)) continue;
                const y = this.ground.tileHeight(x, z);
                if (y === null) continue;
                // (it lies with the slope, not upright on it, and as deep as its foot downhill needs)
                const gx = ((this.ground.tileHeight(x + 1, z) ?? y) - (this.ground.tileHeight(x - 1, z) ?? y)) / 2, gz = ((this.ground.tileHeight(x, z + 1) ?? y) - (this.ground.tileHeight(x, z - 1) ?? y)) / 2;
                const lean = { x: gx * 0.8 + 0.5 * (Scenery.hash(ix, iz, 37) - 0.5), z: gz * 0.8 + 0.5 * (Scenery.hash(ix, iz, 38) - 0.5) };
                sites.push({ x, y: y - 0.3 - 0.32 * size, z, size, lean, flat: 0.65 + 0.5 * Scenery.hash(ix, iz, 39), turn: Scenery.hash(ix, iz, 35) * Math.PI * 2 });
            }
        }
        return sites;
    }

    // A boulder: a broken block of granite. Each of BOULDER_SHAPES shapes is cut (Scenery.clipSolid) by three pairs of
    // cracks near square to each other and BOULDER_PLANES across its corners, then stood in the box the icosahedron it replaces had (a metre across, y -0.55 to
    // 1.45). So the stone is flat faces meeting in sharp edges, as a broken block is, not a ball. Each face is its own
    // grey: lighter where it looks up at the sky and the weather has bleached it, darker under. Flat shaded, in vertex colours; 28 to 30 triangles, and BOULDER_CAP draws as many triangles of them as of
    // the icosahedra of 20, so the trees keep their share of the cap (a block cut by thirteen planes was 48 to 60
    // triangles, and with a lower cap cost the Tremola about 100 far trees at km 4)
    static get BOULDER_SHAPES() { return 3; }
    static get BOULDER_PLANES() { return 4; }
    static boulderPart(shape = 0) {
        Scenery.boulders = Scenery.boulders || [];
        if (!Scenery.boulders[shape]) {
            const h = k => Scenery.hash(shape + 1, k, 97);
            const V = (x, y, z) => new THREE.Vector3(x, y, z);
            // A block between three pairs of cracks near square to each other, each face off square by its own few degrees
            // and at its own reach, with BOULDER_PLANES corners broken off
            let faces = Scenery.cube(3);
            const planes = [];
            const ways = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
            ways.forEach(([x, y, z], k) => planes.push({ n: V(x + 0.55 * (h(60 + k) - 0.5), y + 0.5 * (h(70 + k) - 0.5), z + 0.55 * (h(80 + k) - 0.5)).normalize(), d: 0.62 + 0.38 * h(90 + k) }));
            for (let k = 0; k < Scenery.BOULDER_PLANES; k++) {
                const u = (k + 0.7 * h(k * 3)) / Scenery.BOULDER_PLANES * Math.PI * 2, v = Math.acos(0.75 - 0.9 * h(k * 3 + 1));
                planes.push({ n: V(Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)), d: 0.72 + 0.16 * h(k * 3 + 2) });
            }
            for (const plane of planes) faces = Scenery.clipSolid(faces, plane.n, plane.d);
            // Into the icosahedron's box: a metre in radius across, from y -0.55 to 1.45
            let reach = 0, lo = Infinity, hi = -Infinity;
            for (const f of faces) for (const p of f) { reach = Math.max(reach, Math.hypot(p.x, p.z)); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
            const positions = [], colours = [];
            const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
            const middle = new THREE.Vector3(), mid = new THREE.Vector3();
            let count = 0;
            for (const f of faces) for (const p of f) { middle.add(p); count++; }
            middle.divideScalar(count);
            faces.forEach((f, k) => {
                // Each face wound to look out of the stone (the solid is convex: away from its middle)
                mid.set(0, 0, 0);
                for (const p of f) mid.add(p);
                mid.divideScalar(f.length).sub(middle);
                const turn = f[1].clone().sub(f[0]).cross(f[2].clone().sub(f[0])).dot(mid) < 0;
                const ps = (turn ? f.slice().reverse() : f).map(p => [p.x / reach, -0.55 + (p.y - lo) / (hi - lo) * 2, p.z / reach]);
                a.fromArray(ps[0]); b.fromArray(ps[1]); c.fromArray(ps[2]);
                const up = b.clone().sub(a).cross(c.clone().sub(a)).normalize().y;
                // A grey for each face by the way it looks, as sRGB (Graphics.fixColorSpaces decodes float colours)
                const grey = 0.41 + 0.08 * Math.max(0, up) - 0.08 * Math.max(0, -up) + 0.06 * (h(100 + k) - 0.5);
                const rgb = [grey * 1.01, grey, grey * 0.97];
                for (let i = 1; i + 1 < ps.length; i++) for (const p of [ps[0], ps[i], ps[i + 1]]) { positions.push(...p); colours.push(...rgb); }
            });
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
            geometry.computeVertexNormals();
            geometry.computeBoundingSphere();
            Scenery.boulders[shape] = { geometry, material: Scenery.boulderMaterial(), triangles: positions.length / 9 };
        }
        return Scenery.boulders[shape];
    }

    // A cube of half width w as clipSolid's faces
    static cube(w) {
        const p = (x, y, z) => new THREE.Vector3(x * w, y * w, z * w);
        return [
            [p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1)], [p(1, -1, -1), p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1)],
            [p(1, -1, 1), p(1, -1, -1), p(1, 1, -1), p(1, 1, 1)], [p(-1, -1, -1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1)],
            [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)], [p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), p(-1, -1, 1)]
        ];
    }

    // A convex solid (faces: lists of points, each wound anticlockwise seen from outside) cut by the plane n . p = d,
    // keeping the side under it: each face clipped, and the cut closed by a face of its own
    static clipSolid(faces, n, d) {
        const out = [], cut = [];
        for (const f of faces) {
            const kept = [];
            for (let i = 0; i < f.length; i++) {
                const p = f[i], q = f[(i + 1) % f.length], dp = n.dot(p) - d, dq = n.dot(q) - d;
                if (dp <= 0) kept.push(p);
                if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
                    const x = p.clone().lerp(q, dp / (dp - dq));
                    kept.push(x);
                    cut.push(x);
                }
            }
            if (kept.length >= 3) out.push(kept);
        }
        const points = [];
        for (const p of cut) if (!points.some(q => q.distanceTo(p) < 1e-6)) points.push(p);
        if (points.length < 3) return out;
        const centre = points.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(points.length);
        const u = new THREE.Vector3(Math.abs(n.x) > 0.9 ? 0 : 1, Math.abs(n.x) > 0.9 ? 1 : 0, 0);
        u.sub(n.clone().multiplyScalar(n.dot(u))).normalize();
        const v = n.clone().cross(u);
        const angle = p => { const r = p.clone().sub(centre); return Math.atan2(r.dot(v), r.dot(u)); };
        out.push(points.sort((p, q) => angle(p) - angle(q)));
        return out;
    }

    static boulderMaterial() {
        // (the stone of the crags by the road: with a hewn stone's even face each side of a boulder was a sheet of card)
        if (!Scenery.boulderLit) {
            Scenery.boulderLit = typeof Roadside !== 'undefined' && Roadside.rockMaterial ? Roadside.rockMaterial({ reach: 1e5, seen: 1e5, whole: 2000 }, false, true) : Stonework.hewn();
            Scenery.boulderLit.vertexColors = true;
        }
        return Scenery.boulderLit;
    }

    static trianglesOf(parts) {
        return parts.reduce((sum, part) => sum + (part.geometry.index ? part.geometry.index.count : part.geometry.attributes.position.count) / 3, 0);
    }

    // Instanced meshes for a list of placements of one set of parts; parts' geometry and material are shared, never freed here
    instanced(parts, matrices, name, group) {
        for (const part of parts) {
            const mesh = Scenery.fading(new THREE.InstancedMesh(part.geometry, part.material, matrices.length));
            matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
            mesh.instanceMatrix.needsUpdate = true;
            mesh.name = name;
            mesh.frustumCulled = false;
            mesh.userData.world = 'scenery';
            group.add(mesh);
        }
    }

    // The trees and houses of a tile as one group, or null when it has none. `bike` ranks the tile's share of the caps.
    // `markers`: whether its marker stones stand (Scenery.setStones)
    buildTile(tile, cover, buildings, bike, markers = true) {
        return Scenery.drain(this.buildTileSteps(tile, cover, buildings, bike, markers));
    }

    // The same in steps: a house, a row of tree cells, a stretch of marker stones, a tuft's row at a time
    *buildTileSteps(tile, cover, buildings, bike, markers = true) {
        // (what the tile had stands until the new is made: disposeTile at the end)
        const group = new THREE.Group();
        group.name = `world-scenery-${tile.key}`;
        const rotation = new THREE.Quaternion();
        const up = new THREE.Vector3(0, 1, 0);
        const position = new THREE.Vector3();
        const scale = new THREE.Vector3();
        const held = { trees: 0, house: 0, houseTriangles: 0, boulders: 0, boulderTriangles: 0, tufts: 0, walls: [] };

        // The houses that may stand: every mapped building of the tile the ground takes, in the data's order. Which of
        // them stand is the window's to choose (Scenery.rankCaps), not the order the tiles were built in
        const homes = this.set().houses;
        const houses = [];
        const footingCost = Scenery.FOOTING_TRIANGLES;
        // (the mapped footprints, which no front door's flight of steps may run into)
        const plots = buildings.map(b => ({ rect: { x: b.x, z: b.z, heading: b.heading, along: b.d, across: b.w } }));
        // (the houses that stand from the photos, which the folder's list does not hold: js/world/sights.js)
        if (typeof WorldSights !== 'undefined' && this.stageId) for (const rect of WorldSights.plotsOf(this.stageId)) plots.push({ rect });
        // A house as posed: its walls, footing and matrix, and its front door (Scenery.frontDoor) on the land or with its
        // steps (Scenery.stepsOf), or null where the land under it is not resident or rises too far
        // (in steps: a house on a slope is tried up to four ways, 25 ms in one step)
        const self = this;
        const seat = function* (b, pose) {
            const home = pose.home;
            // (a hut's footing a hair inside its boards: on one plane they came through each other by turns)
            const walls = home.plain ? { x: b.x, z: b.z, heading: b.heading, along: b.d * Scenery.HUT_FOOT_SHARE, across: b.w * Scenery.HUT_FOOT_SHARE } : Scenery.wallRect(home, b.x, b.z, pose.turn, pose.scale[0], pose.centre);
            // The floor on the highest land under the walls, a footing down to the lowest (Scenery.footing)
            // (and on the land of the same ring round a hut as round its whole footprint)
            const inset = home.plain ? Math.max(b.w, b.d) * (1 - Scenery.HUT_FOOT_SHARE) / 2 : 0;
            const foot = yield* self.footingSteps(walls, Scenery.HOUSE_RING_M + inset);
            if (!foot || foot.land.high - foot.land.low > Scenery.FOOTING_MAX_M) return null;
            // (land as high as the plinth's foot all round: the footing is a sliver under it)
            foot.top = Math.max(foot.bottom + Scenery.FOOTING_LAP_M, Scenery.footTop(home, foot.floor, pose.scale[1]));
            rotation.setFromAxisAngle(up, pose.turn);
            scale.set(pose.scale[0], pose.scale[1], pose.scale[2]);
            // The model's own middle goes on the middle of the footprint
            position.set(-pose.centre[0] * pose.scale[0], 0, -pose.centre[1] * pose.scale[2]).applyQuaternion(rotation);
            position.x += b.x;
            position.z += b.z;
            position.y = foot.floor;
            const c = { x: b.x, z: b.z, home, matrix: new THREE.Matrix4().compose(position, rotation, scale), foot, walls, cost: Scenery.trianglesOf(home.parts) + footingCost, parts: home.parts.length };
            c.front = Scenery.frontDoor(c);
            const others = plots.filter(o => !Scenery.inRect(o.rect, b.x, b.z));
            yield;
            c.steps = c.front ? yield* self.stepsOfSteps(c.front, others) : null;
            yield;
            // (a front door whose side the import chose, which has a way to it, keeps its side: its steps may stand where
            // a flight on the house's own choice would not, short of water; where none can, it has none, counted)
            if (b.facing !== undefined && c.steps && c.steps.blocked) {
                c.steps = yield* self.stepsOfSteps(c.front, [], true);
                yield;
                if (c.steps.blocked && !pose.freed) (self.frontsUnresolved || (self.frontsUnresolved = new Set())).add(`${Math.round(b.x)},${Math.round(b.z)}`);
            }
            // A wagon door (the barn's) meets the land, or a ramp up to it (Scenery.rampOf), else a flight of steps; where
            // none has room, short of water, it is `wagonNone`
            c.wagon = Scenery.wagonDoor(c);
            if (c.wagon) {
                c.ramp = yield* self.rampOfSteps(c.wagon, others);
                if (c.ramp.blocked) {
                    yield;
                    c.ramp = yield* self.rampOfSteps(c.wagon, [], true);
                }
                yield;
                if (c.ramp.blocked) {
                    c.ramp = null;
                    c.wagonSteps = yield* self.stepsOfSteps(c.wagon, [], true);
                    yield;
                    if (c.wagonSteps.blocked) c.wagonNone = true;
                }
                // (each door's steps chose their way with no word of the other's: a front door's flight along the wall ran
                // into the wagon door's, their outer faces in one plane. The front door's go another way, else the wagon's)
                const wagon = c.wagonSteps && c.wagonSteps.flight ? c.wagonSteps.rects : c.ramp && c.ramp.ramp ? [c.ramp.rect] : null;
                if (wagon && c.steps && c.steps.flight && c.steps.rects.some(p => wagon.some(q => Scenery.rectsMeet(p, q)))) {
                    yield;
                    const front = yield* self.stepsOfSteps(c.front, [], true, wagon);
                    let other = null;
                    if (front.flight && !front.high) c.steps = front;
                    else if (c.wagonSteps && c.wagonSteps.flight) {
                        yield;
                        other = yield* self.stepsOfSteps(c.wagon, [], true, c.steps.rects);
                        if (other.flight) c.wagonSteps = other;
                    }
                    if (c.steps !== front && !(other && other.flight)) {
                        // (no other way for either: the front door's stand STEPS.shy less far out, so one runs into the other with
                        // no two faces in one plane)
                        yield;
                        const shy = yield* self.stepsOfSteps(c.front, [], true, [], Scenery.STEPS.landing - Scenery.STEPS.shy);
                        if (shy.flight) c.steps = shy;
                    }
                }
            }
            // (the import's record of its access, where the folder has one: Scenery.driveReaches)
            c.access = self.ground && self.ground.access ? b.access || null : undefined;
            return c;
        };
        for (const b of buildings.flatMap(q => Scenery.rowOf(q))) {
            yield;
            // (a house may stand on the bench beside a road, as those of a village street do; its box clears the road)
            const under = this.ground.kindAt(b.x, b.z);
            if (under !== 'runoff' && under !== 'shoulder') continue;
            // The mapped footprint (b.w across its heading, b.d along it) stays off every road band
            if (this.roads && !this.roads.clearOfRoadBox(b.x, b.z, b.heading, b.d, b.w, Scenery.CLEAR_M.house)) continue;
            // No house stands on drawn water (the mapped footprint, not only its middle)
            if (this.wetUnder(b.x, b.z, b.heading, b.d, b.w)) continue;
            const pose = this.housePose(b, this.localHome(homes[Math.floor(Scenery.hash(Math.round(b.x), Math.round(b.z), 8) * homes.length)], b.x, b.z, b.w * b.d));
            yield;
            let c = yield* seat(b, pose);
            if (!c) continue;
            // A front door whose flight would be too high (STEPS.most) or has no room is on the wrong face: the house is
            // turned half round on its walls, so its front looks the other way (up the slope); where that is no better,
            // the face with the lower flight keeps it, and a house whose door has room for a flight on neither is left out
            // (never where the import chose the door's side, `b.facing`: its way leads to that side; but where that side has
            // room for no flight at all, the door goes to the side with the lowest one, and the way ends at the wall)
            if (b.facing !== undefined && c.steps && c.steps.blocked) {
                const drop = t => (t && !t.wagonNone && !(t.steps && t.steps.blocked) ? (t.steps && t.steps.flight ? t.steps.drop : 0) : Infinity);
                const own = this.housePose({ ...b, facing: undefined }, pose.home);
                const others = [];
                for (const turn of [pose.turn + Math.PI, own.turn, own.turn + Math.PI]) others.push(yield* seat(b, { ...(turn === pose.turn + Math.PI ? pose : own), turn, freed: true }));
                const best = others.reduce((p, q) => (drop(q) < drop(p) ? q : p), null);
                if (!best) {
                    (this.frontsLeftOut || (this.frontsLeftOut = new Set())).add(`${Math.round(b.x)},${Math.round(b.z)}`);
                    continue;
                }
                c = best;
                c.moved = true;
            }
            if (b.facing === undefined && ((c.steps && (c.steps.high || c.steps.blocked)) || c.wagonNone)) {
                const turned = yield* seat(b, { ...pose, turn: pose.turn + Math.PI });
                const good = t => t && !t.wagonNone && (!t.steps || (!t.steps.high && !t.steps.blocked));
                const drop = t => (t && t.steps && !t.steps.blocked ? (t.steps.flight ? t.steps.drop : 0) : Infinity);
                if (turned && (!turned.steps || good(turned) || drop(turned) < drop(c))) {
                    c = turned;
                    c.moved = true;
                }
                if ((c.steps && c.steps.blocked) || c.wagonNone) {
                    // (counted for the checks: tests/unit/house-footing.test.js)
                    (this.frontsLeftOut || (this.frontsLeftOut = new Set())).add(`${Math.round(b.x)},${Math.round(b.z)}`);
                    continue;
                }
            }
            if (c.wagonNone) {
                (this.frontsLeftOut || (this.frontsLeftOut = new Set())).add(`${Math.round(b.x)},${Math.round(b.z)}`);
                continue;
            }
            c.solids = [];
            if (c.steps && c.steps.flight) {
                c.cost += Scenery.stepsTriangles(c.steps, 'near');
                c.solids.push(...c.steps.rects);
            }
            if (c.ramp && c.ramp.ramp) {
                c.cost += Scenery.RAMP_TRIANGLES;
                c.solids.push(c.ramp.rect);
            }
            if (c.wagonSteps && c.wagonSteps.flight) {
                c.cost += Scenery.stepsTriangles(c.wagonSteps, 'near');
                c.solids.push(...c.wagonSteps.rects);
            }
            houses.push(c);
        }
        // The doors of their cellar storeys (Scenery.doorOf; a big mapped wall's block has none), drawn with the footings,
        // clear of the front door and its steps
        const feet = houses.map(c => c.foot);
        for (const c of houses) {
            if (c.home.name === 'plain_wall') continue;
            yield;
            const keep = c.front ? [Scenery.frontKeep(c.front, c.steps)] : [];
            if (c.wagon) keep.push(Scenery.frontKeep(c.wagon, c.wagonSteps || null));
            c.door = yield* this.doorOfSteps(c.foot, [c.x, c.z], feet, keep, c.access);
            if (c.door) c.cost += Scenery.doorTriangles(c.door, 'near');
        }

        // Every tree site of the tile is kept; Scenery.rankTrees chooses the ones drawn, over the whole window, nearest
        // the bike first. (The caps were taken here, in the order the tiles were built: a tile built while the far
        // tiles of the last window still held the caps never had a tree)
        const taken = yield* this.treeSitesSteps(tile, cover);
        taken.push(...yield* this.gardenSitesSteps(tile, cover));
        if (typeof Grove !== 'undefined') taken.push(...yield* Grove.sites(this, tile));
        for (const site of taken) {
            rotation.setFromAxisAngle(up, site.turn);
            position.set(site.x, site.y - 0.2, site.z);
            scale.set(site.scale * site.width, site.scale, site.scale * site.width);
            site.matrix = new THREE.Matrix4().compose(position, rotation, scale);
            site.cost = Scenery.trianglesOf(Scenery.levelsOf(site.shape).far);
            // (its fade is kept by its place; its middle and reach for the view: Scenery.inView)
            const box = Scenery.boxOf(site.shape);
            site.key = `t${Math.round(site.x * 10)},${Math.round(site.z * 10)}`;
            site.cy = site.y - 0.2 + site.scale * (box.min.y + box.max.y) / 2;
            site.r = site.scale * Math.max(site.width * Math.max(box.max.x - box.min.x, box.max.z - box.min.z), box.max.y - box.min.y) / 2;
        }
        held.treeSites = taken;
        // (on WebGPU a wood has all its trees)
        if (Scenery.onCard()) held.wood = yield* GpuForest.grow(this, tile, cover);
        held.trees = taken.length;

        // The boulders on the rock and scree cells, each turned and sized its own way; the tile's are one of the
        // shapes, by a hash of the tile (one instanced mesh for the tile: a mesh for each shape put the window over its
        // meshes' margin). Which stand is the window's to choose (rankCaps)
        const boulderShape = Math.floor(Scenery.hash(tile.tx, tile.tz, 36) * Scenery.BOULDER_SHAPES);
        const tilt = new THREE.Quaternion(), slope = new THREE.Vector3();
        const boulders = this.boulderSites(tile, cover).map((b) => {
            rotation.setFromAxisAngle(up, b.turn);
            if (b.lean) rotation.premultiply(tilt.setFromUnitVectors(up, slope.set(-b.lean.x, 1, -b.lean.z).normalize()));
            position.set(b.x, b.y, b.z);
            scale.set(b.size * 1.3 * (b.long || 1), b.size * 0.8 * (b.flat || 1), b.size);
            return { x: b.x, z: b.z, matrix: new THREE.Matrix4().compose(position, rotation, scale) };
        });

        // The marker stones of this tile, where it is near enough to have them
        held.stoneOn = markers;
        held.stoneSites = markers ? yield* this.plantStonesSteps(tile, group) : null;
        held.stones = 0;

        // The tufts beside the ride (the window chooses the ones drawn, nearest the bike first: rankCaps)
        const tufts = yield* this.tuftSitesSteps(tile);

        // A tile built again keeps its things' fades, and the window is chosen again once, with the new tile in it; its
        // tufts stand until the new ones are made (applyCaps). Let go of and chosen again between, what stood in view
        // went out at once and came in again (world-pops)
        const was = this.perTile.get(tile.key);
        const carried = was ? was.group.children.filter(o => o.name === 'tufts') : [];
        for (const mesh of carried) was.group.remove(mesh);
        // (what the old build had and the new has not fades out in view, as a tile let go of does)
        if (was) this.leave(was, { trees: new Set(taken.map(q => q.key)), boulders: new Set(boulders.map(Scenery.placeKey)), houses: new Set(houses.map(Scenery.placeKey)) });
        // A side road can remove tufts from a tile in sight. Keep their last blades in the replacement mesh
        // until their fades finish, without putting them back among the places a new choice can take.
        if (was && was.candidates && this.view && this.fades) {
            const kept = new Set(tufts.map(Scenery.placeKey));
            held.leavingTufts = [...was.candidates.tufts, ...(was.leavingTufts || [])].filter(t => {
                const st = t.fk && this.fades.get(t.fk);
                return st && !kept.has(Scenery.placeKey(t)) && this.fadeOut(st, this.inView(t.x, t.y, t.z, 0.6));
            });
        }
        // (whether the old build is in the scene: the new one then takes its place in this step, below)
        const inScene = !!(was && was.group.parent);
        this.disposeTile(tile.key, !!was);
        // A tile that holds nothing is kept too, with an empty group: what stands on a tile is made again when a side
        // road near it changes (WorldEnvironment.restandScenery), which reads only the tiles kept. Left out, a tile whose
        // every place lay under a side road drawn at the time stayed empty after the road went, and whether the road
        // was drawn first hung on the order the builds came in (world-build-steps: tile -2,23 of the Tremola held
        // scenery built whole and none built in steps on a busy host)
        if (!group.children.length && !taken.length && !houses.length && !boulders.length && !tufts.length && !held.leavingTufts?.length) for (const mesh of carried) mesh.geometry.dispose();
        else for (const mesh of carried) group.add(mesh);
        this.perTile.set(tile.key, { group, ...held, candidates: { houses, boulders, boulderShape, tufts } });
        this.tileStamp = (this.tileStamp || 0) + 1;
        this.capsDirty = true;
        // A tile built again stands in the scene before the window's choice, which takes some frames: until it was done
        // the tile's walls, posts and tufts were gone, and a wall beside the rider went out for a frame or two
        if (inScene && this.onStand) this.onStand(group);
        if (held.stoneSites && held.stoneSites.length) this.rankStones(bike, true);
        yield* this.rankCapsSteps(bike, true);
        if (held.stoneSites && held.stoneSites.length) this.rankStones(bike, true);
        // (and the trees of the tile it was, which the disposal left to this choice)
        if (taken.length || (was && was.trees)) this.rankTrees(bike, true);
        return group;
    }

    // The trees of a list of sites (a tile's `treeSites`) as a group of their own, each shape's at `level`, apart from
    // the forest: what a check of where trees stand reads (tests/helpers/world-clearance-run.js). The caller frees it
    static treeMeshes(sites, level = 'near') {
        const group = new THREE.Group();
        const byShape = new Map();
        for (const site of sites) byShape.set(site.shape, (byShape.get(site.shape) || []).concat(site));
        for (const [shape, list] of byShape) {
            for (const part of Scenery.levelsOf(shape)[level]) {
                const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
                list.forEach((site, i) => mesh.setMatrixAt(i, site.matrix));
                mesh.name = `trees:${shape.name}`;
                group.add(mesh);
            }
        }
        return group;
    }

    // Puts the marker stones of a tile and the kerb course under them into `group`: an instance for every stone of
    // the tile and for every piece of kerb, none of them drawn until Scenery.rankStones chooses. Returns the sites
    // (Scenery.stoneSites), each with its `matrix` and, where the kerb goes on from it, its `kerbMatrix`
    plantStones(tile, group) {
        return Scenery.drain(this.plantStonesSteps(tile, group));
    }

    *plantStonesSteps(tile, group) {
        const sites = yield* this.stoneSitesSteps(tile);
        if (!sites.length) return sites;
        const rotation = new THREE.Quaternion(), position = new THREE.Vector3(), scale = new THREE.Vector3();
        const lean = new THREE.Euler(0, 0, 0, 'YXZ');
        for (const q of sites) {
            rotation.setFromEuler(lean.set(q.lean, q.turn, -q.lean));
            q.matrix = new THREE.Matrix4().compose(position.set(q.x, q.y, q.z), rotation, scale.set(1, 1, 1));
            if (!q.next) continue;
            // The kerb course from the stone to the next of its row, on the ground at the two of them
            const y = q.y + Scenery.STONE_SINK_M, dx = q.next.x - q.x, dy = q.next.y - y, dz = q.next.z - q.z, flat = Math.hypot(dx, dz);
            rotation.setFromEuler(lean.set(-Math.atan2(dy, flat), Math.atan2(dx, dz), 0));
            q.kerbMatrix = new THREE.Matrix4().compose(position.set(q.x + dx / 2, y + dy / 2, q.z + dz / 2), rotation, scale.set(1, 1, Math.hypot(flat, dy)));
        }
        // One mesh for each piece and each link the tile's styles use (EdgeStyles), the stones and the kerbs as before
        for (const piece of new Set(sites.map(q => q.piece))) {
            const part = EdgeStyles.piece(piece);
            this.instanced([part], sites.filter(q => q.piece === piece).map(q => q.matrix), 'stones', group);
            const mesh = group.children[group.children.length - 1];
            Object.assign(mesh.userData, { piece, height: part.height, triangles: part.triangles });
        }
        for (const link of new Set(sites.filter(q => q.next).map(q => q.link))) {
            const part = EdgeStyles.link(link);
            this.instanced([part], sites.filter(q => q.next && q.link === link).map(q => q.kerbMatrix), 'stone-kerbs', group);
            const mesh = group.children[group.children.length - 1];
            Object.assign(mesh.userData, { link, triangles: part.geometry.attributes.position.count / 3 });
        }
        return sites;
    }

    // Chooses the marker stones that are drawn: of the stones of every tile that has them, the STONE_CAP nearest the
    // bike, so a window with more than the cap never leaves out the rows beside the rider. A piece of kerb is drawn
    // from each of the KERB_CAP nearest of them, where the stone at its other end is drawn too. Read again when the
    // tiles change (`force`) and for every STONE_RANK_M the bike moves
    rankStones(bike, force = false) {
        if (!bike) return;
        const last = this.rankBike;
        if (!force && last && Math.hypot(bike.x - last.x, bike.z - last.z) < Scenery.STONE_RANK_M) return;
        this.rankBike = { x: bike.x, z: bike.z };
        // The caps are triangles: STONE_CAP blocks of 10 and KERB_CAP pieces of kerb of 6, whatever the styles drawn
        const far = q => Math.hypot(q.x - bike.x, q.z - bike.z);
        const all = [];
        for (const held of this.perTile.values()) {
            if (!held.stoneSites || !held.stoneSites.length) continue;
            // (the far meshes: a near one is chosen below, and its triangles are not the cap's)
            const meshes = new Map(held.group.children.filter(o => o.name === 'stones' && !o.userData.near).map(o => [o.userData.piece, o]));
            const links = new Map(held.group.children.filter(o => o.name === 'stone-kerbs' && !o.userData.near).map(o => [o.userData.link, o]));
            for (const q of held.stoneSites) all.push({ q, d: far(q), mesh: meshes.get(q.piece), link: q.next ? links.get(q.link) : null, held });
        }
        all.sort((a, b) => a.d - b.d);
        let pieceRoom = Scenery.STONE_CAP * 10, linkRoom = Scenery.KERB_CAP * 6;
        const drawn = new Set();
        for (const e of all) {
            const t = e.mesh ? e.mesh.userData.triangles || 10 : 10;
            if (t > pieceRoom) break;
            pieceRoom -= t;
            drawn.add(e.q);
            e.drawn = true;
        }
        // (a link is drawn only where both its ends are)
        const at = q => `${q.x.toFixed(2)},${q.z.toFixed(2)}`;
        const ends = new Set([...drawn].map(at));
        for (const e of all) {
            if (!e.drawn || !e.link) continue;
            const t = e.link.userData.triangles || 6;
            if (t > linkRoom || !ends.has(at(e.q.next))) continue;
            linkRoom -= t;
            e.linkDrawn = true;
        }
        // The nearest drawn pieces are drawn in their near shapes (EdgeStyles.nearPiece), and a link between two near
        // pieces in its near shape where it has one: one mesh of the window for each shape (a mesh a tile added the
        // window's margin of meshes), in the group of the tile of its nearest piece while it draws any
        let near = 0;
        const close = new Set();
        for (const e of all) {
            if (!e.drawn || near >= Scenery.STONE_NEAR_CAP || e.d > Scenery.STONE_NEAR_M) continue;
            e.near = true;
            near++;
            close.add(at(e.q));
        }
        const counts = new Map();
        for (const held of this.perTile.values()) {
            for (const o of held.group.children) if (o.name === 'stones' || o.name === 'stone-kerbs') counts.set(o, 0);
        }
        for (const o of (this.nearEdges || new Map()).values()) counts.set(o, 0);
        const homes = new Map();
        this.stoneCount = 0;
        this.kerbCount = 0;
        this.nearStoneCount = 0;
        for (const held of this.perTile.values()) held.stones = 0;
        for (const e of all) {
            // (a rail that is bent is drawn by its Barrier)
            if (e.drawn && e.mesh && !e.q.ownPost) {
                const mesh = e.near ? this.nearEdge('stones', e.q.piece) : e.mesh;
                if (e.near && !homes.has(mesh)) homes.set(mesh, e.held);
                const n = counts.get(mesh) || 0;
                mesh.setMatrixAt(n, e.q.matrix);
                counts.set(mesh, n + 1);
                e.held.stones++;
                this.stoneCount++;
                if (e.near) this.nearStoneCount++;
            }
            if (e.linkDrawn && !e.q.ownLink) {
                const closeLink = e.near && close.has(at(e.q.next)) && EdgeStyles.nearLink(e.q.link);
                const mesh = closeLink ? this.nearEdge('stone-kerbs', e.q.link) : e.link;
                if (closeLink && !homes.has(mesh)) homes.set(mesh, e.held);
                const k = counts.get(mesh) || 0;
                mesh.setMatrixAt(k, e.q.kerbMatrix);
                counts.set(mesh, k + 1);
                this.kerbCount++;
            }
        }
        for (const [mesh, n] of counts) {
            mesh.count = n;
            mesh.instanceMatrix.needsUpdate = true;
            // A near mesh with nothing to draw leaves the scene, so it is not a mesh of the window
            if (mesh.userData.near) {
                if (n && mesh.parent !== homes.get(mesh).group) homes.get(mesh).group.add(mesh);
                else if (!n && mesh.parent) mesh.parent.remove(mesh);
            }
        }
    }

    // The window's instanced mesh of the near shape of a piece (`name` 'stones') or a link ('stone-kerbs'), made the
    // first time it is asked for, with room for STONE_NEAR_CAP; named and marked as the far one is, and `near`
    nearEdge(name, id) {
        this.nearEdges = this.nearEdges || new Map();
        const key = `${name}:${id}`;
        let mesh = this.nearEdges.get(key);
        if (!mesh) {
            const part = name === 'stones' ? EdgeStyles.nearPiece(id) : EdgeStyles.nearLink(id);
            mesh = new THREE.InstancedMesh(part.geometry, part.material, Scenery.STONE_NEAR_CAP);
            mesh.count = 0;
            mesh.name = name;
            mesh.frustumCulled = false;
            Object.assign(mesh.userData, { world: 'scenery', near: true, triangles: part.triangles }, name === 'stones' ? { piece: id, height: part.height } : { link: id });
            this.nearEdges.set(key, mesh);
        }
        return mesh;
    }

    // Takes the window's near meshes out of a tile's group (they outlive it), so a tile let go keeps none of them
    releaseNearEdges(held) {
        for (const mesh of (this.nearEdges || new Map()).values()) if (mesh.parent === held.group) held.group.remove(mesh);
    }

    // Puts up or takes down the marker stones of a tile whose scenery is drawn. A stone is smaller than a pixel from
    // 700 m, and a whole pass with its hairpins is in the window at once: the stones stand on the tiles nearest the
    // bike only (WorldEnvironment.buildScenery). Returns the meshes it added
    setStones(tile, on, bike) {
        return Scenery.drain(this.setStonesSteps(tile, on, bike));
    }

    *setStonesSteps(tile, on, bike) {
        const held = this.perTile.get(tile.key);
        if (!held || !!held.stoneOn === on) return [];
        held.stoneOn = on;
        const before = held.group.children.length;
        if (on) held.stoneSites = yield* this.plantStonesSteps(tile, held.group);
        else {
            if (held.bent) Barrier.clear(this, held);
            for (const mesh of held.group.children.filter(o => o.name === 'stones' || o.name === 'stone-kerbs')) {
                held.group.remove(mesh);
                mesh.dispose();
            }
            this.releaseNearEdges(held);
            held.stoneSites = null;
            held.stones = 0;
        }
        this.rankStones(bike, true);
        return on ? held.group.children.slice(before) : [];
    }

    // The drawn house whose walls (x, z) is in or within `margin` of: its wall rect {x, z, heading, along, across}, or
    // null. Only the houses drawn now count (a house the caps left out is not there to hit). A stopping place's props
    // (PlaceMesh, `props`) are solid the same way, with their `label`, and so are the landmarks (`top`: their height)
    houseAt(x, z, margin = 0) {
        const prop = this.props ? this.props.at(x, z, margin) : null;
        if (prop) return prop;
        for (const held of [this.landmarkWalls, ...this.perTile.values()]) {
            for (const w of (held && held.walls) || []) {
                const dx = x - w.x, dz = z - w.z;
                if (Math.abs(dx) + Math.abs(dz) > w.along + w.across + 2 * margin) continue;
                const cos = Math.cos(w.heading), sin = Math.sin(w.heading);
                if (Math.abs(dx * cos - dz * sin) <= w.across / 2 + margin && Math.abs(dx * sin + dz * cos) <= w.along / 2 + margin) return w;
            }
        }
        return null;
    }

    // The guard of the road's edge that is solid at (x, z) (EdgeStyles.LINKS and PIECES `solid`): a length of stone wall or
    // steel rail from one post to the next, or a stone, as a box { x, z, heading, along, across, top, label }, or null. `y` the height of
    // the wheels: a bike over its top is not in it. Held apart from houseAt: signs, places to put a bike back and the
    // falls of a rider have rules of their own for the road's edge
    edgeAt(x, z, margin = 0, y = -Infinity) {
        const reach = Scenery.STONE_GAP_M * 2 + margin + 1;
        for (const held of this.perTile.values()) {
            for (const q of held.stoneSites || []) {
                if (Math.abs(x - q.x) > reach || Math.abs(z - q.z) > reach) continue;
                const P = q.piece && EdgeStyles.PIECES[q.piece];
                if (P && P.solid) {
                    const s = q.stoneBox || (q.stoneBox = { x: q.x, z: q.z, heading: q.turn || 0, along: P.size[2], across: P.size[0], top: q.y + Scenery.STONE_SINK_M + P.size[1], label: P.solid });
                    const ox = x - s.x, oz = z - s.z, cos = Math.cos(s.heading), sin = Math.sin(s.heading);
                    if (y < s.top && Math.abs(ox * cos - oz * sin) <= s.across / 2 + margin && Math.abs(ox * sin + oz * cos) <= s.along / 2 + margin) return s;
                }
                const link = q.next && EdgeStyles.LINKS[q.link];
                if (!link || !link.solid) continue;
                if (!q.wallBox) {
                    const up = Math.max(...link.bars.map(bar => bar[0])), thick = link.bars[0][2], dx = q.next.x - q.x, dz = q.next.z - q.z, seat = q.y + Scenery.STONE_SINK_M;
                    q.wallBox = { x: q.x + dx / 2, z: q.z + dz / 2, heading: Math.atan2(dx, dz), along: Math.hypot(dx, dz), across: Math.max(thick, 0.2), top: Math.max(seat, q.next.y) + up, label: link.solid };
                    // (a rail bends, and one that is no crash barrier breaks)
                    if (typeof Barrier !== 'undefined' && Barrier.KINDS[link.solid]) q.wallBox.yields = new Barrier.Gives(this, held, q);
                }
                const w = q.wallBox, off = w.yields && w.yields.at(x, z);
                if (off && w.yields.open(x, z)) continue;
                const ox = x - w.x - (off ? off.x : 0), oz = z - w.z - (off ? off.z : 0), cos = Math.cos(w.heading), sin = Math.sin(w.heading);
                if (y < w.top && Math.abs(ox * cos - oz * sin) <= w.across / 2 + margin && Math.abs(ox * sin + oz * cos) <= w.along / 2 + margin) return w;
            }
        }
        // (and the dry-stone walls that hold the ways to the houses: AccessWorld.solidAt)
        return this.ways ? this.ways.solidAt(x, z, margin, y) : null;
    }

    // A house model's extent on the ground, measured once: [width (x), depth (z)] and the middle [x, z]
    static footprintOf(home) {
        if (!home.footprint) {
            const box = new THREE.Box3();
            for (const part of home.parts) {
                part.geometry.computeBoundingBox();
                box.union(part.geometry.boundingBox);
            }
            home.footprint = { size: [Math.max(1, box.max.x - box.min.x), Math.max(1, box.max.z - box.min.z)], centre: [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2] };
        }
        return home.footprint;
    }

    // A mapped building as the ones it is drawn as. The modelled houses are up to about 19 m by 13 m
    // (HOUSE_SCALE_MAX), so a hotel or a terrace 40 m long was one chalet in the middle of its plot, and a village
    // street was mostly gaps (the owner, 2026-12-30: "andermatt feels a bit sparse"): it is a row of houses, wall to
    // wall, each about ROW `ratio` times as long as it is deep. The first keeps the mapped building's way and door where
    // it is on that part's own side. A big wall is mapped as the box round its run (a churchyard's is 47 m by 38 m):
    // drawn as a block only where that is a wall's shape, ROW `wallM` thick at most
    static get ROW() { return { ratio: 1.45, mostM: 18, leastM: 8, wallM: 4 }; }
    static rowOf(b) {
        const R = Scenery.ROW;
        if (b.kind === Scenery.KIND_WALL) return Math.min(b.w, b.d) <= R.wallM ? [b] : [];
        if (b.kind !== undefined && b.kind !== 1) return [b];
        const unit = Math.max(R.leastM, Math.min(R.mostM, R.ratio * Math.min(b.w, b.d)));
        const n = Math.max(1, Math.round(b.d / unit)), m = Math.max(1, Math.round(b.w / unit));
        if (n * m === 1) return [b];
        const fx = Math.sin(b.heading), fz = Math.cos(b.heading), out = [];
        const door = b.access && b.access.door;
        for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
            const a = ((i + 0.5) / n - 0.5) * b.d, c = ((j + 0.5) / m - 0.5) * b.w;
            out.push({ ...b, x: b.x + fx * a + fz * c, z: b.z + fz * a - fx * c, d: b.d / n, w: b.w / m, access: null });
        }
        if (door) {
            const at = out.reduce((p, q) => (Math.hypot(q.x - door.x, q.z - door.z) < Math.hypot(p.x - door.x, p.z - door.z) ? q : p));
            at.access = b.access;
        }
        return out;
    }

    // How a building of the map is drawn: { home, turn, scale [x, y, z], centre [x, z] }. A modelled house stands
    // inside the mapped footprint, turned a quarter when that fills more of it, and never larger than
    // HOUSE_SCALE_MAX; the footprint clears every road band (tools/world/buildings.mjs), so the house does too.
    // A footprint too small for a house at HOUSE_SCALE_MIN (a shed, a garage) is a modelled shed (the models' sheds, by
    // a hash of its place) between SHED_SCALE_MIN and SHED_SCALE_MAX, and one too small for that a plain box of its size.
    // A building whose way the import made (js/world/access.js, `b.facing`: its front door's outward heading) turns its
    // model's front (its -z, where the models have their door) to that side where the model fits that way round
    housePose(b, home) {
        const plain = this.plain().houses[0];
        const fitted = (model, low, high) => {
            const { size, centre } = Scenery.footprintOf(model);
            const straight = Math.min(b.w / size[0], b.d / size[1]);
            const turned = Math.min(b.d / size[0], b.w / size[1]);
            if (b.facing !== undefined) {
                // (the front faces `facing` with the model turned facing - PI: a quarter turn from the box's heading
                // fits it the turned way)
                const turn = b.facing - Math.PI;
                const quarter = Math.round((turn - b.heading) / (Math.PI / 2));
                const fit = Math.min(high, Math.abs(quarter) % 2 === 1 ? turned : straight);
                if (fit >= low) return { home: model, turn: b.heading + quarter * Math.PI / 2, scale: [fit, fit, fit], centre };
            }
            const fit = Math.min(high, Math.max(straight, turned));
            return fit >= low ? { home: model, turn: b.heading + (turned > straight ? Math.PI / 2 : 0), scale: [fit, fit, fit], centre } : null;
        };
        if (!home.plain) {
            const pose = fitted(home, Scenery.HOUSE_SCALE_MIN, Scenery.HOUSE_SCALE_MAX);
            if (pose) return pose;
        }
        if (b.kind === Scenery.KIND_WALL) return { home: this.plain().walls[0], turn: b.heading, scale: [b.w, b.h || 3, b.d], centre: [0, 0] };
        const sheds = (this.models && this.models.sheds) || [];
        if (sheds.length) {
            const pose = fitted(sheds[Math.floor(Scenery.hash(Math.round(b.x), Math.round(b.z), 9) * sheds.length)], Scenery.SHED_SCALE_MIN, Scenery.SHED_SCALE_MAX);
            if (pose) return pose;
        }
        return { home: plain, turn: b.heading, scale: [b.w, Scenery.hutHeight(b), b.d], centre: [0, 0] };
    }

    // Frees the instance buffers of a tile's scenery; the shared geometry and materials stay. `again`: the tile is built
    // again at once (buildTileSteps), which chooses the window again itself. Else its houses, boulders and trees in view
    // fade out (leave)
    disposeTile(key, again = false) {
        const held = this.perTile.get(key);
        if (!held) return;
        if (!again) this.leave(held);
        // (the window's near edge meshes are not the tile's: they go on with the next tile that has a near stone)
        this.releaseNearEdges(held);
        held.group.traverse(child => {
            if (child.isInstancedMesh) child.dispose();
            else if (child.userData.footings || child.userData.tileOwned) child.geometry.dispose();
        });
        if (held.bent) Barrier.clear(this, held);
        if (held.group.parent) held.group.parent.remove(held.group);
        this.houseInstances -= held.house;
        this.houseTriangles -= held.houseTriangles;
        this.triangles -= held.houseTriangles + (held.boulderTriangles || 0);
        this.boulderCount = (this.boulderCount || 0) - (held.boulders || 0);
        this.tuftCount = (this.tuftCount || 0) - (held.tufts || 0);
        this.perTile.delete(key);
        this.tileStamp = (this.tileStamp || 0) + 1;
        this.stamp = (this.stamp || 0) + 1;
        // (the room it gives up is the other tiles' again)
        if (held.candidates && !again) {
            this.capsDirty = true;
            this.rankCaps(this.capsBike, true);
        }
        // The stones it gives up are another tile's to draw
        if (held.stones) this.rankStones(this.rankBike, true);
        if (held.trees && !again) this.rankTrees(this.treeBike, true);
    }

    // The things of a tile the window lets go of that are drawn and in view: they fade out, drawn from `left` until they
    // have gone (rankTrees, rankCapsSteps). The land under them goes with the tile, at the window's edge
    // `kept`: of a tile built again, the places its new build still has ({trees, boulders, houses}: sets of keys and
    // places, Scenery.placeKey), which stay; the rest went with the old build, at once (world-pops: a far tree at 674 m
    // on leg 3, where a side road drawn again took its place)
    leave(held, kept = null) {
        const fades = this.fades;
        if (!fades || !this.view) return;
        const left = this.left || (this.left = { trees: [], boulders: [], houses: [] });
        const going = (st, seen) => {
            if (st) Scenery.settleSwap(st);
            if (!st || st.level === null || st.amount <= 0 || !seen) return false;
            st.dir = -1;
            st.old = null;
            return true;
        };
        for (const site of held.treeSites || []) if (!(kept && kept.trees.has(site.key)) && going(fades.get(site.key), this.inView(site.x, site.cy, site.z, site.r))) left.trees.push(site);
        const c = held.candidates;
        if (!c) return;
        for (const b of c.boulders) if (b.fk && !(kept && kept.boulders.has(Scenery.placeKey(b))) && going(fades.get(b.fk), this.inView(b.x, b.matrix.elements[13], b.z, 3))) left.boulders.push({ c: b, shape: c.boulderShape });
        for (const h of c.houses) if (h.fk && !(kept && kept.houses.has(Scenery.placeKey(h))) && going(fades.get(h.fk), this.inView(h.x, h.matrix.elements[13] + 5, h.z, 12))) left.houses.push(h);
    }

    static placeKey(thing) {
        return `${Math.round(thing.x * 10)},${Math.round(thing.z * 10)}`;
    }

    // What is still fading out of `left`'s list of a kind, stamped as read by this choice; what has gone is let go
    stillLeaving(list, keyOf, stamp) {
        const fades = this.fades;
        for (let k = list.length - 1; k >= 0; k--) {
            const st = fades ? fades.get(keyOf(list[k])) : null;
            if (st && st.dir < 0 && st.amount > 0) {
                st.stamp = stamp;
                continue;
            }
            if (st && st.dir < 0) this.fadeOut(st, false);
            list.splice(k, 1);
        }
        return list;
    }

    // The most triangles a tree adds at the near level over its far level, of the shapes loaded (measured once)
    nearExtra() {
        if (this.nearExtraOf === undefined) {
            this.nearExtraOf = 0;
            for (const shape of this.set().trees) {
                const levels = Scenery.levelsOf(shape);
                this.nearExtraOf = Math.max(this.nearExtraOf, Scenery.trianglesOf(levels.near) - Scenery.trianglesOf(levels.far));
            }
        }
        return this.nearExtraOf;
    }

    // A tree's tint, which the game multiplies into its colours (instanceColor): from `light` (0 to 1) darker or
    // lighter, from `cast` (0 to 1) toward blue or yellow. Never over 1 in a channel, so no tree is lifted past its
    // kind's caps (js/world/vegetation.js)
    static treeTint(light, cast) {
        const v = 0.8 + 0.2 * light;
        const shift = 0.07 * (cast - 0.5);
        return [v * (1 - Math.max(0, -shift) * 2), v * (1 - Math.abs(shift) * 0.5), v * (1 - Math.max(0, shift) * 2)];
    }

    // The quality level's trees: the share of the window's trees drawn (the far ones go first) and the most drawn at
    // the near level. Draws them again at once when either changes
    // The stop scene's held shot (Game.raiseShot): the near and mid trees reach further and the window's triangle cap
    // is larger, for a view that holds still; null for the ride's own. Draws the trees again at once
    // The houses' share of the window: HOUSE_TRIANGLES, less where the window's room is short (WINDOW_TRIANGLES)
    houseCap() {
        // (a held shot keeps the base window's shares: its own raise, StopScene.RAISE and each stop's cap, holds it)
        if (this.shot) return Scenery.HOUSE_TRIANGLES;
        const caps = this.caps || Scenery.capsOf();
        if (this.windowRoom === null || this.windowRoom === undefined) return caps.houses;
        return Math.min(caps.houses, Math.max(caps.houseFloor, this.windowRoom - caps.treeRoom));
    }

    // The quality level's window (Quality.LEVELS `window`, Game.applyQuality): the caps it gives (capsOf). The room
    // (setWindowRoom) is measured against it again by Game.budgetWindow. Returns whether it changed
    setWindow(window) {
        const w = Number.isFinite(window) && window > 0 ? window : Scenery.WINDOW_TRIANGLES;
        if (this.caps && this.caps.window === w) return false;
        // (a step down while the view holds still: the held things may stand over the room by the step as well, so the
        // step takes nothing out of the view until the bike moves on: holdOver. A step up leaves it as it is: the room
        // is measured against the larger window only at the next Game.budgetWindow, and the choice the step asks for
        // runs before it, on the smaller room. Given back with the step, the trees held over that room went in a fade
        // on a stand, 236 of them in view on leg 3 at s 998 (world-pops --stand); holdOver drops it once the bike moves)
        const was = this.caps ? this.caps.window : w;
        this.stillDrop = (this.stillDrop || 0) + Math.max(0, was - w);
        this.caps = Scenery.capsOf(w);
        this.capsDirty = true;
        this.treesDirty = true;
        return true;
    }

    // The most the held things may stand over the room: HOLD_OVER, and while the view holds still what the level's
    // window stepped down by since it began to (setWindow)
    holdOver(still) {
        if (!still) this.stillDrop = 0;
        return Scenery.HOLD_OVER + (still ? this.stillDrop || 0 : 0);
    }

    get windowTriangles() {
        return (this.caps || Scenery.capsOf()).window;
    }

    // The room the rest of the window leaves the houses, boulders and trees (Game.budgetWindow); null for none. Less
    // room is taken at once from WINDOW_ROOM_STEP; more only from WINDOW_ROOM_RISE, so the window does not hunt while a
    // build's old mesh stands beside its new one for a moment
    static get WINDOW_ROOM_STEP() { return 1500; }
    static get WINDOW_ROOM_RISE() { return 6000; }

    setWindowRoom(room) {
        const was = this.windowRoom === undefined ? null : this.windowRoom;
        if (room === was) return false;
        if (room !== null && was !== null && (room < was ? was - room < Scenery.WINDOW_ROOM_STEP : room - was < Scenery.WINDOW_ROOM_RISE)) return false;
        this.windowRoom = room;
        this.capsDirty = true;
        this.treesDirty = true;
        return true;
    }

    setShot(shot) {
        this.shot = shot || null;
        // (a held shot changes what is drawn on purpose: holdsStill)
        this.treeTiles = this.capsTiles = undefined;
        // (the houses' share is the whole HOUSE_TRIANGLES in a held shot: houseCap)
        this.capsDirty = true;
        this.rankTrees(this.treeBike || this.rankBike, true);
    }

    setTrees(share, near) {
        const s = share === undefined ? 1 : share, n = near === undefined ? Scenery.TREE_NEAR_CAP : Math.min(near, Scenery.TREE_NEAR_CAP);
        if (s === this.treeShare && n === this.treeNear) return;
        this.treeShare = s;
        this.treeNear = n;
        this.rankTrees(this.treeBike || this.rankBike, true);
    }

    // The forest mesh of one part of a shape at a level, made the first time it is asked for, with room for every tree
    // the level can hold
    forestMesh(shape, level, k, part) {
        const key = `${shape.name}:${level}:${k}`;
        let mesh = this.forestMeshes.get(key);
        if (!mesh) {
            // (and room for the trees held in view and those fading: Scenery.FADE_ROOM)
            const room = Math.ceil((level === 'near' ? Scenery.TREE_NEAR_CAP : level === 'mid' ? Scenery.TREE_MID_CAP : Scenery.TREE_CAP) * Scenery.FADE_ROOM);
            mesh = Scenery.fading(new THREE.InstancedMesh(part.geometry, part.material, room));
            mesh.setColorAt(0, new THREE.Color(1, 1, 1));
            mesh.count = 0;
            mesh.visible = false;
            mesh.name = `trees:${shape.name}:${level}`;
            mesh.frustumCulled = false;
            mesh.userData.world = 'scenery';
            mesh.userData.skipCulling = true;
            mesh.userData.treeLevel = level;
            mesh.userData.drawn = 0;
            this.forestMeshes.set(key, mesh);
            this.forest.add(mesh);
        }
        return mesh;
    }

    // The middle of the TREE_RANK_M square a place is in: what the window's choices are measured from
    static snapped(at) {
        const m = Scenery.TREE_RANK_M;
        return { x: (Math.floor(at.x / m) + 0.5) * m, z: (Math.floor(at.z / m) + 0.5) * m };
    }

    // How the window's houses, boulders, tufts and trees come and go. Measured with world-pops (4 km of the Tremola and
    // of leg 3, before this rule): the caps and the trees were chosen again for every TREE_RANK_M the bike moved, for
    // every tile that came or went and for every change of the window's room, nearest the bike first, and the furthest
    // of them came in or went out at once wherever they stood: 41 000 and 46 000 such pops, a third of them in view,
    // 4 000 and 7 600 of those in and out again within 2 s; the room's changes caused only 2 to 4% of them. So now:
    //   - A thing drawn and in the view (setView, inView) is held: it stays while it is in view and within HOLD_REACH
    //     of its kind's reach, whatever the room or the order of the rank. It is let go only out of view, or with a fade.
    //   - The room a choice is short of is taken from what is out of view, the furthest first (the held things are
    //     chosen first, the rest nearest first in what room is left).
    //   - A thing that comes into the window in view, or goes out of it in view, fades over FADE_S, and a tree that
    //     changes its level in view fades from the one to the other. Out of view it changes at once.
    // The fade is a screen-door dither in the materials the things are drawn with (fadeable): no blending, so no
    // sorting and nothing drawn twice in a pixel. A thing's share is carried in the fourth row of its instance matrix
    // (an affine matrix has 0 there), a tuft's or a footing's in a vertex attribute (`fadeCut`)
    static get FADE_S() { return 1.2; }
    // ...and a tree's change from one level to another, whose two shapes are both whole trees and can take longer
    static get SWAP_S() { return 2.4; }
    // A thing within this share of its distance past the view's edges counts as in view: the view is read for each
    // rank, which comes for every TREE_RANK_M the bike moves, and a hairpin turns the camera by up to about 10 degrees
    // in that time
    static get VIEW_WIDEN() { return 0.18; }
    // A held thing is let go once it is HOLD_REACH times as far as the furthest of its kind the rank chose
    static get HOLD_REACH() { return 1.3; }
    // The most the held things may stand over the room before the furthest of them fade out: well inside the 14 000
    // triangles between WINDOW_TRIANGLES and LEG_BUDGET
    static get HOLD_OVER() { return 6000; }
    // A level's instanced meshes have room for this share over its cap: the held trees and the ones fading out or from
    // a level are drawn besides the ones chosen
    static get FADE_ROOM() { return 1.5; }
    // The things the window's choice reads and settles in one step (rankCapsSteps)
    static get STEP_THINGS() { return 400; }

    // The material, patched in place, so that a thing's share in its instance matrix (or its `fadeCut` attribute where
    // the material says so: userData.fadeAttribute) dithers it out. A share of 1 (a cut of 0) draws it as before.
    // Its program key carries the fade, after any patch it has
    static fadeable(material) {
        // (a copy of a patched material has its marks and not its patch: known by itself)
        const known = Scenery.faded || (Scenery.faded = new WeakSet());
        if (!material || Array.isArray(material) || known.has(material)) return material;
        known.add(material);
        material.userData.fade = true;
        const before = material.onBeforeCompile;
        // A plant bends in the wind too (Scenery.WIND)
        const sway = Scenery.WIND.kinds[material.userData.vegetation];
        const key = `${material.customProgramCacheKey()}|fade${material.userData.fadeAttribute ? '-attr' : ''}${material.defines && material.defines.FADE_OBJECT !== undefined ? '-object' : ''}${sway ? `|sway-${material.userData.vegetation}` : ''}`;
        if (material.userData.fadeAttribute) material.defines = { ...(material.defines || {}), FADE_ATTRIBUTE: '' };
        material.onBeforeCompile = (shader, renderer) => {
            if (before) before.call(material, shader, renderer);
            Scenery.injectFade(shader);
            if (sway) Scenery.injectSway(shader, sway);
        };
        material.customProgramCacheKey = () => key;
        material.needsUpdate = true;
        return material;
    }

    // FADE_OBJECT (js/world/modelfade.js): the cut of the whole object besides, in the same place of its view matrix, or a
    // uniform on WebGPU (js/gpu/materials.js). FADE_FROM and FADE_REACH: thinned by the metres from the eye
    // The dither: a cut c > 0 leaves out the pixels whose noise is under c, a cut c < 0 those whose noise is at or over
    // 1 + c. So the two levels of a tree that changes its level draw complementary pixels (Scenery.fadeValue), and no
    // pixel of it is drawn twice or left empty. The noise is interleaved gradient noise of the pixel's place
    static injectFade(shader) {
        const vertex = shader.vertexShader, fragment = shader.fragmentShader;
        // (a copy that was given the patch of the one it is like)
        if (vertex.includes('varying float vFadeCut;')) return;
        if (!vertex.includes('#include <begin_vertex>') || !fragment.includes('#include <clipping_planes_fragment>')) {
            throw new Error('Scenery.injectFade: the shader has no begin_vertex or clipping_planes_fragment chunk to fade');
        }
        shader.vertexShader = vertex
            .replace('#include <common>', '#include <common>\nvarying float vFadeCut;\n#ifdef USE_INSTANCING\nmat4 fadeInstance;\n#elif defined( FADE_ATTRIBUTE )\nattribute float fadeCut;\n#endif\n#ifdef FADE_OBJECT\n#ifdef FADE_UNIFORM\nuniform float fadeOfObject;\n#else\nmat4 fadeView;\n#endif\n#endif')
            .replace('#include <begin_vertex>', `#ifdef USE_INSTANCING
fadeInstance = instanceMatrix;
vFadeCut = fadeInstance[0][3];
fadeInstance[0][3] = 0.0;
#define instanceMatrix fadeInstance
#elif defined( FADE_ATTRIBUTE )
vFadeCut = fadeCut;
#else
vFadeCut = 0.0;
#endif
#ifdef FADE_OBJECT
#ifdef FADE_UNIFORM
float fadeWhole = fadeOfObject;
#else
fadeView = modelViewMatrix;
float fadeWhole = fadeView[0][3];
fadeView[0][3] = 0.0;
#define modelViewMatrix fadeView
#endif
if ( fadeWhole != 0.0 ) vFadeCut = fadeWhole;
#endif
#ifdef FADE_REACH
float fadeFar = clamp( ( distance( ( modelMatrix * vec4( position, 1.0 ) ).xz, cameraPosition.xz ) - FADE_FROM ) / ( FADE_REACH - FADE_FROM ), 0.0, 1.0 );
if ( fadeFar > abs( vFadeCut ) ) vFadeCut = - fadeFar;
#endif
#include <begin_vertex>`);
        shader.fragmentShader = fragment
            .replace('#include <common>', '#include <common>\nvarying float vFadeCut;')
            .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if ( vFadeCut != 0.0 ) {
	float fadeNoise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
	if ( vFadeCut > 0.0 ? fadeNoise < vFadeCut : fadeNoise >= 1.0 + vFadeCut ) discard;
}`);
    }

    // The wind in the trees. `kinds`: how far a plant's top goes (bend, in metres at h m up: bend * h^2 / (h + 8)) and its
    // boughs' own shiver (bough, m), a stiff conifer less than a broadleaf. `calm` is the strength in dry weather and
    // `storm` what full rain or snow adds; the gusts and the way they blow are the roadside grass's (Roadside.plantMaterial)
    static get WIND() {
        return {
            kinds: { conifer: { bend: 0.056, bough: 0.06 }, broadleaf: { bend: 0.075, bough: 0.12 }, bush: { bend: 0.2, bough: 0.08 } },
            calm: 0.7, storm: 0.8
        };
    }

    static get windUniforms() {
        if (!Scenery.windShared) Scenery.windShared = { uWindTime: { value: 0 }, uWindForce: { value: 0 } };
        return Scenery.windShared;
    }

    // Once a frame (Effects.frame). Still for a player whose system asks for reduced motion: a whole forest moves
    static blow(game, now = performance.now()) {
        const u = Scenery.windUniforms, mix = (game.weatherSystem && game.weatherSystem.mix) || {};
        u.uWindTime.value = (now / 1000) % 3600;
        u.uWindForce.value = (Scenery.WIND.calm + Scenery.WIND.storm * Math.min(1, (mix.rain || 0) + (mix.snow || 0))) * (typeof Game === 'undefined' ? 1 : Game.shakeShare());
    }

    // The bend, after injectFade (it reads the instance's matrix with the fade's cut taken out). It is a function of the
    // plant's foot and the point's height only, so the levels of a tree and its shadow bend alike
    static injectSway(shader, { bend, bough }) {
        const f = v => v.toFixed(4);
        Object.assign(shader.uniforms, Scenery.windUniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nuniform float uWindTime;\nuniform float uWindForce;')
            .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
{
	mat4 stand = modelMatrix * fadeInstance;
	vec3 size = max( vec3( dot( stand[0].xyz, stand[0].xyz ), dot( stand[1].xyz, stand[1].xyz ), dot( stand[2].xyz, stand[2].xyz ) ), vec3( 1e-6 ) );
	vec2 foot = stand[3].xz;
	float high = max( 0.0, transformed.y * sqrt( size.y ) );
	float gust = sin( dot( foot, vec2( 0.11, 0.17 ) ) - uWindTime * 1.3 ) * 0.6 + sin( dot( foot, vec2( -0.31, 0.23 ) ) - uWindTime * 2.1 ) * 0.4;
	vec2 push = vec2( 0.8, 0.6 ) * ( 0.35 + 0.65 * gust ) * ${f(bend)} * high * high / ( high + 8.0 );
	// Each side of the crown at its own time
	float turn = uWindTime * 3.7 + dot( foot, vec2( 1.7, 2.3 ) ) + high * 0.9;
	push += vec2( sin( turn + position.x * 1.3 ), cos( turn * 1.17 + position.z * 1.3 ) ) * ${f(bough)} * high / ( high + 4.0 );
	vec3 blown = vec3( push.x, 0.0, push.y ) * uWindForce;
	transformed += vec3( dot( stand[0].xyz, blown ), dot( stand[1].xyz, blown ), dot( stand[2].xyz, blown ) ) / size;
}
#endif`);
    }

    // The sun's shadow of a fading thing fades with it: a depth material of the same dither for each material (three
    // copies the material's map and alpha test onto it for each draw)
    static fadeDepth(material) {
        Scenery.fadeDepths = Scenery.fadeDepths || new Map();
        let depth = Scenery.fadeDepths.get(material);
        if (!depth) {
            depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
            depth.userData.fadeAttribute = !!material.userData.fadeAttribute;
            depth.userData.vegetation = material.userData.vegetation;
            Scenery.fadeable(depth);
            Scenery.fadeDepths.set(material, depth);
        }
        return depth;
    }

    // A mesh drawn with the fade, its shadow too
    static fading(mesh) {
        const all = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of all) Scenery.fadeable(material);
        mesh.customDepthMaterial = Scenery.fadeDepth(all[0]);
        return mesh;
    }

    // The view the window's choices read this frame (Game.watchWindow): the camera's frustum. Null leaves everything out
    // of view, so every change is made at once, as before (a check or a test with no camera)
    setView(camera) {
        if (!camera) {
            this.view = null;
            return;
        }
        const view = this.view || (this.view = { frustum: new THREE.Frustum(), matrix: new THREE.Matrix4(), at: new THREE.Vector3() });
        camera.updateMatrixWorld();
        view.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        view.frustum.setFromProjectionMatrix(view.matrix);
        view.at.setFromMatrixPosition(camera.matrixWorld);
    }

    // Whether a thing of radius r at (x, y, z) is in the view, widened by VIEW_WIDEN of its distance
    inView(x, y, z, r) {
        const view = this.view;
        if (!view) return false;
        const reach = r + Scenery.VIEW_WIDEN * Math.hypot(x - view.at.x, y - view.at.y, z - view.at.z);
        for (const plane of view.frustum.planes) if (plane.normal.x * x + plane.normal.y * y + plane.normal.z * z + plane.constant < -reach) return false;
        return true;
    }

    // The fade of a thing: {level, amount, old, dir, slots}. `level` is what is drawn (a tree's level, or the kind),
    // `amount` its share, `old` the level it fades from (drawn at the rest of the share), `dir` +1 while it comes or
    // stays, -1 while it goes. Kept by the thing's place, so a tile built again keeps its things' fades
    fadeOf(key, kind) {
        const fades = this.fades || (this.fades = new Map());
        let st = fades.get(key);
        if (!st) fades.set(key, st = { key, kind, level: null, amount: 1, old: null, dir: 1, slots: [] });
        return st;
    }

    // Whether a thing is drawn and staying (not going): what a hold reads
    static shown(st) {
        return !!st && st.level !== null && st.dir > 0;
    }

    // A thing chosen to be drawn at `level`: it comes in at once out of view, or fades in; a change of level in view
    // fades from the one to the other. `seen`: in view now
    fadeTo(st, level, seen) {
        if (st.level === null) {
            Object.assign(st, { level, amount: seen ? 0 : 1, old: null, dir: 1 });
        } else if (st.level !== level) {
            if (!seen) Object.assign(st, { level, amount: 1, old: null, dir: 1 });
            // (back to the level it was fading from: the same fade, the other way)
            else if (st.old === level) Object.assign(st, { level, old: st.level, amount: 1 - st.amount, dir: 1 });
            // (a thing still coming in, or in a fade already, finishes it first: the choice after it ends makes the
            // change. Its share at once at the new level changed its shape at once)
            else if (st.amount < 1 || st.old) Object.assign(st, { dir: 1, later: true });
            else Object.assign(st, { level, old: st.level, amount: 0, dir: 1 });
        } else {
            st.dir = 1;
        }
    }

    // A thing that changes its level is drawn whole, its two levels in complementary pixels, whatever its `amount` (the
    // new level's share). To go, it goes from the level that has the more of its pixels, whole: read as a thing with an
    // amount of 0 it went at once, a pop of a whole tree in view (scenery-still: a share's cut while a tree changed its
    // level, as a step of the ladder makes both at once)
    static settleSwap(st) {
        if (!st.old) return;
        if (st.amount < 0.5) st.level = st.old;
        Object.assign(st, { old: null, amount: 1, later: false });
    }

    // A thing no longer chosen: in view it fades out (true: it is still drawn), out of view it goes at once (false)
    fadeOut(st, seen) {
        Scenery.settleSwap(st);
        if (st.level !== null && seen && st.amount > 0) {
            st.dir = -1;
            st.old = null;
            return true;
        }
        this.fades.delete(st.key);
        if (this.fadingSet) this.fadingSet.delete(st);
        return false;
    }

    // The things of a kind whose fades were not read by this choice (their tile is gone): let go
    dropFades(kind, stamp, caps = false) {
        if (!this.fades) return;
        // (a choice of the caps that a newer one has started after leaves the fades to that one)
        if (caps && stamp !== this.capsStamp) return;
        for (const [key, st] of this.fades) {
            if (st.kind !== kind || st.stamp === stamp) continue;
            this.fades.delete(key);
            if (this.fadingSet) this.fadingSet.delete(st);
        }
    }

    // The value a slot of a thing carries: its level's share, or the rest of it for the level it fades from
    static fadeValue(st, old) {
        if (old) return st.amount;
        return st.amount >= 1 ? 0 : -(1 - st.amount);
    }

    // A thing drawn: where its share is written (an instance matrix's fourth row: offset 16 n + 3, or a run of a mesh's
    // `fadeCut`), with its value now. Kept in the frame's fades while it moves
    slotFade(st, attribute, offset, stride, count, old) {
        const value = Scenery.fadeValue(st, old);
        const array = attribute.array;
        for (let i = 0; i < count; i++) array[offset + i * stride] = value;
        st.slots.push({ attribute, offset, stride, count, old });
        if (st.amount < 1 || st.dir < 0 || st.old) (this.fadingSet || (this.fadingSet = new Set())).add(st);
    }

    // The frame's step of every fade (Game.watchWindow): its share moved by dt / FADE_S and written. A fade that ends
    // asks for its kind to be chosen again, so what has gone, or the level faded from, is no longer drawn. No allocation
    stepFades(dt) {
        const set = this.fadingSet;
        if (set && set.size) this.moveFades(set, dt);
        if (this.treesFadedS === undefined) return;
        this.treesFadedS += Math.max(0, dt);
        if (this.treesFadedS >= Scenery.FADED_WAIT_S) this.treesDirty = true;
    }

    // How long a tree's ended fade waits for the next choice of the trees. What has gone is drawn at a share of nothing
    // till then, so nothing shows; each end asked for a choice of its own before, more than the bike's moves did (286 of
    // 529 in a minute at 28 m/s, 3 ms each), and at that pace a move comes first
    static get FADED_WAIT_S() { return 0.3; }

    moveFades(set, dt) {
        const step = Math.max(0, dt) / Scenery.FADE_S, swap = Math.max(0, dt) / Scenery.SWAP_S;
        for (const st of set) {
            st.amount = Math.min(1, Math.max(0, st.amount + (st.old ? swap : step) * st.dir));
            for (const slot of st.slots) {
                const value = Scenery.fadeValue(st, slot.old), array = slot.attribute.array;
                for (let i = 0; i < slot.count; i++) array[slot.offset + i * slot.stride] = value;
                slot.attribute.needsUpdate = true;
            }
            const ended = st.dir < 0 ? st.amount <= 0 : st.amount >= 1;
            if (!ended) continue;
            set.delete(st);
            if (st.dir < 0 || st.old || st.later) {
                st.old = null;
                st.later = false;
                if (st.kind !== 'tree') this.capsDirty = true;
                else if (this.treesFadedS === undefined) this.treesFadedS = 0;
            }
        }
    }

    // Whether the view holds still for a choice: the bike is in the square (`at`, Scenery.snapped) of the kind's last
    // choice (`last`) and no tile has come or gone since (`key` keeps the tiles the kind last read). Then nothing comes
    // into the view or goes out of it for the room's or the quality level's sake: a thing held in view stays (but for the
    // room's overflow, HOLD_OVER), and one in view that is not drawn is not taken. The view still changes at once out of
    // view. Measured (world-pops --stand, the bike stopped on the Tremola with the ladder stepping on a busy machine):
    // each step of the ladder's tree share took a fifth of the trees in view away, or brought them back, in a fade of
    // FADE_S; at a few hundred metres a tree is a few pixels high, and a dither of half a second over them reads as a
    // pop in a frame that is otherwise still
    holdsStill(last, at, key) {
        const still = !!last && last.x === at.x && last.z === at.z && this[key] === this.tileStamp;
        this[key] = this.tileStamp;
        return still;
    }

    // The window's caps, chosen over every tile it holds, nearest the middle of the bike's square first: the houses
    // within BUILDING_REACH_M while BUILDING_CAP and HOUSE_TRIANGLES have room, the BOULDER_CAP nearest boulders, and
    // the tufts (the tiles nearest first, TUFTS_PER_TILE a tile at the most, TUFT_CAP in all). So the same window always holds the same
    // houses, boulders and tufts, whatever order its tiles were built in (a tile built in steps finishes later than
    // one built whole: WorldStreamer). Before, each tile took what room the tiles built before it had left. Read
    // again when the tiles change and when the bike enters another square (rankTrees)
    rankCaps(bike, force = false) {
        // (a choice under way in steps finishes first: this one is made after it, capsDirty)
        if (this.capsBusy) {
            if (force) this.capsDirty = true;
            return;
        }
        Scenery.drain(this.rankCapsSteps(bike, force));
    }

    // The same in steps, a tile's meshes at a time (a tile's scenery built in steps: buildTileSteps)
    *rankCapsSteps(bike, force = false) {
        if (!bike) return;
        const at = Scenery.snapped(bike);
        const cell = `${at.x},${at.z}`;
        if (!force && !this.capsDirty && cell === this.capsCell) return;
        const still = this.holdsStill(this.capsBike, at, 'capsTiles');
        this.capsCell = cell;
        this.capsBike = at;
        this.capsDirty = false;
        // (nearest the bike, or the second place whose land is held: WorldStreamer.also)
        const also = this.also, d = also ? (x, z) => { let least = Math.hypot(x - at.x, z - at.z); for (let p = also; p; p = p.next) least = Math.min(least, Math.hypot(x - p.x, z - p.z)); return least; } : (x, z) => Math.hypot(x - at.x, z - at.z);
        const order = (p, q) => p.d - q.d || p.x - q.x || p.z - q.z;
        const houseCap = this.houseCap();
        const tiles = [...this.perTile].filter(([, h]) => h.candidates);
        const houses = [], boulders = [], tufts = [];
        for (const [key, h] of tiles) {
            yield;
            h.candidates.houses.forEach((c, i) => houses.push({ key, i, c, x: c.x, z: c.z, d: d(c.x, c.z) }));
            h.candidates.boulders.forEach((c, i) => boulders.push({ key, i, c, x: c.x, z: c.z, d: d(c.x, c.z), shape: h.candidates.boulderShape }));
            h.candidates.tufts.forEach((c, i) => tufts.push({ key, i, c, x: c.x, z: c.z, d: d(c.x, c.z) }));
        }
        const chosen = new Map(tiles.map(([key]) => [key, { houses: [], houseLevels: [], boulders: [], tufts: [], going: [] }]));
        const fades = this.fades || (this.fades = new Map());
        const stamp = this.capsStamp = (this.capsStamp || 0) + 1;
        // Which are in view, and which of those are drawn and held (Scenery.FADE_S), each kind within HOLD_REACH of the
        // reach of its last choice
        // (each a step of STEP_THINGS things: the window's tufts and boulders took a step of 47 ms read whole)
        const scenery = this;
        const look = function* (list, kind, reachM, y, r) {
            const keys = new Map();
            const holdM = (reachM || Infinity) * Scenery.HOLD_REACH;
            let n = 0;
            for (const e of list) {
                if (++n % Scenery.STEP_THINGS === 0) yield;
                // (a tuft's key is `u`, not its kind's first letter: `t` is the trees' (rankTrees), and a tree and a tuft at
                // one place shared a fade; and two of a kind at one place each have their own, by their order there)
                if (!e.c.fk) {
                    const base = `${kind === 'tuft' ? 'u' : kind[0]}${Math.round(e.x * 10)},${Math.round(e.z * 10)}`;
                    const n = (keys.get(base) || 0) + 1;
                    keys.set(base, n);
                    e.c.fk = n > 1 ? `${base}#${n}` : base;
                }
                e.fk = e.c.fk;
                e.seen = scenery.inView(e.x, y(e.c), e.z, r);
                e.keep = e.seen && (still || e.d <= holdM) && Scenery.shown(fades.get(e.fk));
                // (while the view holds still nothing comes into it: holdsStill)
                e.shut = still && e.seen && !e.keep;
            }
        };
        // What a kind's choice leaves: the things chosen fade in or stay, the rest in view fade out (`going`, drawn until
        // they have gone), the rest out of view go now
        const settle = function* (list, kind, into) {
            let n = 0;
            for (const e of list) {
                if (++n % Scenery.STEP_THINGS === 0) yield;
                if (e.take) {
                    chosen.get(e.key)[into].push(e.i);
                    const st = scenery.fadeOf(e.fk, kind);
                    scenery.fadeTo(st, e.level || kind, e.seen);
                    st.stamp = stamp;
                } else {
                    const st = fades.get(e.fk);
                    if (st && scenery.fadeOut(st, e.seen)) {
                        st.stamp = stamp;
                        e.going = true;
                    }
                }
            }
        };
        yield;
        houses.sort(order);
        yield* look(houses, 'house', Scenery.HOUSE_OUT_M, c => c.matrix.elements[13] + 5, 12);
        // Every house within BUILDING_REACH_M is drawn (HOUSE_FAR_CAP of them at the most, the held ones first), at its
        // far level (houseLevels); then the nearest at the near level, the held ones at it first, while the houses'
        // share (houseCap) and the parts' cap have room. While the view holds still a held house keeps its level
        let instances = 0, triangles = 0, houseCount = 0;
        const levelOf = e => (fades.get(e.fk) || {}).level;
        const farCost = e => e.c.farCost ?? (e.c.farCost = Scenery.trianglesOf(Scenery.houseLevels(e.c.home).far) + Scenery.FOOTING_TRIANGLES + (e.c.door ? Scenery.doorTriangles(e.c.door, 'far') : 0) + (e.c.steps && e.c.steps.flight ? Scenery.stepsTriangles(e.c.steps, 'far') : 0) + (e.c.ramp && e.c.ramp.ramp ? Scenery.RAMP_TRIANGLES : 0) + (e.c.wagonSteps && e.c.wagonSteps.flight ? Scenery.stepsTriangles(e.c.wagonSteps, 'far') : 0));
        for (const e of houses) {
            if (!e.keep || e.d > Scenery.BUILDING_REACH_M * Scenery.HOLD_REACH) continue;
            e.take = true;
            e.level = 'far';
            houseCount++;
            triangles += farCost(e);
        }
        for (const e of houses) {
            if (e.take || e.shut) continue;
            if (e.d > Scenery.BUILDING_REACH_M || houseCount >= Scenery.HOUSE_FAR_CAP) break;
            e.take = true;
            e.level = 'far';
            houseCount++;
            triangles += farCost(e);
        }
        // The houses take no more of the window than they took before the far level, so the trees keep their room: the
        // share they spend (`spend`) is what the whole houses nearest first within their share and cap came to, the far
        // ones included. Spent to the share's last triangle, the far houses took the room the whole ones had left
        // unspent, which the trees had: at the Gotthard leg's km 3, 21 far trees at 743 m and more, 11 of them in view
        let spend = 0;
        {
            let parts = 0;
            for (const e of houses) {
                if (e.d > Scenery.BUILDING_REACH_M) break;
                if (e.shut || parts + e.c.parts > Scenery.BUILDING_CAP || spend + e.c.cost > houseCap) continue;
                parts += e.c.parts;
                spend += e.c.cost;
            }
            spend = Math.max(spend, triangles);
        }
        // The houses further out (HOUSE_OUT_M), over that: the held ones first, then those in view, then the nearest (the
        // village ahead was short of the room that houses behind the bike had taken)
        {
            const room = Scenery.HOUSE_OUT_TRIANGLES * Math.min(1, (this.caps || Scenery.capsOf()).scale);
            let out = 0;
            for (const turn of ['held', 'seen', 'rest']) for (const e of houses) {
                const held = turn === 'held';
                if (e.take || (held ? !e.keep : e.shut || e.d > Scenery.HOUSE_OUT_M || (turn === 'seen' && !e.seen))) continue;
                if (houseCount >= Scenery.HOUSE_FAR_CAP || out + farCost(e) > room) { if (held) continue; break; }
                e.take = true;
                e.level = 'far';
                houseCount++;
                out += farCost(e);
            }
            triangles += out;
            spend += out;
            this.outTriangles = out;
        }
        // (a model no dearer than its far level is drawn near whatever the room)
        const extra = e => Math.max(0, e.c.cost - farCost(e));
        const up = e => {
            if (instances + e.c.parts > Scenery.BUILDING_CAP || (extra(e) && triangles + extra(e) > spend)) return false;
            e.level = 'near';
            instances += e.c.parts;
            triangles += extra(e);
            return true;
        };
        // (held near in view first, by HOLD_OVER over the share at the most, also while the view holds still: there the
        // room that fell after a put-down kept every held house whole, 13 000 triangles over the houses' share on leg 12,
        // and the window 448 000 where it stood at 438 000. Past it the furthest go to their far level, in a fade)
        for (const e of houses) {
            if (!e.take || !e.keep || levelOf(e) !== 'near') continue;
            if (up(e)) continue;
            if (triangles + extra(e) <= spend + this.holdOver(still)) {
                e.level = 'near';
                instances += e.c.parts;
                triangles += extra(e);
            }
        }
        for (const e of houses) {
            if (!e.take || e.level === 'near' || e.d > Scenery.HOUSE_NEAR_M) continue;
            if (still && e.keep && levelOf(e) === 'far') continue;
            up(e);
        }
        for (const e of houses) if (e.take) e.c.drawLevel = e.level;
        yield* settle(houses, 'house', 'houses');
        for (const e of houses) if (e.take) chosen.get(e.key).houseLevels.push(e.level);
        const housesGoing = houses.filter(e => e.going).map(e => e.c);
        if (this.left) housesGoing.push(...this.stillLeaving(this.left.houses, c => c.fk, stamp));
        yield;
        boulders.sort(order);
        yield* look(boulders, 'boulder', this.boulderReachM, c => c.matrix.elements[13], 3);
        let boulderCount = 0;
        for (const e of boulders) if (e.keep && boulderCount < Scenery.BOULDER_CAP * Scenery.HOLD_REACH) { e.take = true; boulderCount++; }
        for (const e of boulders) {
            if (boulderCount >= Scenery.BOULDER_CAP) break;
            if (e.take || e.shut) continue;
            e.take = true;
            boulderCount++;
            this.boulderReachM = e.d;
        }
        yield* settle(boulders, 'boulder', 'boulders');
        const bouldersDrawn = boulders.filter(e => e.take || e.going)
            // (a tile let go of while the choice ran in steps has nothing to draw)
            .filter(e => this.perTile.has(e.key)).map(e => ({ c: e.c, shape: e.shape }));
        // (and those of a tile let go of, fading out: leave)
        if (this.left) bouldersDrawn.push(...this.stillLeaving(this.left.boulders, e => e.c.fk, stamp));
        yield;
        // (the tufts a tile at a time, its nearest tuft first: a tuft mesh for each tile a few were spread over put the
        // window over its meshes' margin)
        const tileNear = new Map();
        for (const e of tufts) tileNear.set(e.key, Math.min(tileNear.has(e.key) ? tileNear.get(e.key) : Infinity, e.d));
        tufts.sort((p, q) => tileNear.get(p.key) - tileNear.get(q.key) || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0) || order(p, q));
        yield* look(tufts, 'tuft', this.tuftReachM, c => c.y, 0.6);
        let tuftsTaken = 0;
        const perTile = new Map();
        const count = e => perTile.set(e.key, (perTile.get(e.key) || 0) + 1);
        for (const e of tufts) if (e.keep && tuftsTaken < Scenery.TUFT_CAP * Scenery.HOLD_REACH) { e.take = true; tuftsTaken++; count(e); }
        let tuftReach = 0;
        for (const e of tufts) {
            if (tuftsTaken >= Scenery.TUFT_CAP) break;
            if (e.take || e.shut || e.d > Scenery.TUFT_DRAW_M || (perTile.get(e.key) || 0) >= Scenery.TUFTS_PER_TILE) continue;
            e.take = true;
            tuftsTaken++;
            count(e);
            tuftReach = Math.max(tuftReach, e.d);
        }
        if (tuftReach > 0) this.tuftReachM = tuftReach;
        yield* settle(tufts, 'tuft', 'tufts');
        for (const e of tufts) if (e.going) chosen.get(e.key).going.push(e.i);
        for (const [key, h] of tiles) {
            if (h.leavingTufts?.length) chosen.get(key).leaving = this.stillLeaving(h.leavingTufts, t => t.fk, stamp);
        }
        for (const kind of ['house', 'boulder', 'tuft']) this.dropFades(kind, stamp, true);
        let walls = false;
        this.capsBusy = true;
        try {
            for (const [key, h] of tiles) {
                // (a tile let go of meanwhile has nothing to draw)
                if (this.perTile.get(key) !== h) continue;
                if (this.applyCaps(h, chosen.get(key))) {
                    walls = true;
                    // (counts every change of the houses that stand: WorldEnvironment.cameraFaces lists their walls)
                    this.stamp = (this.stamp || 0) + 1;
                }
                yield;
            }
        } finally {
            this.capsBusy = false;
        }
        if (walls) this.stamp = (this.stamp || 0) + 1;
        this.drawBoulders(bouldersDrawn);
        yield;
        yield* this.drawHousesSteps(tiles, chosen, housesGoing);
        // (the trees take the room the houses and boulders leave: Scenery.rankTrees)
        this.treesDirty = true;
    }

    // One of each house model's parts, each boulder's shape and a tuft, as the window draws them (instanced, in their
    // own materials), to compile their programs before the ride (Game.prewarmWorldScenery): the window's caps put a
    // model in view first at any moment of a ride, and its program compiled then cost a frame of 230 ms (world-shot)
    warmGroup() {
        const group = new THREE.Group();
        const far = new THREE.Matrix4().makeTranslation(0, -10000, 0);
        // (and the plain hut and the block a big mapped wall is drawn as: Scenery.housePose, plain())
        const homes = new Set([...this.set().houses, ...(this.set().local ? this.set().local.houses.values() : []), ...(this.set().modern ? this.set().modern.houses.values() : []), ...(this.set().sheds || []), ...this.plain().houses, ...this.plain().walls]);
        for (const home of homes) {
            this.instanced(home.parts, [far], `warm:${home.name}`, group);
            if (!home.plain) group.add(Scenery.farHousesMesh([{ home, matrix: far }]));
        }
        for (let shape = 0; shape < Scenery.BOULDER_SHAPES; shape++) this.instanced([Scenery.boulderPart(shape)], [far], 'warm:boulders', group);
        group.add(Scenery.tuftMesh([{ x: 0, y: -10000, z: 0, size: 1, turn: 0, green: true }, { x: 0, y: -10000, z: 0, size: 1, turn: 0, green: false }]));
        if (typeof TreeLeaves !== 'undefined' && !Scenery.onCard()) group.add(...TreeLeaves.warm(far));
        group.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; } });
        return group;
    }

    // The chosen houses of every tile into the window's meshes: a mesh for each part of each model, and one mesh of
    // their footings in stone, made again when the houses drawn change (a mesh for each model of each tile with any put
    // the window over its meshes' margin once the caps were shared over the window)
    drawHouses(tiles, chosen, going = []) {
        Scenery.drain(this.drawHousesSteps(tiles, chosen, going));
    }

    // The same in steps, a model at a time; the houses drawn stay until the new ones are made
    *drawHousesSteps(tiles, chosen, going = []) {
        const list = [];
        for (const [key, h] of tiles) {
            if (this.perTile.get(key) !== h || !h.candidates) continue;
            for (const i of chosen.get(key).houses) list.push(h.candidates.houses[i]);
        }
        // (and the houses fading out in view: Scenery.FADE_S)
        for (const c of going) list.push(c);
        const fades = this.fades || (this.fades = new Map());
        // Each house at its level, and at the level it fades from while it changes level in view (houseLevels)
        const levelsOf = c => {
            const st = c.fk ? fades.get(c.fk) : null;
            const level = st && (st.level === 'near' || st.level === 'far') ? st.level : c.drawLevel || 'near';
            return st && st.old && st.old !== level ? [level, st.old] : [level];
        };
        // (read once: a fade that ends while the meshes are made in steps changes them, and the level it faded from was
        // then left with no share written, drawn whole for a frame)
        const levels = new Map(list.map(c => [c, levelsOf(c)]));
        const sig = list.map(c => `${c.x},${c.z}:${levels.get(c).join('/')}`).join('|');
        if (sig === this.housesSig) return;
        const made = new THREE.Group();
        const byHome = new Map();
        for (const c of list) {
            for (const level of levels.get(c)) {
                const key = `${c.home.name}:${level}`;
                if (!byHome.has(key)) byHome.set(key, { home: c.home, level, homes: [] });
                byHome.get(key).homes.push(c);
            }
        }
        const meshesOf = new Map();
        // (the far levels of every model in one mesh of their own, each house a run of its vertices: farHousesMesh)
        const farList = [];
        for (const [key, { home, level, homes }] of byHome) {
            if (level === 'far') {
                for (const c of homes) farList.push(c);
                continue;
            }
            const before = made.children.length;
            this.instanced(Scenery.houseLevels(home)[level], homes.map(c => c.matrix), `houses:${home.name}`, made);
            meshesOf.set(key, made.children.slice(before));
            yield;
        }
        const farMesh = farList.length ? Scenery.farHousesMesh(farList) : null;
        if (farMesh) made.add(farMesh);
        const footing = list.length ? Scenery.footingMesh(list.map(c => ({ ...c.foot, door: c.door || null, steps: c.steps || null, ramp: c.ramp || null, wagonSteps: c.wagonSteps || null, doorLevel: levels.get(c)[0] === 'far' ? 'far' : 'near' })), 'houses:footing', true) : null;
        if (footing) made.add(footing);
        yield;
        // (a choice made whole meanwhile is the one drawn)
        if (sig === this.housesSig) {
            made.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
            return;
        }
        this.housesSig = sig;
        for (const mesh of [...this.houseGroup.children]) {
            this.houseGroup.remove(mesh);
            if (mesh.isInstancedMesh) mesh.dispose();
            else mesh.geometry.dispose();
        }
        // Each house's share into its parts at each level it is drawn at, and its footing (whole while the house only
        // changes its level)
        list.forEach((c, k) => {
            const st = c.fk ? fades.get(c.fk) : null;
            if (!st) return;
            st.slots.length = 0;
            // (the level it fades from: the second; a fade that has ended since leaves it at none of its pixels)
            const [own] = levels.get(c);
            for (const level of levels.get(c)) {
                if (level === 'far') {
                    const run = farMesh.userData.runs.get(c);
                    this.slotFade(st, farMesh.geometry.attributes.fadeCut, run.first, 1, run.count, level !== own);
                    continue;
                }
                const key = `${c.home.name}:${level}`;
                const n = byHome.get(key).homes.indexOf(c);
                for (const mesh of meshesOf.get(key)) this.slotFade(st, mesh.instanceMatrix, n * 16 + 3, 1, 1, level !== own);
            }
            if (footing && !st.old) this.slotFade(st, footing.geometry.attributes.fadeCut, footing.userData.runs[k].first, 1, footing.userData.runs[k].count, false);
        });
        const meshes = [...made.children];
        for (const mesh of meshes) {
            mesh.castShadow = mesh.receiveShadow = true;
            this.houseGroup.add(mesh);
        }
        if (meshes.length && this.onMeshes) this.onMeshes(meshes);
    }

    // The chosen boulders of every tile into the window's meshes, a mesh for each shape, nearest first, and those
    // fading out in view (Scenery.FADE_S)
    drawBoulders(chosen) {
        const byShape = new Map();
        for (const { c, shape } of chosen) (byShape.get(shape) || byShape.set(shape, []).get(shape)).push(c);
        this.boulderMeshes = this.boulderMeshes || new Map();
        const fades = this.fades || (this.fades = new Map());
        const added = [];
        for (let shape = 0; shape < Scenery.BOULDER_SHAPES; shape++) {
            const list = byShape.get(shape) || [];
            let mesh = this.boulderMeshes.get(shape);
            if (!mesh && !list.length) continue;
            if (!mesh) {
                const part = Scenery.boulderPart(shape);
                mesh = Scenery.fading(new THREE.InstancedMesh(part.geometry, part.material, Math.ceil(Scenery.BOULDER_CAP * Scenery.FADE_ROOM)));
                mesh.name = 'boulders';
                mesh.frustumCulled = false;
                mesh.userData.world = 'scenery';
                this.boulderMeshes.set(shape, mesh);
                this.boulderGroup.add(mesh);
                added.push(mesh);
            }
            let n = 0;
            for (const c of list) {
                if (n >= mesh.instanceMatrix.count) break;
                mesh.setMatrixAt(n, c.matrix);
                const st = c.fk ? fades.get(c.fk) : null;
                if (st) {
                    st.slots.length = 0;
                    this.slotFade(st, mesh.instanceMatrix, n * 16 + 3, 1, 1, false);
                }
                n++;
            }
            mesh.count = n;
            mesh.visible = n > 0;
            mesh.instanceMatrix.needsUpdate = true;
        }
        if (added.length && this.onMeshes) this.onMeshes(added);
    }

    // A tile's chosen houses, boulders and tufts drawn, its meshes made again where the choice changed. True when its
    // houses changed
    applyCaps(h, pick) {
        const sig = JSON.stringify(pick);
        if (h.capSig === sig) return false;
        const housesBefore = h.capSig ? JSON.stringify(JSON.parse(h.capSig).houses) : null;
        h.capSig = sig;
        const group = h.group;
        for (const mesh of group.children.filter(o => /^tufts$/.test(o.name))) {
            group.remove(mesh);
            if (mesh.isInstancedMesh) mesh.dispose();
            else mesh.geometry.dispose();
        }
        const added = [];
        const c = h.candidates;
        // The walls of the houses drawn, which the bike cannot ride through (houseAt; the houses themselves are drawn
        // over the window: drawHouses)
        const standing = [];
        let parts = 0, houseTriangles = 0;
        pick.houses.forEach((i, k) => {
            const house = c.houses[i];
            standing.push(house.walls, ...(house.solids || []));
            // (a house at its far level: its far level's parts and triangles; Scenery.houseLevels)
            const far = pick.houseLevels && pick.houseLevels[k] === 'far';
            // (a model's far level is a run of the far houses' one mesh, no instance: farHousesMesh)
            parts += far ? 0 : house.parts;
            houseTriangles += far && house.farCost !== undefined ? house.farCost : house.cost;
        });
        const before = group.children.length;
        // (and the tufts fading out in view, Scenery.FADE_S; each tuft's share into its run of the mesh)
        const drawn = [...pick.tufts, ...(pick.going || [])].map(i => c.tufts[i]);
        if (pick.leaving) drawn.push(...pick.leaving);
        if (drawn.length) {
            const mesh = Scenery.tuftMesh(drawn);
            const fades = this.fades || (this.fades = new Map());
            const cut = mesh.geometry.attributes.fadeCut, first = mesh.userData.tuftFirst;
            drawn.forEach((t, k) => {
                const st = t.fk ? fades.get(t.fk) : null;
                if (!st) return;
                st.slots.length = 0;
                this.slotFade(st, cut, first[k], 1, first[k + 1] - first[k], false);
            });
            group.add(mesh);
        }
        added.push(...group.children.slice(before));
        const boulderTriangles = pick.boulders.length ? pick.boulders.length * Scenery.boulderPart(c.boulderShape).triangles : 0;
        this.houseInstances += parts - h.house;
        this.houseTriangles += houseTriangles - h.houseTriangles;
        this.triangles += houseTriangles + boulderTriangles - h.houseTriangles - (h.boulderTriangles || 0);
        this.boulderCount = (this.boulderCount || 0) + pick.boulders.length - (h.boulders || 0);
        this.tuftCount = (this.tuftCount || 0) + pick.tufts.length - (h.tufts || 0);
        Object.assign(h, { house: parts, houseTriangles, walls: standing, boulders: pick.boulders.length, boulderTriangles, tufts: pick.tufts.length });
        if (added.length && this.onMeshes) this.onMeshes(added);
        return housesBefore !== JSON.stringify(pick.houses);
    }

    // The `count` nearest of a list of sites by their distance `d`, nearest first, and any others as near as the furthest
    // of them falls in: the distances are counted in rings of 8 m and only the rings that hold the count are sorted.
    // Sorting the whole list was half the time of a choice of the trees
    static nearestOf(sites, count) {
        if (count <= 0) return [];
        const nearer = (a, b) => a.d - b.d;
        if (sites.length <= count) return sites.sort(nearer);
        const last = 1023, rings = new Uint32Array(last + 1);
        for (const site of sites) rings[Math.min(last, site.d >> 3)]++;
        let ring = 0;
        for (let sum = rings[0]; sum < count; sum += rings[ring]) ring++;
        return sites.filter(site => Math.min(last, site.d >> 3) <= ring).sort(nearer);
    }

    // Draws the window's trees, each at its level. Of the trees of every tile, nearest the bike first: the share the
    // quality level draws, at most TREE_CAP, while the triangle cap has room for each at its far level after
    // TREE_NEAR_KEPT near trees' worth of it (the houses, the boulders and the stones come first). The trees drawn and
    // in view are held (Scenery.FADE_S): they take their room first, so what the room is short of is taken from the
    // trees out of view, the furthest first. Then, out of the room left and nearest first, the trees within TREE_NEAR_M
    // at the near level (treeNear of them at the most) and the next within TREE_MID_M at the mid level (TREE_MID_CAP
    // times the share), the rest far. A tree that comes, goes or changes its level in view fades. So the nearest trees
    // are always drawn, and the window holds no more than the cap, or what TREES_LEAST takes over it, and HOLD_OVER over
    // that at the most while it holds.
    // Read again when the tiles change, for every TREE_RANK_M the bike moves and FADED_WAIT_S after a fade ends
    rankTrees(bike, force = false) {
        if (!bike) return;
        if (Scenery.onCard()) {
            if (force && GpuForest.state) GpuForest.state.stale = true;
            return;
        }
        // (from the middle of the bike's TREE_RANK_M square, so the trees drawn are the same whatever order the tiles
        // came in and wherever in the square the bike was when they did)
        bike = Scenery.snapped(bike);
        const last = this.treeBike;
        if (!force && !this.treesDirty && last && last.x === bike.x && last.z === bike.z) return;
        const still = this.holdsStill(last, bike, 'treeTiles');
        this.treeBike = { x: bike.x, z: bike.z };
        this.treesDirty = false;
        this.treesFadedS = undefined;
        const fades = this.fades || (this.fades = new Map());
        const stamp = this.treeStamp = (this.treeStamp || 0) + 1;
        // The tiles nearest first, and their trees until the cap is sure to be among them: a tile whose nearest point
        // is past the furthest tree taken so far, once the cap is reached, holds none of the nearest. Past it only the
        // trees drawn now are read, as one held in view may stand there
        // (nearest the bike, or a place a film shows beside it: WorldStreamer.also. Its trees stand before the picture turns to it)
        const half = WorldData.TILE_M / 2, from = [bike, ...WorldStreamer.chain(this.also)];
        const tiles = [];
        for (const [key, held] of this.perTile) {
            if (!held.treeSites || !held.treeSites.length) continue;
            const [tx, tz] = key.split(',').map(Number);
            let d = Infinity;
            for (const p of from) d = Math.min(d, Math.hypot(Math.max(0, Math.abs(p.x - (tx * WorldData.TILE_M + half)) - half), Math.max(0, Math.abs(p.z - (tz * WorldData.TILE_M + half)) - half)));
            tiles.push({ held, d });
        }
        tiles.sort((a, b) => a.d - b.d);
        const all = [];
        let furthest = 0;
        for (const { held, d } of tiles) {
            const past = all.length >= Scenery.TREE_CAP && d > furthest;
            for (const site of held.treeSites) {
                if (past && (!this.view || !fades.has(site.key))) continue;
                const dx = site.x - bike.x, dz = site.z - bike.z;
                site.d = Math.sqrt(dx * dx + dz * dz);
                for (let k = 1; k < from.length; k++) site.d = Math.min(site.d, Math.hypot(site.x - from[k].x, site.z - from[k].z));
                // (a bush far off is a speck, and its place in the cap a tree's: high up it is painted, LandShade's scrub)
                if (site.shape.kind === 'bush' && site.d > Scenery.BUSH_REACH_M && !fades.has(site.key)) continue;
                if (!past && site.d > furthest) furthest = site.d;
                all.push(site);
            }
        }
        // Which of those drawn are in view and held, and the rest a choice may take. A dense window has near 10 000 trees
        // of which TREE_CAP at the most are drawn: whether a tree is in view is asked only where the answer is used
        const holdM = (this.treeReachM || Infinity) * Scenery.HOLD_REACH;
        const had = [], chosen = [], free = [];
        for (const site of all) {
            const st = fades.get(site.key);
            site.seen = null;
            if (st || still) site.seen = this.inView(site.x, site.cy, site.z, site.r);
            if (st) had.push(site);
            // (while the view holds still the reach holds nothing back: a share stepped down made the last reach shorter,
            // and the far trees past it went in view, 141 at 2 km on a stand of leg 2)
            site.keep = !!st && site.seen && (still || site.d <= holdM) && Scenery.shown(st);
            // (while the view holds still, none in view is taken)
            if (site.keep) chosen.push(site);
            else if ((!still || !site.seen) && !(site.shape.kind === 'bush' && site.d > Scenery.BUSH_REACH_M)) free.push(site);
        }
        const nearer = (a, b) => a.d - b.d;
        chosen.sort(nearer);
        // (the houses further out are on top of the shares, HOUSE_OUT_TRIANGLES; not in a window larger than the base
        // one, whose spare the trees and the held things fill already: there the many trees give them their room)
        const larger = (this.caps || Scenery.capsOf()).scale > 1;
        const aside = larger ? 0 : this.outTriangles || 0;
        const others = this.triangles - this.treeTriangles - aside;
        const shot = this.shot || {};
        // (and the stage's own share of it, WorldLooks.viewOf `sceneryScale`: a leg whose land is denser keeps LEG_BUDGET)
        let cap = (this.shot ? Scenery.TRIANGLE_CAP : (this.caps || Scenery.capsOf()).triangles) * (shot.triangleScale || 1) * (this.stageScale || 1);
        // (and no more than the window's room: setWindowRoom; the held shot keeps its own raise)
        if (!this.shot && this.windowRoom !== null && this.windowRoom !== undefined) cap = Math.min(cap, this.windowRoom);
        const kept = Scenery.TREE_NEAR_KEPT * this.nearExtra();
        // (what the trees may take: the room left, or TREES_LEAST where it is less)
        const open = Math.max(cap - others, Scenery.TREES_LEAST);
        let room = open - kept;
        const total = this.perTile.size ? [...this.perTile.values()].reduce((n, held) => n + (held.trees || 0), 0) : 0;
        const want = Math.min(Scenery.TREE_CAP, Math.ceil(total * this.treeShare));
        // The held trees first; over the room by more than HOLD_OVER, or over the share, the furthest of them go, with a
        // fade. While the view holds still (holdsStill) the share does not take them: only the room's overflow does
        let spent = 0;
        for (const site of chosen) spent += site.cost;
        room -= spent;
        // (and no more than the quality level's share: a step down the ladder lets them go, with a fade)
        const over = this.holdOver(still);
        while ((room < -over || (chosen.length > want && !still)) && chosen.length) {
            const site = chosen.pop();
            site.keep = false;
            room += site.cost;
            spent -= site.cost;
            if (!still) free.push(site);
        }
        // Then the rest, nearest first, while the share and the room allow
        let reachM = 0;
        for (const site of Scenery.nearestOf(free, want - chosen.length)) {
            if (chosen.length >= want || site.cost > room) break;
            chosen.push(site);
            room -= site.cost;
            spent += site.cost;
            reachM = site.d;
        }
        if (reachM > 0) this.treeReachM = reachM;
        chosen.sort(nearer);
        room += kept;
        room = Math.min(room, open - spent);
        const most = { near: this.treeNear, mid: Math.round(Scenery.TREE_MID_CAP * this.treeShare) };
        const reach = { near: shot.treeNearM || Scenery.TREE_NEAR_M, mid: shot.treeMidM || Scenery.TREE_MID_M };
        const counts = { near: 0, mid: 0, far: 0 };
        for (const mesh of this.forestMeshes.values()) mesh.userData.drawn = 0;
        const tint = this.rankTint || (this.rankTint = new THREE.Color());
        // A tree into the forest's meshes at a level, its share written (the level it fades from carries the rest)
        const draw = (site, st, level, old) => {
            const parts = Scenery.levelsOf(site.shape)[level];
            tint.setRGB(site.tint[0], site.tint[1], site.tint[2]);
            parts.forEach((part, k) => {
                const mesh = this.forestMesh(site.shape, level, k, part);
                const n = mesh.userData.drawn;
                if (n >= mesh.instanceMatrix.count) return;
                mesh.userData.drawn++;
                mesh.setMatrixAt(n, site.matrix);
                mesh.setColorAt(n, tint);
                this.slotFade(st, mesh.instanceMatrix, n * 16 + 3, 1, 1, old);
            });
            return Scenery.trianglesOf(parts);
        };
        for (const site of chosen) {
            const levels = Scenery.levelsOf(site.shape);
            let level = 'far';
            if (site.shape.lods) {
                for (const up of ['near', 'mid']) {
                    if (counts[up] >= most[up] || site.d > reach[up]) continue;
                    const extra = Scenery.trianglesOf(levels[up]) - site.cost;
                    if (extra > room) continue;
                    room -= extra;
                    spent += extra;
                    level = up;
                    break;
                }
            }
            counts[level]++;
            site.picked = stamp;
            const st = this.fadeOf(site.key, 'tree');
            this.fadeTo(st, level, site.seen === null ? this.inView(site.x, site.cy, site.z, site.r) : site.seen);
            st.stamp = stamp;
            st.slots.length = 0;
            draw(site, st, st.level, false);
            // (the level it fades from, drawn until the fade ends)
            if (st.old) spent += draw(site, st, st.old, true);
        }
        // The trees no longer chosen: in view they fade out, drawn until they have gone; out of view they go now
        for (const site of had) {
            if (site.picked === stamp) continue;
            const st = fades.get(site.key);
            if (!st || !this.fadeOut(st, site.seen)) continue;
            st.stamp = stamp;
            st.slots.length = 0;
            spent += draw(site, st, st.level, false);
        }
        // (and those of a tile let go of, fading out: leave)
        if (this.left) {
            for (const site of this.stillLeaving(this.left.trees, site => site.key, stamp)) {
                if (site.picked === stamp) continue;
                const st = fades.get(site.key);
                st.slots.length = 0;
                spent += draw(site, st, st.level, false);
            }
        }
        this.dropFades('tree', stamp);
        for (const mesh of this.forestMeshes.values()) {
            // (shown or hidden only as it fills or empties: what hides a drawn mesh for a while, as world-quality
            // does to measure the trees, keeps it hidden)
            if ((mesh.count > 0) !== (mesh.userData.drawn > 0)) mesh.visible = mesh.userData.drawn > 0;
            mesh.count = mesh.userData.drawn;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
        this.treeCount = chosen.length;
        // (what was set aside is drawn too: left out here, the count fell by it at every choice, below nothing after a few
        // kilometres, and the window's room was then no limit at all)
        this.triangles = others + aside + spent;
        this.treeTriangles = spent;
        // (what of their own room stands over the window's: a probe's budget gives it, tools/terrain-check.mjs)
        this.treesOver = Math.min(spent, Scenery.TREES_LEAST, Math.max(0, others + spent - cap));
        this.treeLevelCounts = counts;
    }

    // The chunks of the side roads round the junctions and the landmarks, which the fixtures are placed clear of:
    // WorldEnvironment.load has them before it places the landmarks
    static fixtureChunks(data) {
        const wanted = new Set();
        for (const j of data.junctions || []) for (const k of data.chunksNear(data.nodes.x[j.node], data.nodes.z[j.node], 120)) wanted.add(k);
        for (const l of (data.manifest && data.manifest.landmarks) || []) if (Number.isFinite(l.x)) for (const k of data.chunksNear(l.x, l.z, 250)) wanted.add(k);
        return [...wanted];
    }

    // The height and cover tiles round the landmarks, which a landmark is placed on (dry land, Scenery.landmarkPlace) and
    // seated on (Scenery.footing): WorldEnvironment.load has them before it builds the landmarks
    static fixtureTiles(data) {
        const wanted = new Set();
        const m = WorldData.TILE_M, reach = Scenery.LANDMARK_ALONG_M + Scenery.LANDMARK_OUT_M + 60;
        for (const l of (data.manifest && data.manifest.landmarks) || []) {
            if (!Number.isFinite(l.x) || !Number.isFinite(l.z)) continue;
            for (let tx = Math.floor((l.x - reach) / m); tx <= Math.floor((l.x + reach) / m); tx++) {
                for (let tz = Math.floor((l.z - reach) / m); tz <= Math.floor((l.z + reach) / m); tz++) wanted.add(`${tx},${tz}`);
            }
        }
        return [...wanted].sort();
    }

    // The ground a thing beside the ride stands on at (x, z): the drawn ground there (the verge, the fill beside the
    // road or the land: WorldGround.groundY), or null where there is none to stand on (the tile is not here, a tunnel
    // or a gallery, water). `index` is the ride's point it stands beside, where known. `step` (metres) also leaves out
    // a place whose ground is further than that from the road's own height. One rule for everything placed by the
    // road: a new kind of roadside thing takes its height from here
    footY(x, z, index = null, step = Infinity) {
        if (this.ground.tileHeight(x, z) === null || this.ground.tileZone(x, z) === WorldData.ZONE.water) return null;
        const loc = this.footLoc || (this.footLoc = {});
        const y = this.ground.groundY(x, z, index === null ? null : { start: index - 4, end: index + 4 }, false, loc);
        if (!Number.isFinite(y)) return null;
        if (loc.flags && (loc.flags.tunnel || loc.flags.gallery || (step < Infinity && loc.flags.bridge))) return null;
        return Math.abs(y - loc.roadY) > step ? null : y;
    }

    // Where a marker stone may stand at station k of the ride (the stations are STONE_GAP_M apart from the ride's
    // start) on `side` (the sign of the lateral): a place of Scenery.stoneSpot, or null. It may stand where the drawn
    // ground falls sharply from the edge (STONE_RULE). A station on a hairpin's arc is the hairpin's row's to guard
    stonePlace(k, side) {
        const s = k * Scenery.STONE_GAP_M;
        for (const h of this.hairpins()) if (s >= h.s0 - Scenery.STONE_GAP_M && s <= h.s1 + Scenery.STONE_GAP_M) return null;
        const place = this.stoneSpot(s, side);
        if (!place || !(place.drop > (this.walledAt(place) ? EdgeStyles.WALLED.dropM : Scenery.STONE_RULE.dropM))) return null;
        place.k = place.seed = k;
        return place;
    }

    // The ride's hairpins (WorldRoute.hairpins); none on a route that cannot tell
    hairpins() {
        const route = this.ground.route;
        return typeof route.hairpins === 'function' ? route.hairpins() : [];
    }

    // Where a marker stone may stand at ride distance s on `side` (the sign of the lateral): {s, side, x, y, z, seat,
    // heading, drop, index}, or null. Nothing else guards the edge there: no bridge, tunnel or gallery, no retaining
    // wall under the edge (its parapet is the guard, or its top is its own row's) and none going on past its end, no stopping place, no roadworks site, no side road within
    // mouthM. `y` is the drawn ground under its middle, within ROADSIDE_STEP_M of the road; `seat` the height it
    // stands at (KERB); `drop` the metres the
    // ground reachM past the verge lies under the road (null where no land is there to read); `index` the ride's row
    // before it
    stoneSpot(s, side) {
        const rule = Scenery.STONE_RULE, ground = this.ground, route = ground.route, points = route.points;
        if (!this.roads || s < 0 || s > route.length || points.length < 2) return null;
        for (const span of this.stoneShut || []) if (s >= span.s0 - rule.worksM && s <= span.s1 + rule.worksM) return null;
        const i = Math.min(points.length - 2, route.indexAt(s));
        // What guards the edge at the rows either side of it, or widens it: a stone is the guard of a bare edge only
        const loc = { lateral: side, t: 0 };
        for (let j = Math.max(0, i - 1); j <= Math.min(points.length - 1, i + 2); j++) {
            const q = points[j];
            if (q.flags && (q.flags.bridge || q.flags.tunnel || q.flags.gallery)) return null;
            if (q[side > 0 ? 'safeP' : 'safeN']) return null;
            loc.index = j;
            loc.flags = q.flags;
            if (ground.bridgeOrDrop(loc, q.width / 2)) return null;
            // (nor beside a wall that goes on past its end, lower, with its coping: WorldEnvironment.taperAt)
            if (typeof ground.taperAt === 'function' && (ground.taperAt(j, side, 0) > 0 || ground.taperAt(j, side, 1) > 0)) return null;
        }
        const p = route.sample(s, this.stoneAt || (this.stoneAt = {}));
        const cos = Math.cos(p.heading), sin = Math.sin(p.heading);
        const edge = p.width / 2 + RoadClearance.verge(), radius = Scenery.STONE_RADIUS_M;
        const o = side * (edge + Scenery.STONE_OUT_M + radius);
        const x = p.x + o * cos, z = p.z - o * sin;
        // Its own strand's edge: a place nearer to another strand of the ride is that strand's to guard
        const near = this.stoneNear || (this.stoneNear = {});
        near.segment = null;
        if (this.roads.clearance(x, z, radius + Scenery.CLEAR_M.stone + 1, null, false, near) < radius + Scenery.CLEAR_M.stone) return null;
        if (!near.segment || near.segment.edgeId !== null || near.segment.place || Math.abs(near.segment.index - i) > 6) return null;
        if (this.roads.clearanceOfSides(x, z, rule.mouthM) < rule.mouthM) return null;
        // (nor where a wall of its own stands round a bend: RimWorks.rubble)
        if (typeof RimWorks !== 'undefined' && RimWorks.guards(ground.stopAreas, s, side)) return null;
        // (nor across the way into a wayside area)
        if ((ground.stopAreas || []).some(area => area.stop.fill && area.holds(x, z, 1))) return null;
        const y = this.footY(x, z, i, Scenery.ROADSIDE_STEP_M);
        if (y === null) return null;
        // Its seat: the verge's edge beside it, or the ground at its own middle where that is higher
        const brink = side * (edge - 0.1);
        const seat = Math.max(y, ground.groundY(p.x + brink * cos, p.z - brink * sin, { start: i - 4, end: i + 4 }, false, this.stoneLoc || (this.stoneLoc = {})));
        const far = side * (edge + rule.reachM);
        const fx = p.x + far * cos, fz = p.z - far * sin;
        const drop = ground.tileHeight(fx, fz) === null ? null : p.y - ground.groundY(fx, fz, { start: i - 4, end: i + 4 }, false, this.stoneLoc || (this.stoneLoc = {}));
        return { s, side, x, y, z, seat: Number.isFinite(seat) ? seat : y, heading: p.heading, drop, index: i };
    }

    // The stretches of sharp drop on `side` that have a station from k0 to k1: [[place]] (Scenery.stonePlace), each the
    // whole run of stations next to each other where a stone may stand at a drop, read on past k0 and k1 to its ends,
    // at least minM long. A stretch is chosen or not as one (stoneUsed, from its first station)
    stoneStretches(k0, k1, side) {
        return Scenery.drain(this.stoneStretchesSteps(k0, k1, side));
    }

    // The same in steps, a station at a time
    *stoneStretchesSteps(k0, k1, side) {
        const rule = Scenery.STONE_RULE, least = Math.ceil(rule.minM / Scenery.STONE_GAP_M) + 1;
        const last = Math.floor(this.ground.route.length / Scenery.STONE_GAP_M);
        const memo = new Map(), at = k => (memo.has(k) ? memo.get(k) : memo.set(k, k >= 0 && k <= last ? this.stonePlace(k, side) : null).get(k));
        let a = Math.max(0, k0), b = Math.min(last, k1);
        while (a > 0 && at(a) && at(a - 1)) { a--; yield; }
        while (b < last && at(b) && at(b + 1)) { b++; yield; }
        const runs = [];
        let run = [];
        for (let k = a; k <= b + 1; k++) {
            yield;
            const place = k <= b ? at(k) : null;
            if (place) { run.push(place); continue; }
            if (run.length >= least) runs.push(run);
            run = [];
        }
        return runs;
    }

    // Whether a stretch has its stones: a share of them, from its first station and its side, the same on every load
    static stoneUsed(first, side) {
        return Scenery.hash(first, side, 80) < Scenery.STONE_RULE.share;
    }

    // The same for a run in this world: a road with a wall along nearly every edge (EdgeStyles.WALLED) has its own share
    stoneTaken(run) {
        const { k, side } = run[0];
        return this.walledAt(run[0]) ? Scenery.hash(k, side, 80) < EdgeStyles.WALLED.share : Scenery.stoneUsed(k, side);
    }

    walledAt({ x, z }) {
        const origin = this.data && this.data.manifest && this.data.manifest.origin;
        return !!origin && EdgeStyles.walled(EdgeStyles.latLon(origin, x, z));
    }

    // The row round the outside of hairpin `h` (WorldRoute.hairpins): [[place]] (Scenery.stoneSpot, each with `n`, its
    // number in the row), the runs of places next to each other at least minM long at a drop (hairpinDropM),
    // each on a kerb course (`kerb`). The places are STONE_GAP_M apart along the outer edge itself, over the arc, the row in
    // the middle of it: on the centre line of a bend of 6 m the same stones would stand twice as far apart
    hairpinRuns(h) {
        const rule = Scenery.STONE_RULE, gap = Scenery.STONE_GAP_M, route = this.ground.route;
        const side = -h.sign, least = Math.ceil(rule.minM / gap) + 1, at = {};
        // The outer line of the arc, read every quarter metre of the ride: [s, metres along the line]
        const line = [];
        let far = 0, last = null;
        for (let s = h.s0; ; s = Math.min(h.s1, s + 0.25)) {
            const p = route.sample(s, at);
            const o = side * (p.width / 2 + RoadClearance.verge() + Scenery.STONE_OUT_M + Scenery.STONE_RADIUS_M);
            const x = p.x + o * Math.cos(p.heading), z = p.z - o * Math.sin(p.heading);
            if (last) far += Math.hypot(x - last[0], z - last[1]);
            last = [x, z];
            line.push([s, far]);
            if (s >= h.s1) break;
        }
        const count = Math.floor(far / gap) + 1, lead = (far - (count - 1) * gap) / 2;
        const runs = [];
        let run = [], j = 0;
        for (let n = 0; n <= count; n++) {
            let place = null;
            if (n < count) {
                const d = lead + n * gap;
                while (j < line.length - 2 && line[j + 1][1] < d) j++;
                const [s0, d0] = line[j], [s1, d1] = line[j + 1];
                place = this.stoneSpot(s0 + (s1 - s0) * (d1 > d0 ? Math.min(1, Math.max(0, (d - d0) / (d1 - d0))) : 0), side);
            }
            // (a drop, by a stretch's measure and hairpinDropM: a place with level land behind it, or the bank, has
            // nothing to guard)
            if (place && place.drop > rule.hairpinDropM) {
                place.n = n;
                place.seed = 100000 + Math.round(place.s * 8);
                run.push(place);
                continue;
            }
            if (run.length >= least) runs.push(Object.assign(run, { kerb: true }));
            run = [];
        }
        return runs;
    }

    // The rows on the top of the walls under the ride's edge on `side` that have a segment from row i0 to i1:
    // [[place]], each the whole wall read on past i0 and i1 to its ends (WorldGround.wallTop), with its `start` (the
    // metre of its first row) and its rows `a` to `b`. Only a low wall (its face drops less than wallMaxM all along)
    // that holds the road up (wallLowM) and meets no structure has one, and none where a stone would stand in a
    // carriageway, a stopping place, a roadworks site or a side road's mouth: a wall is stoned over all of it or not at
    // all. The stones stand STONE_GAP_M apart along the middle of its coping (RoadMesh.COPING_W_M from its face), the
    // row in the middle of the wall. Whether a wall has them is wallUsed; the parapet gives way to them (wallStoned)
    wallRuns(i0, i1, side) {
        const ground = this.ground, points = ground.route.points;
        if (typeof ground.wallTop !== 'function' || !this.roads) return [];
        const runs = [];
        for (let i = Math.max(0, i0); i <= Math.min(points.length - 2, i1); i++) {
            const span = this.wallSpan(i, side);
            if (!span) continue;
            i = span.b;
            const run = this.wallRow(span);
            if (run) runs.push(run);
        }
        return runs;
    }

    // The whole wall under the ride's edge on `side` that stands from row `index` to the next: {a, b, segs, side} (its first
    // and last rows' segments and each one's WorldGround.wallTop), or null where no wall stands
    wallSpan(index, side) {
        const ground = this.ground, points = ground.route.points;
        if (typeof ground.wallTop !== 'function') return null;
        const top = i => (i >= 0 && i + 1 < points.length ? ground.wallTop(i, side) : null);
        if (!top(index)) return null;
        let a = index, b = index;
        while (top(a - 1)) a--;
        while (top(b + 1)) b++;
        const segs = [];
        for (let j = a; j <= b; j++) segs.push(top(j));
        return { a, b, segs, side };
    }

    // The row on the top of a whole wall (wallSpan): [place] with {start, side, wall, a, b}, or null where the wall
    // cannot carry one
    wallRow(span) {
        const route = this.ground.route, points = route.points, rule = Scenery.STONE_RULE;
        const { a, b, segs, side } = span;
        if (!this.roads || segs.some(t => t.abuts || Math.max(...t.heights) >= rule.wallMaxM || Math.min(...t.heights) < rule.wallLowM)) return null;
        // The middle of the coping, along the wall: its face stands STONE_PROUD_M out from the edge
        const inward = RoadMesh.STONE_PROUD_M - RoadMesh.COPING_W_M / 2;
        const line = [];
        for (const t of segs) {
            const ca = [t.a[0] + t.oa[0] * inward, t.a[1], t.a[2] + t.oa[1] * inward], cb = [t.b[0] + t.ob[0] * inward, t.b[1], t.b[2] + t.ob[1] * inward];
            if (!line.length) line.push({ p: ca, d: 0 });
            line.push({ p: cb, d: line[line.length - 1].d + Math.hypot(cb[0] - ca[0], cb[2] - ca[2]) });
        }
        const far = line[line.length - 1].d, gap = Scenery.STONE_GAP_M;
        if (far < rule.minM) return null;
        const count = Math.floor(far / gap) + 1, lead = (far - (count - 1) * gap) / 2, start = Math.round(points[a].s);
        const run = [];
        for (let n = 0, j = 0; n < count; n++) {
            const d = lead + n * gap;
            while (j < line.length - 2 && line[j + 1].d < d) j++;
            const u = line[j + 1].d > line[j].d ? Math.min(1, Math.max(0, (d - line[j].d) / (line[j + 1].d - line[j].d))) : 0;
            const A = line[j].p, B = line[j + 1].p;
            const x = A[0] + (B[0] - A[0]) * u, y = A[1] + (B[1] - A[1]) * u, z = A[2] + (B[2] - A[2]) * u;
            const own = route.project(x, z, { start: a + j - 4, end: a + j + 5 }, this.stoneLoc || (this.stoneLoc = {}));
            const index = Math.min(points.length - 2, route.indexAt(own.s));
            // (out of the carriageway, a stopping place, a roadworks site and a side road's mouth)
            const clear = Math.abs(own.lateral) - points[index].width / 2 >= Scenery.STONE_RADIUS_M + Scenery.CLEAR_M.stone;
            const shut = (this.stoneShut || []).some(span => own.s >= span.s0 - rule.worksM && own.s <= span.s1 + rule.worksM);
            const stop = points[index][side > 0 ? 'safeP' : 'safeN'] || points[index + 1][side > 0 ? 'safeP' : 'safeN'];
            if (!clear || shut || stop || this.roads.clearanceOfSides(x, z, rule.mouthM) < rule.mouthM) return null;
            run.push({ s: own.s, side, x, y: y + RoadMesh.COPING_UP_M, z, seat: y + RoadMesh.COPING_UP_M, heading: Math.atan2(B[0] - A[0], B[2] - A[2]), index, n, wall: true, seed: 200000 + start * 4 + n, drop: null });
        }
        return run.length ? Object.assign(run, { start, side, wall: true, a, b }) : null;
    }

    // Whether a wall has its row: a share of them, from its first row's metre and its side, the same on every load
    static wallUsed(start, side) {
        return Scenery.hash(start, side, 82) < Scenery.STONE_RULE.wallShare;
    }

    // Whether a hairpin has its row: a share of them, the same on every load
    static hairpinUsed(h) {
        return Scenery.hash(Math.round(h.apex), h.sign, 81) < Scenery.STONE_RULE.hairpinShare;
    }

    // The marker stones of a tile: the stones of every stretch that has them (stoneStretches, stoneUsed), of every
    // hairpin's row that has them (hairpinRuns, hairpinUsed) and of every wall's row that has them (wallRuns,
    // wallUsed) whose place is in the tile. Each stands in the drawn ground at its own place: its foot is
    // STONE_SINK_M under its seat and its root goes on down (STONE_ROOT_M), so no corner hangs over the bank that falls
    // from it; a stone the ground falls more than footM under, from its middle to a corner, is left out, and so is a
    // stone that would then stand alone. A stone on a wall is seated on the wall's coping.
    // [{x, y, z, turn, lean, next, kind}]: `kind` is 'drop', 'hairpin' or 'wall'; `next` is the seat of the stone
    // after it in a hairpin's row, where both stand: the kerb course runs from one to the other
    stoneSites(tile) {
        return Scenery.drain(this.stoneSitesSteps(tile));
    }

    *stoneSitesSteps(tile) {
        const sites = [];
        if (!this.roads) return sites;
        const m = WorldData.TILE_M, points = this.ground.route.points, gap = Scenery.STONE_GAP_M;
        const loc = {}, half = Scenery.STONE_WIDTH_M / 2;
        // The ride's rows near the tile, in spans of rows next to each other
        const spans = [];
        for (let i = 0; i + 1 < points.length; i++) {
            const p = points[i];
            if (Math.abs(p.x - (tile.tx + 0.5) * m) > m / 2 + p.width + 8 || Math.abs(p.z - (tile.tz + 0.5) * m) > m / 2 + p.width + 8) continue;
            const span = spans[spans.length - 1];
            if (span && span[1] === i - 1) span[1] = i; else spans.push([i, i]);
        }
        const runs = [];
        for (const [i0, i1] of spans) {
            for (const side of [Route.RIGHT, Route.LEFT]) {
                for (const run of yield* this.stoneStretchesSteps(Math.floor(points[i0].s / gap), Math.ceil(points[i1 + 1].s / gap), side)) if (this.stoneTaken(run)) runs.push(run);
                for (const run of this.wallRuns(i0, i1, side)) if (Scenery.wallUsed(run.start, side)) runs.push(run);
                yield;
            }
        }
        // A hairpin whose arc has a place in the tile: its ends and its apex are within half its arc of each one
        for (const h of this.hairpins()) {
            yield;
            if (!Scenery.hairpinUsed(h)) continue;
            const p = this.ground.route.sample(h.apex, loc), reach = m / 2 + (h.s1 - h.s0) / 2 + p.width + 8;
            if (Math.abs(p.x - (tile.tx + 0.5) * m) <= reach && Math.abs(p.z - (tile.tz + 0.5) * m) <= reach) runs.push(...this.hairpinRuns(h).map(run => Object.assign(run, { hairpin: h })));
        }
        const inTile = q => Math.floor(q.x / m) === tile.tx && Math.floor(q.z / m) === tile.tz;
        // (a run read from two spans of rows is one run)
        const taken = new Set();
        // A sawn block stands square to its kerb, a little off it
        const stand = (q) => {
            const turn = q.heading + (Scenery.hash(q.seed, q.side, 41) - 0.5) * 0.12;
            // (on a wall's coping the stone is seated on stone)
            if (q.wall) return { x: q.x, y: q.seat - Scenery.STONE_SINK_M, z: q.z, s: q.s, turn, lean: 0, next: null, kind: 'wall' };
            let low = q.y;
            for (const [a, c] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
                const x = q.x + a * Math.cos(turn) + c * Math.sin(turn), z = q.z - a * Math.sin(turn) + c * Math.cos(turn);
                if (this.ground.tileHeight(x, z) !== null) low = Math.min(low, this.ground.groundY(x, z, { start: q.index - 4, end: q.index + 4 }, false, loc));
            }
            if (q.y - low > Scenery.STONE_RULE.footM) return null;
            return { x: q.x, y: q.seat - Scenery.STONE_SINK_M, z: q.z, s: q.s, turn, lean: (Scenery.hash(q.seed, q.side, 42) - 0.5) * 0.04, next: null, kind: q.n === undefined ? 'drop' : 'hairpin' };
        };
        for (const run of runs) {
            yield;
            const id = `${run[0].side}:${run[0].x.toFixed(2)},${run[0].z.toFixed(2)}`;
            if (taken.has(id) || !run.some(inTile)) continue;
            taken.add(id);
            // The run's style (EdgeStyles.pick): one for the whole stretch, row or wall
            const S = EdgeStyles.STYLES[this.edgeStyle(run)];
            if (!S.piece) continue;
            const P = EdgeStyles.PIECES[S.piece];
            const stood = [];
            for (let i = 0; i < run.length; i++) {
                stood.push(stand(run[i], i, run));
                yield;
            }
            // No stone stands alone: one whose neighbours are both left out goes with them
            const stones = stood.map((q, i) => (q && (stood[i - 1] || stood[i + 1]) ? q : null));
            // One piece in every step stations, counted from the run's start: the first of them the ground has room for
            const kept = stones.map((q, i) => {
                if (!q) return null;
                const from = i - i % S.step;
                for (let j = from; j < i; j++) if (stones[j]) return null;
                return q;
            });
            run.forEach((q, i) => {
                if (!kept[i] || !inTile(q)) return;
                const site = kept[i];
                site.style = run.style;
                site.piece = S.piece;
                site.height = P.size[1];
                // The link from a piece to the next kept one of its run, where the style has one
                const j = kept.findIndex((x, n) => n > i && x);
                if (S.link && j > 0 && j - i <= S.step) {
                    site.next = { x: run[j].x, y: run[j].seat, z: run[j].z };
                    site.link = S.link;
                }
                sites.push(site);
            });
        }
        return sites;
    }

    // The style of a run (EdgeStyles.pick), kept on it: its edge (a hairpin's row, a wall's top, else a drop), its
    // place for the region rule (the world's LV95 origin from its manifest; a world with none has the alpine mix) and
    // its own seed: a hairpin's (so its whole row is one style), a wall's first row, a stretch's first station
    edgeStyle(run) {
        if (run.style) return run.style;
        const first = run[0];
        const edge = run.hairpin ? 'hairpin' : first.wall ? 'wall' : 'drop';
        const origin = this.data && this.data.manifest && this.data.manifest.origin;
        const at = origin ? EdgeStyles.latLon(origin, first.x, first.z) : null;
        const seed = run.hairpin ? Scenery.hash(Math.round(run.hairpin.apex), run.hairpin.sign, 92)
            : edge === 'wall' ? Scenery.hash(run.start || 0, first.side, 93) : Scenery.hash(first.k === undefined ? Math.round(first.s || 0) : first.k, first.side, 94);
        let style = EdgeStyles.pick(edge, at, seed);
        // A stoned wall has lost its parapet (WorldEnvironment.wallStoned): something of Scenery's stands on it
        if (edge === 'wall' && !EdgeStyles.STYLES[style].piece) style = EdgeStyles.pick(edge, null, seed);
        run.style = style;
        return style;
    }

    // A marker stone: a sawn granite block, STONE_HEIGHT_M over its seat and STONE_ROOT_M on under it. It has no
    // underside (in the ground): 10 triangles
    static stonePart() {
        if (!Scenery.stone) {
            const out = { positions: [], shades: [] };
            // RoadMesh.box lays the underside last: 18 numbers a face
            const root = Scenery.STONE_ROOT_M, top = Scenery.STONE_SINK_M + Scenery.STONE_HEIGHT_M;
            RoadMesh.box(out, 0, (top - root) / 2, 0, Scenery.STONE_WIDTH_M, top + root, Scenery.STONE_WIDTH_M, 0, Scenery.STONE_COLORS.block);
            out.positions.length -= 18;
            out.shades.length -= 18;
            Scenery.stone = { geometry: RoadMesh.geometry(out.positions, out.shades), material: Stonework.hewn() };
        }
        return Scenery.stone;
    }

    // A metre of the kerb course under a row of stones, along z from one stone to the next (an instance is as long as
    // its two stones are apart): the top and the two sides, no ends (each is under a stone) and no underside, 6 triangles
    static kerbPart() {
        if (!Scenery.kerb) {
            const out = { positions: [], shades: [] };
            const K = Scenery.KERB;
            // RoadMesh.box lays the two ends first and the underside last
            RoadMesh.box(out, 0, (K.proudM - K.rootM) / 2, 0, K.widthM, K.proudM + K.rootM, 1, 0, Scenery.STONE_COLORS.kerb);
            const positions = out.positions.slice(36, -18), shades = out.shades.slice(36, -18);
            Scenery.kerb = { geometry: RoadMesh.geometry(positions, shades), material: RoadMesh.stoneMaterial(), triangles: positions.length / 9 };
        }
        return Scenery.kerb;
    }

    // Tuft sites of a tile: [{x, y, z, size, turn, green}], TUFT_TRIES places for each side of each point of the ride
    // in the tile, a TUFT_SHARE of them taken, out to TUFT_REACH_M past the verge, clear of every road band, each on
    // the drawn ground at its own place (Scenery.footY)
    tuftSites(tile) {
        return Scenery.drain(this.tuftSitesSteps(tile));
    }

    // The same in steps, a point of the ride at a time
    *tuftSitesSteps(tile) {
        const sites = [];
        if (!this.roads) return sites;
        const m = WorldData.TILE_M, points = this.ground.route.points;
        const inTile = (x, z) => Math.floor(x / m) === tile.tx && Math.floor(z / m) === tile.tz;
        const reach = Scenery.TUFT_REACH_M, near = {};
        for (let i = 0; i + 1 < points.length; i++) {
            const p = points[i];
            // A tuft of this point lies within the reach and one spacing of it
            if (Math.abs(p.x - (tile.tx + 0.5) * m) > m / 2 + reach + p.width + 8 || Math.abs(p.z - (tile.tz + 0.5) * m) > m / 2 + reach + p.width + 8) continue;
            yield;
            const q = points[i + 1];
            for (const side of [-1, 1]) {
                for (let k = 0; k < Scenery.TUFT_TRIES; k++) {
                    const salt = (side + 1) * 8 + k;
                    if (Scenery.hash(i, salt, 51) >= Scenery.TUFT_SHARE) continue;
                    const along = Scenery.hash(i, salt, 52);
                    const green = Scenery.hash(i, salt, 56) < 0.3, size = 0.7 + 0.6 * Scenery.hash(i, salt, 54);
                    // The whole tuft keeps clear, to the corners of the square round its top
                    const least = Scenery.CLEAR_M.tuft + Scenery.tuftRadius(green, size) * Math.SQRT2;
                    const out = side * (p.width / 2 + RoadClearance.verge() + least + Scenery.hash(i, salt, 53) ** 1.5 * (reach - least));
                    const x = p.x + (q.x - p.x) * along + out * Math.cos(p.heading), z = p.z + (q.z - p.z) * along - out * Math.sin(p.heading);
                    if (!inTile(x, z)) continue;
                    // Another strand of the ride or a side road may lie nearer: the ground there is that road's to
                    // give (its fill may lie over this one's), so the place is left to it
                    near.segment = null;
                    const past = this.roads.clearance(x, z, reach + 1, null, false, near);
                    if (past < least || !near.segment || near.segment.edgeId !== null || Math.abs(near.segment.index - i) > 6) continue;
                    if (this.ground.kindAt(x, z) === 'road') continue;
                    if (typeof Airbase !== 'undefined' && Airbase.covers(x, z)) continue;
                    // (none on a town's paving or its sidewalks: TownGround)
                    if (this.ground.town && (this.ground.town.pavedShare(x, z) > 0.3 || this.ground.town.wants()[i * 2 + (side > 0 ? 1 : 0)] > 0)) continue;
                    const y = this.footY(x, z, near.segment.index);
                    if (y === null) continue;
                    // Nor under another strand's shoulder or edge (a stacked hairpin's): the ground read with no road in
                    // mind is that strand's there, over the tuft (tests/unit/world-clearance.test.js)
                    const top = this.ground.groundY(x, z, null, false, this.tuftLoc || (this.tuftLoc = {}));
                    if (Number.isFinite(top) && top - y > Scenery.TUFT_UNDER_M) continue;
                    sites.push({ x, y: y - Scenery.TUFT_SINK_M, z, size, turn: Scenery.hash(i, salt, 55) * Math.PI, green });
                }
            }
        }
        return sites;
    }

    // Half the width of a tuft's top, its widest part
    static tuftRadius(green, size) { return (green ? 0.42 : 0.3) * size; }
    static tuftHeight(green, size) { return (green ? 0.28 : 0.7) * size; }

    // The tufts of a tile as one mesh (no instances: the window's instance budget is the trees'). A tussock is a
    // spray of four pointed blades of dry grass leaning out from its foot, each its own length and lean (4 triangles);
    // a green clump is a rosette of three broad leaves, each folded on its midrib and lifted at its tip (6). Two crossed
    // cards (4) read as a green cross from the saddle. Colours from the photos: pale straw over a darker foot, and the
    // dull green of the low broad-leaved plants, dark at the heart and lighter at the tips
    static tuftMesh(sites) {
        const out = { positions: [], shades: [], first: [] };
        const foot = [0.42, 0.39, 0.25], straw = [0.68, 0.62, 0.44], pale = [0.62, 0.58, 0.4];
        const heart = [0.12, 0.16, 0.09], leaf = [0.2, 0.28, 0.15], tip = [0.24, 0.32, 0.17];
        const tri = (a, b, c, ka, kb, kc) => { out.positions.push(...a, ...b, ...c); out.shades.push(...ka, ...kb, ...kc); };
        for (const t of sites) {
            out.first.push(out.positions.length / 3);
            const reach = Scenery.tuftRadius(t.green, t.size), h = Scenery.tuftHeight(t.green, t.size);
            // Each tuft's own uneven leaves and blades, from its turn (no draw of its own)
            const jit = k => 0.5 + 0.5 * Math.sin(t.turn * 7.3 + k * 2.39);
            if (t.green) {
                for (let k = 0; k < 3; k++) {
                    const a = t.turn + k * Math.PI * 2 / 3 + 0.4 * (jit(k) - 0.5), cos = Math.cos(a), sin = Math.sin(a);
                    const long = reach * (0.6 + 0.3 * jit(k + 5)), w = long * 0.75, up = h * (0.7 + 0.3 * jit(k + 9));
                    const base = [t.x + cos * 0.03, t.y, t.z + sin * 0.03];
                    const end = [t.x + cos * long, t.y + up, t.z + sin * long];
                    // The midrib is the fold: the leaf's edges stand a little lower than it
                    const mx = t.x + cos * long * 0.5, mz = t.z + sin * long * 0.5, my = t.y + up * 0.55;
                    const left = [mx - sin * w / 2, my - w * 0.25, mz + cos * w / 2], right = [mx + sin * w / 2, my - w * 0.25, mz - cos * w / 2];
                    tri(base, left, end, heart, leaf, tip);
                    tri(base, end, right, heart, tip, leaf);
                }
                continue;
            }
            for (let k = 0; k < 4; k++) {
                const a = t.turn + k * Math.PI * 2 / 4 + 0.5 * (jit(k) - 0.5), cos = Math.cos(a), sin = Math.sin(a);
                // Uneven, so no two blades stand alike: the tallest nearly upright, the others lower and further out
                const lean = (k + jit(k)) / 4, out_ = reach * (0.25 + 0.75 * lean), up = h * (1 - 0.5 * lean) * (0.85 + 0.15 * jit(k + 3)), w = 0.07 * t.size;
                const bx = t.x + cos * 0.04 * t.size, bz = t.z + sin * 0.04 * t.size;
                tri([bx + sin * w, t.y, bz - cos * w], [bx - sin * w, t.y, bz + cos * w], [t.x + cos * out_, t.y + up, t.z + sin * out_], foot, foot, k % 2 ? straw : pale);
            }
        }
        if (!Scenery.tuftMaterial) {
            Scenery.tuftMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
            Scenery.tuftMaterial.userData.fadeAttribute = true;
        }
        const geometry = RoadMesh.geometry(out.positions, out.shades);
        // Each tuft's share (Scenery.FADE_S), in the run of vertices it starts at (tuftFirst, and its end at the next)
        geometry.setAttribute('fadeCut', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count), 1));
        const mesh = Scenery.fading(new THREE.Mesh(geometry, Scenery.tuftMaterial));
        mesh.userData.tuftFirst = out.first.concat([geometry.attributes.position.count]);
        mesh.name = 'tufts';
        mesh.userData.world = 'scenery';
        mesh.userData.tileOwned = true;
        // Each tuft's place and size, for whatever measures the scenery thing by thing
        mesh.userData.tufts = sites.map(t => ({ x: t.x, y: t.y, z: t.z, green: t.green, radius: Scenery.tuftRadius(t.green, t.size), height: Scenery.tuftHeight(t.green, t.size) }));
        return mesh;
    }

    // Where a landmark stands: { x, z, yaw, rect }, its front (the model's -z) facing the ride, its walls `rect`
    // (Scenery.wallRect). Places are tried beside the ride up to LANDMARK_ALONG_M either way of its s and out to
    // LANDMARK_OUT_M past the road; a place counts when the whole plan box, turned as it is drawn, keeps CLEAR_M.landmark
    // of every road band and no part of it stands on drawn water (Scenery.wetUnder). Of those, the one nearest the
    // landmark's mapped point (x, z; else the ride at its s) is taken. null when nowhere near is clear and dry.
    landmarkPlace(l, route, shape = null) {
        const margin = Scenery.CLEAR_M.landmark;
        // The model's own plan where it is loaded, else the size landmarks.json gives
        let plan = { width: l.size[0], depth: l.size[2], centre: [0, 0] };
        if (shape) {
            const box = new THREE.Box3();
            for (const part of shape.parts) { part.geometry.computeBoundingBox(); box.union(part.geometry.boundingBox); }
            if (!box.isEmpty()) plan = { width: Math.max(box.max.x - box.min.x, 1), depth: Math.max(box.max.z - box.min.z, 1), centre: [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2] };
        }
        const road = route.sample(Math.max(0, Math.min(route.length, l.s)), {});
        const anchor = Number.isFinite(l.x) && Number.isFinite(l.z) ? { x: l.x, z: l.z } : { x: road.x, z: road.z };
        const sample = {};
        const tried = [];
        const step = 5;
        for (let along = -Scenery.LANDMARK_ALONG_M; along <= Scenery.LANDMARK_ALONG_M; along += step) {
            const s = l.s + along;
            if (s < 0 || s > route.length) continue;
            route.sample(s, sample);
            const base = sample.width / 2 + RoadClearance.verge() + margin + plan.depth / 2;
            for (let extra = 0; extra <= Scenery.LANDMARK_OUT_M; extra += 2) {
                for (const side of [-1, 1]) {
                    const out = side * (base + extra);
                    const x = sample.x + out * Math.cos(sample.heading), z = sample.z - out * Math.sin(sample.heading);
                    tried.push({ x, z, rx: sample.x, rz: sample.z, d: Math.hypot(x - anchor.x, z - anchor.z) });
                }
            }
        }
        // Nearest the mapped point first; ties in the order they were made, so the choice is the same every time
        tried.forEach((t, k) => { t.k = k; });
        tried.sort((p, q) => p.d - q.d || p.k - q.k);
        // A place whose land is not resident (no tile is drawn there) is taken only when no place on drawn land is clear;
        // of the places on drawn land, the nearest whose land rises no more than LANDMARK_RISE_M under its walls, else the
        // one that rises least
        let landless = null, steep = null;
        for (const t of tried) {
            const yaw = Math.atan2(-(t.rx - t.x), -(t.rz - t.z));
            // The plan box is centred on the place: the model's own middle is moved onto it (Scenery.landmarks)
            if (this.roads && !this.roads.clearOfRoadBox(t.x, t.z, yaw, plan.depth, plan.width, margin)) continue;
            if (this.wetUnder(t.x, t.z, yaw, plan.depth, plan.width)) continue;
            const cos = Math.cos(yaw), sin = Math.sin(yaw);
            const x = t.x - (plan.centre[0] * cos + plan.centre[1] * sin), z = t.z - (-plan.centre[0] * sin + plan.centre[1] * cos);
            const rect = shape ? Scenery.wallRect(shape, x, z, yaw, 1, [0, 0]) : { x: t.x, z: t.z, heading: yaw, along: plan.depth, across: plan.width };
            const place = { x, z, yaw, rect, y: road.y };
            const land = this.seat(rect.x, rect.z, rect.heading, rect.along, rect.across);
            if (!land) {
                if (!landless) landless = place;
                continue;
            }
            const rise = land.high - land.low;
            if (rise <= Scenery.LANDMARK_RISE_M) return place;
            if (!steep || rise < steep.rise) steep = { place, rise };
        }
        return steep ? steep.place : landless;
    }

    // The landmark models of a manifest ({name, asset} with asset a .glb in assets/), loaded once: asset -> model
    static async loadLandmarks(list, loadModel) {
        const out = new Map();
        for (const asset of [...new Set(list.map(l => l.asset))]) {
            try {
                // A world copy of its materials, which take the haze (LandShade.adopt); the legs' copy never does
                out.set(asset, LandShade.adoptModel(await loadModel(asset), { building: true }));
            } catch (error) {
                console.warn(`world landmark model ${asset} unavailable (${error.message}); left out`);
            }
        }
        return out;
    }

    // The landmarks of landmarks.json, each its model (Scenery.loadLandmarks, held in `landmarkModels`) beside the ride
    // on dry land clear of every road (Scenery.landmarkPlace): [{name, asset, size, s, x, z}]. Its front (the model's -z)
    // faces the ride; it meets the land as a house does (Scenery.footing): its floor on the highest land under its
    // walls, a stone footing down to the lowest. A landmark with no model is left out: there is no placeholder
    landmarks(list, route) {
        const group = new THREE.Group();
        group.name = 'world-landmarks';
        this.landmarkWalls = { walls: [] };
        for (const l of list) {
            const model = this.landmarkModels ? this.landmarkModels.get(l.asset) : null;
            if (!model || !l.size) {
                console.warn(`world landmark ${l.name}: no model for ${l.asset}; left out`);
                continue;
            }
            const parts = [];
            for (const [name, list] of model.meshes) if (!name.includes(':')) parts.push(...list);
            const shape = { parts };
            const place = this.landmarkPlace(l, route, shape);
            if (!place) {
                console.warn(`world landmark ${l.name}: no dry place clear of the roads near s ${l.s}; left out`);
                continue;
            }
            const foot = this.footing(place.rect);
            const node = new THREE.Group();
            node.name = `landmark:${l.name}`;
            for (const part of parts) {
                const mesh = new THREE.Mesh(part.geometry, part.material);
                mesh.name = `landmark:${l.name}`;
                mesh.receiveShadow = true;
                mesh.userData.world = 'landmark';
                node.add(mesh);
            }
            node.position.set(place.x, foot ? foot.floor : place.y, place.z);
            node.rotation.y = place.yaw;
            group.add(node);
            const tall = Math.max(...parts.map(({ geometry }) => { if (!geometry.boundingBox) geometry.computeBoundingBox(); return geometry.boundingBox.max.y; }));
            this.landmarkWalls.walls.push({ x: place.rect.x, z: place.rect.z, heading: place.rect.heading, along: place.rect.along, across: place.rect.across, top: node.position.y + tall });
            if (foot) {
                const mesh = Scenery.footingMesh([foot], `landmark:${l.name}:footing`);
                mesh.userData.world = 'landmark';
                group.add(mesh);
            }
        }
        return group;
    }
}
