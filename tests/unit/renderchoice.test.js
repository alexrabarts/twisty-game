// The renderer a page loads (js/renderchoice.js): WebGPU where the browser has it, WebGL else and after a failure
import { describe, test, expect, jest } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';

const { RenderChoice } = new Function(`${loadScript('renderchoice.js')}\nreturn { RenderChoice };`)();
const has = { gpu: {}, userAgent: 'Chrome' };
const store = (held = {}) => ({ getItem: k => (k in held ? held[k] : null), setItem: (k, v) => { held[k] = v; } });
const place = href => ({ href, reload: jest.fn(), replace: jest.fn() });

describe('the renderer a page loads', () => {
    test('WebGPU without being asked where the browser has it, and WebGL where it has not', () => {
        expect(RenderChoice.gpu('', has, store())).toBe(true);
        expect(RenderChoice.gpu('?world=tremola&debug', has, store())).toBe(true);
        expect(RenderChoice.gpu('', { userAgent: 'x' }, store())).toBe(false);
        expect(RenderChoice.gpu('?gpu', { userAgent: 'x' }, store())).toBe(false);
    });

    test('?webgl and a headset\'s browser take WebGL', () => {
        expect(RenderChoice.gpu('?world=tremola&webgl', has, store())).toBe(false);
        expect(RenderChoice.gpu('', { gpu: {}, userAgent: 'Quest 3 OculusBrowser/35' }, store())).toBe(false);
    });

    test('a failure holds for the visit and the page loads once more, never round and round', () => {
        const held = store(), same = place('https://x.y/?world=tremola'), asked = place('https://x.y/?gpu&world=tremola');
        jest.spyOn(console, 'warn').mockImplementation(() => {});
        RenderChoice.give('no adapter', same, held);
        expect(same.reload).toHaveBeenCalledTimes(1);
        expect(RenderChoice.gpu('?world=tremola', has, held)).toBe(false);
        RenderChoice.give('no adapter', asked, held);
        expect(asked.replace.mock.calls[0][0]).not.toMatch(/gpu/);
        // (a browser that keeps nothing: the address carries it)
        const blind = place('https://x.y/?world=tremola');
        RenderChoice.give('no adapter', blind, null);
        expect(RenderChoice.gpu(new URL(blind.replace.mock.calls[0][0]).search, has, null)).toBe(false);
    });
});
