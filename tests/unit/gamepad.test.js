/** @jest-environment jsdom */
import { jest } from '@jest/globals';
import fs from 'fs';

// The real js/gamepad.js, js/modals.js and js/input.js on a fake standard pad
const load = (file, name) => { globalThis[name] = new Function('module', `${fs.readFileSync(file, 'utf8')}\nreturn ${name};`)(undefined); };

const B = { a: 0, b: 1, x: 2, y: 3, lt: 6, rt: 7, menu: 9, up: 12, down: 13, left: 14, right: 15 };
let pad, game;

const makePad = () => ({
    connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    vibrationActuator: { playEffect: jest.fn(() => Promise.resolve('complete')) }
});
const set = (index, value) => { pad.buttons[index] = { pressed: value > 0.1, value }; };
const tap = index => { set(index, 1); game.poll(); set(index, 0); game.poll(); };

beforeAll(() => {
    load('js/modals.js', 'Modals');
    load('js/gamepad.js', 'GamepadInput');
    load('js/input.js', 'InputHandler');
});

beforeEach(() => {
    document.body.innerHTML = '';
    document.body.className = '';
    Modals.reset();
    document.hasFocus = () => true;
    pad = makePad();
    game = new GamepadInput({ navigator: { getGamepads: () => [null, pad] } });
    // (its sticks have been seen at rest: GamepadInput.axes)
    GamepadInput.axes(pad);
});

test('a stick at rest, or drifting a little, does not steer; full over is full lock', () => {
    expect(GamepadInput.stick(0.1)).toBe(0);
    expect(GamepadInput.stick(-0.14)).toBe(0);
    expect(GamepadInput.stick(1)).toBeCloseTo(1, 9);
    expect(GamepadInput.stick(-1)).toBeCloseTo(-1, 9);
    let last = 0;
    for (let v = 0.15; v <= 1; v += 0.05) {
        expect(GamepadInput.stick(v)).toBeGreaterThan(last);
        last = GamepadInput.stick(v);
    }
});

test('the steer grows evenly with the stick, and the ride knows a stick from the d-pad and the keys', () => {
    expect(GamepadInput.stick(0.57)).toBeCloseTo(0.5, 6);
    const input = new InputHandler(), ease = { keyS: 0.1, featherS: 0.2, featherGapS: 0.2 };
    input.pad = game;
    pad.axes[0] = -0.57;
    expect(input.getSteeringInput(ease)).toBeCloseTo(0.5, 6);
    expect(input.steersByStick).toBe(true);
    pad.axes[0] = 0;
    set(B.left, 1);
    expect(input.getSteeringInput(ease)).toBe(1);
    expect(input.steersByStick).toBe(false);
});

test('the right stick looks around, and does not where a pad has other things on those axes', () => {
    pad.axes[2] = 1; pad.axes[3] = -1;
    game.poll();
    expect([game.lookX, game.lookY, game.steer]).toEqual([1, -1, 0]);
    pad.mapping = '';
    game.poll();
    expect([game.lookX, game.lookY]).toEqual([0, 0]);
});

test('the triggers and the stick reach the bike by how far they are pulled; left steers as the A key does', () => {
    const input = new InputHandler();
    input.pad = game;
    pad.axes[0] = -1;
    set(B.rt, 0.525);
    set(B.lt, 0.24);
    set(B.a, 1);
    const ease = { keyS: 0.1, featherS: 0.2, featherGapS: 0.2 };
    expect(input.getSteeringInput(ease)).toBeCloseTo(1, 6);
    expect(input.getThrottleInput()).toBeCloseTo(0.5, 6);
    expect(input.getBrakeInput()).toBeCloseTo(0.2, 6);
    expect(input.getWheelieInput()).toBe(1);
});

