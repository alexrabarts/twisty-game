// Off the bike and on foot, in a world ride. Where the bike stands still, KEY (or the hint's button) gets the rider off,
// and he walks where the land lets him: up to a wall, a house or a slope too steep to climb, and no further from the
// bike than REACH_M. KEY again, anywhere, puts him back on it. A ride's clock runs on under it: a walk costs its time.
//
//   OnFoot         the walk: where the walker is, which way he faces, the pace of his legs. No THREE
//   OnFootBody     the player's own rider taken off the bike and walked by his own rig (Vehicle.rigLimb)
//   OnFootSession  what Game runs while the rider is off: the body, the camera behind it, the bar (a dialog of
//                  js/modals.js, so no key of the ride fires under it) and the prompt
class OnFoot {
    static get KEY() { return 'KeyX'; }
    static get ACT_KEY() { return 'KeyE'; }

    static get WALK() {
        return Object.freeze({
            walkMs: 1.5, runMs: 4.2, easePerS: 7, turnPerS: 9,
            // The body's own half width against a wall; the most he steps up or down over a metre of ground
            radiusM: 0.3, climb: 1.15, drop: 1.5, probeM: 0.5,
            reachM: 250
        });
    }

    static get BINDINGS() {
        return Object.freeze({
            forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
            lookLeft: ['ArrowLeft'], lookRight: ['ArrowRight'], lookUp: ['ArrowUp'], lookDown: ['ArrowDown'],
            run: ['ShiftLeft', 'ShiftRight']
        });
    }

    static reads(code) { return Object.values(OnFoot.BINDINGS).some(codes => codes.includes(code)); }

    // What a set of held keys asks for: {ahead, side (1 to the right), turn (1 to the left), tilt (1 up), run}
    static controlsOf(held) {
        const B = OnFoot.BINDINGS, on = name => (B[name].some(code => held[code]) ? 1 : 0);
        return { ahead: on('forward') - on('back'), side: on('right') - on('left'), turn: on('lookLeft') - on('lookRight'), tilt: on('lookUp') - on('lookDown'), run: !!on('run') };
    }

    static addPad(c, pad) {
        if (!pad || !pad.connected || !pad.axes || pad.axes.length < 2) return c;
        const dead = v => (Math.abs(v) < 0.15 ? 0 : v), clamp = v => Math.max(-1, Math.min(1, v));
        c.side = clamp(c.side + dead(pad.axes[0]));
        c.ahead = clamp(c.ahead - dead(pad.axes[1]));
        if (pad.axes.length >= 4) { c.turn = clamp(c.turn - dead(pad.axes[2])); c.tilt = clamp(c.tilt - dead(pad.axes[3])); }
        const pressed = i => !!(pad.buttons && pad.buttons[i] && pad.buttons[i].pressed);
        c.run = c.run || pressed(7) || pressed(10);
        return c;
    }

    // `at` {x, z, heading}; `world` {ground(x, z, y): the height underfoot or NaN, blocked(from, to, radius): what
    // stands in the way (a label) or null}; `home` where the bike is
    constructor(at, world, home = at) {
        this.world = world;
        this.home = { x: home.x, z: home.z };
        this.x = at.x; this.z = at.z;
        const y = world.ground(at.x, at.z, at.y);
        this.y = Number.isFinite(y) ? y : at.y || 0;
        this.heading = at.heading;
        this.speed = 0;
        this.phase = 0;
        this.stop = null;
    }

