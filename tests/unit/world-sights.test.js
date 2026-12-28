// The places that stand from the reference photos (js/world/sights.js, tools/blender/leg_ends.py): the model file has
// every piece a site names and keeps its budget, no solid stands on a road, on the bikes' slots or on the way in, no
// bay lies among the tables, and the scenery keeps out of the plots
import { describe, test, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const game = loadGame();
const { WorldSights, WorldData, Scenery, StopArea } = game;
const BUDGET = { bytes: 800 * 1024, triangles: 27000 };

const nodesOf = (path) => {
    const bytes = readFileSync(new URL(`../../${path}`, import.meta.url));
    const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
    const triangles = {};
    for (const node of json.nodes || []) if (node.mesh !== undefined) triangles[node.name] = json.meshes[node.mesh].primitives.reduce((n, p) => n + json.accessors[p.indices].count / 3, 0);
    return { bytes: bytes.length, triangles };
};

describe('the places from the photos', () => {
    test.each(Object.entries(WorldSights.SITES))('%s: the model has every piece, within its budget', (name, site) => {
        const { bytes, triangles } = nodesOf(site.asset);
        for (const [node] of site.pieces) expect(Object.keys(triangles)).toContain(node);
        expect(bytes).toBeLessThan(BUDGET.bytes);
        expect(Object.values(triangles).reduce((a, b) => a + b, 0)).toBeLessThan(BUDGET.triangles);
        for (const [node] of site.pieces) expect(WorldSights.PIECES).toHaveProperty(node);
    });

    test('a stage with no site has no solids and no plots', () => {
        expect(WorldSights.solidsOf('tremola')).toEqual([]);
        expect(WorldSights.plotsOf('tremola')).toEqual([]);
    });
});

describe('the restaurant at Innertkirchen', () => {
    let data, stop, solids;
    beforeAll(async () => {
        data = new WorldData({ base: 'worlds/haslital/', fetchFn: diskFetch().fetchFn });
        await data.load();
        stop = data.manifest.stops.find(s => s.id === 'gadmen-innertkirchen-end');
        await data.ensureChunks(data.chunksNear(stop.x, stop.z, 120));
        solids = WorldSights.solidsOf('gadmen-innertkirchen');
    });

    test('leg 6 ends there and leg 7 starts there', () => {
        expect(WorldSights.holds(stop)).toBe(true);
        expect(WorldSights.solidsOf('innertkirchen-guttannen')).toEqual(solids);
        const legs = game.WorldTour ? game.WorldTour.LEGS : null;
        if (legs) expect([legs.find(l => l.n === 6).end, legs.find(l => l.n === 7).start]).toEqual([stop.id, stop.id]);
    });

    test('no solid stands on a road, on a bike\'s slot or on the way in', () => {
        const held = (x, z, margin) => solids.find(r => Scenery.inRect({ ...r, along: r.along + 2 * margin, across: r.across + 2 * margin }, x, z));
        for (const slot of stop.slots) expect(held(slot.x, slot.z, 0.9)).toBeUndefined();
        for (let i = 0; i + 1 < stop.path.length; i++) {
            const [a, b] = [stop.path[i], stop.path[i + 1]];
            for (let t = 0; t <= 1; t += 0.05) expect(held(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.6)).toBeUndefined();
        }
        const on = [];
        for (const { first, count } of data.edges) {
            for (let i = first; i < first + count; i++) {
                const n = data.sample ? data.sample(i) : null;
                if (n && held(n.x, n.z, n.width / 2)) on.push([n.x, n.z]);
            }
        }
        expect(on).toEqual([]);
    });

    test('no bay is laid among its tables', () => {
        const table = solids.filter(r => r.label === 'table');
        expect(table.length).toBeGreaterThan(8);
        for (const r of table) expect(WorldSights.onTerrace(r.x, r.z)).toBe(true);
        expect(WorldSights.onTerrace(stop.slots[0].x, stop.slots[0].z)).toBe(false);
    });
});