test('the keys ride as before with no pad, and with one lying still', () => {
    const input = new InputHandler();
    for (const with_ of [null, game]) {
        input.pad = with_;
        input.keys = { KeyW: true };
        input.updateInputs();
        expect(input.getThrottleInput()).toBe(1);
        expect(input.getBrakeInput()).toBe(0);
        expect(input.getSteeringInput({ keyS: 0.1, featherS: 0.2, featherGapS: 0.2 })).toBe(0);
    }
});

test('X, Y and the menu button are one press each, however long they are held', () => {
    const input = new InputHandler();
    input.pad = game;
    set(B.x, 1);
    game.poll();
    expect(input.checkCheckpointRestart()).toBe(true);
    game.poll();
    expect(input.checkCheckpointRestart()).toBe(false);
    tap(B.y);
    expect(input.checkCameraSwitch()).toBe(true);
    tap(B.menu);
    expect(input.checkPause()).toBe(true);
    expect(input.checkPause()).toBe(false);
});

const dialog = html => {
    const box = document.createElement('div');
    box.innerHTML = html;
    return box;
};

test('in a dialog A presses the focused button, B goes back, and the bike gets nothing', () => {
    const ride = jest.fn(), back = jest.fn();
    const box = dialog('<button class="btn-primary">Ride</button>');
    box.firstChild.addEventListener('click', ride);
    Modals.open(box, { cancel: back });
    set(B.rt, 1);
    tap(B.a);
    expect(ride).toHaveBeenCalledTimes(1);
    expect(game.throttle).toBe(0);
    tap(B.b);
    expect(back).toHaveBeenCalledTimes(1);
});

test('the A that pressed Ride is no wheelie until it is let go and pressed again', () => {
    const box = dialog('<button class="btn-primary">Ride</button>');
    box.firstChild.addEventListener('click', () => Modals.close(box));
    Modals.open(box);
    set(B.a, 1);
    game.poll();
    expect(Modals.top()).toBeNull();
    game.poll();
    expect(game.wheelie).toBe(0);
    set(B.a, 0);
    game.poll();
    set(B.a, 1);
    game.poll();
    expect(game.wheelie).toBe(1);
});

test('the focus goes to the nearest button in the direction asked', () => {
    const at = (x, y) => ({ left: x, right: x + 10, top: y, bottom: y + 10 });
    const rects = [at(100, 0), at(0, 100), at(100, 100), at(300, 5)];
    expect(GamepadInput.nearest(at(0, 0), rects, 'right')).toBe(0);
    expect(GamepadInput.nearest(at(0, 0), rects, 'down')).toBe(1);
    expect(GamepadInput.nearest(at(0, 0), rects, 'left')).toBe(-1);
});

test('a name can be spelt on the pad, within the board\'s limit, and the form hears of it', () => {
    const box = dialog('<input type="text" maxlength="3">');
    const heard = jest.fn();
    box.firstChild.addEventListener('input', heard);
    Modals.open(box);
    for (const step of [B.up, B.up, B.right, B.down, B.right, B.right, B.left]) tap(step);
    // A, B, BA, B9, B9A, (full), B9
    expect(box.firstChild.value).toBe('B9');
    expect(heard).toHaveBeenCalledTimes(6);
});

test('the drone and the free camera keep the pad: only B is read, to go back', () => {
    const back = jest.fn();
    const box = dialog('<button>Home</button>');
    box.dataset.pad = 'own';
    Modals.open(box, { cancel: back });
    const press = jest.spyOn(box.firstChild, 'click');
    tap(B.a);
    expect(press).not.toHaveBeenCalled();
    tap(B.b);
    expect(back).toHaveBeenCalledTimes(1);
});

test('a page that lost the focus, or a pad unplugged, leaves nothing held', () => {
    set(B.rt, 1);
    game.poll();
    expect(game.throttle).toBe(1);
    document.hasFocus = () => false;
    expect(game.poll().throttle).toBe(0);
    document.hasFocus = () => true;
    expect(game.poll().throttle).toBe(1);
    pad = null;
    expect(game.poll().throttle).toBe(0);
});

