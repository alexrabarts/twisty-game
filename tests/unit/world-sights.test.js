// The places that stand from the reference photos (js/world/sights.js, tools/blender/leg_ends.py): the model file has
// every piece a site names and keeps its budget, no solid stands on a road, on the bikes' slots or on the way in, no
// bay lies among the tables, and the scenery keeps out of the plots
import { describe, test, expect, beforeAll } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { WorldTour } from '../helpers/world-stages.js';

const game = loadGame();
const { WorldSights, WorldData, Scenery, StopArea, WorldSurfaces } = game;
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
        expect(WorldSights.solidsOf('goeschenen-susten')).toEqual([]);
        expect(WorldSights.plotsOf('goeschenen-susten')).toEqual([]);
    });
});

// Each place a leg ends or starts at: its data folder, the stop, and the legs that meet there
const STOPS = [
    ['innertkirchen', 'worlds/haslital/', 'gadmen-innertkirchen-end', 6, 7],
    ['andermatt', 'worlds/gotthard/', 'gotthard-north-start', 2, null],
    ['andermatt', 'worlds/susten/', 'andermatt-goeschenen-start', null, 3]
];

describe.each(STOPS)('%s in %s', (name, base, stopId, ends, starts) => {
    const stage = WorldTour.LEGS.find(l => l.n === (ends || starts)).id;
    let data, stop, solids;
    beforeAll(async () => {
        data = new WorldData({ base, fetchFn: diskFetch().fetchFn });
        await data.load();
        stop = data.manifest.stops.find(s => s.id === stopId);
        await data.ensureChunks(data.chunksNear(stop.x, stop.z, 120));
        solids = WorldSights.solidsOf(stage);
    });

    test('the legs meet there', () => {
        expect(WorldSights.holds(stop)).toBe(true);
        const legs = WorldTour.LEGS;
        if (ends) expect(legs.find(l => l.n === ends).end).toBe(stopId);
        if (starts) {
            expect(legs.find(l => l.n === starts).start).toBe(stopId);
            expect(WorldSights.solidsOf(legs.find(l => l.n === starts).id)).toEqual(solids);
        }
    });

    test('no solid stands on a road, on a bike\'s slot or on the way in', () => {
        const gap = (r, x, z) => {
            const dx = x - r.x, dz = z - r.z, c = Math.cos(r.heading), s = Math.sin(r.heading);
            return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - r.across / 2), Math.max(0, Math.abs(dx * s + dz * c) - r.along / 2));
        };
        const held = (x, z, margin) => solids.find(r => gap(r, x, z) < margin);
        for (const slot of stop.slots) expect(held(slot.x, slot.z, 0.9)).toBeUndefined();
        for (let i = 0; i + 1 < stop.path.length; i++) {
            const [a, b] = [stop.path[i], stop.path[i + 1]];
            for (let t = 0; t <= 1; t += 0.05) expect(held(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0.6)).toBeUndefined();
        }
        const on = [];
        let read = 0;
        for (let e = 0; e < data.edges.length; e++) {
            const q = data.edgeSamples(e);
            for (let i = 0; q && i < q.x.length; i++) {
                // (the ride through an old lane is drawn narrower than its file has it: WorldSurfaces.lay)
                let width = q.width[i];
                for (const l of WorldSurfaces.STREETS) {
                    const long = Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]), ends = [l.a, l.b].map(p => Math.hypot(q.x[i] - p[0], q.z[i] - p[1]));
                    const t = Math.min(1, Math.min(...ends) / l.run);
                    if (ends[0] + ends[1] < long * 1.03) width += (Math.min(width, l.width) - width) * t * t * (3 - 2 * t);
                }
                read++;
                const solid = held(q.x[i], q.z[i], width / 2);
                if (solid) on.push([q.x[i], q.z[i], width, solid.label]);
            }
        }
        expect(read).toBeGreaterThan(100);
        expect(on).toEqual([]);
    });

    test('the folder draws no house of its own where a modelled one stands', async () => {
        const twice = [];
        for (const { x, z } of await data.ensureBuildings()) {
            if (WorldSights.plotsOf(stage).some(r => Scenery.inRect(r, x, z))) twice.push([x, z]);
        }
        expect(twice).toEqual([]);
    });
});

describe('the restaurant at Innertkirchen', () => {
    test('no bay is laid among its tables', () => {
        const solids = WorldSights.solidsOf('gadmen-innertkirchen');
        const table = solids.filter(r => r.label === 'table');
        expect(table.length).toBeGreaterThan(8);
        for (const r of table) expect(WorldSights.onTerrace(r.x, r.z)).toBe(true);
        const { stops } = JSON.parse(readFileSync(new URL('../../worlds/haslital/manifest.json', import.meta.url), 'utf8'));
        const { x, z } = stops.find(s => s.id === 'gadmen-innertkirchen-end').slots[0];
        expect(WorldSights.onTerrace(x, z)).toBe(false);
    });
});
