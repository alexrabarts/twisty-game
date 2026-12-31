// The yards and fences placed by rule (js/world/farmyard.js). Held here, on houses and land made in memory:
//   - firewood stands against a flank and a bench beside the front door, with its back in the wall's face and clear of
//     the door, and the same house always has the same
//   - neither stands on land that is not level or not free
//   - a fence keeps beside the ride, breaks where it may not stand, and is never a stump of a few posts
//   - each is solid to the bike, and what was solid before it still is
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame, loadScript, realThree } from '../helpers/load-game.js';

const { WorldData, ModelFade, FadeLevels } = loadGame();
const { Farmyard, YardRule } = new Function('THREE', 'WorldData', 'LandShade', 'Scenery', 'ModelFade', 'FadeLevels', `${loadScript('world/farmyard.js')}\nreturn { Farmyard, YardRule };`)(realThree(), WorldData, undefined, undefined, ModelFade, FadeLevels);
const R = YardRule.RULE;

// A house 10 m wide and 9 m deep that looks along `heading`, its door in the middle of the front
const house = (k, heading = 0.4, more = {}) => {
    const x = k * 37, z = k * 53, nx = Math.sin(heading), nz = Math.cos(heading);
    return { x, z, home: { name: 'house_chalet' }, walls: { x, z, heading, along: 9, across: 10 }, front: { x: x + nx * 4.5, z: z + nz * 4.5, facing: [nx, nz], width: 1 }, ...more };
};
const local = (c, x, z) => { const h = c.walls.heading, dx = x - c.x, dz = z - c.z; return { out: dx * Math.sin(h) + dz * Math.cos(h), side: dx * Math.cos(h) - dz * Math.sin(h) }; };
const run = steps => { let s = steps.next(); while (!s.done) s = steps.next(); return s.value; };
const road = s => ({ x: 0, z: s, heading: 0, width: 8 });

describe('the yards of the houses', () => {
    test('some houses have them, not all, each against its wall and clear of the door', () => {
        const count = { firewood: 0, bench: 0 };
        for (let k = 1; k <= 300; k++) {
            const c = house(k, k * 0.7);
            for (const places of YardRule.piecesOf(c)) {
                count[places[0].node]++;
                for (const p of places) {
                    const at = local(c, p.x, p.z), box = local(c, p.box.x, p.box.z);
                    if (p.node === 'firewood') {
                        expect(Math.abs(at.side)).toBeCloseTo(5.02, 5);
                        expect(Math.abs(at.out) + YardRule.PIECES.firewood[0] / 2).toBeLessThan(4.5);
                        expect(Math.abs(box.side)).toBeGreaterThan(5.2);
                    } else {
                        expect(at.out).toBeCloseTo(4.52, 5);
                        expect(Math.abs(at.side) - YardRule.PIECES.bench[0] / 2).toBeGreaterThan(0.5);
                        expect(box.out).toBeGreaterThan(4.7);
                    }
                }
            }
            expect(JSON.stringify(YardRule.piecesOf(house(k, k * 0.7)))).toBe(JSON.stringify(YardRule.piecesOf(c)));
        }
        for (const [node, share] of [['firewood', R.wood], ['bench', R.bench]]) {
            expect(count[node]).toBeGreaterThan(300 * (share - 0.12));
            expect(count[node]).toBeLessThan(300 * (share + 0.12));
        }
    });

    test('a hut and a house with no front have none, and the barn has no second stack', () => {
        for (let k = 1; k <= 60; k++) {
            expect(YardRule.piecesOf(house(k, 0, { home: { name: 'plain_hut', plain: true } }))).toHaveLength(0);
            expect(YardRule.piecesOf(house(k, 0, { front: null }))).toHaveLength(0);
            expect(YardRule.piecesOf(house(k, 0, { home: { name: 'house_barn' } })).flat().some(p => p.node === 'firewood')).toBe(false);
        }
    });

    test('not on a slope, on land that is not in, or where the place is not free', () => {
        const p = YardRule.against('bench', 3, 4, 0, 1);
        expect(YardRule.seat(p, () => 12, () => true)).toBe(12);
        expect(YardRule.seat(p, x => x * (R.riseM + 0.2), () => true)).toBeNull();
        expect(YardRule.seat(p, () => null, () => true)).toBeNull();
        expect(YardRule.seat(p, () => 12, () => false)).toBeNull();
    });
});

describe('the fences', () => {
    const runs = stand => run(YardRule.runs(2, 1, road, stand));

    test('a run keeps beside the ride, post after post', () => {
        const [only, ...rest] = runs(() => 5);
        expect(rest).toHaveLength(0);
        expect(only.length).toBeGreaterThan(R.chunkM / R.postM - 2);
        for (const p of only) expect(p.x - 4).toBeGreaterThan(R.outM - 0.6);
    });

    test('none stands where no field lies behind it: a road, water or a wood close by', () => {
        expect(runs(x => (x < 30 ? 5 : null))).toHaveLength(0);
        expect(runs(x => (x < 60 ? 5 : null))).toHaveLength(1);
    });

    test('it breaks at a way and at a step in the land, and a stump is left out', () => {
        const from = 2 * R.chunkM, way = z => z > from + 30 && z < from + 34;
        const two = runs((x, z) => (way(z) ? null : 5));
        expect(two).toHaveLength(2);
        for (const r of two) for (let k = 1; k < r.length; k++) expect(way((r[k].z + r[k - 1].z) / 2)).toBe(false);
        expect(runs((x, z) => (z < from + 36 ? 5 : 9))).toHaveLength(2);
        expect(runs((x, z) => (z < from + 8 ? 5 : null))).toHaveLength(0);
        for (const r of two) expect(r.length).toBeGreaterThanOrEqual(R.leastPosts);
    });
});

test('a fence and a bench are solid beside what already was', () => {
    const was = { x: 500, z: 500, label: 'rock' }, scenery = { perTile: new Map(), props: { at: x => (x === 500 ? was : null) } };
    const yard = new Farmyard({ scenery }, null);
    yard.near = [YardRule.against('bench', 10, 10, 0, 1)];
    yard.fences.set('0:1', { chunk: 0, solids: [{ x: 30, z: 30, heading: 0, along: 2.6, across: 0.12, label: 'fence' }] });
    expect(scenery.props.at(10, 10.2).label).toBe('bench');
    expect(scenery.props.at(30, 31).label).toBe('fence');
    expect(scenery.props.at(30.5, 31)).toBeNull();
    expect(scenery.props.at(500, 500)).toBe(was);
});

test('the wires and posts of a run are one light mesh', () => {
    const yard = new Farmyard({ scenery: { perTile: new Map(), props: null } }, null);
    const mesh = yard.fenceMesh(run(YardRule.runs(0, 1, road, () => 5)));
    expect(mesh.geometry.attributes.position.count / 3).toBeLessThan(800);
    expect([...mesh.geometry.attributes.position.array].every(Number.isFinite)).toBe(true);
});

test('the models are light enough to stand at every third house', () => {
    const bytes = readFileSync('assets/places/yard.glb'), json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
    expect(json.nodes.map(n => n.name)).toEqual(expect.arrayContaining(Object.keys(YardRule.PIECES)));
    expect(json.meshes.flatMap(m => m.primitives).reduce((n, p) => n + json.accessors[p.indices].count / 3, 0)).toBeLessThan(700);
});
