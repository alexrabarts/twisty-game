// A high waterfall (js/world/veil.js): which mapped falls are drawn as one, and where the water hangs. And the rule that
// keeps trees off a face as steep as the one it falls down (TerrainMesh.sheerAt)
import { describe, test, expect } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';

const THREE = realThree();
const { Veil, Streams } = new Function('THREE', `const LandShade = { noise: () => 0.5 }, WorldData = { TILE_M: 512 };\n${loadScript('world/streams.js')}\n${loadScript('world/veil.js')}\nreturn { Veil, Streams };`)(THREE);
const { TerrainMesh } = loadGame();

// A brook that runs along a shelf 300 m up, falls down a wall 10 m thick, and runs on
function brook(drop) {
    const y = [drop + 2, drop + 1, drop, drop * 0.66, drop * 0.33, 0, -1, -2], x = [-60, -40, 0, 3, 6, 10, 40, 60], n = y.length;
    return { n, x, y, z: x.map(() => 0), width: y.map(() => 6), fall: y.map((_, i) => (i === 2 ? 1 : 0)), slope: y.map((_, i) => (i >= 2 && i <= 5 ? 20 : 0.05)) };
}
const wall = drop => (x) => (x <= 0 ? drop : x >= 10 ? 0 : drop * (1 - x / 10));

describe('a high waterfall', () => {
    test('a fall of 150 m is a veil and a lower one stays a strip on the land', () => {
        expect(Veil.find([brook(300)]).map(f => [f.from, f.to, f.drop])).toEqual([[2, 5, 300]]);
        expect(Veil.find([brook(140)])).toEqual([]);
        const run = brook(300);
        Veil.mark(Veil.find([run]));
        expect([...run.veiled]).toEqual([0, 0, 1, 1, 1, 1, 0, 0]);
    });

    test('the water comes down from the lip to the foot, in front of the rock all the way', () => {
        const [fall] = Veil.find([brook(300)]), rows = Veil.path(fall, wall(300));
        expect([rows[0].y, rows.at(-1).y]).toEqual([300, 0]);
        rows.forEach((r, k) => {
            if (k) expect(r.y).toBeLessThan(rows[k - 1].y);
            expect(wall(300)(r.x)).toBeLessThanOrEqual(r.y + 0.31);
        });
        expect(Veil.path(fall, () => null)).toBeNull();
    });

    test('it gathers speed as a thing that falls does, and then no more', () => {
        expect(Veil.seconds(4.905)).toBeCloseTo(1, 6);
        const late = [100, 200, 300].map(Veil.seconds);
        expect(late[2] - late[1]).toBeCloseTo(100 / Veil.RULE.fastMs, 6);
        expect(late[1] - late[0]).toBeCloseTo(100 / Veil.RULE.fastMs, 6);
    });

    test('the shipped brooks have the one over Lauterbrunnen', () => {
        const folder = new URL('../../assets/streams/', import.meta.url), found = {};
        for (const file of readdirSync(folder).filter(name => name.endsWith('.json'))) for (const fall of Veil.find(Streams.lateSummer(Streams.decode(JSON.parse(readFileSync(new URL(file, folder), 'utf8')))))) (found[file] = found[file] || []).push(fall);
        const there = (found['oberland.json'] || []).find(f => Math.hypot(f.foot[0] + 52215, f.foot[2] - 5080) < 30);
        expect(there.drop).toBeGreaterThan(250);
    });
});

describe('a face too steep for trees', () => {
    test('is told by the land beside it, and by this tile\'s alone', () => {
        const slope = k => (x) => (x < 0 || x > 512 ? null : x * k);
        expect(TerrainMesh.sheerAt(0, 0, 200, 200, slope(1.4))).toBe(false);
        expect(TerrainMesh.sheerAt(0, 0, 200, 200, slope(1.8))).toBe(true);
        // (at the tile's edge it reads inwards, where there is land)
        expect(TerrainMesh.sheerAt(0, 0, 511, 200, slope(1.8))).toBe(true);
        expect(TerrainMesh.sheerAt(0, 0, 200, 200, () => null)).toBe(false);
    });
});