    static wrap(a) { return a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI)); }

    // `c` as controlsOf gives, `view` the heading the camera looks along: ahead is away from the camera
    step(dt, c, view) {
        const W = OnFoot.WALK, push = Math.min(1, Math.hypot(c.ahead, c.side));
        const want = push < 0.05 ? 0 : push * (c.run ? W.runMs : W.walkMs);
        this.speed += (want - this.speed) * (1 - Math.exp(-W.easePerS * dt));
        if (want === 0 && this.speed < 0.03) this.speed = 0;
        if (want > 0) {
            const to = view + Math.atan2(-c.side, c.ahead);
            this.heading = OnFoot.wrap(this.heading + OnFoot.wrap(to - this.heading) * (1 - Math.exp(-W.turnPerS * dt)));
        }
        this.stop = null;
        const d = this.speed * dt;
        if (d > 0) {
            const dx = Math.sin(this.heading) * d, dz = Math.cos(this.heading) * d;
            // (along a wall he goes on by the part of the step that is free)
            if (!this.tryStep(dx, dz) && !this.tryStep(dx, 0) && !this.tryStep(0, dz)) this.speed = 0;
        }
        const y = this.world.ground(this.x, this.z, this.y);
        if (Number.isFinite(y)) this.y += (y - this.y) * (1 - Math.exp(-14 * dt));
        this.phase = (this.phase + OnFoot.turnsPerS(this.speed) * dt) % 1;
    }

    tryStep(dx, dz) {
        const W = OnFoot.WALK, d = Math.hypot(dx, dz);
        if (d < 1e-6) return false;
        const x = this.x + dx, z = this.z + dz, ux = dx / d, uz = dz / d;
        const far = Math.hypot(x - this.home.x, z - this.home.z);
        if (far > W.reachM && far > Math.hypot(this.x - this.home.x, this.z - this.home.z)) { this.stop = 'far'; return false; }
        const y0 = this.world.ground(this.x, this.z, this.y), y1 = this.world.ground(this.x + ux * W.probeM, this.z + uz * W.probeM, this.y);
        if (!Number.isFinite(y1)) { this.stop = 'land'; return false; }
        if (y1 - y0 > W.climb * W.probeM || y0 - y1 > W.drop * W.probeM) { this.stop = 'steep'; return false; }
        const hit = this.world.blocked({ x: this.x, y: this.y, z: this.z }, { x, y: this.y, z }, W.radiusM);
        // (he who already stands in it, where the bike was left close to a wall, walks out of it)
        if (hit && !this.world.blocked({ x: this.x, y: this.y, z: this.z }, { x: this.x, y: this.y, z: this.z }, W.radiusM)) { this.stop = hit; return false; }
        this.x = x; this.z = z;
        return true;
    }

    // Half the length of a stride at `speed`, and the strides (left and right) a second that keep the foot on the ground
    static stride(speed) { return speed <= 0 ? 0 : Math.min(0.52, 0.1 + 0.17 * speed); }
    static turnsPerS(speed) { return speed <= 0 ? 0 : speed / (4 * OnFoot.stride(speed)); }

    // Where a foot is in its stride at `u` (0 to 1) of it: {ahead, up}, on the ground for its first half
    static foot(u, stride, lift) {
        if (u < 0.5) return { ahead: stride * (1 - 4 * u), up: 0 };
        const v = (u - 0.5) * 2, k = v * v * (3 - 2 * v);
        return { ahead: stride * (2 * k - 1), up: lift * Math.sin(Math.PI * v) };
    }
}