test('a crash is felt once, and only by a rider who is on the pad', () => {
    expect(game.feel({ crashed: true }, 0)).toBeNull();
    game.feel({ crashed: false }, 10);
    game.use(true);
    expect(game.feel({ crashed: true }, 20)).toMatchObject({ strongMagnitude: 1 });
    expect(game.feel({ crashed: true }, 30)).toBeNull();
    expect(pad.vibrationActuator.playEffect).toHaveBeenCalledTimes(1);
});

test('a Nintendo pad\'s on/off triggers open over a moment, and shut sooner', () => {
    pad.id = 'Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)';
    game.poll(0);
    set(B.rt, 1);
    const at = [16, 100, 200, 300, 400, 500, 600].map(ms => game.poll(ms).throttle);
    expect(at[0]).toBeCloseTo(0.3, 6);
    for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThanOrEqual(at[i - 1]);
    expect(at[2]).toBeLessThan(0.7);
    expect(at[6]).toBe(1);
    set(B.rt, 0);
    expect(game.poll(650).throttle).toBeCloseTo(1 - 0.05 / 0.15, 6);
    expect(game.poll(750).throttle).toBeCloseTo(0, 6);
    expect(game.poll(850).throttle).toBe(0);
    // (another maker's pad answers by how far it is pulled, at once)
    pad.id = 'Xbox Wireless Controller';
    set(B.rt, 1);
    expect(game.poll(860).throttle).toBe(1);
});

test('one Joy-Con held sideways rides by the buttons on its rail', () => {
    pad.id = 'Joy-Con (R) (STANDARD GAMEPAD Vendor: 057e Product: 2007)';
    while (pad.buttons.length < 22) pad.buttons.push({ pressed: false, value: 0 });
    set(21, 1);
    game.poll(0);
    expect(game.poll(100).throttle).toBeGreaterThan(0.3);
    expect(game.brake).toBe(0);
    set(21, 0);
    set(20, 1);
    for (let ms = 200; ms <= 900; ms += 100) game.poll(ms);
    expect(game.throttle).toBe(0);
    expect(game.brake).toBe(1);
});

test('the hints name a Nintendo pad\'s buttons as they are printed', () => {
    tap(B.x);
    expect([...document.body.classList]).toEqual(['pad']);
    pad.id = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
    tap(B.x);
    expect([...document.body.classList]).toEqual(['pad', 'pad-nintendo']);
    game.use(false);
    expect([...document.body.classList]).toEqual([]);
    const page = fs.readFileSync('index.html', 'utf8');
    const caps = name => [...page.match(new RegExp(`class="${name}">.*`))[0].matchAll(/class="kbd">([^<]+)</g)].map(m => m[1]);
    const printed = { A: 'B', B: 'A', X: 'Y', Y: 'X', LT: 'ZL', RT: 'ZR', LB: 'L', RB: 'R', Menu: '+' };
    expect(caps('hint-pad-nintendo')).toEqual(caps('hint-pad').map(cap => printed[cap] || cap));
});

describe('a stick that has not been let go yet', () => {
    // A pair of Joy-Cons on the owner's laptop, 2026-12-31: both sticks far out for as long as nobody touched them
    const parked = [-0.86, 1, -0.42, 1];

    test('is not read, and is from the first time it is near its centre', () => {
        const pad = { index: 7, id: 'Joy-Con (L/R) (STANDARD GAMEPAD)', axes: [...parked] };
        for (let i = 0; i < 5; i++) expect(GamepadInput.axes(pad)).toEqual([0, 0, 0, 0]);
        pad.axes = [0.05, -0.1, -0.42, 1];
        expect(GamepadInput.axes(pad)).toEqual([0.05, -0.1, 0, 0]);
        pad.axes = [-1, 0, -0.42, 1];
        expect(GamepadInput.axes(pad)).toEqual([-1, 0, 0, 0]);
        expect(GamepadInput.read(pad).axes).toEqual([-1, 0, 0, 0]);
    });
});
