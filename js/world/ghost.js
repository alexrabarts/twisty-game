// The ghost of a world ride: the player's own best run of a leg, or a run off the leg's online board, ridden again
// beside the player as a see-through bike and rider (GhostRider). Its trace is GhostTrace's (js/world/ghosttrace.js):
// the drawn bike's pose every 100 ms of the ride clock.
//
//   GhostStore   the player's best trace of each board and bike, in this browser's IndexedDB (bounded by the boards
//                and bikes: one each). A page without it rides on. The server keeps no ghost per player
//   GhostPick    which ghosts the player chose for a board (localStorage `twistyGhostPick`): the leg record and the
//                own best (the default), the leg record alone, the board's fastest on the player's bike, the own best
//                on it, off, or a board row's
//   GhostLineup  the ghosts a choice puts on the road, each with its role: the leg record (LR, the board's fastest
//                ghost on any bike), the player's best (PB) and a picked ghost; and their labels and gaps
//   GhostRider   a ghost in the scene (one for each of the lineup): one far-level bike and the light rider
//                (BikeModels.crew), see-through in its role's tint (the PB fainter), with a label of its rider's picture and name; drawn only within VIEW_M of the player, never in the traffic, so
//                nothing collides with it and no rule of the ride reads it
//   GhostPicker  the dialog of the finish card (G): the board's rows, its ghosts, the best on the player's bike, the
//                player's own best, no ghost, and the name entry that sends the time with its trace
//
// The rules: .agent/system/ui.md, "Ghosts", and LEADERBOARD_SETUP.md, "Ghosts".
const GhostStore = {
    DB: 'twisty-ghosts',
    STORE: 'best',
    VERSION: 1,

    // The database, or null where the page has none (a private window, blocked storage, node)
    open() {
        if (GhostStore.opening) return GhostStore.opening;
        GhostStore.opening = new Promise((resolve) => {
            try {
                if (typeof indexedDB === 'undefined' || !indexedDB) return resolve(null);
                const request = indexedDB.open(GhostStore.DB, GhostStore.VERSION);
                request.onupgradeneeded = () => {
                    const db = request.result;
                    if (!db.objectStoreNames.contains(GhostStore.STORE)) db.createObjectStore(GhostStore.STORE, { keyPath: 'boardId' });
                };
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => {
                    console.warn('Ghosts: the store does not open', request.error);
                    resolve(null);
                };
                request.onblocked = () => resolve(null);
            } catch (error) {
                console.warn('Ghosts: no store in this page', error);
                resolve(null);
            }
        });
        return GhostStore.opening;
    },

    // One request on the store, as a promise; null when anything fails
    async run(mode, work) {
        const db = await GhostStore.open();
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(GhostStore.STORE, mode);
                const request = work(tx.objectStore(GhostStore.STORE));
                tx.oncomplete = () => resolve(request ? request.result : true);
                tx.onerror = () => {
                    console.warn('Ghosts: a store request failed', tx.error);
                    resolve(null);
                };
                tx.onabort = tx.onerror;
            } catch (error) {
                console.warn('Ghosts: a store request failed', error);
                resolve(null);
            }
        });
    },

    // The key of a board and bike: the own best is kept for each
    key(boardId, bike) {
        return `${boardId}|${bike || ''}`;
    },

    // The best kept under a key (GhostStore.key): {boardId, timeMs, bytes} or null
    async get(boardId) {
        const row = await GhostStore.run('readonly', store => store.get(boardId));
        return row && row.bytes ? { boardId: row.boardId, timeMs: row.timeMs, bytes: new Uint8Array(row.bytes) } : null;
    },

    // Every best kept: [{boardId (the key), timeMs, bytes}] (BestSync sends them to a Google account)
    async all() {
        const rows = await GhostStore.run('readonly', store => store.getAll());
        return Array.isArray(rows) ? rows.filter(row => row && row.bytes).map(row => ({ boardId: row.boardId, timeMs: row.timeMs, bytes: new Uint8Array(row.bytes) })) : [];
    },

    // Keeps the trace when it beats the one kept (or none is); true when it did
    async keep(boardId, bytes, timeMs) {
        const old = await GhostStore.get(boardId);
        if (old && old.timeMs <= timeMs) return false;
        const done = await GhostStore.run('readwrite', store => store.put({ boardId, timeMs, bytes: bytes.slice().buffer }));
        return done !== null;
    }
};

