// The bikes the game rides into a stop go through no vehicle (the owner, 2026-12-31: "when we transition to the cut
// scene, the bike rides through other vehicles"): on every stage with a stop at its end, cars, motorcycles and cyclists are
// put round the turn-in and in the group's lane, 16 ways each (tests/helpers/world-scene-traffic.mjs)
import { describe, test, expect } from '@jest/globals';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { stagesFor } from '../helpers/world-stages.js';

const helper = fileURLToPath(new URL('../helpers/world-scene-traffic.mjs', import.meta.url));
const run = promisify(execFile);

describe('the ride into a stop is clear of the traffic', () => {
    test.each(stagesFor())('%s', async (id) => {
        const { stdout } = await run(process.execPath, [helper, id], { maxBuffer: 1 << 26, env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=3000' } });
        const read = JSON.parse(stdout.trim().split('\n').pop());
        if (read.error === 'no stop') return;
        expect(read.vehicles).toBeGreaterThan(15);
        expect(read.problems).toEqual([]);
        expect(read.parked).toEqual([]);
        // (one that no drive keeps clear, level with a bike as the game takes over, is taken off the road: seldom one in the
        // camera's view)
        expect(read.seenTaken).toBeLessThanOrEqual(1);
    }, 300000);
});
