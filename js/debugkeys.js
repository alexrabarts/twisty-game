// The key list of debug mode: a small panel on the left edge, under the debug tags, that shows the keys of what is on
// the screen now: a world ride, the free-fly camera, or the drone. Game builds it only in
// debug mode (Game.startDebugKeys); outside it this class is never constructed.
//
// It collapses to a one-line tab ("Keys · /") in the same corner and expands to the whole list: / or a click (a tap) on
// the tab or the list's header toggles it. It is not a dialog (js/modals.js): it takes no focus and no key but its own
// toggle, its click reaches nothing under it, and it changes what no other key does. ROWS is the one table it draws. A row's codes come from the constant the handler reads where there
// is one (FreeFly.BINDINGS, Drone.BINDINGS, TuningPanel.KEY, ...); a row of codes written out names the file that
// handles them (`at`), and tests/unit/debug-keys.test.js holds each of those codes to that file.
class DebugKeys {
    static get TOGGLE() { return 'Slash'; }

    // The stored choice (localStorage): '0' collapsed, anything else expanded, so the first visit shows the whole list
    static get STORE() { return 'twistyDebugKeys'; }

    // How often the panel looks at the game's state (ms)
    static get POLL_MS() { return 250; }

    static get TITLES() {
        return Object.freeze({ ride: 'Ride', drive: 'Car', fly: 'Free fly', drone: 'Drone' });
    }

