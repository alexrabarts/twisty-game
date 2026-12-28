/**
 * The key list of debug mode (js/debugkeys.js, .agent/system/ui.md):
 *   - true to the code: every key it lists is one a handler reads, and every one-shot key of the ride's input is listed
 *   - the context: the ride's list, free roam's two more, the free fly's own and the drone's own; nothing on a dialog
 *   - the toggle: expanded the first time, collapsed to a tab by / or a click on its header, the choice kept, heard
 *     under the free-fly bar, and no key, focus or click taken from the game
 *   - built only in debug mode
 */
import { describe, test, expect, beforeEach, afterEach, jest } from '@jest/globals';
import { readFileSync } from 'node:fs';

const file = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const load = (path, name) => new Function(`${file(path)}\nreturn ${name};`)();
(0, eval)(`${file('js/modals.js')}\nglobalThis.Modals = Modals;`);
const DebugKeys = (0, eval)(`(function () { ${file('js/debugkeys.js')}\nreturn DebugKeys; })()`);
const refs = {
    FreeFly: load('js/world/freefly.js', 'FreeFly'),
    LeanLine: load('js/leanline.js', 'LeanLine'),
    Drone: load('js/world/drone.js', 'Drone'),
    TuningPanel: load('js/tuningpanel.js', 'TuningPanel'),
    RiderModes: load('js/ridermodes.js', 'RiderModes'),
    FastTravel: load('js/world/travel.js', 'FastTravel'),
    PhotoMode: load('js/world/photo.js', 'PhotoMode')
};
// The page has these as globals; the panel reads them by name
Object.assign(globalThis, refs);

const press = (code, target = document.body, extra = {}) => {
    const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...extra });
    target.dispatchEvent(event);
    return event;
};
const memory = () => {
    const kept = {};
    return { getItem: k => (k in kept ? kept[k] : null), setItem: (k, v) => { kept[k] = String(v); }, kept };
};
const rideGame = (more = {}) => ({ environment: { isWorld: true }, vehicle: {}, ...more });
const codesOf = context => DebugKeys.list(context, refs).flatMap(row => row.codes);

describe('the list is true to the code', () => {
    test('every context lists its rows, each with keys and a text', () => {
        for (const context of ['ride', 'roam', 'fly', 'drone']) {
            const rows = DebugKeys.list(context, refs);
            expect(rows.length).toBeGreaterThan(4);
            for (const row of rows) {
                expect(row.keys.length).toBeGreaterThan(0);
                expect(row.text).toMatch(/\S/);
            }
        }
    });

    test('each written-out code is read in the file the row names', () => {
        let checked = 0;
        for (const [context, rows] of Object.entries(DebugKeys.ROWS)) {
            for (const row of rows) {
                if (typeof row.codes === 'function') continue;
                expect({ context, text: row.text, at: row.at }).toEqual(expect.objectContaining({ at: expect.any(String) }));
                const source = file(row.at);
                for (const code of row.codes) {
                    expect({ code, at: row.at, read: source.includes(`'${code}'`) }).toEqual({ code, at: row.at, read: true });
                    checked++;
                }
            }
        }
        expect(checked).toBeGreaterThan(10);
    });

    test('the keys read from a constant are the ones the handlers use', () => {
        const main = file('js/main.js');
        for (const expression of ['FreeFly.KEY', 'Drone.KEY', 'FastTravel.KEY', 'PhotoMode.KEY', 'RiderModes.STEP_KEY']) expect(main).toContain(`event.code !== ${expression}`);
        expect(file('js/tuningpanel.js')).toContain('event.code !== TuningPanel.KEY');
        // The free fly's and the drone's listed keys are all ones their bars or their sticks answer
        const bar = new Set(['KeyG', 'KeyB', 'Escape', refs.FreeFly.KEY]);
        for (const code of codesOf('fly').filter(c => c !== DebugKeys.TOGGLE)) expect({ code, read: refs.FreeFly.reads(code) || bar.has(code) }).toEqual({ code, read: true });
        for (const code of Object.values(refs.FreeFly.BINDINGS).flat()) expect(codesOf('fly')).toContain(code);
        const droneBar = new Set(['Escape', refs.Drone.KEY, refs.Drone.VIEW_KEY]);
        for (const code of codesOf('drone').filter(c => c !== DebugKeys.TOGGLE)) expect({ code, read: refs.Drone.reads(code) || droneBar.has(code) }).toEqual({ code, read: true });
        for (const code of Object.values(refs.Drone.BINDINGS).flat()) expect(codesOf('drone')).toContain(code);
    });

    test('every key the ride input acts on is listed (not the dialogs\', the hill ride\'s or the dead ones)', () => {
        // R and M on a dialog are its buttons' (js/modals.js); Q and E throw the hill ride's bread; F only logs
        const elsewhere = new Set(['KeyR', 'KeyQ', 'KeyE', 'KeyF']);
        const handled = [...file('js/input.js').matchAll(/event\.code === '(\w+)'/g)].map(m => m[1]);
        expect(handled.length).toBeGreaterThan(5);
        const ride = codesOf('ride');
        for (const code of handled) if (!elsewhere.has(code)) expect({ code, listed: ride.includes(code) }).toEqual({ code, listed: true });
    });

    test('the toggle key is used by nothing else', () => {
        for (const path of ['js/input.js', 'js/main.js', 'js/hud.js', 'js/modals.js', 'js/tuningpanel.js', 'js/world/freefly.js', 'js/world/drone.js', 'js/world/photo.js', 'js/world/travel.js', 'js/ridermodes.js']) {
            expect({ path, uses: file(path).includes(`'${DebugKeys.TOGGLE}'`) }).toEqual({ path, uses: false });
        }
    });

    test('free roam adds fast travel and photo mode; the ride has neither', () => {
        const texts = context => DebugKeys.list(context, refs).map(row => row.text);
        expect(texts('roam')).toEqual(expect.arrayContaining(['fast travel', 'photo mode']));
        expect(texts('ride')).not.toContain('fast travel');
        expect(texts('ride')).not.toContain('photo mode');
    });

    test('the printed names', () => {
        const fly = DebugKeys.list('fly', refs);
        expect(fly.find(row => row.text === 'move').keys).toEqual(['W', 'A', 'S', 'D']);
        expect(fly.find(row => row.text === 'turn').keys).toEqual(['↑', '↓', '←', '→']);
        expect(fly.find(row => row.text === 'fast (hold)').keys).toEqual(['Shift']);
        expect(DebugKeys.list('drone', refs).find(row => row.text === 'fly').keys).toEqual(['W', 'A', 'S', 'D']);
    });
});

