// A stuck bike goes back on the road by itself, and the pause panel has a button for it. The owner, 26 December 2026:
// "sometimes the bike gets stuck. could we add a button to reset on the road, or better detect it's stuck and
// automatically put it back on the road?"
import { describe, test, expect, jest } from '@jest/globals';
import { loadScript } from '../helpers/load-game.js';
import { gameMethods } from '../helpers/load-game.js';

const StuckWatch = new Function(`${loadScript('world/stuck.js')}\nreturn StuckWatch;`)();
const DT = 1 / 60, R = StuckWatch.RULE;
// The seconds until it says stuck, or null within `most`
const until = (of, most = 20) => {
    const watch = new StuckWatch();
    for (let i = 0; i < most * 60; i++) {
        const { x = 0, y = 0, z = 0, throttle = 1, brake = 0, free = true } = of(i * DT);
        if (watch.step({ x, y, z }, throttle, brake, free, DT)) return (i + 1) * DT;
    }
    return null;
};

describe('stuck', () => {
    test('the throttle held against a wall', () => expect(until(() => ({}))).toBeCloseTo(R.afterS, 1));
    test('a bike that climbs a bank and slides back, again and again', () => expect(until(t => ({ x: Math.sin(t * 2) }))).toBeLessThan(5));
    test('the throttle blipped, with short gaps', () => expect(until(t => ({ throttle: t % 1 < 0.6 ? 1 : 0 }))).toBeLessThan(7));
});

describe('not stuck', () => {
    test('a bike that stands with no throttle', () => expect(until(() => ({ throttle: 0 }))).toBeNull());
    test('a bike that pulls away, however slowly', () => expect(until(t => ({ x: t }))).toBeNull());
    test('a burnout on the brake', () => expect(until(() => ({ brake: 1 }))).toBeNull());
    test('a crashed bike, a bike being picked up, a bike the drone left', () => expect(until(() => ({ free: false }))).toBeNull());
    test('the throttle opened for a second now and then', () => expect(until(t => ({ throttle: t % 4 < 1 ? 1 : 0 }))).toBeNull());
});

describe('the game', () => {
    const game = () => {
        const self = { vehicle: { position: { x: 5, y: 0, z: 5 }, crashed: false, pickup: null, isJumping: false }, environment: { isWorld: true }, restartFromCheckpoint: jest.fn() };
        const callout = jest.fn();
        return Object.assign(self, gameMethods(['watchStuck'], self, { StuckWatch, showCallout: callout }), { callout });
    };

    test('puts the bike back once and says so', () => {
        const g = game();
        for (let i = 0; i < 60 * 3.2; i++) g.watchStuck(DT, 1, 0, true);
        expect(g.restartFromCheckpoint.mock.calls).toEqual([['stuck']]);
        expect(g.callout.mock.calls[0][0]).toBe('Back on the road');
    });

    test('stuck again in the same place, it goes back further along the road', () => {
        const g = game();
        for (let i = 0; i < 60 * 6.5; i++) g.watchStuck(DT, 1, 0, true);
        expect(g.restartFromCheckpoint).toHaveBeenCalledTimes(2);
        expect(g.worldCrashStreak).toBeGreaterThanOrEqual(2);
    });
});
