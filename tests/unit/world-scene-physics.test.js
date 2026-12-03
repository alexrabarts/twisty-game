/**
 * @jest-environment node
 */
// The cinematic scenes ride the bikes by their real physics (the owner, 2026-11-30: "on the cinematic scenes, can we
// make the bikes use their real physics so their movements look more natural?"; .agent/system/world.md, "The scenes
// ride the physics").
//
// The end of a leg on two stops (tests/helpers/world-end-shot.mjs, its own node process, with five riders kept up): the
// ride is the physics' (EndShot.rideByPhysics), every bike parks in its bay, no bike falls (the physics' own rules), no
// bike is snapped onto its bay, no step in lean, speed or heading between two frames a bike could not make, and a foot
// down whenever a bike stands. The start of a leg from its bays on two legs: every crew bike's pull-out is the physics'
// (LegStart.pullTrack), from a stand, with no fall, along its way, its lean and heading with no step, and the lane takes
// it on at its end with no step (LegStart.pullOut).
import { describe, test, expect } from '@jest/globals';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const RUN = fileURLToPath(new URL('../helpers/world-end-shot.mjs', import.meta.url));
const END_STAGES = ['airolo-lookout', 'susten-gadmen'];
const START_STAGES = ['lookout-andermatt', 'guttannen-grimsel'];
// The most a bike's lean (rad), speed (m/s) and heading (degrees) change in one frame at 60 Hz: about 3 rad/s of lean,
// 120 degrees a second of turn at walking pace; the speed's step is the physics' own stop with a foot down, from under
// footDownSpeed (1 m/s) to nought in a frame (Vehicle.updateWorldSpeed), which moves the bike no more than 1.7 cm
const STEP = { lean: 0.05, speed: 1.0, headingDeg: 2 };

describe('the end of a leg rides the physics', () => {
    for (const id of END_STAGES) {
        test(id, async () => {
            const { stdout } = await promisify(execFile)(process.execPath, [RUN, id, 'kept'], { maxBuffer: 1 << 26 });
            const out = JSON.parse(stdout);
            console.log(JSON.stringify({ stage: id, physics: out.physics, playerParkedS: out.playerParkedS, allParkedS: out.allParkedS }));
            expect(out.problems).toEqual([]);
            const p = out.physics;
            expect(p.on).toBe(true);
            expect(p.fallback).toBeNull();
            expect(p.trips).toBe(0);
            expect(p.snaps).toBe(0);
            expect(p.leanStepMost).toBeLessThan(STEP.lean);
            expect(p.speedStepMost).toBeLessThan(STEP.speed);
            expect(p.headingStepMostDeg).toBeLessThan(STEP.headingDeg);
            expect(p.standingNoFoot).toBe(0);
        }, 600000);
    }
});

describe('the start of a leg from its bays rides the physics', () => {
    const game = loadGame(undefined, []);
    const { THREE, WorldEnvironment, LegStart } = game;
    for (const id of START_STAGES) {
        test(id, async () => {
            const { fetchFn } = diskFetch();
            const env = await WorldEnvironment.load(new THREE.Scene(), { id, fetchFn, models: null, digest: async () => '0' });
            env.scenery.buildTile = () => null;
            await LegStart.loadPrevious(env);
            // (the land in round the start, and the bays chosen again on it, as Game.initializeWorld does)
            const start = env.startPosition();
            await env.streamer.settle(start, env.startS);
            env.update(start, env.startS, null, Infinity);
            await env.streamer.settle(start, env.startS);
            env.legStartPose = undefined;
            const bays = LegStart.crewBays(env, 5);
            expect(bays.length).toBeGreaterThan(0);
            const report = [];
            // (the physics' pull-out of each bay, LegStart.pullTrack: the game draws it only with LegStart.PULL_PHYSICS)
            for (const bay of bays) bay.track = LegStart.pullTrack(env, bay);
            for (const bay of bays) {
                const tr = bay.track;
                expect(tr).toBeTruthy();
                expect(tr.trips).toBe(0);
                expect(tr.speed[0]).toBe(0);
                let lean = 0, heading = 0;
                for (let i = 1; i < tr.n; i++) {
                    lean = Math.max(lean, Math.abs(tr.lean[i] - tr.lean[i - 1]));
                    heading = Math.max(heading, Math.abs(Math.atan2(Math.sin(tr.heading[i] - tr.heading[i - 1]), Math.cos(tr.heading[i] - tr.heading[i - 1]))) * 180 / Math.PI);
                }
                // (it reaches the lane: the end of its way, off it by no more than the hand-over takes up)
                const last = tr.n - 1, off = Math.hypot(tr.x[last] - tr.end.x, tr.z[last] - tr.end.z);
                // The hand-over: drawn by pullOut just before and at its end, against the lane's own pose there
                const route = env.route, keep = game.Route.keepRight(1);
                const laneAt = (s) => {
                    const p = route.sample(s, {}), w = keep * p.width / 4;
                    return { x: p.x + w * Math.cos(p.heading), y: p.y, z: p.z - w * Math.sin(p.heading), heading: p.heading };
                };
                let jump = 0, prev = null;
                for (let s = bay.s0 - 1; s <= bay.s0 + bay.runM + 1; s += 0.05) {
                    const at = laneAt(s);
                    if (!LegStart.pullOut(bay, s, at)) Object.assign(at, laneAt(s));
                    if (prev) jump = Math.max(jump, Math.hypot(at.x - prev.x, at.z - prev.z));
                    prev = at;
                }
                report.push({ slot: bay.slot, frames: tr.n, leanStep: +lean.toFixed(3), headingStepDeg: +heading.toFixed(2), endOffM: +off.toFixed(2), handJumpM: +jump.toFixed(3), leanMostDeg: +(Math.max(...tr.lean.map(Math.abs)) * 180 / Math.PI).toFixed(1) });
                expect(lean).toBeLessThan(STEP.lean);
                expect(heading).toBeLessThan(STEP.headingDeg);
                expect(off).toBeLessThan(1.0);
                // (0.05 m of ride a step: no more than a few times that on the drawn bike)
                expect(jump).toBeLessThan(0.3);
            }
            console.log(JSON.stringify({ stage: id, bays: report }));
        }, 600000);
    }
});
