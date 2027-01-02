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
                { kind: 'rest', s: 3.5, hfov: 50, land: StopFilm.HAIRPIN, site: 'hairpinRim', bike: [0.1, -4.4, -1.02], eye: [0.25, 3.7, 1.02], to: [0.1, 3.1, 0.95], aim: [-0.05, 0, 0.72] },
                { kind: 'rest', s: 3.5, hfov: 62, land: StopFilm.HAIRPIN, site: 'hairpinRim', bike: [0.1, -4.4, -1.02], eye: [-0.46, 0.12, 1.44], to: [-0.44, 0.1, 1.42], aim: [0.72, 0.02, 0.9], glance: [0.72, -0.3, 0.98] },
                { kind: 'watch', s: 3.5, hfov: 52, land: StopFilm.HAIRPIN, site: 'hairpinRim', stand: [-5.1, 0.6], toward: [-60, -6], eye: [0.7, -3.7, 1.6] },
                { kind: 'pass', s: 4, hfov: 64, land: [-15993, -12233], eye: [-15993, 1.45, -12233], bearing: 252, from: 39659, mps: 8.5, gapM: 8 },
                { kind: 'hold', s: Infinity }
            ].map(Object.freeze))
        });
    }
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
        if (list.some(row => row.kind === 'rest') && typeof BikeModels !== 'undefined' && BikeModels.fine) BikeModels.fine(StopFilm.BLACK).then((fine) => { if (this.gone) fine.userData.free(); else this.black = fine; }).catch(error => console.warn('stop film: the black bike did not load', error));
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
        if (['rail', 'valley', 'chat', 'beers', 'ruin', 'lookout', 'thistles', 'thumbs', 'overlook', 'drone', 'rest', 'watch', 'pass', 'hold'].includes(kind)) return scene.allParkedS + StopScene.GET_OFF_S + 0.05;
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
        for (const part of this.parts) { if (part.parent) part.parent.remove(part); part.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); }
        this.parts = [];
        this.gone = true;
        if (this.black) { const { kit, free } = this.black.userData; if (kit) kit.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); free(); this.black = null; }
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
            const group = this.groupOf(r), was = [group.position.clone(), group.rotation.clone(), r.stood];
            // (`waits`: the scene would stand it beside its bike again on the next frame)
            r.waits = true;
            StopScene.seat(r);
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
                    const group = this.groupOf(r), [place, turn, stood] = kept[k];
                    group.position.copy(place);
                    group.rotation.copy(turn);
                    group.updateMatrixWorld(true);
                    if (r.stand) r.stand.visible = true;
                    r.waits = false;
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
        const site = WorldSights.SITES[row.site], group = this.landed() ? this.sight(site) : null, mesh = this.black;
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
    static get BLACK() { return 'bike02_speed_triple'; }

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

    // The composed view, still (StopScene.hold)
    hold() {
        const { scene } = this;
        scene.settleHold(0, true);
        return { at: () => ({ eye: scene.hold.eye, yaw: scene.hold.yaw, pitch: scene.hold.pitch, roll: 0, fov: scene.hold.fov }) };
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
        if (this.ticks && this.ticks.length && (this.held || this.row.kind !== 'engine' && this.row.kind !== 'visor' && this.row.kind !== 'church' && this.row.kind !== 'rest')) this.ticks.length = 0;
        while (this.ticks && this.ticks.length && scene.rideT >= this.ticks[0]) { this.ticks.shift(); this.sound('tick'); }
        // The air once the last engine is off, and the cows far down the valley
        const open = this.row && { rail: 0.5, chat: 0.5, beers: 0.5, ruin: 1, lookout: 1, valley: 1, drone: 1, rest: 1, watch: 1, pass: 0.6, hold: 1 }[this.row.kind];
        this.breeze(open || (this.engineOff ? 0.3 : 0));
        // (`bell`: the church of the village, across the fields)
        if (this.row && this.row.bell) for (const [k, at] of [0.4, 2].entries()) if (this.t >= at) this.once(`far${k}`, () => this.sound('church', 0.3));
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
        if (name === 'bell') { if (sound.playCowbell) sound.playCowbell(30, own ?? 0.5); } else if (name.startsWith('flute')) { if (sound.playFlute) sound.playFlute(...{ 'flute-a': [0, 2], 'flute-b': [2, 6] }[name] || []); } else if (sound.playStopSound) sound.playStopSound(name, own ?? 1);
    }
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