// The player's rider, off the bike: its group taken from the bike's into one of its own on the ground, upright, its
// limbs placed by the walk
class OnFootBody {
    constructor(scene, bike) {
        this.scene = scene;
        this.bike = bike;
        const rider = this.rider = bike.rider;
        this.kept = { parent: rider.parent, position: rider.position.clone(), quaternion: rider.quaternion.clone(), scale: rider.scale.clone() };
        const scale = rider.parent.getWorldScale(new THREE.Vector3());
        this.group = new THREE.Group();
        this.group.name = 'on-foot';
        scene.add(this.group);
        this.group.add(rider);
        rider.scale.multiply(scale);
        const lean = (bike.riderSpec && bike.riderSpec.torsoLean) || 0;
        this.upright = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lean, 0, 0));
        this.into = this.upright.clone().invert();
        rider.quaternion.copy(this.upright);
        this.kept.visor = StopScene.openHelmet(bike);
        this.v = new THREE.Vector3();
        this.turn = new THREE.Quaternion();
        this.axis = new THREE.Vector3(1, 0, 0);
        this.targets = { legs: { '-1': new THREE.Vector3(), 1: new THREE.Vector3() }, arms: { '-1': new THREE.Vector3(), 1: new THREE.Vector3() } };
    }

    // Body axes (x across, y up, z ahead) into the rider's own, from the joint `root`
    from(root, x, y, z, out) { return out.set(x, y, z).applyQuaternion(this.into).add(root); }

    update(walker) {
        const { bike, rider } = this, speed = walker.speed, stride = OnFoot.stride(speed), run = Math.max(0, Math.min(1, (speed - 1.8) / 2));
        let low = Infinity;
        for (const side of [-1, 1]) {
            const leg = bike.legs[side], arm = bike.arms[side], u = (walker.phase + (side > 0 ? 0.5 : 0)) % 1;
            const foot = speed > 0 ? OnFoot.foot(u, stride, 0.1 + 0.16 * run) : { ahead: side * 0.03, up: 0 };
            // (at a run the hips stay up and the feet leave the ground at the ends of the stride)
            const long = leg.reach * 0.985, high = Math.sqrt(Math.max(0.01, long * long - (stride * (1 - 0.45 * run)) ** 2));
            foot.up = Math.max(foot.up, high - Math.sqrt(Math.max(0.01, long * long - foot.ahead * foot.ahead)));
            // (the heel lands first and the toe leaves last)
            const tip = speed > 0 ? (u < 0.5 ? -0.32 * (1 - 4 * u) * (1 - 2 * u) + 0.35 * Math.max(0, 4 * u - 1.2) : 0.6 * (1 - 2 * (u - 0.5)) - 0.3 * (u - 0.5) * 2) * Math.min(1, stride / 0.35) : 0;
            this.turn.setFromAxisAngle(this.axis, tip).premultiply(this.into);
            const at = this.from(leg.root, side * 0.035, -(high - foot.up), foot.ahead, this.targets.legs[side]);
            leg.place(at, this.turn.clone());
            low = Math.min(low, this.v.copy(leg.root).applyQuaternion(this.upright).y - high - leg.drop);
            // (each arm against its own side's leg, bent more on the run)
            const swing = speed > 0 ? -Math.cos(2 * Math.PI * u) * (0.2 + 0.32 * run) * Math.min(1, stride / 0.35) : 0;
            arm.place(this.from(arm.root, side * (0.12 + 0.05 * run) * arm.reach, -(0.93 - 0.36 * run) * arm.reach * Math.cos(swing), arm.reach * (0.08 + 0.3 * run + Math.sin(swing) * 0.9), this.targets.arms[side]), null);
        }
        // A standing boot on the ground, the hips over the walker's place
        const s = rider.scale.y;
        this.v.copy(bike.legs[-1].root).add(bike.legs[1].root).multiplyScalar(0.5).applyQuaternion(this.upright);
        rider.position.set(-this.v.x * s, -low * s - 0.015, -this.v.z * s);
        this.group.position.set(walker.x, walker.y, walker.z);
        this.group.rotation.set(0.05 * Math.min(1, speed) + 0.1 * run, walker.heading, 0, 'YXZ');
    }

    close() {
        const { bike, rider, kept } = this;
        kept.parent.add(rider);
        rider.position.copy(kept.position);
        rider.quaternion.copy(kept.quaternion);
        rider.scale.copy(kept.scale);
        StopScene.shutHelmet(bike, kept.visor);
        for (const side of [-1, 1]) { bike.legs[side].rest(); bike.arms[side].rest(); }
        this.scene.remove(this.group);
    }
}

class OnFootSession {
    static get VIEW() { return Object.freeze({ fov: 58, backM: 3.6, insideM: 2.7, sideM: 0.5, headM: 1.6, blendS: 0.7, turnRad: 2.4, tiltRad: 1.3, tiltMin: -0.5, tiltMax: 1.1, dragRad: 0.0052, radiusM: 0.25, clearM: 0.35 }); }