describe('the context', () => {
    beforeEach(() => Modals.stack.splice(0));

    test('a world ride, free roam, the free fly and the drone; nothing off a world ride or under a dialog', () => {
        expect(DebugKeys.contextOf(null)).toBe(null);
        expect(DebugKeys.contextOf({ environment: { isWorld: false }, vehicle: {} })).toBe(null);
        expect(DebugKeys.contextOf(rideGame())).toBe('ride');
        expect(DebugKeys.contextOf(rideGame({ freeRoam: true }))).toBe('roam');
        expect(DebugKeys.contextOf(rideGame({ freeFly: {} }))).toBe('fly');
        expect(DebugKeys.contextOf(rideGame({ drone: {} }))).toBe('drone');
        expect(DebugKeys.contextOf(rideGame({ stopScene: {} }))).toBe(null);
        expect(DebugKeys.contextOf(rideGame({ photo: {} }))).toBe(null);
        const dialog = document.createElement('div');
        document.body.appendChild(dialog);
        Modals.open(dialog);
        expect(DebugKeys.contextOf(rideGame())).toBe(null);
        expect(DebugKeys.contextOf(rideGame({ freeFly: {} }))).toBe('fly');
        Modals.close(dialog);
    });
});

describe('the panel', () => {
    let state, storage, panel;
    const make = (stored = null) => {
        storage = memory();
        if (stored !== null) storage.setItem(DebugKeys.STORE, stored);
        panel = new DebugKeys(document, { localStorage: storage }, () => state, { poll: false });
        return panel;
    };

    beforeEach(() => {
        state = 'ride';
        Modals.stack.splice(0);
    });
    afterEach(() => {
        if (panel) panel.el.remove();
        DebugKeys.panel = null;
        panel = null;
    });

    const collapsed = () => panel.el.classList.contains('collapsed');
    const head = () => panel.el.querySelector('.debug-keys-head');

    test('expanded the first time, with the ride\'s keys, and nothing in it takes focus', () => {
        make();
        expect(panel.el.hidden).toBe(false);
        expect(collapsed()).toBe(false);
        expect(head().getAttribute('aria-expanded')).toBe('true');
        expect(panel.el.querySelectorAll('dd').length).toBe(DebugKeys.list('ride').length);
        expect(panel.el.textContent).toContain('next checkpoint (skip)');
        expect(panel.el.querySelectorAll('button, input, select, textarea, a, [tabindex]').length).toBe(0);
        expect(panel.el.getAttribute('role')).toBe(null);
    });

    test('its key collapses it to the tab, keeps the choice, and the next page reads it', () => {
        make();
        const event = press(DebugKeys.TOGGLE);
        expect(panel.el.hidden).toBe(false);
        expect(collapsed()).toBe(true);
        expect(head().textContent).toBe('Keys · /');
        expect(head().getAttribute('aria-expanded')).toBe('false');
        expect(storage.getItem(DebugKeys.STORE)).toBe('0');
        expect(event.defaultPrevented).toBe(true);
        panel.el.remove();
        const kept = storage;
        panel = new DebugKeys(document, { localStorage: kept }, () => state, { poll: false });
        expect(collapsed()).toBe(true);
        press(DebugKeys.TOGGLE);
        expect(collapsed()).toBe(false);
        expect(head().textContent).toContain('Debug keys');
        expect(kept.getItem(DebugKeys.STORE)).toBe('1');
    });

    test('the old stored "hidden" reads as collapsed: the tab still shows', () => {
        make('0');
        expect(panel.el.hidden).toBe(false);
        expect(collapsed()).toBe(true);
    });

    test('a click on the tab or the header toggles it; it takes no focus and reaches nothing under it', () => {
        make();
        const heard = [];
        const listen = type => document.addEventListener(type, () => heard.push(type));
        ['mousedown', 'pointerdown', 'click', 'mouseup'].forEach(listen);
        const input = document.createElement('input');
        document.body.appendChild(input);
        input.focus();
        const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
        head().dispatchEvent(down);
        expect(down.defaultPrevented).toBe(true);
        head().dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
        head().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(collapsed()).toBe(true);
        expect(storage.getItem(DebugKeys.STORE)).toBe('0');
        head().querySelector('b').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(collapsed()).toBe(false);
        // A click on the list's rows toggles nothing
        panel.el.querySelector('dd').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(collapsed()).toBe(false);
        expect(heard).toEqual([]);
        expect(document.activeElement).toBe(input);
        input.remove();
    });

    test('a page with no storage still works', () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        panel = new DebugKeys(document, { get localStorage() { throw new Error('blocked'); } }, () => state, { poll: false });
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('no storage'), expect.any(Error));
        warn.mockRestore();
        expect(collapsed()).toBe(false);
        press(DebugKeys.TOGGLE);
        expect(collapsed()).toBe(true);
    });

    test('it follows the context, and is hidden with nothing to show', () => {
        make();
        state = 'fly';
        panel.follow();
        expect(panel.el.textContent).toContain('keep above ground');
        expect(panel.el.textContent).not.toContain('throttle');
        expect(head().textContent).toContain('Free fly');
        state = 'drone';
        panel.follow();
        expect(panel.el.textContent).toContain('bring it home');
        press(DebugKeys.TOGGLE);
        state = 'ride';
        panel.follow();
        expect(collapsed()).toBe(true);
        expect(head().textContent).toBe('Keys · /');
        state = null;
        panel.follow();
        expect(panel.el.hidden).toBe(true);
    });

    test('with nothing to show its key changes nothing', () => {
        make();
        state = null;
        const event = press(DebugKeys.TOGGLE);
        expect(event.defaultPrevented).toBe(false);
        expect(storage.getItem(DebugKeys.STORE)).toBe(null);
        state = 'ride';
        panel.follow();
        expect(panel.el.hidden).toBe(false);
        expect(collapsed()).toBe(false);
    });

    test('heard under the free-fly bar, which still gets every key and keeps the focus; a name being typed keeps it', () => {
        make();
        state = 'fly';
        const bar = document.createElement('div');
        bar.tabIndex = -1;
        document.body.appendChild(bar);
        const heard = [];
        Modals.open(bar, { focus: bar, onKey: event => { heard.push(event.code); return false; } });
        press(DebugKeys.TOGGLE);
        expect(collapsed()).toBe(true);
        press('KeyW');
        expect(heard).toEqual(['Slash', 'KeyW']);
        head().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        head().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        expect(collapsed()).toBe(false);
        expect(document.activeElement).toBe(bar);
        Modals.close(bar);
        bar.remove();
        const input = document.createElement('input');
        document.body.appendChild(input);
        press(DebugKeys.TOGGLE, input);
        expect(collapsed()).toBe(false);
        input.remove();
    });

    test('with a modifier its key does nothing', () => {
        make();
        press(DebugKeys.TOGGLE, document.body, { ctrlKey: true });
        press(DebugKeys.TOGGLE, document.body, { metaKey: true });
        expect(collapsed()).toBe(false);
    });
});

describe('built in debug mode only', () => {
    const mainSource = file('js/main.js');
    const Game = (0, eval)(`(function () { ${mainSource.slice(0, mainSource.indexOf('Game.RESTART_CLEAR_SEGMENTS = 6;'))}\nreturn Game; })()`);
    afterEach(() => {
        document.getElementById('debugKeys')?.remove();
        DebugKeys.panel = null;
        window.history.replaceState(null, '', '/');
    });

    test('no panel without ?debug, one with it', () => {
        globalThis.DebugKeys = DebugKeys;
        const plain = {};
        window.history.replaceState(null, '', '/?world=tremola');
        Game.prototype.startDebugKeys.call(plain);
        expect(plain.debugKeys).toBeUndefined();
        expect(document.getElementById('debugKeys')).toBe(null);
        const debug = { environment: { isWorld: true }, vehicle: {} };
        window.history.replaceState(null, '', '/?world=tremola&debug');
        Game.prototype.startDebugKeys.call(debug);
        expect(document.getElementById('debugKeys')).not.toBe(null);
        expect(debug.debugKeys.el.hidden).toBe(false);
        window.clearInterval(debug.debugKeys.timer);
        delete globalThis.DebugKeys;
    });
});
