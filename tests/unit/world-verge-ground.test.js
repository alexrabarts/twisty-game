/**
 * @jest-environment node
 */
// Ground lies close under every verge (tests/helpers/world-verge-ground.js): the verge's ragged gravel is drawn with
// holes, and over land that lay 0.2 m or more down they were dark gaps, a verge one saw through. Each built leg is
// streamed every 400 m and every near ribbon round the ride read, the side roads' too.
import { describe, test, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { vergeGroundWindow, vergeGroundReport } from '../helpers/world-verge-ground.js';
import { stagesFor } from '../helpers/world-stages.js';

// The most places a stage may have for each 1000 read, measured on 2026-12-30: may only shrink
const KNOWN = {};

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment } = game;

describe.each(stagesFor())('the %s stage: ground lies close under the verges', (stage) => {
    const store = {};
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: stage, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        for (let s = env.startS + 200; s < env.endS; s += 400) {
            const p = env.route.sample(s, {});
            env.update(p, s, null, Infinity);
            await env.streamer.settle(p, s);
            vergeGroundWindow(game, env, store, p);
        }
    }, 3600000);

    test('no verge over a gap, beyond the stage\'s known count', () => {
        const report = vergeGroundReport(store), known = KNOWN[stage] || 0;
        const list = report.slice(0, 12).map(r => JSON.stringify(r)).join('\n');
        console.log(`verge ground (${stage}): ${report.length} places of ${store.read.size}\n${list}`);
        if (report.length > known) throw new Error(`${report.length} places (at most ${known}), deepest first:\n${list}`);
    });
});