const GhostPick = {
    KEY: 'twistyGhostPick',

    all() {
        try {
            const value = JSON.parse(localStorage.getItem(GhostPick.KEY) || '{}');
            return value && typeof value === 'object' ? value : {};
        } catch (error) {
            console.warn('Ghosts: the choice of ghost is not read', error);
            return {};
        }
    },

    // What the player has not chosen: the leg record and the own best (GhostLineup)
    DEFAULT: 'record-own',

    // 'record-own' (the default), 'record' (the leg record alone), 'bike' (the board's fastest on the player's bike),
    // 'own', 'off', or {entryId, name, time} of a row
    get(boardId) {
        const pick = GhostPick.all()[boardId];
        return pick === undefined ? GhostPick.DEFAULT : pick;
    },

    set(boardId, pick) {
        try {
            localStorage.setItem(GhostPick.KEY, JSON.stringify({ ...GhostPick.all(), [boardId]: pick }));
        } catch (error) {
            console.warn('Ghosts: the choice of ghost is not kept', error);
        }
    }
};

// The ghosts a choice (GhostPick) puts on the road, as {role, trace, label}: the leg record first. Roles: 'lr' the leg
// record (the board's fastest ghost on any bike), 'pb' the player's own best on this bike (in this browser), 'ghost'
// one picked off the board (a row's, or the fastest on the player's bike). A PB that is the leg record's own run rides
// once, as the LR; offline or on a board with no ghost the default is the PB alone. Pure: the reads come in as
// `own()` (the own best: {trace, bytes} or null) and `board(which)` (a board ghost: {trace, text, playerName} or null)
const GhostLineup = {
    // The most ghosts a choice puts on the road at once (the triangle window counts each: Game.budgetWindow)
    MAX: 2,

    // How long the own best's read waits for a Google account's bests to come in (BestSync.sync, js/account.js)
    SYNC_WAIT_MS: 3000,

    // Resolves when `pending` (a promise, or nothing) settles, or after `ms`, whichever is first; never rejects
    settle(pending, ms) {
        if (!pending || typeof pending.then !== 'function') return Promise.resolve();
        let timer = null;
        const late = new Promise(resolve => { timer = setTimeout(resolve, ms); });
        return Promise.race([pending.then(() => {}, () => {}), late]).finally(() => clearTimeout(timer));
    },

    // "AR" of "Alex R", "ALE" of "Alex": the leg record's label is short
    initials(name) {
        const words = String(name || '').trim().split(/[\s._-]+/).filter(Boolean);
        if (!words.length) return '';
        const text = words.length > 1 ? words.map(w => w[0]).join('') : words[0];
        return text.slice(0, 3).toUpperCase();
    },

    // The text over a ghost: "LR AR", "PB", or a picked ghost's name (its time is on the board and in the HUD's gap)
    label(role, name) {
        if (role === 'lr') return ['LR', GhostLineup.initials(name)].filter(Boolean).join(' ');
        if (role === 'pb') return 'PB';
        return String(name || '').trim() || 'Ghost';
    },

    // Whether the own best and a board ghost are one run: the same packed bytes (the board keeps the bytes the run
    // sent), else the same rider, bike and time to the millisecond
    sameRun(own, board) {
        if (!own || !board) return false;
        if (own.text && board.text && own.text === board.text) return true;
        const a = own.trace, b = board.trace;
        return !!(a && b && a.timeMs === b.timeMs && a.bike === b.bike && a.rider === b.rider);
    },

    // The gaps at the finish line, [{role, tag, ms}] in the lineup's order (plus is behind the ghost). `riders`:
    // GhostRiders or {role, trace}
    finishGaps(riders, finishMs) {
        if (!Number.isFinite(finishMs)) return [];
        return (riders || []).filter(r => r.trace && Number.isFinite(r.trace.timeMs))
            .map(r => ({ role: r.role, tag: GhostRider.tag(r.role), ms: Math.round(finishMs) - r.trace.timeMs }));
    },

    // `bike`: the player's bike (BIKE_MODELS id), for the 'bike' choice
    async resolve(pick, { bike = '', own, board }) {
        const ride = (role, read, name) => read ? { role, trace: read.trace, label: GhostLineup.label(role, read.playerName || name), ...(read.picture ? { picture: read.picture } : {}) } : null;
        const mine = async () => ride('pb', await own());
        let list = [];
        if (pick === 'record-own' || pick === 'record') {
            const record = await board({ record: true });
            const best = pick === 'record-own' || !record ? await own() : null;
            list = [ride('lr', record), GhostLineup.sameRun(best, record) ? null : ride('pb', best)];
        } else if (pick === 'bike') {
            const fast = await board({ bike });
            list = [fast ? ride('ghost', fast) : await mine()];
        } else if (pick === 'own') {
            list = [await mine()];
        } else if (pick && typeof pick === 'object' && pick.entryId) {
            list = [ride('ghost', await board({ entryId: pick.entryId }), pick.name)];
        }
        return list.filter(Boolean).slice(0, GhostLineup.MAX);
    }
};

