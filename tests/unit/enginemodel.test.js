// The engines as they are simulated (js/audio/enginemodel.js, js/motors.js): the firing order is what is heard, every bike
// and car has its motor, and no motor is silent, harsh with a constant pressure, or much louder than the next
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { loadGame } from '../helpers/load-game.js';

const ROOT = path.resolve(process.cwd());
const { BIKE_MODELS, Traffic } = loadGame(undefined, []);
const read = name => readFileSync(path.join(ROOT, 'js', name), 'utf8');
const Sound = (0, eval)(`(function () { ${read('sound.js')}\n${read('motors.js')}\nreturn Sound; })()`);
const box = { Math, Object, Float32Array, Float64Array };
box.globalThis = box;
vm.runInNewContext(read('audio/enginemodel.js'), box);
const Model = box.EngineModel, RATE = 48000;

// `seconds` of a motor held at `rpm` and `load`, after it has settled
function hold(motor, rpm, load, seconds = 0.5) {
    const engine = new Model(RATE, motor), block = new Float32Array(128), out = [];
    for (let i = 0; i < 0.4 * RATE / 128; i++) engine.process(block, rpm, load);
    for (let i = 0; i < seconds * RATE / 128; i++) { engine.process(block, rpm, load); out.push(...block); }
    return out;
}
const rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
// How strong the k-th order of the cycle is (k times in two turns of the crank)
function order(a, rpm, k) {
    const w = 2 * Math.PI * k * rpm / 120 / RATE;
    let re = 0, im = 0;
    a.forEach((x, i) => { const hann = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / a.length); re += x * hann * Math.cos(w * i); im += x * hann * Math.sin(w * i); });
    return Math.hypot(re, im);
}

describe('the engines', () => {
    // An evenly firing engine of n cylinders sounds at n per cycle and its multiples; what lies between is its unevenness
    test.each([['triple', 3], ['four', 4], ['carsix', 6]])('the %s is heard at order %i, over every order that is no multiple of it', (name, n) => {
        const motor = Sound.MOTORS[name], rpm = motor.top * 0.6, a = hold(motor, rpm, 0.8);
        const own = order(a, rpm, n);
        for (let k = 1; k < 2 * n; k++) if (k % n) expect(order(a, rpm, k)).toBeLessThan(own * 0.6);
    });

    test('a single, a big V-twin and a V4 are heard once a cycle, a four is not', () => {
        const share = name => {
            const motor = Sound.MOTORS[name], rpm = motor.top * 0.5, a = hold(motor, rpm, 0.6);
            const all = Array.from({ length: 12 }, (_, i) => order(a, rpm, i + 1));
            return all[0] / Math.max(...all);
        };
        const four = share('four');
        for (const name of ['single', 'vtwin45', 'v4twin']) expect(share(name)).toBeGreaterThan(four * 2);
    });

    test('every bike and every kind of car has a motor whose facts are in range', () => {
        for (const id of Object.keys(BIKE_MODELS)) expect(Sound.MOTORS[Sound.motorName(id, BIKE_MODELS[id].engine)]).toBeTruthy();
        for (const kind of Object.keys(Traffic.KINDS)) expect([kind, !!Sound.MOTORS[kind]]).toEqual([kind, true]);
        for (const [name, m] of Object.entries(Sound.MOTORS)) {
            expect([name, m.top > m.idle * 2, m.fire.every(a => a >= 0 && a < 720)]).toEqual([name, true, true]);
            expect(m.pipes.flat().sort((a, b) => a - b)).toEqual(m.fire.map((_, i) => i));
        }
    });

    test('no motor is silent, over full scale or much louder than another, and all are louder on the throttle than at idle', () => {
        const loud = {};
        for (const [name, m] of Object.entries(Sound.MOTORS)) {
            const full = hold(m, m.top * 0.8, 1, 0.25), idle = hold(m, m.idle, 0, 0.25);
            loud[name] = rms(full);
            expect(full.concat(idle).every(x => Number.isFinite(x) && Math.abs(x) <= 1)).toBe(true);
            expect(Math.abs(full.reduce((s, x) => s + x, 0) / full.length)).toBeLessThan(0.01);
            expect(rms(idle)).toBeGreaterThan(0.005);
            expect(rms(full)).toBeGreaterThan(rms(idle) * 1.2);
        }
        const all = Object.values(loud);
        expect(Math.max(...all) / Math.min(...all)).toBeLessThan(2);
    });
});
