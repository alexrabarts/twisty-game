// StopFilm: the scene at a leg's end told in shots, with cuts. The owner, 2027-01-01: "the cut scenes are now the weak
// point. let's go through them one at a time and storyboard them". A leg with a row in LIST plays its storyboard in place
// of the one long camera (EndShot.Camera) and its Moments; a leg without one plays as before.
//
//   LIST    by leg: the shots in order, each with its length `s`, its lens `hfov` and the method that stages it, `kind`
//   clock   the time on the riders' own ride (StopScene.rideT). It runs on through a shot, and a cut may take it forward
//           to what the shot is about (`clockAt`): no shot waits for a rider who is still on the way
//   shots   staged from where the bikes, the bays and the stop's edge are, never from fixed places, so they hold
//           however the player came over the line. A shot whose place is not clear is left out
//
// StopScene.step asks for the clock (tick) before the riders are placed; Game.stepStopScene asks for the camera (view)
// once they are, since a shot is staged on riders who stand where the clock has them.
class StopFilm {
    static get LIST() {
        return Object.freeze({
            // The lookout over Airolo. The valley is not seen until the last shot but one: it is where the story goes
            'airolo-lookout': Object.freeze([
                { kind: 'road', s: 3.5, hfov: 26 },
                { kind: 'beside', s: 3, hfov: 56 },
                { kind: 'bay', s: 4, hfov: 50 },
                { kind: 'engine', s: 2, hfov: 46 },
                { kind: 'visor', s: 3.5, hfov: 46 },
                { kind: 'rail', s: 4, hfov: 46 },
                { kind: 'valley', s: 4, hfov: 60 },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // Andermatt: the flute player at the bridge hears them first, and the village takes them in. What the photos
            // of the place hold is the second half: someone beside him on the wall who argues, and then only listens
            // (`eye` and `aim`: of a sight's own plan [x, z, up] where the row names a `site`, else of the world [x, up, z])
            'lookout-andermatt': Object.freeze([
                { kind: 'piper', s: 2.5, hfov: 44, site: 'faun', eye: [1.7, -1.75, 1.72], to: [1.15, -2.15, 1.7], aim: [-0.3, 0.1, 1.36] },
                { kind: 'road', s: 3.5, hfov: 32 },
                { kind: 'window', s: 3, hfov: 64, eye: [629, 5, -505], aim: [645, 1.5, -490], to: [643, 1.5, -490], leftM: 30 },
                { kind: 'yard', s: 3.5, hfov: 54, eyes: [[641, 0.75, -498.5], [637, 0.8, -497]], aim: [621, 1.5, -488], leftM: 10.5 },
                { kind: 'church', s: 3.5, hfov: 62, site: 'church' },
                { kind: 'chat', s: 3.5, hfov: 44, site: 'faun', eye: [-0.15, -2.4, 1.7], to: [-0.6, -2.3, 1.66], aim: [-0.4, 0.1, 1.48], seat: [-0.72, 0.2, 1] },
                { kind: 'beers', s: 4, hfov: 58, site: 'andermatt', eye: [-5.6, 14.6, 1.45], to: [-7.3, 15.6, 1.32], glance: [-6.3, 17.3, 0.95], aim: [-6.35, 18.1, 1.3], stand: [[-6.82, 18.2], [-5.88, 18.17]] },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // The Susten: out of the last gallery and into the car park, which no photo shows; then back to the lay-by 2.3 km
            // under it, where the group stopped on three of its tours: the thistles at its edge, a thumb up from each of the three
            // who stood there, and the one who sat on the bike and looked along the mountains. Places there are [along, right, up]
            // (layby)
            'goeschenen-susten': Object.freeze([
                { kind: 'portal', s: 3.5, hfov: 34 },
                { kind: 'bay', s: 3.5, hfov: 52 },
                { kind: 'visor', s: 3, hfov: 46 },
                { kind: 'thistles', s: 3.5, hfov: 48, land: [-10313, -11431], eye: [14.6, 11.2, 0.62], to: [14.3, 10.9, 0.66], aim: [6.4, 9.2, 0.72] },
                { kind: 'thumbs', s: 3.5, hfov: 60, land: [-10313, -11431], eye: [-4.4, 9.2, 1.72], aim: [-1.9, 9.42, 1.45], stand: [[-2.35, 9.85], [-1.95, 9.2], [-2.2, 8.5]] },
                { kind: 'overlook', s: 4.5, hfov: 50, land: [-10313, -11431], eye: [0.2, 6.6, 1.15], to: [1.2, 6.9, 1.15], aim: [2.4, 12, 1.2], stand: [2, 11.4] },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // Wassen, where no photo was taken, so the stop is told plainly; then back up to what the day's photos hold: the
            // old fort over Andermatt, an empty gun position, and someone on the rock at its edge with the village below
            'andermatt-goeschenen': Object.freeze([
                { kind: 'road', s: 3.5, hfov: 28 },
                { kind: 'beside', s: 3, hfov: 56 },
                { kind: 'bay', s: 4, hfov: 52 },
                { kind: 'visor', s: 3.5, hfov: 46, back: true },
                { kind: 'ruin', s: 3, hfov: 54, site: 'gunpit', land: [-400, -1530], eye: [0.6, -12.6, 1.75], to: [0.9, -10.9, 1.7], aim: [0, 8, 1.35], from: [-0.9, -1.2], walk: [-0.5, 2.4] },
                { kind: 'lookout', s: 4, hfov: 58, site: 'outlook', land: [-400, -1530], eye: [2.4, 7.5, 1.45], to: [2.1, 6.2, 1.42], aim: [-4, -40, -4.4], stand: [0, 0] },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // Gadmen, where no photo was taken; then back up the pass to what the photos of four tours hold. The bend over the
            // tunnels as the drone saw it, the black bike along its granite wall, the view from its saddle, someone who
            // looks down the valley; and the walled bend 7 km on, two bikes one behind the other. Places at the wall are
            // the sight's own, [x, z, up]; the air's are [x, height, z] of the world
            'susten-gadmen': Object.freeze([
                { kind: 'road', s: 3.5, hfov: 28, bell: true },
                { kind: 'bay', s: 3.5, hfov: 52, still: 0.5 },
                { kind: 'drone', s: 5, hfov: 54, land: StopFilm.HAIRPIN, eye: [-13400, 1997, -11135], to: [-13490, 1957.5, -11182], aim: [-13560, 1925, -11250], glance: [-13541, 1943, -11219], from: 32138, mps: 13, gapM: 13 },
                { kind: 'rest', s: 3.5, hfov: 50, land: StopFilm.HAIRPIN, site: 'hairpinRim', fine: 'bike02_speed_triple', bike: [0.1, -4.4, -1.02], eye: [0.25, 3.7, 1.02], to: [0.1, 3.1, 0.95], aim: [-0.05, 0, 0.72] },
                { kind: 'rest', s: 3.5, hfov: 62, land: StopFilm.HAIRPIN, site: 'hairpinRim', fine: 'bike02_speed_triple', bike: [0.1, -4.4, -1.02], eye: [-0.46, 0.12, 1.44], to: [-0.44, 0.1, 1.42], aim: [0.72, 0.02, 0.9], glance: [0.72, -0.3, 0.98] },
                { kind: 'watch', s: 3.5, hfov: 52, land: StopFilm.HAIRPIN, site: 'hairpinRim', stand: [-5.1, 0.6], toward: [-60, -6], eye: [0.7, -3.7, 1.6] },
                { kind: 'pass', s: 4, hfov: 64, land: [-15993, -12233], eye: [-15993, 1.45, -12233], bearing: 252, from: 39659, mps: 8.5, gapM: 8 },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // Innertkirchen: the lunch of four tours. On the way in, what happened at a garage along the road: a bike on its
            // side; then the restaurant, a bike outside it with a helmet and a jacket left on it, the cat, and the table.
            // Places are a sight's own, [x, z, up]
            'gadmen-innertkirchen': Object.freeze([
                { kind: 'road', s: 3.5, hfov: 30, crickets: true },
                { kind: 'fallen', s: 3.5, hfov: 54, land: [-27491.3, -7806.7], site: 'garage', who: 'garageRider', fine: 'bike07_mt09_black', eye: [3.1, -7.3, 1.6], to: [2.5, -6.1, 1.15], aim: [1.0, -2.2, 0.75], glance: [1.1, -2.3, 0.5] },
                { kind: 'bay', s: 3.5, hfov: 50, still: 0.9, site: 'innertkirchen', eyes: [[27.5, -18.4, 1.0], [26.5, -17, 0.9], [27.5, -14.5, 0.9]] },
                { kind: 'outside', s: 3.5, hfov: 60, site: 'innertkirchen', fine: 'bike10_tiger900', bike: [0.4, -13.2, -1.5], eye: [1.5, -17.4, 1.7], to: [1.25, -16.6, 1.55], aim: [1.9, -9, 1.75], guests: [[-2.5, -5.73, 1], [-1.7, -5.73, 0], [-2.5, -4.17, 0], [0.5, -5.73, 0], [1.3, -4.17, 1], [6.5, -5.73, 0], [7.3, -4.17, 1]] },
                { kind: 'cat', s: 3, hfov: 42, site: 'lunchCat', eye: [8.9, -7.35, 0.62], to: [9.3, -7.5, 0.5], aim: [9.55, -6.72, 0.27] },
                { kind: 'lift', s: 3.5, hfov: 50, site: 'innertkirchen', eye: [-1.4, -8.7, 1.35], bearing: 322 },
                { kind: 'plates', s: 3.5, hfov: 50, site: 'innertkirchen', table: 1, eye: [-0.1, -0.64, 1.17], to: [-0.28, -0.6, 1.14], aim: [-0.2, -0.13, 0.77], glance: [-0.24, -0.1, 0.77] },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // Lake Brienz: the stop of two autumns. The bike under the walnut, the red boat, the sleep in the grass and what
            // is over it, and the swan. Places are the sight's own, [x, z, up], the lake toward -z
            'innertkirchen-iseltwald': Object.freeze([
                { kind: 'road', s: 3.5, hfov: 52, waves: true, lens: 16839, from: 16826, mps: 11, gapM: 9 },
                { kind: 'bay', s: 3, hfov: 50, still: 0.9 },
                { kind: 'shade', s: 3.5, hfov: 62, site: 'iseltwald', fine: 'bike02_speed_triple', bike: [6.0, -11.2, -1.45], eye: [4.5, -7.3, 1.1], to: [5.6, -7.1, 1.1], aim: [5.1, -12, 1.15], waves: true },
                { kind: 'boat', s: 3.5, hfov: 62, site: 'iseltwald', eye: [2.9, -13.1, 1.35], to: [2.7, -13.3, 1.3], aim: [0.3, -14.3, 0.9], waves: true },
                { kind: 'asleep', s: 3.5, hfov: 50, site: 'iseltwald', eye: [-3.3, -12.4, 0.42], to: [-3.5, -12.8, 0.38], aim: [-4.5, -14.6, 0.3], crickets: true },
                { kind: 'above', s: 2.5, hfov: 75, site: 'iseltwald', eye: [2.6, -12.4, 0.35], to: [2.6, -12.4, 0.35], aim: [2.9, -11.9, 6] },
                { kind: 'swan', s: 4, hfov: 44, site: 'iseltwald', eye: [-3.9, -19.5, 0.5], to: [-3.6, -19.9, 0.42], aim: [-2.25, -22.5, 0.5] },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze)),
            // Lauterbrunnen: in under the flags, the Staubbach over the bikes, the sun in the valley, and then somebody is
            // hungry. Places are [x, up, z]; `fall` is the way from the car park to the fall (the game's heading)
            'iseltwald-lauterbrunnen': Object.freeze([
                { kind: 'street', s: 4, hfov: 58, eye: [-52069.2, 1.3, 4474], bearing: 184, from: 50077, mps: 9.5, gapM: 7 },
                { kind: 'bay', s: 3, hfov: 50, still: 0.9 },
                { kind: 'falls', s: 5, hfov: 62, fall: -0.592, bikes: [[-52032.2, 4799.9, 0.1], [-52033.7, 4798.2, -0.05]] },
                { kind: 'lane', s: 3, hfov: 78, eye: [-52112, 1.65, 4703], to: [-52112.5, 1.65, 4705], bearing: 190, pitch: 23, sun: [-11, 59, 80], pole: [-52106.2, 4714, [-52150, 40, 4640], [-52098, 9, 4760]] },
                { kind: 'hangry', s: 3.5, hfov: 50, fall: -0.592, at: [-52031.2, 4801.2] },
                { kind: 'cookie', s: 4.5, hfov: 46, fall: -0.592, at: [-52031.2, 4801.2] },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze))
        });
    }
    static get SERVED() { return 'assets/places/served.glb'; }
    static get HAIRPIN() { return StopFilm.hairpin || (StopFilm.hairpin = Object.freeze([-13545, -11222])); }

    static get RULE() {
        return StopFilm.rule || (StopFilm.rule = Object.freeze({
            // The result card comes up this long into the held view
            cardS: 1,
            // The bay shot starts with the player this far (m) from its bay, the engine shot this long before it stops
            bayM: 14, stopS: 0.9,
            // The engine is switched off and the side stand goes down this long after it stops
            offS: 0.45, standS: 0.35,
            // The leg is already on its way over the seat as the visor shot opens, and the visor goes up this long after
            // the rider's hand lets go of the bike
            legS: 0.5, visorS: 0.25,
            // The walk to the rail (m), and its pace against a full walk
            walkM: 2.6, pace: 0.85,
            // The gallery shot opens this long before the player is out of it
            mouthS: 2.6,
            // The drawn road's height over the ground that bikes ride (m)
            roadM: 0.021, towerM: [24, 33, 120], towerShare: 0.55,
            // No rider but the one in the shot nearer than this to the line from the lens to it
            clearM: 0.7,
            // A place the film goes back to is ready once its land stands this far round it (m)
            landM: 130, passM: 2.4
        }));
    }

    static begin(scene, env, game) {
        const list = StopFilm.LIST[(env.config && env.config.id) || ''];
        return list && typeof Moments !== 'undefined' ? new StopFilm(scene, env, game, list) : null;
    }

    constructor(scene, env, game, list) {
        this.scene = scene;
        this.env = env;
        this.game = game;
        this.list = list;
        // (its riders' acts, its flowers and their clean-up are the Moments' own)
        this.acts = new Moments(scene, env, game.scene, game.sights);
        this.acts.queue.length = 0;
        const parked = env.carPark && env.carPark.parked;
        if (parked) Object.assign(parked, { filmed: true, last: null });
        this.k = -1;
        this.t = 0;
        this.clock = 0;
        this.shot = null;
        this.walkers = [];
        this.parts = [];
        this.last = null;
        this.me = scene.riders[scene.playerIndex];
        // The film gets the player off its bike in a shot of its own (StopScene.stand waits for it)
        this.me.waits = list.some(row => row.kind === 'visor' || row.kind === 'church');
        this.over = false;
        // (the bike that is looked at from close to: its file comes while the group rides in)
        this.served = null;
        if (list.some(row => ['outside', 'lift', 'plates'].includes(row.kind)) && typeof SceneAssets !== 'undefined') SceneAssets.loadModel(StopFilm.SERVED).then((model) => { if (!this.gone) this.served = model; }).catch(error => console.warn('stop film: what is on the table did not load', error));
        // (a face that can frown, and hands with fingers)
        this.hunger = null;
        if (list.some(row => row.kind === 'hangry' || row.kind === 'cookie') && typeof HungerProps !== 'undefined') HungerProps.load().then((made) => { if (!this.gone) this.hunger = made; }).catch(error => console.warn('stop film: nobody is hungry', error));
        this.fines = new Map();
        if (typeof BikeModels !== 'undefined' && BikeModels.fine) for (const id of new Set(list.map(row => row.fine).filter(Boolean))) BikeModels.fine(id).then((fine) => { if (this.gone) fine.userData.free(); else this.fines.set(id, fine); }).catch(error => console.warn('stop film: the black bike did not load', error));
    }

    get row() { return this.list[this.k] || null; }
    // How long until the held view: what the air and the drawing raise ease to (StopScene.hazeAt)
    get holdS() { return this.list.reduce((n, row) => n + (Number.isFinite(row.s) ? row.s : 0), 0); }

    // ---- the clock ----

    // One frame on: the next shot where this one is over. Returns the ride's clock
    tick(dt) {
        if (this.over) return this.clock;
        this.t += dt;
        this.clock += dt;
        // (a quick rider is in its bay before the shot of it is over: the engine is not missed)
        const stops = this.list.findIndex(row => row.kind === 'engine' || row.kind === 'church');
        const late = this.k >= 0 && this.k < stops && this.clock >= this.clockAt(this.list[stops]);
        if (this.k < 0 || this.t >= this.row.s || this.missed || late) this.cut();
        return this.clock;
    }

    cut() {
        this.clear();
        this.k = Math.min(this.k + 1, this.list.length - 1);
        this.t = 0;
        this.missed = false;
        this.clock = Math.max(this.clock, this.clockAt(this.row));
    }

    // Where a cut takes the ride's clock: to the moment the shot is about
    clockAt({ kind, leftM }) {
        const { scene } = this, R = StopFilm.RULE, parked = scene.playerParkedS;
        if (kind === 'bay') return this.whenLeft(R.bayM);
        if (kind === 'portal') return this.nearMouth();
        if (kind === 'engine') return parked - R.stopS;
        if (kind === 'window' || kind === 'yard') return this.whenLeft(leftM);
        if (kind === 'visor' || kind === 'church') return parked + R.offS;
        if (['rail', 'valley', 'chat', 'beers', 'ruin', 'lookout', 'thistles', 'thumbs', 'overlook', 'drone', 'rest', 'watch', 'pass', 'outside', 'cat', 'lift', 'plates', 'shade', 'boat', 'asleep', 'above', 'swan', 'falls', 'lane', 'hangry', 'cookie', 'hold'].includes(kind)) return scene.allParkedS + StopScene.GET_OFF_S + 0.05;
        return 0;
    }

    // A few seconds before the player leaves the last gallery before the stop
    nearMouth() {
        const { route, endS } = this.env, { ride, playerIndex, playerParkedS, stop } = this.scene, at = {}, near = {};
        // (its first row in the open, which may lie past the stop's own s)
        const points = route.points, within = points.findLastIndex(p => p.bits & 5 && p.s < (stop && stop.s ? stop.s : endS));
        if (within < 0) return 0;
        const last = points.slice(within).find(p => !(p.bits & 5)) || points[within];
        for (let t = 0; t < playerParkedS; t += 0.1) {
            const p = EndShot.trackAt(ride, playerIndex, t, at);
            if (route.project(p.x, p.z, null, near).s >= last.s) return Math.max(0, t - StopFilm.RULE.mouthS);
        }
        return 0;
    }

    // When the player has `m` metres left to its bay
    whenLeft(m) {
        const { ride, playerIndex } = this.scene, end = this.me.way.length, at = {};
        for (let t = this.scene.playerParkedS; t > 0; t -= 0.1) if (end - EndShot.trackAt(ride, playerIndex, t, at).m >= m) return t;
        return 0;
    }

    // ---- a place away from the stop ----

    // Where a row still to come, or this one, plays away from the stop ({x, z}): its land is held beside the stop's from
    // the film's first frame (Game's stop scene, WorldStreamer.also). Null once the last of them is over
    get land() {
        if (this.over) return null;
        const [first, second] = this.places;
        if (!first) return null;
        // (a second place, `next`, is asked for once the first stands)
        const next = second && this.standing(first) ? second : null, key = `${first}|${next}`, held = this.lands || (this.lands = new Map());
        if (!held.has(key)) held.set(key, { x: first[0], z: first[1], ...(next ? { next: { x: next[0], z: next[1] } } : {}) });
        return held.get(key);
    }

    // The places of this row and those to come, each once
    get places() {
        const list = [];
        for (let k = Math.max(0, this.k); k < this.list.length; k++) { const { land } = this.list[k]; if (land && !list.some(p => p[0] === land[0] && p[1] === land[1])) list.push(land); }
        return list;
    }

    // Whether a place has come to stand since the film began
    standing(place) {
        const up = this.up || (this.up = new Set()), key = `${place}`;
        if (!up.has(key) && this.landed(place)) up.add(key);
        return up.has(key);
    }

    // Where the camera cuts to and from there, once the land stands: the small growth is made round each of them before
    // the cut (Roadside.frame). Null before, and when the last of them is over
    get looks() {
        if (!this.land) return null;
        const up = this.places.filter(p => this.standing(p));
        if (!up.length) return null;
        const { eye } = this.scene.hold, key = up.join('|');
        // (the held view finds its place once all have parked)
        if (this.eyes && this.eyesOf === key && Math.hypot(this.eyes.at(-1).x - eye.x, this.eyes.at(-1).z - eye.z) < 1) return this.eyes;
        this.eyesOf = key;
        return (this.eyes = [...this.list.filter(row => row.land && up.includes(row.land)).map(row => this.eyeOf(row)).filter(Boolean), { x: eye.x, z: eye.z }]);
    }

    // Where a row's camera stands on the ground of a place away from the stop; null for one in the air
    eyeOf(row) {
        if (row.kind === 'drone') return null;
        if (row.kind === 'pass') return { x: row.eye[0], z: row.eye[2] };
        return row.site ? this.spot(WorldSights.SITES[row.site], row.bike || row.stand ? [...(row.bike || row.stand).slice(0, 2), 0] : row.eye) : this.layby(...row.eye);
    }

    // The place the camera is at now, where that is not the stop: what the sun's shadows and the far trees are read from
    get there() {
        if (this.over || !this.shot || !this.row.land) return null;
        const { eye } = this.last || {};
        return eye ? (this.at3 = this.at3 || new THREE.Vector3()).set(eye.x, eye.y, eye.z) : null;
    }

    // Whether the land of a row's place is built: a slow line or a small device has the film without it
    landed(place = this.row.land) {
        const { streamer } = this.env;
        return !!streamer && !!streamer.alsoReady && streamer.alsoReady(StopFilm.RULE.landM, { x: place[0], z: place[1] });
    }

    // ---- the camera ----

    // This frame's camera, the riders in their places
    view(dt) {
        if (!this.shot && !this.missed) {
            try {
                this.shot = this[this.row.kind](this.row);
            } catch (error) {
                console.warn(`stop film: the ${this.row.kind} shot is left out`, error);
            }
            // (left out: the next frame cuts on)
            if (!this.shot) {
                this.clear();
                this.missed = true;
                if (this.row.kind === 'visor' || this.row.kind === 'church') this.me.waits = false;
            }
        }
        this.stepStand(dt);
        this.plant();
        for (const w of this.walkers) this.walk(w, dt);
        if (this.shot) this.last = this.shot.at(this.t, Math.min(1, this.t / this.row.s), dt);
        return this.last;
    }

    get held() { return this.over || (!!this.row && this.row.kind === 'hold'); }
    get cardDue() { return this.over || (this.held && this.t >= StopFilm.RULE.cardS); }
    // The player's engine: off once its shot has switched it off
    get engineOff() { return this.scene.rideT >= this.scene.playerParkedS + StopFilm.RULE.offS; }

    // What a shot moved goes back: the riders beside their bikes, the flowers away
    clear(all = false) {
        const { shot } = this;
        this.shot = null;
        if (shot && shot.end) shot.end();
        this.acts.clear();
        if (shot && shot.stay && !all) return;
        if (!all && this.k + 1 < this.list.length && this.row && this.walkers.length && this.list.slice(0, this.k).some(row => row.kind === 'rail')) return;
        for (const w of this.walkers) this.stopWalk(w);
        this.walkers = [];
    }

    // A skip or the scene's end
    end() {
        if (this.over) return;
        this.clear(true);
        const { bike } = this.me;
        if (bike.pickup) { bike.pickup = null; for (const limbs of [bike.arms, bike.legs]) for (const side of [-1, 1]) limbs[side].rest(); bike.rider.position.copy(bike.riderBasePos); bike.rider.rotation.set(bike.riderBaseRotX || 0, 0, 0); }
        this.me.waits = false;
        this.over = true;
        this.breeze(0);
    }

    // The scene is gone: what was hung on the bikes comes off
    dispose() {
        this.end();
        const parked = this.env.carPark && this.env.carPark.parked;
        if (parked) Object.assign(parked, { filmed: false, last: null });
        if (this.crown) { this.crown.geometry.dispose(); this.crown.material.dispose(); this.crown.dispose(); this.crown = null; }
        if (this.shallows) { this.shallows.userData.free(); this.shallows = null; }
        for (const part of this.parts) { if (part.parent) part.parent.remove(part); part.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); }
        this.parts = [];
        this.gone = true;
        for (const { userData: { kit, free } } of this.fines.values()) { if (kit) kit.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); free(); }
        this.fines.clear();
        this.served = null;
        for (const { lens, material, dark } of this.lamps || []) { (dark || lens.material).dispose(); lens.material = material; }
        this.lamps = null;
        for (const r of this.scene.riders) { const group = this.groupOf(r); if (group) group.rotation.x = 0; }
    }

    // ---- places ----

    groundY(x, z) { return this.acts.groundY(x, z); }

    // A rider on the ride at the clock t: {x, y, z, h}
    riderAt(k, t) {
        const at = EndShot.trackAt(this.scene.ride, k, t, {}), on = EndShot.wayAt(this.scene.riders[k].way, at.m, {});
        return { x: at.x, y: on.y, z: at.z, h: at.heading, m: at.m };
    }

    get player() { return this.riding ? this.riding.lead : this.riderAt(this.scene.playerIndex, this.scene.rideT); }

    // The player's bay, on the ground
    bayPlace() { const { slot } = this.me; return { x: slot.x, y: this.riderAt(this.scene.playerIndex, this.scene.playerParkedS).y, z: slot.z, h: slot.heading }; }

    // A place in a frame {x, y, z, h}: [metres ahead, metres to its left, metres up]
    static at(f, [ahead, left, up]) {
        const s = Math.sin(f.h), c = Math.cos(f.h);
        return { x: f.x + s * ahead + c * left, y: f.y + up, z: f.z + c * ahead - s * left };
    }

    aim(eye, at, hfov) {
        // (never in the ground, whatever the land does beside the road)
        const y = this.groundY(eye.x, eye.z);
        if (Number.isFinite(y) && eye.y < y + 0.28) eye.y = y + 0.28;
        return Moments.aim(eye, at, hfov, this.scene.aspect);
    }

    // Whether a lens at `eye` sees `at`: on land no higher than it, nothing solid round it, no wall between, and no rider
    // but the player near the line at the clock t
    sees(eye, at, t, clear = StopFilm.RULE.clearM) {
        const { env, scene } = this, props = env.scenery && env.scenery.props, y = this.groundY(eye.x, eye.z);
        if (!Number.isFinite(y) || y > eye.y - 0.2 || y < eye.y - 6) return false;
        if (props && props.at && props.at(eye.x, eye.z, 0.3)) return false;
        const near = StopScene.facesNear((x, z, reach) => env.cameraFaces(x, z, reach), (eye.x + at.x) / 2, (eye.z + at.z) / 2, 8 + Math.hypot(at.x - eye.x, at.z - eye.z));
        if (EndShot.faceShare(near, eye, at, 0) < 1) return false;
        const dx = at.x - eye.x, dz = at.z - eye.z, len = dx * dx + dz * dz || 1;
        return scene.riders.every((r, k) => {
            if (r === this.me) return true;
            const p = this.riderAt(k, t), u = Math.max(0, Math.min(1, ((p.x - eye.x) * dx + (p.z - eye.z) * dz) / len));
            return Math.hypot(eye.x + dx * u - p.x, eye.z + dz * u - p.z) > clear;
        });
    }

    // Whether a place is on the stop's own paving: a lens outside it has the railing before it
    paved(p) {
        const area = (this.env.stopAreas || []).find(a => a.stop && this.scene.stop && a.stop.id === this.scene.stop.id);
        return !area || !area.edgeDistance || area.edgeDistance(p.x, p.z) <= 0;
    }

    // ---- the shots ----

    // By the road ahead of the player, a long lens low over the verge: the group comes round the bend toward it
    road(row) {
        if (row.from) return this.along(row);
        const { scene } = this, way = this.me.way, from = this.riderAt(scene.playerIndex, scene.rideT), to = this.riderAt(scene.playerIndex, scene.rideT + row.s);
        for (const [past, side] of [[14, -2.6], [14, 2.6], [20, -2.6], [20, 2.6], [9, -2.4], [9, 2.4], [14, -4], [14, 4]]) {
            const p = EndShot.wayAt(way, Math.min(way.length, to.m + past), {}), eye = StopFilm.at({ ...p, h: p.h }, [0, side, 0.75]);
            if (!this.sees(eye, { ...from, y: from.y + 1 }, scene.rideT) || !this.sees(eye, { ...to, y: to.y + 1 }, scene.rideT + row.s)) continue;
            return {
                away: true,
                at: (t) => {
                    // (the group over the middle of the picture, the player a little under it: the lens turns with them)
                    const p = this.player;
                    return this.aim({ ...eye }, { x: p.x, y: p.y + 1.15, z: p.z }, row.hfov);
                }
            };
        }
        return null;
    }

    // Beside the road a little before the stop (`lens`, its s), where what the leg comes to shows across it: the group goes
    // by, and the lens turns with the player for half of the way
    along(row) {
        const at = this.env.route.sample(row.lens, {}), side = at.width / 2 + 0.35, x = at.x + Math.cos(at.heading) * side, z = at.z - Math.sin(at.heading) * side, y = this.groundY(x, z);
        // (the land may fall away from the road's edge there, but may not stand over the lens)
        if (!(y < at.y + 1)) return null;
        const group = this.convoy(row), eye = { x, y: Math.max(y, at.y) + 1.35, z }, over = at.heading - Math.PI / 2;
        return {
            away: true,
            at: (t) => {
                group.put(t);
                const p = this.groupOf(this.me).position, h = Math.atan2(p.x - x, p.z - z), turn = Math.atan2(Math.sin(h - over), Math.cos(h - over)), a = over + Math.max(-0.5, Math.min(0.42, turn * 0.5));
                return this.aim({ ...eye }, { x: x + 20 * Math.sin(a), y: eye.y + 1.1, z: z + 20 * Math.cos(a) }, row.hfov);
            },
            end: () => group.back()
        };
    }

    // Low beside the front wheel, moving with the bike
    beside(row) {
        const { scene } = this, end = scene.rideT + row.s;
        for (const side of [1, -1]) {
            const from = [3, 3.5 * side, 0.5], to = [1.9, 3.4 * side, 0.45];
            const clear = [0, 0.25, 0.5, 0.75, 1].every((u) => {
                const t = scene.rideT + (end - scene.rideT) * u, p = this.riderAt(scene.playerIndex, t), eye = StopFilm.at(p, from.map((v, i) => v + (to[i] - v) * u));
                return this.sees({ ...eye, y: eye.y + 0.3 }, { ...p, y: p.y + 0.9 }, t);
            });
            if (!clear) continue;
            return {
                at: (t, share) => {
                    const p = this.player, k = Moments.ease(share);
                    return this.aim(StopFilm.at(p, from.map((v, i) => v + (to[i] - v) * k)), StopFilm.at(p, [0.25, 0, 0.88]), row.hfov);
                }
            };
        }
        return null;
    }

    // Knee height by the parking bay, turning with the player as it rolls in
    // (`still`: as low as that and not moving, and no nearer to those who come after than they may pass it)
    bay(row) {
        // (a place of its own, a sight's [x, z, up], where the view from beside the bay is of a wall or through a chair)
        for (const eye of row.eyes || []) {
            const { scene } = this, at = this.spot(WorldSights.SITES[row.site], eye), rider = s => { const p = this.riderAt(scene.playerIndex, scene.rideT + s); return { ...p, y: p.y + 0.9 }; };
            if (this.passes(at, row.s) > StopFilm.RULE.passM && [0, row.s / 2, row.s].every(s => this.sees(at, rider(s), scene.rideT + s))) return { at: () => { const p = this.player; return this.aim(at, StopFilm.at(p, [0, 0, 0.92]), row.hfov); } };
        }
        const eyes = [[3.6, 4.6, 0.95], [3.6, -4.6, 0.95], [5, 2.6, 0.95], [5, -2.6, 0.95], [2.6, 3.4, 0.95], [2.6, -3.4, 0.95], [3.4, 1.6, 0.95], [3.4, -1.6, 0.95], [0.5, 4.6, 0.95], [0.5, -4.6, 0.95], [-2, 4.4, 0.95], [-2, -4.4, 0.95], [-2, 6, 1.1], [-2, -6, 1.1]];
        return this.byBay(row, row.still ? eyes.map(([a, b]) => [a, b, row.still]) : eyes, () => { const p = this.player; return StopFilm.at(p, [0, 0, 0.92]); }, row.still ? 0 : 0.5);
    }

    // The engine close to, as the bike stops, the stand goes down and it is switched off
    engine(row) {
        return this.byBay(row, [[0.95, 1.75, 0.5], [0.95, -1.75, 0.5], [1.5, 1.3, 0.55], [1.5, -1.3, 0.55], [1.9, 0.8, 0.6], [1.9, -0.8, 0.6], [2, 0.35, 0.7], [2, -0.35, 0.7]], () => StopFilm.at(this.player, [0.1, 0, 0.45]), 0);
    }

    // How near to a place a rider who is still on the way comes in the next `s` seconds, m (one that has parked is in the
    // picture or not by `sees`)
    passes(eye, s) {
        const { scene } = this;
        let least = Infinity;
        for (let k = 0; k < scene.riders.length; k++) {
            if (k === scene.playerIndex) continue;
            for (let t = 0; t <= s && scene.rideT + t < scene.riders[k].parkedAt; t += 0.25) { const p = this.riderAt(k, scene.rideT + t); if (p) least = Math.min(least, Math.hypot(p.x - eye.x, p.z - eye.z)); }
        }
        return least;
    }

    byBay(row, eyes, look, slide) {
        const bay = this.bayPlace(), { scene } = this, half = scene.rideT + row.s / 2;
        const p = this.riderAt(scene.playerIndex, half);
        const apart = e => !row.still || this.passes(StopFilm.at(bay, e), row.s) > StopFilm.RULE.passM;
        const spot = eyes.find(e => apart(e) && this.paved(StopFilm.at(bay, e)) && this.sees(StopFilm.at(bay, e), { ...p, y: p.y + 0.9 }, half) && this.sees(StopFilm.at(bay, e), { ...p, y: p.y + 0.9 }, scene.rideT + row.s));
        if (!spot) return null;
        return { at: (t, share) => this.aim(StopFilm.at(bay, [spot[0] - slide * (share - 0.5), spot[1], spot[2]]), look(), row.hfov) };
    }

    // The player off the bike: the leg comes over the seat, a hand turns the visor up, and it looks out past the lens,
    // the way the view lies. The others park behind
    visor(row) {
        const { scene, me } = this, { bike } = me, R = StopFilm.RULE, bay = this.bayPlace(), view = row.back ? this.backHeading : this.viewHeading;
        const side = [1, -1].find(a => !this.crowded(a, scene.rideT + row.s));
        if (!side) return this.seated(row);
        // (mountPlace gives the step aside without its sign)
        const [aside, ahead] = bike.mountPlace ? bike.mountPlace(side) : [StopScene.STAND_SIDE_M, 0], stands = StopFilm.at(bay, [ahead, side * aside, 0]);
        const eyeAt = (turn, m, up) => StopFilm.at({ ...stands, h: view + turn }, [m, 0, up]), look = { ...stands, y: stands.y + 1.32 };
        // (the nearer places are for a bay with bikes all round it)
        const places = [2.6, 2.1, 1.7].flatMap(m => [0.3, 0.5, 0.1, 0.75, -0.2, 1, -0.5, 1.3, -0.8].map(a => [a, m]));
        // (between two bikes a shoulder at the picture's edge is better than no shot)
        const open = clear => places.find(([a, m]) => this.paved(eyeAt(a, m, 1.45)) && this.sees(eyeAt(a, m, 1.45), look, scene.rideT, clear) && this.sees(eyeAt(a, m, 1.45), look, scene.rideT + row.s, clear));
        const spot = open(R.clearM) || open(0.5) || open(0.35);
        if (!spot) return null;
        const [turn, far] = spot;
        const off = this.getOff(side, stands, view);
        return {
            at: (t, share, dt) => {
                off.step(dt);
                const k = Moments.ease(share);
                return this.aim(eyeAt(turn, far - 0.19 * far * k, 1.45), { ...look, y: look.y + 0.06 * k }, row.hfov);
            },
            // (cut away before it was off: it stands beside the bike as the others do)
            end: () => off.end()
        };
    }

    // The player gets off on a side (1 left, -1 right) and turns to `view`, a hand turning the visor up: `step` each
    // frame, `end` at the cut (it stands beside the bike as the others do, off or not)
    getOff(side, stands, view) {
        // (the way it faces as it comes off is measured from the drawn rider, so nothing turns on the frame it lets go)
        const { me, acts } = this, { bike } = me, R = StopFilm.RULE;
        let act = null, from = 0, since = 0;
        const measure = () => {
            const { rider } = bike, hips = bike.legs[-1].root.clone().add(bike.legs[1].root).multiplyScalar(0.5);
            rider.updateMatrixWorld(true);
            const ahead = rider.getWorldDirection(new THREE.Vector3()), place = rider.localToWorld(hips);
            from = Math.atan2(ahead.x, ahead.z);
            return place;
        };
        if (bike.beginMount && bike.arms && bike.legs) {
            bike.beginMount(-1, side);
            bike.pickup.t -= R.legS;
        }
        let place = null;
        const stand = () => {
            const group = bike.group, kept = [group.position.clone(), group.rotation.z];
            if (bike.pickup) bike.pickup = null;
            if (bike.endFall) bike.endFall();
            group.position.copy(kept[0]);
            group.rotation.z = 0;
            group.updateMatrixWorld(true);
            me.waits = false;
            me.stood = StopScene.stand(me, (x, z) => this.env.ground.groundY(x, z, null));
            if (me.stood) act = acts.move(me, place ? place.x : stands.x, place ? place.z : stands.z, place ? from : view, 'lift');
        };
        return {
            get act() { return act; },
            get since() { return since; },
            step: (dt) => {
                if (bike.pickup) {
                    place = measure();
                    if (bike.stepMount(bike.pickup, dt)) stand();
                } else if (!me.stood) stand();
                if (!act) return;
                since += dt;
                act.heading = from + EndShot.turn(from, view) * Moments.ease(Math.min(1, since / 0.9));
                acts.pose(act, since);
                this.turnVisor(act, Math.max(0, since - R.visorS));
            },
            end: () => { if (!me.stood) stand(); this.visorOpen(act); }
        };
    }

    // Whether a bike stands beside the player's on a side (1 left, -1 right) at the clock t, or is about to
    crowded(side, t) {
        const { x, z, heading } = this.me.slot, s = Math.sin(heading), c = Math.cos(heading);
        return this.scene.riders.some((r) => {
            const dx = r.slot.x - x, dz = r.slot.z - z, aside = (dx * c - dz * s) * side;
            return r !== this.me && aside > 0.3 && aside < 1.7 && Math.abs(dx * s + dz * c) < 1.8 && r.parkedAt < t + 0.6;
        });
    }

    // Bikes on both sides, and no room to get off in the picture: the hand turns the visor up from the saddle
    seated(row) {
        const { scene, me } = this, { bike } = me, bay = this.bayPlace(), look = { ...bay, y: bay.y + 1.42 };
        const eyeAt = (turn, m) => StopFilm.at({ ...bay, h: bay.h + turn }, [m, 0, 1.55]);
        const places = [2.5, 2.1].flatMap(m => [0.25, -0.25, 0.1, -0.1, 0.5, -0.5].map(a => [a, m]));
        const open = clear => places.find(([a, m]) => this.paved(eyeAt(a, m)) && this.sees(eyeAt(a, m), look, scene.rideT, clear) && this.sees(eyeAt(a, m), look, scene.rideT + row.s, clear));
        const spot = open(StopFilm.RULE.clearM) || open(0.35);
        if (!spot || !bike.arms || !bike.visor || bike.figure) return null;
        const arm = bike.arms[1], grip = arm.at().clone(), kept = StopScene.openHelmet(bike), act = { r: me, visor: { position: bike.visor.position.clone(), rotation: bike.visor.rotation.clone() } };
        bike.group.updateMatrixWorld(true);
        const into = bike.rider.getWorldQuaternion(new THREE.Quaternion()).invert();
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(into), ahead = new THREE.Vector3(Math.sin(bay.h), 0, Math.cos(bay.h)).applyQuaternion(into);
        const [o, u, a] = Moments.hands('lift', 0.85)[1];
        const hand = arm.root.clone().add(new THREE.Vector3(o * arm.reach, 0, 0)).addScaledVector(up, u * arm.reach).addScaledVector(ahead, a * arm.reach);
        this.turnVisor(act, 0);
        return {
            at: (t, share) => {
                const on = Moments.ease(Math.min(1, Math.max(0, (t - 0.7) / 0.4))) * (1 - Moments.ease(Math.min(1, Math.max(0, (t - 1.65) / 0.6))));
                arm.place(grip.clone().lerp(hand, on), null);
                this.turnVisor(act, Math.max(0, t - 1.1));
                return this.aim(eyeAt(spot[0], spot[1] - 0.35 * Moments.ease(share)), look, row.hfov);
            },
            end: () => {
                arm.rest();
                StopScene.shutHelmet(bike, kept);
                me.waits = false;
                if (!me.stood) me.stood = StopScene.stand(me, (x, z) => this.env.ground.groundY(x, z, null));
            }
        };
    }

    // The visor at `t` s into being turned up
    turnVisor(m, t) {
        const open = m.r.bike.visor, { visor } = m;
        if (!open || !visor) return;
        const shut = 1 - Moments.ease(Math.min(1, t / 0.45));
        open.rotation.x = visor.rotation.x + StopScene.VISOR_UP * shut;
        open.position.set(visor.position.x, visor.position.y - 0.012 * shut, visor.position.z + 0.008 * shut);
        if (t > 0) this.once('visor', () => this.sound('visor'));
    }
    visorOpen(m) { if (m) this.turnVisor(m, 1); }

    // The heading the held view looks along
    get viewHeading() { const { yaw } = this.scene.hold; return Math.atan2(-Math.sin(yaw), -Math.cos(yaw)); }

    // The heading back along the ride, from the stop to what lies 250 m behind it: a row that looks `back`
    get backHeading() {
        const { route } = this.env, { slot } = this.me, p = route.sample(Math.max(0, this.scene.stop.s - 250), {});
        return Math.atan2(p.x - slot.x, p.z - slot.z);
    }

    // The places along the stop's edge on the view's side, `across` metres to the left of the line the bikes' middle
    // looks out along: {x, y, z, h}, or null where the edge is further than mostM
    edge(across, mostM = 26) {
        const bays = this.scene.riders.map(r => r.slot), n = bays.length, h = this.viewHeading, { env } = this, props = env.scenery && env.scenery.props;
        const mid = { x: bays.reduce((s, b) => s + b.x, 0) / n, y: 0, z: bays.reduce((s, b) => s + b.z, 0) / n, h };
        const area = (env.stopAreas || []).find(a => a.stop && a.stop.id === this.scene.stop.id) || (env.stopAreas || []).find(a => a.edgeDistance(mid.x, mid.z) < 1);
        if (!area) return null;
        for (let m = 0; m < mostM; m += 0.1) {
            const p = StopFilm.at(mid, [m, across, 0]);
            if (area.edgeDistance(p.x, p.z) <= 0 && !(m > 2 && props && props.at && props.at(p.x, p.z, 0.3))) continue;
            const q = StopFilm.at(mid, [m - 0.55, across, 0]);
            return { ...q, y: this.groundY(q.x, q.z), h, m };
        }
        return null;
    }

    // From behind the group at the rail: the player and the nearest rider walk up to one who points down the valley
    rail(row) {
        const { scene, acts } = this, R = StopFilm.RULE, who = acts.stood, h = this.viewHeading;
        const spots = [1.0, -0.1, -1.55].map(across => this.edge(across));
        if (!who.length || spots.some(p => !p || !Number.isFinite(p.y))) return null;
        const mid = { x: (spots[0].x + spots[2].x) / 2, y: (spots[0].y + spots[2].y) / 2, z: (spots[0].z + spots[2].z) / 2, h };
        const tries = [[5.4, 0], [5, 0], [5, -0.6], [5, 0.6], [4.4, 0], [4.4, -0.6], [4.4, 0.6], [3.8, 0], [3.8, -0.5], [3.8, 0.5], [6.4, 1.6], [6.4, -1.6], [4.6, 1.6], [4.6, -1.6]];
        // (all three in the picture, from however near)
        const wide = m => Math.max(row.hfov, Math.atan(2.05 / m) * 360 / Math.PI);
        // (and no parked bike before the lens: half of one at the picture's edge)
        const open = ([m, across]) => scene.riders.every(({ slot }) => {
            const dx = slot.x - mid.x, dz = slot.z - mid.z, ahead = dx * Math.sin(h) + dz * Math.cos(h) + m, aside = Math.abs(dx * Math.cos(h) - dz * Math.sin(h) - across);
            return ahead < -0.9 || aside > 0.9 + Math.max(0, ahead) * Math.tan(wide(m) * Math.PI / 360);
        });
        const clear = tries.filter(([m, across]) => this.sees(StopFilm.at(mid, [-m, across, 1.62]), { ...mid, y: mid.y + 1.2 }, scene.rideT)), back = clear.find(open) || clear[0];
        if (!back) return null;
        for (const [k, r] of who.slice(0, 2).entries()) this.startWalk(r, spots[k], h + (k ? 0.18 : -0.12), R.walkM + 0.5 * k);
        const points = who[2] ? acts.move(who[2], spots[2].x, spots[2].z, h - 0.1, 'valley') : null;
        for (const r of scene.riders) if (r.actions && r.actions.includes('vape')) r.nextPuff = 0.5;
        return {
            at: (t, share) => {
                if (points) acts.pose(points, t);
                const drift = (share - 0.5) * 0.9;
                return this.aim(StopFilm.at(mid, [-back[0], back[1] + drift, 1.62]), { ...mid, y: mid.y + 1.35 }, wide(back[0]));
            },
            // (they are still there in the held view)
            stay: true,
            end: () => { if (points) { acts.back(points); acts.moved = (acts.moved || []).filter(m => m !== points); this.startWalk(who[2], spots[2], h - 0.1, 0); } }
        };
    }

    // Low among the flowers past the edge, then up over them: the valley
    valley(row) {
        const { scene, acts } = this, spot = acts.meadow();
        if (!spot) return null;
        const { x, y, z } = spot, { hold } = scene, h = this.viewHeading, bunch = acts.grow(spot, 0.52);
        return {
            at: (t, share) => {
                acts.sway(bunch, t);
                // (a breath on the flowers first)
                const k = Moments.ease(Math.max(0, Math.min(1, (t - 0.7) / (row.s - 1.1))));
                const eye = StopFilm.at({ x, y, z, h }, [0.25 * k, 0, 0.52 + 2.1 * k]);
                return { eye, yaw: hold.yaw, pitch: 0.03 + (Math.min(hold.pitch, -0.05) - 0.03) * k, roll: 0, fov: EndShot.vfovOf(row.hfov, scene.aspect, 60) };
            }
        };
    }

    // ---- the shots of a place: a row's own eyes, on the sights that stand there ----

    // A place of a sight's own plan, [x, z, up over the ground there], in the world
    spot(site, [x, z, up]) {
        const p = WorldSights.at(site, x, z);
        return { ...p, y: (Number.isFinite(site.y) ? site.y : this.groundY(p.x, p.z)) + up };
    }

    // The drawn group of a sight, or null while it is not there
    sight(site) {
        const { sights } = this.acts, k = sights ? sights.sites.findIndex(q => q.x === site.x && q.z === site.z && q.asset === site.asset) : -1;
        return (k >= 0 && sights.groups[k]) || null;
    }

    // Pieces of a sight out of the picture for a shot, since a rider has them in its hand. Returns what shows them again
    without(site, piece) {
        const gone = this.sight(site).children.filter(m => m.name === `sight:${piece}`), group = this.sight(site);
        for (const mesh of gone) group.remove(mesh);
        return () => { for (const mesh of gone) group.add(mesh); };
    }

    static between(a, b, k) { return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }; }

    // Close to the bronze flute player on the river's wall, a slow step round him: nobody is here yet
    piper(row) {
        const site = WorldSights.SITES[row.site];
        if (!this.sight(site)) return null;
        const [from, to, at] = [row.eye, row.to, row.aim].map(p => this.spot(site, p));
        this.once('flute', () => this.sound('flute'));
        return { at: (t, share) => this.aim(StopFilm.between(from, to, share), at, row.hfov) };
    }

    // From an upper window over its box of flowers: the group goes by below and turns in
    window(row) {
        const [x, up, z] = row.eye, y = this.groundY(x, z), eye = { x, y: y + up, z }, put = ([a, b, c]) => ({ x: a, y: y + b, z: c }), from = put(row.aim), to = put(row.to);
        if (!Number.isFinite(y)) return null;
        const h = Math.atan2((from.x + to.x) / 2 - x, (from.z + to.z) / 2 - z), box = this.acts.add(FilmProps.flowerBox()), sill = StopFilm.at({ ...eye, h }, [0.72, 0.1, -0.52]);
        box.position.set(sill.x, sill.y, sill.z);
        box.rotation.y = h;
        return { at: (t, share) => this.aim({ ...eye }, StopFilm.between(from, to, Moments.ease(share)), row.hfov) };
    }

    // Low and still at the way in: the player has just gone by and rolls up to the house, the next one comes past close
    yard(row) {
        const { scene } = this, aim = { x: row.aim[0], y: 0, z: row.aim[2] };
        const clear = eye => [0, 0.25, 0.5, 0.75, 1].every(u => scene.riders.every((r, k) => { const p = this.riderAt(k, scene.rideT + row.s * u); return Math.hypot(p.x - eye.x, p.z - eye.z) > 1.5; }));
        const eye = row.eyes.map(([x, up, z]) => ({ x, y: this.groundY(x, z) + up, z })).find(e => Number.isFinite(e.y) && clear(e));
        if (!eye) return null;
        aim.y = eye.y - row.eyes[0][1] + row.aim[1];
        return { at: () => this.aim({ ...eye }, aim, row.hfov) };
    }

    // Behind the parked bike at the height of its seat: the player gets off and looks up at the church's tower as the
    // hour strikes
    church(row) {
        const { scene, me } = this, { bike } = me, bay = this.bayPlace(), site = WorldSights.SITES[row.site];
        const side = [1, -1].find(a => !this.crowded(a, scene.rideT + row.s)) || 1;
        const [aside, ahead] = bike.mountPlace ? bike.mountPlace(side) : [StopScene.STAND_SIDE_M, 0], stands = StopFilm.at(bay, [ahead, side * aside, 0]);
        const view = Math.atan2(site.x - stands.x, site.z - stands.z), frame = { ...stands, h: view }, look = { ...stands, y: stands.y + 1.2 };
        // (the tower beside the rider, not behind its back, and no house before it: read over the first of the way there,
        // where the houses of the yard stand)
        const places = [3.4, 3, 2.6, 4, 2.2, 1.9].flatMap(m => [-side, side].flatMap(s => [0.9, 1.15, 0.7, 1.4].map(a => [-m, s * a, 1.25])));
        const towered = (eye, upM) => {
            const to = StopFilm.between(eye, { x: site.x, y: eye.y + upM, z: site.z }, StopFilm.RULE.towerShare), near = StopScene.facesNear((x, z, reach) => this.env.cameraFaces(x, z, reach), (eye.x + to.x) / 2, (eye.z + to.z) / 2, 8 + Math.hypot(to.x - eye.x, to.z - eye.z) / 2);
            return EndShot.faceShare(near, eye, to, 0) >= 1;
        };
        // (and none of the others fills the picture, or meets the lens: as it rides past, in its bay, or where it may
        // stand once it is off)
        const met = (r, k, t) => [this.riderAt(k, t), ...(t < r.parkedAt ? [] : [1, -1].map(a => StopFilm.at({ ...r.slot, y: 0, h: r.slot.heading }, [-StopScene.STAND_BACK_M, a * StopScene.STAND_SIDE_M, 0])))];
        const alone = (eye, nearM) => Array.from({ length: 15 }, (_, i) => scene.rideT + row.s * i / 14).every(t => scene.riders.every((r, k) => r === me || met(r, k, t).every((p) => {
            const dx = p.x - eye.x, dz = p.z - eye.z, far = Math.hypot(dx, dz);
            return far > Math.min(0.9, nearM) && (far > nearM || Math.abs(EndShot.turn(view, Math.atan2(dx, dz))) > 0.8);
        })));
        // (`up`: from over the heads of a full yard)
        // (the whole tower if it can be had, else its clock and its dome over the roofs, else what there is: a face of the
        // church's own neighbours counts as a house before it)
        const open = (clear, nearM, up = 0) => StopFilm.RULE.towerM.reduce((found, upM) => found || places.map(([a, b, c]) => [a, b, c + up]).find((p) => {
            const eye = StopFilm.at(frame, p);
            return this.paved(eye) && towered(eye, upM) && alone(eye, nearM) && this.sees(eye, look, scene.rideT, clear) && this.sees(eye, look, scene.rideT + row.s, clear);
        }), null);
        const spot = open(StopFilm.RULE.clearM, 2.8) || open(0.4, 2) || open(0.4, 1.4) || open(0.3, 0.9) || open(0.2, 0.9, 0.9) || open(0, 0, 1.1);
        if (!spot) return null;
        const off = this.getOff(side, stands, view), helmet = bike.helmet, level = helmet ? helmet.rotation.x : 0;
        return {
            at: (t, share, dt) => {
                off.step(dt);
                const up = off.act ? Moments.ease(Math.max(0, Math.min(1, (off.since - 0.5) / 0.7))) : 0;
                if (helmet) helmet.rotation.x = level - 0.3 * up;
                for (const [k, at] of [0.5, 2.1].entries()) if (t >= at) this.once(`strike${k}`, () => this.sound('church'));
                return this.aim(StopFilm.at(frame, [spot[0], spot[1], spot[2] + 0.3 * Moments.ease(share)]), StopFilm.at(frame, [8, spot[1] * 0.45, 2.1]), row.hfov);
            },
            end: () => { off.end(); if (helmet) helmet.rotation.x = level; }
        };
    }

    // Who sits by the flute player and who drinks: the player drinks, and sits only where there is no other
    parties() {
        const who = this.acts.stood.filter(r => !r.bike.figure), me = who.filter(r => r === this.me), rest = who.filter(r => r !== this.me);
        return { sits: rest[0] || me[0] || null, drink: [...me, rest[1] || rest[0]].filter(Boolean) };
    }

    // A rider's right hand at a place in the world (acts.pose has set the rest of it)
    handTo(m, p) {
        const arm = m.r.bike.arms[1];
        m[1] = m.rider.worldToLocal(new THREE.Vector3(p.x, p.y, p.z));
        arm.place(m[1], null);
        return m.rider.localToWorld(arm.at ? arm.at().clone() : m[1].clone());
    }

    // On the wall beside the bronze flute player (from the photos): a rider has words with him, an arm in the air, gives
    // up, and listens with its chin on its fist
    chat(row) {
        const site = WorldSights.SITES[row.site], { sits } = this.parties(), { acts } = this;
        if (!sits || !this.sight(site)) return null;
        const [from, to, at, seat] = [row.eye, row.to, row.aim, row.seat].map(p => this.spot(site, p)), { bike } = sits, { helmet, visor } = bike;
        const level = helmet ? helmet.rotation.clone() : null, up = visor && visor.parent;
        const m = acts.move(sits, seat.x, seat.z, site.yaw + Math.PI - 0.25, 'sit', false, seat.y);
        // (this close the lifted visor cuts through the shell of the helmet)
        if (up) up.remove(visor);
        const put = (limb, [x, z, h]) => { const p = this.spot(site, [x, z, h]); limb.place(m.rider.worldToLocal(new THREE.Vector3(p.x, p.y, p.z)), null); };
        const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), clamp = v => Math.max(0, Math.min(1, v));
        this.sound('flute-a');
        return {
            at: (t, share) => {
                acts.pose(m, 0);
                const listens = Moments.ease(clamp((t - 1.75) / 0.55)), beat = Math.sin(t * 9) * (1 - listens), nod = Math.sin(t * 4.2) * listens;
                for (const side of [-1, 1]) put(bike.legs[side], [row.seat[0] - side * 0.13, -0.2, 0.86]);
                put(bike.arms[-1], mix([-1.02, -0.38, 1.62 + 0.07 * beat], [-0.72, -0.2, 1.5 + 0.008 * nod], listens));
                put(bike.arms[1], mix([-0.42, -0.36 - 0.03 * beat, 1.4 - 0.03 * beat], [-0.6, -0.24, 1.3], listens));
                if (helmet) { helmet.rotation.y = level.y - 0.7 + 0.2 * listens; helmet.rotation.x = level.x + 0.15 + 0.05 * listens + 0.03 * beat + 0.025 * nod; }
                if (t >= 2) this.once('flute-b', () => this.sound('flute-b'));
                return this.aim(StopFilm.between(from, to, Moments.ease(share)), at, row.hfov);
            },
            end: () => { if (up) up.add(visor); if (helmet) helmet.rotation.copy(level); }
        };
    }

    // From the table in the garden up to the two who lift their tall glasses and touch them
    beers(row) {
        const site = WorldSights.SITES[row.site], beers = WorldSights.SITES.gardenBeer, { drink } = this.parties(), { acts } = this;
        if (!drink.length || !this.sight(site) || !this.sight(beers)) return null;
        const show = this.without(beers, 'beer'), [from, to, glance, at] = [row.eye, row.to, row.glance, row.aim].map(p => this.spot(site, p));
        const spots = row.stand.map(([x, z]) => this.spot(site, [x, z, 0])), mid = StopFilm.between(spots[0], spots[1], 0.5), over = { x: to.x - mid.x, z: to.z - mid.z }, far = Math.hypot(over.x, over.z);
        const all = drink.map((r, k) => {
            const p = spots[k], other = spots[1 - k], to1 = Math.atan2(other.x - p.x, other.z - p.z), out = Math.atan2(over.x, over.z);
            return { k, p, m: acts.move(r, p.x, p.z, out + EndShot.turn(out, to1) * 0.5, 'toast', k === 0), glass: acts.add(FilmProps.beer()) };
        });
        // (the glasses meet a little before the two, at the height of their chins)
        const meet = { x: mid.x + over.x / far * 0.24, y: mid.y + 1.36, z: mid.z + over.z / far * 0.24 }, touch = 2.5;
        return {
            at: (t, share) => {
                for (const { k, p, m, glass } of all) {
                    acts.pose(m, 0);
                    const rest = { x: p.x + (meet.x - p.x) * 0.55, y: p.y + 1.02, z: p.z + (meet.z - p.z) * 0.55 }, dx = p.x - mid.x, dz = p.z - mid.z, len = Math.hypot(dx, dz) || 1;
                    // (drink.length 1: lifted to nobody, all the same)
                    const near = { x: meet.x + dx / len * 0.047, y: meet.y, z: meet.z + dz / len * 0.047 }, up = Moments.ease(Math.max(0, Math.min(1, (t - 1.3) / (touch - 1.3)))), back = Moments.ease(Math.max(0, Math.min(1, (t - touch - 0.12) / 0.7)));
                    const hand = StopFilm.between(StopFilm.between(rest, near, up), rest, back * 0.45), held = this.handTo(m, hand);
                    glass.position.copy(held);
                    // (tipped to each other as they touch)
                    const tip = 0.16 * up * (1 - back);
                    glass.rotation.set(-dz / len * tip, 0, dx / len * tip);
                    if (k === 1 && t >= touch) this.once('clink', () => this.sound('clink'));
                }
                const u = Moments.ease(Math.max(0, Math.min(1, (t - 0.3) / 1.9)));
                return this.aim(StopFilm.between(from, to, u), StopFilm.between(glance, at, u), row.hfov);
            },
            end: show
        };
    }

    // Between the walls of the old gun position: the player walks through it, bare-headed as on the day. Nobody else came
    ruin(row) {
        const site = WorldSights.SITES[row.site], { me } = this;
        if (!me.stood || !this.landed() || !this.sight(site)) return null;
        const [from, to, at] = [row.eye, row.to, row.aim].map(p => this.spot(site, p)), [start, end] = [row.from, row.walk].map(([x, z]) => this.spot(site, [x, z, 0]));
        if (![from, to, at, start, end].every(p => Number.isFinite(p.y))) return null;
        this.startWalk(me, end, Math.atan2(end.x - start.x, end.z - start.z), Math.hypot(end.x - start.x, end.z - start.z));
        const hat = Moments.bare(me.bike, 0);
        return { at: (t, share) => this.aim(StopFilm.between(from, to, share), at, row.hfov), end: () => { if (hat) hat(); } };
    }

    // From behind the player on the rock at the fort's edge, a hand over the eyes: Andermatt lies below
    lookout(row) {
        const site = WorldSights.SITES[row.site], { me, acts } = this;
        if (!me.stood || !this.landed() || !this.sight(site)) return null;
        const other = WorldSights.SITES.outlooker, show = this.sight(other) ? this.without(other, 'hiker') : () => {}, [from, to, at, stand] = [row.eye, row.to, row.aim, [...row.stand, 0]].map(p => this.spot(site, p));
        // (the far end of the aim is over the valley: its height is the rock's)
        at.y = stand.y + row.aim[2];
        const m = acts.move(me, stand.x, stand.z, site.yaw + Math.PI, 'shade', true, stand.y + (row.up || 0)), hat = Moments.bare(me.bike, 0);
        return {
            at: (t, share) => { acts.pose(m, t); return this.aim(StopFilm.between(from, to, Moments.ease(share)), at, row.hfov); },
            end: () => { if (hat) hat(); show(); }
        };
    }

    // ---- the lay-by under the Susten ----

    // A place on the lay-by: `along` the ride from its row LAYBY_S, `right` of its middle, `up` from the paving
    layby(along, right, up = 0) {
        const c = this.env.route.sample(StopFilm.LAYBY_S, {}), s = Math.sin(c.heading), k = Math.cos(c.heading), x = c.x + s * along - k * right, z = c.z + k * along + s * right;
        return { x, y: this.groundY(x, z) + up, z, h: c.heading };
    }
    static get LAYBY_S() { return 25987; }

    // A rider's bike at a place away from the stop for a shot: `put` each frame, before its rider is posed, `back` at the cut
    lend(r, at, heading) {
        const group = this.groupOf(r), kept = [group.position.clone(), group.rotation.clone()];
        const put = () => { group.position.set(at.x, at.y, at.z); group.rotation.y = heading; this.seatOn(r); group.updateMatrixWorld(true); };
        put();
        return { put, back: () => { group.position.copy(kept[0]); group.rotation.copy(kept[1]); group.updateMatrixWorld(true); } };
    }

    // The player and two more, and their bikes on the lay-by: `places` [[along, right]], each turned by `turn` from the ride
    three(places, turn) {
        const { scene, me } = this, list = [me, ...scene.riders.filter(r => r !== me && r.stood && !r.bike.figure)].slice(0, 3);
        return { list, bikes: list.map((r, k) => { const at = this.layby(...places[k]); return this.lend(r, at, at.h + turn); }) };
    }

    // Up the gallery from outside it: lights, and then the player rides out into the day
    portal(row) {
        const { scene } = this, to = this.riderAt(scene.playerIndex, scene.rideT + row.s);
        for (const side of [-3.4, -4.4, 3.4]) {
            const eye = StopFilm.at(to, [11, side, 0.75]);
            if (!this.sees(eye, { ...to, y: to.y + 1 }, scene.rideT + row.s)) continue;
            return { away: true, at: () => { const p = this.player; return this.aim({ ...eye }, { x: p.x, y: p.y + 1.4, z: p.z }, row.hfov); } };
        }
        return null;
    }

    // From among the flowers at the lay-by's edge: the three bikes, and the peaks down the valley
    thistles(row) {
        if (!this.me.stood || !this.landed()) return null;
        const { list, bikes } = this.three([[7.4, 11.6], [6.6, 9.3], [5.8, 7]], 0.75), riders = list.map(r => r.bike.rider), [from, to, at] = [row.eye, row.to, row.aim].map(p => this.layby(...p)), paving = this.layby(...row.eye.slice(0, 2)).y;
        const wild = FilmProps.wild, spots = [], dx = at.x - from.x, dz = at.z - from.z, far = Math.hypot(dx, dz), ux = dx / far, uz = dz / far;
        // (the lay-by falls to its outer edge: each stands on the ground at its own place)
        const lies = (x, z) => this.groundY(from.x + x, from.z + z) - paving;
        for (let k = 0; k < 5200; k++) {
            const r = wild(k), kind = r < 0.006 ? 'thistle' : r < 0.012 ? 'bell' : r < 0.018 ? 'hawkbit' : 'grass', m = 0.45 + 1.7 * wild(k + 2000), side = (wild(k + 4000) - 0.5) * (0.5 + 1.1 * m);
            const x = ux * m - uz * side, z = uz * m + ux * side;
            spots.push({ x, y: lies(x, z), z, kind, high: kind === 'grass' ? 0.2 + 0.32 * wild(k + 300) : kind === 'thistle' ? 0.46 + 0.3 * wild(k + 300) : 0.36 + 0.2 * wild(k + 300) });
        }
        const meadow = FilmProps.meadow(spots, true, { x: ux * 1.3, z: uz * 1.3, y: (x, z) => lies(x, z) + StopArea.UP_M, along: [ux, uz], long: 1.35, wide: 1.5 });
        meadow.position.set(from.x, paving, from.z);
        meadow.matrixAutoUpdate = false;
        this.env.group.add(meadow);
        for (const rider of riders) rider.visible = false;
        return {
            at: (t, share) => {
                for (const b of bikes) b.put();
                // (the wind: the stalks lean over from their feet)
                const lean = 0.05 * Math.sin(t * 2.1) + 0.03 * Math.sin(t * 3.7 + 1);
                meadow.updateMatrix();
                meadow.matrix.multiply(new THREE.Matrix4().set(1, lean, 0, 0, 0, 1, 0, 0, 0, 0.5 * lean, 1, 0, 0, 0, 0, 1));
                meadow.matrixWorldNeedsUpdate = true;
                return this.aim(StopFilm.between(from, to, share), at, row.hfov);
            },
            end: () => {
                for (const b of bikes) b.back();
                for (const rider of riders) rider.visible = true;
                this.env.group.remove(meadow);
                meadow.geometry.dispose();
                meadow.material.dispose();
            }
        };
    }

    // The player holds the camera at arm's length, two more beside, a thumb up each
    thumbs(row) {
        const { me, acts } = this;
        if (!me.stood || !this.landed()) return null;
        const { list, bikes } = this.three([[4.4, 10.1], [6.6, 10.35], [8.8, 10.6]], 0.45 - Math.PI / 2), eye = this.layby(...row.eye), at = this.layby(...row.aim), hat = Moments.bare(me.bike, 0), thumbs = [];
        const posed = list.map((r, k) => {
            const p = this.layby(...row.stand[k]), m = acts.move(r, p.x, p.z, Math.atan2(eye.x - p.x, eye.z - p.z), 'thumb', k === 0, p.y), spec = r.bike.riderSpec || {};
            // (the gloves are closed hands: the thumb is a piece of its own over the fist)
            const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0125, 0.04, 4, 10), new THREE.MeshStandardMaterial({ color: spec.gloveColor ?? 0x111113, roughness: 0.9 }));
            m.rider.add(thumb);
            thumbs.push({ m, thumb });
            return m;
        });
        const up = new THREE.Vector3(), turn = new THREE.Quaternion();
        return {
            at: (t) => {
                for (const b of bikes) b.put();
                for (const m of posed) acts.pose(m, t);
                for (const { m, thumb } of thumbs) {
                    up.set(0, 1, 0).applyQuaternion(m.rider.getWorldQuaternion(turn).invert());
                    thumb.position.copy(m[-1]).addScaledVector(up, 0.068);
                    thumb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
                }
                // (held by a hand: it is never quite still)
                return this.aim({ ...eye, x: eye.x + 0.006 * Math.sin(t * 1.9), y: eye.y + 0.008 * Math.sin(t * 2.7) }, at, row.hfov);
            },
            end: () => {
                for (const { thumb } of thumbs) { thumb.removeFromParent(); thumb.geometry.dispose(); thumb.material.dispose(); }
                if (hat) hat();
                for (const b of bikes) b.back();
            }
        };
    }

    // The player on the bike at the lay-by's edge, both boots on the ground, the mountains past it
    overlook(row) {
        const { me } = this, { bike } = me;
        if (!me.stood || !this.landed()) return null;
        // (`waits`: the scene would stand it beside the bike again on the next frame)
        me.waits = true;
        StopScene.seat(me);
        me.stood = false;
        // (stopped: the visor is up, as every rider's is)
        const kept = StopScene.openHelmet(bike);
        const place = this.layby(...row.stand), heading = place.h + Math.PI - 0.25, lent = this.lend(me, place, heading), [from, to, at] = [row.eye, row.to, row.aim].map(p => this.layby(...p));
        const feet = [-1, 1].map(side => ({ leg: bike.legs[side], at: StopFilm.at({ ...place, h: heading }, [0.02, side * 0.34, 0.09]) }));
        return {
            at: (t, share) => {
                lent.put();
                for (const { leg, at } of feet) leg.place(bike.rider.worldToLocal(new THREE.Vector3(at.x, at.y, at.z)), null);
                return this.aim(StopFilm.between(from, to, Moments.ease(share)), at, row.hfov);
            },
            end: () => {
                for (const { leg } of feet) leg.rest();
                StopScene.shutHelmet(bike, kept);
                lent.back();
                me.waits = false;
                if (!me.stood) me.stood = StopScene.stand(me, (x, z) => this.env.ground.groundY(x, z, null));
            }
        };
    }

    // ---- the hairpin over the tunnels, and the walled bend ----

    // The group rides on elsewhere for a shot: the player at the ride's `from` and the others `gapM` behind one another, at
    // `mps`, each leaning as its pace asks. `put` each frame, `back` at the cut
    convoy({ from, mps, gapM }, most = Infinity) {
        const { scene, me, env } = this, { route } = env, list = [me, ...scene.riders.filter(r => r !== me)].slice(0, most), at = {}, a = {}, b = {};
        const kept = list.map((r) => {
            const group = this.groupOf(r), was = [group.position.clone(), group.rotation.clone(), r.stood, r.waits];
            // (`waits`: the scene would stand it beside its bike again on the next frame)
            r.waits = true;
            if (r.stood || r.kept) StopScene.seat(r);
            r.stood = false;
            if (r.stand) r.stand.visible = false;
            return was;
        });
        this.lit(true);
        const put = (t) => {
            list.forEach((r, k) => {
                const s = from + mps * t - gapM * k, { bike } = r, group = this.groupOf(r);
                route.sample(s, at);
                route.sample(s - 5, a);
                route.sample(s + 5, b);
                const side = -Math.min(2.1, at.width / 4), x = at.x + Math.cos(at.heading) * side, z = at.z - Math.sin(at.heading) * side;
                const lean = Math.max(-0.6, Math.min(0.6, -Math.atan(mps * mps * EndShot.turn(a.heading, b.heading) / 10 / 9.81)));
                group.position.set(x, at.y, z);
                group.rotation.set(0, at.heading, 0);
                this.seatOn(r);
                group.rotation.z = lean;
                for (const limbs of [bike.legs, bike.arms]) if (limbs) for (const q of [-1, 1]) if (limbs[q] && limbs[q].rest) limbs[q].rest();
                for (const wheel of [bike.rearWheel, bike.frontWheel]) if (wheel && wheel.rotation) wheel.rotation.x = (s / 0.3) % (2 * Math.PI);
                group.updateMatrixWorld(true);
                if (!k) this.riding = { speed: mps, lead: { x, y: at.y, z, h: at.heading, m: 0 } };
            });
        };
        put(0);
        return {
            put,
            back: () => {
                this.riding = null;
                this.lit(false);
                list.forEach((r, k) => {
                    const group = this.groupOf(r), [place, turn, stood, waits] = kept[k];
                    group.position.copy(place);
                    group.rotation.copy(turn);
                    group.updateMatrixWorld(true);
                    if (r.stand) r.stand.visible = true;
                    r.waits = !stood && waits;
                    if (stood) r.stood = StopScene.stand(r, (x, z) => env.ground.groundY(x, z, null));
                });
            }
        };
    }

    // From high over the tunnels down toward the hairpin, as the drone flew it: the group comes out and rides round
    drone(row) {
        if (!this.me.stood || !this.landed()) return null;
        const [from, to, aim, glance] = [row.eye, row.to, row.aim, row.glance].map(([x, y, z]) => ({ x, y, z })), group = this.convoy(row);
        return {
            at: (t, share) => {
                group.put(t);
                const k = 0.35 * share + 0.65 * Moments.ease(share);
                return { ...Moments.aim(StopFilm.between(from, to, k), StopFilm.between(aim, glance, k), row.hfov, this.scene.aspect) };
            },
            end: () => group.back()
        };
    }

    // What stands at a sight goes out of the picture but for what `keep` says. Returns what puts it back
    clearSite(site, keep) {
        const group = this.sight(site), gone = group.children.filter(m => !keep(m));
        for (const mesh of gone) group.remove(mesh);
        return () => { for (const mesh of gone) group.add(mesh); };
    }

    // The black bike of the photos along the granite wall, alone, its luggage under a net and a stripe on its tank: from
    // beside it, or over its tank from the saddle. Eyes are the bike's own, [ahead, left, up]
    rest(row) {
        const site = WorldSights.SITES[row.site], group = this.landed() ? this.sight(site) : null, mesh = this.fines.get(row.fine);
        if (!group || !mesh) return null;
        const show = this.clearSite(site, () => false), [x, z, turn] = row.bike, h = site.yaw + turn, place = { ...this.spot(site, [x, z, 0]), h }, half = 0.68;
        const front = StopFilm.at(place, [half, 0, 0]), rear = StopFilm.at(place, [-half, 0, 0]), dy = this.groundY(front.x, front.z) - this.groundY(rear.x, rear.z);
        const UP = typeof StopArea !== 'undefined' ? StopArea.UP_M : 0.03;
        mesh.position.set(place.x, place.y + UP, place.z).sub(group.position);
        mesh.rotation.set(Number.isFinite(dy) ? -Math.atan2(dy, 2 * half) : 0, h, 0, 'YXZ');
        group.add(mesh);
        mesh.updateMatrixWorld(true);
        if (!mesh.userData.kit) { const [lean] = mesh.children; lean.add(mesh.userData.kit = FilmProps.tourKit(lean)); }
        const [from, to, aim, glance] = [row.eye, row.to, row.aim, row.glance || row.aim].map(p => StopFilm.at(place, p));
        for (const s of [0.5, 1.2, 2.3, 2.9]) (this.ticks = this.ticks || []).push(this.scene.rideT + s);
        return {
            at: (t, share) => {
                const k = Moments.ease(share);
                return this.aim(StopFilm.between(from, to, k), StopFilm.between(aim, glance, k), row.hfov);
            },
            end: () => {
                group.remove(mesh);
                show();
            }
        };
    }

    // A bike on its side in a garage's yard, its rider crouched behind it: across the yard, and lower and nearer. A glove is
    // put down, and the rider takes hold of the bike
    fallen(row) {
        const site = WorldSights.SITES[row.site], who = WorldSights.SITES[row.who], there = this.landed(), group = there ? this.sight(site) : null, people = there ? this.sight(who) : null, mesh = this.fines.get(row.fine);
        if (!group || !people || !mesh) return null;
        const show = this.clearSite(site, m => m.name !== 'parked-bike'), [b] = site.bikes, place = this.spot(site, [b.x, b.z, 0]), [lean] = mesh.children, stood = lean.rotation.z, stand = lean.children.find(m => m.name === 'fine-stand');
        lean.rotation.z = 0;
        if (stand) stand.visible = false;
        mesh.position.set(0, 0, 0);
        mesh.rotation.set(0, 0, 0);
        mesh.updateMatrixWorld(true);
        const shapes = [], at = new THREE.Vector3();
        lean.traverse((m) => { if (m.isMesh && m !== stand) { const p = m.geometry.attributes.position, out = new THREE.Float32BufferAttribute(new Float32Array(p.count * 3), 3); for (let i = 0; i < p.count; i++) { at.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); out.setXYZ(i, at.x, at.y, at.z); } shapes.push(out); } });
        const { turn, low } = WorldSights.lies(shapes), floor = place.y + (b.up || 0);
        mesh.position.set(place.x, floor - low, place.z).sub(group.position);
        mesh.rotation.y = site.yaw + b.turn;
        lean.rotation.z = -turn * Vehicle.LEFT;
        group.add(mesh);
        // (what moves of the two: the rider's body a little back over its feet, and the glove on its way down)
        const parts = people.children.filter(m => m.isInstancedMesh), kept = parts.map(m => m.instanceMatrix.array.slice()), now = new THREE.Matrix4(), more = new THREE.Matrix4(), from = new THREE.Vector3(), lands = 0.95, flies = 0.42;
        const [kneeler] = who.pieces, hand = this.spot(who, [kneeler[1] - 0.45, kneeler[2] - 0.5, 0.75]);
        const ticks = this.ticks = this.ticks || [];
        for (const s of [0.2, 0.8, 1.7, 2.6]) ticks.push(this.scene.rideT + s);
        const ways = [row.eye, row.to, row.aim, row.glance].map(p => this.spot(site, p));
        return {
            at: (t, share) => {
                const pull = Moments.ease(Math.max(0, Math.min(1, (t - 2) / 1.2))), fall = Math.max(0, Math.min(1, (t - lands + flies) / flies));
                lean.rotation.z = -(turn - 0.045 * pull) * Vehicle.LEFT;
                parts.forEach((m, k) => {
                    now.fromArray(kept[k], 0);
                    if (m.name === 'sight:kneeler') now.multiply(more.makeRotationX(0.06 * pull));
                    if (m.name === 'sight:glove') {
                        from.setFromMatrixPosition(now);
                        const [x, y, z] = [hand.x - people.position.x, hand.y - people.position.y, hand.z - people.position.z];
                        now.setPosition(x + (from.x - x) * fall, y + (from.y - y) * fall ** 2, z + (from.z - z) * fall).multiply(more.makeRotationX(2.4 * (1 - fall)));
                    }
                    m.setMatrixAt(0, now);
                    m.instanceMatrix.needsUpdate = true;
                });
                if (t >= lands) this.once('glove', () => this.sound('glove'));
                const k = Moments.ease(share);
                return this.aim(StopFilm.between(ways[0], ways[1], k), StopFilm.between(ways[2], ways[3], k), row.hfov);
            },
            end: () => {
                group.remove(mesh);
                lean.rotation.z = stood;
                if (stand) stand.visible = true;
                parts.forEach((m, k) => { m.instanceMatrix.array.set(kept[k]); m.instanceMatrix.needsUpdate = true; });
                show();
            }
        };
    }

    // A piece of the film's own file (tools/blender/lunch.py), or null while it is not in
    piece(name) {
        const parts = this.served && this.served.meshes.get(name);
        if (!parts) return null;
        const group = new THREE.Group();
        group.name = `served:${name}`;
        for (const part of parts) {
            const mesh = new THREE.Mesh(part.geometry.clone(), part.material.clone());
            mesh.castShadow = mesh.receiveShadow = true;
            mesh.frustumCulled = false;
            mesh.userData.skipCulling = true;
            group.add(mesh);
        }
        return group;
    }

    // Who sits at the tables: [x, z, which], on the side of the table they are nearer to
    guests(site, list, tableZ) {
        for (const [x, z, k] of list) {
            const one = this.piece(k ? 'diner_red' : 'diner'), p = this.spot(site, [x, z, 0]);
            if (!one) continue;
            one.position.set(p.x, p.y + (typeof StopArea !== 'undefined' ? StopArea.UP_M : 0), p.z);
            one.rotation.y = site.yaw + (z < tableZ ? Math.PI : 0);
            this.acts.add(one);
        }
    }

    // A grey bike before the terrace, a helmet on its seat and a jacket over its tank; its rider and the others sit at the
    // tables behind it
    outside(row) {
        const site = WorldSights.SITES[row.site], group = this.sight(site), mesh = this.fines.get(row.fine), jacket = group && mesh && this.piece('jacket'), helmet = jacket && this.piece('helmet');
        if (!helmet) return null;
        const [x, z, turn] = row.bike, place = { ...this.spot(site, [x, z, 0]), h: site.yaw + turn };
        // (the group parks where it finds room: a bike of it in this one's place leaves the shot out)
        if (this.scene.riders.some((r) => { const p = this.groupOf(r).position; return Math.hypot(p.x - place.x, p.z - place.z) < 1.3; })) { for (const one of [jacket, helmet]) one.traverse((m) => { if (m.geometry) { m.geometry.dispose(); m.material.dispose(); } }); return null; }
        const [lean] = mesh.children;
        mesh.position.set(place.x, place.y + (typeof StopArea !== 'undefined' ? StopArea.UP_M : 0.03), place.z).sub(group.position);
        mesh.rotation.set(0, place.h, 0);
        mesh.traverse((m) => { if (m.material && m.material.name === 'paint') { m.material.color.setHex(0x8d8b85); m.material.metalness = 0.55; m.material.roughness = 0.34; } });
        if (!mesh.userData.kit) {
            const kit = mesh.userData.kit = new THREE.Group();
            helmet.position.set(-0.03, 0.87, -0.2);
            helmet.rotation.set(0.08, 2.1, 0.06);
            kit.add(jacket, helmet);
            lean.add(kit);
        }
        group.add(mesh);
        this.guests(site, row.guests, -4.95);
        this.once('murmur', () => this.murmur(row.s + 3.2));
        const [from, to, aim] = [row.eye, row.to, row.aim].map(p => this.spot(site, p));
        return {
            at: (t, share) => {
                if (t > 0.9) this.once('plate-a', () => this.sound('plate'));
                if (t > 2.4) this.once('plate-b', () => this.sound('clink'));
                return this.aim(StopFilm.between(from, to, Moments.ease(share)), aim, row.hfov);
            },
            end: () => group.remove(mesh)
        };
    }

    // A piece of a sight as a mesh of the film's own, whose corners a shot may move: { mesh, geometry, was the file's corners
    // and normals, group, end }; or null while the sight is not there
    ownPiece(site, name) {
        const group = this.sight(site), still = group && group.children.find(m => m.name === `sight:${name}`);
        if (!still) return null;
        const show = this.without(site, name), geometry = still.geometry.clone(), mesh = new THREE.Mesh(geometry, still.material), P = geometry.attributes.position, N = geometry.attributes.normal;
        // (the file's corners are whole steps of a millimetre: the turned ones are not)
        const was = { at: new Float32Array(P.count * 3), normal: new Float32Array(P.count * 3) };
        for (let i = 0; i < P.count; i++) { was.at.set([P.getX(i), P.getY(i), P.getZ(i)], i * 3); was.normal.set([N.getX(i), N.getY(i), N.getZ(i)], i * 3); }
        geometry.setAttribute('position', new THREE.BufferAttribute(was.at.slice(), 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(was.normal.slice(), 3));
        const at = new THREE.Matrix4();
        still.getMatrixAt(0, at);
        at.decompose(mesh.position, mesh.quaternion, mesh.scale);
        mesh.name = `film-${name}`;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        mesh.userData.skipCulling = true;
        group.add(mesh);
        mesh.updateWorldMatrix(true, false);
        return { mesh, geometry, was, group, end: () => { group.remove(mesh); geometry.dispose(); show(); } };
    }

    // The cat of the house, on its feet on the forecourt: it looks up at the lens, and then past it
    cat(row) {
        const site = WorldSights.SITES[row.site], own = this.ownPiece(site, 'cat');
        if (!own) return null;
        const { mesh, geometry, was } = own;
        const [from, to, aim] = [row.eye, row.to, row.aim].map(p => this.spot(site, p)), eye = new THREE.Vector3();
        return {
            at: (t, share) => {
                const camera = this.aim(StopFilm.between(from, to, Moments.ease(share)), aim, row.hfov);
                mesh.worldToLocal(eye.set(camera.eye.x, camera.eye.y, camera.eye.z)).sub(LunchProps.NECK);
                // (the way to the lens from its neck; it takes half a second to look up, and after a while loses interest)
                const yaw = Math.atan2(-eye.x, -eye.z), pitch = Math.atan2(eye.y - 0.045, Math.hypot(eye.x, eye.z)), up = Moments.ease(Math.max(0, Math.min(1, (t - 0.25) / 0.45))), off = Moments.ease(Math.max(0, Math.min(1, (t - 1.95) / 0.4)));
                const most = v => Math.max(-0.75, Math.min(0.75, v));
                LunchProps.pose(geometry, was, { yaw: most(yaw) * up * (1 - off) + 0.62 * off, pitch: most(pitch) * up * (1 - 0.75 * off), tail: 0.05 * Math.sin(t * 2.1) + 0.02 * Math.sin(t * 5.3) });
                if (t >= 1.15) this.once('miaow', () => this.sound('miaow'));
                return camera;
            },
            end: () => own.end()
        };
    }

    // ---- the lake's edge at the end of leg 7 ----

    // The walnut in full leaf, for the shots under it: the leaves are made once, and hang there for as long as a shot asks.
    // Returns { step, end }
    inLeaf(site) {
        const group = this.sight(site), far = group && group.children.find(m => m.name === 'sight:walnut_leaves');
        if (!far) return null;
        if (!this.crown) {
            this.crown = LakeProps.crown(far);
            const at = new THREE.Matrix4();
            far.getMatrixAt(0, at);
            at.decompose(this.crown.position, this.crown.quaternion, this.crown.scale);
            this.crown.scale.setScalar(1);
        }
        const show = this.without(site, 'walnut_leaves'), { crown } = this;
        group.add(crown);
        return { step: crown.userData.step, end: () => { group.remove(crown); show(); } };
    }

    // The way a shot of a place goes: the eye from `eye` to `to`, what it looks at from `aim` to `glance`, each a place of
    // the sight's own
    glide(row) {
        const site = WorldSights.SITES[row.site], [from, to, aim, end] = [row.eye, row.to, row.aim, row.glance || row.aim].map(p => this.spot(site, p));
        return share => { const k = Moments.ease(share); return this.aim(StopFilm.between(from, to, k), StopFilm.between(aim, end, k), row.hfov); };
    }

    // The black bike in the shade beside the trunk: the lens goes past it over the grass, at the height of its tank
    shade(row) {
        const site = WorldSights.SITES[row.site], mesh = this.fines.get(row.fine), tree = mesh && this.inLeaf(site);
        if (!tree) return null;
        const group = this.sight(site), [x, z, turn] = row.bike, place = { ...this.spot(site, [x, z, 0]), h: site.yaw + turn }, half = 0.68;
        const front = StopFilm.at(place, [half, 0, 0]), rear = StopFilm.at(place, [-half, 0, 0]), dy = this.groundY(front.x, front.z) - this.groundY(rear.x, rear.z);
        mesh.position.set(place.x, (this.groundY(front.x, front.z) + this.groundY(rear.x, rear.z)) / 2, place.z).sub(group.position);
        mesh.rotation.set(-Math.atan2(dy, 2 * half), place.h, 0, 'YXZ');
        group.add(mesh);
        this.ticks = [0.3, 1.1, 2.3].map(s => this.scene.rideT + s);
        const way = this.glide(row);
        return { at: (t, share) => { tree.step(t); return way(share); }, end: () => { group.remove(mesh); tree.end(); } };
    }

    // Somebody on the red boat, looking out over the lake
    boat(row) {
        const site = WorldSights.SITES[row.site], tree = this.inLeaf(site), own = tree && this.ownPiece(site, 'onlooker');
        if (!own) { if (tree) tree.end(); return null; }
        const way = this.glide(row), seat = own.mesh.quaternion.clone(), lean = new THREE.Quaternion(), axis = new THREE.Vector3(1, 0, 0);
        return {
            at: (t, share) => {
                tree.step(t + 4);
                // (a breath, and the weight goes a little to the back)
                own.mesh.quaternion.copy(seat).multiply(lean.setFromAxisAngle(axis, 0.006 * Math.sin(t * 1.9) - 0.012 * Moments.ease(share)));
                if (t >= 0.9) this.once('horn', () => this.lasting('playHorn', 2));
                return way(share);
            },
            end: () => { own.end(); tree.end(); }
        };
    }

    // The rider asleep in the grass: the chest goes up and down
    asleep(row) {
        const site = WorldSights.SITES[row.site], own = this.ownPiece(site, 'napper');
        if (!own) return null;
        const way = this.glide(row);
        return {
            at: (t, share) => {
                LakeProps.breathe(own.geometry, own.was, [0, 0.2, 0.28], 0.5 - 0.5 * Math.cos(Math.min(1, t / row.s) * Math.PI * 2));
                this.once('breath', () => this.lasting('playBreath', row.s));
                return way(share);
            },
            end: () => own.end()
        };
    }

    // Out of its eyes: straight up through the leaves, the sun between them
    above(row) {
        const site = WorldSights.SITES[row.site], tree = this.inLeaf(site);
        if (!tree) return null;
        const way = this.glide(row);
        return { at: (t, share) => { tree.step(t + 9); return { ...way(share), roll: 0.03 * Math.sin(t * 0.8) }; }, end: () => tree.end() };
    }

    // The swan by the shore: its bill goes down to the water, comes up with drops falling from it, and the neck stretches
    // straight up. Rings run out from where it drank
    swan(row) {
        const site = WorldSights.SITES[row.site], own = this.ownPiece(site, 'swan');
        if (!own) return null;
        if (!this.shallows) this.shallows = LakeProps.shallows();
        const { mesh, group } = own, water = this.shallows, held = LakeProps.hold(own.was), L = LakeProps, way = this.glide(row), rest = mesh.position.clone().add(new THREE.Vector3(0, 0.05, 0)), bill = new THREE.Vector3(), turn = mesh.quaternion.clone();
        // (the lake is drawn a little over the land's own height there)
        water.position.copy(rest);
        water.rotation.y = site.yaw;
        water.updateMatrix();
        const into = new THREE.Matrix4().compose(water.position, water.quaternion, water.scale).invert(), dips = [1.05, 1.5], drops = [1.85, 2.0, 2.2, 2.45, 2.8];
        let at = 0;
        // (the ripples of its own feet, there before the cut)
        for (const t of [-1.4, -0.7]) water.userData.ring(0.1, 0.1, t, 0.5);
        group.add(water);
        return {
            at: (t, share) => {
                const down = L.smooth(0.15, 1.05, t), up = L.smooth(1.5, 2.5, t), [y, z] = up > 0 ? L.bend(own.geometry, own.was, held, L.DOWN, L.TALL, up) : L.bend(own.geometry, own.was, held, L.restShape, L.DOWN, down);
                mesh.position.set(rest.x, rest.y + 0.005 * Math.sin(t * 2.4) - 0.01 * down * (1 - up), rest.z);
                bill.set(0, y, z).applyQuaternion(turn).add(mesh.position).applyMatrix4(into);
                for (const s of dips) if (at < s && t >= s) water.userData.ring(bill.x, bill.z, t, 1.2);
                for (const [k, s] of drops.entries()) if (at < s && t >= s) water.userData.ring(bill.x + 0.05 * Math.sin(k * 5), bill.z + 0.05 * Math.cos(k * 3), t, 0.45);
                at = t;
                water.userData.step(t);
                if (t >= 1.05) this.once('dip', () => this.lasting('playDrops', 1));
                if (t >= 2.5) this.once('hiss', () => this.lasting('playHiss', 1));
                return way(share);
            },
            end: () => { group.remove(water); own.end(); }
        };
    }

    // Out of a rider's own eyes at the table: its hand lifts a mug against the mountain, and another comes to meet it
    lift(row) {
        const site = WorldSights.SITES[row.site];
        if (!this.sight(site) || !this.served) return null;
        const eye = this.spot(site, row.eye), a = row.bearing * Math.PI / 180, aim = this.spot(site, [row.eye[0] + 10 * Math.sin(a), row.eye[1] - 10 * Math.cos(a), row.eye[2] + 1]);
        // (the lens's own frame: x to its right, -z ahead)
        const frame = this.acts.add(new THREE.Group()), both = [0, 1].map((k) => {
            const held = new THREE.Group(), mug = LunchProps.mug(), hand = this.piece('hand');
            hand.position.y = -0.3;
            held.add(mug, hand);
            held.rotation.y = k * Math.PI;
            frame.add(held);
            return { held, mug };
        });
        frame.position.set(eye.x, eye.y, eye.z);
        frame.rotation.y = Math.atan2(eye.x - aim.x, eye.z - aim.z);
        const touch = 2.45, ease = (from, to, t) => Moments.ease(Math.max(0, Math.min(1, (t - from) / (to - from))));
        return {
            at: (t) => {
                const up = ease(0.1, 1.25, t), meet = ease(1.5, touch, t), back = ease(touch + 0.05, touch + 0.8, t), sway = 0.0025 * Math.sin(t * 1.9), [mine, other] = both;
                const x = 0.125 + 0.012 * meet - 0.02 * back, y = -0.33 + 0.375 * up + sway, lean = -0.2 + 0.1 * up + 0.03 * back;
                mine.held.position.set(x, y, -0.52);
                mine.held.rotation.z = lean;
                // (its mug's side meets this one's: a mug is 0.083 m from its handle's bar and 0.087 m across)
                const apart = 0.26 * (1 - meet) + 0.03 * back;
                other.held.position.set(x - 0.083 * 2 - 0.0885 - apart, y - 0.16 * (1 - meet) - 0.01 * back, -0.53 - 0.1 * (1 - meet));
                other.held.rotation.z = -0.06 - 0.12 * (1 - meet);
                for (const [k, { mug }] of both.entries()) { mug.userData.step(t + k); mug.userData.slosh(0.1 * Math.sin(t * 9) * (1 - ease(0.9, 2, t)) + (t > touch ? 0.12 * Math.sin((t - touch) * 14) * Math.exp(-(t - touch) * 3) : 0) + (k ? -1 : 1) * 0.5 * -lean); }
                if (t >= touch) this.once('clink', () => this.sound('clink'));
                return this.aim({ ...eye, y: eye.y + 0.004 * Math.sin(t * 1.3) }, aim, row.hfov);
            }
        };
    }

    // Over the table and slowly along the plates: the steam goes up from the cheese, and a fork comes in. Places are the
    // table's own, [x, z, up]
    plates(row) {
        const site = WorldSights.SITES[row.site], group = this.sight(site), laid = group ? group.children.filter(m => m.name === 'sight:table') : [], bare = group ? group.children.filter(m => m.name === 'sight:table_bare') : [];
        if (!laid.length || !bare.length || !this.served) return null;
        const kept = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0), which = site.pieces.filter(([node]) => node === 'table').indexOf(site.pieces[row.table + site.pieces.findIndex(([node]) => node === 'table_bare')]);
        laid[0].getMatrixAt(which, kept);
        for (const m of laid) { m.setMatrixAt(which, none); m.instanceMatrix.needsUpdate = true; }
        const table = new THREE.Group(), own = bare.map(m => new THREE.Mesh(m.geometry, m.material.clone()));
        kept.decompose(table.position, table.quaternion, table.scale);
        for (const m of own) { m.material.color.multiply(new THREE.Color(0.6, 0.55, 0.49)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.userData.skipCulling = true; table.add(m); }
        group.add(table);
        const things = this.acts.add(new THREE.Group()), put = (one, x, z, up = 0, turn = 0) => { one.position.set(x, 0.756 + up, z); one.rotation.y = turn; things.add(one); return one; };
        table.updateWorldMatrix(true, false);
        table.matrixWorld.decompose(things.position, things.quaternion, things.scale);
        put(LunchProps.mat(), -0.2, -0.2, 0, Math.PI);
        put(LunchProps.mat(), -0.25, 0.2, 0, 0);
        const near = put(LunchProps.plate(1), -0.2, -0.17, 0.001), far = put(LunchProps.plate(4), -0.27, 0.2, 0.001, 2.2);
        put(LunchProps.mill(), -0.45, -0.0, 0.001);
        put(LunchProps.mug(), 0.1, 0.06, 0.092, 0.5);
        const fork = put(LunchProps.fork(), 0, 0), steams = [near, far].map(p => put(LunchProps.steam(), p.position.x, p.position.z, 0.02)), one = this.piece('diner');
        // (who the second plate is for, across the table)
        one.position.set(-0.25, 0, 0.9);
        things.add(one);
        const world = ([x, z, up]) => things.localToWorld(new THREE.Vector3(x, up, z)), [from, to, aim, glance] = [row.eye, row.to, row.aim, row.glance].map(world);
        fork.rotation.order = 'YXZ';
        // (the hand that holds it: its bar is the fork's handle)
        const grip = new THREE.Group(), hand = this.piece('hand');
        hand.position.y = -0.3;
        grip.add(hand);
        grip.rotation.set(Math.PI / 2, 0, -1.3, 'ZXY');
        grip.position.set(0, 0.012, 0.18);
        fork.add(grip);
        return {
            at: (t, share) => {
                const k = Moments.ease(share), camera = this.aim(StopFilm.between(from, to, k), StopFilm.between(aim, glance, k), row.hfov);
                for (const [n, s] of steams.entries()) s.userData.step(t + n * 1.7, camera.eye);
                // (in from the side of whoever eats, down into the cheese, and a little way along it)
                const come = Moments.ease(Math.max(0, Math.min(1, (t - 1.35) / 0.8))), cut = Math.max(0, Math.min(1, (t - 2.3) / 0.9));
                fork.position.set(-0.2 - 0.02 * cut + 0.1 * (1 - come), 0.756 + 0.033 + 0.2 * (1 - come) ** 1.5, -0.21 - 0.3 * (1 - come));
                fork.rotation.set(-0.62 + 0.12 * cut, Math.PI - 0.35, 0);
                fork.visible = t > 1.3;
                if (t >= 2.15) this.once('fork', () => this.sound('plate'));
                return camera;
            },
            end: () => {
                group.remove(table);
                for (const m of own) m.material.dispose();
                for (const m of laid) { m.setMatrixAt(which, kept); m.instanceMatrix.needsUpdate = true; }
                for (const s of steams) s.userData.map.dispose();
            }
        };
    }

    // Behind someone at the wall, at the height of their eyes: the valley they look down
    watch(row) {
        const site = WorldSights.SITES[row.site], group = this.landed() ? this.sight(site) : null, parts = group ? group.children.filter(m => m.name === 'sight:looker') : [];
        if (!parts.length) return null;
        const show = this.clearSite(site, m => parts.includes(m)), [x, z] = row.stand, [tx, tz] = row.toward, stand = this.spot(site, [x, z, 0]), to = WorldSights.at(site, tx, tz), h = Math.atan2(to.x - stand.x, to.z - stand.z);
        const kept = parts.map((m) => { const was = new THREE.Matrix4(); m.getMatrixAt(0, was); return was; });
        // (the figures face -z)
        const now = new THREE.Matrix4().makeRotationY(h + Math.PI).setPosition(stand.x - group.position.x, stand.y + (typeof StopArea !== 'undefined' ? StopArea.UP_M : 0) - group.position.y, stand.z - group.position.z);
        for (const m of parts) { m.setMatrixAt(0, now); m.instanceMatrix.needsUpdate = true; }
        const [aside, back, up] = row.eye, eye = StopFilm.at({ ...stand, h }, [back, aside, up]), at = StopFilm.at({ ...stand, h }, [3, 0.1, 1.05]);
        return {
            // (held in a hand: never quite still)
            at: t => this.aim({ ...eye, x: eye.x + 0.006 * Math.sin(t * 1.9), y: eye.y + 0.008 * Math.sin(t * 2.7) }, at, row.hfov),
            end: () => { parts.forEach((m, k) => { m.setMatrixAt(0, kept[k]); m.instanceMatrix.needsUpdate = true; }); show(); }
        };
    }

    // From the yard inside the walled bend: two bikes lean round it, one behind the other, and go off to the left
    pass(row) {
        if (!this.me.stood || !this.landed()) return null;
        const [x, up, z] = row.eye, y = this.groundY(x, z), a = row.bearing * Math.PI / 180, group = this.convoy(row, 2), eye = { x, y: y + up, z };
        return {
            at: (t) => { group.put(t); return this.aim({ ...eye }, { x: x + 20 * Math.sin(a), y: eye.y + 0.7, z: z - 20 * Math.cos(a) }, row.hfov); },
            end: () => group.back()
        };
    }

    // Low at the edge of the street under the flags: the group comes from behind the lens and goes off down the street
    street(row) {
        const [x, up, z] = row.eye, y = this.groundY(x, z), a = row.bearing * Math.PI / 180;
        if (!Number.isFinite(y)) return null;
        const group = this.convoy(row), eye = { x, y: y + up, z };
        this.lasting('playCloth', row.s);
        return {
            away: true,
            at: (t) => { group.put(t); return this.aim({ ...eye }, { x: x + 20 * Math.sin(a), y: eye.y + 3, z: z - 20 * Math.cos(a) }, row.hfov); },
            end: () => group.back()
        };
    }

    // ---- Lauterbrunnen's two ----

    rider(id) { return this.scene.riders.find(r => r.bike.character && r.bike.character.id === id) || null; }

    // [to the right, up, ahead] of somebody who stands at p and faces h
    static by(p, h, [right, up, ahead]) { return StopFilm.at({ ...p, h }, [ahead, -right, up]); }

    // Behind two bikes: their riders sit on them and put their heads back, and the lens goes up along the water after them
    falls(row) {
        const { me } = this, her = this.rider('lucy'), two = [her || me, her === me ? this.rider('guy') : her ? me : null].filter(r => r && r.kept && !r.bike.figure);
        if (!two.length) return null;
        const places = row.bikes.map(([x, z]) => ({ x, y: this.groundY(x, z), z }));
        if (!places.every(p => Number.isFinite(p.y))) return null;
        const lent = two.map((r, k) => this.lend(r, places[k], row.fall + row.bikes[k][2])), level = two.map(r => r.bike.helmet && r.bike.helmet.rotation.clone());
        const mid = StopFilm.between(places[0], places[1], 0.5), eye = StopFilm.by(mid, row.fall, [1.1, 1.6, -3.9]), ease = v => Moments.ease(Math.max(0, Math.min(1, v)));
        this.lasting('playFalls', row.s);
        return {
            at: (t, share) => {
                two.forEach((r, k) => {
                    const { bike } = r;
                    lent[k].put();
                    bike.rider.position.copy(r.kept.position);
                    bike.rider.quaternion.copy(r.kept.quaternion);
                    for (const q of [-1, 1]) { bike.legs[q].rest(); bike.arms[q].rest(); }
                    if (bike.helmet) bike.helmet.rotation.x = level[k].x - 0.42 * ease((t - 0.3 - 0.35 * k) / 1.5);
                });
                return this.aim({ ...eye }, StopFilm.by(mid, row.fall, [-1.2, 1.6 + 7.5 * ease((share - 0.3) / 0.65), 20]), row.hfov);
            },
            end: () => two.forEach((r, k) => {
                lent[k].back();
                if (r.bike.helmet) r.bike.helmet.rotation.copy(level[k]);
                // (seated first: a helmet opened twice had a second face in it and its visor turned twice)
                StopScene.seat(r);
                r.stood = StopScene.stand(r, (x, z) => this.env.ground.groundY(x, z, null));
            })
        };
    }

    // In the lane between the wooden houses, the sun over the cliffs: a few slow steps
    lane(row) {
        const [from, to] = [row.eye, row.to].map(([x, up, z]) => ({ x, y: this.groundY(x, z) + up, z })), a = row.bearing * Math.PI / 180, p = row.pitch * Math.PI / 180;
        if (!Number.isFinite(from.y) || !Number.isFinite(to.y)) return null;
        const { game } = this, { graphics } = game, was = game.sunOffset, [x, y, z] = row.sun, put = (px, pz) => ({ x: px, y: this.groundY(px, pz), z: pz });
        // (the sun where the photo has it, over the valley: for this shot alone, for the day's stands behind the lens)
        const shine = (offset) => { game.sunOffset = offset; if (graphics && graphics.setSunOffset) { graphics.setSunOffset(offset); graphics.panoramaAge = Infinity; } };
        const [px, pz, ...ends] = row.pole, foot = put(px, pz);
        if (Number.isFinite(foot.y)) this.acts.add(FilmProps.pole(foot, ends.map(([ex, up, ez]) => ({ x: ex, y: foot.y + up, z: ez }))));
        this.sound('bell', 0.25);
        this.once('hungry', () => this.lasting('playStomach', 1));
        const sun = { x, y, z };
        return { end: () => { if (was) shine(was); }, at: (t, share) => { if (game.sunOffset !== sun) shine(sun); const e = StopFilm.between(from, to, share); return this.aim(e, { x: e.x + 30 * Math.sin(a) * Math.cos(p), y: e.y + 30 * Math.sin(p), z: e.z - 30 * Math.cos(a) * Math.cos(p) }, row.hfov); } };
    }

    // The two of them off their bikes and out of their helmets, with hands. Null without either, or without the face
    hungry(row) {
        const her = this.rider('lucy'), him = this.rider('guy'), { acts, hunger } = this, [x, z] = row.at, place = { x, y: this.groundY(x, z), z };
        if (!hunger || !her || !him || !her.kept || !him.kept || !Number.isFinite(place.y)) return null;
        const hats = [Moments.bare(her.bike, 2), Moments.bare(him.bike, 1)], own = her.bike.helmet.children.find(o => o.name === 'face'), face = HungerProps.face(hunger);
        own.visible = false;
        her.bike.helmet.add(face);
        const hands = [], tone = (bike) => { const c = bike.riderSpec && bike.riderSpec.suitColor; return typeof c === 'number' ? c : 0x1d1e21; };
        // A bare hand in place of the glove on a side: `put(grip, quaternion)` sets it and the arm behind it
        const hand = (m, side) => {
            const arm = m.r.bike.arms[side], made = acts.add(HungerProps.hand(hunger, side, tone(m.r.bike))), at = new THREE.Vector3();
            for (const glove of arm.ends) glove.visible = false;
            hands.push(() => { for (const glove of arm.ends) glove.visible = true; });
            return { made, side, put: (p, turn) => { made.position.set(p.x, p.y, p.z); made.quaternion.copy(turn); arm.place(m.rider.worldToLocal(at.copy(made.userData.wrist).applyQuaternion(turn).add(made.position)), null); } };
        };
        // (the heights of the shots are for a face 1.44 m up: `by` moves them to where hers is)
        const by = (h) => { her.bike.helmet.updateWorldMatrix(true, false); const more = her.bike.helmet.getWorldPosition(new THREE.Vector3()).y - place.y - 1.44; return ([right, up, ahead]) => StopFilm.by(place, h, [right, up + more, ahead]); };
        return { her, him, place, face, hand, by, end: () => { her.bike.helmet.remove(face); face.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); own.visible = true; for (const back of [...hands, ...hats]) if (back) back(); } };
    }

    // The way a thing in a hand is turned: `h` where its face looks, tipped back by `tip`, rolled by `roll`
    static held(h, tip = 0, roll = 0) { return new THREE.Quaternion().setFromEuler(new THREE.Euler(-tip, h, roll, 'YXZ')); }

    // The bag is turned over, and one crumb falls out. She folds her arms, taps her foot, and behind her he turns round
    hangry(row) {
        const two = this.hungry(row);
        if (!two) return null;
        const { acts } = this, { her, him, place, face } = two, h = row.fall + Math.PI - 0.5, ease = v => Moments.ease(Math.max(0, Math.min(1, v)));
        const m = acts.move(her, place.x, place.z, h, 'stand', true), by = two.by(h), back = by([0.95, 0, -2.6]), other = acts.move(him, back.x, back.z, row.fall - 0.4, 'stand', false);
        const right = two.hand(m, -1), left = two.hand(m, 1), bag = acts.add(HungerProps.bag()), crumb = acts.add(HungerProps.crumbs(2, 0.005, 0xd9a441)), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k), level = her.bike.helmet.rotation.clone();
        this.lasting('playRustle', 1.3);
        return {
            at: (t, share) => {
                const fold = ease((t - 1.75) / 0.5), shake = Math.sin(t * 21) * (t < 1.25 ? 1 : 0) * ease(t / 0.2), look = ease((t - 1.5) / 0.4), cross = ease((t - 1.1) / 0.5);
                acts.pose(m, 0);
                other.heading = row.fall - 0.4 + (Math.PI - 0.1) * ease((t - 1.9) / 1.1);
                acts.pose(other, 0);
                const q = by(mix([0.1, 1.24 + 0.012 * shake, 0.36], [-0.17, 1.14, 0.17], fold)), w = by(mix([-0.14, 1.0, 0.27], [0.17, 1.08, 0.23], fold));
                right.put(q, StopFilm.held(h + fold, 0.1 * (1 - fold), -1.45 + 0.07 * shake - 0.2 * fold));
                left.put(w, StopFilm.held(h - fold, 0.2 * (1 - fold), 1.1 + 0.55 * fold));
                // (let go of as the arms fold)
                const drop = Math.max(0, t - 1.72), b = by([0.09, 1.145 + 0.012 * shake, 0.37]);
                bag.position.set(b.x, b.y - 4.2 * drop * drop, b.z);
                bag.rotation.set(0.15, h, 0.14 * shake + drop * 1.5);
                bag.visible = drop < 0.55;
                const c = by([0.09, 1.03, 0.37]);
                crumb.position.set(c.x, c.y, c.z);
                crumb.userData.step(t - 0.9);
                face.userData.set({ frown: 0.35 + 0.65 * cross, shut: Math.max(0, 1 - Math.abs(t - 1.45) / 0.09) });
                // (down at the bag, and then at whoever is to blame)
                face.userData.look(0.12 - 0.3 * look, -0.42 * (1 - look));
                her.bike.helmet.rotation.set(level.x + 0.3 * (1 - look) + 0.04 * look, level.y - 0.16 * look, level.z + 0.05 * look);
                if (fold >= 1) {
                    const beat = Math.max(0, Math.sin((t - 2.25) * 15)), leg = her.bike.legs[1], to = leg.at().clone();
                    leg.place(to, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3 * beat));
                    for (let k = 0; k < 4; k++) if (t > 2.45 + k * 0.42) this.once(`tap${k}`, () => this.sound('boot'));
                }
                if (t > 2.7) this.once('hungry2', () => this.lasting('playStomach', 0.8));
                return this.aim(by([-0.5, 1.5, 1.75 - 0.35 * ease(share)]), by([0.16, 1.4, 0]), row.hfov);
            },
            end: () => { her.bike.helmet.rotation.copy(level); two.end(); }
        };
    }

    // He holds out a biscuit with a smile on it. She looks at it, still cross, takes it, bites, and has the smile herself
    cookie(row) {
        const two = this.hungry(row);
        if (!two) return null;
        const { acts } = this, { her, him, place, face } = two, h = row.fall + Math.PI - 0.5, ease = v => Moments.ease(Math.max(0, Math.min(1, v)));
        const m = acts.move(her, place.x, place.z, h, 'stand', true), by = two.by(h), from = by([-0.62, 0, 0.78]), toHer = Math.atan2(place.x - from.x, place.z - from.z);
        const other = acts.move(him, from.x, from.z, toHer, 'stand', false), level = her.bike.helmet.rotation.clone();
        const his = two.hand(other, -1), hers = two.hand(m, 1), cookie = acts.add(HungerProps.biscuit()), crumbs = acts.add(HungerProps.crumbs(12)), edge = HungerProps.BISCUIT.r * 0.8;
        // (each has it by its edge at a place of its own round it, so it changes hands without turning)
        const grip = (who, roll, at, turn) => { const q = turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll)), d = new THREE.Vector3(0, -edge, 0).applyQuaternion(q); who.put({ x: at.x + d.x, y: at.y + d.y, z: at.z + d.z }, q); };
        const mouth = new THREE.Vector3(), rest = by([-0.26, 0.84, 0.24]);
        return {
            at: (t) => {
                acts.pose(m, 0);
                acts.pose(other, 0);
                const give = ease(t / 0.9), take = ease((t - 1.5) / 0.55), up = ease((t - 2.15) / 0.55), bite = t > 2.85, down = ease((t - 3.05) / 0.45), happy = ease((t - 3.15) / 0.45);
                const offer = StopFilm.between(by([-0.3, 1.02, 0.52]), by([-0.06, 1.3, 0.5]), give), facing = h - 0.5;
                // (its top edge in her mouth)
                her.bike.helmet.rotation.set(level.x + 0.2 * give * (1 - up) + 0.06 * up, level.y, level.z + 0.07 * happy);
                her.bike.helmet.updateWorldMatrix(true, false);
                mouth.set(0, -0.058, 0.123).applyMatrix4(her.bike.helmet.matrixWorld);
                const tip = 0.7 * up * (1 - down) + 0.2 * down, bitten = { x: mouth.x + Math.sin(h) * 0.037, y: mouth.y - 0.034, z: mouth.z + Math.cos(h) * 0.037 }, eaten = by([-0.1, 1.27, 0.3]);
                const at = StopFilm.between(StopFilm.between(offer, bitten, up), eaten, down), turn = StopFilm.held(facing + 0.5 * up * (1 - down), tip);
                cookie.position.set(at.x, at.y, at.z);
                cookie.quaternion.copy(turn);
                if (bite) this.once('bite', () => { cookie.userData.bite(); this.sound('crunch'); });
                const let_ = ease((t - 2.0) / 0.5);
                grip(his, -0.45, StopFilm.between(offer, by([-0.42, 0.95, 0.5]), let_), StopFilm.held(facing));
                grip(hers, 0.75, StopFilm.between(rest, at, take), turn);
                crumbs.position.set(mouth.x, mouth.y, mouth.z);
                crumbs.userData.step(t - 2.87);
                const chew = bite ? 0.5 + 0.5 * Math.sin((t - 2.9) * 14) : 0, open = bite ? 0.1 * chew * (1 - happy) : 0.75 * ease((t - 2.45) / 0.3);
                face.userData.set({ frown: (0.85 - 0.4 * take) * (1 - up), smile: happy * (0.95 - 0.12 * chew), open, shut: Math.max(0, 1 - Math.abs(t - 1.35) / 0.09, 0.9 * ease((t - 2.75) / 0.12) * (1 - ease((t - 3.1) / 0.2))) });
                face.userData.look(-0.1 - 0.1 * happy, -0.4 * give * (1 - happy));
                // (over his shoulder, close on it, and up to her face)
                const near = ease((t - 0.75) / 0.65), lift = ease((t - 1.95) / 0.7), face_ = by([0, 1.44, 0.06]);
                const eye = StopFilm.between(StopFilm.between(by([-0.5, 1.6, 1.9]), by([-0.28, 1.4, 1.02]), near), by([-0.36, 1.47, 1.02]), lift), see = StopFilm.between(StopFilm.between(by([-0.1, 1.3, 0.2]), offer, near), face_, lift);
                return this.aim(eye, see, row.hfov);
            },
            end: () => { her.bike.helmet.rotation.copy(level); two.end(); }
        };
    }

    // The composed view, still (StopScene.hold)
    hold() {
        const { scene } = this;
        scene.settleHold(0, true);
        const gift = !this.over && this.list.some(row => row.kind === 'cookie'), eats = gift && this.eats(scene.hold);
        if (gift) this.lasting('playFalls', 9);
        return { at: (t) => { if (eats) eats.at(t); return { eye: scene.hold.eye, yaw: scene.hold.yaw, pitch: scene.hold.pitch, roll: 0, fov: scene.hold.fov }; }, end: eats ? eats.end : undefined };
    }

    // In the held view she goes on with the biscuit, a bite every few seconds, and he stands by her
    eats({ eye, yaw }) {
        // (ahead of the lens and to its right, turned half to it, clear of the bikes)
        const x = -Math.sin(yaw), z = -Math.cos(yaw), two = this.hungry({ at: [eye.x + 9.5 * x - 2.6 * z, eye.z + 9.5 * z + 2.6 * x] });
        if (!two) return null;
        const { acts } = this, { her, him, place, face } = two, h = yaw + 0.45, by = two.by(h), level = her.bike.helmet.rotation.clone(), ease = v => Moments.ease(Math.max(0, Math.min(1, v)));
        const m = acts.move(her, place.x, place.z, h, 'stand', true), side = by([-0.95, 0, 0.35]), other = acts.move(him, side.x, side.z, h + 1.1, 'stand', false), hand = two.hand(m, 1), cookie = acts.add(HungerProps.biscuit()), edge = HungerProps.BISCUIT.r * 0.8, mouth = new THREE.Vector3();
        cookie.userData.bite();
        // (no cloud of vapour over her lunch)
        her.nextPuff = him.nextPuff = Infinity;
        return {
            at: (t) => {
                acts.pose(m, 0);
                acts.pose(other, 0);
                const beat = t % 4.2, up = ease((beat - 2.4) / 0.5) * (1 - ease((beat - 3.3) / 0.5)), chew = beat < 2.2 ? 0.5 + 0.5 * Math.sin(beat * 13) : 0;
                her.bike.helmet.updateWorldMatrix(true, false);
                mouth.set(0, -0.058, 0.123).applyMatrix4(her.bike.helmet.matrixWorld);
                const at = StopFilm.between(by([-0.1, 1.2, 0.3]), { x: mouth.x + Math.sin(h) * 0.037, y: mouth.y - 0.034, z: mouth.z + Math.cos(h) * 0.037 }, up), turn = StopFilm.held(h, 0.2 + 0.5 * up), q = turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.75)), d = new THREE.Vector3(0, -edge, 0).applyQuaternion(q);
                cookie.position.set(at.x, at.y, at.z);
                cookie.quaternion.copy(turn);
                hand.put({ x: at.x + d.x, y: at.y + d.y, z: at.z + d.z }, q);
                face.userData.set({ smile: 0.9 * (1 - up), open: 0.6 * up + 0.1 * chew });
            },
            end: () => { her.bike.helmet.rotation.copy(level); two.end(); }
        };
    }

    // ---- what the riders do ----

    // A rider walks the last `m` metres to `to` and turns to `h` there (OnFootBody, the walk of a rider on foot)
    startWalk(r, to, h, m) {
        if (typeof OnFootBody === 'undefined') return;
        StopScene.seat(r);
        const from = StopFilm.at({ ...to, h }, [-m, 0, 0]), world = { ground: (x, z) => this.groundY(x, z), blocked: () => null };
        const walker = new OnFoot({ x: from.x, y: this.groundY(from.x, from.z), z: from.z, heading: h }, world);
        // (already on its way as the shot opens)
        walker.speed = m > 0 ? OnFoot.WALK.walkMs * StopFilm.RULE.pace : 0;
        r.stood = true;
        this.walkers.push({ r, walker, body: new OnFootBody(this.game.scene, r.bike), to, h });
    }

    walk(w, dt) {
        const dx = w.to.x - w.walker.x, dz = w.to.z - w.walker.z, far = Math.hypot(dx, dz), past = dx * Math.sin(w.h) + dz * Math.cos(w.h) < 0.05;
        w.walker.step(dt, { ahead: past ? 0 : StopFilm.RULE.pace * Math.max(0.15, Math.min(1, far / 0.6)), side: 0 }, past ? w.h : Math.atan2(dx, dz));
        w.body.update(w.walker, dt, { yaw: this.viewHeading, tilt: 0.3 });
    }

    stopWalk(w) {
        w.body.close();
        w.r.stood = false;
        w.r.stood = StopScene.stand(w.r, (x, z) => this.env.ground.groundY(x, z, null));
    }

    // Each bike on the surface as it is drawn, pitched to it: the road and a stop's paving are drawn a little over the
    // ground that bikes ride, and the scene holds a bike level on a road that climbs, which from a lens by the wheel is a
    // tyre cut flat by the asphalt
    plant() { for (const r of this.scene.riders) this.seatOn(r); }

    seatOn(r) {
        const { env } = this, UP = typeof StopArea !== 'undefined' ? StopArea.UP_M : 0.03, half = 0.68, group = this.groupOf(r);
        if (!group) return;
        const { x, z } = group.position, s = Math.sin(group.rotation.y) * half, c = Math.cos(group.rotation.y) * half;
        const front = env.ground.groundY(x + s, z + c, null), rear = env.ground.groundY(x - s, z - c, null), area = (env.stopAreas || []).some(a => a.edgeDistance(x, z) < 0.01);
        // (a kerb or a hole under one wheel is no slope)
        if (!Number.isFinite(front) || !Number.isFinite(rear) || Math.abs(front - rear) > 0.35) return;
        group.position.y = (front + rear) / 2 + (area ? UP : StopFilm.RULE.roadM);
        group.rotation.x = -Math.atan2(front - rear, 2 * half);
    }

    groupOf(r) { return r.player ? r.bike.group : r.bike.bikeGroup; }

    // The headlight goes off with the engine: its lens is one material for all bikes of the model, so it gets its own
    lampOff() {
        const lamp = this.me.bike.headlight;
        if (!lamp || !lamp.traverse || this.lamps) return;
        this.lamps = [];
        lamp.traverse((lens) => {
            if (!lens.isMesh || !lens.material || !lens.material.emissive) return;
            this.lamps.push({ lens, material: lens.material });
            lens.material = lens.material.clone();
            lens.material.emissive.setHex(0);
            lens.material.color.multiplyScalar(0.45);
        });
    }

    // The headlight again for a shot that rides on, and off after it
    lit(on) { for (const lamp of this.lamps || []) { if (!lamp.dark) lamp.dark = lamp.lens.material; lamp.lens.material = on ? lamp.material : lamp.dark; } }

    // Each bike's side stand, down once it has stopped: the models carry theirs folded
    stepStand(dt) {
        const { scene } = this, R = StopFilm.RULE;
        scene.riders.forEach((r, k) => {
            const u = Math.max(0, Math.min(1, (scene.rideT - r.parkedAt - R.standS) / 0.28)), group = this.groupOf(r);
            if (u <= 0 || !group) return;
            if (!r.stand) {
                r.stand = StopFilm.sideStand(!!r.bike.pedals);
                group.add(r.stand);
                this.parts.push(r.stand);
            }
            const e = Moments.ease(u);
            r.stand.rotation.set(1.35 * (1 - e) - 0.16 * e, 0, 0.42 * e + 0.08);
            if (k === scene.playerIndex && u >= 1) this.once('stand', () => this.sound('stand'));
        });
        if (this.engineOff) this.once('hot', () => { this.lampOff(); this.ticks = this.me.bike.pedals ? [] : [0.5, 0.95, 1.7, 2.2, 3.1].map(s => this.scene.rideT + s); });
        if (this.ticks && this.ticks.length && (this.held || !['engine', 'visor', 'church', 'rest', 'fallen', 'shade'].includes(this.row.kind))) this.ticks.length = 0;
        while (this.ticks && this.ticks.length && scene.rideT >= this.ticks[0]) { this.ticks.shift(); this.sound('tick'); }
        // The air once the last engine is off, and the cows far down the valley
        const open = this.row && { rail: 0.5, chat: 0.5, beers: 0.5, ruin: 1, lookout: 1, valley: 1, drone: 1, rest: 1, watch: 1, pass: 0.6, fallen: 0.5, outside: 0.3, cat: 0.3, lift: 0.5, plates: 0.2, shade: 1, boat: 0.7, asleep: 0.4, above: 1, swan: 0.3, falls: 0.6, lane: 0.6, hangry: 0.25, cookie: 0.1, hold: 1 }[this.row.kind];
        this.breeze(open || (this.engineOff ? 0.3 : 0));
        // (`bell`: the church of the village, across the fields)
        if (this.row && this.row.bell) for (const [k, at] of [0.4, 2].entries()) if (this.t >= at) this.once(`far${k}`, () => this.sound('church', 0.3));
        const waves = this.list.some(row => row.waves);
        if (this.row && (this.row.waves || (waves && this.row.kind === 'hold'))) this.once(`waves${this.k}`, () => this.lasting('playWaves', Math.min(this.row.s, 8)));
        if (this.row && this.row.crickets) this.once('crickets', () => this.lasting('playCrickets', this.row.s));
        if (this.row && this.row.kind === 'hold' && !waves && this.list.some(row => row.crickets)) this.once('train', () => this.lasting('playFarTrain', 9));
        if (open === 1 && (['lookout', 'rest', 'watch'].includes(this.row.kind) || this.list.some(row => row.kind === 'valley'))) {
            this.bell = (this.bell === undefined ? 0.5 : this.bell) - dt;
            if (this.bell <= 0) { this.beat = ((this.beat || 0) * 7 + 3) % 11; this.bell = 0.35 + 0.17 * this.beat; this.sound('bell', this.beat / 11); }
        }
    }

    // A stand hung from its hinge on the bike's left, its foot down -y
    static sideStand(slim = false) {
        const hinge = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.6 });
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.3, 8), steel), foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.075), steel);
        hinge.name = 'side-stand';
        // (a bicycle's is on its chain stay, close to the wheel)
        hinge.position.set((typeof Vehicle !== 'undefined' ? Vehicle.LEFT : 1) * (slim ? 0.05 : 0.15), 0.315, slim ? -0.29 : -0.02);
        leg.position.y = -0.15;
        foot.position.y = -0.3;
        for (const m of [leg, foot]) { m.castShadow = true; hinge.add(m); }
        return hinge;
    }

    // ---- the sound ----

    once(key, run) {
        this.did = this.did || new Set();
        if (this.did.has(key)) return;
        this.did.add(key);
        run();
    }
    sound(name, own) {
        const sound = this.game.soundManager;
        if (!sound) return;
        if (name === 'bell') { if (sound.playCowbell) sound.playCowbell(30, own ?? 0.5); } else if (name === 'miaow') { if (sound.playMiaow) sound.playMiaow(); } else if (name.startsWith('flute')) { if (sound.playFlute) sound.playFlute(...{ 'flute-a': [0, 2], 'flute-b': [2, 6] }[name] || []); } else if (sound.playStopSound) sound.playStopSound(name, own ?? 1);
    }
    // Voices at the tables, too far off for words, for so many seconds
    murmur(seconds) { this.lasting('playMurmur', seconds); }
    lasting(name, seconds) { const sound = this.game.soundManager; if (sound && sound[name]) sound[name](seconds); }
    breeze(level) { const sound = this.game.soundManager; if (sound && sound.breeze && level !== this.air) { this.air = level; sound.breeze(level); } }

    // What the engines are heard from: the lens, not the rider. `frame` Game.soundFrame's
    hear(frame) {
        const eye = this.last && this.last.eye;
        if (!eye) return;
        const p = this.player;
        frame.x = eye.x;
        frame.z = eye.z;
        frame.heading = Math.atan2(-Math.sin(this.last.yaw), -Math.cos(this.last.yaw));
        frame.away = Math.max(0, Math.hypot(p.x - eye.x, p.z - eye.z) - 4);
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { StopFilm };
