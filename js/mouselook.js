// The mouse on a ride: the pointer is taken (no cursor, no screen edge) and its moves turn the view round the bike.
// While the bike moves, the view goes back to the way of the ride once the mouse has been still for a while; while it
// stands, the view stays where it was put. The cursor comes back whenever the ride does not run: a pause, a dialog, the
// stop scene, on foot, the drone, the end of the ride (Game.mouseWanted). Escape gives it back too, and pauses.
class MouseLook {
    static get RULE() {
        return {
            // Radians for each count the mouse gives
            mouseRad: 0.0022,
            // Still this long on a moving bike (s), the view goes back, with this time constant (s)
            stillS: 3, backS: 0.45,
            // A controller's right stick held over turns the view this fast (rad/s); let go, it goes back sooner
            stickYaw: 2.6, stickPitch: 1.5, stickStillS: 1,
            // A bike slower than this (m/s) stands
            standsMps: 0.6,
            // The view up and down (rad), over and under the chase camera's own
            up: 0.7, down: 1.1,
            // The camera goes no lower round the bike than this over the level, and no higher than this (rad): a look
            // further up turns the view alone, or the camera would go into the road
            lowest: 0.05, highest: 1.35,
            // The point it turns about, over the bike's place on the road; how near it comes where something is in the way
            pivotM: 1.3, nearShare: 0.22, clearM: 0.45, stepM: 0.6,
            // How fast it comes in to what is in the way, and goes out again (a second)
            inRate: 14, outRate: 2.5,
            // The browser is asked for the pointer again no sooner than this (ms): Chrome refuses for 1.25 s after Escape
            askMs: 1500,
            // One event further than this (counts) is the browser's own jump as it takes the pointer
            jump: 400
        };
    }

    // `pause()` is called when the rider took the pointer back with Escape; `canvas` takes the pointer
    constructor(doc, win, canvas, pause) {
        this.doc = doc;
        this.win = win;
        this.canvas = canvas;
        this.pause = pause;
        this.yaw = 0;
        this.pitch = 0;
        this.still = 0;
        this.share = 1;
        this.wanted = false;
        this.letGo = false;
        this.askedAt = -Infinity;
        this.off = [];
        const on = (target, type, handler) => { target.addEventListener(type, handler); this.off.push(() => target.removeEventListener(type, handler)); };
        // (a finger on a laptop's screen is no mouse: a taken pointer would keep the on-screen stick from following it)
        this.finger = false;
        for (const type of ['pointerdown', 'pointermove']) on(doc, type, event => { if (event.pointerType) this.finger = event.pointerType === 'touch'; });
        on(doc, 'mousemove', event => this.moved(event));
        on(doc, 'pointerlockchange', () => this.changed());
        on(doc, 'mousedown', () => { if (!this.finger) this.ask(); });
        on(doc, 'keydown', event => { if (event.code !== 'Escape' && !event.repeat) this.ask(); });
    }

    dispose() {
        this.want(false);
        this.off.forEach(remove => remove());
        this.off = [];
    }

    get locked() { return !!this.canvas && this.doc.pointerLockElement === this.canvas; }

    // A mouse is there to take: not on a phone or a tablet
    hasMouse() {
        return !this.finger && !(typeof Hud !== 'undefined' && Hud.isTouch && Hud.isTouch(this.win));
    }

    // Once a frame: whether the ride has the mouse
    want(on) {
        on = on && this.hasMouse();
        if (on !== this.wanted) {
            this.wanted = on;
            this.doc.body.classList.toggle('mouse-look', on);
            if (!on) {
                this.center();
                if (this.locked && this.doc.exitPointerLock) { this.letGo = true; this.doc.exitPointerLock(); }
            }
        }
        // (a browser gives the pointer only soon after a click or a key: the one that started or resumed the ride)
        const active = this.win.navigator && this.win.navigator.userActivation;
        if (on && !this.locked && active && active.isActive) this.ask();
    }

    ask() {
        if (!this.wanted || this.locked || !this.canvas || !this.canvas.requestPointerLock) return;
        const now = Date.now();
        if (now - this.askedAt < MouseLook.RULE.askMs) return;
        this.askedAt = now;
        // (refused: the cursor is hidden all the same and its moves still turn the view; the next key asks again)
        const asked = this.canvas.requestPointerLock();
        if (asked && asked.catch) asked.catch(() => {});
    }

