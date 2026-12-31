// GamepadInput: a game controller for riding and for the game's dialogs.
//
// Riding: the left stick steers (the d-pad too): how far it is over is how fast the bike leans. The right stick looks
// around (MouseLook.turn). Then the right trigger is the throttle and the left the brake, both by
// how far they are pulled; A lifts the wheel, X puts the bike back (C), Y changes the camera (Z), the bumpers throw
// on the hill ride (Q, E), and the menu button pauses. In a dialog the stick or the d-pad moves the focus, A presses,
// B goes back; in the name entry up and down turn the last letter, right adds one, left takes one off.
//
// A Nintendo controller (a pair of Joy-Cons, one held sideways, a Pro Controller) has triggers that are only on or off:
// they open over a moment, so a tap is a little throttle and a hold is all of it. Its face buttons lie where the others'
// do under other letters (B is at the bottom), so the hints name them as they are printed.
//
// The one-shot buttons are sent as the keys they stand for, so each reaches whatever reads that key and the dialog
// stack (js/modals.js) needs no second path. The drone and the free camera read the pad themselves (dataset.pad).
class GamepadInput {
    static get DEADZONE() { return 0.14; }
    // A stick this near its middle has been let go once, and is read from then on (GamepadInput.axes)
    static get CENTRE() { return 0.35; }
    static get TRIGGER_DEADZONE() { return 0.05; }
    static get REPEAT_MS() { return 420; }
    static get REPEAT_NEXT_MS() { return 130; }
    static get LETTERS() { return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'; }
    // The standard mapping's buttons
    static get BUTTON() {
        return Object.freeze({ a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, menu: 9, up: 12, down: 13, left: 14, right: 15 });
    }
    static get RIDE_KEYS() {
        const b = GamepadInput.BUTTON;
        return Object.freeze({ [b.x]: 'KeyC', [b.y]: 'KeyZ', [b.lb]: 'KeyQ', [b.rb]: 'KeyE', [b.menu]: 'Escape' });
    }

    // The buttons on a Joy-Con's rail, past the standard ones as Chrome numbers them: a Joy-Con held sideways has them
    // under the fingers, and its own ZL or ZR out of reach
    static get RAIL() { return Object.freeze({ lt: [18, 20], rt: [19, 21] }); }
    // An on/off trigger goes to `from` at once, to full in riseS more, and back to nothing in fallS
    static get SWITCH_TRIGGER() { return Object.freeze({ from: 0.3, riseS: 0.45, fallS: 0.15 }); }

    // Whether a pad is one of Nintendo's, by the name or the maker's number a browser gives
    static nintendo(pad) {
        return /joy-?con|nintendo|pro controller|057e/i.test((pad && pad.id) || '');
    }

    // An on/off trigger's next value from `value`, `dt` seconds on
    static opened(value, down, dt) {
        const T = GamepadInput.SWITCH_TRIGGER;
        if (!down) return Math.max(0, value - dt / T.fallS);
        return Math.min(1, Math.max(T.from, value + dt * (1 - T.from) / T.riseS));
    }

    constructor(options = {}) {
        this.nav = options.navigator || (typeof navigator !== 'undefined' ? navigator : null);
        this.held = new Set();
        // Buttons down when a dialog opened or closed do nothing until let go: the A that pressed RIDE is no wheelie
        this.stale = new Set();
        this.inDialog = false;
        this.move = { dir: null, next: 0 };
        this.was = { crashed: false, jumping: false };
        this.rumbleUntil = 0;
        this.polledAt = null;
        this.zero();
    }

    zero() {
        this.steer = this.throttle = this.brake = this.wheelie = 0;
        // The right stick (right and down are positive), and whether the steer is the stick's and not the d-pad's
        this.lookX = this.lookY = 0;
        this.byStick = false;
    }

    // -1 (left) to 1 (right) of a stick, with its dead centre taken out and the rest spread over the whole range
    static stick(value) {
        const v = Math.max(-1, Math.min(1, Number(value) || 0)), dead = GamepadInput.DEADZONE;
        const size = Math.abs(v);
        if (size <= dead) return 0;
        return Math.sign(v) * (size - dead) / (1 - dead);
    }

    // The axes of `pad`, a stick's at 0 until it has been seen near its centre. A pair of Joy-Cons that nobody has moved
    // since they connected reports both sticks far out (-0.86, 1, -0.42, 1), and steered the bike and turned the view
    static axes(pad) {
        const key = `${pad.index || 0} ${pad.id || ''}`, seen = GamepadInput.seen;
        let sticks = seen.get(key);
        if (!sticks) seen.set(key, sticks = [false, false]);
        return Array.from(pad.axes, (value, i) => {
            const stick = i >> 1;
            if (stick > 1) return value;
            if (!sticks[stick]) sticks[stick] = Math.hypot(pad.axes[stick * 2] || 0, pad.axes[stick * 2 + 1] || 0) < GamepadInput.CENTRE;
            return sticks[stick] ? value : 0;
        });
    }

    // What the walk, the drone and the free-fly camera read of a pad
    static read(pad) {
        return pad ? { id: pad.id, index: pad.index, mapping: pad.mapping, connected: pad.connected, buttons: pad.buttons, axes: GamepadInput.axes(pad) } : pad;
    }

    static trigger(button) {
        const v = button ? (button.value || (button.pressed ? 1 : 0)) : 0, dead = GamepadInput.TRIGGER_DEADZONE;
        return v <= dead ? 0 : Math.min(1, (v - dead) / (1 - dead));
    }

    // The nearest of `rects` from `from` in a direction, or -1. A step aside costs more than a step along
    static nearest(from, rects, dir) {
        const mid = r => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
        const a = mid(from);
        let best = -1, least = Infinity;
        rects.forEach((rect, i) => {
            const b = mid(rect), dx = b.x - a.x, dy = b.y - a.y;
            const along = dir === 'left' ? -dx : dir === 'right' ? dx : dir === 'up' ? -dy : dy;
            const aside = Math.abs(dir === 'left' || dir === 'right' ? dy : dx);
            if (along <= 2) return;
            const cost = along + 2.5 * aside;
            if (cost < least) { least = cost; best = i; }
        });
        return best;
    }

    // The name after one move of the pad: up and down turn its last letter, right adds one, left takes one off
    static spell(name, dir, max) {
        const letters = GamepadInput.LETTERS;
        if (dir === 'left') return name.slice(0, -1);
        if (dir === 'right') return name.length < max ? `${name}A` : name;
        if (!name) return 'A';
        const at = letters.indexOf(name.slice(-1).toUpperCase());
        const step = dir === 'up' ? 1 : -1;
        const next = at < 0 ? 0 : (at + step + letters.length) % letters.length;
        return name.slice(0, -1) + letters[next];
    }

    pad() {
        if (!this.nav || typeof this.nav.getGamepads !== 'function') return null;
        let pads;
        // (a page whose permissions policy forbids gamepads throws)
        try { pads = this.nav.getGamepads(); } catch (error) { return null; }
        const usable = [...(pads || [])].filter(p => p && p.connected && p.buttons.length >= 8 && p.axes.length >= 2);
        return usable.find(p => p.mapping === 'standard') || usable[0] || null;
    }

    listen() {
        if (typeof window === 'undefined') return this;
        const frame = () => {
            this.frame = null;
            if (!this.pad()) return;
            this.poll();
            this.frame = requestAnimationFrame(frame);
        };
        const start = () => { if (!this.frame) this.frame = requestAnimationFrame(frame); };
        window.addEventListener('gamepadconnected', start);
        window.addEventListener('gamepaddisconnected', (event) => {
            if (event.gamepad) GamepadInput.seen.delete(`${event.gamepad.index || 0} ${event.gamepad.id || ''}`);
            if (this.pad()) return;
            this.release();
            // A controller that dies in a ride pauses it, once, rather than leave the bike to itself
            if (this.used() && !this.dialog()) this.press('Escape');
            this.use(false);
        });
        window.addEventListener('blur', () => this.release());
        const other = event => { if (event.isTrusted) this.use(false); };
        window.addEventListener('keydown', other, true);
        window.addEventListener('pointerdown', other, true);
        if (this.pad()) start();
        return this;
    }

    release() {
        this.zero();
        for (const index of this.held) this.stale.add(index);
        this.move = { dir: null, next: 0 };
    }

    // Whether the pad was the last thing used: the hints then name its buttons, and the focus is always outlined
    use(on) {
        document.body.classList.toggle('pad', on);
        document.body.classList.toggle('pad-nintendo', on && GamepadInput.nintendo(this.pad()));
    }

    used() {
        return document.body.classList.contains('pad');
    }

    dialog() {
        if (typeof Modals === 'undefined') return null;
        Modals.prune();
        const top = Modals.top();
        return top ? top.element : null;
    }

    press(code) {
        const target = document.activeElement && document.activeElement.isConnected ? document.activeElement : document.body;
        for (const type of ['keydown', 'keyup']) target.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
    }

    // Reads the pad: the ride's values, and each button once as it goes down
    poll(now = performance.now()) {
        const pad = this.pad();
        // (a page in the background still reads the pad in some browsers)
        if (!pad || (typeof document.hasFocus === 'function' && !document.hasFocus())) {
            this.zero();
            return this;
        }
        const b = GamepadInput.BUTTON;
        const dt = this.polledAt === null ? 0 : Math.max(0, Math.min(0.1, (now - this.polledAt) / 1000));
        this.polledAt = now;
        const dialog = this.dialog();
        if (!!dialog !== this.inDialog) {
            this.inDialog = !!dialog;
            this.release();
        }
        const fresh = [];
        pad.buttons.forEach((button, index) => {
            const down = index === b.lt || index === b.rt ? GamepadInput.trigger(button) > 0 : button.pressed;
            if (down && !this.held.has(index)) {
                this.held.add(index);
                fresh.push(index);
            } else if (!down) {
                this.held.delete(index);
                this.stale.delete(index);
            }
        });
        const live = index => this.held.has(index) && !this.stale.has(index);
        const axes = GamepadInput.axes(pad), x = GamepadInput.stick(axes[0]), y = GamepadInput.stick(axes[1]);
        // (a pad with no standard mapping may have its triggers on these axes)
        const looks = pad.mapping === 'standard' && pad.axes.length >= 4, lookX = looks ? GamepadInput.stick(axes[2]) : 0, lookY = looks ? GamepadInput.stick(axes[3]) : 0;
        if (fresh.length || x || y || lookX || lookY) this.use(true);

        if (dialog) {
            this.zero();
            if (dialog.dataset.pad === 'own') {
                if (fresh.includes(b.b)) this.press('Escape');
                return this;
            }
            const dir = live(b.up) || y < -0.4 ? 'up' : live(b.down) || y > 0.4 ? 'down' : live(b.left) || x < -0.4 ? 'left' : live(b.right) || x > 0.4 ? 'right' : null;
            if (dir !== this.move.dir) this.move = { dir, next: now + GamepadInput.REPEAT_MS };
            else if (dir && now >= this.move.next) this.move.next = now + GamepadInput.REPEAT_NEXT_MS;
            else if (dir) return this.buttons(fresh, dialog);
            if (dir) this.go(dialog, dir);
            return this.buttons(fresh, dialog);
        }

        // (left is positive to the bike, as the A key is)
        this.steer = live(b.left) ? 1 : live(b.right) ? -1 : x ? -x : 0;
        this.byStick = !!x && !live(b.left) && !live(b.right);
        this.lookX = lookX;
        this.lookY = lookY;
        const pull = index => (live(index) ? GamepadInput.trigger(pad.buttons[index]) : 0);
        if (GamepadInput.nintendo(pad)) {
            const rail = GamepadInput.RAIL;
            this.throttle = GamepadInput.opened(this.throttle, pull(b.rt) > 0 || rail.rt.some(live), dt);
            this.brake = GamepadInput.opened(this.brake, pull(b.lt) > 0 || rail.lt.some(live), dt);
        } else {
            this.throttle = pull(b.rt);
            this.brake = pull(b.lt);
        }
        this.wheelie = live(b.a) ? 1 : 0;
        const keys = GamepadInput.RIDE_KEYS;
        for (const index of fresh) if (keys[index]) this.press(keys[index]);
        return this;
    }

    buttons(fresh, dialog) {
        const b = GamepadInput.BUTTON;
        if (fresh.includes(b.a)) {
            const at = document.activeElement;
            if (this.typing(at)) this.step(dialog, at);
            else if (at && dialog.contains(at) && !at.disabled && at !== dialog) at.click();
        } else if (fresh.includes(b.b) || fresh.includes(b.menu)) {
            this.press('Escape');
        }
        return this;
    }

    typing(el) {
        return !!el && el.tagName === 'INPUT' && /^(text|search|)$/.test(el.type);
    }

    // From the name to the button after it
    step(dialog, from) {
        const items = Modals.focusable(dialog);
        const next = items.slice(items.indexOf(from) + 1).find(el => /submit|primary/.test(el.className));
        if (next) next.focus();
    }

    go(dialog, dir) {
        const at = document.activeElement, inside = at && at !== dialog && dialog.contains(at);
        const say = type => at.dispatchEvent(new Event(type, { bubbles: true }));
        if (inside && this.typing(at)) {
            const name = GamepadInput.spell(at.value, dir, at.maxLength > 0 ? at.maxLength : 5);
            if (name !== at.value) {
                at.value = name;
                say('input');
            }
            return;
        }
        const turn = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
        if (inside && turn && at.tagName === 'INPUT' && at.type === 'range') {
            if (turn > 0) at.stepUp(); else at.stepDown();
            say('input');
            say('change');
            return;
        }
        if (inside && turn && at.tagName === 'SELECT') {
            const next = at.selectedIndex + turn;
            if (next >= 0 && next < at.options.length) {
                at.selectedIndex = next;
                say('change');
            }
            return;
        }
        const items = Modals.focusable(dialog).filter(el => el !== at);
        if (!items.length) return;
        const next = inside ? GamepadInput.nearest(at.getBoundingClientRect(), items.map(el => el.getBoundingClientRect()), dir) : 0;
        if (next < 0) return;
        items[next].focus();
        items[next].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    // What the hands feel of the ride, once a frame: a crash, a landing, rough ground under the wheels
    feel({ crashed = false, jumping = false, rough = 0 } = {}, now = performance.now()) {
        const was = this.was;
        this.was = { crashed, jumping };
        if (!this.used()) return null;
        if (crashed && !was.crashed) return this.rumble(1, 0.8, 380, now);
        if (!jumping && was.jumping && !crashed) return this.rumble(0.7, 0.4, 170, now);
        if (rough > 0.05 && !crashed && now >= this.rumbleUntil) return this.rumble(0.12 * rough, 0.35 * rough, 110, now);
        return null;
    }

    rumble(strong, weak, ms, now) {
        this.rumbleUntil = now + ms;
        const pad = this.pad(), motor = pad && pad.vibrationActuator;
        if (!motor || typeof motor.playEffect !== 'function') return null;
        const effect = { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) };
        // (a pad without this effect, or one let go meanwhile, refuses: the ride goes on without it)
        try {
            const done = motor.playEffect('dual-rumble', effect);
            if (done && done.catch) done.catch(() => {});
        } catch (error) {
            return null;
        }
        return effect;
    }
}

// Which sticks of each pad have been seen near their centre: [left, right] by the pad's place and name
GamepadInput.seen = new Map();

if (typeof window !== 'undefined') window.GamepadInput = GamepadInput;
if (typeof module !== 'undefined' && module.exports) module.exports = { GamepadInput };