class GhostRider {
    // Metres from the player within which the ghost is drawn
    static get VIEW_M() { return 400; }

    // How see-through the ghost is, and its tint
    // Half the span the ghost's speed is read over (GhostRider.motionAt): the trace's places are to the centimetre, so
    // a speed over 200 ms is good to about 0.07 m/s and its change over 200 ms to about 0.5 m/s^2
    static get SPAN_MS() { return 100; }
    static get LOOK() { return Object.freeze({ opacity: 0.38, tint: 0x9fd4ff, tintShare: 0.45, text: '#d8eeff' }); }

    // Each role's look (GhostLineup): the leg record gold, the own best fainter in a strong blue, a picked ghost the old light blue.
    // The progress bar's markers (css/ui.css, .hud-progress-ghost) are in the same colours
    static get LOOKS() {
        return Object.freeze({
            lr: Object.freeze({ opacity: 0.4, tint: 0xffd34d, tintShare: 0.5, text: '#ffe7a0' }),
            pb: Object.freeze({ opacity: 0.24, tint: 0x4d9dff, tintShare: 0.5, text: '#a9cbff' }),
            ghost: GhostRider.LOOK
        });
    }

    // `trace` (GhostTrace), `label` the text over it (a name), `role` its place in the lineup
    constructor(scene, trace, { label = '', character = null, role = 'ghost', picture = '' } = {}) {
        // (its rider's picture, for the HUD's strip)
        this.picture = picture;
        this.scene = scene;
        this.trace = trace;
        this.role = role;
        this.look = GhostRider.LOOKS[role] || GhostRider.LOOK;
        // (the pose of the last frame, drawn or not: the progress bar's marker reads it)
        this.at = null;
        this.pose = {};
        this.group = new THREE.Group();
        this.group.name = 'ghost';
        this.group.rotation.order = 'YXZ';
        this.group.visible = false;
        this.body = new THREE.Group();
        this.group.add(this.body);
        this.q0 = new THREE.Quaternion();
        this.q1 = new THREE.Quaternion();
        this.euler = new THREE.Euler(0, 0, 0, 'YXZ');
        scene.add(this.group);
        this.dress(character);
        if (label) this.addLabel(label);
    }

    // The character and bike the trace was ridden on, or the first rider on their own bike
    static characterOf(trace) {
        if (typeof CHARACTERS === 'undefined') return null;
        return CHARACTERS.find(c => c.id === trace.rider) || CHARACTERS[0] || null;
    }

