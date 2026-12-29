// What the streamer lets go of is gone: riding a stage forward and back, the tiles drawn are the tiles the streamer
// holds (WorldStreamer.refs), and the scene's meshes stay bounded and come back to what they were. A tile, a section or
// a side chunk kept by a reference once its count is 0 would grow the window along the ride. The grace before a tile
// goes is on the stream's clock (simulated time), moved here as the ride moves it; world-window once counted 39 to 118
// tiles along leg 13 because its page's slow frames had not moved that clock past the grace (placeAt now moves it).
// `WORLD_STAGES=<id,id>` rides other stages.
import { describe, test, expect, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const game = loadGame();
const { THREE, WorldEnvironment, WorldStreamer } = game;

// The streamer's grace before a tile at 0 goes, and a little more: the stream's clock is simulated time
const GRACE_S = WorldStreamer.DISPOSE_AFTER_MS / 1000 + 0.5;

function meshesIn(scene) {
    let n = 0;
    scene.traverse(o => { if (o.isMesh) n++; });
    return n;
}

// Put the bike on the ride at s and settle, then let the stream's clock run past the grace and settle again (as
// world-window's placeAt does in the page)
async function placeAt(env, s) {
    const p = env.route.sample(s, {});
    env.update(p, s, null, Infinity);
    await env.streamer.settle(p, s);
    env.update(p, s, null, Infinity, GRACE_S);
    await env.streamer.settle(p, s);
    return p;
}

function count(env, scene, s) {
    const tiles = [...env.tileMeshes.keys()];
    return {
        s: Math.round(s),
        drawn: tiles.length,
        held: env.streamer.refs.size,
        stray: tiles.filter(key => !env.streamer.refs.has(key)),
        sections: env.roadMeshes.size,
        sides: env.sideMeshes.size,
        meshes: meshesIn(scene),
    };
}

for (const id of (process.env.WORLD_STAGES ? process.env.WORLD_STAGES.split(',') : ['tremola'])) describe(`the ${id} stage, ridden forward and back`, () => {
    let env, scene;
    const rows = [];
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        scene = new THREE.Scene();
        env = await WorldEnvironment.load(scene, { id, fetchFn, models: null, digest: async () => '0' });
        const from = env.startS, to = env.endS, step = 1000;
        const stations = [];
        for (let s = from; s <= to; s += step) stations.push(s);
        for (let s = to; s >= from; s -= step) stations.push(s);
        for (const s of stations) {
            await placeAt(env, s);
            rows.push(count(env, scene, s));
        }
    }, 600000);

    test('every tile drawn is a tile the streamer holds', () => {
        const stray = rows.filter(r => r.stray.length).map(r => `s ${r.s}: ${r.stray.length} of ${r.drawn} (${r.stray.slice(0, 6).join(' ')})`);
        expect(stray).toEqual([]);
    });

    test('the scene\'s meshes come back to what they were at the start when the ride comes back', () => {
        const first = rows[0], last = rows[rows.length - 1];
        expect(Math.abs(last.drawn - first.drawn)).toBeLessThanOrEqual(2);
        expect(last.meshes).toBeLessThanOrEqual(first.meshes * 1.1 + 20);
        const most = Math.max(...rows.map(r => r.meshes)), least = Math.min(...rows.map(r => r.meshes));
        expect(most).toBeLessThanOrEqual(least * 2 + 200);
    });
});

// The held shot at a leg's end holds the land and the ride its view shows (WorldStreamer.setView: the owner, 2026-12-02,
// "can we render at a higher level of detail?"), and lets them go once the view is dropped
for (const id of (process.env.WORLD_STAGES ? process.env.WORLD_STAGES.split(',') : ['tremola'])) describe(`the ${id} stage's held view`, () => {
    test('holds the tiles and the ride sections in the view out to its reach, and lets them go when dropped', async () => {
        const { fetchFn } = diskFetch();
        const scene = new THREE.Scene();
        const env = await WorldEnvironment.load(scene, { id, fetchFn, models: null, digest: async () => '0' });
        const s = env.endS - 50, p = await placeAt(env, s);
        const before = count(env, scene, s);
        // (looking back down the ride from the line, 3 km)
        const back = env.route.sample(Math.max(0, s - 1500), {});
        const yaw = Math.atan2(-(back.x - p.x), -(back.z - p.z));
        const view = { x: p.x, z: p.z, yaw, hfov: 70, reachM: 3000 };
        env.streamer.setView(view);
        const keys = env.streamer.viewTiles(view);
        await placeAt(env, s);
        const held = count(env, scene, s);
        expect(keys.size).toBeGreaterThan(0);
        for (const key of keys) expect(env.streamer.refs.has(key)).toBe(true);
        expect(held.drawn).toBeGreaterThanOrEqual(before.drawn);
        expect(held.stray).toEqual([]);
        // (every tile of the view lies within its reach and its angle)
        const m = 512;
        for (const key of keys) {
            const [tx, tz] = key.split(',').map(Number);
            expect(WorldStreamer.inView(view, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m])).toBe(true);
            expect(WorldStreamer.distanceToBox(view.x, view.z, [tx * m, tz * m, (tx + 1) * m, (tz + 1) * m])).toBeLessThanOrEqual(3000);
        }
        // (a tile straight behind the eye, past the bike's own reach, is not in it)
        const bx = p.x - Math.sin(yaw) * -2000, bz = p.z - Math.cos(yaw) * -2000;
        expect(WorldStreamer.inView(view, [bx - 10, bz - 10, bx + 10, bz + 10])).toBe(false);
        env.streamer.setView(null);
        await placeAt(env, s);
        const after = count(env, scene, s);
        expect(Math.abs(after.drawn - before.drawn)).toBeLessThanOrEqual(2);
        expect(after.stray).toEqual([]);
    }, 600000);
});
