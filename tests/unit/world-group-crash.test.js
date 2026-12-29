/**
 * @jest-environment node
 */
// The group and a player who falls (CrewGroup.help, gather; .agent/system/group.md). The owner: "if you crash, have the
// group pull up ahead of you, not behind". On the real Tremola, as tests/unit/world-group.test.js rides.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { groupRide } from '../helpers/world-group.js';

const game = loadGame(undefined, []);
const { THREE, Traffic, WorldEnvironment, CHARACTERS } = game, H = Traffic.GROUP.help;
let env, route;
beforeAll(async () => {
    env = await WorldEnvironment.load(new THREE.Scene(), { id: 'tremola', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
    env.scenery.buildTile = () => null;
    route = env.route;
}, 300000);
const sOf = v => route.fromUnits(v.currentSegment + v.segmentProgress);
const FALL_S = 9, UP_S = 17, GO_S = 22;

// The player falls after FALL_S, `aside` metres to its left of its line; the restart puts it down at UP_S and it rides at
// GO_S. Three of the crew start behind it, two ahead
function fall(s, aside, seed) {
    const seen = { behindAtUp: 0, passed: 0, stood: null, worst: Infinity, last: null };
    let fellAt = null, nextTo = Infinity, started = null;
    const ride = groupRide(game, env, {
        rider: CHARACTERS.find(c => c.place === 3), seed, at: [s + 60, s + 30, s - 25, s - 50, s - 90], player: { s, pace: t => (t < FALL_S || t > GO_S ? 13 : 0) }, seconds: 75,
        onFrame: ({ t, traffic, riders, proxy, mine, playerS }) => {
            if (!started) started = new Map(riders.map(r => [r, sOf(r) < playerS]));
            if (t >= FALL_S && !fellAt) {
                fellAt = playerS;
                mine.crashed = true;
                seen.behindAtFall = riders.filter(r => sOf(r) < playerS).length;
            }
            // (the bike slides to a stop)
            if (fellAt && t < UP_S) {
                const yaw = proxy.bikeGroup.rotation.y;
                mine.position = proxy.bikeGroup.position.clone().add(new THREE.Vector3(Math.cos(yaw) * aside, 0, -Math.sin(yaw) * aside));
            }
            if (mine.crashed && t < UP_S) for (const r of riders) if (Math.abs(sOf(r) - playerS) < 6) nextTo = Math.min(nextTo, Math.hypot(r.bikeGroup.position.x - mine.position.x, r.bikeGroup.position.z - mine.position.z));
            if (t >= UP_S && mine.crashed) {
                seen.passed = riders.filter(r => sOf(r) > playerS && sOf(r) < playerS + 120).length;
                mine.crashed = false;
                mine.position = proxy.bikeGroup.position;
                traffic.clearAround(route.toUnits(playerS), 3);
                seen.far = riders.filter(r => sOf(r) > playerS + H.aheadM).length;
                seen.stood = riders.filter(r => sOf(r) < playerS + H.aheadM).map(r => ({ ahead: sOf(r) - playerS, state: r.ride.state, half: route.sample(sOf(r), {}).width / 2, lateral: route.project(r.bikeGroup.position.x, r.bikeGroup.position.z, null, {}).lateral })).sort((a, b) => a.ahead - b.ahead);
            }
            seen.last = riders.map(r => ({ behind: playerS - sOf(r), state: r.ride.state }));
        }
    });
    return { ...seen, nextTo, overlaps: ride.overlaps.filter(o => !(o.a === 'player' || o.b === 'player') || o.t > GO_S), all: ride.overlaps };
}

describe('a player who falls', () => {
    for (const [name, s, aside] of [['on its lane, on the open road', 1500, 0], ['off to the right of it', 1500, -2.2], ['toward the middle', 4600, 1.2], ['before a hairpin', 3300, 0]]) {
        test(`${name}: the group stops ahead of it, and falls in behind once it has ridden by`, () => {
            const seen = fall(s, aside, 11);
            if (process.env.SHOW) console.log(name, JSON.stringify(seen));
            expect(seen.behindAtFall).toBeGreaterThan(0);
            // Nobody rode into what lay on the road
            expect(seen.nextTo).toBeGreaterThan(1);
            expect(seen.stood.length).toBeGreaterThanOrEqual(seen.behindAtFall);
            // All stand ahead, in a row at the edge of the road, once the player is put down
            expect(seen.stood.map(r => r.state)).toEqual(Array(seen.stood.length).fill('wait'));
            seen.stood.forEach((r, k) => {
                expect(r.ahead).toBeCloseTo(H.firstM + H.gapM * k, 0);
                expect(Math.abs(r.lateral)).toBeLessThan(r.half - 0.35);
            });
            // And they ride on after it
            expect(seen.last.filter(r => r.state === 'wait')).toEqual([]);
            expect(seen.last.some(r => r.behind > 0)).toBe(true);
            expect(seen.overlaps).toEqual([]);
        }, 120000);
    }

    test('a player who only stops is stood behind, as before', () => {
        let held = 0;
        groupRide(game, env, {
            rider: CHARACTERS.find(c => c.place === 3), seed: 11, at: [1560, 1530, 1475, 1450, 1410], player: { s: 1500, pace: t => (t < 5 ? 13 : 0) }, seconds: 25,
            onFrame: ({ riders, playerS, t }) => { if (t > 20) held = riders.filter(r => sOf(r) < playerS && r.ride.state === 'hold').length; }
        });
        expect(held).toBeGreaterThan(0);
    }, 120000);
});
