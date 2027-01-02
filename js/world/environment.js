// WorldEnvironment: what Game holds as `environment` on a world ride (js/ridemode.js
// says when). It is the world's answer to Environment (js/environment.js, the leg
// engine): the same members the game reads (route, ground, roadWidth,
// checkpoints, finishGate, config, physics...), built over the streamed world
// data instead of a 20 m profile.
//
// Members the game reads of a leg, and what a world gives (the code that must not run in a world
// is not constructed, so nothing here is "switched off"):
//   route, ground, roadWidth, physics, config            implemented
//   checkpoints, finishGate                              the stage's gates, from the stations
//   startSegment, endSegment, trafficSpeedScale          the span traffic keeps to, and how fast it goes
//   terrain, terrainGeometry, sections, setPieces,
//   roadworksZones, roadworkObstacles, jumpRamps,
//   boulders                                             null / empty: the legs' cones, rockfalls and roadworks zones are not built
//   roadworks                                            the checkpoints' roadworks sites (js/world/roadworks.js)
//   places                                               the stopping places beside the ride (js/world/places.js): places.list,
//                                                        places.next(s), places.stopAt(place, slot, ground)
//   applyLandscapeConfig                                 fog density only
//   applyWeatherVisuals, resolveRoadSurface,
//   writeRoadSurface                                     the road's wetness (RoadSurface.setWet)
//
// A world is loaded with WorldEnvironment.load(), which waits for the ride layer
// (data.js) before the first frame: the route contract is synchronous.
class WorldEnvironment {
    // Half-width of the gate band, beyond the road edge
    // A side road this much higher or lower than the ride's edge, at most, makes a fork with it (foot.forked)
    static get FORK_RISE_M() { return 1; }

    static get GATE_REACH_M() { return 6; }

    // The camera's far plane in a world: past the far land's 40 km reach. Depth steps hardly change with the far plane
    // (they go as d^2 / near), so this costs the near ground nothing
    static get FAR_PLANE_M() { return 60000; }
    // A road counts as overhead from this far over the bike's road, and its deck reaches this far past its carriageway
    static get OVERHEAD_FROM_M() { return 2.5; }
    static get OVERHEAD_EDGE_M() { return 1.5; }

    // Metres the rider starts along the ride, so the road's cut end is behind the camera
    static get START_M() { return 20; }

    // A side road inside the ride's band: how far under the ride surface it is held, how far past the road edge
    // (the ride ribbon's kerb) that reaches, and the height apart beyond which it is a road over or under the ride.
    // Held 1 cm under, the two ribbons lay in one plane for the depth test and flickered at a junction's mouth; 3 cm is
    // clear of that, and the deepest of the four depths two side roads of one junction take (sideHold: 3 to 10.5 cm)
    // is still over the land's SINK_M
    static get SIDE_UNDER_M() { return 0.03; }
    // (one depth from the next: 21 mm left two ribbons on a cross-fall within 2 cm of one plane; sideDepth)
    static get SIDE_DEPTH_STEP_M() { return 0.025; }
    // (two side roads whose ends lie this near each other may both be held under the ride: sideDepth)
    static get SIDE_DEPTH_NEAR_M() { return 12; }
    static get SIDE_KERB_M() { return 0.5; }
    static get SIDE_PASS_M() { return 2; }
    // Where a side road leaves the ride's band it stands at the height of the ride's edge beside it (read within
    // SIDE_MEET_REACH_M of the band) and takes up its own height again over a ramp (holdSide); for SIDE_FILL_M past
    // the band it stands on the ground, on a fill behind a wall where the land falls away, never on a deck
    static get SIDE_MEET_REACH_M() { return 12; }
    static get SIDE_MEET_GRADE() { return 0.08; }
    static get SIDE_MEET_MIN_M() { return 12; }
    static get SIDE_MEET_MAX_M() { return 45; }
    static get SIDE_FILL_M() { return 16; }
    // The land is held under a side road's carriageway as drawn where the two lie within this of each other (landSteps)
    static get SIDE_LAND_HOLD_M() { return 0.5; }
    static get SIDE_RAMP_GRADE() { return 0.12; }
    static get SIDE_ROW_MIN_M() { return 1.5; }
    // How far short of a node of three roads or more a ramp off the ride's height is done (holdSideSteps `ends`)
    static get SIDE_NODE_RAMP_M() { return 3; }
    // ... and how far under its own height it then ends: clear of a road held SIDE_NODE_UNDER_M under a wider one at the
    // node (sideNodeHold), so it ends in no other road's plane
    static get SIDE_NODE_END_UNDER_M() { return 0.045; }
    // A side road's wall that ends this near the end of one of the ride's is joined to it (wallJoins)
    static get WALL_JOIN_M() { return 8; }
    // A junction's paving reaches from the ride's edge to the side roads over gaps no wider than this (edgeFoot `gore`),
    // while the side road stands no more than SIDE_GORE_STEP_M under the ride's height and SIDE_GORE_RISE_M over it: it
    // ramps up to a side road that climbs away beside the ride (held to SIDE_GORE_STEP_M either way, a side road that
    // climbs away left a dip of land between the two, 0.3 m under both, where the junction is one surface)
    static get SIDE_GORE_M() { return 4.5; }
    static get SIDE_GORE_REACH_M() { return 16; }
    // A side road's end row is turned to meet the next edge's where their widths differ by this much (buildSide `meet`)
    static get MEET_TURN() { return 0.035; }
    // ... and less than this: a sharper turn is a corner, not one road that goes on
    static get MEET_BEND() { return Math.PI / 6; }
    // ... but for a node of two roads alone, one road whatever its corner, up to this: each ended square to its own
    // heading, and the corner's outside stood open, a notch of grass in the asphalt (the lookout above Airolo). Past
    // it the mitre is longer than the row before the end. Only where that notch is MEET_NOTCH_M wide or more: at a slighter
    // corner of two narrow roads the walls beside them kinked with the mitre
    static get MEET_CORNER() { return (Math.PI * 103) / 180; }
    static get MEET_NOTCH_M() { return 2; }
    // and only within this far of the ride, between roads at least this long
    static get MEET_REACH_M() { return 40; }
    static get SIDE_MAPPED_M() { return 0.3; }
    static get MEET_LEAST_M() { return 6; }
    static get MEET_SHORT_M() { return 4; }
    static get MEET_RISE_M() { return 4; }
    static get MEET_WIDTH_M() { return 1; }
    // How far under a side road the paving comes up to it where it first meets it (edgeFoot `gore`'s `near`): just
    // under its ribbon there, so the paving between the two roads is no more than a hand under the line between them
    static get SIDE_GORE_NEAR_M() { return 0.06; }
    // How far on under the side road from its edge the paving reaches (RoadMesh.edgeWorks)
    static get SIDE_GORE_TUCK_M() { return 1; }
    static get SIDE_GORE_STEP_M() { return 0.35; }
    // The turns from square the paving beside a bridge's first row tries where the line square to the ride meets no
    // side road (edgeFoot `gore` `turn`): 15 to 60 degrees either way
    static get SIDE_GORE_TURNS() { return [15, -15, 30, -30, 45, -45, 60, -60].map(a => (a * Math.PI) / 180); }
    static get SIDE_GORE_RISE_M() { return 0.5; }
    // A side road beside the ride with its band (carriageway and verge) within CLEFT_GAP_M of the ride's verge, and the
    // land between the two more than CLEFT_DIP_M under the lower of them, has the gap closed by ground at the lower
    // road's height (cleftAt), laid CLEFT_TUCK_M on into the side road's band, where the side road stands on a wall
    static get CLEFT_GAP_M() { return 2.5; }
    static get CLEFT_DIP_M() { return 0.25; }
    // ... and under a side road over the ride, where the ride may lie on a slope that falls along the gap: read at the
    // rows (3 to 4 m apart), the land between two of them lay 0.1 m deeper than at either (leg 6's j85)
    static get CLEFT_OVER_DIP_M() { return 0.15; }
    static get CLEFT_TUCK_M() { return 0.3; }
    static get RIDE_NEAR_M() { return 0.5; }
    static get CLEFT_ROWS() { return 4; }
    static get CLEFT_STEP_M() { return 3; }
    // The paving lies this far under the roads' surfaces: under the deepest side ribbon in the band (sideHold)
    static get SIDE_GORE_UNDER_M() { return 0.13; }
    // The curve that joins the ride's edge to a side road's in a junction (edgeFoot `corner`)
    static get CORNER_M() { return 3.5; }
    // How far a place lies outside two roads joined by that curve, `a` metres out from the one and `b` from the other (0 or
    // less: inside)
    static cornerOut(a, b, R = WorldEnvironment.CORNER_M) {
        return Math.max(R, Math.min(a, b)) - Math.hypot(Math.max(0, R - a), Math.max(0, R - b));
    }
    // Two roads that run side by side are joined by a wider curve, which closes a gap of 3 m between them where CORNER_M
    // closes 2 m: the strip of grass left there was a ragged tongue in the asphalt (the lookout above Airolo). (x, z) the
    // place, `p` and `q` the nearest points of the two roads' middles: how nearly the place lies on a line between them
    static get CORNER_BESIDE_M() { return 5.1; }
    static cornerRadius(x, z, p, q) {
        const R = WorldEnvironment.CORNER_M, ax = p.x - x, az = p.z - z, bx = q.x - x, bz = q.z - z;
        const facing = -(ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1);
        return R + (WorldEnvironment.CORNER_BESIDE_M - R) * Math.max(0, Math.min(1, (facing - 0.55) / 0.2));
    }
    // How far from a side road the ride's verge stops beside its carriageway: where the curve is this far (0.15 m) out
    static get CORNER_CUT_OUT_M() { return 2.5; }
    static get CORNER_CUT_BESIDE_M() { return 3; }
    // A road within this of a dam's top under it stands on the dam: no wall of its own there (edge foot, onCrest)
    static get CREST_CARRY_M() { return 1.5; }
    // A side road within this of the ride's height under the ride's verge keeps the ground the ride lays there under it
    // (edgeFoot `sideUnder`)
    static get SIDE_UNDER_NEAR_M() { return 0.5; }
    // The ride's verge where a side road crosses it (mouthCut): read on a grid of this many metres, for the rows within
    // MOUTH_CUT_ROWS of a mouth the junction's record names, each row carrying the crossings within MOUTH_CUT_PAD_M of
    // it (more than the longest gap between two rows), each read whole up to MOUTH_CUT_REACH_M past that
    static get MOUTH_CUT_STEP_M() { return 0.1; }
    static get MOUTH_CUT_ROWS() { return 4; }
    static get MOUTH_CUT_PAD_M() { return 8; }
    static get MOUTH_CUT_REACH_M() { return 24; }
    // A side road that crosses over the ride is lifted to stand this far over the ride's surface (a deck's soffit at
    // Carriageways.HEADROOM_M over the ride, the deck under it, a hand's breadth spare), ramped in over at most
    // SIDE_RAMP_M either side and never past its own edge's ends, so it meets its neighbours where it did
    static get SIDE_CLEAR_M() { return Carriageways.HEADROOM_M + RoadMesh.DECK_M + 0.1; }
    static get SIDE_RAMP_M() { return 40; }
    // The edge works (edgeFoot): metres under a road edge that another road must lie for the edge to stand on a wall down to it;
    // how far out the importer's zone is read for a retaining wall; how far under the edge the drawn land may lie
    // before an apron runs down to it (the land is drawn SINK_M under the road); the apron where no tile is resident
    static get DECK_UNDER_M() { return 1.5; }
    static get FOOT_PROBE_M() { return 1.5; }
    static get MEET_M() { return 0.25; }
    // How far the land lies under a side road's edge for a bank to go down to it: from MEET_M, an edge a hand lower stood
    // open as a dark slot beside the road (the owner's picture, leg 2 km 3.6)
    static get BANK_FROM_M() { return 0.08; }
    // The land lying this far under a slope at the batter at the end of its run asks for a wall instead
    static get WALL_OVER_M() { return 1.5; }
    // A lower road's strip stands this far under a bank down from an edge point before a wall holds the step (edgeFoot `stepped`)
    static get STEP_OVER_M() { return 1; }
    // A side road's wall, once begun, goes on while the land lies this far under its edge: it ends in the ground
    static get WALL_END_M() { return 0.5; }
    // The place in the build queue of what is built again once the rest has arrived (WorldStreamer.enqueue's distance)
    static get LATER() { return 1e9; }
    // A retaining wall's foot stands this far under the land in front of it
    static get WALL_UNDER_M() { return 0.3; }
    static get APRON_M() { return 3; }
    // Two roads' surfaces this near in height are one place's (edgeFoot `lane`)
    static get LANE_LEVEL_M() { return 0.5; }
    // The farthest an apron runs out from the edge before it must have met the land
    static get APRON_RUN_M() { return 6; }
    // How far under the coarsest land a far section's slope may stand over (landLowAt, which reads the nodes) its foot
    // goes: the tile as built is held a little lower again under the ride (buildTile's holdY), and a foot at the land
    // read from the nodes stood over it by up to 0.3 m, open at the bottom
    static get COARSE_UNDER_M() { return 0.5; }
    // How far the land drawn coarser may lie under a side road's edge before a face closes the gap (foot.coarse): a far
    // ribbon is 400 m and more off, where a metre is two or three pixels
    static get SIDE_COARSE_M() { return 1; }
    // How far out a side road's bank looks for the land (foot.bank): a wall's least drop at the batter
    static get SIDE_BANK_M() { return 4; }

    // Metres from the bike within which a landmark is drawn
    static get LANDMARK_REACH_M() { return 3000; }

    static async load(scene, { id = 'all', search = '', fetchFn = null, models = undefined, digest = null, wanted = null, breathe = null, show = null } = {}) {
        const resolved = WorldData.resolveBase(new URLSearchParams(search).get('worldData'), id);
        if (resolved.error) throw new Error(resolved.error);
        const data = new WorldData({ base: resolved.base, overridden: resolved.overridden, fetchFn, digest });
        await data.load();
        const found = id === 'all' ? null : data.manifest.stages.find(s => s.id === id);
        if (id !== 'all' && !found) throw new Error(`unknown world "${id}"; known: all, ${data.manifest.stages.map(s => s.id).join(', ')}`);
        // The data as the stage rides it: a stage ridden against the ride reads it turned round (WorldData.useStage)
        data.useStage(found);
        const stage = data.stage;
        // The side roads round the junctions and landmarks, which the landmarks keep clear of
        await data.ensureChunks(Scenery.fixtureChunks(data)).catch(error => console.warn(`world fixture chunks: ${error.message}`));
        // and round the dams, whose crest a side road may run on (WorldDams.plan lays the crest under it)
        if (typeof WorldDams !== 'undefined') {
            await data.ensureChunks(WorldDams.chunksOf(data)).catch(error => console.warn(`world dam chunks: ${error.message}`));
            // and the land under them, whose feet meet it
            await Promise.all(WorldDams.tilesOf(data).map(key => data.ensureTile(key))).catch(error => console.warn(`world dam tiles: ${error.message}`));
        }
        if (show) show('files', 0.5);
        // The land and cover round the landmarks, which a landmark stands on dry and seated
        await Promise.all(Scenery.fixtureTiles(data).map(key => Promise.all([data.ensureTile(key), data.ensureCover(key)]))).catch(error => console.warn(`world fixture tiles: ${error.message}`));
        // (and round the stops' areas, whose banks take the land's colour: StopArea.tileKeys)
        if (typeof StopArea !== 'undefined') await Promise.all(StopArea.tileKeys([...(data.manifest.stops || []), ...StopArea.WAYSIDE.filter(stop => stop.stage === id)]).map(key => Promise.all([data.ensureTile(key), data.ensureCover(key)]))).catch(error => console.warn(`world stop tiles: ${error.message}`));
        if (show) show('models', 0);
        const loaded = models === undefined && typeof SceneAssets !== 'undefined' ? await Scenery.loadModels(SceneAssets.loadModel, breathe, stage ? stage.id : null) : (models || null);
        if (show) show('models', 0.8);
        // The landmark models: loaded with the scenery's, or given with the models (a stand-in in node)
        const landmarks = models === undefined && typeof SceneAssets !== 'undefined' ? await Scenery.loadLandmarks(data.manifest.landmarks || [], SceneAssets.loadModel) : (models && models.landmarks) || null;
        await Promise.all([data.ensureFar().catch(() => null), data.ensureBuildings().catch(() => null), data.ensureFarLand().catch((error) => { console.warn(`world far land unavailable (${error.message}); the horizon ends at far.bin`); return null; })]);
        // The railways (js/world/rail.js), where the folder has a rail file: none, and nothing of them runs
        data.rail = typeof WorldRail !== 'undefined' ? await WorldRail.fetch(data) : null;
        // The streams beside the ride (js/world/streams.js), before anything is planted: nothing stands in the water
        data.streams = typeof Streams !== 'undefined' ? await Streams.fetch(data) : null;
        // The plants and stones read from the aerial picture round a few places (js/world/grove.js)
        data.groves = typeof Grove !== 'undefined' && stage ? await Grove.fetch(data, stage.id) : [];
        if (show) show('world', 0);
        // (a world loaded beside the menu that nobody waits for any more is not built: building it would put its air and
        // its land's colours over those of the ride that took its place)
        if (wanted && !wanted()) return null;
        if (!breathe) return new WorldEnvironment(scene, data, { stage, models: loaded, landmarks });
        // (`breathe`: a promise of the next frame. Unseen until it is whole, and built to its end before it is dropped)
        await breathe();
        const env = new WorldEnvironment(scene, data, { stage, models: loaded, landmarks, whole: false });
        env.group.visible = false;
        let steps = 0;
        for (const step of env.fixtureSteps()) {
            // (the count of the steps is not known before they are taken: each takes a tenth of what is left)
            if (show) show('world', 1 - 0.6 * Math.pow(0.9, ++steps));
            if (!wanted || wanted()) await breathe(step);
        }
        if (!wanted || wanted()) return env;
        env.dispose();
        return null;
    }

    // `whole` false: the things built once are left to fixtureSteps
    constructor(scene, data, { stage = null, models = null, landmarks = null, whole = true } = {}) {
        this.isWorld = true;
        this.scene = scene;
        this.data = data;
        this.stage = stage;
        this.graph = new WorldGraph(data);
        const samples = this.graph.rideSamples();
        if (!samples) throw new Error('world ride is not resident');
        this.route = new WorldRoute(samples, { stations: data.ride.stations, stages: data.ride.stages, graph: this.graph });
        // (the old lanes through a town: their setts and their width, before anything reads either)
        if (typeof WorldSurfaces !== 'undefined') WorldSurfaces.lay(this.route);
        // The stopping places beside the ride (WorldPlaces), on the route's points before anything reads a verge
        this.places = new WorldPlaces(data.manifest.places || [], this.route, stage ? { from: stage.from, to: stage.to, stage: stage.id } : {});
        // The stops at the stages' ends (tools/world/stops.mjs): where the group parks after the finish line
        this.stops = data.manifest.stops || [];
        // The stage's own air, measured on its photos (WorldLooks.stageAir)
        if (typeof LandShade !== 'undefined' && typeof WorldLooks !== 'undefined') {
            LandShade.setAir(stage ? WorldLooks.airOf(stage.id) : null);
            // and its land's colours and its haze's depth, before any of its land is built
            LandShade.setView(stage ? WorldLooks.viewOf(stage.id) : null);
            if (typeof Stands !== 'undefined') Stands.set(stage ? stage.id : '');
        }
        this.ground = new WorldGround(this.route, data);
        // The stops' areas, one surface with the ride where they open off it (StopArea): ridden as a road, read as a side
        // road by the ride's junction rules, and the land under them laid under that surface, from the first tile on
        // (the land of a place read from the survey, before a stop's area is laid on it)
        if (data.groves && data.groves.length) {
            data.reshape(tile => Grove.shape(data.groves, this.route.points, tile));
            for (const tile of data.tiles.values()) Grove.shape(data.groves, this.route.points, tile);
        }
        this.stopAreas = typeof StopArea !== 'undefined' ? [...StopArea.all(this.stops, this.route, data), ...StopArea.wayside(this.route, data)] : [];
        this.ground.setStopAreas(this.stopAreas);
        if (this.stopAreas.length) {
            data.reshape(tile => StopArea.shapeTile(this.stopAreas, tile));
            for (const tile of data.tiles.values()) StopArea.shapeTile(this.stopAreas, tile);
        }
        // The physics reads the land as it is drawn: cut to the retaining walls (cutsOf)
        this.ground.cutsOf = key => this.cutsOf(key);
        // and a retaining wall where the ride's wall plan draws one (rideWalls)
        this.ground.walledAt = (index, sign) => this.walledAt(index, sign);
        this.ground.rawRows = () => this.rawRows();
        this.ground.taperAt = (index, sign, t) => this.taperAt(index, sign, t);
        this.ground.copingAt = (index, sign) => this.copingAt(index, sign);
        this.ground.stoneAt = (index, sign, t) => this.stoneAt(index, sign, t);
        this.ground.slopeAt = (index, sign) => this.slopeAt(index, sign);
        this.ground.bridgedAt = (index, sign) => this.bridgedAt(index, sign);
        this.ground.wallTop = (index, sign) => this.wallTop(index, sign);
        // and the ground that closes a narrow gap between the ride and a side road beside it (cleftAt)
        this.ground.cleftAt = (index, sign) => this.cleftAt(index, sign);
        // and a row of marker stones where it takes a low wall's parapet's place (wallStoned)
        this.ground.wallStoned = (index, sign) => this.wallStoned(index, sign);
        // and the parapet where it is drawn, along the whole wall and on past its end (parapetAt)
        this.ground.parapetAt = (index, sign, t) => this.parapetAt(index, sign, t);
        // The towns' ground (TownGround): the paving of each place by its buildings' density, and the ride's sidewalks,
        // which the physics stands on and rides as a road
        this.town = typeof TownGround !== 'undefined' ? new TownGround(this) : null;
        this.ground.town = this.town;
        // Every road's carriageway, which no structure of another road may stand in (RoadMesh's builders ask it)
        this.carriageways = new Carriageways(this.route, data);
        // The dams (js/world/dams.js): each a model from its own data, its land cut under it (pitsNear) and its top
        // the physics' ground (WorldGround.tileHeight); a road on a crest stays the road's own
        this.dams = typeof WorldDams !== 'undefined' ? new WorldDams(WorldDams.listOf(data.base), { roadAt: (x, z) => this.damRoadAt(x, z), rideAt: (x, z) => this.damRoadAt(x, z, 'ride'), sideAt: (x, z) => this.damRoadAt(x, z, 'side'), groundAt: (x, z) => this.ground.tileHeight(x, z, false), data }) : null;
        this.ground.dams = this.dams;
        // (and the land between each lake and its dam's face made lake, on every tile: WorldDams.flood)
        if (this.dams) data.reshape(tile => this.dams.flood(tile));
        // (and the ride's own way over a bridge or through a tunnel, where the land's zones know no road: the bank beside
        // it is laid back as beside any road, TerrainMesh.laidBack)
        data.reshape(tile => this.markWay(tile));
        // A mountain bike trail's berms, jumps and course things (js/world/trail.js): what is built on it is the physics' ground
        this.trail = typeof TrailWorks !== 'undefined' ? TrailWorks.make(this) : null;
        this.ground.works = this.trail;
        this.physics = WorldPhysics;
        this.roadWidth = this.route.points.length ? this.route.points[0].width : 10;
        this.trusted = data.trusted;
        this.credit = data.manifest.credit;

        // What the game reads of a leg and a world has none of
        this.terrain = null;
        this.terrainGeometry = null;
        this.sections = null;
        this.setPieces = [];
        this.roadworksZones = [];
        this.roadworkObstacles = [];
        this.jumpRamps = [];
        this.boulders = [];
        // Traffic holds to this share of its leg speed: the crew cannot take a hairpin at 50 m/s
        this.trafficSpeedScale = 0.4;
        this.config = { id: stage ? stage.id : 'world', look: { fogDensity: WorldLooks.clearFog }, render: { shadowSpan: 120, cullMax: 6000 }, grip: 1 };

        this.group = new THREE.Group();
        this.group.name = 'world';
        this.tileGroup = new THREE.Group();
        this.waitingOnTile = new Map();
        // The retaining walls of each ride section and of each side chunk, and the land's cuts to them by tile
        this.rideWallCache = new Map();
        // Counts every change of what cameraFaces lists (the ride's wall plans, the sections drawn, the side roads' walls)
        this.faceStamp = 0;
        this.sideWalls = new Map();
        // The tubes of the side roads' tunnels and galleries, by chunk (setSideTubes): the land is cut to them
        this.sideTubes = new Map();
        this.cutCache = new Map();
        this.roadGroup = new THREE.Group();
        this.sideGroup = new THREE.Group();
        this.sceneryGroup = new THREE.Group();
        this.group.add(this.tileGroup, this.roadGroup, this.sideGroup, this.sceneryGroup);
        if (this.town && this.town.group) this.group.add(this.town.group);
        scene.add(this.group);

        this.tileMeshes = new Map();
        // Simulated milliseconds since the world loaded: what the streamer's 3 s of disposal grace is measured on
        this.streamClockMs = 0;
        this.roadMeshes = new Map();
        this.sideMeshes = new Map();
        this.sideEdges = new Map();
        // The pieces of each side chunk's roads (sidePieces), for the streamer's LOD0 test (WorldStreamer.sideNear)
        this.sidePieceCache = new Map();
        this.scenery = new Scenery(this.ground, data, models);
        // (the stage's own share of the scenery's triangles: WorldLooks.viewOf `sceneryScale`)
        const view = stage && typeof WorldLooks !== 'undefined' ? WorldLooks.viewOf(stage.id) : {};
        this.scenery.stageScale = Number.isFinite(view.sceneryScale) ? view.sceneryScale : 1;
        // (a mesh the window's caps add to a tile already drawn: Scenery.rankCaps)
        this.scenery.onMeshes = meshes => meshes.forEach((mesh) => {
            mesh.userData.skipCulling = true;
            this.onMeshBuilt(mesh);
        });
        this.scenery.landmarkModels = landmarks;
        this.scenery.onStand = group => this.standScenery(group);
        this.scenery.stageId = this.config && this.config.id;
        this.sceneryGroup.add(this.scenery.forest);
        this.sceneryGroup.add(this.scenery.boulderGroup);
        this.sceneryGroup.add(this.scenery.houseGroup);
        this.triangleCount = 0;
        this.lastBike = { x: this.route.sample(this.startS, {}).x, z: this.route.sample(this.startS, {}).z };

        // The ways to the buildings (AccessWorld): the land laid to them before any tile is drawn, and before the
        // railway takes its sheds out of the buildings (the access file names a building by its place in the folder's list)
        this.access = data.access && typeof AccessWorld !== 'undefined' ? AccessWorld.attach(this, data.access) : null;
        // The railways (RailWorld): the land shaped to the track bed and cut to its tubes before any tile is drawn
        this.rail = data.rail && typeof RailWorld !== 'undefined' ? RailWorld.attach(this, data.rail) : null;
        // (the land laid to the ways after the railway's bed is benched: the paths' cuts win over a bed's batter)
        if (this.access) this.access.shapeLand();
        this.buildStationsAndGates();
        if (whole) this.buildFixtures();
        this.streamer = new WorldStreamer({
            data, route: this.route,
            // Simulated time, not frames and not the wall clock: the 3 s of grace is 3 s of riding at any frame rate,
            // and a ride stepped faster than real time still lets go of what it has left behind
            clock: () => this.streamClockMs,
            hooks: {
                buildTile: (key, lod) => this.buildTileSteps(key, lod),
                // (both in steps: WorldStreamer takes one a few milliseconds at a time)
                buildScenery: (key, lod) => this.buildSceneryAsStreamed(key, lod),
                disposeTile: key => this.disposeTile(key),
                buildRoad: (section, lod) => this.buildRoadSteps(section, lod),
                disposeRoad: section => this.disposeRoad(section),
                buildSide: (k, near) => this.buildSideSteps(k, near),
                sidePieces: k => this.sidePieces(k),
                disposeSide: k => this.disposeSide(k)
            }
        });
        data.inUse = k => this.sideMeshes.has(Number(k));
        this.guide = new WorldGuide(this);
    }

    // Called with each mesh or group a build step adds. The game sets it to decode the vertex colours at once
    // (Graphics.fixColorSpaces): its own scan runs every 1.5 s, and a tile drawn before it is pale.
    onMeshBuilt() {}

    get startS() { return (this.stage ? this.stage.from : 0) + WorldEnvironment.START_M; }

    get endS() { return this.stage ? this.stage.to : this.route.length; }

    // The stage's span in route units, as traffic keeps its cars inside it
    get startSegment() { return Math.floor(this.route.toUnits(this.stage ? this.stage.from : 0)); }

    get endSegment() { return Math.floor(this.route.toUnits(this.endS)); }

    // Where the rider starts: {x, y, z, heading}
    // A leg that starts at a stop beside the ride starts parked in one of its bays, facing the way out (LegStart)
    startPosition() {
        const bay = typeof LegStart !== 'undefined' ? LegStart.pose(this) : null;
        return bay || this.route.sample(this.startS, {});
    }

    // The stage's stations as game gates: every station but the first is a gate, the last is the finish
    buildStationsAndGates() {
        const from = this.stage ? this.stage.from : 0;
        const to = this.endS;
        const inStage = this.route.stations.filter(st => st.s >= from - 0.01 && st.s <= to + 0.01);
        const reach = WorldEnvironment.GATE_REACH_M;
        const gate = (st, kind, index) => {
            const p = this.route.sample(st.s, {});
            const half = p.width / 2 + reach;
            return { kind, index, position: new THREE.Vector3(p.x, p.y, p.z), heading: p.heading, passed: false, width: 8, left: half, right: half, segmentIndex: Math.floor(this.route.toUnits(st.s)), s: st.s };
        };
        const gates = inStage.slice(1, -1);
        this.checkpoints = gates.map((st, i) => gate(st, 'checkpoint', i));
        const last = inStage[inStage.length - 1];
        this.finishGate = last ? gate(last, 'finish', gates.length) : null;
        this.stationGates = inStage;
    }

    // The things built once: the horizon, the gate frames, the roadworks sites and the landmarks
    buildFixtures() { for (const step of this.fixtureSteps()) void step; }

    // The same in steps, each a part of a frame long: a world built beside the menu leaves the frames between them to it
    // (load's `breathe`)
    *fixtureSteps() {
        if (this.data.far) {
            // The far grid and the mountains round it out to 40 km (the camera's far plane reaches them,
            // WorldEnvironment.FAR_PLANE_M), each grid closed onto the level round it (FarLand.join)
            const far = yield* FarLand.assembleSteps(this.data.far, this.data.farCover, this.data.farSink, this.data.farLevels || [],
                (x, z) => this.hasTileData(`${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`));
            this.horizon = far.horizon;
            this.farLand = far.levels;
            this.triangleCount += far.triangles;
            for (const mesh of [this.horizon, ...this.farLand]) this.group.add(mesh);
            // (cut to the tubes' boxes as the tiles are: under a tile cut away in a tube, the far grid drawn a few
            // metres under the land stood in the tube, a mound across the lane at km 13.2 of the Gotthard leg)
            // (its colours made linear here, once, as a tile's are: the geometry is built again at each cut)
            const geometry = this.horizon.geometry;
            const linear = Float32Array.from(geometry.attributes.color.array, v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
            geometry.userData.linearColors = true;
            // (a tile's skirt reaches under the far grid drawn under its edge, TerrainMesh.FAR_UNDER_M)
            this.farUnder = (x, z) => { const at = FarLand.sample(this.horizon, x, z); return at ? at.y : null; };
            this.horizonWhole = { positions: Float32Array.from(geometry.attributes.position.array), shades: linear, index: Uint32Array.from(geometry.index.array), normals: Float32Array.from(geometry.attributes.normal.array) };
            yield;
            this.clipHorizon();
            yield;
            // Where the drawn tiles end, a tile takes the far land's colour and normal (LandShade.EDGE_M)
            this.edgeFar = Horizon.edgeTextures(this.horizon);
            LandShade.setEdge(this.edgeFar, this.drawnTiles());
        }
        // No arch or banner stands at the start or the finish: the owner had both taken away. Each checkpoint between is a
        // roadworks site (Roadworks), the HUD shows the progress, and both lines are timed where they were. Crossing the
        // finish starts the stop scene (StopScene), which flies the camera to the leg's end stop
        yield;
        const stations = this.stationGates || [];
        this.roadworks = new Roadworks(this, stations);
        if (this.roadworks.group) this.group.add(this.roadworks.group);
        // No rider waits in the works or on a timing line: the places there are closed (WorldPlaces.close)
        this.places.close([...(this.roadworks.sites || []).map(site => ({ s0: site.s0, s1: site.s1 })), { s0: this.startS, s1: this.startS }, { s0: this.endS, s1: this.endS }]);
        // The stops at the stages' ends: each area laid as hard standing on its surface (StopArea), with its kind's props
        // (StopScene)
        // The car parks on them (CarPark): their bays' paint, the asphalt's detail, the props and the parked vehicles
        const roads = (x, z, margin) => { let hit = false; this.carriageways.each(x, z, margin, r => { if (r.depth >= -margin) hit = true; }); return hit; }, lots = new Map();
        if (typeof CarPark !== 'undefined') for (const area of this.stopAreas || []) { yield; lots.set(area, yield* CarPark.lotSteps(area, roads)); }
        yield;
        this.carPark = typeof CarPark !== 'undefined' ? new CarPark(this.stopAreas, this.group, roads, lots) : null;
        yield;
        this.stopMeshes = [...(typeof StopScene !== 'undefined' ? StopScene.buildAll(this.stops).filter(mesh => mesh.name !== 'stop-area') : []), ...(typeof StopArea !== 'undefined' ? StopArea.meshes(this.stopAreas, this.carPark) : [])];
        for (const mesh of this.stopMeshes) {
            this.triangleCount += mesh.geometry.attributes.position.count / 3;
            this.group.add(mesh);
        }
        yield;
        // (the blades on a wayside area's edge: under a pixel wide past VERGE_SEEN_M, and not drawn there)
        this.verges = typeof FilmProps === 'undefined' ? [] : (this.stopAreas || []).filter(area => area.rim && area.rim.length).map(area => FilmProps.verge(area));
        for (const mesh of this.verges) { mesh.visible = false; this.group.add(mesh); }
        yield;
        // What makes each open place read as a stop (its props), solid to the bike as a house's walls are
        this.placeMesh = new PlaceMesh(this.places, this.route, this.stopAreas);
        this.group.add(this.placeMesh.group);
        this.rimWorks = typeof RimWorks !== 'undefined' ? new RimWorks(this.stopAreas, (x, z) => this.ground.groundY(x, z, null)) : null;
        if (this.rimWorks) this.group.add(this.rimWorks.group);
        this.scenery.props = this.placeMesh;
        // (the walls that hold the ways to the houses are solid from below: Scenery.edgeAt)
        this.scenery.ways = this.access;
        if (this.carPark) {
            yield;
            this.carPark.build((x, z) => this.ground.groundY(x, z, null));
            const places = this.placeMesh;
            this.scenery.props = { at: (x, z, margin = 0) => this.carPark.at(x, z, margin) || places.at(x, z, margin) || (this.rimWorks && this.rimWorks.at(x, z, margin)) || null };
        }
        yield;
        // The road signs (RoadSigns): placed by rule from the data, drawn near the bike, faded in and out with the scenery
        // (a trail has its own markers)
        if (typeof RoadSigns !== 'undefined' && !this.trail) {
            this.roadSigns = new RoadSigns(this);
            this.group.add(this.roadSigns.group);
        }
        if (this.trail) {
            this.group.add(this.trail.group);
            const before = this.scenery.props;
            this.scenery.props = { at: (x, z, margin = 0) => this.trail.at(x, z, margin) || before.at(x, z, margin) };
        }
        yield;
        // No marker stone stands in a roadworks site, from its first thing to its last; each tile draws the stones of
        // its own drops on the ground it holds (Scenery.stoneSites)
        this.scenery.stoneShut = (this.roadworks.sites || []).map(site => {
            const at = (site.elements || []).map(e => e.s).concat(site.s0, site.s1).filter(Number.isFinite);
            return { s0: Math.min(...at), s1: Math.max(...at) };
        });
        yield;
        this.landmarkGroup = this.scenery.landmarks(this.data.manifest.landmarks || [], this.route);
        this.group.add(this.landmarkGroup);
        if (this.dams && this.dams.dams.length) {
            this.damGroup = this.dams.group();
            this.group.add(this.damGroup);
        }
        yield;
        // The marmots of the high pastures (js/world/marmots.js): placed from this world's own land and water
        this.marmots = typeof Marmots !== 'undefined' && typeof SceneAssets !== 'undefined' ? new Marmots(this) : null;
        if (this.marmots) this.group.add(this.marmots.group);
        // (and the cattle of the lower ones, js/world/herds.js)
        this.herds = typeof Herds !== 'undefined' && typeof SceneAssets !== 'undefined' ? new Herds(this) : null;
        if (this.herds) this.group.add(this.herds.group);
        // (and the paragliders over the slope before Interlaken, js/world/paragliders.js)
        this.paragliders = typeof Paragliders !== 'undefined' ? new Paragliders(this) : null;
        if (this.paragliders) this.group.add(this.paragliders.group);
        // (and the airfield at Unterbach with its jet, js/world/airbase.js)
        this.airbase = typeof Airbase !== 'undefined' ? new Airbase(this) : null;
        if (this.airbase) this.group.add(this.airbase.group);
        // (and the villages of the valleys past the ride's own houses, js/world/fartowns.js)
        this.farTowns = typeof FarTowns !== 'undefined' ? new FarTowns(this) : null;
        if (this.farTowns) this.group.add(this.farTowns.group);
        this.farWoods = typeof FarWoods !== 'undefined' ? new FarWoods(this) : null;
        if (this.farWoods) this.group.add(this.farWoods.group);
        // (and the roads and rivers there, js/world/farlines.js)
        this.farLines = typeof FarLines !== 'undefined' ? new FarLines(this) : null;
        if (this.farLines) this.group.add(this.farLines.group);
        this.group.traverse(o => { if (o.isMesh) o.userData.skipCulling = true; });
    }

    // The land in two steps: at full detail the land's cut to the walls first (cutsOf), a step of its own, then the
    // mesh; the old mesh stays drawn until the new one replaces it
    *buildTileSteps(key, lod) {
        if (lod === 0 && this.data.tile(key)) {
            // (the wall plans the cut reads made first, each in steps: wallPlansNear)
            const [tx, tz] = key.split(',').map(Number), m = WorldData.TILE_M;
            yield* this.wallPlansNear([tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
            this.cutCache.delete(key);
            yield* this.cutsOfSteps(key);
            yield;
        }
        yield* this.landSteps(key, lod, lod === 0);
    }

    // `cutsMade`: the land's cut was made for this build already (buildTileSteps)
    buildTile(key, lod, cutsMade = false) {
        return WorldStreamer.drain(this.landSteps(key, lod, cutsMade));
    }

    // The nodes of a tile next to the ride, into `tile.wayBed` (a tile the ride does not cross has none)
    markWay(tile) {
        const m = WorldData.TILE_M, n = WorldData.TILE_N;
        if (!this.wayNodes) {
            this.wayNodes = new Map();
            for (const p of this.route.points) {
                const tx = Math.floor(p.x / m), tz = Math.floor(p.z / m), key = `${tx},${tz}`;
                if (!this.wayNodes.has(key)) this.wayNodes.set(key, new Set());
                this.wayNodes.get(key).add(Math.round((p.z - tz * m) / WorldData.CELL_M) * n + Math.round((p.x - tx * m) / WorldData.CELL_M));
            }
        }
        const nodes = this.wayNodes.get(tile.key);
        if (!nodes) return;
        tile.wayBed = new Uint8Array(n * n);
        for (const k of nodes) tile.wayBed[k] = 1;
    }

    // The land's mesh in steps, a row of nodes at a time (TerrainMesh.buildSteps); the old mesh drawn until the new one
    // replaces it
    *landSteps(key, lod, cutsMade = false) {
        const tile = this.data.tile(key);
        const cover = this.data.cover(key);
        // A carved cell inside the ride's band can hold a side road's height (a junction); drawn, it stays under the ride
        // At full detail the land is cut to the retaining walls that cross the tile (cutsOf), made again with the tile
        if (lod === 0 && !cutsMade) this.cutCache.delete(key);
        const built = yield* TerrainMesh.buildSteps(tile, cover, lod, (x, y, z) => {
            const low = this.rideSurfaceAt(x, z, y);
            // (a coarse tile has no cut: its nodes under a dam are held under the dam's top, WorldDams.lowAt)
            const dam = lod > 0 && this.dams ? this.dams.lowAt(x, z) : null;
            if (dam !== null) y = Math.min(y, dam);
            // (and under a side road's carriageway as drawn, where the road is held off the height the importer gave
            // it in a junction: the land is carved to that height, and stood 7 cm over the road held 0.12 m off it at
            // goeschenen-susten's j73. Only a road within SIDE_LAND_HOLD_M of the land: not one on a deck over it)
            const side = this.ground.sideSegmentY(x, z, 0);
            if (side !== null && side > y - WorldEnvironment.SIDE_LAND_HOLD_M && side < y + WorldEnvironment.SIDE_LAND_HOLD_M) y = Math.min(y, side - TerrainMesh.SINK_M);
            return low === null ? y : Math.min(y, low - TerrainMesh.SINK_M);
        }, this.nearTile, lod === 0 ? this.cutsOf(key) : null, this.tubesNear(key), this.farUnder || null);
        const old = this.tileMeshes.get(key);
        if (old) {
            this.tileGroup.remove(old.mesh);
            old.mesh.geometry.dispose();
            this.triangleCount -= old.triangles;
        }
        built.mesh.userData.skipCulling = true;
        this.tileGroup.add(built.mesh);
        this.onMeshBuilt(built.mesh);
        // A tile reads its neighbours' nodes across its edges: one whose data is not here yet is read as this tile's
        // own edge, so the tile is built again when it comes (else the shared edge differs between the two)
        const [tx, tz] = key.split(',').map(Number);
        const around = [];
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dz) around.push(`${tx + dx},${tz + dz}`);
        built.missing = around.filter(k => this.hasTileData(k) && !this.data.tile(k));
        this.tileMeshes.set(key, built);
        this.triangleCount += built.triangles;
        this.markDrawn(key, true);
        this.askFarSides(key);
        for (const k of around) {
            const held = this.tileMeshes.get(k);
            if (!held || !held.missing || !held.missing.includes(key)) continue;
            held.missing = held.missing.filter(m => m !== key);
            this.streamer.enqueue(`seam:${k}`, 0, () => {
                const state = this.streamer.tiles.get(k);
                return state && this.tileMeshes.has(k) && this.data.tile(k) ? this.buildTileSteps(k, state.lod) : null;
            });
        }
        this.rebuildWaiting(key);
    }

    // A resident height tile by key, or null (TerrainMesh.node reads a neighbour's nodes through it)
    get nearTile() {
        return this.nearTileFn || (this.nearTileFn = k => this.data.tile(k));
    }

    // Whether the world has a height tile at key (resident or not)
    hasTileData(key) {
        if (!this.tileKeys) this.tileKeys = new Set(((this.data.manifest && this.data.manifest.tiles && this.data.manifest.tiles.height) || []).map(([tx, tz]) => `${tx},${tz}`));
        return this.tileKeys.has(key);
    }

    // The road sections and side chunks whose edge works were built without this tile, built again through the queue
    rebuildWaiting(key) {
        const waiting = this.waitingOnTile.get(key);
        if (!waiting) return;
        this.waitingOnTile.delete(key);
        for (const id of waiting) {
            const [kind, value] = id.split(':');
            const index = Number(value);
            // A section's wall plan made without this tile or chunk is made again when next asked for
            if (kind === 'walls') { this.dropRideWalls(index); continue; }
            this.streamer.enqueue(`works:${id}`, 0, () => {
                const held = this.streamer.roads.get(index);
                if (kind === 'road' && held && this.roadMeshes.has(index)) return this.buildRoadSteps(this.streamer.sections[index], held.lod);
                else if (kind === 'side' && this.sideMeshes.has(index)) {
                    const held = this.streamer.sides.get(index);
                    return this.buildSideSteps(index, held ? held.near : '', true);
                }
            });
        }
    }

    // A ride section's wall plan is made again; where its walls then stand elsewhere, the land there is cut again
    dropRideWalls(index) {
        const old = this.rideWallCache.get(index);
        if (!old) return;
        this.rideWallCache.delete(index);
        this.faceStamp++;
        const env = this;
        this.streamer.enqueue(`walls:${index}`, 0, function* () {
            const sign = runs => runs.map(run => run.key + run.points.map(p => `${Math.round(p[0] * 100)},${Math.round(p[2] * 100)}`).join(' ')).join('|');
            const plan = yield* env.rideWallsSteps(index);
            if (sign(plan.runs) !== sign(old.runs)) env.dropCuts(env.streamer.sections[index].bbox);
            // (the same walls: the section is not built again, and its taper stays as drawn)
            else if (old.plan && old.plan.drawn && plan.plan && !plan.plan.drawn) Object.assign(plan.plan, { drawn: old.plan.drawn, band: old.plan.band, kind: old.plan.kind });
        });
    }

    // Trees and houses stand on the detailed tiles only (a step of its own: the streamer queues it after the land)
    buildScenery(key, lod) {
        return WorldStreamer.drain(this.buildScenerySteps(key, lod));
    }

    // As the streamer builds it, in steps: a tile let go of while its scenery was under way has none left standing
    *buildSceneryAsStreamed(key, lod) {
        yield* this.buildScenerySteps(key, lod);
        if (!this.streamer.tiles.has(key)) this.scenery.disposeTile(key);
    }

    // The same in steps (Scenery.buildTileSteps, Scenery.setStonesSteps)
    // `again`: what stands on the tile is made again whole (restandScenery), not only its marker stones
    *buildScenerySteps(key, lod, again = false) {
        if (lod > 1) {
            this.scenery.disposeTile(key);
            return;
        }
        const tile = this.data.tile(key);
        if (!tile) return;
        // What stands is not built again when the tile's detail changes, but its marker stones stand on the nearest
        // tiles only (Scenery.setStones)
        if (this.scenery.perTile.has(key) && !again) {
            const [sx, sz] = key.split(',').map(Number), sm = WorldData.TILE_M;
            if (lod === 0) {
                yield* this.wallPlansNear([sx * sm, sz * sm, (sx + 1) * sm, (sz + 1) * sm]);
                yield* this.cutsNear([sx * sm, sz * sm, (sx + 1) * sm, (sz + 1) * sm]);
            }
            for (const mesh of yield* this.scenery.setStonesSteps(tile, lod === 0, this.lastBike)) {
                mesh.userData.skipCulling = true;
                this.onMeshBuilt(mesh);
            }
            return;
        }
        const [tx, tz] = key.split(',').map(Number);
        const m = WorldData.TILE_M;
        // The side roads on and round the tile first: what stands on it keeps clear of them (Scenery.clear). A tile that
        // waits for them holds back every farther tile too, so the caps still go nearest first (Scenery.buildTile)
        const chunks = this.data.chunksNear((tx + 0.5) * m, (tz + 0.5) * m, m * 0.75);
        if (!this.sceneryWaiting) this.sceneryWaiting = new Map();
        if (chunks.some(k => !this.data.chunks.has(k))) {
            if (!this.sceneryWaiting.has(key)) {
                this.sceneryWaiting.set(key, true);
                // (a load the streamer keeps, so a settle waits for it: the chunks it brings change what the roads
                // built after it keep clear of, and come in a little before or after them by how long the read took)
                this.streamer.track(this.data.ensureChunks(chunks).catch(error => console.warn(`world scenery ${key}: ${error.message}`)).finally(() => {
                    this.sceneryWaiting.delete(key);
                    for (const held of [...(this.sceneryHeld || [])].concat(key)) this.requeueScenery(held);
                    this.sceneryHeld = new Set();
                }));
            }
            return;
        }
        const far = this.streamer.tileDistance(key, this.lastBike);
        if ([...this.sceneryWaiting.keys()].some(k => this.streamer.tileDistance(k, this.lastBike) < far)) {
            (this.sceneryHeld = this.sceneryHeld || new Set()).add(key);
            return;
        }
        yield* this.wallPlansNear([tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
        yield* this.cutsNear([tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
        yield* this.goreRowsNear([tx * m, tz * m, (tx + 1) * m, (tz + 1) * m]);
        const houses = (this.data.buildings || []).filter(b => b.x >= tx * m && b.x < (tx + 1) * m && b.z >= tz * m && b.z < (tz + 1) * m);
        // (a test that leaves the scenery out replaces buildTile: it is then called as it is)
        const own = this.scenery.buildTile === Scenery.prototype.buildTile;
        const held = this.streamer.tiles.has(key);
        const group = own ? yield* this.scenery.buildTileSteps(tile, this.data.cover(key), houses, this.lastBike, lod === 0) : this.scenery.buildTile(tile, this.data.cover(key), houses, this.lastBike, lod === 0);
        // A tile the streamer let go of while its scenery was made in steps keeps none: made whole it was never made, and
        // kept it stood (and its trees were drawn) outside the window, which held a tile a whole build did not
        if (held && !this.streamer.tiles.has(key)) {
            this.scenery.disposeTile(key);
            return;
        }
        if (group) {
            this.standScenery(group);
        }
    }

    // A tile's scenery into the scene
    standScenery(group) {
        group.traverse(o => { if (o.isMesh) o.userData.skipCulling = true; });
        this.sceneryGroup.add(group);
        this.onMeshBuilt(group);
    }

    // What stands on the tiles round a box is made again, once, after what is still to arrive: it keeps clear of the
    // side roads drawn and stands on the land as cut (Scenery.clear, WorldGround.kindAt, cutsOf), so a side road drawn
    // or let go of, or the land cut again, after a tile's scenery was made changed what a tile would hold by the order
    // they came in. Made again, the window holds the same whatever that order was
    restandScenery(box, reach = 30) {
        if (!box || !this.streamer) return;
        const m = WorldData.TILE_M;
        for (let tx = Math.floor((box[0] - reach) / m); tx <= Math.floor((box[2] + reach) / m); tx++) {
            for (let tz = Math.floor((box[1] - reach) / m); tz <= Math.floor((box[3] + reach) / m); tz++) {
                const key = `${tx},${tz}`;
                if (!this.scenery.perTile.has(key)) continue;
                this.streamer.enqueue(`scenery:${key}`, WorldEnvironment.LATER, () => {
                    const current = this.streamer.tiles.get(key);
                    return current && this.scenery.perTile.has(key) ? this.sceneryAgain(key, current.lod) : null;
                });
            }
        }
    }

    *sceneryAgain(key, lod) {
        yield* this.buildScenerySteps(key, lod, true);
        if (!this.streamer.tiles.has(key)) this.scenery.disposeTile(key);
    }

    // Queues a tile's scenery step again (after it waited for side roads, or for a nearer tile that did)
    requeueScenery(key) {
        if (!this.streamer.tiles.has(key)) return;
        this.streamer.enqueue(`scenery:${key}`, this.streamer.tileDistance(key, this.lastBike) + 0.5, () => {
            const current = this.streamer.tiles.get(key);
            return current ? this.buildSceneryAsStreamed(key, current.lod) : null;
        });
    }

    disposeTile(key) {
        const old = this.tileMeshes.get(key);
        if (old) {
            this.tileGroup.remove(old.mesh);
            old.mesh.geometry.dispose();
            this.triangleCount -= old.triangles;
            this.tileMeshes.delete(key);
            this.markDrawn(key, false);
            this.askFarSides(key);
        }
        this.scenery.disposeTile(key);
    }

    // A tile came or went: its own far sides and those of the four beside it are made again (FarLand.farSides), in one
    // job for all that change before it runs
    askFarSides(key) {
        if (!this.horizon || !this.streamer) return;
        const [tx, tz] = key.split(',').map(Number);
        if (!this.farSideDue) this.farSideDue = new Set();
        for (const k of [key, `${tx - 1},${tz}`, `${tx + 1},${tz}`, `${tx},${tz - 1}`, `${tx},${tz + 1}`]) this.farSideDue.add(k);
        this.streamer.enqueue('farsides', WorldEnvironment.LATER, () => this.farSideSteps());
    }

    *farSideSteps() {
        const due = this.farSideDue, made = this.farSideParts || (this.farSideParts = new Map());
        while (due.size) {
            const [key] = due, [tx, tz] = key.split(',').map(Number);
            due.delete(key);
            const drawn = this.tileMeshes.has(key) && this.data.tile(key);
            const open = drawn ? [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dz]) => !this.tileMeshes.has(`${tx + dx},${tz + dz}`)) : [];
            const part = open.includes(true) ? FarLand.farSides(tx, tz, open, (x, z) => TerrainMesh.heightAt(drawn, x, z), (x, z) => FarLand.sample(this.horizon, x, z)) : null;
            if (part) made.set(key, part);
            else made.delete(key);
            yield;
        }
        const old = this.farSide;
        if (old) {
            this.group.remove(old);
            old.geometry.dispose();
            this.triangleCount -= old.userData.triangles;
            this.farSide = null;
        }
        const count = [...made.values()].reduce((sum, part) => sum + part.positions.length, 0);
        if (!count) return;
        const geometry = new THREE.BufferGeometry();
        for (const [name, from] of [['position', 'positions'], ['color', 'colours'], ['normal', 'normals']]) {
            const all = new Float32Array(count);
            let at = 0;
            for (const part of made.values()) { all.set(part[from], at); at += part[from].length; }
            geometry.setAttribute(name, new THREE.BufferAttribute(all, 3));
        }
        // (the far grid's colours, linear already)
        geometry.userData.linearColors = true;
        const mesh = this.farSide = new THREE.Mesh(geometry, Horizon.material());
        mesh.name = 'world-farside';
        mesh.renderOrder = 4;
        mesh.userData.world = 'farland';
        mesh.userData.skipCulling = true;
        mesh.userData.triangles = count / 9;
        this.triangleCount += mesh.userData.triangles;
        this.group.add(mesh);
        this.onMeshBuilt(mesh);
    }

    // The map of the tiles drawn now, a byte per tile of the data's (255 drawn), that the land's shader reads to find
    // the window's edge (LandShade.setEdge)
    drawnTiles() {
        if (this.drawnMap) return this.drawnMap;
        const tiles = (this.data.manifest && this.data.manifest.tiles && this.data.manifest.tiles.height) || [];
        if (!tiles.length) return null;
        const tx0 = Math.min(...tiles.map(t => t[0])), tz0 = Math.min(...tiles.map(t => t[1]));
        const nx = Math.max(...tiles.map(t => t[0])) - tx0 + 1, nz = Math.max(...tiles.map(t => t[1])) - tz0 + 1;
        const bytes = new Uint8Array(nx * nz * 4);
        const texture = new THREE.DataTexture(bytes, nx, nz, THREE.RGBAFormat, THREE.UnsignedByteType);
        texture.needsUpdate = true;
        this.drawnMap = { texture, bytes, tx0, tz0, nx, nz };
        for (const key of this.tileMeshes.keys()) this.markDrawn(key, true);
        return this.drawnMap;
    }

    markDrawn(key, drawn) {
        const map = this.drawnMap;
        if (!map) return;
        const [tx, tz] = key.split(',').map(Number);
        const i = tx - map.tx0, j = tz - map.tz0;
        if (i < 0 || j < 0 || i >= map.nx || j >= map.nz) return;
        map.bytes[(j * map.nx + i) * 4] = drawn ? 255 : 0;
        map.texture.needsUpdate = true;
    }

    // A row has no verge on a side where a junction's paving lies (edgeFoot `gore`: the same test lays the paving):
    // a side road that leaves at a shallow angle runs beside the ride for tens of metres past the node's own
    // mouth, and the ride's verge lay between the two as a strip of grass in the junction
    // (kept for each row until the side roads in residence change: setSideEdges)
    // (and the stretch of its verge a side road crosses, mouthCut: read near a junction's mouth, by the junction's
    // record within a few rows, or where the paving lies)
    goreRow(i) {
        return WorldStreamer.drain(this.goreRowSteps(i));
    }

    // The same in steps (mouthCutSteps)
    *goreRowSteps(i) {
        const styles = this.roadStyles();
        const foot = this.goreFoot || (this.goreFoot = this.edgeFoot());
        if (!this.goreRows) this.goreRows = new Map();
        const points = this.route.points;
        const near = (i, flag) => { for (let j = Math.max(0, i - WorldEnvironment.MOUTH_CUT_ROWS); j <= Math.min(points.length - 1, i + WorldEnvironment.MOUTH_CUT_ROWS); j++) if (styles[j][flag]) return true; return false; };
        const p = points[i];
        // (a row in a tunnel or a gallery lays no paving, but its verge stops where a side road leaves it as it does
        // in the open: drawn on, the walkway lay across the floor of a side road's own tube, leg 3's j39 and j61)
        if (!p || p.bits & 2) return null;
        if (p.bits & 5 && !near(i, 'mouthL') && !near(i, 'mouthR')) {
            // (kept as none, so a pass over the rows reads it once: goreRowsKept)
            this.goreRows.set(i, null);
            return null;
        }
        let held = this.goreRows.get(i);
        if (!held) {
            const cos = Math.cos(p.heading), sin = Math.sin(p.heading), half = p.width / 2;
            const edges = { l: [p.x - half * cos, p.y, p.z + half * sin, -cos, sin], r: [p.x + half * cos, p.y, p.z - half * sin, cos, -sin] };
            const tube = (p.bits & 5) !== 0;
            held = { l: !tube && !!foot.gore(...edges.l), r: !tube && !!foot.gore(...edges.r), edges };
            const cutL = held.l || near(i, 'mouthL') ? yield* this.mouthCutSteps(i, -1) : null;
            const cutR = held.r || near(i, 'mouthR') ? yield* this.mouthCutSteps(i, 1) : null;
            held.cut = { l: cutL, r: cutR };
            // (a row read whole meanwhile is the one kept)
            if (this.goreRows.has(i)) return this.goreRows.get(i);
            this.goreRows.set(i, held);
        }
        return held;
    }

    // The ride's wall plans near a box [x0, z0, x1, z1] made ahead, each in steps (rideWallsSteps): the land cut to
    // the walls (cutsOf, wallRunsNear) reads every section's plan within its reach, and a plan made at once in the
    // middle of a build was the longest step of a road or a tile's scenery (world-steps)
    *wallPlansNear(box) {
        if (!box || !this.streamer) return;
        const reach = TerrainMesh.CUT_TAPER_M + 30 + WorldData.TILE_M;
        for (const section of this.streamer.sections) {
            const b = section.bbox;
            if (!b || this.rideWallCache.has(section.index) || b[2] < box[0] - reach || b[0] > box[2] + reach || b[3] < box[1] - reach || b[1] > box[3] + reach) continue;
            yield* this.rideWallsSteps(section.index);
        }
    }

    // The gores of the ride's rows in and round a box made ahead, a row at a time: what stands on a tile reads the slope
    // under the ride's edge (taperEnds), and a junction's rows read whole there were up to 9 ms in one step
    *goreRowsNear(box, reach = 40) {
        if (!box || !this.streamer) return;
        const points = this.route.points;
        for (const section of this.streamer.sections) {
            const b = section.bbox;
            if (!b || b[2] < box[0] - reach || b[0] > box[2] + reach || b[3] < box[1] - reach || b[1] > box[3] + reach) continue;
            for (let i = section.from; i <= section.to; i++) {
                const p = points[i];
                if (p.bits & 2 || p.x < box[0] - reach || p.x > box[2] + reach || p.z < box[1] - reach || p.z > box[3] + reach || (this.goreRows && this.goreRows.has(i))) continue;
                yield* this.goreRowSteps(i);
                yield;
            }
        }
    }

    // Each row's gore read ahead, a row at a time, so rowsOf reads them kept (a road built in steps). The number of
    // rows it read
    *goreRowsSteps(from, to) {
        const points = this.route.points;
        let read = 0;
        for (let i = Math.max(0, from - 1); i <= Math.min(points.length - 1, to + 1); i++) {
            if (points[i].bits & 2 || (this.goreRows && this.goreRows.has(i))) continue;
            yield* this.goreRowSteps(i);
            read++;
            yield;
        }
        return read;
    }

    // The same until a pass reads none, so rowsOf follows with every row kept: a side road's chunk that arrives
    // between two steps lets them all go (setSideEdges), and rowsOf then read a junction's row whole (20 ms)
    *goreRowsKept(from, to) {
        while ((yield* this.goreRowsSteps(from, to)) > 0);
    }

    // The run of the ride's bridge rows (not a viaduct's) that row k is in: {s0, s1} its first and last rows' metres,
    // one object for the whole run
    bridgeRunAt(k) {
        const points = this.route.points;
        if (!this.bridgeRuns) {
            const runs = new Array(points.length).fill(null);
            for (let i = 0; i < points.length;) {
                if (!(points[i].bits & 2) || points[i].viaduct) { i++; continue; }
                let j = i;
                while (j + 1 < points.length && (points[j + 1].bits & 2) && !points[j + 1].viaduct) j++;
                const run = Object.freeze({ s0: points[i].s, s1: points[j].s });
                for (let q = i; q <= j; q++) runs[q] = run;
                i = j + 1;
            }
            this.bridgeRuns = runs;
        }
        return this.bridgeRuns[k] || null;
    }

    rowsOf(from, to) {
        const styles = this.roadStyles();
        const foot = this.goreFoot || (this.goreFoot = this.edgeFoot());
        const points = this.route.points;
        const goreAt = i => this.goreRow(i);
        return points.slice(from, to + 1).map((p, i) => {
            const row = { x: p.x, y: p.y, z: p.z, heading: p.heading, width: p.width, bits: p.bits, s: p.s, i: from + i, ...styles[from + i] };
            // A viaduct's rows carry its layout, and are kept at every level of detail: its stone is laid on them
            if (p.viaduct) Object.assign(row, { viaduct: p.viaduct, keep: true });
            // A bridge's rows carry its whole run (`bridgeRun`): its style is the same from every section and level of
            // detail that draws a piece of it (RoadMesh.bridge)
            else if (p.bits & 2) row.bridgeRun = this.bridgeRunAt(from + i);
            // A stopping place's hard standing on either side (WorldPlaces.apply)
            // (every row of it is kept at the lower level of detail, RoadMesh.decimate: there the works lay the ground
            // under the verge, and across a place 5 m deep a row every 16 m made triangles of 44 m2 of flat ground)
            if (p.padN || p.padP) Object.assign(row, { padN: p.padN || 0, padP: p.padP || 0, hardN: p.hardN ?? p.padN ?? 0, hardP: p.hardP ?? p.padP ?? 0, padSurface: p.padSurface, keep: true });
            // (and the row before and after it, so the taper starts from a row beside it)
            else if ([points[from + i - 1], points[from + i + 1]].some(q => q && (q.padN || q.padP))) row.keep = true;
            const held = goreAt(from + i);
            if (!held) return row;
            for (const [key, flag, paved, cut] of [['l', 'mouthL', 'pavedL', 'cutL'], ['r', 'mouthR', 'pavedR', 'cutR']]) {
                // The row before or after the paving, where the ride's wall ends and turns to join the side road's
                // (`joined`), has no verge either: the corner behind the join is paved, and a verge over paving was a
                // pale slab in the junction's corner
                const next = [goreAt(from + i - 1), goreAt(from + i + 1)].some(n => n && n[key]);
                if (held[key] || (next && foot.joined && foot.joined(held.edges[key][0], held.edges[key][1], held.edges[key][2]))) row[flag] = row[paved] = true;
                if (held.cut[key]) row[cut] = held.cut[key];
            }
            return row;
        });
    }

    // Whether a corner's asphalt is laid beside the ride's segment `k` on the side of a place: both its rows in the open and a
    // side road met from one of the rows round it (RoadMesh.edgeWorks lays it under the same rule). Kept with the gores
    cornerLaid(k, x, z) {
        const points = this.route.points, a = points[k], b = points[k + 1];
        if (!a || !b || (a.bits | b.bits) & 7) return false;
        const sign = (x - a.x) * Math.cos(a.heading) - (z - a.z) * Math.sin(a.heading) > 0 ? 1 : -1;
        const foot = this.goreFoot || (this.goreFoot = this.edgeFoot());
        if (!this.goreRows) this.goreRows = new Map();
        for (let i = Math.max(0, k - 1); i <= Math.min(points.length - 1, k + 2); i++) {
            const p = points[i], key = `${sign}:${i}`;
            if (p.bits & 7) continue;
            let met = this.goreRows.get(key);
            if (met === undefined) {
                const cos = Math.cos(p.heading), sin = Math.sin(p.heading), o = (sign * p.width) / 2;
                met = !!foot.gore(p.x + o * cos, p.y, p.z - o * sin, sign * cos, -sign * sin);
                this.goreRows.set(key, met);
            }
            if (met) return true;
        }
        return false;
    }

    // The stretch of the ride's verge on side `sign` (-1 the -lateral side, the rows' `l`) that the side roads cross near
    // row i, as they are drawn (WorldGround.sideRoadY, at about the ride's height): [a0, a1, b0, b1] in the ride's
    // metres, their carriageway from a0 to b0 just past the carriageway's edge, and their carriageway and verge from a1
    // to b1 at the verge's outer edge; or null. The ride's verge is not drawn over it (RoadSurface's `roadCut`): drawn
    // across a mouth to the rows the junction's record names, the verge lay over the side road as a strip of gravel and
    // grass, and left out by whole rows it showed the ground beside the side road. Each crossing is read whole on a
    // fixed grid of metres (MOUTH_CUT_STEP_M), so every row near one mouth carries the same stretch and the cut between
    // two rows is one line
    mouthCut(i, sign) {
        return WorldStreamer.drain(this.mouthCutSteps(i, sign));
    }

    // The same in steps, a few metres of the ride at a time
    *mouthCutSteps(i, sign) {
        const s = this.route.sArray[i], step = WorldEnvironment.MOUTH_CUT_STEP_M, pad = WorldEnvironment.MOUTH_CUT_PAD_M, reach = WorldEnvironment.MOUTH_CUT_REACH_M;
        const at = {};
        // The runs of metres along the ride where a side road lies `out` past the carriageway's edge (its carriageway,
        // and `more` past its edges), the union of those within `pad` of the row
        const runs = function* (out, more, wide = 0) {
            const list = [];
            let open = null;
            for (let g = Math.floor((s - pad - reach) / step); g <= Math.ceil((s + pad + reach) / step); g++) {
                if (g % 8 === 0) yield;
                const t = g * step;
                let hit = false;
                if (t >= 0 && t <= this.route.length) {
                    this.route.sample(t, at);
                    const o = sign * (at.width / 2 + out);
                    const x = at.x + o * Math.cos(at.heading), z = at.z - o * Math.sin(at.heading);
                    const near = reach => { const side = this.ground.sideRoadY(x, z, reach); return side !== null && Math.abs(side - at.y) <= WorldEnvironment.SIDE_UNDER_NEAR_M; };
                    // (and as far beside it as the corner's asphalt is laid)
                    const beside = () => {
                        let found = false;
                        this.carriageways.each(x, z, WorldEnvironment.CORNER_CUT_BESIDE_M, r => {
                            if (!found && Math.abs(r.y - at.y) <= WorldEnvironment.SIDE_UNDER_NEAR_M && WorldEnvironment.cornerRadius(x, z, at, r) >= WorldEnvironment.CORNER_BESIDE_M - 0.3) found = true;
                        }, true);
                        return found;
                    };
                    hit = near(more) || (wide > more && (near(wide) || beside()) && this.cornerLaid(Math.min(this.route.points.length - 2, this.route.indexAt(t)), x, z));
                }
                if (hit) { if (open) open[1] = t; else open = [t, t]; }
                else if (open) { list.push(open); open = null; }
            }
            if (open) list.push(open);
            const kept = list.filter(r => r[1] >= s - pad && r[0] <= s + pad);
            return kept.length ? [Math.min(...kept.map(r => r[0])) - step / 2, Math.max(...kept.map(r => r[1])) + step / 2] : null;
        };
        const V = RoadSurface.VERGE_M;
        // (in the open as far as the corner's asphalt lies beside the edge: drawn up to the side road itself, the verge
        // lay over the corner and left loose pieces of asphalt past it)
        const inner = yield* runs.call(this, 0.02, 0, WorldEnvironment.CORNER_CUT_OUT_M), outer = yield* runs.call(this, V - 0.02, V);
        if (!inner && !outer) return null;
        const a = inner || outer, b = outer || inner;
        return [a[0], b[0], a[1], b[1]];
    }

    // The ground that closes a narrow gap between the ride and a side road beside it, at ride row `index` on side
    // `sign` (-1 the -lateral side): {y, run, at} (its height, how far it runs out from the verge's edge, and its far
    // point), or null. Where a side road runs on beside the ride, each on a wall of its own and at their own heights,
    // the two walls stood 0.5 to 1.5 m apart with the land 4 m down between them, a cleft beside the ride (km 2.3). Now
    // where the side road's band (its carriageway and its verge, as drawn: WorldGround.sideRoadY) starts within
    // CLEFT_GAP_M of the ride's verge, and the land between lies more than CLEFT_DIP_M under the lower of the two
    // roads, ground at that lower road's height (as deep under it as the ground under a verge) runs from the ride's verge to CLEFT_TUCK_M into
    // the side road's band, behind its wall's face: the two walls stand in one fill, the higher road's over it. None
    // where a point of it would stand in a carriageway (Carriageways, as world-structures reads them). RoadMesh.edgeWorks
    // lays it and the physics reads it (WorldGround.heightAt), both from here. Kept for each row until the side roads in
    // residence change
    // Whether the ride's wall stands by row `index` on side `sign`: on the segment from it, the one before or the one
    // after (the row where the wall starts beside a cleft is the last of a junction's mouth, where the ride has none)
    rideWalledAt(index, sign) {
        for (const j of [index - 1, index, index + 1]) if (j >= 0 && j + 1 < this.route.points.length && this.walledAt(j, sign)) return true;
        return false;
    }

    // `walled` false: the same ground where the ride's wall does not stand by the row (the row past a run's end in a
    // side road's mouth, where the fill comes down to the side road beside it, not to the land: RoadMesh.edgeWorks)
    cleftAt(index, sign, walled = true) {
        const p = this.route.points[index];
        if (!p || p.bits & 7) return null;
        if (!this.cleftRows) this.cleftRows = new Map();
        const key = (index * 2 + (sign > 0 ? 1 : 0)) * (walled ? 1 : -1) - (walled ? 0 : 1);
        if (this.cleftRows.has(key)) return this.cleftRows.get(key);
        const [vn, vp] = RoadMesh.verges(p);
        const reach = p.width / 2 + (sign > 0 ? vp : vn);
        const ox = sign * Math.cos(p.heading), oz = -sign * Math.sin(p.heading);
        const x = p.x + ox * reach, z = p.z + oz * reach, y = p.y + RoadMesh.LIFT_M;
        const out = (() => {
            let hit = null, low = Infinity;
            for (let t = 0; t <= WorldEnvironment.CLEFT_GAP_M + 1e-9; t += 0.25) {
                const side = t > 0 ? this.ground.sideRoadY(x + ox * t, z + oz * t, RoadSurface.VERGE_M) : null;
                if (side !== null) { hit = { t, side }; break; }
                const land = this.ground.tileHeight(x + ox * t, z + oz * t);
                if (land !== null) low = Math.min(low, land);
            }
            if (!hit) return null;
            // (only where the ride's own wall holds it up on that side, on the segment either side of the row: a side
            // road beside the ride's slope or level with it has a slope or land there, not a cleft. The side road has
            // no wall on that side, edgeFoot `facesRideWall`: the ride's wall is the one face between the two)
            // A side road over the ride by more than the paving rises to it (SIDE_GORE_RISE_M), and by no more than
            // CLEFT_STEP_M, closes the gap at the ride's height whatever the ride stands on: two carriageways less than
            // 4 m apart with the land sunk between them were a trench by the ride's slope, under a side road on its
            // wall (leg 6's j85, 0.34 m)
            const over = hit.side > y + WorldEnvironment.SIDE_GORE_RISE_M && hit.side <= y + WorldEnvironment.CLEFT_STEP_M;
            if (!over) {
                if (walled && !this.rideWalledAt(index, sign)) return null;
                // (the side road the lower of the two, by no more than CLEFT_STEP_M: the fill lies at its height and the
                // ride's wall stands over it)
                if (hit.side > y + RoadMesh.APRON_UNDER_M || hit.side < y - WorldEnvironment.CLEFT_STEP_M) return null;
            }
            const top = Math.min(y, hit.side);
            if (!(low < top - (over ? WorldEnvironment.CLEFT_OVER_DIP_M : WorldEnvironment.CLEFT_DIP_M))) return null;
            // (under the side road's centre line as far as the ground under the ride's verge lies: its edge is held a
            // little lower, RoadMesh.SIDE_GROUND_UNDER_M)
            const fy = Math.min(y - RoadMesh.APRON_UNDER_M, hit.side - RoadMesh.SIDE_GROUND_UNDER_M), run = hit.t + WorldEnvironment.CLEFT_TUCK_M;
            const guard = this.carriageways.guard(-1);
            for (let t = 0; t <= run + 1e-9; t += 0.25) if (!guard.clear(x + ox * t, z + oz * t, fy - 0.05, fy)) return null;
            // (coloured as the land at its middle, as the ground under a verge is: TerrainMesh.colours)
            const mx = x + ox * run / 2, mz = z + oz * run / 2, m = WorldData.TILE_M, n = WorldData.TILE_N;
            const tx = Math.floor(mx / m), tz = Math.floor(mz / m), tile = this.data.tile(`${tx},${tz}`);
            let color = null;
            if (tile) {
                const grid = TerrainMesh.colours(tile, this.data.cover(`${tx},${tz}`));
                const at = (Math.max(0, Math.min(n - 1, Math.round((mz - tz * m) / WorldData.CELL_M))) * n + Math.max(0, Math.min(n - 1, Math.round((mx - tx * m) / WorldData.CELL_M)))) * 3;
                color = [grid[at], grid[at + 1], grid[at + 2]];
            }
            return { y: fy, run, at: [x + ox * run, fy, z + oz * run], color };
        })();
        this.cleftRows.set(key, out);
        return out;
    }

    // The markings of every ride row, made once: the rules of RoadSurface.styles on the real road's class, then each
    // side road's mouth, where the edge line on that side is broken
    roadStyles() {
        if (this.styles) return this.styles;
        const points = this.route.points;
        const edges = this.data.edges || [];
        const classOf = id => (edges[id] ? edges[id].cls : null);
        const cls = RoadSurface.evenClasses(points.map(p => ({ s: p.s, width: p.width, cls: classOf(p.edgeId) })));
        const styles = RoadSurface.styles(points.map((p, i) => ({ s: p.s, heading: p.heading, bits: p.bits, cls: cls[i] })));
        const E = RoadSurface.EDGE;
        for (const junction of this.graph.junctions || []) {
            for (const pass of junction.passes) {
                const at = this.route.sample(pass.sIn, {});
                for (const branch of junction.incident) {
                    if (branch.edgeId === pass.inEdge || branch.edgeId === pass.outEdge) continue;
                    // Positive toward +lateral, the rider's left (Route.LEFT); the road styles name the +lateral edge 'right'
                    const lean = Math.sin(branch.heading - at.heading);
                    const width = Math.max(3, RoadSurface.realWidth(classOf(branch.edgeId)));
                    const reach = Math.min(16, (width / 2 + 2.5) / Math.max(0.4, Math.abs(lean)));
                    const key = lean > 0 ? 'right' : 'left';
                    // (and the rows the side road's own tube opens across, out to its verges' edges: a ride tube's wall is left
                    // out there only, TubeLining.run `mouth`)
                    // (each row of a segment the mouth reaches into carries its metres along the ride, [s0, s1]: the wall
                    // there stands either side of them only, TubeLining.run)
                    const tube = Math.min(16, (width / 2 + RoadSurface.VERGE_M) / Math.max(0.4, Math.abs(lean)));
                    const span = [pass.sIn - tube, pass.sIn + tube];
                    points.forEach((p, i) => {
                        if (Math.abs(p.s - pass.sIn) <= tube + WorldEnvironment.MOUTH_ROW_M * 2) styles[i][key === 'right' ? 'tubeMouthR' : 'tubeMouthL'] = span;
                        if (Math.abs(p.s - pass.sIn) > reach) return;
                        styles[i][key === 'right' ? 'mouthR' : 'mouthL'] = true;
                        if (styles[i][key] === E.solid) styles[i][key] = E.broken;
                    });
                }
            }
        }
        // (and a wayside area's open side, which no junction names)
        for (const area of this.stopAreas || []) if (area.stop.fill) for (const { i, sign } of area.openRows(this.route)) {
            styles[i][sign > 0 ? 'mouthR' : 'mouthL'] = true;
            if (styles[i][sign > 0 ? 'right' : 'left'] === E.solid) styles[i][sign > 0 ? 'right' : 'left'] = E.open;
        }
        // (`dashed`: the middle line of this stretch as the photos show it, where the rule of the bend would close it)
        for (const { stop } of this.stopAreas || []) if (stop.dashed) points.forEach((p, i) => { if (p.s >= stop.dashed[0] && p.s <= stop.dashed[1]) styles[i].centre = RoadSurface.CENTRE.broken; });
        // (a trail is trodden earth with no line on it: RoadSurface's `roadWay`, and a plank bridge of its own)
        if (this.trail) points.forEach((p, i) => { if (p.trail) Object.assign(styles[i], { centre: RoadSurface.CENTRE.none, left: E.none, right: E.none, unlined: true, way: true, rut: this.trail.rutAt(p.s) }); });
        this.styles = styles;
        // (no edge line on a side of the ride with a sidewalk: TownGround.restyle)
        if (this.town) this.town.restyle(styles);
        return styles;
    }

    // Where the retaining walls of a ride section stand: {plan, runs, missing}. `plan` is RoadMesh.wallPlan of every
    // row of the section and one either side (`plan.base` the index of its first row), made with the rows
    // WALL_PLAN_M past each end so two sections agree on the rows they share; `runs` are the walls of its own segments
    // (RoadMesh.wallRuns). Kept until a tile or a chunk it was made without arrives (rebuildWaiting)
    rideWalls(index) {
        return WorldStreamer.drain(this.rideWallsSteps(index));
    }

    // The same in steps: the rows' gores a row at a time, then the plan a row at a time (RoadMesh.wallPlanSteps)
    *rideWallsSteps(index) {
        const held = this.rideWallCache.get(index);
        if (held) return held;
        const section = this.streamer.sections[index];
        const points = this.route.points, last = points.length - 1, S = this.route.sArray;
        let a = Math.max(0, section.from - 1), b = Math.min(last, section.to + 1);
        while (a > 0 && S[section.from] - S[a] < WorldEnvironment.WALL_PLAN_M) a--;
        while (b < last && S[b] - S[section.to] < WorldEnvironment.WALL_PLAN_M) b++;
        const missing = new Set();
        // The viaducts in these rows first (surveyViaducts): their rows are a structure's, and no wall stands on one
        yield* this.goreRowsSteps(a, b);
        this.surveyViaducts(a, b, missing, index);
        yield* this.goreRowsKept(a, b);
        const sides = RoadMesh.vergeSides(this.rowsOf(a, b), null, true);
        yield;
        const all = yield* RoadMesh.wallPlanSteps(sides, this.edgeFoot(missing), this.carriageways.guard(-1));
        // (a plan made in steps may meet one made whole for the same section meanwhile: the first kept is the one)
        if (this.rideWallCache.has(index)) return this.rideWallCache.get(index);
        const base = Math.max(0, section.from - 1), top = Math.min(last, section.to + 1);
        const cut = list => list.slice(base - a, top - a + 1);
        const plan = { base, row: { l: cut(all.row.l), r: cut(all.row.r) }, seg: { l: cut(all.seg.l), r: cut(all.seg.r) }, end: { l: cut(all.end.l), r: cut(all.end.r) }, past: { l: cut(all.past.l), r: cut(all.past.r) } };
        // (whether the wall from a ride row on carries a row of stones in place of its parapet: read when it is drawn,
        // as the whole wall may reach into the plans of other sections)
        plan.stoned = (i, key) => this.wallStoned(i, key === 'r' ? 1 : -1);
        // (and whether the whole wall carries a parapet, and the wall a stretch past an end goes on from: wallRailed)
        plan.railed = (i, key) => this.wallRailed(i, key === 'r' ? 1 : -1);
        plan.railedPast = (i, key, way) => this.railedPast(i, key === 'r' ? 1 : -1, way);
        // Its own segments: from its first row to its last, each segment named by the ride's row it starts at
        const runs = RoadMesh.wallRuns(sides, all, section.from - a, section.to - a).map(run => Object.assign(run, { owner: -1, rows: run.rows.map(k => k + a) }));
        if (section.bbox && this.data.manifest && this.data.manifest.chunks) {
            const [x0, z0, x1, z1] = section.bbox;
            for (const k of this.data.chunksNear((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 20)) if (!this.data.chunks.has(k)) missing.add(`chunk:${k}`);
        }
        for (const key of missing) (this.waitingOnTile.get(key) || this.waitingOnTile.set(key, new Set()).get(key)).add(`walls:${index}`);
        const out = { plan, runs, missing };
        this.rideWallCache.set(index, out);
        this.faceStamp++;
        return out;
    }

    // The arched viaducts of the ride (RoadMesh.VIADUCT): where the ride is walled on both edges the two retaining
    // walls give way to a stone viaduct. Each stretch is judged once, whole, when the land and the side roads round
    // all of it are here, and read on the rows as the data gives them (`rawBits`), so the order the window builds in
    // does not change it. A stretch walled on both edges (RoadMesh.wallEnd, the plan's own test, each wall `dropM`
    // deep or more, and two such runs under `gapM` apart are one) of `minM` or more, with nothing else in it or near
    // it, is laid out in bays (layViaduct); its rows then carry the bridge bit, so a structure's rules hold there (the
    // walls end at its first row, the physics' parapets are its edges, no wall band) and the layout (`viaduct`).
    // Rows `a` to `b` are surveyed; the keys of what is not here yet go into `missing`. A section's plan is being made
    // (`making`): the plans of the others that hold the rows marked are made again
    surveyViaducts(a, b, missing, making = -1) {
        const V = RoadMesh.VIADUCT, points = this.route.points, S = this.route.sArray, n = points.length;
        if (!this.viaductDone) { this.viaductDone = new Uint8Array(n); this.viaductEdge = new Map(); this.viaducts = []; }
        const guard = this.carriageways.guard(-1);
        // Whether the land asks for a wall dropM deep or more under the edge `key` of row i (RoadMesh.wallEnd, the
        // plan's own test): true, false, or null with something not here
        const walled = (i, key) => { const w = this.viaductWall(i, key, missing, guard); return w === null ? null : w.deep; };
        // Whether an edge of row i stands on a wall as the plan makes it whole: a segment is walled where either of
        // its rows is, and two walls of an edge under gapM apart are one (RoadMesh.wallPlan)
        const along = (i, key) => {
            const own = walled(i, key);
            if (own !== false) return own;
            for (const k of [i - 1, i + 1]) { if (k < 0 || k >= n) continue; const w = walled(k, key); if (w !== false) return w; }
            let back = null, ahead = null;
            for (let k = i - 2; k >= 0 && S[i] - S[k] < V.gapM + 2 * RoadMesh.WALL_GAP_M; k--) { const w = walled(k, key); if (w === null) return null; if (w) { back = k; break; } }
            if (back === null) return false;
            for (let k = i + 2; k < n && S[k] - S[i] < V.gapM + 2 * RoadMesh.WALL_GAP_M; k++) { const w = walled(k, key); if (w === null) return null; if (w) { ahead = k; break; } }
            return ahead !== null && S[ahead - 1] - S[back + 1] < V.gapM;
        };
        const both = i => { const l = along(i, 'l'); if (l === null) return null; if (!l) return false; return along(i, 'r'); };
        const marked = [];
        for (let i = a; i <= b; i++) {
            if (this.viaductDone[i]) continue;
            const q = both(i);
            if (!q) continue;
            // The whole stretch: on from each end while the next row walled on both edges is under gapM away
            let first = i, last = i, open = false;
            for (let k = i + 1; k < n && S[k] - S[last] < V.gapM; k++) { const w = both(k); if (w === null) { open = true; break; } if (w) last = k; }
            for (let k = i - 1; !open && k >= 0 && S[first] - S[k] < V.gapM; k--) { const w = both(k); if (w === null) { open = true; break; } if (w) first = k; }
            if (open) continue;
            const made = this.judgeViaduct(first, last, missing);
            if (made === null) continue;
            for (let k = first; k <= last; k++) this.viaductDone[k] = 1;
            marked.push(...made);
            i = last;
        }
        if (!marked.length) return;
        for (const via of marked) {
            this.viaducts.push(via);
            for (let k = via.from; k <= via.to; k++) {
                const p = points[k];
                if (p.rawBits === undefined) p.rawBits = p.bits;
                p.bits = p.rawBits | WorldRoute.FLAG.bridge;
                p.flags = WorldRoute.flagsOf(p.bits);
                p.viaduct = via;
                if (this.goreRows) this.goreRows.delete(k);
            }
            if (this.goreRows) { this.goreRows.delete(via.from - 1); this.goreRows.delete(via.to + 1); }
        }
        // What was made on these rows before is made again: the other sections' wall plans that read them, the land
        // under them and the sections drawn there
        this.faceStamp++;
        this.sideStamp = (this.sideStamp || 0) + 1;
        for (const via of marked) {
            for (const section of this.streamer.sections) {
                if (section.index === making || S[section.to] < via.s0 - WorldEnvironment.WALL_PLAN_M - 8 || S[section.from] > via.s1 + WorldEnvironment.WALL_PLAN_M + 8) continue;
                this.dropRideWalls(section.index);
            }
            this.dropCuts(via.box);
        }
    }

    // Whether the land asks for a wall under the edge `key` of ride row i (RoadMesh.wallEnd, the plan's own test, on
    // the row as the data gives it): {any, deep} (deep: dropM or more under the edge), or null with something it reads
    // not here (its keys go into `missing`). Kept once known
    viaductWall(i, key, missing, guard = this.carriageways.guard(-1)) {
        const id = key === 'l' ? -1 - i : i;
        if (this.viaductEdge.has(id)) return this.viaductEdge.get(id);
        const points = this.route.points, n = points.length, p = points[i], held = new Set();
        for (const k of this.data.chunksNear(p.x, p.z, 40)) if (!this.data.chunks.has(k)) held.add(`chunk:${k}`);
        const lo = Math.max(0, i - 1), hi = Math.min(n - 1, i + 1);
        const rows = this.rowsOf(lo, hi).map(row => ({ ...row, bits: points[row.i].rawBits ?? row.bits }));
        const side = RoadMesh.vergeSides(rows, null, true)[i - lo];
        const e = RoadMesh.wallEnd(side, key, this.edgeFoot(held), guard);
        if (held.size) { for (const k of held) missing.add(k); return null; }
        const any = !!e && !e.blocked;
        const out = { any, deep: any && side[key][1] - e.y >= RoadMesh.VIADUCT.dropM };
        this.viaductEdge.set(id, out);
        return out;
    }

    // A stretch walled on both edges, rows `lo` to `hi`, judged (RoadMesh.VIADUCT): the viaducts laid out in it ([]
    // for none), or null while something it reads is not here (its keys go into `missing`)
    judgeViaduct(lo, hi, missing) {
        const V = RoadMesh.VIADUCT, points = this.route.points, S = this.route.sArray, n = points.length;
        if (S[hi] - S[lo] < V.minM) return [];
        // Nothing else in it or near it: a structure, a side road's mouth, a stopping place, a roadworks site
        let near0 = lo, near1 = hi;
        while (near0 > 0 && S[lo] - S[near0 - 1] <= V.clearM) near0--;
        while (near1 < n - 1 && S[near1 + 1] - S[hi] <= V.clearM) near1++;
        const styles = this.roadStyles();
        for (let k = near0; k <= near1; k++) {
            const p = points[k];
            if (((p.rawBits ?? p.bits) & 7) || styles[k].mouthL || styles[k].mouthR || p.padN || p.padP || p.viaduct) return [];
        }
        for (const site of (this.roadworks && this.roadworks.sites) || []) if (site.s1 >= S[lo] - V.worksM && site.s0 <= S[hi] + V.worksM) return [];
        // Its arches stand where it bends no sharper than curveMax: the longest such run of it (at a hairpin's apex
        // the walls go on round the bend)
        let first = lo, last = lo;
        for (let k = lo; k < hi; k++) {
            let to = k;
            while (to < hi && Math.abs(this.route.headingChange(S[to], S[to + 1])) / Math.max(1e-6, S[to + 1] - S[to]) <= V.curveMax) to++;
            if (S[to] - S[k] > S[last] - S[first]) { first = k; last = to; }
            k = to;
        }
        // and inside the walls' stretch: the walls of both edges go on into its two ends, its abutments
        // (RoadMesh.wallPlan walls the rows to a viaduct's end)
        first = Math.max(first, lo + 1);
        last = Math.min(last, hi - 1);
        if (last <= first) return [];
        // The ground beside each row: the land groundM out from each face (the nodes' own), and the lower of the
        // two under it, never under another road that passes beneath
        const rows = [];
        const held = new Set();
        for (let k = first; k <= last; k++) {
            const p = points[k], ground = {};
            for (const [key, sign] of [['l', -1], ['r', 1]]) {
                const ox = sign * Math.cos(p.heading), oz = -sign * Math.sin(p.heading), out = p.width / 2 + RoadMesh.VIADUCT_FACE_M;
                let low = Infinity;
                for (const d of V.groundM) {
                    const x = p.x + ox * (out + d), z = p.z + oz * (out + d), m = WorldData.TILE_M;
                    const y = this.ground.tileHeight(x, z, false);
                    if (y === null) { if (this.hasTileData(`${Math.floor(x / m)},${Math.floor(z / m)}`)) held.add(`${Math.floor(x / m)},${Math.floor(z / m)}`); continue; }
                    low = Math.min(low, y);
                }
                ground[key] = low;
            }
            // (nor under another road beside it, out to where the ground is read: that road's edge and the ground it
            // lays under its verge stand on the land as they did)
            let floor = Math.min(ground.l, ground.r);
            const reach = p.width / 2 + RoadMesh.VIADUCT_FACE_M + Math.max(...V.groundM);
            for (const t of [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]) {
                const lat = t * reach, x = p.x + lat * Math.cos(p.heading), z = p.z - lat * Math.sin(p.heading);
                this.carriageways.each(x, z, RoadSurface.VERGE_M, r => { if (r.y < p.y - WorldEnvironment.SIDE_PASS_M) floor = Math.max(floor, r.y - TerrainMesh.SINK_M); });
            }
            rows.push({ i: k, s: S[k], y: p.y, x: p.x, z: p.z, heading: p.heading, width: p.width, ground, floor });
        }
        if (held.size) { for (const k of held) missing.add(k); return null; }
        if (rows.some(row => !Number.isFinite(row.floor))) return [];
        // (the lowest within half a bay: one ground under each arch, not a step at every row where a probe met another
        // road's strip)
        const raw = rows.map(row => row.floor);
        for (const row of rows) {
            row.floor = Math.min(...rows.filter((o, j) => Math.abs(o.s - row.s) <= V.spanM / 2 && Number.isFinite(raw[j])).map(o => raw[rows.indexOf(o)]));
            row.bottom = { l: Math.min(row.floor, row.ground.l) - V.sinkM, r: Math.min(row.floor, row.ground.r) - V.sinkM };
        }
        // Laid out in bays; a bay with no room for an arch, no pier that stands clear or no face that opens ends the
        // viaduct there, and what is left is laid out again
        const made = [];
        let runs = [[first, last]];
        for (let pass = 0; pass < 8 && runs.length; pass++) {
            const next = [];
            for (const [A, B] of runs) {
                const bays = this.layViaduct(rows.slice(A - first, B - first + 1));
                if (!bays) continue;
                if (bays.every(bay => bay.ok)) { made.push(this.viaductOf(rows.slice(A - first, B - first + 1), bays)); continue; }
                const nearest = s => { let best = A; for (let k = A; k <= B; k++) if (Math.abs(S[k] - s) < Math.abs(S[best] - s)) best = k; return best; };
                for (let j = 0; j < bays.length; j++) {
                    if (!bays[j].ok) continue;
                    let to = j;
                    while (to + 1 < bays.length && bays[to + 1].ok) to++;
                    const from = nearest(bays[j].b0), till = nearest(bays[to].b1);
                    if (till > from && (from !== A || till !== B)) next.push([from, till]);
                    j = to;
                }
            }
            runs = next;
        }
        return made;
    }

    // The bays of a viaduct over `rows` (judgeViaduct's, first to last): [{b0, b1, a0, a1, spring, rise, open: {l, r},
    // ok}] on the ride's metres, or null where the rows hold fewer than `minBays`. Each bay is the stretch's length in
    // whole bays (spanMin to spanMax), its arch's opening between the half piers at its ends, semicircular where the
    // ground under it leaves room, else segmental; `ok` where it has an arch, its piers stand clear of every road and
    // its verge, and at least one face opens
    layViaduct(rows) {
        const V = RoadMesh.VIADUCT;
        const s0 = rows[0].s, s1 = rows[rows.length - 1].s, L = s1 - s0;
        let count = Math.max(1, Math.round(L / V.spanM));
        while (count > 1 && L / count < V.spanMin) count--;
        while (L / count > V.spanMax) count++;
        if (count < V.minBays || L / count < V.spanMin - 1e-6) return null;
        const bay = L / count, pier = Math.max(V.pierMinM, bay * V.pierShare);
        // A row's value at metres s, between the rows that hold it
        const at = (s, read) => {
            let k = 0;
            while (k + 2 < rows.length && rows[k + 1].s < s) k++;
            const a = rows[k], b = rows[Math.min(rows.length - 1, k + 1)], t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
            return read(a) + (read(b) - read(a)) * t;
        };
        const over = (from, to, read, pick) => { let v = pick(at(from, read), at(to, read)); for (const row of rows) if (row.s > from && row.s < to) v = pick(v, read(row)); return v; };
        const place = (s, lateral) => { const y = at(s, r => r.y), x = at(s, r => r.x), z = at(s, r => r.z), h = at(s, r => r.heading); return { x: x + lateral * Math.cos(h), z: z - lateral * Math.sin(h), y }; };
        const out = [];
        for (let j = 0; j < count; j++) {
            const b0 = s0 + j * bay, b1 = j === count - 1 ? s1 : b0 + bay, a0 = b0 + pier / 2, a1 = b1 - pier / 2, c = a1 - a0;
            const top = over(b0, b1, r => r.y, Math.min), floor = over(b0, b1, r => r.floor, Math.max);
            // The ground in front of each face along the opening (as the floor reads it): a face opens where it lies
            // openM under the springing. A semicircle where it springs springM over the ground and one face opens;
            // else as high as a face opens, segmental
            const front = { l: over(a0, a1, r => r.ground.l, Math.max), r: over(a0, a1, r => r.ground.r, Math.max) };
            const crown = top - V.crownM, low = floor + V.springM;
            let spring = crown - c / 2;
            if (spring < low || Math.min(front.l, front.r) > spring - V.openM) spring = Math.max(low, Math.min(front.l, front.r) + V.openM);
            const rise = Math.min(c / 2, crown - spring) >= c * V.riseMin ? Math.min(c / 2, crown - spring) : 0;
            // (`why` names what a bay lacks: room for an arch, headroom over a road, a pier clear of every road, an opening)
            const why = rise > 0 ? [] : ['room'];
            const half = at((b0 + b1) / 2, r => r.width) / 2 + RoadMesh.VIADUCT_FACE_M;
            // Clear of a road under it by headroomM
            for (const s of [a0, (a0 + a1) / 2, a1]) for (const t of [-1, -0.5, 0, 0.5, 1]) {
                const p = place(s, t * half);
                this.carriageways.each(p.x, p.z, 0, r => { if (r.depth >= 0 && r.y < p.y - WorldEnvironment.SIDE_PASS_M && spring < r.y + V.headroomM && !why.includes('headroom')) why.push('headroom'); });
            }
            // Its piers in no road and no road's verge
            const margin = RoadSurface.VERGE_M + RoadMesh.PIER_CLEAR_M;
            for (const [edge, inner] of [[b0, j > 0], [b1, j < count - 1]]) {
                if (!inner) continue;
                for (const s of [edge - pier / 2, edge + pier / 2]) for (const t of [-1, 0, 1]) {
                    const p = place(s, t * half);
                    if (this.carriageways.standsIn(p.x, p.z, at(s, r => r.floor) - V.sinkM, spring, null, margin) !== null && !why.includes('pier')) why.push('pier');
                }
            }
            const open = { l: front.l <= spring - V.openM + 1e-9, r: front.r <= spring - V.openM + 1e-9 };
            if (!open.l && !open.r) why.push('opening');
            const ok = !why.length;
            out.push({ b0, b1, a0, a1, spring, rise: ok ? rise : 0, open, ok, why });
        }
        return out;
    }

    // A viaduct over `rows` with its `bays` (layViaduct): {from, to, s0, s1, bays, rows, box, pits, lines}. Its land
    // is cut along each face's line as the wall's was (`lines`, RoadMesh.wallRuns' shape, on the edge points the
    // walls' runs end on, so the walls' runs before and after it go on as one line): the land in front of it is
    // levelled as it was in front of the walls. Within those lines (CUT_BACK_M behind the line under an arch's
    // opening; cutBackM behind a blind face, between its stone and the stone of its back, RoadMesh.viaduct) the land is
    // held to the ground (`pits`, TerrainMesh.pitCuts), and cutBackM short of its first arch's side and its last's
    viaductOf(rows, bays) {
        const V = RoadMesh.VIADUCT, last = this.route.points.length - 1;
        const from = rows[0].i, to = rows[rows.length - 1].i;
        // (the edge points as the ride's wall plan reads them, with a row either side for the bend)
        const before = Math.max(0, from - 1), sides = RoadMesh.vergeSides(this.rowsOf(before, Math.min(last, to + 1)), null, true).slice(from - before, from - before + rows.length);
        const lines = ['l', 'r'].map(key => ({ key, owner: -1, viaduct: true, points: sides.map(side => side[key].slice()), out: sides.map(side => RoadMesh.outward(side)[key]) }));
        const open = (row, key) => bays.some(bay => bay.open[key] && row.s >= bay.b0 - 1e-6 && row.s <= bay.b1 + 1e-6);
        // A pit's corner at row k on edge `key`, `along` metres on along the road
        const corner = (k, key, along) => {
            const p = sides[k][key], o = RoadMesh.outward(sides[k])[key], h = rows[k].heading;
            // (under an opening on the faces' own line: CUT_BACK_M behind it a strip of land the face no longer hides
            // stood in the arch's mouth, its step a dark wedge under the arch)
            const out = open(rows[k], key) ? 0 : RoadMesh.STONE_PROUD_M - V.cutBackM;
            return [p[0] + o[0] * out + along * Math.sin(h), p[2] + o[1] * out + along * Math.cos(h)];
        };
        const end = Math.max(V.cutBackM, (bays[0].a0 - bays[0].b0) - V.cutBackM), tail = Math.max(V.cutBackM, (bays[bays.length - 1].b1 - bays[bays.length - 1].a1) - V.cutBackM);
        const quads = [];
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        // (the rows the pit runs between: its ends lie on the segments that hold them)
        let first = 0, final = rows.length - 1;
        while (first + 1 < final && rows[first + 1].s <= rows[0].s + end) first++;
        while (final - 1 > first && rows[final - 1].s >= rows[rows.length - 1].s - tail) final--;
        for (let k = first; k < final; k++) {
            const inA = k === first ? rows[0].s + end - rows[k].s : 0, inB = k + 1 === final ? rows[rows.length - 1].s - tail - rows[k + 1].s : 0;
            const c = [corner(k, 'l', inA), corner(k + 1, 'l', inB), corner(k + 1, 'r', inB), corner(k, 'r', inA)];
            quads.push({ c, f: [rows[k].floor, rows[k + 1].floor], outer: [true, k + 1 === final, true, k === first] });
            for (const [x, z] of c) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
        }
        const box = [x0 - 2, z0 - 2, x1 + 2, z1 + 2];
        return { from, to, s0: rows[0].s, s1: rows[rows.length - 1].s, bays, rows: rows.map(row => ({ s: row.s, floor: row.floor, bottom: row.bottom })), box, pits: { quads, box }, lines };
    }

    // The pits of the viaducts near a tile (TerrainMesh.pitCuts)
    pitsNear(tile) {
        const m = WorldData.TILE_M;
        const x0 = tile.tx * m, z0 = tile.tz * m;
        const pits = (this.viaducts || []).filter(via => via.box[2] >= x0 && via.box[0] <= x0 + m && via.box[3] >= z0 && via.box[1] <= z0 + m).map(via => via.pits);
        // (and the railways' beds where unmovable land stands over them: RailWorld, WorldRail.pitsNear)
        const all = this.dams ? pits.concat(this.dams.pitsNear(tile)) : pits;
        // (and the stops' areas: the land under each held under its paving, StopArea.pits)
        for (const area of this.stopAreas || []) {
            const b = area.box;
            if (b[2] + 4 < x0 || b[0] - 4 > x0 + m || b[3] + 4 < z0 || b[1] - 4 > z0 + m) continue;
            all.push(area.pits());
        }
        // (and the ways to the houses where a railway's bed holds the land over them: WorldAccess.pitsNear)
        if (this.access) all.push(...this.access.access.pitsNear(tile));
        return this.rail ? all.concat(this.rail.rail.pitsNear(tile)) : all;
    }

    // The highest road surface whose carriageway or verge holds (x, z), or null: a dam's crest stands under it (`only`:
    // 'ride' the ride's alone, 'side' the side roads' alone)
    damRoadAt(x, z, only = null) {
        // (the side roads' carriageways are indexed as their chunks arrive: read before, the crest saw the ride alone,
        // and at Räterichsboden it sank to the ride along its foot while the road on it stood on a deck over it)
        this.carriageways.sync();
        let y = null;
        this.carriageways.each(x, z, RoadSurface.VERGE_M, r => { if ((!only || (only === 'ride') === (r.road === -1)) && r.depth >= -RoadSurface.VERGE_M && (y === null || r.y > y)) y = r.y; });
        return y;
    }

    // The faces of a viaduct for the chase camera (cameraFaces) over ride rows i to i + 1: each side's face from its
    // parapet's top down to the ground, over its arches too (as the walls it replaces were: a boom that ran under an
    // arch and met the pier beside it was drawn in all at once), and each arch's two sides across under it
    viaductFaces(via, i, face) {
        const V = RoadMesh.VIADUCT, points = this.route.points, S = this.route.sArray;
        const rows = [points[i], points[i + 1]].map(p => ({ x: p.x, y: p.y, z: p.z, heading: p.heading, width: p.width, s: p.s }));
        const sa = S[i], sb = S[i + 1];
        const bottom = (s, key) => {
            let k = 0;
            while (k + 2 < via.rows.length && via.rows[k + 1].s < s) k++;
            const a = via.rows[k], b = via.rows[Math.min(via.rows.length - 1, k + 1)], t = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 0;
            return a.bottom[key] + (b.bottom[key] - a.bottom[key]) * t;
        };
        const fa = {}, fb = {};
        for (const [key, sign] of [['l', -1], ['r', 1]]) {
            RoadMesh.viaductFace(rows, sa, sign, fa);
            RoadMesh.viaductFace(rows, sb, sign, fb);
            // (a road stands on it, as on the walls it replaces: WorldCamera.wallShare keeps a boom met from outside off
            // a deck that is a road overhead)
            face(fa.x, fa.z, fb.x, fb.z, fa.y + V.parapetH, fb.y + V.parapetH, bottom(sa, key), bottom(sb, key), fa.ox, fa.oz, 1);
        }
        for (const bay of via.bays) {
            if (!(bay.rise > 0)) continue;
            for (const [s, way] of [[bay.a0, 1], [bay.a1, -1]]) {
                if (s < sa || s >= sb) continue;
                RoadMesh.viaductFace(rows, s, -1, fa);
                RoadMesh.viaductFace(rows, s, 1, fb);
                const low = Math.min(bottom(s, 'l'), bottom(s, 'r'));
                // (facing into the opening: along the road, away from the pier)
                face(fa.x, fa.z, fb.x, fb.z, bay.spring, bay.spring, low, low, way * -fa.oz, way * fa.ox, 0);
            }
        }
    }

    // The share of the fill's fall that a wall's face holds past its end (RoadMesh.edgeWorks `taper`), `t` of the way
    // from row `index` to the next on the right (sign > 0) or the left: 1 at a wall's end, 0 from TAPER_M past it.
    // Read from the same plan the stone is drawn from, so the physics ground beside the road is the drawn slope
    taperAt(index, sign, t = 0) {
        if (this.walledAt(index, sign) !== false) return 0;
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        // As RoadMesh.edgeWorks laid it at full detail (`drawn`): the share at its samples along the segment, or none.
        // Read from the plan's `past` alone, the physics stood on a coping past a wall's end where the drawing laid none
        // (a side road's mouth at leg 5's s 37 555, the ground 0.5 m over the verge drawn there)
        const drawn = walls.plan.drawn && walls.plan.drawn[sign > 0 ? 'r' : 'l'][index - walls.plan.base];
        if (drawn !== undefined) {
            if (drawn === null) return 0;
            const at = RoadMesh.TAPER_SAMPLES, u = Math.max(0, Math.min(1, t || 0));
            let j = 0;
            while (j + 2 < at.length && u > at[j + 1]) j++;
            const f = (u - at[j]) / (at[j + 1] - at[j]);
            return drawn[j] + (drawn[j + 1] - drawn[j]) * f;
        }
        const past = walls.plan.past && walls.plan.past[sign > 0 ? 'r' : 'l'];
        const a = past && past[index - walls.plan.base], b = past && past[index + 1 - walls.plan.base];
        if (!a || !b) return 0;
        const share = p => Math.max(0, 1 - Math.min(p[0], p[1]) / RoadMesh.TAPER_M);
        const u = Math.max(0, Math.min(1, t || 0));
        return share(a) + (share(b) - share(a)) * u;
    }

    // Whether RoadMesh.edgeWorks laid a slope (an apron) on the ride's segment from row `index` to the next, on the right
    // (sign > 0) or the left, at full detail (`plan.kind`); undefined where no full-detail build has drawn it

    // The coping RoadMesh.edgeWorks laid on the ride's segment from row `index` to the next, on the right (sign > 0) or
    // the left, at full detail (`plan.band`): [face, inner edge] reaches from the centre line at each of its two rows,
    // null where it laid none, undefined where no full-detail build has drawn the segment
    slopeAt(index, sign) {
        if (!this.streamer || !this.rowSection) return undefined;
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        const kind = walls.plan.kind && walls.plan.kind[sign > 0 ? 'r' : 'l'][index - walls.plan.base];
        return kind === undefined ? undefined : kind === 'apron';
    }

    copingAt(index, sign) {
        if (!this.streamer || !this.rowSection) return undefined;
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        const band = walls.plan.band && walls.plan.band[sign > 0 ? 'r' : 'l'][index - walls.plan.base];
        return band;
    }

    // Whether RoadMesh.edgeWorks laid the stone a wall goes on as past its end `t` of the way from row `index` to the next,
    // at full detail (`plan.stone`, a strip at a time); undefined where no full-detail build has drawn a slope there.
    // Judged from the physics' own land, the coping was solid for a metre and a half past its drawn end
    stoneAt(index, sign, t = 0) {
        if (!this.streamer || !this.rowSection) return undefined;
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        const strips = walls.plan.stone && walls.plan.stone[sign > 0 ? 'r' : 'l'][index - walls.plan.base];
        return strips && strips.length ? strips[Math.min(strips.length - 1, Math.floor(Math.max(0, Math.min(1, t || 0)) * strips.length))] : undefined;
    }

    // Whether the wall past a wall's end goes on from row `index` to the next, on the right (sign > 0) or the left, to the
    // next wall of that edge however little it holds there (RoadMesh.edgeWorks `bridged`: the two walls' faces past
    // their ends would end under WALL_GAP_M apart)
    bridgedAt(index, sign) {
        if (this.walledAt(index, sign) !== false) return false;
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        const past = walls.plan.past && walls.plan.past[sign > 0 ? 'r' : 'l'];
        const a = past && past[index - walls.plan.base], b = past && past[index + 1 - walls.plan.base];
        if (!a || !b || !Number.isFinite(a[0]) || !Number.isFinite(b[1])) return false;
        const p = this.route.points[index], q = this.route.points[index + 1];
        return a[0] + Math.hypot(q.x - p.x, q.z - p.z) + b[1] < 2 * RoadMesh.TAPER_M + RoadMesh.WALL_GAP_M;
    }

    // The retaining wall under the ride's edge from row `index` to the next, on the right (sign > 0) or the left, from
    // the plan the stone is drawn from: {a, b, oa, ob, railed, heights}, its top line's two ends (the road's edge),
    // the way it faces at each, whether it carries a parapet (RoadMesh.railed, the drawn rule) and how far its face
    // drops at each end; null where no wall stands. What may stand on its top reads this (Scenery.wallRuns)
    wallTop(index, sign) {
        if (!this.walledAt(index, sign)) return null;
        const points = this.route.points;
        if (index < 0 || index + 1 >= points.length) return null;
        const walls = this.rideWalls(this.rowSection[index]), key = sign > 0 ? 'r' : 'l';
        const k = index - walls.plan.base, fa = walls.plan.end[key][k] || null, fb = walls.plan.end[key][k + 1] || null;
        if (!fa && !fb) return null;
        const sides = RoadMesh.vergeSides(this.rowsOf(index, index + 1), null, true);
        const pa = fa ? fa.at : sides[0][key], pb = fb ? fb.at : sides[1][key];
        const o = (fa || fb).out;
        // (as RoadMesh.edgeWorks reads it: the foot of each end or the run's, and the land drawn in front)
        const foot = this.wallFoot || (this.wallFoot = this.edgeFoot());
        const reach = p => (foot.under ? foot.under(p[0], p[1], p[2], o[0], o[1]) : Infinity);
        const low = Math.min(...[fa, fb].filter(Boolean).map(f => f.y)), between = reach([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2]);
        const da = RoadMesh.wallDepth(fa, pa, low, reach(pa), between), db = RoadMesh.wallDepth(fb, pb, low, reach(pb), between);
        const abuts = (points[index].bits | points[index + 1].bits) & 7;
        return { a: pa, b: pb, oa: RoadMesh.outward(sides[0])[key], ob: RoadMesh.outward(sides[1])[key], abuts: !!abuts, railed: !!abuts || RoadMesh.railed(pa, pb, da, db), heights: [pa[1] - da, pb[1] - db] };
    }

    // An answer about the ride's edge at a row, on one side, kept in `name` until what it was read from changes: the wall
    // plans and the drawn sections of its own rows `a` to `b` and the rows next to them, and the side roads. `make` gives
    // {value, a, b}, for all of those rows. (Every answer was let go of when any section of the window was built, however
    // far off: the camera then read whole walls again, up to 10 ms of a frame)
    wallKept(name, index, sign, make) {
        const held = this[name] || (this[name] = new Map()), key = sign * (index + 1), was = held.get(key);
        if (was && was.stamp === this.faceStamp && was.sides === this.sideStamp) return was.value;
        const last = this.rowSection.length - 1, row = i => this.rowSection[Math.max(0, Math.min(last, i))];
        // (what was read is kept as a number for each plan and mesh: the things themselves held every road chunk of the
        // ride in memory after it was let go)
        const ids = this.keptIds || (this.keptIds = new WeakMap());
        const idOf = thing => { if (!thing) return 0; if (!ids.has(thing)) ids.set(thing, this.keptNext = (this.keptNext || 0) + 1); return ids.get(thing); };
        if (was && was.sides === this.sideStamp && was.read.every(([k, plan, mesh]) => idOf(this.rideWallCache.get(k)) === plan && idOf(this.roadMeshes.get(k)) === mesh)) {
            was.stamp = this.faceStamp;
            return was.value;
        }
        const { value, a, b } = make(), read = [];
        for (let k = row(a - 1); k <= row(b + 1); k++) read.push([k, idOf(this.rideWallCache.get(k)), idOf(this.roadMeshes.get(k))]);
        // (the plans read for it may have moved the stamp: the answer holds for the wall as it is now)
        const now = { value, read, stamp: this.faceStamp, sides: this.sideStamp };
        for (let i = a; i <= b; i++) held.set(sign * (i + 1), now);
        return value;
    }

    // Whether the retaining wall under the ride's edge from row `index` to the next, on the right (sign > 0) or the
    // left, carries a row of marker stones in place of its parapet: a low wall the stones' rule chooses whole
    // (Scenery.wallRuns, wallUsed). One answer for the stone drawn (RoadMesh.edgeWorks), the stones (Scenery.stoneSites),
    // the physics (WorldGround.zoneAt) and the camera (cameraFaces). Kept for every row of the wall (wallKept)
    wallStoned(index, sign) {
        if (!this.scenery || !this.walledAt(index, sign)) return false;
        // (or a wall of its own stands along its top: RimWorks.rubble)
        if (typeof RimWorks !== 'undefined' && RimWorks.guards(this.stopAreas, this.route.points[index].s, sign)) return true;
        return this.wallKept('stonedRows', index, sign, () => {
            const span = this.scenery.wallSpan(index, sign), run = span ? this.scenery.wallRow(span) : null;
            return { value: !!run && Scenery.wallUsed(run.start, sign), a: span ? span.a : index, b: span ? span.b : index };
        });
    }

    // Whether the whole retaining wall under the ride's edge that stands from row `index` to the next, on the right
    // (sign > 0) or the left, carries a parapet: one segment of it that drops PARAPET_DROP_M or more (RoadMesh.railed)
    // gives the whole wall one, to its ends, and a wall whose marker stones take the
    // parapet's place (wallStoned) has none. A parapet that stopped where the wall's drop fell under PARAPET_DROP_M left
    // the wall's last metres a bare coping. One answer for every row of the wall (RoadMesh.edgeWorks, the physics and
    // the camera read it), kept (wallKept)
    wallRailed(index, sign) {
        if (!this.walledAt(index, sign)) return false;
        if (typeof RimWorks !== 'undefined' && RimWorks.guards(this.stopAreas, this.route.points[index].s, sign)) return false;
        return this.wallKept('railedRows', index, sign, () => {
            const last = this.route.points.length - 2;
            let a = index, b = index;
            while (a > 0 && this.walledAt(a - 1, sign)) a--;
            while (b < last && this.walledAt(b + 1, sign)) b++;
            let railed = false;
            if (!this.wallStoned(index, sign)) for (let i = a; i <= b && !railed; i++) { const top = this.wallTop(i, sign); railed = !!top && Math.max(...top.heights) >= RoadMesh.PARAPET_DROP_M; }
            return { value: railed, a, b };
        });
    }

    // Whether the wall that a stretch past a wall's end goes on from carries a parapet (wallRailed): the nearest walled
    // segment that ends at or before row `index` (way < 0) or starts at or after it (way > 0), on the right (sign > 0)
    // or the left. The stretch is TAPER_M along the edge at most, but on the inside of a hairpin a metre of the edge is
    // several of the ride's: read RAILED_PAST_M of the ride's metres (a far ribbon's parapet past a wall's end on the
    // inside of a hairpin found no wall within 24 m and stopped 1.5 m short of its stone)
    railedPast(index, sign, way) {
        const S = this.route.sArray, last = this.route.points.length - 2, reach = WorldEnvironment.RAILED_PAST_M;
        const step = way < 0 ? -1 : 1;
        for (let j = way < 0 ? index - 1 : index; j >= 0 && j <= last && (way < 0 ? S[index] - S[j + 1] : S[j] - S[index]) <= reach; j += step) {
            if (this.walledAt(j, sign)) return this.wallRailed(j, sign);
        }
        return false;
    }

    // Whether the physics and the camera count a parapet over the ride's edge from row `index` to the next, `t` of the
    // way along (null: anywhere on the segment), on the right (sign > 0) or the left, as RoadMesh.edgeWorks draws it:
    // on a wall that carries one (wallRailed), and past a wall's end on the face the wall goes on as (taperAt): a
    // parapet runs its wall's whole length. None on a wall's segment that meets a structure, nor on a structure's own
    // rows (the structure's own parapet is there)
    parapetAt(index, sign, t = null) {
        const walled = this.walledAt(index, sign);
        if (walled === undefined || index < 0 || index + 1 >= this.route.points.length) return false;
        const points = this.route.points;
        // (a structure's row that the structure goes on from, away from the wall: RoadMesh.edgeWorks `abutsAt`)
        const built = j => j < 0 || j >= points.length || !!(points[j].bits & 7);
        if (walled) return !((points[index].bits & 7 && built(index - 1)) || (points[index + 1].bits & 7 && built(index + 2))) && this.wallRailed(index, sign);
        if ((points[index].bits | points[index + 1].bits) & 7) return false;
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        const past = walls.plan.past && walls.plan.past[sign > 0 ? 'r' : 'l'];
        const a = past && past[index - walls.plan.base], b = past && past[index + 1 - walls.plan.base];
        if (!a || !b) return false;
        if (this.bridgedAt(index, sign)) return this.railedPast(index, sign, -1) || this.railedPast(index + 1, sign, 1);
        // As RoadMesh.edgeWorks lays it (`at`, `part`, `held`): the face holds `part` of the fill's fall from each wall
        // (way 0 behind, way 1 ahead), the fall read from the edge point to the slope's foot (`edgeFoot`) at each row,
        // and the stone is laid in strips of APRON_STRIP_M, each whole where it holds 0.1 m at either of its ends; the
        // parapet stands on a strip where the wall it goes on from has one. Read from the physics' own land at the
        // edge, a parapet stood on the verge with nothing drawn there (world-fairness), and one read a segment late let
        // a bike sliding across a row go 0.7 m into the parapet drawn there (world-rider-fall)
        const ends = this.taperEnds(index, sign);
        if (!ends) return false;
        const part = (way, u) => (Number.isFinite(a[way]) && Number.isFinite(b[way]) ? Math.max(0, 1 - (a[way] + (b[way] - a[way]) * u) / RoadMesh.TAPER_M) : 0);
        const held = u => Math.max(part(0, u), part(1, u)) * (ends.fall[0] + (ends.fall[1] - ends.fall[0]) * u) >= 0.1;
        const railed = [null, null];
        const railOn = u => (part(0, u) > 0 && (railed[0] ?? (railed[0] = this.railedPast(index, sign, -1)))) || (part(1, u) > 0 && (railed[1] ?? (railed[1] = this.railedPast(index + 1, sign, 1))));
        const strips = Math.max(1, Math.ceil(ends.length / RoadMesh.APRON_STRIP_M));
        const strip = k => { const t0 = k / strips, t1 = (k + 1) / strips; return (held(t0) || held(t1)) && (railOn(t0) || railOn(t1)); };
        if (t !== null) return strip(Math.min(strips - 1, Math.floor(Math.max(0, Math.min(1, t)) * strips)));
        for (let k = 0; k < strips; k++) if (strip(k)) return true;
        return false;
    }

    // The ride's edge from row `index` to the next on the right (sign > 0) or the left as RoadMesh.edgeWorks lays a
    // slope there: {length, fall}, the edge's length and the fall from the edge to the slope's foot at each row
    // (`edgeFoot`, as `at` reads `fA`), or null where no slope is laid. Kept (wallKept)
    taperEnds(index, sign) {
        return this.wallKept('taperHeld', index, sign, () => {
            const key = sign > 0 ? 'r' : 'l';
            const sides = RoadMesh.vergeSides(this.rowsOf(index, index + 1), null, true);
            const foot = this.wallFoot || (this.wallFoot = this.edgeFoot());
            const fall = side => {
                const p = side[key], o = RoadMesh.outward(side)[key];
                const f = foot(p[0], p[1], p[2], o[0], o[1], false, !!side.fill);
                if (!f) return 0;
                const y = Number.isFinite(f.y) ? Math.max(p[1] - RoadMesh.DROP_MAX_M, Math.min(p[1] - 0.05, f.y)) : p[1] - RoadMesh.DECK_M;
                return p[1] - Math.min(y, p[1] - RoadMesh.APRON_UNDER_M);
            };
            const a = sides[0][key], b = sides[1][key];
            const out = { length: Math.hypot(b[0] - a[0], b[2] - a[2]), fall: [fall(sides[0]), fall(sides[1])] };
            return { value: out, a: index, b: index };
        });
    }

    // Whether a retaining wall's run (RoadMesh.wallRuns) carries a parapet on its segment k: the ride's as parapetAt
    // reads its rows, a side road's as its edge works drew it (`rail`)
    runParapet(run, k) {
        if (run.owner === -1 && run.rows) return this.parapetAt(run.rows[k], run.key === 'r' ? 1 : -1);
        return !!(run.rail && run.rail[k]);
    }

    // Whether the ride's edge from row `index` to the next, on the right (sign > 0) or the left, stands on a retaining wall
    walledAt(index, sign) {
        if (!this.streamer) return undefined;
        if (!this.rowSection) {
            this.rowSection = new Int32Array(this.route.points.length);
            for (const section of this.streamer.sections) for (let i = section.from; i <= section.to; i++) this.rowSection[i] = section.index;
        }
        const walls = this.rideWalls(this.rowSection[Math.max(0, Math.min(this.rowSection.length - 1, index))]);
        // The segment from row `index` on (what a located point's index names), as the wall is drawn: a walled row
        // beside a segment with no wall (a mouth, a bridge's end) is no wall there
        return !!walls.plan.seg[sign > 0 ? 'r' : 'l'][index - walls.plan.base];
    }

    // The ride's middle line near the camera where a tunnel or a gallery is over it, for the wet road's mirror
    // (Graphics.setDry): up to `most` points [x, y, z, metres in from the portal], DRY_STEP_M apart, and the road's half width
    static get DRY_STEP_M() { return 6; }
    dryLine(x, z, most, out = { points: [], half: 4 }) {
        const route = this.route, inM = this.tubeInfo().inM, along = route.sArray;
        const at = this.dryAt = route.project(x, z, this.dryAt || null, {});
        out.points.length = 0;
        if (!(at.index >= 0) || at.distance > WorldEnvironment.DRY_STEP_M * most) return out;
        const reach = WorldEnvironment.DRY_STEP_M * most * 0.8;
        let i = at.index, last = -Infinity;
        while (i > 0 && at.s - along[i] < reach / 4) i--;
        for (; i < route.points.length && along[i] < at.s + reach && out.points.length < most; i++) {
            // (one row before the portal and one after: the line starts outside)
            if (inM[i] < -WorldEnvironment.DRY_STEP_M * 2 || along[i] - last < WorldEnvironment.DRY_STEP_M) continue;
            const p = route.points[i];
            out.points.push([p.x, p.y, p.z, inM[i]]);
            out.half = p.width / 2;
            last = along[i];
        }
        return out;
    }

    // The ride's tunnels and galleries (TubeLining), once: metres in from the nearest portal at each row (negative
    // outside, to 60 m out); the most of the tube's light at each row (`cap`: 1 in a tunnel, galleryShare in a gallery,
    // eased over 12 m either side of a change); and the runs of one kind, a tube that is a gallery and then a tunnel
    // being two. The mountain side of a run is the one where the far land 40 m out stands higher over it: a tunnel
    // shows its rock there, a gallery its rock or shotcrete there and its openings on the other side. `tube` is the
    // whole tube's metres along, for its fans and niches
    // The rows of the tunnels through bare rock, for what grows on the hill over them (RockMouth.over)
    rawRows() {
        if (this.rawKept) return this.rawKept;
        const { runs } = this.tubeInfo(), points = this.route.points, out = [];
        for (const run of runs) if (run.style && run.style.raw) for (let i = this.route.indexAt(run.s0); i < points.length && points[i].s <= run.s1 + 0.01; i++) {
            const p = points[i];
            if (p.s >= run.s0 - 0.01) out.push({ x: p.x, y: p.y, z: p.z, heading: p.heading, half: p.width / 2 + RoadMesh.TUBE_WALL_M });
        }
        return (this.rawKept = out);
    }

    tubeInfo() {
        if (this.tubes) return this.tubes;
        const points = this.route.points, along = this.route.sArray;
        const inM = TubeLining.depths(points, along);
        const run = new Int32Array(points.length).fill(-1);
        const runs = [];
        const gallery = i => (points[i].bits & 5) === 4;
        for (const [from, to] of RoadMesh.runs(points, 1 | 4)) {
            const tube = [along[from], along[to]];
            // (one style for the whole tube, StructureStyles.tube: a tube with a gallery in it keeps the box)
            let mixed = false;
            for (let i = from; i <= to; i++) mixed = mixed || gallery(i);
            const bare = mixed || this.route.way ? null : StructureStyles.raw({ x: Math.round(tube[0]), length: tube[1] - tube[0], y: points[from].y });
            const style = bare || StructureStyles.tube({ x: Math.round(tube[0]), z: 0, gallery: mixed });
            let a = from;
            for (let i = from; i <= to; i++) {
                if (i < to && gallery(i + 1) === gallery(a)) continue;
                let lean = 0;
                for (let j = a; j <= i; j++) {
                    const p = points[j], c = Math.cos(p.heading), sn = Math.sin(p.heading);
                    const right = this.data.farHeight(p.x + 40 * c, p.z - 40 * sn), left = this.data.farHeight(p.x - 40 * c, p.z + 40 * sn);
                    if (Number.isFinite(right) && Number.isFinite(left)) lean += right - left;
                }
                const g = gallery(a), rock = lean >= 0 ? 1 : -1;
                for (let j = a; j <= i; j++) run[j] = runs.length;
                // (its lamps by TubeLining.lit: a gallery has none, nor a short tunnel or one whose exit is seen from its
                // entrance; its length to the next run's first row, where a gallery and a tunnel meet)
                const length = along[Math.min(i + 1, to)] - along[a];
                const sight = TubeLining.sight(points.slice(a, i + 1), points[a].width / 2 + RoadMesh.TUBE_WALL_M);
                const lit = TubeLining.lit({ gallery: g, length, sight });
                // (a gallery's mountain side is rock or sprayed concrete, by the run)
                runs.push({ s0: along[a], s1: along[i], tube, gallery: g, rock, open: g ? -rock : 0, shotcrete: g && LandShade.hash(a, i, 7) > 0.5, style, profile: style.profile, length, sight, lit });
                a = i + 1;
            }
        }
        const T = TubeLining.TUBE;
        // (an unlit tunnel keeps a little of the day deep inside: TubeLining.LIGHTING.dark)
        const raw = points.map((p, i) => (run[i] < 0 ? 1 : runs[run[i]].gallery ? T.galleryShare : runs[run[i]].lit ? 1 : TubeLining.LIGHTING.dark));
        const lamps = new Float32Array(points.length);
        for (let i = 0; i < points.length; i++) lamps[i] = run[i] >= 0 && runs[run[i]].lit ? 1 : 0;
        const cap = new Float32Array(points.length);
        for (let i = 0; i < points.length; i++) {
            let sum = 0, weight = 0;
            for (let j = i; j >= 0 && along[i] - along[j] <= 12; j--) { sum += raw[j]; weight++; }
            for (let j = i + 1; j < points.length && along[j] - along[i] <= 12; j++) { sum += raw[j]; weight++; }
            cap[i] = sum / weight;
        }
        // (and a tunnel a gallery opens into has that gallery's day at their joint, gone jointM in: the light ended there at a
        // hard line across the road and the walls)
        const J = TubeLining.LIGHTING;
        for (const step of [1, -1]) {
            let from = null;
            for (let i = step > 0 ? 0 : points.length - 1; i >= 0 && i < points.length; i += step) {
                const one = run[i] < 0 ? null : runs[run[i]];
                if (!one) from = null;
                else if (one.gallery) from = along[i];
                else if (from !== null) {
                    const t = Math.min(1, Math.abs(along[i] - from) / J.jointM);
                    cap[i] = Math.min(cap[i], J.joint + (raw[i] - J.joint) * t * t * (3 - 2 * t));
                }
            }
        }
        // (and the other way, a lit tunnel's lamps light the gallery's end: they began at a hard line across the joint)
        for (const step of [1, -1]) {
            let from = null;
            for (let i = step > 0 ? 0 : points.length - 1; i >= 0 && i < points.length; i += step) {
                const one = run[i] < 0 ? null : runs[run[i]];
                if (!one) from = null;
                else if (one.lit) from = along[i];
                else if (from !== null && one.gallery) {
                    const t = Math.max(0, 1 - Math.abs(along[i] - from) / J.lampsOutM);
                    lamps[i] = Math.max(lamps[i], t * t * (3 - 2 * t));
                }
            }
        }
        this.tubes = { inM, cap, run, runs, lamps };
        return this.tubes;
    }

    // The rows with their tube's depth, light and run (RoadMesh.tunnel, RoadMesh.nearRibbon's light), near a tube only
    tubeRows(rows) {
        const info = this.tubeInfo();
        return rows.map(row => {
            const k = row.i;
            if (!(info.inM[k] > -60)) return row;
            return { ...row, tubeIn: info.inM[k], tubeCap: info.cap[k], tubeLamps: info.lamps[k], tubeRun: info.run[k] >= 0 ? info.runs[info.run[k]] : null };
        });
    }

    // The tube's light share at s along the ride (TubeLining.share), for the eye's adaptation (Game.updateTubeAdaptation)
    tubeShareAt(s) {
        const info = this.tubeInfo(), route = this.route;
        const k = Math.max(0, Math.min(route.points.length - 2, Math.floor(route.toUnits(s))));
        const s0 = route.sArray[k], s1 = route.sArray[k + 1];
        const t = s1 > s0 ? Math.min(1, Math.max(0, (s - s0) / (s1 - s0))) : 0;
        return TubeLining.share(info.inM[k] + (info.inM[k + 1] - info.inM[k]) * t, info.cap[k] + (info.cap[k + 1] - info.cap[k]) * t);
    }

    buildRoad(section, lod) {
        return WorldStreamer.drain(this.buildRoadSteps(section, lod));
    }

    // The same in steps: the rows' gores, the wall plan and the edge works a row at a time (RoadMesh.sectionSteps).
    // The old section stays drawn until the new one replaces it
    *buildRoadSteps(section, lod) {
        // (the broken rock's pictures with the leg's first road, not with the first tunnel that is built: there the mouth
        // stood plain grey until they had come)
        if (!this.rockAsked && typeof RockMouth !== 'undefined') { this.rockAsked = true; if (this.rawRows().length) RockMouth.loadScan(); }
        // Edge works built before a tile under them arrived are built again when it does (buildTile)
        const missing = new Set();
        // A row of each neighbour either side: read for the bend and the runs, drawn by the neighbour (RoadMesh.section)
        const last = this.route.points.length - 1;
        const from = Math.max(0, section.from - 1), to = Math.min(last, section.to + 1);
        // (what a whole build read after it let the old section go: the caches kept by faceStamp start again)
        if (this.roadMeshes.has(section.index)) this.faceStamp++;
        yield* this.goreRowsSteps(from, to);
        yield* this.wallPlansNear(section.bbox);
        yield* this.cutsNear(section.bbox);
        // (again: a viaduct's survey in a plan made just now lets go of the rows next to it, surveyViaducts)
        yield* this.goreRowsKept(from, to);
        const rows = this.tubeRows(this.rowsOf(from, to));
        const foot = this.edgeFoot(missing, { far: lod > 0 });
        yield;
        const plan = (yield* this.rideWallsSteps(section.index)).plan;
        // (the land its tubes' portals and footings read: a tile the data has and that is not here yet is waited on, so
        // the section is built again when it comes. Read as no land, a portal built first had no headwall, and the
        // land drawn after stood over its roof unfronted: 101 places on the three legs of worlds/susten)
        const groundAt = (x, z) => {
            const y = this.ground.tileHeight(x, z);
            if (y === null) {
                const key = `${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`;
                if (this.hasTileData(key)) missing.add(key);
            }
            return y ?? undefined;
        };
        const group = yield* RoadMesh.sectionSteps(rows, lod, { groundAt, roof: WorldRoute.ROOF_M, foot, roads: this.carriageways, head: section.from - from, tail: to - section.to, plan });
        this.disposeRoad(section);
        // Its works keep out of the side roads' carriageways (Carriageways): built before a side road's chunk is here,
        // it is built again when that chunk is (buildSide)
        if (section.bbox && this.data.manifest && this.data.manifest.chunks) {
            const [x0, z0, x1, z1] = section.bbox;
            for (const k of this.data.chunksNear((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + 20)) if (!this.data.chunks.has(k)) missing.add(`chunk:${k}`);
        }
        for (const key of missing) (this.waitingOnTile.get(key) || this.waitingOnTile.set(key, new Set()).get(key)).add(`road:${section.index}`);
        group.traverse(o => { if (o.isMesh) o.userData.skipCulling = true; });
        this.roadGroup.add(group);
        this.onMeshBuilt(group);
        this.roadMeshes.set(section.index, group);
        this.faceStamp++;
        this.triangleCount += group.userData.triangles;
        // What the physics reads of the edge works (the plan's `drawn`, `band` and `kind`, RoadMesh.edgeWorks) is
        // known once the section is laid at full detail; the scenery placed on the ground before that stands again
        // (a tuft set on a slope read from the plan's distances stood 1.1 m over the land the works leave there)
        if (lod === 0 && plan.kind && section.bbox) {
            const sign = [];
            for (let i = section.from; i < section.to; i++) for (const key of ['l', 'r']) { const k = i - plan.base; sign.push(plan.kind[key][k], JSON.stringify(plan.drawn && plan.drawn[key][k]), JSON.stringify(plan.band && plan.band[key][k])); }
            const text = sign.join('|');
            plan.signs = plan.signs || new Map();
            if (plan.signs.get(section.index) !== text) { plan.signs.set(section.index, text); this.restandScenery(section.bbox); }
        }
    }

    disposeRoad(section) {
        const old = this.roadMeshes.get(section.index);
        if (!old) return;
        this.roadGroup.remove(old);
        RoadMesh.dispose(old);
        this.triangleCount -= old.userData.triangles;
        this.roadMeshes.delete(section.index);
        this.faceStamp++;
    }

    // Inside the ride's road band the ground is the ride's surface (WorldGround.heightAt). A side road that crosses
    // the band at its own height stands proud of it where the ride climbs or leans, or lies under it. holdSide keeps
    // it at the ride's height there: every row whose cross-section reaches into the band stands SIDE_UNDER_M under the
    // ride surface, and the road takes up its own height again outside the band. A road more than SIDE_PASS_M above
    // or below the ride is a road over or under it, and keeps its height.
    //
    // The underside of the lowest road that passes over (x, z) more than OVERHEAD_FROM_M above y (a bridge of a side
    // road, a viaduct, another leg of the ride on its deck, a railway), or Infinity with open sky: what the chase camera stays
    // under, so it follows the bike through and does not fly over the deck with the bike out of sight (WorldCamera)
    overheadY(x, z, y) {
        let low = Infinity;
        const reach = WorldEnvironment.OVERHEAD_EDGE_M;
        this.carriageways.each(x, z, reach, r => { if (r.depth >= -reach && r.y > y + WorldEnvironment.OVERHEAD_FROM_M && r.y - RoadMesh.DECK_M < low) low = r.y - RoadMesh.DECK_M; });
        return Math.min(low, this.rail ? this.rail.rail.soffitOver(x, z, y + WorldEnvironment.OVERHEAD_FROM_M, reach) : Infinity);
    }

    // The wall faces within `reach` of (x, z) that the chase camera's boom may not cross (WorldCamera.wallShare):
    // {data, count}, WorldCamera.FACE numbers a face. Every one is read from what the road's builders and the physics
    // already hold, so a new world needs no list of walls:
    //   - the retaining walls of the ride's drawn sections and of the side roads (RoadMesh.wallRuns), with their parapets
    //   - the face a wall goes on as past its end (taperAt), as high as the wall and its parapet, as deep as it holds
    //     the fill there
    //   - the parapets of the ride's bridges (WorldGround.zoneAt's wall)
    //   - a viaduct's faces down to the ground, and its arches' sides (viaductFaces)
    //   - the walls of the houses drawn (Scenery.houseAt's rects), and of those built from the photos (WorldSights)
    //   - the walls of the ride's tunnels and galleries, floor to roof (RoadMesh.tunnel)
    // The list is kept until the place has moved WALLS.stepM or one of those has changed (faceStamp, Scenery.stamp)
    cameraFaces(x, z, reach) {
        const W = WorldCamera.WALLS, N = WorldCamera.FACE;
        const held = this.faceList || (this.faceList = { data: new Float64Array(N * 256), count: 0, x: Infinity, z: Infinity, reach: 0, stamp: -1, houses: -1 });
        const houses = this.scenery ? this.scenery.stamp || 0 : 0;
        if (held.stamp === this.faceStamp && held.houses === houses && held.reach >= reach && Math.hypot(x - held.x, z - held.z) < W.stepM) return held;
        held.x = x;
        held.z = z;
        held.reach = reach;
        held.houses = houses;
        held.count = 0;
        if (!this.streamer) return held;
        const far = reach + W.stepM;
        // One face from a to b, turned so that (ox, oz), the way it faces, is on the right of a to b
        const face = (ax, az, bx, bz, topA, topB, footA, footB, ox, oz, road) => {
            if (Math.min(Math.abs(ax - x), Math.abs(bx - x)) > far || Math.min(Math.abs(az - z), Math.abs(bz - z)) > far) return;
            if (held.count * N >= held.data.length) {
                const more = new Float64Array(held.data.length * 2);
                more.set(held.data);
                held.data = more;
            }
            const d = held.data, i = held.count++ * N;
            const turned = (bz - az) * ox - (bx - ax) * oz < 0;
            d[i] = turned ? bx : ax; d[i + 1] = turned ? bz : az; d[i + 2] = turned ? ax : bx; d[i + 3] = turned ? az : bz;
            d[i + 4] = turned ? topB : topA; d[i + 5] = turned ? topA : topB; d[i + 6] = turned ? footB : footA; d[i + 7] = turned ? footA : footB;
            d[i + 8] = road;
        };
        const near = box => box && box[2] >= x - far && box[0] <= x + far && box[3] >= z - far && box[1] <= z + far;
        // (a retaining wall's top is its coping, WALL_MIN_UP_M over the edge, its parapet over that)
        const H = RoadMesh.PARAPET_H_M, up = RoadMesh.COPING_UP_M;
        const runs = list => {
            for (const run of list) {
                for (let k = 0; k + 1 < run.points.length; k++) {
                    const a = run.points[k], b = run.points[k + 1], fa = Math.min(a[1], run.foot[k]), fb = Math.min(b[1], run.foot[k + 1]);
                    // (its parapet where one is drawn, runParapet; on a low wall a row of marker stones stands where
                    // the parapet would, as high as a stone)
                    const stoned = run.owner === -1 && run.rows && this.wallStoned(run.rows[k], run.key === 'r' ? 1 : -1);
                    const rail = stoned ? Scenery.STONE_HEIGHT_M : this.runParapet(run, k) ? H : 0;
                    face(a[0], a[2], b[0], b[2], a[1] + up + rail, b[1] + up + rail, fa, fb, run.out[k][0], run.out[k][1], 1);
                }
            }
        };
        const points = this.route.points, ground = this.ground;
        const edge = this.faceEdge || (this.faceEdge = [{}, {}]);
        for (const index of this.roadMeshes.keys()) {
            const section = this.streamer.sections[index];
            if (!section || !near(section.bbox)) continue;
            runs(this.rideWalls(index).runs);
            for (let i = section.from; i < section.to && i + 1 < points.length; i++) {
                const a = points[i], b = points[i + 1];
                if (Math.min(Math.abs(a.x - x), Math.abs(b.x - x)) > far + 20 || Math.min(Math.abs(a.z - z), Math.abs(b.z - z)) > far + 20) continue;
                const bridge = a.bits & b.bits & WorldRoute.FLAG.bridge;
                for (const sign of [1, -1]) {
                    const ox = sign * Math.cos(a.heading), oz = -sign * Math.sin(a.heading);
                    if (bridge) {
                        // (a viaduct's faces and the sides of its arches, RoadMesh.viaduct)
                        if (a.viaduct && a.viaduct === b.viaduct) { if (sign > 0) this.viaductFaces(a.viaduct, i, face); continue; }
                        if (this.ground.parapetOpen(i, sign)) continue;
                        const p = WorldGround.pointAt(a, sign * (a.width / 2 + WorldGround.PARAPET_M), edge[0]), q = WorldGround.pointAt(b, sign * (b.width / 2 + WorldGround.PARAPET_M), edge[1]);
                        face(p.x, p.z, q.x, q.z, a.y + H, b.y + H, a.y - RoadMesh.DECK_M, b.y - RoadMesh.DECK_M, ox, oz, 1);
                        continue;
                    }
                    if (a.bits & b.bits & (WorldRoute.FLAG.tunnel | WorldRoute.FLAG.gallery)) {
                        // (a tube's wall, RoadMesh.tunnel: from its floor to its roof, facing the road)
                        const o = RoadMesh.TUBE_WALL_M;
                        const p = WorldGround.pointAt(a, sign * (a.width / 2 + o), edge[0]), q = WorldGround.pointAt(b, sign * (b.width / 2 + o), edge[1]);
                        // (open where a side road leaves the tube in a tube of its own, as the physics has it,
                        // WorldGround.sideTubeAt: the wall drawn across leg 3's j39 held the chase camera at the bike's
                        // head all the way through the mouth)
                        const pieces = WorldEnvironment.TUBE_FACE_PIECES;
                        let from = -1;
                        for (let k = 0; k <= pieces; k++) {
                            const t = k / pieces;
                            const open = k < pieces && ground.sideTubeAt(p.x + (q.x - p.x) * (t + 0.5 / pieces), p.z + (q.z - p.z) * (t + 0.5 / pieces), a.y + (b.y - a.y) * (t + 0.5 / pieces)) === 'road';
                            if (!open && k < pieces) { if (from < 0) from = k; continue; }
                            if (from < 0) continue;
                            const u = from / pieces;
                            face(p.x + (q.x - p.x) * u, p.z + (q.z - p.z) * u, p.x + (q.x - p.x) * t, p.z + (q.z - p.z) * t, a.y + (b.y - a.y) * u + WorldRoute.ROOF_M, a.y + (b.y - a.y) * t + WorldRoute.ROOF_M, a.y + (b.y - a.y) * u, a.y + (b.y - a.y) * t, -ox, -oz, 0);
                            from = -1;
                        }
                        continue;
                    }
                    if ((a.bits | b.bits) & 7) continue;
                    const ha = this.taperAt(i, sign, 0), hb = this.taperAt(i, sign, 1);
                    if (!(ha > 0 || hb > 0)) continue;
                    const p = WorldGround.pointAt(a, sign * (a.width / 2 + ground.vergeAt(i, sign, 0)), edge[0]), q = WorldGround.pointAt(b, sign * (b.width / 2 + ground.vergeAt(i, sign, 1)), edge[1]);
                    // (as deep as the stone holds the fill's fall there, WorldGround.earthworkY), with the wall's
                    // parapet on it where the wall has one (parapetAt)
                    const rail = this.parapetAt(i, sign) ? H : 0;
                    face(p.x, p.z, q.x, q.z, a.y + up + rail, b.y + up + rail, a.y - ha * Math.max(0, a.y - ground.landY(p.x, p.z, a.y)), b.y - hb * Math.max(0, b.y - ground.landY(q.x, q.z, b.y)), ox, oz, 1);
                }
            }
        }
        for (const list of this.sideWalls.values()) for (const run of list) if (near(run.box)) runs([run]);
        const house = (w, highM) => {
            if (Math.abs(w.x - x) > far + w.along + w.across || Math.abs(w.z - z) > far + w.along + w.across) return;
            const cos = Math.cos(w.heading), sin = Math.sin(w.heading), land = ground.landY(w.x, w.z, 0);
            // Its four walls: across along (cos, -sin), along along (sin, cos), as Scenery.houseAt reads the rect
            const at = (u, v, out) => { out.x = w.x + u * w.across / 2 * cos + v * w.along / 2 * sin; out.z = w.z - u * w.across / 2 * sin + v * w.along / 2 * cos; return out; };
            for (const [u0, v0, u1, v1] of WorldEnvironment.HOUSE_SIDES) {
                const p = at(u0, v0, edge[0]), q = at(u1, v1, edge[1]);
                face(p.x, p.z, q.x, q.z, land + highM, land + highM, land - W.houseM, land - W.houseM, (p.x + q.x) / 2 - w.x, (p.z + q.z) / 2 - w.z, 0);
            }
        };
        if (this.scenery && this.scenery.perTile) {
            for (const tile of this.scenery.perTile.values()) for (const w of tile.walls || []) house(w, W.houseM);
        }
        // (and the houses built from the photos, which are in no tile: the chase camera stood inside the restaurant at
        // the start of leg 12)
        if (!this.sightHouses) this.sightHouses = typeof WorldSights === 'undefined' ? [] : WorldSights.housesOf((this.config && this.config.id) || '');
        for (const w of this.sightHouses) house(w, w.highM);
        // (read last: a wall plan made for this list counts as seen)
        held.stamp = this.faceStamp;
        return held;
    }

    // The pieces a tube's wall face is read in along a route segment for a side tube's mouth (cameraFaces)
    static get TUBE_FACE_PIECES() { return 8; }

    // The corners of a house's wall rect in turn, in halves of its size: the two ends of each of its four walls
    static get HOUSE_SIDES() { return WorldEnvironment.houseSides || (WorldEnvironment.houseSides = [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]); }

    // rideSurfaceAt: the ride surface under (x, z) when that is in the ride's band at about height y, or null
    rideSurfaceAt(x, z, y) {
        const route = this.route;
        const near = this.sideNear || (this.sideNear = {});
        // A point in the band lies in the hash cell of its own ride segment (WorldRoute.buildHash). The nearest segment
        // at about this height is the one under it, as WorldGround.locate finds it
        let surface = null;
        let nearest = Infinity;
        const list = route.cellSegments(x, z);
        if (!list) return null;
        for (const i of list) {
            route.nearestSegment(x, z, i, i, near);
            if (near.distance < nearest && near.distance <= near.width / 2 + WorldEnvironment.SIDE_KERB_M && Math.abs(y - near.y) <= WorldEnvironment.SIDE_PASS_M) {
                nearest = near.distance;
                surface = near.y;
            }
        }
        return surface;
    }

    // The lowest ride surface under a side row's centre and kerbs, or null where the row is clear of the band
    rideUnderRow(row) {
        const reach = row.width / 2 + WorldEnvironment.SIDE_KERB_M;
        const cos = Math.cos(row.heading), sin = Math.sin(row.heading);
        let low = null;
        for (const o of [-reach, 0, reach]) {
            const y = this.rideSurfaceAt(row.x + o * cos, row.z - o * sin, row.y);
            if (y !== null) low = low === null ? y : Math.min(low, y);
        }
        return low;
    }

    // Whether a side row stands on a dam's crest (WorldDams.onDam) while the ride beside it does not: a crest road runs
    // beside the ride along a dam's foot inside its band, and held at the ride's height there it sank into the dam (at
    // Räterichsboden's east wing the crest road, 2 to 4 m over the ride, was drawn under the crest). Only a row whose
    // carriageway is clear of the ride's
    crestOffRide(row) {
        const dams = this.dams && this.dams.dams;
        if (!dams || !dams.length || !WorldDams.onDam(dams, row.x, row.z)) return false;
        const near = this.sideNear || (this.sideNear = {});
        let nearest = Infinity, x = null, z = null, width = 0;
        for (const i of this.route.hashCandidates(row.x, row.z, 1)) {
            this.route.nearestSegment(row.x, row.z, i, i, near);
            if (near.distance < nearest) {
                nearest = near.distance;
                x = near.x;
                z = near.z;
                width = near.width;
            }
        }
        // (only where the two carriageways stand apart: one in the other's stands at its height, or the two ribbons
        // cross each other, `world-meets` `overlaps`)
        return x !== null && nearest - row.width / 2 >= width / 2 && !WorldDams.onDam(dams, x, z);
    }

    // The ride's surface beside (x, z), a place just outside its band at about height y: the nearest of the ride at
    // that height (its edge's height there), or null with none within SIDE_MEET_REACH_M
    rideBesideAt(x, z, y) {
        const near = this.sideNear || (this.sideNear = {});
        let surface = null, nearest = Infinity;
        for (const i of this.route.hashCandidates(x, z, 1)) {
            this.route.nearestSegment(x, z, i, i, near);
            if (near.distance < nearest && near.distance <= near.width / 2 + WorldEnvironment.SIDE_MEET_REACH_M && Math.abs(y - near.y) <= WorldEnvironment.SIDE_PASS_M + 1) {
                nearest = near.distance;
                surface = near.y;
            }
        }
        return surface;
    }

    // Side rows held at the ride's height in its band (see rideSurfaceAt), a row put in where the road leaves the band
    // (at the height of the ride's edge beside it), and from there the road's own height taken up again over a ramp:
    // the importer gives each road its own heights, and where two meet they differ by up to a metre at the edge of the
    // band (the ride falls along its length while the side road climbs away from the node), which drawn as it is is a
    // step across the side road's mouth. The ramp is no steeper than SIDE_MEET_GRADE at its middle, at least
    // SIDE_MEET_MIN_M long. Held, inserted and ramp rows carry `keep`, so no level of detail drops them; the rows of
    // the band and of the first SIDE_FILL_M past it carry `fill` (no deck starts in a junction, RoadMesh.sideStructures)
    // and the ramp's rows `own`, the height the importer gave them (the land is carved to that: WorldEnvironment.sideRamps)
    //
    // `before` and `after` are the rows the road goes on as past this piece's two ends (the rest of its edge, the edges
    // it goes on as: WorldEnvironment.sideOnward), read so a ramp that starts in one piece goes on in the next; only
    // this piece's own rows are returned
    //
    // `ends` ([start, end]) marks a piece's end at a node of three roads or more with nothing read past it, each the
    // metres the piece ends under its own height there (SIDE_NODE_END_UNDER_M) or false: a ramp that runs toward such an end is
    // done SIDE_NODE_RAMP_M before it (holdSideSteps)
    holdSide(rows, before = [], after = [], ends = [false, false]) {
        return WorldStreamer.drain(this.holdSideSteps(rows, before, after, ends));
    }

    // Whether a ramp from row `e` of `rows` (toward `away`, `delta` metres off its own height over `length`) lies
    // under the land past SIDE_FILL_M: the land drawn there (a resident tile, at full detail) over the ramp's edge
    // lines. A tile not here reads as no land
    rampUnderLand(rows, e, away, along, delta, length) {
        for (let i = e + away; i >= 0 && i < rows.length && !rows[i].held; i += away) {
            const d = Math.abs(along[i] - along[e]);
            if (d >= length) break;
            if (d <= WorldEnvironment.SIDE_FILL_M) continue;
            const row = rows[i], t = d / length, share = 1 - t * t * (3 - 2 * t);
            const own = row.own === undefined ? row.y : row.own, y = own + delta * share;
            for (const lat of [-0.5, 0.5]) {
                const o = lat * row.width, x = row.x + o * Math.cos(row.heading), z = row.z - o * Math.sin(row.heading);
                const land = this.ground.tileHeight(x, z, false);
                if (land !== null && land > y + 0.05) return true;
            }
        }
        return false;
    }

    // The same in steps, HOLD_SIDE_STEP rows at a time (a long side road's rows read whole took up to 38 ms)
    static get HOLD_SIDE_STEP() { return 24; }

    *holdSideSteps(rows, before = [], after = [], ends = [false, false]) {
        if (before.length || after.length) {
            const ext = list => list.map(row => ({ ...row, ext: true }));
            return (yield* this.holdSideSteps([...ext(before), ...rows, ...ext(after)], [], [], [before.length ? false : ends[0], after.length ? false : ends[1]])).filter(row => !row.ext);
        }
        const step = WorldEnvironment.HOLD_SIDE_STEP;
        const under = [];
        for (let i = 0; i < rows.length; i++) {
            // (a ride junction's short side road read as the road a road goes on from, sideOnward: held its whole
            // length, by the ride's edge beside it where it leaves the band)
            const u = this.crestOffRide(rows[i]) ? null : this.rideUnderRow(rows[i]);
            const held = u === null && rows[i].stub ? this.rideBesideAt(rows[i].x, rows[i].z, rows[i].y) : u;
            // (never under a dam's top: the crest stands under the crest road's own height, and a crest road held to
            // the ride where the ride falls away beside the dam sank up to 2 m into it, drawn only for the few metres
            // at its mouth: a strip of asphalt on the crest that ended in a straight cut, at Räterichsboden's east wing)
            const top = held !== null && this.dams && this.rideSurfaceAt(rows[i].x, rows[i].z, rows[i].y) === null && this.damRoadAt(rows[i].x, rows[i].z, 'ride') === null ? this.dams.heightAt(rows[i].x, rows[i].z) : null;
            under.push(top !== null && held < top ? null : held);
            if (i % step === step - 1) yield;
        }
        if (under.every(y => y === null)) return rows;
        const lerp = (a, b, t) => {
            let turn = b.heading - a.heading;
            while (turn > Math.PI) turn -= 2 * Math.PI;
            while (turn < -Math.PI) turn += 2 * Math.PI;
            return { ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, heading: a.heading + turn * t, width: a.width + (b.width - a.width) * t };
        };
        const U = WorldEnvironment.SIDE_UNDER_M;
        const held = (row, low) => ({ ...row, own: row.y, y: low - U, keep: true, fill: true, held: true });
        // The first row from `held` toward `clear` whose cross-section is clear of the band
        const exit = (heldRow, clearRow, low, away) => {
            let inside = 0, outside = 1;
            for (let k = 0; k < 12; k++) {
                const mid = (inside + outside) / 2;
                if (this.rideUnderRow(lerp(heldRow, clearRow, mid)) === null) outside = mid;
                else inside = mid;
            }
            // Never a row within SIDE_ROW_MIN_M of the next: the clear row itself is the exit then (two rows a hand
            // apart made a sliver of ribbon and a break in the wall beside it), and one that near the held row
            // stands that far from it
            const span = Math.hypot(clearRow.x - heldRow.x, clearRow.z - heldRow.z), least = WorldEnvironment.SIDE_ROW_MIN_M;
            const own = span * (1 - outside) < least;
            const row = own ? clearRow : lerp(heldRow, clearRow, Math.max(outside, Math.min(1, least / (span || 1))));
            const beside = this.rideBesideAt(row.x, row.z, row.y);
            // (a road that takes up the hold of a ride junction's short side road at its far node, sideOnward: that
            // road's held end is where it starts, not the ride's edge beside it. Taken from the ride's edge, the road
            // stood 0.16 m over the held end at the node and 0.36 m over its ribbon 2 m on, leg 3's j17)
            const y = heldRow.ext && heldRow.held && span < least ? heldRow.y : (beside === null ? low : beside) - U;
            return { ...row, own: row.y, y, keep: true, fill: true, held: true, away, replaces: own };
        };
        const out = [];
        for (let i = 0; i < rows.length; i++) {
            const prev = i > 0 ? under[i - 1] : null;
            if (under[i] === null && prev !== null) {
                const e = exit(rows[i - 1], rows[i], prev, 1);
                out.push(e);
                if (e.replaces) continue;
            }
            if (under[i] !== null && i > 0 && prev === null) {
                const e = exit(rows[i], rows[i - 1], under[i], -1);
                if (e.replaces) out[out.length - 1] = e;
                else out.push(e);
            }
            out.push(under[i] === null ? rows[i] : held(rows[i], under[i]));
        }
        const along = [0];
        for (let i = 1; i < out.length; i++) along.push(along[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
        out.forEach((from, e) => {
            if (!from.away) return;
            const delta = from.y - from.own;
            let length = Math.min(WorldEnvironment.SIDE_MEET_MAX_M, Math.max(WorldEnvironment.SIDE_MEET_MIN_M, (1.5 * Math.abs(delta)) / WorldEnvironment.SIDE_MEET_GRADE));
            // (a ramp that holds the road under its own height, where the land past the junction's fill stands over
            // the road as the ramp lays it, ends within SIDE_FILL_M of the band: the land is shaped to the road's own
            // height, and stood 0.32 m over the ramp 30 m out at leg 5's j208. Where the land lies under the ramp it
            // keeps its length: shortened there too, the Gotthard leg's j29 and j76 grew too steep to ride up)
            if (delta < 0 && length > WorldEnvironment.SIDE_FILL_M) {
                const short = Math.max(WorldEnvironment.SIDE_FILL_M, (1.5 * -delta) / WorldEnvironment.SIDE_RAMP_GRADE);
                if (short < length && this.rampUnderLand(out, e, from.away, along, delta, length)) length = short;
            }
            // (a ramp toward a node of three roads or more where the piece ends with nothing read past it is done
            // SIDE_NODE_RAMP_M short of the node, a steeper ramp: the roads that start there are at their own height,
            // and a ramp still under way at the node stood 0.16 m off them, guttannen-grimsel's j184 at node 390)
            // It ends `ends`' metres under its own height, so its ribbon and the others' at the node never share a plane
            // (at its own height, the Tremola's side roads at (-1 600, 8 503) drew 11 pairs that z-fight; a fixed
            // 4 cm under it, it lay 2 cm off the roads held 2 cm under it, (-1 648, 8 381); sunk further under the
            // node's other roads, a step more for each, it bared the land in the paving, world-meets' landIn)
            let sink = 0;
            if (ends[from.away > 0 ? 1 : 0] !== false) {
                const room = Math.abs(along[from.away > 0 ? out.length - 1 : 0] - along[e]) - WorldEnvironment.SIDE_NODE_RAMP_M;
                length = Math.min(length, Math.max(room, WorldEnvironment.SIDE_ROW_MIN_M));
                sink = ends[from.away > 0 ? 1 : 0];
            }
            for (let i = e + from.away; i >= 0 && i < out.length && !out[i].held; i += from.away) {
                const d = Math.abs(along[i] - along[e]);
                // The first row past the ramp is kept too: where the road is at its own height again
                const own = out[i].own === undefined ? out[i].y : out[i].own;
                if (d >= length) {
                    if (!sink) { out[i] = { ...out[i], keep: true }; break; }
                    out[i] = { ...out[i], own, y: own - sink, keep: true };
                    continue;
                }
                const t = d / length, share = 1 - t * t * (3 - 2 * t);
                out[i] = { ...out[i], own, y: out[i].y + (delta + sink) * share - sink, keep: true, ...(d <= WorldEnvironment.SIDE_FILL_M ? { fill: true } : {}) };
            }
        });
        // A `fill` row whose carriageway edge faces the ride's within SIDE_GORE_M has no verge on that side (`mouthL`,
        // `mouthR`, as at any mouth): the junction's paving lies there, not a strip of grass. Faces it: out from the edge
        // square to the side road the ride's carriageway lies within SIDE_GORE_M (a road that leaves at a shallow angle
        // runs beside the ride). An edge only near the ride is no such side: a road that leaves square to the ride has
        // the ride along its edges, not in front of them, and its verge goes on round the corner to the ride's (left out
        // within SIDE_GORE_M of the ride's edge, it stopped short of the ride with a straight cut). An edge in the ride's
        // carriageway is under the ride and keeps its verge too
        const near = this.sideNear || (this.sideNear = {});
        const inRide = (x, z, y) => {
            for (const i of this.route.hashCandidates(x, z, 1)) {
                this.route.nearestSegment(x, z, i, i, near);
                if (near.distance <= near.width / 2 && Math.abs(near.y - y) <= 1.5) return true;
            }
            return false;
        };
        // (an edge in the ride's carriageway takes the way of the nearest fill row whose edge is clear of it: a road
        // that leaves at a shallow angle has no verge toward the ride from the node on, and one that leaves square
        // keeps it; read row by row, the verge faded in over the row from the node and lay across the junction as a
        // pale strip)
        const faces = [];
        for (let i = 0; i < out.length; i++) {
            const row = out[i];
            if (i % step === step - 1) yield;
            if (!row.fill) { faces.push(null); continue; }
            const flags = {};
            for (const [key, sign] of [['mouthL', -1], ['mouthR', 1]]) {
                const ox = sign * Math.cos(row.heading), oz = -sign * Math.sin(row.heading);
                const x = row.x + ox * row.width / 2, z = row.z + oz * row.width / 2;
                if (inRide(x, z, row.y)) { flags[key] = null; continue; }
                flags[key] = false;
                for (let d = 0.5; d <= WorldEnvironment.SIDE_GORE_M; d += 0.5) if (inRide(x + ox * d, z + oz * d, row.y)) { flags[key] = true; break; }
            }
            faces.push(flags);
        }
        const clear = (i, key) => {
            for (let d = 1; d < out.length; d++) for (const j of [i - d, i + d]) if (faces[j] && faces[j][key] !== null) return faces[j][key];
            return false;
        };
        return out.map((row, i) => {
            if (!faces[i]) return row;
            const flags = {};
            for (const key of ['mouthL', 'mouthR']) if (faces[i][key] === null ? clear(i, key) : faces[i][key]) flags[key] = true;
            return flags.mouthL || flags.mouthR ? { ...row, ...flags } : row;
        });
    }

    // Side rows lifted where the road crosses over the ride too low for a deck over it (SIDE_CLEAR_M): a road that runs
    // within SIDE_PASS_M of the ride's height meets it (holdSide), one higher passes over it on a deck with full headroom.
    // The lift ramps in linearly over SIDE_RAMP_M, or over what is left of the edge before its end, so the edge's own
    // ends keep their height. Rows are {x, y, z, heading, width}; lifted rows carry `keep`
    liftSide(rows) {
        const clear = WorldEnvironment.SIDE_CLEAR_M, pass = WorldEnvironment.SIDE_PASS_M;
        const near = this.sideNear || (this.sideNear = {});
        const need = rows.map(row => {
            const reach = row.width / 2 + RoadMesh.PARAPET_W_M;
            const cos = Math.cos(row.heading), sin = Math.sin(row.heading);
            let want = 0;
            for (let o = -reach; o <= reach + 1e-9; o += reach / 2) {
                const x = row.x + o * cos, z = row.z - o * sin;
                for (const i of this.route.cellSegments(x, z) || []) {
                    this.route.nearestSegment(x, z, i, i, near);
                    const over = row.y - near.y;
                    if (near.distance <= near.width / 2 + RoadSurface.VERGE_M && over > pass && over < clear) want = Math.max(want, clear - over);
                }
            }
            return want;
        });
        if (need.every(v => v === 0)) return rows;
        const along = [0];
        for (let i = 1; i < rows.length; i++) along.push(along[i - 1] + Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z));
        const total = along[along.length - 1];
        const lift = rows.map((_, i) => {
            let best = 0;
            need.forEach((v, j) => {
                if (!v) return;
                const d = along[i] - along[j];
                const ramp = Math.min(WorldEnvironment.SIDE_RAMP_M, d < 0 ? along[j] : total - along[j]);
                best = Math.max(best, ramp > 0 ? v * Math.max(0, 1 - Math.abs(d) / ramp) : d === 0 ? v : 0);
            });
            return best;
        });
        return rows.map((row, i) => (lift[i] > 0 ? { ...row, y: row.y + lift[i], keep: true } : row));
    }

    // The lowest land a tile draws at (x, z) at any of its levels of detail (its 8, 16 and 32 m triangles, as
    // TerrainMesh.vertexY draws them), or null without the tile (its key goes into `missing`): what a wall's foot or a
    // pier must reach to stand on the land whatever level of detail the tile is drawn at
    landLowAt(x, z, missing = null) {
        const n = WorldData.TILE_N, m = WorldData.TILE_M;
        const tx = Math.floor(x / m), tz = Math.floor(z / m);
        const tile = this.data.tile(`${tx},${tz}`);
        if (!tile) { if (missing) missing.add(`${tx},${tz}`); return null; }
        // A coarse vertex near the tile's edge reads the neighbour's nodes (TerrainMesh.vertexY): one not here yet
        // goes into `missing` too, so what stands on this land is built again when it comes
        if (missing) {
            const reach = 4 * WorldData.CELL_M + WorldData.CELL_M;
            const fx = x - tx * m, fz = z - tz * m;
            const dxs = [0, fx < reach ? -1 : fx > m - reach ? 1 : 0], dzs = [0, fz < reach ? -1 : fz > m - reach ? 1 : 0];
            for (const dx of dxs) for (const dz of dzs) {
                const k = `${tx + dx},${tz + dz}`;
                if ((dx || dz) && this.hasTileData(k) && !this.data.tile(k)) missing.add(k);
            }
        }
        // The neighbours are read only where a coarse vertex's window reaches over the edge, and resolved once
        const edgeM = 9 * WorldData.CELL_M, ex = x - tx * m, ez = z - tz * m;
        const near = ex < edgeM || ez < edgeM || ex > m - edgeM || ez > m - edgeM ? TerrainMesh.ring(tile, this.nearTile) : null;
        let low = Infinity;
        for (const stride of [1, 2, 4]) {
            const cell = WorldData.CELL_M * stride, side = (n - 1) / stride;
            const fx = (x - tx * m) / cell, fz = (z - tz * m) / cell;
            const i = Math.max(0, Math.min(side - 1, Math.floor(fx))), j = Math.max(0, Math.min(side - 1, Math.floor(fz)));
            const u = fx - i, v = fz - j;
            const H = (a, b) => TerrainMesh.vertexY(tile, Math.log2(stride), (i + a) * stride, (j + b) * stride, near);
            low = Math.min(low, u + v <= 1 ? H(0, 0) + u * (H(1, 0) - H(0, 0)) + v * (H(0, 1) - H(0, 0)) : H(1, 1) + (1 - u) * (H(0, 1) - H(1, 1)) + (1 - v) * (H(1, 0) - H(1, 1)));
        }
        return low;
    }

    // What a road's edge point (x, y, z), facing out along (ox, oz), stands on (RoadMesh.edgeWorks): a retaining wall
    // down to a lower road (another leg of the ride, or a side road, more than DECK_UNDER_M below) whose band it lies
    // over; a retaining wall where the importer gave the land beyond it to a lower road (a `drop` node: two legs too close for a slope), or
    // where an apron at the batter would run onto a lower road; an apron where the land at some level of detail a tile
    // may be drawn at (its 8, 16 and 32 m triangles, as TerrainMesh.vertexY draws them) lies lower than the edge, out
    // at the batter to where it meets the land drawn near;
    // else null, the land meets the edge. Without the tile, an apron of APRON_M. `aprons: false` gives walls only.
    edgeFoot(missing = null, { aprons = true, far = false } = {}) {
        const n = WorldData.TILE_N, m = WorldData.TILE_M;
        const near = {};
        // The height of the highest road more than DECK_UNDER_M under the edge whose band (carriageway and verge) the
        // edge point lies over, or null
        const lowerRoad = (x, z, y) => {
            let best = null;
            for (const i of this.route.cellSegments(x, z) || []) {
                this.route.nearestSegment(x, z, i, i, near);
                if (near.distance <= near.width / 2 + RoadSurface.VERGE_M && near.y < y - WorldEnvironment.DECK_UNDER_M) best = Math.max(best ?? -Infinity, near.y);
            }
            // Every side road whose chunk has been here (Carriageways), not only those drawn now: the order the
            // window builds in must not change the works
            this.carriageways.each(x, z, 0, r => { if (r.depth >= 0 && r.y < y - WorldEnvironment.DECK_UNDER_M) best = Math.max(best ?? -Infinity, r.y); }, true);
            return best;
        };
        const landLow = (x, z) => this.landLowAt(x, z, missing);
        // Whether (x, z) lies in a road's band: the ride's carriageway and verge, or a side road's
        const inBand = (x, z) => {
            for (const i of this.route.cellSegments(x, z) || []) {
                this.route.nearestSegment(x, z, i, i, near);
                if (near.distance <= near.width / 2 + RoadSurface.VERGE_M) return true;
            }
            let side = false;
            this.carriageways.each(x, z, 0, r => { if (r.depth >= 0) side = true; }, true);
            return side;
        };
        // The land as drawn at LOD0 at (x, z), or null
        const landNear = (x, z) => {
            const tx = Math.floor(x / m), tz = Math.floor(z / m);
            const tile = this.data.tile(`${tx},${tz}`);
            if (!tile) return null;
            const fx = (x - tx * m) / WorldData.CELL_M, fz = (z - tz * m) / WorldData.CELL_M;
            const i = Math.max(0, Math.min(n - 2, Math.floor(fx))), j = Math.max(0, Math.min(n - 2, Math.floor(fz)));
            const u = fx - i, v = fz - j;
            const edgeM = 2 * WorldData.CELL_M, ex = x - tx * m, ez = z - tz * m;
            const near = ex < edgeM || ez < edgeM || ex > m - edgeM || ez > m - edgeM ? TerrainMesh.ring(tile, this.nearTile) : null;
            const H = (a, b) => TerrainMesh.vertexY(tile, 0, i + a, j + b, near);
            return u + v <= 1 ? H(0, 0) + u * (H(1, 0) - H(0, 0)) + v * (H(0, 1) - H(0, 0)) : H(1, 1) + (1 - u) * (H(0, 1) - H(1, 1)) + (1 - v) * (H(1, 0) - H(1, 1));
        };
        // The land as it is drawn at full detail, cut to the walls' feet (WorldEnvironment.landAt), for what stands on it
        const landDrawn = (x, z) => this.landAt(x, z, landNear);
        // The land's own linear colour at (x, z) as its triangles carry it between the nodes (TerrainMesh.colours), or null
        // (the nearest node's alone made the strip beside the road a row of patches with a step to the land)
        const landColor = (x, z) => {
            const tx = Math.floor(x / m), tz = Math.floor(z / m);
            const tile = this.data.tile(`${tx},${tz}`);
            if (!tile) return null;
            const grid = TerrainMesh.colours(tile, this.data.cover(`${tx},${tz}`));
            const fx = (x - tx * m) / WorldData.CELL_M, fz = (z - tz * m) / WorldData.CELL_M;
            const i = Math.max(0, Math.min(n - 2, Math.floor(fx))), j = Math.max(0, Math.min(n - 2, Math.floor(fz)));
            const u = fx - i, v = fz - j, far = u + v > 1;
            const own = far ? [[1, 1, u + v - 1], [0, 1, 1 - u], [1, 0, 1 - v]] : [[0, 0, 1 - u - v], [1, 0, u], [0, 1, v]];
            return [0, 1, 2].map(c => own.reduce((sum, [a, b, w]) => sum + grid[((j + b) * n + i + a) * 3 + c] * w, 0));
        };
        // The lowest full-detail node of the land in front of an edge point, within twice the reach of the land's
        // cut (TerrainMesh.cuts levels a node in front of a wall with a lower node within CUT_REACH_M, which may
        // itself be levelled with one as far again): the lowest the land in front of a wall there can stand, so the
        // wall reaches it, without reading the cut itself (which follows from where the walls stand)
        const frontLow = (x, z, ox, oz) => {
            const c = WorldData.CELL_M, last = n - 1, reach = 2 * TerrainMesh.CUT_REACH_M + 1, span = Math.ceil(reach / c);
            let low = null;
            for (let gj = Math.round(z / c) - span; gj <= Math.round(z / c) + span; gj++) {
                for (let gi = Math.round(x / c) - span; gi <= Math.round(x / c) + span; gi++) {
                    const dx = gi * c - x, dz = gj * c - z;
                    if (dx * ox + dz * oz < 0.3 || dx * dx + dz * dz > reach * reach) continue;
                    const tx = Math.floor(gi / last), tz = Math.floor(gj / last);
                    const tile = this.data.tile(`${tx},${tz}`);
                    if (!tile) continue;
                    const h = tile.heights[(gj - tz * last) * n + gi - tx * last];
                    if (low === null || h < low) low = h;
                }
            }
            return low;
        };
        // How deep a wall at the edge point stands: under the land drawn at any level of detail, and under the nodes
        // in front of it
        const wallFoot = (x, z, ox, oz, y, low) => {
            const front = frontLow(x, z, ox, oz);
            const lows = [low, front].filter(v => v !== null);
            return (lows.length ? Math.min(...lows) : y - WorldEnvironment.APRON_M) - WorldEnvironment.WALL_UNDER_M;
        };
        // Where the land asks for a retaining wall under the edge point, read from the tile's own nodes only (never
        // from the land as it is cut to the walls, which follows from this): {y} its foot, or null
        // Whether a side road lies at the edge point, near the road's own height: a junction's mouth
        const atMouth = (x, y, z, ox, oz) => {
            let mouth = false;
            for (const o of [0.5, 2, 4]) this.carriageways.each(x + ox * o, z + oz * o, 0, r => { if (r.depth >= 0 && Math.abs(r.y - y) < WorldEnvironment.DECK_UNDER_M) mouth = true; }, true);
            return mouth;
        };
        // Whether a road's strip (the nodes the importer carved for a road, which the lay-back never moves) lies in
        // front of the edge point lower than a bank at TerrainMesh.CUT_BANK down from it: another leg at a hairpin's
        // corner, too close under this one for land to stand between the two. A wall ends in the bank the land is
        // cut to at its end (TerrainMesh.cuts `cone`, the same slope), so one that ended here ended over the lower
        // strip, and the land in front closed to its top as a tent. Read from the nodes' own heights
        const stepped = (x, y, z, ox, oz) => {
            const c = WorldData.CELL_M, last = n - 1, reach = TerrainMesh.CUT_REACH_M, span = Math.ceil(reach / c), zones = WorldData.ZONE;
            for (let gj = Math.round(z / c) - span; gj <= Math.round(z / c) + span; gj++) {
                for (let gi = Math.round(x / c) - span; gi <= Math.round(x / c) + span; gi++) {
                    const dx = gi * c - x, dz = gj * c - z, d = Math.hypot(dx, dz);
                    if (dx * ox + dz * oz < 0.3 || d > reach) continue;
                    const tx = Math.floor(gi / last), tz = Math.floor(gj / last);
                    const tile = this.data.tile(`${tx},${tz}`);
                    if (!tile) continue;
                    const at = (gj - tz * last) * n + gi - tx * last, zone = tile.zones[at];
                    if (zone !== zones.road && zone !== zones.bench && zone !== zones.drop) continue;
                    if (y - tile.heights[at] > TerrainMesh.CUT_BANK * d + WorldEnvironment.STEP_OVER_M) return true;
                }
            }
            return false;
        };
        // `on`: asked of a row beside a wall's end, where a side road's wall goes on until the land meets its edge, and
        // the ride's until a bank down from its end clears the strip of the leg below (`stepped`)
        // A side road's edge that faces the ride's wall across a cleft (cleftAt, as the ride reads it from its side): the
        // ride lies within CLEFT_GAP_M out from the edge, over it by no more than CLEFT_STEP_M, and the land between
        // lies more than CLEFT_DIP_M under the edge. The side road has no wall there: its surface runs on to the foot of
        // the ride's wall over the ground that closes the cleft, and the ride's wall face is the one face between them
        // (as two walls, a parapet and a coping stood across the gap from the ride's wall and read as a trench, km 2.3)
        const facesRideWall = (x, y, z, ox, oz) => {
            if (aprons) return false;
            let low = landNear(x + ox * 0.1, z + oz * 0.1) ?? Infinity;
            // (the nearest of the ride's segments at about this height: the leg beside the side road)
            const ride = (px, pz) => {
                let best = null;
                for (const i of this.route.cellSegments(px, pz) || []) {
                    this.route.nearestSegment(px, pz, i, i, near);
                    if (near.y > y + 0.1 && near.y <= y + WorldEnvironment.CLEFT_STEP_M && (best === null || near.distance < best.distance)) best = { distance: near.distance, width: near.width, index: near.index, lateral: near.lateral };
                }
                return best;
            };
            // (an edge already in the ride's band is the side road's far edge where it leaves: no cleft lies out from it)
            const own = ride(x, z);
            if (own && own.distance <= own.width / 2 + RoadSurface.VERGE_M) return false;
            for (let t = 0.25; t <= WorldEnvironment.CLEFT_GAP_M + 1e-9; t += 0.25) {
                const px = x + ox * t, pz = z + oz * t;
                const best = ride(px, pz);
                if (best && best.distance <= best.width / 2 + RoadSurface.VERGE_M) return low < y - WorldEnvironment.CLEFT_DIP_M && this.rideWalledAt(best.index, Math.sign(best.lateral || 1));
                const land = landNear(px, pz);
                if (land !== null) low = Math.min(low, land);
            }
            return false;
        };
        const wallOf = (x, y, z, ox, oz, on = false) => {
            // Over a lower road's band (stacked hairpin legs whose verges meet): the retaining wall stands down to that
            // road, as the real ones do. Never a deck: a road over a road off a bridge is not a structure the map has
            const under = lowerRoad(x, z, y);
            if (under !== null) return { y: under };
            // At a side road's mouth the ride has no wall: the side road leaves at its edge, near its own height (a
            // wall the importer's drop zone asked for there stood across the mouth of the road that goes on)
            if (aprons && atMouth(x, y, z, ox, oz)) return null;
            const at = WorldEnvironment.FOOT_PROBE_M;
            const zone = this.ground.tileZone(x + ox * at, z + oz * at);
            if (zone === WorldData.ZONE.drop || zone === WorldData.ZONE.wall) {
                // A wall down to the land where the land drawn at full detail lies under the edge. Where it meets the
                // edge there is no wall: one decided on the coarser land stood buried in the bank, its parapet in
                // pieces along the uphill side of the road
                const low = landLow(x + ox * at, z + oz * at);
                const near = landNear(x + ox * at, z + oz * at);
                const land = near !== null ? near : low;
                if (land !== null && land < y - WorldEnvironment.MEET_M) return { y: wallFoot(x, z, ox, oz, y, low) };
            }
            const low = landLow(x + ox * 0.1, z + oz * 0.1);
            // A side road's edge high over the land drawn near it is held by a retaining wall down to the land at any
            // level of detail (its raised centre rides on a deck, RoadMesh.sideStructures): no road edge hangs over the land
            if (!aprons) {
                const near = landNear(x + ox * 0.5, z + oz * 0.5);
                return near !== null && low !== null && near < y - (on ? WorldEnvironment.WALL_END_M : RoadMesh.PARAPET_DROP_M) ? { y: wallFoot(x, z, ox, oz, y, low) } : null;
            }
            if (low === null) return null;
            // Where the land lies WALL_OVER_M or more under a slope at the batter anywhere along its run: land that
            // falls away so no fill stands on it. (A slope drawn steeper to reach it was a slab of land in front of the
            // walls either side, and where the land met the edge and then fell away, a bank of land stood to the
            // road's edge.) A lower road within the run is such land; one nearer its height that the slope would run
            // onto asks for a wall too
            for (let o = 0.5; o <= WorldEnvironment.APRON_RUN_M; o += 0.5) {
                const land = landNear(x + ox * o, z + oz * o);
                if (land === null) break;
                if (y - RoadMesh.APRON_UNDER_M - o * RoadMesh.BATTER - land > WorldEnvironment.WALL_OVER_M) return { y: wallFoot(x, z, ox, oz, y, low) };
            }
            for (const o of [2, 4, WorldEnvironment.APRON_RUN_M]) {
                const land = landNear(x + ox * o, z + oz * o);
                if (land === null || y - RoadMesh.APRON_UNDER_M - o * RoadMesh.BATTER <= land) break;
                if (lowerRoad(x + ox * o, z + oz * o, y) !== null) return { y: wallFoot(x, z, ox, oz, y, low) };
            }
            // A wall goes on over a lower road's strip that no bank reaches: stone holds the step, round a hairpin's
            // corner too. (Only on from a wall that stands: asked of every row, it built walls on open banks that
            // stood well, and the land they levelled in front was a pit)
            if (on && stepped(x, y, z, ox, oz)) return { y: wallFoot(x, z, ox, oz, y, low) };
            return null;
        };
        const wall = wallOf;
        // A side road's edge point by the ride's verge where the ride's wall stands: where the side road leaves the ride
        // beside a cleft, its edge lies on the ride's ground and the fill, with no slope from it
        const byRideWall = (x, y, z) => {
            if (aprons) return false;
            let best = null;
            for (const i of this.route.cellSegments(x, z) || []) {
                this.route.nearestSegment(x, z, i, i, near);
                if (Math.abs(near.y - y) <= WorldEnvironment.CLEFT_STEP_M && (best === null || near.distance < best.distance)) best = { distance: near.distance, width: near.width, index: near.index, lateral: near.lateral };
            }
            if (!best || best.distance > best.width / 2 + RoadSurface.VERGE_M + WorldEnvironment.RIDE_NEAR_M) return false;
            // (by a cleft the ride closes, within CLEFT_ROWS of its rows)
            const sign = Math.sign(best.lateral || 1);
            if (!this.rideWalledAt(best.index, sign)) return false;
            for (let j = best.index - WorldEnvironment.CLEFT_ROWS; j <= best.index + WorldEnvironment.CLEFT_ROWS; j++) if (this.cleftAt(j, sign)) return true;
            return false;
        };
        // `walled`: true where the road's wall plan put a wall (RoadMesh.wallPlan), false where it put none (the land
        // then gives a slope or nothing), undefined to let the land decide (no plan)
        // `fill`: a side road's row in a junction's mouth (WorldEnvironment.holdSide), which stands on a slope down to
        // the land as the ride does: the rider passes it at arm's length, and its edge over the land with nothing
        // under it was a dark gap along the verge. (The rest of a side road has no slopes: `aprons`)
        const foot = (x, y, z, ox, oz, walled, fill = false) => {
            if (walled !== false) {
                const w = wall(x, y, z, ox, oz);
                if (w) return { kind: 'wall', y: w.y };
                if (walled) return { kind: 'wall', y: wallFoot(x, z, ox, oz, y, landLow(x + ox * 0.1, z + oz * 0.1)) };
            }
            if (!aprons && !fill) return null;
            // (nor a slope from a side road's edge into the cleft by the ride's wall: the ground that closes it lies there)
            if (!aprons && (facesRideWall(x, y, z, ox, oz) || byRideWall(x, y, z))) return null;
            const low = landLow(x + ox * 0.1, z + oz * 0.1);
            if (low === null) return { kind: 'apron', y: y - WorldEnvironment.APRON_M };
            if (low >= y - WorldEnvironment.MEET_M) return null;
            // The apron runs out at the batter until it meets the land drawn near (8 m triangles, cut to the walls),
            // never on over a valley beyond, and never into another road's band (the other leg of a hairpin, a side
            // road): it stops at the band's edge
            let run = 0, meets = null;
            for (let o = 0.5; o <= WorldEnvironment.APRON_RUN_M; o += 0.5) {
                const px = x + ox * o, pz = z + oz * o;
                if (inBand(px, pz)) {
                    // (in a mouth, a side road drawn there under the edge: the slope ends on its surface, under its ribbon)
                    const side = this.ground.sideRoadY(px, pz);
                    if (side !== null && side < y && side > y - WorldEnvironment.SIDE_PASS_M && atMouth(x, y, z, ox, oz)) { meets = side; run = o; }
                    break;
                }
                run = o;
                const land = landDrawn(px, pz);
                if (land === null || y - RoadMesh.APRON_UNDER_M - o * RoadMesh.BATTER <= land) break;
            }
            // Its foot stands on the land: where the land falls away steeper than the batter (or the apron stopped at
            // a band's edge) the foot drops to the land there, so the apron is steeper than the batter but never ends
            // in the air (RoadMesh.apronRun reads its run). With no run at all (a band at once: the far ribbon's edge
            // is its carriageway's) there is no apron to drop, and the edge is left as it was
            let footY = y - RoadMesh.APRON_UNDER_M - run * RoadMesh.BATTER - 0.2;
            const footLand = landDrawn(x + ox * run, z + oz * run);
            if (run > 0 && footLand !== null && footY > footLand + WorldEnvironment.MEET_M) footY = footLand - 0.2;
            // Where it meets a side road beside the ride (a shallow junction, the side road a little under the ride's
            // verge) its foot stands under that road's surface, not on the land under the gap: dropped to the land
            // there, the slope stood as a trench between the two roads with its dark side to the rider (km 2.3)
            if (meets !== null) footY = Math.max(footY, meets - RoadMesh.APRON_UNDER_M);
            // A section drawn coarser (`far`: WorldStreamer.ROAD_LOD_M, 400 m and more from the bike, and on along the
            // ride's window however far) stands over tiles drawn at any level (TILE_LOD_M). A coarse tile is drawn lower
            // than the land at full detail where two legs share one of its cells (TerrainMesh.vertexY: the lower leg's
            // carved node holds the vertex), and the slope that met the land at full detail ended in the air over it:
            // the far ribbons of a stack of hairpins hung 27 m over a cleft (leg 3 s 2 626). Its foot goes down to the
            // lowest the land is drawn there; at full detail that part lies under the land, out of sight
            let deep = false, shallow = null, under = null;
            if (far) {
                const coarse = this.landLowAt(x + ox * Math.max(run, 0.1), z + oz * Math.max(run, 0.1), missing);
                // (`shallow`: the foot at full detail, for a segment whose deep slope would stand in a road below it,
                // RoadMesh.edgeWorks)
                if (coarse !== null && coarse - WorldEnvironment.COARSE_UNDER_M < footY) {
                    if (meets === null) { shallow = footY; footY = coarse - WorldEnvironment.COARSE_UNDER_M; deep = true; }
                    // (a slope that ends on a side road's surface in a mouth stays; `under`: how deep a face that closes a
                    // segment with no slope there goes, RoadMesh.edgeWorks)
                    else under = coarse - WorldEnvironment.COARSE_UNDER_M;
                }
            }
            // Without the tile under the foot yet, the apron is built again when it comes
            if (footLand === null && missing) missing.add(`${Math.floor((x + ox * run) / m)},${Math.floor((z + oz * run) / m)}`);
            // Coloured as the land at its top and at its foot (RoadMesh.edgeWorks blends them), not one sample
            // (`deep`: a far section's slope taken down to the coarse land: RoadMesh.edgeWorks lays it as one row down)
            return { kind: 'apron', y: footY, run, meets: meets !== null, deep, shallow, under, color: landColor(x + ox * Math.max(run, 0.5), z + oz * Math.max(run, 0.5)), top: landColor(x + ox * 0.5, z + oz * 0.5) };
        };
        // How deep one of the ride's walls must stand to reach the land in front of it as it is drawn (cut and
        // levelled to the walls): asked when the wall is drawn, after every wall's line is known. A side road's wall
        // stands on the nodes' own lowest (wallFoot): its chunk is built before the land is cut to it
        if (aprons) foot.under = (x, y, z, ox, oz) => {
            let low = Infinity;
            for (const o of [0.2, 1, 2]) { const land = landDrawn(x + ox * o, z + oz * o); if (land !== null && land < low) low = land; }
            return low - WorldEnvironment.WALL_UNDER_M;
        };
        // The land as it is drawn at (x, z), for a slope's foot between two rows (RoadMesh.edgeWorks); and, for a far
        // section's deep slope, the lowest it is drawn there at any level, less COARSE_UNDER_M (the strip's foot is set
        // 0.2 m under what this gives)
        foot.land = landDrawn;
        foot.colour = landColor;
        foot.shares = (positions, count) => TerrainMesh.sharesAt(key => this.data.tile(key), key => this.data.cover(key), positions, count);
        if (far) foot.landLow = (x, z) => { const low = this.landLowAt(x, z, missing); return low === null ? null : low - WorldEnvironment.COARSE_UNDER_M + 0.2; };
        // The lowest side road surface as drawn (WorldGround.sideRoadY: its carriageway, and `more` past its edges) within
        // `r` of (x, z), at about the ride's height y there, or null: the ground the ride lays under its verge stays
        // under it (RoadMesh.edgeWorks). A side road in a mouth is held a few centimetres under the ride (sideHold), and
        // the ground under the ride's verge, at its own depth under the ride, stood over it as a strip of grass
        if (aprons) foot.sideUnder = (x, y, z, r, more = 0) => {
            let low = null;
            for (const share of [0, 0.5, 1]) {
                for (let a = 0; a < (share ? 8 : 1); a++) {
                    const px = x + r * share * Math.cos(a * Math.PI / 4), pz = z + r * share * Math.sin(a * Math.PI / 4);
                    let side = this.ground.sideRoadY(px, pz, more);
                    // (as its ribbon is drawn there, where that is lower: held to the ride's surface point by point, a
                    // side road's edge lay 0.17 m under its centre line's height, and the ground under the ride's verge
                    // stood 5 cm over it, leg 3's j54. At the place itself only: read round it too, a corner beside the side
                    // road came down with it and the ground's edge stood 0.17 m over what lies past it, a world-spikes flap)
                    if (side !== null && !share) { const drawn = this.sideDrawnY(px, pz, side); if (drawn !== null && drawn < side) side = drawn; }
                    if (side !== null && side < y + WorldEnvironment.SIDE_UNDER_NEAR_M && side > y - WorldEnvironment.SIDE_UNDER_NEAR_M && (low === null || side < low)) low = side;
                }
            }
            return low;
        };
        if (aprons) foot.mouth = atMouth;
        // Whether the ride's verge is drawn on both sides at row i: not cut for a side road's mouth or its paving
        if (aprons) foot.verged = i => {
            const style = Number.isFinite(i) && this.roadStyles ? this.roadStyles()[i] : null;
            return !style || !(style.mouthL || style.mouthR || style.pavedL || style.pavedR || style.cutL || style.cutR);
        };
        // Whether a side road about as high as (x, y, z) runs within `reach` metres of it
        if (aprons) foot.forked = (x, y, z, reach) => {
            let near = false;
            this.carriageways.each(x, z, reach, r => { near = near || (r.road !== -1 && Math.abs(r.y - y) < WorldEnvironment.FORK_RISE_M); }, true);
            return near;
        };
        // How far the ride's s lies from the nearest end of one of its bridges (no viaduct): its approach's fill is laid
        // at the batter out to the land (RoadMesh.edgeWorks `approach`)
        if (aprons) foot.bridgeEnd = s => RoadMesh.bridgeEndDistance(this.route.points, s, this);
        // A side road's edge where the land at full detail meets it but a coarser level is drawn lower (its far ribbon is
        // drawn from SIDE_NEAR_M on): how deep a face under the edge goes, the lowest land there less COARSE_UNDER_M, or
        // null (RoadMesh.edgeWorks)
        // (only where the land at full detail meets the edge: where it falls away there too, a face of ground under the
        // edge stood over it near the road, an overhang of `world-spikes`)
        // The surface of the lowest side road's lane that (x, z) lies in at about the height y, or null
        if (!aprons) foot.lane = (x, y, z) => {
            let low = null;
            this.carriageways.each(x, z, 0, r => { if (r.depth > 0 && Math.abs(r.y - y) < WorldEnvironment.LANE_LEVEL_M && (low === null || r.y < low)) low = r.y; }, true);
            return low;
        };
        if (!aprons) foot.coarse = (x, y, z, ox, oz) => {
            const near = landNear(x + ox * 0.5, z + oz * 0.5);
            if (near === null || near < y - WorldEnvironment.MEET_M - RoadMesh.APRON_UNDER_M) return null;
            const low = this.landLowAt(x + ox * 0.1, z + oz * 0.1, missing);
            if (low === null || low >= y - WorldEnvironment.SIDE_COARSE_M) return null;
            // (no face goes down through a tube's box: over the ride's tunnel near its portal, where the land is cut to
            // the box, the lowest land lay under the tube and a side road's face stood 11 m high across the tunnel just
            // inside its mouth, a wall of ground coloured as the land; leg 2 km 0.6)
            const fx = x + ox * 0.1, fz = z + oz * 0.1, foot = low - WorldEnvironment.COARSE_UNDER_M;
            return this.tubeSpanned(fx, fz, foot, y) || this.sideTubeAt(fx, fz, foot, y - 0.5) ? null : foot;
        };
        // A side road's edge that hangs over the land, not deep enough for a wall (PARAPET_DROP_M): the bank under
        // it goes out at the batter to the land, `p` its foot. The land's own bench is laid on 8 m cells and starts to
        // fall up to a metre inside the edge, and from the road below the rider saw the underside of the asphalt,
        // red-brown lines along the hillside (the owner, airolo-lookout km 1.3)
        if (!aprons) foot.bank = (x, y, z, ox, oz) => {
            const near = landDrawn(x + ox * 0.5, z + oz * 0.5);
            if (near === null) return null;
            // (on a dam's crest the dam's own face is under the edge: a bank there hung before it as a dark curtain)
            if (onCrest(x, y, z, ox, oz)) return null;
            const hangs = near < y - WorldEnvironment.BANK_FROM_M - RoadMesh.APRON_UNDER_M;
            if (hangs && (facesRideWall(x, y, z, ox, oz) || byRideWall(x, y, z))) return null;
            let run = 0.1, land = landDrawn(x + ox * run, z + oz * run);
            for (let o = 0.25; o <= WorldEnvironment.SIDE_BANK_M; o += 0.25) {
                const px = x + ox * o, pz = z + oz * o, at = inBand(px, pz) ? null : landDrawn(px, pz);
                if (at === null) break;
                run = o;
                land = at;
                if (y - RoadMesh.APRON_UNDER_M - o * RoadMesh.BATTER <= at) break;
            }
            if (land === null) return null;
            const p = [x + ox * run, Math.min(y - RoadMesh.APRON_UNDER_M, land - 0.2), z + oz * run];
            if (this.tubeSpanned(p[0], p[2], p[1], y) || this.sideTubeAt(p[0], p[2], p[1], y - 0.5)) return null;
            return { hangs, p };
        };
        // A side road's edge that faces the ride's wall across a cleft: its wall plan leaves the wall out there
        // (RoadMesh.wallPlan), after its runs are judged, so the wall's other runs stand as they did
        if (!aprons) foot.facesRide = facesRideWall;
        // and one with no slope from it: that, or an edge by the ride's verge beside the ride's wall (byRideWall)
        if (!aprons) foot.byRideWall = (x, y, z, ox, oz) => facesRideWall(x, y, z, ox, oz) || byRideWall(x, y, z);

        // Where a side road's wall would stand, before the rule that leaves it out across a cleft (cleftAt reads it)
        // The ground that closes a narrow gap between the ride's row i and a side road beside it (cleftAt)
        if (aprons) foot.cleft = (i, sign, walled = true) => this.cleftAt(i, sign, walled);
        // Whether a side road's edge point stands in the ride's carriageway or its verge, with its coping over the
        // ride's surface there: the side road's walls keep out of the ride's road (RoadMesh.atMouth). Where a side road
        // leaves beside the ride, its wall stood in the ride's verge with its coping 0.28 to 0.38 m over it
        // (the ride's height there, or null)
        if (!aprons) foot.inRide = (x, y, z) => {
            let ride = null;
            this.carriageways.each(x, z, RoadSurface.VERGE_M, r => { if (r.road === -1 && r.depth >= -RoadSurface.VERGE_M && y + RoadMesh.COPING_UP_M > r.y + Carriageways.LOW_M && y < r.y + Carriageways.HEADROOM_M && (ride === null || r.y > ride)) ride = r.y; });
            return ride;
        };
        // The far edge of a junction's paving from a point (x, y, z) of the ride's carriageway edge, out along (ox, oz):
        // the last place within SIDE_GORE_REACH_M that lies on a side road at about the ride's height (as the side
        // road is drawn: WorldGround.sideRoadY), found without a gap wider than SIDE_GORE_M, or null with none. The
        // ride lays paving from its edge to there (RoadMesh.edgeWorks), under the side roads' ribbons: whatever lies
        // between the ride and a side road in a junction, and behind the piece that joins their walls, is road
        // With `turn` (the paving read between two of the ride's rows, RoadMesh.edgeWorks), a line square to the ride
        // that meets no side road is turned, up to SIDE_GORE_TURNS from square either way, and the paving goes out
        // along the turned line that meets one soonest, within SIDE_GORE_M of the edge: a side road that leaves at an
        // angle and falls away lies beside the ride at its height square to itself, but square to the ride it lies
        // farther out and under the step, and the land lay 1.4 m down in the corner between the two (leg 3's j35 by a
        // bridge, leg 4's j95 in the open, 0.3 m down over 4 m). Turned on every segment before the paving's far edge
        // came down to the land, its edges hung over the land elsewhere (overhangs 13 to 22 on the Gotthard leg); a
        // turned line that met a side road farther out than SIDE_GORE_M paved a corner beside a side road's slope and
        // left its side open (a flap on leg 2 at s 65)
        if (aprons) foot.gore = (x, y, z, ox, oz, turn = false) => {
            const square = scan(x, y, z, ox, oz);
            if (square || !turn) return square;
            let best = null;
            for (const a of WorldEnvironment.SIDE_GORE_TURNS) {
                const c = Math.cos(a), s = Math.sin(a);
                const got = scan(x, y, z, ox * c - oz * s, ox * s + oz * c);
                if (got && got.nearD <= WorldEnvironment.SIDE_GORE_M && (best === null || got.nearD < best.nearD)) best = got;
            }
            return best;
        };
        // A place `a` metres out from the ride's edge beside a junction, for the corner's asphalt: {p, f}. `f` is how far the
        // place lies outside the ride and the side roads joined by a curve of CORNER_M (under 0: inside; the joined shape of
        // two distances, whatever the angle between the roads), and `p` lies at the height between the two edges. `y`: the
        // ride's edge. One shape for the whole corner: the paving was laid out line by line to wherever a side road was met,
        // and left flaps and islands of asphalt on the grass at nearly every junction
        {
            const R = WorldEnvironment.CORNER_M;
            // (a side road's height is the one it is ridden and drawn at, or `own` where its own works ask before it is drawn: the
            // map's, which the junction holds it away from, lay up to 0.9 m over it, and the asphalt with it)
            // (only at a place on the side road itself: read round it too, the asphalt came down at the ride's edge beside a lower
            // side road, and a dark crack ran along the ride)
            const beneath = (x, y, z) => { const side = this.ground.sideRoadY(x, z); return side !== null && y > side - 0.1 && y < side + 3 ? side : null; };
            const corner = (x, y, z, a, own = null, by = null) => {
                // (at the height of the ride's nearest edge: in a steep bend that is not the one the place is read from, and the
                // asphalt lay up to 0.2 m too deep, under the grass, lookout-andermatt km 11.98)
                // (`by`: the nearest place of the ride's middle, where a side road's own works ask. Without it they read the curve of
                // two roads that meet, 0.7 m short of the wider one laid between two that run side by side, and that road's ground
                // stood in the asphalt as a ragged wedge of grass, airolo-lookout km 5.2)
                let ride = by;
                if (own === null && a > 0) {
                    let edge = a + 0.3, high = null;
                    this.carriageways.each(x, z, edge, r => { if (r.road === -1 && -r.depth < edge && Math.abs(r.y - y) <= WorldEnvironment.SIDE_GORE_RISE_M) { edge = -r.depth; high = r.y; ride = { x: r.x, z: r.z }; } });
                    if (high !== null) { a = Math.max(0, edge); y = high; }
                }
                let b = Infinity, at = null, beside = null;
                this.carriageways.each(x, z, R, r => {
                    if (-r.depth >= b) return;
                    const far = Math.hypot(r.x - x, r.z - z) || 1, on = Math.min(1, (Math.max(-r.depth, 0) + 0.2) / far), px = x + (r.x - x) * on, pz = z + (r.z - z) * on;
                    const rides = own === null ? this.ground.sideRoadY(px, pz, 0.3) : own;
                    if (rides === null || Math.abs(rides - y) > WorldEnvironment.SIDE_GORE_RISE_M + 0.1 * a) return;
                    b = -r.depth;
                    at = { x: px, z: pz, y: rides };
                    beside = { x: r.x, z: r.z };
                }, true);
                if (!at) { const mid = y - RoadMesh.PAVING_UNDER_M, under = beneath(x, mid, z); return { p: [x, under === null ? mid : Math.min(mid, under - WorldEnvironment.SIDE_GORE_NEAR_M), z], f: a + 0.01 }; }
                const drawn = own === null ? this.sideDrawnY(at.x, at.z, at.y) : null, side = drawn === null || (drawn > at.y && drawn < at.y + 0.15) ? at.y : drawn;
                // (as drawn: between the arms of a hairpin the ridden height is the lower arm's, and the asphalt lay under the
                // grass there, lookout-andermatt km 11.98)
                const round = WorldEnvironment.cornerOut(a, b, ride && beside ? WorldEnvironment.cornerRadius(x, z, ride, beside) : R);
                const share = b <= 0 ? 1 : a / (a + b);
                const mid = (y - RoadMesh.PAVING_UNDER_M) * (1 - share) + (side - WorldEnvironment.SIDE_GORE_NEAR_M) * share, under = beneath(x, mid, z);
                return {
                    // (never over a side road that lies lower there: one that falls away beside the ride had the corner's asphalt
                    // across it, up to 0.9 m up)
                    p: [x, under === null ? mid : Math.min(mid, under - WorldEnvironment.SIDE_GORE_NEAR_M), z],
                    // (on under the side road as far as the grid reaches: a road's end is square as drawn and round as it is
                    // measured, and between the two lay a hole in the asphalt, leg 14's j4)
                    f: round + 0.01
                };
            };
            corner.radius = R;
            if (aprons) foot.corner = corner;
            // (a side road's surface as drawn, on its carriageway and one step of the asphalt's grid past it)
            foot.sideDrawn = (x, y, z) => (this.ground.sideRoadY(x, z, RoadMesh.CORNER_STEP_M) === null ? null : this.sideDrawnY(x, z, y));
            // Whether ground at this height would lie on a side road or its verge
            foot.sideBelow = (x, y, z) => {
                const side = this.ground.sideRoadY(x, z, RoadMesh.SIDE_UNDER_REACH_M);
                return side !== null && y > side - 0.1 && y < side + 3 ? side : null;
            };
            // The map's height of a side road's carriageway under a place that lies under that road as drawn, or null: a junction
            // holds the road up to SIDE_MAPPED_M over it, and the ground under it keeps under both (what reads the map's height,
            // another road's structures and the check on them, found that ground standing in the road)
            // (not on a far section: its edge, brought down so, hung open over the land)
            foot.far = far;
            if (!far) foot.sideMapped = (x, y, z) => {
                const side = this.ground.sideRoadY(x, z);
                if (side === null || y >= side) return null;
                let low = null;
                this.carriageways.each(x, z, 0, r => { if (r.y < y && y - r.y < WorldEnvironment.SIDE_MAPPED_M && (low === null || r.y < low)) low = r.y; }, true);
                return low;
            };
            // Whether a place lies under a side road, up to `reach` past its carriageway, or under the ride
            foot.underSide = (x, y, z, reach) => {
                const side = this.ground.sideRoadY(x, z, reach);
                if (side !== null && y < side && y > side - 1.5) return true;
                const ride = this.rideSurfaceAt(x, z, y);
                return ride !== null && y < ride;
            };
            foot.sideOver = (x, y, z) => {
                const side = this.ground.sideRoadY(x, z, RoadSurface.VERGE_M);
                return side !== null && y > side - 0.15 && y < side + 3;
            };
            // The height of that asphalt over a place of a side road's own works near height `y`, or null where none lies:
            // the ground under its verge keeps under it too ({y, f}: `f` how far outside the asphalt the place lies, where that is
            // under CORNER_FINE_M)
            foot.cornerAt = (x, y, z) => {
                let a = Infinity, edge = null, i = -1, by = null;
                this.carriageways.each(x, z, R, r => { if (r.road === -1 && -r.depth < a && Math.abs(r.y - y) <= 1) { a = -r.depth; edge = r.y; i = r.i; by = { x: r.x, z: r.z }; } });
                if (edge === null || (this.route.points[i].bits | this.route.points[i + 1].bits) & 7) return null;
                const at = corner(x, edge, z, Math.max(0, a), y, by);
                if (at.f >= RoadMesh.CORNER_FINE_M) return null;
                // (and under another side road there: this one's bank stood 0.2 m over it at a wall's end, goeschenen-susten
                // km 16.19)
                // (by the map: this is laid before that road is, which the junction then holds at the ride's height)
                let on = false;
                this.carriageways.each(x, z, 0, r => { on = on || (r.road !== -1 && r.depth > 0.1 && Math.abs(r.y - y) <= WorldEnvironment.SIDE_GORE_RISE_M); });
                return { y: on ? Math.min(at.p[1], edge - RoadMesh.PAVING_UNDER_M) : at.p[1], f: at.f };
            };
        }
        const scan = (x, y, z, ox, oz) => {
            let last = 0, lastY = null, near = null, nearD = 0;
            const under = [];
            // (the first gap counts the ride's verge, as the junction check reads the ride's drawn edge: a side road
            // 4.25 m past the verge, 5 m past the carriageway, was left unpaved at km 11.0)
            for (let d = 0.5; d <= WorldEnvironment.SIDE_GORE_REACH_M && d - last <= WorldEnvironment.SIDE_GORE_M + (near === null ? RoadSurface.VERGE_M : 0); d += 0.5) {
                const px = x + ox * d, pz = z + oz * d;
                // (never on over another leg of the ride)
                if (lastY !== null && d > 1 && this.rideSurfaceAt(px, pz, y) !== null) break;
                // (a side road's band only: a stop's area lays its own mouth out to the carriageway, StopArea)
                let side = this.ground.sideSegmentY(px, pz);
                if (side === null) continue;
                // (as its ribbon is drawn, where it is: held under the ride and laid across its own slope, the ribbon lay
                // up to 0.17 m under the centre-line height the physics reads at its edge, and the paving over it)
                const drawn = this.sideDrawnY(px, pz, side);
                if (drawn !== null) side = drawn;
                // Only while the side road stands at the ride's height (in the band and at the foot of its ramp): past
                // that the two are two roads again, each with its own edge
                if (y - side > WorldEnvironment.SIDE_GORE_STEP_M || side - y > WorldEnvironment.SIDE_GORE_RISE_M) break;
                // (where it first meets the side road, at that road's drawn height: the paving comes up to it there)
                let low = side;
                this.carriageways.each(px, pz, 0, r => { if (r.depth >= 0 && Math.abs(r.y - y) <= 1.5 && r.y < low) low = r.y; }, true);
                // (under the road as drawn, not as the importer gives it: where the importer's height falls away from the
                // drawn one, laid under that, the paving lay up to 0.9 m under both roads, a pit between them)
                if (near === null) { near = [px, Math.min(y, side) - WorldEnvironment.SIDE_GORE_NEAR_M, pz]; nearD = d; }
                // (and SIDE_GORE_TUCK_M on under the road at its own height: `under`)
                if (!under.length && near && d - nearD >= WorldEnvironment.SIDE_GORE_TUCK_M) under.push({ d, p: [px, low - WorldEnvironment.SIDE_GORE_UNDER_M, pz] });
                last = d;
                lastY = lastY === null ? side : Math.min(lastY, side);
                // (under the importer's own height for that road too, where it lies lower: the structures' guard
                // reads a side road there, Carriageways)
                this.carriageways.each(px, pz, 0, r => { if (r.depth >= 0 && Math.abs(r.y - y) <= 1.5 && r.y < lastY) lastY = r.y; }, true);
            }
            // (under the side road where it stands over the ride: held at the ride's height, the paving lay under a side
            // road that climbs away beside the ride by up to SIDE_GORE_STEP_M more than its own depth, a dip between the
            // two roads)
            // `near`: the first place on the side road (RoadMesh.edgeWorks lays the paving up to it at that road's own
            // height, then on under the road; laid flat at the lowest of the road out to the far edge, it lay half a
            // metre under the ride's edge and the side road's near edge: the run-in's pit at km 14.08)
            if (lastY === null) return null;
            // (each point of `under` SIDE_GORE_UNDER_M under the road there as drawn or as the importer has it, the lower)
            const far = [x + ox * last, lastY - WorldEnvironment.SIDE_GORE_UNDER_M, z + oz * last];
            return Object.assign(far, { near, nearD, under: under.map(u => u.p) });
        };
        // Whether a side road's wall ends within reach of the place (x, y, z), the end of one of the ride's walls: the
        // two are joined there (wallJoins), and the ride lays no slope from its wall's end into the mouth
        if (aprons) foot.joined = (x, y, z) => {
            for (const runs of this.sideWalls.values()) {
                for (const run of runs) {
                    for (const p of [run.points[0], run.points[run.points.length - 1]]) if (Math.hypot(p[0] - x, p[2] - z) < WorldEnvironment.WALL_JOIN_M && Math.abs(p[1] - y) <= 1) return true;
                }
            }
            return false;
        };
        // (no road's wall on a dam's crest: the dam's face and railing stand there, and a crest road's wall at the face's
        // top cut the land in front of it up to its foot, a bank of land over Räterichsboden's downstream face)
        // (only where the dam's top carries the road: a wall whose road stands well over the dam beside it, the crest
        // road's ramp down Räterichsboden's east wing, keeps its wall, else its ends hung over the pit)
        const onCrest = (x, y, z, ox, oz) => {
            if (this.dams === null || !this.dams.dams.length) return false;
            // (at the road's edge, half a metre out or up to 2 m in: a row cut short at the ride's verge leaves the point out off the
            // dam, and a piece of wall stood there between two on the crest, its ends hung over the pit)
            for (const d of [0.5, 0, -1, -2]) {
                const top = this.dams.heightAt(x + ox * d, z + oz * d);
                if (top !== null && y - top <= WorldEnvironment.CREST_CARRY_M) return true;
            }
            return false;
        };
        foot.wall = (x, y, z, ox, oz, forced = false, on = false) => onCrest(x, y, z, ox, oz) ? null : wall(x, y, z, ox, oz, on) || (forced && !(aprons && atMouth(x, y, z, ox, oz)) ? { y: wallFoot(x, z, ox, oz, y, landLow(x + ox * 0.1, z + oz * 0.1)) } : null);
        return foot;
    }

    // The land drawn at full detail at (x, z): `raw(x, z)` the tile's own triangles, until the land is cut to the walls
    landAt(x, z, raw) {
        const m = WorldData.TILE_M;
        const key = `${Math.floor(x / m)},${Math.floor(z / m)}`;
        const tile = this.data.tile(key);
        const cuts = tile ? this.cutsOf(key) : null;
        return cuts ? TerrainMesh.heightAt(tile, x, z, cuts) : raw(x, z);
    }

    // The cuts of a tile's land to the retaining walls that cross it (TerrainMesh.cuts), or null: made when first
    // asked for from the walls of the ride's sections and of the side chunks here, and again when those change
    // The same in steps (TerrainMesh.cutsSteps). The walls near the tile are read at once, under the same guard against
    // reading itself as the whole one has; the cut is then made a piece at a time, and a reader that asks for the tile
    // meanwhile has it made whole, which is the one kept
    *cutsOfSteps(key) {
        if (this.cutCache.has(key)) return this.cutCache.get(key);
        const tile = this.data.tile(key);
        if (!tile) return null;
        this.cutCache.set(key, null);
        const roadOver = this.roadOverFn || (this.roadOverFn = (ax, az, bx, bz) => {
            let high = -Infinity;
            const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
            for (let k = 1; k <= steps; k++) this.carriageways.each(ax + ((bx - ax) * k) / steps, az + ((bz - az) * k) / steps, RoadSurface.VERGE_M, r => { if (r.y > high) high = r.y; });
            return high;
        });
        const runs = this.wallRunsNear(tile), pits = this.pitsNear(tile);
        this.cutCache.delete(key);
        const cuts = yield* TerrainMesh.cutsSteps(tile, runs, this.nearTile, roadOver, pits);
        if (this.cutCache.has(key)) return this.cutCache.get(key);
        this.cutCache.set(key, cuts);
        return cuts;
    }

    // The land's cut of each tile under a box [x0, z0, x1, z1] made ahead, each in steps (cutsOfSteps): a road or a
    // tile's scenery reads the land there, and a cut made at once in the middle of one was its longest step
    *cutsNear(box) {
        if (!box || !this.streamer) return;
        const m = WorldData.TILE_M, pad = RoadSurface.VERGE_M + 30;
        for (let tx = Math.floor((box[0] - pad) / m); tx <= Math.floor((box[2] + pad) / m); tx++) {
            for (let tz = Math.floor((box[1] - pad) / m); tz <= Math.floor((box[3] + pad) / m); tz++) {
                const key = `${tx},${tz}`;
                if (this.cutCache.has(key) || !this.data.tile(key)) continue;
                yield* this.cutsOfSteps(key);
            }
        }
    }

    // The land a tile's retaining walls cut (TerrainMesh.cuts), kept until the walls near it change (dropCuts).
    // Nothing the walls are planned from reads the cut land; were it asked for meanwhile, it is the nodes' own. The
    // highest road surface between two points is read every metre and a half (a road's carriageway and verge), not at
    // the first point itself: a node just outside the edge of the road its wall holds up
    cutsOf(key) {
        return WorldStreamer.drain(this.cutsOfSteps(key));
    }

    // The retaining walls' top lines within reach of a tile (RoadMesh.wallRuns): the ride's, a run that goes on from
    // one section into the next joined into one, and the side roads' of the chunks here
    wallRunsNear(tile) {
        const m = WorldData.TILE_M, reach = TerrainMesh.CUT_TAPER_M + 30;
        const x0 = tile.tx * m - reach, z0 = tile.tz * m - reach, x1 = (tile.tx + 1) * m + reach, z1 = (tile.tz + 1) * m + reach;
        const near = box => box && box[2] >= x0 && box[0] <= x1 && box[3] >= z0 && box[1] <= z1;
        const ride = [];
        if (!this.streamer) return [];
        for (const section of this.streamer.sections) if (near(section.bbox)) ride.push(...this.rideWalls(section.index).runs);
        // (a viaduct's faces cut the land as walls do, on from the walls at its ends: WorldEnvironment.viaductOf)
        for (const via of this.viaducts || []) if (near(via.box)) ride.push(...via.lines);
        const at = p => `${Math.round(p[0] * 1000)},${Math.round(p[2] * 1000)}`;
        // (every run's two ends named once: named again for each pair of runs, 23 ms in one frame where walls are many)
        const starts = new Map(), ends = new Map();
        for (const run of ride) {
            starts.set(`${run.key}|${at(run.points[0])}`, run);
            const end = `${run.key}|${at(run.points[run.points.length - 1])}`;
            (ends.get(end) || ends.set(end, []).get(end)).push(run);
        }
        const joined = new Set();
        const out = [];
        for (const run of ride) {
            if (joined.has(run)) continue;
            // Not the first piece of its wall when another ends where it starts
            if ((ends.get(`${run.key}|${at(run.points[0])}`) || []).some(other => other !== run)) continue;
            const whole = { key: run.key, owner: -1, points: run.points.slice(), out: run.out.slice() };
            for (let next = starts.get(`${run.key}|${at(whole.points[whole.points.length - 1])}`); next && next !== run && !joined.has(next); next = starts.get(`${run.key}|${at(whole.points[whole.points.length - 1])}`)) {
                joined.add(next);
                whole.points.push(...next.points.slice(1));
                whole.out.push(...next.out.slice(1));
            }
            out.push(whole);
        }
        for (const runs of this.sideWalls.values()) for (const run of runs) if (near(run.box)) out.push(run);
        return out;
    }

    // The ends of the ride's retaining walls within `reach` of a box ([x0, z0, x1, z1]): [{p, foot, out, run, seg}] (`seg`
    // the run's segment at that end), a run that goes on from one section into the next read as one. The keys its plans
    // were made without go into `missing`
    rideWallEnds(box, reach, missing = null) {
        if (!this.streamer || !box) return [];
        const at = p => `${Math.round(p[0] * 1000)},${Math.round(p[2] * 1000)}`;
        const ends = new Map();
        for (const section of this.streamer.sections) {
            const b = section.bbox;
            if (!b || b[2] < box[0] - reach || b[0] > box[2] + reach || b[3] < box[1] - reach || b[1] > box[3] + reach) continue;
            const walls = this.rideWalls(section.index);
            if (missing) for (const key of walls.missing) missing.add(key);
            for (const run of walls.runs) {
                for (const i of [0, run.points.length - 1]) {
                    const id = `${run.key}|${at(run.points[i])}`;
                    // Two runs' ends at one place are one wall that goes on
                    if (ends.has(id)) ends.set(id, null);
                    else ends.set(id, { p: run.points[i], foot: run.foot[i], out: run.out[i], run, seg: i ? i - 1 : 0 });
                }
            }
        }
        return [...ends.values()].filter(Boolean);
    }

    // The parapet between the end of a side road's wall, where it carries one, and the end of a deck's beside it (RoadMesh
    // `railEnds`): the deck's stands at the carriageway's edge and the wall's a little farther out, and the two stood a
    // step apart with a gap between them (km 2.0 of leg 4, the motorway over the ride). A parapet alone: the deck's own end
    // closes what is under it. [{pa, pb, o}]
    // (and between the parapets of two decks that go on one from the other, their edges up to DECK_STEP_M apart at the node:
    // [{pa, pb, o}])
    static get DECK_STEP_M() { return 1.6; }
    static deckSteps(ends, others = []) {
        const out = [], used = new Set();
        for (const end of ends) {
            if (used.has(end)) continue;
            let best = null, bestD = WorldEnvironment.DECK_STEP_M;
            for (const other of ends.concat(others)) {
                if (other === end || used.has(other) || other.owner === end.owner) continue;
                const d = Math.hypot(other.p[0] - end.p[0], other.p[2] - end.p[2]);
                if (d < bestD && d > 0.05 && Math.abs(other.p[1] - end.p[1]) < 0.4 && other.o[0] * end.o[0] + other.o[1] * end.o[1] > 0.7) { best = other; bestD = d; }
            }
            if (!best) continue;
            used.add(end).add(best);
            // (square to the piece, on the side both parapets face: along the piece it had no thickness)
            const dx = (best.p[0] - end.p[0]) / bestD, dz = (best.p[2] - end.p[2]) / bestD, side = -dz * end.o[0] + dx * end.o[1] >= 0 ? 1 : -1;
            const key = [end, best].map(q => `${q.owner}:${q.p.map(v => Math.round(v * 10))}`).sort().join('|');
            out.push({ k: 0, owner: Number.isInteger(best.owner) ? best.owner : end.owner, mixed: !!end.wall !== !!best.wall, pa: end.p, pb: best.p, o: [-dz * side, dx * side], key, ...(best.chunk !== undefined && best.owner > end.owner ? { elsewhere: best.chunk } : {}) });
        }
        return out;
    }

    deckJoins(walls, ends, taken = []) {
        const rails = [];
        for (const run of walls) {
            if (!(run.owner >= 0) || run.points.length < 2 || !ends.length || !WorldData.SLIP_KINDS.has(this.data.edges[run.owner].cls)) continue;
            for (const i of [0, run.points.length - 1]) {
                const a = run.points[i];
                if (this.runParapet(run, i ? i - 1 : 0) && !taken.some(t => t.a === a || t.b === a)) rails.push({ owner: `wall ${run.owner}`, p: a, o: run.out[i], wall: true });
            }
        }
        return WorldEnvironment.deckSteps(rails, ends.map(end => ({ ...end, chunk: undefined }))).filter(step => step.mixed);
    }

    // Where a side road's wall ends within WALL_JOIN_M of the end of one of the ride's walls, at about its height, a
    // piece of wall joins the two (RoadMesh.wallJoin): at a junction on a bank the ride's wall stops at the mouth and
    // the side road's starts where its edge is clear of the ride, and between them the bank showed, a wedge of land
    // between two stone faces. `walls` are the side roads' runs (RoadMesh.wallRuns), `box` their chunk's
    wallJoins(walls, box, missing = null, chunk = null) {
        const reach = WorldEnvironment.WALL_JOIN_M;
        const ride = walls.length ? this.rideWallEnds(box, reach + 60, missing) : [];
        const out = [], used = new Set();
        // (it faces the way the two runs do, square to its own line; with a parapet where both walls carry theirs to
        // the ends it joins: RoadMesh.edgeWorks, parapetAt)
        const piece = (run, i, end, d) => {
            const a = run.points[i], dx = end.p[0] - a[0], dz = end.p[2] - a[2];
            const mx = run.out[i][0] + end.out[0], mz = run.out[i][1] + end.out[1];
            const side = -dz * mx + dx * mz >= 0 ? 1 : -1;
            return { a, b: end.p, footA: run.foot[i], footB: end.foot, outA: run.out[i], outB: end.out, o: [(-dz * side) / d, (dx * side) / d], parapet: this.runParapet(run, i ? i - 1 : 0) && this.runParapet(end.run, end.seg), owner: run.owner };
        };
        for (const run of walls) {
            if (!(run.owner >= 0) || !ride.length) continue;
            for (const i of [0, run.points.length - 1]) {
                const a = run.points[i];
                let best = null, bestD = reach;
                for (const end of ride) {
                    const d = Math.hypot(end.p[0] - a[0], end.p[2] - a[2]);
                    if (d < bestD && d > 0.05 && Math.abs(end.p[1] - a[1]) <= 1 && !used.has(end)) { best = end; bestD = d; }
                }
                if (!best) continue;
                used.add(best);
                out.push(piece(run, i, best, bestD));
            }
        }
        // Two side roads' walls that end at one node, each walled by its own road, are joined too, within
        // RoadMesh.NODE_WALL_M, where the two go on one from the other (each runs on past its end the way the piece runs,
        // facing the same side): each road's edge at the node lies where its own width and heading put it, and two walls
        // that end there stood up to 0.7 m apart with the verge's ground open over a drop of 9 m between them (leg 6's
        // side roads 421 and 423, a world-spikes flap of 4.2 m). Two walls back to back across a node are not one wall:
        // a piece between them turned 179 degrees (a world-spikes jog and two folds, leg 13's side roads 614 and 615).
        // The road of the higher id draws the piece, so it is drawn once, from this chunk's walls and those of the side
        // chunks drawn round it; a chunk that finds the end of a higher road's wall in a chunk drawn before it, with no
        // piece drawn there yet, has that chunk built again (`sideJoined`)
        const sideEnds = [];
        const endsOf = (list, k) => {
            for (const run of list) {
                if (!(run.owner >= 0) || run.points.length < 2) continue;
                for (const i of [0, run.points.length - 1]) {
                    const p = run.points[i], q = run.points[i ? i - 1 : 1], len = Math.hypot(p[0] - q[0], p[2] - q[2]) || 1;
                    sideEnds.push({ p, i, foot: run.foot[i], out: run.out[i], run, seg: i ? i - 1 : 0, owner: run.owner, chunk: k, way: [(p[0] - q[0]) / len, (p[2] - q[2]) / len] });
                }
            }
        };
        endsOf(walls, chunk);
        for (const [k, list] of this.sideWalls) if (k !== chunk) endsOf(list, k);
        const goesOn = (a, b, d) => {
            const ux = (b.p[0] - a.p[0]) / d, uz = (b.p[2] - a.p[2]) / d;
            return a.way[0] * ux + a.way[1] * uz > 0 && -(b.way[0] * ux + b.way[1] * uz) > 0 && a.out[0] * b.out[0] + a.out[1] * b.out[1] > 0.5;
        };
        const joinKey = (a, b) => `${a.owner}|${b.owner}|${Math.round(a.p[0] * 10)},${Math.round(a.p[2] * 10)}`;
        this.sideJoined = this.sideJoined || new Set();
        for (const a of sideEnds) {
            if (a.chunk !== chunk || out.some(j => j.a === a.p)) continue;
            for (const b of sideEnds) {
                if (b.owner === a.owner || b.chunk === chunk && b.owner > a.owner) continue;
                const d = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
                if (!(d > 0.05 && d < RoadMesh.NODE_WALL_M && Math.abs(b.p[1] - a.p[1]) <= RoadMesh.NODE_WALL_M) || used.has(b) || !goesOn(a, b, d)) continue;
                if (b.owner > a.owner) {
                    // (the other road's chunk draws it: built before this one's walls stood, it is built again)
                    if (!this.sideJoined.has(joinKey(b, a)) && this.streamer && this.sideMeshes.has(b.chunk)) {
                        this.streamer.enqueue(`works:side:${b.chunk}`, 0, () => {
                            const held = this.streamer.sides.get(b.chunk);
                            return this.sideMeshes.has(b.chunk) ? this.buildSideSteps(b.chunk, held ? held.near : '', true) : null;
                        });
                    }
                    continue;
                }
                used.add(b);
                this.sideJoined.add(joinKey(a, b));
                // (a stone parapet where both walls carry a stone one to the ends it joins: with none, the parapet's line
                // broke at the node and the bare coping ran on past both ends, world-parapets on the shipped stage's
                // side roads 303 and 308. None where either wall's guard is a steel rail: a stone parapet on the piece
                // stood 1.3 m over the rail walls' copings, a world-spikes stray)
                const stoneGuard = run => !run.style || (StructureStyles.WALLS[run.style] || {}).guard !== 'rail';
                const joined = piece(a.run, a.i, b, d);
                out.push({ ...joined, parapet: joined.parapet && stoneGuard(a.run) && stoneGuard(b.run) });
                break;
            }
        }
        return out;
    }

    // The walls of a side chunk as its edge works drew them. The land of the tiles they cross is cut again when they change
    setSideWalls(k, runs) {
        const sign = list => list.map(run => run.points.map(p => `${Math.round(p[0] * 100)},${Math.round(p[2] * 100)}`).join(' ')).join('|');
        const old = this.sideWalls.get(k) || [];
        for (const run of runs) {
            run.box = [Infinity, Infinity, -Infinity, -Infinity];
            for (const p of run.points) { run.box[0] = Math.min(run.box[0], p[0]); run.box[1] = Math.min(run.box[1], p[2]); run.box[2] = Math.max(run.box[2], p[0]); run.box[3] = Math.max(run.box[3], p[2]); }
        }
        if (sign(old) === sign(runs)) return;
        this.faceStamp++;
        this.sideStamp = (this.sideStamp || 0) + 1;
        if (this.cleftRows) this.cleftRows.clear();
        if (runs.length) this.sideWalls.set(k, runs);
        else this.sideWalls.delete(k);
        for (const run of old.concat(runs)) this.dropCuts(run.box);
    }

    // The land's cuts under a box ([x0, z0, x1, z1]) are made again, and the tiles drawn there at full detail with them
    dropCuts(box) {
        const m = WorldData.TILE_M, reach = TerrainMesh.CUT_TAPER_M + 30;
        for (let tx = Math.floor((box[0] - reach) / m); tx <= Math.floor((box[2] + reach) / m); tx++) {
            for (let tz = Math.floor((box[1] - reach) / m); tz <= Math.floor((box[3] + reach) / m); tz++) {
                const key = `${tx},${tz}`;
                if (!this.cutCache.has(key)) continue;
                this.cutCache.delete(key);
                // After what is still to arrive (the chunks beside this one change the same tiles): once, at the end
                this.streamer.enqueue(`cut:${key}`, WorldEnvironment.LATER, () => {
                    const state = this.streamer.tiles.get(key);
                    return state && state.lod === 0 && this.tileMeshes.has(key) && this.data.tile(key) ? this.buildTileSteps(key, 0) : null;
                });
            }
        }
        // and the ride's works that stand on that land (a slope's foot, a wall's), and what stands on it
        this.reworkRoads(box, reach);
        this.restandScenery(box, reach);
    }

    // The ride's sections within `reach` of a box are built again, once, after what is still to arrive
    reworkRoads(box, reach = 30) {
        if (!this.streamer || !box) return;
        for (const section of this.streamer.sections) {
            const b = section.bbox;
            if (!b || !this.roadMeshes.has(section.index) || b[2] < box[0] - reach || b[0] > box[2] + reach || b[3] < box[1] - reach || b[1] > box[3] + reach) continue;
            this.streamer.enqueue(`works:road:${section.index}`, WorldEnvironment.LATER, () => {
                const held = this.streamer.roads.get(section.index);
                return held && this.roadMeshes.has(section.index) ? this.buildRoadSteps(section, held.lod) : null;
            });
        }
    }

    // Per-vertex hold of a side ribbon (RoadMesh.sideRoad holdY): each vertex of a row in the ride's band, and of the
    // row where the road leaves it, stands SIDE_UNDER_M under the ride's surface at its own place (the ride falls along
    // its length, so across an oblique side road its edge is not level: a row held level across met it at one point)
    // Only the rows holdSide held (`held`) reach into the band, so the rest are not looked at.
    // Two side roads of one junction both lie in the band: each takes its own depth under the ride (sideDepth: one of
    // four depths SIDE_DEPTH_STEP_M apart), or the two ribbons lay in one plane and flickered
    sideHold(edge = null) {
        const under = WorldEnvironment.SIDE_UNDER_M + (edge === null ? 0 : this.sideDepth(edge)) * WorldEnvironment.SIDE_DEPTH_STEP_M;
        return (x, y, z, row) => {
            // (a row held to a side road with the right of way at a node, sideNodeHold: each point on that road's
            // surface where it lies in its carriageway. A row is level across, and one that crosses a road on its grade
            // stood up to 0.27 m off it at its ends: leg 1 km 2.7)
            if (!row.held) {
                if (row.onNode === undefined) return y;
                const on = this.sideNodeSurface(edge, row.onNode, x, z);
                return on === null ? y : on + (y - row.y) - WorldEnvironment.SIDE_NODE_UNDER_M;
            }
            // (the depth only under the ride's carriageway, where its ribbon covers the side roads: at the ride's edge
            // and past it every side road meets the ride's surface SIDE_UNDER_M under it, whatever its depth. Held its
            // depth under there too, the land, the ride's edge and the other road's ribbon at a mouth stood within
            // 2 cm of world-meets' limits one way or the other by the depth a side road drew, gadmen-innertkirchen j91
            // and j58, goeschenen-susten j85)
            const on = this.rideSurfaceAt(x, z, y), low = on === null ? this.rideBesideAt(x, z, y) : on;
            if (low === null) return y;
            const below = on === null ? WorldEnvironment.SIDE_UNDER_M : under;
            // (and, off the ride's own surface, never into a dam's top, as holdSideSteps: half the crest's sink over
            // it at least. On the ride's surface it stays under the ride: world-meets `overlaps`)
            // (nor within CREST_CARRY_M of the ride's verge, where the physics reads the ride's edge: world-ground-drawn)
            const clear = on === null && this.dams && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => this.damRoadAt(x + dx * WorldEnvironment.CREST_CARRY_M, z + dz * WorldEnvironment.CREST_CARRY_M, 'ride') === null);
            const top = clear ? this.dams.heightAt(x, z) : null;
            return top === null ? low - below : Math.max(low - below, top + WorldDams.ROAD_SINK_M / 2);
        };
    }

    // The depth (0 to 3) a side road takes under the ride where it is held (sideHold): each side road takes a depth
    // that none of the side roads with an end within SIDE_DEPTH_NEAR_M of one of its own has taken (a junction's other
    // side roads, the next piece of its own road, a junction a few metres along the ride), given in the order of the
    // edges. It was the edge's id modulo 6, then 4: a re-import that dropped four dead-end bridges
    // renumbered the edges, and the Tremola's two side roads at Airolo's first junction took one depth and lay in one
    // plane under the ride
    sideDepth(edgeId) {
        if (!this.sideDepths) {
            const depths = this.sideDepths = new Map(), graph = this.graph, nodes = graph && graph.nodes;
            if (!nodes || !nodes.x) return ((edgeId % 4) + 4) % 4;
            const near = WorldEnvironment.SIDE_DEPTH_NEAR_M, hash = new Map();
            const cell = (x, z) => `${Math.floor(x / near)},${Math.floor(z / near)}`;
            const sides = graph.edges.filter(e => !e.onRide);
            for (const e of sides) for (const n of [e.a, e.b]) {
                const key = cell(nodes.x[n], nodes.z[n]);
                (hash.get(key) || hash.set(key, []).get(key)).push([nodes.x[n], nodes.z[n], e.id]);
            }
            for (const e of sides) {
                const taken = [];
                const seen = new Set();
                for (const n of [e.a, e.b]) {
                    const x = nodes.x[n], z = nodes.z[n], cx = Math.floor(x / near), cz = Math.floor(z / near);
                    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
                        for (const [ox, oz, id] of hash.get(`${i},${j}`) || []) {
                            if (id === e.id || seen.has(id) || !depths.has(id) || Math.hypot(ox - x, oz - z) > near) continue;
                            seen.add(id);
                            taken.push(depths.get(id));
                        }
                    }
                }
                // (the depth no neighbour has taken, else the one fewest have, the second first: a road alone at its
                // junction is held 5.5 cm under, and a neighbour one depth over or under it. Held 3 cm under, a side road
                // that climbs out of the ride stood 0.2 m over the ground the physics reads beside it, susten-gadmen
                // s 28 423; held deeper, its ribbon stood more than 0.15 m from the ride's, world-meets `overlaps`)
                const order = [1, 0, 2, 3], uses = order.map(d => taken.filter(t => t === d).length);
                const best = order[uses.indexOf(Math.min(...uses))];
                depths.set(e.id, best);
            }
        }
        const depth = this.sideDepths.get(edgeId);
        return depth === undefined ? ((edgeId % 4) + 4) % 4 : depth;
    }

    // Whether a paved or road surface is drawn at (x, z) over or within `tolM` under `y`: a road's ribbon, a
    // junction's paving (the works' group 3), a stop's hard standing; or the ground the works lay (group 0) over `y`.
    // The ground cover grows on none of them
    // (GroundCover.site). Each mesh is read once into a grid of its triangles. `lay` is given by one who may stand on the
    // works' ground: that is then no paving, and lay.y is its height (null where none is laid)
    // `near` (pavedNear) is what is drawn round the place, for one who asks of many places close together
    pavedAt(x, z, y, tolM = 0.3, lay = null, near = this.pavedNear(x, z, x, z)) {
        const covers = (grid, low = y - tolM, on = null) => {
            for (const ref of grid.hash.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4)) || []) {
                const h = WorldEnvironment.triY(grid.tris, ref, x, z);
                if (h === null) continue;
                if (!(h > low && h < y + 2)) continue;
                if (!on) return true;
                if (on.y === null || h > on.y) on.y = h;
            }
            return false;
        };
        if (lay) lay.y = null;
        // (and the ground the works lay, group 0, where it lies over the land: a tuft grew under it and through it)
        for (const { grid, laid } of near) if (laid ? covers(grid, y + 0.05, lay) : covers(grid)) return true;
        return false;
    }

    // The grids pavedAt reads that reach into a box of the land now, in the order it reads them: walking the whole of the
    // road's meshes for each place took more than half the time of the roadside's plants
    pavedNear(x0, z0, x1, z1) {
        if (!this.pavedCache) this.pavedCache = new Map();
        const out = [];
        const gridOf = (mesh, groups) => this.triGrid(this.pavedCache, mesh, groups);
        const take = (grid, laid, ribbon = false) => {
            const b = grid.box;
            // (a centimetre's grace, more than covers' own)
            if (b[0] - 0.01 <= x1 && b[2] + 0.01 >= x0 && b[1] - 0.01 <= z1 && b[3] + 0.01 >= z0) out.push({ grid, laid, ribbon });
        };
        const whole = o => () => [[0, o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count]];
        const look = o => {
            if (!o.isMesh || !o.geometry || !o.visible) return;
            if (o.name === 'road-works') {
                take(gridOf(o, () => (o.geometry.groups || []).filter(g => g.materialIndex === 3).map(g => [g.start, g.count])), false);
                take(this.worksGround(o), true);
            } else if (/road-(ribbon|side)/.test(o.name)) take(gridOf(o, whole(o)), false, o.name === 'road-ribbon');
        };
        for (const group of this.roadMeshes.values()) group.traverse(look);
        for (const group of this.sideMeshes.values()) group.traverse(look);
        for (const mesh of this.stopMeshes || []) if (mesh.isMesh) take(gridOf(mesh, whole(mesh)), false);
        return out;
    }

    // The ground group (0) of a works mesh as a grid (pavedAt)
    worksGround(o) {
        const cache = this.worksGroundCache || (this.worksGroundCache = new Map());
        return this.triGrid(cache, o, () => (o.geometry.groups || []).filter(g => g.materialIndex === 0).map(g => [g.start, g.count]));
    }

    // The height at (x, z) of the triangle whose nine numbers start at `t[r]` (triGrid), or null beside it
    static triY(t, r, x, z) {
        const cx = t[r + 6], cz = t[r + 8], ax = t[r] - cx, az = t[r + 2] - cz, bx = t[r + 3] - cx, bz = t[r + 5] - cz;
        const d = bz * ax - bx * az;
        if (Math.abs(d) < 1e-9) return null;
        const a = (bz * (x - cx) - bx * (z - cz)) / d, b = (ax * (z - cz) - az * (x - cx)) / d, c = 1 - a - b;
        if (a < -1e-9 || b < -1e-9 || c < -1e-9) return null;
        return a * t[r + 1] + b * t[r + 4] + c * t[r + 7];
    }

    // The triangles of a mesh as drawn, or of its `groups` ([start, count] of each), by the 4 m cell they reach into:
    // {tris: nine numbers a triangle, hash: cell -> the first number of each, box: [x0, z0, x1, z1]}. Kept in `cache`
    // as long as the geometry is: with nothing let go, a ride's grids grew for as long as it was ridden
    triGrid(cache, mesh, groups) {
        const geometry = mesh.geometry, key = geometry.uuid;
        if (cache.has(key)) return cache.get(key);
        const pos = geometry.attributes.position, idx = geometry.index, cell = 4, hash = new Map(), v = new THREE.Vector3();
        const box = [Infinity, Infinity, -Infinity, -Infinity], ranges = groups();
        const tris = new Float64Array(ranges.reduce((sum, [, count]) => sum + Math.floor(count / 3), 0) * 9);
        let at = 0;
        mesh.updateMatrixWorld(true);
        for (const [start, count] of ranges) {
            for (let i = start; i + 2 < start + count; i += 3, at += 9) {
                let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
                for (let k = 0; k < 3; k++) {
                    v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld);
                    tris[at + k * 3] = v.x;
                    tris[at + k * 3 + 1] = v.y;
                    tris[at + k * 3 + 2] = v.z;
                    if (v.x < x0) x0 = v.x;
                    if (v.x > x1) x1 = v.x;
                    if (v.z < z0) z0 = v.z;
                    if (v.z > z1) z1 = v.z;
                }
                for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) {
                    for (let cz = Math.floor(z0 / cell); cz <= Math.floor(z1 / cell); cz++) {
                        const h = cx * 65536 + cz, held = hash.get(h);
                        if (held) held.push(at); else hash.set(h, [at]);
                    }
                }
                box[0] = Math.min(box[0], x0);
                box[1] = Math.min(box[1], z0);
                box[2] = Math.max(box[2], x1);
                box[3] = Math.max(box[3], z1);
            }
        }
        const grid = { hash, tris, box };
        cache.set(key, grid);
        const gone = () => {
            geometry.removeEventListener('dispose', gone);
            cache.delete(key);
        };
        geometry.addEventListener('dispose', gone);
        return grid;
    }

    // The height of the side roads' ribbons as drawn at (x, z), the one nearest `near` within 0.5 m, or null where no
    // ribbon of a resident chunk is drawn there. Each chunk's ribbons are read once into a grid of their triangles
    sideDrawnY(x, z, near) {
        if (!this.sideDrawnCache) this.sideDrawnCache = new Map();
        let best = null;
        for (const group of this.sideMeshes.values()) {
            group.traverse(o => {
                if (!o.isMesh || o.name !== 'road-side' || !o.geometry) return;
                const count = o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
                const grid = this.triGrid(this.sideDrawnCache, o, () => [[0, count]]);
                for (const ref of grid.hash.get(Math.floor(x / 4) * 65536 + Math.floor(z / 4)) || []) {
                    const y = WorldEnvironment.triY(grid.tris, ref, x, z);
                    if (y === null) continue;
                    if (Math.abs(y - near) <= 0.5 && (best === null || Math.abs(y - near) < Math.abs(best - near))) best = y;
                }
            });
        }
        return best;
    }

    // The rows a side road goes on as past the `end` ('a' or 'b') of `edge`, through the nodes it only passes (degree
    // 2), for `lengthM`: in the order and the heading of the edge's own rows (those past its first row arrive at it),
    // without the row at the node itself. Empty at a junction, at a dead end, or while the next edge is not resident
    sideOnward(edge, end, lengthM = WorldEnvironment.SIDE_MEET_MAX_M + 30) {
        const node = edge[end];
        // (at a node of three roads or more, a ride junction's side road no longer than SIDE_FILL_M that ends there:
        // that road is held at the ride's height its whole length, and the roads that go on from its far end started
        // at their own height over its held end, a step of 0.25 m, leg 3's j17 at node 722. They take up the hold from
        // it and ramp to their own height, as the road would that went on from it)
        const onward = this.graph.onwardEdge(edge.id, node), stub = onward ? null : this.heldStubAt(edge.id, node);
        const next = onward || stub;
        if (!next) return [];
        const { rows, complete } = this.graph.chainFrom(next.id, node, lengthM);
        if (!complete || rows.length < 2) return [];
        // (a held stub's rows are held whole, `stub`: holdSideSteps)
        const out = rows.slice(1).map(row => ({ x: row.x, y: row.y, z: row.z, heading: row.heading, width: row.width, bits: row.bits, ...(stub ? { stub: true } : {}) }));
        return end === 'b' ? out : out.reverse().map(row => ({ ...row, heading: row.heading + Math.PI }));
    }

    // The heading, the way `row` runs, of the road that side edge `edgeId` goes on as past its end row at a node: the one straightest on, within MEET_BEND, and each the other's straightest. Null where none is
    goesOnAs(edgeId, row, atStart) {
        const edge = this.data.edges[edgeId];
        const node = [edge.a, edge.b].find(n => Math.hypot(this.data.nodes.x[n] - row.x, this.data.nodes.z[n] - row.z) < 0.5);
        if (node === undefined) return null;
        // (by the ride only, where it is seen, and between roads long enough to turn: elsewhere it moved the edges of two
        // side roads apart by the few centimetres that world-meets holds them to)
        const by = this.route.project(this.data.nodes.x[node], this.data.nodes.z[node], null, {}), at = this.route.sample(by.s, {});
        if (Math.hypot(at.x - this.data.nodes.x[node], at.z - this.data.nodes.z[node]) > WorldEnvironment.MEET_REACH_M || Math.abs(at.y - row.y) > WorldEnvironment.MEET_RISE_M) return null;
        const leaves = [], pair = this.graph.edgesAt(node).filter(e => !e.spur && e.a !== e.b).length === 2;
        for (const e of this.graph.edgesAt(node)) {
            if (e.spur || e.a === e.b) continue;
            const q = this.graph.samples(e.id);
            if (!q || e.onRide) return null;
            // (one of two roads alone may be as short as its mitre: the 5 m that joins the lookout's strip to the ride)
            if (e.length < (pair ? WorldEnvironment.MEET_SHORT_M : WorldEnvironment.MEET_LEAST_M)) continue;
            leaves.push({ id: e.id, width: q.width[e.a === node ? 0 : q.x.length - 1], h: e.a === node ? q.heading[0] : q.heading[q.x.length - 1] + Math.PI });
        }
        // (and between roads of one width: turned to a wider or a narrower one's line, its edge line ended in that one's lanes)
        if (leaves.some(e => Math.abs(e.width - leaves[0].width) > 0.5)) return null;
        const off = (a, b) => { const t = a.h + Math.PI - b.h; return Math.abs(Math.atan2(Math.sin(t), Math.cos(t))); };
        const best = a => leaves.filter(b => b !== a).sort((b, c) => off(a, b) - off(a, c))[0];
        const self = leaves.find(e => e.id === edgeId), other = self && best(self);
        if (!other || best(other) !== self) return null;
        const turn = off(self, other), notch = pair && self.width * Math.tan(Math.min(turn, 3) / 2) >= WorldEnvironment.MEET_NOTCH_M;
        if (turn >= (notch ? WorldEnvironment.MEET_CORNER : WorldEnvironment.MEET_BEND)) return null;
        // (the other road runs away from the node: as the row runs where the row is this road's last)
        return atStart ? other.h + Math.PI : other.h;
    }

    // A ride junction's side road no longer than SIDE_FILL_M that ends at `node`, a node of three roads or more, other
    // than edge `edgeId`, itself not a ride junction's side road (sideOnward); null where none does
    heldStubAt(edgeId, node) {
        if (!(this.graph.nodes.degree[node] >= 3)) return null;
        // (not for a ride junction's side road itself: two that meet at one node, as at Hospental where three
        // junctions of the ride make a triangle with two side roads, each took up the other's hold, a step of 0.65 m)
        const stubs = this.graph.sideStubs();
        if (stubs.has(edgeId)) return null;
        for (const other of this.graph.edgesAt(node)) {
            if (other.id === edgeId || other.onRide || !stubs.has(other.id) || stubs.get(other.id) === node) continue;
            const q = this.graph.samples(other.id);
            if (!q) continue;
            let m = 0;
            for (let j = 1; j < q.x.length; j++) m += Math.hypot(q.x[j] - q.x[j - 1], q.z[j] - q.z[j - 1]);
            // (and only where its far end is still in the ride's band, held at the ride's height there: from a node
            // 7 m off the ride's edge the roads held to the ride's height lay 0.74 m off the road beside them, and left
            // paving loose, goeschenen-susten's j84)
            const i = other.a === node ? 0 : q.x.length - 1;
            if (m <= WorldEnvironment.SIDE_FILL_M && this.rideUnderRow({ x: q.x[i], y: q.y[i], z: q.z[i], heading: q.heading[i], width: q.width[i] }) !== null) return other;
        }
        return null;
    }

    // Samples a piece of side road holds (WorldEnvironment.sidePieces): neighbouring pieces share their joint sample
    static get SIDE_PIECE_N() { return 32; }

    // The pieces of the side roads whose first sample is in chunk k: [{edge, from, to, box}], `from` to `to` the
    // piece's sample indices and `box` ([x0, z0, x1, z1]) its centre line's, for the streamer's LOD0 test
    // (WorldStreamer.sideNear); null while an edge's samples are not resident
    sidePieces(k) {
        if (this.sidePieceCache.has(k)) return this.sidePieceCache.get(k);
        if (!this.data.chunks || !this.data.chunks.has(k)) return null;
        const out = [];
        for (const edge of this.data.edges) {
            if (edge.onRide || edge.spur || this.data.chunkOf(edge.first) !== k) continue;
            const samples = this.graph.samples(edge.id);
            if (!samples) return null;
            const n = samples.x.length, step = WorldEnvironment.SIDE_PIECE_N;
            for (let from = 0; from < n - 1; from += step) {
                const to = Math.min(n - 1, from + step);
                let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
                for (let j = from; j <= to; j++) {
                    x0 = Math.min(x0, samples.x[j]); x1 = Math.max(x1, samples.x[j]);
                    z0 = Math.min(z0, samples.z[j]); z1 = Math.max(z1, samples.z[j]);
                }
                out.push({ edge: edge.id, from, to, box: [x0, z0, x1, z1] });
            }
        }
        this.sidePieceCache.set(k, out);
        return out;
    }

    // The rows of a side road (WorldEnvironment.buildSide) cut into runs at LOD0 and LOD1: a row is LOD0 when `near(row)`
    // (its sample is in a LOD0 piece, WorldStreamer.sideNear), so every road within the LOD0 radius looks like a road
    // (texture, markings by its class, verge), as the ride does. Neighbouring runs share their joint row. Each run's
    // first row carries `s`, the metres along the road from `s0`, so the texture and the dashes go on across a joint.
    // [{rows, near, from, to}], `from` and `to` the run's first and last indices in `rows`
    static sideRuns(rows, near, s0 = 0) {
        const along = [s0];
        for (let i = 1; i < rows.length; i++) along.push(along[i - 1] + Math.hypot(rows[i].x - rows[i - 1].x, rows[i].z - rows[i - 1].z));
        const isNear = rows.map(row => !!near && near(row));
        // A quad is LOD0 when either of its rows is, so the LOD0 part reaches past its last row's piece by a row
        const quad = k => isNear[k] || isNear[k + 1];
        const out = [];
        let from = 0;
        for (let k = 1; k < rows.length - 1; k++) {
            if (quad(k) === quad(from)) continue;
            out.push({ from, to: k, near: quad(from) });
            from = k;
        }
        if (rows.length > 1) out.push({ from, to: rows.length - 1, near: quad(from) });
        return out.map(({ from, to, near: lod0 }) => {
            const run = rows.slice(from, to + 1);
            run[0] = { ...run[0], s: along[from] };
            return { rows: run, near: lod0, from, to };
        });
    }

    // A side road's rows with the mouth of every other road that leaves a node at either end of it (`mouthL`, `mouthR`):
    // there its edge line is broken and its verge left out, as the ride's are at a side road's mouth (roadStyles). The
    // road it goes on as through the node (within 30 degrees of straight on) is no mouth. `rows` run from `edge`'s
    // first sample to its last, `atStart`/`atEnd` say which of its ends to mark (a stub marks only the junction end).
    // The mouth rows and the row past them carry `keep`, so a level of detail keeps where the mouth starts and ends
    sideMouths(edge, rows, atStart = true, atEnd = true) {
        if (!this.nodeEdges) {
            this.nodeEdges = new Map();
            for (const e of this.data.edges) if (!e.spur) for (const n of [e.a, e.b]) (this.nodeEdges.get(n) || this.nodeEdges.set(n, []).get(n)).push(e);
        }
        const out = rows.slice();
        const ends = [];
        if (atStart) ends.push([edge.a, 0, 1]);
        if (atEnd) ends.push([edge.b, rows.length - 1, -1]);
        for (const [node, first, step] of ends) {
            const others = (this.nodeEdges.get(node) || []).filter(e => e.id !== edge.id);
            if (others.length < 2) continue;
            const at = rows[first];
            for (const other of others) {
                // (not the ride: where a side road leaves it, the ride's verge is left out over the side road's, and the
                // side road's verge goes on to the ride's carriageway: RoadSurface's `roadCut`)
                if (other.onRide) continue;
                // (nor a short piece from the ride to this node, a stub inside the ride's junction: the ride's mouth is
                // its mouth, and broken for it, this road's edge line was broken round the nose beside the ride,
                // airolo-lookout j31's side road 138 by the 5 m stub 140)
                const far = other.a === node ? other.b : other.a;
                const samples = this.graph.samples(other.id);
                if (samples && (this.nodeEdges.get(far) || []).some(e => e.onRide) && RoadMesh.edgeLength(samples) <= RoadMesh.PAINT_REACH_M) continue;
                if (!samples || samples.x.length < 2) continue;
                // The way the other road leaves the node
                const n = samples.x.length;
                const leaves = other.a === node ? samples.heading[0] : samples.heading[n - 1] + Math.PI;
                // Positive to the right of this road (a heading of 0 is +z; right is (cos h, -sin h))
                const lean = Math.sin(leaves - at.heading);
                if (Math.abs(lean) < 0.5) {
                    // (a slip road that merges here makes no mouth, but the first rows stay at every level of detail, as
                    // at the connector it had in the map: without them every row kept further on moved, and at Airolo a
                    // wall began 8 m sooner, beside the end of the next road's. The lines stop at the node, as at a mouth)
                    if ((other.slips || []).some(s => other[s.key] === node)) {
                        for (let k = 0; k < 3 && rows[first + k * step]; k++) out[first + k * step] = { ...out[first + k * step], keep: true, ...(k === 0 ? { unlined: true } : {}) };
                    }
                    continue;
                }
                const width = Math.max(3, RoadSurface.realWidth(other.cls));
                const reach = Math.min(16, (width / 2 + 2.5) / Math.max(0.4, Math.abs(lean)));
                const key = lean > 0 ? 'mouthR' : 'mouthL';
                let run = 0;
                for (let i = first; i >= 0 && i < rows.length; i += step) {
                    if (i !== first) run += Math.hypot(rows[i].x - rows[i - step].x, rows[i].z - rows[i - step].z);
                    // The rows where the mouth ends stay at every level of detail (RoadMesh.decimate keeps `keep`)
                    if (run > reach) { out[i] = { ...out[i], keep: true }; break; }
                    out[i] = { ...out[i], [key]: true, keep: true };
                }
            }
        }
        return out;
    }

    // Rows with their heading made continuous (no 2 pi step between neighbours), as the ride's are: the markings read
    // a bend from the heading's change (RoadSurface.styles)
    // A side road's ribbon never turns by more than SIDE_TURN_FOLD from one row to the next: between two rows that
    // turn more, rows are put in on the curve between them, SIDE_TURN_MAX apart in heading (each row's heading its
    // tangent, the chord its length). The importer's samples lie about 4 m apart, and where a 4 m road turns back on
    // itself (leg 3's j17, 107 degrees between two rows 3.5 m apart) the ribbon folded over at the inside of the turn
    // and left a wedge open at the outside, a hole of 0.5 m in the road. The rows put in carry the earlier row's own
    // data, their height and width between the two. (Put in at every turn over SIDE_TURN_MAX, the rows of a bend of
    // 22 degrees a row at leg 4's j151 opened an edge of 1.34 m in its mouth)
    static get SIDE_TURN_FOLD() { return (45 * Math.PI) / 180; }
    static get SIDE_TURN_MAX() { return (20 * Math.PI) / 180; }
    static sideTurns(rows) {
        if (!rows.some((row, i) => i > 0 && Math.abs(row.heading - rows[i - 1].heading) > WorldEnvironment.SIDE_TURN_FOLD)) return rows;
        const out = [rows[0]];
        for (let i = 1; i < rows.length; i++) {
            const a = rows[i - 1], b = rows[i], turn = b.heading - a.heading;
            const n = Math.abs(turn) > WorldEnvironment.SIDE_TURN_FOLD ? Math.ceil(Math.abs(turn) / WorldEnvironment.SIDE_TURN_MAX) : 1;
            const chord = Math.hypot(b.x - a.x, b.z - a.z);
            for (let k = 1; k < n; k++) {
                const t = k / n, t2 = t * t, t3 = t2 * t;
                const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
                const x = h00 * a.x + h10 * chord * Math.sin(a.heading) + h01 * b.x + h11 * chord * Math.sin(b.heading);
                const z = h00 * a.z + h10 * chord * Math.cos(a.heading) + h01 * b.z + h11 * chord * Math.cos(b.heading);
                out.push({ ...a, x, z, y: a.y + (b.y - a.y) * t, width: a.width + (b.width - a.width) * t, heading: a.heading + turn * t, bits: a.bits & b.bits, fill: !!(a.fill && b.fill), held: !!(a.held && b.held), keep: true });
            }
            out.push(b);
        }
        return out;
    }

    // A side road's rows with those kept where the land under one of its edges falls away by more than a wall or a deck
    // is made for (RoadMesh.PARAPET_DROP_M), and that much deeper than at any row that stands (RoadMesh.decimate): the
    // last row before the fall, the first over it, the deepest, the last over it and the first past it. `sides` are the
    // edges of every row. A side road's walls, decks and banks stand on the rows kept, one every SIDE_ROW_M: a gully
    // between two of them had neither, 20 m of asphalt over 8 m of air by the lookout (airolo-lookout's side road 109).
    // A fall that a standing row already sees is left as it is: rows put in there move the walls that hold it
    static sideFalls(rows, sides, groundAt) {
        if (!groundAt || sides.length !== rows.length) return rows;
        const least = RoadMesh.PARAPET_DROP_M;
        const gap = p => { const land = groundAt(p[0], p[2]); return Number.isFinite(land) ? p[1] - land : 0; };
        const standing = new Set(RoadMesh.decimate(rows, RoadMesh.SIDE_ROW_M, RoadMesh.SIDE_TURN));
        const kept = new Set();
        for (const key of ['l', 'r']) {
            // (a tunnel's or a gallery's row stands under its land or is held by its own walls)
            const deep = rows.map((row, i) => (row.bits & 5 ? 0 : gap(sides[i][key])));
            for (let i = 0; i < rows.length; i++) {
                if (!(deep[i] > least)) continue;
                const from = i;
                let most = i, seen = 0;
                for (; i < rows.length && deep[i] > least; i++) { if (deep[i] > deep[most]) most = i; if (standing.has(rows[i])) seen = Math.max(seen, deep[i]); }
                if (deep[most] - seen > least) for (const k of [from - 1, from, most, i - 1, i]) if (rows[k]) kept.add(k);
            }
        }
        // (with every row that stood before: a row put in starts the count to the next one afresh, and every row after it,
        // with the walls that stand on them, moved)
        return kept.size ? rows.map((row, i) => (kept.has(i) || standing.has(row) ? { ...row, keep: true } : row)) : rows;
    }

    // Where a side road meets a wider one at a node of three roads or more (wider by MEET_WIDTH_M), its rows whose
    // ribbon lies inside the wider road's carriageway are held at that road's height there, SIDE_NODE_UNDER_M under
    // it (no shared plane). Each road ended at the node at its own heights: the wider ribbon's end lies level across
    // its width, and a narrower road that leaves it at an angle and falls ran on under that end, a step of 0.28 m in
    // its surface (leg 3's j29, an 8 m and a 4 m road). A row held at the ride's height (holdSide) keeps it
    static get SIDE_NODE_UNDER_M() { return 0.02; }
    // A side road is held to a wider one at a node of three roads it reaches through a node of two over an edge this
    // short (sideNodeHold)
    static get SIDE_HUB_M() { return 12; }
    // ... and held point by point to the wider road's own height only at a node this far from the ride or farther
    static get SIDE_NODE_RIDE_M() { return 30; }
    sideNodeHold(edge, rows) {
        if (rows.length < 2 || !this.graph.nodes || !this.graph.nodes.degree) return rows;
        let out = rows;
        // (the node itself, or one of three roads or more at the far end of a short edge this road goes on as through a
        // node of two: a road that turns there lays its first row's verge in the wider road's carriageway, leg 1 km 2.7)
        const lengthOf = id => { const q = this.graph.samples(id); if (!q) return Infinity; let m = 0; for (let j = 1; j < q.x.length; j++) m += Math.hypot(q.x[j] - q.x[j - 1], q.z[j] - q.z[j - 1]); return m; };
        const hubs = [];
        for (const end of [edge.a, edge.b]) {
            if (this.graph.nodes.degree[end] >= 3) { hubs.push([end, end]); continue; }
            const next = this.graph.onwardEdge(edge.id, end);
            const far = next ? (next.a === end ? next.b : next.a) : -1;
            if (next && this.graph.nodes.degree[far] >= 3 && lengthOf(next.id) <= WorldEnvironment.SIDE_HUB_M) hubs.push([far, end]);
        }
        for (const [node, via] of hubs) {
            // (not at the far end of a ride junction's short side road: the roads there take up that road's hold at
            // the ride's height, sideOnward, and held to the wider one's own height the narrower stood 0.27 m over the
            // held road, leg 3's j17 at node 722)
            if (this.heldStubAt(edge.id, node)) continue;
            // (nor a slip road where it merges: it lies at the lane's height along the whole of it already, WorldData.swing,
            // and held to the lane's first few samples its row past them stood 0.3 m too high)
            const self = this.data.edges[edge.id];
            if (self && (self.slips || []).some(slip => self[slip.key] === node)) continue;
            for (const other of this.graph.edgesAt(node)) {
                if (other.id === edge.id || other.onRide) continue;
                const samples = this.graph.samples(other.id);
                if (!samples || samples.x.length < 2) continue;
                // (its carriageway near the node: the samples from its end at the node, as far as the ribbon reaches)
                const n = samples.x.length, from = other.a === node ? 0 : n - 1, way = other.a === node ? 1 : -1;
                const width = samples.width[from];
                const start = via === node ? [samples.x[from], samples.z[from]] : [this.data.nodes.x[via], this.data.nodes.z[via]];
                // (the end of this road at the node: the row nearest it)
                const ends = [0, out.length - 1].map(i => Math.hypot(out[i].x - start[0], out[i].z - start[1]));
                const first = ends[0] <= ends[1] ? 0 : out.length - 1, step = first === 0 ? 1 : -1;
                // (the road with the right of way: the wider by its stub's width, of two as wide the lower id, as its
                // markings have it. Held only to one wider by MEET_WIDTH_M, two halves of a road through a node of
                // three, both 9 m, met at their own heights 0.43 m apart over their whole overlap: leg 1 km 2.7)
                // (at a node within SIDE_NODE_RIDE_M of the ride, only to a road wider by MEET_WIDTH_M, and each row
                // level across: there the wider road is drawn at the ride's height or on its ramp from it, not at its
                // own, and a road held to its own height lay up to 5 cm under the land, its ribbon 0.19 m off the
                // other's, goeschenen-susten j84)
                const nearRide = this.route.project(this.data.nodes.x[node], this.data.nodes.z[node], null).distance < WorldEnvironment.SIDE_NODE_RIDE_M;
                const rank = road => this.graph.stubWidth(road) * 1000 - road / 1e6;
                if (Math.min(...ends) > 1 || !(width > 0) || (nearRide && via !== node) || !(nearRide ? width >= out[first].width + WorldEnvironment.MEET_WIDTH_M : rank(other.id) > rank(edge.id))) continue;
                const inside = row => {
                    let best = null;
                    for (let j = from; j + way >= 0 && j + way < n && Math.abs(j - from) < 4; j += way) {
                        const ax = samples.x[j], az = samples.z[j], bx = samples.x[j + way], bz = samples.z[j + way];
                        const dx = bx - ax, dz = bz - az, run = dx * dx + dz * dz;
                        const t = run ? Math.max(0, Math.min(1, ((row.x - ax) * dx + (row.z - az) * dz) / run)) : 0;
                        // (not past the wider road's end at the node: its ribbon ends square there; and a sample after
                        // the first is met as the end of the piece before it, so a row behind the node is never in it;
                        // near the ride as before: read so there, leg 3 j29 stepped 0.28 m)
                        if (j === from && t === 0 && ((row.x - ax) * dx + (row.z - az) * dz) < 0) continue;
                        if (!nearRide && j !== from && t === 0) continue;
                        const d = Math.hypot(ax + dx * t - row.x, az + dz * t - row.z);
                        if (best === null || d < best.d) best = { d, y: samples.y[j] + (samples.y[j + way] - samples.y[j]) * t };
                    }
                    return best && best.d <= (samples.width[from] + row.width) / 2 ? best.y : null;
                };
                for (let i = first; i >= 0 && i < out.length; i += step) {
                    if (out[i].held && !out[i].ext) break;
                    // (not a row of a tunnel or gallery: its tube, its portal and the land cut to it are made from the
                    // rows, and a tunnel's first rows held to a wider road at its node left the land over its roof
                    // unfronted across the portal, guttannen-grimsel's side road 619, 11 places of world-tunnels face)
                    if (out[i].bits & 5) break;
                    const y = inside(out[i]);
                    if (y === null) break;
                    if (out === rows) out = rows.slice();
                    out[i] = { ...out[i], y: y - WorldEnvironment.SIDE_NODE_UNDER_M, ...(nearRide ? {} : { onNode: node }) };
                }
            }
        }
        return out;
    }

    // The height of the side road with the right of way over side edge `edgeId` at node `node` (sideNodeHold: the wider
    // by its stub's width, of two as wide the lower id) at (x, z), where its carriageway from the node holds the place;
    // null where none does
    sideNodeSurface(edgeId, node, x, z) {
        const rank = road => this.graph.stubWidth(road) * 1000 - road / 1e6;
        let best = null;
        for (const other of this.graph.edgesAt(node)) {
            if (other.id === edgeId || other.onRide || !(rank(other.id) > rank(edgeId))) continue;
            const samples = this.graph.samples(other.id);
            if (!samples || samples.x.length < 2) continue;
            const n = samples.x.length, from = other.a === node ? 0 : n - 1, way = other.a === node ? 1 : -1;
            for (let j = from; j + way >= 0 && j + way < n && Math.abs(j - from) < 4; j += way) {
                const ax = samples.x[j], az = samples.z[j], dx = samples.x[j + way] - ax, dz = samples.z[j + way] - az, run = dx * dx + dz * dz;
                const along = (x - ax) * dx + (z - az) * dz;
                const t = run ? Math.max(0, Math.min(1, along / run)) : 0;
                if (t === 0 && (j !== from || along < 0)) continue;
                const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
                if (d > samples.width[j] / 2 || (best && d >= best.d)) continue;
                best = { d, y: samples.y[j] + (samples.y[j + way] - samples.y[j]) * t };
            }
        }
        return best ? best.y : null;
    }

    static unwrap(rows) {
        for (let i = 1; i < rows.length; i++) {
            const step = rows[i].heading - rows[i - 1].heading;
            const turns = Math.round(step / (2 * Math.PI));
            if (turns) rows[i] = { ...rows[i], heading: rows[i].heading - turns * 2 * Math.PI };
        }
        return rows;
    }

    // Metres over which a road that goes on past the ride's end (the finish, the start) narrows from the ride's drawn
    // width to its own, so the ride does not step in at the line
    static get RIDE_TAPER_M() { return 30; }

    // A ride section's wall plan reads this far past its ends, so a run that crosses into the next section is one
    // run in both (RoadMesh.WALL_GAP_M, WALL_RUN_M)
    static get WALL_PLAN_M() { return 36; }
    // How far along the ride a stretch past a wall's end looks for the wall it goes on from (railedPast)
    static get RAILED_PAST_M() { return 120; }

    // The ride's two ends where the road goes on through the node (no junction there): {node: {s, width}}
    rideEnds() {
        if (this.rideEndsCache) return this.rideEndsCache;
        const out = new Map();
        const path = this.data.ride.path;
        const points = this.route.points;
        const junctionNodes = new Set((this.graph.junctions || []).map(j => j.node));
        if (path.length && points.length) {
            const first = path[0], last = path[path.length - 1];
            const e0 = this.data.edges[first.edgeId], eN = this.data.edges[last.edgeId];
            const a = points[0], b = points[points.length - 1];
            // The row the road goes on from: the ride's end row, facing away from the ride
            const ends = [[first.dir === 1 ? e0.a : e0.b, 0, { ...a, heading: a.heading + Math.PI }], [last.dir === 1 ? eN.b : eN.a, this.route.length, b]];
            for (const [node, s, row] of ends) if (!junctionNodes.has(node)) out.set(node, { s, width: row.width, row: { x: row.x, y: row.y, z: row.z, heading: row.heading } });
        }
        this.rideEndsCache = out;
        return out;
    }

    // A side edge's rows as they go on from the ride's end (rideEnds): turned to run away from the end, widened to the
    // ride's width at the end and narrowed to their own over RIDE_TAPER_M, with the metres along going on from the
    // ride's s there, its first row laid on the ride's end row so the two ribbons meet edge to edge. {rows, s0}; the
    // rows unchanged and s0 0 for an edge that does not touch an end
    fromRideEnd(edge, rows) {
        const ends = this.rideEnds();
        const end = ends.get(edge.a) || ends.get(edge.b);
        if (!end) return { rows, s0: 0 };
        const away = ends.has(edge.a) ? rows : rows.slice().reverse().map(row => ({ ...row, heading: row.heading + Math.PI }));
        let run = 0;
        const out = away.map((row, i) => {
            if (i) run += Math.hypot(row.x - away[i - 1].x, row.z - away[i - 1].z);
            const t = Math.min(1, run / WorldEnvironment.RIDE_TAPER_M);
            return t < 1 ? { ...row, width: end.width + (row.width - end.width) * t } : row;
        });
        const heading = end.row.heading - Math.round((end.row.heading - out[0].heading) / (2 * Math.PI)) * 2 * Math.PI;
        out[0] = { ...out[0], x: end.row.x, y: end.row.y, z: end.row.z, heading, width: end.width };
        return { rows: out, s0: end.s };
    }

    // The side roads whose first sample is in chunk k: stubs at LOD0 where they leave the ride, and each road's rows in the
    // pieces `near` names (WorldStreamer.sideNear: their indices in sidePieces, joined) at LOD0, the rest at LOD1
    // (drawSideRibbons)
    buildSide(k, near = '') {
        return WorldStreamer.drain(this.buildSideSteps(k, near));
    }

    // The same in steps: each road's rows, each road, the edge works a row at a time; the old roads are let go and the
    // new ones put in their place in the last step. `again`: the chunk is built
    // again whole (its works, when a tile or a chunk under them came), its old roads drawn until then
    *buildSideSteps(k, near = '', again = false) {
        // Only its LOD0 pieces changed (WorldStreamer.sideNear): its ribbons alone are built again
        const prior = this.sideMeshes.get(k);
        if (prior && prior.userData.roads && !again) {
            this.drawSideRibbons(k, prior, near);
            return;
        }
        const stubEdges = this.graph.sideStubs();
        const rideEnds = this.rideEnds(), junction = (node, id) => {
            if (!(this.graph.nodes.degree[node] >= 3) || rideEnds.has(node)) return false;
            // (at its own height where it goes on as another road: only what joins the two ends under them. Each end of the
            // two sunk by itself left a step of 4 cm across the road, leg 13's node 390)
            return this.goesOnAs(id, { x: this.data.nodes.x[node], z: this.data.nodes.z[node] }, false) === null ? WorldEnvironment.SIDE_NODE_END_UNDER_M : 0;
        };
        // The rows of every road here, a road at a time (read before the chunk's old roads are let go: a chunk built
        // again stays drawn until its new roads are ready)
        const plans = [];
        for (const edge of this.data.edges) {
            yield;
            if (edge.onRide || edge.spur || this.data.chunkOf(edge.first) !== k) continue;
            const samples = this.graph.samples(edge.id);
            if (!samples) continue;
            let plain = WorldEnvironment.unwrap(Array.from(samples.x, (_, i) => ({ x: samples.x[i], y: samples.y[i], z: samples.z[i], heading: samples.heading[i], width: samples.width[i], bits: samples.flags[i] | (this.town ? this.town.laneBits(samples.x[i], samples.z[i], edge.cls) : 0), cls: edge.cls, i })));
            if (samples.unlined) plain = plain.map(row => (samples.unlined[row.i] ? { ...row, unlined: true } : row));
            if (plain.length < 2) continue;
            plain = this.sideMouths(edge, plain);
            const { rows, s0 } = this.fromRideEnd(edge, plain);
            const node = stubEdges.get(edge.id);
            const guard = this.carriageways.guard(edge.id);
            let far = this.liftSide(rows);
            let farS = s0;
            if (node !== undefined) {
                const stub = this.graph.stub(edge.id, node);
                if (stub && stub.length > 1) {
                    // The far ribbon goes on from the stub's last row: drawn under the stub as well, the two lay one
                    // road twice in one plane (and its deck and parapets twice), which flickers
                    const away = Math.hypot(far[0].x - stub[0].x, far[0].z - stub[0].z) <= Math.hypot(far[far.length - 1].x - stub[0].x, far[far.length - 1].z - stub[0].z);
                    far = away ? far.slice(stub.length - 1) : far.slice(0, far.length - stub.length + 1);
                    // (the rest of the edge and what it goes on as are read for the ramp past the ride's band)
                    const flip = list => list.slice().reverse().map(row => ({ ...row, heading: row.heading + Math.PI }));
                    const rest = away ? far.slice(1) : flip(far).slice(1);
                    const onward = away ? this.sideOnward(edge, 'b') : flip(this.sideOnward(edge, 'a'));
                    const stubPlain = this.sideMouths({ ...edge, a: node, b: -1 }, WorldEnvironment.unwrap(stub.map(p => ({ ...p, bits: p.flags, cls: edge.cls }))), true, false);
                    const stubRows = yield* this.holdSideSteps(stubPlain, [], [...rest, ...onward], [false, junction(edge.a === node ? edge.b : edge.a, edge.id)]);
                    let length = 0;
                    for (let i = 1; i < stubRows.length; i++) length += Math.hypot(stubRows[i].x - stubRows[i - 1].x, stubRows[i].z - stubRows[i - 1].z);
                    // The rest goes on from the stub's end, run away from the junction and measured from it
                    if (!away) far = flip(far);
                    farS = length;
                    plans.push([stubRows, true, edge, guard, 0, [], [...rest, ...onward]]);
                    if (far.length < 2) continue;
                    plans.push([yield* this.holdSideSteps(far, stubPlain.slice(0, -1), onward, [false, junction(edge.a === node ? edge.b : edge.a, edge.id)]), false, edge, guard, farS, stubPlain.slice(0, -1), onward]);
                    continue;
                }
            }
            if (far.length < 2) continue;
            // (`far` runs from the ride's end when the road has one: fromRideEnd)
            const last = samples.x.length - 1, first = Math.hypot(far[0].x - samples.x[0], far[0].z - samples.z[0]) <= Math.hypot(far[0].x - samples.x[last], far[0].z - samples.z[last]);
            const ends = first ? [junction(edge.a, edge.id), junction(edge.b, edge.id)] : [junction(edge.b, edge.id), junction(edge.a, edge.id)];
            // (what it goes on as is turned round with it: read the edge's own way, the road past the finish above Gadmen
            // took its first row half way back to its far end, and lay folded over itself on the ride's end)
            const turned = list => list.slice().reverse().map(row => ({ ...row, heading: row.heading + Math.PI }));
            const before = first ? this.sideOnward(edge, 'a') : turned(this.sideOnward(edge, 'b'));
            const after = first ? this.sideOnward(edge, 'b') : turned(this.sideOnward(edge, 'a'));
            plans.push([yield* this.holdSideSteps(far, before, after, ends), false, edge, guard, farS, before, after]);
        }
        // (and the land's cut under the chunk, which its works read: cutsNear)
        const chunkBox = this.data.manifest.chunks[k] && this.data.manifest.chunks[k].bbox;
        yield* this.wallPlansNear(chunkBox);
        yield* this.cutsNear(chunkBox);
        const group = new THREE.Group();
        group.name = `world-side-${k}`;
        const edgesHere = [], railEnds = [];
        let triangles = 0;
        const missing = new Set();
        const sides = [], structures = [];
        // The land a side road's structures stand on; a chunk built before a tile under it is built again when it arrives
        // (the nodes' own land, not the land as it is cut to the walls: a road beside a wall, where the land in front
        // is levelled, is not a road raised over the land that needs a deck. On a dam its top: a road on a crest read
        // the land in the dam's pit, and stood a retaining wall and a stone parapet of its own on the crest, a grid of
        // dark blocks behind the dam's railing at Spitallamm)
        const groundAt = (x, z) => {
            const y = this.ground.tileHeight(x, z, false);
            if (y === null) missing.add(`${Math.floor(x / WorldData.TILE_M)},${Math.floor(z / WorldData.TILE_M)}`);
            const dam = y !== null && this.dams ? this.dams.heightAt(x, z) : null;
            return dam === null ? y : Math.max(y, dam);
        };
        // A pier stands on the lowest land the tile draws at any level of detail (RoadMesh.sideStructures footAt)
        const footAt = (x, z) => this.landLowAt(x, z, missing);
        // (a portal's headwall reaches the land drawn behind it: a tile's, or where no tile is here the far grid's, so
        // the far portal of a long tube drawn whole from one chunk fronts the far land: worlds/susten, the motorway
        // tunnel under Andermatt, its portal at Göschenen 3.7 km from the chunk, 21 places unfronted)
        const faceAt = (x, z) => {
            const y = groundAt(x, z);
            if (Number.isFinite(y)) return y;
            const far = this.data.farHeight(x, z);
            return far === null ? undefined : far;
        };
        // (a point inside the ride's own tunnel or gallery: a side tube that starts there opens in the ride's wall, with
        // no portal or tube of its own inside it, RoadMesh.sideStructures `inRide`)
        const rideBoxes = this.rideTubes().filter(t => !t.mouth);
        const inRide = (x, y, z) => TerrainMesh.inTube(rideBoxes, x, y, z);
        const options = { groundAt, footAt, faceAt, roof: WorldRoute.ROOF_M, inRide };
        // A road's structures and edge works stand at its verge's outer edge (its LOD0 ribbon's sides) at every level of
        // detail, as the ride's do, so a change of level of detail builds only its ribbons again (drawSideRibbons)
        const roads = [];
        // (the tubes' lining of every road here, one mesh: TubeLining)
        const lining = TubeLining.parts();
        // (`before` and `after`: the rows the road goes on as past its ends, so a tube that runs on past one has no portal there)
        const draw = function* (rows, stub, edge, guard, s0 = 0, before = [], after = []) {
            // Where the road goes on as another edge of another width, both end on one line at the node: its end row
            // takes the heading half way to the onward row's. Each ended square to its own heading, and at a node where
            // the road bends and narrows the two ribbons left a wedge open between them (the summit's hole, 0.5 m, where
            // the hospice's 5 m access road goes on as a 3 m road)
            // (only where the road narrows or widens there by MEET_WIDTH_M or more: the narrower ribbon's end left the
            // wedge; where the two are one width their walls run on across the node, and a bent end row split a wall
            // into a block at Airolo)
            // (and on a motorway's deck where the two turn by MEET_TURN or more: with no land under it the wedge was a dark
            // crack across the lanes, at km 2.0 of leg 4)
            const lanes = WorldData.SLIP_KINDS.has((this.data.edges[edge.id] || {}).cls);
            const meet = (row, other) => {
                const turn = Math.atan2(Math.sin(other.heading - row.heading), Math.cos(other.heading - row.heading));
                const deck = lanes && ((row.bits | other.bits) & 2) && Math.abs(turn) >= WorldEnvironment.MEET_TURN && Math.abs(turn) < Math.PI / 4;
                // (and by any turn at all on every road, `exact`, its heading at the node itself: two ends of one width that turned by 3 or 4 degrees left a crack of
                // 0.15 to 0.3 m open at the outside of the turn, a dark line across the road's edge and its verge)
                if (!deck && !other.exact && Math.abs(row.width - other.width) < WorldEnvironment.MEET_WIDTH_M) return row;
                // (a mitre is longer than the road is wide: past a slight bend the end row carries the whole of it)
                const half = Math.cos(turn / 2);
                return { ...row, heading: row.heading + turn / 2, ...(Math.abs(turn) > WorldEnvironment.MEET_BEND ? { width: row.width / half } : {}) };
            };
            rows = this.sideNodeHold(edge, WorldEnvironment.sideTurns(rows));
            if (rows.length > 1) {
                rows = rows.slice();
                for (const [i, known] of [[0, before[before.length - 1]], [rows.length - 1, after[0]]]) {
                    const on = this.goesOnAs(edge.id, rows[i], i === 0);
                    if (on !== null) rows[i] = meet(rows[i], { ...rows[i], heading: on, exact: true });
                    else if (known) rows[i] = meet(rows[i], known);
                }
            }
            const road = new THREE.Group();
            road.name = stub ? 'world-road-stub' : 'world-road-side';
            const through = [!!(before.length && before[before.length - 1].bits & 5), !!(after.length && after[0].bits & 5)];
            rows = WorldEnvironment.sideFalls(rows, RoadMesh.vergeSides(rows, this.sideHold(edge.id), true), options.groundAt);
            const built = yield* RoadMesh.sideStructuresSteps(RoadMesh.vergeSides(rows, this.sideHold(edge.id)), options.groundAt, options.roof, options.footAt, guard, through, options.faceAt, options.inRide);
            Object.assign(road.userData, { sides: built.sides, structures: built.parts, piers: built.piers, tubes: built.tubes, through, rows, stub, edge: edge.id, s0 });
            // The physics rides the road as it is drawn (held at the ride's height in a junction, on its ramp past it)
            railEnds.push(...(built.railEnds || []).map(end => Object.assign(end, { owner: edge.id })));
            edgesHere.push({ x: rows.map(row => row.x), z: rows.map(row => row.z), y: rows.map(row => row.y), width: rows.map(row => row.width) });
            sides.push(Object.assign(built.sides, { owner: edge.id }));
            structures.push(...built.parts.map(part => Object.assign(part, { owner: edge.id })));
            for (const key of ['lining', 'fittings']) {
                const part = built.lining[key];
                for (const [name, list] of Object.entries(part)) lining[key][name] = lining[key][name].concat(list);
                lining[key].owners = (lining[key].owners || []).concat(new Array(part.positions.length / 9).fill(edge.id));
            }
            group.add(road);
            roads.push(road);
        };
        // (the chunk's old roads stay drawn and ridden while the new ones are made, a road at a time; they are let go
        // and the new ones put in their place in one step at the end, so neither the physics nor the eye ever meets the
        // chunk without its roads)
        for (const args of plans) {
            yield* draw.call(this, ...args);
            yield;
        }
        // The edge works of every side road here, one mesh: its retaining walls, decks and tubes (a side road is seen
        // from afar at LOD1, and aprons for every one cost the window's meshes and the queue's time); built again when
        // a tile under them arrives
        // (and where one of their walls ends beside the end of one of the ride's, the two are joined: wallJoins)
        // (with the decks of the chunks drawn round this one: the piece between two chunks is drawn with the road of the
        // higher id, whose chunk is built again when it was built before the other: `stepsDrawn`)
        const wide = owner => WorldData.SLIP_KINDS.has((this.data.edges[owner] || {}).cls);
        const deckEnds = railEnds.filter(end => wide(end.owner));
        this.sideRails = this.sideRails || new Map();
        this.stepsDrawn = this.stepsDrawn || new Map();
        this.sideRails.set(k, deckEnds);
        const others = [...this.sideRails].filter(([key]) => key !== k && this.sideMeshes.has(key)).flatMap(([key, ends]) => ends.map(end => ({ ...end, chunk: key })));
        const parapet = step => {
            const part = { positions: [], shades: [] };
            StructureBuild.parapet(part, [step], RoadMesh.PARAPET_W_M, RoadMesh.PARAPET_H_M, StructureStyles.overpass({ x: step.pa[0], z: step.pa[2], length: 100, height: 8, piers: true }), RoadMesh.COLORS.concrete);
            structures.push(Object.assign(part, { owner: step.owner }));
        };
        const drawnHere = new Set();
        this.stepsDrawn.set(k, drawnHere);
        for (const step of WorldEnvironment.deckSteps(deckEnds, others)) {
            if (step.elsewhere !== undefined) {
                const held = this.streamer && this.streamer.sides.get(step.elsewhere), drawn = this.stepsDrawn.get(step.elsewhere);
                if (held && drawn && !drawn.has(step.key)) this.streamer.enqueue(`works:side:${step.elsewhere}`, 0, () => (this.sideMeshes.has(step.elsewhere) ? this.buildSideSteps(step.elsewhere, held.near, true) : null));
                continue;
            }
            drawnHere.add(step.key);
            parapet(step);
        }
        const box = this.data.manifest.chunks[k] && this.data.manifest.chunks[k].bbox;
        // (a wall's end that wallJoins joins to one of the ride's goes on in that piece: no face past it and no return,
        // `foot.joined` as the ride's own; a face past it stood beside the piece, two walls a hand apart)
        const foot = this.edgeFoot(missing, { aprons: false });
        // (the ride's own tunnels and galleries: no side road's wall, ground or paving stands inside one, RoadMesh)
        foot.inRideTube = (x, y, z) => TerrainMesh.inTube(rideBoxes, x, y, z);
        foot.rideTubeTop = (x, y, z, more) => TerrainMesh.tubeTop(rideBoxes, x, y, z, more);
        const ends = box ? this.rideWallEnds(box, WorldEnvironment.WALL_JOIN_M + 60, missing) : [];
        foot.joined = (x, y, z) => ends.some(end => { const d = Math.hypot(end.p[0] - x, end.p[2] - z); return d < WorldEnvironment.WALL_JOIN_M && d > 0.05 && Math.abs(end.p[1] - y) <= 1; });
        triangles += yield* RoadMesh.addEdgeWorksSteps(group, sides, foot, structures, this.carriageways, walls => { const pieces = this.wallJoins(walls, box, missing, k); this.deckJoins(walls, deckEnds, pieces).forEach(parapet); return pieces; });
        triangles += TubeLining.addMeshes(group, lining);
        triangles += RoadMesh.addRoofTurf(group, roads.flatMap(road => road.userData.tubes.filter(t => !t.mouth).map(t => Object.assign({ owner: road.userData.edge }, t))), options.groundAt, foot.colour);
        yield;
        this.disposeSide(k);
        // The land is cut to their walls (setSideWalls) and to their tubes (setSideTubes)
        this.setSideWalls(k, group.userData.walls || []);
        this.setSideTubes(k, roads.flatMap(road => road.userData.tubes || []));
        group.userData.roads = roads;
        group.userData.works = triangles;
        triangles += this.drawSideRibbons(k, group, near);
        // Its works keep out of the carriageways of the side roads round it (Carriageways): built before a neighbour's
        // chunk is here, it is built again when that chunk is
        if (box) for (const j of this.data.chunksNear((box[0] + box[2]) / 2, (box[1] + box[3]) / 2, Math.hypot(box[2] - box[0], box[3] - box[1]) / 2 + 20)) if (j !== k && !this.data.chunks.has(j)) missing.add(`chunk:${j}`);
        for (const key of missing) (this.waitingOnTile.get(key) || this.waitingOnTile.set(key, new Set()).get(key)).add(`side:${k}`);
        group.userData.triangles = triangles;
        group.traverse(o => { if (o.isMesh) o.userData.skipCulling = true; });
        this.sideGroup.add(group);
        this.onMeshBuilt(group);
        this.sideMeshes.set(k, group);
        this.sideStamp = (this.sideStamp || 0) + 1;
        // (the land is held under the side roads as drawn, landSteps: tiles drawn before their heights were known, or
        // with other heights, are drawn again)
        const sign = list => list.map(e => e.y.map(y => Math.round(y * 100)).join(',')).join('|');
        const before = this.sideEdges.get(k);
        if (chunkBox && (!before || sign(before) !== sign(edgesHere))) this.dropCuts(chunkBox);
        this.sideEdges.set(k, edgesHere);
        this.triangleCount += triangles;
        if (this.goreRows) this.goreRows.clear();
        if (this.cleftRows) this.cleftRows.clear();
        this.ground.setSideEdges([...this.sideEdges.values()].flat());
        // The ride sections built before this chunk's roads were known keep out of them now
        // (only when its rows are here: what waits for them would wait again)
        if (this.data.chunks.has(k)) this.rebuildWaiting(`chunk:${k}`);
        // and those built before its roads were drawn pave the junctions with them now (edgeFoot `gore` reads the
        // side roads as they are drawn, which a section built first could not): the browser builds the ride first
        this.reworkRoads(box);
        // and what stands beside them keeps clear of them
        this.restandScenery(box);
    }

    // The ribbons of a side chunk's roads (buildSide): each road's rows in the pieces `near` names (WorldStreamer.sideNear:
    // their indices in sidePieces, joined) at LOD0, the rest at LOD1, a stub at LOD0, in place of the ribbons it had.
    // Each road keeps the ribbon of every run it has drawn (road.userData.ribbons, by the run's rows and level of
    // detail), so a change of level of detail merges kept geometry and builds only the runs it has not drawn before.
    // The chunk's ribbons are one mesh per material: a mesh a road overran the window's mesh budget. Returns their triangles
    // Whether a place lies in the carriageway of a road with the right of way over side edge `edge` (RoadMesh.ribbon
    // `yields`): the ride over every side road, a wider side road over a narrower one (by its stub's width; of two as
    // wide, the lower id), not the edges it goes on as. Within SIDE_YIELD_Y_M of the place's height
    static get SIDE_YIELD_Y_M() { return 1.5; }
    static get MERGE_NODE_M() { return 10; }
    sideYields(edge) {
        const graph = this.graph, roads = this.carriageways, own = roads.chainOf(edge);
        const rank = road => (road === -1 ? Infinity : graph.stubWidth(road) * 1000 - road / 1e6);
        const mine = rank(edge);
        // (the ride gives this road nothing to yield to at the end it goes on from: a give-way line lay across the road
        // past the finish)
        const { a, b } = this.data.edges[edge] || {}, ends = this.rideEnds(), end = ends.get(a) || ends.get(b);
        const goesOn = (x, z) => !!end && Math.hypot(x - end.row.x, z - end.row.z) < WorldEnvironment.RIDE_TAPER_M;
        // (the depth of the place in the deepest such carriageway, null in none: RoadMesh.paintCuts reads the angle the
        // side road leaves it at from it)
        const yields = (x, y, z) => {
            let found = null;
            roads.each(x, z, 0, r => { if (r.depth >= 0 && Math.abs(r.y - y) <= WorldEnvironment.SIDE_YIELD_Y_M && !own.has(r.road) && rank(r.road) > mine && !(r.road === -1 && goesOn(x, z)) && (found === null || r.depth > found)) found = r.depth; });
            return found;
        };
        // (nobody stops where a slip road merges: the lines of the slip road and of the two halves of the road it joins stop
        // there as at any node, with no give-way line, which each half drew across the other's lanes)
        const N = this.data.nodes, merging = [];
        for (const e of this.data.edges) for (const slip of e.slips || []) if (e.id === edge || slip.roads.includes(edge)) merging.push(e[slip.key]);
        yields.merges = (x, z) => merging.some(node => Math.hypot(x - N.x[node], z - N.z[node]) < WorldEnvironment.MERGE_NODE_M);
        // (whether a place beside this road lies in a junction's corner, whose asphalt lies there: its verge stops, RoadMesh
        // `cornerCuts`)
        yields.corner = (x, y, z) => {
            const R = WorldEnvironment.CORNER_M;
            let a = Infinity, b = Infinity, i = -1, p = null, q = null;
            // (read before this road is drawn, so by the roads' own heights and not by what the ride's rows met: cornerLaid)
            const points = this.route.points, open = k => !((points[k].bits | points[k + 1].bits) & 7);
            roads.each(x, z, R, r => {
                if (Math.abs(r.y - y) > WorldEnvironment.SIDE_GORE_RISE_M) return;
                if (r.road !== -1) { if (-r.depth < b) { b = -r.depth; q = { x: r.x, z: r.z }; } } else if (-r.depth < a) { a = -r.depth; i = r.i; p = { x: r.x, z: r.z }; }
            });
            return a <= 0 || (a < Infinity && b < Infinity && WorldEnvironment.cornerOut(a, b, WorldEnvironment.cornerRadius(x, z, p, q)) <= 0 && open(i));
        };
        return yields;
    }

    // A side road's rows with its dead ends finished: past an end no road goes on from, the carriageway narrows to
    // nothing over a half circle and its verge closes round it. The map's roads stop where a track goes on as a path or
    // at the edge of the land the folder holds, and each ended in a square cut across the grass. Not in a tube
    endedRows(edgeId, rows) {
        const edge = this.data.edges[edgeId], nodes = this.data.nodes;
        if (!edge || edge.id !== edgeId || edge.onRide || !nodes || !nodes.degree || rows.length < 2) return rows;
        // (a stub this short that WorldData.dropSpurs keeps paves the outside of a corner: rounded off, it left the lookout's
        // edge above Airolo open)
        if (edge.length < WorldData.SPUR_M / 2) return rows;
        const E = WorldEnvironment.ROAD_END, rideEnds = this.rideEnds();
        const tail = (row, next, node) => {
            if (nodes.degree[node] !== 1 || rideEnds.has(node) || row.bits & 5 || Math.hypot(row.x - nodes.x[node], row.z - nodes.z[node]) > 0.5) return [];
            const way = (row.x - next.x) * Math.sin(row.heading) + (row.z - next.z) * Math.cos(row.heading) >= 0 ? 1 : -1;
            const reach = Math.min(E.mostM, row.width / 2);
            // (a bridge's end where it stands on land; one the map leaves in the air keeps its deck's end)
            if (row.bits & 2 && Math.abs(this.ground.landY(row.x + way * reach * Math.sin(row.heading), row.z + way * reach * Math.cos(row.heading), Infinity) - row.y) > E.deckM) return [];
            // (where another road goes on from it, two ends the map does not join: a round end there laid its gravel across
            // the carriageway by Airolo. It runs on straight, a little under the other, so no strip of land shows between)
            const px = row.x + way * E.onM * Math.sin(row.heading), pz = row.z + way * E.onM * Math.cos(row.heading);
            let goesOn = false;
            if (this.carriageways) this.carriageways.each(px, pz, 0, r => { if (r.road !== edgeId && r.depth > 0 && Math.abs(r.y - row.y) < E.levelM) goesOn = true; });
            if (goesOn) return [{ ...row, x: px, z: pz, y: row.y - E.underM, s: row.s === undefined ? undefined : row.s + way * E.onM, i: undefined, keep: true, unlined: true }];
            return E.shares.concat(1 + E.vergeM / reach).map(share => {
                const d = share * reach, x = row.x + way * d * Math.sin(row.heading), z = row.z + way * d * Math.cos(row.heading);
                const width = Math.max(0.1, row.width * Math.sqrt(Math.max(0, 1 - share * share))), fall = d * E.fall;
                // (the highest land over its width: laid by its middle, the land stood 0.1 m over one side of an end at Andermatt)
                const land = Math.max(...[-0.5, -0.25, 0, 0.25, 0.5].map(u => this.ground.landY(x + u * width * Math.cos(row.heading), z - u * width * Math.sin(row.heading), row.y)));
                return {
                    ...row, bits: row.bits & ~2, x, z, y: Math.max(row.y - fall, Math.min(row.y + fall, land + E.overM)), s: row.s === undefined ? undefined : row.s + way * d, i: undefined, keep: true, unlined: true,
                    width, vergeShare: share > 1 ? 0.35 : 1
                };
            });
        };
        const last = rows.length - 1, from = rows[0], to = rows[last];
        const at = (row, node) => Math.hypot(row.x - nodes.x[node], row.z - nodes.z[node]);
        const [a, b] = at(from, edge.a) + at(to, edge.b) <= at(from, edge.b) + at(to, edge.a) ? [edge.a, edge.b] : [edge.b, edge.a];
        const head = tail(from, rows[1], a).reverse(), foot = tail(to, rows[last - 1], b);
        return head.length || foot.length ? [...head, ...rows, ...foot] : rows;
    }

    // A finished road end: how far it reaches at most, where along that its rows lie, its verge past it, how steeply it
    // follows the land down or up, how far over the land it is laid, and how near the land a deck's end must lie. Where
    // another road (level with it within levelM) lies onM past the end it goes on that far, underM lower
    static get ROAD_END() { return Object.freeze({ mostM: 2.6, shares: Object.freeze([0.3, 0.55, 0.75, 0.9, 0.99]), vergeM: 0.9, fall: 0.35, overM: 0.03, deckM: 1, onM: 0.5, levelM: 0.5, underM: 0.04 }); }

    drawSideRibbons(k, group, near) {
        for (const mesh of group.userData.ribbonMeshes || []) {
            group.remove(mesh);
            mesh.geometry.dispose();
        }
        // The sample ranges at LOD0, by edge
        const ranges = new Map();
        const pieces = near ? this.sidePieces(k) || [] : [];
        for (const i of near ? near.split(',').map(Number) : []) {
            const piece = pieces[i];
            if (piece) (ranges.get(piece.edge) || ranges.set(piece.edge, []).get(piece.edge)).push([piece.from, piece.to]);
        }
        let triangles = 0;
        const byMaterial = new Map();
        for (const road of group.userData.roads) {
            const { rows, stub, edge, s0 } = road.userData;
            const kept = road.userData.ribbons || (road.userData.ribbons = new Map());
            const lod0 = ranges.get(edge) || [];
            const inPiece = row => row.i !== undefined && lod0.some(([from, to]) => row.i >= from && row.i <= to);
            const runs = stub ? [{ rows, near: true, from: 0, to: rows.length - 1 }] : WorldEnvironment.sideRuns(rows, lod0.length ? inPiece : null, s0);
            for (const run of runs) {
                if (run.rows.length < 2) continue;
                const key = `${run.from}:${run.to}:${run.near ? 0 : 1}`;
                let ribbon = kept.get(key);
                if (!ribbon) {
                    // (a row on a dam's crest has a hard verge, as a deck's: its grass and ragged edge stood on the concrete)
                    const dams = this.dams && this.dams.dams;
                    if (dams && dams.length) for (const row of run.rows) if (row.damVerge === undefined) row.damVerge = WorldDams.onDam(dams, row.x, row.z);
                    ribbon = RoadMesh.ribbon(this.endedRows(edge, run.rows), run.near ? 0 : 1, this.sideHold(edge), true, null, this.sideYields(edge));
                    kept.set(key, ribbon);
                }
                const material = ribbon.near ? RoadSurface.nearMaterial() : RoadSurface.farMaterial();
                (byMaterial.get(material) || byMaterial.set(material, []).get(material)).push(ribbon.geometry);
                triangles += ribbon.triangles;
            }
        }
        group.userData.ribbonMeshes = [];
        for (const [material, list] of byMaterial) {
            const mesh = RoadMesh.mesh(RoadMesh.mergeGeometries(list), 'road-side', material);
            group.add(mesh);
            group.userData.ribbonMeshes.push(mesh);
        }
        group.userData.near = near;
        if (this.sideMeshes.get(k) === group) {
            const before = group.userData.triangles;
            group.userData.triangles = group.userData.works + triangles;
            this.triangleCount += group.userData.triangles - before;
            group.traverse(o => { if (o.isMesh) o.userData.skipCulling = true; });
            this.onMeshBuilt(group);
        }
        return triangles;
    }

    disposeSide(k) {
        const old = this.sideMeshes.get(k);
        if (!old) return;
        this.sideGroup.remove(old);
        RoadMesh.dispose(old);
        // The ribbons each road kept for its runs (drawSideRibbons), not in the scene
        for (const road of old.userData.roads || []) for (const ribbon of (road.userData.ribbons || new Map()).values()) ribbon.geometry.dispose();
        this.triangleCount -= old.userData.triangles;
        this.sideMeshes.delete(k);
        this.sideStamp = (this.sideStamp || 0) + 1;
        this.sideEdges.delete(k);
        if (this.goreRows) this.goreRows.clear();
        if (this.cleftRows) this.cleftRows.clear();
        this.ground.setSideEdges([...this.sideEdges.values()].flat());
        // (a tube no longer drawn cuts no land)
        this.setSideTubes(k, []);
        this.restandScenery(this.data.manifest.chunks[k] && this.data.manifest.chunks[k].bbox);
    }

    // The boxes of the ride's tunnels and galleries (TerrainMesh.tubeBox), made once: each segment between two rows of
    // a run, its walls RoadMesh.TUBE_WALL_M past half the road's width either side, as RoadMesh.tunnel draws them
    rideTubes() {
        if (this.rideTubeList) return this.rideTubeList;
        const points = this.route.points, list = [];
        const foot = (p, sign) => { const o = sign * (p.width / 2 + RoadMesh.TUBE_WALL_M); return [p.x + o * Math.cos(p.heading), p.y, p.z - o * Math.sin(p.heading)]; };
        const tube = i => !!(points[i] && points[i].bits & 5);
        // (a box in front of a portal is marked `mouth`: the land is cut there, but no roof stands over it)
        const add = (a, b, mouth = false, profile = 'box') => { const box = TerrainMesh.tubeBox(foot(a, -1), foot(a, 1), foot(b, 1), foot(b, -1), WorldRoute.ROOF_M); if (box) list.push(mouth ? Object.assign(box, { mouth }) : Object.assign(box, { profile })); };
        // (each box carries its tube's profile, StructureStyles.tube, for the camera's roof: tubeRoofY)
        const info = this.tubeInfo();
        for (let i = 0; i + 1 < points.length; i++) {
            if (tube(i) && tube(i + 1)) add(points[i], points[i + 1], false, info.run[i] >= 0 ? info.runs[info.run[i]].profile : 'box');
            // In front of each portal, out RoadMesh.TUBE_MOUTH_M along the road (RoadMesh.wings closes its sides)
            for (const [at, step] of [[i, -1], [i + 1, 1]]) {
                if (!(tube(i) && tube(i + 1)) || tube(at + step) || !points[at + step]) continue;
                let walked = 0;
                for (let j = at; points[j + step] && walked < RoadMesh.TUBE_MOUTH_M; j += step) {
                    walked += Math.hypot(points[j + step].x - points[j].x, points[j + step].z - points[j].z);
                    add(points[j], points[j + step], true);
                }
            }
        }
        this.rideTubeList = list;
        return list;
    }

    // The far grid (Horizon) less every tube's box (TerrainMesh.tubeClip), the ride's and the side roads' drawn now:
    // made again from the whole grid when the side roads' tubes change (setSideTubes)
    clipHorizon() {
        return WorldStreamer.drain(this.clipHorizonSteps());
    }

    // The same in steps (TerrainMesh.tubeClipSteps): the cut of the whole grid against every tube took 67 ms in one
    // frame of the Gotthard leg's fly to the lookout. The grid drawn stays as it was until the cut is done
    *clipHorizonSteps() {
        if (!this.horizon || !this.horizonWhole) return;
        const whole = this.horizonWhole, geometry = this.horizon.geometry;
        const tubes = [...this.rideTubes(), ...[...this.sideTubes.values()].flat()];
        const clipped = tubes.length ? yield* TerrainMesh.tubeClipSteps(whole.positions, whole.shades, [whole.index], tubes) : null;
        const before = geometry.index.count / 3;
        if (clipped) {
            geometry.setAttribute('position', new THREE.BufferAttribute(clipped.positions, 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(clipped.shades, 3));
            geometry.setIndex(new THREE.BufferAttribute(clipped.lists[0], 1));
        } else {
            geometry.setAttribute('position', new THREE.BufferAttribute(whole.positions, 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(whole.shades, 3));
            geometry.setIndex(new THREE.BufferAttribute(whole.index, 1));
        }
        // (normals made anew at the new vertex count: computeVertexNormals keeps an old normal attribute at its old
        // length, and a draw with an attribute shorter than the positions draws nothing, the whole far grid gone)
        geometry.deleteAttribute('normal');
        geometry.computeVertexNormals();
        // (the grid's own vertices and its skirt keep the normals FarLand.join gave them: run into the level round
        // it at its edge, and a skirt's its edge vertex's; the cut's new vertices take theirs from the cut)
        if (whole.normals) geometry.attributes.normal.array.set(whole.normals);
        geometry.computeBoundingSphere();
        this.triangleCount += geometry.index.count / 3 - before;
        this.onMeshBuilt(this.horizon);
    }

    // The lowest roof of a tunnel or gallery over (x, z) for the chase camera (WorldCamera's `overhead`), less
    // TUBE_CAMERA_M, or Infinity with none: the tube whose box holds (x, z) in plan, whose floor is no more than
    // TUBE_LEVEL_M over y and whose roof is over y (the tube of the road at y, not one of another leg above or below
    // it). Read from the tubes' boxes (rideTubes, setSideTubes), the world's data as the builder lays it, never from
    // what is hung in them. A box in front of a portal has no roof
    tubeRoofY(x, z, y) {
        const m = WorldData.TILE_M;
        let low = Infinity;
        for (const tube of this.tubesNear(`${Math.floor(x / m)},${Math.floor(z / m)}`)) {
            if (tube.mouth) continue;
            const b = tube.box;
            if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
            if (!tube.planes.every(([nx, nz, d]) => nx * x + nz * z + d >= 0)) continue;
            const floor = tube.floor[0] + tube.floor[1] * x + tube.floor[2] * z;
            if (floor > y + WorldEnvironment.TUBE_LEVEL_M || floor + tube.roof < y) continue;
            // (a rounded tube's roof comes down over its walkways: the room kept is round the camera, StructureStyles)
            const wall = Math.min(tube.planes[0][0] * x + tube.planes[0][1] * z + tube.planes[0][2], tube.planes[2][0] * x + tube.planes[2][1] * z + tube.planes[2][2]);
            low = Math.min(low, floor + StructureStyles.ceilingAt(tube.profile, wall, tube.roof, WorldEnvironment.TUBE_CAMERA_M));
        }
        return low;
    }

    // Half the ride's row spacing: the rows within two of it past a side tube's mouth carry the mouth, so every segment
    // it reaches into knows it (roadStyles tubeMouthL/R)
    static get MOUTH_ROW_M() { return 2; }

    // Whether a tube's box (a tunnel's or a gallery's, or the box in front of a portal, up to the roof) holds (x, z) in
    // plan between heights y0 and y1: a face hung from a road's edge down through it would stand in the tube
    tubeSpanned(x, z, y0, y1) {
        const m = WorldData.TILE_M;
        for (const tube of this.tubesNear(`${Math.floor(x / m)},${Math.floor(z / m)}`)) {
            const b = tube.box;
            if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
            if (!tube.planes.every(([nx, nz, d]) => nx * x + nz * z + d >= 0)) continue;
            const floor = tube.floor[0] + tube.floor[1] * x + tube.floor[2] * z;
            if (floor < y1 && floor + (tube.roof || WorldRoute.ROOF_M) > y0) return true;
        }
        return false;
    }

    // Whether a side road's tunnel or gallery runs at (x, z) between heights y0 and y1, read from the importer's samples
    // (its rows' tube bits, the road up ROOF_M from its height, out to its verge and the tube's wall): a chunk's own
    // tubes are known to tubesNear only once the chunk is built (setSideTubes), so a face one of its roads hangs while
    // it is built did not see the tube of another road of the same chunk (a side road's face across the tunnel of a
    // side road under it, the Gotthard leg, 390 m off the ride by its start)
    sideTubeAt(x, z, y0, y1) {
        let found = false;
        this.carriageways.each(x, z, RoadSurface.VERGE_M + RoadMesh.TUBE_WALL_M, r => {
            if (found || r.road < 0 || r.y > y1 || r.y + WorldRoute.ROOF_M < y0) return;
            const e = this.data.edgeSamples(r.road);
            if (!e || !e.flags) return;
            let best = Infinity, k = -1;
            for (let i = 0; i < e.x.length; i++) { const d = (e.x[i] - x) ** 2 + (e.z[i] - z) ** 2; if (d < best) { best = d; k = i; } }
            if (k >= 0 && e.flags[k] & 5) found = true;
        }, true);
        return found;
    }

    // The room the chase camera keeps under a tube's roof besides its own margin (WorldCamera roofClearM, roofHardM):
    // the lights, fans and services hung from the roof, and the view's near plane (0.46 m from the eye at its corners)
    static get TUBE_CAMERA_M() { return 1.5; }
    // How far over the road's height a tube's floor may be and still be the road's own tube
    static get TUBE_LEVEL_M() { return 2.5; }

    // The tubes whose boxes reach tile `key`: the ride's and those of the side roads drawn now
    tubesNear(key) {
        if (!this.tubeCache) this.tubeCache = new Map();
        if (this.tubeCache.has(key)) return this.tubeCache.get(key);
        const [tx, tz] = key.split(',').map(Number), m = WorldData.TILE_M;
        const x0 = tx * m, z0 = tz * m, x1 = x0 + m, z1 = z0 + m;
        const near = b => b[2] >= x0 && b[0] <= x1 && b[3] >= z0 && b[1] <= z1;
        const out = this.rideTubes().filter(tube => near(tube.box));
        for (const list of this.sideTubes.values()) for (const tube of list) if (near(tube.box)) out.push(tube);
        this.tubeCache.set(key, out);
        return out;
    }

    // The tubes a side chunk draws ({la, ra, rb, lb, roof}, RoadMesh.sideStructures): the tiles under them are drawn
    // again, at the level of detail they have, when they change
    setSideTubes(k, segments) {
        const boxes = segments.map(s => { const box = TerrainMesh.tubeBox(s.la, s.ra, s.rb, s.lb, s.roof); return box && s.mouth ? Object.assign(box, { mouth: true }) : box && Object.assign(box, { profile: s.profile || 'box' }); }).filter(Boolean);
        const sign = list => list.map(b => b.box.map(v => Math.round(v * 100)).join(',') + `:${Math.round(b.roof * 100)}`).join('|');
        const old = this.sideTubes.get(k) || [];
        if (sign(old) === sign(boxes)) return;
        if (boxes.length) this.sideTubes.set(k, boxes);
        else this.sideTubes.delete(k);
        if (this.tubeCache) this.tubeCache.clear();
        if (this.streamer) this.streamer.enqueue('tube:horizon', WorldEnvironment.LATER, () => this.clipHorizonSteps());
        const m = WorldData.TILE_M, keys = new Set();
        for (const b of old.concat(boxes)) for (let tx = Math.floor(b.box[0] / m); tx <= Math.floor(b.box[2] / m); tx++) for (let tz = Math.floor(b.box[1] / m); tz <= Math.floor(b.box[3] / m); tz++) keys.add(`${tx},${tz}`);
        for (const key of keys) {
            if (!this.tileMeshes.has(key) || !this.streamer) continue;
            this.streamer.enqueue(`tube:${key}`, WorldEnvironment.LATER, () => {
                const state = this.streamer.tiles.get(key);
                return state && this.tileMeshes.has(key) && this.data.tile(key) ? this.buildTileSteps(key, state.lod) : null;
            });
            // (and what stands on that land stands on it as it is now)
            const [tx, tz] = key.split(',').map(Number);
            this.restandScenery([tx * m + 1, tz * m + 1, (tx + 1) * m - 1, (tz + 1) * m - 1], 0);
        }
    }

    // The least the builds in the queue get of a frame, however long the rest of the world's step took
    static get PUMP_LEAST_MS() { return 1; }

    // Where the choice of the window's houses, boulders and tufts stands in the queue: first, but no sooner than
    // CAPS_GAP_MS after the last while anything else waits. At 60 m/s it was asked for again as soon as it was done, and
    // took over a quarter of the builds' time from the road
    static get CAPS_GAP_MS() { return 1500; }
    capsOrder(budgetMs) {
        const now = this.streamClockMs, made = this.scenery.capsStamp || 0;
        if (made !== this.capsMade) { this.capsMade = made; this.capsAt = now; }
        return budgetMs === Infinity || !(now - this.capsAt < WorldEnvironment.CAPS_GAP_MS) ? 0 : 1e6;
    }

    // Streams the world round the bike and builds what the 4 ms budget allows.
    // position: {x, z}; s: the ride progress; state: what the guide reads, see WorldGuide.update;
    // dtSec: the simulated time since the last update (0 for a call that is not a step of the ride)
    static get VERGE_SEEN_M() { return 160; }
    // A film's camera further than this from where it was a frame ago is at another place
    static get CUT_M() { return 60; }
    update(position, s, state = null, budgetMs = WorldStreamer.BUDGET_MS, dtSec = 0) {
        this.lastBike = position;
        const began = this.streamer.now();
        // A landmark is drawn within LANDMARK_REACH_M: beyond, it is a few pixels and costs the window its triangles
        if (this.landmarkGroup) for (const node of this.landmarkGroup.children) ModelFade.show(node, Math.hypot(node.position.x - position.x, node.position.z - position.z) < WorldEnvironment.LANDMARK_REACH_M);
        // (what a place holds is shown by how near it is: to the camera, while a film looks at another place than the bike's)
        // `cut`: the picture has turned to such a place, or from it
        const seen = this.there || position, was = this.wasSeen, cut = !!was && (!!this.there || was.there) && Math.hypot(seen.x - was.x, seen.z - was.z) > WorldEnvironment.CUT_M;
        this.wasSeen = { x: seen.x, z: seen.z, there: !!this.there };
        if (this.roadworks) this.roadworks.update(seen, Number.isFinite(dtSec) ? dtSec : 0);
        if (this.placeMesh) this.placeMesh.update(seen);
        if (this.rimWorks) this.rimWorks.update(seen);
        if (this.carPark) this.carPark.update(seen, !!this.there, cut);
        for (const mesh of this.verges || []) mesh.visible = [position, ...WorldStreamer.chain(this.also)].some(p => p && Math.hypot(mesh.position.x - p.x, mesh.position.z - p.z) < WorldEnvironment.VERGE_SEEN_M);
        if (this.trail && this.placeMesh) this.trail.update(position, budgetMs === Infinity);
        if (this.roadSigns) this.roadSigns.update(seen, false, Number.isFinite(dtSec) && dtSec > 0);
        // (a window built whole has its railway whole too: what the railway draws sets how far out the land keeps its
        // detail, RailWorld.payLand, and built by the wall clock a busy host held other land than an idle one)
        if (this.rail) this.rail.update(position, dtSec, budgetMs === Infinity ? Infinity : undefined);
        if (this.access) this.access.update(position, budgetMs === Infinity ? Infinity : undefined);
        if (Number.isFinite(dtSec) && dtSec > 0) this.streamClockMs += dtSec * 1000;
        // (the second place of a leg's film: its land is held, and its boulders and houses count as near)
        const also = this.also || null;
        if (this.scenery.also !== also) { this.scenery.also = this.streamer.also = also; this.scenery.capsDirty = this.scenery.treesDirty = true; }
        this.streamer.update(position, s);
        if (this.placed) {
            this.placed = false;
            this.streamer.releasePlacing();
        }
        // The window's caps chosen again when the bike enters another square or the tiles change, as a task in steps
        // (Scenery.rankCapsSteps): made at once on the frame the square changed it took up to 110 ms
        const square = Scenery.snapped(position), key = `${square.x},${square.z}`;
        if (this.scenery.capsDirty || key !== this.scenery.capsCell) this.streamer.enqueue('caps:window', this.capsOrder(budgetMs), () => this.scenery.rankCapsSteps(position, false));
        const choose = () => {
            if (this.town) this.town.update(position);
            this.scenery.rankStones(seen);
            this.scenery.rankTrees(position);
        };
        // (a frame of a ride has one budget for all of it: what the railway, the paths and the choices took comes off the
        // builds' share. Each had its own before, and the frames where they fell together took 10 to 13 ms here)
        if (budgetMs === Infinity) {
            this.streamer.pump(budgetMs);
            choose();
        } else {
            choose();
            // (and more than that budget where the bike outruns the builds: WorldStreamer.haste. What it adds is the
            // builds' alone)
            const wants = this.streamer.haste(budgetMs, s);
            this.streamer.pump(Math.max(WorldEnvironment.PUMP_LEAST_MS, budgetMs - (this.streamer.now() - began)) + wants - budgetMs);
        }
        if (state) this.guide.update(state);
        // (a frame in which a build ran over: the plants beside the road wait for the next, Roadside.frame)
        this.overran = !this.overran && budgetMs !== Infinity && this.streamer.now() - began > WorldEnvironment.OVER_MS;
    }

    // From how long an update on the other work of its frame that can wait does (never two frames in a row)
    static get OVER_MS() { return 6; }

    // Holds the data under a station and resolves when it is ready; the run flow keeps the bike in a placing state until then.
    // The bike's own 900 m of tiles take over from the next update, which lets the hold go.
    place(s) {
        const p = this.route.sample(s, {});
        this.placed = false;
        return this.streamer.ensure(p.x, p.z).then((keys) => {
            this.placed = true;
            return keys;
        });
    }

    // Whether a time set in this world may be submitted to a board
    get submitAllowed() { return this.trusted; }

    // Counters the budget probe and the tests read
    counts() {
        let meshes = 0, instances = 0;
        this.group.traverse(o => {
            if (!o.isMesh) return;
            meshes++;
            if (o.isInstancedMesh) instances += o.count;
        });
        // (a stopping place's props are drawn near the bike only: PlaceMesh.triangles is what is drawn now)
        const props = (this.placeMesh ? this.placeMesh.triangles : 0) + (this.carPark ? this.carPark.drawnTriangles : 0) + (this.roadSigns ? this.roadSigns.triangles : 0) + (this.rail ? this.rail.triangles : 0) + (this.access ? this.access.triangles : 0);
        return { meshes, triangles: Math.round(this.triangleCount + this.scenery.triangles + props), instances, tiles: this.tileMeshes.size, roads: this.roadMeshes.size, sides: this.sideMeshes.size, trees: this.scenery.treeCount, queue: this.streamer.queue.length };
    }

    // Fog is the one landscape setting a world takes from the page
    applyLandscapeConfig(look) {
        if (look && look.fogDensity !== undefined && this.scene.fog && this.scene.fog.density !== undefined) this.scene.fog.density = look.fogDensity;
    }

    // The one-time look of a weather: the road surface (the land keeps its colours; the light and the fog carry the rest)
    applyWeatherVisuals(weatherType, intensity = 1.0) {
        this.writeRoadSurface(this.resolveRoadSurface(weatherType, intensity));
    }

    // A world road's surface is how wet it is: rain wets it by its intensity
    resolveRoadSurface(weatherType, intensity = 1.0) {
        return { wet: weatherType === 'rain' ? intensity : 0 };
    }

    writeRoadSurface(values) {
        RoadSurface.setWet(values.wet);
    }

    dispose() {
        this.data.closed = true;
        this.guide.dispose();
        if (this.roadSigns) this.roadSigns.dispose();
        if (this.rail) this.rail.dispose();
        if (this.access) this.access.dispose();
        if (this.airbase) this.airbase.dispose();
        this.group.traverse(o => {
            if (o.isInstancedMesh) o.dispose();
            if (o.geometry) o.geometry.dispose();
        });
        this.scene.remove(this.group);
        // The edge's textures belong to this world: the land's shader stops reading them
        if (this.edgeFar) {
            LandShade.setEdge(null, null);
            this.edgeFar.colour.dispose();
            this.edgeFar.normal.dispose();
            if (this.drawnMap) this.drawnMap.texture.dispose();
        }
    }
}