    // Each list's rows: codes (an array, or `refs => array` read from the handler's constant), what it does, `also` a
    // way in that is not a key, `at` the file that handles written-out codes, `only` the contexts a row is shown in
    static get ROWS() {
        const bind = (from, ...names) => refs => names.flatMap(name => refs[from].BINDINGS[name]);
        const toggle = { codes: () => [DebugKeys.TOGGLE], text: 'collapse this list' };
        const ride = [
            { codes: ['KeyW', 'ArrowUp'], text: 'throttle', at: 'js/input.js' },
            { codes: ['KeyS', 'ArrowDown'], text: 'brake', at: 'js/input.js' },
            { codes: ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'], text: 'steer', at: 'js/input.js' },
            { codes: ['Space', 'ShiftLeft', 'ShiftRight'], text: 'wheelie (trail bicycle: hold Shift to squat, let go to hop)', at: 'js/input.js' },
            { codes: ['KeyZ'], text: 'camera: near / far (the mouse looks round)', at: 'js/input.js' },
            { codes: refs => [refs.RiderModes.STEP_KEY], text: 'rider mode (bike stopped)' },
            { codes: ['KeyC'], text: 'restart in place', at: 'js/input.js' },
            { codes: ['KeyP', 'Escape'], text: 'pause', at: 'js/input.js' },
            { codes: ['KeyM'], text: 'sound on / off', at: 'js/input.js' },
            { codes: ['KeyN'], text: 'next checkpoint (skip)', at: 'js/main.js' },
            { codes: refs => [refs.TuningPanel.KEY], text: 'tuning panel' },
            { codes: refs => [refs.LeanLine.KEY], text: 'path line: on / without the faster lean / off' },
            { codes: refs => [refs.LeanLine.LESS, refs.LeanLine.MORE], text: 'path line: lean rate' },
            { codes: refs => [refs.FreeFly.KEY], text: 'free-fly camera' },
            { codes: refs => [refs.DriveCar.KEY], text: 'drive the black car (no time is kept)' },
            { codes: refs => [refs.Drone.KEY], text: 'drone (at its spot)' },
            { codes: refs => [refs.ReplayBar.KEY], text: 'replay of the last crash or jump' },
            { codes: refs => [refs.OnFoot.KEY], text: 'off the bike, on foot (bike stopped)' },
            { codes: ['Backquote'], text: 'FPS counter', at: 'js/hud.js' },
            toggle
        ];
        return Object.freeze({
            ride,
            drive: [
                { codes: ['KeyW', 'ArrowUp'], text: 'throttle', at: 'js/input.js' },
                { codes: ['KeyS', 'ArrowDown'], text: 'brake; hold at a stand: reverse', at: 'js/input.js' },
                { codes: ['KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'], text: 'steer', at: 'js/input.js' },
                { codes: ['Space', 'ShiftLeft', 'ShiftRight'], text: 'handbrake', at: 'js/input.js' },
                { codes: ['KeyZ'], text: 'camera: near / far (the mouse looks round)', at: 'js/input.js' },
                { codes: ['KeyC'], text: 'back on the road, whole', at: 'js/input.js' },
                { codes: ['KeyP', 'Escape'], text: 'pause', at: 'js/input.js' },
                { codes: refs => [refs.DriveCar.KEY], text: 'back to the bike' },
                toggle
            ],
            fly: [
                { codes: bind('FreeFly', 'forward', 'left', 'back', 'right'), text: 'move' },
                { codes: bind('FreeFly', 'up'), text: 'up' },
                { codes: bind('FreeFly', 'down'), text: 'down' },
                { codes: bind('FreeFly', 'pitchUp', 'pitchDown', 'yawLeft', 'yawRight'), also: 'mouse', text: 'turn' },
                { codes: bind('FreeFly', 'rollLeft', 'rollRight'), text: 'roll' },
                { codes: bind('FreeFly', 'level'), text: 'level the roll' },
                { codes: bind('FreeFly', 'fast'), text: 'fast (hold)' },
                { codes: bind('FreeFly', 'slow'), text: 'slow (hold)' },
                { codes: bind('FreeFly', 'slower', 'faster'), also: 'wheel', text: 'speed' },
                { codes: ['KeyG'], text: 'keep above ground', at: 'js/world/freefly.js' },
                { codes: ['KeyB'], text: 'put the bike here', at: 'js/world/freefly.js' },
                { codes: refs => ['Escape', refs.FreeFly.KEY], text: 'back to the ride' },
                toggle
            ],
            drone: [
                { codes: bind('Drone', 'up', 'down'), text: 'climb / sink' },
                { codes: bind('Drone', 'cameraUp', 'cameraDown'), text: 'camera pitch' },
                { codes: bind('Drone', 'sport'), text: 'sport (hold)' },
                { codes: bind('Drone', 'yawLeft', 'yawRight'), text: 'turn' },
                { codes: refs => bind('Drone', 'forward', 'left', 'back', 'right')(refs), text: 'fly' },
                { codes: refs => [refs.Drone.VIEW_KEY], text: 'view' },
                { codes: refs => ['Escape', refs.Drone.KEY], text: 'bring it home' },
                toggle
            ]
        });
    }

    // A code as the panel prints it
    static nameOf(code) {
        const names = {
            ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Backquote: '`', Slash: '/',
            BracketLeft: '[', BracketRight: ']', ShiftLeft: 'Shift', ShiftRight: 'Shift', AltLeft: 'Alt', AltRight: 'Alt'
        };
        if (names[code]) return names[code];
        const m = /^(?:Key|Digit)(.)$/.exec(code);
        return m ? m[1] : code;
    }

    // The handlers' constants, as the page has them
    static refs() {
        const at = name => (typeof globalThis !== 'undefined' ? globalThis[name] : undefined);
        // (a class declared at a script's top level is not a property of window: read each by its name)
        const get = {
            FreeFly: () => (typeof FreeFly !== 'undefined' ? FreeFly : at('FreeFly')),
            LeanLine: () => (typeof LeanLine !== 'undefined' ? LeanLine : at('LeanLine')),
            Drone: () => (typeof Drone !== 'undefined' ? Drone : at('Drone')),
            DriveCar: () => (typeof DriveCar !== 'undefined' ? DriveCar : at('DriveCar')),
            ReplayBar: () => (typeof ReplayBar !== 'undefined' ? ReplayBar : at('ReplayBar')),
            OnFoot: () => (typeof OnFoot !== 'undefined' ? OnFoot : at('OnFoot')),
            TuningPanel: () => (typeof TuningPanel !== 'undefined' ? TuningPanel : at('TuningPanel')),
            RiderModes: () => (typeof RiderModes !== 'undefined' ? RiderModes : at('RiderModes'))
        };
        return Object.fromEntries(Object.entries(get).map(([name, read]) => [name, read()]));
    }

    // The rows of a context: [{codes, keys (the printed names, each once), also, text}]. A row whose handler is not on
    // the page is left out
    static list(context, refs = DebugKeys.refs()) {
        const rows = DebugKeys.ROWS[context];
        if (!rows) return [];
        const out = [];
        for (const row of rows) {
            if (row.only && !row.only.includes(context)) continue;
            let codes;
            try {
                codes = typeof row.codes === 'function' ? row.codes(refs) : row.codes;
            } catch {
                continue;
            }
            if (!codes || !codes.length || codes.some(code => typeof code !== 'string')) continue;
            out.push({ codes, keys: [...new Set(codes.map(DebugKeys.nameOf))], also: row.also || null, text: row.text });
        }
        return out;
    }

    // What the game shows now: 'ride', 'fly', 'drone', or null (no world ride, or a dialog of its own on top:
    // the menu, the pause panel, a confirm, the stop scene)
    static contextOf(game) {
        const env = game && game.environment;
        if (!env || !env.isWorld || !game.vehicle) return null;
        if (game.freeFly) return 'fly';
        if (game.drone) return 'drone';
        if (game.stopScene || game.finished || game.photo) return null;
        if (typeof Modals !== 'undefined' && Modals.top && Modals.top()) return null;
        return game.drive ? 'drive' : 'ride';
    }

    // `context()` gives what the game shows now (DebugKeys.contextOf); `options.poll` false leaves follow() to the caller
    constructor(doc, win, context, options = {}) {
        this.doc = doc;
        this.win = win;
        this.context = context;
        this.storage = DebugKeys.storageOf(win);
        this.expanded = this.read() !== '0';
        this.at = undefined;
        this.el = doc.createElement('aside');
        this.el.id = 'debugKeys';
        this.el.className = 'debug-keys';
        this.el.setAttribute('aria-label', 'Debug keys');
        this.el.hidden = true;
        // The header (the tab, collapsed) is the only part that takes the pointer. Its press takes no focus (the
        // free-fly bar keeps it) and neither the press nor the click goes on to the page: the free fly's canvas would
        // lock the pointer, its drag would turn the camera
        const stop = event => event.stopPropagation();
        const press = (event) => {
            if (!event.target.closest || !event.target.closest('.debug-keys-head')) return;
            event.preventDefault();
            stop(event);
        };
        for (const type of ['pointerdown', 'mousedown', 'touchstart']) this.el.addEventListener(type, press, { passive: false });
        for (const type of ['pointerup', 'mouseup', 'touchend', 'dblclick']) this.el.addEventListener(type, stop);
        this.el.addEventListener('click', (event) => {
            stop(event);
            if (event.target.closest && event.target.closest('.debug-keys-head')) this.toggle();
        });
        doc.body.appendChild(this.el);
        DebugKeys.panel = this;
        this.follow();
        if (options.poll !== false && win && win.setInterval) this.timer = win.setInterval(() => this.follow(), DebugKeys.POLL_MS);
    }

    static storageOf(win) {
        try {
            return win && win.localStorage ? win.localStorage : null;
        } catch (error) {
            console.warn('Debug keys: no storage, the choice lasts for this page only:', error);
            return null;
        }
    }

    read() {
        try {
            return this.storage ? this.storage.getItem(DebugKeys.STORE) : null;
        } catch (error) {
            console.warn('Debug keys: the stored choice is unreadable:', error);
            return null;
        }
    }

    // Draws the list again only when the context changed
    follow() {
        const at = this.context();
        if (at !== this.at) {
            this.at = at;
            this.draw(at);
        }
        this.el.hidden = !at;
        this.el.classList.toggle('collapsed', !this.expanded);
        if (this.head) {
            this.head.setAttribute('aria-expanded', String(this.expanded));
            this.title.textContent = this.expanded ? 'Debug keys' : 'Keys · /';
            this.where.textContent = this.expanded ? `${DebugKeys.TITLES[at] || at} · / collapses` : '';
        }
        return at;
    }

    draw(context) {
        const doc = this.doc;
        this.el.replaceChildren();
        this.head = this.title = this.where = null;
        if (!context) return;
        const head = doc.createElement('div');
        head.className = 'debug-keys-head';
        head.title = 'Collapse or expand the keys (/)';
        this.title = doc.createElement('b');
        this.where = doc.createElement('span');
        head.append(this.title, this.where);
        this.head = head;
        const grid = doc.createElement('dl');
        grid.className = 'debug-keys-list';
        for (const row of DebugKeys.list(context)) {
            const keys = doc.createElement('dt');
            for (const name of row.keys) {
                const kbd = doc.createElement('kbd');
                kbd.textContent = name;
                keys.appendChild(kbd);
            }
            if (row.also) keys.append(` ${row.also}`);
            const text = doc.createElement('dd');
            text.textContent = row.text;
            grid.append(keys, text);
        }
        this.el.append(head, grid);
    }

    // Collapse or expand: only while the list has something to show, so a key pressed on the menu changes nothing unseen
    toggle() {
        if (!this.follow()) return false;
        this.expanded = !this.expanded;
        try {
            if (this.storage) this.storage.setItem(DebugKeys.STORE, this.expanded ? '1' : '0');
        } catch (error) {
            console.warn('Debug keys: the choice could not be stored:', error);
        }
        this.follow();
        return true;
    }

    // The toggle's listener: on window in the capture phase, added as the script loads, so it hears its key before the
    // dialog stack's (added at the first dialog) stops it under the free-fly and the drone bars. It stops nothing: it
    // only keeps the browser's own use of the key (Firefox's quick find) off
    static key(event) {
        const panel = DebugKeys.panel;
        if (!panel || event.code !== DebugKeys.TOGGLE || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
        const target = event.target;
        if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) && !target.readOnly) return;
        if (panel.toggle()) event.preventDefault();
    }
}

DebugKeys.panel = null;
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('keydown', event => DebugKeys.key(event), true);

if (typeof module !== 'undefined' && module.exports) module.exports = { DebugKeys };