    // The bike: the crew's far file and the light rider when BikeModels has them, else a plain stand-in until it does
    dress(character) {
        const who = character || GhostRider.characterOf(this.trace);
        this.plain();
        if (!who || typeof BikeModels === 'undefined' || typeof Vehicle === 'undefined') return;
        const model = this.trace.bike && typeof BIKE_MODELS !== 'undefined' && BIKE_MODELS[this.trace.bike] ? this.trace.bike : Vehicle.bikeOf(who);
        const stub = {
            character: who,
            model,
            bikeGroup: new THREE.Group(),
            brakeLight: { material: new THREE.MeshStandardMaterial({ color: 0x550000 }) },
            rearWheel: new THREE.Object3D(),
            frontWheel: new THREE.Object3D()
        };
        // (BikeModels.crew waits for a bike in the scene: the stub stands in the ghost's group, hidden, until it is in)
        stub.bikeGroup.visible = false;
        this.group.add(stub.bikeGroup);
        const done = (ok) => {
            if (!ok || this.disposed) return;
            this.clear(this.body);
            this.group.remove(stub.bikeGroup);
            stub.bikeGroup.visible = true;
            this.body.add(stub.bikeGroup);
            this.wheels = [stub.rearWheel, stub.frontWheel];
            GhostRider.seeThrough(this.body, this.look);
            // (the light rider's limbs: the pick-up after a crash poses them as the player's are posed)
            this.rig = Vehicle.pickupRig(stub);
            // (and the rider's posture: drawPosture)
            this.bike = stub;
            this.dressed = true;
        };
        try {
            const made = BikeModels.crew(stub);
            if (made && typeof made.then === 'function') made.then(done).catch(error => console.warn('Ghosts: the bike stays plain', error));
            else done(made);
        } catch (error) {
            console.warn('Ghosts: the bike stays plain', error);
        }
    }

