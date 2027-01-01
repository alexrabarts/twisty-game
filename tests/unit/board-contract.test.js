// The server's limits (functions/lib/boards.js) agree with what the game can do. functions/ is deployed alone and
// cannot load the game's scripts, so its numbers are bound to the game's source here.
import { describe, test, expect } from '@jest/globals';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const boards = require('../../functions/lib/boards.js');

describe('the limits come from what the game can do', () => {
    test('the floor speed is above the fastest bike on the fastest character', () => {
        const source = readFileSync(new URL('../../js/vehicle.js', import.meta.url), 'utf8');
        const multipliers = [...source.matchAll(/maxSpeed:\s*([0-9.]+),/g)].map(match => Number(match[1]));
        const baseSpeed = Number(/this\.maxSpeed = (\d+);/.exec(source)[1]);
        const fastest = Math.max(...multipliers) * baseSpeed;
        expect(fastest).toBeCloseTo(74.8, 6);
        expect(boards.FLOOR_SPEED).toBeGreaterThanOrEqual(1.1 * fastest - 1e-9);
    });

    // The server lets a bike leave timing lines out only where the game lets it ride across the land (Game.roaming)
    test('the bikes that go where they like are the game\'s, at their top speed', () => {
        const source = readFileSync(new URL('../../js/vehicle.js', import.meta.url), 'utf8');
        const rows = [...source.matchAll(/^\s+(bike\w+): \{.*pedal: 'trail'.*topMs: ([0-9.]+)/gm)].map(m => [m[1], Number(m[2])]);
        expect(rows.length).toBeGreaterThan(0);
        expect(Object.fromEntries(rows)).toEqual({ ...boards.ROAMS });
    });

    test('an honest ride over the smallest allowed gate gap is never under the gate floor', () => {
        expect(boards.LONG.minGateMs).toBeLessThanOrEqual(500 / boards.FLOOR_SPEED * 1000);
    });

    // A restart adds nothing to the clock on either side: a crash costs the pick-up the rider is seen to play
    // (Vehicle.PICKUP), so a board time is the ride its ghost shows. The game holds no penalty in its clock, the server
    // raises no floor for a restart, and a trace of the version the game records adds none
    test('a restart adds no time on the client, on the server and in the ghost trace', () => {
        const source = readFileSync(new URL('../../js/main.js', import.meta.url), 'utf8');
        expect(source).not.toMatch(/penaltyMs|RESTART_PENALTY/);
        expect([boards.LONG.penaltyMs, boards.WORLD.penaltyMs]).toEqual([0, 0]);
        const GhostTrace = require('../../functions/lib/ghosttrace.js');
        expect(GhostTrace.PENALTY_MS[GhostTrace.VERSION]).toBe(0);
    });

    test('the server session lasts longer than the slowest run it accepts', () => {
        expect(boards.LONG.ttlMs).toBeGreaterThan(boards.LONG.maxTotalMs);
        expect(boards.LEGACY.ttlMs).toBeGreaterThan(boards.LEGACY.maxTimeMs);
    });
});
