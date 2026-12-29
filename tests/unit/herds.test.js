// The cattle beside the ride (js/world/herds.js). Held here, on tiles built in memory:
//   - a herd stands only where the rule says: on grass between two heights, on gentle ground, past RULE.rideMinM of every
//     road and with its middle within RULE.rideMaxM of the ride, clear of woods, houses and water, no two cows in one
//     place, and the same tile gives the same herds
//   - a cow near the bike is solid, and what was solid before it still is
import { describe, test, expect } from '@jest/globals';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';

const { WorldData } = loadGame();
const { Herds, HerdRule } = new Function('THREE', 'WorldData', 'LandShade', `${loadScript('world/herds.js')}\nreturn { Herds, HerdRule };`)(realThree(), WorldData, undefined);
const N = WorldData.TILE_N, CELL = WorldData.CELL_M, M = WorldData.TILE_M, R = HerdRule.RULE;

const tileAt = (tx, { base = 1600, steep = 0 } = {}) => {
    const heights = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) heights[j * N + i] = base + i * CELL * (0.02 + steep);
    return { key: `${tx},0`, tx, tz: 0, heights, zones: new Uint8Array(N * N).fill(WorldData.ZONE.terrain) };
};
const grass = (cls = 5) => new Uint8Array(WorldData.COVER_N ** 2).fill(cls);
// A straight ride along z in the middle of each tile, 8 m wide
const past = x => Math.abs(((x % M) + M) % M - M / 2) - 4;
const ctx = (more = {}) => ({ clearance: (x, z, reach) => Math.min(reach, past(x)), ride: (x, z, reach) => (past(x) < reach ? { past: past(x), y: 1600 + (M / 2) * 0.02 } : null), ...more });
const all = (options, cover = grass(), c = ctx()) => Array.from({ length: 24 }, (_, tx) => HerdRule.herds(tileAt(tx, options), cover, c)).flat();

describe('where the cattle stand', () => {
    test('some tiles have a herd, not all, and every cow keeps the rule', () => {
        const herds = all();
        expect(herds.length).toBeGreaterThan(5);
        expect(herds.length).toBeLessThan(24 * (M / R.cellM) ** 2 * (R.share + 0.1));
        for (const herd of herds) {
            expect(herd.cows.length).toBeGreaterThanOrEqual(R.least);
            expect(herd.cows.length).toBeLessThanOrEqual(R.most);
            expect(past(herd.x)).toBeLessThanOrEqual(R.rideMaxM);
            herd.cows.forEach((a, k) => {
                expect(past(a.x)).toBeGreaterThanOrEqual(R.rideMinM);
                expect(Math.hypot(a.x - herd.x, a.z - herd.z)).toBeLessThanOrEqual(R.spreadM / 2 + 1e-6);
                for (const b of herd.cows.slice(k + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(R.apartM);
            });
        }
        expect(new Set(herds.flatMap(h => h.cows.map(c => c.pose))).size).toBe(Herds.POSES.length);
        expect(JSON.stringify(all())).toBe(JSON.stringify(herds));
    });

    test('none in a wood, a town, on scree, high up, low down, on a steep hill, or where the place is not free', () => {
        for (const cls of [1, 2, 3, 4, 6, 7, 8]) expect(all({}, grass(cls))).toHaveLength(0);
        expect(all({ base: 2500 })).toHaveLength(0);
        expect(all({ base: 300 })).toHaveLength(0);
        expect(all({ steep: 0.5 })).toHaveLength(0);
        expect(all({}, grass(), ctx({ free: () => false }))).toHaveLength(0);
        // (nor far over the ride or under it, where nobody on it sees them)
        expect(all({}, grass(), ctx({ ride: () => ({ past: 20, y: 1500 }) }))).toHaveLength(0);
    });

    test('a house keeps them off by its own size and more', () => {
        const near = Herds.houseIndex([{ x: 63, z: 0, w: 30, d: 40 }]);
        expect(near(63 + 25 + 11, 0, 12)).toBe(true);
        expect(near(63 + 25 + 13, 0, 12)).toBe(false);
    });
});

test('a cow is solid beside what already was', () => {
    const house = { label: 'house' }, env = { scenery: { props: { at: x => (x > 100 ? house : null) } } };
    const herds = Object.assign(Object.create(Herds.prototype), { env, solids: [{ x: 10, z: 5, heading: Math.PI / 2, along: 2.2, across: 0.8, label: 'cow' }] });
    herds.addSolids();
    herds.addSolids();
    const at = env.scenery.props.at;
    expect(at(11, 5).label).toBe('cow');
    expect(at(10, 6)).toBe(null);
    expect(at(10, 6, 0.7).label).toBe('cow');
    expect(at(120, 5)).toBe(house);
});
