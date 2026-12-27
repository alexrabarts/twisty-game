/**
 * @jest-environment node
 */
// Where one thing goes on as another: a motorway's slip road into its carriageway, a deck's parapet into the next deck's,
// a drive into the road it meets
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { WorldData, WorldEnvironment, AccessWorld } = loadGame();

describe('joints', () => {
    test('a slip road whose connector is not drawn ends on the carriageway, and no node keeps a road that is gone', async () => {
        const data = new WorldData({ base: 'worlds/susten/', fetchFn: diskFetch().fetchFn, digest: async () => '0' });
        await data.load();
        const N = data.nodes, slips = data.edges.filter(e => e.slips);
        expect(slips.length).toBeGreaterThan(0);
        const degree = new Map();
        for (const e of data.edges) if (!e.spur) for (const n of [e.a, e.b]) degree.set(n, (degree.get(n) || 0) + 1);
        for (const e of slips) {
            const chunks = new Set();
            for (const q of [e, ...e.slips.flatMap(slip => slip.roads.map(id => data.edges[id]))]) for (let i = 0; i < q.count; i++) chunks.add(data.chunkOf(q.first + i));
            await data.ensureChunks([...chunks]);
            const s = data.edgeSamples(e.id);
            // Where it lies over the road it joins it lies at that road's height
            for (const { roads } of e.slips) for (const id of roads) for (const road of [data.edgeSamples(id)]) for (let i = 0; i < e.count; i++) for (let k = 0; k < road.x.length; k++) {
                // (one it crosses on a bridge apart)
                if (Math.hypot(s.x[i] - road.x[k], s.z[i] - road.z[k]) < 2.5 && Math.abs(s.y[i] - road.y[k]) < 3) expect(Math.abs(s.y[i] - road.y[k])).toBeLessThan(0.35);
            }
            for (const { key } of e.slips) {
                const i = key === 'a' ? 0 : e.count - 1, node = e[key];
                expect(degree.get(node)).toBeGreaterThanOrEqual(3);
                expect(Math.hypot(s.x[i] - N.x[node], s.z[i] - N.z[node])).toBeLessThan(0.5);
                expect(Math.abs(s.y[i] - N.y[node])).toBeLessThan(0.3);
            }
        }
        const gone = new Set(data.edges.filter(e => e.spur).map(e => e.id));
        for (const j of data.junctions) for (const i of j.incident) expect(gone.has(i.edgeId) && data.edges[i.edgeId].cls === 'Verbindung').toBe(false);
    }, 60000);

    test('two decks parapets a step apart are joined; one side is not joined to the other, nor a road to itself', () => {
        const end = (owner, x, z, o) => ({ owner, p: [x, 10, z], o });
        const right = [1, 0], left = [-1, 0];
        const steps = WorldEnvironment.deckSteps([end(1, 4, 0, right), end(1, -4, 0, left), end(2, 4.7, 0.1, right), end(2, -4.7, 0.1, left)]);
        expect(steps.length).toBe(2);
        for (const { pa, pb, o } of steps) {
            expect(Math.sign(pa[0])).toBe(Math.sign(pb[0]));
            expect(Math.abs(o[0] * (pb[0] - pa[0]) + o[1] * (pb[2] - pa[2]))).toBeLessThan(1e-9);
        }
        expect(WorldEnvironment.deckSteps([end(1, 4, 0, right), end(1, 4.5, 0, right)])).toEqual([]);
        expect(WorldEnvironment.deckSteps([end(1, 4, 0, right), end(2, 8, 0, right)])).toEqual([]);
        expect(WorldEnvironment.deckSteps([end(1, 4, 0, right)], [end(2, 4.6, 0, right)]).length).toBe(1);
    });

    test('a drive that meets a road at an angle ends along the road edge', () => {
        const rows = [0, 3, 6, 9].map(s => ({ s, x: 0, y: 0, z: s, heading: 0, width: 3 }));
        const way = Math.PI / 2 + 0.6, last = AccessWorld.mouth(rows, way).at(-1);
        // (the row's cross line, square to its heading, runs the road's way)
        expect(Math.abs(Math.cos(last.heading - way))).toBeLessThan(1e-9);
        expect(last.width).toBeGreaterThan(3 / Math.cos(0.6));
        // Its line climbs as the road does: a metre along the road from its middle stands the road's rise higher
        const sloped = AccessWorld.mouth(rows, way, 0.1).at(-1);
        const drawn = AccessWorld.drape(null)(Math.sin(way), 0, 9 + Math.cos(way), sloped);
        expect(drawn).toBeCloseTo(0.1, 6);
        expect(AccessWorld.mouth(rows, null)).toBe(rows);
        expect(AccessWorld.mouth(rows, 0.1)).toBe(rows);
    });
});

// A side road that goes on as a wider or a narrower one was drawn at its own width up to the node, so its edge and its
// lines stepped by up to 2 m (the owner, 2026-12-27: "improve the transition from the wide road to a narrow road")
describe('a side road that changes width', () => {
    test.each(['world/', 'worlds/airolo/', 'worlds/furka/', 'worlds/haslital/', 'worlds/susten/', 'worlds/gotthard/'])('%s: the two roads have one width where they meet, and come to it over some metres', async (base) => {
        const data = new WorldData({ base, fetchFn: diskFetch().fetchFn, digest: async () => '0' });
        await data.load();
        const tapered = data.edges.filter(e => e.tapers);
        expect(tapered.length).toBeGreaterThan(0);
        for (const e of tapered) {
            for (let k = data.chunkOf(e.first); k <= data.chunkOf(e.first + e.count - 1); k++) if (!data.chunks.has(k)) data.chunks.set(k, await data.readChunk(k));
            const own = data.rawSamples(e), drawn = data.edgeSamples(e.id), last = own.x.length - 1;
            for (const { key, width } of e.tapers) {
                expect(drawn.width[key === 'a' ? 0 : last]).toBeCloseTo(width, 5);
                expect(Math.abs(own.width[key === 'a' ? 0 : last] - width)).toBeGreaterThanOrEqual(0.49);
            }
            // (no wider or narrower than the two roads it joins)
            const widths = [...own.width, ...e.tapers.map(t => t.width)];
            drawn.width.forEach(w => { expect(w).toBeGreaterThanOrEqual(Math.min(...widths) - 1e-6); expect(w).toBeLessThanOrEqual(Math.max(...widths) + 1e-6); });
        }
    });
});
