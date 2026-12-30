/**
 * @jest-environment node
 */
// The land at the ride's bridge ends and under its verge (tests/helpers/world-bridge-ends.js): each built leg is
// streamed every 300 m and read from the drawn triangles:
//   voids   a point of the verge's see-through outer edge with nothing drawn under it within 0.15 m (the land far below
//           showed through it, or the void: the segment to a bridge's first row had no works at all)
//   faces   an upright face of the land's ground within 30 m of a bridge's end (the land's texture is laid from above,
//           so on such a face it ran down in streaks, a brown strip by the parapet's end)
//   seams   a corner of that ground whose light turns more than 25 degrees from the land's at its foot or from the
//           slope it lies on (lit straight up, a fill slope read as a band of another light against the land)
// The rule: .agent/system/world.md, "A bridge's end stands on its fill". KNOWN holds the places each stage has today
// (2026-12-02), as exact counts that may only shrink; `node tools/world/debug/bridge-ends.mjs <stage>` lists them.
import { describe, test, beforeAll } from '@jest/globals';
import { loadGame } from '../helpers/load-game.js';
import { diskFetch } from '../helpers/world-fetch.js';
import { bridgeEndsWindow, bridgeEndsReport } from '../helpers/world-bridge-ends.js';
import { stagesFor } from '../helpers/world-stages.js';

// (measured 2026-12-18 with the fill and the wings at the bridge ends; origin/main reads 20 to 156 voids, 8 to 77 faces and
// 12 to 114 seams a stage on the same read. The table did not exist before this change.
// 2026-12-22: 10 faces and 7 seams fewer, as the fills keep out of the ride's own other legs.
// 2026-12-25: 93 faces fewer: a bank's end that stands on the land keeps its place.
// 2026-12-30: 24 fewer over three stages, with the rows of a gully kept)
const KNOWN = {
    'gotthard-north': { voids: 15, faces: 8 },
    tremola: { voids: 4, faces: 5 },
    'airolo-lookout': { voids: 2, faces: 14 },
    'lookout-andermatt': { voids: 25, faces: 10 },
    'andermatt-goeschenen': { voids: 7, faces: 3 },
    'goeschenen-susten': { voids: 1, faces: 12 },
    'susten-gadmen': { voids: 33, faces: 6 },
    'gadmen-innertkirchen': { voids: 8, faces: 4 },
    'innertkirchen-guttannen': { voids: 12, faces: 1 },
    'guttannen-grimsel': { voids: 17, faces: 6, seams: 2 },
    'grimsel-furka': { voids: 4, faces: 7 },
    'furka-hospental': { voids: 2, faces: 1, seams: 1 }
};

const game = loadGame(undefined, []);
const { THREE, WorldEnvironment } = game;

describe.each(stagesFor())('the %s stage: the land meets every bridge end and the verge', (stage) => {
    let report;
    beforeAll(async () => {
        const { fetchFn } = diskFetch();
        const env = await WorldEnvironment.load(new THREE.Scene(), { id: stage, fetchFn, models: null, digest: async () => '0' });
        env.scenery.buildTile = () => null;
        const store = {}, W = 300;
        for (let s = env.startS; s < env.endS; s += W) {
            const at = Math.min(env.endS - 1, s + W / 2), p = env.route.sample(at, {});
            env.update(p, at, null, Infinity);
            await env.streamer.settle(p, at);
            bridgeEndsWindow(game, env, store, s, Math.min(s + W, env.endS));
        }
        report = bridgeEndsReport(store);
        console.log(`bridge ends (${stage}): ${report.ends} ends, ${report.voids.length} voids, ${report.faces.length} faces, ${report.seams.length} seams`);
    }, 3600000);

    for (const kind of ['voids', 'faces', 'seams']) {
        test(`no ${kind} beyond the stage's known count`, () => {
            const known = (KNOWN[stage] || {})[kind] || 0;
            const list = report[kind];
            const worst = list.slice(0, 12).map(r => JSON.stringify(r)).join('\n');
            if (list.length > known) throw new Error(`${list.length} ${kind} (at most ${known}), worst first:\n${worst}`);
            if (list.length < known) throw new Error(`${list.length} ${kind}, under the table's ${known}: bring KNOWN down to it`);
        });
    }
});
