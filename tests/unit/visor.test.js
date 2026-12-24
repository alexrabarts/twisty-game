// Rain on the visor (js/visor.js, Graphics.renderVisor): the water comes with the rain and dries out of it, no drop jumps
// when the speed changes, a tunnel keeps the rain off, and a dry glass draws no pass
import { describe, test, expect } from '@jest/globals';
import { loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { VisorRain, Graphics } = new Function('THREE', `${loadScript('visor.js')}\n${loadScript('graphics.js')}\nreturn { VisorRain, Graphics };`)(THREE);
const run = (state, seconds, rain, speed) => { for (let i = 0; i < seconds * 60; i++) VisorRain.step(state, 1 / 60, rain, speed); return state; };

describe('the water on the glass', () => {
    test('it wets in the rain and dries out of it, and a dry glass starts again from nothing', () => {
        const state = run(VisorRain.state(), 1, 1, 0.5);
        expect(state.amount).toBeGreaterThan(0);
        expect(state.amount).toBeLessThan(1);
        expect(run(state, VisorRain.LOOK.wetS, 1, 0.5).amount).toBe(1);
        expect(run(state, 1, 0, 0.5).amount).toBeLessThan(1);
        expect(run(state, VisorRain.LOOK.dryS, 0, 0.5)).toMatchObject({ amount: 0, slide: 0, stream: 0, time: 0 });
    });

    test('light rain wets it by its share', () => {
        expect(run(VisorRain.state(), 10, 0.4, 0).amount).toBeCloseTo(0.4, 6);
    });

    test('a hard stop never moves a drop back or makes it jump', () => {
        const state = run(VisorRain.state(), 10, 1, 1);
        for (let i = 0; i < 300; i++) {
            const { slide, stream } = state;
            VisorRain.step(state, 1 / 60, 1, 0);
            expect(state.slide).toBeGreaterThan(slide);
            expect(state.stream).toBeGreaterThan(stream);
            expect(state.stream - stream).toBeLessThan(VisorRain.LOOK.stream / 60 + 1e-9);
        }
        expect(state.wind).toBeLessThan(0.01);
    });

    test('a paused or broken frame changes nothing', () => {
        const state = run(VisorRain.state(), 2, 1, 0.5), before = { ...state };
        VisorRain.step(state, 0, 1, 1);
        VisorRain.step(state, NaN, 1, 1);
        expect(state).toEqual(before);
        VisorRain.step(state, 1 / 60, NaN, NaN);
        expect(Object.values(state).every(Number.isFinite)).toBe(true);
    });
});

describe('the rain that reaches the rider', () => {
    const game = (rain, roof, weatherIntensity = 1) => ({
        weatherSystem: { mix: { rain }, weatherIntensity }, vehicle: { routeS: 100 },
        environment: { isWorld: true, tubeShareAt: () => roof }
    });
    test('the weather by its strength, and none in a tunnel', () => {
        expect(VisorRain.reaching(game(1, 0))).toBe(1);
        expect(VisorRain.reaching(game(1, 0, 0.5))).toBe(0.5);
        expect(VisorRain.reaching(game(1, 1))).toBe(0);
        expect(VisorRain.reaching(game(0, 0))).toBe(0);
        expect(VisorRain.reaching({ weatherSystem: { mix: { rain: 1 }, weatherIntensity: 1 }, environment: {} })).toBe(1);
        expect(VisorRain.reaching({})).toBe(0);
    });
});

describe('the pass', () => {
    const graphics = visor => Object.assign(Object.create(Graphics.prototype), { fx: { visor }, speedRatio: 0.5, visorRain: 1 });
    test('it is wet only with the effect on, and the effect off dries it at once', () => {
        const on = graphics(true);
        for (let i = 0; i < 60; i++) on.stepVisor(1 / 60);
        expect(on.visor.amount).toBeGreaterThan(0.2);
        on.fx.visor = false;
        on.stepVisor(1 / 60);
        expect(on.visor.amount).toBe(0);
    });

    test('the shader reads the uniforms the pass writes, and no others', () => {
        const declared = [...VisorRain.FRAGMENT.matchAll(/uniform \w+ (\w+);/g)].map(m => m[1]).sort();
        const source = loadScript('graphics.js');
        const made = source.slice(source.indexOf('this.visorMaterial = pass('), source.indexOf('uTime: { value: 0 }', source.indexOf('this.visorMaterial = pass(')) + 20);
        expect([...new Set([...made.matchAll(/\b([tu][A-Z]\w+):/g)].map(m => m[1]))].sort()).toEqual(declared);
    });
});
