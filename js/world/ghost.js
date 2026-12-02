// The ghost of a world ride: the player's own best run of a leg, or a run off the leg's online board, ridden again
// beside the player as a see-through bike and rider (GhostRider). Its trace is GhostTrace's (js/world/ghosttrace.js):
// the drawn bike's pose every 100 ms of the ride clock.
//
//   GhostStore   the player's best trace of each board and bike, in this browser's IndexedDB (bounded by the boards
//                and bikes: one each). A page without it rides on. The server keeps no ghost per player
//   GhostPick    which ghost the player chose for a board (localStorage `twistyGhostPick`): the board's fastest on
//                the player's bike (the default), the own best on it, off, or a board row's
//   GhostRider   the ghost in the scene: one far-level bike and the light rider (BikeModels.crew), see-through, with
//                a label of its name and time; drawn only within VIEW_M of the player, never in the traffic, so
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

    // 'bike' (the default: the board's fastest on the player's bike), 'own', 'off', or {entryId, name, time} of a row
    get(boardId) {
        const pick = GhostPick.all()[boardId];
        return pick === undefined ? 'bike' : pick;
    },

    set(boardId, pick) {
        try {
            localStorage.setItem(GhostPick.KEY, JSON.stringify({ ...GhostPick.all(), [boardId]: pick }));
        } catch (error) {
            console.warn('Ghosts: the choice of ghost is not kept', error);
        }
    }
};

class GhostRider {
    // Metres from the player within which the ghost is drawn
    static get VIEW_M() { return 400; }

    // How see-through the ghost is, and its tint
    static get LOOK() { return Object.freeze({ opacity: 0.38, tint: 0x9fd4ff, tintShare: 0.45 }); }

    // `trace` (GhostTrace), `label` the text over it (a name and a time)
    constructor(scene, trace, { label = '', character = null } = {}) {
        this.scene = scene;
        this.trace = trace;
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
            GhostRider.seeThrough(this.body);
            // (the light rider's limbs: the pick-up after a crash poses them as the player's are posed)
            this.rig = Vehicle.pickupRig(stub);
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
        const material = new THREE.MeshStandardMaterial({ color: GhostRider.LOOK.tint });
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
        GhostRider.seeThrough(this.body);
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
    static seeThrough(root) {
        const look = GhostRider.LOOK;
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

    // The label: a name and a time on a small card over the rider
    addLabel(text) {
        if (typeof document === 'undefined' || !document.createElement) return;
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 64;
        const g = canvas.getContext && canvas.getContext('2d');
        if (!g) return;
        g.fillStyle = 'rgba(10, 24, 40, 0.6)';
        g.fillRect(0, 8, 256, 48);
        g.font = 'bold 28px system-ui, sans-serif';
        g.fillStyle = '#d8eeff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, 128, 33);
        const texture = new THREE.CanvasTexture(canvas);
        if (THREE.SRGBColorSpace) texture.colorSpace = THREE.SRGBColorSpace;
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
        const place = this.pickupPlace || (this.pickupPlace = { x: 0, y: 0, z: 0, heading: 0 });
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
        const shown = !!p && ms <= trace.endMs + 1500 && (!near || Math.hypot(p.x - near.x, p.y - near.y, p.z - near.z) <= GhostRider.VIEW_M);
        this.group.visible = shown;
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
        // (the label stays upright: a sprite faces the camera whatever its parent's turn)
        if (this.wheels) {
            const turn = (p.speed || 0) * ((raceMs - (this.lastRaceMs || raceMs)) / 1000) / 0.31;
            for (const wheel of this.wheels) if (wheel) wheel.rotateX(turn);
        }
        this.lastRaceMs = raceMs;
        return true;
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

    // The callout text of a gap: "Ghost +1.23 s"
    static gapText(ms) {
        const s = Math.abs(ms) / 1000;
        return `Ghost ${ms > 0 ? '+' : ms < 0 ? '-' : '±'}${s.toFixed(2)} s`;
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
                <div class="ghost-note">${name ? `${name}. ` : ''}The ghost you pick rides with you from the next start of this leg.</div>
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
            row.firstChild.append(`  ${RaceTiming.formatTime(entry.totalTime)}${falls}${entry.bike ? `  ${name(entry.bike)}` : ''}`);
            list.appendChild(row);
        }
        const ghosts = (result.ghosts || []).slice(0, 9);
        if (ghosts.length) list.appendChild(line('Ghosts', 'ghost-head'));
        ghosts.forEach((ghost, k) => {
            const row = line(`${ghost.playerName}`, 'ghost-row');
            if (ghost.verified === true && typeof AccountPanel !== 'undefined') row.firstChild.appendChild(AccountPanel.mark());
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
        const text = pick === 'off' ? 'No ghost from the next start' : pick === 'own' ? 'Your best rides with you from the next start' : pick === 'bike' ? 'The best on your bike rides with you from the next start' : `${pick.name}'s ghost rides with you from the next start`;
        if (typeof showCallout === 'function') showCallout(text, 'info', 2200);
    }
};
