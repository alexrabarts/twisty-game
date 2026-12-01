// What the streamer lets go of is gone: riding a stage forward and back, the tiles drawn are the tiles the streamer
// holds (WorldStreamer.refs), and the scene's meshes stay bounded and come back to what they were. A tile, a section or
// a side chunk kept by a reference once its count is 0 would grow the window along the ride. The grace before a tile
// goes is on the stream's clock (simulated time), moved here as the ride moves it; world-window once counted 39 to 118
// tiles along leg 8 because its page's slow frames had not moved that clock past the grace (placeAt now moves it).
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
