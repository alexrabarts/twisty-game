/**
 * @jest-environment node
 */
// A ghost's trace of a real ride: the real Vehicle on the streamed Tremola stage, ridden at the advised pace by the
// world pilot (tests/helpers/world-rider.js), the drawn bike's pose recorded every frame as Game.stepGhost records
// it. The trace is a sample every 100 ms, packs small, reads back, and passes the server's rule against the board's
// timing lines (functions/world-gates.json) with the run's own gate and finish times; the same trace moved off the
// road at a gate does not.
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { rideSpan, advisedPace } from '../helpers/world-rider.js';
import { loadGhostTrace } from '../helpers/ghost.js';

const GhostTrace = loadGhostTrace();
const game = loadGame(undefined, []);
const { THREE, WorldEnvironment } = game;
const BOARD = 'world-tremola-v1';
const gates = JSON.parse(readFileSync(new URL('../../functions/world-gates.json', import.meta.url), 'utf8'));
const STEP_MS = 1000 / 60;

describe('a ghost of a ridden stage', () => {
    test('the trace of the Tremola at the advised pace packs small and passes the server\'s rule', async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'tremola', fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const rec = new GhostTrace.Recorder({ boardId: BOARD, rider: 'tim', bike: 'cb500' });
        const pose = v => ({ x: v.group.position.x, y: v.group.position.y, z: v.group.position.z, yaw: v.group.rotation.y, pitch: v.group.rotation.x, roll: v.group.rotation.z });
        let last = null, lastMs = 0;
        const ride = await rideSpan(game, env, {
            s0: env.startS, s1: Infinity, speed: advisedPace(game, env, 24), most: 60 * 1500,
            watch: (v, tick) => {
                if (tick === 0) rec.step(0, pose(v));
                lastMs = (tick + 1) * STEP_MS;
                last = pose(v);
                rec.step(lastMs, last);
            }
        });
        expect([ride.crashed, ride.cut, ride.cause]).toEqual([false, false, null]);
        const times = ride.stations.map(st => Math.round(st.tick * STEP_MS));
        const finishTime = times[times.length - 1];
        const trace = rec.finish(ride.ticks * STEP_MS, last, { timeMs: finishTime, gates: times.slice(0, -1) });
        const bytes = GhostTrace.pack(trace);
        const perTenMinutes = bytes.length / (trace.endMs / 600000);
        console.log(`the Tremola in ${(finishTime / 1000).toFixed(1)} s: ${trace.x.length} samples, ${bytes.length} bytes (${(bytes.length / trace.x.length).toFixed(2)} a sample; ${(perTenMinutes / 1000).toFixed(1)} KB for 10 minutes)`);
        expect(lastMs).toBeCloseTo(ride.ticks * STEP_MS, 6);
        expect(trace.x.length).toBe(GhostTrace.expectedCount(trace.endMs));
        expect(perTenMinutes).toBeLessThan(40000);
        const back = GhostTrace.unpack(bytes);
        const run = { boardId: BOARD, finishTime, restarts: 0, checkpointTimes: times.slice(0, -1), penaltyMs: 5000, bike: 'cb500' };
        expect(GhostTrace.validate(back, run, gates[BOARD])).toBeNull();
        // The same ride 40 m off its line around gate 3 (a way round it) is not the run's
        const moved = GhostTrace.unpack(bytes);
        const at = Math.round(GhostTrace.rideMs(moved, run.checkpointTimes[2]) / 100);
        for (let i = at - 600; i < at + 600; i++) moved.z[i] += 40 * Math.min(1, (600 - Math.abs(i - at)) / 300);
        expect(GhostTrace.validate(moved, run, gates[BOARD])).toMatch(/gate 3/);
        // And the ghost rides the trace back: at each gate's time it stands within the road's reach of the gate
        const p = {};
        run.checkpointTimes.forEach((ms, k) => {
            GhostTrace.pose(back, ms, p);
            const g = gates[BOARD].gates[k];
            expect(Math.hypot(p.x - g[0], p.z - g[2])).toBeLessThan(15);
        });
    }, 1200000);
});
