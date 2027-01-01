// A key whose keyup never came must not go on riding the bike: the Mac's screenshot (Cmd+Shift+4) takes Shift's, and the
// front lifted by itself each time the bike passed 11 mph
import { describe, test, expect, beforeEach, jest } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

const { InputHandler } = new Function('GamepadInput', 'console', `${loadScript('input.js')}\nreturn { InputHandler };`)(undefined, { ...console, log: () => {} });
let input, now;
const key = (type, code, more = {}) => document.dispatchEvent(new KeyboardEvent(type, { code, ...more }));

beforeEach(() => {
    now = 10000;
    jest.spyOn(performance, 'now').mockImplementation(() => now);
    InputHandler.prototype.setupMobileControls = () => {};
    input = new InputHandler();
});

describe('a key the page never saw let go', () => {
    test('Shift and Space lift the front, and one press lifts it for a second, not again and again', () => {
        for (const code of ['ShiftLeft', 'Space']) {
            key('keydown', code, { shiftKey: code !== 'Space' });
            expect(input.getWheelieInput()).toBe(1);
            now += 1100;
            key('keydown', code, { repeat: true, shiftKey: code !== 'Space' });
            expect(input.getWheelieInput()).toBe(0);
            key('keyup', code);
            key('keydown', code, { shiftKey: code !== 'Space' });
            expect(input.getWheelieInput()).toBe(1);
            key('keyup', code);
            expect(input.getWheelieInput()).toBe(0);
        }
    });

    test('Shift is up at the next key or pointer event that says so', () => {
        key('keydown', 'ShiftLeft', { shiftKey: true });
        key('keydown', 'KeyW', { shiftKey: false });
        expect([input.getWheelieInput(), input.keys.ShiftLeft, input.getThrottleInput()]).toEqual([0, false, 1]);
        key('keydown', 'ShiftRight', { shiftKey: true });
        window.dispatchEvent(new MouseEvent('pointermove', { shiftKey: false }));
        expect(input.getWheelieInput()).toBe(0);
    });

    test('a screenshot\'s keys ride nothing, and none is held after it', () => {
        key('keydown', 'KeyW');
        key('keydown', 'ShiftLeft', { shiftKey: true });
        key('keydown', 'MetaLeft', { metaKey: true, shiftKey: true });
        key('keydown', 'Digit4', { metaKey: true, shiftKey: true });
        expect([input.getWheelieInput(), input.getThrottleInput()]).toEqual([0, 1]);
        key('keydown', 'KeyC', { metaKey: true });
        expect(input.checkpointRestartPressed).toBe(false);
        key('keyup', 'MetaLeft');
        expect([input.getWheelieInput(), input.getThrottleInput()]).toEqual([0, 0]);
    });

    test('on a bicycle that hops Shift squats and only Space lifts the front; the squat holds as long as the key', () => {
        key('keydown', 'ShiftLeft', { shiftKey: true });
        expect([input.getSquatInput(), input.getWheelieInput(true)]).toEqual([1, 0]);
        input.wheeliePressedAt = performance.now() - 5000;
        expect(input.getSquatInput()).toBe(1);
        key('keyup', 'ShiftLeft');
        key('keydown', 'Space');
        expect([input.getSquatInput(), input.getWheelieInput(true)]).toEqual([0, 1]);
        key('keyup', 'Space');
    });
});
