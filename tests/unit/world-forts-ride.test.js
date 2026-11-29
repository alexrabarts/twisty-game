/**
 * @jest-environment node
 */
// The forts' solid pieces (js/world/forts.js, SOLIDS) stop a bike: a real Vehicle ridden straight at each of the two
// shelters, the hut and the gun position at 8 and 15 m/s, from 10 m in front of it across the land (from 25 m the gun position, on a steep bank, was out of reach of a bike on the grass), crashes or stops
// at its face and never passes through it (.agent/system/world.md, "The track to the forts")
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame, loadScript } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const game = loadGame();
const { THREE, WorldEnvironment, Vehicle } = game;
const { WorldForts } = new Function('THREE', `${loadScript('world/forts.js')}\nreturn { WorldForts };`)(THREE);
const DT = 1 / 60, G = 9.81;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

let env, forts;
beforeAll(async () => {
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'andermatt-goeschenen', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    const p = { x: -400, y: 1797, z: -1550 };
    const s = env.route.sArray[env.ground.locate(p.x, p.z, null, {}).index];
    env.update(p, s, null, Infinity);
    await env.streamer.settle(p, s);
    // (the model's parts are not needed to stand them: their footprints are the forts' own table)
    const nodes = [...new Set(WorldForts.SITES['andermatt-goeschenen'].map(site => site.node))];
    forts = new WorldForts(env, { meshes: new Map(nodes.map(n => [n, []])) });
    expect(forts.place()).toBe(true);
}, 600000);

// Rides at `speed` toward the middle of solid `w` from 10 m out along its front's normal: {crashed, stopped, through,
// deepest} (how far past its face the bike's middle ever went, metres)
function ride(w, speed) {
    // (in front of it: the model's front is its -z, turned by the heading)
    const fx = -Math.sin(w.heading), fz = -Math.cos(w.heading);
    const face = { x: w.x + fx * w.along / 2, z: w.z + fz * w.along / 2 };
    const start = { x: face.x + fx * 10, z: face.z + fz * 10 };
    const v = new Vehicle(new THREE.Scene(), null);
    v.environment = env;
    v.position.set(start.x, 0, start.z);
    v.yawAngle = Math.atan2(-fx, -fz);
    v.findNearestRoadSegment();
    v.position.y = env.ground.groundY(start.x, start.z, null, false, {});
    v.speed = speed;
    const out = { crashed: false, stopped: false, through: false, deepest: -Infinity };
    for (let tick = 0; tick < 60 * 15; tick++) {
        const err = wrap(Math.atan2(w.x - v.position.x, w.z - v.position.z) - v.yawAngle);
        const want = Math.max(-0.2, Math.min(0.2, 2 * Math.sin(err) / 10));
        const lean = -Math.sign(want) * Math.atan(v.speed * v.speed * Math.abs(want) / G);
        v.update(DT, Math.max(-1, Math.min(1, (v.leanAngle - lean) * 8)), v.speed < speed ? 1 : 0, 0, 0);
        // (how far past the face toward the middle and beyond, along the approach)
        const past = (face.x - v.position.x) * fx + (face.z - v.position.z) * fz;
        out.deepest = Math.max(out.deepest, past);
        if (past > w.along) out.through = true;
        if (v.crashed) { out.crashed = true; out.cause = v.crashCause; break; }
        if (v.speed < 0.2 && past > -3) { out.stopped = true; break; }
    }
    return out;
}

describe('the forts\' solid pieces stop a bike', () => {
    test('there are four: two shelters, the hut and the gun position', () => {
        expect(forts.solids.map(w => w.label).sort()).toEqual(['bunker', 'bunker', 'gun position', 'hut']);
    });

    test.each([8, 15])('at %i m/s straight at each, the bike crashes or stops at its face and never passes through', speed => {
        for (const w of forts.solids) {
            const out = ride(w, speed);
            if (out.through || !(out.crashed || out.stopped) || !(out.deepest < 1.5)) throw new Error(JSON.stringify({ label: w.label, speed, ...out, cause: null }));
            expect([w.label, out.through]).toEqual([w.label, false]);
            expect([w.label, out.crashed || out.stopped]).toEqual([w.label, true]);
            // (stopped within a bike's length of its face, not inside it)
            expect([w.label, out.deepest < 1.5]).toEqual([w.label, true]);
        }
    }, 300000);
});
