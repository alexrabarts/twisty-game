/**
 * @jest-environment node
 */
// Every point of a land tile has a normal: one of no length is no number in the shader, and drew black specks in a line
// round the tunnels by the Räterichsboden, 800 m off in the mist
import { describe, test, expect } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';

const { THREE, WorldEnvironment } = loadGame(undefined, []);

describe('the land\'s normals', () => {
    test('no tile round a tunnel has a point without one', async () => {
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: 'guttannen-grimsel', fetchFn: diskFetch().fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const s = env.startS + 11800, p = env.route.sample(s, {});
        env.update(p, s, null, Infinity);
        await env.streamer.settle(p, s);
        let tiles = 0;
        for (const [key, held] of env.tileMeshes) {
            const mesh = held.geometry ? held : held.mesh || held.children.find(o => o.geometry);
            const n = mesh.geometry.attributes.normal;
            let bare = 0;
            for (let i = 0; i < n.count; i++) if (!(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) > 0.5)) bare++;
            expect([key, bare]).toEqual([key, 0]);
            tiles++;
        }
        expect(tiles).toBeGreaterThan(4);
    }, 120000);
});
