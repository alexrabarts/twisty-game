// The window round a place is built once and then rests. By Iseltwald the chunks of rows read first were let go while
// their side roads still stood, two neighbours each built without the other's rows woke one another, and the same roads
// were built again for as long as the ride stood there (1,300 builds in 40 s)
import { test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

test('by Iseltwald the window comes to rest: no road is built more than a few times over', async () => {
    const { THREE, WorldEnvironment } = loadGame(undefined, []);
    const { fetchFn } = diskFetch();
    const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'innertkirchen-iseltwald', search: '', fetchFn, models: null, digest: async () => '0' });
    const streamer = env.streamer, built = {}, enqueue = streamer.enqueue.bind(streamer);
    streamer.enqueue = (key, ...rest) => {
        built[key] = (built[key] || 0) + 1;
        if (built[key] > 200) throw new Error(`${key} is queued without end`);
        return enqueue(key, ...rest);
    };
    for (const s of [env.endS - 200, env.endS]) {
        const p = env.route.sample(s, {});
        env.update(p, s, null, Infinity);
        await streamer.settle(p, s);
    }
    expect(Object.values(built).length).toBeGreaterThan(20);
    // No chunk of rows is let go while its side roads are drawn
    for (const k of env.sideMeshes.keys()) expect([k, env.data.chunks.has(k)]).toEqual([k, true]);
}, 120000);