    // A plain stand-in: two wheels, a body and a rider, about 300 triangles
    plain() {
        const material = new THREE.MeshStandardMaterial({ color: this.look.tint });
        const wheel = new THREE.TorusGeometry(0.31, 0.06, 6, 14);
        const rear = new THREE.Mesh(wheel, material);
        rear.position.set(0, 0.33, -0.7);
        rear.rotation.y = Math.PI / 2;
        const front = rear.clone();
        front.position.z = 0.72;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 1.2), material);
        body.position.set(0, 0.72, 0);
        const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 3, 8), material);
        rider.position.set(0, 1.3, -0.1);
        rider.rotation.x = 0.35;
        this.body.add(rear, front, body, rider);
        // (only these are the ghost's own to free: a crew bike's geometry is shared with every rider on that bike)
        for (const mesh of [rear, front, body, rider]) mesh.userData.ghostOwn = true;
        this.wheels = [rear, front];
        GhostRider.seeThrough(this.body, this.look);
    }

    clear(group) {
        for (const child of [...group.children]) {
            group.remove(child);
            child.traverse((o) => {
                if (o.isMesh && o.userData.ghostOwn) o.geometry.dispose();
                if (o.material && o.material.userData && o.material.userData.ghost) o.material.dispose();
            });
        }
    }

    // Every material of the ghost its own see-through, tinted copy, drawn after the solid scene and writing no depth
    static seeThrough(root, look = GhostRider.LOOK) {
        const tint = new THREE.Color(look.tint);
        root.traverse((o) => {
            if (!o.isMesh || !o.material) return;
            const clone = (m) => {
                if (m.userData && m.userData.ghost) return m;
                const c = m.clone();
                c.userData = { ...(m.userData || {}), ghost: true };
                c.transparent = true;
                c.opacity = look.opacity;
                c.depthWrite = false;
                if (c.color) c.color.lerp(tint, look.tintShare);
                if (c.emissive) c.emissive.copy(tint).multiplyScalar(0.25);
                c.needsUpdate = true;
                return c;
            };
            o.material = Array.isArray(o.material) ? o.material.map(clone) : clone(o.material);
            o.castShadow = false;
            o.receiveShadow = false;
            o.renderOrder = 2;
        });
    }

    // The label: the rider's round picture, where they have one, and their name on a small card over them
    addLabel(text) {
        if (typeof document === 'undefined' || !document.createElement) return;
        const canvas = document.createElement('canvas');
        canvas.width = 384;
        canvas.height = 96;
        const g = canvas.getContext && canvas.getContext('2d');
        if (!g) return;
        const texture = new THREE.CanvasTexture(canvas);
        if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
        const draw = (face) => {
            const D = 80, pad = 16;
            g.clearRect(0, 0, 384, 96);
            g.font = 'bold 42px system-ui, sans-serif';
            const room = 384 - 2 * pad - (face ? D : 0), wide = Math.min(room, g.measureText(text).width);
            const card = wide + 2 * pad + (face ? D : 0), x = (384 - card) / 2;
            g.fillStyle = 'rgba(10, 24, 40, 0.6)';
            g.beginPath();
            g.arc(x + 40, 48, 40, Math.PI / 2, Math.PI * 1.5);
            g.arc(x + card - 40, 48, 40, -Math.PI / 2, Math.PI / 2);
            g.closePath();
            g.fill();
            g.fillStyle = this.look.text;
            g.textAlign = 'left';
            g.textBaseline = 'middle';
            g.fillText(text, x + pad + (face ? D - 4 : 0), 50, room);
            if (face) {
                g.save();
                g.beginPath();
                g.arc(x + 40, 48, 36, 0, Math.PI * 2);
                g.clip();
                g.drawImage(face, x + 4, 12, 72, 72);
                g.restore();
            }
            texture.needsUpdate = true;
        };
        draw(null);
        const url = typeof Avatar !== 'undefined' ? Avatar.url(this.picture) : '';
        if (url && typeof Image !== 'undefined') {
            const face = new Image();
            // (a texture may only be made of a picture its server lets other pages read, which Google's does)
            face.crossOrigin = 'anonymous';
            face.referrerPolicy = 'no-referrer';
            face.onload = () => { if (!this.disposed) draw(face); };
            face.src = url;
        }
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
        sprite.material.userData.ghost = true;
        sprite.scale.set(2.4, 0.6, 1);
        sprite.position.set(0, 2.35, 0);
        sprite.renderOrder = 3;
        this.label = sprite;
        this.group.add(sprite);
    }

    // The ride-clock time the ghost is at when the player's race clock reads `raceMs` (the same from version 2:
    // GhostTrace.penaltyOf)
    rideMs(raceMs) {
        return GhostTrace.rideMs(this.trace, raceMs);
    }

    // The pick-up playing at ride-clock time `ms` (Vehicle.PICKUP, `T` s from the put-down), {t, lay}, or null. A
    // put-down after a crash is one whose bike lies on its side (its first sample's roll over 1 rad, `lay` its sign),
    // so the trace holds all a ghost needs: the bike's roll as the rider lifted it is in its samples, and his pose is
    // rebuilt from the put-down's time, as the player's was drawn
    static pickupAt(trace, ms, T) {
        for (const r of GhostTrace.restarts(trace)) {
            if (ms < r.ms) break;
            const t = (ms - r.ms) / 1000;
            const roll = trace.roll[r.i];
            if (t < T && Math.abs(roll) > 1) return { t, lay: Math.sign(roll) };
        }
        return null;
    }

    // The ghost's rider as its pick-up stands at `ms` (p: its pose there), or back on the seat once it is done
    pickUp(ms, p) {
        const rig = this.rig;
        if (!rig || typeof Vehicle === 'undefined' || !Vehicle.PICKUP) return;
        const at = GhostRider.pickupAt(this.trace, ms, Vehicle.PICKUP.T);
        if (!at) {
            if (this.pickingUp) Vehicle.restPickup(rig);
            this.pickingUp = false;
            return;
        }
        this.pickingUp = true;
        this.group.updateMatrixWorld(true);
        const place = this.pickupPlace || (this.pickupPlace = { x: 0, y: 0, z: 0, heading: 0, pegs: true });
        place.x = p.x;
        place.y = p.y - Vehicle.pickupRise(p.roll);
        place.z = p.z;
        place.heading = p.yaw;
        Vehicle.drawPickup(rig, at.t, at.lay, place);
    }

    // One frame: the ghost where its rider was at the player's race time, drawn when within VIEW_M of `near`
    update(raceMs, near) {
        const trace = this.trace;
        const ms = this.rideMs(raceMs);
        const p = GhostTrace.pose(trace, Math.max(0, ms), this.pose);
        this.at = p ? { x: p.x, y: p.y, z: p.z, ms } : null;
        const shown = !!p && ms <= trace.endMs + 1500 && (!near || Math.hypot(p.x - near.x, p.y - near.y, p.z - near.z) <= GhostRider.VIEW_M);
        // (gone, it fades where it was last)
        if (typeof ModelFade !== 'undefined') ModelFade.show(this.group, shown);
        else this.group.visible = shown;
        if (!shown) return false;
        this.group.position.set(p.x, p.y, p.z);
        // The turn: a slerp between the two samples' quaternions
        const i = p.i;
        this.q0.setFromEuler(this.euler.set(trace.pitch[i], trace.yaw[i], trace.roll[i], 'YXZ'));
        if (p.f > 0 && i + 1 < trace.yaw.length) {
            this.q1.setFromEuler(this.euler.set(trace.pitch[i + 1], trace.yaw[i + 1], trace.roll[i + 1], 'YXZ'));
            this.q0.slerp(this.q1, p.f);
        }
        this.group.quaternion.copy(this.q0);
        this.pickUp(ms, p);
        this.drawPosture(ms, raceMs, p);
        // (the label stays upright: a sprite faces the camera whatever its parent's turn)
        if (this.wheels) {
            const turn = (p.speed || 0) * ((raceMs - (this.lastRaceMs || raceMs)) / 1000) / 0.31;
            for (const wheel of this.wheels) if (wheel) wheel.rotateX(turn);
        }
        this.lastRaceMs = raceMs;
        return true;
    }

    // The bike's speed (m/s, along the ground) and its felt acceleration (Vehicle.feltAccel) at ride-clock time `ms`,
    // from the trace alone, into `out`: the speed over the 2 x SPAN_MS before `ms` and the 2 x SPAN_MS after it on the
    // trace's curve, and the change between the two. A trace keeps no input: the posture is the speed's, so every trace,
    // the oldest too, shows it. Null where the span takes in a restart or the trace's ends, or the change is no ride's
    // (a put-down)
    static motionAt(trace, ms, pitch, out = {}) {
        const span = GhostRider.SPAN_MS, at = GhostRider.motionScratch || (GhostRider.motionScratch = [{}, {}, {}, {}]);
        if (ms - 2 * span < 0 || ms + 2 * span > trace.endMs) return null;
        for (const r of GhostTrace.restarts(trace)) if (Math.abs(r.ms - ms) <= 2 * span) return null;
        const times = [ms - 2 * span, ms, ms, ms + 2 * span];
        const speeds = [];
        for (let k = 0; k < 2; k++) {
            const a = GhostTrace.pose(trace, times[2 * k], at[2 * k]), b = GhostTrace.pose(trace, times[2 * k + 1], at[2 * k + 1]);
            if (!a || !b) return null;
            speeds.push(Math.hypot(b.x - a.x, b.z - a.z) / (2 * span / 1000));
        }
        const dv = speeds[1] - speeds[0], dt = 2 * span / 1000;
        if (typeof Vehicle === 'undefined' || Math.abs(dv) > Vehicle.POSTURE.accelMost * dt) return null;
        out.speed = (speeds[0] + speeds[1]) / 2;
        out.felt = Vehicle.feltAccel(dv, dt, pitch);
        return out;
    }

    // The ghost's rider in the posture the player saw (Vehicle.POSTURE): the same shares and springs, moved on by the
    // race clock's step from the trace's speed. At rest while it picks the bike up, and after a seek
    drawPosture(ms, raceMs, p) {
        const bike = this.bike;
        if (!bike || typeof Vehicle === 'undefined' || typeof Vehicle.postureRider !== 'function') return;
        const state = this.posture || (this.posture = Vehicle.postureState());
        const dt = (raceMs - (Number.isFinite(this.postureMs) ? this.postureMs : raceMs)) / 1000;
        this.postureMs = raceMs;
        if (this.pickingUp || dt < 0 || dt > 0.5) {
            Vehicle.restPosture(state);
            if (this.pickingUp) return;
        } else if (dt > 0) {
            const motion = GhostRider.motionAt(this.trace, ms, p.pitch, this.motion || (this.motion = {}));
            if (motion) Vehicle.stepPosture(state, Vehicle.postureTarget(motion.speed, motion.felt, this.postureGoal || (this.postureGoal = {})), dt);
        }
        Vehicle.postureRider(bike, state, bike.riderBaseRotX || 0, bike.riderBasePos.y, bike.riderBasePos.z);
        Vehicle.prototype.holdRider.call(bike);
    }

    // The gap at gate k when the player passes it at `playerMs` on the race clock (ms, plus is behind the ghost), or null
    gap(k, playerMs) {
        const g = this.trace.gates[k];
        return Number.isFinite(g) ? playerMs - g : null;
    }

    dispose() {
        this.disposed = true;
        this.clear(this.group);
        if (this.group.parent) this.group.parent.remove(this.group);
    }

    // The tag of a gap in its role: "LR", "PB", "Ghost"
    static tag(role) {
        return role === 'lr' ? 'LR' : role === 'pb' ? 'PB' : 'Ghost';
    }

    // The text of a gap: "Ghost +1.23 s", "LR -0.38 s"
    static gapText(ms, tag = 'Ghost') {
        const s = Math.abs(ms) / 1000;
        return `${tag} ${ms > 0 ? '+' : ms < 0 ? '-' : '±'}${s.toFixed(2)} s`;
    }
}

