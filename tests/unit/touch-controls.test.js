// The on-screen controls of a touch screen (js/virtualcontrols.js): buttons, or a stick and a slider whose way sets how
// much. What a thumb gives reaches the ride through InputHandler as a controller's does, and stops when it lifts
import { describe, test, expect, beforeEach } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

// As much of a page as the controls ask for
function element() {
    const classes = new Set(), on = {};
    return {
        children: [], style: { setProperty(name, value) { this[name] = value; } }, dataset: {}, on, classes,
        classList: { add: (...c) => c.forEach(k => classes.add(k)), remove: (...c) => c.forEach(k => classes.delete(k)), contains: k => classes.has(k), toggle: (k, v) => (v ? classes.add(k) : classes.delete(k)) },
        setAttribute() {}, appendChild(child) { this.children.push(child); return child; }, remove() {},
        addEventListener(type, f) { (on[type] = on[type] || []).push(f); },
        fire(type, event) { for (const f of on[type] || []) f({ preventDefault() {}, cancelable: true, pointerId: 1, ...event }); },
        getBoundingClientRect: () => ({ left: 10, top: 100, width: 68, height: 200 })
    };
}

let page, store, VirtualControls, controls, input;
beforeEach(() => {
    store = {};
    page = { body: element(), createElement: element, querySelectorAll: () => [], addEventListener() {} };
    const localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } };
    const window = { addEventListener() {} };
    const made = new Function('document', 'window', 'localStorage', 'navigator', `${loadScript('virtualcontrols.js')}\n${loadScript('input.js')}\nreturn { VirtualControls, InputHandler };`)(page, window, localStorage, { maxTouchPoints: 0 });
    VirtualControls = made.VirtualControls;
    controls = new VirtualControls();
    input = Object.create(made.InputHandler.prototype);
    Object.assign(input, { keys: {}, virtualControls: controls, pad: null, steeringSmoothing: 0.4, steeringInput: 0, targetSteeringInput: 0, steerKeys: null });
    input.steerEase = { value: 0, reset() {}, turn() {}, advance() {} };
});

const EASE = { keyS: 0.1, featherS: 0.2, featherGapS: 0.2 };
const pad = () => controls.stick.element && page.body.children[0].children.find(c => c.className === 'virtual-stick');

describe('the choice', () => {
    test('is the buttons until the rider chooses, is kept, and shows at once', () => {
        expect(VirtualControls.kind).toBe('digital');
        expect(page.body.classes.has('touch-analogue')).toBe(false);
        VirtualControls.kind = 'analogue';
        expect(page.body.classes.has('touch-analogue')).toBe(true);
        expect(Object.values(store)).toEqual(['analogue']);
        VirtualControls.kind = 'digital';
        expect(page.body.classes.has('touch-analogue')).toBe(false);
    });

    test('lets go of what the other kind held', () => {
        controls.touches.KeyW = true;
        VirtualControls.kind = 'analogue';
        expect(input.getThrottleInput()).toBe(0);
        controls.slider.fire('pointerdown', { clientY: 100 });
        expect(input.getThrottleInput()).toBe(1);
        VirtualControls.kind = 'digital';
        expect(input.getThrottleInput()).toBe(0);
    });
});

describe('the stick', () => {
    test('steers as far as the thumb goes from where it landed, to the side it goes, and stops as it lifts', () => {
        const at = x => { pad().fire('pointermove', { clientX: 60 + x, clientY: 250 }); return input.getSteeringInput(EASE); };
        pad().fire('pointerdown', { clientX: 60, clientY: 250 });
        expect(input.getSteeringInput(EASE)).toBe(0);
        const half = at(24), full = at(48);
        // (right is negative, as the D key)
        expect(half).toBeLessThan(-0.2);
        expect(half).toBeGreaterThan(-0.5);
        expect(full).toBeCloseTo(-1, 6);
        expect(at(200)).toBeCloseTo(-1, 6);
        expect(at(-48)).toBeCloseTo(1, 6);
        expect(Math.abs(at(2))).toBe(0);
        at(48);
        // (another finger changes nothing)
        pad().fire('pointerup', { pointerId: 7 });
        expect(input.getSteeringInput(EASE)).toBeCloseTo(-1, 6);
        pad().fire('pointerup', {});
        expect(input.getSteeringInput(EASE)).toBeCloseTo(0, 6);
    });
});

describe('the slider', () => {
    test('is the throttle above its middle and the brake under it, never both, and goes back', () => {
        const at = y => { controls.slider.fire('pointermove', { clientY: y }); return [input.getThrottleInput(), input.getBrakeInput()]; };
        controls.slider.fire('pointerdown', { clientY: 200 });
        expect(at(200)).toEqual([0, 0]);
        const [some] = at(160);
        expect(some).toBeGreaterThan(0.2);
        expect(some).toBeLessThan(0.7);
        expect(at(100)).toEqual([1, 0]);
        expect(at(300)).toEqual([0, 1]);
        controls.slider.fire('pointercancel', {});
        expect([input.getThrottleInput(), input.getBrakeInput()]).toEqual([0, 0]);
    });
});

// (the owner, 2027-01-01: a phone had no way to sound but the settings, and the game starts muted)
describe('the speaker button', () => {
    const sounds = () => ({
        enabled: false, watchers: [],
        watchSettings(fn) { this.watchers.push(fn); return () => { this.watchers = this.watchers.filter(w => w !== fn); }; },
        toggleSound() { this.enabled = !this.enabled; this.watchers.forEach(fn => fn('muted')); }
    });

    test('switches the sound inside the tap itself, and says what a tap does next', () => {
        const mine = sounds(), says = [];
        controls.soundButton.setAttribute = (name, value) => { if (name === 'aria-label') says.push(value); };
        controls.hearOf(mine);
        controls.soundButton.fire('click', {});
        expect(mine.enabled).toBe(true);
        controls.soundButton.fire('click', {});
        expect(mine.enabled).toBe(false);
        expect(says).toEqual(['Unmute', 'Mute', 'Unmute']);
    });

    test('follows a change made elsewhere, and lets go of the sound with the controls', () => {
        const mine = sounds(), says = [];
        controls.hearOf(mine);
        controls.soundButton.setAttribute = (name, value) => { if (name === 'aria-label') says.push(value); };
        mine.toggleSound();
        expect(says).toEqual(['Mute']);
        controls.destroy();
        expect(mine.watchers).toEqual([]);
    });
});