    constructor(game) {
        const v = this.vehicle = game.vehicle, env = this.env = game.environment, cam = game.camera;
        this.game = game;
        this.held = {};
        this.stick = null;
        this.time = 0;
        const c = Math.cos(v.yawAngle), s = Math.sin(v.yawAngle), side = StopScene.STAND_SIDE_M + 0.1;
        const world = { ground: (x, z) => this.ground(x, z), blocked: (a, b, r) => this.blocked(a, b, r) };
        this.walker = new OnFoot({ x: v.position.x + c * side, y: v.position.y, z: v.position.z - s * side, heading: v.yawAngle }, world, v.position);
        this.body = new OnFootBody(game.scene, v);
        this.streamAt = new THREE.Vector3(this.walker.x, this.walker.y, this.walker.z);
        this.near = null;
        // The bunker under the chalet (js/world/bunker.js): its doors out here, and itself while he is in it
        this.doors = typeof Bunker !== 'undefined' ? Bunker.doorsOf((env.config && env.config.id) || '') : [];
        this.place = null;
        // The camera: which way it looks (yaw, a heading), its tilt, eased from the ride's own as he gets off
        this.yaw = v.yawAngle;
        this.tilt = 0.18;
        const ahead = new THREE.Vector3(0, 0, -10).applyQuaternion(cam.quaternion).add(cam.position);
        this.saved = { fov: cam.fov };
        this.from = { x: cam.position.x, y: cam.position.y, z: cam.position.z, tx: ahead.x, ty: ahead.y, tz: ahead.z, fov: cam.fov };
        this.t = 0;
        this.now = {};
        this.back = OnFootSession.VIEW.backM;
        this.done = false;
        this.buildDom();
    }

    // What he stands on: a stop's paving, else the ground the bike rides
    ground(x, z) {
        if (this.place) return this.place.ground(x, z);
        const area = (this.env.stopAreas || []).find(a => a.edgeDistance(x, z) < 0.6);
        if (area) return area.heightAt(x, z) + StopArea.UP_M;
        return this.env.ground.groundY(x, z, null);
    }

    blocked(a, b, r) {
        if (this.place) return this.place.blocked(a, b, r);
        const env = this.env, scenery = env.scenery, v = this.vehicle;
        // His own bike, as a box along it
        const dx = b.x - v.position.x, dz = b.z - v.position.z, c = Math.cos(v.yawAngle), s = Math.sin(v.yawAngle);
        if (Math.abs(dx * c - dz * s) < 0.3 + r && Math.abs(dx * s + dz * c) < 1.05 + r) return 'the bike';
        if (scenery) {
            const house = (scenery.houseAt && scenery.houseAt(b.x, b.z, r)) || (scenery.edgeAt && scenery.edgeAt(b.x, b.z, r, b.y));
            if (house) return house.label || 'a house';
        }
        const sight = this.game.sights && this.game.sights.at(b.x, b.z, r);
        if (sight) return sight.label;
        const faces = env.cameraFaces ? env.cameraFaces(b.x, b.z, 20) : null;
        if (faces && faces.count && OnFootSession.face(faces, a, b, r)) return 'a wall';
        // (a trunk, not the crown the drone keeps out of)
        if (typeof DroneWorld !== 'undefined') for (const t of DroneWorld.trees(env, b)) if (Math.hypot(t.x - b.x, t.z - b.z) < 0.35 + r) return 'a tree';
        return null;
    }

    // Whether the move from a to b comes within `r` of a face that is higher than a step and starts under his head
    static face(faces, a, b, r) {
        const d = faces.data, N = WorldCamera.FACE;
        for (let i = 0; i < faces.count * N; i += N) {
            const ex = d[i + 2] - d[i], ez = d[i + 3] - d[i + 1], length = Math.hypot(ex, ez);
            if (length < 1e-6) continue;
            const outA = ((a.x - d[i]) * ez - (a.z - d[i + 1]) * ex) / length, outB = ((b.x - d[i]) * ez - (b.z - d[i + 1]) * ex) / length;
            if (Math.abs(outB) > r && Math.sign(outA) === Math.sign(outB)) continue;
            // (away from a face he may always go)
            if (Math.sign(outA) === Math.sign(outB) && Math.abs(outB) >= Math.abs(outA)) continue;
            const along = ((b.x - d[i]) * ex + (b.z - d[i + 1]) * ez) / (length * length);
            if (along < 0 || along > 1) continue;
            const top = d[i + 4] + (d[i + 5] - d[i + 4]) * along, foot = d[i + 6] + (d[i + 7] - d[i + 6]) * along;
            if (top > b.y + 0.45 && foot < b.y + 1.7) return true;
        }
        return false;
    }