const GhostPicker = {
    ID: 'ghostPicker',

    // The dialog over the finish card. `game` gives the board, the session and the name entry
    open(game) {
        const env = game.environment;
        const boardId = game.worldBoardId();
        if (!boardId || typeof Modals === 'undefined') return null;
        const old = document.getElementById(GhostPicker.ID);
        if (old) Modals.close(old);
        const box = document.createElement('div');
        box.id = GhostPicker.ID;
        box.className = 'finish-banner ghost-picker';
        const name = env && env.stage ? (typeof WorldLegs !== 'undefined' && WorldLegs.LIST ? (WorldLegs.LIST.find(l => l.id === env.stage.id) || {}).name : '') : '';
        box.innerHTML = `
            <div class="finish-main">
                <div class="finish-title">GHOSTS</div>
                <div class="ghost-note">${name ? `${name}. ` : ''}The ghosts you pick ride with you from the next start of this leg.</div>
                <div class="ghost-board" data-ghost-board>Reading the board…</div>
                <div class="finish-buttons ghost-own"></div>
                <div class="finish-buttons">
                    <button class="finish-btn secondary" data-ghost-off data-key="KeyO">N<u>O</u> GHOST</button>
                    <button class="finish-btn secondary" data-ghost-close data-key="Escape">CLOSE</button>
                </div>
            </div>`;
        const close = () => Modals.close(box);
        Modals.open(box, { cancel: close });
        box.querySelector('[data-ghost-off]').addEventListener('click', () => GhostPicker.choose(game, boardId, 'off', box));
        box.querySelector('[data-ghost-close]').addEventListener('click', close);
        GhostPicker.fill(game, boardId, box);
        return box;
    },

    // The board's top rows, then its ghosts (its best runs and the best on each bike, each with a digit), the best
    // on the player's bike (the default), the player's own best on it, and the name entry when the time may be sent
    async fill(game, boardId, box) {
        const own = box.querySelector('.ghost-own');
        const bike = typeof game.ghostBike === 'function' ? game.ghostBike() : '';
        const best = await GhostStore.get(GhostStore.key(boardId, bike));
        own.replaceChildren();
        const pick = GhostPick.get(boardId);
        const both = GhostPicker.button('<u>R</u>ECORD + YOUR BEST', 'KeyR', pick === 'record-own');
        both.dataset.ghostRecordOwn = '';
        both.addEventListener('click', () => GhostPicker.choose(game, boardId, 'record-own', box));
        own.appendChild(both);
        const record = GhostPicker.button('<u>L</u>EG RECORD', 'KeyL', pick === 'record');
        record.dataset.ghostRecord = '';
        record.addEventListener('click', () => GhostPicker.choose(game, boardId, 'record', box));
        own.appendChild(record);
        const onBike = GhostPicker.button('BEST ON YOUR <u>B</u>IKE', 'KeyB', pick === 'bike');
        onBike.dataset.ghostBike = '';
        onBike.addEventListener('click', () => GhostPicker.choose(game, boardId, 'bike', box));
        own.appendChild(onBike);
        if (best) {
            const button = GhostPicker.button(`<u>Y</u>OUR BEST ${RaceTiming.formatTime(best.timeMs)}`, 'KeyY', pick === 'own');
            button.dataset.ghostOwn = '';
            button.addEventListener('click', () => GhostPicker.choose(game, boardId, 'own', box));
            own.appendChild(button);
        }
        const session = game.worldSession;
        if (session && !session.unsupported && (session.isActive() || session.starting) && session.pendingFinish !== null && typeof game.showLeaderboardEntryUI === 'function') {
            const send = GhostPicker.button('S<u>E</u>ND MY TIME', 'KeyE', false);
            send.dataset.ghostSend = '';
            send.addEventListener('click', () => game.showLeaderboardEntryUI(() => {
                if (Modals.isOpen(box)) GhostPicker.fill(game, boardId, box);
            }));
            own.appendChild(send);
        } else if (session && session.noAccount) {
            // The run could not start for want of a game account: say why, the time stays on this device
            const note = document.createElement('p');
            note.className = 'ghost-note';
            note.dataset.ghostNoAccount = '';
            note.textContent = `Your time is kept on this device. The online board needs a game account, and ${session.noAccount}.`;
            own.appendChild(note);
        }
        if (Modals.top() && Modals.top().element === box) Modals.focusInto(Modals.top());
        const board = box.querySelector('[data-ghost-board]');
        const service = game.leaderboardService;
        if (!service) {
            board.textContent = 'The online board is not reachable from this page.';
            return;
        }
        const result = await service.fetchLeaderboard(boardId, 10);
        if (!Modals.isOpen(box)) return;
        if (!result.success) {
            board.textContent = 'The online board is not reachable now.';
            return;
        }
        if (!result.entries.length) {
            board.textContent = 'No times on the board yet.';
            return;
        }
        const name = id => (typeof BIKE_MODELS !== 'undefined' && BIKE_MODELS[id] && BIKE_MODELS[id].name) || id || '';
        const line = (text, className) => {
            const row = document.createElement('div');
            row.className = className;
            const span = document.createElement('span');
            span.textContent = text;
            row.appendChild(span);
            return row;
        };
        const list = document.createElement('div');
        list.className = 'ghost-rows';
        for (const entry of result.entries) {
            const falls = entry.restarts > 0 ? ` ${entry.restarts}R` : '';
            const row = line(`${entry.rank}. ${entry.playerName}`, 'ghost-row');
            // A row sent from a Google account: a small mark after the initials (AccountPanel.mark)
            if (entry.verified === true && typeof AccountPanel !== 'undefined') row.firstChild.appendChild(AccountPanel.mark());
            GhostPicker.face(row, entry.picture);
            row.firstChild.append(`  ${RaceTiming.formatTime(entry.totalTime)}${falls}${entry.bike ? `  ${name(entry.bike)}` : ''}`);
            list.appendChild(row);
        }
        const ghosts = (result.ghosts || []).slice(0, 9);
        if (ghosts.length) list.appendChild(line('Ghosts', 'ghost-head'));
        ghosts.forEach((ghost, k) => {
            const row = line(`${ghost.playerName}`, 'ghost-row');
            if (ghost.verified === true && typeof AccountPanel !== 'undefined') row.firstChild.appendChild(AccountPanel.mark());
            GhostPicker.face(row, (result.entries.find(e => e.entryId === ghost.entryId) || {}).picture);
            row.firstChild.append(`  ${RaceTiming.formatTime(ghost.totalTime)}  ${name(ghost.bike)}${ghost.bike === bike ? ' (your bike)' : ''}`);
            const on = pick && typeof pick === 'object' && pick.entryId === ghost.entryId;
            const button = GhostPicker.button(`GHOST <u>${k + 1}</u>`, `Digit${k + 1}`, on);
            button.dataset.ghostRow = ghost.entryId;
            button.addEventListener('click', () => GhostPicker.choose(game, boardId, { entryId: ghost.entryId, name: String(ghost.playerName), time: ghost.totalTime }, box));
            row.appendChild(button);
            list.appendChild(row);
        });
        board.replaceChildren(list);
    },

    // The rider's picture before a row's text, where they show it
    face(row, picture) {
        const face = picture && typeof Avatar !== 'undefined' ? Avatar.el(picture) : null;
        if (face) row.firstChild.prepend(face);
    },

    button(html, key, on) {
        const button = document.createElement('button');
        button.className = `finish-btn ${on ? 'primary' : 'secondary'}`;
        button.dataset.key = key;
        button.innerHTML = html;
        if (on) button.setAttribute('aria-pressed', 'true');
        return button;
    },

    choose(game, boardId, pick, box) {
        GhostPick.set(boardId, pick);
        Modals.close(box);
    }
};