    // Escape in a taken pointer reaches the page as the loss of it, not as a key. A window left (Alt-Tab) loses it too,
    // and does not pause
    changed() {
        if (this.locked) {
            this.letGo = false;
            if (!this.wanted && this.doc.exitPointerLock) { this.letGo = true; this.doc.exitPointerLock(); }
            return;
        }
        const ours = this.letGo;
        this.letGo = false;
        this.askedAt = Date.now();
        if (!ours && this.wanted && this.doc.hasFocus()) this.pause();
    }

    moved(event) {
        if (!this.wanted) return;
        const R = MouseLook.RULE, dx = event.movementX || 0, dy = event.movementY || 0;
        if ((!dx && !dy) || Math.abs(dx) > R.jump || Math.abs(dy) > R.jump) return;
        this.yaw = MouseLook.wrap(this.yaw - dx * R.mouseRad);
        this.pitch = Math.max(-R.down, Math.min(R.up, this.pitch - dy * R.mouseRad));
        this.still = 0;
    }

    // A controller's stick, once a frame: x to the right and y down, -1 to 1
    turn(x, y, dt) {
        if (!x && !y) return;
        const R = MouseLook.RULE;
        this.yaw = MouseLook.wrap(this.yaw - x * R.stickYaw * dt);
        this.pitch = Math.max(-R.down, Math.min(R.up, this.pitch - y * R.stickPitch * dt));
        this.still = R.stillS - R.stickStillS;
    }

    static wrap(a) {
        return a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
    }

    // The view back on the ride at once
    center() {
        this.yaw = this.pitch = this.still = 0;
        this.share = 1;
    }

    // The time gone by: back to the ride once the mouse was still long enough on a moving bike
    step(dt, speed) {
        const R = MouseLook.RULE;
        if (!this.yaw && !this.pitch) { this.still = 0; return; }
        if (Math.abs(speed) < R.standsMps) { this.still = 0; return; }
        this.still += dt;
        if (this.still < R.stillS) return;
        // (in from nothing over the first half second, so the view does not start back with a jerk)
        const ease = Math.min(1, (this.still - R.stillS) / 0.5), keep = Math.exp(-dt * ease / R.backS);
        this.yaw *= keep;
        this.pitch *= keep;
        if (Math.abs(this.yaw) < 0.002 && Math.abs(this.pitch) < 0.002) this.yaw = this.pitch = 0;
    }

    // Turns the chase camera's pose round the bike. `blocked(from, to)`: whether something stands between two points a
    // step apart (null for nowhere)
    place(camera, bike, dt, blocked = null) {
        const R = MouseLook.RULE;
        if (!this.yaw && !this.pitch) { this.share = 1; return false; }
        const t = this.at || (this.at = { pivot: new THREE.Vector3(), out: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), side: new THREE.Vector3(), q: new THREE.Quaternion(), a: new THREE.Vector3(), b: new THREE.Vector3() });
        t.pivot.set(bike.x, bike.y + R.pivotM, bike.z);
        t.out.copy(camera.position).sub(t.pivot);
        const reach = t.out.length();
        if (reach < 0.01) return false;
        t.q.setFromAxisAngle(t.up, this.yaw);
        t.out.applyQuaternion(t.q);
        camera.quaternion.premultiply(t.q);
        // Up or down: the camera goes round the bike as far as the road and the top let it, the view alone the rest
        const rise = Math.asin(Math.max(-1, Math.min(1, t.out.y / reach)));
        const want = rise - this.pitch, goes = Math.max(Math.min(rise, R.lowest), Math.min(Math.max(rise, R.highest), want));
        t.side.set(-t.out.z, 0, t.out.x);
        if (t.side.lengthSq() > 1e-6) {
            t.side.normalize();
            t.out.applyQuaternion(t.q.setFromAxisAngle(t.side, goes - rise));
            camera.quaternion.premultiply(t.q.setFromAxisAngle(t.side, -this.pitch));
        }
        // In front of what stands in the way
        let free = 1;
        if (blocked) {
            const steps = Math.max(1, Math.ceil(reach / R.stepM));
            t.a.copy(t.pivot);
            for (let k = 1; k <= steps; k++) {
                t.b.copy(t.pivot).addScaledVector(t.out, k / steps);
                if (blocked(t.a, t.b)) { free = (k - 1) / steps; break; }
                t.a.copy(t.b);
            }
            free = Math.max(R.nearShare, free);
        }
        this.share += (free - this.share) * (1 - Math.exp(-dt * (free < this.share ? R.inRate : R.outRate)));
        camera.position.copy(t.pivot).addScaledVector(t.out, this.share);
        camera.updateMatrixWorld();
        return true;
    }
}
if (typeof window !== 'undefined') window.MouseLook = MouseLook;