    buildDom() {
        const doc = document, off = this.off = [];
        const on = (target, type, handler, options) => { target.addEventListener(type, handler, options); off.push(() => target.removeEventListener(type, handler, options)); };
        on(window, 'keyup', (event) => { delete this.held[event.code]; }, true);
        on(window, 'blur', () => { for (const code of Object.keys(this.held)) delete this.held[code]; });
        const button = (text, key, act, primary) => {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = primary ? 'btn btn-primary' : 'btn';
            if (key) b.dataset.key = key;
            b.textContent = text;
            b.addEventListener('click', (event) => { event.stopPropagation(); act(); });
            return b;
        };
        const bar = this.bar = doc.createElement('div');
        bar.id = 'foot-bar';
        bar.className = 'drone-bar foot-bar panel';
        bar.setAttribute('aria-label', 'On foot');
        bar.tabIndex = -1;
        bar.dataset.pad = 'own';
        const help = doc.createElement('p');
        help.className = 'drone-help';
        help.textContent = 'WASD walk · Shift run · drag or arrows to look';
        this.actButton = button('', OnFoot.ACT_KEY, () => this.act(), true);
        this.actButton.hidden = true;
        bar.append(help, this.actButton, button('Back to the bike (X)', OnFoot.KEY, () => { this.done = true; }));
        // Under the bar the whole picture takes the finger or the mouse: the left half of a touch screen walks, the rest
        // of it, and a mouse anywhere, turns the view
        const pad = this.pad = doc.createElement('div');
        pad.className = 'foot-pad';
        const thumb = new ThumbStick(doc);
        pad.appendChild(thumb.element);
        const fingers = new Map();
        on(pad, 'pointerdown', (event) => {
            event.preventDefault();
            pad.setPointerCapture(event.pointerId);
            const walk = event.pointerType === 'touch' && event.clientX < window.innerWidth / 2;
            fingers.set(event.pointerId, { x: event.clientX, y: event.clientY, walk });
            if (walk) { thumb.land(event.clientX, event.clientY); this.stick = thumb; }
        });
        on(pad, 'pointermove', (event) => {
            const f = fingers.get(event.pointerId);
            if (!f) return;
            const dx = event.clientX - f.x, dy = event.clientY - f.y;
            if (f.walk) thumb.to(event.clientX, event.clientY);
            else { this.look(-dx * OnFootSession.VIEW.dragRad, dy * OnFootSession.VIEW.dragRad); f.x = event.clientX; f.y = event.clientY; }
        });
        const up = (event) => { const f = fingers.get(event.pointerId); fingers.delete(event.pointerId); if (f && f.walk) { this.stick = null; thumb.lift(); } };
        on(pad, 'pointerup', up);
        on(pad, 'pointercancel', up);
        doc.body.appendChild(pad);
        doc.body.classList.add('on-foot');
        Modals.open(bar, {
            cancel: () => { this.done = true; },
            focus: bar,
            onKey: (event) => {
                if (!OnFoot.reads(event.code)) return false;
                this.held[event.code] = true;
                return true;
            }
        });
    }

    look(turn, tilt) {
        const V = OnFootSession.VIEW;
        this.yaw = OnFoot.wrap(this.yaw + turn);
        this.tilt = Math.max(V.tiltMin, Math.min(V.tiltMax, this.tilt + tilt));
    }

    // What E does here
    act() {
        if (this.fade || !this.offer) return;
        if (this.offer.door) this.goIn(this.offer.door);
        else if (this.offer.act === 'out') this.goOut(this.offer.id);
        else if (this.place) {
            const seen = this.place.act(this.offer);
            if (seen) this.showWords(seen);
            this.offer = null;
        }
    }

    // Through a door: the picture goes dark, `change` runs, and it comes back
    static get FADE_S() { return 0.45; }
    through(change) {
        const dark = document.createElement('div');
        dark.className = 'foot-dark';
        document.body.appendChild(dark);
        this.fade = { dark, t: 0, change, done: false };
    }

