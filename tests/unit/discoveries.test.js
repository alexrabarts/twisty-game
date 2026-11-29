// Discoveries in free roam (js/world/discoveries.js; .agent/system/world.md, "Free roam"): every open stopping place,
// every side road and the summit, each found once within its reach, the side roads once their rows are in, and kept
// in the store between rides (a store that throws keeps them for the ride only)
import { describe, test, expect } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { WorldDiscoveries } = new Function(`${readFileSync(`${root}js/world/discoveries.js`, 'utf8')}\nreturn { WorldDiscoveries };`)();

// A stand-in world: a straight ride north of 2 km, two places, one side road going east from s 1000 whose rows stream in
function world() {
    const route = { sample: (s, out = {}) => Object.assign(out, { x: 0, z: s, heading: 0 }) };
    const places = {
        list: [{ id: 'p1', kind: 'layby', s: 400 }, { id: 'p2', kind: 'viewpoint', s: 1500 }],
        stopAt: (place, slot, ground, out) => Object.assign(out, { s: place.s + 10, x: 5, z: place.s + 10 })
    };
    const nodes = { x: [], z: [] };
    nodes.x[7] = 0; nodes.z[7] = 1000; nodes.x[8] = 300; nodes.z[8] = 1000;
    const graph = {
        loaded: false,
        nodes,
        edges: { 42: { a: 7, b: 8 } },
        junctions: [{ node: 7, passes: [{ sIn: 1000 }] }],
        sideStubs: () => new Map([[42, 7]]),
        chainFrom: (edge, node, len) => ({ rows: graph.loaded ? [{ x: 0, z: 1000 }, { x: len, z: 1000 }] : [] })
    };
    return { route, places, graph, startS: 0, endS: 2000, config: { id: 'test' } };
}
const memory = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v) }; };

describe('discoveries', () => {
    test('the list: each place, each side road and the summit, named for the player', () => {
        const d = new WorldDiscoveries(world(), memory());
        expect(d.items.map(i => i.id)).toEqual(['place@5,410', 'place@5,1510', 'side@0,1000,90', 'summit']);
        expect(d.items.map(i => i.name)).toEqual(['Lay-by, km 0.4', 'Viewpoint, km 1.5', 'Side road, km 1.0', 'The summit']);
        expect(d.text()).toBe('Discoveries 0/4');
    });

    test('each is found once within its reach; a side road once its rows are in', () => {
        const env = world(), d = new WorldDiscoveries(env, memory());
        const at = (x, z) => d.step(x, z, 1);
        expect(at(5 + WorldDiscoveries.RULE.placeM + 1, 410)).toBe(null);
        expect(at(5, 410).id).toBe('place@5,410');
        expect(at(5, 410)).toBe(null);
        expect(at(150, 1000)).toBe(null);
        env.graph.loaded = true;
        expect(at(150, 1000).id).toBe('side@0,1000,90');
        expect(at(0, 2000).id).toBe('summit');
        expect(d.text()).toBe('Discoveries 3/4');
    });

    test('kept between rides in the store; a store that throws keeps them for the ride', () => {
        const store = memory();
        new WorldDiscoveries(world(), store).step(5, 410, 1);
        expect(new WorldDiscoveries(world(), store).count).toBe(1);
        const broken = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } };
        const d = new WorldDiscoveries(world(), broken);
        expect(d.step(5, 410, 1).id).toBe('place@5,410');
        expect(d.count).toBe(1);
    });

    test('a hidden place: found once within its reach with its own note, and never in the count or the total', () => {
        const env = world();
        env.config.id = 'andermatt-goeschenen';
        const [hidden] = WorldDiscoveries.HIDDEN['andermatt-goeschenen'];
        const store = memory(), d = new WorldDiscoveries(env, store);
        expect(d.text()).toBe('Discoveries 0/4');
        expect(d.step(hidden.x + hidden.reach + 1, hidden.z, 1)).toBe(null);
        const found = d.step(hidden.x, hidden.z, 1);
        expect(found).toMatchObject({ id: 'hidden:forts', hidden: true });
        expect(found.note).toMatch(/forts/);
        expect(d.step(hidden.x, hidden.z, 1)).toBe(null);
        expect(d.text()).toBe('Discoveries 0/4');
        // (kept between rides, and found no second time)
        const again = new WorldDiscoveries(env, store);
        expect(again.found.has('hidden:forts')).toBe(true);
        expect(again.step(hidden.x, hidden.z, 1)).toBe(null);
        // (another stage has none)
        expect(new WorldDiscoveries(world(), memory()).items.some(item => item.hidden)).toBe(false);
    });

    // A re-import renumbers places and edges (a layby split in two shifts every place after it): a find is kept by where
    // it is, so it still names the same place after one, and a key kept in the import's old numbering is read once
    // through LEGACY and kept again in the stable form
    test('a find keeps its place across a re-import that renumbers the places and the edges', () => {
        const store = memory();
        const first = world();
        first.graph.loaded = true;
        const before = new WorldDiscoveries(first, store);
        before.step(5, 1510, 1);
        before.step(150, 1000, 1);
        // (the import splits a layby before the viewpoint: the viewpoint is p3 now, 3 m on, and the side road edge 40)
        const after = world();
        after.places.list = [{ id: 'p1', kind: 'layby', s: 300 }, { id: 'p2', kind: 'layby', s: 500 }, { id: 'p3', kind: 'viewpoint', s: 1503 }];
        after.graph.edges = { 40: { a: 7, b: 8 } };
        after.graph.sideStubs = () => new Map([[40, 7]]);
        after.graph.loaded = true;
        const d = new WorldDiscoveries(after, store);
        expect([...d.found].sort()).toEqual(['place@5,1513', 'side@0,1000,90']);
        expect(d.step(150, 1000, 1)).toBe(null);
        // (a place more than matchM away is another place)
        const far = world();
        far.places.list = [{ id: 'p1', kind: 'viewpoint', s: 1500 + WorldDiscoveries.RULE.matchM + 5 }];
        expect(new WorldDiscoveries(far, store).found.size).toBe(1);
    });

    test('a key kept in the old numbering is read through LEGACY, then kept by place', () => {
        const store = memory();
        store.setItem('twistyDiscoveries:test', JSON.stringify(['place:p2', 'side:42', 'summit', 'place:p9']));
        const d = new WorldDiscoveries(world(), store);
        expect([...d.found].sort()).toEqual(['place@5,1510', 'side@0,1000,90', 'summit']);
        expect(JSON.parse(store.getItem('twistyDiscoveries:test')).sort()).toEqual(['place@5,1510', 'side@0,1000,90', 'summit']);
        // (every renumbered key names an item that the stage has)
        for (const [stage, table] of Object.entries(WorldDiscoveries.LEGACY)) {
            for (const [from, to] of Object.entries(table)) {
                expect([stage, from, to.replace(/\d+$/, 'n')]).toEqual([stage, from, from.replace(/\d+$/, 'n')]);
            }
        }
    });
});
