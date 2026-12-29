// A ride faster than the builds (WorldStreamer.haste): the ride's road is built first, and the budget grows as the road
// built ahead runs short.
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';

const { WorldStreamer, WorldData } = loadGame();

// A straight ride of 12 km along +x on tiles that are all here
function world() {
    const points = Array.from({ length: 3001 }, (_, i) => ({ x: i * 4, y: 0, z: 100 }));
    const route = { points, sArray: points.map(p => p.x), length: 12000, indexAt: s => Math.max(0, Math.min(3000, Math.floor(s / 4))) };
    const height = [];
    for (let tx = -3; tx < 27; tx++) for (let tz = -3; tz < 4; tz++) height.push([tx, tz]);
    const data = { manifest: { tiles: { height, cover: [] }, chunks: [] }, tile: () => ({}), chunks: new Map(), chunksNear: () => [] };
    const t = { ms: 0, cost: 0 }, built = [];
    const spend = (id, ms) => { built.push(id); t.cost += ms; };
    const streamer = new WorldStreamer({
        data, route, now: () => t.cost, clock: () => t.ms,
        hooks: { buildTile: key => spend(`tile:${key}`, 30), buildScenery: key => spend(`scenery:${key}`, 200), disposeTile() {}, buildRoad: section => spend(`road:${section.index}`, 100), disposeRoad() {}, buildSide() {}, disposeSide() {} }
    });
    const at = s => streamer.update({ x: s, z: 100 }, s);
    return { streamer, t, built, at };
}

describe('a ride faster than the builds', () => {
    // (each build three to seven times a laptop's, 30 frames a second)
    test('at 75 m/s the road under the bike and 5 s ahead of it is always there', () => {
        const { streamer, t, at } = world();
        at(0);
        while (streamer.busy) streamer.pump(Infinity);
        let least = Infinity, most = 0;
        for (let s = 0; s < 8000; s += 2.5) {
            t.ms += 1000 / 30;
            at(s);
            const budget = streamer.haste(4, s);
            most = Math.max(most, budget);
            streamer.pump(budget);
            least = Math.min(least, streamer.lead(s).road);
        }
        expect(least).toBeGreaterThan(5 * 75);
        expect(most).toBeLessThanOrEqual(WorldStreamer.HASTE.lastMs);
    });

    test('a bike that stands, or has its road ahead, keeps the budget it is given', () => {
        const { streamer, t, at } = world();
        at(0);
        expect(streamer.haste(4, 0)).toBe(4);
        while (streamer.busy) streamer.pump(Infinity);
        for (let s = 0; s < 40; s += 1) { t.ms += 33; at(s); }
        while (streamer.busy) streamer.pump(Infinity);
        expect(streamer.haste(4, 40)).toBe(4);
        expect(streamer.haste(Infinity, 40)).toBe(Infinity);
    });

    test('the ride ahead goes before land as far off, and what is behind waits', () => {
        const { streamer, t, at } = world();
        for (let s = 3000; s < 3100; s += 2) { t.ms += 33; at(s); }
        const order = id => streamer.queue.find(task => task.id === id).priority;
        const ahead = streamer.sections.findIndex(x => x.s0 > 3600), behind = streamer.sections.findIndex(x => x.s0 > 2300);
        expect(order(`road:${ahead}`)).toBeLessThan(order(`tile:${Math.floor(streamer.sections[ahead].s0 / WorldData.TILE_M)},0`));
        expect(order(`road:${behind}`)).toBeGreaterThan(order(`road:${ahead}`));
    });
});

describe('the land fetched ahead', () => {
    test('the files along the leg are kept, and a tile then needs no line', async () => {
        let line = true, asked = 0;
        const data = new WorldData({ base: 'worlds/x/', fetchFn: async () => { asked++; if (!line) throw new Error('no line'); return { ok: true, arrayBuffer: async () => new ArrayBuffer(4 + 65 * 65 * 3) }; } });
        data.manifest = { tiles: { height: [[0, 0], [1, 0], [9, 0]], cover: [[0, 0]] } };
        const points = Array.from({ length: 200 }, (_, i) => ({ x: i * 4, z: 100 }));
        await data.prefetch(points, 0, 199, () => true, async () => {});
        expect(asked).toBe(3);
        line = false;
        expect(await data.ensureTile('1,0')).toBeTruthy();
        expect(await data.ensureCover('0,0')).toBeTruthy();
    });
});