    stepFade(dt) {
        const f = this.fade, S = OnFootSession.FADE_S;
        f.t += dt;
        f.dark.style.opacity = String(f.done ? Math.max(0, 1 - f.t / S) : Math.min(1, f.t / S));
        if (!f.done && f.t >= S) {
            if (f.change() === false) return;
            f.done = true;
            f.t = 0;
        } else if (f.done && f.t >= S) { f.dark.remove(); this.fade = null; }
    }

    goIn(door) {
        if (!this.bunker && !this.loading) {
            this.loading = Bunker.load().then(b => {
                b.store = OnFootSession.store();
                b.kept = Bunker.read(b.store);
                b.onSound = kind => { const s = this.game.soundManager; if (s && s.playBunker) s.playBunker(kind); };
                this.bunker = b;
            }).catch(error => { console.error('On foot: the bunker did not load', error); this.failed = true; });
        }
        this.through(() => {
            // (dark until its rooms are here)
            if (this.failed) { this.failed = false; this.loading = null; showCallout('The door is stuck', 'warn', Game.CALLOUT_MS.restart); return true; }
            if (!this.bunker) return false;
            this.outside = { ...this.walkerPlace(), door };
            this.moveTo(this.bunker, this.bunker.enter(door.id));
            return true;
        });
    }

    goOut(id) {
        this.through(() => {
            const door = this.doors.find(d => d.id === id) || this.outside.door;
            const at = { x: door.x, z: door.z, heading: door.heading + Math.PI };
            this.moveTo(null, at);
            return true;
        });
    }

    walkerPlace() { const w = this.walker; return { x: w.x, y: w.y, z: w.z, heading: w.heading }; }

    moveTo(place, at) {
        const w = this.walker;
        this.place = place;
        (place ? place.scene : this.game.scene).add(this.body.group);
        w.x = at.x; w.z = at.z; w.heading = at.heading; w.speed = 0;
        const y = this.ground(at.x, at.z);
        w.y = Number.isFinite(y) ? y : at.y || w.y;
        w.home = place ? { x: at.x, z: at.z } : { x: this.vehicle.position.x, z: this.vehicle.position.z };
        this.yaw = OnFoot.wrap(at.heading);
        this.tilt = 0.12;
        this.back = 1;
        this.t = 1;
        this.offer = null;
    }

    // A thing looked at: its words over the bar until he walks on
    showWords({ title, text }) {
        if (this.words) this.words.remove();
        const box = this.words = document.createElement('div');
        box.className = 'foot-words panel';
        box.setAttribute('role', 'status');
        const head = document.createElement('strong'), body = document.createElement('span'), code = document.createElement('small');
        head.textContent = title;
        body.textContent = text;
        code.textContent = this.place ? `Numbers: ${this.place.code().join(' ')}` : '';
        box.append(head, body, code);
        document.body.appendChild(box);
        this.wordsFrom = { x: this.walker.x, z: this.walker.z };
    }

    // The scene to draw: the bunker's while he is in it (Game asks)
    draw(graphics, camera) {
        if (!this.place) return false;
        this.place.draw(graphics, camera);
        return true;
    }

    // The view behind him: over his shoulder, drawn in where a wall or the land is between
    view(out) {
        const V = OnFootSession.VIEW, w = this.walker, cp = Math.cos(this.tilt), sp = Math.sin(this.tilt), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
        // (his right is (-cos, sin))
        const hx = w.x - cos * V.sideM, hz = w.z + sin * V.sideM, hy = w.y + V.headM;
        const reach = this.place ? V.insideM : V.backM;
        let back = 0.6;
        const last = { x: w.x, y: hy, z: w.z };
        for (let d = 0.6; d <= reach + 1e-6; d += 0.25) {
            const at = { x: hx - sin * cp * d, y: hy + sp * d, z: hz - cos * cp * d }, floor = this.ground(at.x, at.z);
            if (Number.isFinite(floor) && at.y < floor + V.clearM) { if (d < 1.6) at.y = floor + V.clearM; else break; }
            if (this.cameraBlocked(last, at)) break;
            Object.assign(last, at);
            back = d;
        }
        // (drawn in at once, let out slowly)
        this.back = back < this.back ? back : this.back + (back - this.back) * 0.08;
        out.x = hx - sin * cp * this.back; out.y = hy + sp * this.back; out.z = hz - cos * cp * this.back;
        const floor = this.ground(out.x, out.z);
        if (Number.isFinite(floor)) out.y = Math.max(out.y, floor + V.clearM);
        if (this.place) { const top = this.place.ceiling(out.x, out.z); if (Number.isFinite(top)) out.y = Math.min(out.y, top - 0.22); }
        out.tx = hx + sin * 4; out.ty = hy - Math.tan(this.tilt) * 4; out.tz = hz + cos * 4;
        out.fov = V.fov;
        return out;
    }

