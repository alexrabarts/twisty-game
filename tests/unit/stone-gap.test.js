/** @jest-environment node */
// A tile whose scenery is made again keeps its walls and posts in the scene at every step of the build: the walls beside
// the rider were gone for the frames the window's choice took (Scenery.buildTileSteps)
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { THREE, WorldEnvironment } = loadGame();

describe('the walls of a tile that is built again', () => {
    test('stand in the scene at every step', async () => {
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'susten-gadmen', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
        const s = 31100, p = env.route.sample(s, {});
        env.update(p, s, null, Infinity);
        await env.streamer.settle(p, s);
        env.scenery.rankStones(p, true);
        const key = `${Math.floor(p.x / 512)},${Math.floor(p.z / 512)}`, old = env.scenery.perTile.get(key);
        // The walls and posts of this tile that a picture would show now
        const drawn = () => {
            const held = env.scenery.perTile.get(key);
            return held && held.group.parent === env.sceneryGroup ? held.stones : 0;
        };
        expect(drawn()).toBeGreaterThan(10);
        const counts = [];
        for (const step = env.sceneryAgain(key, 0); !step.next().done;) counts.push(drawn());
        counts.push(drawn());
        expect(env.scenery.perTile.get(key)).not.toBe(old);
        expect(Math.min(...counts)).toBeGreaterThan(10);
    }, 240000);
});