    cameraBlocked(a, b) {
        if (this.place) return !!this.place.blocked(a, b, 0.14, false);
        const faces = this.env.cameraFaces ? this.env.cameraFaces(b.x, b.z, 20) : null;
        if (!faces || !faces.count) return false;
        const low = { x: a.x, y: a.y - 0.6, z: a.z }, to = { x: b.x, y: b.y - 0.6, z: b.z };
        return OnFootSession.face(faces, low, to, OnFootSession.VIEW.radiusM);
    }

    // One frame. False once he is back at the bike
    frame(dt) {
        const V = OnFootSession.VIEW, w = this.walker, cam = this.game.camera;
        this.time += dt;
        const c = OnFoot.controlsOf(this.held);
        const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? [...navigator.getGamepads()] : [], pad = pads.find(p => p && p.connected);
        if (pad) {
            OnFoot.addPad(c, pad);
            const on = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
            if (on(0) && !this.padAct) this.act();
            if (on(1)) this.done = true;
            this.padAct = on(0);
        }
        if (this.stick) { c.side += this.stick.x; c.ahead -= this.stick.y; c.run = c.run || Math.hypot(this.stick.x, this.stick.y) > 0.98; }
        this.look(c.turn * V.turnRad * dt, -c.tilt * V.tiltRad * dt);
        if (!this.fade) w.step(Math.min(dt, 0.1), c, this.yaw);
        if (this.fade) this.stepFade(dt);
        if (this.place) this.place.step(dt, w.x, w.z);
        this.body.update(w);
        if (this.words && Math.hypot(w.x - this.wordsFrom.x, w.z - this.wordsFrom.z) > 0.9) { this.words.remove(); this.words = null; }
        const to = this.view(this.to || (this.to = {}));
        if (this.t < 1) {
            this.t = Math.min(1, this.t + dt / V.blendS);
            Drone.blend(this.from, to, this.t, this.now);
        } else Object.assign(this.now, to);
        cam.position.set(this.now.x, this.now.y, this.now.z);
        cam.up.set(0, 1, 0);
        cam.lookAt(this.now.tx, this.now.ty, this.now.tz);
        if (Math.abs(cam.fov - this.now.fov) > 1e-3) { cam.fov = this.now.fov; cam.updateProjectionMatrix(); }
        cam.updateMatrixWorld();
        // (the world goes on round the door he went in by)
        const out = this.place ? this.outside : w;
        this.streamAt.set(out.x, out.y, out.z);
        this.near = this.env.route.project(out.x, out.z, this.near, this.near || {});
        this.prompt();
        return !this.done;
    }

    prompt() {
        const w = this.walker;
        let offer = null;
        if (!this.fade) {
            if (this.place) offer = this.place.offer(w.x, w.z);
            else {
                const door = this.doors.find(d => Math.hypot(d.x - w.x, d.z - w.z) < d.reachM);
                if (door) offer = { text: door.id === 'house' ? 'Try the door (E)' : 'Go in (E)', door };
            }
        }
        const text = offer ? offer.text : '';
        this.offer = offer;
        if (text === this.said) return;
        this.said = text;
        this.actButton.hidden = !offer;
        this.actButton.textContent = text;
    }

    streamS() { return this.near && this.near.index >= 0 ? this.near.s : this.vehicle.routeS || 0; }

    close() {
        this.off.forEach(remove => remove());
        Modals.close(this.bar);
        this.pad.remove();
        if (this.words) this.words.remove();
        if (this.fade) this.fade.dark.remove();
        document.body.classList.remove('on-foot');
        this.body.close();
        return { ...this.now };
    }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { OnFoot, OnFootBody, OnFootSession };
